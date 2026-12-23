import { UPGRADES, SHOP, type UpgradeId } from '../data/shop';
import { BIN_DEFS } from '../data/bins';
import { SCHEDULE } from '../data/economy';
import { CARRY } from '../data/carry';
import { WORLD } from '../data/world';
import type { MaterialId } from '../data/materials';
import type { GameState } from '../state/gameState';
import { emptyMass } from '../state/gameState';
import { canPlaceBin, canPlaceShelter, findFreeSpot } from './layout';
import { addWasteSkip, dockBlockers, openSecondDock } from './docks';
import { WASTE_SKIP } from '../data/docks';

/** Evening shop (GDD § 8.4): pure rules and effects of the upgrades. */

/** What an extra bin can take: a recyclable material, or waste (a skip hauled away, GDD § 8.8). */
export const EXTRA_BIN_MATERIALS: MaterialId[] = [...BIN_DEFS.map((b) => b.accepts), 'waste'];

export function upgradeLevel(state: GameState, id: UpgradeId): number {
  return state.upgrades[id] ?? 0;
}

/** Price of the next level, or null when maxed out. */
export function nextPrice(state: GameState, id: UpgradeId): number | null {
  const def = UPGRADES.find((u) => u.id === id)!;
  return def.prices[upgradeLevel(state, id)] ?? null;
}

/** Whether the upgrade it needs (if any) is bought. */
export function isAvailable(state: GameState, id: UpgradeId): boolean {
  const req = UPGRADES.find((u) => u.id === id)!.requires;
  return !req || upgradeLevel(state, req) > 0;
}

/** Something the player must move stands where the second dock goes. */
function isBlocked(state: GameState): boolean {
  const b = dockBlockers(state);
  return b.shelter || b.machines.length > 0;
}

export function canBuy(state: GameState, id: UpgradeId): boolean {
  const p = nextPrice(state, id);
  if (id === 'dock2' && isBlocked(state)) return false;
  return p !== null && isAvailable(state, id) && state.money >= p && (state.phase === 'evening' || state.phase === 'work');
}

/**
 * Buys the next level and applies it to the state. `material`: for an extra bin.
 * Returns false (nothing changes) if it can't be bought or placed.
 */
export function buyUpgrade(state: GameState, id: UpgradeId, material?: MaterialId): boolean {
  if (!canBuy(state, id)) return false;
  if (id === 'extraBin' && !addExtraBin(state, material ?? 'steel')) return false;
  if (id === 'shelter' && !placeShelter(state)) return false;
  if (id === 'dock2' && !openDock(state)) return false;
  state.money -= nextPrice(state, id)!;
  state.upgrades[id] = upgradeLevel(state, id) + 1;
  if (id === 'binSize' || id === 'extraBin') applyBinCapacity(state);
  return true;
}

/** Capacity of a bin of this material with the current upgrades. */
export function binCapacityKg(state: GameState, material: MaterialId): number {
  const base = BIN_DEFS.find((b) => b.accepts === material)?.capacityKg ?? WASTE_SKIP.capacityKg;
  return base * (1 + SHOP.binSizeStep * upgradeLevel(state, 'binSize'));
}

function applyBinCapacity(state: GameState): void {
  for (const b of state.bins) b.capacityKg = binCapacityKg(state, b.accepts);
}

/** A new bin for `material`, at the first free spot near the others. */
function addExtraBin(state: GameState, material: MaterialId): boolean {
  if (!EXTRA_BIN_MATERIALS.includes(material)) return false;
  if (material === 'waste') return addWasteSkip(state);
  const id = `bin-${material}-${state.bins.length + 1}`;
  const near = WORLD.bins.defaultLayout[0];
  const spot = findFreeSpot((x, z) => canPlaceBin(state, id, x, z, 0), near);
  if (!spot) return false;
  state.bins.push({ id, accepts: material, capacityKg: binCapacityKg(state, material), contents: emptyMass(), ...spot, rot: 0 });
  return true;
}

/** Opens the second dock, or changes nothing if a bin standing there has nowhere to go. */
function openDock(state: GameState): boolean {
  const next = { ...state, bins: state.bins.map((b) => ({ ...b })), upgrades: { ...state.upgrades, dock2: 1 } };
  if (!openSecondDock(next)) return false;
  state.bins = next.bins;
  applyBinCapacity(state);
  return true;
}

function placeShelter(state: GameState): boolean {
  const spot = findFreeSpot((x, z) => canPlaceShelter(state, x, z, 0), { x: 16, z: 4 });
  if (!spot) return false;
  state.shelter = { ...spot, rot: 0 };
  return true;
}

/** Unloading-zone saturation threshold (kg). */
export function zoneLimitKg(state: GameState): number {
  return upgradeLevel(state, 'zone') > 0 ? SHOP.zoneBigKg : SCHEDULE.zoneSaturationKg;
}

/** Drop-off pads available (the last one is an upgrade). */
export function padCount(state: GameState): number {
  return WORLD.dropPads.pads.length - 1 + Math.min(1, upgradeLevel(state, 'pad'));
}

/** Player speed factor at max carry mass (the trolley helps). */
export function carryMinSpeedFactor(state: GameState): number {
  return upgradeLevel(state, 'trolley') > 0 ? SHOP.trolleyMinSpeedFactor : CARRY.minSpeedFactor;
}
