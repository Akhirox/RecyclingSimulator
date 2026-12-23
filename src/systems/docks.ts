import { DOCKS, WASTE_SKIP, type DockDef } from '../data/docks';
import { WORLD } from '../data/world';
import { ROBOT } from '../data/robots';
import type { GameState, MachineState } from '../state/gameState';
import { emptyMass } from '../state/gameState';
// Circular with layout.ts and machines.ts, but only used inside functions.
import { binFootprint, canPlaceBin, findFreeSpot, overlaps, shelterFootprint, type Rect } from './layout';
import { machineRects } from './machines';
import { breakBlockRect } from './composites';

/** Unloading docks (GDD § 8.8): which are open, what they reserve in the yard. Pure. */

export function dockCount(state: GameState): number {
  return 1 + Math.min(DOCKS.length - 1, state.upgrades.dock2 ?? 0);
}

export function openDocks(state: GameState): DockDef[] {
  return DOCKS.slice(0, dockCount(state));
}

/** Where nothing can be placed today. */
export function noBuildAreas(state: GameState): Rect[] {
  return [...WORLD.layout.noBuild, breakBlockRect(), ...openDocks(state).slice(1).map((d) => d.noBuild)];
}

/** Where robots never drive today. */
export function robotNoGo(state: GameState): Rect[] {
  return [...ROBOT.noGo, ...openDocks(state).slice(1).map((d) => d.noGo)];
}

/** What stands where the second dock would open and must be moved by the player: machines, the shelter. */
export function dockBlockers(state: GameState): { machines: MachineState[]; shelter: boolean } {
  const area = DOCKS[1].noBuild, sh = state.shelter;
  return {
    machines: state.machines.filter((m) => machineRects(m.kind, m.x, m.z, m.rot, m.mirror, true).some((r) => overlaps(r, area))),
    shelter: !!sh && overlaps(shelterFootprint(sh.x, sh.z, sh.rot), area),
  };
}

/**
 * Opens the second dock (its upgrade must already be counted in the state): bins standing there go to the nearest
 * free spot, and the waste skip is delivered. False (state possibly part changed: work on a copy) if there is no room.
 */
export function openSecondDock(state: GameState): boolean {
  const area = DOCKS[1].noBuild;
  for (const b of state.bins) {
    if (!overlaps(binFootprint(b.x, b.z, b.rot), area)) continue;
    const spot = findFreeSpot((x, z) => canPlaceBin(state, b.id, x, z, b.rot), b);
    if (!spot) return false;
    Object.assign(b, spot);
  }
  return addWasteSkip(state);
}

/** A skip for waste, near the second dock. */
export function addWasteSkip(state: GameState): boolean {
  let n = 1;
  while (state.bins.some((b) => b.id === `bin-waste-${n}`)) n++;
  const id = `bin-waste-${n}`;
  const spot = findFreeSpot((x, z) => canPlaceBin(state, id, x, z, 0), WASTE_SKIP.near);
  if (!spot) return false;
  state.bins.push({ id, accepts: 'waste', capacityKg: WASTE_SKIP.capacityKg, contents: emptyMass(), ...spot, rot: 0 });
  return true;
}
