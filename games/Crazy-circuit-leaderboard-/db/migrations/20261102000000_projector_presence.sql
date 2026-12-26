-- Projector heartbeats: lets the host console show "projector connected".
-- Written and read only by the server (no direct role access).
create table if not exists public.projector_heartbeats (
  competition_id uuid not null references public.competitions (id) on delete cascade,
  client_id      text not null check (char_length(client_id) between 8 and 64),
  seen_at        timestamptz not null default now(),
  primary key (competition_id, client_id)
);
alter table public.projector_heartbeats enable row level security;
revoke all on public.projector_heartbeats from anon, authenticated;

-- Sessions older than their expiry are useless; keep the table small.
create index if not exists sessions_expires_idx on auth.sessions (expires_at);
