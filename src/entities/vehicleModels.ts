import * as THREE from 'three';
import type { VehicleKind } from '../data/economy';
import { WORLD } from '../data/world';
import { flatMaterial } from '../render/materials';

/**
 * Low-poly vehicles from primitives (GDD § 10). Front = +Z, origin at the center on the ground.
 * `bed` tips around its rear bottom edge; `hatch` swings up around its top rear edge.
 */
export interface VehicleModel {
  root: THREE.Group;
  bed?: THREE.Group;
  hatch?: THREE.Group;
  /** Hook-lift truck: the client's container, sitting on the rear of the chassis. */
  cargo?: THREE.Group;
}

/** A client's container (open top), long axis along Z, origin at the center on the ground. */
export function buildContainerMesh(): THREE.Group {
  const c = WORLD.dropPads.container;
  const g = new THREE.Group();
  const L = c.length, W = c.width, H = c.height, t = c.wall;
  put(g, box(W, t, L, c.color), 0, t / 2, 0);
  put(g, box(t, H, L, c.color), -W / 2 + t / 2, H / 2, 0);
  put(g, box(t, H, L, c.color), W / 2 - t / 2, H / 2, 0);
  put(g, box(W, H, t, c.color), 0, H / 2, -L / 2 + t / 2);
  put(g, box(W, H, t, c.color), 0, H / 2, L / 2 - t / 2);
  // Reinforcement ribs.
  for (const z of [-L / 4, L / 4]) {
    for (const x of [-W / 2 - 0.03, W / 2 + 0.03]) put(g, box(0.06, H, 0.1, 0x245f53), x, H / 2, z);
  }
  return g;
}

const T = () => WORLD.traffic;

const box = (w: number, h: number, d: number, color: number) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), flatMaterial(color));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
};

const put = <O extends THREE.Object3D>(parent: THREE.Object3D, o: O, x: number, y: number, z: number): O => {
  o.position.set(x, y, z);
  parent.add(o);
  return o;
};

function wheels(parent: THREE.Object3D, r: number, xs: number, zs: number[]): void {
  for (const z of zs) {
    for (const x of [-xs, xs]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.3, 10), flatMaterial(T().wheelColor));
      w.rotation.z = Math.PI / 2;
      w.castShadow = true;
      put(parent, w, x, r, z);
    }
  }
}

const randomColor = () => {
  const c = T().bodyColors;
  return c[Math.floor(Math.random() * c.length)];
};

/** Small car with a rear hatch, centered at z = cz in `parent`. */
function car(parent: THREE.Object3D, cz: number, withHatch: boolean): THREE.Group | undefined {
  const L = 4.2, W = 1.8, color = randomColor();
  put(parent, box(W, 0.7, L, color), 0, 0.65, cz);
  put(parent, box(W - 0.15, 0.6, 2.2, color), 0, 1.3, cz - 0.3);
  put(parent, box(W - 0.1, 0.45, 0.05, T().glassColor), 0, 1.33, cz + 0.81);
  for (const x of [-(W - 0.1) / 2, (W - 0.1) / 2]) put(parent, box(0.05, 0.4, 1.8, T().glassColor), x, 1.33, cz - 0.3);
  wheels(parent, 0.33, W / 2 - 0.15, [cz + 1.3, cz - 1.3]);
  if (!withHatch) return undefined;
  const hatch = put(parent, new THREE.Group(), 0, 1.6, cz - 1.4);
  put(hatch, box(W - 0.2, 0.9, 0.06, color), 0, -0.45, -0.03);
  return hatch;
}

export function buildVehicle(kind: VehicleKind): VehicleModel {
  const k = T().kinds[kind];
  const root = new THREE.Group();
  const L = k.length, W = k.width;
  switch (kind) {
    case 'car':
      return { root, hatch: car(root, 0, true) };

    case 'carTrailer': {
      car(root, L / 2 - 2.1, false);
      const tl = 2.6, tw = 1.6, c = T().trailerColor;
      put(root, box(0.1, 0.1, 0.9, T().chassisColor), 0, 0.5, L / 2 - 4.2 - 0.3);
      wheels(root, 0.3, tw / 2 + 0.05, [-L / 2 + tl / 2]);
      const bed = put(root, new THREE.Group(), 0, 0.55, -L / 2);
      put(bed, box(tw, 0.08, tl, c), 0, 0.04, tl / 2);
      for (const x of [-tw / 2 + 0.04, tw / 2 - 0.04]) put(bed, box(0.08, 0.4, tl, c), x, 0.24, tl / 2);
      put(bed, box(tw, 0.4, 0.08, c), 0, 0.24, tl - 0.04);
      return { root, bed };
    }

    case 'van': {
      const color = randomColor();
      put(root, box(W, 2.0, L - 1.0, color), 0, 1.35, -0.5);
      put(root, box(W, 1.1, 1.0, color), 0, 0.9, L / 2 - 0.5);
      put(root, box(W - 0.2, 0.6, 0.05, T().glassColor), 0, 1.85, L / 2 - 1.0 + 0.03);
      wheels(root, 0.38, W / 2 - 0.15, [L / 2 - 1.0, -L / 2 + 1.0]);
      const hatch = put(root, new THREE.Group(), 0, 2.3, -L / 2);
      put(hatch, box(W - 0.1, 1.8, 0.06, color), 0, -0.9, -0.03);
      return { root, hatch };
    }

    case 'hookTruck': {
      const d = T().hookTruck;
      put(root, box(W - 0.4, 0.35, L, T().chassisColor), 0, 0.75, 0);
      put(root, box(W, 2.0, 1.9, d.cabColor), 0, 1.9, L / 2 - 0.95);
      put(root, box(W - 0.3, 0.7, 0.05, T().glassColor), 0, 2.35, L / 2 + 0.01);
      wheels(root, 0.5, W / 2 - 0.2, [L / 2 - 1.1, -L / 2 + 1.3, -L / 2 + 2.4]);
      // Hook arm behind the cab.
      put(root, box(0.35, 1.6, 0.35, 0x3d4247), 0, 1.6, L / 2 - 2.2);
      put(root, box(0.3, 0.3, 0.7, 0x3d4247), 0, 2.35, L / 2 - 2.55);
      const cargo = buildContainerMesh();
      cargo.position.set(0, 0.95, -L / 2 + WORLD.dropPads.container.length / 2 + 0.2);
      root.add(cargo);
      return { root, cargo };
    }

    case 'dumpTruck': {
      const d = T().dumpTruck;
      put(root, box(W - 0.3, 0.35, L, T().chassisColor), 0, 0.75, 0);
      put(root, box(W, 2.0, 1.9, d.cabColor), 0, 1.9, L / 2 - 0.95);
      put(root, box(W - 0.3, 0.7, 0.05, T().glassColor), 0, 2.35, L / 2 + 0.01);
      wheels(root, 0.5, W / 2 - 0.2, [L / 2 - 1.1, -L / 2 + 1.3, -L / 2 + 2.4]);
      const bedLen = L - 2.1;
      const bed = put(root, new THREE.Group(), 0, 0.95, -L / 2);
      put(bed, box(W, 0.12, bedLen, d.bedColor), 0, 0.06, bedLen / 2);
      for (const x of [-W / 2 + 0.05, W / 2 - 0.05]) put(bed, box(0.1, 0.9, bedLen, d.bedColor), x, 0.5, bedLen / 2);
      put(bed, box(W, 1.1, 0.1, d.bedColor), 0, 0.6, bedLen - 0.05);
      return { root, bed };
    }
  }
}
