import * as THREE from 'three';
import { LINE } from '../data/machines';
import { COMPOSITES, type CompositeId, type CrashSound } from '../data/composites';
import { ITEMS, type ItemId } from '../data/items';
import type { GameState, MachineState } from '../state/gameState';
import { crush, crushTime, emptyHopper, hasRoom, overHopper, takeIn } from '../systems/crusher';
import { machineFrame, toWorld, type MachineFrame } from '../systems/machines';
import type { Item, ItemManager } from './items';
import type { ConveyorSystem } from './conveyors';

export interface CrusherDeps {
  scene: THREE.Scene;
  items: ItemManager;
  conveyors: ConveyorSystem;
  isHeld: (it: Item) => boolean;
  /** Dust at a point, 0..1. */
  dust: (p: { x: number; y: number; z: number }, k: number) => void;
}

/** Something to hear: an item falling in, teeth biting (now and then while it crushes), an item finished. */
export interface CrushNoise { x: number; y: number; z: number; kind: 'in' | 'bite' | 'done'; crash: CrashSound }

/** An item in a hopper, as seen: the real one is gone from the physics. */
interface Shown {
  id: ItemId;
  obj: THREE.Object3D;
  /** Half its height as it lies. */
  half: number;
  vy: number;
}

interface Unit {
  m: MachineState;
  f: MachineFrame;
  shown: Shown[];
  biteT: number;
  /** Time since its last piece came out. */
  outT: number;
}

const _box = new THREE.Box3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3();
const C = LINE.crusher;
const SPARKS = 90;

/**
 * The crushers at work (GDD § 8.5): takes in what falls in a hopper, shows it going down between the rollers, and lets
 * the pieces out beside the belt. What is inside lives in the GameState (systems/crusher.ts).
 */
export class CrusherSystem {
  private units: Unit[] = [];
  readonly noises: CrushNoise[] = [];
  private readonly sparks: { pos: THREE.BufferAttribute; v: Float32Array; life: Float32Array; next: number; points: THREE.Points };

  constructor(private readonly d: CrusherDeps) {
    const g = new THREE.BufferGeometry();
    const pos = new THREE.BufferAttribute(new Float32Array(SPARKS * 3).fill(-50), 3);
    g.setAttribute('position', pos);
    const mat = new THREE.PointsMaterial({ color: 0xffc061, size: 0.045, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const points = new THREE.Points(g, mat);
    points.frustumCulled = false;
    d.scene.add(points);
    this.sparks = { pos, v: new Float32Array(SPARKS * 3), life: new Float32Array(SPARKS), next: 0, points };
  }

  /** To keep out of the ambient occlusion pass. */
  get objects(): THREE.Object3D[] {
    return [this.sparks.points];
  }

  /** After the machines changed. */
  sync(state: GameState): void {
    const old = this.units;
    this.units = state.machines.filter((m) => m.kind === 'crusher').map((m) => {
      const o = old.find((u) => u.m === m && u.f.m === m && u.f.box.x0 === machineFrame(m).box.x0 && u.f.box.z0 === machineFrame(m).box.z0 && u.f.c === machineFrame(m).c);
      return o ? { ...o, f: machineFrame(m) } : { m, f: machineFrame(m), shown: [], biteT: 0, outT: 9 };
    });
    for (const o of old) if (!this.units.some((u) => u.shown === o.shown)) for (const s of o.shown) this.d.scene.remove(s.obj);
  }

  /** Crushing right now. */
  busy(id: string): boolean {
    const u = this.units.find((x) => x.m.id === id);
    return !!u && !u.m.stopped && (u.m.hopper?.queue.length ?? 0) > 0 && (u.m.hopper?.out.length ?? 0) === 0;
  }

  /** Crushers at work, for the sound. */
  working(): { id: string; x: number; y: number; z: number }[] {
    return this.units.filter((u) => this.busy(u.m.id)).map((u) => ({ id: u.m.id, ...this.mid(u) }));
  }

  fixedUpdate(dt: number): void {
    for (const u of this.units) {
      this.takeItems(u);
      const done = crush(u.m, dt);
      if (done) {
        const s = u.shown.shift(), p = this.mid(u);
        if (s) this.d.scene.remove(s.obj);
        if (ITEMS[done].composite) {
          this.noise(u, 'done', done);
          this.d.dust({ ...p, y: C.rimHeight }, 0.9);
        }
      }
      u.outT += dt;
      if (u.m.hopper && u.m.hopper.out.length > 0 && !u.m.stopped) this.letOut(u);
      if (!this.busy(u.m.id)) continue;
      u.biteT -= dt;
      const id = u.m.hopper!.queue[0];
      if (u.biteT > 0 || !ITEMS[id].composite) continue;
      u.biteT = 0.18 + Math.random() * 0.4;
      this.noise(u, 'bite', id);
      const p = this.mid(u);
      if (Math.random() < 0.45) this.d.dust({ x: p.x, y: C.rimHeight - 0.2, z: p.z }, 0.25);
      if (COMPOSITES[id as CompositeId].crash !== 'plastic') this.burstSparks(u, 5 + Math.floor(Math.random() * 8));
    }
  }

  private noise(u: Unit, kind: CrushNoise['kind'], id: ItemId): void {
    if (this.noises.length < 12) this.noises.push({ ...this.mid(u), kind, crash: ITEMS[id].composite?.crash ?? 'sheet' });
  }

  private mid(u: Unit): { x: number; y: number; z: number } {
    const h = C.hopper, p = toWorld(u.f, (h.u0 + h.u1) / 2, (h.v0 + h.v1) / 2);
    return { x: p.x, y: C.rollerY + 0.2, z: p.z };
  }

  /** What falls in the hopper leaves the physics. */
  private takeItems(u: Unit): void {
    if (!hasRoom(u.m)) return;
    for (const it of this.d.items.all()) {
      const t = it.body.translation();
      if (this.d.isHeld(it) || !overHopper(u.f, t.x, t.y, t.z)) continue;
      const obj = this.d.items.model(it.def.id), r = it.body.rotation();
      obj.position.set(t.x, t.y, t.z);
      obj.quaternion.set(r.x, r.y, r.z, r.w);
      this.d.items.despawn(it);
      takeIn(u.m, it.def.id);
      this.show(u, it.def.id, obj);
      this.noise(u, 'in', it.def.id);
      return;
    }
  }

  private show(u: Unit, id: ItemId, obj: THREE.Object3D): void {
    this.d.scene.add(obj);
    _box.setFromObject(obj);
    u.shown.push({ id, obj, half: (_box.max.y - _box.min.y) / 2, vy: 0 });
  }

  /** The next piece slides onto the belt, once there is room on it. */
  private letOut(u: Unit): void {
    const h = u.m.hopper!;
    if (u.outT < 0.35) return;
    // Nothing on the belt between the gate and the outlet, nor in the way of the piece.
    for (const it of this.d.items.all()) {
      const t = it.body.translation(), dx = t.x - u.m.x, dz = t.z - u.m.z;
      const x = dx * u.f.c - dz * u.f.s, v = (dx * u.f.s + dz * u.f.c) * u.f.mv;
      if (x > C.gateU && x < C.outU + 0.75 && Math.abs(v) < 1.3 && t.y > LINE.beltHeight - 0.1 && t.y < 3) return;
    }
    const id = h.out[0], at = toWorld(u.f, C.outU, C.outV);
    // Long side along the flow.
    _box.setFromObject(this.d.items.model(id)).getSize(_p);
    const yaw = (u.m.rot * Math.PI) / 2;
    if (_p.y > _p.x && _p.y > _p.z) _e.set(0, yaw, Math.PI / 2, 'YXZ');
    else _e.set(0, yaw + (_p.z > _p.x ? Math.PI / 2 : 0), 0, 'YXZ');
    _q.setFromEuler(_e);
    const lying = Math.min(_p.y, Math.max(_p.x, _p.z)) / 2;
    const pos = { x: at.x, y: LINE.beltHeight + C.outHeight + Math.max(0, lying - 0.25), z: at.z };
    if (this.d.items.overlaps(id, pos, _q)) return;
    h.out.shift();
    u.outT = 0;
    this.d.conveyors.inject(this.d.items.spawn(id, pos, _q.clone()), u.m.id);
  }

  /** Takes everything out of a crusher about to be put away. */
  empty(m: MachineState): ItemId[] {
    return emptyHopper(m);
  }

  frameUpdate(dt: number): void {
    for (const u of this.units) {
      const q = u.m.hopper?.queue ?? [];
      const p = this.mid(u);
      // Loaded with something inside: shown again.
      while (u.shown.length < q.length) {
        const id = q[u.shown.length], obj = this.d.items.model(id);
        obj.position.set(p.x, 1.3 + u.shown.length * 0.4, p.z);
        this.show(u, id, obj);
      }
      const busy = this.busy(u.m.id);
      u.shown.forEach((s, i) => {
        // The first one goes down between the rollers; the others wait on top.
        const done = i === 0 && q.length > 0 ? 1 - Math.max(0, u.m.hopper!.left) / crushTime(u.m, q[0]) : 0;
        const y = i === 0 ? C.rollerY + 0.18 + s.half * (1 - 2.1 * done) : C.rimHeight - 0.25 + (i - 1) * 0.45 + s.half * 0.5;
        if (s.obj.position.y > y) {
          s.vy = Math.min(7, s.vy + 9.81 * dt);
          s.obj.position.y = Math.max(y, s.obj.position.y - s.vy * dt);
        } else {
          s.vy = 0;
          s.obj.position.y = y;
        }
        const k = Math.min(1, dt * 7), shake = busy && dt > 0 ? 0.022 : 0;
        s.obj.position.x += (p.x - s.obj.position.x) * k + (Math.random() - 0.5) * shake;
        s.obj.position.z += (p.z - s.obj.position.z) * k + (Math.random() - 0.5) * shake;
        if (i === 0 && shake > 0) s.obj.rotateX((Math.random() - 0.5) * 0.05).rotateZ((Math.random() - 0.5) * 0.05);
        s.obj.scale.setScalar(1 - 0.3 * done);
      });
    }
    this.updateSparks(dt);
  }

  private burstSparks(u: Unit, n: number): void {
    const S = this.sparks, p = this.mid(u);
    for (let k = 0; k < n; k++) {
      const i = S.next;
      S.next = (i + 1) % SPARKS;
      S.pos.setXYZ(i, p.x + (Math.random() - 0.5) * 0.7, p.y + 0.15, p.z + (Math.random() - 0.5) * 0.7);
      S.v.set([(Math.random() - 0.5) * 2.4, 2.2 + Math.random() * 2.6, (Math.random() - 0.5) * 2.4], i * 3);
      S.life[i] = 0.35 + Math.random() * 0.4;
    }
  }

  private updateSparks(dt: number): void {
    const S = this.sparks;
    let any = false;
    for (let i = 0; i < SPARKS; i++) {
      if (S.life[i] <= 0) continue;
      any = true;
      S.life[i] -= dt;
      S.v[i * 3 + 1] -= 9.81 * dt;
      if (S.life[i] <= 0) S.pos.setY(i, -50);
      else S.pos.setXYZ(i, S.pos.getX(i) + S.v[i * 3] * dt, S.pos.getY(i) + S.v[i * 3 + 1] * dt, S.pos.getZ(i) + S.v[i * 3 + 2] * dt);
    }
    S.points.visible = any;
    if (any) S.pos.needsUpdate = true;
  }
}
