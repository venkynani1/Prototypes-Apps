import type { FinalRow, FinalSnapshot, ShortlistRow, ShortlistSnapshot } from "./types";

export type FinalRevealMode = "one_by_one" | "all" | "podium";

export const FINAL_REVEAL_MODES: { value: FinalRevealMode; label: string; hint: string }[] = [
  { value: "one_by_one", label: "Reveal teams one by one", hint: "Lowest finalist first, one click per team" },
  { value: "podium", label: "Reveal podium separately", hint: "All non-podium teams at once, then bronze and silver" },
  { value: "all", label: "Reveal all rankings", hint: "Every position below the champion appears together" },
];

/** Finalists in reveal order: lowest qualifying position first, top qualifier last. */
export function finalistRevealOrder(snapshot: ShortlistSnapshot): ShortlistRow[] {
  return [...snapshot.finalists].sort((a, b) => b.qualifyingRank - a.qualifyingRank || b.name.localeCompare(a.name));
}

/** Rows in final reveal order (worst first). */
export function finalRevealOrder(snapshot: FinalSnapshot): FinalRow[] {
  return [...snapshot.rows].reverse();
}

export function championRows(snapshot: FinalSnapshot): FinalRow[] {
  return snapshot.rows.filter((r) => r.rank === 1);
}

/**
 * Number of non-champion rows visible after each click of "Next reveal".
 * The champion (rank 1, possibly shared) is never part of these steps — it is
 * only revealed by the explicit REVEAL CHAMPION action.
 */
export function finalRevealSteps(snapshot: FinalSnapshot, mode: FinalRevealMode): number[] {
  const nonChampion = snapshot.rows.filter((r) => r.rank !== 1).length;
  if (nonChampion === 0) return [];
  if (mode === "all") return [nonChampion];
  if (mode === "one_by_one") return Array.from({ length: nonChampion }, (_, i) => i + 1);
  // podium: everyone outside the top 3 at once, then each podium position individually
  const podium = snapshot.rows.filter((r) => r.rank === 2 || r.rank === 3).length;
  const base = nonChampion - podium;
  const steps: number[] = [];
  if (base > 0) steps.push(base);
  for (let i = base + 1; i <= nonChampion; i++) steps.push(i);
  return steps;
}

export function medalFor(rank: number): "gold" | "silver" | "bronze" | null {
  if (rank === 1) return "gold";
  if (rank === 2) return "silver";
  if (rank === 3) return "bronze";
  return null;
}
