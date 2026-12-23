import * as THREE from 'three';
import type { DecorKind } from '../data/decor';
import { paintedMaterial, drawRecycleMark } from '../render/kit';
import { Sculpt, sculptMaterial, tint, type Ink } from '../render/sculpt';
import { ball, extrude, lathe, rng, rod, sheet, softBox, torus, tube, type V2, type V3 } from '../render/geometry';
import { windUniforms, type PlantSpot } from '../render/vegetation';

/** Models of the decorations (GDD § 8.9). Origin at the foot, local +Z is the front. Geometries built once per kind. */

type PlantType = 'bush' | 'flower' | 'tree';
export interface Plant extends PlantSpot { type: PlantType }

/** Materials other than the shared one of the sculpted models. */
export type Skin = 'paint' | 'lamp' | 'neon' | 'water' | 'fall' | 'dancer' | 'cloth' | THREE.Material;

interface Piece { name: string; geo: THREE.BufferGeometry; skin: Skin; at: V3; ry: number }
export interface Blueprint {
  pieces: Piece[];
  plants: Plant[];
  halos: { at: V3; r: number }[];
  pools: { x: number; z: number; r: number }[];
}

const P = (color: number, rough = 0.5, wear = 0): Ink => tint('white', color, { rough, wear });
const GREEN = 0x4f8a3c, LEAF = 0x5f9a42;

class Builder {
  readonly out: Blueprint = { pieces: [], plants: [], halos: [], pools: [] };
  readonly body = new Sculpt();
  /** A piece that moves, or drawn with another material. */
  part(name: string, skin: Skin, at: V3, fn: (s: Sculpt) => void, ry = 0): void {
    const s = new Sculpt();
    fn(s);
    this.out.pieces.push({ name, geo: s.build(), skin, at, ry });
  }
  panel(mat: THREE.Material, w: number, h: number, at: V3, ry = 0, rx = 0, name = 'panel'): void {
    const g = new THREE.PlaneGeometry(w, h);
    if (rx) g.rotateX(rx);
    this.out.pieces.push({ name, geo: g, skin: mat, at, ry });
  }
  plant(type: PlantType, x: number, y: number, z: number, scale: number, color?: number): void {
    this.out.plants.push({ type, x, y, z, scale, color });
  }
  halo(x: number, y: number, z: number, r: number): void { this.out.halos.push({ at: [x, y, z], r }); }
  pool(r: number, x = 0, z = 0): void { this.out.pools.push({ x, z, r }); }
}

const lit = (color: number) => tint('lamp', color, { glow: 0 });
const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const FONT = 'Bahnschrift, "Arial Narrow", system-ui, sans-serif';

/** Slatted bench seat along X. */
function seat(s: Sculpt, w: number, z: number, y = 0.46): void {
  for (const dz of [-0.15, 0, 0.15]) s.box('woodPale', w, 0.045, 0.13, [0, y, z + dz]);
}

/** Three arrows chasing each other, in a ring of radius r (XY plane). */
export function recycleArrows(r: number, w: number, depth: number, gap = 0.34): THREE.BufferGeometry[] {
  return [0, 1, 2].map((i) => {
    const a0 = (i * 2 * Math.PI) / 3 + gap / 2, a1 = ((i + 1) * 2 * Math.PI) / 3 - gap, n = 10, pts: V2[] = [];
    const at = (a: number, d: number): V2 => [Math.sin(a) * d, Math.cos(a) * d];
    for (let k = 0; k <= n; k++) pts.push(at(a0 + ((a1 - a0) * k) / n, r + w / 2));
    pts.push(at(a1, r + w * 1.15), at(a1 + gap * 1.05, r), at(a1, r - w * 1.15));
    for (let k = n; k >= 0; k--) pts.push(at(a0 + ((a1 - a0) * k) / n, r - w / 2));
    return extrude(pts.reverse(), depth, Math.min(0.012, depth / 4));
  });
}

const gear = (r: number, depth: number, teeth = 10): THREE.BufferGeometry => {
  const pts: V2[] = [];
  for (let i = 0; i < teeth * 4; i++) {
    const a = (i / (teeth * 4)) * Math.PI * 2, d = i % 4 < 2 ? r : r * 0.82;
    pts.push([Math.cos(a) * d, Math.sin(a) * d]);
  }
  return extrude(pts, depth, 0.006);
};

const MODELS: Record<DecorKind, (b: Builder) => void> = {
  gnome({ body: s }) {
    const skin = P(0xf0b890, 0.7), blue = P(0x2f6fb0, 0.6), red = P(0xd23c2e, 0.55), beard = P(0xf6f4ee, 0.9);
    s.rod(tint('cream', 0x9fae86, { wear: -0.6 }), 0.18, 0.05, [0, 0.025, 0]);
    s.sides((k) => {
      s.add(softBox(0.1, 0.09, 0.17, 0.035), 'woodDark', [k * 0.07, 0.09, 0.03]);
      s.rod(blue, 0.05, 0.12, [k * 0.065, 0.17, 0]);
      s.add(tube([[k * 0.13, 0.38, 0], [k * 0.19, 0.3, 0.05], [k * 0.13, 0.24, 0.13]], 0.035, 7, 4), blue);
      s.add(ball(0.035, 1), skin, [k * 0.12, 0.245, 0.14]);
      s.add(ball(0.013, 1), 'black', [k * 0.035, 0.485, 0.098]);
    });
    s.add(lathe([[0, 0.19], [0.14, 0.2], [0.155, 0.28], [0.12, 0.4], [0, 0.43]], 16), blue);
    s.add(torus(0.146, 0.016, 18, 6), 'woodDark', [0, 0.265, 0]);
    s.box('brass', 0.05, 0.04, 0.02, [0, 0.265, 0.155]);
    s.add(ball(0.105, 2), skin, [0, 0.47, 0]);
    s.add(ball(0.025, 1), P(0xe89878), [0, 0.46, 0.112]);
    s.add(ball(0.1, 2, (v) => { v.y *= v.y < 0 ? 1.7 : 0.8; v.z = Math.max(-0.02, v.z) * 0.75; }), beard, [0, 0.4, 0.055]);
    s.add(lathe([[0.125, 0], [0.118, 0.03], [0.07, 0.16], [0.02, 0.27], [0, 0.28]], 16), red, [0, 0.52, -0.005], [-8, 0, 4]);
    // Its little sorting pick.
    s.rod('wood', 0.012, 0.42, [0.14, 0.24, 0.17], [6, 0, 0], 6);
    s.add(tube([[0.06, 0.44, 0.19], [0.14, 0.475, 0.19], [0.22, 0.44, 0.19]], 0.013, 6, 3), 'steelLight');
  },
  flamingo({ body: s }) {
    const pink = P(0xf2708e, 0.4, 0.35), dark = P(0xd84a70, 0.45, 0.3);
    s.rod('steelDark', 0.17, 0.025, [0, 0.0125, 0]);
    s.add(tube([[0.03, 0, 0], [0.03, 0.3, -0.03], [0.03, 0.55, 0]], 0.012, 6), dark);
    s.add(tube([[-0.03, 0.55, 0], [-0.03, 0.33, 0.02], [-0.03, 0.36, -0.14]], 0.012, 6), dark);
    s.add(ball(0.2, 3, (v) => { v.x *= 0.6; v.y *= 0.75; v.z *= 1.05; if (v.z < 0) v.y += -v.z * 0.35; }), pink, [0, 0.62, -0.02]);
    s.sides((k) => {
      for (let i = 0; i < 3; i++) s.add(extrude([[0, 0], [0.22 - i * 0.03, 0.03], [0.25 - i * 0.03, 0.08], [0.02, 0.1]], 0.012, 0.004), i % 2 ? pink : dark, [k * (0.115 + i * 0.008), 0.6 + i * 0.035, 0.08], [0, 90, 0]);
      s.add(ball(0.011, 1), 'black', [k * 0.036, 0.985, 0.2]);
    });
    s.add(tube([[0, 0.66, 0.14], [0, 0.76, 0.24], [0, 0.88, 0.16], [0, 0.99, 0.13], [0, 1.0, 0.18]], (t) => 0.045 - 0.018 * t, 8, 5), pink);
    s.add(ball(0.045, 2), pink, [0, 0.98, 0.18]);
    s.add(tube([[0, 0.975, 0.21], [0, 0.965, 0.27], [0, 0.92, 0.285]], (t) => 0.022 * (1 - t * 0.7), 7, 3), 'black');
  },
  flowerBed(b) {
    const s = b.body;
    for (const [y, w] of [[0.09, 0], [0.25, 0], [0.41, 0]]) {
      s.sides((k) => { s.box(y === 0.25 ? 'wood' : 'woodPale', 1.66 + w, 0.14, 0.05, [0, y, k * 0.36]); s.box(y === 0.25 ? 'woodPale' : 'wood', 0.05, 0.14, 0.68, [k * 0.8, y, 0]); });
    }
    s.sides((k) => { for (const z of [-0.34, 0.34]) s.box('woodDark', 0.08, 0.52, 0.08, [k * 0.8, 0.26, z]); });
    s.box(P(0x4a3626, 0.95), 1.56, 0.04, 0.66, [0, 0.42, 0]);
    const colors = [0xf2c53a, 0xe8613c, 0xf4f0e0, 0xe06a9a, 0xa88ad8];
    for (let i = 0; i < 12; i++) b.plant('flower', -0.7 + (i % 6) * 0.28, 0.42, i < 6 ? 0.17 : -0.12, 1.2, colors[(i * 2) % 5]);
    for (const x of [-0.55, 0.05, 0.6]) b.plant('bush', x, 0.36, -0.12, 0.34);
  },
  pottedTree(b) {
    const s = b.body;
    const teal = P(0x2f8f8a, 0.45, 0.45);
    s.add(lathe([[0.3, 0], [0.33, 0.02], [0.33, 0.24], [0.345, 0.26], [0.33, 0.28], [0.33, 0.48], [0.35, 0.51], [0.33, 0.53], [0.29, 0.52], [0.29, 0.44]], 22), teal);
    s.rod(P(0x4a3626, 0.95), 0.29, 0.04, [0, 0.44, 0], [0, 0, 0], 18);
    b.plant('tree', 0, 0.42, 0, 0.36, 0x6f9e3c);
    b.plant('flower', 0.15, 0.46, 0.12, 1.1);
    b.plant('flower', -0.14, 0.46, 0.14, 1);
  },
  topiary(b) {
    const s = b.body;
    s.box(P(0xf0eee6, 0.6, -0.3), 0.6, 0.5, 0.6, [0, 0.27, 0], [0, 0, 0], 0.03);
    s.box(P(0xd8d4c8, 0.6), 0.68, 0.07, 0.68, [0, 0.51, 0], [0, 0, 0], 0.02);
    s.sides((k) => { for (const z of [-0.22, 0.22]) s.box('iron', 0.08, 0.05, 0.08, [k * 0.22, 0.02, z]); });
    s.rod('woodDark', 0.03, 1, [0, 0.95, 0]);
    // Clipped leaves: many small tilted flakes on three balls.
    const r = rng(12);
    for (const [y, rad] of [[0.82, 0.31], [1.23, 0.225], [1.53, 0.145]]) {
      s.add(ball(rad * 0.95, 2), tint('white', GREEN, { rough: 0.95, wear: -1 }), [0, y, 0]);
      const n = Math.round(rad * 620);
      for (let i = 0; i < n; i++) {
        const u = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996, d = Math.sqrt(1 - u * u);
        s.add(ball(rad * 0.13 + 0.008, 0), P(r() < 0.3 ? 0x7ab04e : LEAF, 0.9), [Math.cos(a) * d * rad, y + u * rad, Math.sin(a) * d * rad], [r() * 360, r() * 360, 0], [1, 0.6, 1]);
      }
    }
  },
  flowerCart(b) {
    const s = b.body, red = P(0xc8452e, 0.5, 0.8);
    s.add(torus(0.17, 0.035, 20, 8), 'rubber', [0, 0.2, 0.58], [0, 0, 90]);
    s.rod('steelLight', 0.14, 0.02, [0, 0.2, 0.58], [0, 0, 90], 14);
    s.sides((k) => {
      s.add(tube([[k * 0.06, 0.2, 0.6], [k * 0.28, 0.38, 0.1], [k * 0.3, 0.5, -0.5], [k * 0.3, 0.52, -0.75]], 0.02, 7, 3), 'wood');
      s.bar('steelDark', [k * 0.27, 0.36, -0.15], [k * 0.27, 0, -0.28], 0.018);
    });
    // Tray: a pressed sheet, wider at the top.
    s.add(softBox(0.62, 0.3, 0.85, 0.06, [2, 2, 2], (v) => { const t = v.y / 0.3 + 0.5; v.x *= 0.72 + 0.28 * t; v.z *= 0.8 + 0.2 * t; }), red, [0, 0.47, 0.08]);
    s.box(P(0x4a3626, 0.95), 0.54, 0.03, 0.76, [0, 0.615, 0.08]);
    const colors = [0xf2c53a, 0xe06a9a, 0xf4f0e0, 0xe8613c];
    for (let i = 0; i < 9; i++) b.plant('flower', -0.17 + (i % 3) * 0.17, 0.62, -0.18 + Math.floor(i / 3) * 0.25, 1.35, colors[(i * 3) % 4]);
    b.plant('bush', 0, 0.56, 0.05, 0.36);
  },
  birdHouse(b) {
    const s = b.body;
    s.box('wood', 0.09, 1.55, 0.09, [0, 0.77, 0]);
    s.box('woodDark', 0.36, 0.05, 0.36, [0, 0.025, 0]);
    s.box('woodPale', 0.3, 0.34, 0.26, [0, 1.7, 0]);
    s.add(extrude([[-0.15, 0], [0.15, 0], [0, 0.14]], 0.26, 0.004), 'woodPale', [0, 1.87, 0]);
    s.sides((k) => s.box(P(0x3f7fb0, 0.6, 0.3), 0.26, 0.03, 0.36, [k * 0.1, 1.955, 0.01], [0, 0, -k * 43]));
    s.rod('black', 0.05, 0.02, [0, 1.74, 0.13], [90, 0, 0], 14);
    s.add(torus(0.055, 0.01, 16, 5), 'woodDark', [0, 1.74, 0.137], [90, 0, 0]);
    s.rod('woodDark', 0.012, 0.12, [0, 1.63, 0.18], [90, 0, 0], 6);
    b.part('bird', 'paint', [0, 1.65, 0.21], (q) => {
      const yellow = P(0xf0c840, 0.8), blue = P(0x3f78b8, 0.7);
      q.add(ball(0.05, 2, (v) => { v.z *= 1.35; }), yellow, [0, 0.045, 0]);
      q.add(ball(0.036, 2), blue, [0, 0.105, 0.045]);
      q.sides((k) => { q.add(ball(0.032, 1, (v) => { v.x *= 0.35; v.z *= 1.7; }), blue, [k * 0.045, 0.055, -0.015]); q.add(ball(0.006, 0), 'black', [k * 0.03, 0.112, 0.068]); });
      q.add(rod(0.01, 0.03, 6, 0, 0.001), 'black', [0, 0.1, 0.09], [90, 0, 0]);
      q.box(blue, 0.03, 0.008, 0.08, [0, 0.05, -0.09], [12, 0, 0]);
    });
  },
  beehive(b) {
    const s = b.body;
    const pale = P(0xf4e8c8, 0.7, 0.2);
    s.sides((k) => { for (const z of [-0.2, 0.2]) s.box('woodDark', 0.07, 0.3, 0.07, [k * 0.22, 0.15, z]); });
    s.box('wood', 0.6, 0.05, 0.62, [0, 0.32, 0.03]);
    s.box(P(0xf0b63a, 0.6, 0.2), 0.52, 0.28, 0.5, [0, 0.49, 0]);
    s.box(pale, 0.52, 0.22, 0.5, [0, 0.745, 0]);
    s.box(P(0x5fa0c8, 0.6, 0.2), 0.52, 0.16, 0.5, [0, 0.94, 0]);
    s.box('aluDark', 0.6, 0.05, 0.58, [0, 1.045, 0]);
    s.box('black', 0.26, 0.025, 0.02, [0, 0.365, 0.25]);
    for (const y of [0.56, 0.79]) s.box('woodDark', 0.16, 0.03, 0.03, [0, y, 0.262]);
    s.add(softBox(0.2, 0.09, 0.14, 0.03), 'rubberLight', [0.12, 1.11, 0]);
    b.part('bees', 'paint', [0, 0.75, 0.25], (q) => {
      const r = rng(4);
      for (let i = 0; i < 9; i++) {
        const a = r() * 6.28, d = 0.25 + r() * 0.4, y = (r() - 0.4) * 0.8;
        q.add(ball(0.014, 1, (v) => { v.z *= 1.5; }), 'amber', [Math.cos(a) * d, y, Math.sin(a) * d], [0, -a * 57.3, 0]);
        q.add(ball(0.012, 0, (v) => { v.y *= 0.3; v.x *= 1.8; }), P(0xffffff, 0.2), [Math.cos(a) * d, y + 0.014, Math.sin(a) * d], [0, -a * 57.3, 0]);
      }
    });
  },
  bench({ body: s }) {
    seat(s, 1.7, 0.02);
    for (const [y, z] of [[0.66, -0.22], [0.82, -0.26]]) s.box('woodPale', 1.7, 0.12, 0.04, [0, y, z], [-14, 0, 0]);
    s.sides((k) => {
      const x = k * 0.68;
      s.add(tube([[x, 0, 0.24], [x, 0.4, 0.22], [x, 0.43, 0.1], [x, 0.43, -0.16], [x, 0.9, -0.29]], 0.028, 8, 3), 'iron');
      s.add(tube([[x, 0.42, -0.12], [x, 0, -0.27]], 0.028, 8), 'iron');
      s.add(tube([[x, 0.42, 0.2], [x, 0.66, 0.24], [x, 0.68, 0.1], [x, 0.66, -0.21]], 0.022, 8, 3), 'iron');
      s.box('steelDark', 0.09, 0.015, 0.62, [x, 0.008, 0]);
    });
  },
  bikeRack({ body: s }) {
    const bike = (x: number, color: number) => {
      const paint = P(color, 0.35, 0.15), R = 0.32;
      for (const z of [-0.5, 0.5]) {
        s.add(torus(R, 0.022, 26, 6), 'rubber', [x, R + 0.022, z], [0, 0, 90]);
        s.add(torus(R - 0.03, 0.01, 26, 4), 'chrome', [x, R + 0.022, z], [0, 0, 90]);
        for (let i = 0; i < 6; i++) s.rod('chrome', 0.003, 2 * R - 0.06, [x, R + 0.022, z], [i * 30, 0, 0], 4, 0);
        s.rod('steelLight', 0.025, 0.09, [x, R + 0.022, z], [0, 0, 90], 8);
      }
      const bb: V3 = [x, 0.32, -0.05], st: V3 = [x, 0.82, -0.2], hd: V3 = [x, 0.84, 0.33], rear: V3 = [x, 0.34, -0.5], front: V3 = [x, 0.34, 0.5];
      for (const [p, q] of [[bb, st], [bb, hd], [[x, 0.76, -0.18], [x, 0.8, 0.32]], [bb, rear], [[x, 0.74, -0.18], rear], [[x, 0.95, 0.29], front]] as [V3, V3][]) s.bar(paint, p, q, 0.017);
      s.add(softBox(0.13, 0.05, 0.25, 0.02), 'black', [x, 0.88, -0.22]);
      s.add(tube([[x - 0.24, 0.98, 0.18], [x - 0.2, 0.98, 0.3], [x, 0.96, 0.31], [x + 0.2, 0.98, 0.3], [x + 0.24, 0.98, 0.18]], 0.013, 6, 3), 'black');
      s.add(gear(0.08, 0.012, 12), 'steelLight', [x + 0.035, 0.32, -0.05], [0, 90, 0]);
      s.bar('black', [x + 0.05, 0.32, -0.05], [x + 0.05, 0.18, 0], 0.01);
    };
    s.sides((k) => s.box('steelDark', 0.08, 0.04, 1.1, [k * 1.0, 0.02, 0]));
    for (const z of [-0.35, 0.35]) s.box('steelDark', 2, 0.04, 0.05, [0, 0.03, z]);
    for (let i = 0; i < 5; i++) {
      const x = -0.84 + i * 0.42;
      s.add(tube([[x, 0.03, -0.35], [x, 0.62, -0.35], [x, 0.72, -0.2], [x, 0.72, 0.2], [x, 0.62, 0.35], [x, 0.03, 0.35]], 0.021, 7, 3), 'steelLight');
    }
    bike(-0.63, 0x2f9e8a);
    bike(0.63, 0xf0a030);
  },
  picnicTable(b) {
    const s = b.body;
    for (let i = 0; i < 5; i++) s.box('woodPale', 1.8, 0.045, 0.145, [0, 0.74, (i - 2) * 0.155]);
    s.sides((k) => {
      for (const dz of [-0.08, 0.08]) s.box('woodPale', 1.8, 0.045, 0.14, [0, 0.45, k * 0.7 + dz]);
      s.box('wood', 0.07, 0.07, 1.62, [k * 0.68, 0.4, 0]);
      s.box('wood', 0.07, 0.07, 0.74, [k * 0.68, 0.69, 0]);
      for (const z of [-1, 1]) s.box('wood', 0.06, 0.82, 0.09, [k * 0.68, 0.37, z * 0.4], [-z * 26, 0, 0]);
    });
    s.rod('white', 0.022, 2.25, [0, 1.15, 0], [0, 0, 0], 10);
    s.rod('iron', 0.2, 0.1, [0, 0.05, 0]);
    // Parasol: eight cloth panels, two colors.
    const n = 8, R = 1.05;
    for (let i = 0; i < n; i++) {
      const a = (k: number) => ((i + 0.5 + k) / n) * Math.PI * 2;
      s.add(sheet(4, 4, 0.012, (u, v) => {
        const t = v + 0.5, x = a(u), rr = R * t * (1 - 0.035 * (1 - (2 * u) ** 2) * t);
        return [Math.cos(x) * rr, 2.34 - 0.42 * t ** 1.5, Math.sin(x) * rr];
      }, 40), i % 2 ? P(0xf6f1e4, 0.9) : P(0xe8683c, 0.9));
    }
    s.add(ball(0.04, 1), 'brass', [0, 2.37, 0]);
    // Lunch left on the table.
    s.add(lathe([[0.035, 0], [0.04, 0.09]], 12), P(0x3f8fd0), [0.45, 0.765, 0.1]);
    s.add(lathe([[0.02, 0], [0.09, 0.012], [0.11, 0.03]], 16), 'white', [-0.35, 0.765, 0.15]);
    s.add(ball(0.045, 2), P(0xd23c2e, 0.35), [-0.35, 0.81, 0.15]);
  },
  radio({ body: s }) {
    // An oil drum as a table, a yellow site radio on top.
    s.add(lathe([[0.27, 0], [0.285, 0.02], [0.285, 0.22], [0.3, 0.24], [0.285, 0.26], [0.285, 0.44], [0.3, 0.46], [0.285, 0.48], [0.285, 0.66], [0.27, 0.68], [0, 0.67]], 22), P(0x3a6ea5, 0.5, 0.7));
    const y = 0.86, yl = P(0xf2b632, 0.45, 0.2);
    s.add(softBox(0.44, 0.27, 0.19, 0.045), 'black', [0, y, 0]);
    s.add(softBox(0.4, 0.23, 0.2, 0.05), yl, [0, y, 0]);
    s.sides((k) => {
      s.rod('iron', 0.075, 0.02, [k * 0.115, y - 0.01, 0.1], [90, 0, 0], 18);
      s.add(torus(0.076, 0.01, 20, 6), 'chrome', [k * 0.115, y - 0.01, 0.112], [90, 0, 0]);
      s.add(ball(0.03, 1), 'steelDark', [k * 0.115, y - 0.01, 0.105]);
      s.box('black', 0.03, 0.33, 0.24, [k * 0.225, y, 0]);
    });
    s.box(tint('glass', 0x9fe0b0, { glow: 0.35 }), 0.08, 0.035, 0.01, [0, y + 0.08, 0.102]);
    for (const x of [-0.02, 0.02]) s.rod('black', 0.012, 0.02, [x, y - 0.07, 0.105], [90, 0, 0], 8);
    s.bar('black', [-0.22, y + 0.17, 0], [0.22, y + 0.17, 0], 0.016);
    s.bar('chrome', [0.17, y + 0.12, -0.07], [0.33, y + 0.46, -0.12], 0.005, 5);
  },
  coffee(b) {
    const s = b.body;
    // Counter of pallet wood, back shelf, striped awning.
    for (let i = 0; i < 9; i++) s.box(i % 3 === 1 ? 'wood' : 'woodPale', 0.185, 0.88, 0.04, [-0.8 + i * 0.2, 0.47, 0.42]);
    s.sides((k) => { s.box('wood', 0.05, 0.88, 0.45, [k * 0.88, 0.47, 0.2]); s.box('woodDark', 0.07, 2.2, 0.07, [k * 0.88, 1.1, 0.4]); s.box('woodDark', 0.07, 2.4, 0.07, [k * 0.88, 1.2, -0.42]); });
    s.box('walnut', 1.88, 0.05, 0.56, [0, 0.93, 0.23]);
    for (const y of [1.25, 1.65]) s.box('wood', 1.72, 0.035, 0.2, [0, y, -0.38]);
    for (let i = 0; i < 6; i++) s.box('woodPale', 1.72, 0.1, 0.02, [0, 1.12 + i * 0.2, -0.47]);
    for (let i = 0; i < 9; i++) {
      s.box(i % 2 ? P(0xf6f1e4, 0.9) : P(0x8a4a2c, 0.9), 0.212, 0.025, 1.12, [-0.85 + i * 0.2125, 2.31, 0.06], [13, 0, 0]);
      s.rod(i % 2 ? P(0xf6f1e4, 0.9) : P(0x8a4a2c, 0.9), 0.105, 0.025, [-0.85 + i * 0.2125, 2.17, 0.61], [90, 0, 0], 14);
    }
    // Espresso machine, cups, jars.
    s.add(softBox(0.52, 0.3, 0.34, 0.04), 'chrome', [-0.42, 1.14, 0.16]);
    s.add(softBox(0.54, 0.08, 0.36, 0.03), P(0xc8452e, 0.3), [-0.42, 1.32, 0.16]);
    s.box('black', 0.42, 0.1, 0.05, [-0.42, 1.08, 0.33]);
    s.sides((k) => { s.rod('steelLight', 0.03, 0.06, [-0.42 + k * 0.12, 1.12, 0.38], [0, 0, 0], 10); s.rod('black', 0.012, 0.14, [-0.42 + k * 0.12, 1.1, 0.46], [80, 0, 0], 6); });
    const cup = (x: number, y: number, z: number, c: number) => { s.add(lathe([[0.024, 0], [0.036, 0.07], [0.032, 0.07], [0.022, 0.01]], 12), P(c, 0.3), [x, y, z]); s.add(torus(0.018, 0.005, 10, 5), P(c, 0.3), [x + 0.04, y + 0.035, z], [90, 0, 0]); };
    for (let i = 0; i < 5; i++) cup(-0.62 + i * 0.1, 1.36, 0.16, [0xf6f4ee, 0x3f8fd0, 0xf0b63a, 0xf6f4ee, 0xd8705c][i]);
    cup(0.3, 0.955, 0.3, 0xf0b63a);
    for (let i = 0; i < 6; i++) s.add(lathe([[0.05, 0], [0.055, 0.02], [0.055, 0.15], [0.04, 0.17], [0.045, 0.2], [0, 0.2]], 12), [P(0x6a3f22, 0.3), P(0xe8c890, 0.3), P(0x3a5a3a, 0.3)][i % 3], [-0.65 + i * 0.26, 1.27 + (i % 2) * 0.4, -0.38]);
    s.box('black', 0.42, 0.3, 0.02, [0.55, 1.12, 0.22], [-12, 0, 0]);
    b.panel(paintedMaterial(256, 180, (g) => {
      g.fillStyle = '#22282a'; g.fillRect(0, 0, 256, 180); g.strokeStyle = '#b98450'; g.lineWidth = 12; g.strokeRect(6, 6, 244, 168);
      g.fillStyle = '#f6f1e4'; g.font = `800 44px ${FONT}`; g.textAlign = 'center'; g.fillText('CAFÉ', 128, 66);
      g.strokeStyle = '#f0b63a'; g.lineWidth = 7; g.beginPath(); g.moveTo(96, 96); g.lineTo(104, 146); g.lineTo(146, 146); g.lineTo(154, 96); g.closePath(); g.moveTo(154, 106); g.arc(156, 118, 12, -1.4, 1.5); g.stroke();
    }), 0.4, 0.28, [0.55, 1.122, 0.232], 0, -0.21);
    b.part('steam', 'paint', [0.3, 1.04, 0.3], () => undefined);
    b.part('bulb', 'lamp', [0, 0, 0], (q) => { for (const x of [-0.5, 0, 0.5]) q.add(ball(0.05, 1), lit(0xffe2a8), [x, 2.08, 0.42]); });
    for (const x of [-0.5, 0, 0.5]) b.halo(x, 2.08, 0.42, 0.5);
    b.pool(1.6, 0, 0.7);
  },
  vending(b) {
    const s = b.body, blue = P(0x2f6fb0, 0.35, 0.12);
    s.add(softBox(0.95, 1.86, 0.78, 0.05), blue, [0, 0.97, 0]);
    s.sides((k) => s.box('black', 0.06, 0.06, 0.6, [k * 0.38, 0.03, 0]));
    s.box('black', 0.62, 1.16, 0.02, [-0.12, 1.12, 0.385]);
    s.box('black', 0.5, 0.2, 0.03, [-0.12, 0.33, 0.385]);
    s.box('steelLight', 0.17, 0.5, 0.02, [0.34, 1.25, 0.39]);
    b.panel(paintedMaterial(384, 768, (g) => {
      const G = g.createLinearGradient(0, 0, 0, 768); G.addColorStop(0, '#d6f2ff'); G.addColorStop(1, '#7fb6d0'); g.fillStyle = G; g.fillRect(0, 0, 384, 768);
      const cans = [0xe8613c, 0x3a9a5a, 0xf0b323, 0x8e6ac0, 0x2f7fb0, 0xd84a70];
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 6; c++) {
          const x = 20 + c * 59, y = 22 + r * 124; g.fillStyle = css(cans[(r * 2 + c) % 6]); g.beginPath(); g.roundRect(x, y, 46, 86, 8); g.fill();
          g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x + 7, y + 6, 6, 74); g.fillStyle = '#dfe6ea'; g.fillRect(x + 4, y - 3, 38, 6); g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(x + 25, y + 46, 11, 0, 7); g.fill();
        }
        g.fillStyle = '#4a5a64'; g.fillRect(0, 112 + r * 124, 384, 9);
      }
    }, { roughness: 0.15 }), 0.58, 1.12, [-0.12, 1.12, 0.398], 0, 0, 'screen');
    b.panel(paintedMaterial(128, 384, (g) => {
      g.fillStyle = '#aeb8c0'; g.fillRect(0, 0, 128, 384); g.fillStyle = '#10201a'; g.fillRect(16, 24, 96, 48); g.fillStyle = '#6fffa0'; g.font = '700 34px monospace'; g.textAlign = 'center'; g.fillText('1,20', 64, 60);
      g.fillStyle = '#f6f4ee'; for (let i = 0; i < 12; i++) g.fillRect(20 + (i % 3) * 32, 100 + Math.floor(i / 3) * 42, 24, 30); g.fillStyle = '#22272c'; g.fillRect(46, 296, 36, 9); g.fillRect(30, 330, 68, 30);
    }), 0.16, 0.48, [0.34, 1.25, 0.402]);
    b.part('head', 'lamp', [0, 1.78, 0.392], (q) => q.box(lit(0xeaf6ff), 0.84, 0.12, 0.02));
    b.halo(0, 1.2, 0.5, 1.1);
    b.pool(1.8, 0, 1);
  },
  catBasket(b) {
    const s = b.body;
    const r0 = rng(3);
    // A tyre as a basket, a red cushion.
    s.add(torus(0.3, 0.1, 26, 9), 'rubber', [0, 0.1, 0]);
    for (let i = 0; i < 20; i++) s.box('rubberLight', 0.03, 0.12, 0.04, [Math.cos(i * 0.314) * 0.4, 0.1, Math.sin(i * 0.314) * 0.4], [0, -i * 18, 0]);
    s.add(softBox(0.52, 0.1, 0.5, 0.05), P(0xc8452e, 0.95, -0.4), [0, 0.13, 0]);
    s.add(lathe([[0.05, 0], [0.08, 0.05], [0.075, 0.05], [0.05, 0.015]], 14), P(0x3f8fd0, 0.3), [0.36, 0, 0.33]);
    const fur = P(0xe08a3a, 0.95), stripe = P(0xb8621e, 0.95), white = P(0xf6ead6, 0.95);
    b.part('cat', 'paint', [0, 0.18, 0], (q) => {
      // Curled up: body, haunch, stripes.
      q.add(ball(0.17, 3, (v) => { v.x *= 1.15; v.y *= v.y < 0 ? 0.45 : 0.75; }), fur, [0, 0.06, 0]);
      q.add(ball(0.1, 2, (v) => { v.y *= 0.8; }), fur, [0.11, 0.06, 0.06]);
      for (let i = 0; i < 5; i++) q.add(tube([[-0.1 + i * 0.055, 0.115, -0.13], [-0.1 + i * 0.055, 0.19 - Math.abs(i - 2) * 0.012, 0], [-0.1 + i * 0.055, 0.13, 0.11]], 0.011, 6, 4), stripe);
      q.sides((k) => q.add(ball(0.03, 1, (v) => { v.z *= 1.6; }), white, [-0.08 + k * 0.035, 0.02, 0.16]));
    });
    b.part('tail', 'paint', [0.14, 0.2, -0.04], (q) => {
      q.add(tube([[0, 0, 0], [0.1, 0.0, 0.08], [0.06, 0.0, 0.2], [-0.06, 0.01, 0.23]], (t) => 0.03 - 0.008 * t, 8, 5), fur);
      q.add(ball(0.026, 1), white, [-0.07, 0.01, 0.23]);
    });
    b.part('head', 'paint', [-0.12, 0.27, 0.1], (q) => {
      q.add(ball(0.085, 3, (v) => { v.x *= 1.08; v.y *= 0.92; }), fur);
      q.sides((k) => {
        q.add(extrude([[-0.032, 0], [0.032, 0], [0.006, 0.07]], 0.018, 0.004), fur, [k * 0.05, 0.06, 0], [0, 0, -k * 14]);
        q.add(ball(0.03, 1), white, [k * 0.02, -0.02, 0.072]);
        for (let i = 0; i < 2; i++) q.bar(white, [k * 0.035, -0.015 - i * 0.012, 0.09], [k * 0.11, -0.005 - i * 0.02, 0.085], 0.0018, 4);
      });
      q.add(ball(0.009, 1), P(0xe88a90), [0, -0.003, 0.101]);
      for (const x of [-0.02, 0, 0.02]) q.box(stripe, 0.008, 0.045, 0.012, [x, 0.062, 0.05], [-40, 0, 0]);
    });
    b.part('eyesOpen', 'paint', [-0.12, 0.27, 0.1], (q) => q.sides((k) => { q.add(ball(0.015, 1), tint('white', 0x8fd06a, { rough: 0.1, glow: 0.15 }), [k * 0.034, 0.02, 0.073]); q.add(ball(0.008, 1, (v) => { v.x *= 0.5; }), 'black', [k * 0.035, 0.02, 0.085]); }));
    b.part('eyesShut', 'paint', [-0.12, 0.27, 0.1], (q) => q.sides((k) => q.add(tube([[k * 0.02, 0.02, 0.081], [k * 0.034, 0.013, 0.083], [k * 0.048, 0.02, 0.074]], 0.0035, 5, 3), 'black')));
    void r0;
  },
  arcade(b) {
    const s = b.body, side = P(0x3a2a6a, 0.4, 0.1);
    // Side panels cut to the classic profile, in (z, y).
    const prof: V2[] = [[-0.42, 0], [0.34, 0], [0.34, 0.78], [0.45, 0.88], [0.43, 0.98], [0.22, 1.1], [0.1, 1.55], [0.34, 1.66], [0.36, 1.92], [-0.42, 1.92]];
    s.sides((k) => { s.add(extrude(prof, 0.04, 0.008), side, [k * 0.36, 0, 0], [0, -90, 0]); s.add(tube(prof.slice(1, 9).map(([z, y]): V3 => [k * 0.382, y, z]), 0.012, 5), P(0xffb02e, 0.4)); });
    s.box('black', 0.68, 0.86, 0.7, [0, 0.45, -0.04]);
    s.box('black', 0.68, 1.0, 0.36, [0, 1.42, -0.23]);
    s.box('iron', 0.68, 0.05, 0.36, [0, 0.93, 0.28], [18, 0, 0]);
    s.box('iron', 0.68, 0.06, 0.6, [0, 1.89, 0.03]);
    s.box('iron', 0.3, 0.34, 0.02, [0, 0.42, 0.312]);
    s.sides((k) => { s.box('black', 0.05, 0.1, 0.02, [k * 0.06, 0.45, 0.325]); s.box('brass', 0.008, 0.05, 0.01, [k * 0.06, 0.46, 0.337]); });
    s.rod('black', 0.012, 0.09, [-0.18, 1.0, 0.3], [12, 0, 0], 8);
    s.add(ball(0.033, 2), P(0xe8322a, 0.25), [-0.18, 1.05, 0.31]);
    [0x4aa8ec, 0xf2c53a, 0x5fd35a].forEach((c, i) => s.rod(P(c, 0.25), 0.024, 0.025, [0.04 + i * 0.075, 0.968 - (i % 2) * 0.01, 0.3 - (i % 2) * 0.03], [18, 0, 0], 12));
    b.panel(new THREE.MeshBasicMaterial({ color: 0x223044 }), 0.6, 0.48, [0, 1.33, 0.118], 0, -0.26, 'screen');
    b.panel(paintedMaterial(512, 176, (g) => {
      const G = g.createLinearGradient(0, 0, 512, 0); G.addColorStop(0, '#ff5a3c'); G.addColorStop(1, '#ffc93c'); g.fillStyle = G; g.fillRect(0, 0, 512, 176);
      g.fillStyle = '#2a1a5a'; g.font = `900 92px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('TRI-TRIS', 256, 92, 470);
    }), 0.66, 0.22, [0, 1.785, 0.372], 0, 0, 'marquee');
    b.panel(paintedMaterial(256, 512, (g) => {
      g.fillStyle = '#3a2a6a'; g.fillRect(0, 0, 256, 512); g.fillStyle = '#ff5a3c'; g.beginPath(); g.moveTo(0, 512); g.lineTo(256, 180); g.lineTo(256, 320); g.lineTo(60, 512); g.fill(); g.fillStyle = '#ffc93c'; g.beginPath(); g.moveTo(90, 512); g.lineTo(256, 350); g.lineTo(256, 420); g.lineTo(170, 512); g.fill();
      drawRecycleMark(g, 128, 130, 62, '#8ff0c0');
    }), 0.5, 1.0, [0.384, 0.6, -0.1], Math.PI / 2);
    b.halo(0, 1.4, 0.4, 0.9);
    b.pool(1.4, 0, 0.9);
  },
  flag(b) {
    const s = b.body;
    s.rod(tint('cream', 0xc9c3b6, { wear: -0.6 }), 0.23, 0.16, [0, 0.08, 0]);
    s.rod('white', 0.04, 4.85, [0, 2.45, 0], [0, 0, 0], 10);
    s.add(ball(0.07, 2), 'gold', [0, 4.93, 0]);
    const g = new THREE.PlaneGeometry(1.6, 1, 16, 4).translate(0.8, 0, 0);
    b.out.pieces.push({ name: 'cloth', geo: g, skin: 'cloth', at: [0, 4.25, 0], ry: 0 });
  },
  pinwheel(b) {
    const s = b.body;
    s.sides((k) => { for (const z of [-1, 1]) s.bar('steelLight', [k * 0.34, 0, z * 0.34], [k * 0.05, 3.4, z * 0.05], 0.025, 6); });
    for (let i = 1; i < 6; i++) { const y = i * 0.6, w = 0.34 - (y / 3.4) * 0.29; const c: V3[] = [[-w, y, -w], [w, y, -w], [w, y, w], [-w, y, w]]; c.forEach((p, j) => s.bar('steelDark', p, c[(j + 1) % 4], 0.012, 5)); if (i < 5) s.bar('steelDark', [-w, y, w], [w - 0.05, y + 0.6, w - 0.05], 0.009, 4); }
    s.rod('iron', 0.07, 0.2, [0, 3.5, 0]);
    s.add(softBox(0.18, 0.18, 0.42, 0.05), P(0xf2b632, 0.4, 0.4), [0, 3.66, 0]);
    s.add(extrude([[0, -0.03], [0.55, -0.22], [0.7, 0.24], [0, 0.03]], 0.02, 0.005), P(0xd23c2e, 0.4, 0.5), [0, 3.66, -0.2], [0, 90, 0]);
    b.part('rotor', 'paint', [0, 3.66, 0.27], (q) => {
      q.add(ball(0.08, 2), 'steelDark');
      for (let i = 0; i < 6; i++) q.group([0, 0, 0], [0, 0, i * 60], () => { q.bar('steelLight', [0, 0, 0], [0, 0.7, 0], 0.012, 5); q.add(extrude([[-0.06, 0.16], [0.06, 0.16], [0.15, 0.7], [-0.1, 0.74]], 0.012, 0.004), i % 2 ? P(0x3f8fd0, 0.4, 0.4) : P(0xf6f1e4, 0.4, 0.4), [0, 0, 0.01], [0, 22, 0]); });
    });
  },
  tubeMan(b) {
    const s = b.body;
    s.add(lathe([[0.4, 0], [0.42, 0.05], [0.36, 0.42], [0.31, 0.46], [0.24, 0.44], [0.24, 0.2], [0, 0.2]], 22), P(0x2a2d31, 0.6));
    for (let i = 0; i < 14; i++) s.box(P(0xf2b632), 0.03, 0.22, 0.02, [Math.cos(i * 0.449) * 0.385, 0.22, Math.sin(i * 0.449) * 0.385], [0, -i * 25.7 + 90, 0]);
    b.part('dancer', 'dancer', [0, 0.4, 0], (q) => {
      const c = P(0xf0562e, 0.75), y = P(0xffd23c, 0.75);
      q.add(tube(Array.from({ length: 21 }, (_, i): V3 => [0, i * 0.155, 0]), (t) => 0.2 - 0.03 * t, 14), c);
      q.add(ball(0.17, 2), c, [0, 3.1, 0]);
      q.sides((k) => {
        q.add(tube(Array.from({ length: 9 }, (_, i): V3 => [k * (0.12 + i * 0.13), 2.35 + i * 0.06, 0]), (t) => 0.1 - 0.03 * t, 10), c);
        for (let i = 0; i < 4; i++) q.bar(y, [k * 1.12, 2.8, 0], [k * (1.28 + 0.05 * (i % 2)), 2.72 + i * 0.08, (i - 1.5) * 0.05], 0.022, 5);
        q.add(ball(0.05, 1), 'white', [k * 0.075, 2.98, 0.165]);
        q.add(ball(0.025, 1), 'black', [k * 0.075, 2.98, 0.205]);
      });
      q.add(torus(0.075, 0.018, 16, 6, Math.PI), 'black', [0, 2.83, 0.185], [90, 180, 0]);
      for (let i = 0; i < 9; i++) { const a = i * 0.698; q.bar(y, [Math.cos(a) * 0.08, 3.2, Math.sin(a) * 0.08], [Math.cos(a) * 0.2, 3.48, Math.sin(a) * 0.2], 0.02, 5); }
      for (const h of [0.7, 1.5]) q.add(torus(0.195, 0.02, 18, 6), y, [0, h, 0]);
    });
  },
  clock(b) {
    const s = b.body, green = P(0x24523f, 0.4, 0.15);
    s.add(lathe([[0.26, 0], [0.27, 0.06], [0.2, 0.12], [0.15, 0.3], [0.09, 0.42], [0.1, 0.46], [0.065, 0.52], [0.055, 1.5], [0.075, 1.54], [0.055, 1.6], [0.05, 2.6], [0.09, 2.66], [0.05, 2.74]], 16), green);
    s.add(tube([[-0.2, 2.62, 0], [-0.12, 2.8, 0], [0, 2.78, 0], [0.12, 2.8, 0], [0.2, 2.62, 0]], 0.018, 6, 4), 'brass');
    s.rod(green, 0.38, 0.2, [0, 3.12, 0], [90, 0, 0], 30);
    s.sides((k) => s.add(torus(0.375, 0.028, 30, 7), 'brass', [0, 3.12, k * 0.1], [90, 0, 0]));
    s.add(lathe([[0.06, 0], [0.035, 0.08], [0.05, 0.12], [0, 0.18]], 12), 'brass', [0, 3.49, 0]);
    const face = paintedMaterial(256, 256, (g) => {
      g.fillStyle = '#fbf6e6'; g.fillRect(0, 0, 256, 256); g.translate(128, 128); g.fillStyle = '#22282c';
      for (let i = 0; i < 60; i++) { g.save(); g.rotate((i * Math.PI) / 30); const m = i % 5 === 0; g.fillRect(m ? -4 : -1.5, -118, m ? 8 : 3, m ? 26 : 10); g.restore(); }
      g.textAlign = 'center'; g.font = `800 17px ${FONT}`; g.fillText('RECYCLAGE', 0, 46);
    });
    face.emissive.set(0xfff0cc); face.emissiveMap = face.map; face.emissiveIntensity = 0; face.name = 'dial';
    for (const k of [1, -1]) b.out.pieces.push({ name: 'face', geo: new THREE.CircleGeometry(0.36, 40), skin: face, at: [0, 3.12, k * 0.103], ry: k > 0 ? 0 : Math.PI });
    for (const k of [1, -1]) {
      b.part(`hour${k}`, 'paint', [0, 3.12, k * 0.113], (q) => q.box('black', 0.028, 0.2, 0.008, [0, 0.08, 0]), k > 0 ? 0 : Math.PI);
      b.part(`minute${k}`, 'paint', [0, 3.12, k * 0.122], (q) => { q.box('black', 0.018, 0.31, 0.008, [0, 0.12, 0]); q.rod('brass', 0.022, 0.012, [0, 0, 0], [90, 0, 0], 10); }, k > 0 ? 0 : Math.PI);
    }
    b.halo(0, 3.12, 0, 1);
    b.pool(2.2);
  },
  fountain(b) {
    const s = b.body, stone = tint('cream', 0xd9d2c4, { rough: 0.85, wear: -0.5 }), dark = tint('cream', 0xb4ac9c, { rough: 0.9, wear: -0.6 });
    s.add(lathe([[1.36, 0], [1.38, 0.05], [1.3, 0.1], [1.3, 0.36], [1.38, 0.41], [1.38, 0.47], [1.14, 0.47], [1.14, 0.16], [0, 0.16]], 34), stone);
    for (let i = 0; i < 12; i++) s.box(dark, 0.1, 0.24, 0.05, [Math.cos(i * 0.5236) * 1.31, 0.23, Math.sin(i * 0.5236) * 1.31], [0, -i * 30 + 90, 0]);
    s.add(lathe([[0.3, 0.16], [0.24, 0.24], [0.12, 0.4], [0.16, 0.6], [0.1, 0.8], [0.1, 1.0]], 18), stone);
    s.add(lathe([[0.1, 0.94], [0.4, 1.0], [0.72, 1.14], [0.75, 1.17], [0.7, 1.17], [0.4, 1.08], [0, 1.06]], 28), 'copper');
    s.add(lathe([[0.09, 1.06], [0.06, 1.3], [0.09, 1.5], [0.05, 1.6]], 14), 'verdigris');
    s.add(lathe([[0.05, 1.55], [0.2, 1.6], [0.38, 1.7], [0.4, 1.725], [0.37, 1.725], [0.2, 1.66], [0, 1.65]], 24), 'copper');
    s.add(lathe([[0.04, 1.65], [0.025, 1.85], [0.05, 1.9], [0, 1.96]], 12), 'copperLight');
    b.part('water', 'water', [0, 0, 0], (q) => { q.rod('white', 1.15, 0.02, [0, 0.39, 0], [0, 0, 0], 34, 0); q.rod('white', 0.68, 0.01, [0, 1.15, 0], [0, 0, 0], 28, 0); q.rod('white', 0.36, 0.008, [0, 1.715, 0], [0, 0, 0], 22, 0); });
    const fall = (r0: number, y0: number, r1: number, y1: number) => {
      const g = new THREE.CylinderGeometry(r0, r1, y0 - y1, 36, 8, true), p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) { const t = Math.max(0, 0.5 - p.getY(i) / (y0 - y1)), k = (r0 + (r1 - r0) * Math.sqrt(t)) / Math.max(1e-6, Math.hypot(p.getX(i), p.getZ(i))); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
      return g.translate(0, (y0 + y1) / 2, 0);
    };
    b.out.pieces.push({ name: 'fall', geo: fall(0.4, 1.725, 0.5, 1.15), skin: 'fall', at: [0, 0, 0], ry: 0 }, { name: 'fall', geo: fall(0.75, 1.17, 0.9, 0.39), skin: 'fall', at: [0, 0, 0], ry: 0 }, { name: 'fall', geo: fall(0.012, 2.15, 0.16, 1.72), skin: 'fall', at: [0, 0, 0], ry: 0 });
    b.halo(0, 0.5, 0, 1.5);
    b.pool(3);
  },
  pathLight(b) {
    b.body.rod('iron', 0.09, 0.03, [0, 0.015, 0]);
    b.body.rod('iron', 0.045, 0.52, [0, 0.27, 0], [0, 0, 0], 12);
    b.body.rod('iron', 0.1, 0.03, [0, 0.71, 0], [0, 0, 0], 14);
    for (let i = 0; i < 4; i++) b.body.rod('iron', 0.006, 0.16, [Math.cos(i * 1.571) * 0.075, 0.62, Math.sin(i * 1.571) * 0.075], [0, 0, 0], 5, 0);
    b.part('bulb', 'lamp', [0, 0.61, 0], (q) => q.rod(lit(0xffe2a8), 0.062, 0.16, [0, 0, 0], [0, 0, 0], 12));
    b.halo(0, 0.62, 0, 0.55);
    b.pool(1.9);
  },
  lampPost(b) {
    const s = b.body, c = P(0x24323c, 0.4, 0.15);
    s.add(lathe([[0.2, 0], [0.21, 0.05], [0.15, 0.1], [0.12, 0.35], [0.07, 0.44], [0.075, 0.5], [0.05, 0.56], [0.04, 2.7], [0.07, 2.74], [0.05, 2.8]], 14), c);
    s.sides((k) => s.bar(c, [0, 2.45, 0], [k * 0.22, 2.45, 0], 0.014));
    s.add(lathe([[0.09, 2.8], [0.13, 2.86], [0.17, 3.22]], 8), 'glass', [0, 0, 0], [0, 0, 0], [0.4, 1, 0.4]);
    for (let i = 0; i < 6; i++) { const a = i * 1.047; s.bar(c, [Math.cos(a) * 0.11, 2.84, Math.sin(a) * 0.11], [Math.cos(a) * 0.17, 3.22, Math.sin(a) * 0.17], 0.01, 4); }
    s.add(lathe([[0.21, 3.21], [0.21, 3.24], [0.1, 3.38], [0.03, 3.42], [0.04, 3.46], [0, 3.5]], 12), c);
    b.part('bulb', 'lamp', [0, 3.02, 0], (q) => q.add(lathe([[0.05, -0.16], [0.085, -0.1], [0.13, 0.17], [0, 0.18]], 12), lit(0xffe2a8)));
    b.halo(0, 3.02, 0, 1.35);
    b.pool(4.2);
  },
  garland(b) {
    const s = b.body, colors = [0xffd24a, 0xff6a4a, 0x5fd0ff, 0x8fe06a, 0xff8ac0];
    s.sides((k) => {
      s.add(lathe([[0.22, 0], [0.22, 0.3], [0.19, 0.34], [0, 0.33]], 16), k < 0 ? P(0x2f8f8a, 0.5, 0.4) : P(0xd8705c, 0.5, 0.4), [k * 2.25, 0, 0]);
      s.rod('wood', 0.045, 2.7, [k * 2.25, 1.45, 0], [0, 0, 0], 8);
      s.add(ball(0.06, 1), 'brass', [k * 2.25, 2.83, 0]);
    });
    const y = (x: number) => 2.32 + 0.4 * (x / 2.25) ** 2;
    s.add(tube(Array.from({ length: 19 }, (_, i): V3 => { const x = -2.25 + i * 0.25; return [x, y(x), 0]; }), 0.012, 5), 'black');
    for (let i = 0; i < 11; i++) { const x = -1.95 + i * 0.39; s.rod('black', 0.022, 0.05, [x, y(x) - 0.03, 0], [0, 0, 0], 8); }
    b.part('bulbs', 'lamp', [0, 0, 0], (q) => { for (let i = 0; i < 11; i++) { const x = -1.95 + i * 0.39; q.add(ball(0.062, 1, (v) => { v.y *= 1.15; }), lit(colors[i % 5]), [x, y(x) - 0.105, 0]); } });
    for (let i = 0; i < 11; i += 2) { const x = -1.95 + i * 0.39; b.halo(x, y(x) - 0.1, 0, 0.45); }
    b.pool(2.4, -1, 0); b.pool(2.4, 1, 0);
  },
  neon(b) {
    const s = b.body;
    s.sides((k) => { s.box('steelDark', 0.09, 2.5, 0.09, [k * 0.95, 1.25, 0]); s.box('iron', 0.12, 0.05, 0.48, [k * 0.95, 0.025, 0]); s.bar('steelDark', [k * 0.95, 0.9, 0], [k * 0.95, 0.03, -0.22], 0.02); });
    s.box(P(0x1f2630, 0.6), 2.2, 1.5, 0.07, [0, 1.85, 0]);
    s.sides((k) => { s.box('steelLight', 2.26, 0.05, 0.1, [0, 1.85 + k * 0.76, 0]); s.box('steelLight', 0.05, 1.56, 0.1, [k * 1.12, 1.85, 0]); });
    b.part('arrows', 'neon', [-0.55, 1.88, 0.07], (q) => { for (const g of recycleArrows(0.36, 0.1, 0.035)) q.add(g, lit(0x3cff8a)); });
    b.part('word', 'neon', [0.42, 1.88, 0.07], (q) => {
      // "TRI" bent out of tube, a heart under it.
      const c = lit(0xff5a8c), y = lit(0xffc83c), T = (pts: V3[], i: Ink) => q.add(tube(pts, 0.024, 7), i);
      T([[-0.46, 0.38, 0], [-0.14, 0.38, 0]], c); T([[-0.3, 0.38, 0], [-0.3, -0.12, 0]], c);
      T([[-0.02, -0.12, 0], [-0.02, 0.38, 0], [0.16, 0.38, 0], [0.24, 0.31, 0], [0.24, 0.2, 0], [0.16, 0.13, 0], [-0.02, 0.13, 0]], c); T([[0.1, 0.13, 0], [0.25, -0.12, 0]], c);
      T([[0.42, -0.12, 0], [0.42, 0.38, 0]], c);
      T([[-0.46, -0.32, 0], [0.42, -0.32, 0]], y); T([[-0.3, -0.42, 0], [0.26, -0.42, 0]], y);
    });
    b.halo(-0.55, 1.88, 0.1, 1.2);
    b.pool(2.2, 0, 0.8);
  },
  dogSculpture({ body: s }) {
    const st: Ink = 'steelDark', r = 'rust', l = 'steelLight';
    s.box(tint('cream', 0xb9b2a4, { wear: -0.7 }), 0.62, 0.1, 1.25, [0, 0.05, 0], [0, 0, 0], 0.02);
    // Gas bottle body, pipe legs, gear joints, wrench tail.
    s.rod(P(0x3f7f6a, 0.5, 1), 0.17, 0.62, [0, 0.62, -0.08], [90, 0, 0], 18, 0.05);
    for (const z of [-0.3, 0.1]) s.add(torus(0.175, 0.014, 20, 6), r, [0, 0.62, z], [90, 0, 0]);
    s.sides((k) => {
      for (const [z, f] of [[0.17, 1], [-0.33, -1]]) {
        s.add(tube([[k * 0.13, 0.56, z], [k * 0.17, 0.34, z - 0.04 * f], [k * 0.17, 0.14, z + 0.03]], 0.032, 8), st);
        s.add(gear(0.08, 0.05), r, [k * 0.165, 0.54, z], [0, 90, 0]);
        s.add(softBox(0.1, 0.07, 0.16, 0.025), l, [k * 0.17, 0.13, z + 0.06]);
      }
    });
    s.add(tube([[0, 0.68, 0.2], [0, 0.8, 0.31], [0, 0.88, 0.33]], 0.07, 10, 3), r);
    s.add(torus(0.09, 0.02, 16, 6), P(0xd23c2e), [0, 0.76, 0.28], [35, 0, 0]);
    s.add(softBox(0.24, 0.2, 0.26, 0.05), st, [0, 0.94, 0.37]);
    s.add(softBox(0.15, 0.12, 0.2, 0.04), l, [0, 0.9, 0.55]);
    s.add(ball(0.035, 1), 'black', [0, 0.94, 0.66]);
    s.box('steelDark', 0.12, 0.02, 0.16, [0, 0.82, 0.54], [14, 0, 0]);
    s.sides((k) => {
      s.add(extrude([[-0.05, 0], [0.05, 0], [0.035, -0.17], [-0.03, -0.18]], 0.015, 0.004), 'copper', [k * 0.135, 1.03, 0.33], [0, 90, k * 14]);
      s.rod('brass', 0.034, 0.03, [k * 0.055, 0.97, 0.5], [90, 0, 0], 6);
      s.add(ball(0.018, 1), 'black', [k * 0.055, 0.97, 0.518]);
    });
    s.add(tube([[0, 0.7, -0.38], [0, 0.85, -0.52], [0, 1.02, -0.53]], 0.022, 7, 4), l);
    s.add(torus(0.045, 0.018, 12, 6, 4.6), l, [0, 1.06, -0.53], [0, 0, 90]);
  },
  dragonfly(b) {
    const s = b.body;
    s.rod(tint('cream', 0xb9b2a4, { wear: -0.7 }), 0.34, 0.12, [0, 0.06, 0], [0, 0, 0], 20);
    s.add(tube([[0, 0.1, 0], [0.05, 0.9, -0.05], [0, 1.7, 0], [0, 2.02, 0.02]], 0.028, 8, 6), 'steelDark');
    for (const [x, y, z, a] of [[0.1, 0.55, -0.04, 30], [-0.12, 1.0, -0.02, 200]]) s.add(extrude([[0, 0], [0.12, 0.05], [0.34, 0], [0.12, -0.05]], 0.01, 0.003), 'verdigris', [x, y, z], [0, a, 24]);
    // Body: brass thorax, nut after nut down to the tail; bulbs for eyes.
    s.group([0, 2.1, 0.02], [-12, 0, 0], () => {
      s.add(ball(0.12, 2, (v) => { v.z *= 1.3; }), 'brass');
      for (let i = 0; i < 9; i++) s.rod(i % 2 ? 'copper' : 'copperDark', 0.055 - i * 0.004, 0.085, [0, 0, -0.18 - i * 0.092], [90, 0, 0], 8);
      s.add(ball(0.075, 2), 'copperDark', [0, 0.01, 0.2]);
      s.sides((k) => { s.add(ball(0.062, 2), tint('white', 0x3fc79a, { rough: 0.08, metal: 0.5 }), [k * 0.065, 0.03, 0.23]); for (const z of [-0.05, 0.03, 0.1]) s.add(tube([[k * 0.06, -0.08, z], [k * 0.15, -0.14, z + 0.03], [k * 0.12, -0.24, z + 0.02]], 0.009, 5), 'steelDark'); });
    });
    for (const k of [-1, 1]) b.part(`wing${k}`, 'paint', [k * 0.07, 2.18, 0.03], (q) => {
      for (const [a, l, z] of [[8, 0.66, 0.05], [-16, 0.58, -0.07]]) q.group([0, 0, z], [0, k * a + (k > 0 ? 0 : 180), 0], () => {
        q.add(extrude([[0, -0.03], [l * 0.6, -0.1], [l, -0.04], [l * 0.95, 0.06], [l * 0.4, 0.07], [0, 0.03]], 0.008, 0.002), tint('copperLight', 0xffb46a, { rough: 0.25 }), [0, 0, 0], [90, 0, 0]);
        q.bar('copperDark', [0, 0.008, 0], [l * 0.95, 0.008, 0.01], 0.008, 5);
        for (let i = 1; i < 5; i++) q.bar('copperDark', [(l * i) / 5, 0.008, -0.05], [(l * i) / 5 + 0.05, 0.008, 0.07], 0.005, 4);
      });
    });
  },
  robotSculpture(b) { robot(b.body, false); },
  goldCan({ body: s }) {
    plinth(s, 0.9, 0.62);
    s.group([0, 0.72, 0], [-7, 18, 8], () => {
      s.add(lathe([[0.18, 0], [0.24, 0.03], [0.3, 0.12], [0.3, 0.92], [0.24, 1.05], [0.25, 1.08], [0.22, 1.08], [0.21, 1.04], [0, 1.04]], 30), 'gold');
      s.add(extrude([[-0.05, -0.1], [0.05, -0.1], [0.06, 0.03], [0, 0.09], [-0.06, 0.03]], 0.015, 0.004), 'goldDark', [0, 1.06, 0.03], [-90, 0, 0]);
      for (const y of [0.18, 0.86]) s.add(torus(0.302, 0.01, 30, 5), 'goldDark', [0, y, 0]);
      for (const a of [0, 180]) for (const g of recycleArrows(0.15, 0.055, 0.03)) s.group([0, 0, 0], [0, a, 0], () => s.add(g, 'goldDark', [0, 0.52, 0.295]));
    });
  },
  trophy({ body: s }) {
    plinth(s, 1, 0.7);
    // A bronze hand holding up a magnifying glass over a small gear.
    s.add(tube([[0, 0.72, 0], [0, 1.05, 0], [0.02, 1.25, 0]], (t) => 0.13 - 0.03 * t, 14, 4), 'brassDark');
    s.add(softBox(0.24, 0.22, 0.13, 0.05), 'brassDark', [0.02, 1.36, 0]);
    for (let i = 0; i < 4; i++) s.add(tube([[-0.08, 1.3 + i * 0.05, 0.05], [-0.02, 1.31 + i * 0.05, 0.13], [0.09, 1.3 + i * 0.05, 0.1]], 0.026, 7, 3), 'brassDark');
    s.rod('walnut', 0.032, 0.42, [0.05, 1.5, 0.07], [0, 0, -14], 12);
    s.group([0.17, 2.0, 0.07], [90, 0, 0], () => { s.add(torus(0.27, 0.032, 34, 9), 'gold'); s.rod(tint('glass', 0xbfe6f4, { rough: 0.04, metal: 0.3 }), 0.255, 0.02, [0, 0, 0], [0, 0, 0], 30); });
    s.add(ball(0.09, 0), tint('gold', 0xffe27a, { glow: 0.25 }), [0.17, 2.0, 0.09], [20, 30, 0]);
  },
  goldRobot({ body: s }) {
    plinth(s, 1.3, 0.75);
    s.group([0, 0.84, 0], [0, 0, 0], () => robot(s, true), [0.77, 0.77, 0.77]);
  },
};

/** Marble plinth with a brass plate, `w` wide. */
function plinth(s: Sculpt, w: number, h: number): void {
  const m = tint('white', 0xe4e0da, { rough: 0.25, wear: -0.4 }), d = tint('white', 0x4a4e58, { rough: 0.2, wear: -0.3 });
  s.box(d, w, 0.12, w, [0, 0.06, 0], [0, 0, 0], 0.02);
  s.box(m, w * 0.8, h - 0.12, w * 0.8, [0, 0.12 + (h - 0.12) / 2, 0], [0, 0, 0], 0.015);
  s.box(d, w * 0.92, 0.09, w * 0.92, [0, h + 0.045, 0], [0, 0, 0], 0.02);
  s.box('gold', w * 0.42, 0.13, 0.015, [0, h * 0.55, w * 0.4 + 0.006]);
  for (let i = 0; i < 2; i++) s.box('goldDark', w * 0.3, 0.012, 0.008, [0, h * 0.55 + 0.02 - i * 0.04, w * 0.4 + 0.016]);
}

/** The giant robot: spare parts, or solid gold. About 2.9 m tall. */
function robot(s: Sculpt, gold: boolean): void {
  const g = (i: Ink, light = true): Ink => (gold ? (light ? 'gold' : 'goldDark') : i);
  const yellow = P(0xf2b632, 0.45, 0.9), teal = P(0x2f8f8a, 0.5, 0.9);
  if (!gold) s.box(tint('cream', 0xb9b2a4, { wear: -0.7 }), 1.4, 0.12, 1.1, [0, 0.06, 0], [0, 0, 0], 0.02);
  s.sides((k) => {
    s.add(softBox(0.36, 0.2, 0.56, 0.05), g('steelDark', false), [k * 0.26, 0.22, 0.05]);
    for (let i = 0; i < 4; i++) s.rod(g(i % 2 ? 'rubber' : 'steelLight', i % 2 === 0), 0.12 - (i % 2) * 0.02, 0.16, [k * 0.25, 0.4 + i * 0.16, 0], [0, 0, 0], 14);
    // Arms: springs of pipe, wheel shoulders, pincers. One waves.
    s.add(torus(0.17, 0.07, 20, 8), g('rubber', false), [k * 0.56, 1.98, 0], [0, 0, 90]);
    s.rod(g('chrome'), 0.12, 0.1, [k * 0.56, 1.98, 0], [0, 0, 90], 14);
    const elbow: V3 = k > 0 ? [0.72, 1.62, 0.1] : [-0.74, 1.6, 0.05], hand: V3 = k > 0 ? [0.68, 2.15, 0.36] : [-0.68, 1.18, 0.22];
    s.add(tube([[k * 0.6, 1.95, 0], elbow], 0.065, 10), g(teal));
    s.add(ball(0.09, 2), g('steelDark', false), elbow);
    s.add(tube([elbow, hand], 0.055, 10), g('copper'));
    s.add(ball(0.085, 2), g('steelDark', false), hand);
    const up = k > 0 ? 1 : -1;
    for (const d of [-1, 1]) s.add(tube([hand, [hand[0] + d * 0.1, hand[1] + up * 0.12, hand[2]], [hand[0] + d * 0.05, hand[1] + up * 0.25, hand[2]]], 0.028, 7), g('steelLight'));
  });
  s.box(g('steelDark', false), 0.62, 0.2, 0.44, [0, 1.08, 0]);
  s.add(softBox(0.92, 0.92, 0.6, 0.09), g(yellow), [0, 1.66, 0]);
  // Chest: a washing machine's door, gauges, a grille.
  s.add(torus(0.21, 0.04, 26, 8), g('chrome', false), [0, 1.68, 0.31], [90, 0, 0]);
  s.rod(gold ? 'goldDark' : tint('glass', 0x2f5a70, { rough: 0.05 }), 0.2, 0.04, [0, 1.68, 0.3], [90, 0, 0], 24);
  s.add(gear(0.12, 0.03), g('brass'), [0, 1.68, 0.325]);
  for (let i = 0; i < 5; i++) s.box(g('iron', false), 0.34, 0.018, 0.02, [0, 1.29 + i * 0.035, 0.305]);
  [0xe8322a, 0xf2b632, 0x5fd35a].forEach((c, i) => s.rod(gold ? 'goldDark' : tint('lamp', c, { glow: 0.3 }), 0.028, 0.03, [-0.32, 1.95 - i * 0.09, 0.31], [90, 0, 0], 10));
  s.rod(g('iron', false), 0.13, 0.14, [0, 2.17, 0], [0, 0, 0], 14);
  s.add(softBox(0.62, 0.44, 0.48, 0.08), g('steelLight'), [0, 2.46, 0]);
  s.sides((k) => {
    s.rod(g('iron', false), 0.105, 0.08, [k * 0.145, 2.5, 0.25], [90, 0, 0], 18);
    s.rod(gold ? 'gold' : tint('lamp', 0x9fe8ff, { glow: 0.45 }), 0.075, 0.03, [k * 0.145, 2.5, 0.295], [90, 0, 0], 16);
    s.rod(g('copper', false), 0.07, 0.07, [k * 0.34, 2.46, 0], [0, 0, 90], 12);
  });
  for (let i = 0; i < 6; i++) s.box(g('iron', false), 0.03, 0.07, 0.02, [-0.125 + i * 0.05, 2.32, 0.245]);
  s.add(tube([[0, 2.68, 0], [0.04, 2.8, 0], [-0.02, 2.88, 0]], 0.014, 6, 3), g('steelDark', false));
  s.add(ball(0.05, 2), gold ? 'gold' : tint('tail', 0xe8322a), [-0.02, 2.9, 0]);
}

const blueprints = new Map<DecorKind, Blueprint>();
export function blueprint(kind: DecorKind): Blueprint {
  let b = blueprints.get(kind);
  if (!b) {
    const w = new Builder();
    MODELS[kind](w);
    if (w.body.triangles > 0) w.out.pieces.unshift({ name: 'body', geo: w.body.build(), skin: 'paint', at: [0, 0, 0], ry: 0 });
    b = w.out;
    b.pieces = b.pieces.filter((p) => p.geo.attributes.position.count > 0 || p.name === 'steam');
    blueprints.set(kind, b);
  }
  return b;
}

// ---- Materials ----------------------------------------------------------------------------------------------------

/** Lamps' level (0..1), followed by the lamp material; the neon one is always bright. */
export const glowUniforms = { lamp: { value: 0.2 }, neon: { value: 1 } };

function glowing(level: { value: number }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGlow = level;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlow;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * uGlow;');
  };
  m.customProgramCacheKey = () => 'decor-glow';
  return m;
}

let mats: Record<Extract<Skin, string>, THREE.Material> | null = null;
export function decorSkin(skin: Skin): THREE.Material {
  if (skin instanceof THREE.Material) return skin;
  if (!mats) {
    const time = windUniforms.uTime;
    const water = new THREE.MeshStandardMaterial({ color: 0x3f9ab8, roughness: 0.07, metalness: 0.15, transparent: true, opacity: 0.82 });
    water.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = time;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying vec3 vW;')
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
          vec2 wp = vW.xz * 9.0;
          vec2 wv = vec2(sin(wp.x + uTime * 2.1 + sin(wp.y * 0.7)) + sin(wp.y * 1.7 - uTime * 1.3), cos(wp.y * 1.1 - uTime * 1.8 + sin(wp.x)) + sin(wp.x * 1.9 + uTime));
          normal = normalize(normal + (viewMatrix * vec4(wv.x, 0.0, wv.y, 0.0)).xyz * 0.07);`);
    };
    const fall = new THREE.MeshStandardMaterial({ color: 0xdff4fb, roughness: 0.15, transparent: true, opacity: 1, side: THREE.DoubleSide, depthWrite: false });
    fall.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = time;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = uv;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying vec2 vF;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float a = vF.x * 6.2832, y = vF.y * 3.0 + uTime * 2.6;
          float strands = 0.5 + 0.5 * sin(a * 19.0 + sin(a * 7.0) * 2.0);
          float drops = 0.5 + 0.5 * sin(y * 7.0 + sin(a * 31.0) * 3.0);
          diffuseColor.a = smoothstep(0.35, 1.0, strands * 0.75 + drops * 0.45) * (0.5 + 0.35 * vF.y);`);
    };
    const dancer = sculptMaterial().clone();
    const base = sculptMaterial().onBeforeCompile;
    dancer.onBeforeCompile = (sh, r) => {
      base.call(dancer, sh, r);
      sh.uniforms.uTime = time;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float ph = modelMatrix[3].x * 1.7 + modelMatrix[3].z, k = min(1.0, transformed.y / 3.2);
          float arm = max(0.0, abs(position.x) - 0.2);
          transformed.y += arm * sin(uTime * 9.0 + ph + sign(position.x) * 1.2 - arm * 2.5) * 0.9;
          transformed.x += (sin(uTime * 3.1 + ph + k * 3.6) * 0.55 + sin(uTime * 5.3 + k * 6.0) * 0.16) * k * k;
          transformed.z += (cos(uTime * 2.3 + ph + k * 3.0) * 0.38 + 0.15) * k * k;
          transformed.y -= k * k * (0.35 + 0.35 * sin(uTime * 2.7 + ph));`);
    };
    dancer.customProgramCacheKey = () => 'decor-dancer';
    const cloth = paintedMaterial(256, 160, (g) => { g.fillStyle = '#2f9e6a'; g.fillRect(0, 0, 256, 160); g.fillStyle = '#f6f1e4'; g.fillRect(0, 118, 256, 14); drawRecycleMark(g, 128, 60, 42, '#f6f1e4'); });
    cloth.side = THREE.DoubleSide;
    cloth.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, windUniforms);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime, uWind;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat k = uv.x, f = uTime * 5.0 - k * 5.5 + modelMatrix[3].x; transformed.z += sin(f) * 0.16 * k * uWind; transformed.y -= k * k * 0.25 / uWind + cos(f) * 0.04 * k;');
    };
    mats = { paint: sculptMaterial(), lamp: glowing(glowUniforms.lamp), neon: glowing(glowUniforms.neon), water, fall, dancer, cloth };
  }
  return mats[skin];
}

/** The model as an object, its moving pieces named. `solidOnly`: what a placement ghost shows. */
export function buildDecorModel(kind: DecorKind, solidOnly = false): THREE.Group {
  const root = new THREE.Group();
  for (const p of blueprint(kind).pieces) {
    if (solidOnly && (p.skin === 'fall' || p.name === 'bees')) continue;
    if (p.name === 'steam') continue;
    const m = new THREE.Mesh(p.geo, decorSkin(p.skin));
    m.name = p.name;
    m.position.set(...p.at);
    m.rotation.y = p.ry;
    m.castShadow = !['water', 'fall', 'lamp', 'neon'].includes(p.skin as string) && !(p.geo instanceof THREE.PlaneGeometry && p.skin !== 'cloth');
    m.receiveShadow = true;
    root.add(m);
  }
  // Leaves are drawn elsewhere, all together: the ghost gets simple balls in their place.
  if (solidOnly) {
    const s = new Sculpt();
    for (const q of blueprint(kind).plants) {
      if (q.type === 'tree') { s.rod('wood', 0.05, 1.1, [q.x, q.y! + 0.5, q.z]); s.add(ball(0.55, 1), P(LEAF), [q.x, q.y! + 1.35, q.z]); }
      else if (q.type === 'bush') s.add(ball(q.scale * 0.6, 1), P(LEAF), [q.x, q.y! + q.scale * 0.35, q.z]);
      else s.add(ball(0.07, 0), P(LEAF), [q.x, q.y! + 0.15, q.z]);
    }
    if (s.triangles > 0) root.add(s.mesh());
  }
  return root;
}
