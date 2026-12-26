-- =====================================================================
-- Platform foundation for plain Postgres (Neon, Vercel Postgres, RDS,
-- local Docker…). Creates the two database roles the app switches into,
-- a minimal auth schema (host accounts + sessions) and auth.uid(), which
-- the Row Level Security policies use to identify the signed-in host.
-- Safe to run repeatedly.
-- =====================================================================

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
end $$;

-- The app connects as the database owner and switches into these roles per
-- request (SET LOCAL ROLE), so the owner must be a member of both.
do $$
begin
  execute format('grant anon, authenticated to %I', current_user);
end $$;

create schema if not exists auth;

create table if not exists auth.users (
  id            uuid primary key default gen_random_uuid(),
  email         text not null unique check (email = lower(btrim(email))),
  password_hash text not null,
  created_at    timestamptz not null default now()
);

create table if not exists auth.sessions (
  token_hash  text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index if not exists sessions_user_idx on auth.sessions (user_id);

do $$
begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'auth' and p.proname = 'uid'
  ) then
    create function auth.uid() returns uuid
    language sql stable
    as $f$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $f$;
  end if;
end $$;

grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
revoke all on auth.users, auth.sessions from anon, authenticated;

grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
