import {
  championRows,
  finalistRevealOrder,
  finalRevealOrder,
  finalRevealSteps,
  type FinalRevealMode,
} from "@/lib/engine/reveal";
import type { FinalRow, FinalSnapshot, RoundNo, RoundSnapshot, ShortlistSnapshot } from "@/lib/engine/types";
import {
  PROJECTOR_PAGE_SIZE,
  type ChampionPayload,
  type DisplayBase,
  type FinalistRevealPayload,
  type FinalRevealPayload,
  type LeaderboardPayload,
  type PublicFinalRow,
} from "./types";

export function base(competitionName: string, roundNames: Record<RoundNo, string>): DisplayBase {
  return { competitionName, roundNames };
}

export function leaderboardPayload(
  b: DisplayBase,
  snap: RoundSnapshot,
  page = 0,
  view: "table" | "podium" = "table",
): LeaderboardPayload {
  const pages = Math.max(1, Math.ceil(snap.rows.length / PROJECTOR_PAGE_SIZE));
  return {
    ...b,
    roundNo: snap.roundNo,
    rows: snap.rows.map((r) => ({
      teamId: r.teamId,
      name: r.name,
      rank: r.rank,
      movement: r.movement,
      r1: r.r1,
      r2: r.r2,
      r3: r.r3,
      total: r.total,
    })),
    page: Math.min(Math.max(0, page), pages - 1),
    pageSize: PROJECTOR_PAGE_SIZE,
    view,
  };
}

export function finalistRevealPayload(b: DisplayBase, snap: ShortlistSnapshot, revealed: number): FinalistRevealPayload {
  const order = finalistRevealOrder(snap);
  return {
    ...b,
    total: order.length,
    revealed: order.slice(0, Math.max(0, Math.min(revealed, order.length))).map((r) => ({
      teamId: r.teamId,
      name: r.name,
      qualifyingRank: r.qualifyingRank,
      qualifyingTotal: r.qualifyingTotal,
    })),
  };
}

const publicFinal = (r: FinalRow): PublicFinalRow => ({
  teamId: r.teamId,
  name: r.name,
  rank: r.rank,
  qualifyingTotal: r.qualifyingTotal,
  finalScore: r.finalScore,
  grandTotal: r.grandTotal,
  rankingScore: r.rankingScore,
});

/**
 * stepIndex -1 = suspense intro; 0..n-1 = ranking steps. Only revealed rows are
 * included so the champion can never be read from the projector early.
 */
export function finalRevealPayload(
  b: DisplayBase,
  snap: FinalSnapshot,
  mode: FinalRevealMode,
  stepIndex: number,
): FinalRevealPayload {
  const steps = finalRevealSteps(snap, mode);
  const order = finalRevealOrder(snap).filter((r) => r.rank !== 1);
  const count = stepIndex < 0 ? 0 : steps[Math.min(stepIndex, steps.length - 1)] ?? 0;
  return {
    ...b,
    phase: stepIndex < 0 ? "suspense" : "ranking",
    scoringMode: snap.scoringMode,
    total: snap.rows.length,
    championCount: championRows(snap).length,
    revealed: order.slice(0, count).map(publicFinal),
    step: stepIndex,
  };
}

export function championPayload(b: DisplayBase, snap: FinalSnapshot, replay = 0): ChampionPayload {
  return {
    ...b,
    scoringMode: snap.scoringMode,
    champions: championRows(snap).map(publicFinal),
    standings: snap.rows.map(publicFinal),
    replay,
  };
}
