import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/physicsWorld';
import { UNTANGLE } from '../data/physics';
import type { Item, ItemManager } from './items';

interface Pair {
  a: Item;
  b: Item;
  t: number;
}

/**
 * Two items squeezed into each other (dumped together, crushed under a pile) can stay stuck that way: their thin
 * boxes push each other in opposite directions. Such a pair stops colliding together, and only together, and the
 * lighter one is eased out, until they are apart. If the player holds one, it simply slides out of the other.
 */
export class Untangler {
  private readonly pairs = new Map<string, Pair>();
  /** Pairs seen squeezed once: a hit going through the solver is not a jam. */
  private readonly suspects = new Map<string, number>();
  /** Pairs given up for a while. */
  private readonly rest = new Map<string, number>();
  private cursor = 0;
  private time = 0;
  /** Pairs taken apart so far (debug panel). */
  separated = 0;

  constructor(
    private readonly physics: PhysicsWorld,
    private readonly items: ItemManager,
    private readonly isHeld: (it: Item) => boolean,
  ) {}

  get active(): number {
    return this.pairs.size;
  }

  /** Fixed rate, before the physics step. */
  fixedUpdate(dt: number): void {
    this.time += dt;
    this.scan();
    for (const [key, p] of [...this.pairs]) {
      const alive = this.items.get(p.a.id) === p.a && this.items.get(p.b.id) === p.b;
      p.t += dt;
      const held = alive && (this.isHeld(p.a) || this.isHeld(p.b));
      if (!alive || (!held && p.t > UNTANGLE.giveUpS) || depth(p.a, p.b, UNTANGLE.clearM) === null) {
        this.release(key, p, alive);
        continue;
      }
      if (held) continue;
      this.ease(p, dt);
    }
  }

  private scan(): void {
    const list = [...this.items.all()];
    if (list.length === 0) return;
    const n = Math.min(list.length, UNTANGLE.perStep);
    for (let i = 0; i < n; i++) {
      this.check(list[this.cursor++ % list.length]);
    }
    // What the player holds is looked at every step: that is where a stuck pair is annoying.
    for (const it of list) if (this.isHeld(it)) this.check(it);
  }

  private check(it: Item): void {
    const world = this.physics.world;
    const near = new Set<Item>();
    for (let i = 0; i < it.body.numColliders(); i++) {
      const found: RAPIER.Collider[] = [];
      // Rapier keeps a pair until the next step: the other one may have been removed since (null, whatever its types say).
      world.contactPairsWith(it.body.collider(i), (o: RAPIER.Collider | null) => { if (o) found.push(o); });
      for (const o of found) {
        const other = this.items.fromCollider(o.handle);
        if (other && other !== it) near.add(other);
      }
    }
    for (const o of near) {
      const [a, b] = it.id < o.id ? [it, o] : [o, it];
      const key = `${a.id}:${b.id}`;
      if (this.pairs.has(key) || (this.rest.get(key) ?? 0) > this.time) continue;
      const d = depth(a, b, 0);
      if (d === null || -d < UNTANGLE.minDepthM) { this.suspects.delete(key); continue; }
      const since = this.suspects.get(key);
      if (since === undefined) { this.suspects.set(key, this.time); continue; }
      if (this.time - since < UNTANGLE.confirmS) continue;
      const held = this.isHeld(a) || this.isHeld(b);
      if (!held && this.pairs.size >= UNTANGLE.maxPairs) continue;
      this.suspects.delete(key);
      this.pairs.set(key, { a, b, t: 0 });
      this.physics.ignorePair(a.body, b.body, true);
      a.body.wakeUp();
      b.body.wakeUp();
    }
  }

  /** Moves the lighter one up and away from the other, against its weight. */
  private ease(p: Pair, dt: number): void {
    const [m, o] = p.a.def.massKg <= p.b.def.massKg ? [p.a, p.b] : [p.b, p.a];
    const tm = m.body.translation(), to = o.body.translation(), v = m.body.linvel();
    let dx = tm.x - to.x, dz = tm.z - to.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.05) { dx /= d; dz /= d; } else { const a = m.id * 2.4; dx = Math.cos(a); dz = Math.sin(a); }
    const k = Math.min(1, UNTANGLE.easeRate * dt);
    const side = UNTANGLE.sideSpeed, up = UNTANGLE.upSpeed;
    m.body.setLinvel({ x: v.x + (dx * side - v.x) * k, y: v.y + (up - v.y) * k, z: v.z + (dz * side - v.z) * k }, true);
  }

  private release(key: string, p: Pair, alive: boolean): void {
    this.pairs.delete(key);
    this.physics.ignorePair(p.a.body, p.b.body, false);
    if (!alive) return;
    this.separated++;
    this.rest.set(key, this.time + UNTANGLE.restS);
    if (this.rest.size > 200) for (const [k, t] of this.rest) if (t < this.time) this.rest.delete(k);
    if (this.suspects.size > 400) this.suspects.clear();
  }
}

/** Signed distance between two items (negative: how deep they are in each other), or null if further than `margin`. */
export function depth(a: Item, b: Item, margin: number): number | null {
  let best: number | null = null;
  for (let i = 0; i < a.body.numColliders(); i++) {
    for (let j = 0; j < b.body.numColliders(); j++) {
      const c = a.body.collider(i).contactCollider(b.body.collider(j), margin);
      if (c && (best === null || c.distance < best)) best = c.distance;
    }
  }
  return best;
}
