import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { Input } from '../core/input';
import type { FpsController } from './fpsController';
import type { DecorField } from '../entities/decorField';
import type { DecorPlaced, GameState } from '../state/gameState';
import { LOCAL_PLAYER_ID, type CommandBus } from '../core/commands';
import { DECOR, DECOR_ITEMS, type DecorKind } from '../data/decor';
import { PLAYER } from '../data/player';
import { Ghost } from '../render/ghost';
import { buildDecorModel } from '../entities/decorModels';
import { canPlaceDecor, decorAngle, decorHits, decorStock, nextInStock, snapDecor } from '../systems/decor';
import { fr } from '../i18n/fr';

interface Moving { id: string | null; kind: DecorKind; x: number; z: number; rot: number; valid: boolean }

const _eye = new THREE.Vector3(), _dir = new THREE.Vector3();

/**
 * Placing the decorations (GDD § 8.9): B takes one out of the stock (again: the next kind), the wheel turns it by
 * eighths, left click puts it down, right click cancels. Looking at one: F moves it, X stores it, E uses it.
 */
export class DecorTool {
  private moving: Moving | null = null;
  private aimed: DecorPlaced | null = null;
  private lastRot = 0;
  private readonly ghost: Ghost;

  constructor(
    scene: THREE.Scene,
    private readonly physics: PhysicsWorld,
    private readonly input: Input,
    private readonly player: FpsController,
    private readonly field: DecorField,
    private readonly state: GameState,
    private readonly commands: CommandBus,
    private readonly toast: (text: string) => void,
  ) {
    this.ghost = new Ghost(scene);
  }

  get isActive(): boolean {
    return this.moving !== null;
  }

  /** Takes one of this kind out of the stock. */
  start(kind: DecorKind): void {
    this.cancel();
    if (this.state.decor.placed.length >= DECOR.maxPlaced) return this.toast(fr.decor.full(DECOR.maxPlaced));
    if (decorStock(this.state, kind) > 0) this.begin({ id: null, kind, x: 0, z: 0, rot: this.lastRot, valid: false });
  }

  private begin(m: Moving): void {
    this.moving = m;
    if (m.id) this.field.setHidden(m.id, true);
    this.ghost.show(buildDecorModel(m.kind, true));
  }

  cancel(): void {
    if (!this.moving) return;
    if (this.moving.id) this.field.setHidden(this.moving.id, false);
    this.moving = null;
    this.ghost.show(null);
  }

  /** Per rendered frame, only while playing. `canStart`: free hands, working hours. `free`: E is not taken by something else. */
  frameUpdate(canStart: boolean, free: boolean): void {
    const inp = this.input;
    this.player.eyePosition(_eye);
    this.player.lookDirection(_dir);
    if (canStart && inp.wasPressed('KeyB')) {
      const next = nextInStock(this.state, this.moving?.id ? null : this.moving?.kind ?? null);
      if (next) this.start(next);
      else this.toast(fr.decor.empty);
      return;
    }
    const m = this.moving;
    if (!m) {
      this.aimed = canStart ? this.raycast() : null;
      const d = this.aimed;
      if (!d) return;
      if (inp.wasPressed('KeyF')) this.begin({ id: d.id, kind: d.kind, x: d.x, z: d.z, rot: d.rot, valid: true });
      else if (inp.wasPressed('KeyX')) this.commands.dispatch({ type: 'storeDecor', playerId: LOCAL_PLAYER_ID, decorId: d.id });
      else if (free && DECOR_ITEMS[d.kind].use && inp.wasPressed('KeyE')) this.commands.dispatch({ type: 'useDecor', playerId: LOCAL_PLAYER_ID, decorId: d.id });
      return;
    }
    this.aimed = null;
    const wheel = inp.consumeWheel();
    if (wheel !== 0) m.rot = (m.rot + Math.sign(wheel) + DECOR.rotSteps) % DECOR.rotSteps;
    let dist = DECOR.maxReach;
    if (_dir.y < -1e-3) dist = Math.min(dist, -_eye.y / _dir.y);
    m.x = snapDecor(_eye.x + _dir.x * dist);
    m.z = snapDecor(_eye.z + _dir.z * dist);
    m.valid = canPlaceDecor(this.state, m.id, m.kind, m) && !this.playerInside(m);
    this.ghost.root.position.set(m.x, 0.01, m.z);
    this.ghost.root.rotation.y = decorAngle(m.rot);
    this.ghost.setValid(m.valid);
    const pose = { x: m.x, z: m.z, rot: m.rot };
    if (inp.wasButtonPressed(0) && m.valid) {
      if (!m.id) this.lastRot = m.rot;
      const { id, kind } = m;
      if (id) this.cancel();
      if (id) this.commands.dispatch({ type: 'moveDecor', playerId: LOCAL_PLAYER_ID, decorId: id, ...pose });
      else {
        this.commands.dispatch({ type: 'placeDecor', playerId: LOCAL_PLAYER_ID, kind, ...pose });
        // More of the same in stock: keep placing.
        if (decorStock(this.state, kind) <= 0) this.cancel();
      }
    } else if (inp.wasPressed('KeyX') && m.id) {
      this.cancel();
      this.commands.dispatch({ type: 'storeDecor', playerId: LOCAL_PLAYER_ID, decorId: m.id });
    } else if (inp.wasButtonPressed(2) || (m.id && inp.wasPressed('KeyF'))) this.cancel();
  }

  /** Nothing is aimed at (another tool is out). */
  rest(): void {
    this.cancel();
    this.aimed = null;
  }

  prompt(): string | null {
    const t = fr.decor;
    if (this.player.seated) return t.stand;
    if (this.moving) return t.placing(t.names[this.moving.kind], !this.moving.id);
    return this.aimed ? t.pick(t.names[this.aimed.kind], t.use[this.aimed.kind] ?? '') : null;
  }

  private playerInside(m: Moving): boolean {
    const p = this.player.position, r = PLAYER.capsuleRadius;
    return decorHits(m.kind, m, { x0: p.x - r, z0: p.z - r, x1: p.x + r, z1: p.z + r });
  }

  private raycast(): DecorPlaced | null {
    const R = this.physics.rapier;
    const hit = this.physics.world.castRay(new R.Ray(_eye, _dir), DECOR.pickReach, true, undefined, undefined, this.player.playerCollider);
    const id = hit && this.field.fromCollider(hit.collider.handle);
    return (id && this.state.decor.placed.find((d) => d.id === id)) || null;
  }
}
