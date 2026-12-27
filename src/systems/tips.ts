import { TIPS, TIP_ORDER, type TipId } from '../data/tips';
import type { GameState } from '../state/gameState';
import { totalMass } from './containers';
import { realSecondsLeft } from './day';
import { stockTotal } from './machines';
import { isRealLine, lines } from './line';
import { zoneLimitKg } from './shop';
import { waitingClient } from './reception';
import { factoryLock, isBuilt, nextFactoryPrice } from './factory';

/** What the world says, for the tips (GDD § 3.5). */
export interface TipContext {
  heldKg: number;
  findNear: boolean;
  compositeNear: boolean;
  items: number;
  wasteKg: number;
  zoneKg: number[];
}

/** Whether the subject of a tip is there right now. */
export function tipDue(state: GameState, id: TipId, c: TipContext): boolean {
  switch (id) {
    case 'wrongBin': return state.ledger.recycling.errors > 0;
    case 'zoneFull': return c.zoneKg.some((kg) => kg >= zoneLimitKg(state) * 0.9);
    case 'broom': return c.items >= TIPS.broomItems;
    case 'heavy': return c.heldKg >= TIPS.heavyKg;
    case 'sellBin': return state.bins.some((b) => b.accepts !== 'waste' && totalMass(b.contents) >= b.capacityKg * TIPS.binShare);
    case 'gate': return waitingClient(state) !== null && state.day > 1;
    case 'intercom': return state.upgrades.intercom > 0;
    case 'weighing': return !!waitingClient(state)?.weighing;
    case 'reputation': return state.day >= 3;
    case 'find': return c.findNear;
    case 'composite': return c.compositeNear;
    case 'dropoff': return state.dropoffs.some((d) => d.status === 'onPad');
    case 'machine': return stockTotal(state) > 0;
    case 'line': return lines(state).some(isRealLine);
    case 'robot': return state.team.robots.length > 0;
    case 'decor': return Object.values(state.decor.stock).some((n) => (n ?? 0) > 0);
    case 'land': { const p = nextFactoryPrice(state, 'land'); return p !== null && !factoryLock(state, 'land') && state.money >= p * TIPS.landShare; }
    case 'refinery': return isBuilt(state, 'mill');
    case 'pour': return isBuilt(state, 'foundry');
    case 'impact': return state.impact >= TIPS.impact;
    case 'closing': return realSecondsLeft(state) <= TIPS.closingS && c.wasteKg > 0;
    case 'contracts': return state.contracts.offers.length > 0;
    case 'orders': return state.ledger.clearedAtMin !== null;
    case 'untidy': return state.day >= 2 && state.clockMin < 9 * 60 && c.wasteKg > TIPS.untidyKg;
  }
}

/** The next tip to show, marked as shown; null when nothing new is due. */
export function takeTip(state: GameState, c: TipContext): TipId | null {
  for (const id of TIP_ORDER) {
    if (state.player.tips.includes(id) || !tipDue(state, id, c)) continue;
    state.player.tips.push(id);
    return id;
  }
  return null;
}
