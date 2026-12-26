import { STAGE_ORDER, type RoundNo, type RoundStatus, type Stage } from "./types";

export type TrackerStep = "SETUP" | "ROUND 1" | "ROUND 2" | "SHORTLIST" | "FINAL" | "REVEAL";
export type StepState = "locked" | "active" | "completed";

export const TRACKER_STEPS: { key: TrackerStep; stage: Stage; href: string }[] = [
  { key: "SETUP", stage: "setup", href: "/host/setup" },
  { key: "ROUND 1", stage: "round1", href: "/host/round/1" },
  { key: "ROUND 2", stage: "round2", href: "/host/round/2" },
  { key: "SHORTLIST", stage: "shortlist", href: "/host/shortlist" },
  { key: "FINAL", stage: "final", href: "/host/final" },
  { key: "REVEAL", stage: "reveal", href: "/host/results" },
];

export const stageIndex = (s: Stage) => STAGE_ORDER.indexOf(s);

export function trackerState(current: Stage, step: Stage): StepState {
  const cur = stageIndex(current === "complete" ? "complete" : current);
  const idx = stageIndex(step);
  if (current === "complete") return "completed";
  if (idx < cur) return "completed";
  if (idx === cur) return "active";
  return "locked";
}

/** Whether the host may open the page for `step` given the current stage. */
export function canVisit(current: Stage, step: Stage): boolean {
  return stageIndex(step) <= stageIndex(current);
}

export const stageForRound = (round: RoundNo): Stage =>
  round === 4 ? "final" : (`round${round}` as Stage);

export const stageLabel: Record<Stage, string> = {
  setup: "Setup",
  round1: "Round 1",
  round2: "Round 2",
  round3: "Round 3",
  shortlist: "Shortlisting",
  final: "Final round",
  reveal: "Winner Reveal",
  complete: "Complete",
};

export interface RoundState {
  round_no: RoundNo;
  name: string;
  status: RoundStatus;
}

/**
 * The host may move from a completed round to the next one only after the
 * round's leaderboard exists. Returns a reason string if blocked.
 */
export function nextRoundBlocker(args: {
  stage: Stage;
  round: 1 | 2;
  roundStatus: RoundStatus;
  hasSnapshot: boolean;
}): string | null {
  if (args.stage !== `round${args.round}`) return "This round is not the active stage.";
  if (args.roundStatus !== "completed") return "Finish the round first.";
  if (!args.hasSnapshot) return "The leaderboard has not been calculated yet.";
  return null;
}
