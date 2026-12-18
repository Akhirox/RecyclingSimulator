import * as THREE from 'three';
import type { ItemManager } from './items';
import type { ItemId } from '../data/items';
import type { VehicleKind } from '../data/economy';
import { WORLD } from '../data/world';
import { buildVehicle, buildContainerMesh, type VehicleModel } from './vehicleModels';
import type { Waypoint } from './routes';
import { dropPile } from './spawn';
import { driveOn, zoneRoute, padRoute, bayExit } from './routes';

/**
 * Polyline path followed at constant speed; yaw follows the travel direction (backwards when reversing).
 * Consecutive segments in the same gear form a run: the vehicle eases in and out of each run and stops briefly
 * when it changes gear.
 */
class Path {
  private readonly segs: { ax: number; az: number; bx: number; bz: number; len: number; yaw: number; reverse: boolean; runStart: number; runEnd: number }[] = [];
  private seg = 0;
  private along = 0;
  private prevYaw: number;
  private pause = 0;

  constructor(startX: number, startZ: number, startYaw: number, pts: Waypoint[]) {
    this.prevYaw = startYaw;
    let ax = startX, az = startZ, dist = 0;
    for (const p of pts) {
      const dx = p.x - ax, dz = p.z - az;
      const len = Math.hypot(dx, dz);
      if (len < 1e-3) continue;
      const yaw = p.reverse ? Math.atan2(-dx, -dz) : Math.atan2(dx, dz);
      const prev = this.segs[this.segs.length - 1];
      const runStart = prev && prev.reverse === p.reverse ? prev.runStart : dist;
      this.segs.push({ ax, az, bx: p.x, bz: p.z, len, yaw, reverse: p.reverse, runStart, runEnd: 0 });
      dist += len;
      ax = p.x; az = p.z;
    }
    // Run ends, backwards.
    let end = dist;
    for (let i = this.segs.length - 1; i >= 0; i--) {
      const s = this.segs[i];
      const next = this.segs[i + 1];
      if (next && next.reverse !== s.reverse) end = next.runStart;
      s.runEnd = end;
    }
    this.covered = 0;
  }

  /** Distance covered since the start of the path. */
  private covered: number;

  get done(): boolean {
    return this.seg >= this.segs.length;
  }

  /** Advances and writes the pose. */
  update(dt: number, o: THREE.Object3D): void {
    const t = WORLD.traffic;
    if (this.done) return;
    if (this.pause > 0) {
      this.pause -= dt;
      return;
    }
    let s = this.segs[this.seg];
    const toEnd = s.runEnd - this.covered, fromStart = this.covered - s.runStart;
    const ease = Math.min(1, 0.2 + toEnd / 5, 0.3 + fromStart / 4);
    const step = (s.reverse ? t.reverseSpeed : t.speed) * ease * dt;
    this.along += step;
    this.covered += step;
    while (this.along >= s.len) {
      this.along -= s.len;
      this.prevYaw = s.yaw;
      this.seg++;
      if (this.done) {
        o.position.set(s.bx, 0, s.bz);
        o.rotation.y = s.yaw;
        return;
      }
      const next = this.segs[this.seg];
      if (next.reverse !== s.reverse) {
        // Gear change: stop exactly at the corner, then wait.
        this.covered -= this.along;
        this.along = 0;
        this.pause = t.gearPauseS;
        s = next;
        break;
      }
      s = next;
    }
    const k = this.along / s.len;
    o.position.set(s.ax + (s.bx - s.ax) * k, 0, s.az + (s.bz - s.az) * k);
    o.rotation.y = lerpAngle(this.prevYaw, s.yaw, Math.min(1, this.along / t.yawBlendM));
  }
}

function lerpAngle(a: number, b: number, k: number): number {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * k;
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
    this.vehicles.set(id, { id, kind, model, state: 'queue', path: null, items: [], t: 0, dumpTimer: 0, onDone: null, fromYard: false });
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
      pad, pickup: true,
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
    }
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
