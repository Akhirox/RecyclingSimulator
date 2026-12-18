// Vehicle routes in the yard (no three.js): roundabout arcs, smooth curves, reversing manoeuvres.
import { WORLD } from '../data/world';

export interface Waypoint { x: number; z: number; reverse: boolean }
interface Vec { x: number; z: number }

const DEG = Math.PI / 180;

/** Point of the roundabout's driving line at angle `deg`. */
function ringPoint(deg: number): Vec {
  const r = WORLD.roundabout;
  return { x: r.x + r.laneR * Math.cos(deg * DEG), z: r.z - r.laneR * Math.sin(deg * DEG) };
}

/** Counter-clockwise travel direction on the ring at angle `deg`. */
function ringDir(deg: number): Vec {
  return { x: -Math.sin(deg * DEG), z: -Math.cos(deg * DEG) };
}

/** Counter-clockwise arc along the ring from `a0` to `a1` degrees (a1 > a0), first point excluded. */
export function ringArc(a0: number, a1: number): Waypoint[] {
  const r = WORLD.roundabout;
  const n = Math.max(2, Math.ceil(((a1 - a0) * DEG * r.laneR) / r.stepM));
  const pts: Waypoint[] = [];
  for (let i = 1; i <= n; i++) pts.push({ ...ringPoint(a0 + ((a1 - a0) * i) / n), reverse: false });
  return pts;
}

/**
 * Cubic curve from `a` to `b`, leaving `a` along `da` and reaching `b` along `db` (directions of motion, unit).
 * First point excluded. `k` scales the handles (fraction of the chord).
 */
export function curve(a: Vec, da: Vec, b: Vec, db: Vec, reverse: boolean, k = 0.45): Waypoint[] {
  const chord = Math.hypot(b.x - a.x, b.z - a.z);
  const h = chord * k;
  const c1 = { x: a.x + da.x * h, z: a.z + da.z * h };
  const c2 = { x: b.x - db.x * h, z: b.z - db.z * h };
  const n = Math.max(3, Math.ceil(chord / WORLD.roundabout.stepM));
  const pts: Waypoint[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = 1 - t;
    pts.push({
      x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
      z: u * u * u * a.z + 3 * u * u * t * c1.z + 3 * u * t * t * c2.z + t * t * t * b.z,
      reverse,
    });
  }
  return pts;
}

/** Quarter circle through a cubic curve (handles ≈ 0.55 r). */
function quarter(a: Vec, da: Vec, b: Vec, db: Vec, reverse: boolean): Waypoint[] {
  return curve(a, da, b, db, reverse, 0.552 / Math.SQRT2);
}

const SOUTH: Vec = { x: 0, z: 1 };
const NORTH: Vec = { x: 0, z: -1 };

/** From the in-lane at the gate (heading −Z), into the ring and round to `toDeg`. */
function intoRing(toDeg: number): Waypoint[] {
  const t = WORLD.traffic, r = WORLD.roundabout;
  return [
    { x: t.inLaneX, z: t.gateZ, reverse: false },
    ...curve({ x: t.inLaneX, z: t.gateZ }, NORTH, ringPoint(r.entryDeg), ringDir(r.entryDeg), false),
    ...ringArc(r.entryDeg, toDeg),
  ];
}

/** From the ring at `fromDeg`, round to the exit and down the out-lane to the far end of the road. */
function outOfRing(fromDeg: number): Waypoint[] {
  const t = WORLD.traffic, r = WORLD.roundabout;
  return [
    ...ringArc(fromDeg, r.exitDeg),
    ...curve(ringPoint(r.exitDeg), ringDir(r.exitDeg), { x: t.outLaneX, z: t.gateZ }, SOUTH, false),
    { x: t.outLaneX, z: t.despawnZ, reverse: false },
  ];
}

/** Refused or out of patience: round the roundabout and drive away. */
export function uTurnRoute(): Waypoint[] {
  const r = WORLD.roundabout;
  return [...intoRing(r.entryDeg), ...outOfRing(r.entryDeg)];
}

/** Coming from the queue on the in-lane, around the vehicles ahead (on the other lane) if `overtake`. */
export function fromQueue(z: number, overtake: boolean): Waypoint[] {
  const t = WORLD.traffic;
  if (!overtake) return [];
  return [
    { x: t.overtakeX, z: z - 5, reverse: false },
    { x: t.overtakeX, z: t.gateZ + 4, reverse: false },
  ];
}

/** Into the yard, round to the west of the ring (heading +Z), then reverse through an S-bend to stop at `stopZ`. */
export function zoneRoute(stopZ: number): Waypoint[] {
  const t = WORLD.traffic, r = WORLD.roundabout;
  const west = ringPoint(180);
  const end = { x: r.x, z: t.zoneReverseZ };
  return [
    ...intoRing(180),
    ...curve(west, NORTH, end, NORTH, true, 0.5),
    { x: r.x, z: stopZ, reverse: true },
  ];
}

/** From the unloading zone, forward into the ring, out of the yard. */
export function zoneExit(x: number): Waypoint[] {
  const t = WORLD.traffic;
  const join = 120;
  const a = { x, z: t.zoneReverseZ - 1 };
  return [
    { ...a, reverse: false },
    ...curve(a, SOUTH, ringPoint(join), ringDir(join), false),
    ...outOfRing(join),
  ];
}

/** Into the yard, round to the west, swing out westwards, then reverse through a quarter turn onto pad `pad`. */
export function padRoute(pad: number, stopZ: number): Waypoint[] {
  const dp = WORLD.dropPads;
  const p = dp.pads[pad];
  const west = ringPoint(180);
  const swing = { x: west.x - dp.swingR, z: dp.swingZ };
  const turnStart = { x: p.x - dp.reverseR, z: dp.swingZ };
  const turnEnd = { x: p.x, z: dp.swingZ - dp.reverseR };
  const W = { x: -1, z: 0 }, E = { x: 1, z: 0 };
  return [
    ...intoRing(180),
    ...quarter(west, SOUTH, swing, W, false),
    { ...turnStart, reverse: false },
    ...quarter(turnStart, E, turnEnd, NORTH, true),
    { x: p.x, z: stopZ, reverse: true },
  ];
}

/** From a pad, forward into the ring, out of the yard. */
export function padExit(x: number, z: number): Waypoint[] {
  const join = 200;
  const a = { x, z: z + 3 };
  return [
    { ...a, reverse: false },
    ...curve(a, SOUTH, ringPoint(join), ringDir(join), false, 0.4),
    ...outOfRing(join),
  ];
}
