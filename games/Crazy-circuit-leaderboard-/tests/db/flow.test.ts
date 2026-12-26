import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import * as ops from "@/lib/data/ops";
import { createDemoCompetition } from "@/lib/data/demo";
import { loadCompetitionState } from "@/lib/data/load";
import { buildResultsCsv } from "@/lib/engine/export";
import { DEFAULT_ROUND_NAMES, type RoundNo } from "@/lib/engine/types";
import { addUser, clientFor, createTestDatabase } from "./pglite-db";

/**
 * End-to-end competition flow against real Postgres (PGlite) with the real
 * migrations, RLS and triggers — every host operation the UI calls.
 */
const HOST = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let pg: PGlite;
let db: ops.Db;

const display = async (id: string) => {
  const anon = clientFor(pg, null);
  const { data } = await anon.from("display_state").select("*").eq("competition_id", id).maybeSingle();
  return data as { mode: string; payload: any; held: any; timer: any };
};

beforeAll(async () => {
  pg = await createTestDatabase();
  await addUser(pg, HOST);
  await addUser(pg, OTHER);
  db = { client: clientFor(pg, HOST), userId: HOST };
});

async function setupCompetition(teamNames: string[], overrides: Partial<ops.SetupInput> = {}) {
  return ops.createCompetition(db, {
    name: "Crazy Circuit Test",
    teams: teamNames.map((name) => ({ name })),
    roundNames: DEFAULT_ROUND_NAMES,
    scoringMode: "cumulative",
    ...overrides,
  });
}

describe("full competition flow", () => {
  it("runs setup → 2 rounds → shortlist → Order of Minds final → champion reveal", async () => {
    const names = ["Team Alpha", "Team Beta", "Team Gamma", "Team Delta", "Team Echo", "Team Zeta"];
    const id = await setupCompetition(names);
    expect((await display(id)).mode).toBe("welcome");

    // Setup edits: rename + swap names + add + remove
    let s = await ops.loadState(db, id);
    const [a, b] = s.teams;
    await ops.updateSetup(db, id, {
      name: "Crazy Circuit Test",
      teams: [{ id: a.id, name: b.name }, { id: b.id, name: a.name }, ...s.teams.slice(2).map((t) => ({ id: t.id, name: t.name })), { name: "Team Eta" }],
      roundNames: DEFAULT_ROUND_NAMES,
      scoringMode: "cumulative",
    });
    s = await ops.loadState(db, id);
    expect(s.teams.map((t) => t.name)).toEqual(["Team Beta", "Team Alpha", "Team Gamma", "Team Delta", "Team Echo", "Team Zeta", "Team Eta"]);
    expect(s.roundNames[1]).toBe("Doodle Decode");
    expect(s.roundNames[2]).toBe("Convince the Captain");
    expect(s.roundNames[4]).toBe("Order of Minds");

    await expect(ops.updateSetup(db, id, { name: "x", teams: [{ name: "A" }, { name: "a" }], roundNames: DEFAULT_ROUND_NAMES, scoringMode: "cumulative" })).rejects.toThrow(/Duplicate/);

    // Cannot score before start; start twice is idempotent
    const ids = new Map(s.teams.map((t) => [t.name, t.id]));
    await expect(ops.saveScores(db, id, 1, [{ teamId: ids.get("Team Alpha")!, value: 10 }])).rejects.toThrow(/locked/);
    expect(await ops.startCompetition(db, id)).toBe("ok");
    expect(await ops.startCompetition(db, id)).toBe("already");
    expect((await display(id)).mode).toBe("starting");

    const score = async (round: RoundNo, values: Record<string, number | null>) =>
      ops.saveScores(db, id, round, Object.entries(values).map(([n, v]) => ({ teamId: ids.get(n)!, value: v })));

    // Round 1 — partial, validation, missing vs zero
    await score(1, { "Team Alpha": 80, "Team Beta": 95, "Team Gamma": 70 });
    // Open scoring: big and negative values are both accepted (then overwritten below)
    await score(1, { "Team Delta": 250_000 });
    await score(1, { "Team Delta": -75.5 });
    expect((await ops.loadState(db, id)).scores[ids.get("Team Delta")!][1]).toBe(-75.5);
    await expect(score(1, { "Team Delta": 1e15 })).rejects.toThrow(/too large/);
    await expect(ops.finishRound(db, id, 1)).rejects.toThrow(/Every team needs a score/);
    await score(1, { "Team Delta": 90, "Team Echo": 0, "Team Zeta": 40, "Team Eta": 20 });
    // correction before finishing is audited
    await score(1, { "Team Zeta": 45 });
    const corrected = await pg.query<{ n: number }>(`select count(*)::int n from host_actions where action = 'scores.corrected'`);
    expect(corrected.rows[0].n).toBe(3); // Delta twice + Zeta once

    // Projector must not see anything while scoring
    expect(JSON.stringify((await display(id)).payload)).not.toContain("Team Alpha");

    const r1 = await ops.finishRound(db, id, 1);
    expect(r1.status).toBe("ok");
    const again = await ops.finishRound(db, id, 1); // duplicate click
    expect(again.status).toBe("already");
    const snaps = await pg.query<{ n: number }>(`select count(*)::int n from leaderboard_snapshots where competition_id = $1`, [id]);
    expect(snaps.rows[0].n).toBe(1);

    // Finishing does NOT publish; display leaderboard does
    expect((await display(id)).mode).toBe("starting");
    await ops.publishLeaderboard(db, id, 1);
    let d = await display(id);
    expect(d.mode).toBe("leaderboard");
    expect(d.payload.rows[0]).toMatchObject({ name: "Team Beta", rank: 1, total: 95 });

    // Locked round rejects edits
    await expect(score(1, { "Team Alpha": 99 })).rejects.toThrow(/locked/);
    // Cannot skip to round 3 / shortlist
    await expect(ops.beginShortlist(db, id)).rejects.toThrow();

    // Round 2
    expect(await ops.advanceToNextRound(db, id, 1)).toBe("ok");
    expect(await ops.advanceToNextRound(db, id, 1)).toBe("already");
    expect((await display(id)).mode).toBe("round_live");
    await score(2, { "Team Alpha": 100, "Team Beta": 60, "Team Gamma": 85, "Team Delta": 70, "Team Echo": 10, "Team Zeta": 30, "Team Eta": 20 });
    await ops.finishRound(db, id, 2);
    await ops.publishLeaderboard(db, id, 2);
    d = await display(id);
    const alpha = d.payload.rows.find((r: any) => r.name === "Team Alpha");
    expect(alpha).toMatchObject({ rank: 1, total: 180, movement: 2 });

    // No round 3 in this format: after round 2 the host shortlists.
    await ops.publishLeaderboard(db, id, 2, 0, "podium");
    expect((await display(id)).payload.view).toBe("podium");

    // Reopen round 2 for a correction (no downstream yet), then finish again
    await expect(ops.reopenRound(db, id, 1, false, "typo")).rejects.toThrow(/Later stages/);
    await ops.reopenRound(db, id, 2, false, "Judge recount");
    expect((await display(id)).mode).toBe("holding");
    await score(2, { "Team Gamma": 80 }); // Gamma 150
    await ops.finishRound(db, id, 2);

    // Shortlist on R1+R2: Alpha 180, Delta 160, Beta 155, Gamma 150, Zeta 75, Eta 40, Echo 10
    await ops.beginShortlist(db, id);
    expect((await display(id)).mode).toBe("shortlist_suspense");
    expect(await ops.confirmShortlist(db, id, { count: 3, tiebreakers: ["r2", "r1"] })).toBe("ok");
    expect(await ops.confirmShortlist(db, id, { count: 4, tiebreakers: [] })).toBe("already");
    s = await ops.loadState(db, id);
    expect(s.snapshots.shortlist!.finalists.map((f) => f.name)).toEqual(["Team Alpha", "Team Delta", "Team Beta"]);

    // Finalist reveal: lowest qualifier first, double clicks ignored
    await ops.startFinalistReveal(db, id);
    expect((await display(id)).payload.revealed).toHaveLength(0);
    expect(await ops.advanceFinalistReveal(db, id, 0)).toBe(1);
    expect(await ops.advanceFinalistReveal(db, id, 0)).toBe(1); // stale click
    d = await display(id);
    expect(d.payload.revealed.map((r: any) => r.name)).toEqual(["Team Beta"]);
    expect(JSON.stringify(d.payload)).not.toContain("Team Alpha");
    await ops.revealAllFinalists(db, id);
    expect((await display(id)).payload.revealed.map((r: any) => r.name)).toEqual(["Team Beta", "Team Delta", "Team Alpha"]);

    // Final round (Order of Minds) — only finalists can score
    await expect(ops.saveScores(db, id, 4, [{ teamId: ids.get("Team Alpha")!, value: 1 }])).rejects.toThrow(/locked/);
    expect(await ops.startFinalRound(db, id)).toBe("ok");
    expect(s.roundNames[4]).toBe("Order of Minds");
    await expect(score(4, { "Team Gamma": 50 })).rejects.toThrow(/not in this round/);
    // Alpha 180+70 = 250, Delta 160+90 = 250 (tie, Delta better final), Beta 155+80 = 235
    await score(4, { "Team Alpha": 70, "Team Delta": 90, "Team Beta": 80 });
    const fin = await ops.finishRound(db, id, 4);
    expect(fin.finalTies).toEqual([]);
    d = await display(id);
    expect(d.mode).toBe("final_suspense");
    expect(JSON.stringify(d.payload)).not.toMatch(/Team (Alpha|Beta|Delta)/);

    s = await ops.loadState(db, id);
    expect(s.competition.stage).toBe("reveal");
    expect(s.snapshots.final!.rows.map((r) => [r.name, r.rank, r.grandTotal])).toEqual([
      ["Team Delta", 1, 250],
      ["Team Alpha", 2, 250],
      ["Team Beta", 3, 235],
    ]);

    // Reveal one by one: champion never in payload until revealed
    await ops.startFinalReveal(db, id, "one_by_one");
    d = await display(id);
    expect(d.payload.phase).toBe("suspense");
    await expect(ops.revealChampion(db, id)).rejects.toThrow(/remaining/);
    expect(await ops.advanceFinalReveal(db, id, -1)).toBe(0);
    expect(await ops.advanceFinalReveal(db, id, -1)).toBe(0); // double click
    expect(await ops.advanceFinalReveal(db, id, 0)).toBe(1);
    expect(await ops.advanceFinalReveal(db, id, 1)).toBe(1); // no more steps
    d = await display(id);
    expect(d.payload.revealed.map((r: any) => r.name)).toEqual(["Team Beta", "Team Alpha"]);
    expect(JSON.stringify(d.payload)).not.toContain("Team Delta");

    // Emergency hide & restore
    await ops.emergencyHide(db, id);
    expect((await display(id)).mode).toBe("holding");
    await ops.restoreDisplay(db, id);
    expect((await display(id)).mode).toBe("final_reveal");

    await ops.revealChampion(db, id);
    d = await display(id);
    expect(d.mode).toBe("champion");
    expect(d.payload.champions.map((c: any) => c.name)).toEqual(["Team Delta"]);
    await ops.replayCelebration(db, id);
    expect((await display(id)).payload.replay).toBe(1);
    expect((await ops.loadState(db, id)).competition.stage).toBe("complete");

    // Exports
    s = await ops.loadState(db, id);
    const csv = buildResultsCsv({ teams: s.teams, scores: s.scores, shortlist: s.snapshots.shortlist!, final: s.snapshots.final!, roundNames: s.roundNames });
    const lines = csv.replace("﻿", "").trim().split("\r\n");
    expect(lines[1]).toBe("Team Delta,90,70,160,Qualified,90,250,1");
    expect(lines).toHaveLength(8);

    // Timer
    const t = await ops.setTimer(db, id, "start", { seconds: 90, label: "Order of Minds" });
    expect(t.running).toBe(true);
    const paused = await ops.setTimer(db, id, "pause");
    expect(paused.running).toBe(false);
    expect(paused.remainingMs).toBeGreaterThan(80_000);

    // Other hosts cannot touch it, anon cannot read host tables
    const other: ops.Db = { client: clientFor(pg, OTHER), userId: OTHER };
    await expect(ops.loadState(other, id)).rejects.toThrow(/not found/i);
    await expect(ops.saveScores(other, id, 4, [])).resolves.toEqual({ saved: 0 });
    await expect(ops.finishRound(other, id, 1)).rejects.toThrow();
    const anonTeams = await clientFor(pg, null).from("teams").select("*");
    expect(anonTeams.data ?? []).toHaveLength(0);
  });

  it("requires a host decision for an unbreakable cutoff tie and final tie", async () => {
    const id = await setupCompetition(["A", "B", "C", "D"]);
    await ops.startCompetition(db, id);
    const s = await ops.loadState(db, id);
    const ids = new Map(s.teams.map((t) => [t.name, t.id]));
    for (const round of [1, 2] as const) {
      await ops.saveScores(db, id, round, [
        { teamId: ids.get("A")!, value: 50 },
        { teamId: ids.get("B")!, value: 40 },
        { teamId: ids.get("C")!, value: 40 },
        { teamId: ids.get("D")!, value: 0 },
      ]);
      await ops.finishRound(db, id, round);
      if (round === 1) await ops.advanceToNextRound(db, id, 1);
    }
    await ops.beginShortlist(db, id);
    await expect(ops.confirmShortlist(db, id, { count: 2, tiebreakers: [] })).rejects.toThrow(/Resolve the tie/);
    await ops.confirmShortlist(db, id, { count: 2, tiebreakers: [], picks: [ids.get("C")!] });
    await ops.startFinalRound(db, id);
    await ops.saveScores(db, id, 4, [
      { teamId: ids.get("A")!, value: 30 },
      { teamId: ids.get("C")!, value: 60 },
    ]);
    // A: 100 + 30 = 130, C: 80 + 60 = 140 → no tie
    let res = await ops.finishRound(db, id, 4);
    expect(res.finalTies).toEqual([]);

    // Now a truly unbreakable final tie in reset mode with identical rounds
    const id2 = await setupCompetition(["P", "Q", "R"], { scoringMode: "reset" });
    await ops.startCompetition(db, id2);
    const s2 = await ops.loadState(db, id2);
    const ids2 = new Map(s2.teams.map((t) => [t.name, t.id]));
    for (const round of [1, 2] as const) {
      await ops.saveScores(db, id2, round, [
        { teamId: ids2.get("P")!, value: 50 },
        { teamId: ids2.get("Q")!, value: 50 },
        { teamId: ids2.get("R")!, value: 10 },
      ]);
      await ops.finishRound(db, id2, round);
      if (round === 1) await ops.advanceToNextRound(db, id2, 1);
    }
    await ops.beginShortlist(db, id2);
    await ops.confirmShortlist(db, id2, { count: 2, tiebreakers: [] });
    await ops.startFinalRound(db, id2);
    await ops.saveScores(db, id2, 4, [
      { teamId: ids2.get("P")!, value: 70 },
      { teamId: ids2.get("Q")!, value: 70 },
    ]);
    res = await ops.finishRound(db, id2, 4);
    expect(res.finalTies).toHaveLength(1);
    await expect(ops.startFinalReveal(db, id2, "all")).rejects.toThrow(/not ready/);
    const key = res.finalTies[0].groupKey;
    const resolved = await ops.resolveFinalTies(db, id2, { [key]: { mode: "shared" } });
    expect(resolved.ready).toBe(true);
    await ops.startFinalReveal(db, id2, "all");
    // both share rank 1, so no ranking steps; champion can be revealed
    await ops.revealChampion(db, id2);
    const d = await display(id2);
    expect(d.payload.champions.map((c: any) => c.name).sort()).toEqual(["P", "Q"]);
  });

  it("reopening with invalidation rolls back dependent stages", async () => {
    const id = await createDemoCompetition(db);
    let s = await ops.loadState(db, id);
    expect(s.competition.is_demo).toBe(true);
    expect(s.competition.stage).toBe("reveal");
    expect(s.snapshots.final!.rows[0].name).toBe("Team Voltage");
    expect((await display(id)).mode).toBe("final_suspense");

    await expect(ops.reopenRound(db, id, 2, false, "fix")).rejects.toThrow(/Later stages/);
    await ops.reopenRound(db, id, 2, true, "Scoring sheet error");
    s = await ops.loadState(db, id);
    expect(s.competition.stage).toBe("round2");
    expect(s.rounds[2].status).toBe("open");
    expect(s.rounds[3].status).toBe("locked");
    expect(s.rounds[4].status).toBe("locked");
    expect(s.finalistIds).toEqual([]);
    expect(Object.keys(s.snapshots)).toEqual(["round1"]);
    // Final-round scores are cleared with the shortlist
    expect(Object.values(s.scores).every((x) => x[4] === undefined)).toBe(true);

    // Reset clears everything but keeps teams
    await ops.resetCompetition(db, id);
    s = await ops.loadState(db, id);
    expect(s.competition.stage).toBe("setup");
    expect(s.teams).toHaveLength(20);
    expect(Object.keys(s.scores)).toHaveLength(0);

    // Deleting a competition mid-way cascades cleanly
    await ops.startCompetition(db, id);
    await ops.saveScores(db, id, 1, [{ teamId: s.teams[0].id, value: 5 }]);
    await ops.deleteCompetition(db, id);
    expect(await loadCompetitionState(db.client, id)).toBeNull();
  });

  it("supports negative scores and 150 teams", async () => {
    const names = Array.from({ length: 150 }, (_, i) => `Squad ${i + 1}`);
    const id = await setupCompetition(names);
    await ops.startCompetition(db, id);
    const s = await ops.loadState(db, id);
    await ops.saveScores(db, id, 1, s.teams.map((t, i) => ({ teamId: t.id, value: (i % 101) - 50 })));
    await ops.finishRound(db, id, 1);
    const st = await ops.loadState(db, id);
    expect(st.snapshots.round1!.rows).toHaveLength(150);
    expect(st.snapshots.round1!.rows.at(-1)!.total).toBe(-50);
  });
});
