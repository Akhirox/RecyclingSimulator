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

/** Another item of the same material, stuck to the first by the cluster grip (GDD § 9.1). */
interface Extra {
  item: Item;
  /** Index in CARRY.clusterSlots. */
  slotId: number;
  /** Its place around the first one, in the player's frame: right, up, forward (m). */
  slot: THREE.Vector3;
  relRot: THREE.Quaternion;
  /** How long it has been too far from its place (s). */
  farTime: number;
}

interface Held {
  extras: Extra[];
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
const _slot = new THREE.Vector3();

/**
 * Grab / carry / throw / rotate (GDD § 9). The held item follows a point in front of the camera
 * through a damped spring on its velocity, limited by a max force: heavy items lag and sag.
 */
export class CarrySystem {
  /** Item under the crosshair, within reach (or null). */
  aimed: Item | null = null;
  /** Speed factor at max carry mass (the trolley upgrade raises it). */
  minSpeedFactor = CARRY.minSpeedFactor;
  /** Player modules: force factor, grab distance (m), items held besides the first, their total mass (kg). */
  force = 1;
  reach = CARRY.reach;
  cluster = 0;
  clusterMaxKg = CARRY.maxCarryMassKg;
  /** Told about each item let go: thrown or dropped. */
  onLetGo: ((item: Item, thrown: boolean) => void) | null = null;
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

  /** Whether the player holds this item (first one or stuck to it). */
  isHeld = (item: Item): boolean => !!this.held && (this.held.item === item || this.held.extras.some((e) => e.item === item));

  /** Everything held, the first one first. */
  get heldItems(): Item[] {
    return this.held ? [this.held.item, ...this.held.extras.map((e) => e.item)] : [];
  }

  /** The item under the crosshair would stick to the one held. */
  get canCluster(): boolean {
    const h = this.held, a = this.aimed;
    if (!h || !a || this.cluster <= h.extras.length || a.def.find || h.item.def.find || a.def.composite || h.item.def.composite) return false;
    return a.def.material === h.item.def.material && this.heldKg + a.def.massKg <= this.clusterMaxKg;
  }

  private get heldKg(): number {
    return this.heldItems.reduce((s, it) => s + it.def.massKg, 0);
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
      // Cluster grip: sweeping the crosshair over items of the same material picks them up too.
      if (this.canCluster && this.chargeTime === null) this.commands.dispatch({ type: 'grab', playerId, itemId: this.aimed!.id });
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
    if (!this.items.get(h.item.id)) { this.drop(false); return; }
    h.extras = h.extras.filter((e) => this.items.get(e.item.id));

    // Target position: a far item (magnetic grip) is pulled in to arm's length.
    this.player.eyePosition(_eye);
    this.player.lookDirection(_dir);
    if (h.distance > CARRY.holdDistanceMax) h.distance = Math.max(CARRY.holdDistanceMax, h.distance - CARRY.pullSpeed * dt);
    _target.copy(_eye).addScaledVector(_dir, h.distance);

    _qYaw.setFromAxisAngle(UP, this.player.yaw);
    _qSpin.setFromAxisAngle(UP, (h.rotSteps * CARRY.rotateStepDeg * Math.PI) / 180);
    _qT.copy(_qYaw).multiply(_qSpin).multiply(h.relRot);
    const err = this.drive(h.item, _target, _qT, dt);
    for (const e of h.extras) {
      _slot.copy(e.slot).applyQuaternion(_qYaw).add(_target);
      _qT.copy(_qYaw).multiply(e.relRot);
      // One that stays stuck behind something lets go, the others stay in hand.
      e.farTime = this.drive(e.item, _slot, _qT, dt) > CARRY.breakDistance ? e.farTime + dt : 0;
    }
    const lost = h.extras.filter((e) => e.farTime > CARRY.extraBreakTimeS);
    if (lost.length > 0) {
      h.extras = h.extras.filter((e) => !lost.includes(e));
      for (const e of lost) { this.setGroups(e.item, ITEM_GROUPS); this.onLetGo?.(e.item, false); }
      this.updateSpeed();
    }

    // Drop if stuck far from the hold point (behind a wall, under a pile...).
    h.farTime = err > CARRY.breakDistance ? h.farTime + dt : 0;
    if (h.farTime > CARRY.breakTimeS) this.drop(false);
  }

  /** Damped spring towards a place and an orientation, limited by the player's force. Returns the distance left. */
  private drive(item: Item, target: THREE.Vector3, rot: THREE.Quaternion, dt: number): number {
    const body = item.body, mass = item.def.massKg;
    // Linear: desired velocity, reached with a mass-limited acceleration.
    const t = body.translation();
    const errX = target.x - t.x, errY = target.y - t.y, errZ = target.z - t.z;
    const err = Math.hypot(errX, errY, errZ);
    _v.set(errX, errY, errZ).multiplyScalar(CARRY.linearStiffness).add(this.player.currentVelocity);
    // Against other items, a hand's push, not a bulldozer's.
    const touching = this.touchesItems(body);
    const top = touching ? CARRY.contactHoldSpeed : CARRY.maxHoldSpeed;
    if (_v.length() > top) _v.setLength(top);
    const lv = body.linvel();
    _dv.set(_v.x - lv.x, _v.y - lv.y - PHYSICS.gravity * dt, _v.z - lv.z);
    const maxDv = maxCarryAccel(mass) * this.force * dt * (touching ? CARRY.contactForceFactor : 1);
    if (_dv.length() > maxDv) _dv.setLength(maxDv);
    body.setLinvel({ x: lv.x + _dv.x, y: lv.y + _dv.y, z: lv.z + _dv.z }, true);

    // Angular spring towards the orientation.
    const r = body.rotation();
    _q.set(r.x, r.y, r.z, r.w).invert().premultiply(rot); // qErr = qT * conj(qCur)
    if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w);
    const angle = 2 * Math.acos(Math.min(1, _q.w));
    const s = Math.sqrt(Math.max(1e-9, 1 - _q.w * _q.w));
    const k = angle * CARRY.angularStiffness;
    const av = body.angvel();
    _dv.set((_q.x / s) * k - av.x, (_q.y / s) * k - av.y, (_q.z / s) * k - av.z);
    const maxDw = maxCarryAngularAccel(mass) * dt;
    if (_dv.length() > maxDw) _dv.setLength(maxDw);
    body.setAngvel({ x: av.x + _dv.x, y: av.y + _dv.y, z: av.z + _dv.z }, true);
    return err;
  }

  /** Whether the held item is in contact with another loose item. */
  private touchesItems(body: RAPIER.RigidBody): boolean {
    const world = this.physics.world;
    let hit = false;
    for (let i = 0; i < body.numColliders(); i++) {
      const c = body.collider(i);
      // Neighbours first, then the contacts: no call back into the physics from inside its own callback.
      const near: RAPIER.Collider[] = [];
      world.contactPairsWith(c, (o: RAPIER.Collider | null) => { if (o) near.push(o); });
      for (const o of near) {
        const it = this.items.fromCollider(o.handle);
        const other = o.parent();
        if (!other || other.handle === body.handle || !other.isDynamic() || (it && this.isHeld(it))) continue;
        world.contactPair(c, o, (m) => { if (m.numContacts() > 0) hit = true; });
        if (hit) return true;
      }
    }
    return hit;
  }

  private grab(itemId: number): void {
    if (this.grabCooldown > 0) return;
    const item = this.items.get(itemId);
    if (!item || !canCarry(item.def.massKg)) return;
    if (this.held) {
      if (!this.isHeld(item)) this.stick(this.held, item);
      return;
    }
    this.player.eyePosition(_eye);
    const t = item.body.translation();
    const distance = THREE.MathUtils.clamp(_eye.distanceTo(_v.set(t.x, t.y, t.z)), CARRY.holdDistanceMin, this.reach);
    const r = item.body.rotation();
    _qYaw.setFromAxisAngle(UP, this.player.yaw);
    const relRot = _qYaw.clone().invert().multiply(new THREE.Quaternion(r.x, r.y, r.z, r.w));
    this.setGroups(item, HELD_GROUPS);
    item.body.wakeUp();
    this.held = { item, extras: [], distance, relRot, rotSteps: 0, farTime: 0 };
    this.updateSpeed();
  }

  /** Cluster grip: one more item of the same material sticks around the first one. */
  private stick(h: Held, item: Item): void {
    if (item.def.composite || h.item.def.composite) return;
    if (h.extras.length >= this.cluster || item.def.material !== h.item.def.material || this.heldKg + item.def.massKg > this.clusterMaxKg) return;
    const slotId = CARRY.clusterSlots.findIndex((_, i) => !h.extras.some((e) => e.slotId === i));
    if (slotId < 0) return;
    const [x, y, z] = CARRY.clusterSlots[slotId];
    const r = item.body.rotation();
    _qYaw.setFromAxisAngle(UP, this.player.yaw);
    const relRot = _qYaw.clone().invert().multiply(new THREE.Quaternion(r.x, r.y, r.z, r.w));
    this.setGroups(item, HELD_GROUPS);
    item.body.wakeUp();
    h.extras.push({ item, slotId, slot: new THREE.Vector3(x, y, -z), relRot, farTime: 0 });
    this.updateSpeed();
  }

  private updateSpeed(): void {
    this.player.speedFactor = this.held ? carrySpeedFactor(this.heldKg, this.minSpeedFactor) : 1;
  }

  private release(): void {
    this.drop(false);
  }

  private throw(charge: number): void {
    const h = this.held;
    if (!h) return;
    const all = this.heldItems;
    this.drop(true);
    this.grabCooldown = CARRY.regrabCooldownS;
    this.player.lookDirection(_dir);
    _dir.y += CARRY.throwUpBias;
    _dir.normalize();
    // Thrown together, they fly together: the speed of the heaviest.
    const speed = throwSpeed(Math.max(...all.map((i) => i.def.massKg)), charge) * this.force;
    const pv = this.player.currentVelocity;
    for (const it of all) {
      // Faster than a bare-arm throw: thin walls need continuous detection.
      if (speed > CARRY.maxThrowSpeed) it.body.enableCcd(true);
      it.body.setLinvel({ x: _dir.x * speed + pv.x, y: _dir.y * speed + pv.y, z: _dir.z * speed + pv.z }, true);
    }
  }

  private drop(thrown: boolean): void {
    const h = this.held;
    if (!h) return;
    const all = this.heldItems;
    this.held = null;
    this.chargeTime = null;
    this.updateSpeed();
    for (const it of all) {
      if (!this.items.get(it.id)) continue;
      this.setGroups(it, ITEM_GROUPS);
      this.onLetGo?.(it, thrown);
    }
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
      ray, this.reach, true, undefined, AIM_GROUPS, this.player.playerCollider, heldBody,
      (c) => {
        const it = this.items.fromCollider(c.handle);
        return !it || !this.isHeld(it);
      },
    );
    if (!hit) return null;
    return this.items.fromCollider(hit.collider.handle) ?? null;
  }
}
