import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { FpsController } from './fpsController';
import { BROOM } from '../data/carry';
import { TOOL_GROUPS } from '../physics/groups';
import { surface } from '../render/textures';

const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _hand = new THREE.Vector3();
const _head = new THREE.Vector3();

/**
 * Push broom (GDD § 9): a wide head on the ground in front of the player, a kinematic body that only touches items.
 * Pushing a heap towards the landfill opening clears it in one go.
 */
export class Broom {
  private readonly body: RAPIER.RigidBody;
  private readonly group = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly handle: THREE.Mesh;
  private on = false;
  /** Yaw of the head, easing towards the player's. */
  private yaw = 0;

  constructor(physics: PhysicsWorld, scene: THREE.Scene, private readonly player: FpsController) {
    const R = physics.rapier;
    this.body = physics.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -50, 0));
    physics.world.createCollider(
      R.ColliderDesc.cuboid(BROOM.width / 2, BROOM.height / 2, BROOM.depth / 2).setCollisionGroups(TOOL_GROUPS).setFriction(0.3),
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

  /** Takes the broom out or puts it away. */
  toggle(): void {
    this.on = !this.on;
    this.yaw = this.player.yaw;
    this.body.setEnabled(this.on);
    this.group.visible = this.on;
    this.player.speedFactor = this.on ? BROOM.speedFactor : 1;
    if (this.on) {
      this.target(_head);
      this.body.setTranslation(_head, true);
      this.body.setRotation(_q.setFromAxisAngle(_up, this.yaw), true);
    } else {
      this.body.setTranslation({ x: 0, y: -50, z: 0 }, false);
    }
  }

  /** Head center, `reach` in front of the player along the head's yaw, resting on the ground. */
  private target(out: THREE.Vector3): THREE.Vector3 {
    const p = this.player.position;
    return out.set(p.x - Math.sin(this.yaw) * BROOM.reach, BROOM.height / 2 + 0.01, p.z - Math.cos(this.yaw) * BROOM.reach);
  }

  /** Fixed rate, before the physics step: the kinematic head follows the player. */
  fixedUpdate(dt: number): void {
    if (!this.on) return;
    let d = this.player.yaw - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, BROOM.turnRate * dt);
    this.body.setNextKinematicTranslation(this.target(_head));
    this.body.setNextKinematicRotation(_q.setFromAxisAngle(_up, this.yaw));
  }

  /** Per frame: the head where the body is, the handle from the head to the player's hands. */
  frameUpdate(camera: THREE.Camera): void {
    if (!this.on) return;
    const t = this.body.translation();
    this.head.position.set(t.x, t.y, t.z);
    this.head.rotation.set(0, this.yaw, 0);
    // Hands: a bit below and to the right of the eye.
    const yaw = this.player.yaw;
    _hand.copy(camera.position).add({ x: -Math.sin(yaw) * 0.45 + Math.cos(yaw) * 0.22, y: -0.55, z: -Math.cos(yaw) * 0.45 - Math.sin(yaw) * 0.22 });
    _head.set(t.x, t.y + BROOM.height / 2, t.z);
    const len = _hand.distanceTo(_head);
    this.handle.position.copy(_hand).add(_head).multiplyScalar(0.5);
    this.handle.scale.set(1, len, 1);
    this.handle.quaternion.setFromUnitVectors(_up, _head.sub(_hand).normalize());
  }
}
