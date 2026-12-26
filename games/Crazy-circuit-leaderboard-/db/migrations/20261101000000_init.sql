-- =====================================================================
-- CRAZY CIRCUIT LEADERBOARD — core schema (any PostgreSQL 14+)
-- Every Point Changes Everything.
--
-- Security model
--   * Every competition belongs to one authenticated host (owner_id).
--   * Row Level Security restricts all host data to its owner.
--   * display_state is the ONLY table readable by anonymous users. It only
--     ever contains data the host has explicitly published to the projector.
--   * Score writes are validated in the database (round must be open, value
--     must respect the competition's range, final-round scores only for
--     finalists), so a buggy or malicious client cannot corrupt results.
-- =====================================================================

-- gen_random_uuid() is built into PostgreSQL 13+ (no extension required).

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------

create table if not exists public.competitions (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name            text not null check (char_length(btrim(name)) between 1 and 120),
  is_demo         boolean not null default false,
  stage           text not null default 'setup'
                  check (stage in ('setup','round1','round2','round3','shortlist','final','reveal','complete')),
  scoring_mode    text not null default 'cumulative' check (scoring_mode in ('cumulative','reset')),
  allow_negative  boolean not null default false,
  min_score       numeric(10,2) not null default 0,
  max_score       numeric(10,2) not null default 100,
  finalist_count  integer check (finalist_count is null or finalist_count >= 1),
  settings        jsonb not null default '{}'::jsonb,
  version         integer not null default 1,
  archived        boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint competitions_score_range check (max_score > min_score),
  constraint competitions_negative check (allow_negative or min_score >= 0)
);
create index if not exists competitions_owner_idx on public.competitions (owner_id, created_at desc);

create table if not exists public.rounds (
  competition_id  uuid not null references public.competitions (id) on delete cascade,
  round_no        smallint not null check (round_no between 1 and 4),
  name            text not null check (char_length(btrim(name)) between 1 and 80),
  status          text not null default 'locked' check (status in ('locked','open','completed')),
  completed_at    timestamptz,
  primary key (competition_id, round_no)
);

create table if not exists public.teams (
  id              uuid primary key default gen_random_uuid(),
  competition_id  uuid not null references public.competitions (id) on delete cascade,
  name            text not null check (char_length(btrim(name)) between 1 and 60),
  sort_order      integer not null default 0,
  created_at      timestamptz not null default now()
);
create unique index if not exists teams_unique_name on public.teams (competition_id, lower(btrim(name)));
create index if not exists teams_competition_idx on public.teams (competition_id, sort_order);

create table if not exists public.scores (
  competition_id  uuid not null references public.competitions (id) on delete cascade,
  team_id         uuid not null references public.teams (id) on delete cascade,
  round_no        smallint not null check (round_no between 1 and 4),
  value           numeric(10,2) not null,
  updated_at      timestamptz not null default now(),
  primary key (team_id, round_no)
);
create index if not exists scores_competition_idx on public.scores (competition_id, round_no);

create table if not exists public.finalist_selections (
  competition_id   uuid not null references public.competitions (id) on delete cascade,
  team_id          uuid not null references public.teams (id) on delete cascade,
  qualifying_rank  integer not null check (qualifying_rank >= 1),
  qualifying_total numeric(12,2) not null,
  created_at       timestamptz not null default now(),
  primary key (competition_id, team_id)
);

create table if not exists public.leaderboard_snapshots (
  id              uuid primary key default gen_random_uuid(),
  competition_id  uuid not null references public.competitions (id) on delete cascade,
  kind            text not null check (kind in ('round1','round2','round3','shortlist','final')),
  payload         jsonb not null,
  created_at      timestamptz not null default now(),
  unique (competition_id, kind)
);

create table if not exists public.display_state (
  competition_id  uuid primary key references public.competitions (id) on delete cascade,
  mode            text not null default 'welcome',
  payload         jsonb not null default '{}'::jsonb,
  held            jsonb,
  timer           jsonb not null default '{}'::jsonb,
  settings        jsonb not null default '{}'::jsonb,
  seq             bigint not null default 1,
  updated_at      timestamptz not null default now()
);

create table if not exists public.host_actions (
  id              bigint generated always as identity primary key,
  competition_id  uuid not null references public.competitions (id) on delete cascade,
  actor           uuid default auth.uid(),
  action          text not null,
  details         jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);
create index if not exists host_actions_competition_idx on public.host_actions (competition_id, created_at desc);

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------

create or replace function public.ccl_is_owner(p_competition uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.competitions c
    where c.id = p_competition and c.owner_id = auth.uid()
  );
$$;

create or replace function public.ccl_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists competitions_touch on public.competitions;
create trigger competitions_touch before update on public.competitions
for each row execute function public.ccl_touch_updated_at();

-- Teams can only be added/removed/renamed while the competition is in setup.
create or replace function public.ccl_guard_teams()
returns trigger language plpgsql as $$
declare
  v_stage text;
  v_cid uuid := coalesce(new.competition_id, old.competition_id);
begin
  if current_setting('ccl.bypass', true) = 'on' then
    return coalesce(new, old);
  end if;
  select stage into v_stage from public.competitions where id = v_cid;
  if v_stage is not null and v_stage <> 'setup' then
    raise exception 'TEAMS_LOCKED: teams can only be changed during setup' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists teams_guard on public.teams;
create trigger teams_guard before insert or update or delete on public.teams
for each row execute function public.ccl_guard_teams();

-- Scores: the round must be open, the value must be in range, and the
-- final round only accepts scores for shortlisted teams.
create or replace function public.ccl_guard_scores()
returns trigger language plpgsql as $$
declare
  v_cid uuid := coalesce(new.competition_id, old.competition_id);
  v_round smallint := coalesce(new.round_no, old.round_no);
  v_status text;
  v_comp public.competitions%rowtype;
begin
  if current_setting('ccl.bypass', true) = 'on' then
    return coalesce(new, old);
  end if;

  select * into v_comp from public.competitions where id = v_cid;
  if not found then
    return coalesce(new, old); -- parent being deleted (cascade)
  end if;

  select status into v_status from public.rounds where competition_id = v_cid and round_no = v_round;
  if v_status is distinct from 'open' then
    raise exception 'ROUND_NOT_OPEN: round % is not open for scoring', v_round using errcode = 'P0001';
  end if;

  if tg_op <> 'DELETE' then
    if (select competition_id from public.teams where id = new.team_id) is distinct from v_cid then
      raise exception 'TEAM_MISMATCH' using errcode = 'P0001';
    end if;
    if new.value < v_comp.min_score or new.value > v_comp.max_score then
      raise exception 'SCORE_OUT_OF_RANGE: % must be between % and %', new.value, v_comp.min_score, v_comp.max_score
        using errcode = 'P0001';
    end if;
    if new.value < 0 and not v_comp.allow_negative then
      raise exception 'NEGATIVE_NOT_ALLOWED' using errcode = 'P0001';
    end if;
    if v_round = 4 and not exists (
      select 1 from public.finalist_selections f where f.competition_id = v_cid and f.team_id = new.team_id
    ) then
      raise exception 'NOT_A_FINALIST' using errcode = 'P0001';
    end if;
    new.updated_at := now();
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists scores_guard on public.scores;
create trigger scores_guard before insert or update or delete on public.scores
for each row execute function public.ccl_guard_scores();

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------

alter table public.competitions          enable row level security;
alter table public.rounds                enable row level security;
alter table public.teams                 enable row level security;
alter table public.scores                enable row level security;
alter table public.finalist_selections   enable row level security;
alter table public.leaderboard_snapshots enable row level security;
alter table public.display_state         enable row level security;
alter table public.host_actions          enable row level security;

drop policy if exists competitions_owner on public.competitions;
create policy competitions_owner on public.competitions
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists rounds_owner on public.rounds;
create policy rounds_owner on public.rounds
  for all to authenticated
  using (public.ccl_is_owner(competition_id))
  with check (public.ccl_is_owner(competition_id));

drop policy if exists teams_owner on public.teams;
create policy teams_owner on public.teams
  for all to authenticated
  using (public.ccl_is_owner(competition_id))
  with check (public.ccl_is_owner(competition_id));

drop policy if exists scores_owner on public.scores;
create policy scores_owner on public.scores
  for all to authenticated
  using (public.ccl_is_owner(competition_id))
  with check (public.ccl_is_owner(competition_id));

drop policy if exists finalists_owner on public.finalist_selections;
create policy finalists_owner on public.finalist_selections
  for all to authenticated
  using (public.ccl_is_owner(competition_id))
  with check (public.ccl_is_owner(competition_id));

drop policy if exists snapshots_owner on public.leaderboard_snapshots;
create policy snapshots_owner on public.leaderboard_snapshots
  for all to authenticated
  using (public.ccl_is_owner(competition_id))
  with check (public.ccl_is_owner(competition_id));

drop policy if exists actions_owner_read on public.host_actions;
create policy actions_owner_read on public.host_actions
  for select to authenticated
  using (public.ccl_is_owner(competition_id));

drop policy if exists actions_owner_insert on public.host_actions;
create policy actions_owner_insert on public.host_actions
  for insert to authenticated
  with check (public.ccl_is_owner(competition_id) and actor = auth.uid());

-- Projector: anyone may READ the published display state; only the owner writes.
drop policy if exists display_public_read on public.display_state;
create policy display_public_read on public.display_state
  for select to anon, authenticated
  using (true);

drop policy if exists display_owner_write on public.display_state;
create policy display_owner_write on public.display_state
  for insert to authenticated
  with check (public.ccl_is_owner(competition_id));

drop policy if exists display_owner_update on public.display_state;
create policy display_owner_update on public.display_state
  for update to authenticated
  using (public.ccl_is_owner(competition_id))
  with check (public.ccl_is_owner(competition_id));

drop policy if exists display_owner_delete on public.display_state;
create policy display_owner_delete on public.display_state
  for delete to authenticated
  using (public.ccl_is_owner(competition_id));

-- Anonymous users get nothing except display_state reads.
revoke all on public.competitions, public.rounds, public.teams, public.scores,
  public.finalist_selections, public.leaderboard_snapshots, public.host_actions from anon;
grant select on public.display_state to anon;

-- ---------------------------------------------------------------------
-- Atomic, idempotent state transitions
-- ---------------------------------------------------------------------

-- Lock a round once every eligible team has a score.
-- Returns 'ok' the first time and 'already' on repeated calls.
create or replace function public.ccl_complete_round(p_competition uuid, p_round int)
returns text
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_comp public.competitions%rowtype;
  v_status text;
  v_missing int;
begin
  select * into v_comp from public.competitions where id = p_competition for update;
  if not found or v_comp.owner_id <> auth.uid() then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  select status into v_status from public.rounds
   where competition_id = p_competition and round_no = p_round for update;
  if v_status = 'completed' then
    return 'already';
  end if;
  if v_status is distinct from 'open' then
    raise exception 'ROUND_NOT_OPEN' using errcode = 'P0001';
  end if;

  if p_round <= 3 then
    select count(*) into v_missing from public.teams t
     where t.competition_id = p_competition
       and not exists (select 1 from public.scores s where s.team_id = t.id and s.round_no = p_round);
  else
    select count(*) into v_missing from public.finalist_selections f
     where f.competition_id = p_competition
       and not exists (select 1 from public.scores s where s.team_id = f.team_id and s.round_no = 4);
  end if;
  if v_missing > 0 then
    raise exception 'MISSING_SCORES: % team(s) have no score', v_missing using errcode = 'P0001';
  end if;

  update public.rounds set status = 'completed', completed_at = now()
   where competition_id = p_competition and round_no = p_round;

  update public.competitions
     set version = version + 1,
         stage = case when p_round = 4 then 'reveal' else stage end
   where id = p_competition;

  insert into public.host_actions (competition_id, action, details)
  values (p_competition, 'round.completed', jsonb_build_object('round', p_round));
  return 'ok';
end $$;

-- Reopen a completed round. If any later stage has started, the caller must
-- pass p_invalidate = true, which deliberately rolls those stages back.
create or replace function public.ccl_reopen_round(p_competition uuid, p_round int, p_invalidate boolean, p_reason text)
returns text
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_comp public.competitions%rowtype;
  v_status text;
  v_downstream boolean;
begin
  select * into v_comp from public.competitions where id = p_competition for update;
  if not found or v_comp.owner_id <> auth.uid() then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'REASON_REQUIRED' using errcode = 'P0001';
  end if;

  select status into v_status from public.rounds where competition_id = p_competition and round_no = p_round;
  if v_status is distinct from 'completed' then
    raise exception 'ROUND_NOT_COMPLETED' using errcode = 'P0001';
  end if;

  select exists (select 1 from public.rounds r where r.competition_id = p_competition
                  and r.round_no > p_round and r.status <> 'locked')
      or (p_round <= 3 and exists (select 1 from public.finalist_selections f where f.competition_id = p_competition))
      or v_comp.stage in ('complete')
    into v_downstream;

  if v_downstream and not p_invalidate then
    raise exception 'DOWNSTREAM_FINALIZED: later stages depend on this round' using errcode = 'P0001';
  end if;

  perform set_config('ccl.bypass', 'on', true);

  if p_round <= 3 then
    delete from public.scores where competition_id = p_competition and round_no = 4;
    delete from public.finalist_selections where competition_id = p_competition;
    delete from public.leaderboard_snapshots
     where competition_id = p_competition
       and (kind in ('shortlist','final')
            or (kind like 'round%' and substring(kind from 6)::int >= p_round));
  else
    delete from public.leaderboard_snapshots where competition_id = p_competition and kind = 'final';
  end if;

  update public.rounds set status = 'locked', completed_at = null
   where competition_id = p_competition and round_no > p_round;
  update public.rounds set status = 'open', completed_at = null
   where competition_id = p_competition and round_no = p_round;

  update public.competitions
     set stage = case when p_round = 4 then 'final' else 'round' || p_round end,
         finalist_count = case when p_round <= 3 then null else finalist_count end,
         settings = case when p_round <= 3
                         then settings - 'finalTieResolution' - 'reveal' - 'shortlistDecision'
                         else settings - 'finalTieResolution' - 'reveal' end,
         version = version + 1
   where id = p_competition;

  update public.display_state
     set mode = 'holding', payload = '{}'::jsonb, held = null, seq = seq + 1, updated_at = now()
   where competition_id = p_competition;

  perform set_config('ccl.bypass', 'off', true);

  insert into public.host_actions (competition_id, action, details)
  values (p_competition, 'round.reopened',
          jsonb_build_object('round', p_round, 'invalidated_downstream', v_downstream, 'reason', p_reason));
  return 'ok';
end $$;

-- Wipe all scoring progress but keep teams and configuration.
create or replace function public.ccl_reset_competition(p_competition uuid)
returns text
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_comp public.competitions%rowtype;
begin
  select * into v_comp from public.competitions where id = p_competition for update;
  if not found or v_comp.owner_id <> auth.uid() then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  perform set_config('ccl.bypass', 'on', true);
  delete from public.scores where competition_id = p_competition;
  delete from public.finalist_selections where competition_id = p_competition;
  delete from public.leaderboard_snapshots where competition_id = p_competition;
  update public.rounds set status = 'locked', completed_at = null where competition_id = p_competition;
  update public.competitions
     set stage = 'setup', finalist_count = null,
         settings = settings - 'shortlistDecision' - 'finalTieResolution' - 'reveal',
         version = version + 1
   where id = p_competition;
  update public.display_state
     set mode = 'welcome', payload = '{}'::jsonb, held = null, timer = '{}'::jsonb, seq = seq + 1, updated_at = now()
   where competition_id = p_competition;
  perform set_config('ccl.bypass', 'off', true);

  insert into public.host_actions (competition_id, action, details)
  values (p_competition, 'competition.reset', '{}'::jsonb);
  return 'ok';
end $$;

grant execute on function public.ccl_complete_round(uuid, int) to authenticated;
grant execute on function public.ccl_reopen_round(uuid, int, boolean, text) to authenticated;
grant execute on function public.ccl_reset_competition(uuid) to authenticated;
revoke execute on function public.ccl_complete_round(uuid, int) from anon;
revoke execute on function public.ccl_reopen_round(uuid, int, boolean, text) from anon;
revoke execute on function public.ccl_reset_competition(uuid) from anon;

-- ---------------------------------------------------------------------
-- Realtime: the projector subscribes to display_state changes.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.display_state;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
