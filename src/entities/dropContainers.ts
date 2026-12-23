import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { ItemManager, Item } from './items';
import type { ItemId } from '../data/items';
import type { DropOff, GameState } from '../state/gameState';
import { WORLD } from '../data/world';
import { buildContainerMesh } from './vehicleModels';
import { ScaleDisplay } from './scaleDisplay';
import { flatMaterial } from '../render/materials';
import { formatClock } from '../systems/day';
import { payoutFactor } from '../systems/dropoffs';
import { padCount } from '../systems/shop';
import { fr } from '../i18n/fr';

interface Placed {
  group: THREE.Group;
  body: RAPIER.RigidBody;
  display: ScaleDisplay;
}

/**
 * Clients' containers standing on the drop-off pads (GDD § 4.3): physical (the player reaches in and takes the
 * items out), with a timer screen. Pads are painted on the ground.
 */
export class DropContainers {
  private readonly placed = new Map<number, Placed>();
  /** Painted markings, one group per pad (the last pad is an upgrade). */
  private readonly markings: THREE.Group[] = [];
  private refresh = 0;

  constructor(private readonly scene: THREE.Scene, private readonly physics: PhysicsWorld, private readonly items: ItemManager) {
    // Pad markings.
    const dp = WORLD.dropPads;
    const mat = flatMaterial(dp.lineColor);
    const L = dp.container.length + 0.6, W = dp.container.width + 0.6, lw = 0.12;
    for (const p of dp.pads) {
      const g = new THREE.Group();
      scene.add(g);
      this.markings.push(g);
      for (const [x, z, w, d] of [
        [p.x, p.z - L / 2, W, lw], [p.x, p.z + L / 2, W, lw], [p.x - W / 2, p.z, lw, L], [p.x + W / 2, p.z, lw, L],
      ]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.01, d), mat);
        m.position.set(x, 0.006, z);
        m.receiveShadow = true;
        g.add(m);
      }
    }
  }

  /** Shows the markings of the pads available (after a purchase, a load). */
  syncPads(state: GameState): void {
    const n = padCount(state);
    this.markings.forEach((g, i) => { g.visible = i < n; });
  }

  has(pad: number): boolean {
    return this.placed.has(pad);
  }

  /** Puts a physical container on the pad and fills it with the load. */
  place(pad: number, load: ItemId[]): void {
    if (this.placed.has(pad)) return;
    const dp = WORLD.dropPads;
    const c = dp.container;
    const p = dp.pads[pad];
    const R = this.physics.rapier;
    const group = buildContainerMesh();
    group.position.set(p.x, 0, p.z);
    this.scene.add(group);
    const body = this.physics.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(p.x, 0, p.z));
    const col = (x: number, y: number, z: number, w: number, h: number, d: number) =>
      this.physics.world.createCollider(R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z).setFriction(0.8), body);
    const L = c.length, W = c.width, H = c.height, t = c.wall;
    col(0, t / 2, 0, W, t, L);
    col(-W / 2 + t / 2, H / 2, 0, t, H, L);
    col(W / 2 - t / 2, H / 2, 0, t, H, L);
    col(0, H / 2, -L / 2 + t / 2, W, H, t);
    col(0, H / 2, L / 2 - t / 2, W, H, t);

    // Timer screen on the yard side (+X).
    const display = new ScaleDisplay(1.4, 0.7, '#2f7d6d');
    display.mesh.position.set(W / 2 + 0.05, 0.62, 0);
    display.mesh.rotation.y = Math.PI / 2;
    group.add(display.mesh);
    this.placed.set(pad, { group, body, display });

    // The load, stacked loosely inside.
    load.forEach((id, i) => {
      const at = { x: 0, y: 0, z: 0 }, q = new THREE.Quaternion();
      for (let k = 0; k < 10; k++) {
        at.x = p.x + (Math.random() - 0.5) * (W - 0.8);
        at.z = p.z + (Math.random() - 0.5) * (L - 0.9);
        at.y = 0.45 + i * 0.12 + k * 0.05;
        q.setFromEuler(new THREE.Euler(Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3));
        if (!this.items.overlaps(id, at, q)) break;
      }
      this.items.spawn(id, at, q);
    });
    this.refresh = 0;
  }

  /** Waste still inside the container on `pad`, or falling into it (the held one and rare finds excepted). */
  itemsInside(pad: number, held: (it: Item) => boolean): Item[] {
    return this.allInside(pad, held).filter((it) => !it.def.find);
  }

  private allInside(pad: number, held: (it: Item) => boolean): Item[] {
    const pl = this.placed.get(pad);
    if (!pl) return [];
    const c = WORLD.dropPads.container;
    const p = pl.group.position;
    const out: Item[] = [];
    for (const it of this.items.all()) {
      if (held(it)) continue;
      const t = it.body.translation();
      if (Math.abs(t.x - p.x) < c.width / 2 && Math.abs(t.z - p.z) < c.length / 2 && t.y < 8 && t.y > -0.5) out.push(it);
    }
    return out;
  }

  /** The driver takes the container: the waste still inside goes with it, a rare find is left beside the pad. */
  remove(pad: number, held: (it: Item) => boolean): void {
    const pl = this.placed.get(pad);
    if (!pl) return;
    const side = pl.group.position.x + WORLD.dropPads.container.width / 2 + 0.8;
    for (const it of this.allInside(pad, held)) {
      if (it.def.find) {
        it.body.setTranslation({ x: side, y: 0.8, z: it.body.translation().z }, true);
        it.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      } else this.items.despawn(it);
    }
    this.scene.remove(pl.group);
    this.physics.world.removeRigidBody(pl.body);
    this.placed.delete(pad);
  }

  clear(): void {
    for (const pad of [...this.placed.keys()]) this.remove(pad, () => false);
  }

  /** Per frame: timer screens (a few times per second). */
  update(state: GameState, held: (it: Item) => boolean, dt: number): void {
    this.refresh -= dt;
    if (this.refresh > 0) return;
    this.refresh = 0.25;
    for (const d of state.dropoffs) {
      const pl = this.placed.get(d.padIndex);
      if (!pl || d.status === 'done' || d.status === 'incoming') continue;
      pl.display.draw(lines(d, state.clockMin, this.itemsInside(d.padIndex, held).length));
    }
  }
}

function lines(d: DropOff, clock: number, count: number) {
  const left = d.deadlineMin - clock;
  const f = payoutFactor(d, clock);
  const color = left > 30 ? '#8ef08a' : left > 0 ? '#f2c230' : '#ff6b5b';
  return [
    { text: fr.dropoff.screenTitle(d.padIndex + 1), size: 30, color: '#7fd1bf', bold: true },
    left > 0
      ? { text: fr.dropoff.before(formatClock(d.deadlineMin), Math.ceil(left)), size: 34, color, bold: true }
      : { text: fr.dropoff.late(Math.floor(-left), Math.round((1 - f) * 100)), size: 34, color, bold: true },
    count > 0
      ? { text: fr.dropoff.itemsLeft(count), size: 30 }
      : { text: fr.dropoff.empty, size: 30, color: '#8ef08a', bold: true },
    { text: fr.dropoff.pay(fr.eur(d.fee * f)), size: 26, color: '#9fb0bf' },
  ];
}
