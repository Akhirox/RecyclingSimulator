import * as THREE from 'three';
import type { ItemManager, Item } from './items';
import type { GameState, MachineState } from '../state/gameState';
import { LINE, MACHINES } from '../data/machines';
import { PHYSICS } from '../data/physics';
import { GHOST_ITEM_GROUPS, ITEM_GROUPS } from '../physics/groups';
import { hasRoom } from '../systems/crusher';
import { feedsInto, machineFrame, overflowSides, sampleBelt, beltVelocity, beltYawRate, ejectsItem, ejectDirection, type MachineFrame, type BeltSample } from '../systems/machines';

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

/** What a piece is doing: running, stopped by the player, waiting for the next piece, or jammed. */
export type PieceStatus = 'run' | 'stop' | 'wait' | 'jam';

/** A piece while the game runs. Outputs: 0 the main one, 1 the splitter's side. */
interface Piece {
  f: MachineFrame;
  m: MachineState;
  next: [Piece | null, Piece | null];
  /** Its items rest: nothing can leave by that output. */
  waiting: [boolean, boolean];
  /** Seen while moving the items, for the next step: an item at each output, one just past the input. */
  atExit: [boolean, boolean];
  entryBusy: boolean;
  /** Crusher: an item has to wait before the hopper or the outlet. Separators: an item to eject, and a full chute. */
  gate: boolean;
  gateWas: boolean;
  chuteFull: boolean;
  jamUntil: number;
  /** Items per minute, and share of the time it makes the piece before it wait (moving averages). */
  flow: number;
  blame: number;
  /** Splitter: the last item went to the side. */
  lastSide: boolean;
}

/**
 * Moves the items on the sorting line (GDD § 8.5), each physics step before the world steps: the belts' velocity
 * field (systems/machines.ts), the separators' ejections, and a jam guard. The belt surfaces are frictionless, so the
 * field alone sets how items ride.
 */
export class ConveyorSystem {
  private pieces: Piece[] = [];
  private readonly byId = new Map<string, Piece>();
  /** The piece each item is on, and its way out of a splitter. */
  private readonly on = new Map<number, { p: Piece; side: boolean }>();
  private time = 0;
  private steps = 0;
  /** Ejected items, left alone by the belts until this time. */
  private readonly freeUntil = new Map<number, number>();
  /** Items being pushed off a separator: the separator and when the push stops at the latest. */
  private readonly ejecting = new Map<number, { f: MachineFrame; until: number }>();
  /** Pieces pushed from the crusher's outlet onto its belt. */
  private readonly injecting = new Map<number, { f: MachineFrame; until: number }>();
  /** Where each carried item was at the start of its jam window. */
  private readonly track = new Map<number, Track>();
  private readonly s: BeltSample = { ax: 0, ay: 0, az: 0, lx: 0, lz: 0, offset: 0, surfaceY: 0, u: 0, fromStart: 0, toEnd: 0, inEjectZone: false, speed: 0, latTarget: 0, guard: true, yawRate: 0 };
  /** Items passing through the others to get out of a jam, until this time. */
  private readonly ghosts = new Map<number, number>();
  /** Long axis of each kind of item, in its own frame (null: no clear long side). */
  private readonly axes = new Map<string, THREE.Vector3 | null>();
  /** Metal at the end of the refinery's intake: true once swallowed, false if it must wait. */
  onIntake: ((it: Item) => boolean) | null = null;
  private readonly arrived: Item[] = [];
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
    const old = new Map(this.byId);
    this.byId.clear();
    this.pieces = state.machines.map((m) => {
      const o = old.get(m.id);
      const p: Piece = {
        f: machineFrame(m), m, next: [null, null], waiting: [false, false], atExit: [false, false], entryBusy: false, gate: false, gateWas: false,
        chuteFull: false, jamUntil: 0, flow: o?.flow ?? 0, blame: 0, lastSide: false,
      };
      this.byId.set(m.id, p);
      return p;
    });
    for (const p of this.pieces) for (const k of [0, 1] as const) {
      const n = feedsInto(state, p.m, k === 1);
      p.next[k] = n ? this.byId.get(n.id) ?? null : null;
    }
    // Items stay on their piece.
    for (const [id, w] of [...this.on]) {
      const p = this.byId.get(w.p.m.id);
      if (p) this.on.set(id, { p, side: w.side });
      else this.on.delete(id);
    }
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

  /** Whether a receiving floor's slats move: its sensor lets them, or its overflow gates are open. */
  floorMoving(id: string): boolean {
    const m = this.byId.get(id)?.m;
    return !!m && !m.stopped && (this.floorRunning(id) || !!m.overflow);
  }

  chuteFull(id: string): boolean {
    return this.byId.get(id)?.chuteFull ?? false;
  }

  get pieceCount(): number {
    return this.pieces.length;
  }

  status(id: string): PieceStatus {
    const p = this.byId.get(id);
    if (!p) return 'run';
    if (p.m.stopped) return 'stop';
    if (this.time < p.jamUntil || (p.chuteFull && p.gateWas)) return 'jam';
    return p.waiting[0] || p.waiting[1] || (p.m.kind === 'receiver' && !this.floorRunning(id)) ? 'wait' : 'run';
  }

  /** Whether the belt moves right now. */
  moving(id: string): boolean {
    const p = this.byId.get(id);
    return !!p && !p.m.stopped && !(p.waiting[0] && (p.m.kind !== 'splitter' || p.waiting[1]));
  }

  /** Items per minute through a piece, and the share of the time it holds back the one before it. */
  traffic(id: string): { perMin: number; holds: number } {
    const p = this.byId.get(id);
    return { perMin: p?.flow ?? 0, holds: p?.blame ?? 0 };
  }

  /** A piece just came out of a crusher, beside its belt: it is pushed onto it. */
  inject(it: Item, machineId: string): void {
    const p = this.byId.get(machineId);
    if (p) this.injecting.set(it.id, { f: p.f, until: this.time + LINE.ejectFreeS });
  }

  /** Whether an item can move onto this piece. */
  private accepts(p: Piece): boolean {
    if (p.m.stopped || p.entryBusy || p.gate) return false;
    if (p.m.kind !== 'splitter') return !p.waiting[0];
    const mode = p.m.split ?? 'alternate';
    return mode === 'alternate' ? !(p.waiting[0] && p.waiting[1]) : !p.waiting[mode === 'side' ? 1 : 0];
  }

  /** From what the last step saw: which pieces wait. Items hold back up the line instead of piling up. */
  private holdBack(dt: number): void {
    const k0 = dt / LINE.flowWindowS;
    for (const p of this.pieces) {
      let blamed: Piece | null = null;
      for (const k of [0, 1] as const) {
        const n = p.next[k];
        p.waiting[k] = p.atExit[k] && !!n && !this.accepts(n);
        if (p.waiting[k]) blamed = n;
      }
      p.flow -= p.flow * k0;
      // Only the piece at the origin of the wait is to blame, not those waiting in between.
      if (blamed && !blamed.m.stopped && !blamed.waiting[0] && !blamed.waiting[1]) blamed.blame += k0;
      p.blame -= p.blame * k0;
    }
    for (const p of this.pieces) {
      p.gateWas = p.gate;
      p.atExit[0] = p.atExit[1] = p.entryBusy = p.gate = false;
    }
  }

  /** Separators whose chute no longer empties (full bin): counted now and then. */
  private checkChutes(): void {
    for (const p of this.pieces) {
      if (p.m.kind !== 'magnet' && p.m.kind !== 'sorter') continue;
      const d = ejectDirection(p.f), half = MACHINES[p.m.kind].length / 2, reach = MACHINES[p.m.kind].right + LINE.chuteOverhang;
      let n = 0;
      for (const it of this.items.all()) {
        const t = it.body.translation(), dx = t.x - p.m.x, dz = t.z - p.m.z, v = dx * d.x + dz * d.z;
        if (v < LINE.beltWidth / 2 + 0.1 || v > reach || Math.abs(dx * d.z - dz * d.x) > half || t.y < LINE.chuteLipHeight - 0.1 || t.y > LINE.beltHeight + LINE.maxAbove) continue;
        const l = it.body.linvel();
        if (!this.isHeld(it) && Math.hypot(l.x, l.y, l.z) < LINE.chuteRestSpeed) n++;
      }
      p.chuteFull = n >= LINE.chuteFull;
    }
  }

  /** Way out of a splitter for an item coming in: its setting; alternating, the free side if only one is. */
  private wayOut(p: Piece): boolean {
    const mode = p.m.split ?? 'alternate';
    if (mode !== 'alternate') return mode === 'side';
    const side = p.waiting[0] !== p.waiting[1] ? p.waiting[0] : !p.lastSide;
    p.lastSide = side;
    return side;
  }

  /** The piece carrying a point, `s` filled. */
  private carrier(it: Item, x: number, y: number, z: number): { p: Piece; side: boolean } | null {
    const s = this.s, was = this.on.get(it.id);
    if (was && sampleBelt(was.p.f, x, y, z, s, was.side)) return was;
    for (const p of this.pieces) {
      if (!sampleBelt(p.f, x, y, z, s)) {
        if (p.m.kind !== 'splitter' || !sampleBelt(p.f, x, y, z, s, true)) continue;
        return this.enter(it, p, true);
      }
      if (p.m.kind !== 'splitter' || s.fromStart > LINE.cornerRadius / 2) return this.enter(it, p, false);
      const side = this.wayOut(p);
      return sampleBelt(p.f, x, y, z, s, side) ? this.enter(it, p, side) : null;
    }
    return null;
  }

  private enter(it: Item, p: Piece, side: boolean): { p: Piece; side: boolean } {
    if (this.on.get(it.id)?.p !== p) p.flow += 60 / LINE.flowWindowS;
    const w = { p, side };
    this.on.set(it.id, w);
    return w;
  }

  /** The belt under it stands still: the item comes to rest, on a slope too, and may sleep. */
  private rest(it: Item): void {
    const b = it.body, s = this.s;
    this.track.delete(it.id);
    if (b.isSleeping()) return;
    const v = b.linvel(), w = b.angvel();
    const along = v.x * s.ax + v.y * s.ay + v.z * s.az, lat = v.x * s.lx + v.z * s.lz;
    // Against the slope's pull: what gravity will add along it during the step.
    const dA = -along * LINE.alongBlend - PHYSICS.gravity * PHYSICS.fixedDt * s.ay, dL = -lat * LINE.lateralBlend;
    b.setLinvel({ x: v.x + dA * s.ax + dL * s.lx, y: v.y + dA * s.ay, z: v.z + dA * s.az + dL * s.lz }, false);
    b.setAngvel({ x: w.x * 0.9, y: w.y * 0.8, z: w.z * 0.9 }, false);
  }

  fixedUpdate(dt: number): void {
    this.time += dt;
    this.stats.carried = 0;
    if (this.pieces.length === 0) return;
    const s = this.s;
    this.restoreGhosts();
    this.holdBack(dt);
    if (this.steps % 20 === 0) this.checkChutes();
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
        this.injecting.delete(it.id);
        this.on.delete(it.id);
        continue;
      }
      if (this.injecting.has(it.id)) {
        this.pushIn(it);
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
      const at = this.carrier(it, p.x, p.y, p.z);
      if (!at) {
        this.track.delete(it.id);
        this.on.delete(it.id);
        continue;
      }
      this.stats.carried++;
      this.onTaken?.(it.id);
      const body = it.body, piece = at.p, frame = piece.f, out = at.side ? 1 : 0;
      if (s.fromStart < LINE.entryGap) piece.entryBusy = true;
      if (s.toEnd < LINE.exitZone) piece.atExit[out] = true;
      if (piece.m.stopped) {
        if (piece.m.kind === 'receiver' && s.guard) this.throat.set(piece.m.id, (this.throat.get(piece.m.id) ?? 0) + 1);
        this.rest(it);
        continue;
      }
      if (piece.m.kind === 'intake' && s.toEnd < LINE.intakeEnd) {
        if (it.def.composite || it.def.find || it.def.material === 'waste') {
          this.eject(it, frame);
          continue;
        }
        this.arrived.push(it);
        piece.gate = true;
        this.rest(it);
        continue;
      }
      if (piece.m.kind === 'crusher' && s.u < LINE.crusher.gateU) {
        const C = LINE.crusher, atHopper = Math.abs(s.u - C.ejectU) <= LINE.ejectZone;
        if (it.def.composite && atHopper && hasRoom(piece.m)) {
          this.eject(it, frame);
          continue;
        }
        // Waits here: pieces are coming out just ahead, or the hopper is full.
        if ((it.def.composite && atHopper) || (piece.m.hopper?.out.length && s.u > C.gateU - LINE.exitZone)) piece.gate = true;
        if (piece.gateWas || piece.gate) {
          this.rest(it);
          continue;
        }
      }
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
            const way = gate.pos && gate.neg ? (s.offset >= 0 ? 1 : -1) : gate.pos ? 1 : -1;
            if (it.def.material === 'waste') {
              s.speed = R.overflowWasteSpeed;
              s.latTarget = -Math.sign(s.offset) * Math.min(R.overflowPush * 0.5, Math.abs(s.offset));
            } else if (s.offset * way > R.floorWidth / 2 - 0.45) {
              const v = body.linvel();
              body.setLinvel({ x: s.lx * way * R.overflowThrow + s.ax * 0.2, y: Math.max(v.y, R.overflowLift), z: s.lz * way * R.overflowThrow + s.az * 0.2 }, true);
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
              s.latTarget = way * R.overflowPush;
            }
          }
        }
      }
      if (s.inEjectZone && ejectsItem(frame.m, it.def)) {
        if (!piece.chuteFull) {
          this.eject(it, frame);
          continue;
        }
        // The chute is full: nothing goes on, or it would end up in the wrong place.
        piece.gate = true;
      }
      if (piece.waiting[out] || (piece.chuteFull && (piece.gate || piece.gateWas))) {
        // On a receiving floor, only its climb waits: the floor has its own level sensor.
        if (s.guard) {
          this.rest(it);
          continue;
        }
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
      if (s.guard) this.guardJam(it, p, piece);
      else this.track.delete(it.id);
    }
    // After the loop: these leave the world.
    for (const it of this.arrived.splice(0)) this.onIntake?.(it);
    // Forget items that left the world (counted in a bin, despawned).
    if (++this.steps % 120 === 0) {
      for (const m of [this.injecting, this.on]) for (const id of [...m.keys()]) if (!this.items.get(id)) m.delete(id);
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

  /** Sends an item off the belt, toward the chute or the hopper. */
  private eject(it: Item, f: MachineFrame): void {
    const d = ejectDirection(f), s = this.s;
    it.body.setLinvel({ x: d.x * LINE.ejectSide + s.ax * 0.3, y: LINE.ejectUp, z: d.z * LINE.ejectSide + s.az * 0.3 }, true);
    this.ejecting.set(it.id, { f, until: this.time + LINE.ejectMaxS });
    this.track.delete(it.id);
    this.stats.ejected++;
    if (this.ejections.length < 16) {
      const p = it.body.translation();
      this.ejections.push({ x: p.x, y: p.y, z: p.z, magnet: f.m.kind === 'magnet' });
    }
  }

  /** Pushes a crusher's piece from its outlet to the middle of the belt. */
  private pushIn(it: Item): void {
    const e = this.injecting.get(it.id)!, d = ejectDirection(e.f), p = it.body.translation();
    const out = (p.x - e.f.m.x) * d.x + (p.z - e.f.m.z) * d.z;
    if (out < 0.2 || this.time > e.until) {
      this.injecting.delete(it.id);
      return;
    }
    const v = it.body.linvel(), k = -LINE.crusher.outPush - (v.x * d.x + v.z * d.z);
    it.body.setLinvel({ x: v.x + d.x * k, y: v.y, z: v.z + d.z * k }, true);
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
  private guardJam(it: Item, p: { x: number; y: number; z: number }, piece: Piece): void {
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
      if (t.level >= LINE.jamTipAfter && t.level % 2 === 1) {
        // Its top goes back, its foot forward.
        const w = LINE.jamTipSpin / Math.hypot(this.s.ax, this.s.az);
        it.body.setAngvel({ x: -this.s.az * w, y: 0, z: this.s.ax * w }, true);
      } else it.body.setAngvel({ x: 0, y: ((it.id + t.level) % 2 ? 1 : -1) * LINE.jamSpin, z: 0 }, true);
      this.stats.jams++;
      t.nudges++;
      t.level++;
      if (t.level >= LINE.jamShowNudges) piece.jamUntil = this.time + LINE.jamShowS;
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
