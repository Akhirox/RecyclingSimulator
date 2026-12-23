import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { Input } from '../core/input';
import type { FpsController } from './fpsController';
import type { BinField } from '../entities/bins';
import type { MachineField } from '../entities/machines';
import type { GameState, MachineState } from '../state/gameState';
import { LOCAL_PLAYER_ID, type CommandBus } from '../core/commands';
import { WORLD } from '../data/world';
import { PLAYER } from '../data/player';
import { MACHINES, MACHINE_ORDER, LINE, isLinePiece, type MachineKind } from '../data/machines';
import type { ItemId } from '../data/items';
import { Ghost } from '../render/ghost';
import { emptyHopper } from '../systems/crusher';
import { cycleSplit, nextTierPrice, setLineStopped, toggleStop, upgradePiece } from '../systems/line';
import { binFootprint, canPlaceBin, moveBin, snap, type Rect } from '../systems/layout';
import { openDocks } from '../systems/docks';
import { profileOf } from '../systems/team';
import { fr } from '../i18n/fr';
import {
  canPlaceMachine, machineFootprint, machinePorts, moveMachine, snapMachine, cycleSorterTarget, cycleRobotFilter, toggleOverflow, placeMachine, storeMachine,
  stockOf, stockTier, receiverPose, tierOf, toWorld,
} from '../systems/machines';

/** What can be moved: a bin, a placed machine, or a new piece taken from the inventory. */
type Target = { type: 'bin'; id: string } | { type: 'machine'; id: string } | { type: 'new'; kind: MachineKind };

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
}

const _eye = new THREE.Vector3();
const _dir = new THREE.Vector3();
/** Hotbar keys: slot i holds MACHINE_ORDER[i]. */
export const HOTBAR_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'];

/**
 * Yard layout (GDD § 3.4): look at a bin or a machine, F to pick it up; it follows the aim on a grid,
 * the wheel rotates it by quarter turns, left click places it (green footprint), right click or F cancels.
 * Machines come from the inventory (keys 1–0), snap onto each other's ends, G mirrors them, X puts them back in the
 * inventory; E sets a sorter or a splitter, N stops and restarts (held: the whole line), U buys a speed tier. The receiving floor has a single spot, on the unloading zone.
 */
export class LayoutTool {
  private moving: Moving | null = null;
  private aimedTarget: Target | null = null;
  private readonly ghost: Ghost;
  /** What the ghost shows now (kind, side, tier or material). */
  private ghostKey = '';
  /** N held on a machine: since when (ms), and what the first press did. */
  private holdingStop: { id: string; since: number; stopped: boolean } | null = null;
  /** What was inside a crusher put away. */
  onSpill: ((ids: ItemId[], at: MachineState) => void) | null = null;
  /** Machines: arrows at the input and the output(s), showing the flow. */
  private readonly arrows: THREE.Mesh[];
  private readonly arrowMat: THREE.MeshBasicMaterial;
  /** Rotation and mirroring kept between pieces placed in a row. */
  private lastRot = 0;
  private lastMirror = false;

  constructor(
    scene: THREE.Scene,
    private readonly physics: PhysicsWorld,
    private readonly input: Input,
    private readonly player: FpsController,
    private readonly bins: BinField,
    private readonly machines: MachineField,
    private readonly state: GameState,
    private readonly commands: CommandBus,
    /** After a machine was placed, moved, put away or set. */
    private readonly onMachinesChanged: (toast?: string) => void,
  ) {
    this.ghost = new Ghost(scene);
    // Flat arrow pointing to +X, 1.1 m long.
    const shape = new THREE.Shape();
    shape.moveTo(-0.55, -0.12).lineTo(0.15, -0.12).lineTo(0.15, -0.3).lineTo(0.55, 0).lineTo(0.15, 0.3).lineTo(0.15, 0.12).lineTo(-0.55, 0.12).closePath();
    const arrowGeo = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
    this.arrowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide });
    this.arrows = [0, 1, 2].map(() => {
      const a = new THREE.Mesh(arrowGeo, this.arrowMat);
      a.renderOrder = 4;
      a.visible = false;
      scene.add(a);
      return a;
    });
    commands.register('moveBin', (c) => {
      if (moveBin(this.state, c.binId, c.x, c.z, c.rot)) {
        const b = this.state.bins.find((x) => x.id === c.binId)!;
        this.bins.setPose(b.id, b.x, b.z, b.rot);
      }
    });
    commands.register('moveMachine', (c) => {
      if (moveMachine(this.state, c.machineId, c.x, c.z, c.rot, c.mirror)) this.onMachinesChanged();
    });
    commands.register('placeMachine', (c) => {
      if (placeMachine(this.state, c.kind, c.x, c.z, c.rot, c.mirror)) {
        this.liftPlayerOff(c.kind, c.x, c.z, c.rot, c.mirror);
        this.onMachinesChanged();
      }
    });
    commands.register('storeMachine', (c) => {
      const m = this.state.machines.find((x) => x.id === c.machineId), inside = m ? emptyHopper(m) : [];
      const kind = storeMachine(this.state, c.machineId);
      if (kind) this.onMachinesChanged(fr.machines.stored(fr.machines.names[kind], (MACHINE_ORDER.indexOf(kind) + 1) % 10));
      if (m && inside.length > 0) this.onSpill?.(inside, m);
    });
    commands.register('setSorter', (c) => {
      const mat = cycleSorterTarget(this.state, c.machineId);
      if (mat) this.onMachinesChanged(fr.machines.sorterSet(fr.materials[mat]));
    });
    commands.register('setOverflow', (c) => {
      const open = toggleOverflow(this.state, c.machineId);
      if (open !== null) this.onMachinesChanged(open ? fr.machines.overflowOpen : fr.machines.overflowClosed);
    });
    commands.register('setSplitter', (c) => {
      const mode = cycleSplit(this.state, c.machineId);
      if (mode) this.onMachinesChanged(fr.line.splitSet(fr.line.split[mode]));
    });
    commands.register('toggleMachine', (c) => {
      const stopped = toggleStop(this.state, c.machineId);
      const name = this.nameOf(c.machineId);
      if (stopped !== null) this.onMachinesChanged(stopped ? fr.line.stopped(name) : fr.line.started(name));
    });
    commands.register('stopLine', (c) => {
      const n = setLineStopped(this.state, c.machineId, c.stopped);
      if (n > 0) this.onMachinesChanged(c.stopped ? fr.line.allStopped(n) : fr.line.allStarted(n));
    });
    commands.register('upgradeMachine', (c) => {
      const m = this.state.machines.find((x) => x.id === c.machineId);
      const price = m && isLinePiece(m.kind) ? nextTierPrice(m.kind, tierOf(m)) : null;
      if (!m) return;
      if (price === null) this.onMachinesChanged(fr.line.maxTier);
      else if (!upgradePiece(this.state, m.id)) this.onMachinesChanged(fr.line.noCash(fr.eur0(price)));
      else this.onMachinesChanged(fr.line.upgraded(fr.machines.names[m.kind], fr.line.tier(tierOf(m))));
    });
    commands.register('setRobot', (c) => {
      const f = cycleRobotFilter(this.state, c.machineId);
      const m = this.state.machines.find((x) => x.id === c.machineId);
      if (f && m) this.onMachinesChanged(fr.machines.robotSet(profileOf(this.state, m).name, fr.robots.filters[f]));
    });
  }

  private nameOf(id: string): string {
    return fr.machines.names[this.state.machines.find((m) => m.id === id)?.kind ?? 'belt'];
  }

  get isActive(): boolean {
    return this.moving !== null;
  }

  /** Whether something movable is under the crosshair (and not being moved). */
  get aimed(): boolean {
    return this.aimedTarget !== null;
  }

  /** The machine under the crosshair, if any. */
  get aimedMachine(): MachineState | null {
    const t = this.aimedTarget;
    return t?.type === 'machine' ? this.state.machines.find((m) => m.id === t.id) ?? null : null;
  }

  /** The machine being moved or placed, with its pose state (for the prompt and the hotbar). */
  get movingMachine(): { kind: MachineKind; isNew: boolean; linked: boolean; valid: boolean } | null {
    const mv = this.moving, t = mv?.target;
    if (!mv || !t) return null;
    if (t.type === 'new') return { kind: t.kind, isNew: true, linked: mv.linked, valid: mv.valid };
    if (t.type !== 'machine') return null;
    const m = this.state.machines.find((x) => x.id === t.id);
    return m ? { kind: m.kind, isNew: false, linked: mv.linked, valid: mv.valid } : null;
  }

  /** Per rendered frame, only while playing. `canStart`: free hands, working hours. */
  frameUpdate(canStart: boolean): void {
    const inp = this.input;
    this.player.eyePosition(_eye);
    this.player.lookDirection(_dir);
    // Hotbar: a number key takes a piece of that slot from the inventory (again: put it back).
    const slot = HOTBAR_KEYS.findIndex((k) => inp.wasPressed(k));
    if (slot >= 0 && slot < MACHINE_ORDER.length && (canStart || this.moving?.target.type === 'new')) {
      const kind = MACHINE_ORDER[slot];
      const cur = this.moving?.target;
      if (cur?.type === 'new' && cur.kind === kind) {
        this.cancel();
        return;
      }
      if (stockOf(this.state, kind) <= 0) {
        this.onMachinesChanged(fr.machines.noStock(fr.machines.names[kind]));
        return;
      }
      if (cur && cur.type !== 'new') this.cancel();
      this.startNew(kind);
    }
    const m = this.moving;
    this.holdStop();
    if (!m) {
      this.aimedTarget = canStart ? this.raycast() : null;
      const t = this.aimedTarget;
      const line = this.aimedMachine && isLinePiece(this.aimedMachine.kind) ? this.aimedMachine : null;
      if (t && inp.wasPressed('KeyF')) this.start(t);
      else if (t?.type === 'machine' && inp.wasPressed('KeyX')) {
        this.commands.dispatch({ type: 'storeMachine', playerId: LOCAL_PLAYER_ID, machineId: t.id });
      } else if (line && inp.wasPressed('KeyN')) {
        this.commands.dispatch({ type: 'toggleMachine', playerId: LOCAL_PLAYER_ID, machineId: line.id });
        this.holdingStop = { id: line.id, since: performance.now(), stopped: !!line.stopped };
      } else if (line && inp.wasPressed('KeyU')) {
        this.commands.dispatch({ type: 'upgradeMachine', playerId: LOCAL_PLAYER_ID, machineId: line.id });
      } else if (line?.kind === 'splitter' && inp.wasPressed('KeyE')) {
        this.commands.dispatch({ type: 'setSplitter', playerId: LOCAL_PLAYER_ID, machineId: line.id });
      } else if (t?.type === 'machine' && inp.wasPressed('KeyE') && this.aimedMachine?.kind === 'sorter') {
        this.commands.dispatch({ type: 'setSorter', playerId: LOCAL_PLAYER_ID, machineId: t.id });
      } else if (t?.type === 'machine' && inp.wasPressed('KeyE') && this.aimedMachine?.kind === 'receiver') {
        this.commands.dispatch({ type: 'setOverflow', playerId: LOCAL_PLAYER_ID, machineId: t.id });
      } else if (t?.type === 'machine' && inp.wasPressed('KeyE') && this.aimedMachine?.kind === 'robot') {
        this.commands.dispatch({ type: 'setRobot', playerId: LOCAL_PLAYER_ID, machineId: t.id });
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
    let kind: MachineKind | null = null;
    if (t.type === 'bin') {
      f = binFootprint(m.x, m.z, m.rot);
      m.valid = canPlaceBin(this.state, t.id, m.x, m.z, m.rot) && !this.playerInside(f);
      // The bin itself stays put (solid, its pit closed) until it is dropped: the ghost shows where it will go.
    } else {
      const id = t.type === 'machine' ? t.id : '';
      kind = t.type === 'machine' ? this.state.machines.find((x) => x.id === t.id)!.kind : t.kind;
      if (inp.wasPressed('KeyG') && MACHINES[kind].mirrorable) m.mirror = !m.mirror;
      if (kind === 'receiver') {
        // A single spot per dock: the one nearest to the aim, a free one first.
        const spots = openDocks(this.state).map((_, i) => receiverPose(i));
        const dist2 = (p: { x: number; z: number }) => (p.x - hx) ** 2 + (p.z - hz) ** 2;
        const taken = (p: { x: number; z: number }) => this.state.machines.some((o) => o.kind === 'receiver' && o.id !== id && o.x === p.x && o.z === p.z);
        spots.sort((a, b) => Number(taken(a)) - Number(taken(b)) || dist2(a) - dist2(b));
        Object.assign(m, spots[0]);
        m.linked = false;
      } else {
        const sp = snapMachine(this.state, id, kind, m.x, m.z, m.rot, m.mirror);
        m.x = sp.x;
        m.z = sp.z;
        m.linked = sp.linked;
      }
      f = machineFootprint(kind, m.x, m.z, m.rot, m.mirror);
      m.valid = canPlaceMachine(this.state, id, kind, m.x, m.z, m.rot, m.mirror) && !this.playerBlocks(kind, m, f);
      this.placeArrows(kind, m);
      if (inp.wasPressed('KeyX')) {
        this.cancel();
        if (t.type === 'machine') this.commands.dispatch({ type: 'storeMachine', playerId: LOCAL_PLAYER_ID, machineId: t.id });
        return;
      }
    }
    this.arrows.forEach((a, i) => { a.visible = kind !== null && isLinePiece(kind) && (i < 2 || kind === 'splitter'); });
    this.showGhost(t, kind, m.mirror);
    // A hair above the ground: the flat parts do not flicker with it, nor with the piece it still stands on.
    this.ghost.root.position.set(m.x, 0.012, m.z);
    this.ghost.root.rotation.y = (m.rot * Math.PI) / 2;
    this.ghost.setValid(m.valid);
    this.arrowMat.color.setHex(m.linked ? 0x6fe3ff : 0xffffff);

    if (inp.wasButtonPressed(0) && m.valid) {
      if (t.type === 'bin') this.commands.dispatch({ type: 'moveBin', playerId: LOCAL_PLAYER_ID, binId: t.id, x: m.x, z: m.z, rot: m.rot });
      else if (t.type === 'machine') this.commands.dispatch({ type: 'moveMachine', playerId: LOCAL_PLAYER_ID, machineId: t.id, x: m.x, z: m.z, rot: m.rot, mirror: m.mirror });
      else {
        this.commands.dispatch({ type: 'placeMachine', playerId: LOCAL_PLAYER_ID, kind: t.kind, x: m.x, z: m.z, rot: m.rot, mirror: m.mirror });
        if (t.kind !== 'receiver') {
          this.lastRot = m.rot;
          this.lastMirror = m.mirror;
        }
        // More of the same in stock: keep placing (a row of belts).
        if (stockOf(this.state, t.kind) > 0 && t.kind !== 'receiver') return;
      }
      this.finish();
    } else if (inp.wasButtonPressed(2) || (t.type !== 'new' && inp.wasPressed('KeyF'))) {
      this.cancel();
    }
  }

  /** Puts the bin back where it was (new day, screen opened...). Machines never left. */
  cancel(): void {
    const m = this.moving;
    if (!m) return;
    if (m.target.type === 'bin') this.bins.setPose(m.target.id, m.orig.x, m.orig.z, m.orig.rot);
    this.finish();
  }

  private startNew(kind: MachineKind): void {
    const rot = kind === 'receiver' ? receiverPose().rot : this.lastRot;
    this.moving = {
      target: { type: 'new', kind }, orig: { x: 0, z: 0, rot }, x: 0, z: 0, rot,
      mirror: MACHINES[kind].mirrorable && this.lastMirror, valid: false, linked: false,
    };
  }

  private start(t: Target): void {
    if (t.type === 'new') return;
    const b = t.type === 'bin' ? this.state.bins.find((x) => x.id === t.id)!
      : this.state.machines.find((x) => x.id === t.id)!;
    const mirror = t.type === 'machine' ? (b as MachineState).mirror : false;
    this.moving = { target: t, orig: { x: b.x, z: b.z, rot: b.rot }, x: b.x, z: b.z, rot: b.rot, mirror, valid: true, linked: false };
  }

  private finish(): void {
    const m = this.moving!;
    if (m.target.type === 'bin') {
      const id = m.target.id;
      const b = this.state.bins.find((x) => x.id === id)!;
      this.bins.setPose(b.id, b.x, b.z, b.rot);
      this.bins.setCollidersEnabled(id, true);
    }
    this.moving = null;
    this.ghost.show(null);
    this.ghostKey = '';
    for (const a of this.arrows) a.visible = false;
  }

  /** The real model of what is being placed; rebuilt only when it changes. */
  private showGhost(t: Target, kind: MachineKind | null, mirror: boolean): void {
    const bin = t.type === 'bin' ? this.state.bins.find((b) => b.id === t.id) : undefined;
    const m = t.type === 'machine' ? this.state.machines.find((x) => x.id === t.id) : undefined;
    const tier = m ? tierOf(m) : kind ? stockTier(this.state, kind) : 1;
    const key = bin ? `bin|${bin.accepts}` : `${kind}|${mirror}|${tier}`;
    if (key === this.ghostKey) return;
    this.ghostKey = key;
    this.ghost.show(bin ? this.bins.model(bin.accepts) : this.machines.model(kind!, mirror, tier));
  }

  /** N kept down after stopping or restarting a machine: the whole connected line follows. */
  private holdStop(): void {
    const h = this.holdingStop;
    if (!h) return;
    if (!this.input.isDown('KeyN')) this.holdingStop = null;
    else if (performance.now() - h.since >= LINE.holdS * 1000) {
      this.holdingStop = null;
      this.commands.dispatch({ type: 'stopLine', playerId: LOCAL_PLAYER_ID, machineId: h.id, stopped: h.stopped });
    }
  }

  /** Arrows on the ghost: into the input, out of the output (the feeder's and receiver's inputs are their floors). */
  private placeArrows(kind: MachineKind, m: Moving): void {
    const ports = machinePorts({ kind, x: m.x, z: m.z, rot: m.rot, mirror: m.mirror });
    const L = MACHINES[kind].length;
    const out = ports.output;
    const inp = ports.input ?? { x: out.x - out.dx * L, z: out.z - out.dz * L, dx: out.dx, dz: out.dz };
    const y = LINE.beltHeight + 0.15;
    const low = kind === 'feeder' ? 0.15 : kind === 'receiver' ? LINE.receiver.floorHeight + 0.15 : y;
    const put = (a: THREE.Mesh, p: { x: number; z: number; dx: number; dz: number }, back: number, h: number) => {
      a.position.set(p.x - p.dx * back, h, p.z - p.dz * back);
      a.rotation.y = Math.atan2(-p.dz, p.dx);
    };
    // One just inside the input, one just past the output (where the items will drop or go on).
    put(this.arrows[0], inp, kind === 'receiver' ? -2 : -0.7, low);
    put(this.arrows[1], out, -0.7, y);
    if (ports.side) put(this.arrows[2], ports.side, -0.7, y);
  }

  /**
   * Whether the player stands where the piece would trap them. The receiving floor is low: the player may stand on
   * its floor (they are lifted onto it), not in its funnel or on its incline.
   */
  private playerBlocks(kind: MachineKind, m: Moving, f: Rect): boolean {
    if (kind !== 'receiver') return this.playerInside(f);
    const R = LINE.receiver, L = MACHINES.receiver.length;
    const fr0 = { m: { x: m.x, z: m.z }, c: 0, s: 1, mv: 1 };
    const a = toWorld(fr0, -L / 2 + R.floorLength - 0.2, -(LINE.feederMouthWidth / 2 + 1.2));
    const b = toWorld(fr0, L / 2, R.floorWidth / 2 + 0.3);
    return this.playerInside({ x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z) });
  }

  /** After the receiving floor appears under the player: put them on top of it. */
  private liftPlayerOff(kind: MachineKind, x: number, z: number, rot: number, mirror: boolean): void {
    if (kind !== 'receiver') return;
    const f = machineFootprint(kind, x, z, rot, mirror);
    if (!this.playerInside(f)) return;
    const p = this.player.position;
    this.player.teleport(p.x, p.y + LINE.receiver.floorHeight + 0.1, p.z);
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
    const machine = this.machines.fromCollider(h);
    if (machine) return { type: 'machine', id: machine };
    const bin = this.bins.fromCollider(h);
    return bin ? { type: 'bin', id: bin } : null;
  }
}
