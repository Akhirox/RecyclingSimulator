import { COLLECTION } from '../data/docks';
import { DAY } from '../data/economy';
import type { GameState, SaleRecord } from '../state/gameState';
import { totalMass } from './containers';
import { sellBin } from './market';
import { feedsFactory } from './factory';

/** Collection contract (GDD § 8.8): a truck comes when a bin is nearly full and sells the fuller bins, for a share. Pure. */

const fill = (b: GameState['bins'][number]) => totalMass(b.contents) / b.capacityKg;

/** The contract is bought and running. */
export function collectionOn(state: GameState): boolean {
  return (state.upgrades.collect ?? 0) > 0 && !state.collectionPaused;
}

/** Whether to call the truck now. */
export function collectionDue(state: GameState): boolean {
  return state.phase === 'work' && collectionOn(state) && state.clockMin <= DAY.endMin - COLLECTION.lastBeforeCloseMin
    && state.bins.some((b) => fill(b) >= COLLECTION.callAt && !feedsFactory(state, b.accepts));
}

/** The truck is here: sells every bin full enough, less the firm's share. */
export function collectBins(state: GameState): SaleRecord[] {
  if (!collectionOn(state)) return [];
  return state.bins.filter((b) => fill(b) >= COLLECTION.takeAt && !feedsFactory(state, b.accepts))
    .map((b) => sellBin(state, b.id, 1 - COLLECTION.discount))
    .filter((r): r is SaleRecord => r !== null);
}
