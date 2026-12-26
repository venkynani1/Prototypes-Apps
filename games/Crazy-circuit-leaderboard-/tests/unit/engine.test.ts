import { describe, expect, it } from "vitest";
import {
  buildFinalSnapshot,
  buildResultsCsv,
  buildRoundSnapshot,
  buildShortlistSnapshot,
  championRows,
  csvCell,
  EngineError,
  finalistRevealOrder,
  finalRevealSteps,
  previewFinal,
  previewShortlist,
  rankEntries,
  sumScores,
  trackerState,
  canVisit,
  type ScoreMap,
  type TeamInput,
} from "@/lib/engine";
import { DEMO_FINAL_SCORES, DEMO_FINALIST_COUNT, DEMO_TEAMS } from "@/lib/engine/demo";

const mkTeams = (names: string[]): TeamInput[] => names.map((name, i) => ({ id: `t${i + 1}`, name, order: i }));

function scoresFrom(teams: TeamInput[], rounds: Array<Array<number | null>>): ScoreMap {
  const map: ScoreMap = {};
  teams.forEach((t, i) => {
    map[t.id] = {};
    rounds.forEach((vals, r) => {
      const v = vals[i];
      if (v !== null && v !== undefined) map[t.id][(r + 1) as 1 | 2 | 3 | 4] = v;
    });
  });
  return map;
}

describe("ranking primitives", () => {
  it("uses competition ranking for ties (1,2,2,4)", () => {
    const r = rankEntries(
      [
        { id: "a", s: 10 },
        { id: "b", s: 8 },
        { id: "c", s: 8 },
        { id: "d", s: 5 },
      ],
      { id: (x) => x.id, name: (x) => x.id, score: (x) => x.s },
    );
    expect(r.map((x) => [x.item.id, x.rank])).toEqual([
      ["a", 1],
      ["b", 2],
      ["c", 2],
      ["d", 4],
    ]);
    expect(r[1].tieGroup).toBe("b|c");
  });

  it("is immune to floating point drift", () => {
    expect(sumScores([0.1, 0.2])).toBe(0.3);
    const r = rankEntries(
      [
        { id: "a", s: sumScores([0.1, 0.2]) },
        { id: "b", s: 0.3 },
      ],
      { id: (x) => x.id, name: (x) => x.id, score: (x) => x.s },
    );
    expect(r[0].rank).toBe(r[1].rank);
  });

  it("treats zero as a real score and null as missing", () => {
    const teams = mkTeams(["A", "B"]);
    expect(() => buildRoundSnapshot({ round: 1, teams, scores: scoresFrom(teams, [[0, null]]) })).toThrow(
      /MISSING|still need/,
    );
    const snap = buildRoundSnapshot({ round: 1, teams, scores: scoresFrom(teams, [[0, 0]]) });
    expect(snap.rows.every((r) => r.rank === 1 && r.total === 0)).toBe(true);
  });
});

describe("round leaderboards", () => {
  const teams = mkTeams(["Alpha", "Beta", "Gamma", "Delta"]);
  const r1 = [80, 95, 70, 90];
  const r2 = [100, 60, 85, 70];

  it("ranks round 1 descending", () => {
    const snap = buildRoundSnapshot({ round: 1, teams, scores: scoresFrom(teams, [r1]) });
    expect(snap.rows.map((r) => r.name)).toEqual(["Beta", "Delta", "Alpha", "Gamma"]);
    expect(snap.rows[0].movement).toBeNull();
  });

  it("computes cumulative totals and movement for round 2", () => {
    const s = scoresFrom(teams, [r1, r2]);
    const prev = buildRoundSnapshot({ round: 1, teams, scores: s });
    const snap = buildRoundSnapshot({ round: 2, teams, scores: s, previous: prev });
    const alpha = snap.rows.find((r) => r.name === "Alpha")!;
    expect(alpha.total).toBe(180);
    expect(alpha.rank).toBe(1);
    expect(alpha.prevRank).toBe(3);
    expect(alpha.movement).toBe(2);
    const beta = snap.rows.find((r) => r.name === "Beta")!;
    expect(beta.movement).toBeLessThan(0);
  });

  it("supports negative scores", () => {
    const s = scoresFrom(teams, [[-10, 5, 0, -2.5]]);
    const snap = buildRoundSnapshot({ round: 1, teams, scores: s });
    expect(snap.rows.map((r) => r.total)).toEqual([5, 0, -2.5, -10]);
  });

  it("handles 150 teams", () => {
    const big = mkTeams(Array.from({ length: 150 }, (_, i) => `Team ${i + 1}`));
    const s = scoresFrom(big, [big.map((_, i) => (i * 7) % 101), big.map((_, i) => (i * 13) % 97), big.map((_, i) => (i * 3) % 89)]);
    const snap = buildRoundSnapshot({ round: 2, teams: big, scores: s });
    expect(snap.rows).toHaveLength(150);
    for (let i = 1; i < snap.rows.length; i++) expect(snap.rows[i - 1].total).toBeGreaterThanOrEqual(snap.rows[i].total);
  });
});

describe("shortlisting", () => {
  const teams = mkTeams(["A", "B", "C", "D", "E", "F"]);

  it("selects the top N by qualifying total", () => {
    const s = scoresFrom(teams, [
      [10, 20, 30, 40, 50, 60],
      [10, 20, 30, 40, 50, 60],
      [10, 20, 30, 40, 50, 60],
    ]);
    const p = previewShortlist({ teams, scores: s, decision: { count: 3, tiebreakers: [] } });
    expect(p.ready).toBe(true);
    expect(p.rows.filter((r) => r.qualified).map((r) => r.name)).toEqual(["F", "E", "D"]);
  });

  it("rejects invalid finalist counts", () => {
    const s = scoresFrom(teams, [[1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6]]);
    expect(() => previewShortlist({ teams, scores: s, decision: { count: 6, tiebreakers: [] } })).toThrow(EngineError);
    expect(() => previewShortlist({ teams, scores: s, decision: { count: 0, tiebreakers: [] } })).toThrow(EngineError);
  });

  it("shortlists on the round 1 + round 2 total and breaks cutoff ties with round 2 first", () => {
    // C and D tie on total 100; D has the better round 2. Round 3 scores are ignored.
    const s = scoresFrom(teams, [
      [100, 90, 50, 40, 10, 10],
      [100, 90, 50, 60, 10, 10],
      [0, 0, 0, 0, 999, 999],
    ]);
    const p = previewShortlist({ teams, scores: s, decision: { count: 3, tiebreakers: ["r2", "r1"] } });
    expect(p.cutoffTie).toBeNull();
    expect(p.rows.filter((r) => r.qualified).map((r) => r.name)).toEqual(["A", "B", "D"]);
  });

  it("never silently picks between fully tied teams at the cutoff", () => {
    const s = scoresFrom(teams, [
      [100, 90, 50, 50, 50, 10],
      [100, 90, 50, 50, 50, 10],
      [100, 90, 50, 50, 50, 10],
    ]);
    const p = previewShortlist({ teams, scores: s, decision: { count: 3, tiebreakers: ["r2", "r1"] } });
    expect(p.ready).toBe(false);
    expect(p.cutoffTie).toMatchObject({ teamIds: ["t3", "t4", "t5"], slots: 1 });
    expect(p.rows.filter((r) => r.qualified).map((r) => r.name)).toEqual(["A", "B"]);
    expect(() => buildShortlistSnapshot({ teams, scores: s, decision: { count: 3, tiebreakers: [] } })).toThrow(
      /Resolve the tie/,
    );

    expect(() =>
      previewShortlist({ teams, scores: s, decision: { count: 3, tiebreakers: [], picks: ["t3", "t4"] } }),
    ).toThrow(/exactly 1/);
    const snap = buildShortlistSnapshot({ teams, scores: s, decision: { count: 3, tiebreakers: [], picks: ["t5"] } });
    expect(snap.finalists.map((f) => f.name)).toEqual(["A", "B", "E"]);
  });

  it("does not flag a tie that sits entirely inside or outside the cutoff", () => {
    const s = scoresFrom(teams, [
      [100, 100, 50, 40, 40, 10],
      [0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0],
    ]);
    const p = previewShortlist({ teams, scores: s, decision: { count: 3, tiebreakers: [] } });
    expect(p.ready).toBe(true);
    expect(p.rows.filter((r) => r.qualified).map((r) => r.name)).toEqual(["A", "B", "C"]);
  });
});

describe("final round", () => {
  const teams = mkTeams(["Alpha", "Beta", "Delta", "Echo", "Gamma", "Zeta"]);
  const s = scoresFrom(teams, [
    [90, 95, 80, 85, 70, 10],
    [85, 90, 85, 80, 80, 10],
    [90, 95, 85, 80, 80, 10],
  ]);
  const shortlist = buildShortlistSnapshot({ teams, scores: s, decision: { count: 5, tiebreakers: [] } });

  it("adds final score to qualifying total in cumulative mode", () => {
    const fs: ScoreMap = structuredClone(s);
    const finals: Record<string, number> = { Alpha: 100, Beta: 70, Delta: 85, Echo: 95, Gamma: 120 };
    for (const t of teams) if (finals[t.name] !== undefined) fs[t.id][4] = finals[t.name];
    const snap = buildFinalSnapshot({ finalists: shortlist.finalists, scores: fs, scoringMode: "cumulative" });
    // qualifying (R1+R2): Alpha 175, Beta 185, Delta 165, Echo 165, Gamma 150
    const alpha = snap.rows.find((r) => r.name === "Alpha")!;
    expect(alpha.grandTotal).toBe(275);
    expect(snap.rows[0].name).toBe("Alpha");
  });

  it("uses only the final score in reset mode", () => {
    const fs: ScoreMap = structuredClone(s);
    const finals: Record<string, number> = { Alpha: 10, Beta: 20, Delta: 30, Echo: 40, Gamma: 50 };
    for (const t of teams) if (finals[t.name] !== undefined) fs[t.id][4] = finals[t.name];
    const snap = buildFinalSnapshot({ finalists: shortlist.finalists, scores: fs, scoringMode: "reset" });
    expect(snap.rows.map((r) => r.name)).toEqual(["Gamma", "Echo", "Delta", "Beta", "Alpha"]);
  });

  it("requires every finalist to have a final score", () => {
    expect(() => buildFinalSnapshot({ finalists: shortlist.finalists, scores: s, scoringMode: "cumulative" })).toThrow(
      /still need/,
    );
  });

  it("resolves a tied grand total with configured tie-breakers", () => {
    const fs: ScoreMap = structuredClone(s);
    // Beta 185 + 70 = 255, Gamma 150 + 105 = 255 -> tie on grand total; Gamma wins on final score
    const finals: Record<string, number> = { Alpha: 10, Beta: 70, Delta: 10, Echo: 10, Gamma: 105 };
    for (const t of teams) if (finals[t.name] !== undefined) fs[t.id][4] = finals[t.name];
    const p = previewFinal({ finalists: shortlist.finalists, scores: fs, scoringMode: "cumulative" });
    expect(p.ready).toBe(true);
    expect(p.rows.slice(0, 2).map((r) => r.name)).toEqual(["Gamma", "Beta"]);
  });

  it("never picks a champion randomly when a tie cannot be broken", () => {
    const t2 = mkTeams(["A", "B", "C"]);
    const s2 = scoresFrom(t2, [
      [50, 50, 10],
      [50, 50, 10],
      [50, 50, 10],
      [50, 50, null],
    ]);
    const sl = buildShortlistSnapshot({ teams: t2, scores: s2, decision: { count: 2, tiebreakers: [] } });
    const p = previewFinal({ finalists: sl.finalists, scores: s2, scoringMode: "cumulative" });
    expect(p.ready).toBe(false);
    expect(p.ties[0]).toMatchObject({ rank: 1, resolution: "unresolved" });
    expect(() => buildFinalSnapshot({ finalists: sl.finalists, scores: s2, scoringMode: "cumulative" })).toThrow(
      /Resolve tied/,
    );

    const key = p.ties[0].groupKey;
    const manual = buildFinalSnapshot({
      finalists: sl.finalists,
      scores: s2,
      scoringMode: "cumulative",
      resolutions: { [key]: { mode: "manual", order: ["t2", "t1"] } },
    });
    expect(manual.rows.map((r) => [r.name, r.rank])).toEqual([
      ["B", 1],
      ["A", 2],
    ]);

    const shared = buildFinalSnapshot({
      finalists: sl.finalists,
      scores: s2,
      scoringMode: "cumulative",
      resolutions: { [key]: { mode: "shared" } },
    });
    expect(shared.rows.every((r) => r.rank === 1)).toBe(true);
    expect(championRows(shared)).toHaveLength(2);
  });
});

describe("reveal sequencing", () => {
  const teams = mkTeams(["A", "B", "C", "D", "E", "F", "G"]);
  const s = scoresFrom(teams, [
    [70, 60, 50, 40, 30, 20, 10],
    [0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0],
    [1, 1, 1, 1, 1, 1, null],
  ]);
  const sl = buildShortlistSnapshot({ teams, scores: s, decision: { count: 6, tiebreakers: [] } });
  const fin = buildFinalSnapshot({ finalists: sl.finalists, scores: s, scoringMode: "cumulative" });

  it("reveals finalists from lowest qualifier to top qualifier", () => {
    expect(finalistRevealOrder(sl).map((r) => r.name)).toEqual(["F", "E", "D", "C", "B", "A"]);
  });

  it("keeps the champion out of every ranking step", () => {
    expect(finalRevealSteps(fin, "one_by_one")).toEqual([1, 2, 3, 4, 5]);
    expect(finalRevealSteps(fin, "all")).toEqual([5]);
    expect(finalRevealSteps(fin, "podium")).toEqual([3, 4, 5]);
    expect(championRows(fin).map((r) => r.name)).toEqual(["A"]);
  });
});

describe("stage tracker", () => {
  it("marks past, active and locked steps", () => {
    expect(trackerState("round2", "round1")).toBe("completed");
    expect(trackerState("round2", "round2")).toBe("active");
    expect(trackerState("round2", "shortlist")).toBe("locked");
    expect(canVisit("round2", "shortlist")).toBe(false);
    expect(canVisit("final", "shortlist")).toBe(true);
  });
});

describe("CSV export", () => {
  it("escapes values and neutralises formulas", () => {
    expect(csvCell('Team "Q", Ltd')).toBe('"Team ""Q"", Ltd"');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell(-5)).toBe("-5");
    expect(csvCell(null)).toBe("");
  });

  it("exports the full demo competition with official round names", () => {
    const teams = mkTeams(DEMO_TEAMS.map((t) => t.name));
    const s: ScoreMap = {};
    DEMO_TEAMS.forEach((d, i) => (s[teams[i].id] = { 1: d.r1, 2: d.r2 }));
    const sl = buildShortlistSnapshot({ teams, scores: s, decision: { count: DEMO_FINALIST_COUNT, tiebreakers: [] } });
    for (const f of sl.finalists) s[f.teamId][4] = DEMO_FINAL_SCORES[f.name];
    const fin = buildFinalSnapshot({ finalists: sl.finalists, scores: s, scoringMode: "cumulative" });
    expect(fin.rows[0].name).toBe("Team Voltage");
    expect(new Set(sl.finalists.map((f) => f.name))).toEqual(new Set(Object.keys(DEMO_FINAL_SCORES)));

    const csv = buildResultsCsv({ teams, scores: s, shortlist: sl, final: fin });
    const lines = csv.replace("﻿", "").trim().split("\r\n");
    expect(lines[0]).toBe(
      "Team Name,Round 1 - Doodle Decode,Round 2 - Convince the Captain,Qualifying Total,Qualified Status,Final Round - Order of Minds,Grand Total,Final Rank",
    );
    expect(lines).toHaveLength(21);
    expect(lines[1]).toBe("Team Voltage,82,91,173,Qualified,97,270,1");
    expect(lines[20]).toContain("Not Qualified");

    const finalistsOnly = buildResultsCsv({ teams, scores: s, shortlist: sl, final: fin, finalistsOnly: true });
    expect(finalistsOnly.trim().split("\r\n")).toHaveLength(6);
  });
});
