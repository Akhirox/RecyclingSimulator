/**
 * Seeded PRNG (mulberry32). Its state is a single number stored in the GameState,
 * so draws are reproducible and survive save/load (and will be host-authoritative in coop).
 */
export interface RngState {
  rng: number;
}

export function nextRandom(s: RngState): number {
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randRange(s: RngState, [min, max]: [number, number]): number {
  return min + (max - min) * nextRandom(s);
}

/** Picks a key from a weight table. */
export function pickWeighted<K extends string>(s: RngState, table: Partial<Record<K, number>>): K {
  const entries = Object.entries(table) as [K, number][];
  const total = entries.reduce((a, [, w]) => a + w, 0);
  let r = nextRandom(s) * total;
  for (const [k, w] of entries) {
    r -= w;
    if (r <= 0) return k;
  }
  return entries[entries.length - 1][0];
}
