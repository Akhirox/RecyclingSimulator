import { WORLD } from '../data/world';
import type { GameState } from '../state/gameState';
// Circular with machines.ts, but only used inside functions.
import { machineFootprints } from './machines';
import { noBuildAreas } from './docks';
import { decorInWay } from './decor';

/** Yard layout rules (GDD § 3.4): pure, no three.js. */

export interface Rect { x0: number; z0: number; x1: number; z1: number }

/** Snaps a coordinate to the placement grid. */
export function snap(v: number): number {
  const g = WORLD.layout.gridStep;
  return Math.round(v / g) * g;
}

/**
 * Ground footprint of a bin (its body plus the concrete kerb around its pit), for a rotation of
 * `rot` quarter turns around +Y (three.js convention: local +X → world −Z for one quarter turn).
 */
export function binFootprint(x: number, z: number, rot: number): Rect {
  const b = WORLD.bins;
  const lx0 = -b.length / 2 - b.kerb, lx1 = b.length / 2 + b.kerb;
  const lz0 = -b.width / 2 - b.kerb, lz1 = b.width / 2 + b.kerb;
  const th = (rot * Math.PI) / 2;
  const c = Math.round(Math.cos(th)), s = Math.round(Math.sin(th));
  const xs: number[] = [], zs: number[] = [];
  for (const lx of [lx0, lx1]) {
    for (const lz of [lz0, lz1]) {
      xs.push(x + lx * c + lz * s);
      zs.push(z - lx * s + lz * c);
    }
  }
  return { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
}

/** Footprint of a `w` × `d` rectangle (local X × Z) centered at (x, z), turned by `rot` quarter turns. */
function inYard(state: GameState, f: Rect): boolean {
  const L = WORLD.layout;
  return f.x0 >= -L.bound && f.x1 <= L.bound && f.z0 >= -L.bound && f.z1 <= L.bound && !noBuildAreas(state).some((r) => overlaps(f, r));
}

/** Strict overlap (touching edges is fine: bins can stand side by side). */
export function overlaps(a: Rect, b: Rect): boolean {
  const e = 1e-3;
  return a.x0 < b.x1 - e && b.x0 < a.x1 - e && a.z0 < b.z1 - e && b.z0 < a.z1 - e;
}

/** Whether `binId` can stand at (x, z, rot): inside the yard, off reserved areas, not on another bin. */
export function canPlaceBin(state: GameState, binId: string, x: number, z: number, rot: number): boolean {
  const f = binFootprint(x, z, rot);
  if (!inYard(state, f)) return false;
  if (machineFootprints(state).some((r) => overlaps(f, r)) || decorInWay(state, [f])) return false;
  return state.bins.every((b) => b.id === binId || !overlaps(f, binFootprint(b.x, b.z, b.rot)));
}

/**
 * First valid spot for something new, scanning the grid outwards from `near` (rotation `rot`).
 * Returns null if the yard is full.
 */
export function findFreeSpot(ok: (x: number, z: number) => boolean, near: { x: number; z: number }): { x: number; z: number } | null {
  const g = WORLD.layout.gridStep, B = WORLD.layout.bound;
  for (let r = 0; r <= (2 * B) / g; r++) {
    for (let i = -r; i <= r; i++) {
      for (const [dx, dz] of [[i, -r], [i, r], [-r, i], [r, i]]) {
        const x = snap(near.x + dx * g), z = snap(near.z + dz * g);
        if (ok(x, z)) return { x, z };
      }
    }
  }
  return null;
}

/** Moves a bin if the spot is valid. Its contents move with it. */
export function moveBin(state: GameState, binId: string, x: number, z: number, rot: number): boolean {
  const bin = state.bins.find((b) => b.id === binId);
  const r = ((rot % 4) + 4) % 4;
  if (!bin || !canPlaceBin(state, binId, x, z, r)) return false;
  bin.x = x;
  bin.z = z;
  bin.rot = r;
  return true;
}
