import type { DbClient } from "@/lib/db/query";
import {
  DEFAULT_ROUND_NAMES,
  type FinalSnapshot,
  type FinalTieResolutionMap,
  type RoundNo,
  type RoundSnapshot,
  type RoundStatus,
  type ScoreMap,
  type ScoringMode,
  type ShortlistDecision,
  type ShortlistSnapshot,
  type Stage,
  type TeamInput,
  type TiebreakKey,
} from "@/lib/engine/types";
import type { FinalRevealMode } from "@/lib/engine/reveal";
import type { DisplayStateRow } from "@/lib/display/types";

export interface CompetitionSettings {
  shortlistTiebreakers?: TiebreakKey[];
  finalTiebreakers?: TiebreakKey[];
  shortlistDecision?: ShortlistDecision;
  finalTieResolution?: FinalTieResolutionMap;
  reveal?: { mode: FinalRevealMode; stepIndex: number; championRevealed?: boolean };
  finalistReveal?: { revealed: number; started: boolean };
}

export interface CompetitionRow {
  id: string;
  owner_id: string;
  name: string;
  is_demo: boolean;
  stage: Stage;
  scoring_mode: ScoringMode;
  allow_negative: boolean;
  /** legacy, always null: scores are unlimited and may be negative */
  min_score: number | null;
  max_score: number | null;
  finalist_count: number | null;
  settings: CompetitionSettings;
  version: number;
  archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface RoundRow {
  round_no: RoundNo;
  name: string;
  status: RoundStatus;
  completed_at: string | null;
}

export interface Snapshots {
  round1?: RoundSnapshot;
  round2?: RoundSnapshot;
  round3?: RoundSnapshot;
  shortlist?: ShortlistSnapshot;
  final?: FinalSnapshot;
}

export interface CompetitionState {
  competition: CompetitionRow;
  rounds: Record<RoundNo, RoundRow>;
  roundNames: Record<RoundNo, string>;
  teams: TeamInput[];
  scores: ScoreMap;
  finalistIds: string[];
  snapshots: Snapshots;
  display: DisplayStateRow | null;
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export function normaliseCompetition(row: Record<string, unknown>): CompetitionRow {
  return {
    ...(row as unknown as CompetitionRow),
    min_score: row.min_score === null || row.min_score === undefined ? null : Number(row.min_score),
    max_score: row.max_score === null || row.max_score === undefined ? null : Number(row.max_score),
    settings: (row.settings ?? {}) as CompetitionSettings,
  };
}

export async function loadCompetitionState(client: DbClient, id: string): Promise<CompetitionState | null> {
  const [comp, rounds, teams, scores, finalists, snaps, display] = await Promise.all([
    client.from("competitions").select("*").eq("id", id).maybeSingle(),
    client.from("rounds").select("round_no,name,status,completed_at").eq("competition_id", id),
    client.from("teams").select("id,name,sort_order").eq("competition_id", id).order("sort_order").order("created_at"),
    client.from("scores").select("team_id,round_no,value").eq("competition_id", id),
    client.from("finalist_selections").select("team_id,qualifying_rank").eq("competition_id", id).order("qualifying_rank"),
    client.from("leaderboard_snapshots").select("kind,payload").eq("competition_id", id),
    client.from("display_state").select("*").eq("competition_id", id).maybeSingle(),
  ]);
  for (const r of [comp, rounds, teams, scores, finalists, snaps, display]) if (r.error) throw r.error;
  if (!comp.data) return null;

  const roundMap = {} as Record<RoundNo, RoundRow>;
  for (const n of [1, 2, 3, 4] as RoundNo[]) {
    roundMap[n] = { round_no: n, name: DEFAULT_ROUND_NAMES[n], status: "locked", completed_at: null };
  }
  for (const r of rounds.data ?? []) roundMap[r.round_no as RoundNo] = r as RoundRow;
  const roundNames = Object.fromEntries(
    ([1, 2, 3, 4] as RoundNo[]).map((n) => [n, roundMap[n].name]),
  ) as Record<RoundNo, string>;

  const scoreMap: ScoreMap = {};
  for (const s of scores.data ?? []) {
    (scoreMap[s.team_id as string] ??= {})[s.round_no as RoundNo] = num(s.value)!;
  }

  const snapshots: Snapshots = {};
  for (const s of snaps.data ?? []) (snapshots as Record<string, unknown>)[s.kind as string] = s.payload;

  return {
    competition: normaliseCompetition(comp.data),
    rounds: roundMap,
    roundNames,
    teams: (teams.data ?? []).map((t: Record<string, unknown>, i: number) => ({ id: t.id as string, name: t.name as string, order: (t.sort_order as number) ?? i })),
    scores: scoreMap,
    finalistIds: (finalists.data ?? []).map((f: Record<string, unknown>) => f.team_id as string),
    snapshots,
    display: (display.data as DisplayStateRow | null) ?? null,
  };
}

