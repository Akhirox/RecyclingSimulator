import * as THREE from 'three';
import type { ItemManager, Item } from './items';
import type { GameState, MachineState } from '../state/gameState';
import { LINE, MACHINES, isLinePiece } from '../data/machines';
import { GHOST_ITEM_GROUPS, ITEM_GROUPS } from '../physics/groups';
import { machineFrame, overflowSides, sampleBelt, beltVelocity, beltYawRate, ejects, ejectDirection, type MachineFrame, type BeltSample } from '../systems/machines';

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _inv = new THREE.Matrix4();
const _m = new THREE.Matrix4();
const _box = new THREE.Box3();
const _tmp = new THREE.Box3();

interface Track {
  /** Nudges in a row without getting unstuck (`level` is not reset by a ghost pass). */
  nudges: number;
  level: number;
  t0: number;
  x: number;
  y: number;
  z: number;
}

/**
 * Moves the items on the sorting line (GDD § 8.5), each physics step before the world steps: the belts' velocity
 * field (systems/machines.ts), the separators' ejections, and a jam guard. The belt surfaces are frictionless, so the
 * field alone sets how items ride.
 */
export class ConveyorSystem {
  private frames: MachineFrame[] = [];
  private time = 0;
  private steps = 0;
  /** Ejected items, left alone by the belts until this time. */
  private readonly freeUntil = new Map<number, number>();
  /** Items being pushed off a separator: the separator and when the push stops at the latest. */
  private readonly ejecting = new Map<number, { f: MachineFrame; until: number }>();
  /** Where each carried item was at the start of its jam window. */
  private readonly track = new Map<number, Track>();
  private readonly s: BeltSample = { ax: 0, ay: 0, az: 0, lx: 0, lz: 0, offset: 0, surfaceY: 0, u: 0, inEjectZone: false, speed: 0, latTarget: 0, guard: true, yawRate: 0 };
  /** Items passing through the others to get out of a jam, until this time. */
  private readonly ghosts = new Map<number, number>();
  /** Long axis of each kind of item, in its own frame (null: no clear long side). */
  private readonly axes = new Map<string, THREE.Vector3 | null>();
  /** For the debug panel. */
  /** An item rides a belt. */
  onTaken: ((itemId: number) => void) | null = null;
  readonly stats = { carried: 0, ejected: 0, jams: 0, overflowed: 0 };
  /** Ejections since the sound last looked (where, and by which kind of separator). */
  readonly ejections: { x: number; y: number; z: number; magnet: boolean }[] = [];
  /** Receiving floors: items counted in the funnel and incline this step, and whether the floor runs. */
  private readonly throat = new Map<string, number>();
  private readonly floorOn = new Map<string, boolean>();

  constructor(private readonly items: ItemManager, private readonly isHeld: (it: Item) => boolean) {}

  /** Items already sent out through an overflow gate (counted once). */
  private readonly thrown = new Set<number>();
  /** Receiving floors' open overflow gates, by id. */
  private gates = new Map<string, { pos: boolean; neg: boolean }>();

  /** After the pieces changed. */
  setMachines(state: GameState): void {
    this.gates = new Map(state.machines.filter((m) => m.kind === 'receiver').map((m) => [m.id, overflowSides(state, m)]));
    this.frames = state.machines.filter((m) => isLinePiece(m.kind)).map(machineFrame);
    for (const id of [...this.throat.keys()]) if (!state.machines.some((m) => m.id === id)) {
      this.throat.delete(id);
      this.floorOn.delete(id);
    }
    for (const m of state.machines) if (m.kind === 'receiver' && !this.throat.has(m.id)) this.throat.set(m.id, 0);
  }

  /** Whether this receiving floor's level sensor sees room in the funnel (otherwise: stopped, or overflowing). */
  floorRunning(id: string): boolean {
    return this.floorOn.get(id) ?? true;
  }

  get pieceCount(): number {
    return this.frames.length;
  }

  fixedUpdate(dt: number): void {
    this.time += dt;
    this.stats.carried = 0;
    if (this.frames.length === 0) return;
    const s = this.s;
    this.restoreGhosts();
    // Level sensors of the receiving floors (last step's count), with hysteresis.
    for (const [id, n] of this.throat) {
      const on = this.floorOn.get(id) ?? true;
      const R = LINE.receiver;
      this.floorOn.set(id, on ? n < R.throatCap : n <= R.resumeAt);
      this.throat.set(id, 0);
    }
    for (const it of this.items.all()) {
      if (this.isHeld(it)) {
        this.ejecting.delete(it.id);
        continue;
      }
      if (this.ejecting.has(it.id)) {
        this.push(it);
        continue;
      }
      const free = this.freeUntil.get(it.id);
      if (free !== undefined) {
        if (this.time < free) continue;
        this.freeUntil.delete(it.id);
      }
      const p = it.body.translation();
      let frame: MachineFrame | null = null;
      for (const f of this.frames) {
        if (sampleBelt(f, p.x, p.y, p.z, s)) {
          frame = f;
          break;
        }
      }
      if (!frame) {
        this.track.delete(it.id);
        continue;
      }
      this.stats.carried++;
      this.onTaken?.(it.id);
      const body = it.body;
      if (frame.m.kind === 'receiver') {
        if (s.guard) this.throat.set(frame.m.id, (this.throat.get(frame.m.id) ?? 0) + 1);
        else if (!(this.floorOn.get(frame.m.id) ?? true)) {
          const R = LINE.receiver;
          const gate = this.gates.get(frame.m.id);
          if (!gate || !(gate.pos || gate.neg)) {
            // Floor stopped: the item rests on it.
            s.speed = 0;
            s.latTarget = 0;
          } else if (s.u + MACHINES.receiver.length / 2 >= R.floorLength - R.overflowLength) {
            // Overflow gates open: their metal detector lets metals out (through the nearer open gate); the rest
            // gathers in the middle and creeps on toward the line, which takes it to the landfill.
            const out = gate.pos && gate.neg ? (s.offset >= 0 ? 1 : -1) : gate.pos ? 1 : -1;
            if (it.def.material === 'waste') {
              s.speed = R.overflowWasteSpeed;
              s.latTarget = -Math.sign(s.offset) * Math.min(R.overflowPush * 0.5, Math.abs(s.offset));
            } else if (s.offset * out > R.floorWidth / 2 - 0.45) {
              const v = body.linvel();
              body.setLinvel({ x: s.lx * out * R.overflowThrow + s.ax * 0.2, y: Math.max(v.y, R.overflowLift), z: s.lz * out * R.overflowThrow + s.az * 0.2 }, true);
              // No spin: round items would roll off across the yard.
              body.setAngvel({ x: 0, y: 0, z: 0 }, true);
              this.freeUntil.set(it.id, this.time + R.overflowFreeS);
              this.track.delete(it.id);
              if (!this.thrown.has(it.id)) {
                this.thrown.add(it.id);
                this.stats.overflowed++;
              }
              continue;
            } else {
              s.speed = R.overflowCreep;
              s.latTarget = out * R.overflowPush;
            }
          }
        }
      }
      if (s.inEjectZone && ejects(frame.m, it.def.material)) {
        const d = ejectDirection(frame);
        body.setLinvel({ x: d.x * LINE.ejectSide + s.ax * 0.3, y: LINE.ejectUp, z: d.z * LINE.ejectSide + s.az * 0.3 }, true);
        this.ejecting.set(it.id, { f: frame, until: this.time + LINE.ejectMaxS });
        this.track.delete(it.id);
        this.stats.ejected++;
        if (this.ejections.length < 16) {
          const p = body.translation();
          this.ejections.push({ x: p.x, y: p.y, z: p.z, magnet: frame.m.kind === 'magnet' });
        }
        continue;
      }
      body.setLinvel(beltVelocity(s, body.linvel()), true);
      const w = body.angvel();
      let ax = 0, az = 0;
      const axis = this.longAxis(it);
      if (axis) {
        const q = body.rotation();
        _v.copy(axis).applyQuaternion(_q.set(q.x, q.y, q.z, q.w));
        ax = _v.x;
        az = _v.z;
      }
      body.setAngvel({ x: w.x, y: beltYawRate(s, w.y, ax, az), z: w.z }, true);
      if (s.guard) this.guardJam(it, p);
      else this.track.delete(it.id);
    }
    // Forget items that left the world (counted in a bin, despawned).
    if (++this.steps % 120 === 0 && this.freeUntil.size + this.track.size + this.ejecting.size + this.thrown.size > 0) {
      for (const id of [...this.freeUntil.keys()]) if (!this.items.get(id)) this.freeUntil.delete(id);
      for (const id of [...this.track.keys()]) if (!this.items.get(id)) this.track.delete(id);
      for (const id of [...this.ejecting.keys()]) if (!this.items.get(id)) this.ejecting.delete(id);
      for (const id of [...this.thrown]) if (!this.items.get(id)) this.thrown.delete(id);
    }
  }

  /** Ghosts collide with the other items again once their time is up (the held item's groups belong to the carry). */
  private restoreGhosts(): void {
    if (this.ghosts.size === 0) return;
    for (const [id, until] of this.ghosts) {
      const it = this.items.get(id);
      if (!it || this.isHeld(it)) {
        this.ghosts.delete(id);
        continue;
      }
      if (this.time < until) continue;
      this.setGroups(it, ITEM_GROUPS);
      this.ghosts.delete(id);
    }
  }

  private setGroups(it: Item, g: number): void {
    for (let i = 0; i < it.body.numColliders(); i++) it.body.collider(i).setCollisionGroups(g);
  }

  /** Keeps pushing an item toward its separator's chute until it is clear of the belt. */
  private push(it: Item): void {
    const e = this.ejecting.get(it.id)!;
    const p = it.body.translation();
    const d = ejectDirection(e.f);
    const out = (p.x - e.f.m.x) * d.x + (p.z - e.f.m.z) * d.z;
    if (out > LINE.beltWidth / 2 + LINE.ejectClear || this.time > e.until) {
      this.ejecting.delete(it.id);
      this.freeUntil.set(it.id, this.time + LINE.ejectFreeS);
      return;
    }
    const v = it.body.linvel();
    const lat = v.x * d.x + v.z * d.z;
    if (lat < LINE.ejectSide) {
      const k = LINE.ejectSide - lat;
      it.body.setLinvel({ x: v.x + d.x * k, y: Math.max(v.y, 0), z: v.z + d.z * k }, true);
    }
  }

  /** The item kind's long side, measured once on its meshes. */
  private longAxis(it: Item): THREE.Vector3 | null {
    const known = this.axes.get(it.def.id);
    if (known !== undefined) return known;
    it.object.updateMatrixWorld(true);
    _inv.copy(it.object.matrixWorld).invert();
    _box.makeEmpty();
    it.object.traverse((o) => {
      const g = (o as THREE.Mesh).geometry;
      if (!g || o === it.object) return;
      if (!g.boundingBox) g.computeBoundingBox();
      _box.union(_tmp.copy(g.boundingBox!).applyMatrix4(_m.multiplyMatrices(_inv, o.matrixWorld)));
    });
    const size = _box.getSize(new THREE.Vector3());
    const dims = [size.x, size.y, size.z];
    const order = [0, 1, 2].sort((a, b) => dims[b] - dims[a]);
    let axis: THREE.Vector3 | null = null;
    if (dims[order[0]] >= LINE.alignMinLength && dims[order[0]] >= 1.4 * dims[order[1]]) {
      axis = new THREE.Vector3(order[0] === 0 ? 1 : 0, order[0] === 1 ? 1 : 0, order[0] === 2 ? 1 : 0);
    }
    this.axes.set(it.def.id, axis);
    return axis;
  }

  /** An item carried but barely moving for a while (wedged across the rails, stuck in a corner) gets a hop and a twist. */
  private guardJam(it: Item, p: { x: number; y: number; z: number }): void {
    const t = this.track.get(it.id);
    if (!t) {
      this.track.set(it.id, { nudges: 0, level: 0, t0: this.time, x: p.x, y: p.y, z: p.z });
      return;
    }
    if (this.time - t.t0 < LINE.jamWindowS) return;
    const moved = Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z);
    if (moved < LINE.jamMinMove) {
      const v = it.body.linvel();
      const hop = Math.min(LINE.jamHopMax, LINE.jamHopSpeed * (1 + LINE.jamHopGrowth * t.level));
      it.body.setLinvel({ x: v.x, y: hop, z: v.z }, true);
      it.body.setAngvel({ x: 0, y: ((it.id + t.level) % 2 ? 1 : -1) * LINE.jamSpin, z: 0 }, true);
      this.stats.jams++;
      t.nudges++;
      t.level++;
      if (t.nudges > LINE.jamGhostAfter && !this.ghosts.has(it.id)) {
        this.setGroups(it, GHOST_ITEM_GROUPS);
        this.ghosts.set(it.id, this.time + LINE.jamGhostS);
        t.nudges = 0;
      }
    } else {
      t.nudges = 0;
      t.level = 0;
    }
    Object.assign(t, { t0: this.time, x: p.x, y: p.y, z: p.z });
  }

  /**
   * A piece was just put down: items lying where it now stands are lifted onto it (they would be stuck inside its
   * colliders otherwise), and the ones nearby are woken up so the belt picks them up.
   */
  clearFootprint(m: MachineState): void {
    const f = machineFrame(m);
    const b = f.box;
    const L = MACHINES[m.kind].length;
    let k = 0;
    for (const it of this.items.all()) {
      const p = it.body.translation();
      if (p.x < b.x0 - 0.3 || p.x > b.x1 + 0.3 || p.z < b.z0 - 0.3 || p.z > b.z1 + 0.3) continue;
      it.body.wakeUp();
      if (p.x < b.x0 || p.x > b.x1 || p.z < b.z0 || p.z > b.z1) continue;
      // Height of the piece's top under the item: the feeder's mouth is the ground itself.
      let top = LINE.beltHeight;
      if (m.kind === 'receiver') {
        const dx = p.x - m.x, dz = p.z - m.z;
        const t = dx * f.c - dz * f.s + L / 2;
        const R = LINE.receiver, t0 = R.floorLength + R.funnelLength;
        top = t <= t0 ? R.floorHeight : R.floorHeight + ((t - t0) / (L - t0)) * (LINE.beltHeight - R.floorHeight);
        if (p.y > top + 0.4) continue;
        it.body.setTranslation({ x: p.x, y: p.y + top + 0.1, z: p.z }, true);
        continue;
      }
      if (m.kind === 'feeder') {
        const dx = p.x - m.x, dz = p.z - m.z;
        const u = dx * f.c - dz * f.s;
        const u0 = -L / 2 + LINE.feederMouth;
        top = u <= u0 ? 0 : ((u - u0) / (L / 2 - u0)) * LINE.beltHeight;
        if (top < 0.05) continue;
      }
      if (p.y > top + 0.05) continue;
      it.body.setTranslation({ x: p.x, y: top + 0.6 + 0.45 * k++, z: p.z }, true);
      it.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      it.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
  }
}
