import { rankEntries, sumScores, tieGroupKey, toCents } from "./ranking";
import {
  DEFAULT_ROUND_NAMES,
  QUALIFYING_ROUNDS,
  EngineError,
  type FinalRow,
  type FinalSnapshot,
  type FinalTieResolutionMap,
  type LeaderboardRow,
  type RoundNo,
  type RoundSnapshot,
  type ScoreMap,
  type ScoringMode,
  type ShortlistDecision,
  type ShortlistRow,
  type ShortlistSnapshot,
  type TeamInput,
  type TiebreakKey,
} from "./types";

export const DEFAULT_SHORTLIST_TIEBREAKERS: TiebreakKey[] = ["r2", "r1"];
export const defaultFinalTiebreakers = (mode: ScoringMode): TiebreakKey[] =>
  mode === "cumulative" ? ["final", "r2", "r1"] : ["qualifying", "r2", "r1"];

const score = (scores: ScoreMap, teamId: string, round: RoundNo): number | null => {
  const v = scores[teamId]?.[round];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};

/** Teams (or finalists) that are still missing a score for a round. */
export function missingScores(teams: readonly TeamInput[], scores: ScoreMap, round: RoundNo): TeamInput[] {
  return teams.filter((t) => score(scores, t.id, round) === null);
}

export function assertComplete(teams: readonly TeamInput[], scores: ScoreMap, round: RoundNo) {
  const missing = missingScores(teams, scores, round);
  if (missing.length > 0) {
    throw new EngineError(
      "MISSING_SCORES",
      `${missing.length} team(s) still need a round ${round} score: ${missing
        .slice(0, 5)
        .map((t) => t.name)
        .join(", ")}${missing.length > 5 ? "…" : ""}`,
    );
  }
}

// ---------------------------------------------------------------------------
// Qualifying round leaderboards (cumulative)
// ---------------------------------------------------------------------------

export function buildRoundSnapshot(args: {
  round: 1 | 2;
  teams: readonly TeamInput[];
  scores: ScoreMap;
  previous?: RoundSnapshot | null;
  roundNames?: Record<RoundNo, string>;
  now?: Date;
}): RoundSnapshot {
  const { round, teams, scores, previous } = args;
  for (let r = 1 as RoundNo; r <= round; r = (r + 1) as RoundNo) assertComplete(teams, scores, r);

  const rounds = [1, 2, 3].filter((r) => r <= round) as RoundNo[];
  const enriched = teams.map((t) => ({
    team: t,
    total: sumScores(rounds.map((r) => score(scores, t.id, r))),
  }));
  const ranked = rankEntries(enriched, {
    id: (e) => e.team.id,
    name: (e) => e.team.name,
    score: (e) => e.total,
  });

  const prevRanks = new Map(previous?.rows.map((r) => [r.teamId, r.rank]) ?? []);
  const rows: LeaderboardRow[] = ranked.map(({ item, rank }) => {
    const prevRank = prevRanks.get(item.team.id) ?? null;
    return {
      teamId: item.team.id,
      name: item.team.name,
      rank,
      prevRank,
      movement: prevRank === null ? null : prevRank - rank,
      r1: score(scores, item.team.id, 1),
      r2: round >= 2 ? score(scores, item.team.id, 2) : null,
      r3: round >= 3 ? score(scores, item.team.id, 3) : null,
      total: item.total,
    };
  });

  return {
    kind: `round${round}` as RoundSnapshot["kind"],
    roundNo: round,
    roundNames: args.roundNames ?? DEFAULT_ROUND_NAMES,
    generatedAt: (args.now ?? new Date()).toISOString(),
    rows,
  };
}

// ---------------------------------------------------------------------------
// Shortlisting
// ---------------------------------------------------------------------------

function tiebreakValue(
  key: TiebreakKey,
  e: { r1: number; r2: number; r3: number; qualifyingTotal: number; finalScore?: number },
): number {
  switch (key) {
    case "r1":
      return e.r1;
    case "r2":
      return e.r2;
    case "r3":
      return e.r3;
    case "qualifying":
      return e.qualifyingTotal;
    case "final":
      return e.finalScore ?? 0;
  }
}

export interface CutoffTie {
  groupKey: string;
  teamIds: string[];
  /** how many of the tied teams can still qualify */
  slots: number;
}

export interface ShortlistPreview {
  rows: ShortlistRow[]; // all teams, best -> worst
  count: number;
  cutoffTie: CutoffTie | null;
  ready: boolean;
}

/**
 * Select the top `count` teams by qualifying total (R1+R2+R3).
 * Ties are broken by the configured round scores (default R3, R2, R1).
 * If teams are STILL tied across the cutoff line, nobody is silently chosen:
 * the preview reports `cutoffTie` and is not `ready` until the host supplies `picks`.
 */
export function previewShortlist(args: {
  teams: readonly TeamInput[];
  scores: ScoreMap;
  decision: ShortlistDecision;
}): ShortlistPreview {
  const { teams, scores, decision } = args;
  const count = Math.floor(decision.count);
  if (!Number.isFinite(count) || count < 1 || count >= teams.length) {
    throw new EngineError(
      "INVALID_FINALIST_COUNT",
      `Finalist count must be between 1 and ${teams.length - 1}.`,
    );
  }
  for (const r of QUALIFYING_ROUNDS) assertComplete(teams, scores, r);

  const entries = teams.map((t) => {
    const r1 = score(scores, t.id, 1)!;
    const r2 = score(scores, t.id, 2)!;
    const r3 = 0; // round 3 is not played
    return { team: t, r1, r2, r3, qualifyingTotal: sumScores([r1, r2]) };
  });

  const configured = decision.tiebreakers.filter((k) => k === "r1" || k === "r2");
  const tiebreakers = configured.length ? configured : DEFAULT_SHORTLIST_TIEBREAKERS;
  const ranked = rankEntries(entries, {
    id: (e) => e.team.id,
    name: (e) => e.team.name,
    score: (e) => e.qualifyingTotal,
    tiebreakers: tiebreakers.map((k) => (e) => tiebreakValue(k, e)),
  });

  // Detect a tie group that straddles the cutoff.
  let cutoffTie: CutoffTie | null = null;
  const groupMembers = new Map<string, string[]>();
  ranked.forEach((r) => {
    if (r.tieGroup) groupMembers.set(r.tieGroup, [...(groupMembers.get(r.tieGroup) ?? []), r.item.team.id]);
  });
  for (const [groupKey, ids] of groupMembers) {
    const first = ranked.find((r) => r.tieGroup === groupKey)!;
    const startIndex = first.rank - 1;
    const endIndex = startIndex + ids.length; // exclusive
    if (startIndex < count && endIndex > count) {
      cutoffTie = { groupKey, teamIds: ids, slots: count - startIndex };
    }
  }

  let picks: Set<string> | null = null;
  if (cutoffTie && decision.picks && decision.picks.length > 0) {
    const valid =
      decision.picks.length === cutoffTie.slots &&
      new Set(decision.picks).size === decision.picks.length &&
      decision.picks.every((id) => cutoffTie!.teamIds.includes(id));
    if (!valid) {
      throw new EngineError(
        "INVALID_TIE_PICKS",
        `Select exactly ${cutoffTie.slots} of the ${cutoffTie.teamIds.length} tied teams.`,
      );
    }
    picks = new Set(decision.picks);
  }

  const qualifiedIds = new Set<string>();
  ranked.forEach((r, index) => {
    const inTie = cutoffTie?.teamIds.includes(r.item.team.id) ?? false;
    if (inTie) {
      if (picks?.has(r.item.team.id)) qualifiedIds.add(r.item.team.id);
    } else if (index < count) {
      qualifiedIds.add(r.item.team.id);
    }
  });

  // Picked teams move ahead of their tied, non-picked peers in display order.
  const ordered = [...ranked].sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    const aq = qualifiedIds.has(a.item.team.id) ? 0 : 1;
    const bq = qualifiedIds.has(b.item.team.id) ? 0 : 1;
    return aq - bq;
  });

  const rows: ShortlistRow[] = ordered.map((r) => ({
    teamId: r.item.team.id,
    name: r.item.team.name,
    qualifyingRank: r.rank,
    r1: r.item.r1,
    r2: r.item.r2,
    r3: r.item.r3,
    qualifyingTotal: r.item.qualifyingTotal,
    qualified: qualifiedIds.has(r.item.team.id),
    inCutoffTie: !!cutoffTie && !picks && cutoffTie.teamIds.includes(r.item.team.id),
  }));

  return { rows, count, cutoffTie, ready: !cutoffTie || !!picks };
}

export function buildShortlistSnapshot(args: {
  teams: readonly TeamInput[];
  scores: ScoreMap;
  decision: ShortlistDecision;
  roundNames?: Record<RoundNo, string>;
  now?: Date;
}): ShortlistSnapshot {
  const preview = previewShortlist(args);
  if (!preview.ready) {
    throw new EngineError("UNRESOLVED_CUTOFF_TIE", "Resolve the tie at the qualification cutoff first.");
  }
  const finalists = preview.rows.filter((r) => r.qualified);
  if (finalists.length !== preview.count) {
    throw new EngineError("SHORTLIST_COUNT_MISMATCH", "Shortlist does not match the requested finalist count.");
  }
  return {
    kind: "shortlist",
    count: preview.count,
    roundNames: args.roundNames ?? DEFAULT_ROUND_NAMES,
    generatedAt: (args.now ?? new Date()).toISOString(),
    finalists,
  };
}

// ---------------------------------------------------------------------------
// Final round
// ---------------------------------------------------------------------------

export interface FinalTieGroup {
  groupKey: string;
  teamIds: string[];
  rank: number;
  resolution: "unresolved" | "manual" | "shared";
}

export interface FinalPreview {
  rows: FinalRow[];
  ties: FinalTieGroup[];
  ready: boolean;
}

export function previewFinal(args: {
  finalists: readonly ShortlistRow[];
  scores: ScoreMap;
  scoringMode: ScoringMode;
  tiebreakers?: TiebreakKey[];
  resolutions?: FinalTieResolutionMap;
  /** set false to only compute (e.g. live preview while scores are being typed) */
  requireComplete?: boolean;
}): FinalPreview {
  const { finalists, scores, scoringMode } = args;
  if (args.requireComplete !== false) {
    assertComplete(
      finalists.map((f, i) => ({ id: f.teamId, name: f.name, order: i })),
      scores,
      4,
    );
  }
  const configured = (args.tiebreakers ?? []).filter((k) => k !== "r3");
  const tiebreakers = configured.length ? configured : defaultFinalTiebreakers(scoringMode);
  const entries = finalists.map((f) => {
    const finalScore = score(scores, f.teamId, 4) ?? 0;
    const grandTotal = sumScores([f.qualifyingTotal, finalScore]);
    return { f, finalScore, grandTotal, rankingScore: scoringMode === "cumulative" ? grandTotal : finalScore };
  });

  const baseOptions = {
    id: (e: (typeof entries)[number]) => e.f.teamId,
    name: (e: (typeof entries)[number]) => e.f.name,
    score: (e: (typeof entries)[number]) => e.rankingScore,
    tiebreakers: tiebreakers.map(
      (k) => (e: (typeof entries)[number]) => tiebreakValue(k, { ...e.f, finalScore: e.finalScore }),
    ),
  };

  // First pass: find genuine ties after configured tie-breakers.
  const firstPass = rankEntries(entries, baseOptions);
  const groups = new Map<string, { ids: string[]; rank: number }>();
  for (const r of firstPass) {
    if (!r.tieGroup) continue;
    const g = groups.get(r.tieGroup) ?? { ids: [], rank: r.rank };
    g.ids.push(r.item.f.teamId);
    groups.set(r.tieGroup, g);
  }

  // Apply host resolutions: manual ordering breaks the tie, "shared" keeps it.
  const manualIndex = new Map<string, number>();
  const ties: FinalTieGroup[] = [];
  for (const [groupKey, g] of groups) {
    const res = args.resolutions?.[groupKey];
    if (res?.mode === "manual") {
      const valid =
        res.order.length === g.ids.length && res.order.every((id) => g.ids.includes(id));
      if (!valid) throw new EngineError("INVALID_TIE_ORDER", "Manual tie order must list every tied team once.");
      res.order.forEach((id, i) => manualIndex.set(id, i));
      ties.push({ groupKey, teamIds: g.ids, rank: g.rank, resolution: "manual" });
    } else if (res?.mode === "shared") {
      ties.push({ groupKey, teamIds: g.ids, rank: g.rank, resolution: "shared" });
    } else {
      ties.push({ groupKey, teamIds: g.ids, rank: g.rank, resolution: "unresolved" });
    }
  }

  const ranked =
    manualIndex.size > 0
      ? rankEntries(entries, { ...baseOptions, manualIndex: (e) => manualIndex.get(e.f.teamId) })
      : firstPass;

  const rows: FinalRow[] = ranked.map(({ item, rank }) => ({
    teamId: item.f.teamId,
    name: item.f.name,
    rank,
    qualifyingRank: item.f.qualifyingRank,
    r1: item.f.r1,
    r2: item.f.r2,
    r3: item.f.r3,
    qualifyingTotal: item.f.qualifyingTotal,
    finalScore: item.finalScore,
    grandTotal: item.grandTotal,
    rankingScore: item.rankingScore,
  }));

  return { rows, ties: ties.sort((a, b) => a.rank - b.rank), ready: ties.every((t) => t.resolution !== "unresolved") };
}

export function buildFinalSnapshot(args: Parameters<typeof previewFinal>[0] & {
  roundNames?: Record<RoundNo, string>;
  now?: Date;
}): FinalSnapshot {
  const preview = previewFinal({ ...args, requireComplete: true });
  if (!preview.ready) {
    throw new EngineError("UNRESOLVED_FINAL_TIE", "Resolve tied final positions before revealing results.");
  }
  return {
    kind: "final",
    scoringMode: args.scoringMode,
    roundNames: args.roundNames ?? DEFAULT_ROUND_NAMES,
    generatedAt: (args.now ?? new Date()).toISOString(),
    rows: preview.rows,
  };
}

export { tieGroupKey, toCents };
