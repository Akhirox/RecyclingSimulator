import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { AtmosphereSample } from '../render/atmosphere';
import type { DecorPlaced, GameState } from '../state/gameState';
import { DECOR_ITEMS, type DecorKind } from '../data/decor';
import { decorAngle } from '../systems/decor';
import { addBushes, addFlowers, addTrees, type PlantSpot } from '../render/vegetation';
import { blueprint, buildDecorModel, glowUniforms, type Plant } from './decorModels';
import { renderPicture } from '../render/pictures';
import { DecorScreen } from './decorScreen';
import { YardLights } from './yardLights';
import { ATMOSPHERE } from '../data/look';

type Solid = [x: number, y: number, z: number, w: number, h: number, d: number];
/** Solid parts, when they are not the whole footprint. */
const SOLIDS: Partial<Record<DecorKind, Solid[]>> = {
  picnicTable: [[0, 0.37, 0, 1.85, 0.78, 1.7], [0, 1.4, 0, 0.1, 1.4, 0.1]],
  bench: [[0, 0.24, 0, 1.75, 0.48, 0.6], [0, 0.7, -0.25, 1.75, 0.5, 0.12]],
  garland: [[-2.25, 1.4, 0, 0.42, 2.8, 0.42], [2.25, 1.4, 0, 0.42, 2.8, 0.42]],
  flag: [[0, 1.5, 0, 0.35, 3, 0.35]], lampPost: [[0, 1.4, 0, 0.36, 2.8, 0.36]], clock: [[0, 1.4, 0, 0.4, 2.8, 0.4]],
  birdHouse: [[0, 1, 0, 0.3, 2, 0.3]], pottedTree: [[0, 0.27, 0, 0.66, 0.54, 0.66], [0, 1, 0, 0.2, 1.4, 0.2]],
  tubeMan: [[0, 0.24, 0, 0.8, 0.48, 0.8]], fountain: [[0, 0.24, 0, 2.6, 0.48, 2.6], [0, 1.1, 0, 0.8, 1.8, 0.8]],
  neon: [[0, 1.85, 0, 2.25, 1.56, 0.12], [-0.95, 0.55, 0, 0.12, 1.1, 0.4], [0.95, 0.55, 0, 0.12, 1.1, 0.4]],
};

interface View { d: DecorPlaced; group: THREE.Group; body: ReturnType<PhysicsWorld['world']['createRigidBody']>; parts: Map<string, THREE.Object3D>; seed: number }

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1), _y = new THREE.Vector3(0, 1, 0);

/** Leaves of a list of plants, in the frame of `at`: one instanced mesh per type. */
function plantInto(root: THREE.Object3D, plants: { p: Plant; at: THREE.Matrix4 }[]): void {
  const spots = (type: Plant['type']): PlantSpot[] => plants.filter((x) => x.p.type === type).map(({ p, at }) => {
    _p.set(p.x, p.y ?? 0, p.z).applyMatrix4(at);
    return { x: _p.x, y: _p.y, z: _p.z, scale: p.scale, color: p.color };
  });
  addBushes(root, spots('bush'), 31);
  addTrees(root, 'broadleaf', spots('tree'), 37, true, 1);
  addFlowers(root, spots('flower'), 41);
}

/** The decorations standing in the yard (GDD § 8.9): models, solids, lights, and what moves in them. */
export class DecorField {
  /** What the AO pass must skip: leaves, halos, water, steam. */
  readonly aoHidden = [new THREE.Group(), new THREE.Group()];
  private readonly views = new Map<string, View>();
  private readonly byCollider = new Map<number, string>();
  private readonly root = new THREE.Group();
  private readonly pictures = new Map<string, string>();
  private lights: YardLights | null = null;
  private readonly glow = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false });
  private time = 0;
  readonly screen = new DecorScreen();

  constructor(scene: THREE.Scene, private readonly physics: PhysicsWorld) {
    scene.add(this.root, ...this.aoHidden);
  }

  fromCollider(handle: number): string | null {
    return this.byCollider.get(handle) ?? null;
  }
  groupOf(id: string): THREE.Object3D | null {
    return this.views.get(id)?.group ?? null;
  }
  /** Hides one while it is being moved. */
  setHidden(id: string, hidden: boolean): void {
    const v = this.views.get(id);
    if (v) v.group.visible = !hidden;
  }

  /** Shows what the state says. */
  sync(state: GameState): void {
    let changed = false;
    const want = new Map(state.decor.placed.map((d) => [d.id, d]));
    for (const [id, v] of [...this.views]) {
      const d = want.get(id);
      if (d && d.kind === v.d.kind && d.x === v.d.x && d.z === v.d.z && d.rot === v.d.rot && d.on === v.d.on) continue;
      this.remove(id, v);
      changed = true;
    }
    for (const d of state.decor.placed) if (!this.views.has(d.id)) { this.views.set(d.id, this.build(d)); changed = true; }
    if (changed) this.refreshShared();
  }

  private remove(id: string, v: View): void {
    this.root.remove(v.group);
    for (const o of v.parts.values()) o.removeFromParent();
    for (let i = 0; i < v.body.numColliders(); i++) this.byCollider.delete(v.body.collider(i).handle);
    this.physics.world.removeRigidBody(v.body);
    this.views.delete(id);
  }

  private build(d: DecorPlaced): View {
    const group = buildDecorModel(d.kind), def = DECOR_ITEMS[d.kind], a = decorAngle(d.rot);
    group.position.set(d.x, 0, d.z);
    group.rotation.y = a;
    this.root.add(group);
    group.updateMatrixWorld(true);
    const parts = new Map<string, THREE.Object3D>();
    for (const o of [...group.children]) {
      parts.set(o.name, o);
      // Water is see-through: apart, where the AO pass does not look.
      if (o.name === 'fall' || o.name === 'water' || o.name === 'bees') this.aoHidden[1].attach(o);
      else if (o.name === 'body') { o.updateMatrix(); o.matrixAutoUpdate = false; }
    }
    // The falls share a name: take them all along when this one goes.
    const falls = this.aoHidden[1].children.filter((o) => o.name === 'fall' && ![...this.views.values()].some((v) => [...v.parts.values()].includes(o)));
    falls.forEach((o, i) => parts.set(`fall${i}`, o));
    if (d.kind === 'coffee') for (let i = 0; i < 3; i++) {
      const s = new THREE.Mesh(STEAM, this.glow);
      s.name = `steam${i}`;
      group.localToWorld(s.position.set(0.3, 1.05, 0.3));
      s.userData.y = s.position.y;
      this.aoHidden[1].add(s);
      parts.set(s.name, s);
    }
    const screen = parts.get('screen') as THREE.Mesh | undefined;
    if (d.kind === 'arcade' && screen) screen.material = this.screen.material;
    if (d.kind === 'neon' && !d.on) for (const n of ['arrows', 'word']) (parts.get(n) as THREE.Mesh).material = NEON_OFF;
    const R = this.physics.rapier;
    const body = this.physics.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(d.x, 0, d.z).setRotation({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) }));
    for (const [x, y, z, w, h, dp] of SOLIDS[d.kind] ?? [[0, def.h / 2, 0, def.w * 0.92, def.h, def.d * 0.92] as Solid]) {
      const c = this.physics.world.createCollider(R.ColliderDesc.cuboid(w / 2, h / 2, dp / 2).setTranslation(x, y, z).setFriction(0.7), body);
      this.byCollider.set(c.handle, d.id);
    }
    return { d: { ...d }, group, body, parts, seed: (d.x * 7.3 + d.z * 3.1) % 6.28 };
  }

  /** Leaves and lights of all the decorations together, rebuilt when one comes, goes or moves. */
  private refreshShared(): void {
    const plants: { p: Plant; at: THREE.Matrix4 }[] = [];
    for (const o of this.lights?.objects ?? []) { (o as THREE.Mesh).geometry.dispose(); ((o as THREE.Mesh).material as THREE.Material).dispose(); o.removeFromParent(); }
    const lights = new YardLights();
    let n = 0;
    for (const v of this.views.values()) {
      const b = blueprint(v.d.kind), at = v.group.matrixWorld;
      for (const p of b.plants) plants.push({ p, at });
      if (!v.d.on) continue;
      for (const h of b.halos) { _p.set(...h.at).applyMatrix4(at); lights.halo(_p.x, _p.y, _p.z, h.r); n++; }
      for (const q of b.pools) { _p.set(q.x, 0, q.z).applyMatrix4(at); lights.pool(_p.x, _p.z, q.r); n++; }
    }
    const [leaves, fx] = this.aoHidden;
    for (const o of [...leaves.children] as THREE.InstancedMesh[]) { o.geometry.dispose(); o.dispose(); o.removeFromParent(); }
    plantInto(leaves, plants);
    this.lights = n ? lights : null;
    if (n) lights.build(fx);
  }

  update(dt: number, a: AtmosphereSample, state: GameState): void {
    this.time += dt;
    const t = this.time;
    glowUniforms.lamp.value = 0.12 + a.lamps * 1.2;
    glowUniforms.neon.value = 0.5 + a.lamps * 0.7 + 0.05 * Math.sin(t * 23);
    this.lights?.update(a);
    this.screen.update(dt);
    const min = state.clockMin;
    for (const v of this.views.values()) {
      const p = (n: string) => v.parts.get(n);
      switch (v.d.kind) {
        case 'pinwheel': p('rotor')!.rotation.z -= dt * (1.6 + 0.8 * Math.sin(t * 0.3 + v.seed) + a.rain * 2); break;
        case 'dragonfly': for (const k of [-1, 1]) p(`wing${k}`)!.rotation.z = k * (0.12 + 0.2 * Math.sin(t * 2.4 + v.seed) + 0.05 * Math.sin(t * 9)); break;
        case 'clock':
          for (const k of [1, -1]) {
            p(`hour${k}`)!.rotation.z = -(min / 720) * Math.PI * 2;
            p(`minute${k}`)!.rotation.z = -((min % 60) / 60) * Math.PI * 2;
          }
          ((p('face') as THREE.Mesh).material as THREE.MeshStandardMaterial).emissiveIntensity = a.lamps * ATMOSPHERE.lamp.emissive * 0.25;
          break;
        case 'tubeMan': { const o = p('dancer')!; o.scale.y += ((v.d.on ? 1 : 0.06) - o.scale.y) * Math.min(1, dt * 3); break; }
        case 'beehive': { const o = p('bees')!; o.rotation.y = v.group.rotation.y + t * 1.7; o.position.y = 0.75 + 0.12 * Math.sin(t * 2.1); o.visible = a.rain < 0.3 && a.lamps < 0.6; break; }
        case 'birdHouse': {
          // On its perch, looking around; now and then it goes in for a while.
          const o = p('bird')!, c = (t * 0.09 + v.seed) % 1, k = Math.min(1, Math.max(0, (c - 0.68) * 25) * Math.max(0, (0.98 - c) * 25));
          o.position.set(0, 1.65 + 0.09 * k + Math.abs(Math.sin(t * 6)) * 0.015 * (Math.sin(t * 0.9) > 0.5 ? 1 : 0), 0.21 - 0.16 * k);
          o.scale.setScalar(1 - 0.75 * k);
          o.rotation.y = Math.round(Math.sin(t * 0.7 + v.seed) * 2) * 0.5;
          break;
        }
        case 'catBasket': {
          const awake = Math.max(0, (v.group.userData.awake as number | undefined ?? 0) - dt);
          v.group.userData.awake = awake;
          p('cat')!.scale.set(1, 1 + 0.035 * Math.sin(t * 1.7 + v.seed), 1);
          const head = p('head')!, up = head.userData.up = (head.userData.up ?? 0) + ((awake > 0 ? 1 : 0) - (head.userData.up ?? 0)) * Math.min(1, dt * 5);
          for (const n of ['head', 'eyesOpen', 'eyesShut']) { const o = p(n)!; o.position.set(-0.12, 0.27 + 0.1 * up, 0.1 + 0.03 * up); o.rotation.set(0.18 * (1 - up), up * 0.35 * Math.sin(t * 1.3), (1 - up) * 0.25); }
          p('eyesOpen')!.visible = up > 0.5;
          p('eyesShut')!.visible = up <= 0.5;
          p('tail')!.rotation.y = 0.18 * Math.sin(t * (awake > 0 ? 3 : 0.8));
          break;
        }
        case 'coffee':
          for (let i = 0; i < 3; i++) {
            const o = p(`steam${i}`)!, k = (t * 0.35 + i / 3) % 1;
            o.position.y = (o.userData.y as number) + k * 0.35;
            o.scale.setScalar(0.4 + k * 1.1);
            o.visible = k < 0.8;
          }
          break;
        default:
      }
    }
  }

  /** The cat opens an eye. */
  wake(id: string): void {
    const v = this.views.get(id);
    if (v) v.group.userData.awake = 6;
  }

  /** Picture of a decoration for the shop, rendered once. */
  picture(kind: DecorKind): string {
    let url = this.pictures.get(kind);
    if (!url) {
      const o = buildDecorModel(kind);
      plantInto(o, blueprint(kind).plants.map((p) => ({ p, at: _m.compose(_p.set(0, 0, 0), _q.setFromAxisAngle(_y, 0), _one).clone() })));
      o.getObjectByName('eyesOpen')?.removeFromParent();
      this.pictures.set(kind, (url = renderPicture(o, 240, 160, 2.15)));
    }
    return url;
  }
}

const STEAM = new THREE.IcosahedronGeometry(0.03, 1);
const NEON_OFF = new THREE.MeshStandardMaterial({ color: 0x5a6670, roughness: 0.2 });
