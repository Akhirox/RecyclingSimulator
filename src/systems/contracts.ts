import { CONTRACTS } from '../data/contracts';
import { MATERIALS, type MaterialId } from '../data/materials';
import type { Contract, GameState, SaleRecord } from '../state/gameState';
import { addXp, bumpStat } from './progress';
import { pickWeighted, randRange } from './rng';

/** Contracts over several days (GDD § 4.4). Pure rules. */

const int = (state: GameState, range: [number, number]) => Math.round(randRange(state, range));
const roundTo = (v: number, step: number) => Math.max(step, Math.round(v / step) * step);

/** Kilograms of a material this center usually sells per day (its history, or a starter's figures). */
export function usualKgPerDay(state: GameState, m: MaterialId): number {
  const start = CONTRACTS.deliver.startKgPerDay[m];
  const days = Math.max(0, state.day - 1);
  // The starter's figures weigh two days, so that one odd day doesn't set the next contracts.
  return (state.soldKg[m] + 2 * start) / (days + 2);
}

function drawContract(state: GameState): Contract {
  const kind = pickWeighted(state, CONTRACTS.kindWeights);
  const base = { id: `k${++state.contracts.seq}`, kind, client: int(state, [0, CONTRACTS.clientCount - 1]), done: 0, deadlineDay: null };
  let c: Omit<Contract, 'rewardXp'>;
  if (kind === 'deliver') {
    const D = CONTRACTS.deliver;
    const material = pickWeighted(state, D.materials as Record<MaterialId, number>);
    const days = int(state, D.days);
    const target = roundTo(usualKgPerDay(state, material) * days * randRange(state, D.effort), D.roundKg[material]);
    c = {
      ...base, material, days, target, minPurity: Math.round(randRange(state, D.minPurity) * 20) / 20,
      rewardEur: roundTo(target * MATERIALS[material].basePricePerKg * D.rewardShare + D.rewardBase, 5),
    };
  } else if (kind === 'clean') {
    const days = int(state, CONTRACTS.clean.days);
    c = { ...base, days, target: days, rewardEur: days * CONTRACTS.clean.rewardPerDay };
  } else {
    const days = int(state, CONTRACTS.handSort.days);
    const target = roundTo(days * randRange(state, CONTRACTS.handSort.perDay), 5);
    c = { ...base, days, target, rewardEur: roundTo(target * CONTRACTS.handSort.rewardPerItem, 5) };
  }
  return { ...c, rewardXp: Math.round(c.rewardEur * CONTRACTS.xpPerEur) };
}

/** New offers every morning (those not taken are gone). */
export function drawContracts(state: GameState): void {
  state.contracts.offers = [];
  if (state.day < CONTRACTS.fromDay) return;
  for (let i = 0; i < CONTRACTS.offers; i++) state.contracts.offers.push(drawContract(state));
}

export function canAccept(state: GameState): boolean {
  return state.phase === 'work' && state.contracts.active.length < CONTRACTS.maxActive;
}

export function acceptContract(state: GameState, id: string): Contract | null {
  const i = state.contracts.offers.findIndex((c) => c.id === id);
  if (i < 0 || !canAccept(state)) return null;
  const [c] = state.contracts.offers.splice(i, 1);
  c.deadlineDay = state.day + c.days - 1;
  state.contracts.active.push(c);
  return c;
}

/** A bin was sold: what is pure enough counts for the running deliveries (the oldest first). */
export function countSale(state: GameState, sale: SaleRecord): void {
  let kg = sale.correctKg;
  for (const c of state.contracts.active) {
    if (kg <= 0) return;
    if (c.kind !== 'deliver' || c.material !== sale.material || sale.purity < (c.minPurity ?? 0)) continue;
    const take = Math.min(kg, c.target - c.done);
    c.done += take;
    kg -= take;
  }
}

export interface ContractOutcome {
  contract: Contract;
  ok: boolean;
}

/** Pays the contracts whose target is reached (any time of the day). */
export function payContracts(state: GameState): ContractOutcome[] {
  const out: ContractOutcome[] = [];
  state.contracts.active = state.contracts.active.filter((c) => {
    if (c.done < c.target - 1e-6) return true;
    state.money += c.rewardEur;
    state.ledger.bonuses += c.rewardEur;
    addXp(state, c.rewardXp);
    bumpStat(state, 'contracts', 1);
    out.push({ contract: c, ok: true });
    return false;
  });
  return out;
}

/** Evening: counts a cleared day, pays what is done, drops what is late (nothing to pay: the reward is just lost). */
export function closeContracts(state: GameState, cleared: boolean): ContractOutcome[] {
  for (const c of state.contracts.active) {
    if (c.kind === 'clean') c.done = cleared ? c.done + 1 : 0;
  }
  const out = payContracts(state);
  state.contracts.active = state.contracts.active.filter((c) => {
    const left = c.deadlineDay! - state.day;
    // Clean days in a row: hopeless once there are fewer days left than days to do.
    const lost = left <= 0 || (c.kind === 'clean' && left < c.target - c.done);
    if (lost) out.push({ contract: c, ok: false });
    return !lost;
  });
  return out;
}
