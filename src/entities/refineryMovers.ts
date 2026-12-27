import * as THREE from 'three';
import { FACTORY, FACTORY_SITE, type Metal, type Product } from '../data/factory';
import type { GameState } from '../state/gameState';
import { Sculpt, tint } from '../render/sculpt';
import { lathe } from '../render/geometry';
import { buildVehicle, type VehicleModel } from './vehicleModels';
import { METAL_MATS } from './refineryPlants';

/** What moves around the refinery (GDD § 14): the freight drone and the trucks. They follow the state's timers. */

const smooth = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

/** One unit of a product, as stored and as shipped. Origin on the ground. */
export const UNIT_GEO: Record<Product, THREE.BufferGeometry> = {
  powder: lathe([[0.3, 0], [0.32, 0.03], [0.3, 0.06], [0.3, 0.36], [0.32, 0.38], [0.3, 0.4], [0.3, 0.74], [0.32, 0.77], [0.27, 0.8], [0, 0.8]], 14),
  cast: new THREE.BoxGeometry(0.78, 0.3, 0.6).translate(0, 0.15, 0),
  ingot: stack(),
  coil: ring(),
};
function stack(): THREE.BufferGeometry {
  const s = new Sculpt();
  for (let l = 0; l < 3; l++) for (let i = 0; i < 3; i++) s.box('white', l % 2 ? 0.76 : 0.23, 0.13, l % 2 ? 0.18 : 0.6, [l % 2 ? 0 : (i - 1) * 0.26, 0.07 + l * 0.14, l % 2 ? (i - 1) * 0.21 : 0]);
  return s.build();
}
function ring(): THREE.BufferGeometry {
  const g = lathe([[0.16, -0.32], [0.45, -0.32], [0.47, -0.28], [0.47, 0.28], [0.45, 0.32], [0.16, 0.32], [0.16, -0.32]], 26);
  return g.rotateX(Math.PI / 2).translate(0, 0.47, 0);
}

/** Many units of the products at once, one instanced mesh each, colored by metal. */
export class UnitPile {
  readonly group = new THREE.Group();
  private readonly meshes: Record<Product, THREE.InstancedMesh>;
  private readonly m = new THREE.Matrix4();

  constructor(max: number) {
    const mk = (p: Product) => {
      const mat = new THREE.MeshStandardMaterial({ roughness: p === 'powder' ? 0.6 : 0.34, metalness: p === 'powder' ? 0.15 : 0.5 });
      const im = new THREE.InstancedMesh(UNIT_GEO[p], mat, max);
      im.castShadow = im.receiveShadow = true;
      im.frustumCulled = false;
      im.count = 0;
      this.group.add(im);
      return im;
    };
    this.meshes = { powder: mk('powder'), cast: mk('cast'), ingot: mk('ingot'), coil: mk('coil') };
  }
  clear(): void {
    for (const m of Object.values(this.meshes)) m.count = 0;
  }
  put(p: Product, metal: Metal, x: number, y: number, z: number, ry = 0): void {
    const im = this.meshes[p];
    if (im.count >= im.instanceMatrix.count) return;
    im.setMatrixAt(im.count, this.m.makeRotationY(ry).setPosition(x, y, z));
    im.setColorAt(im.count, METAL_MATS[metal].color);
    im.count++;
  }
  done(): void {
    for (const m of Object.values(this.meshes)) {
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}

/** Freight drone: flies from its pad to a bin, lifts a bale with its magnet, drops it in the hopper. */
export class Drone {
  readonly group = new THREE.Group();
  private readonly rotors: THREE.Mesh[] = [];
  private readonly rope: THREE.Mesh;
  private readonly hook = new THREE.Group();
  private readonly bale: THREE.Mesh;
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private phase = '';
  private t = 0;
  private spin = 0;
  /** How hard it is working, for its sound. */
  get flying(): boolean { return this.spin > 0.5; }

  constructor() {
    const s = new Sculpt(), P = FACTORY_SITE.pad, white = tint('white', 0xf0ece0), orange = tint('white', 0xf08a24);
    s.add(lathe([[0, -0.16], [0.42, -0.14], [0.6, 0], [0.5, 0.17], [0.2, 0.26], [0, 0.27]], 22), white);
    s.add(lathe([[0.605, -0.03], [0.625, 0], [0.605, 0.03]], 22), orange);
    s.box('glass', 0.34, 0.12, 0.1, [0, 0.06, 0.53]);
    s.sides((e) => s.rod('amber', 0.035, 0.03, [e * 0.27, 0, 0.55], [90, 0, 0], 10));
    for (const ex of [-1, 1]) for (const ez of [-1, 1]) {
      s.bar(tint('iron', 0x3a4046), [ex * 0.35, 0.05, ez * 0.35], [ex * 1.0, 0.14, ez * 1.0], 0.055, 8);
      s.rod(orange, 0.12, 0.2, [ex, 0.18, ez], [0, 0, 0], 14);
      s.add(new THREE.TorusGeometry(0.56, 0.035, 6, 26), 'iron', [ex, 0.24, ez], [90, 0, 0]);
      s.bar('iron', [ex * 0.4, -0.05, ez * 0.4], [ex * 0.55, -0.42, ez * 0.55], 0.03, 6);
    }
    this.group.add(s.mesh());
    const r = new Sculpt();
    r.box('black', 1.04, 0.012, 0.09, [0, 0, 0], [8, 0, 0]);
    const blade = r.build();
    for (const ex of [-1, 1]) for (const ez of [-1, 1]) {
      const m = r.mesh();
      m.geometry = blade;
      m.position.set(ex, 0.3, ez);
      this.group.add(m);
      this.rotors.push(m);
    }
    this.rope = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1, 6).translate(0, -0.5, 0), new THREE.MeshStandardMaterial({ color: 0x2a2c30 }));
    const h = new Sculpt();
    h.rod(tint('white', 0xd23b2a), 0.3, 0.12, [0, 0, 0], [0, 0, 0], 20);
    h.rod('steelLight', 0.31, 0.04, [0, -0.08, 0], [0, 0, 0], 20);
    this.hook.add(h.mesh());
    const b = new Sculpt();
    for (let i = 0; i < 14; i++) b.box('white', 0.3 + (i % 3) * 0.12, 0.1, 0.4, [Math.sin(i * 2.4) * 0.17, -0.1 - (i % 5) * 0.09, Math.cos(i * 3.1) * 0.17], [i * 40, i * 77, i * 25]);
    this.bale = new THREE.Mesh(b.build(), METAL_MATS.steel);
    this.bale.position.y = -0.1;
    this.bale.castShadow = true;
    this.hook.add(this.bale);
    this.group.add(this.rope, this.hook);
    this.group.position.set(P.x, P.y + 0.42, P.z);
  }

  update(dt: number, state: GameState): void {
    const d = state.factory.drone, P = FACTORY_SITE.pad, H = FACTORY_SITE.hopper, T = FACTORY.drone, g = this.group.position;
    const phase = !d ? 'home' : d.picked ? `drop${state.factory.owned.drone}` : `pick${d.binId}`;
    if (phase !== this.phase) {
      this.phase = phase;
      this.t = 0;
      this.from.copy(g);
    }
    this.t += dt;
    let u: number, low = 0.55;
    if (!d) {
      this.to.set(P.x, P.y + 0.42, P.z);
      u = this.t / 7;
    } else if (!d.picked) {
      const b = state.bins.find((x) => x.id === d.binId);
      if (b) this.to.set(b.x, 4.6, b.z);
      u = (T.tripS - d.left) / (T.tripS * T.pickAt);
      low = 0.55 + 3.3 * smooth((u - 0.78) / 0.2);
    } else {
      this.to.set(H.x, H.y + 2.4, H.z);
      const span = T.tripS * (1 - T.pickAt);
      u = (span - d.left) / span;
      low = u < 0.15 ? 0.55 + 3.3 * (1 - smooth(u / 0.15)) : 0.55 + 0.7 * smooth((u - 0.85) / 0.12);
    }
    // Up, across, then down: never through a roof.
    const wait = d?.picked ? 0.12 : 0, k = smooth((u - wait) / (0.78 - wait));
    this.p.lerpVectors(this.from, this.to, k);
    const far = Math.hypot(this.to.x - this.from.x, this.to.z - this.from.z);
    const top = Math.min(9.5, 3 + far * 0.4), lift = smooth(k * 4) * smooth((1 - k) * 4);
    this.p.y = Math.max(this.p.y, THREE.MathUtils.lerp(this.p.y, top, lift));
    const vx = this.p.x - g.x, vz = this.p.z - g.z, v = dt > 0 ? Math.hypot(vx, vz) / dt : 0;
    const parked = !d && k >= 1;
    if (!parked) this.p.y += Math.sin(this.t * 2.1) * 0.05 * (k < 1 ? 1 : 0.6);
    g.copy(this.p);
    if (v > 0.5) {
      const yaw = Math.atan2(vx, vz), a = Math.atan2(Math.sin(yaw - this.group.rotation.y), Math.cos(yaw - this.group.rotation.y));
      this.group.rotation.y += a * Math.min(1, dt * 3);
    }
    this.group.rotation.order = 'YXZ';
    this.group.rotation.x += (Math.min(0.28, v * 0.02) - this.group.rotation.x) * Math.min(1, dt * 3);
    this.spin += ((parked ? 0 : 1) - this.spin) * Math.min(1, dt * 1.5);
    this.rotors.forEach((m, i) => { m.rotation.y += dt * this.spin * 38 * (i % 2 ? 1 : -1); });
    if (parked) low = 0.3;
    this.rope.scale.y = low;
    this.hook.position.y = -low;
    this.bale.visible = !!d?.picked && d.kg > 0;
    if (d) this.bale.material = METAL_MATS[d.metal];
    if (d) this.bale.scale.setScalar(0.75 + 0.5 * Math.min(1, d.kg / 100));
  }
}

/** The flatbed that takes the goods away, along the one-way lane. */
export class GoodsTruck {
  readonly group = new THREE.Group();
  private model: VehicleModel | null = null;
  private cargo: UnitPile | null = null;
  private s = 0;
  private readonly L: { straight: number; arc: number; stop: number; total: number };
  /** Loaded goods shown until it is gone. */
  private shown: { stage: Product; metal: Metal }[] = [];

  constructor() {
    const l = FACTORY_SITE.lane, straight = l.farX - l.x - l.r, arc = (Math.PI / 2) * l.r;
    this.L = { straight, arc, stop: straight + arc + (l.stopZ + 1.2 - l.z0 - l.r), total: 2 * (straight + arc) + (l.z1 - l.z0 - 2 * l.r) };
  }

  /** Point and heading at distance `s` along the lane. */
  private at(s: number): { x: number; z: number; yaw: number } {
    const l = FACTORY_SITE.lane, { straight, arc } = this.L, down = l.z1 - l.z0 - 2 * l.r;
    if (s < straight) return { x: l.farX - s, z: l.z0, yaw: -Math.PI / 2 };
    s -= straight;
    if (s < arc) { const a = s / l.r; return { x: l.x + l.r - Math.sin(a) * l.r, z: l.z0 + l.r - Math.cos(a) * l.r, yaw: -Math.PI / 2 + a }; }
    s -= arc;
    if (s < down) return { x: l.x, z: l.z0 + l.r + s, yaw: 0 };
    s -= down;
    if (s < arc) { const a = s / l.r; return { x: l.x + l.r - Math.cos(a) * l.r, z: l.z1 - l.r + Math.sin(a) * l.r, yaw: a }; }
    return { x: l.x + l.r + s - arc, z: l.z1, yaw: Math.PI / 2 };
  }

  update(state: GameState): void {
    const t = state.factory.truck, T = FACTORY.truck;
    this.group.visible = !!t;
    if (!t) {
      if (this.model) { this.group.clear(); this.model = null; this.shown = []; }
      return;
    }
    if (!this.model) {
      this.model = buildVehicle('flatbed');
      this.cargo = new UnitPile(8);
      this.model.bed!.add(this.cargo.group);
      this.group.add(this.model.root);
      this.s = 0;
    }
    if (t.phase !== 'leave') {
      // Up to eight units, shared between the goods sold.
      const L = state.factory.loads, n = Math.min(8, Math.max(L.length, Math.ceil(L.reduce((a, l) => a + l.kg, 0) / 40)));
      this.shown = Array.from({ length: L.length > 0 ? n : 0 }, (_, i) => L[i % L.length]);
    }
    const u = t.phase === 'come' ? 1 - t.left / T.comeS : t.phase === 'leave' ? 1 - t.left / T.leaveS : 0;
    const s = t.phase === 'come' ? this.L.stop * (1 - (1 - u) ** 2) : t.phase === 'load' ? this.L.stop : this.L.stop + (this.L.total - this.L.stop) * u * u;
    const ds = s - this.s, a = this.at(s + 1.8), b = this.at(Math.max(0, s - 1.8));
    this.s = s;
    // The heading is that of the chord between its axles.
    this.model.root.position.set((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
    const yaw = Math.atan2(a.x - b.x, a.z - b.z);
    const steer = Math.atan2(Math.sin(a.yaw - yaw), Math.cos(a.yaw - yaw));
    this.model.root.rotation.y = yaw;
    for (const w of this.model.wheels) {
      w.spin.rotation.x += ds / w.r;
      if (w.front) w.pivot.rotation.y = steer;
    }
    const loaded = t.phase === 'come' ? 0 : t.phase === 'load' ? (1 - t.left / T.loadS) * (this.shown.length + 0.6) : 99, c = this.cargo!;
    c.clear();
    this.shown.forEach((g, i) => {
      const k = smooth(loaded - i);
      if (k <= 0) return;
      // Slides over from the dock, on the truck's right.
      const x = (i % 2 ? 0.48 : -0.48) - (1 - k) * 2.6, z = 0.75 + Math.floor(i / 2) * 0.98;
      c.put(g.stage, g.metal, x, 0.08 + Math.sin(k * Math.PI) * 0.5, z);
    });
    c.done();
  }
}

