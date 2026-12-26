/**
 * Core ranking primitives.
 *
 * All arithmetic happens in integer hundredths ("cents") so that 0.1 + 0.2
 * style floating point drift can never make two equal totals look different.
 */

export const toCents = (v: number): number => Math.round(v * 100);
export const fromCents = (c: number): number => c / 100;

export function sumScores(values: Array<number | null | undefined>): number {
  let cents = 0;
  for (const v of values) if (typeof v === "number") cents += toCents(v);
  return fromCents(cents);
}

export interface RankOptions<T> {
  id: (t: T) => string;
  name: (t: T) => string;
  score: (t: T) => number;
  /** applied in order, higher wins */
  tiebreakers?: Array<(t: T) => number>;
  /** explicit host ordering for otherwise tied entries (lower index wins) */
  manualIndex?: (t: T) => number | undefined;
}

export interface Ranked<T> {
  item: T;
  rank: number;
  /** stable key of all entries sharing this rank, or null if unique */
  tieGroup: string | null;
}

function keyOf<T>(t: T, o: RankOptions<T>): number[] {
  const k = [toCents(o.score(t))];
  for (const tb of o.tiebreakers ?? []) k.push(toCents(tb(t)));
  return k;
}

/**
 * Standard competition ranking ("1224"): entries that are equal on score and
 * every configured tie-breaker share a rank, and the next rank is skipped.
 * Display order inside a tie is alphabetical (purely cosmetic, never rank-affecting).
 */
export function rankEntries<T>(items: readonly T[], o: RankOptions<T>): Ranked<T>[] {
  const decorated = items.map((item) => ({
    item,
    key: keyOf(item, o),
    manual: o.manualIndex?.(item),
  }));

  decorated.sort((a, b) => {
    for (let i = 0; i < a.key.length; i++) if (a.key[i] !== b.key[i]) return b.key[i] - a.key[i];
    const am = a.manual ?? Number.POSITIVE_INFINITY;
    const bm = b.manual ?? Number.POSITIVE_INFINITY;
    if (am !== bm) return am - bm;
    return o.name(a.item).localeCompare(o.name(b.item), undefined, { sensitivity: "base" });
  });

  const equal = (a: (typeof decorated)[number], b: (typeof decorated)[number]) =>
    a.key.every((v, i) => v === b.key[i]) &&
    !(a.manual !== undefined && b.manual !== undefined && a.manual !== b.manual);

  const out: Ranked<T>[] = [];
  let i = 0;
  while (i < decorated.length) {
    let j = i + 1;
    while (j < decorated.length && equal(decorated[i], decorated[j])) j++;
    const group = decorated.slice(i, j);
    const tieGroup = group.length > 1 ? group.map((g) => o.id(g.item)).sort().join("|") : null;
    for (const g of group) out.push({ item: g.item, rank: i + 1, tieGroup });
    i = j;
  }
  return out;
}

export function tieGroupKey(teamIds: string[]): string {
  return [...teamIds].sort().join("|");
}
