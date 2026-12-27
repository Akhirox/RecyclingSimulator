import * as THREE from 'three';
import { SCENERY } from '../data/scenery';
import { WORLD } from '../data/world';
import { fr } from '../i18n/fr';
import { Kit, drawRecycleMark, paintedMaterial } from '../render/kit';
import { pick, seeded } from '../render/noise';
import { terrainHeight } from './sceneryTerrain';
import { viaduct } from './sceneryTraffic';

/**
 * What surrounds the site: the sorting hall and its silos behind the north fence, the scrap yard with its gantry
 * crane and grab excavator to the west, stacked containers and a water tower to the east, then a farm, a town, a
 * factory, pylons and wind turbines in the distance. All of it is out of reach: no colliders, no shadows, no AO.
 */
export interface Landmarks {
  /** Turning rotors of the wind turbines. */
  rotors: THREE.Object3D[];
  /** Where smoke comes out. */
  chimneys: THREE.Vector3[];
  /** Windows lit at dusk. */
  windows: THREE.MeshStandardMaterial;
  /** Containers standing on the land that is for sale: gone once the player buys it. */
  containers: THREE.Object3D;
}

const STEEL = 0x8b939a, DARK = 0x3a4046;

export function buildLandmarks(root: THREE.Object3D): Landmarks {
  const kit = new Kit();
  const windows = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.2, metalness: 0.1, emissive: 0xffc878, emissiveIntensity: 0 });
  hall(kit, windows);
  for (const s of SCENERY.landmarks.silos) silo(kit, s.x, s.z, s.r, s.h);
  waterTower(kit);
  scrapYard(kit);
  excavator(kit);
  bales(kit);
  farm(kit);
  town(kit, windows);
  const chimneys = factory(kit, windows);
  pylons(kit);
  viaduct(kit);
  skyline(kit, windows);
  const rotors = turbines(kit, root);
  kit.build(root, false);
  const boxes = new Kit(), containers = new THREE.Group();
  for (const c of SCENERY.landmarks.containers) container(boxes, c.x, c.level * 2.6, c.z, Math.PI / 2, c.color);
  boxes.build(containers, false);
  root.add(containers);
  return { rotors, chimneys, windows, containers };
}

/** Pane of glass on a wall; lit from inside in the evening. */
function pane(kit: Kit, mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, ry = 0, rx = 0): void {
  kit.geo(mat, 0x6f8fa6, new THREE.PlaneGeometry(w, h), new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')).setPosition(x, y, z), false);
}

/** The big sorting hall: ribbed steel walls, saw-tooth roof with north lights, roller doors, a painted mark. */
function hall(kit: Kit, windows: THREE.Material): void {
  const h = SCENERY.landmarks.hall;
  kit.at(h.x, 0, h.z, 0, () => {
    const hw = h.w / 2, front = h.d / 2;
    kit.box('concrete', 0xd8d4ca, 0, 0.5, 0, h.w + 0.3, 1, h.d + 0.3);
    kit.box('corrugated', h.wall, 0, 1 + (h.eave - 1) / 2, 0, h.w, h.eave - 1, h.d);
    // Colored band under the eaves, trim along the top.
    kit.box('corrugated', h.band, 0, h.eave - 1.3, 0, h.w + 0.1, 1.9, h.d + 0.1);
    kit.box('paint', h.trim, 0, h.eave - 2.32, 0, h.w + 0.2, 0.16, h.d + 0.2);
    // Saw teeth: the vertical side is glazed, the slope catches the light.
    const tw = h.w / h.teeth;
    for (let i = 0; i < h.teeth; i++) {
      const x0 = -hw + i * tw;
      kit.prism('corrugated', h.wall, [[0, 0], [tw, 0], [0, h.toothRise]], x0, h.eave, 0, h.d);
      const len = Math.hypot(tw, h.toothRise), a = Math.atan2(h.toothRise, tw);
      kit.box('corrugated', h.roof, x0 + tw / 2 + 0.05, h.eave + h.toothRise / 2 + 0.08, 0, len + 0.35, 0.14, h.d + 0.7, 0, 0, -a);
      kit.box('paint', h.trim, x0, h.eave + h.toothRise / 2, front + 0.06, 0.2, h.toothRise, 0.14);
      pane(kit, windows, x0 - 0.06, h.eave + h.toothRise * 0.52, 0, h.d - 1.5, h.toothRise * 0.62, -Math.PI / 2);
      // Vents.
      kit.cyl('paint', STEEL, x0 + tw * 0.6, h.eave + h.toothRise * 0.62, -2, 0.45, 0.45, 1.1, 10);
      kit.cyl('paint', STEEL, x0 + tw * 0.6, h.eave + h.toothRise * 0.62 + 0.65, -2, 0.7, 0.2, 0.3, 10);
    }
    // Roller doors with their number, lamps above, bollards.
    h.doors.forEach((x, i) => {
      kit.box('corrugated', h.trim, x, 2.5, front + 0.05, 5, 5, 0.12, 0, 0, 0);
      for (const s of [-1, 1]) kit.box('paint', DARK, x + s * 2.6, 2.6, front + 0.12, 0.25, 5.3, 0.3);
      kit.box('paint', DARK, x, 5.2, front + 0.16, 5.5, 0.35, 0.4);
      kit.panel(doorNumber(i + 1), x + 3.9, 3.6, front + 0.1, 1.5, 1.5);
    });
    // Ribbon of windows on the free part of the front wall.
    for (let k = 0; k < 4; k++) pane(kit, windows, 13.2 + (k - 1.5) * 1.9, 3.6, front + 0.08, 1.6, 1.3);
    kit.box('paint', DARK, 13.2, 3.6, front + 0.03, 7.8, 1.55, 0.06);
    // Name and mark on the band.
    const sign = paintedMaterial(1024, 128, (ctx) => {
      ctx.fillStyle = `#${h.band.toString(16)}`;
      ctx.fillRect(0, 0, 1024, 128);
      drawRecycleMark(ctx, 80, 64, 50, '#f4efe2');
      ctx.fillStyle = '#f4efe2';
      ctx.font = '800 78px Bahnschrift, "Arial Narrow", system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(fr.site.hall, 165, 68, 840);
    });
    kit.panel(sign, 0.4, h.eave - 1.3, front + 0.12, 13.6, 1.7);
    // Gutters and downpipes.
    for (const s of [-1, 1]) kit.cyl('paint', 0xdedbd2, s * (hw - 0.3), h.eave / 2, front + 0.15, 0.09, 0.09, h.eave, 6);
    // Lean-to on the east side with a dust filter.
    kit.box('corrugated', 0xc9ced0, hw + 2, 1.8, -2, 4, 3.6, 8);
    kit.box('corrugated', h.roof, hw + 2, 3.75, -2, 4.6, 0.15, 8.6, 0, 0, -0.08);
  });
  // Belt conveyor from the hall up to the scrap heap (west end).
  const a: [number, number, number] = [h.x - h.w / 2, 3.2, h.z + 3], b: [number, number, number] = [-26.5, 7.6, h.z + 3];
  kit.bar('paint', 0x2f7f86, a, b, 1.1, 0.5);
  kit.bar('rubber', 0xffffff, [a[0], a[1] + 0.4, a[2]], [b[0], b[1] + 0.4, b[2]], 0.12, 0.9);
  for (const t of [0.35, 0.75]) for (const s of [-0.6, 0.6]) {
    const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
    kit.bar('paint', STEEL, [x, 0, a[2] + s * 1.6], [x, y, a[2] + s * 0.7], 0.16);
  }
}

const numbers = new Map<number, THREE.Material>();
function doorNumber(n: number): THREE.Material {
  let m = numbers.get(n);
  if (!m) {
    m = paintedMaterial(128, 128, (ctx) => {
      ctx.fillStyle = '#f0e8d8';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#2b3a40';
      ctx.font = '800 118px Bahnschrift, "Arial Narrow", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(n), 64, 70);
    });
    numbers.set(n, m);
  }
  return m;
}

function silo(kit: Kit, x: number, z: number, r: number, h: number): void {
  kit.at(x, 0, z, 0, () => {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      kit.box('paint', STEEL, Math.cos(a) * r * 0.86, 1.2, Math.sin(a) * r * 0.86, 0.22, 2.4, 0.22);
    }
    kit.cyl('paint', 0xb9bfc2, 0, 1.75, 0, 0.5, r, 1.5, 18);
    kit.cyl('corrugated', 0xe6e8e6, 0, 2.4 + h / 2, 0, r, r, h, 20);
    for (const y of [2.6, 2.4 + h * 0.5, 2.3 + h]) kit.cyl('paint', 0x2f7f86, 0, y, 0, r + 0.05, r + 0.05, 0.22, 20);
    kit.cyl('paint', 0xcfd4d6, 0, 2.4 + h + 0.6, 0, r + 0.15, 0.4, 1.2, 20);
    kit.cyl('paint', STEEL, 0, 2.4 + h + 1.4, 0, 0.3, 0.3, 0.5, 10);
    // Ladder with its cage, on the yard side.
    for (const s of [-0.25, 0.25]) kit.box('paint', 0xf0a52e, s, 2.4 + h / 2, r + 0.22, 0.06, h + 1, 0.06);
    for (let y = 2.4; y < 2.4 + h; y += 0.55) kit.box('paint', 0xf0a52e, 0, y, r + 0.22, 0.5, 0.05, 0.05);
  });
}

function waterTower(kit: Kit): void {
  const t = SCENERY.landmarks.waterTower;
  kit.at(t.x, 0, t.z, 0, () => {
    const top = t.h - 5;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) kit.bar('paint', STEEL, [sx * t.r * 0.95, 0, sz * t.r * 0.95], [sx * t.r * 0.6, top, sz * t.r * 0.6], 0.28);
    for (const f of [0.3, 0.62, 0.94]) {
      const k = t.r * (0.95 - 0.35 * f), k2 = t.r * (0.95 - 0.35 * (f - 0.3)), y = top * f, y2 = top * (f - 0.3);
      for (const s of [-1, 1]) {
        kit.bar('paint', STEEL, [-k, y, s * k], [k, y, s * k], 0.13);
        kit.bar('paint', STEEL, [s * k, y, -k], [s * k, y, k], 0.13);
        kit.bar('paint', STEEL, [-k2, y2, s * k2], [k, y, s * k], 0.07);
        kit.bar('paint', STEEL, [k2, y2, s * k2], [-k, y, s * k], 0.07);
        kit.bar('paint', STEEL, [s * k2, y2, -k2], [s * k, y, k], 0.07);
      }
    }
    kit.cyl('paint', STEEL, 0, top / 2, 0, 0.3, 0.3, top, 10);
    kit.cyl('paint', STEEL, 0, top, 0, t.r + 0.6, t.r + 0.6, 0.15, 24);
    kit.cyl('paint', t.color, 0, top - 0.5, 0, t.r * 0.35, t.r, 1.1, 24);
    kit.cyl('paint', t.color, 0, top + 1.9, 0, t.r, t.r, 3.7, 24);
    kit.cyl('paint', t.stripe, 0, top + 0.6, 0, t.r + 0.03, t.r + 0.03, 0.7, 24);
    kit.cyl('paint', t.stripe, 0, top + 4.45, 0, t.r + 0.25, 0.3, 1.5, 24);
    kit.cyl('paint', DARK, 0, top + 5.4, 0, 0.12, 0.12, 0.6, 6);
    // Railing.
    kit.geo('paint', 0xf0a52e, new THREE.TorusGeometry(t.r + 0.55, 0.05, 5, 28).rotateX(Math.PI / 2), new THREE.Matrix4().setPosition(0, top + 1.05, 0));
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      kit.box('paint', 0xf0a52e, Math.cos(a) * (t.r + 0.55), top + 0.55, Math.sin(a) * (t.r + 0.55), 0.05, 1, 0.05);
    }
  });
}

/** Scrap heaps under a gantry crane whose grab hangs above. */
function scrapYard(kit: Kit): void {
  const l = SCENERY.landmarks, rnd = seeded(SCENERY.seed + 60);
  const colors = [0xa8653a, 0x8f5a3c, 0x9aa1a6, 0x7d858b, 0xc07a42, 0x4f7f9a, 0xb5473a, 0xd9a22b, 0x5f8f6a, 0xdad6cc];
  l.heaps.forEach((h, i) => {
    kit.mound('dirt', 0x8f8a84, h.x, h.z, h.r, h.h * 0.9, 0.12, i * 3 + 1);
    // Sheets, beams, pipes and wheels sticking out.
    const n = Math.round(h.r * 24);
    for (let k = 0; k < n; k++) {
      const a = rnd() * 6.28, d = Math.sqrt(rnd()) * 0.92;
      const y = h.h * 0.9 * Math.pow(Math.sqrt(1 - d * d), 1.35);
      const x = h.x + Math.cos(a) * d * h.r, z = h.z + Math.sin(a) * d * h.r;
      const c = pick(rnd, colors), r = rnd();
      if (r < 0.4) kit.box('paint', c, x, y, z, 0.5 + rnd() * 1.3, 0.08 + rnd() * 0.12, 0.4 + rnd() * 0.9, rnd() * 6, (rnd() - 0.5) * 1.6, (rnd() - 0.5) * 1.6);
      else if (r < 0.65) kit.box('paint', c, x, y + 0.1, z, 0.16, 1.2 + rnd() * 1.8, 0.16, rnd() * 6, (rnd() - 0.5) * 2.4, (rnd() - 0.5) * 2);
      else if (r < 0.85) kit.cyl('paint', c, x, y, z, 0.28, 0.28, 0.4 + rnd() * 0.8, 9, rnd() * 3, 0, rnd() * 3);
      else kit.box('corrugated', c, x, y + 0.1, z, 0.8 + rnd() * 0.5, 0.6 + rnd() * 0.5, 0.7, rnd() * 6, (rnd() - 0.5) * 0.9, 0);
    }
  });
  const g = l.gantry;
  kit.at(g.x, 0, g.z, 0, () => {
    const hs = g.span / 2, hd = g.depth / 2;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) kit.bar('paint', g.color, [sx * hs, 0, sz * hd], [sx * hs, g.h, sz * 1.1], 0.5);
      kit.bar('paint', g.color, [sx * hs, 0.5, -hd], [sx * hs, 0.5, hd], 0.5);
      kit.bar('paint', g.color, [sx * hs, g.h * 0.55, -hd * 0.6], [sx * hs, g.h * 0.55, hd * 0.6], 0.3);
    }
    for (const z of [-0.9, 0.9]) {
      kit.box('paint', g.color, 0, g.h + 0.5, z, g.span + 5, 0.9, 0.35);
      for (let x = -hs; x < hs; x += 2) kit.box('paint', 0xc98418, x, g.h + 0.5, z * 1.22, 0.12, 0.85, 0.05);
    }
    // Trolley, cab, cables and the open grab.
    const tx = 2.5;
    kit.box('paint', DARK, tx, g.h + 1.2, 0, 2.4, 0.6, 2.4);
    kit.box('paint', 0xe8e4d8, tx + 2.6, g.h - 0.7, 0, 1.6, 1.8, 1.7);
    kit.box('paint', 0x4c6a7c, tx + 2.6, g.h - 0.5, 0.05, 1.65, 0.9, 1.72);
    for (const s of [-0.5, 0.5]) kit.box('paint', DARK, tx + s, g.h - 1.6, 0, 0.05, 4, 0.05);
    grab(kit, tx, g.h - 3.6, 0, 1.5);
  });
}

/** Orange-peel grab, hanging from (x, y, z). */
function grab(kit: Kit, x: number, y: number, z: number, s: number): void {
  kit.cyl('paint', DARK, x, y, z, 0.35 * s, 0.25 * s, 0.7 * s, 10);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a);
    kit.bar('paint', 0x5b6067, [x + c * 0.25 * s, y - 0.2 * s, z + d * 0.25 * s], [x + c * 0.95 * s, y - 0.75 * s, z + d * 0.95 * s], 0.2 * s, 0.3 * s);
    kit.bar('paint', 0x5b6067, [x + c * 0.95 * s, y - 0.7 * s, z + d * 0.95 * s], [x + c * 0.5 * s, y - 1.55 * s, z + d * 0.5 * s], 0.14 * s, 0.26 * s);
  }
}

/** Material handler with a grab, parked by its heap, boom up. */
function excavator(kit: Kit): void {
  const e = SCENERY.landmarks.excavator;
  kit.at(e.x, 0, e.z, e.rot, () => {
    for (const s of [-1, 1]) {
      kit.box('rubber', 0xffffff, s * 1.25, 0.55, 0, 0.7, 1.1, 4.2);
      for (const z of [-2.1, 2.1]) kit.cyl('rubber', 0xffffff, s * 1.25, 0.55, z, 0.55, 0.55, 0.7, 12, 0, 0, Math.PI / 2);
    }
    kit.box('paint', DARK, 0, 1.2, 0, 2.2, 0.5, 2.6);
    kit.box('paint', e.color, 0.2, 2.35, -1, 2.7, 1.7, 3.4);
    kit.box('paint', 0x5b6067, 0.2, 2.1, -2.9, 2.6, 1.4, 0.7);
    kit.box('paint', DARK, 0.7, 3.35, -1.6, 0.25, 0.9, 0.25);
    kit.box('paint', e.color, -0.85, 3.3, 1.3, 1.2, 2.2, 1.6);
    kit.box('paint', 0x4c6a7c, -0.85, 3.55, 1.34, 1.23, 1.2, 1.63);
    // Boom, stick, rams.
    kit.bar('paint', e.color, [0.5, 2.6, 0.9], [0.5, 7.6, 3.6], 0.42, 0.62);
    kit.bar('paint', e.color, [0.5, 7.7, 3.4], [0.5, 6.7, 7.6], 0.34, 0.48);
    kit.bar('paint', 0xcfd3d6, [0.5, 2.4, 1.6], [0.5, 5.2, 2.9], 0.14);
    kit.bar('paint', 0xcfd3d6, [0.5, 6.6, 3.0], [0.5, 7.2, 5.6], 0.12);
    kit.box('paint', DARK, 0.5, 6.1, 7.6, 0.1, 1, 0.1);
    grab(kit, 0.5, 5.4, 7.6, 0.95);
  });
}

/** Stacked bales of pressed material, one color per layer lot. */
function bales(kit: Kit): void {
  const b = SCENERY.landmarks.bales, rnd = seeded(SCENERY.seed + 61);
  const lots = [0xb7a488, 0x8fa7b5, 0xc4bfb2, 0xa8895f, 0x9ab08a];
  for (let r = 0; r < b.rows; r++) for (let c = 0; c < b.cols; c++) {
    const layers = b.layers - (r === b.rows - 1 ? 2 : 0) - (c === 1 && r % 3 === 0 ? 1 : 0);
    for (let l = 0; l < layers; l++) {
      const x = b.x - c * 1.7 + (rnd() - 0.5) * 0.1, z = b.z + r * 1.95 + (rnd() - 0.5) * 0.08, y = 0.58 + l * 1.15;
      kit.box('fabric', lots[(r + Math.floor(l / 2)) % lots.length], x, y, z, 1.55, 1.1, 1.85, (rnd() - 0.5) * 0.05);
      for (const dz of [-0.5, 0, 0.5]) kit.box('paint', DARK, x, y, z + dz, 1.58, 1.12, 0.03);
    }
  }
}

/** Shipping container, long side along X, standing on y0. */
function container(kit: Kit, x: number, y0: number, z: number, ry: number, color: number): void {
  const L = 6.1, W = 2.44, H = 2.6;
  const edge = new THREE.Color(color).multiplyScalar(0.72).getHex();
  kit.at(x, y0, z, ry, () => {
    kit.box('corrugated', color, 0, H / 2, 0, L - 0.1, H - 0.2, W - 0.1);
    for (const y of [0.08, H - 0.08]) for (const s of [-1, 1]) kit.box('paint', edge, 0, y, s * (W / 2 - 0.07), L, 0.16, 0.14);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) kit.box('paint', edge, sx * (L / 2 - 0.08), H / 2, sz * (W / 2 - 0.08), 0.16, H, 0.16);
      for (const y of [0.08, H - 0.08]) kit.box('paint', edge, sx * (L / 2 - 0.07), y, 0, 0.14, 0.16, W);
    }
    for (const k of [-0.5, -0.2, 0.2, 0.5]) kit.box('paint', STEEL, L / 2 + 0.02, H / 2, k * W * 0.8, 0.05, H - 0.4, 0.05);
  });
}

function house(kit: Kit, x: number, z: number, w: number, d: number, h: number, ry: number, wall: number, roof: number): void {
  kit.at(x, terrainHeight(x, z) - 0.4, z, ry, () => {
    kit.box('grain', wall, 0, h / 2, 0, w, h, d);
    const r = w * 0.42;
    kit.prism('grain', roof, [[-w / 2 - 0.4, 0], [w / 2 + 0.4, 0], [0, r]], 0, h, 0, d + 0.8);
    kit.box('grain', 0xb08a72, w * 0.22, h + r * 0.8, d * 0.2, 0.7, 1.7, 0.7);
  });
}

function farm(kit: Kit): void {
  const f = SCENERY.landmarks.farm;
  house(kit, f.x, f.z, 9, 14, 4.6, 0.5, 0xefe4cc, 0xb8623e);
  house(kit, f.x + 19, f.z + 6, 12, 22, 5.5, 0.35, 0xa3513c, 0x7c8388);
  kit.cyl('corrugated', 0xd8dcda, f.x + 31, 5, f.z + 2, 2.6, 2.6, 10, 16);
  kit.cyl('paint', 0xc9ced0, f.x + 31, 10.8, f.z + 2, 2.7, 0.2, 1.6, 16);
}

function town(kit: Kit, windows: THREE.Material): void {
  const t = SCENERY.landmarks.town, rnd = seeded(SCENERY.seed + 62);
  const walls = [0xf0e4cc, 0xe8d2b0, 0xdcc8b4, 0xf4ede0, 0xd8b898], roofs = [0xb85f3c, 0xa8543a, 0xc87048, 0x8a5a4a, 0x7a7f86];
  for (let i = 0; i < t.houses; i++) {
    const a = rnd() * 6.28, d = Math.sqrt(rnd()) * t.spread;
    const x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d * 1.3;
    if (Math.abs(z - WORLD.road.outside.z) < 12) continue;
    const h = 5 + rnd() * 5 * (1 - d / t.spread), ry = Math.round(rnd() * 4) * 0.785 + 0.2, w = 8 + rnd() * 4;
    house(kit, x, z, w, 9 + rnd() * 7, h, ry, pick(rnd, walls), pick(rnd, roofs));
    kit.at(x, terrainHeight(x, z), z, -Math.PI / 2, () => pane(kit, windows, 0, h * 0.5, w * 0.62, 1.4, 1.6));
  }
  // Church with its spire: the town's landmark.
  const y = terrainHeight(t.x, t.z + 22);
  kit.at(t.x - 18, y, t.z + 22, 0.4, () => {
    kit.box('grain', 0xe6d8bc, 0, 5, 0, 9, 10, 20);
    kit.prism('grain', 0x7c6a64, [[-5, 0], [5, 0], [0, 6]], 0, 10, 0, 21);
    kit.box('grain', 0xe6d8bc, 0, 10, 12, 6, 20, 6);
    kit.cyl('grain', 0x59707c, 0, 27, 12, 4.4, 0.1, 14, 4, 0, Math.PI / 4);
  });
}

/** Far shapes that tell the directions apart: flats and a tower crane to the east, a radio mast to the north-west, a ruined castle to the south. */
function skyline(kit: Kit, windows: THREE.Material): void {
  const L = SCENERY.landmarks;
  L.flats.forEach(([x, z, floors], i) => {
    const h = floors * 3.1, y = terrainHeight(x, z) - 1;
    kit.at(x, y, z, -Math.PI / 2 + 0.25 * (i - 1), () => {
      kit.box('grain', [0xf0e4d0, 0xe0b89a, 0xdfe4e2][i % 3], 0, h / 2, 0, 20, h, 11);
      kit.box('grain', 0x7d8b92, 0, h + 0.4, 0, 20.6, 0.9, 11.6);
      kit.box('grain', 0xb8a898, 4, h + 2, 0, 5, 3, 5);
      for (let f = 0; f < floors; f++) {
        kit.box('grain', [0xd2703f, 0x2f8f8a, 0x4d82a8][i % 3], 0, f * 3.1 + 1.1, 5.9, 18, 0.9, 0.9);
        pane(kit, windows, 0, f * 3.1 + 2.3, 5.55, 17, 1.3);
      }
    });
  });
  const c = L.crane, Y = 0xeda42a;
  kit.at(c.x, terrainHeight(c.x, c.z) - 1, c.z, 0.7, () => {
    for (const a of [-1, 1]) for (const b of [-1, 1]) kit.box('paint', Y, a, c.h / 2, b, 0.4, c.h, 0.4);
    for (let i = 0; i < 14; i++) {
      const y0 = (i * c.h) / 14, y1 = ((i + 1) * c.h) / 14, s = i % 2 ? 1 : -1;
      kit.bar('paint', Y, [-s, y0, 1], [s, y1, 1], 0.25);
      kit.bar('paint', Y, [1, y0, -s], [1, y1, s], 0.25);
    }
    kit.box('paint', Y, 13, c.h + 1, 0, 38, 0.5, 1.2);
    kit.box('paint', Y, 13, c.h + 2.6, 0, 36, 0.35, 0.35);
    for (let i = 0; i < 12; i++) kit.bar('paint', Y, [-5 + i * 3, c.h + 1, 0], [-3.5 + i * 3, c.h + 2.6, 0], 0.22);
    kit.box('concrete', 0x9a9a94, -9, c.h - 0.5, 0, 4, 3.4, 2.4);
    kit.box('paint', 0xf2efe6, 1.8, c.h - 1.2, 1.4, 2.2, 2.6, 2);
    kit.bar('paint', Y, [0, c.h + 8, 0], [30, c.h + 2.6, 0], 0.18);
    kit.bar('paint', Y, [0, c.h + 8, 0], [-10, c.h + 1.2, 0], 0.18);
    kit.box('paint', Y, 0, c.h + 4.5, 0, 0.8, 7, 0.8);
    kit.box('paint', DARK, 22, c.h - 6, 0, 0.12, 13, 0.12);
    // The building it works on.
    kit.at(16, 0, 14, 0, () => { for (let f = 0; f < 6; f++) { kit.box('concrete', 0xd8d2c6, 0, f * 3.2 + 3, 0, 20, 0.4, 12); for (let k = 0; k < 5; k++) for (const s of [-1, 1]) kit.box('concrete', 0xc4beb2, -9 + k * 4.5, f * 3.2 + 1.5, s * 5.4, 0.5, 3, 0.5); } });
  });
  const m = L.mast;
  kit.at(m.x, terrainHeight(m.x, m.z) - 1, m.z, 0.4, () => {
    const n = 7, r = (k: number) => 5 * Math.pow(1 - k, 1.6) + 0.7;
    for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n, col = i % 2 ? 0xf4f0e6 : 0xd0483a;
      for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        kit.bar('paint', col, [u * r(a), a * m.h, w * r(a)], [u * r(b), b * m.h, w * r(b)], 0.7);
        kit.bar('paint', col, [u * r(a), a * m.h, w * r(a)], [-w * r(b), b * m.h, u * r(b)], 0.4);
      }
    }
    for (const y of [0.72, 0.86]) for (const s of [0, 1.6, 3.4]) kit.cyl('paint', 0xf4f0e6, Math.cos(s) * 2, m.h * y, Math.sin(s) * 2, 1.7, 1.7, 0.8, 12, Math.PI / 2, -s);
    kit.box('paint', 0xd0483a, 0, m.h + 5, 0, 0.35, 10, 0.35);
  });
  const k = L.castle;
  kit.at(k.x, terrainHeight(k.x, k.z) - 3, k.z, 0.3, () => {
    const S = 0xc8b898;
    for (const [x, z, h] of [[-16, -9, 19], [15, -10, 13], [14, 11, 22], [-15, 11, 11]]) {
      kit.cyl('grain', S, x, h / 2, z, 4.4, 4, h, 12);
      for (let i = 0; i < 8; i++) kit.box('grain', S, x + Math.cos(i * 0.785) * 3.8, h + 0.7, z + Math.sin(i * 0.785) * 3.8, 1.5, 1.6, 1.5, -i * 0.785);
    }
    for (const [x, z, w, d, h] of [[0, -10, 26, 2.4, 9], [0, 11, 26, 2.4, 11], [-15.5, 1, 2.4, 16, 8], [14.5, 1, 2.4, 16, 10]]) kit.box('grain', 0xbcab8a, x, h / 2, z, w, h, d);
    kit.box('grain', S, -2, 13, 2, 10, 26, 10);
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { kit.box('grain', S, -5.8 + i * 2.5, 27, 2 + s * 4.4, 1.4, 1.8, 1.2); }
  });
}

function factory(kit: Kit, windows: THREE.Material): THREE.Vector3[] {
  const f = SCENERY.landmarks.factory, y = terrainHeight(f.x, f.z) - 1.5;
  const tops: THREE.Vector3[] = [];
  kit.at(f.x, y, f.z, 0.15, () => {
    kit.box('grain', 0xb9a99a, 0, 9, 0, 60, 18, 26);
    kit.box('grain', 0x9aa4aa, -38, 6, 4, 24, 12, 20);
    kit.box('grain', 0xc9bfae, 34, 13, -2, 16, 26, 18);
    for (let i = 0; i < 9; i++) pane(kit, windows, -26 + i * 6, 10, 13.2, 3.6, 4);
    for (const [x, h] of [[-14, 48], [2, 56]] as const) {
      kit.cyl('grain', 0xc98a6c, x, h / 2, -8, 2.6, 1.7, h, 14);
      kit.cyl('grain', 0xf0e8dc, x, h - 5, -8, 1.95, 1.8, 3, 14);
      const a = new THREE.Vector3(x, h, -8).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.15);
      tops.push(a.add(new THREE.Vector3(f.x, y, f.z)));
    }
  });
  return tops;
}

function pylons(kit: Kit): void {
  const p = SCENERY.landmarks.pylons, c = 0x8f979d;
  const pts: THREE.Vector3[] = [];
  const ry = Math.atan2(p.to.x - p.from.x, p.to.z - p.from.z);
  for (let i = 0; i < p.count; i++) {
    const t = i / (p.count - 1), x = p.from.x + (p.to.x - p.from.x) * t, z = p.from.z + (p.to.z - p.from.z) * t;
    const y = terrainHeight(x, z) - 0.3, h = p.h;
    pts.push(new THREE.Vector3(x, y, z));
    kit.at(x, y, z, ry, () => {
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) kit.bar('grain', c, [sx * 2.6, 0, sz * 2.6], [sx * 0.5, h, sz * 0.5], 0.3);
      for (const [y0, w] of [[h * 0.66, 7], [h * 0.8, 5.4], [h * 0.94, 4]]) {
        kit.bar('grain', c, [-w, y0, 0], [w, y0, 0], 0.32);
        for (const s of [-1, 1]) kit.bar('grain', c, [s * w, y0, 0], [s * 0.6, y0 + 2, 0], 0.2);
      }
      for (const f of [0.2, 0.42]) for (const s of [-1, 1]) kit.bar('grain', c, [-2.6 + 2.1 * f, h * f, s * (2.6 - 2.1 * f)], [2.6 - 2.1 * (f + 0.2), h * (f + 0.2), s * (2.6 - 2.1 * (f + 0.2))], 0.18);
    });
  }
  // Sagging cables.
  const across = new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry));
  for (let i = 0; i < pts.length - 1; i++) for (const [w, h] of [[-7, 0.66], [7, 0.66], [-4, 0.94], [4, 0.94]]) {
    let prev: THREE.Vector3 | null = null;
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      const q = pts[i].clone().lerp(pts[i + 1], t).addScaledVector(across, w);
      q.y += p.h * h - 7 * 4 * t * (1 - t) - 0.6;
      if (prev) kit.bar('grain', 0x5b6268, prev.toArray(), q.toArray(), 0.1);
      prev = q;
    }
  }
}

/** Towers are merged with the rest; each rotor is one mesh that turns. */
function turbines(kit: Kit, root: THREE.Object3D): THREE.Object3D[] {
  const rotorKit = new Kit(false);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.3, dir = [Math.sin(a), Math.cos(a)];
    rotorKit.bar('grain', 0xf4f4f0, [0, 0, 0], [dir[0] * 7, dir[1] * 7, 0], 1.5, 0.4);
    rotorKit.bar('grain', 0xf4f4f0, [dir[0] * 6.8, dir[1] * 6.8, 0], [dir[0] * 21, dir[1] * 21, 0], 0.85, 0.25);
  }
  rotorKit.cyl('grain', 0xe4e6e4, 0, 0, 0.3, 1.1, 0.7, 1.6, 10, Math.PI / 2);
  const holder = new THREE.Group();
  const [mesh] = rotorKit.build(holder, false);
  return SCENERY.landmarks.turbines.map((t, i) => {
    const y = terrainHeight(t.x, t.z) - 1, h = 44 * t.s;
    // They face the site.
    const ry = Math.atan2(-t.x, -t.z) + (i % 2 ? 0.35 : -0.25);
    kit.at(t.x, y, t.z, ry, () => {
      kit.cyl('grain', 0xf4f4f0, 0, h / 2, 0, 1.9 * t.s, 1.1 * t.s, h, 12);
      kit.box('grain', 0xe9ebe8, 0, h + 0.6, -0.6, 2.2, 2.2, 6);
    });
    const g = new THREE.Group();
    g.position.set(t.x, y + h + 0.6, t.z);
    g.rotation.y = ry;
    const r = mesh.clone();
    r.matrixAutoUpdate = true;
    r.position.z = 3.2;
    r.scale.setScalar(t.s);
    r.rotation.z = i * 1.3;
    g.add(r);
    root.add(g);
    return r;
  });
}
