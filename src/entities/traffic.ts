import * as THREE from 'three';
import type { ItemManager } from './items';
import type { ItemId } from '../data/items';
import type { VehicleKind } from '../data/economy';
import { WORLD } from '../data/world';
import { buildVehicle, buildContainerMesh, type VehicleModel } from './vehicleModels';
import type { Waypoint } from './routes';
import { dropPile } from './spawn';
import { driveOn, zoneRoute, padRoute, bayExit } from './routes';

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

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
class Path {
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
  update(dt: number, o: THREE.Object3D): void {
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

/** What the animation remembers from the last frame: speed, suspension, steering, trailer. */
interface Dyn {
  x: number;
  z: number;
  yaw: number;
  v: number;
  pitch: number;
  pitchV: number;
  roll: number;
  rollV: number;
  steer: number;
  /** Trailer heading relative to the vehicle, and its axle in the world. */
  trailer: number;
  ax: number;
  az: number;
}

type VState = 'queue' | 'entering' | 'opening' | 'dumping' | 'closing' | 'leaving' | 'dropping' | 'waitingPad' | 'loading';

interface Vehicle {
  id: string;
  kind: VehicleKind;
  model: VehicleModel;
  state: VState;
  path: Path | null;
  items: ItemId[];
  t: number;
  dumpTimer: number;
  /** Called once the load is fully dumped (the vehicle then leaves). */
  onDone: (() => void) | null;
  /** Leaving from the queue (refused / out of patience) vs. after unloading. */
  fromYard: boolean;
  /** Hook-lift truck: target pad, and the container being animated between truck and pad. */
  pad?: number;
  pickup?: boolean;
  onDropped?: () => void;
  box?: THREE.Group;
  /** Animation state, from the previous frame (null until the first frame). */
  dyn: Dyn | null;
}

/**
 * Vehicles on the road and in the yard (GDD § 4.1), driven by the session from the request states.
 * Purely visual: the GameState stays the source of truth.
 */
export class Traffic {
  private readonly vehicles = new Map<string, Vehicle>();
  /** Queue order (arrival order) of vehicles still on the road. */
  private readonly queue: string[] = [];
  private readonly zoneRearZ: number;

  constructor(private readonly scene: THREE.Scene, private readonly items: ItemManager) {
    const u = WORLD.unloadingZone;
    this.zoneRearZ = u.z + u.d / 2;
  }

  /** A new client shows up at the far end of the road and joins the queue. */
  arrive(id: string, kind: VehicleKind): void {
    const t = WORLD.traffic;
    const model = buildVehicle(kind);
    model.root.position.set(t.spawnX, 0, t.inLaneZ);
    model.root.rotation.y = -Math.PI / 2;
    this.scene.add(model.root);
    this.vehicles.set(id, { id, kind, model, state: 'queue', path: null, items: [], t: 0, dumpTimer: 0, onDone: null, fromYard: false, dyn: null });
    this.queue.push(id);
  }

  /** Refused or out of patience: drive on along the public road. */
  sendAway(id: string): void {
    const v = this.vehicles.get(id);
    if (!v || v.state !== 'queue') return;
    const ahead = this.queue.indexOf(id) > 0;
    this.removeFromQueue(id);
    const p = v.model.root.position;
    v.state = 'leaving';
    v.fromYard = false;
    v.path = new Path(p.x, p.z, v.model.root.rotation.y, driveOn(p.x, ahead));
  }

  /** Accepted and allowed in: drive in, reverse onto the zone's bay, dump `items`, drive on and leave. */
  enter(id: string, items: ItemId[], onDone: () => void): void {
    const v = this.vehicles.get(id);
    if (!v || v.state !== 'queue') return;
    const ahead = this.queue.indexOf(id) > 0;
    this.removeFromQueue(id);
    const t = WORLD.traffic;
    const L = t.kinds[v.kind].length;
    const p = v.model.root.position;
    const stopZ = this.zoneRearZ + t.stopGap + L / 2;
    // Overtake the vehicles still waiting ahead, drive in, reverse onto the zone's bay.
    const pts = zoneRoute(p.x, ahead, stopZ);
    v.items = [...items];
    v.onDone = onDone;
    v.state = 'entering';
    v.path = new Path(p.x, p.z, v.model.root.rotation.y, pts);
  }

  /** Hook-lift truck from the queue: drives to its pad, drops the container (then `onDropped`), leaves (then `onDone`). */
  enterDropoff(id: string, pad: number, onDropped: () => void, onDone: () => void): void {
    const v = this.vehicles.get(id);
    if (!v || v.state !== 'queue') return;
    const ahead = this.queue.indexOf(id) > 0;
    this.removeFromQueue(id);
    const p = v.model.root.position;
    const pts = this.padApproach(p.x, ahead, pad, v.kind);
    v.pad = pad;
    v.onDropped = onDropped;
    v.onDone = onDone;
    v.state = 'entering';
    v.path = new Path(p.x, p.z, v.model.root.rotation.y, pts);
  }

  /** The driver comes back for a container: an empty hook-lift truck drives straight to the pad and waits there. */
  pickup(id: string, pad: number): void {
    const t = WORLD.traffic;
    const model = buildVehicle('hookTruck');
    model.cargo!.visible = false;
    const x0 = t.queueFrontX + 4 * t.queueSpacing;
    model.root.position.set(x0, 0, t.overtakeZ);
    model.root.rotation.y = -Math.PI / 2;
    this.scene.add(model.root);
    const v: Vehicle = {
      id, kind: 'hookTruck', model, state: 'entering', items: [], t: 0, dumpTimer: 0, onDone: null, fromYard: false,
      pad, pickup: true, dyn: null,
      path: new Path(x0, t.overtakeZ, -Math.PI / 2, this.padApproach(x0 + 6, true, pad, 'hookTruck')),
    };
    this.vehicles.set(id, v);
  }

  /** Whether the pickup truck is parked at its pad, waiting. */
  isWaitingAtPad(id: string): boolean {
    return this.vehicles.get(id)?.state === 'waitingPad';
  }

  /** The waiting driver loads the container (the physical one must already be removed) and leaves. */
  load(id: string): void {
    const v = this.vehicles.get(id);
    if (!v || v.state !== 'waitingPad') return;
    const pp = WORLD.dropPads.pads[v.pad!];
    v.box = buildContainerMesh();
    v.box.position.set(pp.x, 0, pp.z);
    this.scene.add(v.box);
    this.setState(v, 'loading');
  }

  /** One vehicle in the yard at a time (entering, unloading, or not yet out of the way). */
  get yardBusy(): boolean {
    for (const v of this.vehicles.values()) {
      if (v.state === 'entering' || v.state === 'opening' || v.state === 'dumping' || v.state === 'closing') return true;
      const p = v.model.root.position;
      if (v.state === 'leaving' && v.fromYard && p.z < WORLD.ground.halfSize && p.x > WORLD.traffic.clearX) return true;
    }
    return false;
  }

  /**
   * For the sound: each vehicle's position, signed speed (m/s, negative when reversing), whether it is waiting in the
   * queue, and whether its hydraulics run (bed tipping, hook arm).
   */
  *audioSources(): Generator<{ id: string; kind: VehicleKind; x: number; z: number; v: number; idle: boolean; hydraulics: boolean }> {
    for (const v of this.vehicles.values()) {
      const p = v.model.root.position;
      yield {
        id: v.id, kind: v.kind, x: p.x, z: p.z, v: v.dyn?.v ?? 0,
        idle: v.state === 'queue' || v.state === 'dumping' || v.state === 'waitingPad',
        hydraulics: v.state === 'opening' || v.state === 'closing' || v.state === 'dropping' || v.state === 'loading',
      };
    }
  }

  update(dt: number): void {
    const t = WORLD.traffic;
    // Queue: each vehicle rolls up to its slot.
    this.queue.forEach((id, i) => {
      const o = this.vehicles.get(id)!.model.root;
      const target = t.queueFrontX + i * t.queueSpacing;
      if (o.position.x > target) o.position.x = Math.max(target, o.position.x - t.queueSpeed * dt * Math.min(1, 0.3 + (o.position.x - target) / 5));
    });

    for (const v of this.vehicles.values()) {
      v.t += dt;
      switch (v.state) {
        case 'entering':
          v.path!.update(dt, v.model.root);
          if (v.path!.done) {
            if (v.pickup) this.setState(v, 'waitingPad');
            else if (v.pad !== undefined) this.startDrop(v);
            else this.setState(v, 'opening');
          }
          break;
        case 'opening':
          this.setOpen(v, Math.min(v.t / t.openS, 1));
          if (v.t >= t.openS) this.setState(v, 'dumping');
          break;
        case 'dumping': {
          v.dumpTimer -= dt;
          while (v.dumpTimer <= 0 && v.items.length > 0) {
            v.dumpTimer += t.kinds[v.kind].dumpIntervalS;
            this.spawnOne(v, v.items.pop()!);
          }
          if (v.items.length === 0) this.setState(v, 'closing');
          break;
        }
        case 'closing':
          this.setOpen(v, 1 - Math.min(v.t / t.openS, 1));
          if (v.t >= t.openS) this.leaveYard(v);
          break;
        case 'leaving':
          v.path!.update(dt, v.model.root);
          if (v.path!.done) this.remove(v.id);
          break;
        case 'dropping':
        case 'loading':
          this.animateContainer(v, Math.min(v.t / WORLD.dropPads.dropS, 1));
          break;
      }
      if (this.vehicles.has(v.id)) this.animate(v, dt);
    }
  }

  /**
   * From how the vehicle moved this frame: the wheels roll, the front ones steer into the turn, the body dips when
   * braking and leans out of turns (damped springs), the trailer follows its tow ball.
   */
  private animate(v: Vehicle, dt: number): void {
    const t = WORLD.traffic;
    const m = v.model, o = m.root, p = o.position;
    const d = v.dyn;
    if (!d) {
      const ty = o.rotation.y, back = (m.trailer?.hitchZ ?? 0) - (m.trailer?.axleDist ?? 0);
      v.dyn = {
        x: p.x, z: p.z, yaw: ty, v: 0, pitch: 0, pitchV: 0, roll: 0, rollV: 0, steer: 0,
        trailer: 0, ax: p.x + Math.sin(ty) * back, az: p.z + Math.cos(ty) * back,
      };
      return;
    }
    if (dt <= 0) return;
    const yaw = o.rotation.y;
    const ds = (p.x - d.x) * Math.sin(yaw) + (p.z - d.z) * Math.cos(yaw);
    const dyaw = wrapAngle(yaw - d.yaw);
    const vel = ds / dt;
    const accel = (vel - d.v) / dt;
    d.x = p.x; d.z = p.z; d.yaw = yaw; d.v = vel;

    for (const w of m.wheels) w.spin.rotation.x += ds / w.r;
    // Bicycle model: tan(steer) = wheelbase × yaw change per distance driven.
    if (Math.abs(ds) > 1e-4) {
      const want = THREE.MathUtils.clamp(Math.atan((m.wheelBase * dyaw) / ds), -t.maxSteer, t.maxSteer);
      d.steer += (want - d.steer) * Math.min(1, t.steerRate * dt);
    }
    for (const w of m.wheels) if (w.front) w.pivot.rotation.y = d.steer;

    // Suspension: nose down when braking, lean out of the turn.
    const tilt = t.maxTilt;
    const pitchTo = THREE.MathUtils.clamp(-accel * t.pitchPerAccel, -tilt, tilt);
    const rollTo = THREE.MathUtils.clamp(vel * (dyaw / dt) * t.rollPerAccel, -tilt, tilt);
    d.pitchV += ((pitchTo - d.pitch) * t.springK - d.pitchV * t.springDamp) * dt;
    d.pitch += d.pitchV * dt;
    d.rollV += ((rollTo - d.roll) * t.springK - d.rollV * t.springDamp) * dt;
    d.roll += d.rollV * dt;
    m.body.rotation.set(d.pitch, 0, d.roll);

    // Trailer: going forward, its axle is dragged behind the tow ball; reversing, the driver keeps it straight.
    const tr = m.trailer;
    if (!tr) return;
    const hx = p.x + Math.sin(yaw) * tr.hitchZ, hz = p.z + Math.cos(yaw) * tr.hitchZ;
    if (ds >= 0) {
      const heading = Math.atan2(hx - d.ax, hz - d.az);
      d.trailer = THREE.MathUtils.clamp(wrapAngle(heading - yaw), -1.2, 1.2);
    } else {
      d.trailer *= Math.exp(ds * 1.2);
    }
    d.ax = hx - Math.sin(yaw + d.trailer) * tr.axleDist;
    d.az = hz - Math.cos(yaw + d.trailer) * tr.axleDist;
    tr.group.rotation.y = d.trailer;
  }

  /** End of day: whatever is still in a vehicle in the yard is dropped at once, every vehicle disappears. */
  flush(): void {
    for (const v of [...this.vehicles.values()]) {
      if (v.pad !== undefined && !v.pickup) {
        // A hook-lift truck that hasn't dropped yet: the drop is cancelled.
        const done = v.onDone;
        v.onDone = null;
        done?.();
        continue;
      }
      if (v.onDone) {
        dropPile(this.items, v.items, WORLD.unloadingZone);
        v.items = [];
        const done = v.onDone;
        v.onDone = null;
        done();
      }
    }
    this.clear();
  }

  clear(): void {
    for (const id of [...this.vehicles.keys()]) this.remove(id);
    this.queue.length = 0;
  }

  /** From the road at x into the site and onto pad `pad`, reversing. */
  private padApproach(x: number, overtake: boolean, pad: number, kind: VehicleKind) {
    const dp = WORLD.dropPads;
    const L = WORLD.traffic.kinds[kind].length;
    return padRoute(x, overtake, pad, dp.pads[pad].z + dp.container.length / 2 + dp.gap + L / 2);
  }

  private startDrop(v: Vehicle): void {
    // Detach the container from the truck, keeping its world pose, and slide it down onto the pad.
    const cargo = v.model.cargo!;
    cargo.updateMatrixWorld();
    const box = buildContainerMesh();
    cargo.getWorldPosition(box.position);
    cargo.visible = false;
    this.scene.add(box);
    v.box = box;
    this.setState(v, 'dropping');
  }

  /** Container between the truck bed (k = 0) and the pad (k = 1) for a drop, the reverse for a load. */
  private animateContainer(v: Vehicle, k: number): void {
    const dp = WORLD.dropPads;
    const pad = dp.pads[v.pad!];
    const o = v.model.root.position;
    const onBed = { x: o.x, y: 0.95, z: o.z - WORLD.traffic.kinds.hookTruck.length / 2 + dp.container.length / 2 + 0.2 };
    const a = v.state === 'dropping' ? k : 1 - k;
    const e = a * a * (3 - 2 * a);
    const box = v.box!;
    box.position.set(onBed.x + (pad.x - onBed.x) * e, onBed.y * (1 - e), onBed.z + (pad.z - onBed.z) * e);
    box.rotation.x = -Math.sin(e * Math.PI) * 0.35;
    if (k < 1) return;
    this.scene.remove(box);
    v.box = undefined;
    if (v.state === 'dropping') {
      const cb = v.onDropped;
      v.onDropped = undefined;
      cb?.();
    } else {
      v.model.cargo!.visible = true;
    }
    this.leavePad(v);
  }

  private leavePad(v: Vehicle): void {
    const p = v.model.root.position;
    const done = v.onDone;
    v.onDone = null;
    this.setState(v, 'leaving');
    v.fromYard = true;
    v.path = new Path(p.x, p.z, v.model.root.rotation.y, bayExit(p.x, WORLD.dropPads.reverseR));
    done?.();
  }

  private leaveYard(v: Vehicle): void {
    const p = v.model.root.position;
    const done = v.onDone;
    v.onDone = null;
    v.state = 'leaving';
    v.fromYard = true;
    v.path = new Path(p.x, p.z, v.model.root.rotation.y, bayExit(p.x, WORLD.traffic.zoneTurnR));
    done?.();
  }

  private setState(v: Vehicle, s: VState): void {
    v.state = s;
    v.t = 0;
    v.dumpTimer = 0;
  }

  private setOpen(v: Vehicle, k: number): void {
    const e = 1 - (1 - k) * (1 - k);
    const t = WORLD.traffic;
    if (v.model.bed) v.model.bed.rotation.x = -THREE.MathUtils.degToRad(t.tipAngleDeg) * e;
    if (v.model.hatch) v.model.hatch.rotation.x = THREE.MathUtils.degToRad(t.hatchAngleDeg) * e;
  }

  private spawnOne(v: Vehicle, id: ItemId): void {
    const k = WORLD.traffic.kinds[v.kind];
    const o = v.model.root.position;
    const rear = o.z - k.length / 2;
    const x = o.x + (Math.random() - 0.5) * (k.width - 0.6);
    const y = k.dumpY + Math.random() * 0.6;
    const z = rear - 0.5 - Math.random() * 0.3;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3));
    const item = this.items.spawn(id, { x, y, z }, q);
    item.body.setLinvel({ x: (Math.random() - 0.5) * 2.5, y: 0.5 + Math.random(), z: -1.5 - Math.random() * 3 }, true);
    item.body.setAngvel({ x: (Math.random() - 0.5) * 4, y: (Math.random() - 0.5) * 4, z: (Math.random() - 0.5) * 4 }, true);
  }

  private removeFromQueue(id: string): void {
    const i = this.queue.indexOf(id);
    if (i >= 0) this.queue.splice(i, 1);
  }

  private remove(id: string): void {
    const v = this.vehicles.get(id);
    if (!v) return;
    if (v.box) this.scene.remove(v.box);
    this.scene.remove(v.model.root);
    v.model.root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    this.vehicles.delete(id);
    this.removeFromQueue(id);
  }
}
