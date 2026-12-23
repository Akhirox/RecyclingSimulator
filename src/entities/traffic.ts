import * as THREE from 'three';
import type { ItemManager } from './items';
import type { ItemId } from '../data/items';
import type { VehicleKind } from '../data/economy';
import { SCENERY } from '../data/scenery';
import { VEHICLE_LOOK } from '../data/vehicles';
import { WORLD } from '../data/world';
import { buildVehicle, buildContainerMesh, type VehicleModel } from './vehicleModels';
import { DOCKS, COLLECTION, ROADS } from '../data/docks';
import { dropPile } from './spawn';
import { bridgeRoute, zoneRoute, padRoute, bayExit, throughSite, type Waypoint } from './routes';
import { Path, wrapAngle } from './drivePath';
import { SiteRoads, planRoute, sharesGround, vehicleBoxes, type Box, type RoutePlan } from './siteRoads';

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

/** 'arriving': rolling onto the weighbridge; 'gate': stopped on it; 'waitingExit': done here, waiting for the road out to be clear. */
type VState = 'queue' | 'arriving' | 'gate' | 'entering' | 'opening' | 'dumping' | 'closing' | 'waitingExit' | 'leaving' | 'dropping' | 'waitingPad' | 'loading' | 'collecting';

interface Vehicle {
  id: string;
  /** Number on the site roads. */
  n: number;
  kind: VehicleKind;
  model: VehicleModel;
  state: VState;
  path: Path | null;
  items: ItemId[];
  t: number;
  dumpTimer: number;
  /** Times in a row the next item found no free place. */
  dumpTries: number;
  /** Stays put this long (s) before driving on: the barrier in front of it is opening. */
  hold: number;
  /** Turned away at the gate: it drives through the site and leaves. */
  away?: boolean;
  /** Called once the load is fully dumped (the vehicle then leaves). */
  onDone: (() => void) | null;
  /** Unloading dock it dumps on. */
  dock: number;
  /** Hook-lift truck: target pad, and the container being animated between truck and pad. */
  pad?: number;
  pickup?: boolean;
  /** Collection truck: called when it is on the weighbridge. */
  onCollect?: () => void;
  onDropped?: () => void;
  box?: THREE.Group;
  /** Time left waving (s). */
  waveS: number;
  /** Animation state, from the previous frame (null until the first frame). */
  dyn: Dyn | null;
}

/** A truck coming on its own (container pickup, collection), waiting off-screen for the road to be clear. */
interface Caller { id: string; pad: number | null; onCollect?: () => void }

/**
 * Vehicles on the road and in the yard (GDD § 4.1), driven by the session from the request states.
 * Purely visual: the GameState stays the source of truth. Every move on the site is reserved on the SiteRoads first.
 */
export class Traffic {
  private readonly vehicles = new Map<string, Vehicle>();
  /** Queue order (arrival order) of vehicles still on the road. */
  private readonly queue: string[] = [];
  private readonly roads = new SiteRoads();
  private readonly callers: Caller[] = [];
  /** Vehicles ready to leave, longest wait first. */
  private readonly exits: string[] = [];
  /** Routes held back for a vehicle that only waits for others to drive past: nobody else may cut in. */
  private wanted: RoutePlan[] = [];
  /** A truck that was called only waits for the weighbridge: nobody else rolls onto it first. */
  private bridgeKept = false;
  private readonly plans = new Map<string, RoutePlan>();
  private seq = 0;
  private checkT = 0;

  constructor(private readonly scene: THREE.Scene, private readonly items: ItemManager) {}

  /** A new client shows up at the far end of the road and joins the queue. `onShow`: what is seen on an open vehicle. */
  arrive(id: string, kind: VehicleKind, aboard?: number, onShow?: ItemId[]): void {
    const t = WORLD.traffic;
    const model = buildVehicle(kind, aboard === undefined ? 'any' : aboard > 1 ? 'two' : 'alone', onShow);
    // Behind the last one, if several come at once.
    const last = this.queue.length > 0 ? this.vehicles.get(this.queue[this.queue.length - 1])!.model.root.position.x : -Infinity;
    model.root.position.set(Math.max(t.spawnX, last + t.queueSpacing), 0, t.inLaneZ);
    model.root.rotation.y = -Math.PI / 2;
    this.scene.add(model.root);
    this.vehicles.set(id, this.vehicle(id, kind, model, 'queue'));
    this.queue.push(id);
  }

  /** The vehicle on the weighbridge's deck (`stopped`: standing on it), or null. */
  onBridge(): { id: string; stopped: boolean } | null {
    const b = WORLD.weighbridge;
    for (const v of this.vehicles.values()) {
      const p = v.model.root.position;
      if (Math.abs(p.x - b.x) > 1 || Math.abs(p.z - b.z) > b.length / 2) continue;
      return { id: v.id, stopped: v.state === 'gate' || v.state === 'collecting' };
    }
    return null;
  }

  /** Whether the barrier after the weighbridge must be up: a vehicle that was let in is on its way under it. */
  barrierOpen(): boolean {
    const B = WORLD.barrier;
    for (const v of this.vehicles.values()) {
      if (v.state !== 'entering' && v.state !== 'leaving') continue;
      const p = v.model.root.position, half = WORLD.traffic.kinds[v.kind].length / 2;
      if (p.x > WORLD.gates.entryX - 5.2 && p.x < WORLD.gates.entryX + 8 && p.z > Math.max(B.z - half - 0.4, WORLD.road.z + 0.5)) return true;
    }
    return false;
  }

  /** Where the driver's head is (world), or false when the vehicle is not there. */
  headAt(id: string, out: THREE.Vector3): boolean {
    const v = this.vehicles.get(id), d = v?.model.driver;
    if (!v || !d) return false;
    d.head.getWorldPosition(out);
    return true;
  }

  /** The driver waves (s). */
  wave(id: string, forS: number): void {
    const v = this.vehicles.get(id);
    if (v) v.waveS = forS;
  }

  /** Where the player's eyes are: the drivers nearby turn their head to them. */
  readonly viewer = new THREE.Vector3(0, -99, 0);

  private vehicle(id: string, kind: VehicleKind, model: VehicleModel, state: VState): Vehicle {
    return { id, n: ++this.seq, kind, model, state, path: null, items: [], t: 0, dumpTimer: 0, dumpTries: 0, hold: 0, waveS: 0, onDone: null, dock: 0, dyn: null };
  }

  /** Whether this vehicle can roll from the queue onto the weighbridge now. */
  canCome(id: string): boolean {
    const v = this.vehicles.get(id);
    if (!v || v.state !== 'queue' || this.bridgeKept) return false;
    // It must have rolled up to its place in the queue.
    const slot = this.queue.indexOf(id), x = v.model.root.position.x;
    if (Math.abs(x - this.slotX(slot)) > 0.01) return false;
    return this.isClear(this.arrivalPlan(v, slot), v.n);
  }

  /** Onto the weighbridge (the road is clear), where it stops. */
  come(id: string): void {
    const v = this.vehicles.get(id);
    if (!v || v.state !== 'queue') return;
    const slot = this.queue.indexOf(id), p = v.model.root.position;
    this.roads.reserve(this.arrivalPlan(v, slot), v.n);
    this.removeFromQueue(id);
    this.setState(v, 'arriving');
    v.path = new Path(p.x, p.z, v.model.root.rotation.y, bridgeRoute(this.slotX(slot), slot > 0));
  }

  /** The vehicle stands on the weighbridge, waiting to be let in. */
  isAtGate(id: string): boolean {
    return this.vehicles.get(id)?.state === 'gate';
  }

  /** Whether the road is clear from the weighbridge to unloading dock `dock`, or to pad `pad` if `dock` is null. */
  canEnter(id: string, dock: number | null, pad: number): boolean {
    const v = this.vehicles.get(id);
    return !!v && v.state === 'gate' && this.isClear(this.entryPlan(v, dock, pad), v.n);
  }

  /** In (the road is clear): reverse onto the dock's bay, dump `items`, leave. */
  enter(id: string, dock: number, items: ItemId[], onDone: () => void): void {
    const v = this.vehicles.get(id);
    if (!v || v.state !== 'gate') return;
    v.items = [...items];
    v.onDone = onDone;
    v.dock = dock;
    this.driveIn(v, dock, -1);
  }

  /** Turned away: it drives through the site and leaves, as soon as the way is clear. */
  turnAway(id: string): void {
    const v = this.vehicles.get(id);
    if (!v || v.state !== 'gate') return;
    v.away = true;
    this.leave(v);
  }

  /** Hook-lift truck, from the weighbridge: drives to its pad, drops the container (then `onDropped`), leaves (then `onDone`). */
  enterDropoff(id: string, pad: number, onDropped: () => void, onDone: () => void): void {
    const v = this.vehicles.get(id);
    if (!v || v.state !== 'gate') return;
    v.pad = pad;
    v.onDropped = onDropped;
    v.onDone = onDone;
    this.driveIn(v, null, pad);
  }

  private slotX(slot: number): number {
    return WORLD.traffic.queueFrontX + slot * WORLD.traffic.queueSpacing;
  }

  private entryRoute(kind: VehicleKind, dock: number | null, pad: number): Waypoint[] {
    const t = WORLD.traffic;
    if (dock === null) return this.padApproach(pad, kind);
    const u = DOCKS[dock].zone;
    return zoneRoute(dock, u.z + u.d / 2 + t.stopGap + t.kinds[kind].length / 2);
  }

  private arrivalPlan(v: Vehicle, slot: number): RoutePlan {
    return this.plan(`come|${v.kind}|${slot}`, v.kind, this.slotX(slot), WORLD.traffic.inLaneZ, -Math.PI / 2, () => bridgeRoute(this.slotX(slot), slot > 0));
  }

  private entryPlan(v: Vehicle, dock: number | null, pad: number): RoutePlan {
    const b = WORLD.weighbridge;
    return this.plan(`in|${v.kind}|${dock ?? `p${pad}`}`, v.kind, b.x, b.z, Math.PI, () => this.entryRoute(v.kind, dock, pad));
  }

  /** A route foreseen once per kind of vehicle and places. */
  private plan(key: string, kind: VehicleKind, x: number, z: number, yaw: number, pts: () => Waypoint[]): RoutePlan {
    let p = this.plans.get(key);
    if (!p) this.plans.set(key, (p = planRoute(kind, x, z, yaw, pts())));
    return p;
  }

  private isClear(plan: RoutePlan, n: number): boolean {
    return this.roads.blockers(plan, n).size === 0 && !this.wanted.some((w) => sharesGround(w, plan));
  }

  private driveIn(v: Vehicle, dock: number | null, pad: number): void {
    const p = v.model.root.position;
    this.roads.reserve(this.entryPlan(v, dock, pad), v.n);
    this.setState(v, 'entering');
    v.hold = WORLD.barrier.openS;
    v.path = new Path(p.x, p.z, v.model.root.rotation.y, this.entryRoute(v.kind, dock, pad));
  }

  /** The driver comes back for a container: an empty hook-lift truck drives to the pad and waits there. */
  pickup(id: string, pad: number): void {
    this.callers.push({ id, pad });
  }

  /** The collection truck (GDD § 8.8) comes in, stops on the weighbridge (`onCollect`) and leaves. One at a time. */
  collect(id: string, onCollect: () => void): void {
    if (!this.collecting) this.callers.push({ id, pad: null, onCollect });
  }

  /** A vehicle is on the public road's far lane, before the entrance: passing cars hold (sceneryTraffic). */
  get farLaneBusy(): boolean {
    for (const v of this.vehicles.values()) {
      const p = v.model.root.position;
      if (p.z > SCENERY.passing.z - 2.6 && p.x > SCENERY.passing.holdX) return true;
    }
    return false;
  }

  /** A collection truck is on its way or on the site. */
  get collecting(): boolean {
    if (this.callers.some((c) => c.pad === null)) return true;
    for (const v of this.vehicles.values()) if (v.onCollect) return true;
    return false;
  }

  /** Where those trucks appear on the public road: on the far lane, behind the queue. */
  private get callerX(): number {
    return this.slotX(4);
  }

  private callerRoute(c: Caller): Waypoint[] {
    // No stop on the weighbridge for a container pickup: the barrier opens in front of it.
    const onto = bridgeRoute(this.callerX + 6, true);
    return c.pad === null ? onto : [...onto, ...this.padApproach(c.pad, 'hookTruck')];
  }

  private callerPlan(c: Caller): RoutePlan {
    return this.plan(`call|${c.pad ?? 'w'}`, 'hookTruck', this.callerX, WORLD.traffic.overtakeZ, -Math.PI / 2, () => this.callerRoute(c));
  }

  private callIn(c: Caller): void {
    const z = WORLD.traffic.overtakeZ;
    const model = buildVehicle('hookTruck');
    // The collection truck comes with its own container.
    if (c.pad !== null) model.cargo!.visible = false;
    model.root.position.set(this.callerX, 0, z);
    model.root.rotation.y = -Math.PI / 2;
    this.scene.add(model.root);
    const v = this.vehicle(c.id, 'hookTruck', model, 'entering');
    if (c.pad !== null) {
      v.pad = c.pad;
      v.pickup = true;
    }
    v.onCollect = c.onCollect;
    v.path = new Path(this.callerX, z, -Math.PI / 2, this.callerRoute(c));
    this.roads.reserve(this.callerPlan(c), v.n);
    this.vehicles.set(c.id, v);
  }

  /** Way out from where the vehicle is parked. */
  private exitRoute(v: Vehicle): Waypoint[] {
    const x = v.model.root.position.x;
    if (v.onCollect || v.away) return throughSite();
    return bayExit(x, v.pad !== undefined ? WORLD.dropPads.reverseR : WORLD.traffic.zoneTurnR);
  }

  private exitPlan(v: Vehicle): RoutePlan {
    const o = v.model.root, p = o.position;
    return this.plan(`out|${v.kind}|${v.onCollect || v.away ? 'w' : v.pad !== undefined ? `p${v.pad}` : v.dock}`, v.kind, p.x, p.z, o.rotation.y, () => this.exitRoute(v));
  }

  /** Done here: leaves as soon as the way out is clear. */
  private leave(v: Vehicle): void {
    const done = v.onDone;
    v.onDone = null;
    this.setState(v, 'waitingExit');
    this.exits.push(v.id);
    done?.();
  }

  /**
   * Lets waiting vehicles go: those leaving first, then the trucks that were called. The queue comes last (session).
   * One that only waits for moving vehicles gets its route kept for it, so newcomers can't make it wait forever; one
   * behind a parked vehicle doesn't hold up the others.
   */
  private control(): void {
    this.wanted = [];
    this.bridgeKept = false;
    const moving = new Set<number>();
    for (const v of this.vehicles.values()) if (v.path && !v.path.done) moving.add(v.n);
    let atGate = -1;
    for (const v of this.vehicles.values()) if (v.state === 'gate') atGate = v.n;
    const tryGo = (plan: RoutePlan, n: number): boolean => {
      if (this.isClear(plan, n)) return true;
      if ([...this.roads.blockers(plan, n)].every((b) => moving.has(b))) this.wanted.push(plan);
      return false;
    };
    for (const id of [...this.exits]) {
      const v = this.vehicles.get(id)!;
      const plan = this.exitPlan(v);
      if (!tryGo(plan, v.n)) continue;
      this.exits.splice(this.exits.indexOf(id), 1);
      const o = v.model.root;
      this.roads.reserve(plan, v.n);
      moving.add(v.n);
      this.setState(v, 'leaving');
      if (v.onCollect || v.away) v.hold = WORLD.barrier.openS;
      v.path = new Path(o.position.x, o.position.z, o.rotation.y, this.exitRoute(v));
    }
    for (const c of [...this.callers]) {
      const plan = this.callerPlan(c);
      if (!tryGo(plan, 0)) {
        // Only the client on the weighbridge is in the way (or vehicles driving past): this truck is next.
        this.bridgeKept ||= [...this.roads.blockers(plan, 0)].every((b) => moving.has(b) || b === atGate);
        continue;
      }
      this.callers.splice(this.callers.indexOf(c), 1);
      this.callIn(c);
      moving.add(this.seq);
    }
  }

  /** The ground each vehicle covers right now (automated checks). */
  footprints(): { id: string; state: string; boxes: Box[] }[] {
    return [...this.vehicles.values()].map((v) => {
      const o = v.model.root;
      return { id: v.id, state: v.state, boxes: vehicleBoxes(v.kind, o.position.x, o.position.z, o.rotation.y, v.dyn?.trailer ?? 0) };
    });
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

  /**
   * For the sound: each vehicle's position, signed speed (m/s, negative when reversing), whether it is waiting in the
   * queue, and whether its hydraulics run (bed tipping, hook arm).
   */
  *audioSources(): Generator<{ id: string; kind: VehicleKind; x: number; z: number; v: number; idle: boolean; hydraulics: boolean }> {
    for (const v of this.vehicles.values()) {
      const p = v.model.root.position;
      yield {
        id: v.id, kind: v.kind, x: p.x, z: p.z, v: v.dyn?.v ?? 0,
        idle: v.state === 'queue' || v.state === 'gate' || v.state === 'dumping' || v.state === 'waitingPad' || v.state === 'waitingExit' || v.state === 'collecting',
        hydraulics: v.state === 'opening' || v.state === 'closing' || v.state === 'dropping' || v.state === 'loading',
      };
    }
  }

  update(dt: number): void {
    const t = WORLD.traffic;
    this.checkT -= dt;
    if (this.checkT <= 0) {
      this.checkT = ROADS.checkS;
      this.control();
    }
    // Queue: each vehicle rolls up to its slot, not into one ahead that is still pulling out of the lane.
    this.queue.forEach((id, i) => {
      const v = this.vehicles.get(id)!, o = v.model.root, half = t.kinds[v.kind].length / 2;
      let target = this.slotX(i);
      for (const w of this.vehicles.values()) {
        const p = w.model.root.position;
        if (w.state === 'queue' ? this.queue.indexOf(w.id) >= i : p.x > o.position.x) continue;
        if (p.z > t.overtakeZ - 0.3 || p.z < t.inLaneZ - 4) continue;
        target = Math.max(target, p.x + t.kinds[w.kind].length / 2 + half + ROADS.queueGap);
      }
      if (o.position.x > target) o.position.x = Math.max(target, o.position.x - t.queueSpeed * dt * Math.min(1, 0.3 + (o.position.x - target) / 5));
    });

    for (const v of this.vehicles.values()) {
      v.t += dt;
      switch (v.state) {
        case 'arriving':
          v.path!.update(dt, v.model.root);
          if (v.path!.done) this.setState(v, 'gate');
          break;
        case 'entering':
          if (v.hold > 0) { v.hold -= dt; break; }
          v.path!.update(dt, v.model.root);
          if (v.path!.done) {
            if (v.onCollect) this.setState(v, 'collecting');
            else if (v.pickup) this.setState(v, 'waitingPad');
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
            // The way out is taken: the load waits a little.
            if (!this.spawnOne(v, v.items[v.items.length - 1])) { v.dumpTimer += t.dumpRetryS; break; }
            v.items.pop();
            v.dumpTries = 0;
            v.dumpTimer += t.kinds[v.kind].dumpIntervalS;
          }
          if (v.items.length === 0) this.setState(v, 'closing');
          break;
        }
        case 'closing':
          this.setOpen(v, 1 - Math.min(v.t / t.openS, 1));
          if (v.t >= t.openS) this.leave(v);
          break;
        case 'leaving':
          if (v.hold > 0) { v.hold -= dt; break; }
          v.path!.update(dt, v.model.root);
          if (v.path!.done) this.remove(v.id);
          break;
        case 'collecting':
          if (v.t < COLLECTION.stopS) break;
          v.onCollect!();
          this.leave(v);
          break;
        case 'dropping':
        case 'loading':
          this.animateContainer(v, Math.min(v.t / WORLD.dropPads.dropS, 1));
          break;
      }
      if (v.path) this.roads.advance(v.n, v.path.progress);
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

    this.animateDriver(v, dt);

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

  /** The driver looks at the player when they are close, else at the road, and waves when told to. */
  private animateDriver(v: Vehicle, dt: number): void {
    const d = v.model.driver;
    if (!d) return;
    const T = VEHICLE_LOOK.driver, o = v.model.root, p = o.position, s = Math.sin(o.rotation.y), c = Math.cos(o.rotation.y);
    const hx = p.x + d.at.x * c + d.at.z * s, hz = p.z - d.at.x * s + d.at.z * c;
    const dx = this.viewer.x - hx, dz = this.viewer.z - hz, dist = Math.hypot(dx, dz);
    let yaw = Math.sin(v.t * 0.7 + v.n) * T.idleYaw, pitch = 0;
    if (dist < T.lookM && dist > 0.3) {
      const to = wrapAngle(Math.atan2(dx, dz) - o.rotation.y);
      if (Math.abs(to) < T.lookMaxFrom) {
        yaw = THREE.MathUtils.clamp(to, -T.maxYaw, T.maxYaw);
        pitch = THREE.MathUtils.clamp(-Math.atan2(this.viewer.y - d.at.y, dist), -0.35, 0.35);
      }
    }
    const k = Math.min(1, dt * T.turnRate);
    d.head.rotation.y += (yaw - d.head.rotation.y) * k;
    d.head.rotation.x += (pitch - d.head.rotation.x) * k;
    if (v.waveS > 0) v.waveS -= dt;
    const waving = v.waveS > 0;
    d.rest.visible = !waving;
    d.wave.visible = waving;
    if (waving) d.wave.rotation.z = Math.sin(v.waveS * T.waveRate) * T.waveSwing;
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
        dropPile(this.items, v.items, DOCKS[v.dock].zone);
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
    this.callers.length = 0;
    this.exits.length = 0;
    this.wanted = [];
    this.roads.clear();
  }

  /** From the weighbridge onto pad `pad`, reversing. */
  private padApproach(pad: number, kind: VehicleKind): Waypoint[] {
    const dp = WORLD.dropPads;
    return padRoute(pad, dp.pads[pad].z + dp.container.length / 2 + dp.gap + WORLD.traffic.kinds[kind].length / 2);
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
    this.leave(v);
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

  /** Pushes one item out, unless it would appear inside another one. */
  private spawnOne(v: Vehicle, id: ItemId): boolean {
    const T = WORLD.traffic, k = T.kinds[v.kind];
    const o = v.model.root.position;
    const rear = o.z - k.length / 2;
    const p = { x: 0, y: 0, z: 0 }, q = new THREE.Quaternion(), e = new THREE.Euler();
    let free = false;
    for (let i = 0; i < T.dumpPlaces && !free; i++) {
      p.x = o.x + (Math.random() - 0.5) * (k.width - 0.6);
      p.y = k.dumpY + Math.random() * 0.6;
      p.z = rear - T.dumpBack[0] - Math.random() * T.dumpBack[1];
      q.setFromEuler(e.set(Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3));
      free = !this.items.overlaps(id, p, q);
    }
    // After a while it goes out anyway, a bit higher: a full floor must not hold the vehicle.
    if (!free && ++v.dumpTries < T.dumpMaxTries) return false;
    if (!free) p.y += 0.8;
    const item = this.items.spawn(id, p, q);
    item.body.setLinvel({ x: (Math.random() - 0.5) * 2.5, y: 0.5 + Math.random(), z: -T.dumpPush[0] - Math.random() * T.dumpPush[1] }, true);
    item.body.setAngvel({ x: (Math.random() - 0.5) * 4, y: (Math.random() - 0.5) * 4, z: (Math.random() - 0.5) * 4 }, true);
    return true;
  }

  private removeFromQueue(id: string): void {
    const i = this.queue.indexOf(id);
    if (i >= 0) this.queue.splice(i, 1);
  }

  private remove(id: string): void {
    const v = this.vehicles.get(id);
    if (!v) return;
    if (v.box) this.scene.remove(v.box);
    this.roads.release(v.n);
    this.scene.remove(v.model.root);
    v.model.root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    this.vehicles.delete(id);
    this.removeFromQueue(id);
  }
}
