import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { GameState } from '../state/gameState';
import { WORLD } from '../data/world';
import { flatMaterial } from '../render/materials';
import { boxGeo, surface } from '../render/textures';

/**
 * The shelter (GDD § 8.4), once bought: a roof on 4 posts, movable like the bins. Only the posts and the roof
 * are solid. One fixed body moved as a whole.
 */
export class Shelter {
  private group: THREE.Group | null = null;
  private body: RAPIER.RigidBody | null = null;
  private readonly handles = new Set<number>();

  constructor(private readonly scene: THREE.Scene, private readonly physics: PhysicsWorld) {}

  get exists(): boolean {
    return this.group !== null;
  }

  isCollider(handle: number): boolean {
    return this.handles.has(handle);
  }

  /** Builds or removes it to match the state, and puts it in place. */
  syncFromState(state: GameState): void {
    if (!state.shelter) {
      this.destroy();
      return;
    }
    if (!this.group) this.build();
    const p = state.shelter;
    this.setPose(p.x, p.z, p.rot);
    this.setCollidersEnabled(true);
  }

  previewPose(x: number, z: number, rot: number): void {
    if (!this.group) return;
    this.group.position.set(x, 0, z);
    this.group.rotation.y = (rot * Math.PI) / 2;
  }

  setPose(x: number, z: number, rot: number): void {
    this.previewPose(x, z, rot);
    if (!this.body || !this.group) return;
    const q = this.group.quaternion;
    this.body.setTranslation({ x, y: 0, z }, true);
    this.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
  }

  setCollidersEnabled(on: boolean): void {
    if (!this.body) return;
    for (let i = 0; i < this.body.numColliders(); i++) this.body.collider(i).setEnabled(on);
  }

  private build(): void {
    const s = WORLD.shelter;
    const R = this.physics.rapier;
    const group = new THREE.Group();
    group.name = 'shelter';
    this.scene.add(group);
    const body = this.physics.world.createRigidBody(R.RigidBodyDesc.fixed());
    const part = (x: number, y: number, z: number, w: number, h: number, d: number, c: number) => {
      const m = new THREE.Mesh(boxGeo(w, h, d), c === s.roofColor ? surface('corrugated', { color: c }) : surface('paint', { color: c, metalness: 0.4 }));
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      const col = this.physics.world.createCollider(R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z), body);
      this.handles.add(col.handle);
    };
    const hx = s.w / 2 - s.post / 2, hz = s.d / 2 - s.post / 2;
    for (const [x, z] of [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]) part(x, s.height / 2, z, s.post, s.height, s.post, s.postColor);
    // Beams along the long sides, then the roof sheet, slightly sloped for the look.
    for (const z of [-hz, hz]) part(0, s.height - 0.15, z, s.w, 0.3, 0.2, s.postColor);
    const roof = s.roofThickness;
    part(0, s.height + roof / 2, 0, s.w + 0.6, roof, s.d + 0.6, s.roofColor);
    // Corrugation stripes on top (visual only).
    for (let i = -4; i <= 4; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, s.d + 0.6), flatMaterial(0x7a838c));
      m.position.set((i * (s.w + 0.4)) / 9, s.height + roof + 0.03, 0);
      group.add(m);
    }
    this.group = group;
    this.body = body;
  }

  private destroy(): void {
    if (!this.group || !this.body) return;
    this.scene.remove(this.group);
    this.physics.world.removeRigidBody(this.body);
    this.handles.clear();
    this.group = null;
    this.body = null;
  }
}
