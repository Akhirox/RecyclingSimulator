import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { flatMaterial } from './materials';

/**
 * Stylized trees and bushes: canopies are a few lumpy spheres merged, with vertex colors that darken underneath
 * (fake self-shadowing), drawn as instanced meshes.
 */

type Rnd = () => number;

export function seeded(seed: number): Rnd {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One lumpy blob made of `puffs` spheres around the origin, radius ~1, base at y = 0. */
export function canopyGeometry(rnd: Rnd, puffs: number, detail = 2): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const v = new THREE.Vector3(), dir = new THREE.Vector3();
  for (let i = 0; i < puffs; i++) {
    const r = i === 0 ? 0.8 : 0.45 + rnd() * 0.3;
    const g = new THREE.IcosahedronGeometry(r, detail);
    const a = rnd() * Math.PI * 2, d = i === 0 ? 0 : 0.35 + rnd() * 0.35;
    const c = new THREE.Vector3(Math.cos(a) * d, 0.8 + (i === 0 ? 0 : (rnd() - 0.3) * 0.6), Math.sin(a) * d);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const nor = g.attributes.normal as THREE.BufferAttribute;
    const ph = rnd() * 10;
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k);
      dir.copy(v).normalize();
      // Lumps: low-frequency displacement along the normal; normals stay smooth (the sphere's).
      const n = 1 + 0.09 * Math.sin(dir.x * 5 + ph) * Math.sin(dir.y * 4 + dir.z * 3 + ph);
      pos.setXYZ(k, c.x + dir.x * r * n, c.y + dir.y * r * n, c.z + dir.z * r * n);
      nor.setXYZ(k, dir.x, dir.y, dir.z);
    }
    parts.push(g);
  }
  const geo = mergeGeometries(parts)!;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const box = new THREE.Box3().setFromBufferAttribute(pos);
  for (let i = 0; i < pos.count; i++) {
    const h = (pos.getY(i) - box.min.y) / (box.max.y - box.min.y);
    const shade = Math.min(1.05, 0.42 + 0.65 * Math.pow(h, 0.8));
    colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = shade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

const leafMaterials = new Map<number, THREE.MeshStandardMaterial>();

export function leafMaterial(color = 0xffffff): THREE.MeshStandardMaterial {
  let m = leafMaterials.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, vertexColors: true, roughness: 0.9 });
    leafMaterials.set(color, m);
  }
  return m;
}

export const LEAF_COLORS = [0x6f9a32, 0x5e8a2c, 0x86a83a, 0x7aa035, 0xc9762e, 0xd98a36, 0x4f7f2c];

export interface TreeSpot { x: number; z: number; scale: number; leaf?: number; yaw?: number }

/** Instanced trees (trunk + canopy) at the given spots. */
export function addTrees(root: THREE.Object3D, spots: TreeSpot[], seed: number, castShadow = true): void {
  if (!spots.length) return;
  const rnd = seeded(seed);
  const canopies = [canopyGeometry(rnd, 5), canopyGeometry(rnd, 4), canopyGeometry(rnd, 6)];
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.2, 1, 7);
  trunkGeo.translate(0, 0.5, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, flatMaterial(0x6b4a30), spots.length);
  const byCanopy = canopies.map(() => [] as TreeSpot[]);
  spots.forEach((s, i) => byCanopy[i % canopies.length].push(s));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  spots.forEach((s, i) => {
    const trunkH = 2.2 * s.scale;
    m.compose(p.set(s.x, 0, s.z), q.identity(), sc.set(s.scale, trunkH, s.scale));
    trunks.setMatrixAt(i, m);
  });
  trunks.castShadow = castShadow;
  trunks.receiveShadow = true;
  root.add(trunks);
  byCanopy.forEach((list, k) => {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(canopies[k], leafMaterial(), list.length);
    const col = new THREE.Color();
    list.forEach((s, i) => {
      const r = 1.6 * s.scale;
      q.setFromAxisAngle(up, s.yaw ?? rnd() * Math.PI * 2);
      m.compose(p.set(s.x, 1.5 * s.scale, s.z), q, sc.set(r, r * (0.9 + rnd() * 0.25), r));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, col.setHex(s.leaf ?? LEAF_COLORS[Math.floor(rnd() * 4)]));
    });
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    root.add(mesh);
  });
}

/** Instanced bushes (canopy only, sitting on the ground). */
export function addBushes(root: THREE.Object3D, spots: TreeSpot[], seed: number): void {
  if (!spots.length) return;
  const rnd = seeded(seed);
  const geo = canopyGeometry(rnd, 4, 1);
  geo.translate(0, -0.55, 0);
  const mesh = new THREE.InstancedMesh(geo, leafMaterial(), spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  const col = new THREE.Color();
  spots.forEach((s, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI * 2);
    m.compose(p.set(s.x, 0, s.z), q, sc.set(s.scale * 1.2, s.scale * (0.8 + rnd() * 0.3), s.scale * 1.2));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, col.setHex(s.leaf ?? LEAF_COLORS[Math.floor(rnd() * 4)]));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  root.add(mesh);
}
