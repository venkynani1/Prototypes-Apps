import { rankEntries, sumScores } from "./ranking";
import { DEFAULT_ROUND_NAMES, type FinalSnapshot, type RoundNo, type ScoreMap, type ShortlistSnapshot, type TeamInput } from "./types";

/** Quote a CSV cell and neutralise spreadsheet formula injection in text cells. */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: Array<Array<string | number | null | undefined>>): string {
  return "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function exportHeaders(names: Record<RoundNo, string> = DEFAULT_ROUND_NAMES): string[] {
  return [
    "Team Name",
    `Round 1 - ${names[1]}`,
    `Round 2 - ${names[2]}`,
    "Qualifying Total",
    "Qualified Status",
    `Final Round - ${names[4]}`,
    "Grand Total",
    "Final Rank",
  ];
}

export function buildResultsCsv(args: {
  teams: readonly TeamInput[];
  scores: ScoreMap;
  shortlist: ShortlistSnapshot | null;
  final: FinalSnapshot | null;
  roundNames?: Record<RoundNo, string>;
  finalistsOnly?: boolean;
}): string {
  const { teams, scores, shortlist, final } = args;
  const finalists = new Set(shortlist?.finalists.map((f) => f.teamId) ?? []);
  const finalById = new Map(final?.rows.map((r) => [r.teamId, r]) ?? []);

  const base = teams.map((t) => {
    const s = scores[t.id] ?? {};
    const qualifyingTotal = sumScores([s[1], s[2]]);
    return { team: t, s, qualifyingTotal };
  });

  // Order: finalists by final rank (if available), then everyone else by qualifying total.
  const ranked = rankEntries(base, {
    id: (e) => e.team.id,
    name: (e) => e.team.name,
    score: (e) => e.qualifyingTotal,
  });
  const ordered = ranked
    .map((r) => r.item)
    .sort((a, b) => {
      const fa = finalById.get(a.team.id);
      const fb = finalById.get(b.team.id);
      if (fa && fb) return fa.rank - fb.rank;
      if (fa) return -1;
      if (fb) return 1;
      const qa = finalists.has(a.team.id) ? 0 : 1;
      const qb = finalists.has(b.team.id) ? 0 : 1;
      return qa - qb;
    })
    .filter((e) => !args.finalistsOnly || finalists.has(e.team.id));

  const rows = ordered.map((e) => {
    const f = finalById.get(e.team.id);
    const qualified = shortlist ? (finalists.has(e.team.id) ? "Qualified" : "Not Qualified") : "Pending";
    return [
      e.team.name,
      e.s[1] ?? null,
      e.s[2] ?? null,
      e.s[1] !== undefined || e.s[2] !== undefined ? e.qualifyingTotal : null,
      qualified,
      f?.finalScore ?? e.s[4] ?? null,
      f?.grandTotal ?? null,
      f?.rank ?? null,
    ];
  });
  return toCsv([exportHeaders(args.roundNames), ...rows]);
}
