import * as THREE from 'three';
import type { VehicleKind } from '../data/economy';
import { WORLD } from '../data/world';
import { flatMaterial } from '../render/materials';
import { boxGeo, surface } from '../render/textures';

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

const glass = () => new THREE.MeshStandardMaterial({ color: 0x2c3e4c, roughness: 0.08, metalness: 0.6 });
let glassMat: THREE.MeshStandardMaterial | null = null;

/** Painted body panel (glass color → glossy dark glass). */
const box = (w: number, h: number, d: number, color: number) => {
  const mat = color === T().glassColor ? (glassMat ??= glass())
    : color === T().chassisColor || color === T().wheelColor ? surface('paint', { color, roughness: 0.7, metalness: 0.2 })
    : surface('paint', { color, roughness: 0.42, metalness: 0.25 });
  const m = new THREE.Mesh(boxGeo(w, h, d), mat);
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
  const tire = flatMaterial(T().wheelColor, { roughness: 0.95 });
  const rim = flatMaterial(0xb8bcc2, { roughness: 0.35, metalness: 0.7 });
  for (const z of zs) {
    for (const x of [-xs, xs]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.3, 24), tire);
      w.rotation.z = Math.PI / 2;
      w.castShadow = true;
      put(parent, w, x, r, z);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.6, 0.32, 16), rim);
      hub.rotation.z = Math.PI / 2;
      put(parent, hub, x, r, z);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.15, r * 0.15, 0.36, 8), flatMaterial(0x6a6e74, { metalness: 0.6 }));
      cap.rotation.z = Math.PI / 2;
      put(parent, cap, x, r, z);
    }
  }
}

/** Lights, bumpers, mirrors and grille around a cab or body of width W, front at zf, rear at zr. */
function trim(parent: THREE.Object3D, W: number, zf: number, zr: number, opt: { lightY: number; bumperY: number; mirrorY?: number; grille?: boolean }): void {
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff0c0, emissiveIntensity: 0.6, roughness: 0.2 });
  const tail = new THREE.MeshStandardMaterial({ color: 0xc0392b, emissive: 0x801010, emissiveIntensity: 0.5, roughness: 0.3 });
  const dark = surface('paint', { color: 0x2a2c30, roughness: 0.6 });
  for (const s of [-1, 1]) {
    put(parent, new THREE.Mesh(boxGeo(0.28, 0.14, 0.05), lamp), s * (W / 2 - 0.25), opt.lightY, zf + 0.02);
    put(parent, new THREE.Mesh(boxGeo(0.2, 0.16, 0.05), tail), s * (W / 2 - 0.15), opt.lightY, zr - 0.02);
    if (opt.mirrorY !== undefined) {
      put(parent, new THREE.Mesh(boxGeo(0.25, 0.05, 0.05), dark), s * (W / 2 + 0.12), opt.mirrorY, zf - 0.35);
      put(parent, new THREE.Mesh(boxGeo(0.06, 0.28, 0.16), dark), s * (W / 2 + 0.24), opt.mirrorY, zf - 0.35);
    }
  }
  const front = put(parent, new THREE.Mesh(boxGeo(W + 0.04, 0.18, 0.16), dark), 0, opt.bumperY, zf + 0.04);
  front.castShadow = true;
  put(parent, new THREE.Mesh(boxGeo(W + 0.04, 0.18, 0.14), dark), 0, opt.bumperY, zr - 0.04);
  if (opt.grille) {
    put(parent, new THREE.Mesh(boxGeo(W * 0.55, 0.35, 0.04), dark), 0, opt.lightY, zf + 0.02);
    for (let i = 0; i < 4; i++) put(parent, new THREE.Mesh(boxGeo(W * 0.5, 0.03, 0.05), surface('paint', { color: 0x9aa0a6, metalness: 0.6 })), 0, opt.lightY - 0.12 + i * 0.08, zf + 0.03);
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
  // Rear window.
  put(parent, box(W - 0.3, 0.42, 0.05, T().glassColor), 0, 1.33, cz - 1.41);
  wheels(parent, 0.33, W / 2 - 0.15, [cz + 1.3, cz - 1.3]);
  trim(parent, W, cz + L / 2, cz - L / 2, { lightY: 0.78, bumperY: 0.42, mirrorY: 1.12 });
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
      for (const x of [-W / 2 - 0.01, W / 2 + 0.01]) put(root, box(0.04, 0.5, 0.7, T().glassColor), x, 1.85, L / 2 - 1.4);
      wheels(root, 0.38, W / 2 - 0.15, [L / 2 - 1.0, -L / 2 + 1.0]);
      trim(root, W, L / 2, -L / 2, { lightY: 0.95, bumperY: 0.45, mirrorY: 1.6, grille: true });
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
      for (const x of [-W / 2 - 0.01, W / 2 + 0.01]) put(root, box(0.04, 0.6, 1.0, T().glassColor), x, 2.35, L / 2 - 0.8);
      put(root, box(W + 0.02, 0.12, 1.92, 0x2a2c30), 0, 2.95, L / 2 - 0.95);
      trim(root, W, L / 2, -L / 2, { lightY: 1.2, bumperY: 0.7, mirrorY: 2.3, grille: true });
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
      for (const x of [-W / 2 - 0.01, W / 2 + 0.01]) put(root, box(0.04, 0.6, 1.0, T().glassColor), x, 2.35, L / 2 - 0.8);
      put(root, box(W + 0.02, 0.12, 1.92, 0x2a2c30), 0, 2.95, L / 2 - 0.95);
      trim(root, W, L / 2, -L / 2, { lightY: 1.2, bumperY: 0.7, mirrorY: 2.3, grille: true });
      const bedLen = L - 2.1;
      const bed = put(root, new THREE.Group(), 0, 0.95, -L / 2);
      put(bed, box(W, 0.12, bedLen, d.bedColor), 0, 0.06, bedLen / 2);
      for (const x of [-W / 2 + 0.05, W / 2 - 0.05]) put(bed, box(0.1, 0.9, bedLen, d.bedColor), x, 0.5, bedLen / 2);
      put(bed, box(W, 1.1, 0.1, d.bedColor), 0, 0.6, bedLen - 0.05);
      return { root, bed };
    }
  }
}
