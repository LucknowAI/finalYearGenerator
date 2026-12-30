import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { addUser, as, createDb } from "./supabase-stub.mjs";

let db;
before(async () => { db = await createDb(); });
after(() => db.close());

// ---- helpers ----

/** Call a function as a user (null = anon) with named arguments, as PostgREST does. */
const rpc = async (user, fn, args = {}) => {
  const names = Object.keys(args);
  const list = names.map((n, i) => `${n} => $${i + 1}`).join(", ");
  const rows = await as(db, user, `select public.${fn}(${list}) as r`, Object.values(args));
  return rows[0].r;
};
const fails = (promise, code, label) =>
  assert.rejects(promise, (e) => { assert.equal(e.message, code, label); assert.equal(e.code, "P0001", label); return true; }, label);
const denied = (promise, label) =>
  assert.rejects(promise, (e) => { assert.equal(e.code, "42501", `${label}: ${e.message}`); return true; }, label);
/** Look at or change data behind the API's back. */
const sql = async (text, params) => (await db.query(text, params)).rows;
/** Delete accounts as Supabase Auth does, with its own role. */
const deleteUsers = (...ids) => db.transaction(async (tx) => {
  await tx.query("set local role supabase_auth_admin");
  await tx.query("delete from auth.users where id = any ($1)", [ids]);
});

const plan = (...phases) => ({ roadmap: phases.map((ids, p) => ({ title: `Phase ${p + 1}`, tasks: ids.map((id) => ({ id, text: `Do ${id}` })) })) });
const PLAN = plan(["a", "b"], ["c", "d"]);
const START = "2026-11-01T00:00:00.000Z";
const REPO = "https://github.com/asha/project";

const createArgs = (over = {}) => ({
  p_title: "Crop disease finder", p_plan: PLAN, p_duration_weeks: 12, p_started_at: START, p_repo_url: REPO, p_done: {}, ...over,
});
const create = (user, over) => rpc(user, "create_team", createArgs(over));
const invite = (admin, team, over = {}) => rpc(admin, "create_invite", {
  p_team: team, p_access: "member", p_work_role: "", p_days: 7, p_max_uses: 10, p_needs_approval: false, ...over,
});
const join = (user, token) => rpc(user, "join_team", { p_token: token });
const get = (user, team) => rpc(user, "get_team", { p_team: team });
const setTask = (user, team, task, assignee, due = null) =>
  rpc(user, "set_task", { p_team: team, p_task: task, p_assignee: assignee, p_due: due });
const setDone = (user, team, task, done = true) => rpc(user, "set_task_done", { p_team: team, p_task: task, p_done: done });
const setMember = (user, team, who, access, role = "") =>
  rpc(user, "set_member", { p_team: team, p_user: who, p_access: access, p_work_role: role });
const onMember = (fn) => (user, team, who) => rpc(user, fn, { p_team: team, p_user: who });
const approve = onMember("approve_member");
const remove = onMember("remove_member");
const leave = (user, team) => rpc(user, "leave_team", { p_team: team });
const link = (user, team, ...links) =>
  rpc(user, "link_commits", { p_team: team, p_links: JSON.stringify(links.map(([task_id, sha, source]) => ({ task_id, sha, source }))), p_repo_url: REPO });
const task = async (team, id) => (await sql("select * from team_tasks where team_id = $1 and task_id = $2", [team, id]))[0];
const row = async (team, user) => (await sql("select * from team_members where team_id = $1 and user_id = $2", [team, user]))[0];

/** A team with one person in every position. */
const fullTeam = async () => {
  const [admin, member, viewer, pending, removed, outsider] = await Promise.all(
    ["admin", "member", "viewer", "pending", "removed", "outsider"].map((n) => addUser(db, n))
  );
  const team = await create(admin);
  const open = await invite(admin, team);
  await join(member, open.token);
  await join(removed, open.token);
  await join(viewer, (await invite(admin, team, { p_access: "viewer" })).token);
  await join(pending, (await invite(admin, team, { p_needs_approval: true })).token);
  await remove(admin, team, removed);
  return { team, admin, member, viewer, pending, removed, outsider, open };
};

// ---- the wall around the tables ----

const TABLES = ["teams", "team_members", "team_invites", "team_tasks", "team_comments"];

describe("direct access", () => {
  test("nobody can touch a table, whatever their place in the team", async () => {
    const t = await fullTeam();
    for (const who of [null, t.outsider, t.pending, t.removed, t.viewer, t.member, t.admin]) {
      for (const table of TABLES) {
        for (const statement of [
          `select * from public.${table}`,
          `select count(*) from public.${table}`,
          `insert into public.${table} default values`,
          `update public.${table} set ${table === "teams" ? "id = id" : "team_id = team_id"}`,
          `delete from public.${table}`,
          `truncate public.${table} cascade`,
        ]) await denied(as(db, who, statement), statement);
      }
      await denied(as(db, who, "select * from auth.identities"), "identities");
    }
  });

  test("RLS is on with no policies and no privilege is left over", async () => {
    const rls = await sql("select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1");
    assert.deepEqual(rls.map((r) => r.relname), [...TABLES].sort());
    assert.ok(rls.every((r) => r.relrowsecurity));
    assert.equal((await sql("select * from pg_policies")).length, 0);
    const left = await sql(`select r.rolname, c.relname, p.priv from pg_class c
      cross join (values ('anon'), ('authenticated')) r (rolname)
      cross join unnest(array['select','insert','update','delete','truncate','references','trigger']) p (priv)
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_table_privilege(r.rolname, c.oid, p.priv)`);
    assert.deepEqual(left, []);
  });

  test("anon can run only invite_preview, helpers are closed, and every function pins search_path", async () => {
    const fns = await sql(`select n.nspname, p.proname, p.prosecdef, p.proconfig,
        has_function_privilege('anon', p.oid, 'execute') as anon,
        has_function_privilege('authenticated', p.oid, 'execute') as authenticated,
        exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0) as everyone
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'team_private')`);
    const api = fns.filter((f) => f.nspname === "public");
    assert.deepEqual(api.map((f) => f.proname).sort(), [
      "add_comment", "approve_member", "create_invite", "create_team", "delete_comment", "delete_team", "get_team",
      "invite_preview", "join_team", "leave_team", "link_commits", "my_teams", "remove_member", "revoke_invite", "save_plan",
      "set_member", "set_task", "set_task_done", "set_work_roles", "task_comments", "unlink_commit", "update_team",
    ]);
    assert.deepEqual(api.filter((f) => f.anon).map((f) => f.proname), ["invite_preview"]);
    assert.ok(api.every((f) => f.authenticated && f.prosecdef));
    const helpers = fns.filter((f) => f.nspname === "team_private");
    assert.ok(helpers.length > 5 && helpers.every((f) => !f.anon && !f.authenticated));
    fns.forEach((f) => { assert.deepEqual(f.proconfig, ['search_path=""'], f.proname); assert.equal(f.everyone, false, f.proname); });
  });

  test("helpers cannot be called", async () => {
    const t = await fullTeam();
    await denied(as(db, t.member, "select team_private.mark_removed($1, $2)", [t.team, t.admin]), "mark_removed");
    await denied(as(db, t.member, "select * from team_private.github_profile($1)", [t.admin]), "github_profile");
    await denied(as(db, null, "select team_private.require_user()"), "require_user");
  });
});

// ---- who may do what ----

describe("access matrix", () => {
  const S = "abcdef1";
  // allowed: the lowest position that may call it on its own (unassigned) data.
  const calls = (t, x) => ({
    get_team: [{ p_team: t.team }, ["pending", "viewer", "member", "admin"]],
    task_comments: [{ p_team: t.team, p_task: "a" }, ["viewer", "member", "admin"]],
    add_comment: [{ p_team: t.team, p_task: "a", p_body: "hi" }, ["member", "admin"]],
    link_commits: [{ p_team: t.team, p_links: JSON.stringify([{ task_id: "a", sha: S, source: "tag" }]), p_repo_url: REPO }, ["member", "admin"]],
    delete_comment: [{ p_comment: x.comment }, ["admin"]],
    set_task_done: [{ p_team: t.team, p_task: "a", p_done: true }, ["admin"]],
    unlink_commit: [{ p_team: t.team, p_task: "a" }, ["admin"]],
    set_task: [{ p_team: t.team, p_task: "a", p_assignee: null, p_due: null }, ["admin"]],
    update_team: [{ p_team: t.team, p_title: "New", p_repo_url: null, p_started_at: null }, ["admin"]],
    save_plan: [{ p_team: t.team, p_plan: PLAN, p_version: 1 }, ["admin"]],
    set_work_roles: [{ p_team: t.team, p_roles: ["ML"] }, ["admin"]],
    create_invite: [{ p_team: t.team, p_access: "member", p_work_role: "", p_days: 1, p_max_uses: 1, p_needs_approval: true }, ["admin"]],
    revoke_invite: [{ p_invite: t.open.id }, ["admin"]],
    set_member: [{ p_team: t.team, p_user: t.member, p_access: "member", p_work_role: "" }, ["admin"]],
    approve_member: [{ p_team: t.team, p_user: t.pending }, ["admin"]],
    remove_member: [{ p_team: t.team, p_user: t.removed }, ["admin"]],
    delete_team: [{ p_team: t.team }, ["admin"]],
  });

  test("each function against each position", async () => {
    const t = await fullTeam();
    const comment = (await rpc(t.admin, "add_comment", { p_team: t.team, p_task: "a", p_body: "note" })).id;
    for (const [fn, [args, allowed]] of Object.entries(calls(t, { comment }))) {
      await denied(rpc(null, fn, args), `anon ${fn}`);
      await fails(rpc(t.outsider, fn, args), "not_found", `outsider ${fn}`);
      await fails(rpc(t.removed, fn, args), "removed", `removed ${fn}`);
      for (const who of ["pending", "viewer", "member", "admin"]) {
        if (allowed.includes(who)) await rpc(t[who], fn, args);
        else await fails(rpc(t[who], fn, args), "not_allowed", `${who} ${fn}`);
      }
    }
    assert.equal((await sql("select 1 from teams where id = $1", [t.team])).length, 0);
  });

  test("a wrong or null team is not_found for everyone, even an admin", async () => {
    const t = await fullTeam();
    const x = { comment: randomUUID() };
    for (const team of [null, randomUUID()]) {
      const fake = { ...t, team, open: { id: team } };
      for (const [fn, [args]] of Object.entries(calls(fake, { comment: team ?? x.comment }))) {
        await fails(rpc(t.admin, fn, args), "not_found", `${fn} ${team}`);
      }
      await fails(leave(t.admin, team), "not_found");
    }
    await fails(rpc(t.admin, "delete_comment", { p_comment: null }), "not_found");
  });

  test("a signed-in role without a user id is refused", async () => {
    const t = await fullTeam();
    for (const claims of ["", "{}", '{"sub":null,"role":"authenticated"}', '{"user_metadata":{"sub":"x"}}']) {
      const call = (text, params) => db.transaction(async (tx) => {
        await tx.query("select set_config('request.jwt.claims', $1, true)", [claims]);
        await tx.query("set local role authenticated");
        return tx.query(text, params);
      });
      await fails(call("select get_team($1)", [t.team]), "not_signed_in");
      await fails(call("select my_teams()"), "not_signed_in");
      await fails(call("select join_team($1)", [t.open.token]), "not_signed_in");
      await fails(call("select revoke_invite($1)", [t.open.id]), "not_signed_in");
      await fails(call("select create_team('x', $1, 4, now(), '', '{}')", [PLAN]), "not_signed_in");
    }
  });
});

// ---- create_team, my_teams, get_team ----

describe("create_team", () => {
  test("stores the team, credits ticks in the plan and ignores the rest", async () => {
    const asha = await addUser(db, "asha");
    const team = await create(asha, {
      p_title: "  My team ",
      p_done: { a: "2026-11-05T10:00:00.000Z", b: null, c: false, d: "not a date", "l-0-0": "2026-11-05T10:00:00Z", ghost: null },
    });
    const s = await get(asha, team);
    assert.equal(s.team.title, "My team");
    assert.deepEqual(s.team.work_roles, ["Frontend", "Backend", "ML", "Docs"]);
    assert.deepEqual(Object.keys(s.team).sort(), ["duration_weeks", "id", "plan", "plan_version", "repo_url", "started_at", "tags_valid_from", "title", "work_roles"]);
    assert.deepEqual(s.team.plan, PLAN);
    assert.equal(s.team.plan_version, 1);
    assert.equal(s.team.tags_valid_from, null);
    assert.deepEqual(s.me, { user_id: asha, access: "admin", status: "active" });
    assert.deepEqual(s.tasks.map((x) => x.task_id), ["a", "b", "d"]);
    s.tasks.forEach((x) => { assert.equal(x.assignee, asha); assert.equal(x.done_by, asha); assert.ok(x.done_at); });
    assert.equal(new Date(s.tasks[0].done_at).toISOString(), "2026-11-05T10:00:00.000Z");
  });

  test("a tick from the future becomes now", async () => {
    const team = await create(await addUser(db, "future"), { p_done: { a: "2099-01-01T00:00:00Z", b: "2026-99-99T00:00:00Z" } });
    for (const id of ["a", "b"]) assert.ok(Math.abs(Date.parse((await task(team, id)).done_at) - Date.now()) < 60000);
  });

  test("refuses bad input, nulls included", async () => {
    const u = await addUser(db, "bad");
    const big = { roadmap: PLAN.roadmap, pad: "x".repeat(530000) };
    const cases = [
      { p_title: null }, { p_title: "   " }, { p_title: "x".repeat(201) },
      { p_plan: null }, { p_plan: "[]" }, { p_plan: "null" }, { p_plan: {} }, { p_plan: { roadmap: [] } }, { p_plan: { roadmap: null } },
      { p_plan: { roadmap: {} } }, { p_plan: { roadmap: ["x"] } }, { p_plan: { roadmap: [{}] } }, { p_plan: { roadmap: [{ tasks: "x" }] } },
      { p_plan: { roadmap: [{ tasks: ["x"] }] } }, { p_plan: { roadmap: [{ tasks: [{}] }] } }, { p_plan: { roadmap: [{ tasks: [{ id: null }] }] } },
      { p_plan: { roadmap: [{ tasks: [{ id: 7 }] }] } }, { p_plan: plan([""]) }, { p_plan: plan([" "]) }, { p_plan: plan(["x".repeat(101)]) },
      { p_plan: plan(["a"], ["a"]) }, { p_plan: big },
      { p_duration_weeks: null }, { p_duration_weeks: 1 }, { p_duration_weeks: 53 },
      { p_started_at: "infinity" }, { p_started_at: "1970-01-01" },
      { p_repo_url: "http://github.com/a/b" }, { p_repo_url: "https://github.com/a" }, { p_repo_url: "https://github.com/a/b/c" },
      { p_repo_url: "https://github.com.evil.com/a/b" }, { p_repo_url: "javascript:alert(1)//https://github.com/a/b" },
      { p_repo_url: "https://github.com/a/b\njavascript:alert(1)" }, { p_repo_url: "https://github.com/a/.." },
      { p_done: "[]" }, { p_done: "7" },
    ];
    for (const over of cases) await fails(create(u, over), "invalid", JSON.stringify(over).slice(0, 80));
    assert.equal((await rpc(u, "my_teams")).length, 0);
    // These three have a safe default.
    const team = await create(u, { p_started_at: null, p_repo_url: null, p_done: null });
    assert.equal((await get(u, team)).team.repo_url, "");
  });

  test("needs a GitHub identity, and forged metadata does not count", async () => {
    const metadata = { user_name: "torvalds", provider_id: "1024025", avatar_url: "https://x.example/a.png" };
    const email = await addUser(db, "mail", { provider: "email", githubId: randomUUID(), metadata });
    await fails(create(email), "no_github");
    const t = await fullTeam();
    await fails(join(email, t.open.token), "no_github");
    await fails(join(randomUUID(), t.open.token), "no_github");
    const real = await addUser(db, "ravi", { metadata });
    await join(real, t.open.token);
    assert.equal((await row(t.team, real)).github_login, "ravi");
  });

  test("cleans profile fields and never returns an email", async () => {
    const u = await addUser(db, "weird", { data: { user_name: "<b>x</b>", full_name: `A\u0007${"n".repeat(300)}`, avatar_url: "http://x.example/a.png" } });
    const s = await get(u, await create(u));
    assert.equal(s.members[0].github_login, "");
    assert.equal(s.members[0].name, `A${"n".repeat(99)}`);
    assert.equal(s.members[0].avatar_url, "");
    const v = await addUser(db, "noname", { data: { full_name: null, name: null, avatar_url: 'https://x.example/"onerror=1' } });
    const s2 = await get(v, await create(v));
    assert.equal(s2.members[0].name, "noname");
    assert.equal(s2.members[0].avatar_url, "");
    assert.ok(!JSON.stringify([s, s2, await rpc(u, "my_teams")]).includes("secret.example"));
  });

  test("20 administered teams at most", async () => {
    const u = await addUser(db, "many");
    const teams = [];
    for (let i = 0; i < 20; i += 1) teams.push(await create(u));
    await fails(create(u), "limit");
    await rpc(u, "delete_team", { p_team: teams[0] });
    await create(u);
  });
});

describe("my_teams and get_team", () => {
  test("my_teams counts, orders and hides", async () => {
    const t = await fullTeam();
    await setTask(t.admin, t.team, "a", t.member);
    await setDone(t.member, t.team, "a");
    const mine = await rpc(t.member, "my_teams");
    assert.deepEqual(mine, [{ id: t.team, title: "Crop disease finder", access: "member", status: "active", members: 3, done: 1, total: 4 }]);
    assert.deepEqual(await rpc(t.pending, "my_teams"), [{ id: t.team, title: "Crop disease finder", access: "member", status: "pending" }]);
    assert.deepEqual(await rpc(t.removed, "my_teams"), []);
    assert.deepEqual(await rpc(t.outsider, "my_teams"), []);
    const newer = await create(t.member, { p_title: "Newer" });
    assert.deepEqual((await rpc(t.member, "my_teams")).map((x) => x.id), [newer, t.team]);
  });

  test("a finished task that left the plan does not count", async () => {
    const u = await addUser(db, "gone");
    const team = await create(u, { p_done: { a: null, b: null } });
    await rpc(u, "save_plan", { p_team: team, p_plan: plan(["a", "z"]), p_version: 1, p_drop_finished: ["b", "c", "d"] });
    const [mine] = await rpc(u, "my_teams");
    assert.equal(mine.done, 1);
    assert.equal(mine.total, 2);
    assert.equal((await get(u, team)).tasks.length, 2);
  });

  test("a pending person learns only the title", async () => {
    const t = await fullTeam();
    assert.deepEqual(await get(t.pending, t.team), {
      team: { id: t.team, title: "Crop disease finder" }, me: { user_id: t.pending, access: "member", status: "pending" },
    });
  });

  test("invites, requests and removed people are for admins only", async () => {
    const t = await fullTeam();
    const seen = async (who) => (await get(who, t.team)).members.map((m) => m.user_id).sort();
    for (const who of [t.member, t.viewer]) {
      const s = await get(who, t.team);
      assert.deepEqual(s.invites, []);
      assert.ok(!JSON.stringify(s).includes(t.open.token));
      assert.deepEqual(await seen(who), [t.admin, t.member, t.viewer].sort());
    }
    const s = await get(t.admin, t.team);
    assert.equal(s.invites.length, 3);
    assert.deepEqual(Object.keys(s.invites[0]).sort(), ["access", "created_at", "created_by", "expires_at", "id", "max_uses", "needs_approval", "revoked_at", "team_id", "token", "uses", "work_role"]);
    assert.equal(s.members.length, 5);
    assert.deepEqual(Object.keys(s.members[0]).sort(), ["access", "avatar_url", "github_id", "github_login", "joined_at", "name", "status", "user_id", "work_role"]);
  });

  test("a removed person stays visible while a finished task credits them", async () => {
    const t = await fullTeam();
    await setTask(t.admin, t.team, "a", t.member);
    await setTask(t.admin, t.team, "b", t.member, "2026-12-31");
    await setDone(t.member, t.team, "a");
    await remove(t.admin, t.team, t.member);
    const s = await get(t.viewer, t.team);
    assert.ok(!s.members.some((m) => m.user_id === t.removed), "removed without credit");
    assert.equal(s.members.find((m) => m.user_id === t.member).status, "removed");
    assert.equal(s.tasks.find((x) => x.task_id === "a").assignee, t.member);
    const b = s.tasks.find((x) => x.task_id === "b");
    assert.equal(b.assignee, null);
    assert.equal(b.due_on, "2026-12-31");
    await setDone(t.admin, t.team, "a", false);
    assert.equal((await task(t.team, "a")).assignee, null);
    assert.ok(!(await get(t.viewer, t.team)).members.some((m) => m.user_id === t.member));
  });
});

// ---- invites ----

describe("invites", () => {
  test("bad settings are refused, nulls included", async () => {
    const t = await fullTeam();
    for (const over of [
      { p_access: "admin" }, { p_access: null }, { p_access: "" }, { p_days: 0 }, { p_days: 31 }, { p_days: null },
      { p_max_uses: 0 }, { p_max_uses: 101 }, { p_max_uses: null }, { p_needs_approval: null }, { p_work_role: "Boss" },
    ]) await fails(invite(t.admin, t.team, over), "invalid", JSON.stringify(over));
    const ok = await invite(t.admin, t.team, { p_work_role: "ML", p_access: "viewer", p_days: 30, p_max_uses: 100 });
    assert.match(ok.token, /^[0-9a-f]{32}$/);
    assert.equal(ok.work_role, "ML");
    assert.equal(ok.uses, 0);
    assert.equal(ok.created_by, t.admin);
    assert.equal((await invite(t.admin, t.team, { p_work_role: null })).work_role, "");
  });

  test("20 usable links at most; dead ones do not count", async () => {
    const u = await addUser(db, "links");
    const team = await create(u);
    const made = [];
    for (let i = 0; i < 20; i += 1) made.push(await invite(u, team));
    await fails(invite(u, team), "limit");
    await rpc(u, "revoke_invite", { p_invite: made[0].id });
    await invite(u, team);
    await sql("update team_invites set expires_at = now() where id = $1", [made[1].id]);
    await invite(u, team);
    await fails(invite(u, team), "limit");
  });

  test("preview works before login and shows every state", async () => {
    const t = await fullTeam();
    const i = await invite(t.admin, t.team, { p_work_role: "Docs", p_max_uses: 1, p_needs_approval: true });
    const preview = (who = null) => rpc(who, "invite_preview", { p_token: i.token });
    const base = { title: "Crop disease finder", invited_by: "admin", access: "member", work_role: "Docs", needs_approval: true };
    assert.deepEqual(await preview(), { ...base, state: "valid" });
    assert.deepEqual(await preview(t.outsider), { ...base, state: "valid" });
    await join(t.outsider, i.token);
    assert.equal((await preview()).state, "full");
    await sql("update team_invites set expires_at = now() - interval '1 second' where id = $1", [i.id]);
    assert.equal((await preview()).state, "expired");
    await rpc(t.admin, "revoke_invite", { p_invite: i.id });
    assert.equal((await preview()).state, "revoked");
  });

  test("forged tokens open nothing", async () => {
    const t = await fullTeam();
    const good = t.open.token;
    for (const token of [null, "", "x", "%", "_".repeat(32), "0".repeat(32), good.toUpperCase() + " ", ` ${good}`, `${good}\n`, good.slice(0, 31), `${good}' or '1'='1`, t.open.id, t.team]) {
      await fails(rpc(null, "invite_preview", { p_token: token }), "invite_invalid", token);
      await fails(join(t.outsider, token), "invite_invalid", token);
    }
  });

  test("joining: access and role come from the link, and each new person is one use", async () => {
    const t = await fullTeam();
    const i = await invite(t.admin, t.team, { p_access: "viewer", p_work_role: "Docs", p_max_uses: 2 });
    const uses = async () => (await sql("select uses from team_invites where id = $1", [i.id]))[0].uses;
    assert.deepEqual(await join(t.outsider, i.token), { team_id: t.team, status: "active" });
    const r = await row(t.team, t.outsider);
    assert.equal(r.access, "viewer");
    assert.equal(r.work_role, "Docs");
    assert.equal(await uses(), 1);
    // Already in: no use counted and no change of access.
    assert.deepEqual(await join(t.outsider, i.token), { team_id: t.team, status: "active" });
    assert.deepEqual(await join(t.admin, i.token), { team_id: t.team, status: "active" });
    assert.deepEqual(await join(t.pending, i.token), { team_id: t.team, status: "pending" });
    assert.equal((await row(t.team, t.admin)).access, "admin");
    assert.equal(await uses(), 1);
    await join(await addUser(db, "second"), i.token);
    assert.equal(await uses(), 2);
    await fails(join(await addUser(db, "third"), i.token), "invite_full");
    assert.equal(await uses(), 2);
    // A member can still open a used-up link.
    assert.equal((await join(t.outsider, i.token)).status, "active");
  });

  test("requests also count against the limit", async () => {
    const t = await fullTeam();
    const i = await invite(t.admin, t.team, { p_max_uses: 1, p_needs_approval: true });
    assert.equal((await join(t.outsider, i.token)).status, "pending");
    await fails(join(await addUser(db, "late"), i.token), "invite_full");
    await remove(t.admin, t.team, t.outsider);
    await fails(join(await addUser(db, "later"), i.token), "invite_full");
  });

  test("a link that needs no approval does not let a waiting person in", async () => {
    const t = await fullTeam();
    assert.equal((await join(t.pending, t.open.token)).status, "pending");
    await fails(setDone(t.pending, t.team, "a"), "not_allowed");
  });

  test("expired and revoked links", async () => {
    const t = await fullTeam();
    const i = await invite(t.admin, t.team);
    await sql("update team_invites set expires_at = now() where id = $1", [i.id]);
    await fails(join(t.outsider, i.token), "invite_expired");
    await rpc(t.admin, "revoke_invite", { p_invite: t.open.id });
    await rpc(t.admin, "revoke_invite", { p_invite: t.open.id });
    await fails(join(t.outsider, t.open.token), "invite_revoked");
    assert.equal(await row(t.team, t.outsider), undefined);
  });

  test("an admin of another team cannot revoke this team's link", async () => {
    const t = await fullTeam();
    await create(t.outsider);
    await fails(rpc(t.outsider, "revoke_invite", { p_invite: t.open.id }), "not_found");
  });

  test("joining again refreshes the GitHub profile", async () => {
    const t = await fullTeam();
    await sql(`update auth.identities set identity_data = identity_data || '{"user_name":"renamed"}' where user_id = $1`, [t.member]);
    await join(t.member, t.open.token);
    assert.equal((await row(t.team, t.member)).github_login, "renamed");
  });
});

// ---- staying removed ----

describe("a removed person", () => {
  test("cannot rejoin by any link, leave first, or come back as an admin", async () => {
    const t = await fullTeam();
    await setMember(t.admin, t.team, t.member, "admin");
    await remove(t.admin, t.team, t.member);
    await fails(join(t.member, t.open.token), "removed");
    await fails(join(t.member, (await invite(t.admin, t.team, { p_needs_approval: true })).token), "removed");
    await fails(leave(t.member, t.team), "removed");
    await fails(approve(t.member, t.team, t.member), "removed");
    await fails(join(t.member, t.open.token), "removed");
    await fails(setMember(t.admin, t.team, t.member, "admin"), "invalid");
    await approve(t.admin, t.team, t.member);
    const r = await row(t.team, t.member);
    assert.equal(r.status, "active");
    assert.equal(r.access, "member");
  });

  test("a declined request stays declined", async () => {
    const t = await fullTeam();
    await remove(t.admin, t.team, t.pending);
    await fails(leave(t.pending, t.team), "removed");
    await fails(join(t.pending, t.open.token), "removed");
  });

  test("the same GitHub account under a new login is still removed", async () => {
    const t = await fullTeam();
    const { github_id: githubId } = await row(t.team, t.removed);
    await sql("delete from auth.identities where user_id = $1", [t.removed]);
    const again = await addUser(db, "again", { githubId });
    await fails(join(again, t.open.token), "removed");
    // Nor can one GitHub account hold two places.
    const { github_id: memberId } = await row(t.team, t.member);
    await sql("delete from auth.identities where user_id = $1", [t.member]);
    await fails(join(await addUser(db, "twin", { githubId: memberId }), t.open.token), "not_allowed");
  });

  test("someone who left with credit needs an admin; without credit they may use a link again", async () => {
    const t = await fullTeam();
    await setTask(t.admin, t.team, "a", t.member);
    await setTask(t.admin, t.team, "b", t.member);
    await setDone(t.member, t.team, "a");
    await leave(t.member, t.team);
    assert.equal((await row(t.team, t.member)).status, "removed");
    assert.equal((await task(t.team, "a")).assignee, t.member);
    assert.equal((await task(t.team, "b")).assignee, null);
    await fails(join(t.member, t.open.token), "removed");
    await leave(t.viewer, t.team);
    assert.equal(await row(t.team, t.viewer), undefined);
    assert.equal((await join(t.viewer, t.open.token)).status, "active");
    // Either half of the credit counts: ticking someone's task, or having it assigned.
    await join(t.outsider, t.open.token);
    await setMember(t.admin, t.team, t.outsider, "admin");
    await setDone(t.outsider, t.team, "c");
    await leave(t.outsider, t.team);
    assert.equal((await row(t.team, t.outsider)).status, "removed");
    const helper = await addUser(db, "helper");
    await join(helper, t.open.token);
    await setTask(t.admin, t.team, "d", helper);
    await setDone(t.admin, t.team, "d");
    await leave(helper, t.team);
    assert.equal((await row(t.team, helper)).status, "removed");
    // A waiting person may take the request back.
    await leave(t.pending, t.team);
    assert.equal(await row(t.team, t.pending), undefined);
  });
});

// ---- the last admin ----

describe("a demoted person", () => {
  test("cannot leave and join again to get their access back", async () => {
    const t = await fullTeam();
    await setMember(t.admin, t.team, t.member, "viewer");
    await setMember(t.admin, t.team, t.member, "viewer", "ML"); // saving again does not forget it
    await leave(t.member, t.team);
    await fails(join(t.member, t.open.token), "removed");
    await approve(t.admin, t.team, t.member);
    assert.equal((await row(t.team, t.member)).access, "viewer");
    // Once an admin makes them a member again, they are free to come and go.
    await setMember(t.admin, t.team, t.member, "member");
    await leave(t.member, t.team);
    assert.equal((await join(t.member, t.open.token)).status, "active");
  });
});

// One connection cannot race itself, so these look at the locks themselves.
describe("locks", () => {
  /** Run a call and say whether it locked the row (xmax is then this transaction). */
  const locks = (user, fn, args, table, id) => db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user, role: "authenticated" })]);
    await tx.query("set local role authenticated");
    const names = Object.keys(args);
    await tx.query(`select public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(", ")})`, Object.values(args));
    await tx.query("reset role");
    const { rows } = await tx.query(`select xmax::text = txid_current()::text as locked from public.${table} where id = $1`, [id]);
    return rows[0].locked;
  });

  test("changes to one team, and uses of one invite, run one at a time", async () => {
    const t = await fullTeam();
    const change = { p_team: t.team, p_user: t.member, p_access: "member", p_work_role: "" };
    assert.equal(await locks(t.admin, "set_member", change, "teams", t.team), true);
    // Joining again changes neither row, so only the locks can show.
    assert.equal(await locks(t.member, "join_team", { p_token: t.open.token }, "teams", t.team), true);
    assert.equal(await locks(t.member, "join_team", { p_token: t.open.token }, "team_invites", t.open.id), true);
    assert.equal(await locks(t.member, "get_team", { p_team: t.team }, "teams", t.team), false);
  });

  test("an account deletion locks the team before it looks for another admin", async () => {
    const t = await fullTeam();
    await setMember(t.admin, t.team, t.member, "admin");
    const locked = await db.transaction(async (tx) => {
      await tx.query("set local role supabase_auth_admin");
      await tx.query("delete from auth.users where id = $1", [t.member]);
      await tx.query("reset role");
      return (await tx.query("select xmax::text = txid_current()::text as locked from public.teams where id = $1", [t.team])).rows[0].locked;
    });
    assert.equal(locked, true);
  });

  test("create_team counts one person's teams one call at a time", async () => {
    const u = await addUser(db, "locker");
    const held = await db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: u, role: "authenticated" })]);
      await tx.query("select public.create_team('T', $1, 4, now(), '', '{}')", [PLAN]);
      return (await tx.query("select count(*)::int as n from pg_locks where locktype = 'advisory' and granted")).rows[0].n;
    });
    assert.equal(held, 1);
  });
});

describe("last admin", () => {
  test("cannot leave, step down or be removed until another admin exists", async () => {
    const t = await fullTeam();
    const stuck = async (who) => {
      await fails(leave(who, t.team), "last_admin");
      await fails(remove(who, t.team, who), "last_admin");
      for (const access of ["member", "viewer"]) await fails(setMember(who, t.team, who, access), "last_admin");
    };
    await stuck(t.admin);
    await setMember(t.admin, t.team, t.admin, "admin", "ML");
    await setMember(t.admin, t.team, t.member, "admin");
    await setMember(t.member, t.team, t.admin, "member");
    await stuck(t.member);
    await fails(setMember(t.admin, t.team, t.member, "member"), "not_allowed");
    await setMember(t.member, t.team, t.admin, "admin");
    await leave(t.member, t.team);
    await stuck(t.admin);
  });

  test("a removed admin does not count as one", async () => {
    const t = await fullTeam();
    await setMember(t.admin, t.team, t.member, "admin");
    await remove(t.admin, t.team, t.member);
    await fails(leave(t.admin, t.team), "last_admin");
  });

  test("deleting the last admin's account hands the team on, members first", async () => {
    const t = await fullTeam();
    await join(t.outsider, t.open.token);
    await sql("update team_members set joined_at = '2020-01-01' where user_id = $1", [t.viewer]);
    await rpc(t.admin, "add_comment", { p_team: t.team, p_task: "a", p_body: "bye" });
    await setTask(t.admin, t.team, "a", t.admin);
    await setDone(t.admin, t.team, "a");
    await deleteUsers(t.admin);
    assert.equal((await row(t.team, t.member)).access, "admin");
    const s = await get(t.member, t.team);
    const a = s.tasks.find((x) => x.task_id === "a");
    assert.ok(a.done_at);
    assert.equal(a.assignee, null);
    assert.equal(a.done_by, null);
    assert.deepEqual(s.comment_counts, {});
    assert.equal((await rpc(null, "invite_preview", { p_token: t.open.token })).invited_by, "");
    await deleteUsers(t.member, t.outsider);
    assert.equal((await row(t.team, t.viewer)).access, "admin");
    await deleteUsers(t.viewer);
    assert.equal((await sql("select 1 from teams where id = $1", [t.team])).length, 0);
  });

  test("deleting an account keeps a team that still has an admin", async () => {
    const t = await fullTeam();
    await setMember(t.admin, t.team, t.member, "admin");
    await deleteUsers(t.admin);
    assert.equal((await get(t.member, t.team)).members.filter((m) => m.access === "admin").length, 1);
  });
});

// ---- members and work roles ----

describe("members", () => {
  test("set_member checks the values and null means unchanged", async () => {
    const t = await fullTeam();
    await setMember(t.admin, t.team, t.member, "member", "ML");
    await setMember(t.admin, t.team, t.member, null, null);
    let r = await row(t.team, t.member);
    assert.deepEqual([r.access, r.work_role], ["member", "ML"]);
    await fails(setMember(t.admin, t.team, t.member, "owner"), "invalid");
    await fails(setMember(t.admin, t.team, t.member, ""), "invalid");
    await fails(setMember(t.admin, t.team, t.member, "member", "Boss"), "invalid");
    await fails(setMember(t.admin, t.team, t.pending, "admin"), "invalid");
    await fails(setMember(t.admin, t.team, t.outsider, "member"), "not_found");
    await fails(setMember(t.admin, t.team, null, "member"), "not_found");
    await setMember(t.admin, t.team, t.pending, "viewer", "Docs");
    assert.equal((await row(t.team, t.pending)).status, "pending");
    r = await row(t.team, t.member);
    assert.deepEqual([r.access, r.work_role], ["member", "ML"]);
  });

  test("approve and remove need a real person in the team", async () => {
    const t = await fullTeam();
    for (const who of [t.outsider, null]) {
      await fails(approve(t.admin, t.team, who), "not_found");
      await fails(remove(t.admin, t.team, who), "not_found");
    }
    await approve(t.admin, t.team, t.pending);
    assert.equal((await row(t.team, t.pending)).status, "active");
    await approve(t.admin, t.team, t.admin);
    assert.equal((await row(t.team, t.admin)).access, "admin");
  });

  test("a new viewer loses open tasks, keeps finished ones and cannot change them", async () => {
    const t = await fullTeam();
    await setTask(t.admin, t.team, "a", t.member);
    await setTask(t.admin, t.team, "b", t.member);
    await setDone(t.member, t.team, "a");
    await setMember(t.admin, t.team, t.member, "viewer");
    assert.equal((await task(t.team, "a")).assignee, t.member);
    assert.equal((await task(t.team, "b")).assignee, null);
    await fails(setDone(t.member, t.team, "a", false), "not_allowed");
    await fails(link(t.member, t.team, ["a", "abcdef1", "confirmed"]), "not_allowed");
    await setDone(t.admin, t.team, "a", false);
    assert.equal((await task(t.team, "a")).assignee, null);
  });

  test("work roles are tidied, and a deleted role is cleared everywhere", async () => {
    const t = await fullTeam();
    const set = (roles) => rpc(t.admin, "set_work_roles", { p_team: t.team, p_roles: roles });
    await setMember(t.admin, t.team, t.member, "member", "ML");
    await setMember(t.admin, t.team, t.viewer, "viewer", "Docs");
    const i = await invite(t.admin, t.team, { p_work_role: "Docs" });
    await set([" Testing ", "ml", "testing", "", "ML"]);
    assert.deepEqual((await get(t.viewer, t.team)).team.work_roles, ["Testing", "ml"]);
    assert.equal((await row(t.team, t.member)).work_role, "ml");
    assert.equal((await row(t.team, t.viewer)).work_role, "");
    assert.equal((await rpc(null, "invite_preview", { p_token: i.token })).work_role, "");
    await fails(set(null), "invalid");
    await fails(set(["ok", null]), "invalid");
    await fails(set(["x".repeat(41)]), "invalid");
    await fails(set(Array.from({ length: 13 }, (_, n) => `r${n}`)), "limit");
    // A list made from an older one is refused, so a role added since is not lost.
    const from = (roles, old) => rpc(t.admin, "set_work_roles", { p_team: t.team, p_roles: roles, p_from: old });
    await fails(from(["ml", "QA"], ["ml"]), "stale_plan");
    await from(["Testing", "ml", "QA"], ["Testing", "ml"]);
    assert.deepEqual((await get(t.viewer, t.team)).team.work_roles, ["Testing", "ml", "QA"]);
    await set([]);
    assert.deepEqual((await get(t.viewer, t.team)).team.work_roles, []);
    assert.equal((await row(t.team, t.member)).work_role, "");
  });
});

// ---- team details and plan ----

describe("update_team", () => {
  test("null leaves a field alone; a new repo clears the linked commits", async () => {
    const t = await fullTeam();
    const update = (over) => rpc(t.admin, "update_team", { p_team: t.team, p_title: null, p_repo_url: null, p_started_at: null, ...over });
    await link(t.admin, t.team, ["a", "abcdef1", "tag"]);
    await update({});
    await update({ p_title: " Renamed ", p_repo_url: REPO, p_started_at: "2026-12-01T00:00:00Z" });
    assert.equal((await task(t.team, "a")).commit_sha, "abcdef1");
    const { team } = await get(t.member, t.team);
    assert.deepEqual([team.title, team.repo_url, new Date(team.started_at).toISOString()], ["Renamed", REPO, "2026-12-01T00:00:00.000Z"]);
    for (const over of [{ p_title: " " }, { p_repo_url: "https://evil.example/a/b" }, { p_started_at: "-infinity" }]) await fails(update(over), "invalid");
    await update({ p_repo_url: "" });
    const a = await task(t.team, "a");
    assert.deepEqual([a.commit_sha, a.commit_source], [null, null]);
  });
});

describe("save_plan", () => {
  const save = (user, team, p, version, finished = []) =>
    rpc(user, "save_plan", { p_team: team, p_plan: p, p_version: version, p_drop_finished: finished });

  test("stale or missing versions are refused", async () => {
    const t = await fullTeam();
    assert.equal(await save(t.admin, t.team, PLAN, 1), 2);
    await fails(save(t.admin, t.team, PLAN, 1), "stale_plan");
    await fails(save(t.admin, t.team, PLAN, 3), "stale_plan");
    await fails(save(t.admin, t.team, PLAN, null), "invalid");
    for (const p of [null, { roadmap: [] }, plan(["a", "a"])]) await fails(save(t.admin, t.team, p, 2), "invalid");
    assert.equal((await get(t.admin, t.team)).team.plan_version, 2);
  });

  test("a task finished meanwhile is not dropped unseen", async () => {
    const t = await fullTeam();
    await setTask(t.admin, t.team, "b", t.member);
    await setDone(t.member, t.team, "b");
    const without = plan(["a"], ["c", "d"]);
    await fails(save(t.admin, t.team, without, 1), "stale_plan");
    await fails(save(t.admin, t.team, without, 1, ["a"]), "stale_plan");
    await fails(save(t.admin, t.team, without, 1, null), "stale_plan");
    assert.equal(await save(t.admin, t.team, plan(["b"], ["c", "d"]), 1), 2); // an open task may go
    assert.equal(await save(t.admin, t.team, plan(["c", "d"]), 2, ["b"]), 3);
  });

  test("tags are cut off only when an existing task moved", async () => {
    const u = await addUser(db, "mover");
    const cutoff = async (next) => {
      const team = await create(u);
      await save(u, team, next, 1);
      const at = (await get(u, team)).team.tags_valid_from;
      await rpc(u, "delete_team", { p_team: team });
      return at !== null;
    };
    const renamed = plan(["a", "b"], ["c", "d"]);
    renamed.roadmap[0].tasks[0].text = "New words";
    assert.equal(await cutoff(renamed), false);
    assert.equal(await cutoff(plan(["a", "b", "e"], ["c", "d"], ["f"])), false);
    assert.equal(await cutoff(plan(["b", "a"], ["c", "d"])), true);
    assert.equal(await cutoff(plan(["b"], ["c", "d"])), true);
    assert.equal(await cutoff(plan(["a", "b"], ["c"])), true);
    assert.equal(await cutoff(plan(["x"], ["a", "b"], ["c", "d"])), true);
  });

  test("a later harmless save keeps the cut-off, and rows of dropped tasks survive", async () => {
    const t = await fullTeam();
    await setTask(t.admin, t.team, "d", t.member);
    await setDone(t.member, t.team, "d");
    await save(t.admin, t.team, plan(["a", "b"], ["c"]), 1, ["d"]);
    const first = (await get(t.admin, t.team)).team.tags_valid_from;
    await save(t.admin, t.team, plan(["a", "b"], ["c", "e"]), 2);
    const s = await get(t.admin, t.team);
    assert.equal(s.team.tags_valid_from, first);
    assert.ok(s.tasks.find((x) => x.task_id === "d").done_at);
    await fails(setDone(t.admin, t.team, "d", false), "invalid");
  });
});

// ---- tasks and commits ----

describe("tasks", () => {
  test("set_task: only active admins and members, only tasks in the plan", async () => {
    const t = await fullTeam();
    for (const who of [t.viewer, t.pending, t.removed, t.outsider]) await fails(setTask(t.admin, t.team, "a", who), "invalid");
    await fails(setTask(t.admin, t.team, "ghost", t.member), "invalid");
    await fails(setTask(t.admin, t.team, null, t.member), "invalid");
    await fails(setTask(t.admin, t.team, "a", t.member, "infinity"), "invalid");
    await setTask(t.admin, t.team, "a", t.member, "2027-01-15");
    let a = (await get(t.member, t.team)).tasks[0];
    assert.deepEqual([a.assignee, a.due_on], [t.member, "2027-01-15"]);
    // A finished task keeps its credit when only the due date changes.
    await setDone(t.member, t.team, "a");
    await remove(t.admin, t.team, t.member);
    await setTask(t.admin, t.team, "a", t.member, "2027-02-01");
    await fails(setTask(t.admin, t.team, "b", t.member), "invalid");
    await setTask(t.admin, t.team, "a", null, null);
    a = (await get(t.admin, t.team)).tasks[0];
    assert.deepEqual([a.assignee, a.due_on], [null, null]);
  });

  test("set_task changes only the field it is told to", async () => {
    const t = await fullTeam();
    const only = (part) => rpc(t.admin, "set_task", { p_team: t.team, p_task: "a", p_assignee: null, p_due: null, p_set_assignee: false, p_set_due: false, ...part });
    await only({ p_assignee: t.member, p_set_assignee: true });
    await only({ p_due: "2026-12-30", p_set_due: true });
    const seen = async () => { const a = (await get(t.admin, t.team)).tasks[0]; return [a.assignee, a.due_on]; };
    assert.deepEqual(await seen(), [t.member, "2026-12-30"]);
    await only({ p_set_assignee: true });
    assert.deepEqual(await seen(), [null, "2026-12-30"]);
    await fails(only({ p_assignee: t.viewer, p_set_assignee: true }), "invalid");
  });

  test("a member ticks only their own tasks", async () => {
    const t = await fullTeam();
    await join(t.outsider, t.open.token);
    await setTask(t.admin, t.team, "a", t.outsider);
    await setTask(t.admin, t.team, "b", t.member);
    for (const id of ["a", "c"]) await fails(setDone(t.member, t.team, id), "not_allowed");
    await fails(setDone(t.member, t.team, "ghost"), "invalid");
    await fails(setDone(t.member, t.team, null), "invalid");
    await fails(setDone(t.member, t.team, "b", null), "invalid");
    await setDone(t.member, t.team, "b");
    const first = await task(t.team, "b");
    await setDone(t.admin, t.team, "b");
    const again = await task(t.team, "b");
    assert.equal(again.done_by, t.member);
    assert.deepEqual(again.done_at, first.done_at);
    await setDone(t.member, t.team, "b", false);
    const undone = await task(t.team, "b");
    assert.deepEqual([undone.done_at, undone.done_by, undone.assignee], [null, null, t.member]);
    await setDone(t.admin, t.team, "c");
    assert.equal((await task(t.team, "c")).done_by, t.admin);
  });

  test("link_commits never overwrites and skips what the caller may not do", async () => {
    const t = await fullTeam();
    await setTask(t.admin, t.team, "a", t.member);
    const n = await link(t.member, t.team,
      ["a", "1111111", "confirmed"], ["a", "2222222", "tag"], ["b", "3333333", "confirmed"], ["c", "4444444", "tag"], ["ghost", "5555555", "tag"]);
    assert.equal(n, 2);
    const a = await task(t.team, "a");
    assert.deepEqual([a.commit_sha, a.commit_source, a.assignee, a.done_at], ["1111111", "confirmed", t.member, null]);
    assert.equal(await task(t.team, "b"), undefined);
    assert.equal((await task(t.team, "c")).commit_source, "tag");
    assert.equal(await link(t.admin, t.team, ["a", "9999999", "confirmed"], ["b", "3333333", "confirmed"]), 1);
    assert.equal((await task(t.team, "a")).commit_sha, "1111111");
    const unlink = (who, id) => rpc(who, "unlink_commit", { p_team: t.team, p_task: id });
    await fails(unlink(t.member, "c"), "not_allowed");
    await fails(unlink(t.member, null), "invalid");
    await unlink(t.member, "a");
    assert.equal((await task(t.team, "a")).commit_sha, null);
    await unlink(t.admin, "c");
  });

  test("commits read from another repo are not linked", async () => {
    const t = await fullTeam();
    const from = (repo) => rpc(t.member, "link_commits", {
      p_team: t.team, p_links: JSON.stringify([{ task_id: "a", sha: "abcdef1", source: "tag" }]), p_repo_url: repo,
    });
    for (const repo of ["https://github.com/old/repo", "", null]) assert.equal(await from(repo), 0);
    assert.equal(await task(t.team, "a"), undefined);
    assert.equal(await from(REPO), 1);
  });

  test("an unlinked commit does not come back by its tag, only when confirmed", async () => {
    const t = await fullTeam();
    const unlink = () => rpc(t.admin, "unlink_commit", { p_team: t.team, p_task: "a" });
    await link(t.member, t.team, ["a", "1111111", "tag"]);
    await unlink();
    await unlink(); // nothing linked: nothing to remember
    assert.deepEqual((await get(t.member, t.team)).tasks[0].unlinked_shas, ["1111111"]);
    assert.equal(await link(t.member, t.team, ["a", "1111111", "tag"]), 0);
    assert.equal(await link(t.member, t.team, ["a", "2222222", "tag"]), 1);
    await unlink();
    assert.equal(await link(t.member, t.team, ["a", "1111111", "tag"]), 0);
    assert.equal(await link(t.admin, t.team, ["a", "1111111", "confirmed"]), 1);
    await rpc(t.admin, "update_team", { p_team: t.team, p_title: null, p_repo_url: "", p_started_at: null });
    assert.deepEqual((await task(t.team, "a")).unlinked_shas, []);
  });

  test("link_commits refuses malformed lists as a whole", async () => {
    const t = await fullTeam();
    const raw = (links) => rpc(t.admin, "link_commits", { p_team: t.team, p_links: links, p_repo_url: REPO });
    const good = { task_id: "a", sha: "abcdef1", source: "tag" };
    for (const links of [null, "null", "{}", '"x"', "[null]", "[1]", "[{}]",
      ...[{ sha: "ABCDEF1" }, { sha: "abc" }, { sha: null }, { sha: "abcdef1\n" }, { sha: "../../../x" }, { source: null }, { source: "admin" }, { task_id: null }, { task_id: 1 }]
        .map((bad) => JSON.stringify([good, { ...good, ...bad }]))]) await fails(raw(links), "invalid", links);
    assert.equal(await task(t.team, "a"), undefined);
    await fails(raw(JSON.stringify(Array(201).fill(good))), "limit");
    assert.equal(await raw(JSON.stringify(Array(200).fill(good))), 1);
    assert.equal(await raw("[]"), 0);
  });
});

// ---- comments ----

describe("comments", () => {
  const add = (user, team, body, id = "a") => rpc(user, "add_comment", { p_team: team, p_task: id, p_body: body });
  const list = (user, team, id = "a") => rpc(user, "task_comments", { p_team: team, p_task: id });
  const del = (user, id) => rpc(user, "delete_comment", { p_comment: id });

  test("add, list, count and delete", async () => {
    const t = await fullTeam();
    const made = await add(t.member, t.team, "  Dataset is ready \n");
    assert.equal(made.body, "Dataset is ready");
    const second = await add(t.admin, t.team, "Good");
    const seen = await list(t.viewer, t.team);
    assert.deepEqual(seen.map((c) => c.body), ["Dataset is ready", "Good"]);
    assert.deepEqual(seen[0], made);
    assert.deepEqual(Object.keys(made).sort(), ["body", "created_at", "github_login", "id", "name", "user_id"]);
    assert.equal(made.github_login, "member");
    assert.deepEqual((await get(t.viewer, t.team)).comment_counts, { a: 2 });
    await fails(del(t.member, second.id), "not_allowed");
    await del(t.member, made.id);
    await fails(del(t.member, made.id), "not_found");
    const third = await add(t.member, t.team, "Mine");
    await setMember(t.admin, t.team, t.member, "viewer");
    await fails(del(t.member, third.id), "not_allowed");
    await del(t.admin, third.id);
  });

  test("bad comments are refused", async () => {
    const t = await fullTeam();
    for (const body of [null, "", "  \n ", "x".repeat(2001)]) await fails(add(t.member, t.team, body), "invalid");
    for (const id of [null, "ghost"]) {
      await fails(add(t.member, t.team, "hi", id), "invalid");
      await fails(list(t.member, t.team, id), "invalid");
    }
    await add(t.member, t.team, "x".repeat(2000));
  });

  test("the newest 200 come back, oldest first", async () => {
    const t = await fullTeam();
    await sql(`insert into team_comments (team_id, task_id, user_id, body, created_at)
      select $1, 'a', $2, 'c' || n, now() - interval '1 day' + n * interval '1 second' from generate_series(1, 205) n`, [t.team, t.member]);
    const seen = await list(t.viewer, t.team);
    assert.equal(seen.length, 200);
    assert.equal(seen[0].body, "c6");
    assert.equal(seen[199].body, "c205");
  });

  test("an admin of another team cannot reach comments here", async () => {
    const t = await fullTeam();
    await create(t.outsider);
    const c = await add(t.member, t.team, "private");
    await fails(del(t.outsider, c.id), "not_found");
    await fails(list(t.outsider, t.team), "not_found");
  });

  test("a comment outlives its author's place in the team", async () => {
    const t = await fullTeam();
    await add(t.member, t.team, "still here");
    await leave(t.member, t.team);
    const [c] = await list(t.viewer, t.team);
    assert.deepEqual([c.body, c.name, c.github_login], ["still here", "", ""]);
  });
});

test("delete_team removes everything that belongs to it", async () => {
  const t = await fullTeam();
  await rpc(t.member, "add_comment", { p_team: t.team, p_task: "a", p_body: "x" });
  await setTask(t.admin, t.team, "a", t.member);
  await rpc(t.admin, "delete_team", { p_team: t.team });
  for (const table of TABLES) {
    const column = table === "teams" ? "id" : "team_id";
    assert.equal((await sql(`select 1 from ${table} where ${column} = $1`, [t.team])).length, 0, table);
  }
  await fails(rpc(null, "invite_preview", { p_token: t.open.token }), "invite_invalid");
});
