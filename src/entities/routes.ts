// Vehicle routes (no three.js): a one-way loop through the site, and reversing onto the bays.
//
//   public road (z ≈ 37): vehicles come from the east on the near lane (heading −X) and queue there
//   entry gate (east, x = +legX) → north to the corner → west along the site road (z = road.z), over the weighbridge
//   → reverse onto a bay (unloading zone, or a drop-off pad) north of the road, then forward back onto the road
//   → west corner → south → exit gate (x = −legX) → right turn onto the public road, westwards.
import { WORLD } from '../data/world';

export interface Waypoint { x: number; z: number; reverse: boolean }
interface Vec { x: number; z: number }

const N: Vec = { x: 0, z: -1 }, S: Vec = { x: 0, z: 1 }, E: Vec = { x: 1, z: 0 }, W: Vec = { x: -1, z: 0 };

/**
 * Cubic curve from `a` to `b`, leaving `a` along `da` and reaching `b` along `db` (directions of motion, unit).
 * First point excluded. `k` scales the handles (fraction of the chord).
 */
export function curve(a: Vec, da: Vec, b: Vec, db: Vec, reverse: boolean, k = 0.45): Waypoint[] {
  const chord = Math.hypot(b.x - a.x, b.z - a.z);
  const h = chord * k;
  const c1 = { x: a.x + da.x * h, z: a.z + da.z * h };
  const c2 = { x: b.x - db.x * h, z: b.z - db.z * h };
  const n = Math.max(3, Math.ceil(chord / WORLD.road.stepM));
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

const fwd = (x: number, z: number): Waypoint => ({ x, z, reverse: false });

/** Key points of the loop. */
export function loopPoints() {
  const r = WORLD.road, g = WORLD.gates, t = WORLD.traffic;
  const R = r.cornerR;
  return {
    /** Where entering vehicles leave the public road, and where leaving ones join it. */
    entryTurn: { x: g.entryX + t.turnR, z: t.inLaneZ },
    entryGate: { x: g.entryX, z: WORLD.ground.halfSize },
    eastCorner: { x: g.entryX, z: r.z + R },
    eastJoin: { x: g.entryX - R, z: r.z },
    westJoin: { x: g.exitX + R, z: r.z },
    westCorner: { x: g.exitX, z: r.z + R },
    exitGate: { x: g.exitX, z: WORLD.ground.halfSize },
    exitTurn: { x: g.exitX - t.turnR, z: t.inLaneZ },
  };
}

/** From the gate area on the public road (at `from`, heading west) into the site, up to the site road heading west. */
function intoSite(from: Vec): Waypoint[] {
  const p = loopPoints();
  return [
    ...curve(from, W, p.entryGate, N, false, 0.5),
    fwd(p.eastCorner.x, p.eastCorner.z),
    ...quarter(p.eastCorner, N, p.eastJoin, W, false),
  ];
}

/** From the site road at (x, road.z) heading west: to the exit and away on the public road. */
export function outOfSite(): Waypoint[] {
  const p = loopPoints(), t = WORLD.traffic;
  return [
    fwd(p.westJoin.x, p.westJoin.z),
    ...quarter(p.westJoin, W, p.westCorner, S, false),
    fwd(p.exitGate.x, p.exitGate.z),
    ...quarter(p.exitGate, S, p.exitTurn, W, false),
    fwd(t.despawnX, t.inLaneZ),
  ];
}

/**
 * Leaving the queue at x: straight on the near lane if first, else around the vehicles ahead on the far lane.
 * Ends heading west at the returned point.
 */
function fromQueue(x: number, overtake: boolean): { pts: Waypoint[]; end: Vec } {
  const t = WORLD.traffic, p = loopPoints();
  if (!overtake) {
    const end = { x: Math.min(x, p.entryTurn.x), z: t.inLaneZ };
    return { pts: [fwd(end.x, end.z)], end };
  }
  const end = { x: p.entryTurn.x + 2, z: t.overtakeZ };
  return { pts: [fwd(x - 6, t.overtakeZ), fwd(end.x, end.z)], end };
}

/** Refused or out of patience: carry on westwards along the public road (overtaking the queue if needed). */
export function driveOn(x: number, overtake: boolean): Waypoint[] {
  const t = WORLD.traffic, p = loopPoints();
  if (!overtake) return [fwd(t.despawnX, t.inLaneZ)];
  return [fwd(x - 6, t.overtakeZ), fwd(p.entryTurn.x - 4, t.overtakeZ), fwd(p.entryTurn.x - 14, t.inLaneZ), fwd(t.despawnX, t.inLaneZ)];
}

/** Into the site, past bay `bayX`, then reversing through a quarter turn of radius `r` and straight back to `stopZ`. */
function toBay(start: Waypoint[], from: Vec, bayX: number, r: number, stopZ: number): Waypoint[] {
  const z = WORLD.road.z;
  const turnStart = { x: bayX - r, z }, turnEnd = { x: bayX, z: z - r };
  return [
    ...start,
    ...intoSite(from),
    fwd(turnStart.x, turnStart.z),
    ...quarter(turnStart, E, turnEnd, N, true),
    { x: bayX, z: stopZ, reverse: true },
  ];
}

/** From the queue at x to the unloading zone, stopping with the vehicle's centre at `stopZ`. */
export function zoneRoute(x: number, overtake: boolean, stopZ: number): Waypoint[] {
  const q = fromQueue(x, overtake);
  return toBay(q.pts, q.end, WORLD.unloadingZone.x, WORLD.traffic.zoneTurnR, stopZ);
}

/** From the queue at x (or straight from the far lane for a pickup) to drop-off pad `pad`. */
export function padRoute(x: number, overtake: boolean, pad: number, stopZ: number): Waypoint[] {
  const q = fromQueue(x, overtake);
  return toBay(q.pts, q.end, WORLD.dropPads.pads[pad].x, WORLD.dropPads.reverseR, stopZ);
}

/** From a bay at x (any depth), forward back onto the site road westwards, then out. */
export function bayExit(x: number, r: number): Waypoint[] {
  const z = WORLD.road.z;
  const a = { x, z: z - r };
  return [
    fwd(a.x, a.z),
    ...quarter(a, S, { x: x - r, z }, W, false),
    ...outOfSite(),
  ];
}
