import { DAY, COSTS, ENVIRONMENT, GAME_OVER, DAY_GOAL } from '../data/economy';
import type { GameState, Ledger, SaleRecord, RecyclingTally } from '../state/gameState';
import { emptyMass, emptyLedger } from '../state/gameState';
import { landfillCostToday, totalMass } from './containers';
import { nightlyMarket, previewSale } from './market';
import { drawOrders, drawSchedule, pendingRequests } from './requests';
import { machinesDailyCost } from './machines';
import { dayEvent, drawTomorrow, refreshBoost } from './dayEvents';
import { closeContracts, drawContracts, type ContractOutcome } from './contracts';
import { addXp, bumpStat, dayGrade, gradeXp, raiseStat } from './progress';
import { closeFactory, factoryDailyCost, factoryMorning } from './factory';
import { closeReputation } from './reputation';
import { fairShare, refusedCount } from './reception';
import { XP, type Grade } from '../data/progress';
import type { DayMood } from '../state/gameState';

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
  refreshBoost(state);
  state.requests = drawSchedule(state);
  state.ledger.clients.total = state.requests.length;
  state.orders = drawOrders(state);
  drawContracts(state);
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
  /** Refinery: goods sold, mass shipped, electricity and upkeep. */
  factory: { sales: number; kg: number; cost: number };
  impactBefore: number;
  impactAfter: number;
  fine: number;
  endMoney: number;
  /** Estimated value of what is still in the bins (at current prices). */
  stockValue: number;
  recyclingToday: RecyclingTally;
  recyclingTotal: RecyclingTally;
  /** Grade of the day, XP earned (all of it), bonuses in cash, contracts finished or missed, inspection result. */
  grade: Grade;
  xp: number;
  bestCombo: number;
  finds: number;
  handSorted: number;
  bonuses: number;
  contracts: ContractOutcome[];
  inspection: { ok: boolean; bonus: number } | null;
  /** Reputation after the day, and what the evening changed. */
  reputation: number;
  reputationChange: number;
  tomorrow: DayMood;
  gameOver: GameState['gameOver'];
}

/**
 * Evening (GDD § 3.2): judges the day's goal (`leftoverKg` = waste still on the site), bills the landfill, the fixed
 * costs and the fine, updates the impact, checks game over. Bins are NOT emptied: unsold stock stays.
 * Mutates `state` and returns the report.
 */
export function closeDay(state: GameState, leftoverKg = 0): DayReport {
  closeFactory(state);
  const cleared = leftoverKg <= 0;
  state.streak = cleared ? state.streak + 1 : 0;
  const bonus = cleared ? Math.round(clearBonus(state.streak) * fairShare(state)) : 0;
  const penalty = cleared ? 0 : leftoverPenalty(leftoverKg);
  state.money += bonus - penalty;
  // The player's day: grade, experience, contracts, the inspector's visit.
  const ledger = state.ledger;
  const grade = dayGrade(cleared, ledger, cleared && ledger.clearedAtMin !== null ? DAY.endMin - ledger.clearedAtMin : 0);
  if (cleared) {
    bumpStat(state, 'cleanDays', 1);
    addXp(state, XP.dayCleared * fairShare(state));
  }
  if (grade === 'S') bumpStat(state, 'perfectDays', 1);
  raiseStat(state, 'bestStreak', state.streak);
  addXp(state, gradeXp(grade));
  const contracts = closeContracts(state, cleared);
  const reputationChange = closeReputation(state, {
    cleared, gradeS: grade === 'S', leftoverKg,
    // Those refused at the gate already counted when they were refused.
    turnedAway: state.requests.filter((r) => r.kind !== 'order').length - refusedCount(state) - ledger.clients.served,
  });
  const visit = dayEvent(state)?.inspection;
  let inspection: DayReport['inspection'] = null;
  if (visit) {
    const ok = ledger.recycling.totalKg > 0 && ledger.recycling.errors <= visit.maxErrors;
    inspection = { ok, bonus: ok ? visit.bonus : 0 };
    state.money += inspection.bonus;
    ledger.bonuses += inspection.bonus;
  }
  const salesTotal = state.ledger.sales.reduce((a, s) => a + s.revenue, 0);
  const landfillKg = totalMass(state.landfill.today);
  const landfillMetalKg = landfillKg - state.landfill.today.waste;
  const landfillCost = landfillCostToday(state);
  const charges = COSTS.dailyCharges;
  const machineCost = machinesDailyCost(state);
  const factory = { sales: ledger.factory.sales, kg: ledger.factory.kg, cost: factoryDailyCost(state) };

  const impactBefore = state.impact;
  const added = state.landfill.today.waste * ENVIRONMENT.impactPerKgWaste + landfillMetalKg * ENVIRONMENT.impactPerKgMetal;
  const recovery = ENVIRONMENT.dailyRecovery + ENVIRONMENT.dailyRecoveryShare * impactBefore;
  const impact = Math.min(ENVIRONMENT.closureAt, Math.max(0, impactBefore + added - recovery));
  const fine = impact > ENVIRONMENT.fineThreshold ? (impact - ENVIRONMENT.fineThreshold) * ENVIRONMENT.finePerPoint : 0;

  state.money -= landfillCost + charges + machineCost + factory.cost + fine;
  state.impact = impact;
  state.landfill.today = emptyMass();

  let gameOver: GameState['gameOver'] = null;
  if (impact >= ENVIRONMENT.closureAt) gameOver = 'closed';
  else if (state.money < GAME_OVER.bankruptcyBelow) gameOver = 'bankrupt';
  state.gameOver = gameOver;
  state.phase = gameOver ? 'over' : 'evening';
  drawTomorrow(state);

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
    salesTotal, landfillKg, landfillMetalKg, landfillCost, charges, machineCost, factory,
    impactBefore, impactAfter: impact, fine,
    endMoney: state.money,
    stockValue: state.bins.reduce((a, b) => a + previewSale(state.market, b).revenue, 0),
    recyclingToday: { ...state.ledger.recycling },
    recyclingTotal: { ...state.recycling },
    grade, xp: ledger.xp, bestCombo: ledger.combo, finds: ledger.finds, handSorted: ledger.handSorted, bonuses: ledger.bonuses,
    contracts, inspection, reputation: state.reputation, reputationChange, tomorrow: { ...state.tomorrow },
    gameOver,
  };
}

/** Next morning: the market moves overnight, then the center opens. */
export function startNextDay(state: GameState): ReturnType<typeof factoryMorning> {
  if (state.phase !== 'evening') return {};
  state.day += 1;
  state.today = { ...state.tomorrow };
  nightlyMarket(state.market, state);
  beginDay(state);
  return factoryMorning(state);
}
