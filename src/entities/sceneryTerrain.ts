import * as THREE from 'three';
import { SCENERY } from '../data/scenery';
import { WORLD } from '../data/world';
import { terrainMaterial } from '../render/groundMaterial';
import { pick, seeded, valueNoise } from '../render/noise';
import { addForest, addTrees, type PlantSpot } from '../render/vegetation';

/** The countryside around the site: flat near the fence, then hills with fields and woods, up to the horizon. */

const T = SCENERY.terrain;
const hills = valueNoise(SCENERY.seed + 5, 32), wood = valueNoise(SCENERY.seed + 6, 32);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Just under the yard and the roads. */
const BASE_Y = -0.06;

export function terrainHeight(x: number, z: number): number {
  const d = Math.max(Math.abs(x), Math.abs(z));
  const far = smooth(clamp01((d - T.flat) / 420));
  // The public road runs in a flat valley.
  const road = smooth(clamp01((Math.abs(z - WORLD.road.outside.z) - T.roadCorridor) / 90));
  const n = hills(x / 190 + 7, z / 190 + 3) * 0.72 + hills(x / 75 + 1, z / 75 + 9) * 0.28;
  const ridge = 0.35 + 0.65 * smooth(clamp01((d - 300) / 500));
  return BASE_Y + far * road * T.hillHeight * (0.25 + 1.5 * n * n) * ridge * 1.4;
}

const isWood = (x: number, z: number) => wood(x / 62 + 5, z / 62 + 11) > 0.6;

export function buildTerrain(root: THREE.Object3D): THREE.Object3D[] {
  const H = WORLD.ground.halfSize, n = T.segments, m = T.rings;
  const pos: number[] = [], idx: number[] = [];
  // Concentric squares, from the yard's edge outwards.
  for (let j = 0; j <= m; j++) {
    const t = j / m;
    const s = H + (T.extent - H) * Math.pow(t, 2.1);
    for (let i = 0; i <= n; i++) {
      const u = (i / n) * 4, side = Math.min(3, Math.floor(u)), f = (u - side) * 2 - 1;
      const [x, z] = [[f, -1], [1, f], [-f, 1], [-1, -f]][side];
      pos.push(x * s, terrainHeight(x * s, z * s), z * s);
    }
  }
  for (let j = 0; j < m; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const ny = (geo.attributes.normal as THREE.BufferAttribute).getY(0);
  if (ny < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
    geo.setIndex(idx);
    geo.computeVertexNormals();
  }
  const mesh = new THREE.Mesh(geo, terrainMaterial(paintFields(), T.extent));
  mesh.receiveShadow = true;
  root.add(mesh);
  return [mesh];
}

/** Patchwork of fields, hedges, lanes and woods, seen from above. */
function paintFields(): THREE.CanvasTexture {
  const S = 1024, rnd = seeded(SCENERY.seed + 7);
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const px = S / (2 * T.extent);
  ctx.fillStyle = '#8fa650';
  ctx.fillRect(0, 0, S, S);
  const colors = ['#9db35a', '#86a34c', '#c9b566', '#d8c27a', '#7f9c48', '#a9bb62', '#b59a62', '#8fae55', '#cfc06c'];
  // Rows of parcels, each strip slightly tilted.
  ctx.save();
  ctx.translate(S / 2, S / 2);
  ctx.rotate(0.32);
  for (let y = -S; y < S;) {
    const h = 34 + rnd() * 46;
    for (let x = -S; x < S;) {
      const w = 40 + rnd() * 80;
      const skew = (rnd() - 0.5) * 10;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y + skew);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x, y + h);
      ctx.closePath();
      ctx.fillStyle = pick(rnd, colors);
      ctx.fill();
      ctx.save();
      ctx.clip();
      // Furrows.
      if (rnd() < 0.6) {
        ctx.strokeStyle = 'rgba(70,60,20,0.13)';
        ctx.lineWidth = 1.2;
        const along = rnd() < 0.5;
        for (let k = 0; k < 90; k += 3.5) {
          ctx.beginPath();
          if (along) { ctx.moveTo(x - 5, y + k); ctx.lineTo(x + w + 5, y + k); } else { ctx.moveTo(x + k * 1.5, y - 12); ctx.lineTo(x + k * 1.5, y + h + 5); }
          ctx.stroke();
        }
      }
      ctx.restore();
      ctx.strokeStyle = rnd() < 0.75 ? 'rgba(78,102,48,0.9)' : 'rgba(214,200,160,0.8)';
      ctx.lineWidth = 1.2 + rnd() * 1.6;
      ctx.stroke();
      x += w;
    }
    y += h;
  }
  ctx.restore();
  // Undergrowth below the woods.
  ctx.fillStyle = 'rgba(78,108,52,0.85)';
  for (let y = 0; y < S; y += 4) for (let x = 0; x < S; x += 4) if (isWood(x / px - T.extent, y / px - T.extent)) { ctx.beginPath(); ctx.arc(x, y, 4, 0, 6.3); ctx.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const inRect = (x: number, z: number, r: { x0: number; z0: number; x1: number; z1: number }) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;

/** The trees around the site (shadows) and in the countryside (returned: no need for ambient occlusion). */
export function buildTrees(near: THREE.Object3D, far: THREE.Object3D): void {
  const s = SCENERY.trees, H = WORLD.ground.halfSize, o = WORLD.road.outside;
  const rnd = seeded(SCENERY.seed);
  const blocked = (x: number, z: number, m = 2.5) =>
    (z > o.z - o.width / 2 - m && z < o.z + o.width / 2 + m)
    || (z > H - 1 && z < o.z && [WORLD.gates.entryX, WORLD.gates.exitX].some((gx) => Math.abs(x - gx) < 11))
    || s.clear.some((r) => inRect(x, z, r));

  const near4 = { broadleaf: [] as PlantSpot[], birch: [] as PlantSpot[], pine: [] as PlantSpot[], poplar: [] as PlantSpot[] };
  const taken: PlantSpot[] = [];
  let tries = 0;
  while (taken.length < s.near && tries++ < 6000) {
    // Square ring around the fence, denser close to it.
    const ring = H + 4.5 + rnd() * rnd() * 20, a = rnd() * Math.PI * 2;
    const cx = Math.cos(a), cz = Math.sin(a), k = ring / Math.max(Math.abs(cx), Math.abs(cz));
    const x = cx * k, z = cz * k;
    if (blocked(x, z) || taken.some((t) => Math.hypot(t.x - x, t.z - z) < 4.2)) continue;
    // Species by area: pines to the north-west, birches in small groups, broadleaves elsewhere.
    const zone = wood(x / 14 + 3, z / 14 + 8);
    const kind = x < 0 && z < -10 && zone > 0.42 ? 'pine' : zone > 0.62 ? 'birch' : 'broadleaf';
    const t = { x, z, y: BASE_Y, scale: 0.78 + rnd() * 0.42 };
    taken.push(t);
    near4[kind].push(t);
  }
  for (const r of s.poplars) {
    const len = Math.hypot(r.x1 - r.x0, r.z1 - r.z0);
    for (let d = 0; d <= len; d += r.step) near4.poplar.push({ x: r.x0 + ((r.x1 - r.x0) * d) / len + rnd() - 0.5, z: r.z0 + ((r.z1 - r.z0) * d) / len + rnd() - 0.5, y: BASE_Y, scale: 0.82 + rnd() * 0.3 });
  }
  (Object.keys(near4) as (keyof typeof near4)[]).forEach((k, i) => addTrees(near, k, near4[k], SCENERY.seed + 30 + i, true, k === 'broadleaf' ? 2 : 1));

  const mid = { broadleaf: [] as PlantSpot[], pine: [] as PlantSpot[] };
  tries = 0;
  while (mid.broadleaf.length + mid.pine.length < s.mid && tries++ < 6000) {
    const d = s.midFrom + rnd() * (s.midTo - s.midFrom), a = rnd() * Math.PI * 2;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (blocked(x, z, 6) || Math.max(Math.abs(x), Math.abs(z)) < H + 16) continue;
    // In groves, with open grass between them.
    const g = wood(x / 30 + 2, z / 30 + 5);
    if (g < 0.52) continue;
    mid[g > 0.68 ? 'pine' : 'broadleaf'].push({ x, z, y: terrainHeight(x, z), scale: 0.85 + rnd() * 0.5 });
  }
  addTrees(far, 'broadleaf', mid.broadleaf, SCENERY.seed + 40, false, 1);
  addTrees(far, 'pine', mid.pine, SCENERY.seed + 41, false, 1);

  const forest: PlantSpot[] = [];
  tries = 0;
  while (forest.length < s.forest && tries++ < 20000) {
    const d = s.midTo + rnd() * 420, a = rnd() * Math.PI * 2;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (blocked(x, z, 12) || !isWood(x, z)) continue;
    forest.push({ x, z, y: terrainHeight(x, z) - 0.6, scale: 0.8 + rnd() * 0.75 });
  }
  addForest(far, forest, SCENERY.seed + 42);
}
