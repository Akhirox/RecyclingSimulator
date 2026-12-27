import type { GameState, BinState, MaterialMass, RecyclingTally } from '../state/gameState';
import { MATERIAL_IDS, type MaterialId } from '../data/materials';
import { CONTAINERS } from '../data/bins';
import { dayEvent } from './dayEvents';

/** Pure container logic: deposits, purity, sale value (GDD § 5.3, § 6.1). */

export const LANDFILL_ID = 'landfill';

export interface DepositResult {
  containerId: string;
  material: MaterialId;
  kg: number;
  /** True if the material belongs in this container (waste → landfill, metal → matching bin). */
  correct: boolean;
  /** A composite item thrown in whole (always wrong): what it was made of (kg). */
  mixed?: MaterialMass;
  /** A bale put back in a bin: it was already counted, and earns nothing. */
  bale?: true;
}

export function totalMass(m: MaterialMass): number {
  return m.steel + m.aluminium + m.copper + m.waste;
}

/** Records an item of `kg` of `material` entering a container. Mutates `state`. */
export function deposit(state: GameState, containerId: string, material: MaterialId, kg: number): DepositResult {
  let correct: boolean;
  if (containerId === LANDFILL_ID) {
    state.landfill.usedKg += kg;
    state.landfill.today[material] += kg;
    correct = material === 'waste';
  } else {
    const bin = state.bins.find((b) => b.id === containerId);
    if (!bin) throw new Error(`Unknown container ${containerId}`);
    bin.contents[material] += kg;
    correct = material === bin.accepts;
  }
  // Recycling rate (GDD § 8.3): only the right recycling bin counts as recycled.
  const recycled = correct && material !== 'waste' ? kg : 0;
  for (const t of [state.recycling, state.ledger.recycling]) {
    t.totalKg += kg;
    t.recycledKg += recycled;
    if (!correct) t.errors++;
  }
  return { containerId, material, kg, correct };
}

/** A bale of pressed metal fallen off the refinery's belts, put back in a bin: only the bin's contents change. */
export function depositBale(state: GameState, containerId: string, material: MaterialId, kg: number): DepositResult {
  const bin = state.bins.find((b) => b.id === containerId);
  if (!bin) return { ...deposit(state, containerId, material, kg), bale: true };
  bin.contents[material] += kg;
  return { containerId, material, kg, correct: material === bin.accepts, bale: true };
}

/**
 * A composite item (GDD § 5.6) enters a container whole: its mass goes to its several materials, and it counts as one
 * mistake. In a bin, purity drops; in the landfill, everything is lost.
 */
export function depositMixed(state: GameState, containerId: string, split: MaterialMass): DepositResult {
  let to: MaterialMass;
  if (containerId === LANDFILL_ID) {
    to = state.landfill.today;
    state.landfill.usedKg += totalMass(split);
  } else {
    const bin = state.bins.find((b) => b.id === containerId);
    if (!bin) throw new Error(`Unknown container ${containerId}`);
    to = bin.contents;
  }
  let material: MaterialId = 'waste';
  for (const m of MATERIAL_IDS) {
    to[m] += split[m];
    if (split[m] > split[material]) material = m;
  }
  const kg = totalMass(split);
  for (const t of [state.recycling, state.ledger.recycling]) {
    t.totalKg += kg;
    t.errors++;
  }
  return { containerId, material, kg, correct: false, mixed: split };
}

export interface BinSale {
  totalKg: number;
  correctKg: number;
  incorrectKg: number;
  /** Share of correct mass, 0..1 (1 when empty). */
  purity: number;
  multiplier: number;
  pricePerKg: number;
  value: number;
}

/** Sale value of a bin with the purity penalty: correct mass × price × max(0, 1 − 2 × incorrect share). */
export function binSale(bin: BinState, prices: MaterialMass): BinSale {
  const totalKg = totalMass(bin.contents);
  const correctKg = bin.contents[bin.accepts];
  const incorrectKg = totalKg - correctKg;
  const incorrectShare = totalKg > 0 ? incorrectKg / totalKg : 0;
  const multiplier = Math.max(0, 1 - CONTAINERS.purityPenaltyFactor * incorrectShare);
  const pricePerKg = prices[bin.accepts];
  return {
    totalKg,
    correctKg,
    incorrectKg,
    purity: 1 - incorrectShare,
    multiplier,
    pricePerKg,
    value: correctKg * pricePerKg * multiplier,
  };
}

/** Free room in a bin (kg). */
export function binFreeKg(bin: BinState): number {
  return Math.max(0, bin.capacityKg - totalMass(bin.contents));
}

/** Whether an item of `kg` can enter this container now (full bins and a full landfill refuse). */
export function canDeposit(state: GameState, containerId: string, kg: number): boolean {
  if (containerId === LANDFILL_ID) return landfillRemainingKg(state) > 0;
  const bin = state.bins.find((b) => b.id === containerId);
  return !!bin && binFreeKg(bin) >= kg;
}

/** Cost of what was buried today (€, positive). */
export function landfillCostToday(state: GameState): number {
  return totalMass(state.landfill.today) * CONTAINERS.landfillCostPerKg * (dayEvent(state)?.landfill ?? 1);
}

export function landfillRemainingKg(state: GameState): number {
  return Math.max(0, state.landfill.capacityKg - state.landfill.usedKg);
}

/** Recycling rate (GDD § 8.3), 0..1, or null when nothing was sorted. */
export function recyclingRate(t: RecyclingTally): number | null {
  return t.totalKg > 0 ? t.recycledKg / t.totalKg : null;
}
