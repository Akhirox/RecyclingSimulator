import * as THREE from 'three';
import type { Item } from '../entities/items';
import type { FpsController } from './fpsController';
import { HANDS } from '../data/carry';
import { sculpt, tint, type Sculpt } from '../render/sculpt';
import { lathe, rod, softBox } from '../render/geometry';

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
  /** Sledgehammer grips (camera space) when it is out. */
  hammer?: { right: THREE.Vector3; left: THREE.Vector3 } | null;
}

/**
 * The player's hands (the player is a sorting robot): two grippers and forearms attached to the camera. They rest low in the view, take the held
 * item by its sides, and hold the broom by its handle. Purely visual.
 */
export class Hands {
  private readonly arms: Arm[];
  private readonly shoulder = new THREE.Vector3(HANDS.shoulder.x, HANDS.shoulder.y, HANDS.shoulder.z);
  private bob = 0;
  /** 0..1: how firmly the hands follow a tool that moves fast (they reach it first, then never let go). */
  private lock = 0;
  /** Item size cache: half-width per item id. */
  private readonly halfWidth = new Map<number, number>();

  constructor(scene: THREE.Scene, private readonly camera: THREE.Camera, private readonly player: FpsController) {
    if (!camera.parent) scene.add(camera);
    const paint = tint('white', HANDS.armColor, { rough: 0.35, metal: 0.12, wear: 0.15 });
    const joint = tint('iron', HANDS.jointColor, { rough: 0.6 }), grip = tint('steelLight', HANDS.gripperColor), tip = tint('rubber', HANDS.tipColor);
    const part = (fn: (s: Sculpt) => void): THREE.Mesh => {
      const m = sculpt(fn);
      m.castShadow = false;
      return m;
    };
    this.arms = [-1, 1].map((side) => {
      // +Z of the group points to the shoulder: the forearm goes back, the gripper forward.
      const g = new THREE.Group();
      // Forearm: a painted shell from the wrist (z = 0.08) backwards, stretched to the shoulder each frame, with a
      // dark cuff (kept near the wrist) and a hydraulic rod along its underside.
      const sl = new THREE.Group();
      sl.position.z = 0.08;
      const tubePart = part((s) => {
        s.add(lathe([[0.032, 0], [0.041, 0.12], [0.044, 0.5], [0.042, 1]], 16), paint, [0, 0, 0], [90, 0, 0]);
        s.box(joint, 0.022, 0.006, 0.6, [0, 0.043, 0.55]);
      });
      const cuff = part((s) => {
        s.add(lathe([[0.036, 0.0], [0.05, 0.006], [0.05, 0.034], [0.04, 0.042]], 16), joint, [0, 0, 0.03], [90, 0, 0]);
        s.add(lathe([[0.0455, 0], [0.0455, 0.014]], 16), tint('white', 0xf6f1e2), [0, 0, 0.09], [90, 0, 0]);
        // Bolts around the cuff, and the clamp of the rod.
        for (let i = 0; i < 6; i++) s.rod(grip, 0.005, 0.006, [Math.cos(i * 1.047) * 0.05, Math.sin(i * 1.047) * 0.05, 0.05], [0, 0, i * 60 - 90], 6);
        s.box(joint, 0.03, 0.024, 0.03, [0, -0.048, 0.05]);
      });
      const rodPart = part((s) => {
        s.add(rod(0.0095, 1, 8), grip, [0, -0.052, 0.5], [90, 0, 0]);
        s.add(rod(0.006, 1, 6), 'copper', [side * 0.036, -0.036, 0.5], [90, 0, 0]);
      });
      sl.add(tubePart, cuff, rodPart);
      g.add(sl);
      // Wrist joint (axis across the arm), then the gripper: a palm, two jointed claws above and an opposed thumb.
      g.add(part((s) => {
        s.rod(joint, 0.038, 0.088, [0, 0, 0.05], [0, 0, 90], 16);
        s.sides((k) => s.rod(paint, 0.026, 0.012, [k * 0.047, 0, 0.05], [0, 0, 90], 12));
        s.add(softBox(0.092, 0.056, 0.082, 0.018), paint, [0, 0.002, -0.004]);
        s.box(joint, 0.07, 0.03, 0.02, [0, -0.002, -0.046]);
        for (const x of [-0.028, 0.028]) {
          s.rod(joint, 0.0115, 0.026, [x, 0.012, -0.048], [0, 0, 90], 10);
          s.box(grip, 0.019, 0.017, 0.07, [x, 0.014, -0.08], [-14, 0, 0], 0.005);
          s.rod(joint, 0.01, 0.024, [x, 0.02, -0.114], [0, 0, 90], 10);
          s.box(tip, 0.021, 0.017, 0.042, [x, 0.006, -0.13], [-50, 0, 0], 0.006);
        }
        const tx = -side * 0.01;
        s.rod(joint, 0.011, 0.04, [tx, -0.03, -0.034], [0, 0, 90], 10);
        s.box(grip, 0.03, 0.016, 0.056, [tx, -0.036, -0.064], [16, 0, 0], 0.005);
        s.box(tip, 0.032, 0.017, 0.036, [tx, -0.032, -0.098], [48, 0, 0], 0.006);
        // Bezel of the status light.
        s.rod(joint, 0.014, 0.008, [0, 0.031, 0.005], [0, 0, 0], 12);
      }));
      const light = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.006, 12), new THREE.MeshBasicMaterial({ color: 0x5fe07a }));
      light.position.set(0, 0.0355, 0.005);
      g.add(light);
      g.renderOrder = 3;
      camera.add(g);
      const rest = new THREE.Vector3(side * HANDS.rest.x, HANDS.rest.y, HANDS.rest.z);
      return { group: g, sleeve: sl, pos: rest.clone(), target: rest.clone(), side };
    });
  }

  private readonly paint = new THREE.Color(HANDS.armColor);
  /** Repaints the shells (GDD § 8.9): only the vertices that wear the current paint change. */
  setPaint(color: number): void {
    const from = this.paint, to = new THREE.Color(color);
    for (const a of this.arms) a.group.traverse((o) => {
      const at = (o as THREE.Mesh).geometry?.attributes, col = at?.color as THREE.BufferAttribute | undefined;
      if (!col || !at.surf) return;
      for (let i = 0; i < col.count; i++) {
        // Undersides are a darker shade of the same paint.
        const k = col.getX(i) / from.r;
        if (k < 0.65 || k > 1.01 || Math.abs(col.getY(i) - from.g * k) > 2e-3 || Math.abs(col.getZ(i) - from.b * k) > 2e-3) continue;
        col.setXYZ(i, to.r * k, to.g * k, to.b * k);
      }
      col.needsUpdate = true;
    });
    this.paint.copy(to);
  }

  update(pose: HandsPose, frameDt: number): void {
    const v = this.player.currentVelocity;
    this.bob += Math.hypot(v.x, v.z) * frameDt * HANDS.bobPerM * Math.PI * 2;
    this.lock = pose.hammer ? Math.min(1, this.lock + frameDt / HANDS.lockS) : 0;
    const k = Math.max(this.lock, Math.min(1, HANDS.followRate * frameDt));
    this.camera.updateMatrixWorld();

    if (pose.hammer) {
      this.arms[1].target.copy(pose.hammer.right);
      this.arms[0].target.copy(pose.hammer.left);
    } else if (pose.broom) {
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
