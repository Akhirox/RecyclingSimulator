import * as THREE from 'three';
import { sculpt, shade, tint, type Sculpt } from '../render/sculpt';
import { ball, extrude, lathe, softBox, torus, tube } from '../render/geometry';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { ItemManager, Item } from './items';
import type { GameState, MachineState } from '../state/gameState';
import { ROBOT } from '../data/robots';
import { groups, GROUP_HELD, GROUP_BARRIER, GROUP_TOOL, GROUP_ITEM, ITEM_GROUPS } from '../physics/groups';
import {
  buildNavGrid, findPath, chooseItem, overStructure, chooseDrop, dropSpotsFor, dockPark, pathLength, robotObstacles,
  type NavGrid, type P2, type DropSpot, type ItemView,
} from '../systems/robots';
import { ScaleDisplay } from './scaleDisplay';
import { fr } from '../i18n/fr';
import { robotTakes } from '../data/robots';
import { TEAM } from '../data/team';
import { dockCount } from '../systems/docks';
import { ensureTeam, profileOf, recordSorted, robotStats, todayOf, workCenter, type RobotStats } from '../systems/team';
import { RobotBadge } from './robotBadge';

/**
 * Sorting robots in the world (GDD § 8.7): one robot per placed dock. Each one picks up loose items around its dock
 * and carries them to their container; the containers count them like any other item. Decisions come from
 * systems/robots.ts; this file drives the bodies, the arm and the carried item.
 */

/** What a robot is doing (for its screen, its eyes and the prompt). */
export type RobotStatus = 'idle' | 'toItem' | 'pick' | 'toDrop' | 'drop' | 'home' | 'blocked' | 'full' | 'closed';

/** Why a robot has nothing to do although items lie around. */
export type RobotLimit = 'full' | 'heavy' | 'far' | 'unreachable';

const ALL = 0xffff;
const GROUP_ROBOT = 0x0020;
/**
 * The robot's body: the player bumps into it. It drives through loose items rather than shoving them (a kinematic
 * body would fling them out of a pile), and through the player-only walls.
 */
const ROBOT_GROUPS = groups(GROUP_ROBOT, ALL & ~(GROUP_HELD | GROUP_BARRIER | GROUP_TOOL | GROUP_ITEM));
/** An item in a robot's gripper: touches nothing (and the player's aim ray goes through it). */
const CARRIED_GROUPS = groups(GROUP_HELD, 0);

/** Arm: shoulder height above the ground, its offset forward of the robot's center, the two segments' lengths. */
const SHOULDER_Y = 0.98;
const SHOULDER_FWD = 0.12;
const L1 = 0.85;
const L2 = 0.85;
/** The gripping point, below the wrist. */
const GRIP_DROP = 0.12;

/** Arm pose: yaw relative to the robot, gripper's horizontal distance from the shoulder axis and its height. */
interface ArmPose { yaw: number; r: number; y: number }
const REST: ArmPose = { yaw: 0, r: 0.3, y: 1.45 };
const CARRY: ArmPose = { yaw: 0, r: 0.55, y: ROBOT.carryHeight };

interface Carried {
  item: Item;
  /** Height of the item's bounding box and its center's offset from the body's origin (item frame). */
  halfH: number;
  center: THREE.Vector3;
  /** Orientation at pick-up, and turned to carry (its long side across the robot). */
  q0: THREE.Quaternion;
  align: THREE.Quaternion;
  /** Moving between the gripper and the basket: where from, and since when (s). */
  from: THREE.Vector3 | null;
  fromT: number;
}

interface Bot {
  dockId: string;
  num: number;
  x: number;
  z: number;
  heading: number;
  speed: number;
  body: RAPIER.RigidBody;
  view: BotView;
  task: 'idle' | 'toItem' | 'pick' | 'toDrop' | 'drop' | 'home';
  path: P2[];
  wp: number;
  /** Final heading wanted at the end of the route (facing what it reaches for), or null. */
  target: P2 | null;
  itemId: number | null;
  drop: DropSpot | null;
  carried: Carried | null;
  /** In its basket (upgrade), all of the same material as what it picks next. */
  basket: Carried[];
  arm: ArmPose;
  armFrom: ArmPose;
  t: number;
  scanT: number;
  best: number;
  stuckT: number;
  replans: number;
  yieldT: number;
  /** Already took a detour around the robot in its way (once per wait). */
  detoured: boolean;
  blocked: boolean;
  limit: RobotLimit | null;
  /** Time spent working and in all since the day began (s). */
  busyS: number;
  dayS: number;
  /** What it can do right now (its upgrades, the crew's mode). */
  stats: RobotStats;
  badge: RobotBadge;
}

interface BotView {
  root: THREE.Group;
  turret: THREE.Group;
  upper: THREE.Group;
  fore: THREE.Group;
  wrist: THREE.Group;
  fingers: THREE.Mesh[];
  wheels: THREE.Mesh[];
  eyes: THREE.MeshStandardMaterial;
  /** Head on its neck: turns, nods and tilts on its own. */
  head: THREE.Group;
  /** The two eyes, resized and tilted to make faces. */
  eyeL: THREE.Mesh;
  eyeR: THREE.Mesh;
  mouth: THREE.Mesh;
  antenna: THREE.Group;
  /** Own clock (s), offset per robot so that they never move in step. */
  clock: number;
  /** Speed eased, for the antenna's whip and the body's pitch. */
  lag: number;
}

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const lerpPose = (a: ArmPose, b: ArmPose, t: number): ArmPose => ({
  yaw: a.yaw + wrapAngle(b.yaw - a.yaw) * t, r: a.r + (b.r - a.r) * t, y: a.y + (b.y - a.y) * t,
});

export class RobotSystem {
  private readonly bots = new Map<string, Bot>();
  private grid: NavGrid | null = null;
  private gridKey = '';
  private readonly ignored = new Map<number, number>();
  private readonly displays = new Map<string, ScaleDisplay>();
  private readonly boxes = new Map<string, { halfH: number; center: THREE.Vector3; sx: number; sz: number }>();
  private time = 0;
  private day = -1;
  /** A robot picked up an item. */
  onTaken: ((itemId: number) => void) | null = null;
  /** Arm moves since the sound last looked (where, lifting or not). */
  readonly armMoves: { x: number; y: number; z: number; up: boolean }[] = [];

  constructor(
    private readonly scene: THREE.Scene,
    private readonly physics: PhysicsWorld,
    private readonly items: ItemManager,
    private readonly state: GameState,
    private readonly isHeld: (it: Item) => boolean,
    private readonly playerPos: () => { x: number; z: number },
    /** Aiming at a robot is aiming at its dock (its status, E to set it, F to move it, X to store it). */
    private readonly linkCollider: (handle: number, dockId: string | null) => void = () => {},
    /** A robot just reached a new level. */
    private readonly onLevelUp: (dock: MachineState) => void = () => {},
  ) {}

  /** After the machines changed: one robot per dock. */
  sync(): void {
    ensureTeam(this.state);
    const docks = this.state.machines.filter((m) => m.kind === 'robot');
    const keep = new Set(docks.map((d) => d.id));
    for (const [id, b] of this.bots) if (!keep.has(id)) this.remove(b);
    for (const [id, d] of this.displays) {
      if (keep.has(id)) continue;
      this.scene.remove(d.mesh);
      this.displays.delete(id);
    }
    docks.forEach((d) => {
      let b = this.bots.get(d.id);
      if (!b) {
        b = this.spawn(d);
        this.bots.set(d.id, b);
      }
      b.num = profileOf(this.state, d).num;
      this.placeDisplay(d);
    });
    this.gridKey = '';
  }

  get count(): number {
    return this.bots.size;
  }

  /** Whether a robot holds this item. */
  isCarried(itemId: number): boolean {
    for (const b of this.bots.values()) if (b.carried?.item.id === itemId || b.basket.some((c) => c.item.id === itemId)) return true;
    return false;
  }

  /** For the dock's prompt and screen. */
  info(dockId: string): { num: number; status: RobotStatus; limit: RobotLimit | null; busy: number } | null {
    const b = this.bots.get(dockId);
    return b ? { num: b.num, status: this.status(b), limit: b.task === 'idle' || b.task === 'home' ? b.limit : null, busy: b.dayS > 0 ? b.busyS / b.dayS : 0 } : null;
  }

  /** Engine sounds: one per robot. */
  *audioSources(): Generator<{ id: string; x: number; z: number; speed: number }> {
    for (const b of this.bots.values()) yield { id: b.dockId, x: b.x, z: b.z, speed: Math.abs(b.speed) / ROBOT.speed };
  }

  // --- Simulation -------------------------------------------------------------------------------------------

  fixedUpdate(dt: number): void {
    if (this.bots.size === 0) return;
    this.time += dt;
    if (this.state.day !== this.day) {
      this.day = this.state.day;
      for (const b of this.bots.values()) { b.busyS = 0; b.dayS = 0; }
    }
    const g = this.navGrid();
    const working = this.state.phase === 'work';
    let views: ItemView[] | null = null;
    for (const b of this.bots.values()) {
      const dock = this.state.machines.find((m) => m.id === b.dockId)!;
      b.stats = robotStats(this.state, dock);
      this.dropGone(b);
      if (working) {
        b.dayS += dt;
        if (b.task !== 'idle' && b.task !== 'home') b.busyS += dt;
      }
      if (!working) this.stopWork(b, dock, g);
      else this.think(b, dock, g, dt, () => (views ??= this.itemViews()));
      this.act(b, dt);
      this.move(b, dt);
      this.carry(b);
    }
    for (const [id, until] of this.ignored) if (until < this.time) this.ignored.delete(id);
  }

  /** Per rendered frame: the arm, the wheels, the eyes and the screens. */
  frameUpdate(dt: number): void {
    for (const b of this.bots.values()) {
      this.pose(b, dt);
      const st = this.status(b);
      const c = st === 'blocked' || st === 'full' ? 0xffa03a : st === 'idle' || st === 'closed' ? 0x5fe36a : ROBOT.colors.eye;
      if (b.view.eyes.color.getHex() !== c) {
        b.view.eyes.color.setHex(c);
        b.view.eyes.emissive.setHex(c);
      }
      const disp = this.displays.get(b.dockId);
      const dock = this.state.machines.find((m) => m.id === b.dockId);
      if (dock) b.badge.update(profileOf(this.state, dock), Math.abs(b.speed), this.time);
      if (disp && dock) {
        const p = profileOf(this.state, dock), today = todayOf(this.state, p);
        disp.draw([
          { text: p.name, size: 56, bold: true },
          { text: fr.robots.status[st], size: 40, color: st === 'blocked' || st === 'full' ? '#ffb15c' : '#9ff0ff' },
          { text: fr.robots.filters[dock.filter ?? 'all'], size: 34, color: '#c9d2da' },
          { text: fr.robots.today(today.items, fr.kg(today.kg)), size: 34, color: '#8ef08a' },
        ]);
      }
    }
  }

  private status(b: Bot): RobotStatus {
    if (this.state.phase !== 'work') return b.task === 'home' ? 'home' : 'closed';
    if (b.blocked) return 'blocked';
    if (b.task === 'idle') return b.limit === 'full' ? 'full' : 'idle';
    return b.task;
  }

  private navGrid(): NavGrid {
    const s = this.state;
    const key = JSON.stringify([s.bins.map((b) => [b.x, b.z, b.rot]), s.machines.map((m) => [m.kind, m.x, m.z, m.rot, m.mirror]), s.shelter, dockCount(s)]);
    if (!this.grid || key !== this.gridKey) {
      this.grid = buildNavGrid(s);
      this.gridKey = key;
    }
    return this.grid;
  }

  private itemViews(): ItemView[] {
    const out: ItemView[] = [];
    for (const it of this.items.all()) {
      // Rare finds are for the player (GDD § 5.5).
      // Rare finds and composites (robots can't take those apart) are left to the player.
      if (it.def.find || it.def.composite || this.isHeld(it) || this.isCarried(it.id)) continue;
      const p = it.body.translation(), v = it.body.linvel();
      out.push({ id: it.id, x: p.x, y: p.y, z: p.z, speed: it.body.isSleeping() ? 0 : Math.hypot(v.x, v.y, v.z), massKg: it.def.massKg, material: it.def.material });
    }
    return out;
  }

  /** Decides the next task when there is none, and checks the current one still makes sense. */
  private think(b: Bot, dock: MachineState, g: NavGrid, dt: number, views: () => ItemView[]): void {
    // The item it went for: still there, not taken by the player, not moved away.
    if (b.task === 'toItem') {
      const it = b.itemId !== null ? this.items.get(b.itemId) : undefined;
      const p = it?.body.translation();
      if (!it || !p || this.isHeld(it) || !b.target || Math.hypot(p.x - b.target.x, p.z - b.target.z) > 0.6) {
        this.giveUp(b, false);
      }
    }
    if (b.task !== 'idle' && b.task !== 'home') return;
    // Still something in the basket (the last pick failed, or a container filled up): deliver it.
    if (b.basket.length > 0) {
      this.unstow(b);
      this.toDrop(b);
      return;
    }
    b.scanT -= dt;
    if (b.scanT > 0) return;
    b.scanT = ROBOT.scanS;
    const pick = this.choose(b, dock, g, views());
    if (pick) {
      const path = findPath(g, b, pick.stand);
      if (path) {
        b.limit = null;
        this.fetch(b, pick, path);
        return;
      }
      this.ignored.set(pick.item.id, this.time + ROBOT.ignoreS);
      return;
    }
    b.limit = this.whyIdle(views(), dock, b);
    this.goHome(b, dock, g);
  }

  private fetch(b: Bot, pick: { item: ItemView }, path: P2[]): void {
    b.itemId = pick.item.id;
    b.target = { x: pick.item.x, z: pick.item.z };
    this.go(b, 'toItem', path);
  }

  /** The next item for this robot among `list`, that no other robot goes for. */
  private choose(b: Bot, dock: MachineState, g: NavGrid, list: ItemView[]): { item: ItemView; stand: P2 } | null {
    const park = dockPark(dock);
    const taken = new Set<number>();
    const busy: P2[] = [];
    for (const o of this.bots.values()) {
      if (o === b) continue;
      if (o.itemId !== null) taken.add(o.itemId);
      // Where it is picking, or headed to pick.
      if (o.task === 'pick') busy.push({ x: o.x, z: o.z });
      else if (o.task === 'toItem' && o.path.length > 0) busy.push(o.path[o.path.length - 1]);
    }
    const st = b.stats;
    return chooseItem(this.state, g, list, b, park, dock.filter ?? 'all', (id) => taken.has(id) || this.ignored.has(id), busy, {
      maxMassKg: st.maxMassKg, workRadius: st.workRadius, center: workCenter(this.state, dock, park),
      priority: this.state.team.priority, crane: st.crane, containersFirst: dock.bot?.post === 'pads',
    });
  }

  /** Nothing to pick up: what holds it back, among the loose items it is asked to take. */
  private whyIdle(list: ItemView[], dock: MachineState, b: Bot): RobotLimit | null {
    const st = b.stats, center = workCenter(this.state, dock, dockPark(dock));
    const taken = new Set([...this.bots.values()].filter((o) => o !== b).map((o) => o.itemId));
    let far = false, heavy = false, full = false, stuck = false;
    for (const it of list) {
      if (taken.has(it.id) || it.speed > ROBOT.stillSpeed || it.y > ROBOT.maxItemY || !robotTakes(dock.filter ?? 'all', it.material)) continue;
      if (overStructure(this.state, it)) continue;
      if (dropSpotsFor(this.state, it.material, it.massKg).length === 0) full = true;
      else if ((it.x - center.x) ** 2 + (it.z - center.z) ** 2 > st.workRadius ** 2) far = true;
      else if (it.massKg > st.maxMassKg) heavy = true;
      else stuck = true;
    }
    return full ? 'full' : heavy ? 'heavy' : stuck ? 'unreachable' : far ? 'far' : null;
  }

  private goHome(b: Bot, dock: MachineState, g: NavGrid): void {
    const park = dockPark(dock);
    const d = Math.hypot(park.x - b.x, park.z - b.z);
    if (d < 0.1) {
      if (b.task !== 'idle') b.task = 'idle';
      b.target = null;
      return;
    }
    if (b.task === 'home') return;
    const path = findPath(g, b, park);
    if (path) {
      b.target = null;
      this.go(b, 'home', path);
    }
  }

  /** Closing time: let go of what it holds, and go back to the dock. */
  private stopWork(b: Bot, dock: MachineState, g: NavGrid): void {
    this.releaseAll(b);
    if (b.task === 'pick' || b.task === 'drop' || b.task === 'toItem' || b.task === 'toDrop') this.giveUp(b, false);
    if (b.task === 'idle' || b.task === 'home') this.goHome(b, dock, g);
  }

  private go(b: Bot, task: Bot['task'], path: P2[]): void {
    b.task = task;
    b.path = path;
    b.wp = 1;
    b.best = pathLength(path);
    b.stuckT = 0;
  }

  /** Drops the task. The item in the gripper, if any, is let go where it is. */
  private giveUp(b: Bot, ignore: boolean): void {
    if (ignore && b.itemId !== null) this.ignored.set(b.itemId, this.time + ROBOT.ignoreS);
    this.release(b);
    b.itemId = null;
    b.drop = null;
    b.target = null;
    b.task = 'idle';
    b.path = [];
    b.replans = 0;
    b.scanT = 0;
    b.armFrom = { ...b.arm };
    b.t = 0;
  }

  /** The arm's work at a stop: reaching for an item, letting it go over a container. */
  private act(b: Bot, dt: number): void {
    if (b.task === 'pick') {
      const it = b.itemId !== null ? this.items.get(b.itemId) : undefined;
      if (!b.carried && (!it || this.isHeld(it))) {
        this.giveUp(b, false);
        return;
      }
      // Turn to face it first.
      if (!b.carried && it && !this.face(b, it.body.translation(), dt)) return;
      b.t += dt / b.stats.pickS;
      const half = 0.5;
      if (!b.carried && it) {
        const p = it.body.translation();
        const box = this.box(it);
        const reachPose = this.poseToward(b, { x: p.x, z: p.z }, p.y + box.halfH + 0.04);
        b.arm = lerpPose(b.armFrom, reachPose, ease(b.t / half));
        if (b.t >= half) this.grip(b, it);
      } else {
        b.arm = lerpPose(b.armFrom, CARRY, ease((b.t - half) / half));
        if (b.t >= 1 && !this.pickMore(b)) this.toDrop(b);
      }
    } else if (b.task === 'drop' && b.drop) {
      if (b.t === 0 && !this.face(b, b.drop.drop, dt)) return;
      b.t += dt / b.stats.dropS;
      const half = 0.5;
      if (b.carried) {
        b.arm = lerpPose(b.armFrom, this.poseToward(b, b.drop.drop, ROBOT.dropHeight), ease(b.t / half));
        if (b.t >= half) {
          const kg = b.carried.item.def.massKg;
          this.release(b);
          const dock = this.state.machines.find((m) => m.id === b.dockId);
          if (dock && recordSorted(this.state, dock, kg)) this.onLevelUp(dock);
          b.armFrom = { ...b.arm };
          // The next one from the basket, over the same container.
          if (b.basket.length > 0) {
            this.unstow(b);
            b.t = 0;
          }
        }
      } else {
        b.arm = lerpPose(b.armFrom, REST, ease((b.t - half) / half));
        if (b.t >= 1) {
          b.itemId = null;
          b.drop = null;
          b.task = 'idle';
          b.scanT = 0;
        }
      }
    } else if (b.task === 'drop') {
      this.giveUp(b, false);
    } else {
      // Driving: arm at rest, or carrying.
      const want = b.carried ? CARRY : REST;
      const k = 1 - Math.exp(-6 * dt);
      b.arm = lerpPose(b.arm, want, k);
    }
  }

  /** Turns in place toward a point; true once facing it. */
  private face(b: Bot, p: P2, dt: number): boolean {
    const want = Math.atan2(-(p.z - b.z), p.x - b.x);
    const e = wrapAngle(want - b.heading);
    const step = b.stats.turnRate * dt;
    if (Math.abs(e) <= step) {
      b.heading = want;
      return true;
    }
    b.heading += Math.sign(e) * step;
    return Math.abs(e) < 0.15;
  }

  /** Arm pose reaching a world point at height `y`. */
  private poseToward(b: Bot, p: P2, y: number): ArmPose {
    const dx = p.x - b.x, dz = p.z - b.z;
    const yaw = wrapAngle(Math.atan2(-dz, dx) - b.heading);
    const r = Math.max(0.2, Math.hypot(dx, dz) - SHOULDER_FWD);
    return { yaw, r, y };
  }

  private grip(b: Bot, it: Item): void {
    const R = this.physics.rapier;
    const box = this.box(it);
    const r = it.body.rotation();
    // The item's long side goes across the robot (along a bin's wall when it drops it in).
    const align = new THREE.Quaternion();
    if (box.sx > box.sz) align.setFromAxisAngle(UP, Math.PI / 2);
    this.onTaken?.(it.id);
    b.carried = { item: it, halfH: box.halfH, center: box.center.clone(), q0: new THREE.Quaternion(r.x, r.y, r.z, r.w), align, from: null, fromT: 0 };
    it.body.setBodyType(R.RigidBodyType.KinematicPositionBased, true);
    for (let i = 0; i < it.body.numColliders(); i++) it.body.collider(i).setCollisionGroups(CARRIED_GROUPS);
    b.armFrom = { ...b.arm };
    const p = this.gripPoint(b);
    this.armMoves.push({ ...p, up: true });
  }

  /** Lets go of the carried item (it falls from where it is). */
  private release(b: Bot): void {
    const c = b.carried;
    if (!c) return;
    b.carried = null;
    this.letGo(c);
  }

  /** Lets go of everything, basket included. */
  private releaseAll(b: Bot): void {
    this.release(b);
    for (const c of b.basket.splice(0)) this.letGo(c);
  }

  /** Basket not full, and another item of the same material close by: puts this one in the basket and goes for it. */
  private pickMore(b: Bot): boolean {
    const c = b.carried;
    const dock = this.state.machines.find((m) => m.id === b.dockId);
    if (!c || !dock || b.basket.length >= b.stats.basket) return false;
    const mat = c.item.def.material, B = TEAM.basket;
    const kg = b.basket.reduce((a, x) => a + x.item.def.massKg, c.item.def.massKg);
    const g = this.navGrid();
    const list = this.itemViews().filter((it) => it.material === mat && kg + it.massKg <= B.maxKg && Math.hypot(it.x - b.x, it.z - b.z) <= B.rangeM
      && dropSpotsFor(this.state, mat, kg + it.massKg).length > 0);
    const next = this.choose(b, dock, g, list);
    const path = next ? findPath(g, b, next.stand) : null;
    if (!next || !path || pathLength(path) > B.rangeM * 1.5) return false;
    this.moveCarried(c);
    b.basket.push(c);
    b.carried = null;
    this.fetch(b, next, path);
    return true;
  }

  /** The top of the basket goes to the gripper. */
  private unstow(b: Bot): void {
    const c = b.basket.pop()!;
    this.moveCarried(c);
    b.carried = c;
    b.itemId = c.item.id;
  }

  private moveCarried(c: Carried): void {
    const p = c.item.body.translation();
    c.from = new THREE.Vector3(p.x, p.y, p.z);
    c.fromT = this.time;
  }

  private letGo(c: Carried): void {
    if (this.items.get(c.item.id) !== c.item) return;
    const R = this.physics.rapier;
    const body = c.item.body;
    body.setBodyType(R.RigidBodyType.Dynamic, true);
    for (let i = 0; i < body.numColliders(); i++) body.collider(i).setCollisionGroups(ITEM_GROUPS);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    body.wakeUp();
    const p = body.translation();
    this.armMoves.push({ x: p.x, y: p.y, z: p.z, up: false });
  }

  /** Item in hand: where to take it. */
  private toDrop(b: Bot): void {
    const c = b.carried;
    if (!c) return this.giveUp(b, false);
    const g = this.navGrid();
    const kg = b.basket.reduce((a, x) => a + x.item.def.massKg, c.item.def.massKg), mat = c.item.def.material;
    // Room for the whole load if possible, else for this one.
    const all = dropSpotsFor(this.state, mat, kg);
    const spot = chooseDrop(g, all.length > 0 ? all : dropSpotsFor(this.state, mat, c.item.def.massKg), b);
    const path = spot ? findPath(g, b, spot.stand) : null;
    if (!spot || !path) {
      // Nowhere to go (full, or walled in): put it down and leave it for a while.
      this.giveUp(b, true);
      return;
    }
    b.drop = spot;
    b.target = spot.drop;
    this.go(b, 'toDrop', path);
  }

  /** Follows the route; on arrival, starts the arm's work. */
  private move(b: Bot, dt: number): void {
    b.blocked = false;
    const moving = b.task === 'toItem' || b.task === 'toDrop' || b.task === 'home';
    if (!moving || b.wp >= b.path.length) {
      b.speed = 0;
      if (moving) this.arrive(b);
      return;
    }
    const wp = b.path[b.wp];
    let dx = wp.x - b.x, dz = wp.z - b.z;
    let d = Math.hypot(dx, dz);
    if (d < 0.12) {
      b.wp++;
      if (b.wp >= b.path.length) {
        b.speed = 0;
        this.arrive(b);
        return;
      }
      const n = b.path[b.wp];
      dx = n.x - b.x;
      dz = n.z - b.z;
      d = Math.hypot(dx, dz);
    }
    const want = Math.atan2(-dz, dx);
    const e = wrapAngle(want - b.heading);
    const turn = Math.min(Math.abs(e), b.stats.turnRate * dt) * Math.sign(e);
    b.heading += turn;
    let remaining = d;
    for (let i = b.wp + 1; i < b.path.length; i++) remaining += Math.hypot(b.path[i].x - b.path[i - 1].x, b.path[i].z - b.path[i - 1].z);
    let target = Math.abs(e) > ROBOT.turnInPlaceRad ? 0 : b.stats.speed * Math.cos(e) * Math.min(1, 0.25 + remaining / 1.2);
    // Make way: the player, or a robot with a smaller number, standing ahead.
    const fx = Math.cos(b.heading), fz = -Math.sin(b.heading);
    const ahead = (px: number, pz: number) => {
      const ox = px - b.x, oz = pz - b.z;
      const along = ox * fx + oz * fz;
      return along > 0 && Math.hypot(ox, oz) < ROBOT.yieldM + ROBOT.radius && Math.abs(ox * fz - oz * fx) < ROBOT.radius * 2;
    };
    const pp = this.playerPos();
    const playerInWay = ahead(pp.x, pp.z);
    let wait = playerInWay;
    const inWay: Bot[] = [];
    if (b.yieldT < ROBOT.maxYieldS) for (const o of this.bots.values()) {
      if (o === b || !ahead(o.x, o.z)) continue;
      // Already touching: waiting can't help both; the larger number drives on out of it.
      if (Math.hypot(o.x - b.x, o.z - b.z) < ROBOT.radius * 2 && b.num > o.num) continue;
      inWay.push(o);
    }
    if (inWay.length > 0) wait = true;
    if (wait) {
      target = 0;
      b.blocked = true;
      b.yieldT += dt;
      // Someone in the way: go around them (between robots, the larger number tries first, so two facing robots don't both swerve).
      const after = ROBOT.detourS * (inWay.some((o) => o.num > b.num) ? 2 : 1);
      if (b.yieldT > after && !b.detoured) {
        b.detoured = true;
        const end = b.path[b.path.length - 1];
        const path = end ? findPath(this.navGrid(), b, end, [...inWay.map((o) => ({ x: o.x, z: o.z })), ...(playerInWay ? [{ x: pp.x, z: pp.z }] : [])]) : null;
        if (path) {
          this.go(b, b.task, path);
          b.yieldT = 0;
        }
      }
    } else {
      b.yieldT = Math.max(0, b.yieldT - dt);
      if (b.yieldT === 0) b.detoured = false;
    }
    const a = b.stats.accel * dt;
    b.speed += Math.max(-a * 2, Math.min(a, target - b.speed));
    const stepLen = Math.min(b.speed * dt, d);
    b.x += Math.cos(b.heading) * stepLen;
    b.z -= Math.sin(b.heading) * stepLen;
    // Stuck: no progress along the route for a while.
    if (remaining < b.best - 0.2) {
      b.best = remaining;
      b.stuckT = 0;
    } else if (!wait) {
      b.stuckT += dt;
      if (b.stuckT > ROBOT.stuckS) this.replan(b);
    }
  }

  private replan(b: Bot): void {
    b.replans++;
    const end = b.path[b.path.length - 1];
    const path = b.replans <= ROBOT.maxReplans && end ? findPath(this.navGrid(), b, end) : null;
    if (path) this.go(b, b.task, path);
    else this.giveUp(b, true);
  }

  private arrive(b: Bot): void {
    b.replans = 0;
    if (b.task === 'toItem') {
      b.task = 'pick';
      b.t = 0;
      b.armFrom = { ...b.arm };
    } else if (b.task === 'toDrop') {
      b.task = 'drop';
      b.t = 0;
      b.armFrom = { ...b.arm };
    } else if (b.task === 'home') {
      const dock = this.state.machines.find((m) => m.id === b.dockId);
      if (dock) {
        const park = dockPark(dock);
        b.heading += wrapAngle(park.heading - b.heading) * 0.2;
        if (Math.abs(wrapAngle(park.heading - b.heading)) < 0.02) b.task = 'idle';
      } else b.task = 'idle';
    }
  }

  /** Items gone while it carried them (cleared with the yard, a new game): their bodies no longer exist. */
  private dropGone(b: Bot): void {
    const gone = (c: Carried) => this.items.get(c.item.id) !== c.item;
    if (b.basket.some(gone)) b.basket = b.basket.filter((c) => !gone(c));
    if (b.carried && gone(b.carried)) {
      b.carried = null;
      this.giveUp(b, false);
    }
  }

  /** Body and carried item follow the simulated position. */
  private carry(b: Bot): void {
    _q.setFromAxisAngle(UP, b.heading);
    b.body.setNextKinematicTranslation({ x: b.x, y: ROBOT.height / 2 + 0.02, z: b.z });
    b.body.setNextKinematicRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w });
    const B = TEAM.basket;
    b.basket.forEach((c, i) => {
      _q2.setFromAxisAngle(UP, b.heading).multiply(c.align);
      const y = B.y + i * B.stackY + c.halfH;
      this.placeCarried(c, _q2, b.x + Math.cos(b.heading) * B.x, y, b.z - Math.sin(b.heading) * B.x);
    });
    const c = b.carried;
    if (!c) return;
    const grip = this.gripPoint(b);
    // Turning from its pick-up orientation to the carry one while it is lifted.
    const lift = b.task === 'pick' ? ease((b.t - 0.5) / 0.5) : 1;
    _q2.setFromAxisAngle(UP, b.heading + b.arm.yaw).multiply(c.align);
    _q.copy(c.q0).slerp(_q2, lift);
    // The item's box hangs just under the gripper.
    this.placeCarried(c, _q, grip.x, grip.y - 0.04 - c.halfH, grip.z);
  }

  /** Puts a carried item's box center at a point, sliding there if it just moved between gripper and basket. */
  private placeCarried(c: Carried, q: THREE.Quaternion, x: number, y: number, z: number): void {
    _v.copy(c.center).applyQuaternion(q);
    const p = { x: x - _v.x, y: y - _v.y, z: z - _v.z };
    if (c.from) {
      const k = ease((this.time - c.fromT) / TEAM.basket.moveS);
      p.x = c.from.x + (p.x - c.from.x) * k;
      p.y = c.from.y + (p.y - c.from.y) * k;
      p.z = c.from.z + (p.z - c.from.z) * k;
      if (k >= 1) c.from = null;
    }
    c.item.body.setNextKinematicTranslation(p);
    c.item.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
  }

  /** The gripping point in the world, from the arm's pose (clamped to what the arm can reach). */
  private gripPoint(b: Bot): { x: number; y: number; z: number } {
    const { r, y } = this.reachable(b.arm, b.stats.crane);
    const yaw = b.heading + b.arm.yaw;
    return { x: b.x + Math.cos(yaw) * (SHOULDER_FWD + r), y, z: b.z - Math.sin(yaw) * (SHOULDER_FWD + r) };
  }

  /** The arm's pose brought within its reach. */
  private reachable(p: ArmPose, crane: boolean): { r: number; y: number } {
    const h = p.y + GRIP_DROP - SHOULDER_Y;
    const d = Math.hypot(p.r, h), max = crane ? TEAM.craneReach : L1 + L2 - 0.02;
    if (d <= max) return { r: p.r, y: p.y };
    const k = max / d;
    return { r: p.r * k, y: SHOULDER_Y + h * k - GRIP_DROP };
  }

  // --- Visuals ----------------------------------------------------------------------------------------------

  private pose(b: Bot, dt: number): void {
    const v = b.view;
    v.root.position.set(b.x, 0, b.z);
    v.root.rotation.y = b.heading;
    v.turret.rotation.y = b.arm.yaw;
    // Two-bone IK in the turret's vertical plane, elbow up.
    const { r, y } = this.reachable(b.arm, b.stats.crane);
    const h = y + GRIP_DROP - SHOULDER_Y;
    const d = Math.max(Math.hypot(r, h), Math.abs(L1 - L2) + 0.01);
    const a = Math.atan2(h, r);
    const cosB = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    const th1 = a + Math.acos(cosB);
    const ex = L1 * Math.cos(th1), ey = L1 * Math.sin(th1);
    const th2 = Math.atan2(h - ey, r - ex);
    v.upper.rotation.z = th1;
    v.fore.rotation.z = th2 - th1;
    v.wrist.rotation.z = -th2;
    // Telescopic arm: past its normal reach (it is then straight), the whole arm stretches.
    const stretch = Math.max(1, d / (L1 + L2 - 0.02));
    v.upper.scale.x = stretch;
    v.wrist.scale.x = 1 / stretch;
    const open = b.carried ? 0.05 : 0.11;
    v.fingers[0].position.z = -open;
    v.fingers[1].position.z = open;
    for (const w of v.wheels) w.rotation.z -= (b.speed * dt) / 0.14;
    this.emote(b, dt);
  }

  /** Face and small moves: blinks, looks around when idle, watches its gripper, sulks when blocked. */
  private emote(b: Bot, dt: number): void {
    const v = b.view, st = this.status(b);
    const t = (v.clock += dt);
    const ease = Math.min(1, dt * 7);
    const sad = st === 'blocked' || st === 'full';
    const busy = st === 'pick' || st === 'drop';
    const happy = !!b.carried && !sad;
    const calm = st === 'idle' || st === 'closed';
    // Head: idle, it looks around in slow steps; at work, it nods towards the gripper.
    const glance = Math.sin(Math.floor(t / 2.3) * 2.4) * 0.75;
    const yaw = calm ? glance : sad ? Math.sin(t * 5) * 0.16 : 0;
    const nod = busy ? -0.38 : sad ? -0.22 : calm ? Math.sin(t * 1.3) * 0.05 : Math.sin(t * 9) * 0.025 * Math.min(1, b.speed * 2);
    const tilt = calm ? Math.sin(Math.floor(t / 3.1) * 1.9) * 0.16 : 0;
    v.head.rotation.y += (yaw - v.head.rotation.y) * ease;
    v.head.rotation.z += (nod - v.head.rotation.z) * ease;
    v.head.rotation.x += (tilt - v.head.rotation.x) * ease;
    // Eyes: a blink every few seconds; wide when busy, drooping when blocked, smiling with a load.
    const blink = t % 3.7 < 0.13 ? 0.08 : 1;
    const open = (sad ? 0.55 : busy ? 1.25 : happy ? 0.6 : 1) * blink;
    for (const [eye, s] of [[v.eyeL, -1], [v.eyeR, 1]] as const) {
      eye.scale.y += (open - eye.scale.y) * Math.min(1, dt * 25);
      const slant = sad ? s * 0.35 : happy ? -s * 0.2 : 0;
      eye.rotation.x += (slant - eye.rotation.x) * ease;
    }
    v.mouth.rotation.x = sad ? Math.PI : 0;
    v.mouth.scale.z += ((happy ? 1.25 : calm ? 0.85 : 1) - v.mouth.scale.z) * ease;
    // The antenna whips back when it speeds up.
    v.lag += (b.speed - v.lag) * Math.min(1, dt * 3);
    v.antenna.rotation.z = (b.speed - v.lag) * 0.9 + Math.sin(t * 14) * 0.03 * Math.min(1, Math.abs(b.speed));
  }

  private spawn(d: MachineState): Bot {
    const park = dockPark(d);
    const R = this.physics.rapier;
    const body = this.physics.world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(park.x, ROBOT.height / 2 + 0.02, park.z),
    );
    const col = this.physics.world.createCollider(
      R.ColliderDesc.cylinder(ROBOT.height / 2, ROBOT.radius).setCollisionGroups(ROBOT_GROUPS).setFriction(0.3),
      body,
    );
    this.linkCollider(col.handle, d.id);
    const view = buildBotView();
    const badge = new RobotBadge();
    view.root.add(badge.group);
    this.scene.add(view.root);
    return {
      dockId: d.id, num: 1, x: park.x, z: park.z, heading: park.heading, speed: 0, body, view,
      task: 'idle', path: [], wp: 0, target: null, itemId: null, drop: null, carried: null, basket: [],
      arm: { ...REST }, armFrom: { ...REST }, t: 0, scanT: 0.5, best: 0, stuckT: 0, replans: 0, yieldT: 0, detoured: false,
      blocked: false, limit: null, busyS: 0, dayS: 0, stats: robotStats(this.state, d), badge,
    };
  }

  private remove(b: Bot): void {
    this.releaseAll(b);
    for (let i = 0; i < b.body.numColliders(); i++) this.linkCollider(b.body.collider(i).handle, null);
    this.physics.world.removeRigidBody(b.body);
    this.scene.remove(b.view.root);
    b.badge.dispose();
    this.bots.delete(b.dockId);
  }

  /** The status screen on the dock's post, facing the pad. */
  private placeDisplay(d: MachineState): void {
    let disp = this.displays.get(d.id);
    if (!disp) {
      disp = new ScaleDisplay(0.7, 0.5, '#f2b632');
      this.displays.set(d.id, disp);
      this.scene.add(disp.mesh);
    }
    const D = ROBOT.dock;
    const th = (d.rot * Math.PI) / 2;
    const u = D.size / 2 - D.post - 0.01;
    disp.mesh.position.set(d.x + u * Math.cos(th), 1.15, d.z - u * Math.sin(th));
    disp.mesh.rotation.y = th - Math.PI / 2;
  }

  /** An item kind's box in its own frame (measured once on its meshes). */
  private box(it: Item): { halfH: number; center: THREE.Vector3; sx: number; sz: number } {
    let b = this.boxes.get(it.def.id);
    if (!b) {
      const o = it.object.clone();
      o.position.set(0, 0, 0);
      o.quaternion.identity();
      o.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(o);
      const size = box.getSize(new THREE.Vector3());
      b = { halfH: size.y / 2, center: box.getCenter(new THREE.Vector3()), sx: size.x, sz: size.z };
      this.boxes.set(it.def.id, b);
    }
    return b;
  }

  /** The obstacles robots avoid (debug view). */
  obstacles(): ReturnType<typeof robotObstacles> {
    return robotObstacles(this.state);
  }
}

// --- Model ------------------------------------------------------------------------------------------------------

/** A small yellow robot: wheeled base, mast, a round head with a screen for a face, a two-segment arm. Forward is +X. */
function buildBotView(): BotView {
  const C = ROBOT.colors;
  const body = tint('white', C.body, { rough: 0.32, metal: 0.12, wear: 0.12 });
  const deep = shade(body, 0.72), dark = tint('iron', C.dark, { rough: 0.7 }), metal = tint('steelLight', C.metal);
  const white = tint('white', 0xf6f1e2, { rough: 0.35 });
  const eyes = new THREE.MeshStandardMaterial({ color: C.eye, emissive: C.eye, emissiveIntensity: 1.6, roughness: 0.4 });
  const group = (parent: THREE.Object3D, x: number, y: number, z: number, fn?: (s: Sculpt) => void): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    if (fn) g.add(sculpt(fn));
    parent.add(g);
    return g;
  };
  const root = new THREE.Group();
  root.name = 'robot';
  // Base: a rounded tub over a dark skirt, bumpers, wheel arches, head lights, battery hatch, mast in its bellows.
  root.add(sculpt((s) => {
    s.add(softBox(0.9, 0.17, 0.6, 0.05), dark, [0, 0.2, 0]);
    s.add(softBox(0.94, 0.26, 0.74, 0.1), body, [0, 0.38, 0]);
    s.add(softBox(0.7, 0.14, 0.54, 0.06), white, [-0.02, 0.52, 0]);
    s.sides((k) => {
      s.add(softBox(0.1, 0.12, 0.72, 0.04), dark, [k * 0.46, 0.25, 0]);
      for (const x of [-0.3, 0.3]) s.add(torus(0.165, 0.028, 12, 5, Math.PI), deep, [x, 0.17, k * 0.375], [-90, 0, 0]);
      s.box(dark, 0.26, 0.05, 0.012, [0, 0.37, k * 0.372]);
      for (let i = 0; i < 4; i++) s.group([-0.09 + i * 0.06, 0.37, k * 0.378], [0, 0, -30], () => s.box(body, 0.022, 0.055, 0.008));
      s.add(lathe([[0.055, 0], [0.05, 0.02], [0, 0.03]], 12), 'lamp', [0.462, 0.4, k * 0.24], [0, 0, -90]);
      s.add(torus(0.056, 0.012, 14, 4), dark, [0.462, 0.4, k * 0.24], [0, 0, 90]);
      s.box('tail', 0.02, 0.05, 0.1, [-0.468, 0.42, k * 0.24]);
      s.box('copper', 0.03, 0.05, 0.04, [-0.515, 0.25, k * 0.06]);
    });
    s.box(dark, 0.24, 0.012, 0.34, [-0.2, 0.594, 0]);
    for (let i = 0; i < 4; i++) s.box(white, 0.02, 0.012, 0.28, [-0.27 + i * 0.045, 0.6, 0]);
    s.rod(metal, 0.075, 0.42, [0, 0.76, 0], [0, 0, 0], 14);
    for (let i = 0; i < 5; i++) s.add(torus(0.085 - i * 0.003, 0.018, 14, 5), dark, [0, 0.62 + i * 0.036, 0]);
    s.add(tube([[-0.12, 0.6, 0.12], [-0.17, 0.75, 0.13], [-0.1, 0.9, 0.08]], 0.013, 5, 4), 'copper');
  }));
  // Wheels: the axle is the wheel's local Z, it spins with rotation.z; the spokes show the turning.
  const wheels: THREE.Mesh[] = [];
  const proto = sculpt((s) => {
    s.add(lathe([[0.085, -0.045], [0.12, -0.055], [0.14, -0.035], [0.14, 0.035], [0.12, 0.055], [0.085, 0.045]], 18), 'rubber', [0, 0, 0], [90, 0, 0]);
    s.rod(white, 0.09, 0.07, [0, 0, 0], [90, 0, 0], 14);
    s.sides((k) => {
      for (let i = 0; i < 3; i++) s.box(deep, 0.15, 0.024, 0.012, [0, 0, k * 0.038], [0, 0, i * 60]);
      s.rod(metal, 0.026, 0.03, [0, 0, k * 0.045], [90, 0, 0], 8);
    });
  });
  for (const x of [-0.3, 0.3]) for (const z of [-0.41, 0.41]) {
    const w = proto.clone();
    w.position.set(x, 0.14, z);
    root.add(w);
    wheels.push(w);
  }
  // Turret on the mast, with the shoulder's bracket.
  const turret = group(root, 0, SHOULDER_Y, 0, (s) => {
    s.rod(dark, 0.15, 0.09, [0, -0.05, 0], [0, 0, 0], 16);
    s.rod(body, 0.13, 0.05, [0, 0.01, 0], [0, 0, 0], 16);
    s.sides((k) => s.add(softBox(0.2, 0.15, 0.035, 0.015), deep, [SHOULDER_FWD - 0.03, 0, k * 0.085]));
    s.rod(metal, 0.035, 0.13, [-0.06, 0.08, 0], [0, 0, 0], 10);
  });
  // Head: a rounded shell with ear caps, a dark glass face with eyes and a mouth, a springy antenna.
  const head = group(turret, -0.06, 0.26, 0, (s) => {
    s.add(softBox(0.34, 0.29, 0.44, 0.11), body);
    s.add(softBox(0.06, 0.22, 0.36, 0.028), white, [0.145, 0.0, 0]);
    s.add(softBox(0.05, 0.18, 0.31, 0.022), tint('glass', 0x10202b, { rough: 0.12, metal: 0.3 }), [0.162, 0.0, 0]);
    s.sides((k) => {
      s.rod(dark, 0.075, 0.05, [-0.02, 0, k * 0.23], [90, 0, 0], 14);
      s.rod(white, 0.045, 0.05, [-0.02, 0, k * 0.243], [90, 0, 0], 12);
    });
    s.box(deep, 0.2, 0.02, 0.1, [-0.03, 0.148, 0]);
  });
  const lit = (geo: THREE.BufferGeometry, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, eyes);
    m.position.set(x, y, z);
    head.add(m);
    return m;
  };
  const eyeGeo = lathe([[0.034, -0.004], [0.034, 0.004], [0.028, 0.008], [0, 0.009]], 16).rotateZ(-Math.PI / 2).scale(1, 1.25, 1);
  const eyeL = lit(eyeGeo, 0.186, 0.022, -0.075), eyeR = lit(eyeGeo, 0.186, 0.022, 0.075);
  const mouth = lit(tube([[0, 0.012, -0.034], [0, -0.004, -0.018], [0, -0.008, 0], [0, -0.004, 0.018], [0, 0.012, 0.034]], 0.006, 5, 2), 0.188, -0.05, 0);
  const antenna = group(head, -0.1, 0.13, 0.11, (s) => {
    for (let i = 0; i < 4; i++) s.add(torus(0.016, 0.005, 8, 4), metal, [0, 0.015 + i * 0.012, 0]);
    s.bar(metal, [0, 0, 0], [0, 0.2, 0], 0.006, 5);
    s.add(ball(0.026, 1), 'tail', [0, 0.215, 0]);
  });
  // Arm: shoulder forward of the mast; painted segments with a ram and hoses, big round joints.
  const upper = group(turret, SHOULDER_FWD, 0, 0, (s) => {
    s.rod(dark, 0.085, 0.15, [0, 0, 0], [90, 0, 0], 16);
    s.sides((k) => s.rod(white, 0.05, 0.02, [0, 0, k * 0.08], [90, 0, 0], 12));
    s.add(extrude([[0.02, -0.06], [L1 - 0.02, -0.042], [L1 - 0.02, 0.042], [0.02, 0.06]], 0.09, 0.02), body);
    s.sides((k) => s.box(dark, 0.36, 0.03, 0.006, [L1 * 0.5, 0, k * 0.046]));
    s.bar(dark, [0.1, -0.085, 0], [0.45, -0.075, 0], 0.024, 8);
    s.bar(metal, [0.45, -0.075, 0], [0.72, -0.05, 0], 0.013, 6);
    s.add(tube([[0.05, 0.07, 0.03], [0.4, 0.075, 0.035], [0.8, 0.07, 0.03], [L1, 0.09, 0.03]], 0.011, 5, 2), 'rubber');
  });
  const fore = group(upper, L1, 0, 0, (s) => {
    s.rod(dark, 0.07, 0.15, [0, 0, 0], [90, 0, 0], 14);
    s.sides((k) => s.rod(body, 0.042, 0.02, [0, 0, k * 0.08], [90, 0, 0], 12));
    s.add(extrude([[0.02, -0.045], [L2 - 0.03, -0.03], [L2 - 0.03, 0.03], [0.02, 0.045]], 0.07, 0.016), white);
    s.box(body, 0.1, 0.075, 0.08, [L2 * 0.72, 0, 0]);
    s.box(dark, 0.05, 0.079, 0.084, [L2 * 0.72 + 0.09, 0, 0]);
    s.add(tube([[0.02, 0.07, 0.02], [0.3, 0.06, 0.02], [0.65, 0.055, 0.02], [L2 - 0.03, 0.04, 0.02]], 0.01, 5, 2), 'rubber');
  });
  const wrist = group(fore, L2, 0, 0, (s) => {
    s.rod(dark, 0.048, 0.1, [0, 0, 0], [90, 0, 0], 12);
    s.rod(metal, 0.032, 0.05, [0, -0.02, 0], [0, 0, 0], 10);
    s.add(softBox(0.1, 0.05, 0.26, 0.018), dark, [0, -0.045, 0]);
    s.box(body, 0.104, 0.018, 0.1, [0, -0.04, 0]);
  });
  const fingerGeo = [-1, 1].map((k) => sculpt((s) => {
    s.box(metal, 0.055, 0.1, 0.026, [0, 0.015, 0]);
    s.box(metal, 0.05, 0.075, 0.022, [0, -0.045, -k * 0.012], [k * 18, 0, 0]);
    s.box('rubber', 0.054, 0.06, 0.012, [0, -0.045, -k * 0.026], [k * 18, 0, 0]);
  }));
  const fingers = fingerGeo.map((f, i) => {
    f.position.set(0, -0.12, i ? 0.11 : -0.11);
    wrist.add(f);
    return f;
  });
  return { root, turret, upper, fore, wrist, fingers, wheels, eyes, head, eyeL, eyeR, mouth, antenna, clock: Math.random() * 10, lag: 0 };
}
