import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { GameState, BinState } from '../state/gameState';
import { WORLD } from '../data/world';
import { MATERIALS } from '../data/materials';
import { signMaterial, contrastText } from '../render/materials';
import { boxGeo, surface } from '../render/textures';
import { fr } from '../i18n/fr';

export interface BinView {
  id: string;
  /** Root of the bin: position = center on the ground, rotation.y = rot × 90°. Displays and piles are children. */
  group: THREE.Group;
  body: RAPIER.RigidBody;
}

/**
 * The movable sorting bins (GDD § 3.4): one fixed rigid body per bin (floor, 4 walls, back panel),
 * moved as a whole when the player places it elsewhere.
 */
export class BinField {
  readonly views: BinView[] = [];
  private readonly byCollider = new Map<number, string>();

  constructor(private readonly scene: THREE.Scene, private readonly physics: PhysicsWorld, state: GameState) {
    for (const b of state.bins) this.views.push(this.build(scene, b));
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
    g.position.set(x, 0, z);
    g.rotation.y = (rot * Math.PI) / 2;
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
    for (const b of state.bins) {
      this.setPose(b.id, b.x, b.z, b.rot);
      this.setCollidersEnabled(b.id, true);
    }
  }

  private build(scene: THREE.Scene, s: BinState): BinView {
    const b = WORLD.bins;
    const R = this.physics.rapier;
    const t = b.wallThickness, L = b.length, W = b.width, H = b.height;
    const color = MATERIALS[s.accepts].color;
    const group = new THREE.Group();
    group.name = s.id;
    scene.add(group);
    const body = this.physics.world.createRigidBody(R.RigidBodyDesc.fixed());

    const part = (x: number, y: number, z: number, w: number, h: number, d: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(boxGeo(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
      const col = this.physics.world.createCollider(
        R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z).setFriction(0.8), body,
      );
      this.byCollider.set(col.handle, s.id);
    };
    const paint = surface('paint', { color });
    const dark = surface('paint', { color: b.bodyColor });
    part(0, t / 2, 0, L, t, W, dark);
    part(-L / 2 + t / 2, H / 2, 0, t, H, W, paint);
    part(L / 2 - t / 2, H / 2, 0, t, H, W, paint);
    part(0, H / 2, -W / 2 + t / 2, L, H, t, paint);
    part(0, H / 2, W / 2 - t / 2, L, H, t, paint);
    // Visual details: top rim, vertical stiffeners, corner posts, lifting lugs (no colliders).
    const deco = (x: number, y: number, z: number, w: number, h: number, d: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(boxGeo(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    };
    const rim = 0.07;
    deco(0, H + rim / 2, -W / 2 + t / 2, L + 0.06, rim, t + 0.08, paint);
    deco(0, H + rim / 2, W / 2 - t / 2, L + 0.06, rim, t + 0.08, paint);
    deco(-L / 2 + t / 2, H + rim / 2, 0, t + 0.08, rim, W, paint);
    const ribs = Math.round(L / 0.85);
    for (let i = 1; i < ribs; i++) {
      const x = -L / 2 + (i * L) / ribs;
      for (const sz of [-1, 1]) deco(x, H / 2, sz * (W / 2 + 0.03), 0.08, H - 0.05, 0.06, paint);
    }
    for (const sz of [-1, 1]) {
      deco(-L / 2 - 0.02, H / 2, sz * (W / 2 + 0.02), 0.12, H, 0.12, dark);
      deco(0, 0.12, sz * (W / 2 + 0.03), L, 0.18, 0.07, dark);
      deco(-L / 2 + 0.3, H - 0.25, sz * (W / 2 + 0.08), 0.18, 0.12, 0.08, dark);
      deco(L / 2 - 0.5, H - 0.25, sz * (W / 2 + 0.08), 0.18, 0.12, 0.08, dark);
    }
    for (const sz of [-1, 1]) deco(-L / 2 - 0.08, 0.6, sz * 0.5, 0.1, 0.25, 0.12, dark);
    // Backstop wall behind the bin (concrete blocks with a cap), with the sign on its yard-side face.
    const p = b.backPanel;
    part(L / 2 + p.thickness / 2, p.height / 2, 0, p.thickness, p.height, W, surface('blocks'));
    deco(L / 2 + p.thickness / 2, p.height + 0.05, 0, p.thickness + 0.1, 0.1, W + 0.06, surface('concrete', { color: 0xd8d2c6 }));
    const sg = b.sign;
    deco(L / 2 - 0.02, sg.bottom + sg.height / 2, 0, 0.04, sg.height + 0.12, sg.width + 0.12, surface('paint', { color: 0x3d4147 }));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(sg.width, sg.height), signMaterial(fr.binSigns[s.accepts], color, contrastText(color)));
    sign.position.set(L / 2 - 0.045, sg.bottom + sg.height / 2, 0);
    sign.rotation.y = -Math.PI / 2;
    group.add(sign);

    const view = { id: s.id, group, body };
    group.position.set(s.x, 0, s.z);
    group.rotation.y = (s.rot * Math.PI) / 2;
    const q = group.quaternion;
    body.setTranslation({ x: s.x, y: 0, z: s.z }, false);
    body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, false);
    return view;
  }
}
