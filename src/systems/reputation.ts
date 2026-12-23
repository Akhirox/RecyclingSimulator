import { REPUTATION } from '../data/weighing';
import type { GameState } from '../state/gameState';
import { charmReputation } from './decor';

/** Reputation of the centre (GDD § 4.7): what clients think of it, 0..100. Pure rules. */

/** Moves the reputation. Returns the real change. */
export function addReputation(state: GameState, by: number): number {
  const before = state.reputation;
  state.reputation = Math.min(100, Math.max(0, before + by));
  return state.reputation - before;
}

/** Factor on the entry fees. */
export function reputationFee(state: GameState): number {
  return 1 + ((state.reputation - 50) / 50) * REPUTATION.feeSpread;
}

/** Clients a day more (or less). */
export function reputationClients(state: GameState): number {
  return state.reputation >= REPUTATION.moreFrom ? 1 : state.reputation < REPUTATION.lessUnder ? -1 : 0;
}

/** Stars shown to the player, 0..5 by halves. */
export function reputationStars(state: GameState): number {
  return Math.round(state.reputation / 10) / 2;
}

/** Evening: what the day did to it. Returns the change. */
export function closeReputation(state: GameState, day: { cleared: boolean; gradeS: boolean; turnedAway: number; leftoverKg: number }): number {
  const R = REPUTATION, before = state.reputation;
  let by = 0;
  if (day.cleared) by += R.cleared;
  if (day.gradeS) by += R.gradeS;
  by += Math.max(R.turnedAwayMin, R.turnedAway * Math.max(0, day.turnedAway));
  if (day.leftoverKg > R.leftoverKg) by += R.leftover;
  addReputation(state, by);
  // A pretty centre settles higher (GDD § 8.9).
  const d = R.start + charmReputation(state) - state.reputation;
  addReputation(state, Math.sign(d) * Math.min(Math.abs(d), R.drift));
  return state.reputation - before;
}
