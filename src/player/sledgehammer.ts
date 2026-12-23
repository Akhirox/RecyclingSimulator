import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { Input } from '../core/input';
import type { FpsController } from './fpsController';
import type { Item, ItemManager } from '../entities/items';
import type { Breakage, BreakHit } from '../entities/breakage';
import type { GameState } from '../state/gameState';
import type { Debris } from '../render/debris';
import { DEBRIS, HAMMER, HAMMERS, HAMMER_TIERS, type HammerTier } from '../data/hammer';
import { PHYSICS } from '../data/physics';
import { AIM_GROUPS } from '../physics/groups';
import { hammerTier, knockSpeed, Swing, type Blow } from '../systems/hammer';
import { hammerModel } from './hammerModel';

/** Where the hammer is, in camera space (x right, y up, -z forward): its butt, the way the handle points, its twist. */
interface Pose {
  butt: THREE.Vector3;
  dir: THREE.Vector3;
  /** Lean of the swing's plane (rad): 0 = straight down. */
  roll: number;
  /** Place of the right hand along the handle, from the butt (m). */
  slide: number;
}

const pose = (butt: [number, number, number], dir: [number, number, number], roll: number, slide: number): Pose =>
  ({ butt: new THREE.Vector3(...butt), dir: new THREE.Vector3(...dir).normalize(), roll, slide });

/** Carried across the view, raised over the shoulder, raised overhead, put away. */
const REST = pose([0.06, -0.46, -0.44], [0.5, 0.66, -0.56], -0.35, 0.4);
/** Carried upright, close to the chest: against a wall. */
const TIGHT = pose([0.1, -0.4, -0.26], [0.42, 0.9, 0.02], -0.35, 0.4);
const BACK = pose([0.2, -0.24, -0.5], [0.62, 0.72, 0.2], -0.45, 0.46);
const OVER = pose([0.31, -0.13, -0.6], [0.1, 0.8, -0.42], -0.12, 0.34);
const AWAY = pose([0.2, -1.15, -0.4], [0.5, 0.66, -0.56], -0.35, 0.4);

/** What a blow met. */
export interface Struck {
  kind: 'item' | 'ground' | 'solid' | 'air';
  item: Item | null;
  point: THREE.Vector3;
  blow: Blow;
  /** The composites it damaged, the one aimed at first. */
  breaks: BreakHit[];
}

interface Aim { kind: Struck['kind']; item: Item | null; point: THREE.Vector3; normal: THREE.Vector3 }

export interface HammerDeps {
  physics: PhysicsWorld;
  player: FpsController;
  input: Input;
  items: ItemManager;
  breakage: Breakage;
  debris: Debris;
  state: GameState;
  /** The hammer starts down (0..1: how hard). */
  onSwing: (k: number) => void;
  onStruck: (s: Struck) => void;
  /** An ordinary item was sent flying. */
  onKnock: (item: Item) => void;
}

const _dir = new THREE.Vector3(), _eye = new THREE.Vector3(), _p = new THREE.Vector3(), _v = new THREE.Vector3();
const _x = new THREE.Vector3(), _f = new THREE.Vector3(), _hit = new THREE.Vector3(), _m = new THREE.Matrix4();
const easeInOut = (t: number) => t * t * (3 - 2 * t);
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/**
 * The player's sledgehammer (GDD § 5.6, § 9), drawn in camera space like the hands. Purely an animation until the
 * impact: what is under the crosshair at that moment, in reach and in sight, takes the blow. Nothing is remembered from
 * one frame to the next, so an item taken away during the swing is simply not there any more.
 */
export class Sledgehammer {
  readonly swing = new Swing();
  private readonly root = new THREE.Group();
  private readonly models: Record<HammerTier, THREE.Group>;
  private on = false;
  private drawn = 0;
  private aim: Aim = { kind: 'air', item: null, point: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0) };
  private readonly now: Pose = clonePose(AWAY);
  /** Pose at the start of the current phase, and where the head lands. */
  private readonly from: Pose = clonePose(AWAY);
  private readonly land: Pose = clonePose(REST);
  private readonly rest: Pose = clonePose(REST);
  private phase = this.swing.phase;
  private kick = 0;
  private kickRoll = 0;
  private bob = 0;
  private shake = 0;
  /** Blows landed on composites since the game was opened. */
  private landed = 0;

  constructor(private readonly d: HammerDeps, camera: THREE.Camera) {
    this.models = Object.fromEntries(HAMMER_TIERS.map((t) => [t, hammerModel(t)])) as Record<HammerTier, THREE.Group>;
    // In a group of its own: the renderer shows and hides the camera's children around the title screen.
    const holder = new THREE.Group();
    holder.add(this.root);
    this.root.add(...Object.values(this.models));
    this.root.visible = false;
    camera.add(holder);
  }

  get active(): boolean {
    return this.on;
  }

  /** The item a blow would land on right now. */
  get target(): Item | null {
    const it = this.on ? this.aim.item : null;
    return it && this.d.items.get(it.id) === it ? it : null;
  }

  /** The first blows: the keys are shown. */
  get learning(): boolean {
    return this.landed < HAMMER.learnBlows;
  }

  get tier(): HammerTier {
    return this.swing.tier;
  }

  toggle(): void {
    this.on = !this.on;
    this.swing.reset();
    this.phase = 'idle';
    this.drawn = 0;
    this.d.player.speedFactor = this.on ? HAMMER.speedFactor : 1;
    this.root.visible = this.on;
    this.aim.item = null;
    copyPose(this.now, AWAY);
    copyPose(this.from, AWAY);
  }

  /**
   * Per frame, once the camera is placed and before the hands. `driving`: the player has the controls; otherwise the
   * hammer stays where it is and comes down only if the blow had started.
   */
  frameUpdate(camera: THREE.Camera, dt: number, driving: boolean): void {
    this.swing.tier = hammerTier(this.d.state);
    for (const t of HAMMER_TIERS) this.models[t].visible = t === this.swing.tier;
    if (this.on) {
      this.aim = this.look(camera);
      const step = Math.min(dt, 0.1);
      this.drawn = Math.min(1, this.drawn + step / HAMMER.drawS);
      if (this.drawn >= 1) {
        const inp = this.d.input;
        const ev = this.swing.update(step, driving && inp.isButtonDown(0), driving && inp.isButtonDown(2));
        if (ev === 'swing') this.d.onSwing(0.4 + 0.6 * this.swing.blow.charge);
        if (ev === 'impact') this.impact();
      }
      this.animate(camera, step);
    }
    this.kickCamera(camera, dt);
  }

  /** What is under the crosshair within reach; else an item just beside it. Walls stop both. */
  private look(camera: THREE.Camera): Aim {
    const R = this.d.physics.rapier, world = this.d.physics.world, me = this.d.player.playerCollider;
    camera.getWorldDirection(_dir);
    _eye.copy(camera.position);
    const aim: Aim = { kind: 'air', item: null, point: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0) };
    const hit = world.castRayAndGetNormal(new R.Ray(_eye, _dir), HAMMER.reach, true, undefined, AIM_GROUPS, me);
    if (hit) {
      aim.item = this.d.items.fromCollider(hit.collider?.handle) ?? null;
      aim.normal.set(hit.normal.x, hit.normal.y, hit.normal.z);
      aim.point.copy(_eye).addScaledVector(_dir, hit.timeOfImpact);
      aim.kind = aim.item ? 'item' : aim.normal.y > 0.7 && aim.point.y < 0.15 ? 'ground' : 'solid';
      if (aim.item) return aim;
    }
    const ball = world.castShape(_eye, { x: 0, y: 0, z: 0, w: 1 }, _dir, new R.Ball(HAMMER.assistM), 0, (hit?.timeOfImpact ?? HAMMER.reach), true, undefined, AIM_GROUPS, me);
    const near = ball && this.d.items.fromCollider(ball.collider?.handle);
    if (near) {
      aim.item = near;
      aim.kind = 'item';
      aim.point.copy(_eye).addScaledVector(_dir, ball.time_of_impact + HAMMER.assistM * 0.7);
      aim.normal.copy(_dir).negate();
    }
    return aim;
  }

  private impact(): void {
    const { items, debris, player } = this.d, H = HAMMER;
    const blow = this.swing.blow, def = HAMMERS[this.swing.tier], aim = this.aim;
    const item = aim.item && items.get(aim.item.id) === aim.item ? aim.item : null;
    const s: Struck = { kind: item ? 'item' : aim.kind === 'item' ? 'air' : aim.kind, item, point: aim.point.clone(), blow, breaks: [] };
    if (s.kind !== 'air') {
      player.lookDirection(_dir);
      const push = new THREE.Vector3(_dir.x, 0, _dir.z).normalize();
      if (item) this.hit(item, blow, blow.power, push, s);
      if (def.areaM > 0) this.shockWave(item, s, def.areaM, def.areaShare);
      if (!item?.def.composite) debris.spark(s.point, aim.normal, DEBRIS.hitSparks + (blow.heavy ? 6 : 0), Math.min(1, _eye.distanceTo(s.point) / 1.6));
      const burst = s.breaks.some((b) => b.effect === 'broken');
      this.swing.land(burst ? H.burstStopS : blow.heavy ? H.heavyStopS : H.stopS);
      this.shake = 1;
      if (s.breaks.length > 0) this.landed++;
    }
    this.kick = (s.kind === 'air' ? 0.35 : 1) * H.kickDeg * (1 + H.kickHeavy * blow.charge);
    this.kickRoll = (Math.random() - 0.5) * this.kick * 0.5;
    this.d.onStruck(s);
  }

  /** The blow on one item: damage and chips for a composite, a push for the rest. */
  private hit(item: Item, blow: Blow, power: number, push: THREE.Vector3, s: Struck): void {
    const at = item === s.item ? s.point : _p.copy(item.body.translation());
    if (item.def.composite) {
      const geo = (item.object.children[0] as THREE.Mesh).geometry;
      const done = this.d.breakage.strike(item, power, blow.perfect && item === s.item, push);
      if (done) {
        s.breaks.push(done);
        const broken = done.effect === 'broken';
        this.d.debris.burst(broken ? _v.copy(done.position) : at, broken ? DEBRIS.burst : DEBRIS.crack, geo, _dir.set(0, 0.5, 0).sub(push), broken ? 0.3 : 0.08);
        if (broken) return;
      }
      this.shove(item, HAMMER.holdSpeed, push, 1);
      return;
    }
    this.shove(item, knockSpeed(item.def.massKg, blow) * (item === s.item ? 1 : HAMMER.shakeShare), push, HAMMER.knockSpin);
    if (item === s.item) this.d.onKnock(item);
  }

  /** Speed added to an item, never beyond the limit of loose items. */
  private shove(item: Item, speed: number, push: THREE.Vector3, spin: number): void {
    const b = item.body, v = b.linvel(), w = b.angvel(), r = () => (Math.random() - 0.5) * 2 * spin;
    _v.set(v.x + push.x * speed, v.y + speed * HAMMER.knockUp, v.z + push.z * speed).clampLength(0, PHYSICS.maxItemSpeed);
    // Thin walls: a fast light item needs continuous detection.
    if (speed > 4) b.enableCcd(true);
    b.setLinvel({ x: _v.x, y: _v.y, z: _v.z }, true);
    b.setAngvel({ x: w.x + r(), y: w.y + r(), z: w.z + r() }, true);
  }

  /** The hydraulic hammer shakes what is around the hit, unless a wall stands in between. */
  private shockWave(first: Item | null, s: Struck, radius: number, share: number): void {
    const near: Item[] = [];
    // The pieces of what just burst are left alone: they were not there when the hammer landed.
    for (const it of this.d.items.all()) {
      if (it === first || s.breaks.some((b) => b.pieces.includes(it))) continue;
      const t = it.body.translation();
      if (Math.hypot(t.x - s.point.x, t.y - s.point.y, t.z - s.point.z) > radius) continue;
      if (!this.d.items.wallBetween(_p.copy(s.point).addScaledVector(this.aim.normal, 0.05), t)) near.push(it);
    }
    for (const it of near) {
      const t = it.body.translation(), out = new THREE.Vector3(t.x - s.point.x, 0, t.z - s.point.z);
      if (out.lengthSq() < 1e-4) out.set(1, 0, 0);
      this.hit(it, s.blow, s.blow.power * share, out.normalize(), s);
    }
  }

  // --- Animation ---------------------------------------------------------------------------------------------

  private animate(camera: THREE.Camera, dt: number): void {
    const sw = this.swing, n = this.now;
    if (sw.phase !== this.phase) {
      copyPose(this.from, n);
      this.phase = sw.phase;
    }
    const v = this.d.player.currentVelocity, speed = Math.hypot(v.x, v.z);
    this.bob += speed * dt * 5;
    if (sw.phase === 'windup' || sw.phase === 'charge' || sw.phase === 'strike') this.aimLanding(camera);
    const wall = this.aim.kind === 'air' ? 9 : camera.position.distanceTo(this.aim.point), tight = 1 - THREE.MathUtils.smoothstep(wall, 0.6, 1.1);
    const rest = this.rest;
    mix(rest, REST, TIGHT, tight, tight);
    switch (sw.phase) {
      case 'idle':
        if (this.drawn < 1) mix(n, AWAY, rest, easeOut(this.drawn), easeOut(this.drawn));
        else mix(n, n, rest, Math.min(1, dt * 12), Math.min(1, dt * 12));
        break;
      case 'windup': mix(n, this.from, BACK, easeInOut(sw.k), easeInOut(sw.k)); break;
      case 'charge': {
        const k = easeOut(Math.min(1, sw.k));
        mix(n, this.from, OVER, k, k);
        // Held at the top: it leans back, and trembles more and more.
        const c = sw.charge ?? 0, q = c * c * 0.004;
        n.dir.z += 0.3 * c * k;
        n.dir.normalize();
        n.butt.y += 0.05 * c * k + Math.sin(sw.t * 47) * q;
        n.butt.x += Math.sin(sw.t * 61) * q;
        break;
      }
      // The hands pull first, the head whips after them.
      case 'strike': mix(n, this.from, this.land, 1 - (1 - sw.k) ** 1.6, sw.k ** 2); break;
      case 'stop':
        copyPose(n, this.land);
        n.butt.y += (Math.random() - 0.5) * 0.012 * (1 - sw.k);
        break;
      case 'recover': {
        // It bounces off, then comes back to the shoulder.
        const k = easeInOut(sw.k), up = Math.sin(Math.min(1, sw.k * 2.2) * Math.PI) * 0.1;
        mix(n, this.from, rest, k, k);
        n.butt.y += up * 0.5;
        n.dir.y += up;
        n.dir.normalize();
        break;
      }
    }
    // Walking bob, and out of the wall when standing against one.
    const amp = Math.min(1, speed / 4) * (sw.busy ? 0.3 : 1);
    this.shake *= Math.exp(-22 * dt);
    _p.copy(n.butt);
    _p.x += Math.cos(this.bob) * 0.007 * amp;
    _p.y += Math.abs(Math.sin(this.bob)) * -0.012 * amp + Math.sin(this.shake * 40) * 0.006 * this.shake;
    this.root.position.copy(_p);
    // Local axes: +Y up the handle, +Z the striking face.
    _x.set(Math.cos(n.roll), Math.sin(n.roll), 0);
    _f.crossVectors(n.dir, _x).normalize();
    _x.crossVectors(n.dir, _f);
    _m.makeBasis(_x, n.dir, _f);
    this.root.quaternion.setFromRotationMatrix(_m);
  }

  /** The pose at the impact: the head's face on the aimed point, the hands wherever that takes them. */
  private aimLanding(camera: THREE.Camera): void {
    const L = HAMMER.length, a = this.aim, l = this.land;
    camera.updateMatrixWorld();
    if (a.kind === 'air') _hit.set(0, -0.35, -1.75);
    else _hit.copy(camera.worldToLocal(_p.copy(a.point)));
    // Drawn a little closer than it is, on the same line of sight: the arms stay a believable length.
    const d = _hit.length(), near = Math.min(d, 0.95 + Math.max(0, d - 0.95) * 0.5);
    _hit.multiplyScalar(near / d);
    // The head's center stays short of the surface.
    _hit.z += 0.05;
    _hit.y += 0.11;
    // Far: the arms stretch towards it. Close: the handle comes from below, the hands under the view.
    const far = THREE.MathUtils.smoothstep(-_hit.z, 0.7, 1.5);
    l.dir.set(-0.2, THREE.MathUtils.lerp(0.9, 0.42, far), THREE.MathUtils.lerp(-0.25, -0.86, far)).normalize();
    l.butt.copy(_hit).addScaledVector(l.dir, -L);
    l.roll = this.swing.heavy ? -0.1 : -0.3;
    l.slide = 0.24;
  }

  private kickCamera(camera: THREE.Camera, dt: number): void {
    if (this.kick < 0.01) return;
    const rad = Math.PI / 180;
    camera.rotation.x -= this.kick * rad;
    camera.rotation.z += this.kickRoll * rad;
    const k = Math.exp(-HAMMER.kickRate * dt);
    this.kick *= k;
    this.kickRoll *= k;
  }

  /** Both hands on the handle, in camera space. False when it is away. */
  grips(right: THREE.Vector3, left: THREE.Vector3): boolean {
    if (!this.on) return false;
    left.copy(this.root.position).addScaledVector(this.now.dir, 0.07);
    right.copy(this.root.position).addScaledVector(this.now.dir, this.now.slide);
    return true;
  }
}

function clonePose(p: Pose): Pose {
  return { butt: p.butt.clone(), dir: p.dir.clone(), roll: p.roll, slide: p.slide };
}
function copyPose(to: Pose, p: Pose): void {
  to.butt.copy(p.butt);
  to.dir.copy(p.dir);
  to.roll = p.roll;
  to.slide = p.slide;
}
/** `kb`: progress of the hands, `kd`: of the head. */
function mix(out: Pose, a: Pose, b: Pose, kb: number, kd: number): void {
  out.butt.lerpVectors(a.butt, b.butt, kb);
  out.dir.lerpVectors(a.dir, b.dir, kd).normalize();
  out.roll = THREE.MathUtils.lerp(a.roll, b.roll, kd);
  out.slide = THREE.MathUtils.lerp(a.slide, b.slide, kb);
}
