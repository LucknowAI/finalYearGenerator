// An in-memory Postgres that looks enough like Supabase to test the migration.
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const MIGRATIONS = new URL("../migrations/", import.meta.url);

// app_owner stands for Supabase's "postgres" role, which is not a superuser.
// The default privileges are Supabase's: everything new in public is open to
// anon and authenticated until a migration takes it away.
const STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create role supabase_auth_admin nologin;
  create role app_owner nologin bypassrls;
  do $$ begin execute format('alter database %I owner to app_owner', current_database()); end $$;

  grant usage on schema public to anon, authenticated, service_role;
  grant all on schema public to app_owner;
  alter default privileges for role app_owner in schema public
    grant all on tables to anon, authenticated, service_role;
  alter default privileges for role app_owner in schema public
    grant all on functions to anon, authenticated, service_role;
  alter default privileges for role app_owner in schema public
    grant all on sequences to anon, authenticated, service_role;

  create schema auth authorization supabase_auth_admin;
  set role supabase_auth_admin;
  create table auth.users (
    id uuid primary key,
    email text,
    raw_user_meta_data jsonb not null default '{}',
    created_at timestamptz not null default now()
  );
  create table auth.identities (
    id uuid primary key default gen_random_uuid(),
    provider_id text not null,
    user_id uuid not null references auth.users (id) on delete cascade,
    identity_data jsonb not null,
    provider text not null,
    last_sign_in_at timestamptz,
    unique (provider_id, provider)
  );
  create function auth.uid() returns uuid language sql stable as $$
    select coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
    )::uuid
  $$;
  grant usage on schema auth to anon, authenticated, service_role, app_owner;
  grant select, references on auth.users, auth.identities to app_owner;
  reset role;
`;

/** A fresh database with the stub and every migration applied. */
export async function createDb() {
  const db = await PGlite.create();
  await db.exec(STUB);
  const files = (await readdir(MIGRATIONS)).filter((f) => f.endsWith(".sql")).sort();
  await db.exec("set role app_owner");
  for (const file of files) await db.exec(await readFile(new URL(file, MIGRATIONS), "utf8"));
  await db.exec("reset role");
  return db;
}

/** Run one statement as a logged-in user, or as anon when userId is null. Returns the rows. */
export const as = (db, userId, sql, params = []) =>
  db.transaction(async (tx) => {
    const role = userId ? "authenticated" : "anon";
    const claims = userId ? { sub: userId, role } : { role };
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await tx.query(`set local role ${role}`);
    return (await tx.query(sql, params)).rows;
  });

let nextGithubId = 1000;

/** A user who logged in with GitHub (or, with provider: "email", did not). Returns the user id. */
export async function addUser(db, login, { provider = "github", githubId = String((nextGithubId += 1)), data = {}, metadata = {} } = {}) {
  const id = randomUUID();
  await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${login}@secret.example`, metadata]);
  await db.query(
    "insert into auth.identities (user_id, provider, provider_id, identity_data, last_sign_in_at) values ($1, $2, $3, $4, now())",
    [id, provider, githubId, { user_name: login, full_name: `${login} Kumar`, avatar_url: `https://avatars.githubusercontent.com/u/${githubId}`, email: `${login}@secret.example`, ...data }]
  );
  return id;
}
