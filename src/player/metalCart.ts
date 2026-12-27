import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/physicsWorld';
import { PLAYER_GROUPS } from '../physics/groups';
import { FACTORY, FACTORY_SITE, METALS, type Metal } from '../data/factory';
import type { GameState } from '../state/gameState';
import type { Input } from '../core/input';
import { LOCAL_PLAYER_ID, type CommandBus } from '../core/commands';
import { binFootprint, type Rect } from '../systems/layout';
import { cartCanLoad, cartKg } from '../systems/factory';
import { METAL_MATS } from '../entities/refineryPlants';
import { Sculpt, tint } from '../render/sculpt';
import { rng } from '../render/geometry';
import { fr } from '../i18n/fr';
import type { FpsController } from './fpsController';

/** Half sizes of its body (m); it rolls just above the ground, over the kerbs. */
const HALF = { x: 0.42, y: 0.36, z: 0.6 }, BODY_Y = 0.56;
/** In front of the player (m), grabbed from this far, let go beyond that. */
const AHEAD = 1.48, REACH = 2.5, LOST = 2.6;
/** How fast it follows the player's hands (1/s). */
const FOLLOW = 14;

const _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _v = new THREE.Vector3();

const distTo = (r: Rect, x: number, z: number) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));

/** The hand cart (GDD § 14): pushed from a metal bin to the refinery's intake. Its place and its load are in the state. */
export class MetalCart {
  readonly group = new THREE.Group();
  /** The player holds its bar. */
  held = false;
  private readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private readonly shape: RAPIER.Shape;
  private readonly wheels: THREE.Object3D[] = [];
  private readonly heaps: Record<Metal, THREE.Mesh>;
  private readonly was = { x: 0, z: 0 };

  constructor(
    scene: THREE.Scene, private readonly physics: PhysicsWorld, private readonly player: FpsController,
    private readonly state: GameState, private readonly commands: CommandBus, private readonly input: Input,
    /** It was taken or left: robots drive around it. */
    private readonly onMoved: () => void,
  ) {
    const R = physics.rapier;
    this.body = physics.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -40, 0));
    this.collider = physics.world.createCollider(R.ColliderDesc.cuboid(HALF.x, HALF.y, HALF.z).setFriction(0.3), this.body);
    this.body.setEnabled(false);
    this.shape = new R.Cuboid(HALF.x, HALF.y - 0.06, HALF.z);
    this.heaps = this.build();
    this.group.visible = false;
    scene.add(this.group);
    commands.register('takeCart', () => { if (state.factory.cart) { this.held = true; this.onMoved(); } });
    commands.register('dropCart', () => { if (!this.held) return; this.held = false; this.player.speedFactor = 1; this.onMoved(); });
  }

  /** Front is −Z, the bar is at the back, as the player looks along −Z at yaw 0. */
  private build(): Record<Metal, THREE.Mesh> {
    const s = new Sculpt(), tub = tint('white', 0xe0a52c, { rough: 0.5, metal: 0.2, wear: 0.4 }), dark = tint('iron', 0x33393f);
    const w = 0.76, l = 1.12, y0 = 0.38, y1 = 0.86;
    s.box(tub, w - 0.08, 0.05, l - 0.08, [0, y0, 0]);
    for (const e of [-1, 1]) {
      s.box(tub, 0.04, y1 - y0, l, [e * (w / 2 - 0.01), (y0 + y1) / 2, 0], [0, 0, -e * 5]);
      s.box(tub, w, y1 - y0, 0.04, [0, (y0 + y1) / 2, e * (l / 2 - 0.01)], [e * 5, 0, 0]);
      s.rod(dark, 0.022, l + 0.06, [e * (w / 2 + 0.02), y1, 0], [90, 0, 0], 8);
      s.rod(dark, 0.022, w + 0.06, [0, y1, e * (l / 2 + 0.02)], [0, 0, 90], 8);
      s.box(dark, 0.05, 0.06, l - 0.1, [e * 0.22, y0 - 0.06, 0]);
      // Push bar.
      s.bar(dark, [e * 0.3, 0.42, l / 2], [e * 0.3, 1.02, l / 2 + 0.24], 0.02, 8);
      s.rod(dark, 0.02, 0.2, [e * 0.22, 0.2, 0.36], [0, 0, 0], 8);
    }
    s.rod('rubber', 0.026, 0.66, [0, 1.03, l / 2 + 0.24], [0, 0, 90], 10);
    s.rod(dark, 0.02, w + 0.02, [0, 0.21, -0.26], [0, 0, 90], 8);
    s.box(tint('white', 0x2f7f86), 0.44, 0.2, 0.012, [0, 0.62, -l / 2 - 0.045], [-5, 0, 0]);
    this.group.add(s.mesh());
    for (const [x, z, r] of [[-0.42, -0.26, 0.21], [0.42, -0.26, 0.21], [-0.22, 0.36, 0.1], [0.22, 0.36, 0.1]]) {
      const q = new Sculpt();
      q.rod('rubber', r, 0.07, [0, 0, 0], [0, 0, 90], 18);
      q.rod('steelLight', r * 0.55, 0.08, [0, 0, 0], [0, 0, 90], 12);
      for (let i = 0; i < 3; i++) q.box('steelDark', 0.085, 0.03, r, [0, 0, 0], [i * 60, 0, 0]);
      const m = q.mesh();
      m.position.set(x, r, z);
      m.userData.r = r;
      this.group.add(m);
      this.wheels.push(m);
    }
    const r = rng(5);
    const heap = (k: number) => {
      const q = new Sculpt();
      for (let i = 0; i < 22; i++) q.box('white', 0.1 + r() * 0.2, 0.05 + r() * 0.06, 0.08 + r() * 0.14, [(r() - 0.5) * 0.56, -0.3 + (i / 22) * 0.4, (r() - 0.5) * 0.24], [r() * 60, r() * 180, r() * 60]);
      const m = q.mesh(METAL_MATS[METALS[k]]);
      m.position.set(0, 0.7, (k - 1) * 0.33);
      this.group.add(m);
      return m;
    };
    return Object.fromEntries(METALS.map((m, i) => [m, heap(i)])) as Record<Metal, THREE.Mesh>;
  }

  /** After a game was loaded or the workshop bought. */
  sync(): void {
    const c = this.state.factory.cart;
    this.held = this.held && !!c;
    this.group.visible = !!c;
    this.body.setEnabled(!!c);
    if (!c) return;
    this.body.setTranslation({ x: c.x, y: BODY_Y, z: c.z }, true);
    this.body.setRotation(_q.setFromAxisAngle(_up, c.yaw), true);
    this.was.x = c.x;
    this.was.z = c.z;
  }

  /** Nothing solid in the way there. */
  private free(x: number, z: number, yaw: number): boolean {
    const F = this.physics.rapier.QueryFilterFlags;
    return !this.physics.world.intersectionWithShape({ x, y: BODY_Y, z }, _q.setFromAxisAngle(_up, yaw), this.shape, F.ONLY_FIXED | F.EXCLUDE_SENSORS, PLAYER_GROUPS, this.collider, this.body);
  }

  /** Before the player moves: it stops first, and stops them. */
  fixedUpdate(dt: number): void {
    const c = this.state.factory.cart;
    if (!this.held || !c) return;
    this.player.speedFactor = FACTORY.cart.pace;
    const p = this.player.position, yaw = this.player.yaw, k = 1 - Math.exp(-FOLLOW * dt);
    const x = c.x + (p.x - Math.sin(yaw) * AHEAD - c.x) * k, z = c.z + (p.z - Math.cos(yaw) * AHEAD - c.z) * k;
    const turn = c.yaw + Math.atan2(Math.sin(yaw - c.yaw), Math.cos(yaw - c.yaw)) * k;
    // Blocked: it slides along what is there, as the player does.
    const to = this.free(x, z, turn) ? [x, z, turn] : this.free(x, z, c.yaw) ? [x, z, c.yaw] : this.free(x, c.z, c.yaw) ? [x, c.z, c.yaw] : this.free(c.x, z, c.yaw) ? [c.x, z, c.yaw]
      // Something was put down on it: it comes out.
      : this.free(c.x, c.z, c.yaw) ? null : [x, z, turn];
    if (to) {
      [c.x, c.z, c.yaw] = to;
      this.body.setNextKinematicTranslation({ x: c.x, y: BODY_Y, z: c.z });
      this.body.setNextKinematicRotation(_q.setFromAxisAngle(_up, c.yaw));
    }
    if (Math.hypot(p.x - c.x, p.z - c.z) > LOST) this.commands.dispatch({ type: 'dropCart', playerId: LOCAL_PLAYER_ID });
  }

  /** The metal bin within reach, one that has something for it first. */
  private nearBin(): string | null {
    const c = this.state.factory.cart!;
    const near = this.state.bins.filter((b) => b.accepts !== 'waste' && distTo(binFootprint(b.x, b.z, b.rot), c.x, c.z) <= FACTORY.cart.reachM)
      .sort((a, b) => cartCanLoad(this.state, b.id) - cartCanLoad(this.state, a.id));
    return near[0]?.id ?? null;
  }

  private nearIntake(): boolean {
    const c = this.state.factory.cart!, i = FACTORY_SITE.intake;
    return distTo({ x0: i.x - 1.5, x1: i.x + 1.5, z0: i.z - 0.8, z1: i.z + 0.8 }, c.x, c.z) <= FACTORY.cart.reachM;
  }

  /** Each frame: its keys. Returns the prompt, or null. `free`: the player's hands and E are free. */
  frameUpdate(free: boolean, eye: THREE.Vector3, look: THREE.Vector3): string | null {
    const c = this.state.factory.cart, t = fr.factory.cart, playerId = LOCAL_PLAYER_ID;
    if (!c) return null;
    const e = free && this.input.wasPressed('KeyE'), kg = cartKg(this.state), load = t.load(kg, FACTORY.cart.kg);
    if (!this.held) {
      const d = _v.set(c.x, 0.7, c.z).sub(eye).length();
      if (!free || d > REACH || _v.dot(look) / d < 0.86) return null;
      if (e) this.commands.dispatch({ type: 'takeCart', playerId });
      return t.take(load);
    }
    if (!free) return null;
    if (this.input.wasButtonPressed(2)) {
      this.commands.dispatch({ type: 'dropCart', playerId });
      return null;
    }
    if (kg >= 0.5 && this.nearIntake()) {
      if (e) this.commands.dispatch({ type: 'emptyCart', playerId });
      return t.empty(load);
    }
    const id = this.nearBin(), bin = this.state.bins.find((b) => b.id === id);
    if (bin) {
      const more = cartCanLoad(this.state, bin.id);
      if (more > 0) {
        if (e) this.commands.dispatch({ type: 'loadCart', playerId, binId: bin.id });
        return t.fill(more, fr.materialsLower[bin.accepts], load);
      }
    }
    return kg >= FACTORY.cart.kg - 1 ? t.full(load) : bin ? t.nothing(load) : t.push(load);
  }

  update(dt: number): void {
    const c = this.state.factory.cart;
    this.group.visible = !!c;
    if (!c) return;
    this.group.position.set(c.x, 0, c.z);
    this.group.rotation.y = c.yaw;
    // Wheels turn with the way made along its axis.
    const go = -(c.x - this.was.x) * Math.sin(c.yaw) - (c.z - this.was.z) * Math.cos(c.yaw);
    this.was.x = c.x;
    this.was.z = c.z;
    for (const w of this.wheels) w.rotation.x -= go / (w.userData.r as number);
    const k = 1 - Math.exp(-10 * dt);
    for (const m of METALS) {
      const h = this.heaps[m], full = Math.min(1, c.load[m] / (FACTORY.cart.kg * 0.5));
      h.visible = c.load[m] >= 0.5;
      h.position.y += (0.52 + 0.3 * full - h.position.y) * k;
    }
  }

  /** Where the hands hold the bar, for the arms (camera space). */
  grips(camera: THREE.Camera, right: THREE.Vector3, left: THREE.Vector3): boolean {
    if (!this.held) return false;
    this.group.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    right.set(0.27, 1.06, 0.8).applyMatrix4(this.group.matrixWorld);
    left.set(-0.27, 1.06, 0.8).applyMatrix4(this.group.matrixWorld);
    camera.worldToLocal(right);
    camera.worldToLocal(left);
    return true;
  }
}
