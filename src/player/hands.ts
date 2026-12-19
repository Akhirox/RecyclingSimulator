import * as THREE from 'three';
import type { Item } from '../entities/items';
import type { FpsController } from './fpsController';
import { HANDS } from '../data/carry';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _z = new THREE.Vector3(0, 0, 1);
const _dir = new THREE.Vector3();

interface Arm {
  group: THREE.Group;
  /** Sleeve (with its reflective band), stretched to the shoulder. */
  sleeve: THREE.Group;
  pos: THREE.Vector3;
  target: THREE.Vector3;
  /** -1 left, +1 right. */
  side: number;
}

/** What the hands are doing this frame. */
export interface HandsPose {
  held: Item | null;
  /** Broom grips (world) when the broom is out. */
  broom: { top: THREE.Vector3; low: THREE.Vector3 } | null;
}

/**
 * The player's hands: two gloved hands and forearms attached to the camera. They rest low in the view, take the held
 * item by its sides, and hold the broom by its handle. Purely visual.
 */
export class Hands {
  private readonly arms: Arm[];
  private readonly shoulder = new THREE.Vector3(HANDS.shoulder.x, HANDS.shoulder.y, HANDS.shoulder.z);
  private bob = 0;
  /** Item size cache: half-width per item id. */
  private readonly halfWidth = new Map<number, number>();

  constructor(scene: THREE.Scene, private readonly camera: THREE.Camera, private readonly player: FpsController) {
    if (!camera.parent) scene.add(camera);
    const mat = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true });
    const glove = mat(HANDS.gloveColor), cuff = mat(HANDS.cuffColor), sleeve = mat(HANDS.sleeveColor), band = mat(HANDS.bandColor);
    this.arms = [-1, 1].map((side) => {
      // +Z of the group points to the shoulder: the forearm goes back, the hand forward.
      const g = new THREE.Group();
      const part = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
        mesh.position.set(x, y, z);
        mesh.rotation.set(rx, ry, 0);
        g.add(mesh);
      };
      // Sleeve: a unit-long box from the cuff (z = 0.08) backwards, scaled to reach the shoulder each frame.
      const sl = new THREE.Group();
      sl.position.z = 0.08;
      const sm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.085, 1).translate(0, 0.005, 0.5), sleeve);
      const bm = new THREE.Mesh(new THREE.BoxGeometry(0.093, 0.088, 0.045).translate(0, 0.005, 0.2), band);
      sl.add(sm, bm);
      g.add(sl);
      part(0.088, 0.075, 0.07, cuff, 0, 0, 0.06);
      part(0.092, 0.045, 0.1, glove, 0, 0, -0.03);
      part(0.088, 0.036, 0.075, glove, 0, -0.012, -0.11, -0.45);
      part(0.026, 0.026, 0.055, glove, -side * 0.05, -0.006, -0.05, 0, side * 0.45);
      g.renderOrder = 3;
      camera.add(g);
      const rest = new THREE.Vector3(side * HANDS.rest.x, HANDS.rest.y, HANDS.rest.z);
      return { group: g, sleeve: sl, pos: rest.clone(), target: rest.clone(), side };
    });
  }

  update(pose: HandsPose, frameDt: number): void {
    const v = this.player.currentVelocity;
    this.bob += Math.hypot(v.x, v.z) * frameDt * HANDS.bobPerM * Math.PI * 2;
    const k = Math.min(1, HANDS.followRate * frameDt);
    this.camera.updateMatrixWorld();

    if (pose.broom) {
      // Right hand at the top of the handle, left hand lower down.
      this.toCamera(pose.broom.top, this.arms[1].target);
      this.toCamera(pose.broom.low, this.arms[0].target);
    } else if (pose.held) {
      const p = pose.held.body.translation();
      this.toCamera(_a.set(p.x, p.y, p.z), _b);
      const r = THREE.MathUtils.clamp(this.itemHalfWidth(pose.held), HANDS.gripMin, HANDS.gripMax);
      for (const arm of this.arms) {
        arm.target.set(_b.x + arm.side * r, _b.y - 0.04, Math.min(_b.z, HANDS.minZ));
        // Out of reach: arms stretched towards it.
        _a.set(arm.side * this.shoulder.x, this.shoulder.y, this.shoulder.z);
        if (arm.target.distanceTo(_a) > HANDS.reach) arm.target.sub(_a).setLength(HANDS.reach).add(_a);
      }
    } else {
      for (const arm of this.arms) {
        const phase = this.bob + (arm.side > 0 ? 0 : Math.PI);
        arm.target.set(arm.side * HANDS.rest.x, HANDS.rest.y + Math.sin(phase) * HANDS.bobAmp, HANDS.rest.z + Math.cos(phase) * HANDS.bobAmp);
      }
    }

    for (const arm of this.arms) {
      arm.pos.lerp(arm.target, k);
      arm.group.position.copy(arm.pos);
      _dir.set(arm.side * this.shoulder.x, this.shoulder.y, this.shoulder.z).sub(arm.pos);
      const len = _dir.length();
      arm.group.quaternion.setFromUnitVectors(_z, _dir.normalize());
      // The band stays near the wrist: the sleeve is stretched, then the band un-stretched.
      const sl = Math.max(0.1, len - 0.08);
      arm.sleeve.scale.set(1, 1, sl);
      arm.sleeve.children[1].scale.set(1, 1, 1 / sl);
    }
  }

  private toCamera(world: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    return this.camera.worldToLocal(out.copy(world));
  }

  private itemHalfWidth(item: Item): number {
    let r = this.halfWidth.get(item.id);
    if (r === undefined) {
      _box.setFromObject(item.object).getSize(_size);
      r = Math.min(_size.x, _size.y, _size.z) / 2 + 0.03;
      r = Math.max(r, (_size.x + _size.y + _size.z) / 6);
      this.halfWidth.set(item.id, r);
    }
    return r;
  }
}
