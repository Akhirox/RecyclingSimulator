import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { Input } from '../core/input';
import { PLAYER } from '../data/player';
import { PHYSICS } from '../data/physics';
import { PLAYER_GROUPS } from '../physics/groups';

const JUMP_BUFFER_S = 0.15;
const COYOTE_TIME_S = 0.1;
const MAX_PITCH = Math.PI / 2 - 0.01;

/**
 * First-person controller: a kinematic capsule moved by Rapier's character controller.
 * Mouse look is applied every rendered frame; movement runs at the fixed physics rate,
 * and the camera interpolates between the last two physics positions.
 */
export class FpsController {
  yaw = (PLAYER.spawnYawDeg * Math.PI) / 180;
  pitch = 0;
  grounded = false;
  /** Multiplier on max speed, e.g. lowered when carrying heavy objects (next step). */
  speedFactor = 1;
  /** Speed gained with the player's modules (GDD § 9.1). */
  perkSpeed = 1;

  private readonly body: RAPIER.RigidBody;
  private readonly collider: RAPIER.Collider;
  private readonly controller: RAPIER.KinematicCharacterController;
  private readonly velocity = new THREE.Vector3();
  private readonly prevPos = new THREE.Vector3();
  private readonly currPos = new THREE.Vector3();
  /** Sitting (GDD § 8.9): only the eyes go there, the body waits where it stood. `seatK`: 0 standing, 1 seated. */
  private seat: { x: number; y: number; z: number } | null = null;
  private readonly seatAt = new THREE.Vector3();
  private seatK = 0;
  private jumpBuffer = 0;
  private coyote = 0;
  /** Sudden height changes (a step, an item walked on) reach the eyes smoothly: what is left to catch up (m). */
  private stepLag = 0;
  /** Offset from capsule center to the eyes. */
  private readonly eyeOffset = PLAYER.eyeHeight - (PLAYER.capsuleHalfHeight + PLAYER.capsuleRadius);

  constructor(
    physics: PhysicsWorld,
    private readonly input: Input,
  ) {
    const R = physics.rapier;
    const centerY = PLAYER.spawn.y + PLAYER.capsuleHalfHeight + PLAYER.capsuleRadius;
    this.currPos.set(PLAYER.spawn.x, centerY, PLAYER.spawn.z);
    this.prevPos.copy(this.currPos);

    this.body = physics.world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(this.currPos.x, this.currPos.y, this.currPos.z),
    );
    this.collider = physics.world.createCollider(
      R.ColliderDesc.capsule(PLAYER.capsuleHalfHeight, PLAYER.capsuleRadius).setCollisionGroups(PLAYER_GROUPS),
      this.body,
    );

    this.controller = physics.world.createCharacterController(PLAYER.skinOffset);
    this.controller.setUp({ x: 0, y: 1, z: 0 });
    this.controller.setSlideEnabled(true);
    this.controller.enableAutostep(PLAYER.autostepHeight, PLAYER.autostepMinWidth, false);
    this.controller.enableSnapToGround(PLAYER.snapToGround);
    this.controller.setMaxSlopeClimbAngle((PLAYER.maxSlopeClimbDeg * Math.PI) / 180);
    this.controller.setApplyImpulsesToDynamicBodies(true);
    this.controller.setCharacterMass(PLAYER.characterMass);
  }

  /** The player's collider, so other systems (raycasts) can ignore it. */
  get playerCollider(): RAPIER.Collider {
    return this.collider;
  }

  /** Eye position at the latest physics step. */
  eyePosition(out: THREE.Vector3): THREE.Vector3 {
    out.set(this.currPos.x, this.currPos.y + this.eyeOffset, this.currPos.z);
    return this.seat ? out.copy(this.seatAt) : out;
  }

  get seated(): boolean {
    return this.seat !== null;
  }

  /** Sits with the eyes at a point, looking towards `yaw`. Any move gets up. */
  sit(eye: { x: number; y: number; z: number }, yaw: number): void {
    this.seat = eye;
    this.seatAt.set(eye.x, eye.y, eye.z);
    this.yaw = yaw;
    this.pitch = 0;
    this.velocity.set(0, 0, 0);
  }

  standUp(): void {
    this.seat = null;
  }

  /** Unit look direction from yaw/pitch. */
  lookDirection(out: THREE.Vector3): THREE.Vector3 {
    const cp = Math.cos(this.pitch);
    return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }

  /** Current velocity (m/s). */
  get currentVelocity(): THREE.Vector3 {
    return this.velocity;
  }

  /** Per-frame: mouse look and edge-triggered inputs. */
  frameUpdate(frameDt: number): void {
    const { dx, dy } = this.input.consumeMouseDelta();
    this.yaw -= dx * PLAYER.mouseSensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * PLAYER.mouseSensitivity, -MAX_PITCH, MAX_PITCH);

    this.seatK = THREE.MathUtils.clamp(this.seatK + (this.seat ? 1 : -1) * frameDt * PLAYER.sitRate, 0, 1);
    if (this.input.isLocked && this.input.wasPressed('Space')) this.jumpBuffer = JUMP_BUFFER_S;
    else this.jumpBuffer = Math.max(0, this.jumpBuffer - frameDt);
  }

  /** Fixed-rate movement. */
  fixedUpdate(dt: number): void {
    const inp = this.input;
    const active = inp.isLocked;
    if (this.seat) {
      if (active && ['KeyW', 'KeyS', 'KeyD', 'KeyA', 'Space'].some((k) => inp.isDown(k))) this.standUp();
      this.jumpBuffer = 0;
      this.prevPos.copy(this.currPos);
      return;
    }

    // Wish direction in the horizontal plane, from KeyboardEvent.code (layout independent).
    let fwd = 0, side = 0;
    if (active) {
      if (inp.isDown('KeyW')) fwd += 1;
      if (inp.isDown('KeyS')) fwd -= 1;
      if (inp.isDown('KeyD')) side += 1;
      if (inp.isDown('KeyA')) side -= 1;
    }
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    // Camera looks towards -Z at yaw 0.
    let wx = -sin * fwd + cos * side;
    let wz = -cos * fwd - sin * side;
    const len = Math.hypot(wx, wz);
    if (len > 0) { wx /= len; wz /= len; }

    const sprint = active && (inp.isDown('ShiftLeft') || inp.isDown('ShiftRight'));
    const speed = (sprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed) * this.speedFactor * this.perkSpeed;
    const accel = this.grounded ? PLAYER.groundAccel : PLAYER.airAccel;
    approach2d(this.velocity, wx * speed, wz * speed, accel * dt);

    // Vertical.
    const g = -PHYSICS.gravity;
    this.coyote = this.grounded ? COYOTE_TIME_S : Math.max(0, this.coyote - dt);
    if (this.jumpBuffer > 0 && this.coyote > 0) {
      this.velocity.y = Math.sqrt(2 * g * PLAYER.jumpHeight);
      this.jumpBuffer = 0;
      this.coyote = 0;
    } else {
      const mult = this.velocity.y < 0 ? PLAYER.fallGravityMultiplier : 1;
      this.velocity.y = Math.max(this.velocity.y - g * mult * dt, -PLAYER.maxFallSpeed);
    }

    const desired = { x: this.velocity.x * dt, y: this.velocity.y * dt, z: this.velocity.z * dt };
    this.controller.computeColliderMovement(this.collider, desired, undefined, PLAYER_GROUPS);
    const m = this.controller.computedMovement();
    this.grounded = this.controller.computedGrounded();

    // Stop vertical velocity when landing or bumping the head.
    if (this.grounded && this.velocity.y < 0) this.velocity.y = 0;
    if (this.velocity.y > 0 && m.y < desired.y * 0.5) this.velocity.y = 0;

    // Climbing a step moves the body at once; the eyes follow.
    const climb = m.y - Math.max(0, desired.y);
    if (this.grounded && Math.abs(climb) > PLAYER.stepSmoothFrom) this.stepLag = THREE.MathUtils.clamp(this.stepLag - climb, -PLAYER.autostepHeight, PLAYER.autostepHeight);
    this.stepLag *= Math.exp(-PLAYER.stepSmoothRate * dt);

    this.prevPos.copy(this.currPos);
    this.currPos.set(this.currPos.x + m.x, this.currPos.y + m.y, this.currPos.z + m.z);
    this.body.setNextKinematicTranslation(this.currPos);
  }

  /** Places the camera, interpolated between the last two fixed steps. */
  applyToCamera(camera: THREE.Camera, alpha: number): void {
    camera.position.lerpVectors(this.prevPos, this.currPos, alpha);
    camera.position.y += this.eyeOffset + this.stepLag;
    if (this.seatK > 0) camera.position.lerp(this.seatAt, THREE.MathUtils.smoothstep(this.seatK, 0, 1));
    camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  get position(): THREE.Vector3 {
    return this.currPos;
  }

  /** Puts the player (feet) at a point, standing still: the fall safety net. */
  teleport(x: number, y: number, z: number): void {
    this.currPos.set(x, y + PLAYER.capsuleHalfHeight + PLAYER.capsuleRadius, z);
    this.prevPos.copy(this.currPos);
    this.velocity.set(0, 0, 0);
    this.stepLag = 0;
    this.seat = null;
    this.seatK = 0;
    this.body.setTranslation(this.currPos, true);
  }
}

/** Moves (v.x, v.z) towards (tx, tz) by at most `maxDelta`. */
function approach2d(v: THREE.Vector3, tx: number, tz: number, maxDelta: number): void {
  const dx = tx - v.x, dz = tz - v.z;
  const d = Math.hypot(dx, dz);
  if (d <= maxDelta || d === 0) { v.x = tx; v.z = tz; return; }
  v.x += (dx / d) * maxDelta;
  v.z += (dz / d) * maxDelta;
}
