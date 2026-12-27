import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { ItemManager, Item } from './items';
import type { GameState, RobotProfile } from '../state/gameState';
import { ROBOT } from '../data/robots';
import type { Chirp } from '../data/audio';
import { groups, GROUP_HELD, GROUP_BARRIER, GROUP_TOOL, GROUP_ITEM, ITEM_GROUPS } from '../physics/groups';
import type { Rect } from '../systems/layout';
import {
  buildNavGrid, findPath, chooseItem, overStructure, chooseDrop, compositeSpots, connected, dropSpotsFor, duckAreas, garageBay, isFree,
  nearestFree, pathLength, robotObstacles, waitSpot, type NavGrid, type P2, type DropSpot, type ItemView,
} from '../systems/robots';
import { fr } from '../i18n/fr';
import { TEAM } from '../data/team';
import { dockCount } from '../systems/docks';
import { levelOf, recordSorted, robotStats, robotTakes, type RobotStats } from '../systems/team';
import { RobotBadge } from './robotBadge';
import { RobotBubble } from './robotBubble';
import type { RobotGarage } from './robotBay';
import { buildBotView, DUCK_M, L1, L2, SHOULDER_FWD, SHOULDER_Y, type BotView } from './robotModel';

/**
 * Sorting robots in the world (GDD § 8.7): one per robot of the crew. They come out of the garage, pick up loose items
 * anywhere on the site and carry them to their container; the containers count them like any other item. Decisions come
 * from systems/robots.ts; this file drives the bodies, the arm and the carried item.
 */

/** What a robot is doing (for the panel, its eyes and the prompt). */
export type RobotStatus =
  | 'idle' | 'toItem' | 'pick' | 'toDrop' | 'drop' | 'home' | 'rest' | 'follow' | 'arrive' | 'blocked' | 'full' | 'closed';

/** Why a robot has nothing to do although items lie around. */
export type RobotLimit = 'full' | 'heavy' | 'orders' | 'unreachable';

const ALL = 0xffff;
const GROUP_ROBOT = 0x0020;
/**
 * The robot's body: the player bumps into it. It drives through loose items rather than shoving them (a kinematic
 * body would fling them out of a pile), and through the player-only walls.
 */
const ROBOT_GROUPS = groups(GROUP_ROBOT, ALL & ~(GROUP_HELD | GROUP_BARRIER | GROUP_TOOL | GROUP_ITEM));
/** An item in a robot's gripper: touches nothing (and the player's aim ray goes through it). */
const CARRIED_GROUPS = groups(GROUP_HELD, 0);

/** The gripping point, below the wrist. */
const GRIP_DROP = 0.12;

/** Arm pose: yaw relative to the robot, gripper's horizontal distance from the shoulder axis and its height. */
interface ArmPose { yaw: number; r: number; y: number }
const REST: ArmPose = { yaw: 0, r: 0.3, y: 1.45 };
const CARRY: ArmPose = { yaw: 0, r: 0.55, y: ROBOT.carryHeight };
/** Under a belt: stretched low ahead. */
const DUCK: ArmPose = { yaw: 0, r: 1.5, y: 0.34 };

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

/** Little arm shows, when it has nothing better to do. */
type Gesture = 'wave' | 'stretch' | 'dance';
const GESTURE_S: Record<Gesture, number> = { wave: 1.8, stretch: 2.4, dance: 2.2 };

/**
 * 'arrive': just bought, out of its bay; 'wait': going to a spot out of the way; 'home': to the garage's forecourt, then
 * 'park': backing into its bay; 'follow': joining the player.
 */
type Task = 'idle' | 'toItem' | 'pick' | 'toDrop' | 'drop' | 'home' | 'park' | 'wait' | 'follow' | 'arrive';
const DRIVING: Task[] = ['toItem', 'toDrop', 'home', 'wait', 'follow'];
/** Nothing in hand nor in sight: open to work. */
const FREE: Task[] = ['idle', 'home', 'park', 'wait', 'follow'];

interface Bot {
  p: RobotProfile;
  /** Its bay in the garage. */
  slot: number;
  x: number;
  z: number;
  heading: number;
  speed: number;
  body: RAPIER.RigidBody;
  view: BotView;
  task: Task;
  /** In its bay, charging. */
  parked: boolean;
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
  /** Waiting in line for a stand point (s). */
  queueT: number;
  /** Waiting for the player to move (s), and until it looks for another way round them (s). */
  askT: number;
  /** How often it has asked them, and how long it still ignores them after that (s). */
  asks: number;
  passT: number;
  detourIn: number;
  /** Already took a detour around what is in its way (once per wait). */
  detoured: boolean;
  blocked: boolean;
  limit: RobotLimit | null;
  /** Time without work (s), and whether it already went aside. */
  idleT: number;
  aside: boolean;
  /** Watchdog: where it last really moved, and since when it has not (s). */
  anchor: P2;
  stillT: number;
  /** Mast down, 0..1 (under a belt). */
  duck: number;
  /** Time spent working and in all since the day began (s). */
  busyS: number;
  dayS: number;
  /** What it can do right now (its upgrades, the crew's mode). */
  stats: RobotStats;
  badge: RobotBadge;
  bubble: RobotBubble;
  gesture: { kind: Gesture; t: number } | null;
  gestureIn: number;
  /** Next time it may complain or greet (s). */
  talkAt: number;
  greeted: boolean;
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
  /** Straight belts, where robots drive with their mast down. */
  private belts: Rect[] = [];
  /** Not drawn by the AO pass: the speech bubbles. It draws everything opaque, their transparent part too. */
  readonly aoHidden = new THREE.Group();
  private readonly ignored = new Map<number, number>();
  /** What the player threw or pointed at, for the robots that follow them, and until when. */
  private readonly marked = new Map<number, number>();
  private readonly byCollider = new Set<number>();
  private readonly boxes = new Map<string, { halfH: number; center: THREE.Vector3; sx: number; sz: number }>();
  private time = 0;
  private day = -1;
  /** Times the watchdog had to step in (debug panel, tests). */
  rescues = 0;
  /** A robot picked up an item. */
  onTaken: ((itemId: number) => void) | null = null;
  /** Arm moves since the sound last looked (where, lifting or not), and what the robots said. */
  readonly armMoves: { x: number; y: number; z: number; up: boolean }[] = [];
  readonly chirps: { x: number; y: number; z: number; kind: Chirp }[] = [];

  constructor(
    private readonly scene: THREE.Scene,
    private readonly physics: PhysicsWorld,
    private readonly items: ItemManager,
    private readonly state: GameState,
    private readonly garage: RobotGarage,
    private readonly isHeld: (it: Item) => boolean,
    private readonly playerPos: () => { x: number; z: number },
    /** A robot just reached a new level. */
    private readonly onLevelUp: (p: RobotProfile) => void = () => {},
  ) {
    scene.add(this.aoHidden);
  }

  /** After the crew, the bins or the machines changed. A robot that was not there starts in its bay. */
  sync(): void {
    const crew = this.state.team.robots;
    // Another game was loaded: same ids, other robots.
    for (const b of [...this.bots.values()]) if (!crew.includes(b.p)) this.remove(b);
    crew.forEach((p, slot) => {
      const b = this.bots.get(p.id);
      if (!b) this.bots.set(p.id, this.spawn(p, slot));
      else if (b.slot !== slot) {
        b.slot = slot;
        b.parked = false;
      }
    });
    this.gridKey = '';
  }

  /** Just bought: its shutter rolls up, it drives out, says hello and gets to work. */
  welcome(id: string): void {
    const b = this.bots.get(id);
    if (!b) return;
    b.task = 'arrive';
    b.parked = false;
    b.t = 0;
  }

  get count(): number {
    return this.bots.size;
  }

  /** How many are at work right now. */
  get working(): number {
    return [...this.bots.values()].filter((b) => !FREE.includes(b.task)).length;
  }

  /** Whether a robot holds this item. */
  isCarried(itemId: number): boolean {
    for (const b of this.bots.values()) if (b.carried?.item.id === itemId || b.basket.some((c) => c.item.id === itemId)) return true;
    return false;
  }

  /** For the crew's panel and the prompt. */
  info(id: string): { num: number; status: RobotStatus; limit: RobotLimit | null; busy: number } | null {
    const b = this.bots.get(id);
    return b ? { num: b.p.num, status: this.status(b), limit: FREE.includes(b.task) ? b.limit : null, busy: b.dayS > 0 ? b.busyS / b.dayS : 0 } : null;
  }

  /** Engine sounds: one per robot. */
  *audioSources(): Generator<{ id: string; x: number; z: number; speed: number }> {
    for (const b of this.bots.values()) yield { id: b.p.id, x: b.x, z: b.z, speed: Math.abs(b.speed) / ROBOT.speed };
  }

  /** The robot under the crosshair, close enough to talk to, or null. Aimed at as a cylinder up to its head. */
  aimedAt(eye: THREE.Vector3, dir: THREE.Vector3, player: RAPIER.Collider): RobotProfile | null {
    let best: Bot | null = null, near: number = ROBOT.talk.reach;
    const a = dir.x * dir.x + dir.z * dir.z;
    for (const b of this.bots.values()) {
      const ox = eye.x - b.x, oz = eye.z - b.z, half = ox * dir.x + oz * dir.z, c = ox * ox + oz * oz - ROBOT.talk.radius ** 2;
      const disc = half * half - a * c;
      if (a < 1e-6 || disc < 0) continue;
      // Where the look enters the cylinder and leaves it, kept between the ground and the head.
      const in0 = (-half - Math.sqrt(disc)) / a, out0 = (-half + Math.sqrt(disc)) / a;
      const ys = Math.abs(dir.y) < 1e-6 ? [-Infinity, Infinity] : [-eye.y / dir.y, (ROBOT.talk.height - eye.y) / dir.y].sort((p, q) => p - q);
      const t = Math.max(in0, ys[0], 0);
      if (t > Math.min(out0, ys[1]) || t >= near) continue;
      near = t;
      best = b;
    }
    if (!best) return null;
    // Nothing in between.
    const ray = new this.physics.rapier.Ray({ x: eye.x, y: eye.y, z: eye.z }, { x: dir.x, y: dir.y, z: dir.z });
    const hit = this.physics.world.castRay(ray, near, true, undefined, undefined, player, undefined, (c) => !this.byCollider.has(c.handle));
    return hit ? null : best.p;
  }

  /** A robot that follows the player and could take this item (what they throw or point at), or null. */
  helperFor(item: Item | null): RobotProfile | null {
    if (item?.def.find || item?.def.composite) return null;
    for (const b of this.bots.values()) {
      if (b.p.job === 'follow' && (!item || (item.def.massKg <= b.stats.maxMassKg && robotTakes(b.p, item.def.material, item.def.id)))) return b.p;
    }
    return null;
  }

  /** The player threw this item, let go of it, or pointed at it: for the robots that follow them. */
  mark(itemId: number, pointed: boolean): void {
    const item = this.items.get(itemId), helper = item && this.helperFor(item);
    if (!helper) return;
    this.marked.set(itemId, this.time + ROBOT.follow.markS);
    this.ignored.delete(itemId);
    const b = this.bots.get(helper.id)!;
    b.scanT = 0;
    if (pointed) this.say(b, fr.robots.says.onIt, 'ok');
  }

  /** A robot got new orders: it nods, beeps and shows them. */
  acknowledge(id: string): void {
    const b = this.bots.get(id);
    if (!b) return;
    b.scanT = 0;
    b.idleT = 0;
    this.say(b, fr.robots.jobs[b.p.job], 'job');
  }

  private say(b: Bot, text: string, kind: Chirp, secs = 1.8): void {
    b.bubble.show(text, secs, `#${ROBOT.jobColors[b.p.job].toString(16).padStart(6, '0')}`);
    b.talkAt = this.time + 14;
    if (this.chirps.length < 8) this.chirps.push({ x: b.x, y: 1.3, z: b.z, kind });
  }

  // --- Simulation -------------------------------------------------------------------------------------------

  fixedUpdate(dt: number): void {
    if (this.bots.size === 0) return;
    this.time += dt;
    if (this.state.day !== this.day) {
      // They spent the night in the garage.
      this.day = this.state.day;
      for (const b of this.bots.values()) {
        b.busyS = b.dayS = 0;
        b.greeted = false;
        if (b.task !== 'arrive') this.toBay(b);
      }
    }
    const g = this.navGrid();
    let views: ItemView[] | null = null;
    for (const b of this.bots.values()) {
      b.stats = robotStats(this.state, b.p);
      this.dropGone(b);
      b.dayS += dt;
      if (!FREE.includes(b.task) && b.task !== 'arrive') b.busyS += dt;
      if (b.task === 'arrive') this.arriving(b, dt);
      else {
        this.think(b, g, dt, () => (views ??= this.itemViews()));
        this.act(b, dt);
        this.move(b, dt);
        this.watch(b, g, dt);
      }
      const under = this.belts.some((r) => b.x > r.x0 && b.x < r.x1 && b.z > r.z0 && b.z < r.z1);
      b.duck += ((under ? 1 : 0) - b.duck) * (1 - Math.exp(-9 * dt));
      this.mood(b, dt);
      this.carry(b);
    }
    for (const m of [this.ignored, this.marked]) for (const [id, until] of m) if (until < this.time) m.delete(id);
  }

  /** Straight into its bay (a new day). */
  private toBay(b: Bot): void {
    this.releaseAll(b);
    this.giveUp(b, false);
    const { park } = garageBay(b.slot);
    Object.assign(b, { x: park.x, z: park.z, heading: 0, speed: 0, parked: true, idleT: 0, aside: false, limit: null, stillT: 0 });
    b.anchor = { x: b.x, z: b.z };
  }

  private arriving(b: Bot, dt: number): void {
    const G = ROBOT.garage, { front } = garageBay(b.slot);
    b.t += dt;
    b.speed = 0;
    if (b.t < G.shutterS) return;
    if (b.x < front.x) {
      b.speed = Math.min(1.5, (b.t - G.shutterS) * 2);
      b.x = Math.min(front.x, b.x + b.speed * dt);
      if (b.x < front.x) return;
      b.t = G.shutterS;
      b.gesture = { kind: 'wave', t: 0 };
      this.say(b, fr.robots.says.hello(b.p.name), 'hello', 2.6);
      return;
    }
    // One turn on the spot.
    const k = (b.t - G.shutterS) / G.helloS;
    b.heading = ease(k) * Math.PI * 2;
    if (k < 1) return;
    b.heading = 0;
    b.t = 0;
    b.task = 'idle';
    b.scanT = 0;
  }

  /** Small talk: greets the player, says what is wrong, dozes off, stretches. */
  private mood(b: Bot, dt: number): void {
    if (b.gesture && (b.gesture.t += dt / GESTURE_S[b.gesture.kind]) >= 1) b.gesture = null;
    const st = this.status(b), pp = this.playerPos();
    const near = Math.hypot(pp.x - b.x, pp.z - b.z);
    const calm = b.task === 'idle' && !b.carried;
    if (!b.greeted && near < 5 && b.task !== 'arrive' && this.time > b.talkAt) {
      b.greeted = true;
      if (calm) b.gesture = { kind: 'wave', t: 0 };
      this.say(b, fr.robots.says.hi, 'hello');
    }
    if (this.time > b.talkAt && near < 16) {
      if (st === 'full') this.say(b, fr.robots.says.full, 'sad', 2.4);
      else if (st === 'rest' && Math.random() < dt / 9) this.say(b, fr.robots.says.sleep, 'sleep', 2.4);
    }
    if (!calm || b.parked) return;
    b.gestureIn -= dt;
    if (b.gestureIn > 0 || b.gesture) return;
    b.gestureIn = 5 + Math.random() * 8;
    b.gesture = { kind: Math.random() < 0.6 ? 'stretch' : 'wave', t: 0 };
  }

  /** At work but not moving for long, whatever the reason: it lets go of everything and starts afresh. */
  private watch(b: Bot, g: NavGrid, dt: number): void {
    const pp = this.playerPos();
    // Waiting for the player to move is no fault.
    const polite = b.blocked && Math.hypot(pp.x - b.x, pp.z - b.z) < ROBOT.seeM;
    if (b.task === 'idle' || b.task === 'park' || polite || Math.hypot(b.x - b.anchor.x, b.z - b.anchor.z) > 0.3) {
      b.anchor = { x: b.x, z: b.z };
      b.stillT = 0;
      return;
    }
    b.stillT += dt;
    if (b.stillT < ROBOT.watchdogS) return;
    b.stillT = 0;
    this.rescues++;
    this.releaseAll(b);
    this.giveUp(b, true);
    const at = isFree(g, b) ? null : nearestFree(g, b);
    if (at) Object.assign(b, at);
  }

  /** Per rendered frame: the arm, the wheels, the eyes, the bubbles and the garage. */
  frameUpdate(dt: number): void {
    const pp = this.playerPos();
    for (const b of this.bots.values()) {
      this.pose(b, dt);
      const st = this.status(b), v = b.view;
      const asleep = b.parked || st === 'closed';
      const c = st === 'blocked' || st === 'full' ? 0xffa03a : asleep || st === 'idle' ? 0x5fe36a : ROBOT.colors.eye;
      if (v.eyes.color.getHex() !== c) {
        v.eyes.color.setHex(c);
        v.eyes.emissive.setHex(c);
      }
      v.eyes.emissiveIntensity = asleep ? 0.55 + 0.35 * Math.sin(v.clock * 1.6) : 1.6;
      const jc = ROBOT.jobColors[b.p.job];
      if (v.job.color.getHex() !== jc) {
        v.job.color.setHex(jc);
        v.job.emissive.setHex(jc);
      }
      b.badge.update(b.p, Math.abs(b.speed), this.time, b.duck);
      b.bubble.update(b.x, 2.05 - DUCK_M * b.duck, b.z, dt, Math.hypot(b.x - pp.x, b.z - pp.z));
    }
    this.garage.update(dt, [...this.bots.values()].sort((a, b) => a.slot - b.slot).map((b) => ({
      name: b.p.name, status: fr.robots.status[this.status(b)], parked: b.parked, open: b.task === 'arrive' ? Math.min(1, b.t / ROBOT.garage.shutterS + (b.x > ROBOT.garage.parkX + 0.05 ? 1 : 0)) : 1,
    })));
  }

  private status(b: Bot): RobotStatus {
    if (this.state.phase !== 'work') return 'closed';
    if (b.blocked) return 'blocked';
    if (b.task === 'park') return 'home';
    if (b.task !== 'idle' && b.task !== 'wait') return b.task;
    if (b.limit === 'full') return 'full';
    return b.p.job === 'follow' ? 'follow' : b.parked ? 'rest' : 'idle';
  }

  private navGrid(): NavGrid {
    const s = this.state;
    const key = JSON.stringify([s.bins.map((b) => [b.x, b.z, b.rot]), s.machines.map((m) => [m.kind, m.x, m.z, m.rot, m.mirror]), dockCount(s)]);
    if (!this.grid || key !== this.gridKey) {
      this.grid = buildNavGrid(s);
      this.gridKey = key;
      this.belts = duckAreas(s);
    }
    return this.grid;
  }

  private itemViews(): ItemView[] {
    const out: ItemView[] = [];
    const composites = compositeSpots(this.state).length > 0;
    for (const it of this.items.all()) {
      // Rare finds are for the player (GDD § 5.5); composites too, unless a machine takes them.
      if (it.def.find || (it.def.composite && !composites) || this.isHeld(it) || this.isCarried(it.id)) continue;
      const p = it.body.translation(), v = it.body.linvel();
      out.push({
        id: it.id, x: p.x, y: p.y, z: p.z, speed: it.body.isSleeping() ? 0 : Math.hypot(v.x, v.y, v.z), massKg: it.def.massKg,
        material: it.def.material, def: it.def.id, composite: !!it.def.composite,
      });
    }
    return out;
  }

  /** Decides the next task when there is none, and checks the current one still makes sense. */
  private think(b: Bot, g: NavGrid, dt: number, views: () => ItemView[]): void {
    // The item it went for: still there, not taken by the player, not moved away.
    if (b.task === 'toItem') {
      const it = b.itemId !== null ? this.items.get(b.itemId) : undefined;
      const p = it?.body.translation();
      if (!it || !p || this.isHeld(it) || !b.target || Math.hypot(p.x - b.target.x, p.z - b.target.z) > 0.6) {
        this.giveUp(b, false);
      }
    }
    if (!FREE.includes(b.task)) return;
    // Still something in the basket (the last pick failed, or a container filled up): deliver it.
    if (b.basket.length > 0) {
      this.unstow(b);
      this.toDrop(b);
      return;
    }
    b.scanT -= dt;
    if (b.scanT > 0) return;
    const following = b.p.job === 'follow';
    b.scanT = following ? ROBOT.follow.replanS : ROBOT.scanS;
    b.idleT += b.scanT;
    const list = following ? views().filter((it) => this.marked.has(it.id)) : views();
    const pick = this.choose(b, g, list);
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
    b.limit = this.whyIdle(list, b);
    if (following) this.join(b, g);
    else this.rest(b, g);
  }

  /** Stays by the player's side. */
  private join(b: Bot, g: NavGrid): void {
    const F = ROBOT.follow, p = this.playerPos();
    const d = Math.hypot(p.x - b.x, p.z - b.z);
    if (d <= (b.task === 'follow' ? F.nearM : F.farM)) {
      if (b.task !== 'idle') this.halt(b);
      return;
    }
    const end = b.path[b.path.length - 1];
    if (b.task === 'follow' && end && Math.hypot(end.x - p.x, end.z - p.z) < F.nearM + 0.6) return;
    const goal = { x: p.x + ((b.x - p.x) / d) * F.nearM * 0.9, z: p.z + ((b.z - p.z) / d) * F.nearM * 0.9 };
    // The player is where robots don't go (road, office): as near as it gets.
    const to = isFree(g, goal) ? goal : nearestFree(g, goal, 12);
    if (!to || !connected(g, b, to) || Math.hypot(to.x - b.x, to.z - b.z) < 0.8) {
      if (b.task !== 'idle') this.halt(b);
      return;
    }
    const path = findPath(g, b, to);
    if (path) this.go(b, 'follow', path);
  }

  private halt(b: Bot): void {
    b.task = 'idle';
    b.path = [];
    b.target = null;
  }

  /** Nothing to do: aside for a while, near where it last worked, then back to the garage. */
  private rest(b: Bot, g: NavGrid): void {
    if (b.parked || b.task === 'home' || b.task === 'park') return;
    const F = ROBOT;
    if (b.idleT < F.lingerS) {
      if (b.task !== 'idle' || b.aside) return;
      b.aside = true;
      const others = [...this.bots.values()].filter((o) => o !== b).map((o) => (o.task === 'wait' && o.path.length > 0 ? o.path[o.path.length - 1] : { x: o.x, z: o.z }));
      const spot = waitSpot(this.state, g, b, others);
      const path = spot && Math.hypot(spot.x - b.x, spot.z - b.z) > 0.4 ? findPath(g, b, spot) : null;
      if (path) this.go(b, 'wait', path);
      return;
    }
    const { front } = garageBay(b.slot);
    if (connected(g, b, front)) {
      const path = findPath(g, b, front);
      if (path) return this.go(b, 'home', path);
    }
    // Walled in by what the player just placed: when nobody is looking, it is back in the garage.
    const p = this.playerPos();
    if (b.idleT > F.lingerS * 2 && Math.hypot(p.x - b.x, p.z - b.z) > 14) {
      this.rescues++;
      this.toBay(b);
    }
  }

  private fetch(b: Bot, pick: { item: ItemView }, path: P2[]): void {
    b.itemId = pick.item.id;
    b.target = { x: pick.item.x, z: pick.item.z };
    b.parked = false;
    b.idleT = 0;
    b.aside = false;
    b.gesture = null;
    this.go(b, 'toItem', path);
  }

  /** The next item for this robot among `list`, that no other robot goes for. */
  private choose(b: Bot, g: NavGrid, list: ItemView[]): { item: ItemView; stand: P2 } | null {
    const taken = new Set<number>();
    const busy: P2[] = [];
    let compositesOnTheWay = 0;
    for (const o of this.bots.values()) {
      if (o === b) continue;
      if (o.itemId !== null) {
        taken.add(o.itemId);
        if (this.items.get(o.itemId)?.def.composite) compositesOnTheWay++;
      }
      // Where it is picking, or headed to pick.
      if (o.task === 'pick') busy.push({ x: o.x, z: o.z });
      else if (o.task === 'toItem' && o.path.length > 0) busy.push(o.path[o.path.length - 1]);
    }
    // Nor at the player's feet, unless they asked.
    const pp = this.playerPos();
    if (b.p.job !== 'follow') busy.push({ x: pp.x, z: pp.z });
    const st = b.stats, job = b.p.job;
    return chooseItem(this.state, g, list, b, (id) => taken.has(id) || this.ignored.has(id), busy, {
      maxMassKg: st.maxMassKg, takes: (it) => robotTakes(b.p, it.material, it.def), priority: this.state.team.priority,
      crane: st.crane, containersFirst: job === 'pads', compositesOnTheWay,
      dockFirst: job === 'dock1' ? 0 : job === 'dock2' && dockCount(this.state) > 1 ? 1 : undefined,
    });
  }

  /** Nothing to pick up: what holds it back, among the loose items. */
  private whyIdle(list: ItemView[], b: Bot): RobotLimit | null {
    const taken = new Set([...this.bots.values()].filter((o) => o !== b).map((o) => o.itemId));
    let orders = false, heavy = false, full = false, stuck = false;
    const g = this.navGrid();
    for (const it of list) {
      if (taken.has(it.id) || it.speed > ROBOT.stillSpeed || it.y > ROBOT.maxItemY || overStructure(this.state, it)) continue;
      if (!robotTakes(b.p, it.material, it.def)) orders = true;
      else {
        const spots = dropSpotsFor(this.state, it.material, it.massKg, it.composite);
        if (spots.length === 0) full = true;
        else if (it.massKg > b.stats.maxMassKg) heavy = true;
        // Cut off by a line, the item or every container for it.
        else if (this.ignored.has(it.id) || !connected(g, b, it) || !spots.some((s) => connected(g, b, s.stand))) stuck = true;
      }
    }
    return full ? 'full' : heavy ? 'heavy' : stuck ? 'unreachable' : orders ? 'orders' : null;
  }

  private go(b: Bot, task: Task, path: P2[]): void {
    b.task = task;
    b.path = path;
    b.wp = 1;
    b.best = pathLength(path);
    b.stuckT = 0;
    b.queueT = 0;
    b.parked = false;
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

  /** The arm's work at a stop: reaching for an item, letting it go over a container; backing into the bay. */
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
        // Over a high rim: what hangs from the gripper passes above it.
        const y = b.drop.rimY ? b.drop.rimY + ROBOT.rimClear + b.carried.halfH * 2 : ROBOT.dropHeight;
        b.arm = lerpPose(b.armFrom, this.poseToward(b, b.drop.drop, y), ease(b.t / half));
        if (b.t >= half) {
          const { id, def } = b.carried.item;
          this.release(b);
          this.marked.delete(id);
          if (recordSorted(this.state, b.p, def.massKg)) {
            b.gesture = { kind: 'dance', t: 0 };
            this.say(b, fr.robots.says.level(levelOf(b.p)), 'level', 2.6);
            this.onLevelUp(b.p);
          }
          b.armFrom = { ...b.arm };
          // The next one from the basket, over the same container.
          if (b.basket.length > 0) {
            this.unstow(b);
            b.t = 0;
          }
        }
      } else {
        // Off again as soon as the arm is clear of the container.
        b.arm = lerpPose(b.armFrom, REST, ease((b.t - half) / half));
        if (b.t >= 0.8) {
          b.itemId = null;
          b.drop = null;
          b.task = 'idle';
          b.scanT = 0;
        }
      }
    } else if (b.task === 'drop') {
      this.giveUp(b, false);
    } else {
      if (b.task === 'park') this.backIn(b, dt);
      // Driving or idle: arm at rest, or carrying; under a belt, low ahead.
      const want = b.carried ? CARRY : b.gesture ? gesturePose(b.gesture.kind, b.gesture.t) : REST;
      b.arm = lerpPose(b.arm, lerpPose(want, DUCK, b.duck), 1 - Math.exp(-(b.duck > 0.1 ? 12 : 6) * dt));
    }
  }

  /** From the forecourt, turned toward the yard, in reverse into its bay. */
  private backIn(b: Bot, dt: number): void {
    const { park } = garageBay(b.slot), step = ROBOT.garage.backSpeed * dt;
    b.speed = 0;
    if (!this.face(b, { x: b.x + 1, z: b.z }, dt)) return;
    b.heading += wrapAngle(-b.heading) * Math.min(1, dt * 8);
    b.z += Math.max(-step, Math.min(step, park.z - b.z));
    if (b.x - park.x > step) {
      b.x -= step;
      b.speed = -ROBOT.garage.backSpeed;
      return;
    }
    Object.assign(b, { x: park.x, z: park.z, heading: 0, parked: true, task: 'idle' });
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
    if (!c || c.item.def.composite || b.basket.length >= b.stats.basket) return false;
    const mat = c.item.def.material, B = TEAM.basket;
    const kg = b.basket.reduce((a, x) => a + x.item.def.massKg, c.item.def.massKg);
    const g = this.navGrid(), following = b.p.job === 'follow';
    const list = this.itemViews().filter((it) => it.material === mat && !it.composite && kg + it.massKg <= B.maxKg && Math.hypot(it.x - b.x, it.z - b.z) <= B.rangeM
      && (!following || this.marked.has(it.id)) && dropSpotsFor(this.state, mat, kg + it.massKg).length > 0);
    const next = this.choose(b, g, list);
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
    const g = this.navGrid(), comp = !!c.item.def.composite;
    const kg = b.basket.reduce((a, x) => a + x.item.def.massKg, c.item.def.massKg), mat = c.item.def.material;
    // Room for the whole load if possible, else for this one.
    const all = dropSpotsFor(this.state, mat, kg, comp);
    const claimed = [...this.bots.values()].filter((o) => o !== b && o.drop).map((o) => o.drop!.stand);
    const spots = all.length > 0 ? all : dropSpotsFor(this.state, mat, c.item.def.massKg, comp), pp = this.playerPos();
    const clear = spots.filter((s) => Math.hypot(s.stand.x - pp.x, s.stand.z - pp.z) > ROBOT.player.touchM);
    const spot = chooseDrop(g, clear, b, claimed) ?? chooseDrop(g, spots, b, claimed);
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
    if (!DRIVING.includes(b.task)) {
      if (b.task !== 'park') b.speed = 0;
      return;
    }
    const fx = Math.cos(b.heading), fz = -Math.sin(b.heading);
    let d = 0, dx = 0, dz = 0;
    for (;;) {
      if (b.wp >= b.path.length) {
        b.speed = 0;
        this.arrive(b);
        return;
      }
      const wp = b.path[b.wp], last = b.wp === b.path.length - 1;
      dx = wp.x - b.x;
      dz = wp.z - b.z;
      d = Math.hypot(dx, dz);
      // A corner on the way: near enough, or just gone past.
      if (d < (last ? 0.12 : 0.25) || (!last && d < 0.8 && dx * fx + dz * fz < 0 && b.speed > 0.5)) b.wp++;
      else break;
    }
    let remaining = d;
    for (let i = b.wp + 1; i < b.path.length; i++) remaining += Math.hypot(b.path[i].x - b.path[i - 1].x, b.path[i].z - b.path[i - 1].z);

    let want = Math.atan2(-dz, dx);
    let limit = b.stats.speed * (b.duck > 0.3 ? ROBOT.belt.slow : 1);
    if (b.task !== 'follow' && this.playerInWay(b, dt)) return;
    const way = this.giveWay(b, fx, fz, remaining, dt);
    if (way === 'again') return;
    want += way.veer;
    limit = Math.min(limit, way.limit);

    const e = wrapAngle(want - b.heading);
    b.heading += Math.min(Math.abs(e), b.stats.turnRate * dt) * Math.sign(e);
    const target = Math.abs(e) > ROBOT.turnInPlaceRad ? 0 : Math.min(limit, b.stats.speed * Math.cos(e) * Math.min(1, 0.25 + remaining / 1.2));
    const a = b.stats.accel * dt;
    b.speed += Math.max(-a * 3, Math.min(a, target - b.speed));
    const stepLen = Math.min(b.speed * dt, way.veer !== 0 ? Infinity : d);
    b.x += Math.cos(b.heading) * stepLen;
    b.z -= Math.sin(b.heading) * stepLen;
    // Stuck: no progress along the route for a while.
    if (remaining < b.best - 0.2) {
      b.best = remaining;
      b.stuckT = 0;
    } else if (limit > 0) {
      b.stuckT += dt;
      if (b.stuckT > ROBOT.stuckS) this.replan(b);
    }
  }

  /**
   * The player stands on the next leg: never pushed, the robot plans its route around them. True when it must not move
   * this step (it has a new route, or there is no other way and it waits).
   */
  private playerInWay(b: Bot, dt: number): boolean {
    const P = ROBOT.player, p = this.playerPos();
    const dist = Math.hypot(p.x - b.x, p.z - b.z);
    b.askT = Math.max(0, b.askT - dt * 0.2);
    b.passT = Math.max(0, b.passT - dt);
    if (dist > ROBOT.seeM) {
      b.asks = 0;
      return false;
    }
    if (b.passT > 0) return false;
    // How close the next leg passes, as far as it sees; a leg that leads away from the player is fine.
    const wp = b.path[b.wp], lx = wp.x - b.x, lz = wp.z - b.z, len = Math.hypot(lx, lz) || 1;
    const t = Math.max(0, Math.min(len, ROBOT.seeM, ((p.x - b.x) * lx + (p.z - b.z) * lz) / len));
    const pass = Math.hypot(b.x + (lx / len) * t - p.x, b.z + (lz / len) * t - p.z);
    if (pass >= P.touchM || pass > dist - 0.03) return false;
    b.askT += dt * 1.2;
    b.stuckT = 0;
    b.detourIn -= dt;
    if (b.askT < P.patienceS && b.detourIn <= 0) {
      b.detourIn = ROBOT.detourS;
      const end = b.path[b.path.length - 1], path = findPath(this.navGrid(), b, end, [p]);
      if (path) {
        this.go(b, b.task, path);
        return true;
      }
    }
    b.speed = 0;
    b.blocked = b.askT > ROBOT.detourS;
    if (b.askT < P.patienceS) return true;
    // The only way: it asks, then goes for something else, or takes its load to another place. Asked often enough, it
    // slips past: a robot never stays stuck because the player went for a coffee.
    b.askT = 0;
    if (++b.asks >= P.asks) {
      b.asks = 0;
      b.passT = P.passS;
    }
    if (this.time > b.talkAt) this.say(b, fr.robots.says.sorry, 'ok');
    if (b.task === 'toItem') this.giveUp(b, true);
    else if (b.task === 'toDrop') this.toDrop(b);
    else this.halt(b);
    return true;
  }

  /**
   * What stands ahead: how much to veer round it and how fast to go. Robots keep to their right when they meet, slow
   * down behind one another, and wait their turn at a container's stand point. 'again': the route has just changed.
   */
  private giveWay(b: Bot, fx: number, fz: number, remaining: number, dt: number): { veer: number; limit: number } | 'again' {
    const free = { veer: 0, limit: Infinity };
    const end = b.path[b.path.length - 1], g = this.navGrid();
    // Right-hand side of its heading: (−fz, fx).
    const room = (side: number) => isFree(g, { x: b.x + (fx * 0.8 - fz * side) * ROBOT.veerM, z: b.z + (fz * 0.8 + fx * side) * ROBOT.veerM });
    let veer = 0, limit = Infinity, wait = false, nearest = Infinity;
    const inWay: P2[] = [];
    const see = (x: number, z: number, o: Bot) => {
      const ox = x - b.x, oz = z - b.z, dist = Math.hypot(ox, oz), along = ox * fx + oz * fz;
      if (along <= 0 || dist > ROBOT.seeM) return;
      const right = -ox * fz + oz * fx;
      if (Math.abs(right) > ROBOT.seeWide) return;
      // At the stand point it is going to: next in line.
      if (b.task === 'toDrop' && o.task === 'drop' && Math.hypot(x - end.x, z - end.z) < ROBOT.radius * 2) {
        if (dist < ROBOT.queueM) { limit = 0; b.queueT += dt; }
        return;
      }
      // Going the same way: stay behind.
      if (o.speed > 0.3 && Math.cos(o.heading - b.heading) > 0.5) {
        limit = Math.min(limit, Math.max(0, o.speed * ((dist - ROBOT.radius * 2) / 0.5)));
        return;
      }
      // Side by side already, waiting can't help both: the larger number drives on out of it.
      if (dist < ROBOT.radius * 1.8 && b.p.num > o.p.num) return;
      // What it is about to reach is closer than what stands behind it.
      if (remaining < dist - ROBOT.radius) return;
      inWay.push({ x, z });
      if (dist > nearest) return;
      nearest = dist;
      const side = o.speed > 0.2 && Math.abs(right) < 0.3 ? 1 : right > 0 ? -1 : 1;
      const s = room(side) ? side : room(-side) ? -side : 0;
      wait = s === 0;
      veer = -s * ROBOT.veerRad * Math.min(1, (ROBOT.seeM - dist) / 0.5 + 0.3);
    };
    for (const o of this.bots.values()) if (o !== b && !o.parked && o.task !== 'park' && o.task !== 'arrive') see(o.x, o.z, o);
    if (b.queueT > ROBOT.queueS) {
      this.toDrop(b);
      return 'again';
    }
    if (inWay.length === 0) {
      b.yieldT = Math.max(0, b.yieldT - dt);
      if (b.yieldT === 0) b.detoured = false;
      return limit < Infinity ? { veer: 0, limit } : free;
    }
    b.yieldT += dt;
    // Enough of it: another way, then right through.
    if (b.yieldT > ROBOT.maxYieldS) return free;
    if (wait && b.yieldT > ROBOT.detourS && !b.detoured) {
      b.detoured = true;
      const path = findPath(g, b, end, inWay);
      if (path) {
        this.go(b, b.task, path);
        b.yieldT = 0;
        return 'again';
      }
    }
    if (!wait) return { veer, limit: Math.min(limit, b.stats.speed * 0.75) };
    b.blocked = b.yieldT > ROBOT.detourS;
    return { veer: 0, limit: 0 };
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
    if (b.task === 'toItem' || b.task === 'toDrop') {
      b.task = b.task === 'toItem' ? 'pick' : 'drop';
      b.t = 0;
      b.armFrom = { ...b.arm };
    } else if (b.task === 'home') b.task = 'park';
    else this.halt(b);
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
      const y = B.y + i * B.stackY * (1 - b.duck * 0.5) + c.halfH;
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
    const { r, y } = this.reachable(b);
    const yaw = b.heading + b.arm.yaw;
    return { x: b.x + Math.cos(yaw) * (SHOULDER_FWD + r), y, z: b.z - Math.sin(yaw) * (SHOULDER_FWD + r) };
  }

  private shoulder(b: Bot): number {
    return SHOULDER_Y - DUCK_M * b.duck;
  }

  /** The arm's pose brought within its reach. */
  private reachable(b: Bot): { r: number; y: number } {
    const p = b.arm, sh = this.shoulder(b);
    const h = p.y + GRIP_DROP - sh;
    const d = Math.hypot(p.r, h), max = b.stats.crane ? TEAM.craneReach : L1 + L2 - 0.02;
    if (d <= max) return { r: p.r, y: p.y };
    const k = max / d;
    return { r: p.r * k, y: sh + h * k - GRIP_DROP };
  }

  // --- Visuals ----------------------------------------------------------------------------------------------

  private pose(b: Bot, dt: number): void {
    const v = b.view;
    const dance = b.gesture?.kind === 'dance' ? Math.sin(b.gesture.t * Math.PI * 6) : 0;
    v.root.position.set(b.x, Math.abs(dance) * 0.05, b.z);
    v.root.rotation.y = b.heading + dance * 0.35;
    v.turret.position.y = this.shoulder(b);
    v.mast.scale.y = 1 - b.duck * 0.95;
    v.turret.rotation.y = b.arm.yaw;
    // Two-bone IK in the turret's vertical plane, elbow up.
    const { r, y } = this.reachable(b);
    const h = y + GRIP_DROP - this.shoulder(b);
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
    const snap = b.gesture?.kind === 'wave' ? 0.04 * Math.sin(b.gesture.t * 40) : 0;
    const open = b.carried ? 0.05 : 0.11 + snap;
    v.fingers[0].position.z = -open;
    v.fingers[1].position.z = open;
    for (const w of v.wheels) w.rotation.z -= (b.speed * dt) / 0.14;
    this.emote(b, dt);
  }

  /** Face and small moves: blinks, looks around when idle or at the player, watches its gripper, sulks when blocked. */
  private emote(b: Bot, dt: number): void {
    const v = b.view, st = this.status(b);
    const t = (v.clock += dt);
    const ease = Math.min(1, dt * 7);
    const sad = st === 'blocked' || st === 'full';
    const busy = b.task === 'pick' || b.task === 'drop';
    const asleep = b.parked || st === 'closed';
    const happy = !sad && (!!b.carried || b.gesture !== null || b.task === 'arrive');
    const calm = b.task === 'idle' && !asleep;
    // Head: idle, it looks at the player if they are close, else around in slow steps; at work, it nods to the gripper.
    const pp = this.playerPos(), dx = pp.x - b.x, dz = pp.z - b.z;
    const toward = wrapAngle(Math.atan2(-dz, dx) - b.heading - b.arm.yaw);
    const looks = calm && Math.hypot(dx, dz) < 6 && Math.abs(toward) < 1.7;
    const glance = looks ? toward : Math.sin(Math.floor(t / 2.3) * 2.4) * 0.75;
    const yaw = calm ? glance : sad ? Math.sin(t * 5) * 0.16 : 0;
    const nod = asleep ? -0.42 + Math.sin(t * 1.6) * 0.04 : busy ? -0.38 : sad ? -0.22 : calm ? Math.sin(t * 1.3) * 0.05 + (looks ? 0.12 : 0) : Math.sin(t * 9) * 0.025 * Math.min(1, b.speed * 2);
    const tilt = calm ? Math.sin(Math.floor(t / 3.1) * 1.9) * 0.16 : 0;
    v.head.rotation.y += (yaw - v.head.rotation.y) * ease;
    v.head.rotation.z += (nod - v.head.rotation.z) * ease;
    v.head.rotation.x += (tilt - v.head.rotation.x) * ease;
    // Eyes: a blink every few seconds; wide when busy, drooping when blocked, smiling with a load, shut in the garage.
    const blink = t % 3.7 < 0.13 ? 0.08 : 1;
    const open = asleep ? 0.14 : (sad ? 0.55 : busy ? 1.25 : happy ? 0.6 : 1) * blink;
    for (const [eye, s] of [[v.eyeL, -1], [v.eyeR, 1]] as const) {
      eye.scale.y += (open - eye.scale.y) * Math.min(1, dt * 25);
      const slant = sad ? s * 0.35 : happy ? -s * 0.2 : 0;
      eye.rotation.x += (slant - eye.rotation.x) * ease;
    }
    v.mouth.rotation.x = sad ? Math.PI : 0;
    v.mouth.scale.z += ((happy ? 1.25 : calm ? 0.85 : 1) - v.mouth.scale.z) * ease;
    // The antenna whips back when it speeds up, and folds under a belt.
    v.lag += (b.speed - v.lag) * Math.min(1, dt * 3);
    v.antenna.rotation.z = b.duck * 1.5 + (b.speed - v.lag) * 0.9 + Math.sin(t * 14) * 0.03 * Math.min(1, Math.abs(b.speed));
  }

  private spawn(p: RobotProfile, slot: number): Bot {
    const { park } = garageBay(slot);
    const R = this.physics.rapier;
    const body = this.physics.world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(park.x, ROBOT.height / 2 + 0.02, park.z),
    );
    const col = this.physics.world.createCollider(
      R.ColliderDesc.cylinder(ROBOT.height / 2, ROBOT.radius).setCollisionGroups(ROBOT_GROUPS).setFriction(0.3),
      body,
    );
    this.byCollider.add(col.handle);
    const view = buildBotView();
    const badge = new RobotBadge(), bubble = new RobotBubble();
    view.root.add(badge.group);
    this.scene.add(view.root);
    this.aoHidden.add(bubble.sprite);
    return {
      p, slot, x: park.x, z: park.z, heading: 0, speed: 0, body, view,
      task: 'idle', parked: true, path: [], wp: 0, target: null, itemId: null, drop: null, carried: null, basket: [],
      arm: { ...REST }, armFrom: { ...REST }, t: 0, scanT: 0.5, best: 0, stuckT: 0, replans: 0, yieldT: 0, queueT: 0, askT: 0, asks: 0, passT: 0, detourIn: 0, detoured: false,
      blocked: false, limit: null, idleT: 0, aside: false, anchor: { ...park }, stillT: 0, duck: 0, busyS: 0, dayS: 0,
      stats: robotStats(this.state, p), badge, bubble, gesture: null, gestureIn: 4, talkAt: 0, greeted: false,
    };
  }

  private remove(b: Bot): void {
    this.releaseAll(b);
    for (let i = 0; i < b.body.numColliders(); i++) this.byCollider.delete(b.body.collider(i).handle);
    this.physics.world.removeRigidBody(b.body);
    this.scene.remove(b.view.root);
    b.bubble.sprite.removeFromParent();
    b.badge.dispose();
    b.bubble.dispose();
    this.bots.delete(b.p.id);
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

/** Where the gripper goes during a little show, `t` (0..1) of the way through it. */
function gesturePose(kind: Gesture, t: number): ArmPose {
  const k = Math.sin(Math.PI * t);
  if (kind === 'wave') return { yaw: Math.sin(t * Math.PI * 6) * 0.35 * k, r: 0.45, y: 1.45 + 0.75 * k };
  if (kind === 'dance') return { yaw: Math.sin(t * Math.PI * 4) * 0.6, r: 0.5, y: 1.5 + 0.6 * k };
  return { yaw: Math.sin(t * Math.PI * 2) * 0.9, r: 0.3 + 0.7 * k, y: 1.45 + 0.25 * k };
}
