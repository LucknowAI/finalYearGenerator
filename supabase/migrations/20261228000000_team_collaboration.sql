-- Team collaboration. Clients never touch the tables: RLS is on with no
-- policies, every table privilege is revoked, and the functions at the end of
-- this file are the only way in. Each one checks the caller itself.
-- Errors are raised as short codes (not_found, last_admin, ...) that
-- src/services/team.js turns into sentences.

-- Helpers live here because clients have no USAGE on this schema.
create schema team_private;
revoke all on schema team_private from public;

-- ---- tables ----

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  plan jsonb not null check (jsonb_typeof(plan) = 'object' and octet_length(plan::text) < 524288),
  duration_weeks int not null check (duration_weeks between 2 and 52),
  started_at timestamptz not null default now(),
  repo_url text not null default ''
    check (repo_url = '' or repo_url ~ '^https://github\.com/[A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100}$'),
  work_roles text[] not null default array['Frontend', 'Backend', 'ML', 'Docs']
    check (cardinality(work_roles) <= 12 and array_position(work_roles, null) is null),
  plan_version int not null default 1,
  -- #T3-2 tags are positional, so tags in commits older than this are ignored.
  tags_valid_from timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  access text not null check (access in ('admin', 'member', 'viewer')),
  status text not null check (status in ('active', 'pending', 'removed')),
  work_role text not null default '' check (char_length(work_role) <= 40),
  github_id text not null,
  github_login text not null default '',
  name text not null default '',
  avatar_url text not null default '' check (avatar_url = '' or avatar_url like 'https://%'),
  joined_at timestamptz not null default now(),
  -- An admin made them a viewer, so leaving and joining again must not undo it.
  demoted boolean not null default false,
  primary key (team_id, user_id)
);
create index team_members_user_idx on public.team_members (user_id);

create table public.team_invites (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  token text not null unique default replace(gen_random_uuid()::text, '-', '')
    check (token ~ '^[0-9a-f]{32}$'),
  access text not null check (access in ('member', 'viewer')),
  work_role text not null default '' check (char_length(work_role) <= 40),
  needs_approval boolean not null default true,
  max_uses int not null check (max_uses between 1 and 100),
  uses int not null default 0 check (uses between 0 and max_uses),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index team_invites_team_idx on public.team_invites (team_id);

create table public.team_tasks (
  team_id uuid not null references public.teams (id) on delete cascade,
  task_id text not null check (char_length(task_id) between 1 and 100),
  assignee uuid references auth.users (id) on delete set null,
  due_on date,
  done_at timestamptz,
  done_by uuid references auth.users (id) on delete set null,
  commit_sha text check (commit_sha ~ '^[0-9a-f]{7,40}$'),
  commit_source text check (commit_source in ('tag', 'confirmed')),
  -- Commits someone took off this task: their tag must not link them again.
  unlinked_shas text[] not null default '{}',
  primary key (team_id, task_id),
  check ((commit_sha is null) = (commit_source is null))
);

create table public.team_comments (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  task_id text not null check (char_length(task_id) between 1 and 100),
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index team_comments_task_idx on public.team_comments (team_id, task_id, created_at);
create index team_comments_user_idx on public.team_comments (user_id);

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_invites enable row level security;
alter table public.team_tasks enable row level security;
alter table public.team_comments enable row level security;

-- Supabase grants ALL on new public tables to these roles by default.
revoke all on public.teams, public.team_members, public.team_invites, public.team_tasks, public.team_comments
  from public, anon, authenticated;

-- ---- helpers ----

create function team_private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'not_signed_in'; end if;
  return v_user;
end $$;

-- The caller's row in a team, or an error. p_need: 'any' (also pending),
-- 'read', 'write' (admin or member) or 'admin'. p_lock takes the team row
-- first, so changes to one team run one at a time.
create function team_private.enter(p_team uuid, p_need text, p_lock boolean) returns public.team_members
language plpgsql set search_path = '' as $$
declare
  v_user uuid := team_private.require_user();
  v_me public.team_members;
begin
  if p_lock then
    perform 1 from public.teams where id = p_team for update;
  end if;
  select * into v_me from public.team_members where team_id = p_team and user_id = v_user;
  if not found then raise exception 'not_found'; end if;
  if v_me.status = 'removed' then raise exception 'removed'; end if;
  if p_need = 'any' then return v_me; end if;
  if v_me.status <> 'active'
    or (p_need = 'write' and v_me.access = 'viewer')
    or (p_need = 'admin' and v_me.access <> 'admin') then
    raise exception 'not_allowed';
  end if;
  return v_me;
end $$;

-- From auth.identities, which GitHub login writes. User metadata is editable
-- by the user, so it is never used.
create function team_private.github_profile(p_user uuid)
returns table (github_id text, github_login text, name text, avatar_url text)
language plpgsql stable set search_path = '' as $$
begin
  return query
    select i.provider_id,
      l.login,
      left(coalesce(
        nullif(btrim(regexp_replace(i.identity_data ->> 'full_name', '[[:cntrl:]]', '', 'g')), ''),
        nullif(btrim(regexp_replace(i.identity_data ->> 'name', '[[:cntrl:]]', '', 'g')), ''),
        l.login), 100),
      case when i.identity_data ->> 'avatar_url' ~ '^https://[^[:space:]"''<>\\]+$'
        and char_length(i.identity_data ->> 'avatar_url') <= 500
        then i.identity_data ->> 'avatar_url' else '' end
    from auth.identities i
    cross join lateral (
      select coalesce(substring(i.identity_data ->> 'user_name' from '^[A-Za-z0-9_-]{1,100}$'), '') as login
    ) l
    where i.user_id = p_user and i.provider = 'github' and i.provider_id <> ''
    order by i.last_sign_in_at desc nulls last, i.provider_id
    limit 1;
  if not found then raise exception 'no_github'; end if;
end $$;

-- Task ids of a checked plan with their 1-based position.
create function team_private.plan_tasks(p_plan jsonb)
returns table (task_id text, phase_no bigint, task_no bigint)
language sql immutable set search_path = '' as $$
  select t.value ->> 'id', p.ordinality, t.ordinality
  from jsonb_array_elements(p_plan -> 'roadmap') with ordinality p,
    jsonb_array_elements(p.value -> 'tasks') with ordinality t
$$;

create function team_private.check_plan(p_plan jsonb) returns void
language plpgsql immutable set search_path = '' as $$
declare
  v_phase jsonb;
  v_task jsonb;
begin
  if p_plan is null or jsonb_typeof(p_plan) <> 'object' or octet_length(p_plan::text) >= 524288
    or jsonb_typeof(p_plan -> 'roadmap') is distinct from 'array'
    or jsonb_array_length(p_plan -> 'roadmap') = 0 then
    raise exception 'invalid';
  end if;
  for v_phase in select value from jsonb_array_elements(p_plan -> 'roadmap') loop
    if jsonb_typeof(v_phase) <> 'object' or jsonb_typeof(v_phase -> 'tasks') is distinct from 'array' then
      raise exception 'invalid';
    end if;
    for v_task in select value from jsonb_array_elements(v_phase -> 'tasks') loop
      if jsonb_typeof(v_task) <> 'object' or jsonb_typeof(v_task -> 'id') is distinct from 'string'
        or btrim(v_task ->> 'id') = '' or char_length(v_task ->> 'id') > 100 then
        raise exception 'invalid';
      end if;
    end loop;
  end loop;
  if exists (select 1 from team_private.plan_tasks(p_plan) t group by t.task_id having count(*) > 1) then
    raise exception 'invalid';
  end if;
end $$;

create function team_private.require_task(p_team uuid, p_task text) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists (
    select 1 from public.teams g, team_private.plan_tasks(g.plan) t where g.id = p_team and t.task_id = p_task
  ) then
    raise exception 'invalid';
  end if;
end $$;

create function team_private.clean_title(p_title text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v_title text := btrim(regexp_replace(p_title, '[[:cntrl:]]+', ' ', 'g'));
begin
  if v_title is null or char_length(v_title) not between 1 and 200 then raise exception 'invalid'; end if;
  return v_title;
end $$;

create function team_private.check_repo(p_url text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p_url is null or (p_url <> '' and (
    p_url !~ '^https://github\.com/[A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100}$' or p_url ~ '/\.{1,2}$')) then
    raise exception 'invalid';
  end if;
  return p_url;
end $$;

-- Keeps 'infinity' and typos out: the clients draw one column per week.
create function team_private.check_start(p_at timestamptz) returns timestamptz
language plpgsql immutable set search_path = '' as $$
begin
  if p_at is null or p_at < '2000-01-01T00:00:00Z' or p_at > '2100-01-01T00:00:00Z' then raise exception 'invalid'; end if;
  return p_at;
end $$;

-- '' or one of the team's work roles.
create function team_private.check_role(p_team uuid, p_role text) returns text
language plpgsql stable set search_path = '' as $$
begin
  if p_role is null then raise exception 'invalid'; end if;
  if p_role <> '' and not exists (select 1 from public.teams where id = p_team and p_role = any (work_roles)) then
    raise exception 'invalid';
  end if;
  return p_role;
end $$;

-- When a task was ticked. Unknown or unreadable times become now.
create function team_private.past_time(p_iso text) returns timestamptz
language plpgsql stable set search_path = '' as $$
begin
  if p_iso is null or p_iso !~ '^20\d\d-\d\d-\d\dT' then return now(); end if;
  return least(p_iso::timestamptz, now());
exception when others then
  return now();
end $$;

create function team_private.is_last_admin(p_team uuid, p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.team_members
      where team_id = p_team and user_id = p_user and access = 'admin' and status = 'active')
    and not exists (select 1 from public.team_members
      where team_id = p_team and user_id <> p_user and access = 'admin' and status = 'active')
$$;

create function team_private.unassign_open(p_team uuid, p_user uuid) returns void
language sql set search_path = '' as $$
  update public.team_tasks set assignee = null where team_id = p_team and assignee = p_user and done_at is null
$$;

-- An admin loses that access here, so restoring them later does not bring it back.
create function team_private.mark_removed(p_team uuid, p_user uuid) returns void
language sql set search_path = '' as $$
  update public.team_members
  set status = 'removed', access = case when access = 'admin' then 'member' else access end
  where team_id = p_team and user_id = p_user
$$;

-- A deleted account can take the only admin with it. Hand the team to the
-- longest-standing person left, members before viewers; delete it if empty.
create function team_private.keep_an_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.teams where id = old.team_id for update;
  if not found then return null; end if;
  if exists (select 1 from public.team_members
    where team_id = old.team_id and access = 'admin' and status = 'active') then
    return null;
  end if;
  update public.team_members set access = 'admin', demoted = false
  where team_id = old.team_id and user_id = (
    select m.user_id from public.team_members m
    where m.team_id = old.team_id and m.status = 'active'
    order by m.access = 'viewer', m.joined_at, m.user_id limit 1);
  if not found then delete from public.teams where id = old.team_id; end if;
  return null;
end $$;

create trigger team_members_keep_an_admin
after delete on public.team_members for each row
when (old.access = 'admin' and old.status = 'active')
execute function team_private.keep_an_admin();

revoke all on all functions in schema team_private from public, anon, authenticated;

-- ---- teams ----

create function public.create_team(
  p_title text, p_plan jsonb, p_duration_weeks int, p_started_at timestamptz, p_repo_url text, p_done jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := team_private.require_user();
  v_done jsonb := coalesce(p_done, '{}');
  v_team uuid;
begin
  -- Before the limit is counted, so two tabs cannot both take the last place.
  perform pg_advisory_xact_lock(hashtextextended('create_team:' || v_user::text, 0));
  perform team_private.check_plan(p_plan);
  if p_duration_weeks is null or p_duration_weeks not between 2 and 52 or jsonb_typeof(v_done) not in ('object', 'null') then
    raise exception 'invalid';
  end if;
  if (select count(*) from public.team_members
      where user_id = v_user and access = 'admin' and status = 'active') >= 20 then
    raise exception 'limit';
  end if;

  insert into public.teams (title, plan, duration_weeks, started_at, repo_url)
  values (team_private.clean_title(p_title), p_plan, p_duration_weeks,
    team_private.check_start(coalesce(p_started_at, now())), team_private.check_repo(coalesce(p_repo_url, '')))
  returning id into v_team;

  insert into public.team_members (team_id, user_id, access, status, github_id, github_login, name, avatar_url)
  select v_team, v_user, 'admin', 'active', g.github_id, g.github_login, g.name, g.avatar_url
  from team_private.github_profile(v_user) g;

  insert into public.team_tasks (team_id, task_id, assignee, done_at, done_by)
  select v_team, t.task_id, v_user, team_private.past_time(v_done ->> t.task_id), v_user
  from team_private.plan_tasks(p_plan) t
  where jsonb_typeof(v_done -> t.task_id) in ('string', 'null');

  return v_team;
end $$;

create function public.my_teams() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := team_private.require_user();
begin
  return coalesce((
    select jsonb_agg(
      case when m.status = 'pending' then
        jsonb_build_object('id', g.id, 'title', g.title, 'status', m.status, 'access', m.access)
      else
        jsonb_build_object('id', g.id, 'title', g.title, 'access', m.access, 'status', m.status,
          'members', (select count(*) from public.team_members x where x.team_id = g.id and x.status = 'active'),
          'done', (select count(*) from team_private.plan_tasks(g.plan) p
            join public.team_tasks t on t.team_id = g.id and t.task_id = p.task_id and t.done_at is not null),
          'total', (select count(*) from team_private.plan_tasks(g.plan)))
      end order by g.created_at desc, g.id)
    from public.team_members m
    join public.teams g on g.id = m.team_id
    where m.user_id = v_user and m.status <> 'removed'
  ), '[]');
end $$;

create function public.get_team(p_team uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me public.team_members := team_private.enter(p_team, 'any', false);
  v_admin boolean := v_me.access = 'admin';
  v_my jsonb := jsonb_build_object('user_id', v_me.user_id, 'access', v_me.access, 'status', v_me.status);
begin
  if v_me.status <> 'active' then
    return (select jsonb_build_object('team', jsonb_build_object('id', g.id, 'title', g.title), 'me', v_my)
      from public.teams g where g.id = p_team);
  end if;
  return (
    select jsonb_build_object(
      'team', to_jsonb(g) - 'created_at' - 'updated_at',
      'me', v_my,
      'members', (
        select coalesce(jsonb_agg(to_jsonb(m) - 'team_id' - 'demoted' order by m.joined_at, m.user_id), '[]')
        from public.team_members m
        -- Others still see someone who left if a finished task credits them.
        where m.team_id = g.id and (v_admin or m.status = 'active' or (m.status = 'removed' and exists (
          select 1 from public.team_tasks t
          where t.team_id = g.id and t.done_at is not null and m.user_id in (t.assignee, t.done_by))))),
      'tasks', (
        select coalesce(jsonb_agg(to_jsonb(t) - 'team_id' order by t.task_id), '[]')
        from public.team_tasks t where t.team_id = g.id),
      'comment_counts', (
        select coalesce(jsonb_object_agg(c.task_id, c.n), '{}')
        from (select task_id, count(*) as n from public.team_comments where team_id = g.id group by task_id) c),
      'invites', case when v_admin then (
        select coalesce(jsonb_agg(to_jsonb(i) order by i.created_at desc, i.id), '[]')
        from public.team_invites i where i.team_id = g.id) else '[]'::jsonb end)
    from public.teams g where g.id = p_team);
end $$;

create function public.update_team(p_team uuid, p_title text, p_repo_url text, p_started_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_old_repo text;
begin
  perform team_private.enter(p_team, 'admin', true);
  select repo_url into v_old_repo from public.teams where id = p_team;
  update public.teams set
    title = case when p_title is null then title else team_private.clean_title(p_title) end,
    repo_url = case when p_repo_url is null then repo_url else team_private.check_repo(p_repo_url) end,
    started_at = case when p_started_at is null then started_at else team_private.check_start(p_started_at) end,
    updated_at = now()
  where id = p_team;
  if p_repo_url is not null and p_repo_url <> v_old_repo then
    update public.team_tasks set commit_sha = null, commit_source = null, unlinked_shas = '{}'
    where team_id = p_team;
  end if;
end $$;

-- p_drop_finished: the finished tasks the caller knows this plan removes. Ticking
-- does not change the version, so one finished meanwhile would be lost unseen.
create function public.save_plan(
  p_team uuid, p_plan jsonb, p_version int, p_drop_finished text[] default '{}'
) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.teams;
  v_moved boolean;
begin
  perform team_private.enter(p_team, 'admin', true);
  select * into v_old from public.teams where id = p_team;
  if p_version is null then raise exception 'invalid'; end if;
  if p_version <> v_old.plan_version then raise exception 'stale_plan'; end if;
  perform team_private.check_plan(p_plan);
  if exists (
    select 1 from team_private.plan_tasks(v_old.plan) o
    join public.team_tasks t on t.team_id = p_team and t.task_id = o.task_id and t.done_at is not null
    where o.task_id <> all (coalesce(p_drop_finished, '{}'))
      and not exists (select 1 from team_private.plan_tasks(p_plan) n where n.task_id = o.task_id)
  ) then
    raise exception 'stale_plan';
  end if;
  v_moved := exists (
    select * from team_private.plan_tasks(v_old.plan)
    except
    select * from team_private.plan_tasks(p_plan));
  update public.teams set
    plan = p_plan,
    plan_version = plan_version + 1,
    tags_valid_from = case when v_moved then now() else tags_valid_from end,
    updated_at = now()
  where id = p_team;
  return v_old.plan_version + 1;
end $$;

-- p_from: the list the caller changed. Someone else's newer role is not wiped.
create function public.set_work_roles(p_team uuid, p_roles text[], p_from text[] default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_roles text[];
begin
  perform team_private.enter(p_team, 'admin', true);
  if p_roles is null or array_position(p_roles, null) is not null then raise exception 'invalid'; end if;
  if p_from is not null and not exists (select 1 from public.teams where id = p_team and work_roles = p_from) then
    raise exception 'stale_plan';
  end if;
  select coalesce(array_agg(d.role order by d.n), '{}') into v_roles
  from (
    select distinct on (lower(btrim(r.role))) btrim(r.role) as role, r.n
    from unnest(p_roles) with ordinality r (role, n)
    where btrim(r.role) <> ''
    order by lower(btrim(r.role)), r.n
  ) d;
  if cardinality(v_roles) > 12 then raise exception 'limit'; end if;
  if exists (select 1 from unnest(v_roles) r where char_length(r) > 40) then raise exception 'invalid'; end if;
  update public.teams set work_roles = v_roles, updated_at = now() where id = p_team;
  -- Matching ignores case, so fixing "frontend" to "Frontend" keeps it.
  update public.team_members m
  set work_role = coalesce((select r from unnest(v_roles) r where lower(r) = lower(m.work_role)), '')
  where m.team_id = p_team and m.work_role <> all (v_roles) and m.work_role <> '';
  update public.team_invites i
  set work_role = coalesce((select r from unnest(v_roles) r where lower(r) = lower(i.work_role)), '')
  where i.team_id = p_team and i.work_role <> all (v_roles) and i.work_role <> '';
end $$;

create function public.delete_team(p_team uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform team_private.enter(p_team, 'admin', true);
  delete from public.teams where id = p_team;
end $$;

-- ---- invites ----

create function public.create_invite(
  p_team uuid, p_access text, p_work_role text, p_days int, p_max_uses int, p_needs_approval boolean
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me public.team_members := team_private.enter(p_team, 'admin', true);
  v_invite public.team_invites;
begin
  if p_access is null or p_access not in ('member', 'viewer')
    or p_days is null or p_days not between 1 and 30
    or p_max_uses is null or p_max_uses not between 1 and 100
    or p_needs_approval is null then
    raise exception 'invalid';
  end if;
  if (select count(*) from public.team_invites
      where team_id = p_team and revoked_at is null and expires_at > now() and uses < max_uses) >= 20 then
    raise exception 'limit';
  end if;
  insert into public.team_invites (team_id, access, work_role, needs_approval, max_uses, expires_at, created_by)
  values (p_team, p_access, team_private.check_role(p_team, coalesce(p_work_role, '')), p_needs_approval,
    p_max_uses, now() + make_interval(days => p_days), v_me.user_id)
  returning * into v_invite;
  return to_jsonb(v_invite);
end $$;

create function public.revoke_invite(p_invite uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_team uuid;
begin
  perform team_private.require_user();
  select team_id into v_team from public.team_invites where id = p_invite;
  perform team_private.enter(v_team, 'admin', true);
  update public.team_invites set revoked_at = coalesce(revoked_at, now()) where id = p_invite;
end $$;

-- The only function open to people who are not logged in.
create function public.invite_preview(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_preview jsonb;
begin
  select jsonb_build_object(
    'title', g.title,
    'invited_by', coalesce(m.github_login, ''),
    'access', i.access,
    'work_role', i.work_role,
    'needs_approval', i.needs_approval,
    'state', case
      when i.revoked_at is not null then 'revoked'
      when i.expires_at <= now() then 'expired'
      when i.uses >= i.max_uses then 'full'
      else 'valid' end)
  into v_preview
  from public.team_invites i
  join public.teams g on g.id = i.team_id
  left join public.team_members m on m.team_id = i.team_id and m.user_id = i.created_by
  where i.token = p_token;
  if not found then raise exception 'invite_invalid'; end if;
  return v_preview;
end $$;

create function public.join_team(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := team_private.require_user();
  v_git record;
  v_invite public.team_invites;
  v_status text;
begin
  select * into v_git from team_private.github_profile(v_user);
  -- Team before invite, the same order as every other function, so they cannot deadlock.
  perform 1 from public.teams
  where id = (select team_id from public.team_invites where token = p_token) for update;
  select * into v_invite from public.team_invites where token = p_token for update;
  if not found then raise exception 'invite_invalid'; end if;

  select status into v_status from public.team_members where team_id = v_invite.team_id and user_id = v_user;
  if v_status = 'removed' then raise exception 'removed'; end if;
  if v_status is not null then
    update public.team_members set github_id = v_git.github_id, github_login = v_git.github_login,
      name = v_git.name, avatar_url = v_git.avatar_url
    where team_id = v_invite.team_id and user_id = v_user;
    return jsonb_build_object('team_id', v_invite.team_id, 'status', v_status);
  end if;

  -- The same GitHub account under a new login is still the same person.
  select status into v_status from public.team_members
  where team_id = v_invite.team_id and github_id = v_git.github_id
  order by status = 'removed' desc limit 1;
  if v_status = 'removed' then raise exception 'removed'; end if;
  if v_status is not null then raise exception 'not_allowed'; end if;

  if v_invite.revoked_at is not null then raise exception 'invite_revoked'; end if;
  if v_invite.expires_at <= now() then raise exception 'invite_expired'; end if;
  if v_invite.uses >= v_invite.max_uses then raise exception 'invite_full'; end if;

  v_status := case when v_invite.needs_approval then 'pending' else 'active' end;
  insert into public.team_members
    (team_id, user_id, access, status, work_role, github_id, github_login, name, avatar_url)
  values (v_invite.team_id, v_user, v_invite.access, v_status, v_invite.work_role,
    v_git.github_id, v_git.github_login, v_git.name, v_git.avatar_url);
  update public.team_invites set uses = uses + 1 where id = v_invite.id;
  return jsonb_build_object('team_id', v_invite.team_id, 'status', v_status);
end $$;

-- ---- members ----

-- null access or work role means unchanged.
create function public.set_member(p_team uuid, p_user uuid, p_access text, p_work_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_target public.team_members;
  v_access text;
begin
  perform team_private.enter(p_team, 'admin', true);
  select * into v_target from public.team_members where team_id = p_team and user_id = p_user;
  if not found then raise exception 'not_found'; end if;
  v_access := coalesce(p_access, v_target.access);
  -- A request is approved first; making someone an admin is a separate step.
  if v_access not in ('admin', 'member', 'viewer') or v_target.status = 'removed'
    or (v_target.status = 'pending' and v_access = 'admin') then
    raise exception 'invalid';
  end if;
  if v_access <> 'admin' and team_private.is_last_admin(p_team, p_user) then raise exception 'last_admin'; end if;
  update public.team_members
  set access = v_access, work_role = team_private.check_role(p_team, coalesce(p_work_role, v_target.work_role)),
    demoted = v_access = 'viewer' and (demoted or access <> 'viewer')
  where team_id = p_team and user_id = p_user;
  if v_access = 'viewer' then perform team_private.unassign_open(p_team, p_user); end if;
end $$;

create function public.approve_member(p_team uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform team_private.enter(p_team, 'admin', true);
  update public.team_members
  set joined_at = case when status = 'pending' then now() else joined_at end, status = 'active'
  where team_id = p_team and user_id = p_user;
  if not found then raise exception 'not_found'; end if;
end $$;

create function public.remove_member(p_team uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform team_private.enter(p_team, 'admin', true);
  if not exists (select 1 from public.team_members where team_id = p_team and user_id = p_user) then
    raise exception 'not_found';
  end if;
  if team_private.is_last_admin(p_team, p_user) then raise exception 'last_admin'; end if;
  perform team_private.unassign_open(p_team, p_user);
  perform team_private.mark_removed(p_team, p_user);
end $$;

-- enter() refuses a removed person, so they cannot delete their row and rejoin.
create function public.leave_team(p_team uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me public.team_members := team_private.enter(p_team, 'any', true);
begin
  if team_private.is_last_admin(p_team, v_me.user_id) then raise exception 'last_admin'; end if;
  perform team_private.unassign_open(p_team, v_me.user_id);
  if v_me.demoted or exists (select 1 from public.team_tasks
    where team_id = p_team and done_at is not null and v_me.user_id in (assignee, done_by)) then
    perform team_private.mark_removed(p_team, v_me.user_id);
  else
    delete from public.team_members where team_id = p_team and user_id = v_me.user_id;
  end if;
end $$;

-- ---- tasks ----

-- The flags say which of the two to change, so an old page cannot undo the other.
create function public.set_task(
  p_team uuid, p_task text, p_assignee uuid, p_due date,
  p_set_assignee boolean default true, p_set_due boolean default true
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform team_private.enter(p_team, 'admin', true);
  perform team_private.require_task(p_team, p_task);
  -- A finished task may still credit someone who left; an unchanged assignee is fine.
  if p_set_assignee and p_assignee is not null
    and not exists (select 1 from public.team_tasks
      where team_id = p_team and task_id = p_task and assignee = p_assignee)
    and not exists (select 1 from public.team_members
      where team_id = p_team and user_id = p_assignee and status = 'active' and access in ('admin', 'member')) then
    raise exception 'invalid';
  end if;
  if p_set_due and (p_due < '2000-01-01' or p_due > '2100-01-01') then raise exception 'invalid'; end if;
  insert into public.team_tasks as t (team_id, task_id, assignee, due_on)
  values (p_team, p_task, case when p_set_assignee then p_assignee end, case when p_set_due then p_due end)
  on conflict (team_id, task_id) do update set
    assignee = case when p_set_assignee then excluded.assignee else t.assignee end,
    due_on = case when p_set_due then excluded.due_on else t.due_on end;
end $$;

create function public.set_task_done(p_team uuid, p_task text, p_done boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me public.team_members := team_private.enter(p_team, 'write', true);
begin
  if p_done is null then raise exception 'invalid'; end if;
  perform team_private.require_task(p_team, p_task);
  if v_me.access <> 'admin' and not exists (select 1 from public.team_tasks
    where team_id = p_team and task_id = p_task and assignee = v_me.user_id) then
    raise exception 'not_allowed';
  end if;
  if p_done then
    -- Ticking twice keeps the first date and credit.
    insert into public.team_tasks as t (team_id, task_id, done_at, done_by) values (p_team, p_task, now(), v_me.user_id)
    on conflict (team_id, task_id) do update set done_at = excluded.done_at, done_by = excluded.done_by
    where t.done_at is null;
  else
    -- The person credited may since have left or become a viewer; they cannot hold open work.
    update public.team_tasks t set done_at = null, done_by = null,
      assignee = (select m.user_id from public.team_members m where m.team_id = p_team and m.user_id = t.assignee
        and m.status = 'active' and m.access in ('admin', 'member'))
    where t.team_id = p_team and t.task_id = p_task and t.done_at is not null;
  end if;
end $$;

-- p_repo_url: where the commits were read. An old page may still show the previous repo.
create function public.link_commits(p_team uuid, p_links jsonb, p_repo_url text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_me public.team_members := team_private.enter(p_team, 'write', true);
  v_tasks text[];
  v_link jsonb;
  v_rows int;
  v_total int := 0;
begin
  if p_links is null or jsonb_typeof(p_links) <> 'array' then raise exception 'invalid'; end if;
  if jsonb_array_length(p_links) > 200 then raise exception 'limit'; end if;
  if not exists (select 1 from public.teams where id = p_team and repo_url = p_repo_url and repo_url <> '') then
    return 0;
  end if;
  select array(select t.task_id from team_private.plan_tasks(g.plan) t) into v_tasks
  from public.teams g where g.id = p_team;
  for v_link in select value from jsonb_array_elements(p_links) loop
    if jsonb_typeof(v_link) <> 'object'
      or jsonb_typeof(v_link -> 'task_id') is distinct from 'string'
      or jsonb_typeof(v_link -> 'sha') is distinct from 'string'
      or jsonb_typeof(v_link -> 'source') is distinct from 'string'
      or v_link ->> 'sha' !~ '^[0-9a-f]{7,40}$'
      or v_link ->> 'source' not in ('tag', 'confirmed') then
      raise exception 'invalid';
    end if;
    -- The plan may have changed since the client read it.
    continue when v_link ->> 'task_id' <> all (v_tasks);
    continue when v_link ->> 'source' = 'confirmed' and v_me.access <> 'admin' and not exists (
      select 1 from public.team_tasks
      where team_id = p_team and task_id = v_link ->> 'task_id' and assignee = v_me.user_id);
    insert into public.team_tasks as t (team_id, task_id, commit_sha, commit_source)
    values (p_team, v_link ->> 'task_id', v_link ->> 'sha', v_link ->> 'source')
    on conflict (team_id, task_id) do update
      set commit_sha = excluded.commit_sha, commit_source = excluded.commit_source
    where t.commit_sha is null
      and (excluded.commit_source = 'confirmed' or excluded.commit_sha <> all (t.unlinked_shas));
    get diagnostics v_rows = row_count;
    v_total := v_total + v_rows;
  end loop;
  return v_total;
end $$;

create function public.unlink_commit(p_team uuid, p_task text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me public.team_members := team_private.enter(p_team, 'write', true);
begin
  perform team_private.require_task(p_team, p_task);
  if v_me.access <> 'admin' and not exists (select 1 from public.team_tasks
    where team_id = p_team and task_id = p_task and assignee = v_me.user_id) then
    raise exception 'not_allowed';
  end if;
  update public.team_tasks set commit_sha = null, commit_source = null,
    unlinked_shas = (array_prepend(commit_sha, array_remove(unlinked_shas, commit_sha)))[1:20]
  where team_id = p_team and task_id = p_task and commit_sha is not null;
end $$;

-- ---- comments ----

-- Newest 200, oldest first. name and github_login are '' once the author has left.
create function public.task_comments(p_team uuid, p_task text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform team_private.enter(p_team, 'read', false);
  perform team_private.require_task(p_team, p_task);
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'user_id', c.user_id, 'body', c.body,
      'created_at', c.created_at, 'name', coalesce(m.name, ''), 'github_login', coalesce(m.github_login, ''))
      order by c.created_at, c.id), '[]')
    from (
      select * from public.team_comments where team_id = p_team and task_id = p_task
      order by created_at desc, id desc limit 200
    ) c
    left join public.team_members m on m.team_id = c.team_id and m.user_id = c.user_id);
end $$;

create function public.add_comment(p_team uuid, p_task text, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me public.team_members := team_private.enter(p_team, 'write', true);
  v_body text := btrim(p_body, E' \t\r\n');
  v_comment public.team_comments;
begin
  perform team_private.require_task(p_team, p_task);
  if v_body is null or char_length(v_body) not between 1 and 2000 then raise exception 'invalid'; end if;
  insert into public.team_comments (team_id, task_id, user_id, body)
  values (p_team, p_task, v_me.user_id, v_body) returning * into v_comment;
  return jsonb_build_object('id', v_comment.id, 'user_id', v_comment.user_id, 'body', v_comment.body,
    'created_at', v_comment.created_at, 'name', v_me.name, 'github_login', v_me.github_login);
end $$;

create function public.delete_comment(p_comment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_comment public.team_comments;
  v_me public.team_members;
begin
  perform team_private.require_user();
  select * into v_comment from public.team_comments where id = p_comment;
  v_me := team_private.enter(v_comment.team_id, 'write', true);
  if v_me.access <> 'admin' and v_comment.user_id <> v_me.user_id then raise exception 'not_allowed'; end if;
  delete from public.team_comments where id = p_comment;
end $$;

-- ---- who may call what ----

-- New functions start open to everyone (Postgres) and to anon and
-- authenticated by name (Supabase), so both are taken away first.
do $$
declare
  v_fn regprocedure;
begin
  for v_fn in
    select p.oid::regprocedure from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in (
      'create_team', 'my_teams', 'get_team', 'update_team', 'save_plan', 'set_work_roles', 'delete_team',
      'create_invite', 'revoke_invite', 'invite_preview', 'join_team',
      'set_member', 'approve_member', 'remove_member', 'leave_team',
      'set_task', 'set_task_done', 'link_commits', 'unlink_commit',
      'task_comments', 'add_comment', 'delete_comment')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', v_fn);
    execute format('grant execute on function %s to authenticated', v_fn);
  end loop;
end $$;
grant execute on function public.invite_preview(text) to anon;
