import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { Input } from '../core/input';
import type { FpsController } from './fpsController';
import type { BinField } from '../entities/bins';
import type { Shelter } from '../entities/shelter';
import type { MachineField } from '../entities/machines';
import type { GameState, MachineState } from '../state/gameState';
import { LOCAL_PLAYER_ID, type CommandBus } from '../core/commands';
import { WORLD } from '../data/world';
import { PLAYER } from '../data/player';
import { MACHINES, LINE } from '../data/machines';
import { binFootprint, canPlaceBin, moveBin, snap, shelterFootprint, shelterPosts, canPlaceShelter, moveShelter, type Rect } from '../systems/layout';
import { fr } from '../i18n/fr';
import { canPlaceMachine, machineFootprint, machinePorts, moveMachine, sellMachine, snapMachine, cycleSorterTarget } from '../systems/machines';

/** What can be moved: a bin, the shelter or a machine. */
type Target = { type: 'bin'; id: string } | { type: 'shelter' } | { type: 'machine'; id: string };

interface Moving {
  target: Target;
  orig: { x: number; z: number; rot: number };
  x: number;
  z: number;
  rot: number;
  /** Machines: mirrored (G). */
  mirror: boolean;
  valid: boolean;
  /** Machines: snapped onto another piece's end. */
  linked: boolean;
  /** Machines: X was pressed once, a second press within the delay sells it. */
  sellArmedUntil: number;
}

const _eye = new THREE.Vector3();
const _dir = new THREE.Vector3();
const SELL_CONFIRM_MS = 2500;

/**
 * Yard layout (GDD § 3.4): look at a bin, the shelter or a machine, F to pick it up; it follows the aim on a grid,
 * the wheel rotates it by quarter turns, left click places it (green footprint), right click or F cancels.
 * Machines also snap onto each other's ends, G mirrors them, X (twice) sells them back; E sets an optical sorter.
 */
export class LayoutTool {
  private moving: Moving | null = null;
  private aimedTarget: Target | null = null;
  private readonly ghost: THREE.Group;
  private readonly ghostBox: THREE.Mesh;
  private readonly ghostMat: THREE.MeshBasicMaterial;
  /** Machines: arrows at the input and the output, showing the flow. */
  private readonly arrows: THREE.Mesh[];
  private readonly arrowMat: THREE.MeshBasicMaterial;

  constructor(
    scene: THREE.Scene,
    private readonly physics: PhysicsWorld,
    private readonly input: Input,
    private readonly player: FpsController,
    private readonly bins: BinField,
    private readonly shelter: Shelter,
    private readonly machines: MachineField,
    private readonly state: GameState,
    private readonly commands: CommandBus,
    /** After a machine was moved, sold or set. */
    private readonly onMachinesChanged: (toast?: string) => void,
  ) {
    this.ghost = new THREE.Group();
    this.ghostMat = new THREE.MeshBasicMaterial({ color: WORLD.layout.validColor, transparent: true, opacity: 0.35, depthWrite: false });
    this.ghostBox = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), this.ghostMat);
    this.ghostBox.renderOrder = 2;
    this.ghost.add(this.ghostBox);
    // Flat arrow pointing to +X, 1.1 m long.
    const shape = new THREE.Shape();
    shape.moveTo(-0.55, -0.12).lineTo(0.15, -0.12).lineTo(0.15, -0.3).lineTo(0.55, 0).lineTo(0.15, 0.3).lineTo(0.15, 0.12).lineTo(-0.55, 0.12).closePath();
    const arrowGeo = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
    this.arrowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide });
    this.arrows = [0, 1].map(() => {
      const a = new THREE.Mesh(arrowGeo, this.arrowMat);
      a.renderOrder = 3;
      this.ghost.add(a);
      return a;
    });
    this.ghost.visible = false;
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
    commands.register('moveMachine', (c) => {
      if (moveMachine(this.state, c.machineId, c.x, c.z, c.rot, c.mirror)) this.onMachinesChanged();
    });
    commands.register('sellMachine', (c) => {
      const refund = sellMachine(this.state, c.machineId);
      if (refund > 0) this.onMachinesChanged(fr.machines.sold(fr.eur0(refund)));
    });
    commands.register('setSorter', (c) => {
      const mat = cycleSorterTarget(this.state, c.machineId);
      if (mat) this.onMachinesChanged(fr.machines.sorterSet(fr.materials[mat]));
    });
  }

  get isActive(): boolean {
    return this.moving !== null;
  }

  /** Whether something movable is under the crosshair (and not being moved). */
  get aimed(): boolean {
    return this.aimedTarget !== null;
  }

  get aimedIsShelter(): boolean {
    return this.aimedTarget?.type === 'shelter';
  }

  /** The machine under the crosshair, if any. */
  get aimedMachine(): MachineState | null {
    const t = this.aimedTarget;
    return t?.type === 'machine' ? this.state.machines.find((m) => m.id === t.id) ?? null : null;
  }

  /** The machine being moved, with its pose state (for the prompt). */
  get movingMachine(): { m: MachineState; linked: boolean; sellArmed: boolean } | null {
    const mv = this.moving, t = mv?.target;
    if (!mv || t?.type !== 'machine') return null;
    const m = this.state.machines.find((x) => x.id === t.id);
    return m ? { m, linked: mv.linked, sellArmed: performance.now() < mv.sellArmedUntil } : null;
  }

  /** Per rendered frame, only while playing. `canStart`: free hands, working hours. */
  frameUpdate(canStart: boolean): void {
    const inp = this.input;
    this.player.eyePosition(_eye);
    this.player.lookDirection(_dir);
    const m = this.moving;
    if (!m) {
      this.aimedTarget = canStart ? this.raycast() : null;
      const t = this.aimedTarget;
      if (t && inp.wasPressed('KeyF')) this.start(t);
      else if (t?.type === 'machine' && inp.wasPressed('KeyE') && this.aimedMachine?.kind === 'sorter') {
        this.commands.dispatch({ type: 'setSorter', playerId: LOCAL_PLAYER_ID, machineId: t.id });
      }
      return;
    }
    this.aimedTarget = null;
    const t = m.target;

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
    let height = WORLD.bins.rimHeight;
    if (t.type === 'shelter') {
      f = shelterFootprint(m.x, m.z, m.rot);
      m.valid = canPlaceShelter(this.state, m.x, m.z, m.rot) && !shelterPosts(m.x, m.z, m.rot).some((p) => this.playerInside(p));
      this.shelter.previewPose(m.x, m.z, m.rot);
      height = 0.02;
    } else if (t.type === 'bin') {
      f = binFootprint(m.x, m.z, m.rot);
      m.valid = canPlaceBin(this.state, t.id, m.x, m.z, m.rot) && !this.playerInside(f);
      // The bin itself stays put (solid, its pit closed) until it is dropped: the ghost shows where it will go.
      // Moving the real bin (and its pit) under the aim used to open a hole under the player's feet.
    } else {
      const piece = this.state.machines.find((x) => x.id === t.id)!;
      if (inp.wasPressed('KeyG') && MACHINES[piece.kind].mirrorable) m.mirror = !m.mirror;
      // Snap onto another piece's end when close.
      const sp = snapMachine(this.state, t.id, piece.kind, m.x, m.z, m.rot, m.mirror);
      m.x = sp.x;
      m.z = sp.z;
      m.linked = sp.linked;
      f = machineFootprint(piece.kind, m.x, m.z, m.rot, m.mirror);
      m.valid = canPlaceMachine(this.state, t.id, piece.kind, m.x, m.z, m.rot, m.mirror) && !this.playerInside(f);
      height = LINE.beltHeight;
      this.placeArrows(piece, m);
      if (inp.wasPressed('KeyX')) {
        if (performance.now() < m.sellArmedUntil) {
          this.cancel();
          this.commands.dispatch({ type: 'sellMachine', playerId: LOCAL_PLAYER_ID, machineId: t.id });
          return;
        }
        m.sellArmedUntil = performance.now() + SELL_CONFIRM_MS;
      }
    }
    for (const a of this.arrows) a.visible = t.type === 'machine';
    this.ghost.visible = true;
    this.ghostBox.position.set((f.x0 + f.x1) / 2, 0.02, (f.z0 + f.z1) / 2);
    this.ghostBox.scale.set(f.x1 - f.x0, height, f.z1 - f.z0);
    this.ghostMat.color.setHex(m.valid ? L.validColor : L.invalidColor);
    this.arrowMat.color.setHex(m.linked ? 0x6fe3ff : 0xffffff);

    if (inp.wasButtonPressed(0) && m.valid) {
      if (t.type === 'shelter') this.commands.dispatch({ type: 'moveShelter', playerId: LOCAL_PLAYER_ID, x: m.x, z: m.z, rot: m.rot });
      else if (t.type === 'bin') this.commands.dispatch({ type: 'moveBin', playerId: LOCAL_PLAYER_ID, binId: t.id, x: m.x, z: m.z, rot: m.rot });
      else this.commands.dispatch({ type: 'moveMachine', playerId: LOCAL_PLAYER_ID, machineId: t.id, x: m.x, z: m.z, rot: m.rot, mirror: m.mirror });
      this.finish();
    } else if (inp.wasButtonPressed(2) || inp.wasPressed('KeyF')) {
      this.cancel();
    }
  }

  /** Puts the bin (or the shelter) back where it was (new day, screen opened...). Machines never left. */
  cancel(): void {
    const m = this.moving;
    if (!m) return;
    if (m.target.type === 'shelter') this.shelter.setPose(m.orig.x, m.orig.z, m.orig.rot);
    else if (m.target.type === 'bin') this.bins.setPose(m.target.id, m.orig.x, m.orig.z, m.orig.rot);
    this.finish();
  }

  private start(t: Target): void {
    const b = t.type === 'shelter' ? this.state.shelter!
      : t.type === 'bin' ? this.state.bins.find((x) => x.id === t.id)!
        : this.state.machines.find((x) => x.id === t.id)!;
    const mirror = t.type === 'machine' ? (b as MachineState).mirror : false;
    this.moving = { target: t, orig: { x: b.x, z: b.z, rot: b.rot }, x: b.x, z: b.z, rot: b.rot, mirror, valid: true, linked: false, sellArmedUntil: 0 };
    if (t.type === 'shelter') this.shelter.setCollidersEnabled(false);
  }

  private finish(): void {
    const m = this.moving!;
    if (m.target.type === 'shelter') {
      this.shelter.syncFromState(this.state);
    } else if (m.target.type === 'bin') {
      const id = m.target.id;
      const b = this.state.bins.find((x) => x.id === id)!;
      this.bins.setPose(b.id, b.x, b.z, b.rot);
      this.bins.setCollidersEnabled(id, true);
    }
    this.moving = null;
    this.ghost.visible = false;
  }

  /** Arrows on the ghost: into the input, out of the output (the feeder's input is its mouth). */
  private placeArrows(piece: MachineState, m: Moving): void {
    const ports = machinePorts({ kind: piece.kind, x: m.x, z: m.z, rot: m.rot, mirror: m.mirror });
    const L = MACHINES[piece.kind].length;
    const out = ports.output;
    const inp = ports.input ?? { x: out.x - out.dx * L, z: out.z - out.dz * L, dx: out.dx, dz: out.dz };
    const y = LINE.beltHeight + 0.15;
    const put = (a: THREE.Mesh, p: { x: number; z: number; dx: number; dz: number }, back: number) => {
      a.position.set(p.x - p.dx * back, piece.kind === 'feeder' && a === this.arrows[0] ? 0.15 : y, p.z - p.dz * back);
      a.rotation.y = Math.atan2(-p.dz, p.dx);
    };
    // One just inside the input, one just past the output (where the items will drop or go on).
    put(this.arrows[0], inp, -0.7);
    put(this.arrows[1], out, -0.7);
  }

  private playerInside(f: Rect): boolean {
    const p = this.player.position;
    const r = PLAYER.capsuleRadius;
    return p.x + r > f.x0 && p.x - r < f.x1 && p.z + r > f.z0 && p.z - r < f.z1;
  }

  private raycast(): Target | null {
    const R = this.physics.rapier;
    const ray = new R.Ray({ x: _eye.x, y: _eye.y, z: _eye.z }, { x: _dir.x, y: _dir.y, z: _dir.z });
    const hit = this.physics.world.castRay(ray, WORLD.layout.pickReach, true, undefined, undefined, this.player.playerCollider);
    if (!hit) return null;
    const h = hit.collider.handle;
    if (this.shelter.isCollider(h)) return { type: 'shelter' };
    const machine = this.machines.fromCollider(h);
    if (machine) return { type: 'machine', id: machine };
    const bin = this.bins.fromCollider(h);
    return bin ? { type: 'bin', id: bin } : null;
  }
}
