import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ATMOSPHERE } from '../data/look';
import { pick, seeded, type Rnd } from './noise';
import { scaleUV } from './textures';

/**
 * Trees, bushes, grass and flowers. A canopy is a few dark blobs wrapped in cards of leaves whose normals follow the
 * blob, so it is lit like a soft volume with a leafy outline. Everything is instanced, one material for all leaves,
 * and sways in the wind in the vertex shader.
 */

/** Wind shared by all the swaying things: time (s) and strength. */
export const windUniforms = { uTime: { value: 0 }, uWind: { value: 1 } };

export type Species = 'broadleaf' | 'poplar' | 'pine' | 'birch';
export interface PlantSpot { x: number; z: number; scale: number; y?: number; yaw?: number; color?: number }

const LEAF_COLORS: Record<Species | 'bush', readonly number[]> = {
  broadleaf: [0x6f9e3c, 0x5f8f38, 0x7fa843, 0x6a9640, 0x8aa844, 0x5a8a3e, 0x74a045, 0x8a9e42, 0x669a3c, 0xd8b04a],
  poplar: [0x86a848, 0x7a9f45, 0x93ae4c],
  pine: [0x3f7350, 0x47795a, 0x386a4a, 0x4f7f4c],
  birch: [0xa3b850, 0x95b04e, 0xb4bd55, 0xa8b850, 0xccb24c],
  bush: [0x6c9a40, 0x5f8d3c, 0x7fa648, 0x739a4e],
};

// ---- Geometry ----------------------------------------------------------------------------------------------------

/** Sets a uniform vertex color computed per vertex, and returns the geometry without its index. */
function shade(geo: THREE.BufferGeometry, fn: (p: THREE.Vector3, n: THREE.Vector3) => number | THREE.Color): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position as THREE.BufferAttribute, nor = g.attributes.normal as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const v = fn(p.fromBufferAttribute(pos, i), n.fromBufferAttribute(nor, i));
    if (typeof v === 'number') col.fill(v, i * 3, i * 3 + 3);
    else v.toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** UVs in the leaf texture's right half (solid foliage), from the direction `n`: no seam, no holes. */
function foliageUv(uv: THREE.BufferAttribute, i: number, n: THREE.Vector3): void {
  uv.setXY(i, 0.52 + 0.46 * (Math.abs(Math.atan2(n.z, n.x)) / Math.PI), 0.5 + 0.46 * n.y);
}

interface Clump { x: number; y: number; z: number; r: number; sy?: number }

/** Blobs and leaf cards for a list of clumps. `h0`..`h1` is the canopy's height, for the light gradient. */
function canopy(rnd: Rnd, clumps: Clump[], cardsPerM2: number, cardSize: number, detail = 1): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const h0 = Math.min(...clumps.map((c) => c.y - c.r * (c.sy ?? 1))), h1 = Math.max(...clumps.map((c) => c.y + c.r * (c.sy ?? 1)));
  const center = clumps.reduce((a, c) => a.add(new THREE.Vector3(c.x, c.y, c.z)), new THREE.Vector3()).divideScalar(clumps.length);
  const dir = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Quaternion(), tilt = new THREE.Quaternion();
  // Darker at the bottom and deep between the clumps.
  const light = (p: THREE.Vector3, c: Clump) => {
    const h = (p.y - h0) / (h1 - h0);
    const local = (p.y - (c.y - c.r)) / (2 * c.r);
    return (0.5 + 0.42 * h) * (0.66 + 0.4 * Math.min(1, Math.max(0, local)));
  };
  const leaves: THREE.BufferGeometry[] = [];
  for (const c of clumps) {
    const sy = c.sy ?? 1;
    const blob = new THREE.IcosahedronGeometry(c.r * 0.84, detail);
    const pos = blob.attributes.position as THREE.BufferAttribute, nor = blob.attributes.normal as THREE.BufferAttribute, uv = blob.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      dir.fromBufferAttribute(pos, i);
      n.copy(dir).normalize();
      const k = 1 + 0.12 * Math.sin(n.x * 5 + c.x * 3) * Math.sin(n.z * 4 + n.y * 5 + c.z * 2);
      pos.setXYZ(i, c.x + dir.x * k, c.y + dir.y * k * sy, c.z + dir.z * k);
      nor.setXYZ(i, n.x, n.y, n.z);
      foliageUv(uv, i, n);
    }
    parts.push(shade(blob, (p) => light(p, c) * 0.8));
    const cards = Math.round(4 * Math.PI * c.r * c.r * cardsPerM2);
    for (let i = 0; i < cards; i++) {
      // Even spread on the sphere, a little random.
      const y = 1 - (2 * (i + 0.5)) / cards, a = i * 2.39996 + rnd() * 0.6;
      const s = Math.sqrt(1 - y * y);
      dir.set(Math.cos(a) * s, y, Math.sin(a) * s);
      const size = cardSize * (0.75 + rnd() * 0.5);
      const card = new THREE.PlaneGeometry(size, size);
      // Clear of the solid half, even in the small mip levels.
      scaleUV(card, 0.46, 1);
      q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      tilt.setFromEuler(new THREE.Euler((rnd() - 0.5) * 1.3, (rnd() - 0.5) * 1.3, rnd() * 6.28));
      card.applyQuaternion(q.multiply(tilt));
      card.translate(c.x + dir.x * c.r * 0.97, c.y + dir.y * c.r * 0.97 * sy, c.z + dir.z * c.r * 0.97);
      // Lit like the clump, mixed with the whole canopy.
      const g = shade(card, (p) => light(p, c) * (0.92 + rnd() * 0.16));
      const cn = g.attributes.normal as THREE.BufferAttribute;
      n.set(c.x + dir.x * c.r, c.y + dir.y * c.r, c.z + dir.z * c.r).sub(center).normalize().multiplyScalar(0.45).addScaledVector(dir, 0.7).normalize();
      for (let k = 0; k < cn.count; k++) cn.setXYZ(k, n.x, n.y, n.z);
      leaves.push(g);
    }
  }
  // The solid blobs come first: the AO pass draws only them (its material ignores the cards' cut-outs).
  const solid = parts.reduce((n, g) => n + g.attributes.position.count, 0);
  const out = mergeGeometries([...parts, ...leaves])!;
  out.userData.aoCount = solid;
  return out;
}

const Y = new THREE.Vector3(0, 1, 0);

/** Tapered limb from a to b. */
function limb(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, sides = 6): THREE.BufferGeometry {
  const d = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r1, r0, d.length(), sides, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

interface TreeGeo { wood: THREE.BufferGeometry; leaves: THREE.BufferGeometry }

const BARK = new THREE.Color(0x7c6a5a), BARK_DARK = new THREE.Color(0x4c4036);
const bark = (p: THREE.Vector3) => new THREE.Color().lerpColors(BARK_DARK, BARK, Math.min(1, 0.25 + p.y * 0.3));

function broadleaf(rnd: Rnd): TreeGeo {
  const trunkTop = new THREE.Vector3((rnd() - 0.5) * 0.4, 2.6, (rnd() - 0.5) * 0.4);
  const wood = [limb(new THREE.Vector3(), trunkTop, 0.3, 0.18, 8)];
  const clumps: Clump[] = [{ x: trunkTop.x, y: 5.4 + rnd() * 0.5, z: trunkTop.z, r: 1.75 }];
  const n = 5;
  for (let i = 0; i < n; i++) {
    const a = ((i + rnd() * 0.6) / n) * Math.PI * 2, d = 1.35 + rnd() * 0.75, y = 3.5 + rnd() * 1.3;
    const c = { x: Math.cos(a) * d, y, z: Math.sin(a) * d, r: 1.0 + rnd() * 0.45, sy: 0.85 };
    clumps.push(c);
    wood.push(limb(new THREE.Vector3(trunkTop.x * 0.7, 1.7 + rnd() * 0.6, trunkTop.z * 0.7), new THREE.Vector3(c.x * 0.8, c.y - 0.3, c.z * 0.8), 0.13, 0.06, 5));
  }
  wood.push(limb(trunkTop, new THREE.Vector3(trunkTop.x, 4.6, trunkTop.z), 0.2, 0.1, 6));
  return { wood: mergeGeometries(wood.map((g) => shade(g, bark)))!, leaves: canopy(rnd, clumps, 1.7, 1.1) };
}

function poplar(rnd: Rnd): TreeGeo {
  const clumps: Clump[] = [];
  const n = 9, H = 11.5;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    clumps.push({ x: (rnd() - 0.5) * 0.5, y: 2 + t * (H - 2.8), z: (rnd() - 0.5) * 0.5, r: 0.3 + 0.85 * Math.pow(Math.sin(Math.PI * (0.14 + t * 0.8)), 0.8), sy: 1.5 });
  }
  const wood = shade(limb(new THREE.Vector3(), new THREE.Vector3(0, 4, 0), 0.24, 0.12, 7), bark);
  return { wood, leaves: canopy(rnd, clumps, 1.15, 1.0) };
}

function birch(rnd: Rnd): TreeGeo {
  const lean = (rnd() - 0.5) * 0.7;
  const top = new THREE.Vector3(lean, 5.6, (rnd() - 0.5) * 0.4);
  const white = new THREE.Color(0xe6e2d8), black = new THREE.Color(0x3a3734);
  // Short dark bands on the white bark.
  const trunk = new THREE.CylinderGeometry(0.07, 0.15, top.length(), 7, 22, true);
  trunk.translate(0, top.length() / 2, 0);
  trunk.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, top.clone().normalize()));
  const marks = seeded(77);
  const band = Array.from({ length: 23 }, () => (marks() < 0.25 ? 0.75 : marks() * 0.15));
  const wood = [shade(trunk, (p) => new THREE.Color().lerpColors(white, black, band[Math.min(22, Math.max(0, Math.round((p.y / 5.6) * 22)))]))];
  const clumps: Clump[] = [{ x: top.x, y: 6.1, z: top.z, r: 0.95, sy: 1.15 }];
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4 + rnd(), y = 3 + i * 0.5, d = 0.75 + rnd() * 0.5;
    const c = { x: lean * (y / 5.6) + Math.cos(a) * d, y: y + 0.2, z: Math.sin(a) * d, r: 0.62 + rnd() * 0.28 };
    clumps.push(c);
    wood.push(shade(limb(new THREE.Vector3(lean * (y / 5.6), y - 0.6, 0), new THREE.Vector3(c.x, c.y, c.z), 0.045, 0.025, 4), () => white));
  }
  return { wood: mergeGeometries(wood)!, leaves: canopy(rnd, clumps, 1.6, 0.8) };
}

/** Pine: ragged, drooping tiers of needles. */
function pine(rnd: Rnd): TreeGeo {
  const parts: THREE.BufferGeometry[] = [];
  const tiers = 7, H = 9.5, base = 1.3;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const y0 = base + t * (H - base) * 0.93, h = ((H - base) / tiers) * 2.05, r = 2.25 * Math.pow(1 - t, 0.85) + 0.22;
    const seg = 18;
    const g = new THREE.ConeGeometry(r, h, seg, 2, true);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const spin = rnd() * 6;
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
      const f = (h / 2 - y) / h;
      const j = Math.round((Math.atan2(z, x) / (Math.PI * 2)) * seg + seg) % seg;
      // Every other rim vertex sticks out and hangs lower: branch tips.
      const tip = j % 2 ? 1 : 0.7;
      const k2 = f > 0.9 ? tip * (0.92 + 0.16 * Math.sin(j * 5.1 + spin)) : 1;
      pos.setXYZ(k, x * k2, y - (f > 0.9 ? (tip > 0.9 ? 0.32 : -0.1) : f > 0.4 ? -0.1 : 0) * h * 0.4, z * k2);
    }
    g.rotateY(spin);
    g.computeVertexNormals();
    g.translate(0, y0 + h / 2, 0);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, 0.52 + 0.46 * Math.abs(2 * uv.getX(k) - 1), 0.04 + 0.5 * uv.getY(k));
    parts.push(shade(g, (p) => {
      const out = Math.hypot(p.x, p.z) / r;
      return (0.42 + 0.6 * out * out) * (0.72 + 0.32 * t);
    }));
  }
  const leaves = mergeGeometries(parts)!;
  // Soften the facets: normals lean outwards and up.
  const nor = leaves.attributes.normal as THREE.BufferAttribute, pos = leaves.attributes.position as THREE.BufferAttribute;
  const n = new THREE.Vector3(), o = new THREE.Vector3();
  for (let i = 0; i < nor.count; i++) {
    o.set(pos.getX(i), 0.8, pos.getZ(i)).normalize();
    n.fromBufferAttribute(nor, i).multiplyScalar(0.6).add(o.multiplyScalar(0.6)).normalize();
    nor.setXYZ(i, n.x, n.y, n.z);
  }
  return { wood: shade(limb(new THREE.Vector3(), new THREE.Vector3(0, 3, 0), 0.26, 0.18, 7), bark), leaves };
}

const BUILDERS: Record<Species, (rnd: Rnd) => TreeGeo> = { broadleaf, poplar, pine, birch };

// ---- Materials ---------------------------------------------------------------------------------------------------

/** Left: a sprig of leaves. Right: solid foliage for the blobs. Near white, tinted by the instance colors. */
function leafTexture(): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = 2 * s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  const rnd = seeded(5);
  const leaf = (x: number, y: number, a: number, l: number, v: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillStyle = `rgb(${v},${v},${Math.round(v * 0.92)})`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(l * 0.5, -l * 0.42, l, 0);
    ctx.quadraticCurveTo(l * 0.5, l * 0.42, 0, 0);
    ctx.fill();
    ctx.restore();
  };
  // From the rim (dark) to the middle (light).
  for (let i = 0; i < 150; i++) {
    const t = 1 - i / 150, a = rnd() * Math.PI * 2, d = s * 0.34 * Math.sqrt(t) * (0.7 + rnd() * 0.45);
    leaf(s / 2 + Math.cos(a) * d, s / 2 + Math.sin(a) * d, a + (rnd() - 0.5) * 1.4, 26 + rnd() * 16, Math.round(178 + 60 * (1 - t) + rnd() * 17));
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(s * 0.98, 0, s * 1.02, s);
  ctx.clip();
  ctx.fillStyle = 'rgb(140,140,126)';
  ctx.fillRect(s * 0.98, 0, s * 1.02, s);
  for (let i = 0; i < 620; i++) leaf(s + rnd() * s, rnd() * s, rnd() * 6.28, 20 + rnd() * 15, Math.round(150 + 90 * Math.min(1, i / 620) * (0.6 + 0.4 * rnd())));
  ctx.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const SWAY = /* glsl */ `
  #include <begin_vertex>
  #ifdef USE_INSTANCING
  {
    vec3 root = instanceMatrix[3].xyz;
    float ph = root.x * 0.21 + root.z * 0.17;
    float t = uTime * ${ATMOSPHERE.wind.speed.toFixed(2)};
    float bend = uWind * ${ATMOSPHERE.wind.sway.toFixed(3)} * SWAY_K * transformed.y;
    transformed.x += bend * (sin(t + ph) + 0.4 * sin(t * 2.3 + ph * 1.7));
    transformed.z += bend * 0.6 * sin(t * 0.8 + ph * 1.3);
    transformed += FLUTTER_K * uWind * 0.02 * sin(t * 4.0 + position.yzx * 5.0 + ph);
  }
  #endif`;

function swaying(m: THREE.MeshStandardMaterial, swayK: number, flutterK: number, key: string): THREE.MeshStandardMaterial {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, windUniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uWind;')
      .replace('#include <begin_vertex>', SWAY.replace('SWAY_K', swayK.toFixed(3)).replace('FLUTTER_K', flutterK.toFixed(3)));
    // Leaves are lit by their clump's normal on both sides, with some light coming through.
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  m.customProgramCacheKey = () => key;
  return m;
}

let leafMat: THREE.MeshStandardMaterial | null = null;
function leafMaterial(): THREE.MeshStandardMaterial {
  return (leafMat ??= swaying(new THREE.MeshStandardMaterial({
    map: leafTexture(), alphaTest: 0.45, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.6,
  }), 0.16, 1, 'leaf'));
}

let woodMat: THREE.MeshStandardMaterial | null = null;
function woodMaterial(): THREE.MeshStandardMaterial {
  return (woodMat ??= swaying(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), 0.16, 0, 'trunk'));
}

let grassMat: THREE.MeshStandardMaterial | null = null;
function grassMaterial(): THREE.MeshStandardMaterial {
  return (grassMat ??= swaying(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, envMapIntensity: 0.5 }), 1.6, 0, 'grass'));
}

// ---- Instancing --------------------------------------------------------------------------------------------------

function instances(root: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, spots: PlantSpot[], colors: readonly number[] | null, rnd: Rnd, cast: boolean): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color();
  spots.forEach((s, i) => {
    q.setFromAxisAngle(Y, s.yaw ?? 0);
    m.compose(p.set(s.x, s.y ?? 0, s.z), q, sc.setScalar(s.scale));
    mesh.setMatrixAt(i, m);
    if (colors) {
      col.setHex(s.color ?? pick(rnd, colors));
      // Every plant a little different.
      col.offsetHSL((rnd() - 0.5) * 0.025, (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.05);
      mesh.setColorAt(i, col);
    }
  });
  mesh.castShadow = cast;
  mesh.receiveShadow = cast;
  root.add(mesh);
  return mesh;
}

/** Instanced trees of one species, in `variants` shapes. */
export function addTrees(root: THREE.Object3D, species: Species, spots: PlantSpot[], seed: number, castShadow: boolean, variants = 2): void {
  const rnd = seeded(seed);
  for (let v = 0; v < variants; v++) {
    const list = spots.filter((_, i) => i % variants === v).map((s) => ({ ...s, yaw: s.yaw ?? rnd() * Math.PI * 2 }));
    if (!list.length) continue;
    const g = BUILDERS[species](seeded(seed * 7 + v));
    instances(root, g.wood, woodMaterial(), list, null, rnd, castShadow);
    instances(root, g.leaves, leafMaterial(), list, LEAF_COLORS[species], rnd, castShadow);
  }
}

/** Woods in the distance: simple crowns, one draw call. */
export function addForest(root: THREE.Object3D, spots: PlantSpot[], seed: number): void {
  if (!spots.length) return;
  const rnd = seeded(seed);
  const blobs = [[0, 3.2, 0, 2.1], [1.7, 2.3, 0.7, 1.6], [-1.4, 2.2, -1.1, 1.6]].map(([x, y, z, r]) => {
    const g = new THREE.IcosahedronGeometry(r, 1);
    const n = g.attributes.normal as THREE.BufferAttribute, p = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute;
    const d = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      d.fromBufferAttribute(p, i).normalize();
      n.setXYZ(i, d.x, d.y, d.z);
      foliageUv(uv, i, d);
    }
    g.translate(x, y, z);
    return shade(g, (v) => 0.62 + 0.55 * Math.min(1, Math.max(0, v.y / 5)));
  });
  const list = spots.map((s) => ({ ...s, yaw: rnd() * 6.28 }));
  instances(root, mergeGeometries(blobs)!, leafMaterial(), list, [...LEAF_COLORS.broadleaf.slice(0, 6), ...LEAF_COLORS.pine], rnd, false);
}

/** Instanced bushes, about 1 m wide at scale 1. */
export function addBushes(root: THREE.Object3D, spots: PlantSpot[], seed: number, castShadow = true): void {
  if (!spots.length) return;
  const rnd = seeded(seed);
  const geo = canopy(rnd, [
    { x: 0, y: 0.42, z: 0, r: 0.5 }, { x: 0.42, y: 0.3, z: 0.12, r: 0.36 }, { x: -0.38, y: 0.32, z: 0.18, r: 0.38 }, { x: 0.02, y: 0.28, z: -0.4, r: 0.34 },
  ], 9, 0.44);
  instances(root, geo, leafMaterial(), spots.map((s) => ({ ...s, yaw: s.yaw ?? rnd() * 6.28 })), LEAF_COLORS.bush, rnd, castShadow);
}

/** Instanced sprigs: one clump of leaves about 1 m wide at scale 1, for climbers and pots. A quarter of a bush's triangles. */
export function addSprigs(root: THREE.Object3D, spots: PlantSpot[], seed: number): void {
  if (!spots.length) return;
  const rnd = seeded(seed);
  instances(root, canopy(rnd, [{ x: 0, y: 0.42, z: 0, r: 0.45, sy: 0.9 }], 6, 0.5), leafMaterial(), spots.map((s) => ({ ...s, yaw: s.yaw ?? rnd() * 6.28 })), LEAF_COLORS.bush, rnd, false);
}

/** Grass tufts: a few bent blades, dark at the foot. */
export function addTufts(root: THREE.Object3D, spots: PlantSpot[], seed: number): void {
  if (!spots.length) return;
  const rnd = seeded(seed);
  const blades: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 11; i++) {
    const a = rnd() * 6.28, h = 0.22 + rnd() * 0.24, lean = 0.05 + rnd() * 0.16, w = 0.018 + rnd() * 0.012;
    const x = (rnd() - 0.5) * 0.16, z = (rnd() - 0.5) * 0.16;
    const g = new THREE.BufferGeometry();
    const dx = Math.cos(a), dz = Math.sin(a), sx = -dz * w, sz = dx * w;
    const mid = [x + dx * lean * 0.35, h * 0.6, z + dz * lean * 0.35], tip = [x + dx * lean, h, z + dz * lean];
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      x - sx, 0, z - sz, x + sx, 0, z + sz, mid[0] + sx * 0.8, mid[1], mid[2] + sz * 0.8,
      x - sx, 0, z - sz, mid[0] + sx * 0.8, mid[1], mid[2] + sz * 0.8, mid[0] - sx * 0.8, mid[1], mid[2] - sz * 0.8,
      mid[0] - sx * 0.8, mid[1], mid[2] - sz * 0.8, mid[0] + sx * 0.8, mid[1], mid[2] + sz * 0.8, tip[0], tip[1], tip[2],
    ], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 9 }, () => [dx * 0.25, 0.95, dz * 0.25]).flat(), 3));
    blades.push(shade(g, (p) => 0.45 + 1.5 * p.y));
  }
  instances(root, mergeGeometries(blades)!, grassMaterial(), spots.map((s) => ({ ...s, yaw: rnd() * 6.28 })), [0x7fa644, 0x6f983c, 0x8fae4c, 0xa6b058], rnd, false);
}

/** Small flowers: stems and flat heads. */
export function addFlowers(root: THREE.Object3D, spots: PlantSpot[], seed: number): void {
  if (!spots.length) return;
  const rnd = seeded(seed);
  const stems: THREE.BufferGeometry[] = [], heads: THREE.BufferGeometry[] = [];
  const white = new THREE.Color(1, 1, 1), heart = new THREE.Color(0.9, 0.5, 0.06);
  for (let i = 0; i < 7; i++) {
    const x = (rnd() - 0.5) * 0.34, z = (rnd() - 0.5) * 0.34, h = 0.1 + rnd() * 0.13;
    const s = new THREE.CylinderGeometry(0.005, 0.007, h, 3, 1, true);
    s.translate(x, h / 2, z);
    stems.push(shade(s, () => 0.7));
    // A few pointed leaves at the foot.
    for (let k = 0; k < 3; k++) {
      const l = new THREE.PlaneGeometry(0.03, 0.12);
      l.translate(0, 0.06, 0);
      l.rotateX(0.7);
      l.rotateY(rnd() * 6.28);
      l.translate(x, 0, z);
      stems.push(shade(l, (p) => 0.6 + 3 * p.y));
    }
    const f = new THREE.CircleGeometry(0.05, 7);
    f.rotateX(-Math.PI / 2 + (rnd() - 0.5) * 0.6);
    f.translate(x, h, z);
    heads.push(shade(f, (p) => (Math.hypot(p.x - x, p.z - z) < 0.01 ? 0.7 : 1)));
    const c = new THREE.ConeGeometry(0.018, 0.02, 5);
    c.translate(x, h + 0.012, z);
    heads.push(shade(c, () => (i % 2 ? heart : white)));
  }
  const list = spots.map((s) => ({ ...s, yaw: rnd() * 6.28 }));
  const merge = (g: THREE.BufferGeometry[]) => mergeGeometries(g.map((x) => { x.deleteAttribute('uv'); return x; }))!;
  instances(root, merge(stems), grassMaterial(), list, [0x6f983c, 0x5f8a38], rnd, false);
  instances(root, merge(heads), grassMaterial(), list, [0xf4f0e0, 0xf2c53a, 0xe08aa6, 0xa88ad8, 0xe8613c], rnd, false);
}
