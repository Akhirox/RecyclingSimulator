import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { Input } from '../core/input';
import type { FpsController } from './fpsController';
import type { BinField } from '../entities/bins';
import type { Shelter } from '../entities/shelter';
import type { GameState } from '../state/gameState';
import { LOCAL_PLAYER_ID, type CommandBus } from '../core/commands';
import { WORLD } from '../data/world';
import { PLAYER } from '../data/player';
import { binFootprint, canPlaceBin, moveBin, snap, shelterFootprint, shelterPosts, canPlaceShelter, moveShelter, type Rect } from '../systems/layout';

/** What can be moved: a bin (by id) or the shelter. */
const SHELTER = '__shelter';

interface Moving {
  /** Bin id, or SHELTER. */
  binId: string;
  orig: { x: number; z: number; rot: number };
  x: number;
  z: number;
  rot: number;
  valid: boolean;
}

const _eye = new THREE.Vector3();
const _dir = new THREE.Vector3();

/**
 * Yard layout (GDD § 3.4): look at a bin (or the shelter), F to pick it up, it follows the aim on a grid,
 * wheel rotates it by quarter turns, left click places it (green footprint), right click or F cancels.
 */
export class LayoutTool {
  private moving: Moving | null = null;
  private aimedBin: string | null = null;
  private readonly ghost: THREE.Mesh;
  private readonly ghostMat: THREE.MeshBasicMaterial;

  constructor(
    scene: THREE.Scene,
    private readonly physics: PhysicsWorld,
    private readonly input: Input,
    private readonly player: FpsController,
    private readonly bins: BinField,
    private readonly shelter: Shelter,
    private readonly state: GameState,
    private readonly commands: CommandBus,
  ) {
    this.ghostMat = new THREE.MeshBasicMaterial({ color: WORLD.layout.validColor, transparent: true, opacity: 0.35, depthWrite: false });
    this.ghost = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), this.ghostMat);
    this.ghost.visible = false;
    this.ghost.renderOrder = 2;
    scene.add(this.ghost);

    commands.register('moveBin', (c) => {
      if (moveBin(this.state, c.binId, c.x, c.z, c.rot)) {
        const b = this.state.bins.find((x) => x.id === c.binId)!;
        this.bins.setPose(b.id, b.x, b.z, b.rot);
      }
    });
    commands.register('moveShelter', (c) => {
      if (moveShelter(this.state, c.x, c.z, c.rot)) this.shelter.syncFromState(this.state);
    });
  }

  get isActive(): boolean {
    return this.moving !== null;
  }

  /** The bin (or the shelter) under the crosshair, when not moving one. */
  get aimed(): string | null {
    return this.aimedBin;
  }

  get aimedIsShelter(): boolean {
    return this.aimedBin === SHELTER;
  }

  /** Per rendered frame, only while playing. `canStart`: free hands, working hours. */
  frameUpdate(canStart: boolean): void {
    const inp = this.input;
    this.player.eyePosition(_eye);
    this.player.lookDirection(_dir);
    const m = this.moving;
    if (!m) {
      this.aimedBin = canStart ? this.raycastBin() : null;
      if (this.aimedBin && inp.wasPressed('KeyF')) this.start(this.aimedBin);
      return;
    }
    this.aimedBin = null;

    const wheel = inp.consumeWheel();
    if (wheel !== 0) m.rot = (((m.rot + Math.sign(wheel)) % 4) + 4) % 4;

    // Placement point: where the aim meets the ground, clamped to the reach.
    const L = WORLD.layout;
    let dist = L.maxReach;
    if (_dir.y < -1e-3) dist = Math.min(L.maxReach, -_eye.y / _dir.y);
    const hx = _eye.x + _dir.x * dist, hz = _eye.z + _dir.z * dist;
    m.x = snap(hx);
    m.z = snap(hz);
    let f: Rect;
    if (m.binId === SHELTER) {
      f = shelterFootprint(m.x, m.z, m.rot);
      m.valid = canPlaceShelter(this.state, m.x, m.z, m.rot) && !shelterPosts(m.x, m.z, m.rot).some((p) => this.playerInside(p));
      this.shelter.previewPose(m.x, m.z, m.rot);
    } else {
      f = binFootprint(m.x, m.z, m.rot);
      m.valid = canPlaceBin(this.state, m.binId, m.x, m.z, m.rot) && !this.playerInside(f);
      // The bin itself stays put (solid, its pit closed) until it is dropped: the ghost shows where it will go.
      // Moving the real bin (and its pit) under the aim used to open a hole under the player's feet.
    }
    this.ghost.visible = true;
    this.ghost.position.set((f.x0 + f.x1) / 2, 0.02, (f.z0 + f.z1) / 2);
    this.ghost.scale.set(f.x1 - f.x0, m.binId === SHELTER ? 0.02 : WORLD.bins.rimHeight, f.z1 - f.z0);
    this.ghostMat.color.setHex(m.valid ? L.validColor : L.invalidColor);

    if (inp.wasButtonPressed(0) && m.valid) {
      if (m.binId === SHELTER) this.commands.dispatch({ type: 'moveShelter', playerId: LOCAL_PLAYER_ID, x: m.x, z: m.z, rot: m.rot });
      else this.commands.dispatch({ type: 'moveBin', playerId: LOCAL_PLAYER_ID, binId: m.binId, x: m.x, z: m.z, rot: m.rot });
      this.finish();
    } else if (inp.wasButtonPressed(2) || inp.wasPressed('KeyF')) {
      this.cancel();
    }
  }

  /** Puts the bin back where it was (new day, screen opened...). */
  cancel(): void {
    const m = this.moving;
    if (!m) return;
    if (m.binId === SHELTER) this.shelter.setPose(m.orig.x, m.orig.z, m.orig.rot);
    else this.bins.setPose(m.binId, m.orig.x, m.orig.z, m.orig.rot);
    this.finish();
  }

  private start(binId: string): void {
    const b = binId === SHELTER ? this.state.shelter! : this.state.bins.find((x) => x.id === binId)!;
    this.moving = { binId, orig: { x: b.x, z: b.z, rot: b.rot }, x: b.x, z: b.z, rot: b.rot, valid: true };
    if (binId === SHELTER) this.shelter.setCollidersEnabled(false);
  }

  private finish(): void {
    const m = this.moving!;
    if (m.binId === SHELTER) {
      this.shelter.syncFromState(this.state);
    } else {
      const b = this.state.bins.find((x) => x.id === m.binId)!;
      this.bins.setPose(b.id, b.x, b.z, b.rot);
      this.bins.setCollidersEnabled(m.binId, true);
    }
    this.moving = null;
    this.ghost.visible = false;
  }

  private playerInside(f: Rect): boolean {
    const p = this.player.position;
    const r = PLAYER.capsuleRadius;
    return p.x + r > f.x0 && p.x - r < f.x1 && p.z + r > f.z0 && p.z - r < f.z1;
  }

  private raycastBin(): string | null {
    const R = this.physics.rapier;
    const ray = new R.Ray({ x: _eye.x, y: _eye.y, z: _eye.z }, { x: _dir.x, y: _dir.y, z: _dir.z });
    const hit = this.physics.world.castRay(ray, WORLD.layout.pickReach, true, undefined, undefined, this.player.playerCollider);
    if (!hit) return null;
    if (this.shelter.isCollider(hit.collider.handle)) return SHELTER;
    return this.bins.fromCollider(hit.collider.handle);
  }
}
