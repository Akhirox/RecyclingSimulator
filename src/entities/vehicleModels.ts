import * as THREE from 'three';
import type { VehicleKind } from '../data/economy';
import { WORLD } from '../data/world';
import { flatMaterial } from '../render/materials';
import { boxGeo, scaleUV, surface } from '../render/textures';

/**
 * Vehicles (GDD § 10), stylized but detailed: bodies are side profiles extruded across the width with rounded
 * edges, with wheel arches, glazing, lights, bumpers, mirrors… Front = +Z, origin at the center on the ground.
 * `bed` tips around its rear bottom edge; `hatch` swings up and back around its top rear edge.
 */
/** A wheel: `pivot` turns around Y to steer, `spin` around X to roll. */
export interface WheelRef {
  pivot: THREE.Group;
  spin: THREE.Group;
  r: number;
  front: boolean;
}

export interface VehicleModel {
  root: THREE.Group;
  /** Everything but the wheels (and the trailer): pitches and rolls on its suspension. */
  body: THREE.Group;
  wheels: WheelRef[];
  /** Distance between the front and rear axles (m), for the steering angle. */
  wheelBase: number;
  /** Car trailer: pivots at the tow ball (`hitchZ` in the root), its axle `axleDist` behind it. */
  trailer?: { group: THREE.Group; hitchZ: number; axleDist: number };
  bed?: THREE.Group;
  hatch?: THREE.Group;
  /** Hook-lift truck: the client's container, sitting on the rear of the chassis. */
  cargo?: THREE.Group;
}

/** Wheels made while building a vehicle (collected by buildVehicle). */
let built: { pivot: THREE.Group; spin: THREE.Group; r: number }[] = [];

const T = () => WORLD.traffic;

// ---------- materials ----------
let glassMat: THREE.MeshStandardMaterial | null = null;
const glass = () => (glassMat ??= new THREE.MeshStandardMaterial({ color: 0x22313d, roughness: 0.06, metalness: 0.7, envMapIntensity: 1.6 }));
const bodyPaint = (color: number) => surface('grain', { color, roughness: 0.3, metalness: 0.35 });
const truckPaint = (color: number) => surface('paint', { color, roughness: 0.35, metalness: 0.3 });
const dark = () => surface('paint', { color: 0x2a2c30, roughness: 0.7, metalness: 0.1 });
const chrome = () => flatMaterial(0xc8ccd2, { roughness: 0.2, metalness: 0.9 });
let lampMat: THREE.MeshStandardMaterial | null = null;
let tailMat: THREE.MeshStandardMaterial | null = null;
let amberMat: THREE.MeshStandardMaterial | null = null;
const lamp = () => (lampMat ??= new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff0c0, emissiveIntensity: 0.7, roughness: 0.15, metalness: 0.3 }));
const tail = () => (tailMat ??= new THREE.MeshStandardMaterial({ color: 0xc0392b, emissive: 0x901010, emissiveIntensity: 0.6, roughness: 0.25 }));
const amber = () => (amberMat ??= new THREE.MeshStandardMaterial({ color: 0xf39c12, emissive: 0xd35400, emissiveIntensity: 0.8, roughness: 0.3 }));

// ---------- helpers ----------
const put = <O extends THREE.Object3D>(parent: THREE.Object3D, o: O, x: number, y: number, z: number): O => {
  o.position.set(x, y, z);
  parent.add(o);
  return o;
};

const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true) => {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
};

const box = (w: number, h: number, d: number, mat: THREE.Material) => mesh(boxGeo(w, h, d), mat);

/** Side profile (points as [z, y], or a Shape in (z, y)) extruded across `width`, centred on x = 0, rounded edges. */
function profile(pts: [number, number][] | THREE.Shape, width: number, mat: THREE.Material, bevel = 0.08): THREE.Mesh {
  const shape = pts instanceof THREE.Shape ? pts : new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, width - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.9, bevelSegments: 3, curveSegments: 10,
  });
  // Shape X → world Z, extrusion → world X.
  geo.rotateY(-Math.PI / 2);
  geo.translate(width / 2 - bevel, 0, 0);
  geo.computeVertexNormals();
  return mesh(geo, mat);
}

/** Flat pane (windscreen) from (z0, y0) to (z1, y1), `width` wide, set just outside the sloped body face. */
function pane(parent: THREE.Object3D, z0: number, y0: number, z1: number, y1: number, width: number, mat: THREE.Material, out = 0.025): THREE.Mesh {
  const dz = z1 - z0, dy = y1 - y0, len = Math.hypot(dz, dy);
  // Outward normal (towards +Z / up) of the segment.
  let nz = dy / len, ny = -dz / len;
  if (nz < 0) { nz = -nz; ny = -ny; }
  const m = mesh(boxGeo(width, 0.02, len), mat, false);
  m.rotation.x = -Math.atan2(dy, dz);
  m.position.set(0, (y0 + y1) / 2 + ny * out, (z0 + z1) / 2 + nz * out);
  parent.add(m);
  return m;
}

/**
 * Body outline with wheel arches: bottom edge at `y0` from z1 (front) back to z0 (rear), arches over `wheelsZ`,
 * then `top` from the rear bottom corner round to the front bottom corner.
 */
function bodyShape(z0: number, z1: number, y0: number, wheelsZ: number[], archR: number, top: [number, number][]): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(z1, y0);
  for (const wz of [...wheelsZ].sort((a, b) => b - a)) {
    s.lineTo(wz + archR, y0);
    s.absarc(wz, y0 - 0.02, archR, 0, Math.PI, false);
  }
  s.lineTo(z0, y0);
  for (const [z, y] of top) s.lineTo(z, y);
  s.lineTo(z1, y0);
  return s;
}

function wheels(parent: THREE.Object3D, r: number, xs: number, zs: number[], width = 0.3): void {
  const tire = surface('rubber', { roughness: 0.95 });
  const rim = flatMaterial(0xb8bcc2, { roughness: 0.3, metalness: 0.8 });
  const hubDark = flatMaterial(0x3a3d42, { roughness: 0.5, metalness: 0.5 });
  for (const z of zs) {
    for (const x of [-xs, xs]) {
      const pivot = put(parent, new THREE.Group(), x, r, z);
      const spin = put(pivot, new THREE.Group(), 0, 0, 0);
      built.push({ pivot, spin, r });
      const g = put(spin, new THREE.Group(), 0, 0, 0);
      g.rotation.z = Math.PI / 2;
      g.add(mesh(scaleUV(new THREE.CylinderGeometry(r, r, width, 28), 2 * Math.PI * r, width), tire));
      for (const sy of [-1, 1]) {
        // Rounded sidewall, rim and hub.
        const side = mesh(new THREE.TorusGeometry(r - 0.05, 0.05, 6, 28).rotateX(Math.PI / 2), tire, false);
        side.position.y = sy * (width / 2 - 0.03);
        g.add(side);
        const rm = mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.66, 0.04, 20), rim, false);
        rm.position.y = sy * (width / 2 + 0.005);
        g.add(rm);
        const hub = mesh(new THREE.CylinderGeometry(r * 0.22, r * 0.22, 0.06, 10), hubDark, false);
        hub.position.y = sy * (width / 2 + 0.02);
        g.add(hub);
      }
    }
  }
}

/** Mirror on an arm, at side s (−1 / +1). */
function mirror(parent: THREE.Object3D, s: number, x: number, y: number, z: number, big = false): void {
  const d = dark();
  put(parent, box(big ? 0.35 : 0.18, 0.04, 0.04, d), x + s * (big ? 0.17 : 0.09), y, z);
  put(parent, box(0.06, big ? 0.38 : 0.14, big ? 0.2 : 0.22, d), x + s * (big ? 0.36 : 0.2), y + (big ? 0.05 : 0), z);
  put(parent, box(0.01, big ? 0.32 : 0.1, big ? 0.15 : 0.17, chrome()), x + s * (big ? 0.33 : 0.17), y + (big ? 0.05 : 0), z);
}

const randomColor = () => {
  const c = T().bodyColors;
  return c[Math.floor(Math.random() * c.length)];
};

// ---------- client container ----------

/** A client's container (open top), long axis along Z, origin at the center on the ground. */
export function buildContainerMesh(): THREE.Group {
  const c = WORLD.dropPads.container;
  const g = new THREE.Group();
  const L = c.length, W = c.width, H = c.height, t = c.wall;
  const sides = surface('corrugated', { color: c.color });
  const frame = surface('paint', { color: 0x245f53, roughness: 0.5, metalness: 0.3 });
  put(g, box(W, t, L, frame), 0, t / 2, 0);
  put(g, box(t, H, L, sides), -W / 2 + t / 2, H / 2, 0);
  put(g, box(t, H, L, sides), W / 2 - t / 2, H / 2, 0);
  put(g, box(W, H, t, sides), 0, H / 2, -L / 2 + t / 2);
  put(g, box(W, H, t, sides), 0, H / 2, L / 2 - t / 2);
  // Top rail, vertical ribs, skids, the hook loop at the front and the rear rollers.
  for (const x of [-W / 2, W / 2]) {
    put(g, box(0.1, 0.1, L + 0.04, frame), x, H, 0);
    for (const z of [-L / 2 + 0.05, -L / 4, 0, L / 4, L / 2 - 0.05]) put(g, box(0.08, H, 0.1, frame), x + Math.sign(x) * 0.03, H / 2, z);
    put(g, box(0.14, 0.14, L, dark()), x * 0.6, -0.02, 0);
  }
  for (const z of [-L / 2, L / 2]) put(g, box(W + 0.04, 0.1, 0.1, frame), 0, H, z);
  const hook = mesh(new THREE.TorusGeometry(0.16, 0.04, 6, 14, Math.PI), dark());
  hook.rotation.y = Math.PI / 2;
  put(g, hook, 0, H * 0.7, L / 2 + 0.02);
  for (const x of [-W / 2 + 0.25, W / 2 - 0.25]) {
    const roller = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.2, 12), dark());
    roller.rotation.z = Math.PI / 2;
    put(g, roller, x, 0.08, -L / 2 + 0.1);
  }
  return g;
}

// ---------- car ----------

/** Small hatchback, centered at z = cz in `parent`. Returns its tailgate pivot when `withHatch`. */
function car(parent: THREE.Object3D, cz: number, withHatch: boolean): THREE.Group | undefined {
  const W = 1.8;
  const paint = bodyPaint(randomColor());
  const g = put(parent, new THREE.Group(), 0, 0, cz);
  const wz = [1.3, -1.3];
  const shape = bodyShape(-2.1, 2.1, 0.32, wz, 0.42, [
    [-2.12, 0.55], [-2.1, 0.92], [-1.25, 0.98], [-1.15, 1.42], [-1.05, 1.47], [0.2, 1.47], [0.35, 1.42], [0.95, 1.0], [1.9, 0.9], [2.12, 0.72], [2.12, 0.45],
  ]);
  g.add(profile(shape, W, paint, 0.1));
  // Glazing: windscreen (inset), side windows, B pillar.
  pane(g, 0.9, 1.02, 0.36, 1.42, W - 0.22, glass(), 0.11);
  g.add(profile([[0.78, 1.03], [0.3, 1.37], [-0.98, 1.37], [-1.06, 1.03]], W + 0.02, glass(), 0));
  put(g, box(W + 0.04, 0.36, 0.08, paint), 0, 1.2, -0.38);
  for (const s of [-1, 1]) {
    // Door seams, handles, sill, mirror.
    for (const z of [0.85, -0.38]) put(g, box(0.01, 0.5, 0.02, dark()), s * (W / 2 + 0.005), 0.72, z);
    for (const z of [0.25, -0.85]) put(g, box(0.02, 0.03, 0.14, chrome()), s * (W / 2 + 0.01), 0.88, z);
    put(g, box(0.04, 0.08, 2.4, dark()), s * (W / 2 - 0.01), 0.36, 0);
    mirror(g, s, s * (W / 2 - 0.05), 1.02, 0.72);
    // Lights.
    put(g, box(0.36, 0.14, 0.06, lamp()), s * 0.6, 0.78, 2.1);
    put(g, box(0.26, 0.18, 0.06, tail()), s * 0.68, 0.8, -2.1);
  }
  put(g, box(0.7, 0.16, 0.05, dark()), 0, 0.66, 2.12);
  put(g, box(W + 0.02, 0.2, 0.2, dark()), 0, 0.42, 2.08);
  put(g, box(W + 0.02, 0.2, 0.2, dark()), 0, 0.42, -2.08);
  put(g, box(0.52, 0.12, 0.02, flatMaterial(0xf4f4f0)), 0, 0.45, 2.19);
  put(g, box(0.52, 0.12, 0.02, flatMaterial(0xf4f4f0)), 0, 0.55, -2.19);
  wheels(g, 0.33, W / 2 - 0.17, wz, 0.24);
  // The boot opening (dark), and the tailgate (rear window + panel) hinged at the roof's rear edge.
  put(g, box(W - 0.3, 0.42, 0.02, flatMaterial(0x15171a)), 0, 1.15, -1.18);
  const hatch = put(g, new THREE.Group(), 0, 1.47, -1.1);
  const lid = put(hatch, new THREE.Group(), 0, 0, 0);
  lid.rotation.x = -0.52;
  put(lid, box(W - 0.12, 0.06, 1.14, paint), 0, -0.02, -0.57);
  put(lid, box(W - 0.36, 0.02, 0.8, glass()), 0, 0.02, -0.45);
  return withHatch ? hatch : undefined;
}

// ---------- trucks ----------

/** Truck cab (front at +L/2), chassis rails, wheels and trim. Returns the cab's rear z. */
function truckFront(root: THREE.Object3D, L: number, W: number, cabColor: number, wheelsZ: number[]): number {
  const zf = L / 2, cabL = 2.1, zr = zf - cabL;
  const paint = truckPaint(cabColor);
  const d = dark();
  // Chassis rails and cross members.
  for (const x of [-0.45, 0.45]) put(root, box(0.18, 0.3, L - 0.2, d), x, 0.75, 0);
  for (const z of [-L / 2 + 0.6, 0, L / 2 - 2.6]) put(root, box(1.0, 0.12, 0.12, d), 0, 0.72, z);
  // Cab, windscreen, door windows and seams.
  root.add(profile([[zr, 0.95], [zr, 2.95], [zf - 0.3, 2.95], [zf - 0.08, 2.8], [zf, 1.72], [zf + 0.03, 0.95]], W, paint, 0.12));
  pane(root, zf - 0.005, 1.8, zf - 0.075, 2.74, W - 0.3, glass(), 0.13);
  for (const s of [-1, 1]) {
    put(root, box(0.02, 0.62, 0.9, glass()), s * (W / 2 + 0.005), 2.42, zf - 0.85);
    put(root, box(0.02, 0.05, 0.4, chrome()), s * (W / 2 + 0.01), 1.85, zf - 1.15);
    put(root, box(0.01, 1.7, 0.02, d), s * (W / 2 + 0.005), 1.95, zr + 0.6);
    // Steps under the door.
    put(root, box(0.3, 0.06, 0.5, chrome()), s * (W / 2 - 0.1), 0.62, zf - 0.85);
    put(root, box(0.3, 0.06, 0.5, chrome()), s * (W / 2 - 0.1), 0.32, zf - 0.85);
    mirror(root, s, s * (W / 2), 2.45, zf - 0.25, true);
  }
  // Front: grille, lights, bumper, plate, sun visor, beacons on the roof.
  put(root, box(W * 0.62, 0.62, 0.05, d), 0, 1.35, zf + 0.04);
  for (let i = 0; i < 5; i++) put(root, box(W * 0.58, 0.04, 0.06, chrome()), 0, 1.12 + i * 0.12, zf + 0.06);
  for (const s of [-1, 1]) {
    put(root, box(0.36, 0.2, 0.06, lamp()), s * (W / 2 - 0.3), 1.05, zf + 0.05);
    put(root, box(0.12, 0.12, 0.06, amber()), s * (W / 2 - 0.08), 1.05, zf + 0.05);
    put(root, mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.16, 12), amber()), s * 0.55, 3.04, zr + 0.4);
  }
  put(root, box(W + 0.06, 0.34, 0.26, d), 0, 0.75, zf + 0.06);
  put(root, box(W - 0.1, 0.08, 0.3, paint), 0, 2.97, zf - 0.38);
  put(root, box(0.7, 0.14, 0.02, flatMaterial(0xf4f4f0)), 0, 0.75, zf + 0.2);
  // Fuel tank, air tank and exhaust stack.
  const tank = mesh(scaleUV(new THREE.CylinderGeometry(0.28, 0.28, 1.1, 18), 1.76, 1.1), chrome());
  tank.rotation.x = Math.PI / 2;
  put(root, tank, W / 2 - 0.35, 0.72, zr - 0.7);
  const air = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.8, 12), d);
  air.rotation.x = Math.PI / 2;
  put(root, air, -W / 2 + 0.3, 0.7, zr - 0.6);
  put(root, mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.6, 10), chrome()), -W / 2 + 0.25, 2.5, zr - 0.12);
  // Rear lights, under-run bar, mudguards over the rear wheels.
  for (const s of [-1, 1]) put(root, box(0.3, 0.16, 0.06, tail()), s * (W / 2 - 0.25), 0.82, -L / 2 - 0.02);
  put(root, box(W - 0.2, 0.12, 0.1, d), 0, 0.55, -L / 2 + 0.05);
  for (const s of [-1, 1]) put(root, box(0.36, 0.05, 1.9, d), s * (W / 2 - 0.2), 1.08, (wheelsZ[1] + wheelsZ[2]) / 2);
  wheels(root, 0.5, W / 2 - 0.2, wheelsZ, 0.4);
  return zr;
}

/**
 * Builds a vehicle, then splits it for the animation: the wheels (steering pivot + rolling hub) come out of the body,
 * which can then pitch and roll on its own; a car trailer stays a separate group hinged at the tow ball.
 */
export function buildVehicle(kind: VehicleKind): VehicleModel {
  built = [];
  const root = new THREE.Group();
  const parts = buildParts(kind, root);
  const trailerWheels = built.splice(0, parts.trailerWheelCount);
  root.updateMatrixWorld(true);
  const main = built;
  for (const w of main) root.attach(w.pivot);
  // Body: every other part, hinged at axle height so that it tips around its middle.
  const body = new THREE.Group();
  body.position.y = 0.55;
  root.add(body);
  root.updateMatrixWorld(true);
  for (const c of [...root.children]) {
    if (c === body || c === parts.trailer?.group || main.some((w) => w.pivot === c)) continue;
    body.attach(c);
  }
  const zs = main.map((w) => w.pivot.position.z);
  const front = Math.max(...zs), rear = Math.min(...zs);
  const wheels: WheelRef[] = [
    ...main.map((w) => ({ ...w, front: w.pivot.position.z > front - 0.1 })),
    ...trailerWheels.map((w) => ({ ...w, front: false })),
  ];
  return { root, body, wheels, wheelBase: Math.max(1, front - rear), trailer: parts.trailer, bed: parts.bed, hatch: parts.hatch, cargo: parts.cargo };
}

interface Parts {
  bed?: THREE.Group;
  hatch?: THREE.Group;
  cargo?: THREE.Group;
  trailer?: VehicleModel['trailer'];
  /** The trailer's wheels are the first ones built (they stay in the trailer). */
  trailerWheelCount: number;
}

function buildParts(kind: VehicleKind, root: THREE.Group): Parts {
  const k = T().kinds[kind];
  const L = k.length, W = k.width;
  switch (kind) {
    case 'car':
      return { hatch: car(root, 0, true), trailerWheelCount: 0 };

    case 'carTrailer': {
      const tl = 2.6, tw = 1.6;
      const steel = surface('paint', { color: T().trailerColor, roughness: 0.4, metalness: 0.6 });
      const d = dark();
      // The trailer hangs on the tow ball: its group's origin is the hitch, everything else is relative to it.
      const hitchZ = L / 2 - 4.25;
      const tr = put(root, new THREE.Group(), 0, 0, hitchZ);
      // Coupling head sitting on the tow ball (the pivot), with its locking lever.
      put(tr, box(0.11, 0.08, 0.24, steel), 0, 0.52, -0.07);
      put(tr, box(0.12, 0.05, 0.08, d), 0, 0.5, 0.02);
      put(tr, box(0.03, 0.03, 0.2, d), 0, 0.575, -0.1).rotation.x = 0.25;
      // A-frame drawbar: two bars from the coupling head out to the bed's front corners.
      const bar = (x0: number, z0: number, x1: number, z1: number) => {
        const len = Math.hypot(x1 - x0, z1 - z0);
        put(tr, box(0.07, 0.07, len, d), (x0 + x1) / 2, 0.48, (z0 + z1) / 2).rotation.y = Math.atan2(x1 - x0, z1 - z0);
      };
      const bedFront = -L / 2 + tl - hitchZ;
      for (const s of [-1, 1]) bar(s * 0.04, -0.17, s * (tw / 2 - 0.1), bedFront - 0.05);
      // Jockey wheel, stowed up.
      put(tr, mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 8), chrome()), 0.17, 0.44, (bedFront - 0.17) / 2);
      put(tr, mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 10), dark()), 0.17, 0.24, (bedFront - 0.17) / 2).rotation.z = Math.PI / 2;
      // Axle, wheels and mudguards (built first: see trailerWheelCount).
      const axleZ = -L / 2 + tl / 2 - hitchZ;
      wheels(tr, 0.3, tw / 2 + 0.08, [axleZ], 0.2);
      for (const s of [-1, 1]) put(tr, box(0.26, 0.04, 0.8, d), s * (tw / 2 + 0.08), 0.66, axleZ);
      const bed = put(tr, new THREE.Group(), 0, 0.55, -L / 2 - hitchZ);
      put(bed, box(tw, 0.08, tl, steel), 0, 0.04, tl / 2);
      for (const x of [-tw / 2 + 0.03, tw / 2 - 0.03]) {
        put(bed, box(0.05, 0.4, tl, steel), x, 0.24, tl / 2);
        put(bed, box(0.08, 0.05, tl + 0.04, chrome()), x, 0.44, tl / 2);
        for (const z of [0.05, tl / 2, tl - 0.05]) put(bed, box(0.07, 0.42, 0.06, d), x + Math.sign(x) * 0.02, 0.23, z);
      }
      put(bed, box(tw, 0.4, 0.05, steel), 0, 0.24, tl - 0.03);
      put(bed, box(tw, 0.4, 0.05, steel), 0, 0.24, 0.03);
      for (const s of [-1, 1]) put(bed, box(0.18, 0.1, 0.05, tail()), s * (tw / 2 - 0.15), 0.12, -0.01);
      // The car, then its tow ball.
      car(root, L / 2 - 2.1, false);
      // Tow bar under the bumper, its neck, and the ball the trailer pivots on.
      put(root, box(0.1, 0.07, 0.3, dark()), 0, 0.36, hitchZ + 0.2);
      put(root, box(0.045, 0.1, 0.045, dark()), 0, 0.41, hitchZ);
      put(root, mesh(new THREE.SphereGeometry(0.045, 10, 8), chrome()), 0, 0.47, hitchZ);
      return { bed, trailer: { group: tr, hitchZ, axleDist: -axleZ }, trailerWheelCount: 2 };
    }

    case 'van': {
      const paint = bodyPaint(randomColor());
      const wz = [L / 2 - 1.0, -L / 2 + 1.0];
      const shape = bodyShape(-L / 2, L / 2, 0.42, wz, 0.48, [
        [-L / 2 - 0.02, 2.3], [-L / 2 + 0.1, 2.42], [1.0, 2.42], [1.35, 2.3], [1.85, 1.38], [2.55, 1.18], [2.72, 0.95], [2.72, 0.5],
      ]);
      root.add(profile(shape, W, paint, 0.1));
      pane(root, 1.82, 1.42, 1.36, 2.26, W - 0.24, glass(), 0.11);
      for (const s of [-1, 1]) {
        put(root, box(0.02, 0.62, 0.62, glass()), s * (W / 2 + 0.005), 1.78, 1.2);
        put(root, box(0.01, 1.7, 0.02, dark()), s * (W / 2 + 0.005), 1.35, 0.8);
        put(root, box(0.01, 1.7, 0.02, dark()), s * (W / 2 + 0.005), 1.35, -0.6);
        put(root, box(0.02, 0.04, 2.0, dark()), s * (W / 2 + 0.005), 2.05, -0.3);
        put(root, box(0.05, 0.1, L - 2.2, dark()), s * (W / 2 - 0.01), 0.5, 0);
        mirror(root, s, s * (W / 2 - 0.05), 1.65, 1.6);
        put(root, box(0.4, 0.18, 0.06, lamp()), s * (W / 2 - 0.35), 1.02, L / 2 + 0.01);
        put(root, box(0.16, 0.5, 0.06, tail()), s * (W / 2 - 0.12), 1.0, -L / 2 - 0.02);
      }
      put(root, box(W * 0.5, 0.3, 0.05, dark()), 0, 0.85, L / 2 + 0.03);
      put(root, box(W + 0.04, 0.24, 0.24, dark()), 0, 0.52, L / 2);
      put(root, box(W + 0.04, 0.24, 0.24, dark()), 0, 0.52, -L / 2);
      wheels(root, 0.38, W / 2 - 0.17, wz, 0.26);
      // The cargo bay opening (dark), and the rear doors lifting as one hatch.
      put(root, box(W - 0.3, 1.6, 0.02, flatMaterial(0x15171a)), 0, 1.45, -L / 2 - 0.01);
      const hatch = put(root, new THREE.Group(), 0, 2.32, -L / 2 - 0.05);
      put(hatch, box(W - 0.14, 1.75, 0.06, paint), 0, -0.88, -0.03);
      put(hatch, box(0.02, 1.7, 0.07, dark()), 0, -0.88, -0.035);
      for (const s of [-1, 1]) put(hatch, box(0.5, 0.36, 0.07, glass()), s * 0.45, -0.32, -0.04);
      return { hatch, trailerWheelCount: 0 };
    }

    case 'hookTruck': {
      const d = T().hookTruck;
      const wz = [L / 2 - 1.1, -L / 2 + 1.3, -L / 2 + 2.4];
      const zr = truckFront(root, L, W, d.cabColor, wz);
      // Hook-lift: rails along the chassis, the arm behind the cab with its hook, rams and rear rollers.
      const arm = surface('paint', { color: 0x3d4247, roughness: 0.45, metalness: 0.5 });
      for (const x of [-0.5, 0.5]) put(root, box(0.16, 0.12, zr + L / 2 - 0.2, arm), x, 0.95, (zr - L / 2) / 2);
      put(root, box(0.36, 1.7, 0.36, arm), 0, 1.75, zr - 0.35);
      put(root, box(0.3, 0.3, 0.75, arm), 0, 2.5, zr - 0.6);
      const hook = mesh(new THREE.TorusGeometry(0.14, 0.05, 6, 12, Math.PI), arm);
      hook.rotation.set(0, Math.PI / 2, Math.PI);
      put(root, hook, 0, 2.35, zr - 0.95);
      for (const x of [-0.35, 0.35]) put(root, mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.4, 10), chrome()), x, 1.4, zr - 1.0).rotation.x = 0.9;
      for (const x of [-0.6, 0.6]) {
        const roller = mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.22, 12), arm);
        roller.rotation.z = Math.PI / 2;
        put(root, roller, x, 0.95, -L / 2 + 0.1);
      }
      const cargo = buildContainerMesh();
      cargo.position.set(0, 0.95, -L / 2 + WORLD.dropPads.container.length / 2 + 0.2);
      root.add(cargo);
      return { cargo, trailerWheelCount: 0 };
    }

    case 'dumpTruck': {
      const d = T().dumpTruck;
      const wz = [L / 2 - 1.1, -L / 2 + 1.3, -L / 2 + 2.4];
      truckFront(root, L, W, d.cabColor, wz);
      const bedLen = L - 2.2;
      const steel = surface('paint', { color: d.bedColor, roughness: 0.55, metalness: 0.35 });
      const rib = surface('paint', { color: new THREE.Color(d.bedColor).multiplyScalar(0.75).getHex(), roughness: 0.55, metalness: 0.35 });
      const bed = put(root, new THREE.Group(), 0, 0.95, -L / 2);
      put(bed, box(W, 0.14, bedLen, steel), 0, 0.07, bedLen / 2);
      for (const x of [-W / 2 + 0.05, W / 2 - 0.05]) {
        put(bed, box(0.1, 0.95, bedLen, steel), x, 0.55, bedLen / 2);
        put(bed, box(0.16, 0.1, bedLen + 0.04, rib), x, 1.02, bedLen / 2);
        for (let i = 0; i <= 5; i++) put(bed, box(0.06, 0.92, 0.1, rib), x + Math.sign(x) * 0.07, 0.52, 0.05 + (i * (bedLen - 0.1)) / 5);
      }
      // Headboard with the cab protector, tailgate with its ribs, sub-frame.
      put(bed, box(W, 1.3, 0.12, steel), 0, 0.72, bedLen - 0.06);
      put(bed, box(W - 0.2, 0.08, 0.55, rib), 0, 1.38, bedLen + 0.2);
      put(bed, box(W, 0.95, 0.1, steel), 0, 0.55, 0.05);
      for (let i = 0; i < 3; i++) put(bed, box(W + 0.02, 0.06, 0.12, rib), 0, 0.25 + i * 0.3, 0.0);
      for (const x of [-0.5, 0.5]) put(bed, box(0.14, 0.16, bedLen, dark()), x, -0.06, bedLen / 2);
      return { bed, trailerWheelCount: 0 };
    }
  }
}
