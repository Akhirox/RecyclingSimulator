import { MACHINES, LINE, LINE_TIERS, SORTER_TARGETS, type MachineKind } from '../data/machines';
import { DOCKS } from '../data/docks';
import { WORLD } from '../data/world';
import type { MaterialId } from '../data/materials';
import type { ItemDef } from '../data/items';
import type { GameState, MachineState } from '../state/gameState';
import { binFootprint, overlaps, type Rect } from './layout';
import { noBuildAreas, openDocks } from './docks';
import { decorInWay } from './decor';
import { crewUpkeep } from './team';

/**
 * Sorting line (GDD § 8.5): pure rules (placement, ports, snapping, purchase) and the belts' velocity field.
 * No three.js, no Rapier: the physics side (entities/conveyors.ts) asks `sampleBelt` where each item is.
 *
 * Frames: a piece's "flow frame" has u along the flow and v to the right of the flow (seen from above), from the
 * middle of its belt. Mirroring flips v. Rotations are quarter turns around +Y, three.js convention
 * (local +X → world −Z for one quarter turn), like the bins.
 */

/** Speed tier of a placed piece (1 = Mk I). */
export function tierOf(m: Pick<MachineState, 'tier'>): number {
  return Math.min(LINE_TIERS.length, Math.max(1, m.tier ?? 1));
}

/** Speed of a piece's belt (m/s) when it runs. */
export function pieceSpeed(m: Pick<MachineState, 'tier'>): number {
  return LINE.speed * LINE_TIERS[tierOf(m) - 1].speed;
}

/** What it costs to bring a piece from tier 1 to `tier` (€). */
export function tierValue(kind: MachineKind, tier: number): number {
  let eur = 0;
  for (let t = 1; t < tier; t++) eur += Math.round((MACHINES[kind].price * LINE_TIERS[t].price) / 5) * 5;
  return eur;
}

/** Precomputed frame of a placed piece. */
export interface MachineFrame {
  m: MachineState;
  /** cos / sin of the rotation (exact: quarter turns). */
  c: number;
  s: number;
  /** +1, or −1 when mirrored. */
  mv: number;
  /** Footprint, for a quick rejection. */
  box: Rect;
}

export function machineFrame(m: MachineState): MachineFrame {
  const th = (m.rot * Math.PI) / 2;
  return {
    m, c: Math.round(Math.cos(th)), s: Math.round(Math.sin(th)), mv: m.mirror ? -1 : 1,
    box: machineFootprint(m.kind, m.x, m.z, m.rot, m.mirror),
  };
}

/** Flow frame (u, v) → world (x, z). */
export function toWorld(f: Pick<MachineFrame, 'c' | 's' | 'mv'> & { m: { x: number; z: number } }, u: number, v: number): { x: number; z: number } {
  const lz = v * f.mv;
  return { x: f.m.x + u * f.c + lz * f.s, z: f.m.z - u * f.s + lz * f.c };
}

/** World direction of the flow frame's axis (du, dv). */
export function dirToWorld(f: Pick<MachineFrame, 'c' | 's' | 'mv'>, du: number, dv: number): { x: number; z: number } {
  const lz = dv * f.mv;
  return { x: du * f.c + lz * f.s, z: -du * f.s + lz * f.c };
}

/** World (x, z) → flow frame (u, v). */
function toFlow(f: MachineFrame, x: number, z: number): { u: number; v: number } {
  const dx = x - f.m.x, dz = z - f.m.z;
  return { u: dx * f.c - dz * f.s, v: (dx * f.s + dz * f.c) * f.mv };
}

/**
 * Ground footprint of a piece (frame, rails, chute, walls). `withOverhang`: also the separators' chute lip, which
 * overhangs at 1 m, above a bin's wall.
 */
export function machineFootprint(kind: MachineKind, x: number, z: number, rot: number, mirror: boolean, withOverhang = false): Rect {
  const d = MACHINES[kind];
  const v0 = -d.left, v1 = d.right + (withOverhang && (kind === 'magnet' || kind === 'sorter') ? LINE.chuteOverhang : 0);
  const f = { m: { x, z }, ...rotOf(rot), mv: mirror ? -1 : 1 };
  const xs: number[] = [], zs: number[] = [];
  for (const u of [-d.length / 2, d.length / 2]) {
    for (const v of [v0, v1]) {
      const p = toWorld(f, u, v);
      xs.push(p.x);
      zs.push(p.z);
    }
  }
  return { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
}

function rotOf(rot: number): { c: number; s: number } {
  const th = (rot * Math.PI) / 2;
  return { c: Math.round(Math.cos(th)), s: Math.round(Math.sin(th)) };
}

/** An end of a belt: where items come in or go out, and the flow direction there (world, unit). */
export interface Port {
  x: number;
  z: number;
  dx: number;
  dz: number;
}

/**
 * The receiving floor's only spot on a dock: over its unloading zone, its back edge on the zone's back edge (vehicle
 * side, +Z), flowing toward the yard (−Z, one quarter turn).
 */
export function receiverPose(dock = 0): { x: number; z: number; rot: number; mirror: boolean } {
  const zone = DOCKS[dock].zone;
  const back = zone.z + zone.d / 2 - 0.1;
  return { x: zone.x, z: back - MACHINES.receiver.length / 2, rot: 1, mirror: false };
}

/**
 * Input and output of a piece. The feeder's and the receiver's inputs are open floors: nothing connects to them.
 * `side`: the splitter's second output.
 */
export function machinePorts(m: Pick<MachineState, 'kind' | 'x' | 'z' | 'rot' | 'mirror'>): { input: Port | null; output: Port; side?: Port } {
  const f = { m, ...rotOf(m.rot), mv: m.mirror ? -1 : 1 };
  const L = MACHINES[m.kind].length;
  const port = (u: number, v: number, du: number, dv: number): Port => {
    const p = toWorld(f, u, v), d = dirToWorld(f, du, dv);
    return { x: p.x, z: p.z, dx: d.x, dz: d.z };
  };
  const input = m.kind === 'feeder' || m.kind === 'receiver' || m.kind === 'extractor' ? null : port(-L / 2, 0, 1, 0);
  // A corner turns to the right of the flow (to the left when mirrored), around a pivot at (−L/2, R).
  const R = LINE.cornerRadius;
  const turned = () => port(-L / 2 + R, R, 0, 1);
  const output = m.kind === 'corner' ? turned() : port(L / 2, 0, 1, 0);
  return m.kind === 'splitter' ? { input, output, side: turned() } : { input, output };
}

/**
 * The no-build areas, with the landfill's cut back to its rail: a line may end over the pit. The receiving floor
 * stands on the unloading zone: the zone's own area is left out for it.
 */
function machineNoBuild(state: GameState, kind: MachineKind): Rect[] {
  const lf = WORLD.landfill, all = noBuildAreas(state);
  const inside = (r: Rect, p: { x: number; z: number }) => r.x0 <= p.x && r.x1 >= p.x && r.z0 <= p.z && r.z1 >= p.z;
  const rects = kind === 'receiver'
    ? all.filter((r) => !DOCKS.some((d) => inside(r, d.zone)))
    : all;
  return rects.flatMap((r) => {
    const isLandfill = r.x0 < lf.x && r.x1 > lf.x && r.z0 < lf.z && r.z1 > lf.z;
    if (!isLandfill) return [r];
    // Up to the rail; over the opening, up to the overhang.
    const edge = LINE.landfillEdgeX, inner = edge - LINE.landfillOverhang;
    const o0 = lf.z - lf.opening / 2, o1 = lf.z + lf.opening / 2;
    return [
      { ...r, x1: inner },
      { x0: inner, z0: r.z0, x1: edge, z1: o0 },
      { x0: inner, z0: o1, x1: edge, z1: r.z1 },
    ];
  });
}

/**
 * The ground a piece really takes, as rectangles (its footprint is their bounding box): the receiving floor is a wide
 * floor and funnel, then a narrow incline, so bins and machines may stand along its incline.
 */
export function machineRects(kind: MachineKind, x: number, z: number, rot: number, mirror: boolean, withOverhang = false): Rect[] {
  if (kind !== 'receiver') return [machineFootprint(kind, x, z, rot, mirror, withOverhang)];
  const R = LINE.receiver, L = MACHINES.receiver.length, d = MACHINES.receiver;
  const f = { m: { x, z }, ...rotOf(rot), mv: mirror ? -1 : 1 };
  const rect = (u0: number, v0: number, u1: number, v1: number): Rect => {
    const a = toWorld(f, u0, v0), b = toWorld(f, u1, v1);
    return { x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z) };
  };
  const t0 = -L / 2 + R.floorLength + R.funnelLength;
  const inclineHalf = LINE.feederMouthWidth / 2 + 0.2;
  return [rect(-L / 2, -d.left, t0, d.right), rect(t0, -inclineHalf, L / 2, inclineHalf)];
}

/** Ground taken by the placed machines, except `exceptId`. */
export function machineFootprints(state: GameState, exceptId?: string, withOverhang = false): Rect[] {
  return state.machines.filter((m) => m.id !== exceptId).flatMap((m) => machineRects(m.kind, m.x, m.z, m.rot, m.mirror, withOverhang));
}

/**
 * Inside the yard, off the reserved areas, not on a bin or another machine. A chute's overhang may
 * be above a bin, not above another machine.
 */
export function canPlaceMachine(state: GameState, id: string, kind: MachineKind, x: number, z: number, rot: number, mirror: boolean): boolean {
  if (kind === 'intake') return false;
  if (kind === 'receiver') {
    const onDock = openDocks(state).some((_, i) => {
      const p = receiverPose(i);
      return Math.abs(x - p.x) <= 1e-3 && Math.abs(z - p.z) <= 1e-3 && rot === p.rot;
    });
    if (!onDock || mirror) return false;
  }
  const fs = machineRects(kind, x, z, rot, mirror);
  const reach = machineRects(kind, x, z, rot, mirror, true);
  const B = WORLD.layout.bound;
  if (reach.some((r) => r.x0 < -B || r.x1 > B || r.z0 < -B || r.z1 > B)) return false;
  const noBuild = machineNoBuild(state, kind);
  if (reach.some((a) => noBuild.some((r) => overlaps(a, r)))) return false;
  if (decorInWay(state, reach)) return false;
  const bins = state.bins.map((b) => binFootprint(b.x, b.z, b.rot));
  if (fs.some((a) => bins.some((b) => overlaps(a, b)))) return false;
  const others = machineFootprints(state, id, true);
  return reach.every((a) => others.every((o) => !overlaps(a, o)));
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Magnetic snap while placing: if this piece's input is close to another piece's output (same flow direction), or its
 * output close to another's input, the piece is moved so that they meet exactly. Returns the pose to use and whether
 * it snapped.
 */
export function snapMachine(
  state: GameState, id: string, kind: MachineKind, x: number, z: number, rot: number, mirror: boolean,
): { x: number; z: number; rot?: number; linked: boolean } {
  if (kind === 'extractor') {
    const at = snapToBin(state, x, z);
    if (at) return { ...at, linked: true };
  }
  const me = machinePorts({ kind, x, z, rot, mirror });
  let best: { dx: number; dz: number; d: number } | null = null;
  const consider = (from: Port | null, to: Port | null) => {
    if (!from || !to) return;
    if (from.dx * to.dx + from.dz * to.dz < 0.99) return;
    const dx = to.x - from.x, dz = to.z - from.z;
    const d = Math.hypot(dx, dz);
    if (d <= LINE.snapDistance && (!best || d < best.d)) best = { dx, dz, d };
  };
  for (const o of state.machines) {
    if (o.id === id) continue;
    const p = machinePorts(o);
    consider(me.input, p.output);
    consider(me.output, p.input);
    if (p.side) consider(me.input, p.side);
    if (me.side) consider(me.side, p.input);
  }
  // A belt that runs by a bin outlet: right under where its bales drop.
  if (!best && (kind === 'belt' || kind === 'longBelt') && me.input) {
    const i = me.input, out = MACHINES.extractor.length / 2 + LINE.extractor.outlet;
    for (const o of state.machines) {
      if (o.kind !== 'extractor' || o.id === id) continue;
      const p = toWorld(machineFrame(o), out, 0), along = (p.x - i.x) * i.dx + (p.z - i.z) * i.dz;
      if (along < 0 || along > MACHINES[kind].length) continue;
      const dx = p.x - i.x - along * i.dx, dz = p.z - i.z - along * i.dz, d = Math.hypot(dx, dz);
      // Within its hood's reach already: it stays where it is.
      const reach = LINE.extractor.outlet - (dx * (p.x - o.x) + dz * (p.z - o.z)) / out;
      if (d > 1e-6 && reach >= LINE.extractor.reach.min + 0.1 && reach <= LINE.extractor.reach.max - 0.1) return { x, z, linked: true };
      if (d <= LINE.snapDistance && (!best || d < (best as { d: number }).d)) best = { dx, dz, d };
    }
  }
  const b = best as { dx: number; dz: number; d: number } | null;
  if (!b) return { x, z, linked: false };
  return { x: round3(x + b.dx), z: round3(z + b.dz), linked: true };
}

/** Bin outlet: the side of a metal bin nearest to a point, if close enough: standing against it, turned away from it. */
function snapToBin(state: GameState, x: number, z: number): { x: number; z: number; rot: number } | null {
  const L = MACHINES.extractor.length, half = MACHINES.extractor.left;
  let best: { x: number; z: number; rot: number } | null = null, near = LINE.extractor.snap;
  for (const b of state.bins) {
    if (b.accepts === 'waste') continue;
    const r = binFootprint(b.x, b.z, b.rot);
    const inX = Math.min(r.x1 - half, Math.max(r.x0 + half, x)), inZ = Math.min(r.z1 - half, Math.max(r.z0 + half, z));
    // Rotations: local +X goes to +X, −Z, −X, +Z.
    const spots = [{ x: r.x1 + L / 2, z: inZ, rot: 0 }, { x: inX, z: r.z0 - L / 2, rot: 1 }, { x: r.x0 - L / 2, z: inZ, rot: 2 }, { x: inX, z: r.z1 + L / 2, rot: 3 }];
    for (const s of spots) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < near) { near = d; best = { x: round3(s.x), z: round3(s.z), rot: s.rot }; }
    }
  }
  return best;
}

/** The piece whose input this piece's output (or a splitter's second output, `side`) feeds exactly, if any. */
export function feedsInto(state: GameState, m: MachineState, side = false): MachineState | null {
  const ports = machinePorts(m), out = side ? ports.side : ports.output;
  if (!out) return null;
  for (const o of state.machines) {
    if (o.id === m.id) continue;
    const inp = machinePorts(o).input;
    if (inp && Math.hypot(inp.x - out.x, inp.z - out.z) < 0.02 && inp.dx * out.dx + inp.dz * out.dz > 0.99) return o;
  }
  return null;
}

// --- Purchase, inventory, settings ---

export function canBuyMachine(state: GameState, kind: MachineKind): boolean {
  return state.money >= MACHINES[kind].price && isUnlocked(state, kind) && (state.phase === 'work' || state.phase === 'evening');
}

/** Whether the player owns the machine this one needs, if any. */
export function isUnlocked(state: GameState, kind: MachineKind): boolean {
  if (kind === 'extractor') return state.factory.owned.mill > 0;
  if (kind === 'intake') return false;
  const req = MACHINES[kind].requires;
  return !req || stockOf(state, req) + machineCount(state, req) > 0;
}

const MACHINE_KINDS = Object.keys(MACHINES) as MachineKind[];

/** How many pieces of this kind wait in the inventory. */
export function stockOf(state: GameState, kind: MachineKind): number {
  return state.inventory[kind] ?? 0;
}

/** Total pieces in the inventory. */
export function stockTotal(state: GameState): number {
  return MACHINE_KINDS.reduce((a, k) => a + stockOf(state, k), 0);
}

/** Speed tier of the next piece of this kind to come out of the inventory: the fastest first. */
export function stockTier(state: GameState, kind: MachineKind): number {
  return Math.max(1, ...(state.stockTiers[kind] ?? []));
}

/** Takes one tier off the list of those in stock: the fastest to place it, the slowest to sell it. */
function takeTier(state: GameState, kind: MachineKind, which: 'fastest' | 'slowest'): number {
  const list = [...(state.stockTiers[kind] ?? [])].sort((a, b) => b - a);
  // Some in stock have no entry: they are tier 1.
  if (list.length === 0 || (which === 'slowest' && stockOf(state, kind) > list.length)) return 1;
  const t = which === 'fastest' ? list.shift()! : list.pop()!;
  if (list.length > 0) state.stockTiers[kind] = list;
  else delete state.stockTiers[kind];
  return t;
}

function addStock(state: GameState, kind: MachineKind, n: number): void {
  const v = stockOf(state, kind) + n;
  if (v > 0) state.inventory[kind] = v;
  else delete state.inventory[kind];
}

/** Buys a piece: it goes to the inventory, to be placed from there. */
export function buyMachine(state: GameState, kind: MachineKind): boolean {
  if (!canBuyMachine(state, kind)) return false;
  state.money -= MACHINES[kind].price;
  addStock(state, kind, 1);
  return true;
}

/** Places a piece from the inventory. Returns its id, or null (none in stock, spot not free). */
export function placeMachine(state: GameState, kind: MachineKind, x: number, z: number, rot: number, mirror: boolean): string | null {
  if (stockOf(state, kind) <= 0) return null;
  const r = ((rot % 4) + 4) % 4;
  const mir = mirror && MACHINES[kind].mirrorable;
  const id = `m${state.machineSeq + 1}`;
  if (!canPlaceMachine(state, id, kind, x, z, r, mir)) return null;
  state.machineSeq += 1;
  const tier = takeTier(state, kind, 'fastest');
  addStock(state, kind, -1);
  state.machines.push({
    id, kind, x, z, rot: r, mirror: mir,
    ...(tier > 1 ? { tier } : {}),
    ...(kind === 'sorter' ? { target: SORTER_TARGETS[1] } : {}),
  });
  return id;
}

/** Puts a placed piece back in the inventory. */
export function storeMachine(state: GameState, id: string): MachineKind | null {
  const i = state.machines.findIndex((m) => m.id === id);
  if (i < 0 || state.machines[i].kind === 'intake') return null;
  const { kind, tier } = state.machines[i];
  state.machines.splice(i, 1);
  addStock(state, kind, 1);
  if (tier && tier > 1) state.stockTiers[kind] = [...(state.stockTiers[kind] ?? []), tier];
  return kind;
}

/** Resale price of one piece, with its speed tier. */
export function resaleValue(kind: MachineKind, tier = 1): number {
  return Math.round((MACHINES[kind].price + tierValue(kind, tier)) * LINE.resaleFactor);
}

/** Tier of the piece that would be sold first: the slowest in stock. */
export function sellTier(state: GameState, kind: MachineKind): number {
  const list = state.stockTiers[kind] ?? [];
  return list.length > 0 && stockOf(state, kind) <= list.length ? Math.min(...list) : 1;
}

/** Sells one piece from the inventory (part of its price). Returns the refund, 0 if none in stock. */
export function sellStock(state: GameState, kind: MachineKind): number {
  if (stockOf(state, kind) <= 0) return 0;
  const tier = takeTier(state, kind, 'slowest');
  addStock(state, kind, -1);
  const refund = resaleValue(kind, tier);
  state.money += refund;
  return refund;
}

export function moveMachine(state: GameState, id: string, x: number, z: number, rot: number, mirror: boolean): boolean {
  const m = state.machines.find((x) => x.id === id);
  const r = ((rot % 4) + 4) % 4;
  const mir = mirror && MACHINES[m?.kind ?? 'belt'].mirrorable;
  if (!m || !canPlaceMachine(state, id, m.kind, x, z, r, mir)) return false;
  Object.assign(m, { x, z, rot: r, mirror: mir });
  return true;
}

/** Optical sorter: the next material to eject. */
export function cycleSorterTarget(state: GameState, id: string): MaterialId | null {
  const m = state.machines.find((x) => x.id === id);
  if (!m || m.kind !== 'sorter') return null;
  const i = SORTER_TARGETS.indexOf(m.target ?? SORTER_TARGETS[0]);
  m.target = SORTER_TARGETS[(i + 1) % SORTER_TARGETS.length];
  return m.target;
}

/** Receiving floor: opens or closes its overflow gates. Returns the new setting, null if not a receiving floor. */
export function toggleOverflow(state: GameState, id: string): boolean | null {
  const m = state.machines.find((x) => x.id === id);
  if (!m || m.kind !== 'receiver') return null;
  m.overflow = !m.overflow;
  return m.overflow;
}

/** Middle of a receiving floor's overflow gate on the given side (+1: toward positive v), in the world. */
export function overflowGate(m: MachineState, side: 1 | -1): { x: number; z: number } {
  const R = LINE.receiver;
  const u = -MACHINES.receiver.length / 2 + R.floorLength - R.overflowLength / 2;
  return toWorld(machineFrame(m), u, side * (R.floorWidth / 2 + 0.05));
}

/**
 * Which overflow gates open, with the gates set open: the one on the side of the metal bins, where the robots take
 * what comes out; the other one if bins or machines stand right against it; both when neither side is better.
 */
export function overflowSides(state: GameState, m: MachineState): { pos: boolean; neg: boolean } {
  if (m.kind !== 'receiver' || !m.overflow) return { pos: false, neg: false };
  const both = { pos: true, neg: true };
  const taken = [...state.bins.map((b) => binFootprint(b.x, b.z, b.rot)), ...machineFootprints(state, m.id)];
  const isClear = (side: 1 | -1) => {
    const R = LINE.receiver, g = overflowGate(m, side), o = dirToWorld(machineFrame(m), 0, side), k = R.overflowClear, h = R.overflowLength / 2;
    const xs = [g.x + o.x * k, g.x - o.z * h, g.x + o.z * h], zs = [g.z + o.z * k, g.z - o.x * h, g.z + o.x * h];
    const area = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
    return !taken.some((r) => overlaps(r, area));
  };
  const cp = isClear(1), cn = isClear(-1);
  if (cp !== cn) return { pos: cp, neg: cn };
  const metal = state.bins.filter((b) => b.accepts !== 'waste');
  if (!cp || metal.length === 0) return both;
  const far = (side: 1 | -1) => {
    const g = overflowGate(m, side);
    return metal.reduce((a, b) => a + Math.hypot(b.x - g.x, b.z - g.z), 0) / metal.length;
  };
  const d = far(1) - far(-1);
  return Math.abs(d) < 1 ? both : { pos: d < 0, neg: d > 0 };
}

/** Electricity and upkeep of the machines and the robots (€ per day). */
export function machinesDailyCost(state: GameState): number {
  return state.machines.reduce((a, m) => a + pieceDailyCost(m.kind, tierOf(m)), 0) + crewUpkeep(state);
}

/** Daily cost of a line piece at a speed tier (€). */
export function pieceDailyCost(kind: MachineKind, tier: number): number {
  return Math.ceil(MACHINES[kind].dailyCost * LINE_TIERS[tier - 1].upkeep);
}

export function machineCount(state: GameState, kind: MachineKind): number {
  return state.machines.filter((m) => m.kind === kind).length;
}

// --- Velocity field ---

/** Where an item is on a belt, and how the belt wants it to move. */
export interface BeltSample {
  /** Flow direction (world, unit; with a vertical part on the feeder's incline). */
  ax: number;
  ay: number;
  az: number;
  /** Horizontal unit vector across the flow, pointing toward positive `offset`. */
  lx: number;
  lz: number;
  /** Signed distance from the belt's center line (m). */
  offset: number;
  /** Height of the belt's surface under the item. */
  surfaceY: number;
  /** Position along the piece (m from its middle). */
  u: number;
  /** Distance along the flow from the input and to the output (m). */
  fromStart: number;
  toEnd: number;
  /** In a separator's eject zone. */
  inEjectZone: boolean;
  /** Speed the belt carries items at here (m/s). */
  speed: number;
  /** Sideways velocity the belt steers items to (m/s, toward positive `offset`). */
  latTarget: number;
  /**
   * Whether the jam guard watches items here: not on the receiving floor, where items wait their turn in a heap
   * (hops there would make the heap boil).
   */
  guard: boolean;
  /**
   * Yaw rate (rad/s, around +Y) the item should turn at: on a corner, items turn with the flow like on a curved belt
   * (a long item stays lengthwise); elsewhere 0 (no spinning).
   */
  yawRate: number;
}

const H = LINE.beltHeight;

/**
 * Whether the point (an item's center) is carried by this piece, and how. Fills `out` and returns true if so.
 * `toSide`: on a splitter, the item goes to the second output.
 */
export function sampleBelt(f: MachineFrame, px: number, py: number, pz: number, out: BeltSample, toSide = false): boolean {
  const b = f.box, mg = LINE.margin;
  if (px < b.x0 - mg || px > b.x1 + mg || pz < b.z0 - mg || pz > b.z1 + mg) return false;
  const { u, v } = toFlow(f, px, pz);
  const kind = f.m.kind;
  if (kind === 'extractor') return false;
  const L = MACHINES[kind].length;
  if (u < -L / 2 || u > L / 2) return false;

  let surfaceY = H, half = LINE.beltWidth / 2, du = 1, dv = 0, offset = v, rx = 0, rv = 1, slope = 0;
  // The whole velocity field scales with the piece's speed tier.
  const k0 = LINE_TIERS[tierOf(f.m) - 1].speed, V = LINE.speed * k0;
  const turns = kind === 'corner' || (kind === 'splitter' && toSide);
  let speed = V, guard = true, latTarget = NaN, fromStart = u + L / 2, toEnd = L / 2 - u;
  if (kind === 'receiver') {
    const R = LINE.receiver;
    const t = u + L / 2;
    const mouthHalf = LINE.feederMouthWidth / 2, floorHalf = R.floorWidth / 2;
    if (t < R.floorLength) {
      surfaceY = R.floorHeight;
      half = floorHalf;
      speed = R.floorSpeed * k0;
      guard = false;
      latTarget = -(Math.max(-1, Math.min(1, v / half))) * R.floorDrift * speed;
    } else if (t < R.floorLength + R.funnelLength) {
      const k = (t - R.floorLength) / R.funnelLength;
      surfaceY = R.floorHeight;
      half = floorHalf + (mouthHalf - floorHalf) * k;
      speed = R.floorSpeed * k0 + (V - R.floorSpeed * k0) * k;
      // The walls close in at `taper` m per m: an item keeps its share of the width, a bit faster.
      const taper = (floorHalf - mouthHalf) / R.funnelLength;
      latTarget = -(Math.max(-1.2, Math.min(1.2, v / half))) * taper * speed * R.funnelSqueeze;
    } else {
      const t0 = R.floorLength + R.funnelLength;
      half = mouthHalf;
      slope = Math.atan2(H - R.floorHeight, L - t0);
      surfaceY = R.floorHeight + ((t - t0) / (L - t0)) * (H - R.floorHeight);
      latTarget = inclineSqueeze(v, (t - t0) / (L - t0), L - t0, k0);
    }
  } else if (kind === 'feeder') {
    half = LINE.feederMouthWidth / 2;
    const u0 = -L / 2 + LINE.feederMouth;
    if (u > u0) {
      slope = Math.atan2(H, L / 2 - u0);
      surfaceY = ((u - u0) / (L / 2 - u0)) * H;
      latTarget = inclineSqueeze(v, (u - u0) / (L / 2 - u0), L / 2 - u0, k0);
    } else surfaceY = 0;
  } else if (turns) {
    // Quarter circle of radius R around the pivot at (−L/2, R): from the input edge to the right-hand edge.
    const R = LINE.cornerRadius;
    const pu = u + L / 2, pv = v - R;
    const r = Math.hypot(pu, pv);
    if (r < 1e-6) return false;
    offset = r - R;
    // Radial (outward) and tangential (along the flow) directions in the flow frame.
    rx = pu / r;
    rv = pv / r;
    du = -rv;
    dv = rx;
    // Outward = toward positive offset.
    if (v < -MACHINES[kind].left || v > MACHINES[kind].right) return false;
    fromStart = Math.atan2(pu, -pv) * R;
    toEnd = (Math.PI / 2) * R - fromStart;
  }
  if (Math.abs(offset) > half + mg) return false;
  const above = py - surfaceY;
  if (above < LINE.minAbove || above > LINE.maxAbove) return false;

  const a = dirToWorld(f, du, dv);
  const cs = Math.cos(slope);
  out.ax = a.x * cs;
  out.az = a.z * cs;
  out.ay = Math.sin(slope);
  const l = turns ? dirToWorld(f, rx, rv) : dirToWorld(f, 0, 1);
  out.lx = l.x;
  out.lz = l.z;
  out.offset = offset;
  out.surfaceY = surfaceY;
  out.u = u;
  out.fromStart = fromStart;
  out.toEnd = toEnd;
  out.inEjectZone = (kind === 'magnet' || kind === 'sorter') && Math.abs(u) <= LINE.ejectZone;
  out.speed = speed;
  out.latTarget = Number.isNaN(latTarget) ? k0 * Math.max(-LINE.maxCenteringSpeed, Math.min(LINE.maxCenteringSpeed, -LINE.centering * offset)) : latTarget;
  out.guard = guard;
  // Turning from +u to +v is a negative rotation around +Y (mirrored: positive).
  out.yawRate = turns ? (-f.mv * V) / LINE.cornerRadius : 0;
  return true;
}

/**
 * Sideways velocity on an incline, `k` (0..1) of the way up a `len` m incline: the allowed width shrinks from the
 * mouth to LINE.inclineTopHalf at the top, and items close in at least as fast (plain centering if that is faster).
 */
function inclineSqueeze(v: number, k: number, len: number, speedFactor: number): number {
  const mouthHalf = LINE.feederMouthWidth / 2, top = LINE.inclineTopHalf;
  const allowed = mouthHalf + (top - mouthHalf) * k;
  const squeeze = -(Math.max(-1.5, Math.min(1.5, v / allowed))) * ((mouthHalf - top) / len) * LINE.speed * 1.3;
  const center = Math.max(-LINE.maxCenteringSpeed, Math.min(LINE.maxCenteringSpeed, -LINE.centering * v));
  return (Math.abs(squeeze) > Math.abs(center) ? squeeze : center) * speedFactor;
}

/**
 * New yaw rate of a carried item. On a corner it turns with the flow (BeltSample.yawRate); on a straight piece a long
 * item whose long axis lies (horizontally) along (axisX, axisZ) turns to lie along the flow; anything else stops
 * spinning. `axisX/Z` = 0 for an item with no long axis or standing on end.
 */
export function beltYawRate(s: BeltSample, wy: number, axisX = 0, axisZ = 0): number {
  if (s.yawRate !== 0) return wy + (s.yawRate - wy) * LINE.turnBlend;
  if (Math.hypot(axisX, axisZ) < 0.5) return wy + (0 - wy) * LINE.spinBlend;
  // Yaw angles as three.js measures them (rotation.y maps +X to (cos, −sin)); the axis has no front: modulo π.
  let d = Math.atan2(-s.az, s.ax) - Math.atan2(-axisZ, axisX);
  d = ((d % Math.PI) + Math.PI) % Math.PI;
  if (d > Math.PI / 2) d -= Math.PI;
  const target = Math.max(-LINE.alignMaxRate, Math.min(LINE.alignMaxRate, d * LINE.alignGain));
  return wy + (target - wy) * LINE.turnBlend;
}

/** What a separator takes out: steel for the magnet, the chosen material for the optical sorter. */
export function ejects(m: MachineState, material: MaterialId): boolean {
  if (m.kind === 'magnet') return material === 'steel';
  if (m.kind === 'sorter') return material === (m.target ?? SORTER_TARGETS[1]);
  return false;
}

/** Whether a separator takes this item out. Never a composite: only a crusher opens it (systems/crusher.ts). */
export function ejectsItem(m: MachineState, def: ItemDef): boolean {
  return !def.composite && !def.find && ejects(m, def.material);
}

/** World direction (unit, horizontal) toward a separator's chute. */
export function ejectDirection(f: MachineFrame): { x: number; z: number } {
  return dirToWorld(f, 0, 1);
}

/**
 * New velocity of an item carried by a belt: its velocity along the flow eases toward the belt speed and its sideways
 * velocity toward the centering speed; the rest (falling, bouncing) is left to the physics.
 */
export function beltVelocity(s: BeltSample, v: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
  const along = v.x * s.ax + v.y * s.ay + v.z * s.az;
  const lat = v.x * s.lx + v.z * s.lz;
  const dA = (s.speed - along) * LINE.alongBlend;
  const dL = (s.latTarget - lat) * LINE.lateralBlend;
  return {
    x: v.x + dA * s.ax + dL * s.lx,
    y: v.y + dA * s.ay,
    z: v.z + dA * s.az + dL * s.lz,
  };
}
