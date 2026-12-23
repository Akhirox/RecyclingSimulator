import * as THREE from 'three';
import { SHOWCASE } from '../data/showcase';
import type { Kit } from '../render/kit';
import type { Dressing } from './yardDressing';
import type { YardLights } from './yardLights';

const DARK = 0x2c3a46, WOOD = 0xe6c49a, AMBER = 0xf0a52e;

/** The little museum corner around the finds cabinet, against the office's side: a paved floor, a lit canopy, plants. */
export function findsCorner(kit: Kit, solid: (x: number, y: number, z: number, w: number, h: number, d: number) => void, lights: YardLights, out: Dressing): void {
  const C = SHOWCASE.corner, z = SHOWCASE.z, w = C.width, x1 = C.wallX, x0 = x1 - C.depth;
  // Slabs, laid with a border.
  const n = 3, m = 5, sx = (C.depth - 0.16) / n, sz = (w - 0.16) / m;
  kit.box('paint', 0x5b6068, (x0 + x1) / 2, 0.012, z, C.depth, 0.024, w);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    kit.box('concrete', (i + j) % 2 ? 0xf0dcc0 : 0xd9b896, x0 + 0.08 + (i + 0.5) * sx, 0.024, z + (j - (m - 1) / 2) * sz, sx - 0.03, 0.03, sz - 0.03);
  }
  // Canopy: two posts, a roof rising towards the visitor, striped edge.
  const tilt = Math.atan2(C.front - C.back, C.depth), len = C.depth / Math.cos(tilt) + 0.2, cx = (x0 + x1) / 2, cy = (C.front + C.back) / 2;
  for (const s of [-1, 1]) {
    const pz = z + s * (w / 2 - 0.12), px = x0 + 0.14;
    kit.box('boards', WOOD, px, C.front / 2, pz, 0.12, C.front, 0.12);
    kit.box('paint', DARK, px, 0.09, pz, 0.18, 0.18, 0.18);
    kit.bar('boards', WOOD, [px, C.front - 0.55, pz], [px + 0.5, C.front - 0.14, pz], 0.07);
    kit.box('boards', WOOD, cx, cy - 0.07, pz, len, 0.12, 0.08, 0, 0, -tilt);
    solid(px, 1.4, pz, 0.16, 2.8, 0.16);
  }
  kit.box('corrugated', 0x2f8f8a, cx - 0.04, cy + 0.03, z, len, 0.05, w + 0.24, 0, 0, -tilt);
  kit.box('paint', DARK, x0 - 0.05, C.front + 0.13, z, 0.07, 0.36, w + 0.28);
  kit.box('paint', AMBER, x0 - 0.09, C.front - 0.03, z, 0.02, 0.04, w + 0.28);
  // Spots under the roof, aimed at the shelves.
  for (const dz of [-1.05, 0, 1.05]) {
    const px = x0 + 0.5, py = C.front - 0.22;
    kit.cyl('paint', DARK, px, py, z + dz, 0.055, 0.075, 0.18, 10, 0, 0, 0.9);
    kit.geo(lights.head, 0xffffff, new THREE.SphereGeometry(0.05, 10, 8), new THREE.Matrix4().setPosition(px + 0.08, py - 0.06, z + dz), false);
    lights.halo(px + 0.12, py - 0.08, z + dz, 0.45);
  }
  lights.pool(x1 - 1.1, z - 0.8, 1.7);
  lights.pool(x1 - 1.1, z + 0.8, 1.7);
  // Two planters close the corner off, on the posts' line.
  for (const s of [-1, 1]) {
    const pz = z + s * (w / 2 + 0.3);
    kit.box('boards', 0xf0dcc0, cx + 0.15, 0.24, pz, 1.5, 0.48, 0.42);
    solid(cx + 0.15, 0.24, pz, 1.5, 0.48, 0.42);
    for (const dx of [-0.52, -0.1, 0.28, 0.62]) out.sprigs.push({ x: cx + 0.15 + dx, z: pz, y: 0.32, scale: 0.52 });
    for (const dx of [-0.6, -0.15, 0.4]) out.flowers.push({ x: cx + 0.15 + dx, z: pz + s * 0.12, y: 0.44, scale: 1 });
  }
}
