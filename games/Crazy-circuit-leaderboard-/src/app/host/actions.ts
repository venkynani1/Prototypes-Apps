"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { requireHost, SELECTED_COOKIE } from "@/lib/data/competition";
import { endSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import * as ops from "@/lib/data/ops";
import { createDemoCompetition } from "@/lib/data/demo";
import type { FinalRevealMode } from "@/lib/engine/reveal";
import type { FinalTieResolutionMap, RoundNo, ShortlistDecision } from "@/lib/engine/types";
import type { DisplaySettings } from "@/lib/display/types";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string; code?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function run<T>(fn: (db: ops.Db) => Promise<T>, opts: { refresh?: boolean } = { refresh: true }): Promise<ActionResult<T>> {
  const { client, user } = await requireHost();
  try {
    const data = await fn({ client, userId: user.id });
    if (opts.refresh !== false) refresh();
    return { ok: true, data };
  } catch (e) {
    const err = ops.friendly(e);
    if (err.code === "UNKNOWN") console.error("[host action]", e);
    return { ok: false, error: err.message, code: err.code };
  }
}

function assertId(id: string) {
  if (typeof id !== "string" || !UUID.test(id)) throw new ops.OpError("INVALID", "Invalid competition id.");
}
function assertRound(r: number): asserts r is RoundNo {
  if (![1, 2, 4].includes(r)) throw new ops.OpError("INVALID", "Invalid round.");
}

async function selectCookie(id: string) {
  const store = await cookies();
  store.set(SELECTED_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 90 });
}

// --- competitions ------------------------------------------------------------

export async function createCompetitionAction(input: ops.SetupInput) {
  return run(async (db) => {
    const id = await ops.createCompetition(db, { ...input, isDemo: false });
    await selectCookie(id);
    return id;
  });
}

export async function updateSetupAction(id: string, input: ops.SetupInput) {
  return run(async (db) => {
    assertId(id);
    await ops.updateSetup(db, id, { ...input, isDemo: undefined });
  });
}

export async function selectCompetitionAction(id: string) {
  return run(async (db) => {
    assertId(id);
    await ops.loadState(db, id); // ownership check via RLS
    await selectCookie(id);
  });
}

export async function createDemoAction() {
  return run(async (db) => {
    const id = await createDemoCompetition(db);
    await selectCookie(id);
    return id;
  });
}

export async function startCompetitionAction(id: string) {
  return run((db) => (assertId(id), ops.startCompetition(db, id)));
}

export async function setArchivedAction(id: string, archived: boolean) {
  return run((db) => (assertId(id), ops.setArchived(db, id, archived)));
}

export async function deleteCompetitionAction(id: string, confirmName: string) {
  return run(async (db) => {
    assertId(id);
    const s = await ops.loadState(db, id);
    if (confirmName.trim() !== s.competition.name.trim()) throw new ops.OpError("INVALID", "Type the competition name exactly to delete it.");
    await ops.deleteCompetition(db, id);
    const store = await cookies();
    if (store.get(SELECTED_COOKIE)?.value === id) store.delete(SELECTED_COOKIE);
  });
}

export async function resetCompetitionAction(id: string) {
  return run((db) => (assertId(id), ops.resetCompetition(db, id)));
}

// --- scoring -------------------------------------------------------------------

export async function saveScoresAction(id: string, round: number, entries: ops.ScoreEntry[]) {
  return run(
    async (db) => {
      assertId(id);
      assertRound(round);
      if (!Array.isArray(entries)) throw new ops.OpError("INVALID", "Invalid scores.");
      return ops.saveScores(db, id, round, entries);
    },
    { refresh: false },
  );
}

export async function finishRoundAction(id: string, round: number) {
  return run(async (db) => {
    assertId(id);
    assertRound(round);
    return ops.finishRound(db, id, round);
  });
}

export async function reopenRoundAction(id: string, round: number, invalidate: boolean, reason: string) {
  return run(async (db) => {
    assertId(id);
    assertRound(round);
    await ops.reopenRound(db, id, round, !!invalidate, String(reason ?? ""));
  });
}

export async function advanceToNextRoundAction(id: string, from: number) {
  return run(async (db) => {
    assertId(id);
    if (from !== 1) throw new ops.OpError("INVALID", "Invalid round.");
    return ops.advanceToNextRound(db, id, 1);
  });
}

// --- projector -----------------------------------------------------------------

export async function publishLeaderboardAction(id: string, round: number, page = 0, view: "table" | "podium" = "table") {
  return run(async (db) => {
    assertId(id);
    if (round !== 1 && round !== 2) throw new ops.OpError("INVALID", "Invalid round.");
    await ops.publishLeaderboard(db, id, round, Math.max(0, Math.floor(page)), view === "podium" ? "podium" : "table");
  });
}

export async function showRoundLiveAction(id: string, round: number) {
  return run(async (db) => {
    assertId(id);
    assertRound(round);
    await ops.showRoundLive(db, id, round);
  });
}

export async function showScreenAction(
  id: string,
  mode: "welcome" | "holding" | "shortlist_suspense" | "final_suspense" | "starting",
) {
  return run(async (db) => {
    assertId(id);
    if (!["welcome", "holding", "shortlist_suspense", "final_suspense", "starting"].includes(mode))
      throw new ops.OpError("INVALID", "Invalid screen.");
    await ops.showScreen(db, id, mode);
  });
}

export async function emergencyHideAction(id: string) {
  return run((db) => (assertId(id), ops.emergencyHide(db, id)));
}

export async function restoreDisplayAction(id: string) {
  return run((db) => (assertId(id), ops.restoreDisplay(db, id)));
}

export async function timerAction(
  id: string,
  action: "start" | "pause" | "resume" | "reset" | "hide" | "show",
  opts: { seconds?: number; label?: string } = {},
) {
  return run((db) => (assertId(id), ops.setTimer(db, id, action, opts)), { refresh: false });
}

export async function displaySettingsAction(id: string, settings: DisplaySettings) {
  return run((db) => (assertId(id), ops.updateDisplaySettings(db, id, settings)));
}

// --- shortlist & finale ------------------------------------------------------

export async function beginShortlistAction(id: string) {
  return run((db) => (assertId(id), ops.beginShortlist(db, id)));
}

export async function confirmShortlistAction(id: string, decision: ShortlistDecision) {
  return run((db) => (assertId(id), ops.confirmShortlist(db, id, decision)));
}

export async function startFinalistRevealAction(id: string) {
  return run((db) => (assertId(id), ops.startFinalistReveal(db, id)));
}

export async function advanceFinalistRevealAction(id: string, expected: number) {
  return run((db) => (assertId(id), ops.advanceFinalistReveal(db, id, Number(expected))));
}

export async function revealAllFinalistsAction(id: string) {
  return run((db) => (assertId(id), ops.revealAllFinalists(db, id)));
}

export async function startFinalRoundAction(id: string) {
  return run((db) => (assertId(id), ops.startFinalRound(db, id)));
}

export async function resolveFinalTiesAction(id: string, resolutions: FinalTieResolutionMap) {
  return run((db) => (assertId(id), ops.resolveFinalTies(db, id, resolutions)));
}

export async function startFinalRevealAction(id: string, mode: FinalRevealMode) {
  return run((db) => (assertId(id), ops.startFinalReveal(db, id, mode)));
}

export async function advanceFinalRevealAction(id: string, expected: number) {
  return run((db) => (assertId(id), ops.advanceFinalReveal(db, id, Number(expected))));
}

export async function revealChampionAction(id: string) {
  return run((db) => (assertId(id), ops.revealChampion(db, id)));
}

export async function replayCelebrationAction(id: string) {
  return run((db) => (assertId(id), ops.replayCelebration(db, id)));
}

// --- auth ----------------------------------------------------------------------

export async function signOutAction() {
  await endSession();
  redirect("/login");
}
