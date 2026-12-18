import { REPUTATION, TIERS, type Tier } from '../data/progression';
import type { CategoryId, VehicleKind } from '../data/economy';
import type { GameState, RecyclingTally } from '../state/gameState';

/** Reputation and tiers (GDD § 8.1). */

/** Level 1..5 for a reputation. */
export function levelOf(reputation: number): number {
  let lv = 1;
  TIERS.forEach((t, i) => { if (reputation >= t.at) lv = i + 1; });
  return lv;
}

export function tierOf(reputation: number): Tier {
  return TIERS[levelOf(reputation) - 1];
}

/** Next tier, or null at the top: what it unlocks and how far it is. */
export function nextTier(reputation: number): { level: number; tier: Tier; missing: number; progress: number } | null {
  const lv = levelOf(reputation);
  if (lv >= TIERS.length) return null;
  const from = TIERS[lv - 1].at, tier = TIERS[lv];
  return { level: lv + 1, tier, missing: tier.at - reputation, progress: (reputation - from) / (tier.at - from) };
}

export function unlockedVehicles(reputation: number): Set<VehicleKind> {
  return new Set(TIERS.slice(0, levelOf(reputation)).flatMap((t) => t.vehicles));
}

export function unlockedCategories(reputation: number): Set<CategoryId> {
  return new Set(TIERS.slice(0, levelOf(reputation)).flatMap((t) => t.categories));
}

/** Changes the reputation (clamped). Returns the new level if a tier was just reached, else null. */
export function addReputation(state: GameState, delta: number): number | null {
  const before = levelOf(state.reputation);
  state.reputation = Math.max(0, Math.min(REPUTATION.max, state.reputation + delta));
  const after = levelOf(state.reputation);
  return after > before ? after : null;
}

/** Recycling rate (GDD § 8.3), 0..1, or null when nothing was sorted. */
export function recyclingRate(t: RecyclingTally): number | null {
  return t.totalKg > 0 ? t.recycledKg / t.totalKg : null;
}

/** Reputation lost for a late drop-off: in proportion to the lateness, at least 1 point. */
export function lateDropoffPenalty(payoutFactor: number): number {
  if (payoutFactor >= 1) return 0;
  return -Math.max(1, Math.round(REPUTATION.dropoffLateMax * (1 - payoutFactor)));
}
