import { ROADS } from '../data/docks';
import { WORLD } from '../data/world';
import type { VehicleKind } from '../data/economy';
import { Path, wrapAngle, type Pose } from './drivePath';
import type { Waypoint } from './routes';

/**
 * Keeps the vehicles apart on the shared site road (GDD § 4.1, § 8.8), like a railway interlocking (no three.js).
 * A route is foreseen once (every spot of ground the vehicle will sweep, and how far along the route it is done with
 * it) and reserved whole before the vehicle sets off: once moving, it never has to stop for another. The ground is
 * freed behind it as it drives; where it parks stays reserved until it leaves. Vehicles only ever wait where nobody
 * else drives (the public road's queue, a dock's bay, a pad), so they can't block each other for good.
 */

export interface RoutePlan {
  /** Grid cells swept, sorted by the distance driven when they are left behind (Infinity: parked on). */
  cells: Int32Array;
  until: Float32Array;
}

/** An oriented rectangle on the ground: center, half length along its heading, half width. */
export interface Box { x: number; z: number; yaw: number; hl: number; hw: number }

const NX = Math.round((ROADS.x1 - ROADS.x0) / ROADS.cell);
const NZ = Math.round((ROADS.z1 - ROADS.z0) / ROADS.cell);

/** The ground a vehicle covers: its body, and its trailer if any. `trailerYaw`: relative to the vehicle. */
export function vehicleBoxes(kind: VehicleKind, x: number, z: number, yaw: number, trailerYaw = 0): Box[] {
  const k = WORLD.traffic.kinds[kind];
  const s = Math.sin(yaw), c = Math.cos(yaw);
  if (kind !== 'carTrailer') return [{ x, z, yaw, hl: k.length / 2, hw: k.width / 2 }];
  const T = ROADS.trailer, front = k.length / 2;
  const mid = (front + T.carRear) / 2, len = k.length / 2 + T.hitch;
  const ty = yaw + trailerYaw, hx = x + s * T.hitch, hz = z + c * T.hitch;
  return [
    { x: x + s * mid, z: z + c * mid, yaw, hl: (front - T.carRear) / 2, hw: k.width / 2 },
    { x: hx - Math.sin(ty) * (len / 2), z: hz - Math.cos(ty) * (len / 2), yaw: ty, hl: len / 2, hw: T.width / 2 },
  ];
}

/** Whether two boxes overlap (separating axes). */
export function boxesOverlap(a: Box, b: Box): boolean {
  for (const o of [a, b]) {
    for (const [ax, az] of [[Math.sin(o.yaw), Math.cos(o.yaw)], [Math.cos(o.yaw), -Math.sin(o.yaw)]]) {
      const ext = (q: Box) => q.hl * Math.abs(Math.sin(q.yaw) * ax + Math.cos(q.yaw) * az) + q.hw * Math.abs(Math.cos(q.yaw) * ax - Math.sin(q.yaw) * az);
      if (Math.abs((b.x - a.x) * ax + (b.z - a.z) * az) >= ext(a) + ext(b)) return false;
    }
  }
  return true;
}

function sweep(boxes: Box[], at: number, last: Map<number, number>): void {
  const m = ROADS.margin, C = ROADS.cell;
  for (const b of boxes) {
    const s = Math.sin(b.yaw), c = Math.cos(b.yaw), hl = b.hl + m, hw = b.hw + m;
    const ex = hl * Math.abs(s) + hw * Math.abs(c), ez = hl * Math.abs(c) + hw * Math.abs(s);
    const i0 = Math.max(0, Math.floor((b.x - ex - ROADS.x0) / C)), i1 = Math.min(NX - 1, Math.floor((b.x + ex - ROADS.x0) / C));
    const j0 = Math.max(0, Math.floor((b.z - ez - ROADS.z0) / C)), j1 = Math.min(NZ - 1, Math.floor((b.z + ez - ROADS.z0) / C));
    for (let i = i0; i <= i1; i++) {
      const dx = ROADS.x0 + (i + 0.5) * C - b.x;
      for (let j = j0; j <= j1; j++) {
        const dz = ROADS.z0 + (j + 0.5) * C - b.z;
        if (Math.abs(dx * s + dz * c) <= hl && Math.abs(dx * c - dz * s) <= hw) last.set(i * NZ + j, at);
      }
    }
  }
}

/** Foresees the ground swept by a vehicle driving `pts` from this pose. */
export function planRoute(kind: VehicleKind, x: number, z: number, yaw: number, pts: Waypoint[]): RoutePlan {
  const path = new Path(x, z, yaw, pts);
  const pose: Pose = { position: { x, z, set(nx, _y, nz) { this.x = nx; this.z = nz; return this; } }, rotation: { y: yaw } };
  const last = new Map<number, number>();
  const T = ROADS.trailer;
  let trailer = 0, px = x, pz = z;
  const rear = T.hitch - T.axle;
  let ax = x + Math.sin(yaw) * rear, az = z + Math.cos(yaw) * rear;
  sweep(vehicleBoxes(kind, x, z, yaw), 0, last);
  for (let n = 0; n < 200 / ROADS.planDt && !path.done; n++) {
    path.update(ROADS.planDt, pose);
    const p = pose.position, y = pose.rotation.y;
    if (p.x === px && p.z === pz) continue;
    if (kind === 'carTrailer') {
      // Same rule as the animation: dragged going forward, kept straight reversing.
      const ds = (p.x - px) * Math.sin(y) + (p.z - pz) * Math.cos(y);
      const hx = p.x + Math.sin(y) * T.hitch, hz = p.z + Math.cos(y) * T.hitch;
      trailer = ds >= 0 ? Math.max(-1.2, Math.min(1.2, wrapAngle(Math.atan2(hx - ax, hz - az) - y))) : trailer * Math.exp(ds * 1.2);
      ax = hx - Math.sin(y + trailer) * T.axle;
      az = hz - Math.cos(y + trailer) * T.axle;
    }
    px = p.x;
    pz = p.z;
    sweep(vehicleBoxes(kind, p.x, p.z, y, trailer), path.progress, last);
  }
  // Where it ends up, unless that is off the site (driven away).
  const end = new Map<number, number>();
  sweep(vehicleBoxes(kind, px, pz, pose.rotation.y, trailer), Infinity, end);
  for (const c of end.keys()) last.set(c, Infinity);
  const sorted = [...last].sort((a, b) => a[1] - b[1]);
  return { cells: Int32Array.from(sorted, (e) => e[0]), until: Float32Array.from(sorted, (e) => e[1]) };
}

export class SiteRoads {
  /** Vehicle holding each cell (0: nobody). */
  private readonly owner = new Int32Array(NX * NZ);
  private readonly held = new Map<number, { plan: RoutePlan; freed: number }>();

  /** The vehicles in the way of this plan, for vehicle `id`. */
  blockers(plan: RoutePlan, id: number): Set<number> {
    const out = new Set<number>();
    for (const c of plan.cells) if (this.owner[c] !== 0 && this.owner[c] !== id) out.add(this.owner[c]);
    return out;
  }

  /** Takes the whole route (the caller checked that nobody is in the way), giving up what `id` held. */
  reserve(plan: RoutePlan, id: number): void {
    this.release(id);
    for (const c of plan.cells) this.owner[c] = id;
    this.held.set(id, { plan, freed: 0 });
  }

  /** The vehicle has driven `progress` m of its route: the ground behind it is free again. */
  advance(id: number, progress: number): void {
    const h = this.held.get(id);
    if (!h) return;
    const { cells, until } = h.plan;
    while (h.freed < cells.length && until[h.freed] < progress - ROADS.cell) this.owner[cells[h.freed++]] = 0;
  }

  release(id: number): void {
    const h = this.held.get(id);
    if (!h) return;
    for (let i = h.freed; i < h.plan.cells.length; i++) this.owner[h.plan.cells[i]] = 0;
    this.held.delete(id);
  }

  clear(): void {
    this.owner.fill(0);
    this.held.clear();
  }
}

const cellSets = new WeakMap<RoutePlan, Set<number>>();

/** Whether two routes cross the same ground. */
export function sharesGround(a: RoutePlan, b: RoutePlan): boolean {
  let s = cellSets.get(a);
  if (!s) cellSets.set(a, (s = new Set(a.cells)));
  return b.cells.some((c) => s.has(c));
}
