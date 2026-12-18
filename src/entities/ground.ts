import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PhysicsWorld } from '../physics/physicsWorld';
import { WORLD } from '../data/world';
import { boxGeo, surface } from '../render/textures';

export interface Hole { x0: number; z0: number; x1: number; z1: number }

/**
 * The yard's concrete ground, with holes: the landfill pit and one pit per semi-buried bin. Holes are axis-aligned
 * (bins only turn by quarter turns), so the slab is cut into a grid of rectangles, merged per row. Rebuilt (mesh
 * and colliders) whenever a bin is placed elsewhere.
 */
export class YardGround {
  private mesh: THREE.Mesh | null = null;
  private body: RAPIER.RigidBody | null = null;
  private readonly material = surface('concrete', { color: 0xd2cbc0 });

  constructor(private readonly scene: THREE.Scene, private readonly physics: PhysicsWorld) {}

  build(holes: Hole[]): void {
    const H = WORLD.ground.halfSize, T = WORLD.ground.thickness;
    const clip = (v: number) => Math.max(-H, Math.min(H, v));
    const hs = holes.map((h) => ({ x0: clip(h.x0), z0: clip(h.z0), x1: clip(h.x1), z1: clip(h.z1) }));
    const xs = uniq([-H, H, ...hs.flatMap((h) => [h.x0, h.x1])]);
    const zs = uniq([-H, H, ...hs.flatMap((h) => [h.z0, h.z1])]);
    const inHole = (x: number, z: number) => hs.some((h) => x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1);

    const rects: Hole[] = [];
    for (let j = 0; j < zs.length - 1; j++) {
      const z0 = zs[j], z1 = zs[j + 1], cz = (z0 + z1) / 2;
      let start: number | null = null;
      for (let i = 0; i <= xs.length - 1; i++) {
        const solid = i < xs.length - 1 && !inHole((xs[i] + xs[i + 1]) / 2, cz);
        if (solid && start === null) start = xs[i];
        if (!solid && start !== null) {
          rects.push({ x0: start, z0, x1: xs[i], z1 });
          start = null;
        }
      }
    }

    this.dispose();
    const geos = rects.map((r) => {
      const w = r.x1 - r.x0, d = r.z1 - r.z0;
      const g = boxGeo(w, T, d);
      // Align the texture's slab joints on the world grid (top face).
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 8; i < 12; i++) uv.setXY(i, uv.getX(i) + r.x0, uv.getY(i) - r.z1);
      g.translate((r.x0 + r.x1) / 2, -T / 2, (r.z0 + r.z1) / 2);
      return g;
    });
    const merged = mergeGeometries(geos, false)!;
    for (const g of geos) g.dispose();
    this.mesh = new THREE.Mesh(merged, this.material);
    this.mesh.receiveShadow = true;
    this.scene.add(this.mesh);

    const R = this.physics.rapier;
    this.body = this.physics.world.createRigidBody(R.RigidBodyDesc.fixed());
    for (const r of rects) {
      this.physics.world.createCollider(
        R.ColliderDesc.cuboid((r.x1 - r.x0) / 2, T / 2, (r.z1 - r.z0) / 2)
          .setTranslation((r.x0 + r.x1) / 2, -T / 2, (r.z0 + r.z1) / 2)
          .setFriction(0.8),
        this.body,
      );
    }
  }

  private dispose(): void {
    if (this.mesh) {
      this.scene.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh = null;
    }
    if (this.body) {
      this.physics.world.removeRigidBody(this.body);
      this.body = null;
    }
  }
}

function uniq(v: number[]): number[] {
  return [...new Set(v.map((x) => Math.round(x * 1000) / 1000))].sort((a, b) => a - b);
}

/** The landfill pit, as a hole in the yard's ground. */
export function landfillHole(): Hole {
  const p = WORLD.landfill;
  return { x0: p.x - p.w / 2, z0: p.z - p.d / 2, x1: p.x + p.w / 2, z1: p.z + p.d / 2 };
}
