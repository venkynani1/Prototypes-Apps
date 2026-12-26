import { DEMO_FINAL_SCORES, DEMO_FINALIST_COUNT, DEMO_TEAMS } from "@/lib/engine/demo";
import { DEFAULT_ROUND_NAMES, type RoundNo } from "@/lib/engine/types";
import * as ops from "./ops";

/**
 * Create a brand-new, separate demo competition and play it all the way to
 * "ready to reveal the champion". It never touches any other competition.
 */
export async function createDemoCompetition(db: ops.Db): Promise<string> {
  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
  const id = await ops.createCompetition(db, {
    name: `Demo — Crazy Circuit (${stamp})`,
    teams: DEMO_TEAMS.map((t) => ({ name: t.name })),
    roundNames: DEFAULT_ROUND_NAMES,
    scoringMode: "cumulative",
    isDemo: true,
  });

  await ops.startCompetition(db, id);
  const state = await ops.loadState(db, id);
  const idByName = new Map(state.teams.map((t) => [t.name, t.id]));
  const key = { 1: "r1", 2: "r2" } as const;

  for (const round of [1, 2] as const) {
    await ops.saveScores(
      db,
      id,
      round as RoundNo,
      DEMO_TEAMS.map((t) => ({ teamId: idByName.get(t.name)!, value: t[key[round]] })),
    );
    await ops.finishRound(db, id, round);
    if (round === 1) await ops.advanceToNextRound(db, id, 1);
  }

  await ops.beginShortlist(db, id);
  await ops.confirmShortlist(db, id, { count: DEMO_FINALIST_COUNT, tiebreakers: ["r2", "r1"] });
  await ops.startFinalRound(db, id);
  await ops.saveScores(
    db,
    id,
    4,
    Object.entries(DEMO_FINAL_SCORES).map(([name, value]) => ({ teamId: idByName.get(name)!, value })),
  );
  await ops.finishRound(db, id, 4); // projector stays in suspense mode
  return id;
}
