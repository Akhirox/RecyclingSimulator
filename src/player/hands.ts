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
  /** Forearm (tube, ring, rod), stretched to the shoulder. */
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
 * The player's hands (the player is a sorting robot): two grippers and forearms attached to the camera. They rest low in the view, take the held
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
    const mat = (color: number, metal: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: metal, flatShading: true });
    const arm = mat(HANDS.armColor, 0.2), joint = mat(HANDS.jointColor, 0.5), grip = mat(HANDS.gripperColor, 0.7), tip = mat(HANDS.tipColor, 0.3);
    this.arms = [-1, 1].map((side) => {
      // +Z of the group points to the shoulder: the forearm goes back, the gripper forward.
      const g = new THREE.Group();
      const part = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
        const mesh = new THREE.Mesh(geo, m);
        mesh.position.set(x, y, z);
        mesh.rotation.set(rx, ry, rz);
        g.add(mesh);
      };
      const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
      // Forearm: a painted tube from the wrist (z = 0.08) backwards, stretched to the shoulder each frame, with a
      // dark ring (kept near the wrist) and a hydraulic rod along its underside.
      const sl = new THREE.Group();
      sl.position.z = 0.08;
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 1, 8).rotateX(Math.PI / 2).translate(0, 0, 0.5), arm);
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.043, 0.03, 8).rotateX(Math.PI / 2).translate(0, 0, 0.06), joint);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 1, 6).rotateX(Math.PI / 2).translate(0, -0.042, 0.5), grip);
      sl.add(tube, ring, rod);
      g.add(sl);
      // Wrist joint (axis across the arm), then the gripper: a block, two upper claws and an opposed lower claw.
      part(new THREE.CylinderGeometry(0.04, 0.04, 0.1, 10).rotateZ(Math.PI / 2), joint, 0, 0, 0.05);
      part(box(0.085, 0.055, 0.07), grip, 0, 0, -0.005);
      for (const x of [-0.026, 0.026]) {
        part(box(0.018, 0.016, 0.075), grip, x, 0.012, -0.075, -0.35);
        part(box(0.018, 0.016, 0.03), tip, x, -0.005, -0.12, -0.9);
      }
      part(box(0.03, 0.016, 0.06), grip, -side * 0.01, -0.03, -0.06, 0.35);
      part(box(0.03, 0.016, 0.026), tip, -side * 0.01, -0.03, -0.1, 0.9);
      // Status light on the back of the gripper.
      part(box(0.02, 0.006, 0.02), new THREE.MeshBasicMaterial({ color: 0x5fe07a }), 0, 0.03, 0.005);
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
      // The ring stays near the wrist: the forearm is stretched, then the ring un-stretched.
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
