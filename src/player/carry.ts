import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { ItemManager, Item } from '../entities/items';
import type { FpsController } from './fpsController';
import type { Input } from '../core/input';
import { type CommandBus, LOCAL_PLAYER_ID } from '../core/commands';
import { CARRY } from '../data/carry';
import { PHYSICS } from '../data/physics';
import { ITEM_GROUPS, AIM_GROUPS, HELD_GROUPS } from '../physics/groups';
import { canCarry, carrySpeedFactor, maxCarryAccel, maxCarryAngularAccel, throwSpeed, throwCharge } from '../systems/carry';

interface Held {
  item: Item;
  distance: number;
  /** Item orientation relative to the player's yaw at grab time. */
  relRot: THREE.Quaternion;
  rotSteps: number;
  farTime: number;
}

const UP = new THREE.Vector3(0, 1, 0);

// Scratch objects (no allocation per frame).
const _eye = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _target = new THREE.Vector3();
const _v = new THREE.Vector3();
const _dv = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qYaw = new THREE.Quaternion();
const _qT = new THREE.Quaternion();
const _qSpin = new THREE.Quaternion();

/**
 * Grab / carry / throw / rotate (GDD § 9). The held item follows a point in front of the camera
 * through a damped spring on its velocity, limited by a max force: heavy items lag and sag.
 */
export class CarrySystem {
  /** Item under the crosshair, within reach (or null). */
  aimed: Item | null = null;
  /** Speed factor at max carry mass (the trolley upgrade raises it). */
  minSpeedFactor = CARRY.minSpeedFactor;
  private held: Held | null = null;
  /** Time left (s) before a grab is allowed again (set by a throw). */
  private grabCooldown = 0;
  /** Time the right button has been held while carrying (s), or null when not charging. */
  private chargeTime: number | null = null;

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly items: ItemManager,
    private readonly player: FpsController,
    private readonly input: Input,
    private readonly commands: CommandBus,
  ) {
    commands.register('grab', (c) => this.grab(c.itemId));
    commands.register('release', () => this.release());
    commands.register('throw', (c) => this.throw(c.charge));
    commands.register('rotateHeld', (c) => { if (this.held) this.held.rotSteps += c.steps; });
  }

  get heldItem(): Item | null {
    return this.held?.item ?? null;
  }

  /** Throw gauge charge 0..1, or null when not charging. */
  get throwChargeLevel(): number | null {
    return this.chargeTime === null ? null : throwCharge(this.chargeTime);
  }

  /** Per rendered frame: aim raycast and mouse input → commands. */
  frameUpdate(camera: THREE.Camera, frameDt = 0): void {
    this.aimed = this.raycast(camera);
    const inp = this.input;
    const playerId = LOCAL_PLAYER_ID;

    if (!this.held) {
      if (this.grabCooldown <= 0 && inp.isButtonDown(0) && this.aimed && canCarry(this.aimed.def.massKg)) {
        this.commands.dispatch({ type: 'grab', playerId, itemId: this.aimed.id });
      }
    } else {
      // Right click: hold to charge, release to throw.
      if (inp.wasButtonPressed(2)) this.chargeTime = 0;
      else if (this.chargeTime !== null && inp.isButtonDown(2)) this.chargeTime += frameDt;
      if (this.chargeTime !== null && !inp.isButtonDown(2)) {
        const charge = throwCharge(this.chargeTime);
        this.chargeTime = null;
        this.commands.dispatch({ type: 'throw', playerId, charge });
      } else if (!inp.isButtonDown(0)) {
        this.chargeTime = null;
        this.commands.dispatch({ type: 'release', playerId });
      }
      const wheel = inp.consumeWheel();
      if (wheel !== 0 && this.held) this.commands.dispatch({ type: 'rotateHeld', playerId, steps: wheel });
    }
    if (!this.held) inp.consumeWheel();
  }

  /** Fixed rate: drive the held item towards the hold point. */
  fixedUpdate(dt: number): void {
    this.grabCooldown = Math.max(0, this.grabCooldown - dt);
    const h = this.held;
    if (!h) return;
    const body = h.item.body;
    if (!this.items.get(h.item.id)) { this.drop(); return; }
    const mass = h.item.def.massKg;

    // Target position.
    this.player.eyePosition(_eye);
    this.player.lookDirection(_dir);
    _target.copy(_eye).addScaledVector(_dir, h.distance);

    // Linear spring: desired velocity, reached with a mass-limited acceleration.
    const t = body.translation();
    const errX = _target.x - t.x, errY = _target.y - t.y, errZ = _target.z - t.z;
    const err = Math.hypot(errX, errY, errZ);
    _v.set(errX, errY, errZ).multiplyScalar(CARRY.linearStiffness).add(this.player.currentVelocity);
    // Against other items, a hand's push, not a bulldozer's.
    const touching = this.touchesItems(body);
    const top = touching ? CARRY.contactHoldSpeed : CARRY.maxHoldSpeed;
    if (_v.length() > top) _v.setLength(top);
    const lv = body.linvel();
    _dv.set(_v.x - lv.x, _v.y - lv.y - PHYSICS.gravity * dt, _v.z - lv.z);
    const maxDv = maxCarryAccel(mass) * dt * (touching ? CARRY.contactForceFactor : 1);
    if (_dv.length() > maxDv) _dv.setLength(maxDv);
    body.setLinvel({ x: lv.x + _dv.x, y: lv.y + _dv.y, z: lv.z + _dv.z }, true);

    // Angular spring towards: yaw × wheel rotation × relative orientation.
    _qYaw.setFromAxisAngle(UP, this.player.yaw);
    _qSpin.setFromAxisAngle(UP, (h.rotSteps * CARRY.rotateStepDeg * Math.PI) / 180);
    _qT.copy(_qYaw).multiply(_qSpin).multiply(h.relRot);
    const r = body.rotation();
    _q.set(r.x, r.y, r.z, r.w).invert().premultiply(_qT); // qErr = qT * conj(qCur)
    if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w);
    const angle = 2 * Math.acos(Math.min(1, _q.w));
    const s = Math.sqrt(Math.max(1e-9, 1 - _q.w * _q.w));
    const k = angle * CARRY.angularStiffness;
    const wx = (_q.x / s) * k, wy = (_q.y / s) * k, wz = (_q.z / s) * k;
    const av = body.angvel();
    _dv.set(wx - av.x, wy - av.y, wz - av.z);
    const maxDw = maxCarryAngularAccel(mass) * dt;
    if (_dv.length() > maxDw) _dv.setLength(maxDw);
    body.setAngvel({ x: av.x + _dv.x, y: av.y + _dv.y, z: av.z + _dv.z }, true);

    // Drop if stuck far from the hold point (behind a wall, under a pile...).
    h.farTime = err > CARRY.breakDistance ? h.farTime + dt : 0;
    if (h.farTime > CARRY.breakTimeS) this.drop();
  }

  /** Whether the held item is in contact with another loose item. */
  private touchesItems(body: RAPIER.RigidBody): boolean {
    const world = this.physics.world;
    let hit = false;
    for (let i = 0; i < body.numColliders() && !hit; i++) {
      const c = body.collider(i);
      world.contactPairsWith(c, (o) => {
        if (hit || o.parent()?.handle === body.handle || !o.parent()?.isDynamic()) return;
        world.contactPair(c, o, (m) => { if (m.numContacts() > 0) hit = true; });
      });
    }
    return hit;
  }

  private grab(itemId: number): void {
    if (this.held || this.grabCooldown > 0) return;
    const item = this.items.get(itemId);
    if (!item || !canCarry(item.def.massKg)) return;
    this.player.eyePosition(_eye);
    const t = item.body.translation();
    const distance = THREE.MathUtils.clamp(_eye.distanceTo(_v.set(t.x, t.y, t.z)), CARRY.holdDistanceMin, CARRY.holdDistanceMax);
    const r = item.body.rotation();
    _qYaw.setFromAxisAngle(UP, this.player.yaw);
    const relRot = _qYaw.clone().invert().multiply(new THREE.Quaternion(r.x, r.y, r.z, r.w));
    this.setGroups(item, HELD_GROUPS);
    item.body.wakeUp();
    this.held = { item, distance, relRot, rotSteps: 0, farTime: 0 };
    this.player.speedFactor = carrySpeedFactor(item.def.massKg, this.minSpeedFactor);
  }

  private release(): void {
    this.drop();
  }

  private throw(charge: number): void {
    const h = this.held;
    if (!h) return;
    this.drop();
    this.grabCooldown = CARRY.regrabCooldownS;
    this.player.lookDirection(_dir);
    _dir.y += CARRY.throwUpBias;
    _dir.normalize();
    const speed = throwSpeed(h.item.def.massKg, charge);
    const pv = this.player.currentVelocity;
    h.item.body.setLinvel({ x: _dir.x * speed + pv.x, y: _dir.y * speed + pv.y, z: _dir.z * speed + pv.z }, true);
  }

  private drop(): void {
    const h = this.held;
    if (!h) return;
    this.held = null;
    this.chargeTime = null;
    this.player.speedFactor = 1;
    if (this.items.get(h.item.id)) this.setGroups(h.item, ITEM_GROUPS);
  }

  private setGroups(item: Item, g: number): void {
    for (let i = 0; i < item.body.numColliders(); i++) item.body.collider(i).setCollisionGroups(g);
  }

  private raycast(camera: THREE.Camera): Item | null {
    const R = this.physics.rapier;
    camera.getWorldDirection(_dir);
    const o = camera.position;
    const ray = new R.Ray({ x: o.x, y: o.y, z: o.z }, { x: _dir.x, y: _dir.y, z: _dir.z });
    const heldBody = this.held?.item.body;
    const hit = this.physics.world.castRay(
      ray, CARRY.reach, true, undefined, AIM_GROUPS, this.player.playerCollider, heldBody,
    );
    if (!hit) return null;
    return this.items.fromCollider(hit.collider.handle) ?? null;
  }
}
