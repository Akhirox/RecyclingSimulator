import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { GameState } from '../state/gameState';
import { WORLD } from '../data/world';
import { Sculpt, shade, tint } from '../render/sculpt';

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
    const m = new Sculpt();
    const steel = tint('steel', s.postColor, { wear: 0.25 }), sheet = tint('steelLight', s.roofColor, { rough: 0.5, wear: 0.3 });
    const yellow = tint('white', 0xf2b632), black = tint('white', 0x1d1f22);
    /** A solid part, drawn as a box unless `visual` is false. */
    const part = (x: number, y: number, z: number, w: number, h: number, d: number, visual = true) => {
      if (visual) m.box(steel, w, h, d, [x, y, z]);
      const col = this.physics.world.createCollider(R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z), body);
      this.handles.add(col.handle);
    };
    const hx = s.w / 2 - s.post / 2, hz = s.d / 2 - s.post / 2;
    for (const [x, z] of [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]) part(x, s.height / 2, z, s.post, s.height, s.post, false);
    // Beams along the long sides, then the roof sheet, slightly sloped for the look.
    for (const z of [-hz, hz]) part(0, s.height - 0.15, z, s.w, 0.3, 0.2);
    const roof = s.roofThickness;
    part(0, s.height + roof / 2, 0, s.w + 0.6, roof, s.d + 0.6, false);
    // I-beam posts on bolted plates, hazard bands at bumper height, braces up to the beams.
    m.sides((i) => m.sides((k) => {
      const x = i * hx, z = k * hz, p = s.post;
      m.box(steel, p * 0.3, s.height, p, [x, s.height / 2, z]);
      m.sides((e) => m.box(steel, p, s.height, p * 0.2, [x, s.height / 2, z + e * p * 0.4]));
      m.box(shade(steel, 0.7), p + 0.2, 0.04, p + 0.2, [x, 0.02, z]);
      m.sides((a) => m.sides((b) => m.rod('steelLight', 0.025, 0.05, [x + a * (p / 2 + 0.05), 0.06, z + b * (p / 2 + 0.05)], [0, 0, 0], 6)));
      for (let n = 0; n < 6; n++) m.box(n % 2 ? black : yellow, p + 0.02, 0.16, p + 0.02, [x, 0.4 + n * 0.16, z]);
      m.bar(steel, [x, s.height - 1.1, z], [x - i * 0.9, s.height - 0.25, z], 0.05, 6);
      m.bar(steel, [x, s.height - 1.1, z], [x, s.height - 0.05, z - k * 0.9], 0.05, 6);
    }));
    // Purlins and cross beams under the sheet, corrugated roof, gutters with a downpipe, two lamps.
    for (const x of [-hx, 0, hx]) m.box(steel, 0.16, 0.24, s.d, [x, s.height - 0.12, 0]);
    for (let i = -2; i <= 2; i++) m.box(shade(steel, 0.85), s.w + 0.4, 0.1, 0.1, [0, s.height - 0.05, (i * s.d) / 5]);
    m.box(shade(sheet, 0.85), s.w + 0.6, roof * 0.55, s.d + 0.6, [0, s.height + roof * 0.3, 0]);
    const ribs = 24;
    for (let i = 0; i <= ribs; i++) m.box(sheet, 0.2, roof * 0.6, s.d + 0.62, [-(s.w + 0.4) / 2 + (i * (s.w + 0.4)) / ribs, s.height + roof * 0.7, 0], [0, 0, 0], 0.05);
    m.sides((k) => {
      m.box(shade(steel, 0.75), s.w + 0.64, 0.16, 0.14, [0, s.height + 0.02, k * (s.d / 2 + 0.36)]);
      m.box(tint('iron', 0x34373d), 1.3, 0.09, 0.2, [k * 2.4, s.height - 0.3, 0]);
      m.box('lamp', 1.2, 0.03, 0.14, [k * 2.4, s.height - 0.355, 0]);
    });
    m.rod(shade(steel, 0.75), 0.05, s.height, [hx + 0.02, s.height / 2, hz + 0.21], [0, 0, 0], 8);
    group.add(m.mesh());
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
