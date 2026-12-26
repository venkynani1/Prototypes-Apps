/**
 * Competition operations. Every function takes a Supabase client that is
 * authenticated as the host, so Row Level Security applies to every query.
 *
 * Rules enforced here AND in the database:
 *  - stages advance in a fixed order and cannot be skipped
 *  - completion actions are idempotent (safe to double-click / retry)
 *  - the projector only ever receives explicitly published payloads
 *  - every leaderboard is computed here, on the server, from stored scores
 */
import type { DbClient } from "@/lib/db/query";
import {
  buildFinalSnapshot,
  buildRoundSnapshot,
  buildShortlistSnapshot,
  DEFAULT_SHORTLIST_TIEBREAKERS,
  previewFinal,
} from "@/lib/engine/leaderboard";
import { finalRevealSteps, type FinalRevealMode } from "@/lib/engine/reveal";
import { nextRoundBlocker } from "@/lib/engine/stage";
import {
  DEFAULT_ROUND_NAMES,
  EngineError,
  type FinalTieResolutionMap,
  type RoundNo,
  type ScoringMode,
  type ShortlistDecision,
  type TiebreakKey,
} from "@/lib/engine/types";
import {
  base,
  championPayload,
  finalistRevealPayload,
  finalRevealPayload,
  leaderboardPayload,
} from "@/lib/display/build";
import type { DisplayMode, DisplaySettings, TimerState } from "@/lib/display/types";
import { loadCompetitionState, type CompetitionSettings, type CompetitionState } from "./load";

export interface Db {
  client: DbClient;
  userId: string;
}

export class OpError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "OpError";
  }
}

const DB_ERRORS: Record<string, string> = {
  MISSING_SCORES: "Every team needs a score before the round can be finished.",
  ROUND_NOT_OPEN: "This round is locked. Reopen it from the dashboard to make corrections.",
  SCORE_OUT_OF_RANGE: "A score is outside the allowed range.",
  NEGATIVE_NOT_ALLOWED: "Negative scores are disabled for this competition.",
  NOT_A_FINALIST: "Only shortlisted teams can receive final-round scores.",
  TEAMS_LOCKED: "Teams can only be changed before the competition starts.",
  DOWNSTREAM_FINALIZED:
    "Later stages already depend on this round. Choose to invalidate them explicitly to reopen it.",
  REASON_REQUIRED: "Please give a reason for the correction (it is kept in the audit log).",
  ROUND_NOT_COMPLETED: "Only completed rounds can be reopened.",
  NOT_FOUND: "Competition not found.",
  teams_unique_name: "Team names must be unique.",
};

/** Convert database / engine errors into friendly OpErrors. */
export function friendly(e: unknown): OpError {
  if (e instanceof OpError) return e;
  if (e instanceof EngineError) return new OpError(e.code, e.message);
  const msg = String((e as { message?: string })?.message ?? e);
  for (const [code, text] of Object.entries(DB_ERRORS)) {
    if (msg.includes(code)) {
      const detail = code === "MISSING_SCORES" || code === "SCORE_OUT_OF_RANGE" ? ` (${msg.split(":").slice(1).join(":").trim()})` : "";
      return new OpError(code, text + (detail === " ()" ? "" : detail));
    }
  }
  return new OpError("UNKNOWN", msg || "Something went wrong.");
}

function check<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw friendly(res.error);
  return res.data;
}

async function audit(db: Db, competitionId: string, action: string, details: Record<string, unknown> = {}) {
  await db.client.from("host_actions").insert({ competition_id: competitionId, actor: db.userId, action, details });
}

export async function loadState(db: Db, id: string): Promise<CompetitionState> {
  const state = await loadCompetitionState(db.client, id);
  if (!state) throw new OpError("NOT_FOUND", "Competition not found.");
  return state;
}

const displayBase = (s: CompetitionState) => base(s.competition.name, s.roundNames);

async function setDisplay(db: Db, id: string, mode: DisplayMode, payload: object, extra: Record<string, unknown> = {}) {
  check(
    await db.client
      .from("display_state")
      .upsert(
        { competition_id: id, mode, payload, held: null, seq: Date.now(), updated_at: new Date().toISOString(), ...extra },
        { onConflict: "competition_id" },
      ),
  );
}

async function patchSettings(db: Db, s: CompetitionState, patch: Partial<CompetitionSettings>, extra: Record<string, unknown> = {}) {
  const settings = { ...s.competition.settings, ...patch };
  check(
    await db.client
      .from("competitions")
      .update({ settings, version: s.competition.version + 1, ...extra })
      .eq("id", s.competition.id),
  );
  return settings;
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

export interface SetupInput {
  name: string;
  teams: Array<{ id?: string; name: string }>;
  roundNames: Record<RoundNo, string>;
  scoringMode: ScoringMode;
  shortlistTiebreakers?: TiebreakKey[];
  finalTiebreakers?: TiebreakKey[];
  isDemo?: boolean;
}

export function validateSetup(input: SetupInput): SetupInput {
  const name = input.name?.trim();
  if (!name) throw new OpError("INVALID", "Give the competition a name.");
  if (name.length > 120) throw new OpError("INVALID", "Competition name is too long.");
  const teams = input.teams.map((t) => ({ ...t, name: t.name.trim().replace(/\s+/g, " ") }));
  if (teams.length < 2 || teams.length > 150) throw new OpError("INVALID", "Between 2 and 150 teams are supported.");
  const seen = new Set<string>();
  teams.forEach((t, i) => {
    if (!t.name) throw new OpError("INVALID", `Team ${i + 1} needs a name.`);
    if (t.name.length > 60) throw new OpError("INVALID", `Team name "${t.name.slice(0, 20)}…" is too long (max 60).`);
    const key = t.name.toLowerCase();
    if (seen.has(key)) throw new OpError("INVALID", `Duplicate team name: ${t.name}`);
    seen.add(key);
  });
  const roundNames = {} as Record<RoundNo, string>;
  for (const n of [1, 2, 3, 4] as RoundNo[]) {
    const rn = (input.roundNames?.[n] ?? "").trim() || DEFAULT_ROUND_NAMES[n];
    if (rn.length > 80) throw new OpError("INVALID", `Round ${n} name is too long.`);
    roundNames[n] = rn;
  }
  if (input.scoringMode !== "cumulative" && input.scoringMode !== "reset")
    throw new OpError("INVALID", "Unknown scoring mode.");
  const keys: TiebreakKey[] = ["r1", "r2", "final", "qualifying"];
  const clean = (arr?: TiebreakKey[]) => (arr ?? []).filter((k, i, a) => keys.includes(k) && a.indexOf(k) === i);
  return {
    ...input,
    name,
    teams,
    roundNames,
    shortlistTiebreakers: clean(input.shortlistTiebreakers),
    finalTiebreakers: clean(input.finalTiebreakers),
  };
}

export async function createCompetition(db: Db, raw: SetupInput): Promise<string> {
  const input = validateSetup(raw);
  const comp = check(
    await db.client
      .from("competitions")
      .insert({
        owner_id: db.userId,
        name: input.name,
        is_demo: !!input.isDemo,
        scoring_mode: input.scoringMode,
        settings: {
          shortlistTiebreakers: input.shortlistTiebreakers?.length ? input.shortlistTiebreakers : DEFAULT_SHORTLIST_TIEBREAKERS,
          finalTiebreakers: input.finalTiebreakers ?? [],
        } satisfies CompetitionSettings,
      })
      .select("id")
      .single(),
  ) as { id: string };
  const id = comp.id;
  check(
    await db.client
      .from("rounds")
      .insert(([1, 2, 3, 4] as RoundNo[]).map((n) => ({ competition_id: id, round_no: n, name: input.roundNames[n] }))),
  );
  check(
    await db.client
      .from("teams")
      .insert(input.teams.map((t, i) => ({ competition_id: id, name: t.name, sort_order: i }))),
  );
  check(
    await db.client.from("display_state").insert({
      competition_id: id,
      mode: "welcome",
      payload: base(input.name, input.roundNames),
      seq: Date.now(),
    }),
  );
  await audit(db, id, "competition.created", { teams: input.teams.length, demo: !!input.isDemo });
  return id;
}

export async function updateSetup(db: Db, id: string, raw: SetupInput) {
  const s = await loadState(db, id);
  if (s.competition.stage !== "setup") throw new OpError("LOCKED", "Setup can only be edited before the competition starts.");
  const input = validateSetup(raw);

  check(
    await db.client
      .from("competitions")
      .update({
        name: input.name,
        scoring_mode: input.scoringMode,
        settings: {
          ...s.competition.settings,
          shortlistTiebreakers: input.shortlistTiebreakers?.length ? input.shortlistTiebreakers : DEFAULT_SHORTLIST_TIEBREAKERS,
          finalTiebreakers: input.finalTiebreakers ?? [],
        },
        version: s.competition.version + 1,
      })
      .eq("id", id)
      .eq("stage", "setup"),
  );
  for (const n of [1, 2, 3, 4] as RoundNo[]) {
    check(
      await db.client
        .from("rounds")
        .upsert({ competition_id: id, round_no: n, name: input.roundNames[n] }, { onConflict: "competition_id,round_no" }),
    );
  }

  // Team diff: delete removed, rename existing, insert new. Renames go through a
  // temporary name first so that swapping two names never trips the unique index.
  const existing = new Map(s.teams.map((t) => [t.id, t]));
  const keepIds = new Set(input.teams.filter((t) => t.id && existing.has(t.id)).map((t) => t.id!));
  const removed = s.teams.filter((t) => !keepIds.has(t.id)).map((t) => t.id);
  if (removed.length) check(await db.client.from("teams").delete().in("id", removed));

  const renamed = input.teams.filter((t) => t.id && existing.has(t.id) && existing.get(t.id)!.name !== t.name);
  for (const t of renamed) {
    check(await db.client.from("teams").update({ name: `__tmp_${t.id}` }).eq("id", t.id!));
  }
  for (const [i, t] of input.teams.entries()) {
    if (t.id && existing.has(t.id)) {
      check(await db.client.from("teams").update({ name: t.name, sort_order: i }).eq("id", t.id));
    }
  }
  const added = input.teams
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => !t.id || !existing.has(t.id))
    .map(({ t, i }) => ({ competition_id: id, name: t.name, sort_order: i }));
  if (added.length) check(await db.client.from("teams").insert(added));

  if (s.display?.mode === "welcome") await setDisplay(db, id, "welcome", base(input.name, input.roundNames));
  await audit(db, id, "setup.updated", { teams: input.teams.length });
}

export async function startCompetition(db: Db, id: string) {
  const s = await loadState(db, id);
  if (s.competition.stage !== "setup") return "already" as const;
  if (s.teams.length < 2) throw new OpError("INVALID", "Add at least two teams first.");
  check(await db.client.from("rounds").update({ status: "open" }).eq("competition_id", id).eq("round_no", 1).eq("status", "locked"));
  check(
    await db.client
      .from("competitions")
      .update({ stage: "round1", version: s.competition.version + 1 })
      .eq("id", id)
      .eq("stage", "setup"),
  );
  await setDisplay(db, id, "starting", { ...displayBase(s), teamCount: s.teams.length });
  await audit(db, id, "competition.started", { teams: s.teams.length });
  return "ok" as const;
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

export interface ScoreEntry {
  teamId: string;
  value: number | null;
}

/** Largest magnitude a single score can have (database numeric(14,2)). */
export const MAX_ABS_SCORE = 1_000_000_000_000;

export function normaliseScore(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).trim());
  if (!Number.isFinite(n)) throw new OpError("INVALID", "Scores must be numbers.");
  // Positive and negative points are allowed with no limit, apart from what
  // the database column can hold (±999,999,999,999.99).
  if (Math.abs(n) >= MAX_ABS_SCORE) throw new OpError("INVALID", "That score is too large to store.");
  return Math.round(n * 100) / 100;
}

export async function saveScores(db: Db, id: string, round: RoundNo, entries: ScoreEntry[]) {
  if (![1, 2, 3, 4].includes(round)) throw new OpError("INVALID", "Unknown round.");
  if (entries.length === 0) return { saved: 0 };
  if (entries.length > 200) throw new OpError("INVALID", "Too many scores in one request.");
  const s = await loadState(db, id);
  const r = s.rounds[round];
  if (r.status !== "open") throw new OpError("ROUND_NOT_OPEN", DB_ERRORS.ROUND_NOT_OPEN);

  const eligible = new Set(round === 4 ? s.finalistIds : s.teams.map((t) => t.id));
  const upserts: Array<{ competition_id: string; team_id: string; round_no: number; value: number }> = [];
  const deletes: string[] = [];
  const changes: Array<{ team: string; from: number | null; to: number | null }> = [];

  for (const e of entries) {
    if (!eligible.has(e.teamId)) throw new OpError("INVALID", "A score was submitted for a team not in this round.");
    const value = normaliseScore(e.value);
    const before = s.scores[e.teamId]?.[round] ?? null;
    if (before === value) continue;
    changes.push({ team: s.teams.find((t) => t.id === e.teamId)?.name ?? e.teamId, from: before, to: value });
    if (value === null) deletes.push(e.teamId);
    else upserts.push({ competition_id: id, team_id: e.teamId, round_no: round, value });
  }

  if (upserts.length) check(await db.client.from("scores").upsert(upserts, { onConflict: "team_id,round_no" }));
  if (deletes.length)
    check(await db.client.from("scores").delete().eq("round_no", round).in("team_id", deletes));

  const corrections = changes.filter((c) => c.from !== null);
  if (corrections.length) await audit(db, id, "scores.corrected", { round, changes: corrections });
  if (changes.length - corrections.length > 0)
    await audit(db, id, "scores.entered", { round, count: changes.length - corrections.length });
  return { saved: changes.length };
}

async function ensureRoundSnapshot(db: Db, s: CompetitionState, round: 1 | 2) {
  const kind = `round${round}` as const;
  if (s.snapshots[kind]) return s.snapshots[kind]!;
  const previous = round > 1 ? s.snapshots[`round${round - 1}` as "round1" | "round2"] ?? null : null;
  const snap = buildRoundSnapshot({ round, teams: s.teams, scores: s.scores, previous, roundNames: s.roundNames });
  check(
    await db.client
      .from("leaderboard_snapshots")
      .upsert({ competition_id: s.competition.id, kind, payload: snap }, { onConflict: "competition_id,kind", ignoreDuplicates: true }),
  );
  return snap;
}

async function tryFinalSnapshot(db: Db, s: CompetitionState, replace = false) {
  if (s.snapshots.final && !replace) return { ready: true, ties: [] as ReturnType<typeof previewFinal>["ties"] };
  const shortlist = s.snapshots.shortlist;
  if (!shortlist) throw new OpError("NO_SHORTLIST", "Finalists have not been confirmed.");
  const args = {
    finalists: shortlist.finalists,
    scores: s.scores,
    scoringMode: s.competition.scoring_mode,
    tiebreakers: s.competition.settings.finalTiebreakers,
    resolutions: s.competition.settings.finalTieResolution,
  };
  const preview = previewFinal(args);
  if (!preview.ready) return { ready: false, ties: preview.ties };
  const snap = buildFinalSnapshot({ ...args, roundNames: s.roundNames });
  check(
    await db.client
      .from("leaderboard_snapshots")
      .upsert(
        { competition_id: s.competition.id, kind: "final", payload: snap },
        { onConflict: "competition_id,kind", ignoreDuplicates: !replace },
      ),
  );
  return { ready: true, ties: preview.ties };
}

/** Finish (lock) a round. Idempotent: repeated calls return "already". */
export async function finishRound(db: Db, id: string, round: RoundNo) {
  const before = await loadState(db, id);
  const expectedStage = round === 4 ? "final" : `round${round}`;
  if (before.competition.stage !== expectedStage && before.rounds[round].status !== "completed")
    throw new OpError("WRONG_STAGE", "This round is not the active stage.");

  const { data, error } = await db.client.rpc("ccl_complete_round", { p_competition: id, p_round: round });
  if (error) throw friendly(error);
  const s = await loadState(db, id);
  if (round === 1 || round === 2) {
    await ensureRoundSnapshot(db, s, round);
    return { status: data as "ok" | "already", finalTies: [] };
  }
  const res = await tryFinalSnapshot(db, s);
  if (data === "ok") await setDisplay(db, id, "final_suspense", { ...displayBase(s), finalistCount: s.finalistIds.length });
  return { status: data as "ok" | "already", finalTies: res.ties.filter((t) => t.resolution === "unresolved") };
}

// ---------------------------------------------------------------------------
// Projector: leaderboards & general controls
// ---------------------------------------------------------------------------

export async function publishLeaderboard(db: Db, id: string, round: 1 | 2, page = 0, view: "table" | "podium" = "table") {
  const s = await loadState(db, id);
  if (s.rounds[round].status !== "completed") throw new OpError("NOT_FINISHED", "Finish the round before displaying it.");
  const snap = await ensureRoundSnapshot(db, s, round);
  await setDisplay(db, id, "leaderboard", leaderboardPayload(displayBase(s), snap, page, view));
  await audit(db, id, "display.leaderboard", { round, page, view });
}

export async function showRoundLive(db: Db, id: string, round: RoundNo) {
  const s = await loadState(db, id);
  if (round === 4) {
    await setDisplay(db, id, "final_live", { ...displayBase(s), finalistCount: s.finalistIds.length });
  } else {
    await setDisplay(db, id, "round_live", { ...displayBase(s), roundNo: round, teamCount: s.teams.length });
  }
}

export async function showScreen(db: Db, id: string, mode: "welcome" | "holding" | "shortlist_suspense" | "final_suspense" | "starting") {
  const s = await loadState(db, id);
  await setDisplay(db, id, mode, {
    ...displayBase(s),
    teamCount: s.teams.length,
    finalistCount: s.competition.finalist_count ?? undefined,
  });
}

export async function emergencyHide(db: Db, id: string) {
  const s = await loadState(db, id);
  const d = s.display;
  if (d && d.mode === "holding") return;
  check(
    await db.client
      .from("display_state")
      .update({
        mode: "holding",
        payload: displayBase(s),
        held: d ? { mode: d.mode, payload: d.payload } : null,
        seq: Date.now(),
        updated_at: new Date().toISOString(),
      })
      .eq("competition_id", id),
  );
  await audit(db, id, "display.emergency_hide", { from: d?.mode ?? null });
}

export async function restoreDisplay(db: Db, id: string) {
  const { data } = await db.client.from("display_state").select("held").eq("competition_id", id).maybeSingle();
  const held = data?.held as { mode: DisplayMode; payload: object } | null;
  if (!held) throw new OpError("NOTHING_HELD", "There is no hidden screen to restore.");
  await setDisplay(db, id, held.mode, held.payload);
  await audit(db, id, "display.restored", { mode: held.mode });
}

export async function setTimer(
  db: Db,
  id: string,
  action: "start" | "pause" | "resume" | "reset" | "hide" | "show",
  opts: { seconds?: number; label?: string } = {},
) {
  const { data } = await db.client.from("display_state").select("timer").eq("competition_id", id).maybeSingle();
  const t: TimerState = { ...((data?.timer as TimerState) ?? {}) };
  const now = Date.now();
  switch (action) {
    case "start": {
      const secs = Math.round(Number(opts.seconds));
      if (!Number.isFinite(secs) || secs < 1 || secs > 24 * 3600) throw new OpError("INVALID", "Timer must be 1 second to 24 hours.");
      Object.assign(t, { durationMs: secs * 1000, endsAt: new Date(now + secs * 1000).toISOString(), running: true, visible: true, remainingMs: secs * 1000 });
      if (opts.label !== undefined) t.label = opts.label.slice(0, 60);
      break;
    }
    case "pause":
      if (t.running && t.endsAt) Object.assign(t, { remainingMs: Math.max(0, Date.parse(t.endsAt) - now), running: false, endsAt: null });
      break;
    case "resume":
      if (!t.running && (t.remainingMs ?? 0) > 0) Object.assign(t, { endsAt: new Date(now + (t.remainingMs ?? 0)).toISOString(), running: true });
      break;
    case "reset":
      Object.assign(t, { running: false, endsAt: null, remainingMs: t.durationMs ?? 0 });
      break;
    case "hide":
      t.visible = false;
      break;
    case "show":
      t.visible = true;
      break;
  }
  check(await db.client.from("display_state").update({ timer: t, updated_at: new Date().toISOString() }).eq("competition_id", id));
  return t;
}

export async function updateDisplaySettings(db: Db, id: string, settings: DisplaySettings) {
  const clean: DisplaySettings = { reducedMotion: !!settings.reducedMotion, sound: !!settings.sound };
  check(await db.client.from("display_state").update({ settings: clean, updated_at: new Date().toISOString() }).eq("competition_id", id));
}

// ---------------------------------------------------------------------------
// Stage progression
// ---------------------------------------------------------------------------

/** Round 1 → Round 2. (After round 2 the competition moves to shortlisting.) */
export async function advanceToNextRound(db: Db, id: string, from: 1) {
  const s = await loadState(db, id);
  const next = 2 as const;
  if (s.competition.stage === `round${next}`) return "already" as const;
  const blocker = nextRoundBlocker({
    stage: s.competition.stage,
    round: from,
    roundStatus: s.rounds[from].status,
    hasSnapshot: !!s.snapshots[`round${from}` as "round1" | "round2"],
  });
  if (blocker) throw new OpError("BLOCKED", blocker);
  check(await db.client.from("rounds").update({ status: "open" }).eq("competition_id", id).eq("round_no", next).eq("status", "locked"));
  check(
    await db.client
      .from("competitions")
      .update({ stage: `round${next}`, version: s.competition.version + 1 })
      .eq("id", id)
      .eq("stage", `round${from}`),
  );
  await setDisplay(db, id, "round_live", { ...displayBase(s), roundNo: next, teamCount: s.teams.length });
  await audit(db, id, "round.opened", { round: next });
  return "ok" as const;
}

export async function beginShortlist(db: Db, id: string) {
  const s = await loadState(db, id);
  if (s.competition.stage === "shortlist") return "already" as const;
  const blocker = nextRoundBlocker({
    stage: s.competition.stage,
    round: 2,
    roundStatus: s.rounds[2].status,
    hasSnapshot: !!s.snapshots.round2,
  });
  if (blocker) throw new OpError("BLOCKED", blocker);
  check(
    await db.client
      .from("competitions")
      .update({ stage: "shortlist", version: s.competition.version + 1 })
      .eq("id", id)
      .eq("stage", "round2"),
  );
  await setDisplay(db, id, "shortlist_suspense", { ...displayBase(s), teamCount: s.teams.length });
  await audit(db, id, "shortlist.started");
  return "ok" as const;
}

export async function confirmShortlist(db: Db, id: string, decision: ShortlistDecision) {
  const s = await loadState(db, id);
  if (s.competition.stage !== "shortlist") throw new OpError("WRONG_STAGE", "Shortlisting is not active.");
  if (s.finalistIds.length > 0 && s.snapshots.shortlist) return "already" as const;

  const tiebreakers = decision.tiebreakers?.length
    ? decision.tiebreakers
    : s.competition.settings.shortlistTiebreakers ?? DEFAULT_SHORTLIST_TIEBREAKERS;
  const clean: ShortlistDecision = {
    count: Math.floor(Number(decision.count)),
    tiebreakers: tiebreakers.filter((k) => k === "r1" || k === "r2"),
    picks: decision.picks?.length ? decision.picks : undefined,
  };
  const snap = buildShortlistSnapshot({ teams: s.teams, scores: s.scores, decision: clean, roundNames: s.roundNames });

  check(
    await db.client.from("finalist_selections").upsert(
      snap.finalists.map((f) => ({
        competition_id: id,
        team_id: f.teamId,
        qualifying_rank: f.qualifyingRank,
        qualifying_total: f.qualifyingTotal,
      })),
      { onConflict: "competition_id,team_id", ignoreDuplicates: true },
    ),
  );
  check(
    await db.client
      .from("leaderboard_snapshots")
      .upsert({ competition_id: id, kind: "shortlist", payload: snap }, { onConflict: "competition_id,kind", ignoreDuplicates: true }),
  );
  await patchSettings(db, s, { shortlistDecision: clean, finalistReveal: { revealed: 0, started: false } }, { finalist_count: snap.count });
  await audit(db, id, "shortlist.confirmed", {
    count: snap.count,
    finalists: snap.finalists.map((f) => f.name),
    manualPicks: clean.picks ?? null,
  });
  return "ok" as const;
}

export async function startFinalistReveal(db: Db, id: string) {
  const s = await loadState(db, id);
  const snap = s.snapshots.shortlist;
  if (!snap) throw new OpError("NO_SHORTLIST", "Confirm the shortlist first.");
  await patchSettings(db, s, { finalistReveal: { revealed: 0, started: true } });
  await setDisplay(db, id, "finalist_reveal", finalistRevealPayload(displayBase(s), snap, 0));
  await audit(db, id, "finalists.reveal_started");
}

/** Reveal the next finalist. `expected` guards against double clicks. */
export async function advanceFinalistReveal(db: Db, id: string, expected: number) {
  const s = await loadState(db, id);
  const snap = s.snapshots.shortlist;
  if (!snap) throw new OpError("NO_SHORTLIST", "Confirm the shortlist first.");
  const current = s.competition.settings.finalistReveal?.revealed ?? 0;
  if (current !== expected) return current;
  const next = Math.min(current + 1, snap.finalists.length);
  if (next === current) return current;
  await patchSettings(db, s, { finalistReveal: { revealed: next, started: true } });
  await setDisplay(db, id, "finalist_reveal", finalistRevealPayload(displayBase(s), snap, next));
  return next;
}

export async function revealAllFinalists(db: Db, id: string) {
  const s = await loadState(db, id);
  const snap = s.snapshots.shortlist;
  if (!snap) throw new OpError("NO_SHORTLIST", "Confirm the shortlist first.");
  await patchSettings(db, s, { finalistReveal: { revealed: snap.finalists.length, started: true } });
  await setDisplay(db, id, "finalist_reveal", finalistRevealPayload(displayBase(s), snap, snap.finalists.length));
}

export async function startFinalRound(db: Db, id: string) {
  const s = await loadState(db, id);
  if (s.competition.stage === "final") return "already" as const;
  if (s.competition.stage !== "shortlist" || !s.snapshots.shortlist || s.finalistIds.length === 0)
    throw new OpError("BLOCKED", "Confirm the finalists before starting the final round.");
  check(await db.client.from("rounds").update({ status: "open" }).eq("competition_id", id).eq("round_no", 4).eq("status", "locked"));
  check(
    await db.client
      .from("competitions")
      .update({ stage: "final", version: s.competition.version + 1 })
      .eq("id", id)
      .eq("stage", "shortlist"),
  );
  await setDisplay(db, id, "final_live", { ...displayBase(s), finalistCount: s.finalistIds.length });
  await audit(db, id, "final.started");
  return "ok" as const;
}

export async function resolveFinalTies(db: Db, id: string, resolutions: FinalTieResolutionMap) {
  const s = await loadState(db, id);
  if (s.rounds[4].status !== "completed") throw new OpError("BLOCKED", "Complete the final round first.");
  if (s.competition.settings.reveal) throw new OpError("BLOCKED", "The reveal has already started.");
  const settings = await patchSettings(db, s, { finalTieResolution: resolutions });
  const fresh: CompetitionState = { ...s, competition: { ...s.competition, settings } };
  const res = await tryFinalSnapshot(db, fresh, true);
  await audit(db, id, "final.ties_resolved", { resolutions });
  return res;
}

// ---------------------------------------------------------------------------
// Grand finale reveal
// ---------------------------------------------------------------------------

export async function startFinalReveal(db: Db, id: string, mode: FinalRevealMode) {
  const s = await loadState(db, id);
  if (s.competition.stage !== "reveal" && s.competition.stage !== "complete")
    throw new OpError("BLOCKED", "Complete the final round first.");
  const snap = s.snapshots.final;
  if (!snap) throw new OpError("BLOCKED", "Final results are not ready — resolve any tied positions first.");
  if (!["one_by_one", "all", "podium"].includes(mode)) throw new OpError("INVALID", "Unknown reveal mode.");
  await patchSettings(db, s, { reveal: { mode, stepIndex: -1, championRevealed: false } });
  await setDisplay(db, id, "final_reveal", finalRevealPayload(displayBase(s), snap, mode, -1));
  await audit(db, id, "reveal.started", { mode });
}

export async function advanceFinalReveal(db: Db, id: string, expected: number) {
  const s = await loadState(db, id);
  const snap = s.snapshots.final;
  const r = s.competition.settings.reveal;
  if (!snap || !r) throw new OpError("BLOCKED", "Start the reveal first.");
  if (r.stepIndex !== expected) return r.stepIndex;
  const steps = finalRevealSteps(snap, r.mode);
  if (r.stepIndex + 1 >= steps.length) return r.stepIndex;
  const next = r.stepIndex + 1;
  await patchSettings(db, s, { reveal: { ...r, stepIndex: next } });
  await setDisplay(db, id, "final_reveal", finalRevealPayload(displayBase(s), snap, r.mode, next));
  return next;
}

export async function revealChampion(db: Db, id: string) {
  const s = await loadState(db, id);
  const snap = s.snapshots.final;
  const r = s.competition.settings.reveal;
  if (!snap || !r) throw new OpError("BLOCKED", "Start the reveal first.");
  const steps = finalRevealSteps(snap, r.mode);
  if (r.stepIndex < steps.length - 1) throw new OpError("BLOCKED", "Reveal the remaining positions before the champion.");
  await patchSettings(db, s, { reveal: { ...r, championRevealed: true } }, { stage: "complete" });
  await setDisplay(db, id, "champion", championPayload(displayBase(s), snap, 0));
  await audit(db, id, "reveal.champion", { champions: snap.rows.filter((x) => x.rank === 1).map((x) => x.name) });
}

export async function replayCelebration(db: Db, id: string) {
  const s = await loadState(db, id);
  const snap = s.snapshots.final;
  if (!snap || !s.competition.settings.reveal?.championRevealed) throw new OpError("BLOCKED", "Reveal the champion first.");
  const prev = s.display?.mode === "champion" ? Number((s.display.payload as { replay?: number }).replay ?? 0) : 0;
  await setDisplay(db, id, "champion", championPayload(displayBase(s), snap, prev + 1));
}

// ---------------------------------------------------------------------------
// Corrections, reset, archive
// ---------------------------------------------------------------------------

export async function reopenRound(db: Db, id: string, round: RoundNo, invalidate: boolean, reason: string) {
  const { error } = await db.client.rpc("ccl_reopen_round", {
    p_competition: id,
    p_round: round,
    p_invalidate: invalidate,
    p_reason: reason.slice(0, 500),
  });
  if (error) throw friendly(error);
}

export async function resetCompetition(db: Db, id: string) {
  const { error } = await db.client.rpc("ccl_reset_competition", { p_competition: id });
  if (error) throw friendly(error);
}

export async function setArchived(db: Db, id: string, archived: boolean) {
  check(await db.client.from("competitions").update({ archived }).eq("id", id));
  await audit(db, id, archived ? "competition.archived" : "competition.unarchived");
}

export async function deleteCompetition(db: Db, id: string) {
  check(await db.client.from("competitions").delete().eq("id", id));
}
