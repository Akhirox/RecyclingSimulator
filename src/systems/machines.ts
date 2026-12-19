import { MACHINES, LINE, SORTER_TARGETS, type MachineKind } from '../data/machines';
import { WORLD } from '../data/world';
import type { MaterialId } from '../data/materials';
import type { GameState, MachineState } from '../state/gameState';
import { binFootprint, findFreeSpot, overlaps, shelterPosts, type Rect } from './layout';

/**
 * Sorting line (GDD § 8.5): pure rules (placement, ports, snapping, purchase) and the belts' velocity field.
 * No three.js, no Rapier: the physics side (entities/conveyors.ts) asks `sampleBelt` where each item is.
 *
 * Frames: a piece's "flow frame" has u along the flow and v to the right of the flow (seen from above), from the
 * middle of its belt. Mirroring flips v. Rotations are quarter turns around +Y, three.js convention
 * (local +X → world −Z for one quarter turn), like the bins.
 */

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

/** Input and output of a piece. The feeder's input is its mouth on the ground: nothing connects to it. */
export function machinePorts(m: Pick<MachineState, 'kind' | 'x' | 'z' | 'rot' | 'mirror'>): { input: Port | null; output: Port } {
  const f = { m, ...rotOf(m.rot), mv: m.mirror ? -1 : 1 };
  const L = MACHINES[m.kind].length;
  const port = (u: number, v: number, du: number, dv: number): Port => {
    const p = toWorld(f, u, v), d = dirToWorld(f, du, dv);
    return { x: p.x, z: p.z, dx: d.x, dz: d.z };
  };
  const input = m.kind === 'feeder' ? null : port(-L / 2, 0, 1, 0);
  // A corner turns to the right of the flow (to the left when mirrored), around a pivot at (−L/2, R).
  const R = LINE.cornerRadius;
  const output = m.kind === 'corner' ? port(-L / 2 + R, R, 0, 1) : port(L / 2, 0, 1, 0);
  return { input, output };
}

/** The no-build areas, with the landfill's cut back to its rail: a line may end over the pit. */
function machineNoBuild(): Rect[] {
  const lf = WORLD.landfill;
  return WORLD.layout.noBuild.map((r) => {
    const isLandfill = r.x0 < lf.x && r.x1 > lf.x && r.z0 < lf.z && r.z1 > lf.z;
    return isLandfill ? { ...r, x1: Math.min(r.x1, LINE.landfillEdgeX) } : r;
  });
}

/** Footprints of the placed machines, except `exceptId`. */
export function machineFootprints(state: GameState, exceptId?: string): Rect[] {
  return state.machines.filter((m) => m.id !== exceptId).map((m) => machineFootprint(m.kind, m.x, m.z, m.rot, m.mirror));
}

/**
 * Inside the yard, off the reserved areas, not on a bin, another machine or a shelter post. A chute's overhang may
 * be above a bin, not above another machine.
 */
export function canPlaceMachine(state: GameState, id: string, kind: MachineKind, x: number, z: number, rot: number, mirror: boolean): boolean {
  const f = machineFootprint(kind, x, z, rot, mirror);
  const reach = machineFootprint(kind, x, z, rot, mirror, true);
  const B = WORLD.layout.bound;
  if (reach.x0 < -B || reach.x1 > B || reach.z0 < -B || reach.z1 > B) return false;
  if (machineNoBuild().some((r) => overlaps(reach, r))) return false;
  if (state.bins.some((b) => overlaps(f, binFootprint(b.x, b.z, b.rot)))) return false;
  const sh = state.shelter;
  if (sh && shelterPosts(sh.x, sh.z, sh.rot).some((p) => overlaps(reach, p))) return false;
  return state.machines.every((o) => o.id === id || !overlaps(reach, machineFootprint(o.kind, o.x, o.z, o.rot, o.mirror, true)));
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Magnetic snap while placing: if this piece's input is close to another piece's output (same flow direction), or its
 * output close to another's input, the piece is moved so that they meet exactly. Returns the pose to use and whether
 * it snapped.
 */
export function snapMachine(
  state: GameState, id: string, kind: MachineKind, x: number, z: number, rot: number, mirror: boolean,
): { x: number; z: number; linked: boolean } {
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
  }
  const b = best as { dx: number; dz: number; d: number } | null;
  if (!b) return { x, z, linked: false };
  return { x: round3(x + b.dx), z: round3(z + b.dz), linked: true };
}

/** Whether a piece's output feeds another piece's input exactly (for the "connected" lights). */
export function feedsInto(state: GameState, m: MachineState): MachineState | null {
  const out = machinePorts(m).output;
  for (const o of state.machines) {
    if (o.id === m.id) continue;
    const inp = machinePorts(o).input;
    if (inp && Math.hypot(inp.x - out.x, inp.z - out.z) < 0.02 && inp.dx * out.dx + inp.dz * out.dz > 0.99) return o;
  }
  return null;
}

// --- Purchase, resale, settings ---

export function canBuyMachine(state: GameState, kind: MachineKind): boolean {
  return state.money >= MACHINES[kind].price && (state.phase === 'work' || state.phase === 'evening');
}

/** Where a new machine is put: the first free spot near here. */
export const MACHINE_DELIVERY_SPOT = { x: 21, z: -12 };

/** Buys a machine and puts it at a free spot (rotation 0). Returns its id, or null (no money, no room). */
export function buyMachine(state: GameState, kind: MachineKind, near = MACHINE_DELIVERY_SPOT): string | null {
  if (!canBuyMachine(state, kind)) return null;
  const id = `m${state.machineSeq + 1}`;
  const spot = findFreeSpot((x, z) => canPlaceMachine(state, id, kind, x, z, 0, false), near);
  if (!spot) return null;
  state.machineSeq += 1;
  state.money -= MACHINES[kind].price;
  state.machines.push({ id, kind, ...spot, rot: 0, mirror: false, ...(kind === 'sorter' ? { target: SORTER_TARGETS[1] } : {}) });
  return id;
}

/** Sells a machine back (part of its price). */
export function sellMachine(state: GameState, id: string): number {
  const i = state.machines.findIndex((m) => m.id === id);
  if (i < 0) return 0;
  const refund = Math.round(MACHINES[state.machines[i].kind].price * LINE.resaleFactor);
  state.machines.splice(i, 1);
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

/** Electricity and upkeep of all the machines (€ per day). */
export function machinesDailyCost(state: GameState): number {
  return state.machines.reduce((a, m) => a + MACHINES[m.kind].dailyCost, 0);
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
  /** In a separator's eject zone. */
  inEjectZone: boolean;
  /**
   * Yaw rate (rad/s, around +Y) the item should turn at: on a corner, items turn with the flow like on a curved belt
   * (a long item stays lengthwise); elsewhere 0 (no spinning).
   */
  yawRate: number;
}

const H = LINE.beltHeight;

/**
 * Whether the point (an item's center) is carried by this piece, and how. Fills `out` and returns true if so.
 */
export function sampleBelt(f: MachineFrame, px: number, py: number, pz: number, out: BeltSample): boolean {
  const b = f.box, mg = LINE.margin;
  if (px < b.x0 - mg || px > b.x1 + mg || pz < b.z0 - mg || pz > b.z1 + mg) return false;
  const { u, v } = toFlow(f, px, pz);
  const kind = f.m.kind;
  const L = MACHINES[kind].length;
  if (u < -L / 2 || u > L / 2) return false;

  let surfaceY = H, half = LINE.beltWidth / 2, du = 1, dv = 0, offset = v, rx = 0, rv = 1, slope = 0;
  if (kind === 'feeder') {
    half = LINE.feederMouthWidth / 2;
    const u0 = -L / 2 + LINE.feederMouth;
    if (u > u0) {
      slope = Math.atan2(H, L / 2 - u0);
      surfaceY = ((u - u0) / (L / 2 - u0)) * H;
    } else surfaceY = 0;
  } else if (kind === 'corner') {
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
    if (v < -MACHINES.corner.left || v > MACHINES.corner.right) return false;
  }
  if (Math.abs(offset) > half + mg) return false;
  const above = py - surfaceY;
  if (above < LINE.minAbove || above > LINE.maxAbove) return false;

  const a = dirToWorld(f, du, dv);
  const cs = Math.cos(slope);
  out.ax = a.x * cs;
  out.az = a.z * cs;
  out.ay = Math.sin(slope);
  const l = kind === 'corner' ? dirToWorld(f, rx, rv) : dirToWorld(f, 0, 1);
  out.lx = l.x;
  out.lz = l.z;
  out.offset = offset;
  out.surfaceY = surfaceY;
  out.u = u;
  out.inEjectZone = (kind === 'magnet' || kind === 'sorter') && Math.abs(u) <= LINE.ejectZone;
  // Turning from +u to +v is a negative rotation around +Y (mirrored: positive).
  out.yawRate = kind === 'corner' ? (-f.mv * LINE.speed) / LINE.cornerRadius : 0;
  return true;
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
  const target = Math.max(-LINE.maxCenteringSpeed, Math.min(LINE.maxCenteringSpeed, -LINE.centering * s.offset));
  const dA = (LINE.speed - along) * LINE.alongBlend;
  const dL = (target - lat) * LINE.lateralBlend;
  return {
    x: v.x + dA * s.ax + dL * s.lx,
    y: v.y + dA * s.ay,
    z: v.z + dA * s.az + dL * s.lz,
  };
}
