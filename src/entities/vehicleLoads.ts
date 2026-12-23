import * as THREE from 'three';
import type { ItemId } from '../data/items';
import { itemGeometry, itemVariants } from './itemModels';
import { Model } from './vehicleCabin';

/**
 * What is seen on an open vehicle (GDD § 4.1): real items of its load, piled up on its floor. Purely visual: they
 * disappear when the load is let go, and the physical ones come out.
 */

const CELL = 0.1;

export interface Floor {
  /** Width (X) and length (Z) of the floor; the heap's origin is the middle of it. */
  w: number;
  l: number;
  /** Nothing is put above this height. */
  h: number;
}

/** A pile of `ids`, as one mesh, or null if nothing fits. Big things first, each one where it lies lowest. */
function pile(ids: ItemId[], floor: Floor): THREE.Mesh | null {
  const nx = Math.floor(floor.w / CELL), nz = Math.floor(floor.l / CELL), top = new Float32Array(nx * nz);
  const s = new Model();
  const size = new THREE.Vector3(), mid = new THREE.Vector3();
  const list = ids.map((id) => {
    const g = itemGeometry(id, Math.floor(Math.random() * itemVariants(id)));
    g.boundingBox!.getSize(size);
    return { g, area: size.x * size.z };
  }).sort((a, b) => b.area - a.area);
  for (const { g } of list) {
    g.boundingBox!.getSize(size);
    g.boundingBox!.getCenter(mid);
    let best: { y: number; score: number; i: number; j: number; w: number; d: number; turn: boolean } | null = null;
    for (const turn of [false, true]) {
      const w = Math.ceil((turn ? size.z : size.x) / CELL - 0.3), d = Math.ceil((turn ? size.x : size.z) / CELL - 0.3);
      for (let i = 0; i + w <= nx; i++) for (let j = 0; j + d <= nz; j++) {
        let y = 0;
        for (let a = i; a < i + w; a++) for (let b = j; b < j + d; b++) y = Math.max(y, top[a * nz + b]);
        // Towards the headboard and the sides, when it makes no difference.
        const score = y + (nz - j) * 0.012 - Math.abs(i + w / 2 - nx / 2) * 0.004;
        if (y + size.y <= floor.h && (!best || score < best.score)) best = { y, score, i, j, w, d, turn };
      }
    }
    if (!best) continue;
    const { i, j, w, d, y, turn } = best;
    for (let a = i; a < i + w; a++) for (let b = j; b < j + d; b++) top[a * nz + b] = y + size.y * 0.96;
    const rot = (turn ? 90 : 0) + (Math.random() < 0.5 ? 180 : 0), c = Math.cos((rot * Math.PI) / 180), q = Math.sin((rot * Math.PI) / 180);
    const x = (i + w / 2) * CELL - floor.w / 2, z = (j + d / 2) * CELL - floor.l / 2;
    s.graft(g, [x - (mid.x * c + mid.z * q), y - g.boundingBox!.min.y, z - (-mid.x * q + mid.z * c)], [0, rot + (Math.random() - 0.5) * 5, 0]);
  }
  return s.triangles > 0 ? s.mesh() : null;
}

/** The load of an open vehicle: slides back as it opens (`opened`, 0..1), then it is gone for good. */
export class LoadHeap extends THREE.Group {
  private gone = false;
  private readonly z0: number;

  constructor(ids: ItemId[], floor: Floor, at: [number, number, number], private readonly opened: () => number) {
    super();
    const m = pile(ids, floor);
    if (m) this.add(m);
    this.position.set(...at);
    this.z0 = at[2];
  }

  override updateMatrixWorld(force?: boolean): void {
    const k = this.opened();
    if (k > 0.97) this.gone = true;
    this.visible = !this.gone;
    this.position.z = this.z0 - k * k * 0.35;
    this.matrixWorldNeedsUpdate = true;
    super.updateMatrixWorld(force);
  }
}
