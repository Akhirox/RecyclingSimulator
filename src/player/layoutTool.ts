import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { Input } from '../core/input';
import type { FpsController } from './fpsController';
import type { BinField } from '../entities/bins';
import type { GameState } from '../state/gameState';
import { LOCAL_PLAYER_ID, type CommandBus } from '../core/commands';
import { WORLD } from '../data/world';
import { PLAYER } from '../data/player';
import { binFootprint, canPlaceBin, moveBin, snap, type Rect } from '../systems/layout';

interface Moving {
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
 * Yard layout (GDD § 3.4): look at a bin, F to pick it up, it follows the aim on a grid,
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
    private readonly state: GameState,
    private readonly commands: CommandBus,
  ) {
    this.ghostMat = new THREE.MeshBasicMaterial({ color: WORLD.layout.validColor, transparent: true, opacity: 0.35, depthWrite: false });
    this.ghost = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.ghostMat);
    this.ghost.visible = false;
    this.ghost.renderOrder = 2;
    scene.add(this.ghost);

    commands.register('moveBin', (c) => {
      if (moveBin(this.state, c.binId, c.x, c.z, c.rot)) {
        const b = this.state.bins.find((x) => x.id === c.binId)!;
        this.bins.setPose(b.id, b.x, b.z, b.rot);
      }
    });
  }

  get isActive(): boolean {
    return this.moving !== null;
  }

  /** The bin under the crosshair (when not moving one). */
  get aimed(): string | null {
    return this.aimedBin;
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
    const f = binFootprint(m.x, m.z, m.rot);
    m.valid = canPlaceBin(this.state, m.binId, m.x, m.z, m.rot) && !this.playerInside(f);
    this.bins.previewPose(m.binId, m.x, m.z, m.rot);
    this.ghost.visible = true;
    this.ghost.position.set((f.x0 + f.x1) / 2, 0.03, (f.z0 + f.z1) / 2);
    this.ghost.scale.set(f.x1 - f.x0, 1, f.z1 - f.z0);
    this.ghostMat.color.setHex(m.valid ? L.validColor : L.invalidColor);

    if (inp.wasButtonPressed(0) && m.valid) {
      this.commands.dispatch({ type: 'moveBin', playerId: LOCAL_PLAYER_ID, binId: m.binId, x: m.x, z: m.z, rot: m.rot });
      this.finish();
    } else if (inp.wasButtonPressed(2) || inp.wasPressed('KeyF')) {
      this.cancel();
    }
  }

  /** Puts the bin back where it was (new day, screen opened...). */
  cancel(): void {
    const m = this.moving;
    if (!m) return;
    this.bins.setPose(m.binId, m.orig.x, m.orig.z, m.orig.rot);
    this.finish();
  }

  private start(binId: string): void {
    const b = this.state.bins.find((x) => x.id === binId)!;
    this.moving = { binId, orig: { x: b.x, z: b.z, rot: b.rot }, x: b.x, z: b.z, rot: b.rot, valid: true };
    this.bins.setCollidersEnabled(binId, false);
  }

  private finish(): void {
    const m = this.moving!;
    const b = this.state.bins.find((x) => x.id === m.binId)!;
    this.bins.setPose(b.id, b.x, b.z, b.rot);
    this.bins.setCollidersEnabled(m.binId, true);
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
    return hit ? this.bins.fromCollider(hit.collider.handle) : null;
  }
}
