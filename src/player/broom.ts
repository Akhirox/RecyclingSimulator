import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { Input } from '../core/input';
import type { FpsController } from './fpsController';
import { BROOM } from '../data/carry';
import { TOOL_GROUPS } from '../physics/groups';
import { surface } from '../render/textures';

const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _x = new THREE.Vector3(1, 0, 0);
const _qTilt = new THREE.Quaternion();
const _hand = new THREE.Vector3();
const _head = new THREE.Vector3();
const _target = new THREE.Vector3();
const _v = new THREE.Vector3();

/**
 * Push broom (GDD § 9): a wide head in front of the player. Raised by default; held down on the ground while the left
 * button is held, where it pushes items. The head is a dynamic body that only touches items, driven by a
 * force-limited spring: it pushes a heap well, but stops against a wall or a pile too heavy, like a real one.
 */
export class Broom {
  private readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private readonly group = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly handle: THREE.Mesh;
  private on = false;
  /** Head pressed on the ground (left button held). */
  private down = false;
  /** 0 = on the ground, 1 = raised (eased, for the visual). */
  private lift = 1;
  /** Yaw of the head, easing towards the player's. */
  private yaw = 0;

  constructor(physics: PhysicsWorld, scene: THREE.Scene, private readonly player: FpsController, private readonly input: Input) {
    const R = physics.rapier;
    this.body = physics.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(0, -50, 0)
        .setGravityScale(0)
        .enabledRotations(false, true, false)
        .setCcdEnabled(true)
        .setLinearDamping(0)
        .setAngularDamping(0),
    );
    this.collider = physics.world.createCollider(
      R.ColliderDesc.cuboid(BROOM.width / 2, BROOM.height / 2, BROOM.depth / 2)
        .setCollisionGroups(TOOL_GROUPS)
        .setFriction(0.3)
        .setMass(BROOM.massKg),
      this.body,
    );
    this.body.setEnabled(false);

    // Head: a painted wooden block with dark bristles underneath; the handle is a long stick to the hands.
    const wood = surface('paint', { color: BROOM.headColor, roughness: 0.6, metalness: 0 });
    const block = new THREE.Mesh(new THREE.BoxGeometry(BROOM.width, 0.07, BROOM.depth), wood);
    block.position.y = BROOM.height / 2 - 0.035;
    const bristles = new THREE.Mesh(
      new THREE.BoxGeometry(BROOM.width - 0.04, BROOM.height - 0.07, BROOM.depth - 0.02),
      new THREE.MeshStandardMaterial({ color: BROOM.bristleColor, roughness: 1, flatShading: true }),
    );
    bristles.position.y = -0.035;
    this.head.add(block, bristles);
    this.handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 1, 8),
      new THREE.MeshStandardMaterial({ color: BROOM.handleColor, roughness: 0.7, flatShading: true }),
    );
    this.group.add(this.head, this.handle);
    for (const m of [block, bristles, this.handle]) m.castShadow = true;
    this.group.visible = false;
    scene.add(this.group);
  }

  get active(): boolean {
    return this.on;
  }

  /** Whether the head is pressed on the ground. */
  get pressed(): boolean {
    return this.on && this.down;
  }

  /** Takes the broom out or puts it away. */
  toggle(): void {
    this.on = !this.on;
    this.yaw = this.player.yaw;
    this.down = false;
    this.lift = 1;
    this.group.visible = this.on;
    this.player.speedFactor = this.on ? BROOM.speedFactor : 1;
    this.body.setEnabled(this.on);
    this.collider.setEnabled(false);
    if (this.on) this.place();
    else this.body.setTranslation({ x: 0, y: -50, z: 0 }, false);
  }

  /** Head center on the ground, `reach` in front of the player along the head's yaw. */
  private target(out: THREE.Vector3): THREE.Vector3 {
    const p = this.player.position;
    return out.set(p.x - Math.sin(this.yaw) * BROOM.reach, BROOM.height / 2 + 0.01, p.z - Math.cos(this.yaw) * BROOM.reach);
  }

  /** Puts the head right on its target, still (raised, or brought back after getting stuck). */
  private place(): void {
    this.body.setTranslation(this.target(_target), true);
    this.body.setRotation(_q.setFromAxisAngle(_up, this.yaw), true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  /** Fixed rate, before the physics step. */
  fixedUpdate(dt: number): void {
    if (!this.on) return;
    let d = this.player.yaw - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, BROOM.turnRate * dt);

    const wantDown = this.input.isLocked && this.input.isButtonDown(0);
    if (wantDown !== this.down) {
      this.down = wantDown;
      this.collider.setEnabled(wantDown);
      if (wantDown) this.place();
    }
    if (!this.down) {
      this.place();
      return;
    }

    // Spring towards the target, with a limited force: the solver can stop it.
    this.target(_target);
    const t = this.body.translation();
    _v.set(_target.x - t.x, _target.y - t.y, _target.z - t.z);
    if (_v.length() > BROOM.snapDistance) {
      // Stuck behind something: lift it over and put it back in front of the player.
      this.place();
      return;
    }
    _v.multiplyScalar(BROOM.stiffness).add(this.player.currentVelocity);
    _v.y = (_target.y - t.y) * BROOM.stiffness;
    if (_v.length() > BROOM.maxSpeed) _v.setLength(BROOM.maxSpeed);
    const lv = this.body.linvel();
    const dv = _v.sub(_head.set(lv.x, lv.y, lv.z));
    const maxDv = (BROOM.maxForceN / BROOM.massKg) * dt;
    if (dv.length() > maxDv) dv.setLength(maxDv);
    this.body.setLinvel({ x: lv.x + dv.x, y: lv.y + dv.y, z: lv.z + dv.z }, true);
    // Turn with the player (yaw only, the other rotations are locked).
    const r = this.body.rotation();
    const cur = 2 * Math.atan2(r.y, r.w);
    let e = this.yaw - cur;
    e = Math.atan2(Math.sin(e), Math.cos(e));
    this.body.setAngvel({ x: 0, y: e * BROOM.stiffness, z: 0 }, true);
  }

  /** Per frame: the head (eased up or down), the handle from the head to the player's hands. */
  frameUpdate(camera: THREE.Camera, frameDt: number): void {
    if (!this.on) return;
    this.lift += ((this.down ? 0 : 1) - this.lift) * Math.min(1, BROOM.liftRate * frameDt);
    const t = this.body.translation();
    const r = this.body.rotation();
    this.head.position.set(t.x, t.y + this.lift * BROOM.liftHeight, t.z);
    _q.set(r.x, r.y, r.z, r.w);
    // Raised, the head tips forward a little (bristles towards the player's feet).
    this.head.quaternion.copy(_q).multiply(_qTilt.setFromAxisAngle(_x, -this.lift * BROOM.liftTilt));
    this.handPoint(camera, _hand);
    _head.set(0, BROOM.height / 2, 0).applyQuaternion(this.head.quaternion).add(this.head.position);
    const len = _hand.distanceTo(_head);
    this.handle.position.copy(_hand).add(_head).multiplyScalar(0.5);
    this.handle.scale.set(1, len, 1);
    this.handle.quaternion.setFromUnitVectors(_up, _head.sub(_hand).normalize());
  }

  /** Where the handle ends: below and to the right of the eyes. */
  private handPoint(camera: THREE.Camera, out: THREE.Vector3): THREE.Vector3 {
    const yaw = this.player.yaw;
    return out.copy(camera.position).add({ x: -Math.sin(yaw) * 0.45 + Math.cos(yaw) * 0.22, y: -0.55, z: -Math.cos(yaw) * 0.45 - Math.sin(yaw) * 0.22 });
  }

  /** The two grips on the handle (world): the top one at the hand point, the lower one further down. Null when away. */
  grips(outTop: THREE.Vector3, outLow: THREE.Vector3): boolean {
    if (!this.on) return false;
    // The handle's +Y points from the hands to the head.
    _v.set(0, 1, 0).applyQuaternion(this.handle.quaternion);
    outTop.copy(this.handle.position).addScaledVector(_v, -this.handle.scale.y / 2 + 0.08);
    outLow.copy(outTop).addScaledVector(_v, 0.5);
    return true;
  }
}
