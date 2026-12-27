import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/physicsWorld';
import { BARRIER_GROUPS } from '../physics/groups';
import { FACTORY, FACTORY_SITE, METALS, PLANT_IDS, PRODUCTS, type PlantId } from '../data/factory';
import { WORLD } from '../data/world';
import type { GameState } from '../state/gameState';
import type { AtmosphereSample } from '../render/atmosphere';
import { Kit } from '../render/kit';
import { mergeStatic } from '../render/mergeStatic';
import { boxGeo, surface } from '../render/textures';
import { setRoof } from '../render/weather';
import { factoryKg, storeCapacity, type FactoryEvent } from '../systems/factory';
import { fr } from '../i18n/fr';
import { fenceRun } from './yard';
import { YardLights } from './yardLights';
import { ScaleDisplay } from './scaleDisplay';
import { buildPlant, CONSOLE, DARK, shed, shedSolids, signBoard, STEEL, type PlantView } from './refineryPlants';
import { Drone, GoodsTruck, UnitPile } from './refineryMovers';

/**
 * The refinery's land (GDD § 14), east of the yard: a closed fence with a "for sale" board until it is bought, then the
 * ground, its fence, the trucks' lane, the workshops that stand, the warehouse with what is in store, drone and trucks.
 */

const S = FACTORY_SITE;
/** Kilograms one stored unit stands for, before the warehouse grows. */
const UNIT_KG = { powder: 25, cast: 40, ingot: 40, coil: 60 };

/** A part of the site with its solids, built and removed as a whole. */
class Part {
  readonly root = new THREE.Group();
  private readonly body: RAPIER.RigidBody;
  constructor(private readonly scene: THREE.Object3D, private readonly physics: PhysicsWorld) {
    scene.add(this.root);
    this.body = physics.world.createRigidBody(physics.rapier.RigidBodyDesc.fixed());
  }
  solid = (x: number, y: number, z: number, w: number, h: number, d: number, barrier = false): void => {
    const c = this.physics.rapier.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z).setFriction(0.8);
    if (barrier) c.setCollisionGroups(BARRIER_GROUPS);
    this.physics.world.createCollider(c, this.body);
  };
  remove(): void {
    this.scene.remove(this.root);
    this.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.userData.shared) m.geometry.dispose(); });
    this.physics.world.removeRigidBody(this.body);
  }
}

interface Smoke { m: THREE.Sprite; age: number; vx: number }

export class Refinery {
  /** Not drawn by the AO pass: halos, smoke. */
  readonly aoHidden = [new THREE.Group()];
  private readonly root = new THREE.Group();
  private land: Part | null = null;
  private gateOpen: boolean | null = null;
  private gate: Part | null = null;
  private store: { part: Part; level: number } | null = null;
  private solar: { part: Part; key: string } | null = null;
  private readonly plants = new Map<PlantId, { part: Part; view: PlantView; risen: number }>();
  private piles: UnitPile | null = null;
  private pilesKey = '';
  private board: ScaleDisplay | null = null;
  private lights: YardLights | null = null;
  private readonly plantLights = new YardLights();
  /** The covered conveyor from the yard's intake to the grinding workshop. */
  private gallery: Part | null = null;
  private drone: Drone | null = null;
  private truck: GoodsTruck | null = null;
  private readonly smoke: Smoke[] = [];
  private smokeT = 0;
  private boardT = 0;

  constructor(
    scene: THREE.Scene, private readonly physics: PhysicsWorld,
    /** The containers standing there before. */
    private readonly before: THREE.Object3D,
    private readonly dust: (p: { x: number; y: number; z: number }, k: number) => void,
  ) {
    this.root.name = 'refinery';
    scene.add(this.root, ...this.aoHidden);
  }

  get dronePosition(): THREE.Vector3 | null { return this.drone?.flying ? this.drone.group.position : null; }

  /** Builds what is owned and not there yet, removes the rest (another game was loaded). */
  sync(state: GameState): void {
    const o = state.factory.owned, has = o.land > 0;
    if (this.gateOpen !== has) {
      this.gate?.remove();
      this.gate = this.buildGate((this.gateOpen = has));
      this.before.visible = !has;
    }
    if (has && !this.land) this.buildLand();
    else if (!has && this.land) this.clearLand();
    if (this.store && (!has || this.store.level !== o.store)) {
      this.store.part.remove();
      this.store = null;
      this.board = null;
    }
    if (has && !this.store) this.buildStore(o.store);
    for (const id of PLANT_IDS) {
      const v = this.plants.get(id), want = has && o[id] > 0;
      if (want && !v) this.buildPlant(id, state.factory.plants[id].buildLeft > 0);
      else if (!want && v) {
        v.part.remove();
        this.plants.delete(id);
        setRoof(1 + PLANT_IDS.indexOf(id), null);
      }
    }
    if (this.drone) this.drone.group.visible = o.drone > 0;
    const linked = has && o.mill > 0;
    if (linked && !this.gallery) this.gallery = this.buildGallery();
    else if (!linked && this.gallery) {
      this.gallery.remove();
      this.gallery = null;
    }
    this.syncSolar(state);
  }

  // ---- What does not change ------------------------------------------------------------------------------------------

  private buildGate(open: boolean): Part {
    const p = new Part(this.root, this.physics), kit = new Kit(), H = WORLD.ground.halfSize, { z0, z1 } = S.gate, mid = (z0 + z1) / 2, w = z1 - z0;
    if (!open) {
      fenceRun(p.root, p.solid, H, mid, w, false);
      const x = H - 0.34;
      kit.box('paint', DARK, x, 1.45, mid, 0.05, 1.5, 3.5);
      kit.panel(signBoard(fr.factory.forSale, 0xc4402c, 3.4, 0.8), x - 0.035, 1.76, mid, 3.4, 0.8, -Math.PI / 2);
      kit.panel(signBoard(fr.factory.forSaleSub, 0x2b3a48, 3.4, 0.56), x - 0.035, 1.04, mid, 3.4, 0.56, -Math.PI / 2);
    } else {
      for (const z of [z0, z1]) {
        kit.box('blocks', 0xffffff, H, 1.3, z, 0.5, 2.6, 0.5);
        kit.box('paint', DARK, H, 3.1, z, 0.26, 1.4, 0.26);
        p.solid(H, 1.9, z, 0.5, 3.8, 0.5);
      }
      kit.box('paint', DARK, H, 4, mid, 0.3, 0.24, w + 0.5);
      const mat = signBoard(fr.factory.gate, 0x2f7f86, w - 0.8, 0.9);
      kit.box('paint', DARK, H, 4.6, mid, 0.14, 1, w - 0.7);
      for (const s of [-1, 1]) kit.panel(mat, H + s * 0.08, 4.6, mid, w - 0.8, 0.9, (s * Math.PI) / 2);
      kit.box('hazard', 0xffffff, H, 0.008, mid, 0.5, 0.016, w - 0.5);
    }
    kit.build(p.root, true);
    mergeStatic(p.root);
    return p;
  }

  /** From the hood in the yard, through the fence, up into the workshop's wall. */
  private buildGallery(): Part {
    const p = new Part(this.root, this.physics), kit = new Kit(), z = S.intake.z, H = WORLD.ground.halfSize;
    const a = { x: S.intake.x + 1.45, y: 1.75 }, b = { x: S.plants.mill.x - S.plant.w / 2 + 0.1, y: 3.45 };
    const len = Math.hypot(b.x - a.x, b.y - a.y), rz = Math.atan2(b.y - a.y, b.x - a.x), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    kit.box('corrugated', 0x2f7f86, mx, my, z, len, 1.25, 1.35, 0, 0, rz);
    // Roof, windows, floor beams.
    const at = (u: number, up: number): [number, number] => [mx + u * Math.cos(rz) - up * Math.sin(rz), my + u * Math.sin(rz) + up * Math.cos(rz)];
    const [rx, ry] = at(0, 0.68), [wx, wy] = at(0.15, 0.12), [fx, fy] = at(0, -0.66);
    kit.box('paint', 0xf0ebdf, rx, ry, z, len + 0.16, 0.1, 1.6, 0, 0, rz);
    kit.box('plastic', 0xa9c6d6, wx, wy, z, len - 0.9, 0.42, 1.38, 0, 0, rz);
    for (const e of [-1, 1]) kit.box('paint', DARK, fx, fy, z + e * 0.6, len, 0.16, 0.12, 0, 0, rz);
    for (const e of [-1, 1]) kit.box('paint', DARK, H + 1.7, 1.02, z + e * 0.6, 0.14, 2.04, 0.14);
    // Where it goes through the fence, and into the wall.
    for (const e of [-1, 1]) kit.box('blocks', 0xffffff, H, 1.5, z + e * 0.92, 0.5, 3, 0.4);
    kit.box('hazard', 0xffffff, H, 3.05, z, 0.54, 0.22, 2.3);
    kit.box('paint', DARK, b.x - 0.12, b.y, z, 0.16, 1.7, 1.7);
    p.solid(H, 1.5, z, 0.5, 3, 2.3);
    p.solid(mx + 0.3, 2.9, z, len - 0.5, 1.7, 1.4);
    p.solid(H + 1.7, 1, z, 0.2, 2, 1.4);
    kit.build(p.root, true);
    return p;
  }

  private buildLand(): void {
    const p = (this.land = new Part(this.root, this.physics)), kit = new Kit(false), L = S.land, w = L.x1 - L.x0, d = L.z1 - L.z0, cx = (L.x0 + L.x1) / 2, cz = (L.z0 + L.z1) / 2;
    const T = WORLD.ground.thickness, l = S.lane;
    const slab = new THREE.Mesh(boxGeo(w - 0.02, 0.3, d), surface('slab', { color: 0xe9e4d8 }));
    slab.position.set(cx + 0.01, -0.15, cz);
    slab.receiveShadow = true;
    p.root.add(slab);
    p.solid(cx, -T / 2, cz, w, T, d);
    // The trucks' lane, and on through the meadow.
    const asphalt = 0xb9bbc0, y = 0.012;
    const strip = (x0: number, z0: number, x1: number, z1: number) => kit.box('tarmac', asphalt, (x0 + x1) / 2, y - 0.05, (z0 + z1) / 2, Math.abs(x1 - x0) || l.width, 0.1, Math.abs(z1 - z0) || l.width);
    for (const z of [l.z0, l.z1]) strip(l.x + l.r, z, l.farX, z);
    strip(l.x, l.z0 + l.r, l.x, l.z1 - l.r);
    for (const [z, a] of [[l.z0 + l.r, Math.PI / 2], [l.z1 - l.r, Math.PI]]) {
      kit.geo('tarmac', asphalt, new THREE.RingGeometry(l.r - l.width / 2, l.r + l.width / 2, 20, 1, a, Math.PI / 2), new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(l.x + l.r, y, z), false);
    }
    for (const e of [-1, 1]) kit.box('paint', 0xe9e7de, l.x + (e * (l.width - 0.3)) / 2, y + 0.003, (l.z0 + l.z1) / 2, 0.12, 0.006, l.z1 - l.z0 - 2 * l.r);
    kit.box('paint', 0xf0b323, l.x, y + 0.003, l.stopZ + 4.6, l.width - 0.6, 0.006, 0.3);
    // The aisle between the workshops, painted.
    for (const z of [-16.2, -7.3]) kit.box('paint', 0xf0b323, 42.5, 0.006, z, 20.5, 0.012, 0.13);
    for (let x = 34; x < 52; x += 3.2) kit.box('paint', 0xe9e7de, x, 0.006, -11.75, 1.5, 0.012, 0.12);
    // The drone's pad.
    const pad = S.pad;
    kit.cyl('concrete', 0xd6d2c8, pad.x, pad.y / 2, pad.z, 1.35, 1.25, pad.y, 28);
    kit.geo('paint', 0xf08a24, new THREE.RingGeometry(0.95, 1.12, 32).rotateX(-Math.PI / 2), new THREE.Matrix4().setPosition(pad.x, pad.y + 0.006, pad.z), false);
    for (const e of [-1, 1]) kit.box('paint', 0xf6f1e4, pad.x + e * 0.3, pad.y + 0.006, pad.z, 0.14, 0.008, 1);
    kit.box('paint', 0xf6f1e4, pad.x, pad.y + 0.006, pad.z, 0.5, 0.008, 0.14);
    p.solid(pad.x, pad.y / 2, pad.z, 2.1, pad.y, 2.1);
    // Fence, with two gaps for the lane that only trucks go through.
    const fence = new THREE.Group(), gap = l.width / 2 + 0.6;
    p.root.add(fence);
    for (const z of [L.z0, L.z1]) fenceRun(fence, p.solid, cx, z, w, true);
    const runs = [[L.z0, l.z0 - gap], [l.z0 + gap, l.z1 - gap], [l.z1 + gap, L.z1]];
    for (const [a, b] of runs) if (b - a > 0.3) fenceRun(fence, p.solid, L.x1, (a + b) / 2, b - a, false);
    for (const z of [l.z0, l.z1]) {
      p.solid(L.x1, 1.5, z, 0.3, 3, 2 * gap, true);
      for (const e of [-1, 1]) {
        kit.box('blocks', 0xffffff, L.x1, 1.3, z + e * gap, 0.5, 2.6, 0.5);
        p.solid(L.x1, 1.3, z + e * gap, 0.5, 2.6, 0.5);
      }
    }
    // Lamps.
    const lights = (this.lights = new YardLights());
    for (const [x, z] of [[43, -17.4], [59.4, -23.5], [59.4, 1.6], [33.6, 4.6], [33.6, -27.6]]) {
      kit.cyl('concrete', 0xffffff, x, 0.2, z, 0.24, 0.2, 0.4, 10);
      kit.cyl('paint', DARK, x, 3.4, z, 0.1, 0.07, 6.4, 10);
      kit.box('paint', DARK, x, 6.6, z, 1.3, 0.1, 0.3);
      for (const e of [-1, 1]) {
        kit.geo(lights.head, 0xffffff, new THREE.BoxGeometry(0.42, 0.06, 0.26), new THREE.Matrix4().setPosition(x + e * 0.42, 6.53, z), false);
        lights.halo(x + e * 0.42, 6.45, z, 1.3);
      }
      lights.pool(x, z, 7.5);
      p.solid(x, 2, z, 0.3, 4, 0.3);
    }
    lights.build(this.aoHidden[0]);
    kit.build(p.root, true);
    mergeStatic(p.root);
    this.piles = new UnitPile(48);
    this.drone = new Drone();
    this.truck = new GoodsTruck();
    this.root.add(this.piles.group, this.drone.group, this.truck.group);
  }

  private clearLand(): void {
    this.land!.remove();
    this.land = null;
    for (const o of this.lights!.objects) o.removeFromParent();
    this.lights = null;
    for (const g of [this.piles!.group, this.drone!.group, this.truck!.group]) this.root.remove(g);
    this.piles = this.drone = this.truck = null;
    this.pilesKey = '';
    setRoof(5, null);
  }

  /** Racks from the start; walls and roof with the warehouse. */
  private buildStore(level: number): void {
    const p = new Part(this.root, this.physics), kit = new Kit(), s = S.store, hd = s.d / 2;
    kit.at(s.x, 0, s.z, 0, () => {
      kit.box('concrete', 0xdedace, 0, 0.012, 0, s.w, 0.024, s.d);
      // Three rows of shelves (one per metal), four bays (one per product).
      METALS.forEach((_, r) => {
        const x = 1.75 - r * 1.75;
        for (let i = 0; i <= 4; i++) for (const e of [-1, 1]) kit.box('paint', 0x2f6fa8, x + e * 0.5, 1.35, -hd + 0.5 + i * 3, 0.09, 2.7, 0.09);
        for (const y of [0.16, 1.5]) for (const e of [-1, 1]) kit.box('paint', 0xf08a24, x + e * 0.5, y, 0, 0.07, 0.12, 12);
        for (const y of [0.24, 1.58]) kit.box('boards', 0xc9a876, x, y, 0, 1.0, 0.04, 12);
        p.solid(s.x + x, 1.3, s.z, 1.05, 2.6, 12.1);
      });
      if (level > 0) {
        // The shed's open front looks west, towards the workshops.
        kit.at(0, 0, 0, -Math.PI / 2, () => shed(kit, s.d + 0.4, s.w + 0.6, s.h, 0x5f7460, fr.factory.items.store, this.plantLights));
        kit.box('paint', 0xf0ebdf, s.w / 2 + 0.34, 1.5, 0, 0.06, 2.6, 4.2);
        for (let i = 0; i < 7; i++) kit.box('paint', STEEL, s.w / 2 + 0.38, 0.45 + i * 0.36, 0, 0.02, 0.03, 4.2);
        kit.box('hazard', 0xffffff, s.w / 2 + 0.55, 0.45, 0, 0.5, 0.9, 4.6);
      }
    });
    if (level > 0) {
      for (const [x, y, z, w, h, d] of shedSolids(s.d + 0.4, s.w + 0.6, s.h)) p.solid(s.x - z, y, s.z + x, d, h, w);
      setRoof(5, { x0: s.x - s.w / 2 - 0.6, z0: s.z - hd - 0.6, x1: s.x + s.w / 2 + 0.6, z1: s.z + hd + 0.6, y: s.h });
    } else setRoof(5, null);
    this.board = new ScaleDisplay(2.6, 0.8, '#43c8a0');
    this.board.mesh.position.set(s.x - s.w / 2 - 0.55, level > 0 ? 3.05 : 2.9, s.z);
    this.board.mesh.rotation.y = -Math.PI / 2;
    this.boardT = 0;
    p.root.add(this.board.mesh);
    kit.build(p.root, true);
    this.store = { part: p, level };
  }

  /** Panels on every roof that stands, on the side that sees the sun. */
  private syncSolar(state: GameState): void {
    const f = state.factory, on = f.owned.solar > 0;
    const ids = on ? PLANT_IDS.filter((id) => f.owned[id] > 0 && f.plants[id].buildLeft <= 0) : [], key = ids.join();
    if ((this.solar?.key ?? '') === key) return;
    this.solar?.part.remove();
    this.solar = null;
    if (!key) return;
    const part = new Part(this.root, this.physics), kit = new Kit(), { w, h } = S.plant, slope = Math.atan2(1.15, w / 2);
    for (const id of ids) {
      const at = S.plants[id];
      for (const s of [-1, 1]) for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) {
        // Around the skylight in the middle of each side.
        const u = i ? 3.75 : 1.02, x = s * u, y = h + 1.15 * (1 - u / (w / 2)) + 0.19, z = (j - 1.5) * 1.75;
        kit.box('paint', 0xc9d0d6, at.x + x, y, at.z + z, 1.2, 0.05, 1.68, 0, 0, -s * slope);
        kit.box('plastic', 0x16305c, at.x + x + s * 0.01, y + 0.03, at.z + z, 1.12, 0.03, 1.6, 0, 0, -s * slope);
        for (const e of [-0.4, 0, 0.4]) kit.box('paint', 0x8fa6c4, at.x + x + s * 0.012, y + 0.034, at.z + z + e, 1.12, 0.03, 0.02, 0, 0, -s * slope);
      }
    }
    kit.build(part.root, true);
    this.solar = { part, key };
  }

  private buildPlant(id: PlantId, site: boolean): void {
    const p = new Part(this.root, this.physics), at = S.plants[id], view = buildPlant(id, this.plantLights), { w, d, h } = S.plant;
    view.group.position.set(at.x, 0, at.z);
    view.group.rotation.y = at.ry;
    p.root.add(view.group);
    const c = Math.cos(at.ry), sn = Math.sin(at.ry);
    for (const [x, y, z, bw, bh, bd] of view.solids) p.solid(at.x + x * c + z * sn, y, at.z - x * sn + z * c, bw, bh, bd);
    if (site) p.solid(at.x, 1.5, at.z, w, 3, d, true);
    else setRoof(1 + PLANT_IDS.indexOf(id), { x0: at.x - w / 2 - 0.3, z0: at.z - d / 2 - 0.3, x1: at.x + w / 2 + 0.3, z1: at.z + d / 2 + 0.3, y: h });
    if (site) {
      const kit = new Kit(), g = new THREE.Group();
      g.name = 'scaffold';
      for (const x of [-w / 2 - 0.5, 0, w / 2 + 0.5]) for (const z of [-d / 2 - 0.5, d / 2 + 0.5]) kit.box('paint', 0xf0b323, x, 3.1, z, 0.1, 6.2, 0.1);
      for (const y of [2, 4, 6]) for (const z of [-d / 2 - 0.5, d / 2 + 0.5]) { kit.box('paint', STEEL, 0, y, z, w + 1.2, 0.07, 0.07); if (y < 6) kit.box('boards', 0xd8b98a, 0, y + 0.06, z, w + 1, 0.05, 0.6); }
      for (const y of [2, 4, 6]) for (const x of [-w / 2 - 0.5, w / 2 + 0.5]) kit.box('paint', STEEL, x, y, 0, 0.07, 0.07, d + 1.1);
      kit.box('hazard', 0xffffff, 0, 1, d / 2 + 0.85, w, 0.24, 0.08);
      kit.build(g, true);
      g.position.set(at.x, 0, at.z);
      g.rotation.y = at.ry;
      p.root.add(g);
    }
    this.plants.set(id, { part: p, view, risen: site ? 0 : 1 });
  }

  // ---- What moves ----------------------------------------------------------------------------------------------------

  update(dt: number, state: GameState, a: AtmosphereSample, events: readonly FactoryEvent[]): void {
    this.plantLights.update(a);
    if (!this.land) return;
    this.lights!.update(a);
    const f = state.factory, { h, w } = S.plant;
    for (const [id, p] of [...this.plants]) {
      const st = f.plants[id];
      if (st.buildLeft <= 0 && p.part.root.getObjectByName('scaffold')) {
        // Finished: again, without the building site around it.
        p.part.remove();
        this.plants.delete(id);
        this.buildPlant(id, false);
        this.syncSolar(state);
        for (let i = 0; i < 6; i++) this.dust({ x: S.plants[id].x + (i - 2.5) * 1.6, y: 0.3, z: S.plants[id].z + (S.plants[id].ry ? -5 : 5) }, 1);
        continue;
      }
      if (st.buildLeft > 0) {
        // It comes out of the ground behind its scaffolding.
        p.view.group.position.y = -(h + 1.6) * (st.buildLeft / FACTORY.buildS);
        if (dt > 0 && Math.random() < dt * 5) this.dust({ x: S.plants[id].x + (Math.random() - 0.5) * w, y: 0.2, z: S.plants[id].z + (Math.random() < 0.5 ? -4.8 : 4.8) }, 0.6);
      }
      p.view.update(dt, st, f.owned[id], events.some((e) => e.type === 'batch' && e.plant === id));
    }
    this.drone!.update(dt, state);
    this.truck!.update(state);
    this.updateStore(dt, state);
    this.updateSmoke(dt, f.owned.foundry > 0 && f.plants.foundry.buildLeft <= 0 && f.plants.foundry.on && !!f.plants.foundry.batch);
  }

  private updateStore(dt: number, state: GameState): void {
    const f = state.factory, big = [1, 2, 3.5, 7][f.owned.store], piles = this.piles!;
    const counts = PRODUCTS.map((p) => METALS.map((m) => Math.min(12, Math.ceil(f.stock[p][m] / (UNIT_KG[p] * big) - 0.02))));
    const key = JSON.stringify(counts);
    if (key !== this.pilesKey) {
      this.pilesKey = key;
      piles.clear();
      PRODUCTS.forEach((p, pi) => METALS.forEach((m, mi) => {
        for (let i = 0; i < counts[pi][mi]; i++) {
          const col = i % 6, low = i < 6;
          // Three along the bay, two deep, on two shelves.
          const x = S.store.x + 1.75 - mi * 1.75 + (col < 3 ? -0.24 : 0.26), z = S.store.z - 4.5 + pi * 3 + ((col % 3) - 1) * 0.88;
          if ((p === 'coil' || p === 'cast') && col > 2) continue;
          piles.put(p, m, p === 'coil' || p === 'cast' ? x + 0.24 : x, low ? 0.26 : 1.6, z, p === 'coil' ? Math.PI / 2 : p === 'ingot' ? Math.PI / 2 : 0);
        }
      }));
      piles.done();
    }
    this.boardT -= dt;
    if (this.boardT > 0 || !this.board) return;
    this.boardT = 1;
    const kg = factoryKg(state), cap = storeCapacity(state);
    this.board.draw([
      { text: fr.factory.board, size: 30, bold: true },
      { text: `${fr.kg(kg)} / ${fr.kg(cap)}`, size: 40, bold: true, color: kg > cap * 0.95 ? '#ff7a5c' : kg > cap * 0.75 ? '#f2a33a' : '#8ef08a' },
    ]);
  }

  /** Smoke over the furnace. */
  private updateSmoke(dt: number, on: boolean): void {
    if (this.smoke.length === 0) {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 3, 32, 32, 31);
      r.addColorStop(0, 'rgba(255,255,255,0.8)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, 64, 64);
      const map = new THREE.CanvasTexture(c);
      for (let i = 0; i < 14; i++) {
        const m = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0xb9b2aa, transparent: true, depthWrite: false, opacity: 0 }));
        m.visible = false;
        this.aoHidden[0].add(m);
        this.smoke.push({ m, age: 9, vx: 0 });
      }
    }
    this.smokeT -= dt;
    if (on && this.smokeT <= 0) {
      const s = this.smoke.reduce((a, b) => (b.age > a.age ? b : a)), at = S.plants.foundry;
      this.smokeT = 0.45;
      Object.assign(s, { age: 0, vx: 0.3 + Math.random() * 0.4 });
      s.m.position.set(at.x - 2.3, S.plant.h + 1.9, at.z - 1.9);
    }
    for (const s of this.smoke) {
      s.age += dt;
      s.m.visible = s.age < 6;
      if (!s.m.visible) continue;
      s.m.position.y += dt * 1.1;
      s.m.position.x += dt * s.vx;
      s.m.scale.setScalar(0.9 + s.age * 0.55);
      s.m.material.opacity = 0.42 * Math.min(1, s.age * 3) * (1 - s.age / 6);
    }
  }

  // ---- Aiming --------------------------------------------------------------------------------------------------------

  /** A point of a workshop in the world. */
  spot(id: PlantId, x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    const at = S.plants[id], c = Math.cos(at.ry), s = Math.sin(at.ry);
    return out.set(at.x + x * c + z * s, y, at.z - x * s + z * c);
  }

  /** The workshop whose console the player looks at. */
  aimed(eye: THREE.Vector3, look: THREE.Vector3): PlantId | null {
    if (eye.x < S.land.x0) return null;
    for (const [id, p] of this.plants) {
      if (p.part.root.getObjectByName('scaffold')) continue;
      this.spot(id, CONSOLE.x, CONSOLE.y, CONSOLE.z, _v).sub(eye);
      const d = _v.length();
      if (d < 3 && _v.dot(look) / d > 0.9) return id;
    }
    return null;
  }
}

const _v = new THREE.Vector3();
