import { DAY, COSTS, ENVIRONMENT, GAME_OVER, DAY_GOAL } from '../data/economy';
import type { GameState, Ledger, SaleRecord, RecyclingTally } from '../state/gameState';
import { emptyMass, emptyLedger } from '../state/gameState';
import { landfillCostToday, totalMass } from './containers';
import { nightlyMarket, previewSale } from './market';
import { drawOrders, drawSchedule, pendingRequests } from './requests';
import { machinesDailyCost } from './machines';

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
  state.ledger = emptyLedger(state.money);
  state.dropoffs = [];
  state.requests = drawSchedule(state);
  state.ledger.clients.total = state.requests.length;
  state.orders = drawOrders(state);
}

/** Real seconds left before the forced closing (the clock is paused while a screen is open). */
export function realSecondsLeft(state: GameState): number {
  return Math.max(0, (DAY.endMin - state.clockMin) / GAME_MIN_PER_S);
}

/** Advances the clock. Returns true when the day is over (closing time). */
export function advanceClock(state: GameState, dtS: number): boolean {
  if (state.phase !== 'work') return false;
  state.clockMin = Math.min(DAY.endMin, state.clockMin + dtS * GAME_MIN_PER_S);
  return state.clockMin >= DAY.endMin;
}

/** The center can close once every vehicle of the day has come and unloaded. */
export function canEndDay(state: GameState): boolean {
  return state.phase === 'work' && pendingRequests(state).length === 0;
}

/** Every vehicle came and nothing is left to deal with on the site (`looseKg`: waste lying around or in a pad container). */
export function isCleared(state: GameState, looseKg: number): boolean {
  return canEndDay(state) && looseKg <= 0;
}

/** Bonus for a cleared day, with `streak` = cleared days in a row, this one included. */
export function clearBonus(streak: number): number {
  return DAY_GOAL.bonusBase + DAY_GOAL.bonusPerStreak * Math.min(DAY_GOAL.streakCap, Math.max(0, streak - 1));
}

/** Storage penalty for the waste left at closing. */
export function leftoverPenalty(kg: number): number {
  return Math.round(kg * DAY_GOAL.leftoverPerKg);
}

export interface DayReport {
  day: number;
  startMoney: number;
  purchases: number;
  fees: number;
  sales: SaleRecord[];
  clients: Ledger['clients'];
  dropoffs: Ledger['dropoffs'];
  /** The day's goal: cleared (and when), or the mass left and its penalty. */
  cleared: boolean;
  clearedAtMin: number | null;
  leftoverKg: number;
  leftoverPenalty: number;
  clearBonus: number;
  streak: number;
  salesTotal: number;
  landfillKg: number;
  landfillMetalKg: number;
  landfillCost: number;
  charges: number;
  /** Electricity and upkeep of the sorting line. */
  machineCost: number;
  impactBefore: number;
  impactAfter: number;
  fine: number;
  endMoney: number;
  /** Estimated value of what is still in the bins (at current prices). */
  stockValue: number;
  recyclingToday: RecyclingTally;
  recyclingTotal: RecyclingTally;
  gameOver: GameState['gameOver'];
}

/**
 * Evening (GDD § 3.2): judges the day's goal (`leftoverKg` = waste still on the site), bills the landfill, the fixed
 * costs and the fine, updates the impact, checks game over. Bins are NOT emptied: unsold stock stays.
 * Mutates `state` and returns the report.
 */
export function closeDay(state: GameState, leftoverKg = 0): DayReport {
  const cleared = leftoverKg <= 0;
  state.streak = cleared ? state.streak + 1 : 0;
  const bonus = cleared ? clearBonus(state.streak) : 0;
  const penalty = cleared ? 0 : leftoverPenalty(leftoverKg);
  state.money += bonus - penalty;
  const salesTotal = state.ledger.sales.reduce((a, s) => a + s.revenue, 0);
  const landfillKg = totalMass(state.landfill.today);
  const landfillMetalKg = landfillKg - state.landfill.today.waste;
  const landfillCost = landfillCostToday(state);
  const charges = COSTS.dailyCharges;
  const machineCost = machinesDailyCost(state);

  const impactBefore = state.impact;
  const added = state.landfill.today.waste * ENVIRONMENT.impactPerKgWaste + landfillMetalKg * ENVIRONMENT.impactPerKgMetal;
  const recovery = ENVIRONMENT.dailyRecovery + ENVIRONMENT.dailyRecoveryShare * impactBefore;
  const impact = Math.min(ENVIRONMENT.closureAt, Math.max(0, impactBefore + added - recovery));
  const fine = impact > ENVIRONMENT.fineThreshold ? (impact - ENVIRONMENT.fineThreshold) * ENVIRONMENT.finePerPoint : 0;

  state.money -= landfillCost + charges + machineCost + fine;
  state.impact = impact;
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
    cleared, clearedAtMin: cleared ? state.ledger.clearedAtMin : null,
    leftoverKg, leftoverPenalty: penalty, clearBonus: bonus, streak: state.streak,
    salesTotal, landfillKg, landfillMetalKg, landfillCost, charges, machineCost,
    impactBefore, impactAfter: impact, fine,
    endMoney: state.money,
    stockValue: state.bins.reduce((a, b) => a + previewSale(state.market, b).revenue, 0),
    recyclingToday: { ...state.ledger.recycling },
    recyclingTotal: { ...state.recycling },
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
