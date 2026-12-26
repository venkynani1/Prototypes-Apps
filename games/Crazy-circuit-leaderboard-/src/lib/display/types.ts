import type { RoundNo } from "@/lib/engine/types";

/**
 * Everything the projector can show. The projector only ever receives these
 * payloads — never raw scores — so unpublished results cannot leak.
 */
export type DisplayMode =
  | "welcome"
  | "starting"
  | "round_live"
  | "leaderboard"
  | "holding"
  | "shortlist_suspense"
  | "finalist_reveal"
  | "final_live"
  | "final_suspense"
  | "final_reveal"
  | "champion";

export interface DisplayBase {
  competitionName: string;
  roundNames: Record<RoundNo, string>;
}

export interface PublicLeaderboardRow {
  teamId: string;
  name: string;
  rank: number;
  movement: number | null;
  r1: number | null;
  r2: number | null;
  r3: number | null;
  total: number;
}

export interface LeaderboardPayload extends DisplayBase {
  roundNo: 1 | 2 | 3;
  rows: PublicLeaderboardRow[];
  page: number;
  pageSize: number;
  view: "table" | "podium";
}

export interface RoundLivePayload extends DisplayBase {
  roundNo: RoundNo;
  teamCount: number;
}

export interface StartingPayload extends DisplayBase {
  teamCount: number;
}

export interface PublicFinalistRow {
  teamId: string;
  name: string;
  qualifyingRank: number;
  qualifyingTotal: number;
}

export interface FinalistRevealPayload extends DisplayBase {
  total: number;
  revealed: PublicFinalistRow[]; // in reveal order (lowest qualifier first)
}

export interface PublicFinalRow {
  teamId: string;
  name: string;
  rank: number;
  qualifyingTotal: number;
  finalScore: number;
  grandTotal: number;
  rankingScore: number;
}

export interface FinalRevealPayload extends DisplayBase {
  phase: "suspense" | "ranking";
  scoringMode: "cumulative" | "reset";
  total: number; // number of finalists
  championCount: number;
  revealed: PublicFinalRow[]; // worst first
  step: number;
}

export interface ChampionPayload extends DisplayBase {
  scoringMode: "cumulative" | "reset";
  champions: PublicFinalRow[];
  standings: PublicFinalRow[]; // full final standings (now fully published)
  replay: number;
}

export interface SimplePayload extends DisplayBase {
  teamCount?: number;
  finalistCount?: number;
}

export type DisplayPayload =
  | ({ mode: "welcome" } & SimplePayload)
  | ({ mode: "starting" } & StartingPayload)
  | ({ mode: "round_live" } & RoundLivePayload)
  | ({ mode: "leaderboard" } & LeaderboardPayload)
  | ({ mode: "holding" } & SimplePayload)
  | ({ mode: "shortlist_suspense" } & SimplePayload)
  | ({ mode: "finalist_reveal" } & FinalistRevealPayload)
  | ({ mode: "final_live" } & SimplePayload)
  | ({ mode: "final_suspense" } & SimplePayload)
  | ({ mode: "final_reveal" } & FinalRevealPayload)
  | ({ mode: "champion" } & ChampionPayload);

export interface TimerState {
  label?: string;
  durationMs?: number;
  /** ISO time the timer reaches zero while running */
  endsAt?: string | null;
  /** remaining ms while paused */
  remainingMs?: number;
  running?: boolean;
  visible?: boolean;
}

export interface DisplaySettings {
  reducedMotion?: boolean;
  sound?: boolean;
}

export interface DisplayStateRow {
  competition_id: string;
  mode: DisplayMode;
  payload: Record<string, unknown>;
  timer: TimerState;
  settings: DisplaySettings;
  held?: { mode: DisplayMode; payload: Record<string, unknown> } | null;
  seq: number;
  updated_at: string;
}

export const PROJECTOR_PAGE_SIZE = 10;

export function toDisplayPayload(row: Pick<DisplayStateRow, "mode" | "payload">): DisplayPayload {
  return { ...(row.payload as object), mode: row.mode } as DisplayPayload;
}
