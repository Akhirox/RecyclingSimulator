import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { GameState, BinState } from '../state/gameState';
import { WORLD } from '../data/world';
import { MATERIAL_IDS, type MaterialId } from '../data/materials';
import { BIN_FINISH } from '../data/decor';
import { binLabelMaterial, binSculpt, heapMesh } from './binModels';
import { BARRIER_GROUPS } from '../physics/groups';
import { YardGround, landfillHole, type Hole } from './ground';

export interface BinView {
  id: string;
  /** Root of the bin: position = center on the ground, rotation.y = rot × 90°. Displays and piles are children. */
  group: THREE.Group;
  body: RAPIER.RigidBody;
  /** Surface of the heap inside, once there is something in the bin. */
  heap?: { material: MaterialId; mesh: THREE.Mesh };
}

/**
 * The movable sorting bins (GDD § 3.4): one fixed rigid body per bin (floor, 4 walls, back panel),
 * moved as a whole when the player places it elsewhere.
 */
export class BinField {
  readonly views: BinView[] = [];
  private readonly byCollider = new Map<number, string>();
  /** The yard's ground, with a pit under each bin. */
  private readonly ground: YardGround;
  private batching = false;
  private readonly models = new Map<MaterialId, THREE.Object3D>();

  constructor(private readonly scene: THREE.Scene, private readonly physics: PhysicsWorld, private readonly state: GameState) {
    this.ground = new YardGround(scene, physics);
    for (const b of state.bins) this.views.push(this.build(scene, b));
    this.rebuildGround();
  }

  /** Cuts the ground under every bin (and the landfill). */
  private rebuildGround(): void {
    if (this.batching) return;
    const b = WORLD.bins;
    const holes: Hole[] = [landfillHole()];
    for (const v of this.views) {
      const odd = Math.round(v.group.rotation.y / (Math.PI / 2)) % 2 !== 0;
      const hx = (odd ? b.width : b.length) / 2, hz = (odd ? b.length : b.width) / 2;
      const p = v.group.position;
      holes.push({ x0: p.x - hx, z0: p.z - hz, x1: p.x + hx, z1: p.z + hz });
    }
    this.ground.build(holes);
  }

  /** Bins squashing after a deposit: time since the hit (s). */
  private readonly bounce = new Map<string, number>();

  /** Something landed in this bin: a short squash. */
  pulse(id: string): void {
    this.bounce.set(id, 0);
  }

  frameUpdate(dt: number): void {
    for (const v of this.views) this.updateHeap(v, dt);
    for (const [id, t0] of this.bounce) {
      const t = t0 + dt;
      const v = this.views.find((x) => x.id === id);
      if (!v || t > 0.45) {
        v?.group.scale.set(1, 1, 1);
        this.bounce.delete(id);
        continue;
      }
      this.bounce.set(id, t);
      const e = Math.sin(t * 28) * Math.exp(-t * 9);
      v.group.scale.set(1 + 0.025 * e, 1 - 0.045 * e, 1 + 0.025 * e);
    }
  }

  /** Real-looking scrap on top of the bin's contents, rising with its fill; shows the material it holds most of. */
  private updateHeap(v: BinView, dt: number): void {
    const s = this.state.bins.find((b) => b.id === v.id);
    if (!s) return;
    let total = 0, main: MaterialId = s.accepts;
    for (const m of MATERIAL_IDS) {
      total += s.contents[m];
      if (s.contents[m] > s.contents[main]) main = m;
    }
    const b = WORLD.bins, t = b.wallThickness;
    if (v.heap && (total <= 0 || v.heap.material !== main)) {
      v.group.remove(v.heap.mesh);
      v.heap = undefined;
    }
    if (total <= 0) return;
    const fill = Math.min(total / s.capacityKg, 1);
    const floor = b.rimHeight - b.height + t;
    const y = floor + fill * (b.height - t - 0.05);
    if (!v.heap) {
      const mesh = heapMesh(main, b.length - 2 * t - 0.02, b.width - 2 * t - 0.02);
      mesh.position.y = floor;
      v.group.add(mesh);
      v.heap = { material: main, mesh };
    }
    const mesh = v.heap.mesh;
    mesh.position.y += (y - mesh.position.y) * Math.min(1, dt * 6);
    // The first items make a small heap in the middle, which then spreads to the walls.
    const spread = Math.min(1, 0.4 + fill * 4);
    mesh.scale.set(spread, Math.min(1, 0.4 + fill * 3), spread);
  }

  get(id: string): BinView {
    return this.views.find((v) => v.id === id)!;
  }

  fromCollider(handle: number): string | null {
    return this.byCollider.get(handle) ?? null;
  }

  /** Moves the visual only (preview while placing). */
  previewPose(id: string, x: number, z: number, rot: number): void {
    const g = this.get(id).group;
    const moved = g.position.x !== x || g.position.z !== z || g.rotation.y !== (rot * Math.PI) / 2;
    g.position.set(x, 0, z);
    g.rotation.y = (rot * Math.PI) / 2;
    // The pit follows the bin (also while previewing a new spot).
    if (moved) this.rebuildGround();
  }

  /** Moves the visual and the colliders. */
  setPose(id: string, x: number, z: number, rot: number): void {
    this.previewPose(id, x, z, rot);
    const v = this.get(id);
    const q = v.group.quaternion;
    v.body.setTranslation({ x, y: 0, z }, true);
    v.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
  }

  setCollidersEnabled(id: string, on: boolean): void {
    const body = this.get(id).body;
    for (let i = 0; i < body.numColliders(); i++) body.collider(i).setEnabled(on);
  }

  /** After a new game, a load or a purchase: one view per bin of the state, where the state says. */
  syncFromState(state: GameState): void {
    for (const v of [...this.views]) {
      if (state.bins.some((b) => b.id === v.id)) continue;
      this.scene.remove(v.group);
      for (let i = 0; i < v.body.numColliders(); i++) this.byCollider.delete(v.body.collider(i).handle);
      this.physics.world.removeRigidBody(v.body);
      this.views.splice(this.views.indexOf(v), 1);
    }
    for (const b of state.bins) if (!this.views.some((v) => v.id === b.id)) this.views.push(this.build(this.scene, b));
    this.batching = true;
    for (const b of state.bins) {
      this.setPose(b.id, b.x, b.z, b.rot);
      this.setCollidersEnabled(b.id, true);
    }
    this.batching = false;
    this.rebuildGround();
  }

  /** A bin's model alone, for the placing ghost. Kept: do not change it. */
  model(material: MaterialId): THREE.Object3D {
    let m = this.models.get(material);
    if (!m) this.models.set(material, (m = binSculpt(material, 0.06, BIN_FINISH[this.finish]).mesh()));
    return m;
  }

  /** Paint finish of all the bins (GDD § 8.9). */
  setFinish(id: string): void {
    this.finish = id;
    this.models.clear();
    for (const v of this.views) {
      const old = v.group.getObjectByName('skip') as THREE.Mesh;
      const { bin, kerb } = old.userData as { bin: BinState; kerb: number };
      v.group.remove(old);
      old.geometry.dispose();
      v.group.add(this.skip(bin, kerb));
    }
  }
  private finish = 'used';

  private skip(bin: BinState, kerb: number): THREE.Mesh {
    const m = binSculpt(bin.accepts, kerb, BIN_FINISH[this.finish]).mesh();
    m.name = 'skip';
    m.userData = { bin, kerb };
    return m;
  }

  private build(scene: THREE.Scene, s: BinState): BinView {
    const b = WORLD.bins;
    const R = this.physics.rapier;
    const t = b.wallThickness, L = b.length, W = b.width, H = b.height;
    // Semi-buried: everything is drawn `sink` lower than a bin standing on the ground.
    const sink = H - b.rimHeight;
    const group = new THREE.Group();
    group.name = s.id;
    scene.add(group);
    const body = this.physics.world.createRigidBody(R.RigidBodyDesc.fixed());
    const part = (x: number, y: number, z: number, w: number, h: number, d: number) => {
      const col = this.physics.world.createCollider(
        R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y - sink, z).setFriction(0.8), body,
      );
      this.byCollider.set(col.handle, s.id);
    };
    part(0, t / 2, 0, L, t, W);
    part(-L / 2 + t / 2, H / 2, 0, t, H, W);
    part(L / 2 - t / 2, H / 2, 0, t, H, W);
    part(0, H / 2, -W / 2 + t / 2, L, H, t);
    part(0, H / 2, W / 2 - t / 2, L, H, t);
    // The kerb's height varies a hair between bins so that two kerbs side by side never z-fight.
    const kh = 0.06 + (hashId(s.id) % 5) * 0.003;
    group.add(this.skip(s, kh));
    // Player-only walls above the rim: nobody jumps into a pit they couldn't climb out of. Items fly through.
    const bh = b.playerBarrier;
    for (const [x, z, w, d] of [[0, -W / 2, L, 0.05], [0, W / 2, L, 0.05], [-L / 2, 0, 0.05, W], [L / 2, 0, 0.05, W]]) {
      const col = this.physics.world.createCollider(
        R.ColliderDesc.cuboid(w / 2, bh / 2, d / 2).setTranslation(x, b.rimHeight + bh / 2, z).setCollisionGroups(BARRIER_GROUPS), body,
      );
      this.byCollider.set(col.handle, s.id);
    }
    // Plate with the material's pictogram and name on both long sides.
    const lb = b.label;
    const labelMat = binLabelMaterial(s.accepts);
    for (const sz of [-1, 1]) {
      const label = new THREE.Mesh(new THREE.PlaneGeometry(lb.width, lb.height), labelMat);
      label.position.set(0, kh + (b.rimHeight - kh) / 2 + 0.01, sz * (W / 2 + 0.068));
      label.rotation.y = sz > 0 ? 0 : Math.PI;
      label.receiveShadow = true;
      group.add(label);
    }

    const view = { id: s.id, group, body };
    group.position.set(s.x, 0, s.z);
    group.rotation.y = (s.rot * Math.PI) / 2;
    const q = group.quaternion;
    body.setTranslation({ x: s.x, y: 0, z: s.z }, false);
    body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, false);
    return view;
  }
}

function hashId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
}
