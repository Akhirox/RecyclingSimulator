import { WORLD } from '../data/world';
import type { GameState } from '../state/gameState';
// Circular with machines.ts, but only used inside functions.
import { machineFootprints } from './machines';
import { noBuildAreas } from './docks';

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
function rectFootprint(x: number, z: number, rot: number, w: number, d: number): Rect {
  const [hw, hd] = rot % 2 === 0 ? [w / 2, d / 2] : [d / 2, w / 2];
  return { x0: x - hw, z0: z - hd, x1: x + hw, z1: z + hd };
}

/** Shelter roof footprint (GDD § 8.4). */
export function shelterFootprint(x: number, z: number, rot: number): Rect {
  const s = WORLD.shelter;
  return rectFootprint(x, z, rot, s.w, s.d);
}

/** The shelter's 4 posts (the only solid parts), at the roof's corners. */
export function shelterPosts(x: number, z: number, rot: number): Rect[] {
  const f = shelterFootprint(x, z, rot);
  const p = WORLD.shelter.post;
  return [[f.x0, f.z0], [f.x1 - p, f.z0], [f.x0, f.z1 - p], [f.x1 - p, f.z1 - p]].map(([a, b]) => ({ x0: a, z0: b, x1: a + p, z1: b + p }));
}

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
  const sh = state.shelter;
  if (sh && shelterPosts(sh.x, sh.z, sh.rot).some((p) => overlaps(f, p))) return false;
  if (machineFootprints(state).some((r) => overlaps(f, r))) return false;
  return state.bins.every((b) => b.id === binId || !overlaps(f, binFootprint(b.x, b.z, b.rot)));
}

/** The shelter's roof stays off reserved areas; its posts must not stand on a bin (bins can go under the roof). */
export function canPlaceShelter(state: GameState, x: number, z: number, rot: number): boolean {
  if (!inYard(state, shelterFootprint(x, z, rot))) return false;
  const bins = [...state.bins.map((b) => binFootprint(b.x, b.z, b.rot)), ...machineFootprints(state, undefined, true)];
  return shelterPosts(x, z, rot).every((p) => bins.every((b) => !overlaps(p, b)));
}

export function moveShelter(state: GameState, x: number, z: number, rot: number): boolean {
  const r = ((rot % 4) + 4) % 4;
  if (!state.shelter || !canPlaceShelter(state, x, z, r)) return false;
  state.shelter = { x, z, rot: r };
  return true;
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
