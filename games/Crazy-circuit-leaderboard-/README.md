# CRAZY CIRCUIT LEADERBOARD

**Every Point Changes Everything.**

A host-controlled live competition system: register teams, score two qualifying rounds, shortlist finalists, run the final round and reveal the champion on a projector — with no spreadsheets, slides or manual maths.

| Stage | Name |
| --- | --- |
| Round 1 | **Doodle Decode** |
| Round 2 | **Convince the Captain** |
| Final round (shortlisted teams only) | **Order of Minds** |

Round names are used consistently in the host console, navigation, projector, leaderboards, seed data and CSV exports (and can be renamed per competition during setup).

---

## How the show runs

**Scoring is open:** any number of points per round, positive or negative (minus points), with no upper limit — e.g. `150`, `0`, `-25`, `12.5`. Type a minus sign or tap **±** next to a score.

1. **Setup** — enter the number of teams (2–150), name them (or paste a list), confirm round names and scoring mode (cumulative by default, or finalists restart at zero).
2. **Doodle Decode** — type scores (autosaved), **Finish Round 1**, then **Display Round 1 Leaderboard**.
3. **Convince the Captain** — same flow; the projector shows the cumulative leaderboard with ↑/↓ movement.
4. **Shortlisting** — choose how many teams advance. The top teams by the cumulative total after round 2 (R1 + R2) are selected; cutoff ties are broken by Round 2 → Round 1 (configurable) and anything still tied **must be decided by the host** — nothing is chosen silently. Then reveal finalists one by one (manual or auto).
5. **Order of Minds (final round)** — only finalists can be scored. Grand total = R1 + R2 + final (or the final score alone if “finalists start at zero” was chosen). **Complete Final Round** locks results; the projector stays in suspense.
6. **Champion reveal** — suspense lines, 5‑4‑3‑2‑1 countdown, positions revealed lowest-first (one by one, podium, or all at once), then **Reveal Champion** for the full-screen celebration. Unbreakable final ties require an explicit host decision (set the order, or share the position) — the champion is never random.

The projector (`/display`) only ever shows what the host has published.

## Architecture

```
Next.js 16 (App Router, TypeScript) ── Vercel
├── /                       landing page
├── /login                  host sign-in (first visit on a fresh database: create the host account)
├── /host                   command center (status, leader, projector preview, timer, rounds, exports, audit log)
├── /host/setup             setup wizard
├── /host/round/[1|2]       qualifying-round scoring + leaderboard publishing
├── /host/shortlist         finalist selection + finalist reveal
├── /host/final             final round (Order of Minds) scoring
├── /host/results           tie decisions + cinematic reveal controls + exports
├── /display?c=<id>         read-only projector (16:9, full screen, live sync)
├── /api/display            public projector feed (published state only)
├── /api/display/presence   host-only “projector connected” count
└── /api/export/[id]        CSV exports (host session required)

PostgreSQL (Neon free tier on Vercel, or any Postgres 14+)
├── db/migrations           applied automatically before every build (scripts/migrate.mjs)
├── Tables                  competitions, teams, rounds, scores, finalist_selections,
│                           leaderboard_snapshots, display_state, host_actions,
│                           projector_heartbeats, auth.users, auth.sessions
├── Row Level Security      each request runs as role `authenticated` with the host's id
│                           (or `anon` for the projector), so the database itself enforces
│                           that hosts only see their own data and the public only sees
│                           display_state
├── Triggers                scores only writable while their round is open,
│                           and (final round) only for finalists; teams locked after setup
└── Functions               ccl_complete_round / ccl_reopen_round / ccl_reset_competition
                            (atomic + idempotent)
```

Key design decisions

- **One authoritative state.** Leaderboards are computed on the server from stored scores (`src/lib/engine`) when a round is finished and frozen as `leaderboard_snapshots`. The host console and projector both render the same snapshot, so totals can never differ.
- **Publishing is explicit.** `display_state` is the only data the projector can read; payloads contain only what has been revealed (e.g. the champion is not in the payload until **Reveal Champion**).
- **Live sync without extra services.** The projector polls `/api/display` about once a second and recovers on its own after a refresh or network drop. Heartbeats drive the “projector connected” badge.
- **Idempotent transitions.** Finishing a round twice returns `already`; reveal steps carry the expected step number so double clicks are ignored; stages can't be skipped.
- **Safe corrections.** Completed rounds can be reopened with a mandatory reason (audit-logged). If later stages depend on the round, the host must explicitly invalidate them; leaderboards are then recalculated.
- **Resilient scoring.** Autosave with debounce, explicit **Save scores**, offline queue in `localStorage`, recovery after refresh, `beforeunload` guard. Blank = missing, `0` = a real score.
- **Integer-cent arithmetic** for totals, competition ranking (1, 2, 2, 4) for ties.

## Local setup

Requirements: Node.js 20.9+ (22 recommended) and any PostgreSQL 14+ database (a free Neon database works; so does local Docker `postgres:16`).

```bash
git clone https://github.com/venkynani1/Crazy-circuit-leaderboard-.git
cd Crazy-circuit-leaderboard-
npm install
cp .env.example .env.local   # set DATABASE_URL
npm run db:migrate           # creates tables, roles, policies (also runs automatically on build)
npm run dev                  # http://localhost:3000
```

Open `/login`. On an empty database it shows **Create the host account**; the first account becomes the host and sign-up closes. Open the projector with **Open projector** (`/display?c=<competition id>`) and press **F** for full screen.

### Demo mode

- In the app: **Create demo competition** (dashboard) builds a separate demo with 20 teams, two completed qualifying rounds, five finalists and final-round scores — ready for the champion reveal. It never touches real competitions.
- From the CLI: set `DEMO_HOST_EMAIL` / `DEMO_HOST_PASSWORD` (the account is created if missing), then `npm run seed:demo`.

### Host accounts

The first account can be created from the login page. To add a host or reset a password on a deployed site, add two environment variables in Vercel (**Settings → Environment Variables**) and redeploy:

| Key | Value |
| --- | --- |
| `HOST_EMAIL` | the login email, e.g. `dd@gmail.com` |
| `HOST_PASSWORD` | the password (mark it **Sensitive**) |

Every build then makes sure that account exists with that password. Remove the variables afterwards if you like; the account stays.

## Deploy to Vercel (automatic, free)

**One time, in the Vercel dashboard:**

1. **Add New → Project → Import** `venkynani1/Crazy-circuit-leaderboard-` → **Deploy**. (Before a database exists the site shows “Connect a database to continue”.)
2. In the project: **Storage → Create Database → Neon** → choose the **Free** plan → connect it to the project (Production + Preview). Vercel adds `DATABASE_URL` and `DATABASE_URL_UNPOOLED` automatically.
3. **Deployments → ⋯ → Redeploy**.

**Then everything is automatic:**

- Every build runs `scripts/migrate.mjs`, which applies new files in `db/migrations` (tracked in `ccl_schema_migrations`, each in a transaction). No SQL to paste.
- Visit `/login` → **Create the host account** (first time only).
- Every `git push` to `main` deploys to production; other branches get preview URLs.

Any other Postgres works the same way — just add `DATABASE_URL` (and optionally a direct `DATABASE_URL_UNPOOLED` for migrations) to the Vercel project.

On event day: host console on a laptop/tablet/phone, `/display?c=<id>` full screen on the projector or LED wall.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Apply pending migrations (if a database URL is set), then production build / server |
| `npm run db:migrate` | Apply pending migrations to `DATABASE_URL` |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |
| `npm test` | Unit + database tests (Vitest) |
| `npm run test:e2e` | Playwright end-to-end tests |
| `npm run seed:demo` | Create a demo competition |

## Tests

- `tests/unit/engine.test.ts` — ranking, cumulative totals, movement, zero vs missing, negative scores, 150 teams, cutoff ties (tie-breakers and mandatory host picks), cumulative vs reset final scoring, unbreakable final ties (manual / shared), reveal sequencing, CSV formatting.
- `tests/db/schema.test.ts` — runs the **real migrations** in PGlite (Postgres in WASM): RLS isolation between hosts, anonymous access limited to `display_state`, open (negative / large) scoring, round and finalist triggers, idempotent completion, reopen rules, reset, cascades.
- `tests/db/flow.test.ts` — drives every server operation the UI uses through a full competition (setup → 3 rounds → shortlist → finale → reveal) against the real schema, including duplicate clicks, corrections, emergency hide/restore, “nothing unpublished on the projector”, exports, timer, demo mode, reopen-with-invalidation, 150 teams and negative scores.
- `e2e/public.spec.ts` — public pages, host route protection, export API protection, projector has no controls.
- `tests/db/driver.test.ts` — the production path end to end: runs `scripts/migrate.mjs` over the Postgres wire protocol (twice, to prove it is idempotent), then plays a whole demo competition through `postgres.js` with per-request role switching, checking RLS for anonymous users and other hosts.
- `e2e/competition-flow.spec.ts` — the complete browser flow with a host tab and a projector tab (including projector refreshes and CSV export). Needs a running app with a database and `DEMO_HOST_EMAIL` / `DEMO_HOST_PASSWORD` (set `E2E_BASE_URL` to test a deployment); skipped otherwise.

## Keyboard shortcuts

| Where | Keys | Action |
| --- | --- | --- |
| Score entry | Enter / ↓, ↑ | Next / previous team |
| Score entry | Ctrl/⌘ + S | Save scores |
| Any host page | Shift + H | Emergency hide (projector → holding screen) |
| Finalist reveal | Space / → | Reveal next finalist |
| Winner reveal | Shift + N | Reveal next position |
| Projector | F | Full screen |

## Accessibility & presentation

- Projector renders on a fixed 1920×1080 canvas scaled to any screen — no scrolling during reveals; large teams are paged 10 per screen under host control.
- Reduced-motion toggle for the projector (and the OS setting is respected everywhere).
- Sound effects are synthesised in the browser (original, royalty-free); off by default, with a one-click “Enable sound” on the projector (browsers require a click before playing audio).
- Countdown timer controlled from the dashboard appears in the projector corner.

## Security notes

- Host pages, actions and exports validate the session server-side; sessions are random 256-bit tokens stored hashed (SHA-256) with a 14-day expiry, in an httpOnly cookie. Passwords are hashed with scrypt.
- Every database query runs as a restricted role (`authenticated` with the host's id, or `anon` for the projector), so Row Level Security in Postgres enforces data isolation even if application code had a bug.
- The projector can read nothing but `display_state` — only what the host has published.
- Sign-up exists only while the database has no host account.
- CSV exports neutralise spreadsheet formula injection in team names.
