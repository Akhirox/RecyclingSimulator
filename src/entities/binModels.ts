import * as THREE from 'three';
import { MATERIALS, type MaterialId } from '../data/materials';
import { WORLD } from '../data/world';
import { BIN_FINISH } from '../data/decor';
import { contrastText } from '../render/materials';
import { Sculpt, sculptMaterial, shade, tint, type Ink } from '../render/sculpt';
import { extrude, rng, rod, sheet, torus, tube } from '../render/geometry';
import { fr } from '../i18n/fr';
import { itemGeometry } from './itemModels';
import type { ItemId } from '../data/items';

/** Looks of the sorting bins (GDD § 10): the skip itself, its label, and the heap that grows inside. */

/** A sorting skip in its pit, painted in its material's color. Origin: center of the bin on the ground. */
export function binSculpt(material: MaterialId, kerbH: number, finish = BIN_FINISH.used): Sculpt {
  const b = WORLD.bins;
  const s = new Sculpt();
  const t = b.wallThickness, L = b.length, W = b.width, top = b.rimHeight, bottom = top - b.height;
  const color = MATERIALS[material].color;
  const paint = tint('white', color, finish);
  const rib = shade(paint, 0.84), inner = tint('white', new THREE.Color(color).multiplyScalar(0.6).getHex(), { rough: 0.8, metal: 0.1, wear: finish.wear });
  const h = b.height, y = (top + bottom) / 2;
  s.box(inner, L - 0.04, t, W - 0.04, [0, bottom + t / 2, 0]);
  s.sides((k) => {
    // Double skin: paint outside, scratched metal inside.
    s.box(paint, L, h, t / 2, [0, y, k * (W / 2 - t / 4)], [0, 0, 0], 0.01);
    s.box(inner, L - t, h - 0.02, t / 2, [0, y, k * (W / 2 - t * 0.75)], [0, 0, 0], 0.005);
    s.box(paint, t / 2, h, W, [k * (L / 2 - t / 4), y, 0], [0, 0, 0], 0.01);
    s.box(inner, t / 2, h - 0.02, W - t, [k * (L / 2 - t * 0.75), y, 0], [0, 0, 0], 0.005);
    // Rounded top rail, worn on top.
    s.box(paint, L + 0.1, 0.09, t + 0.1, [0, top + 0.035, k * (W / 2 - t / 2)], [0, 0, 0], 0.028);
    s.box(paint, t + 0.1, 0.09, W + 0.1, [k * (L / 2 - t / 2), top + 0.034, 0], [0, 0, 0], 0.028);
    // Pressed ribs, leaving room for the label; corner posts.
    const n = 8;
    for (let i = 0; i <= n; i++) {
      const x = -L / 2 + 0.07 + (i * (L - 0.14)) / n;
      if (Math.abs(x) < b.label.width / 2 + 0.06) continue;
      s.add(extrude([[-0.065, 0], [0.065, 0], [0.038, 0.06], [-0.038, 0.06]], top - kerbH - 0.02, 0.004), rib, [x, kerbH + (top - kerbH) / 2, k * W / 2], [k > 0 ? 90 : -90, 0, 0], [1, 1, 1]);
    }
    s.box(rib, L - 0.1, 0.07, 0.06, [0, kerbH + 0.05, k * (W / 2 + 0.03)], [0, 0, 0], 0.012);
    // Lifting pins with their collars and a yellow safety tip.
    for (const x of [-L / 2 + 0.33, L / 2 - 0.33]) {
      s.rod('steelDark', 0.085, 0.03, [x, top - 0.18, k * (W / 2 + 0.07)], [90, 0, 0], 12);
      s.rod('steelLight', 0.045, 0.15, [x, top - 0.18, k * (W / 2 + 0.12)], [90, 0, 0], 10);
      s.rod(tint('white', 0xf2b632), 0.052, 0.03, [x, top - 0.18, k * (W / 2 + 0.2)], [90, 0, 0], 10);
    }
    // Hazard blocks at the corners of the rail.
    for (const x of [-1, 1]) for (let i = 0; i < 3; i++) s.box(i % 2 ? 'black' : tint('white', 0xf2b632), 0.1, 0.012, t + 0.06, [x * (L / 2 - 0.06 - i * 0.1), top + 0.079, k * (W / 2 - t / 2)], [0, 0, 0], 0.003);
  });
  // Back end (+X): hook frame of the skip lorry. The scale's screen hangs on the other end.
  s.add(tube([[L / 2 + 0.03, kerbH + 0.12, -0.32], [L / 2 + 0.09, top - 0.12, -0.24], [L / 2 + 0.09, top - 0.12, 0.24], [L / 2 + 0.03, kerbH + 0.12, 0.32]], 0.03, 7), 'steelDark');
  s.sides((k) => s.box(rib, 0.05, top - kerbH - 0.03, 0.12, [L / 2 + 0.02, kerbH + (top - kerbH) / 2, k * 0.85], [0, 0, 0], 0.012));
  // Bezel around the screen.
  s.box('iron', 0.03, 0.78, 1.5, [-L / 2 - 0.0, top - 0.37, 0], [0, 0, 0], 0.012);
  // Concrete kerb around the pit, with a drain slot and bolted corner plates.
  const k = b.kerb, conc: Ink = tint('cream', 0xc9c3b6, { wear: -0.8, rough: 0.95 });
  s.sides((e) => {
    s.box(conc, L + 2 * k, kerbH + 0.02, k, [0, kerbH / 2 - 0.01, e * (W / 2 + k / 2)], [0, 0, 0], 0.012);
    s.box(conc, k, kerbH + 0.02, W, [e * (L / 2 + k / 2), kerbH / 2 - 0.01, 0], [0, 0, 0], 0.012);
    for (const x of [-1, 1]) {
      s.box('steelDark', 0.26, 0.012, k - 0.05, [x * (L / 2 + k - 0.16), kerbH + 0.004, e * (W / 2 + k / 2)], [0, 0, 0], 0.003);
      for (const dx of [-0.08, 0.08]) s.rod('steelLight', 0.016, 0.014, [x * (L / 2 + k - 0.16) + dx, kerbH + 0.014, e * (W / 2 + k / 2)], [0, 0, 0], 6);
    }
  });
  return s;
}

const labels = new Map<MaterialId, THREE.Material>();

/** The plate on a bin's side: a pictogram of what goes in, the material's name, stripes of its color. */
export function binLabelMaterial(material: MaterialId): THREE.Material {
  const known = labels.get(material);
  if (known) return known;
  const lb = WORLD.bins.label;
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = Math.round((1024 * lb.height) / lb.width);
  const g = c.getContext('2d')!;
  const color = MATERIALS[material].color, hex = `#${color.toString(16).padStart(6, '0')}`;
  const H = c.height, dark = '#23262b';
  g.fillStyle = '#f6f2e6';
  g.fillRect(0, 0, 1024, H);
  // Pictogram on a disc of the material's color.
  g.fillStyle = dark;
  g.fillRect(0, 0, H * 1.15, H);
  g.fillStyle = hex;
  g.beginPath();
  g.arc(H * 0.575, H / 2, H * 0.42, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.translate(H * 0.575, H / 2);
  g.scale(H / 200, H / 200);
  g.fillStyle = g.strokeStyle = contrastText(color) === '#ffffff' ? '#ffffff' : dark;
  pictogram(g, material);
  g.restore();
  // Slanted stripes at the far end, then the name.
  for (let i = 0; i < 3; i++) {
    g.fillStyle = i % 2 ? dark : hex;
    const x = 1024 - 150 + i * 52;
    g.beginPath();
    g.moveTo(x + 40, 0); g.lineTo(x + 92, 0); g.lineTo(x + 52, H); g.lineTo(x, H);
    g.fill();
  }
  g.fillStyle = dark;
  g.font = `900 ${Math.round(H * 0.62)}px Bahnschrift, "Arial Narrow", system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(fr.binNames[material], (H * 1.15 + 1024 - 140) / 2, H / 2 + H * 0.04, 1024 - 140 - H * 1.15 - 40);
  g.strokeStyle = dark;
  g.lineWidth = 12;
  g.strokeRect(6, 6, 1012, H - 12);
  // Scratches and dust.
  const r = rng(material.length);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(${r() < 0.5 ? '120,95,70' : '255,250,235'},${r() * 0.22})`;
    g.fillRect(r() * 1024, r() * H, 4 + r() * 60, 1 + r() * 3);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0 });
  labels.set(material, m);
  return m;
}

/** Drawn in a 200 px box centered on the origin. */
function pictogram(g: CanvasRenderingContext2D, material: MaterialId): void {
  g.lineCap = 'round';
  switch (material) {
    case 'steel': // An I-beam, seen from its end.
      g.fillRect(-46, -52, 92, 24);
      g.fillRect(-46, 28, 92, 24);
      g.fillRect(-13, -40, 26, 80);
      break;
    case 'aluminium': // A drinks can.
      g.beginPath();
      g.moveTo(-24, -56); g.lineTo(24, -56); g.lineTo(34, -40); g.lineTo(34, 42); g.lineTo(24, 56); g.lineTo(-24, 56); g.lineTo(-34, 42); g.lineTo(-34, -40);
      g.closePath();
      g.fill();
      g.strokeStyle = `#${MATERIALS[material].color.toString(16)}`;
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(-34, -30); g.lineTo(34, -30);
      g.moveTo(-34, 32); g.lineTo(34, 32);
      g.stroke();
      break;
    case 'copper': // A coil of wire.
      g.lineWidth = 11;
      for (const r of [50, 32]) { g.beginPath(); g.arc(0, 0, r, 0.5, Math.PI * 2); g.stroke(); }
      g.beginPath();
      g.moveTo(44, 24); g.lineTo(62, 58);
      g.stroke();
      break;
    case 'waste': // A tied bag.
      g.beginPath();
      g.arc(0, 16, 42, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.moveTo(-26, -52); g.lineTo(26, -52); g.lineTo(10, -20); g.lineTo(-10, -20);
      g.fill();
      break;
  }
}

/** What a heap of each material shows on its surface. */
const HEAP_ITEMS: Record<MaterialId, ItemId[]> = {
  steel: ['beam', 'drum', 'crumpledSheet', 'cookingPot', 'toolbox', 'bikeWheel'],
  aluminium: ['rim', 'windowProfile', 'canBag', 'gardenChair', 'bikeFrame'],
  copper: ['copperPipe', 'wireCoil', 'cableReel', 'hotWaterTank', 'electricMotor'],
  waste: ['trashBag', 'plank', 'tire', 'cardboardBox', 'bucket', 'woodenChair'],
};
const heaps = new Map<MaterialId, THREE.BufferGeometry>();

/**
 * Top of a bin's heap of one material: a bumpy bed of shreds with real items half sunk in it, for a floor of
 * `w` × `d` m. Its base is at y = 0, its surface undulates around it.
 */
export function heapGeometry(material: MaterialId, w: number, d: number): THREE.BufferGeometry {
  const known = heaps.get(material);
  if (known) return known;
  const s = new Sculpt(), r = rng(31 + material.length * 7);
  const ink: Ink = tint(material === 'waste' ? 'cream' : material === 'aluminium' ? 'alu' : material, MATERIALS[material].color, { rough: 0.6 });
  // Shreds: overlapping tilted scraps, darker underneath.
  // A mound: higher in the middle, lumpy, down to the bed at the walls.
  const lump = Array.from({ length: 24 }, () => r() * 6.28);
  const relief = (x: number, z: number) => {
    const edge = (1 - (2 * x / w) ** 4) * (1 - (2 * z / d) ** 4);
    return Math.max(0, edge) * (0.13 + 0.05 * Math.sin(x * 3.1 + lump[0]) * Math.cos(z * 3.7 + lump[1]) + 0.035 * Math.sin(x * 7.3 + lump[2]) * Math.sin(z * 6.1 + lump[3]));
  };
  s.add(sheet(18, 12, 0.02, (u, v) => [u * w, relief(u * w, v * d) - 0.02, v * d], 10), shade(ink, 0.62));
  for (let i = 0; i < 190; i++) {
    const x = (r() - 0.5) * (w - 0.4), z = (r() - 0.5) * (d - 0.35);
    const at: [number, number, number] = [x, relief(x, z) + r() * 0.03 - 0.01, z];
    const rot: [number, number, number] = [(r() - 0.5) * 60, r() * 360, (r() - 0.5) * 60];
    const c = shade(material === 'steel' && i % 5 === 0 ? 'steelLight' : ink, 0.65 + r() * 0.55);
    if (i % 4 === 0) s.add(rod(0.02 + r() * 0.02, 0.3 + r() * 0.3, 6), c, at, [80 + r() * 20, rot[1], 0]);
    else if (i % 9 === 1) s.add(torus(0.08 + r() * 0.05, 0.016, 10, 4), c, at, rot);
    else s.box(c, 0.14 + r() * 0.2, 0.012 + r() * 0.04, 0.1 + r() * 0.16, at, rot);
  }
  const list = HEAP_ITEMS[material];
  const base = s.build();
  const parts: THREE.BufferGeometry[] = [base];
  for (let i = 0; i < 7; i++) {
    const g = itemGeometry(list[i % list.length], i % 2).clone();
    const size = g.boundingBox!.getSize(new THREE.Vector3());
    // Too long for the bin: scaled down a little rather than sticking through a wall.
    const k = Math.min(1, 1.25 / Math.max(size.x, size.y, size.z));
    const reach = (Math.max(size.x, size.z) * k) / 2;
    const x = (-0.5 + (i + 0.5) / 7) * Math.max(0.1, w - 2 * reach), z = (i % 2 ? 1 : -1) * Math.max(0, d / 2 - reach - 0.12) * (0.5 + r() * 0.5);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, relief(x, z) + 0.02, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 1.1, r() * 6.3, (r() - 0.5) * 1.1)),
      new THREE.Vector3(k, k, k),
    );
    parts.push(g.applyMatrix4(m));
  }
  const g = merge(parts);
  heaps.set(material, g);
  return g;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['surf', 4]] as const) {
    out.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap((p) => Array.from(p.attributes[name].array)), size));
  }
  const idx: number[] = [];
  let base = 0;
  for (const p of parts) {
    for (const i of p.index!.array) idx.push(i + base);
    base += p.attributes.position.count;
  }
  out.setIndex(idx);
  return out;
}

/** The heap's surface mesh (shared geometry). */
export function heapMesh(material: MaterialId, w: number, d: number): THREE.Mesh {
  const m = new THREE.Mesh(heapGeometry(material, w, d), sculptMaterial());
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
