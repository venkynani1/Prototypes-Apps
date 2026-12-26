export type RoundNo = 1 | 2 | 3 | 4;
/**
 * Competition format: two qualifying rounds, then a shortlist based on the
 * cumulative total after round 2, then the final round (stored as round 4).
 * Round 3 is not played.
 */
export const QUALIFYING_ROUNDS = [1, 2] as const;
export const LAST_QUALIFYING_ROUND = 2 as const;
export const FINAL_ROUND = 4 as const;
/** Rounds that are actually played, in order. */
export const PLAYED_ROUNDS = [1, 2, 4] as const;
export type QualifyingRound = (typeof QUALIFYING_ROUNDS)[number];

export type Stage =
  | "setup"
  | "round1"
  | "round2"
  | "round3"
  | "shortlist"
  | "final"
  | "reveal"
  | "complete";

export const STAGE_ORDER: Stage[] = [
  "setup",
  "round1",
  "round2",
  "round3",
  "shortlist",
  "final",
  "reveal",
  "complete",
];

export type RoundStatus = "locked" | "open" | "completed";
export type ScoringMode = "cumulative" | "reset";

/** Official round names. Used as defaults everywhere (UI, seeds, exports). */
export const DEFAULT_ROUND_NAMES: Record<RoundNo, string> = {
  1: "Doodle Decode",
  2: "Convince the Captain",
  3: "Not used",
  4: "Order of Minds",
};

export interface TeamInput {
  id: string;
  name: string;
  order: number;
}

/** team id -> round -> score. A missing key means "no score entered" (distinct from 0). */
export type ScoreMap = Record<string, Partial<Record<RoundNo, number>>>;

export type TiebreakKey = "r1" | "r2" | "r3" | "final" | "qualifying";

export interface LeaderboardRow {
  teamId: string;
  name: string;
  rank: number;
  prevRank: number | null;
  /** positive = climbed, negative = dropped, 0 = unchanged, null = first board */
  movement: number | null;
  r1: number | null;
  r2: number | null;
  r3: number | null;
  total: number;
}

export interface RoundSnapshot {
  kind: "round1" | "round2" | "round3";
  roundNo: 1 | 2 | 3;
  roundNames: Record<RoundNo, string>;
  generatedAt: string;
  rows: LeaderboardRow[];
}

export interface ShortlistRow {
  teamId: string;
  name: string;
  qualifyingRank: number;
  r1: number;
  r2: number;
  r3: number;
  qualifyingTotal: number;
  qualified: boolean;
  /** true if this team is part of an unresolved tie at the cutoff */
  inCutoffTie: boolean;
}

export interface ShortlistSnapshot {
  kind: "shortlist";
  count: number;
  roundNames: Record<RoundNo, string>;
  generatedAt: string;
  finalists: ShortlistRow[]; // ordered best -> worst
}

export interface FinalRow {
  teamId: string;
  name: string;
  rank: number;
  qualifyingRank: number;
  r1: number;
  r2: number;
  r3: number;
  qualifyingTotal: number;
  finalScore: number;
  grandTotal: number;
  /** what the ranking is based on (grandTotal in cumulative, finalScore in reset) */
  rankingScore: number;
}

export interface FinalSnapshot {
  kind: "final";
  scoringMode: ScoringMode;
  roundNames: Record<RoundNo, string>;
  generatedAt: string;
  rows: FinalRow[]; // ordered best -> worst
}

export type TieResolution = { mode: "manual"; order: string[] } | { mode: "shared" };

export interface ShortlistDecision {
  count: number;
  tiebreakers: TiebreakKey[];
  /** team ids chosen by the host from an unresolved cutoff tie */
  picks?: string[];
}

export interface FinalTieResolutionMap {
  [groupKey: string]: TieResolution;
}

export class EngineError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "EngineError";
  }
}
