import { WORLD } from '../data/world';
import type { Waypoint } from './routes';

/** Driving along a route (no three.js): shared by the vehicles and by the site roads' planning. */

/** What a path moves: a three.js object, or a plain stand-in. */
export interface Pose {
  position: { x: number; z: number; set(x: number, y: number, z: number): unknown };
  rotation: { y: number };
}

export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** A stretch of path driven in one gear: a polyline with its cumulative lengths. */
interface Run {
  xs: number[];
  zs: number[];
  cum: number[];
  len: number;
  reverse: boolean;
}

/**
 * Path driven like a vehicle: the waypoints are grouped into runs (one gear each); along a run the speed follows a
 * profile (accelerate, slow down before tight turns, brake to the end of the run), and the heading follows the
 * path's chord over the vehicle's length, eased in, so turns are smooth. A short stop at each gear change.
 */
export class Path {
  private readonly runs: Run[] = [];
  private run = 0;
  private s = 0;
  private v = 0;
  private yaw: number;
  private pause = 0;

  constructor(startX: number, startZ: number, startYaw: number, pts: Waypoint[]) {
    this.yaw = startYaw;
    let ax = startX, az = startZ;
    let cur: Run | null = null;
    for (const p of pts) {
      const len = Math.hypot(p.x - ax, p.z - az);
      if (len < 1e-3) continue;
      if (!cur || cur.reverse !== p.reverse) {
        cur = { xs: [ax], zs: [az], cum: [0], len: 0, reverse: p.reverse };
        this.runs.push(cur);
      }
      cur.len += len;
      cur.xs.push(p.x);
      cur.zs.push(p.z);
      cur.cum.push(cur.len);
      ax = p.x; az = p.z;
    }
  }

  /** Distance driven so far (m). */
  get progress(): number {
    let d = this.s;
    for (let i = 0; i < Math.min(this.run, this.runs.length); i++) d += this.runs[i].len;
    return d;
  }

  get done(): boolean {
    return this.run >= this.runs.length;
  }

  /** Point at distance `d` along run `r`, extended in a straight line past both ends. */
  private point(r: Run, d: number, out: { x: number; z: number }): { x: number; z: number } {
    const n = r.cum.length;
    let i: number;
    if (d <= 0) i = 0;
    else if (d >= r.len) i = n - 2;
    else {
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (r.cum[m] <= d) lo = m; else hi = m;
      }
      i = lo;
    }
    const seg = r.cum[i + 1] - r.cum[i];
    const k = (d - r.cum[i]) / seg;
    out.x = r.xs[i] + (r.xs[i + 1] - r.xs[i]) * k;
    out.z = r.zs[i] + (r.zs[i + 1] - r.zs[i]) * k;
    return out;
  }

  /** Direction of travel at `d` (radians, atan2(dx, dz)) from the chord around it. */
  private heading(r: Run, d: number): number {
    const h = WORLD.traffic.headingChordM / 2;
    const a = this.point(r, d - h, _pa), b = this.point(r, d + h, _pb);
    return Math.atan2(b.x - a.x, b.z - a.z);
  }

  /** Speed allowed at `d`: limited by the curvature there. */
  private turnSpeed(r: Run, d: number, vmax: number): number {
    const t = WORLD.traffic, h = t.headingChordM / 2;
    const dh = Math.abs(wrapAngle(this.heading(r, d + h) - this.heading(r, d - h)));
    const k = dh / (2 * h);
    return k < 1e-4 ? vmax : Math.min(vmax, Math.sqrt(t.lateralAccel / k));
  }

  /** Advances and writes the pose. */
  update(dt: number, o: Pose): void {
    const t = WORLD.traffic;
    if (this.done) return;
    if (this.pause > 0) {
      this.pause -= dt;
      return;
    }
    const r = this.runs[this.run];
    const vmax = r.reverse ? t.reverseSpeed : t.speed;
    // Target speed: the tightest of the turns ahead (reachable by braking), and stopping at the run's end.
    let target = Math.min(vmax, Math.sqrt(2 * t.decel * Math.max(0, r.len - this.s)));
    const look = (this.v * this.v) / (2 * t.decel) + 2;
    for (let ahead = 0; ahead <= look; ahead += 1) {
      if (this.s + ahead > r.len) break;
      const vc = this.turnSpeed(r, this.s + ahead, vmax);
      target = Math.min(target, Math.sqrt(vc * vc + 2 * t.decel * ahead));
    }
    target = Math.max(target, t.minSpeed);
    this.v += Math.max(-t.decel * 1.5 * dt, Math.min(t.accel * dt, target - this.v));
    const ds = this.v * dt;
    this.s += ds;
    if (this.s >= r.len) {
      this.point(r, r.len, _pa);
      o.position.set(_pa.x, 0, _pa.z);
      this.run++;
      this.s = 0;
      this.v = 0;
      if (!this.done) this.pause = t.gearPauseS;
      return;
    }
    this.point(r, this.s, _pa);
    o.position.set(_pa.x, 0, _pa.z);
    const want = this.heading(r, this.s) + (r.reverse ? Math.PI : 0);
    this.yaw += wrapAngle(want - this.yaw) * Math.min(1, ds / t.yawRelaxM);
    o.rotation.y = this.yaw;
  }
}

const _pa = { x: 0, z: 0 }, _pb = { x: 0, z: 0 };
