import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Merges the static meshes under `root` that share a material (and shadow flags) into one mesh each, with their
 * transforms baked in: far fewer draw calls for the decor. Instanced meshes, multi-material meshes, invisible
 * meshes and lights are left as they are.
 */
export function mergeStatic(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map<string, { mat: THREE.Material; cast: boolean; geos: THREE.BufferGeometry[]; meshes: THREE.Mesh[] }>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material) || !m.visible) return;
    if (m.material.transparent) return;
    let hidden = false;
    for (let p: THREE.Object3D | null = m; p && p !== root; p = p.parent) if (!p.visible) hidden = true;
    if (hidden) return;
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
    if (!geo.attributes.uv || !geo.attributes.normal) return;
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    geo.clearGroups();
    const key = `${m.material.uuid}|${m.castShadow}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { mat: m.material, cast: m.castShadow, geos: [], meshes: [] }));
    g.geos.push(geo);
    g.meshes.push(m);
  });
  for (const g of groups.values()) {
    if (g.meshes.length < 2) continue;
    const merged = mergeGeometries(g.geos);
    if (!merged) continue;
    for (const m of g.meshes) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    const mesh = new THREE.Mesh(merged, g.mat);
    mesh.castShadow = g.cast;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    root.add(mesh);
  }
}
