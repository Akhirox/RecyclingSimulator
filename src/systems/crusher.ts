import { LINE, LINE_TIERS, MACHINES } from '../data/machines';
import { ITEMS, type ItemId } from '../data/items';
import type { GameState, HopperState, MachineState } from '../state/gameState';
import { machineFrame, tierOf, toWorld, type MachineFrame } from './machines';

/** The crusher (GDD § 8.5): what goes in whole comes out in pieces. Pure rules; the world side is entities/crushers.ts. */

const C = LINE.crusher;

export function hopperOf(m: MachineState): HopperState {
  return (m.hopper ??= { queue: [], left: 0, out: [] });
}

/** Whether it takes one more item. */
export function hasRoom(m: MachineState): boolean {
  return m.kind === 'crusher' && !m.stopped && (m.hopper?.queue.length ?? 0) < C.capacity;
}

/** How many more items the crushers take, all together. */
export function crusherRoom(state: GameState): number {
  return state.machines.reduce((a, m) => a + (hasRoom(m) ? C.capacity - (m.hopper?.queue.length ?? 0) : 0), 0);
}

/** Time it takes to go through an item (s). Items that are not mixed are not harmed. */
export function crushTime(m: MachineState, id: ItemId): number {
  const def = ITEMS[id];
  return (def.composite ? C.baseS + C.perKgS * def.massKg : C.throughS) / LINE_TIERS[tierOf(m) - 1].speed;
}

/** An item fell into the hopper. */
export function takeIn(m: MachineState, id: ItemId): void {
  const h = hopperOf(m);
  h.queue.push(id);
  if (h.queue.length === 1) h.left = crushTime(m, id);
}

/** Crushes for `dt` seconds. Returns the item just finished: its pieces now wait to come out. */
export function crush(m: MachineState, dt: number): ItemId | null {
  const h = m.hopper;
  // One at a time: the pieces of the last one leave first.
  if (!h || h.queue.length === 0 || h.out.length > 0 || m.stopped) return null;
  h.left -= dt;
  if (h.left > 0) return null;
  const id = h.queue.shift()!;
  h.out.push(...(ITEMS[id].composite?.pieces ?? [id]));
  h.left = h.queue.length > 0 ? crushTime(m, h.queue[0]) : 0;
  return id;
}

/** Everything inside, taken out: whole items and pieces (the machine is put away). */
export function emptyHopper(m: MachineState): ItemId[] {
  const h = m.hopper;
  if (!h) return [];
  delete m.hopper;
  return [...h.out, ...h.queue];
}

/** Mass inside the crushers (kg): still waste to sort. */
export function crusherKg(state: GameState): number {
  let kg = 0;
  for (const m of state.machines) for (const id of [...(m.hopper?.queue ?? []), ...(m.hopper?.out ?? [])]) if (!ITEMS[id].find) kg += ITEMS[id].massKg;
  return kg;
}

/** Whether a point is in the opening of the hopper. */
export function overHopper(f: MachineFrame, x: number, y: number, z: number): boolean {
  if (y > C.takeBelow || y < 0.2) return false;
  const dx = x - f.m.x, dz = z - f.m.z;
  const u = dx * f.c - dz * f.s, v = (dx * f.s + dz * f.c) * f.mv;
  const h = C.hopper;
  return u > h.u0 && u < h.u1 && v > h.v0 && v < h.v1;
}

/** Where to bring a mixed item to a crusher: for the robots, or a marker. */
export interface CrusherDrop {
  machineId: string;
  /** Let go here: above the middle of the hopper. */
  x: number;
  y: number;
  z: number;
  /** Stand here, on the ground, beside the hopper. */
  stand: { x: number; z: number };
}

/** The crushers that run and have room, with the place to drop mixed items at each. */
export function crusherDrops(state: GameState): CrusherDrop[] {
  return state.machines.filter(hasRoom).map((m) => {
    const f = machineFrame(m), h = C.hopper;
    const u = (h.u0 + h.u1) / 2, p = toWorld(f, u, (h.v0 + h.v1) / 2);
    return { machineId: m.id, x: p.x, y: C.rimHeight + 0.3, z: p.z, stand: toWorld(f, u, MACHINES.crusher.right + 0.6) };
  });
}
