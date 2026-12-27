import * as THREE from 'three';
import { FACTORY, FACTORY_SITE, type Metal, type PlantId } from '../data/factory';
import type { PlantState } from '../state/gameState';
import { Kit, paintedMaterial } from '../render/kit';
import { Sculpt, sculptMaterial, tint, type Ink } from '../render/sculpt';
import { lathe, rod, warp, bevelBox } from '../render/geometry';
import { fr } from '../i18n/fr';
import type { YardLights } from './yardLights';

/** The refinery's workshops (GDD § 14): an open shed each, its machine, and what moves in it. Front towards +Z. */

export const DARK = 0x3a4046, STEEL = 0x9aa3ab, CONCRETE = 0xd9d5cb;
const COLORS: Record<PlantId, number> = { mill: 0x2f7f86, foundry: 0xb9512f, press: 0x3f6796, coiler: 0xcf9a2a };
const P = (color: number, rough = 0.5, wear = 0.1): Ink => tint('white', color, { rough, wear, metal: 0.15 });

/** What the products are made of, shared by every pile, ingot and coil. */
export const METAL_MATS: Record<Metal, THREE.MeshStandardMaterial> = {
  steel: new THREE.MeshStandardMaterial({ color: 0x8fa3bb, roughness: 0.38, metalness: 0.55 }),
  aluminium: new THREE.MeshStandardMaterial({ color: 0xe9eef3, roughness: 0.3, metalness: 0.45 }),
  copper: new THREE.MeshStandardMaterial({ color: 0xe8772b, roughness: 0.3, metalness: 0.5 }),
};
const POWDER_MATS: Record<Metal, THREE.MeshStandardMaterial> = {
  steel: new THREE.MeshStandardMaterial({ color: 0x7b8da3, roughness: 0.95 }),
  aluminium: new THREE.MeshStandardMaterial({ color: 0xd5dbe1, roughness: 0.95 }),
  copper: new THREE.MeshStandardMaterial({ color: 0xc9652a, roughness: 0.95 }),
};
const hot = () => new THREE.MeshStandardMaterial({ color: 0x3a2a24, roughness: 0.6, emissive: 0xff6a1a, emissiveIntensity: 0 });
const LAMP = {
  off: new THREE.MeshStandardMaterial({ color: 0x4a4f55, roughness: 0.4 }),
  go: new THREE.MeshStandardMaterial({ color: 0x2f7a3a, emissive: 0x43e05a, emissiveIntensity: 1.6 }),
  wait: new THREE.MeshStandardMaterial({ color: 0x8a5a14, emissive: 0xffa21f, emissiveIntensity: 1.3 }),
  stop: new THREE.MeshStandardMaterial({ color: 0x8a2018, emissive: 0xff3a24, emissiveIntensity: 1.3 }),
};

export interface PlantView {
  group: THREE.Group;
  /** Solid boxes in its own frame: center, size. */
  solids: number[][];
  /** `ended`: a batch has just come out. */
  update(dt: number, p: PlantState, level: number, ended: boolean): void;
}

const add = (g: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, cast = true): THREE.Mesh => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  g.add(m);
  return m;
};
const box = (w: number, h: number, d: number) => bevelBox(w, h, d, Math.min(w, h, d) * 0.12);
/** Heap of powder, 1 m wide and high. */
const HEAP = new THREE.ConeGeometry(0.5, 1, 14).translate(0, 0.5, 0);

export function signBoard(text: string, color: number, w: number, h: number): THREE.MeshStandardMaterial {
  return paintedMaterial(1024, Math.round((1024 * h) / w), (g) => {
    const H = g.canvas.height;
    g.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
    g.fillRect(0, 0, 1024, H);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.fillRect(0, H * 0.06, 1024, H * 0.05);
    g.fillRect(0, H * 0.89, 1024, H * 0.05);
    g.font = `800 ${Math.round(H * 0.56)}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text.toUpperCase(), 512, H * 0.53, 960);
  });
}

/** A gabled shed of ribbed steel on a block base, open in front, with its sign. */
export function shed(kit: Kit, w: number, d: number, h: number, color: number, text: string, lights: YardLights | null): void {
  const t = 0.2, base = 1, rise = 1.15, hw = w / 2, hd = d / 2, over = 0.35;
  for (const [x, z, bw, bd] of [[0, -hd + t / 2, w, t], [-hw + t / 2, 0, t, d], [hw - t / 2, 0, t, d]]) {
    kit.box('blocks', 0xe4dfd4, x, base / 2, z, bw + 0.08, base, bd + 0.08);
    kit.box('corrugated', color, x, base + (h - base) / 2, z, bw, h - base, bd);
  }
  for (const s of [-1, 1]) {
    kit.box('paint', 0xf0ebdf, s * (hw - t - 0.012), 3.3, -0.4, 0.03, 0.9, d * 0.62);
    kit.box('plastic', 0xa9c6d6, s * (hw + 0.012), 3.3, -0.4, 0.05, 0.8, d * 0.6);
    kit.box('paint', DARK, s * (hw - 0.17), h / 2, hd - 0.17, 0.36, h, 0.36);
    kit.box('hazard', 0xffffff, s * (hw - 0.17), 0.75, hd - 0.17, 0.4, 1.1, 0.4);
    const slope = Math.atan2(rise, hw), len = (hw + over) / Math.cos(slope);
    kit.box('corrugated', 0xb9c0c4, (s * (hw + over)) / 2, h + rise - ((hw + over) / 2) * Math.tan(slope) + 0.06, 0, len, 0.12, d + 2 * over, 0, 0, -s * slope);
    kit.box('plastic', 0xcfe3ea, s * hw * 0.5, h + rise * 0.5 + 0.14, -0.3, 1.1, 0.06, d * 0.55, 0, 0, -s * slope);
  }
  for (const z of [-hd + 0.12, hd - 0.12]) kit.prism('corrugated', color, [[-hw, 0], [hw, 0], [0, rise]], 0, h, z, 0.16);
  kit.box('paint', DARK, 0, h - 0.5, hd - 0.17, w - 0.4, 1, 0.24);
  kit.panel(signBoard(text, color, w - 1.2, 0.8), 0, h - 0.5, hd - 0.03, w - 1.2, 0.8);
  kit.box('hazard', 0xffffff, 0, 0.008, hd - 0.1, w - 0.8, 0.016, 0.34);
  if (!lights) return;
  for (const x of [-hw * 0.45, hw * 0.45]) {
    kit.box('paint', DARK, x, h - 0.05, 0, 0.3, 0.1, d * 0.6);
    kit.geo(lights.head, 0xffffff, new THREE.BoxGeometry(0.2, 0.05, d * 0.56), new THREE.Matrix4().setPosition(x, h - 0.12, 0), false);
  }
}

export const shedSolids = (w: number, d: number, h: number): number[][] => [
  [0, h / 2, -d / 2 + 0.1, w, h, 0.24], [-w / 2 + 0.1, h / 2, 0, 0.24, h, d], [w / 2 - 0.1, h / 2, 0, 0.24, h, d],
];

/** Where a workshop's console stands in its frame. */
export const CONSOLE = { x: 3.55, z: 3.5, y: 1.25 };

function console3d(g: THREE.Group, s: Sculpt): (p: PlantState) => void {
  const { x, z } = CONSOLE;
  s.box(P(0x4b535b), 0.5, 1.0, 0.36, [x, 0.5, z]);
  s.box(P(0xe9e4d8), 0.62, 0.07, 0.5, [x, 1.06, z], [22, 0, 0]);
  s.box(tint('glass', 0x2a7fd4, { glow: 0.35 }), 0.34, 0.02, 0.22, [x - 0.07, 1.105, z - 0.01], [22, 0, 0]);
  s.rod(P(0xd23b2a), 0.045, 0.05, [x + 0.21, 1.12, z + 0.05], [22, 0, 0], 12);
  s.rod('iron', 0.02, 0.9, [x + 0.2, 1.5, z - 0.12], [0, 0, 0], 8);
  const lamp = add(g, new THREE.SphereGeometry(0.075, 12, 8), LAMP.off, x + 0.2, 2.0, z - 0.12, false);
  return (p) => { lamp.material = !p.on ? LAMP.stop : p.batch ? LAMP.go : LAMP.wait; };
}

/** Steps a value towards another at a given speed. */
const toward = (v: number, to: number, step: number) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));

type Machine = (g: THREE.Group, s: Sculpt) => { solids: number[][]; update(dt: number, p: PlantState, speed: number, ended: boolean): void };

const MACHINES: Record<PlantId, Machine> = {
  /** Two toothed rolls under a hopper, a sieving drum, powder piling up in a tub. */
  mill(g, s) {
    const body = P(0x3d8f96), dark = P(DARK, 0.6), zr = -0.6;
    s.box(dark, 3.7, 0.4, 2.6, [-0.6, 0.2, zr - 0.3]);
    for (const e of [-1, 1]) s.box(body, 0.3, 2.3, 2.1, [-0.6 + e * 1.6, 1.5, zr - 0.3]);
    s.box(body, 3.0, 1.0, 0.25, [-0.6, 0.9, zr - 1.2]);
    s.box(body, 3.0, 0.9, 0.2, [-0.6, 2.2, zr - 1.2]);
    s.add(warp(new THREE.BoxGeometry(3, 1.1, 1.7, 1, 1, 1), (v) => { if (v.y < 0) { v.z *= 0.5; } else { v.x *= 1.12; v.z *= 1.15; } }), P(0xe0a52c), [-0.6, 3.1, zr - 0.3]);
    s.rod('steelLight', 0.42, 1.9, [-0.6, 4.5, zr - 0.3], [0, 0, 0], 18);
    s.add(warp(box(2.6, 0.12, 1.5), () => undefined), 'steelDark', [-0.6, 0.98, zr + 0.55], [32, 0, 0]);
    // Motors on the side, belt guard.
    s.rod(P(0xd9692b), 0.32, 0.8, [1.5, 1.1, zr - 0.7], [0, 0, 90], 16);
    s.box(dark, 0.16, 1.5, 0.8, [1.22, 1.6, zr - 0.5]);
    // The tub.
    for (const [x, z, w, d] of [[0, 0.65, 2.2, 0.08], [0, -0.65, 2.2, 0.08], [1.06, 0, 0.08, 1.3], [-1.06, 0, 0.08, 1.3]]) s.box(P(0x5a6b45), w, 0.7, d, [-0.6 + x, 0.4, 1.35 + z]);
    // Sieving drum and its cradle.
    for (const z of [-2.2, 0.4]) s.box(dark, 1.3, 0.7, 0.2, [3, 0.5, z]);
    const roll = (() => {
      const q = new Sculpt();
      q.rod('steelDark', 0.34, 2.9, [0, 0, 0], [0, 0, 90], 18);
      for (let i = 0; i < 9; i++) for (let k = 0; k < 7; k++) {
        const a = ((k + (i % 2) * 0.5) / 7) * 360, r = (a * Math.PI) / 180;
        q.box('steelLight', 0.16, 0.14, 0.12, [-1.25 + i * 0.31, Math.cos(r) * 0.37, Math.sin(r) * 0.37], [a, 0, 0], 0.03);
      }
      return q.build();
    })();
    const mk = (z: number, y: number) => add(g, roll, sculptMaterial(), -0.6, y, z);
    const a = mk(zr - 0.02, 1.95), b = mk(zr - 0.72, 1.95);
    const q = new Sculpt();
    q.rod('steel', 0.62, 3, [0, 0, 0], [90, 0, 0], 22);
    for (let i = 0; i < 5; i++) q.add(new THREE.TorusGeometry(0.64, 0.045, 6, 22), 'steelDark', [0, 0, -1.3 + i * 0.65]);
    for (let i = 0; i < 8; i++) q.box('steelLight', 0.1, 0.05, 2.9, [Math.sin(i * 0.785) * 0.64, Math.cos(i * 0.785) * 0.64, 0], [0, 0, -i * 45]);
    const drum = q.mesh();
    drum.position.set(3, 1.5, -0.9);
    g.add(drum);
    const heap = add(g, HEAP, POWDER_MATS.steel, -0.6, 0.12, 1.35), fall = add(g, new THREE.BoxGeometry(1.7, 0.75, 0.05), POWDER_MATS.steel, -0.6, 0.72, 0.62, false);
    let v = 0;
    return {
      solids: [[-0.6, 1.4, zr - 0.3, 3.7, 2.8, 2.6], [-0.6, 0.4, 1.35, 2.3, 0.8, 1.5], [3, 1.1, -0.9, 1.4, 2.2, 3]],
      update(dt, p, speed) {
        const run = p.on && !!p.batch;
        v = toward(v, run ? 1 : 0, dt * 1.2);
        a.rotation.x += dt * v * 2.4 * speed;
        b.rotation.x -= dt * v * 2.4 * speed;
        drum.rotation.z += dt * v * 1.6 * speed;
        const k = p.batch ? 1 - p.batch.left / p.batch.totalS : 0;
        heap.scale.set(1.3 + 0.7 * k, 0.15 + 0.75 * k, 0.9 + 0.4 * k);
        heap.visible = !!p.batch && k > 0.04;
        if (p.batch) heap.material = fall.material = POWDER_MATS[p.batch.metal];
        fall.visible = run && k > 0.04;
        fall.scale.x = 0.9 + 0.1 * Math.sin(p.batch ? p.batch.left * 23 : 0);
      },
    };
  },

  /** A furnace, a ladle hung over a row of moulds, and the heat gauge the player pours by. */
  foundry(g, s) {
    const brick = tint('cream', 0xa85c40, { rough: 0.95, wear: -0.5 }), dark = P(DARK, 0.6);
    s.add(lathe([[1.55, 0], [1.6, 0.5], [1.5, 2.1], [1.15, 2.6], [0.8, 2.75], [0.62, 2.75]], 28), brick, [-2.3, 0, -1.9]);
    for (const y of [0.45, 1.25, 2.05]) s.add(new THREE.TorusGeometry(1.58 - y * 0.03, 0.07, 6, 28), dark, [-2.3, y, -1.9], [90, 0, 0]);
    s.add(lathe([[1.0, 0], [0.45, 0.8], [0.42, 3.8]], 18), 'steelDark', [-2.3, 3.0, -1.9]);
    s.box(dark, 1.1, 0.9, 0.2, [-1.75, 1.0, -0.42], [0, 20, 0]);
    // Gantry over the moulds.
    for (const x of [-0.7, 3.2]) s.box(P(0xe0a52c), 0.2, 3.7, 0.2, [x, 1.85, 0.2]);
    s.box(P(0xe0a52c), 4.1, 0.26, 0.26, [1.25, 3.75, 0.2]);
    for (const x of [0.62, 1.88]) s.bar('iron', [x, 3.7, 0.2], [x, 2.75, 0.2], 0.035);
    s.box('iron', 4.4, 0.5, 1.1, [1.1, 0.42, 1.7]);
    s.box(dark, 4.5, 0.08, 1.2, [1.1, 0.7, 1.7]);
    const M = 5;
    for (let i = 0; i < M; i++) {
      const x = -0.6 + i * 0.85;
      for (const e of [-1, 1]) { s.box('rubber', 0.68, 0.24, 0.07, [x, 0.84, 1.7 + e * 0.42]); s.box('rubber', 0.07, 0.24, 0.9, [x + e * 0.33, 0.84, 1.7]); }
    }
    // Gauge: cold, right, too hot.
    const G = { x: 2.2, y: 2.5, z: 3.5, w: 1.7 }, F = FACTORY.pour;
    s.box(P(0x2b2f34), G.w + 0.16, 0.5, 0.08, [G.x, G.y, G.z]);
    for (const e of [-1, 1]) s.box('iron', 0.06, 2.3, 0.06, [G.x + e * 0.7, 1.15, G.z]);
    const seg = (f: number, t: number, c: number) => s.box(tint('lamp', c, { glow: 0.45 }), (t - f) * G.w - 0.02, 0.2, 0.03, [G.x + ((f + t) / 2 - 0.5) * G.w, G.y - 0.06, G.z + 0.05]);
    seg(0, F.from, 0x4a90d0);
    seg(F.from, F.to, 0x46c860);
    seg(F.to, 1, 0xe0432e);
    const needle = add(g, new THREE.BoxGeometry(0.05, 0.42, 0.05), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.5 }), G.x, G.y, G.z + 0.09, false);

    const mouth = hot(), melt = hot(), plates = Array.from({ length: M }, hot);
    add(g, new THREE.CircleGeometry(0.42, 20), mouth, -1.72, 1.05, -0.3, false).rotation.y = 0.35;
    add(g, new THREE.CircleGeometry(0.62, 22).rotateX(-Math.PI / 2), mouth, -2.3, 2.72, -1.9, false);
    const ladle = new THREE.Group(), q = new Sculpt();
    ladle.position.set(1.25, 2.6, 0.2);
    q.add(lathe([[0.42, -0.95], [0.56, -0.75], [0.62, 0.05], [0.7, 0.1], [0.7, 0], [0.54, 0], [0.48, -0.7], [0, -0.8]], 22), 'iron');
    q.rod('steelDark', 0.08, 1.7, [0, -0.2, 0], [0, 0, 90], 12);
    q.box('iron', 0.24, 0.1, 0.3, [0, 0.04, 0.72], [-14, 0, 0]);
    ladle.add(q.mesh());
    add(ladle, new THREE.CircleGeometry(0.55, 20).rotateX(-Math.PI / 2), melt, 0, -0.06, 0, false);
    g.add(ladle);
    const stream = add(g, new THREE.CylinderGeometry(0.05, 0.075, 1, 8), hot(), 1.25, 1.5, 1.35, false);
    (stream.material as THREE.MeshStandardMaterial).emissiveIntensity = 3;
    const bars = plates.map((m, i) => add(g, box(0.58, 0.16, 0.76), m, -0.6 + i * 0.85, 0.84, 1.7));
    let pourT = 9, heat = 0, last: Metal = 'steel';
    return {
      solids: [[-2.3, 1.4, -1.9, 3.1, 2.8, 3.1], [1.1, 0.5, 1.7, 4.5, 1, 1.3], [G.x, 1.4, G.z, 1.8, 2.8, 0.15]],
      update(dt, p, _speed, ended) {
        const b = p.batch, W = b ? Math.min(FACTORY.pour.windowS, b.totalS) : 1;
        if (ended) pourT = 0;
        if (b) last = b.metal;
        pourT += dt;
        heat = toward(heat, b && p.on ? 0.35 + 0.65 * (1 - b.left / b.totalS) : 0, dt * 0.5);
        const flick = 1 + 0.08 * Math.sin(performance.now() * 0.013);
        mouth.emissiveIntensity = heat * 2.6 * flick;
        melt.emissiveIntensity = pourT < 2.4 ? 2.6 : heat * heat * 2.6 * flick;
        const gauge = b && p.on && b.left <= W ? 1 - b.left / W : 0;
        needle.position.x = G.x + (gauge - 0.5) * G.w;
        // Tips, pours, comes back.
        const tip = pourT < 2.6 ? Math.sin(Math.min(1, pourT / 0.6, (2.6 - pourT) / 0.6) * (Math.PI / 2)) : 0;
        ladle.rotation.x = tip * 1.05;
        stream.visible = pourT > 0.5 && pourT < 2.1;
        plates.forEach((m, i) => {
          const at = pourT - 0.7 - i * 0.22;
          bars[i].visible = pourT < 40 && at > 0;
          bars[i].material = at > 9 ? METAL_MATS[last] : m;
          m.emissiveIntensity = Math.max(0, 2.4 * (1 - at / 9));
          m.color.set(METAL_MATS[last].color).lerp(new THREE.Color(0x3a2018), Math.max(0, 1 - at / 9));
        });
      },
    };
  },

  /** A four-column press: a hot block under the ram, stamped ingots leaving on rollers. */
  press(g, s) {
    const blue = P(0x4a78ad), dark = P(DARK, 0.6), x0 = -1.3, z0 = -1;
    s.box(dark, 3.2, 0.3, 2.7, [x0, 0.15, z0]);
    s.box(blue, 2.8, 0.75, 2.2, [x0, 0.65, z0]);
    s.box(blue, 2.8, 0.8, 2.2, [x0, 3.9, z0]);
    s.rod('steelLight', 0.5, 0.7, [x0, 4.6, z0], [0, 0, 0], 20);
    for (const ex of [-1, 1]) for (const ez of [-1, 1]) { s.rod('chrome', 0.12, 3.2, [x0 + ex * 1.15, 2.4, z0 + ez * 0.85], [0, 0, 0], 14); s.rod('iron', 0.2, 0.16, [x0 + ex * 1.15, 1.1, z0 + ez * 0.85], [0, 0, 0], 6); }
    for (const e of [-1, 1]) s.box(P(0xf0b323), 2.82, 0.12, 0.02, [x0, 0.98, z0 + e * 1.11]);
    // Hydraulic unit.
    s.box(P(0x6b747c), 1.3, 1.5, 1.6, [-3.6, 0.75, -3.2]);
    s.rod(P(0xc9402e), 0.25, 1, [-3.6, 1.75, -3.2], [0, 0, 90], 14);
    s.bar('rubber', [-3.6, 1.6, -2.6], [x0 - 0.3, 4.4, z0 - 0.6], 0.05);
    // Roller table.
    for (const e of [-1, 1]) s.box(dark, 4, 0.14, 0.1, [2.1, 0.98, z0 + e * 0.6]);
    for (let i = 0; i < 9; i++) s.rod('steelLight', 0.075, 1.15, [0.35 + i * 0.44, 0.98, z0], [90, 0, 0], 10);
    for (const x of [0.5, 2.1, 3.7]) for (const e of [-1, 1]) s.box(dark, 0.1, 0.95, 0.1, [x, 0.47, z0 + e * 0.6]);
    const q = new Sculpt();
    q.rod('chrome', 0.3, 2.2, [0, 1.3, 0], [0, 0, 0], 18);
    q.box(P(0x37618f), 2.6, 0.45, 2, [0, 0.35, 0]);
    q.box('steelDark', 1.3, 0.2, 0.9, [0, 0.04, 0]);
    const ram = q.mesh();
    ram.position.set(x0, 2.5, z0);
    g.add(ram);
    const hm = hot(), billet = add(g, box(1, 0.36, 0.55), hm, x0, 1.2, z0);
    const out = [0, 1, 2, 3].map(() => add(g, box(0.62, 0.24, 0.42), METAL_MATS.steel, 0, 1.18, z0));
    let t = 0, last: Metal = 'steel', first = 9;
    const CYCLE = 2.6;
    return {
      solids: [[x0, 2.2, z0, 3, 4.4, 2.4], [2.1, 0.6, z0, 4, 1.2, 1.4], [-3.6, 1, -3.2, 1.3, 2, 1.6]],
      update(dt, p, speed) {
        const run = p.on && !!p.batch;
        if (p.batch) last = p.batch.metal;
        if (run) { t += dt * Math.sqrt(speed); if (first > 8) first = 0; first += dt; }
        const u = (t % CYCLE) / CYCLE;
        // Down hard, hold, back up slowly.
        const y = u < 0.3 ? 1 : u < 0.42 ? 1 - ((u - 0.3) / 0.12) ** 2 : u < 0.55 ? 0 : (u - 0.55) / 0.45;
        ram.position.y = 1.42 + 1.05 * y;
        billet.visible = run && u < 0.72;
        billet.scale.set(u < 0.42 ? 1 : 1.12, u < 0.42 ? 1 : 0.72, u < 0.42 ? 1 : 1.12);
        billet.position.y = 1.02 + 0.18 * billet.scale.y;
        hm.emissiveIntensity = 2.1 - u;
        out.forEach((m, i) => {
          const k = (t / CYCLE + i) % 4;
          m.visible = (run || t > 0) && t > (4 - i) * 0.2;
          m.material = METAL_MATS[last];
          m.position.x = 0.1 + k * 0.98;
        });
      },
    };
  },

  /** Rolls squeeze a hot slab into a strip that winds up on a mandrel. */
  coiler(g, s) {
    const amber = P(0xd9a22b), dark = P(DARK, 0.6), z0 = -1, y0 = 1.45;
    s.box(dark, 7.8, 0.3, 2.9, [-0.1, 0.15, z0]);
    for (const x of [-1.9, -0.5]) {
      for (const e of [-1, 1]) { s.box(amber, 0.9, 2.9, 0.35, [x, 1.6, z0 + e * 1.15]); s.rod('chrome', 0.12, 0.4, [x, 3.2, z0 + e * 1.15], [0, 0, 0], 12); }
      s.box(amber, 0.95, 0.4, 2.65, [x, 3.1, z0]);
    }
    for (let i = 0; i < 4; i++) s.rod('steelLight', 0.09, 1.7, [-3.9 + i * 0.42, y0 - 0.14, z0], [90, 0, 0], 10);
    for (const e of [-1, 1]) s.box(dark, 1.7, 0.12, 0.1, [-3.3, y0 - 0.15, z0 + e * 0.9]);
    for (const x of [-3.9, -2.8]) for (const e of [-1, 1]) s.box(dark, 0.1, 1.2, 0.1, [x, 0.7, z0 + e * 0.9]);
    s.box(P(0x6b747c), 1.1, 2, 0.8, [2.5, 1.1, z0 - 1.45]);
    s.rod('chrome', 0.2, 2.3, [2.5, y0 + 0.1, z0], [90, 0, 0], 16);
    s.box(P(0x6b747c), 0.9, 1.7, 0.7, [-3.4, 0.95, -3.6]);
    const rollGeo = (() => { const q = new Sculpt(); q.add(rod(0.26, 1.85, 20), 'chrome', [0, 0, 0], [90, 0, 0]); for (let i = 0; i < 6; i++) q.box('steelDark', 0.05, 0.5, 0.03, [0, 0, 0.94], [0, 0, i * 30]); return q.build(); })();
    const rolls = [-1.9, -0.5].flatMap((x) => [-1, 1].map((e) => ({ m: add(g, rollGeo, sculptMaterial(), x, y0 + e * 0.29, z0), e })));
    const hm = hot(), slab = add(g, box(2, 0.17, 1.2), hm, -3, y0, z0);
    const strip = add(g, new THREE.BoxGeometry(4.2, 0.03, 1.2), METAL_MATS.steel, 0.4, y0, z0);
    const coil = add(g, new THREE.CylinderGeometry(1, 1, 1.2, 30).rotateX(Math.PI / 2), METAL_MATS.steel, 2.5, y0 + 0.1, z0);
    const mark = add(g, new THREE.BoxGeometry(0.05, 0.9, 1.21), new THREE.MeshStandardMaterial({ color: 0x33383e }), 2.5, y0 + 0.1, z0, false);
    let v = 0, a = 0;
    return {
      solids: [[-1.2, 1.7, z0, 2.4, 3.4, 2.8], [-3.3, 0.8, z0, 1.8, 1.6, 2], [2.5, 1.2, z0 - 0.3, 2.2, 2.4, 3], [-3.4, 1, -3.6, 0.9, 2, 0.7]],
      update(dt, p, speed) {
        const run = p.on && !!p.batch, k = p.batch ? 1 - p.batch.left / p.batch.totalS : 0;
        v = toward(v, run ? 1 : 0, dt);
        for (const { m, e } of rolls) m.rotation.z += dt * v * e * 4 * Math.sqrt(speed);
        const r = 0.24 + 0.72 * Math.sqrt(k);
        a -= (dt * v * 2 * Math.sqrt(speed)) / Math.max(0.3, r);
        coil.visible = strip.visible = !!p.batch && k > 0.06;
        coil.scale.set(r, r, 1);
        mark.visible = coil.visible;
        mark.scale.y = (2 * r) / 0.92;
        mark.rotation.z = coil.rotation.z = a;
        slab.visible = !!p.batch && k < 0.9;
        slab.scale.x = Math.max(0.05, 1 - k);
        slab.position.x = -2.1 - slab.scale.x;
        hm.emissiveIntensity = 1.6;
        if (p.batch) coil.material = strip.material = METAL_MATS[p.batch.metal];
        // The strip comes in on top of the coil.
        const dy = 0.1 + r, dx = 4.3;
        strip.scale.x = Math.hypot(dx, dy) / 4.2;
        strip.rotation.z = Math.atan2(dy, dx);
        strip.position.set(-1.8 + dx / 2, y0 + dy / 2, z0);
      },
    };
  },
};

export function buildPlant(id: PlantId, lights: YardLights): PlantView {
  const { w, d, h } = FACTORY_SITE.plant, group = new THREE.Group(), kit = new Kit(), s = new Sculpt();
  shed(kit, w, d, h, COLORS[id], fr.factory.items[id], lights);
  kit.build(group, true);
  const consoleUpdate = console3d(group, s);
  const machine = MACHINES[id](group, s);
  group.add(s.mesh());
  // One lamp per level, over the door.
  const lamps = FACTORY.speed.map((_, i) => add(group, new THREE.SphereGeometry(0.1, 12, 8), LAMP.off, w / 2 - 0.75 - i * 0.3, h - 1.12, d / 2 - 0.1, false));
  return {
    group,
    solids: [...shedSolids(w, d, h), ...machine.solids, [CONSOLE.x, 0.6, CONSOLE.z, 0.55, 1.2, 0.45]],
    update(dt, p, level, ended) {
      consoleUpdate(p);
      lamps.forEach((l, i) => { l.material = i < level ? LAMP.go : LAMP.off; });
      machine.update(dt, p, FACTORY.speed[Math.max(0, level - 1)], ended);
    },
  };
}

