import * as THREE from 'three';
import { BREAKING, type CrashSound } from '../data/composites';
import { PHYSICS } from '../data/physics';
import { hitComposite } from '../systems/composites';
import type { Item, ItemManager } from './items';
import type { BreakBlock } from './breakBlock';

export interface BreakageDeps {
  items: ItemManager;
  block: BreakBlock;
  isHeld: (it: Item) => boolean;
  /** Inside a bin or over the landfill's pit: it is thrown away whole, it no longer breaks. */
  inContainer: (p: { x: number; y: number; z: number }) => boolean;
  /** A thrown composite hit something. `effect` 'none': not hard enough. */
  onHit: (e: BreakHit) => void;
}

export interface BreakHit {
  effect: 'none' | 'cracked' | 'nearly' | 'broken';
  /** Broken by its first hit. */
  clean: boolean;
  onBlock: boolean;
  crash: CrashSound;
  /** Speed lost (m/s). */
  dv: number;
  position: { x: number; y: number; z: number };
}

interface Armed {
  item: Item;
  left: number;
  prev: THREE.Vector3;
  /** Hit in progress: speed before it, steps left to watch, hardest change so far. */
  hit: { base: THREE.Vector3; steps: number; dv: number; onBlock: boolean } | null;
  rest: number;
  /** This throw already did something, or said it was too soft. */
  told: boolean;
}

const _q = new THREE.Quaternion(), _p = new THREE.Vector3();

/**
 * Composite items burst when the player throws them hard enough (GDD § 5.6). Only a thrown item is watched: loads
 * falling off a vehicle or a belt, sweeping and carrying never damage anything. The physics has no contact events here:
 * a hit is a sudden velocity change.
 */
export class Breakage {
  private readonly armed = new Map<number, Armed>();
  /** Damage (J/kg) taken so far, by item id. Not saved. */
  private readonly damage = new Map<number, number>();

  constructor(private readonly d: BreakageDeps) {}

  /** The player let an item go. */
  onLetGo(item: Item, thrown: boolean): void {
    if (!item.def.composite) return;
    if (!thrown) return this.forget(item.id);
    this.armed.set(item.id, { item, left: BREAKING.armedS, prev: new THREE.Vector3(), hit: null, rest: 0, told: false });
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
        a.hit = { base: a.prev.clone(), steps: BREAKING.windowSteps, dv: 0, onBlock: false };
      }
      const h = a.hit;
      h.base.y += g;
      h.dv = Math.max(h.dv, Math.hypot(v.x - h.base.x, v.y - h.base.y, v.z - h.base.z));
      h.onBlock ||= this.d.block.touches(it);
      if (--h.steps > 0) continue;
      a.hit = null;
      a.rest = BREAKING.gapS;
      this.resolve(a, h.dv, h.onBlock);
    }
    if (this.damage.size > 32) for (const id of this.damage.keys()) if (!this.d.items.get(id)) this.damage.delete(id);
  }

  private resolve(a: Armed, dv: number, onBlock: boolean): void {
    const it = a.item, t = it.body.translation(), position = { x: t.x, y: t.y, z: t.z };
    const r = hitComposite(it.def, this.damageOf(it.id), dv, onBlock);
    const first = !a.told;
    a.told = true;
    if (r.effect === 'none' && !first) return;
    if (r.effect === 'broken') {
      this.armed.delete(it.id);
      this.damage.delete(it.id);
      this.burst(it);
    } else if (r.effect !== 'none') {
      this.damage.set(it.id, r.damage);
      this.d.items.setDamage(it, r.effect === 'nearly' ? 2 : 1);
    }
    this.d.onHit({ effect: r.effect, clean: r.clean, onBlock, crash: it.def.composite!.crash, dv, position });
  }

  /** Replaces the item by its pieces, side by side, drifting apart. */
  private burst(it: Item): void {
    const { items } = this.d, def = it.def.composite!;
    const t = it.body.translation(), c = new THREE.Vector3(t.x, Math.max(t.y, 0.3), t.z);
    const v = it.body.linvel(), vx = v.x * BREAKING.keepSpeed, vz = v.z * BREAKING.keepSpeed;
    items.despawn(it);
    const first = Math.random() * Math.PI * 2;
    def.pieces.forEach((id, i) => {
      const a = first + (i / def.pieces.length) * Math.PI * 2;
      const { pos, rot } = this.freeSpot(id, c, a);
      const piece = items.spawn(id, pos, rot);
      const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz);
      const ux = d > 0.05 ? dx / d : Math.cos(a), uz = d > 0.05 ? dz / d : Math.sin(a), s = BREAKING.burstSpeed;
      const spin = () => (Math.random() - 0.5) * BREAKING.burstSpin;
      piece.body.setLinvel({ x: ux * s + vx, y: BREAKING.burstUp, z: uz * s + vz }, true);
      piece.body.setAngvel({ x: spin(), y: spin(), z: spin() }, true);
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
          if (!this.d.items.blocked(id, _p, _q)) return { pos: _p.clone(), rot: _q.clone() };
        }
      }
    }
    return { pos: c.clone().setY(c.y + 2), rot: new THREE.Quaternion() };
  }
}
