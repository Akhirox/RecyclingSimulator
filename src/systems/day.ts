import { DAY, COSTS, ENVIRONMENT, GAME_OVER, ARRIVALS } from '../data/economy';
import type { GameState, Ledger, SaleRecord } from '../state/gameState';
import { emptyMass, emptyLedger } from '../state/gameState';
import { landfillCostToday, totalMass } from './containers';
import { nightlyMarket, previewSale } from './market';
import { drawObjectives, checkObjectives } from './objectives';
import { addReputation } from './reputation';
import { REPUTATION } from '../data/progression';
import type { Objective, RecyclingTally } from '../state/gameState';

/** Game minutes per real second. */
export const GAME_MIN_PER_S = (DAY.endMin - DAY.startMin) / DAY.realDurationS;

export function formatClock(min: number): string {
  const h = Math.floor(min / 60), m = Math.floor(min % 60);
  return `${h} h ${m.toString().padStart(2, '0')}`;
}

/** Opens the center: the day starts directly, no menu (GDD § 3.2). */
export function beginDay(state: GameState): void {
  state.phase = 'work';
  state.clockMin = DAY.startMin;
  state.ledger = emptyLedger(state.money, state.reputation);
  state.objectives = drawObjectives(state);
  state.requests = [];
  state.dropoffs = [];
  state.nextArrivalMin = ARRIVALS.firstMin;
}

/** Advances the clock. Returns true when the day is over (18 h). */
export function advanceClock(state: GameState, dtS: number): boolean {
  if (state.phase !== 'work') return false;
  state.clockMin = Math.min(DAY.endMin, state.clockMin + dtS * GAME_MIN_PER_S);
  return state.clockMin >= DAY.endMin;
}

/** The center can close once no accepted vehicle is still to unload. */
export function canEndDay(state: GameState): boolean {
  return state.phase === 'work' && !state.requests.some((r) => r.status === 'accepted' || r.status === 'unloading');
}

export interface DayReport {
  day: number;
  startMoney: number;
  purchases: number;
  fees: number;
  sales: SaleRecord[];
  clients: Ledger['clients'];
  dropoffs: Ledger['dropoffs'];
  salesTotal: number;
  landfillKg: number;
  landfillMetalKg: number;
  landfillCost: number;
  charges: number;
  impactBefore: number;
  impactAfter: number;
  fine: number;
  endMoney: number;
  /** Estimated value of what is still in the bins (at current prices). */
  stockValue: number;
  /** Objective rewards (€). */
  bonuses: number;
  objectives: Objective[];
  recyclingToday: RecyclingTally;
  recyclingTotal: RecyclingTally;
  reputationBefore: number;
  reputationAfter: number;
  gameOver: GameState['gameOver'];
}

/**
 * Evening (GDD § 3.2): bills the landfill, the fixed costs and the fine, updates the impact, checks game over.
 * Bins are NOT emptied: unsold stock stays. Mutates `state` and returns the report.
 */
export function closeDay(state: GameState): DayReport {
  checkObjectives(state, true);
  const salesTotal = state.ledger.sales.reduce((a, s) => a + s.revenue, 0);
  const landfillKg = totalMass(state.landfill.today);
  const landfillMetalKg = landfillKg - state.landfill.today.waste;
  const landfillCost = landfillCostToday(state);
  const charges = COSTS.dailyCharges;

  const impactBefore = state.impact;
  const added = state.landfill.today.waste * ENVIRONMENT.impactPerKgWaste + landfillMetalKg * ENVIRONMENT.impactPerKgMetal;
  const impact = Math.min(ENVIRONMENT.closureAt, Math.max(0, impactBefore + added - ENVIRONMENT.dailyRecovery));
  const fine = impact > ENVIRONMENT.fineThreshold ? (impact - ENVIRONMENT.fineThreshold) * ENVIRONMENT.finePerPoint : 0;

  state.money -= landfillCost + charges + fine;
  state.impact = impact;
  if (impact > ENVIRONMENT.fineThreshold) addReputation(state, REPUTATION.highImpact);
  state.landfill.today = emptyMass();

  let gameOver: GameState['gameOver'] = null;
  if (impact >= ENVIRONMENT.closureAt) gameOver = 'closed';
  else if (state.money < GAME_OVER.bankruptcyBelow) gameOver = 'bankrupt';
  state.gameOver = gameOver;
  state.phase = gameOver ? 'over' : 'evening';

  return {
    day: state.day,
    startMoney: state.ledger.startMoney,
    purchases: state.ledger.purchases,
    fees: state.ledger.fees,
    sales: state.ledger.sales,
    clients: { ...state.ledger.clients },
    dropoffs: { ...state.ledger.dropoffs },
    salesTotal, landfillKg, landfillMetalKg, landfillCost, charges,
    impactBefore, impactAfter: impact, fine,
    endMoney: state.money,
    stockValue: state.bins.reduce((a, b) => a + previewSale(state.market, b).revenue, 0),
    bonuses: state.ledger.bonuses,
    objectives: state.objectives.map((o) => ({ ...o })),
    recyclingToday: { ...state.ledger.recycling },
    recyclingTotal: { ...state.recycling },
    reputationBefore: state.ledger.startReputation,
    reputationAfter: state.reputation,
    gameOver,
  };
}

/** Next morning: the market moves overnight, then the center opens. */
export function startNextDay(state: GameState): void {
  if (state.phase !== 'evening') return;
  state.day += 1;
  nightlyMarket(state.market, state);
  beginDay(state);
}
