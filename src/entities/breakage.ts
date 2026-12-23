import * as THREE from 'three';
import { BREAKING, type CrashSound } from '../data/composites';
import { PHYSICS } from '../data/physics';
import { hammerComposite, throwComposite, type HitResult } from '../systems/composites';
import type { Item, ItemManager } from './items';

export interface BreakageDeps {
  items: ItemManager;
  isHeld: (it: Item) => boolean;
  /** Inside a bin or over the landfill's pit: a throw no longer cracks it. */
  inContainer: (p: { x: number; y: number; z: number }) => boolean;
  /** A composite was damaged: by the hammer, or thrown hard at something. */
  onHit: (e: BreakHit) => void;
}

export interface BreakHit {
  def: Item['def'];
  effect: 'cracked' | 'nearly' | 'broken';
  /** Broken by its first hit, or by a perfect one. */
  clean: boolean;
  /** Thrown, not hammered. */
  thrown: boolean;
  crash: CrashSound;
  position: { x: number; y: number; z: number };
  /** What it burst into. */
  pieces: Item[];
}

interface Armed {
  item: Item;
  left: number;
  prev: THREE.Vector3;
  /** Hit in progress: speed before it, steps left to watch, hardest change so far. */
  hit: { base: THREE.Vector3; steps: number; dv: number } | null;
  rest: number;
}

const _q = new THREE.Quaternion(), _p = new THREE.Vector3();

/**
 * Composite items (GDD § 5.6): the damage each one took, and how they burst into pieces. The sledgehammer breaks them
 * (`strike`); what the player throws hard only cracks. Loads falling off a vehicle or a belt, sweeping and carrying never
 * damage anything. The physics has no contact events here: a thrown item's hit is a sudden velocity change.
 */
export class Breakage {
  private readonly armed = new Map<number, Armed>();
  /** Damage (in blows) taken so far, by item id. Not saved. */
  private readonly damage = new Map<number, number>();

  constructor(private readonly d: BreakageDeps) {}

  /** The player let an item go. */
  onLetGo(item: Item, thrown: boolean): void {
    if (!item.def.composite) return;
    if (!thrown) return this.forget(item.id);
    this.armed.set(item.id, { item, left: BREAKING.armedS, prev: new THREE.Vector3(), hit: null, rest: 0 });
  }

  /** A machine took it: what happens next is not the player's throw. */
  forget(id: number): void {
    this.armed.delete(id);
  }

  damageOf(id: number): number {
    return this.damage.get(id) ?? 0;
  }

  /** A thrown composite is still flying. */
  get busy(): boolean {
    return this.armed.size > 0;
  }

  /** Just before the physics step: speeds to compare with. */
  beforeStep(): void {
    for (const a of this.armed.values()) {
      if (this.d.items.get(a.item.id) !== a.item) continue;
      const v = a.item.body.linvel();
      a.prev.set(v.x, v.y, v.z);
    }
  }

  /** Just after the physics step. */
  afterStep(dt: number): void {
    const g = PHYSICS.gravity * dt;
    for (const [id, a] of [...this.armed]) {
      const it = a.item;
      const p = this.d.items.get(id) === it ? it.body.translation() : null;
      a.left -= dt;
      a.rest -= dt;
      if (!p || this.d.isHeld(it) || this.d.inContainer(p) || (!a.hit && (it.body.isSleeping() || a.left <= 0))) {
        this.armed.delete(id);
        continue;
      }
      const v = it.body.linvel();
      if (!a.hit) {
        const dv = Math.hypot(v.x - a.prev.x, v.y - a.prev.y - g, v.z - a.prev.z);
        if (dv < BREAKING.minHitDv || a.rest > 0) continue;
        a.hit = { base: a.prev.clone(), steps: BREAKING.windowSteps, dv: 0 };
      }
      const h = a.hit;
      h.base.y += g;
      h.dv = Math.max(h.dv, Math.hypot(v.x - h.base.x, v.y - h.base.y, v.z - h.base.z));
      if (--h.steps > 0) continue;
      a.hit = null;
      a.rest = BREAKING.gapS;
      this.apply(it, throwComposite(it.def, this.damageOf(id), h.dv), true);
    }
    if (this.damage.size > 32) for (const id of this.damage.keys()) if (!this.d.items.get(id)) this.damage.delete(id);
  }

  /**
   * The hammer lands on it with this power (in blows). `push`: which way the pieces go. Null if there is nothing to
   * break: not a composite, or taken away meanwhile.
   */
  strike(it: Item, power: number, perfect = false, push?: { x: number; z: number }): BreakHit | null {
    if (!it.def.composite || this.d.items.get(it.id) !== it || this.d.isHeld(it)) return null;
    return this.apply(it, hammerComposite(it.def, this.damageOf(it.id), power, perfect), false, push);
  }

  private apply(it: Item, r: HitResult, thrown: boolean, push?: { x: number; z: number }): BreakHit | null {
    if (r.effect === 'none') return null;
    const t = it.body.translation();
    const hit: BreakHit = { def: it.def, effect: r.effect, clean: r.clean, thrown, crash: it.def.composite!.crash, position: { x: t.x, y: t.y, z: t.z }, pieces: [] };
    if (r.effect === 'broken') hit.pieces = this.burst(it, push);
    else {
      this.damage.set(it.id, r.damage);
      this.d.items.setDamage(it, r.effect === 'nearly' ? 2 : 1);
    }
    this.d.onHit(hit);
    return hit;
  }

  /** Replaces a composite by its pieces, side by side, drifting apart. Gives them back (none for another item). */
  burst(it: Item, push = { x: 0, z: 0 }): Item[] {
    const { items } = this.d, def = it.def.composite;
    if (!def || items.get(it.id) !== it) return [];
    this.armed.delete(it.id);
    this.damage.delete(it.id);
    const t = it.body.translation(), c = new THREE.Vector3(t.x, Math.max(t.y, 0.3), t.z);
    const v = it.body.linvel(), B = BREAKING;
    const vx = v.x * B.keepSpeed + push.x * B.burstPush, vz = v.z * B.keepSpeed + push.z * B.burstPush;
    items.despawn(it);
    const first = Math.random() * Math.PI * 2;
    return def.pieces.map((id, i) => {
      const a = first + (i / def.pieces.length) * Math.PI * 2;
      const { pos, rot } = this.freeSpot(id, c, a);
      const piece = items.spawn(id, pos, rot);
      const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz);
      const ux = d > 0.05 ? dx / d : Math.cos(a), uz = d > 0.05 ? dz / d : Math.sin(a), s = BREAKING.burstSpeed;
      const spin = () => (Math.random() - 0.5) * BREAKING.burstSpin;
      piece.body.setLinvel({ x: ux * s + vx, y: BREAKING.burstUp, z: uz * s + vz }, true);
      piece.body.setAngvel({ x: spin(), y: spin(), z: spin() }, true);
      return piece;
    });
  }

  /** The closest place around `c`, first towards angle `a`, where a piece touches nothing. */
  private freeSpot(id: Item['def']['id'], c: THREE.Vector3, a: number): { pos: THREE.Vector3; rot: THREE.Quaternion } {
    for (const up of [0, 0.3, 0.6, 1, 1.5]) {
      for (const r of [0.15, 0.35, 0.6, 0.9]) {
        for (let i = 0; i < 6; i++) {
          const b = a + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.7;
          _p.set(c.x + Math.cos(b) * r, c.y + up, c.z + Math.sin(b) * r);
          // Long pieces lie across the way out, so that they stay clear of each other.
          _q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -b + Math.PI / 2);
          if (!this.d.items.blocked(id, _p, _q) && !this.d.items.wallBetween(c, _p)) return { pos: _p.clone(), rot: _q.clone() };
        }
      }
    }
    return { pos: c.clone().setY(c.y + 2), rot: new THREE.Quaternion() };
  }
}
