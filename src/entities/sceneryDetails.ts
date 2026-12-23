import * as THREE from 'three';
import { SCENERY, type FenceDetail } from '../data/scenery';
import { WORLD } from '../data/world';
import type { Kit } from '../render/kit';
import type { Dressing } from './yardDressing';

type Solid = (x: number, y: number, z: number, w: number, h: number, d: number) => void;

const DARK = 0x2c3a46, STEEL = 0x9aa3ab, RED = 0xc8392b, WOOD = 0xf0dcc0, AMBER = 0xf0a52e;

/** Small things that make the yard look used: storage corners, what hangs on the fence, the office's inside. */
export function sceneryDetails(kit: Kit, solid: Solid, out: Dressing): void {
  storage(kit, solid);
  const f = WORLD.ground.halfSize - SCENERY.fence.thickness / 2 - 0.01;
  for (const d of SCENERY.fenceDetails) {
    const [x, z, ry] = d.side === 'n' ? [d.t, -f, 0] : d.side === 's' ? [d.t, f, Math.PI] : d.side === 'w' ? [-f, d.t, Math.PI / 2] : [f, d.t, -Math.PI / 2];
    kit.at(x, 0, z, ry, () => ON_FENCE[d.kind](kit));
    if (d.kind === 'trellis') climber(d, x, z, ry, out);
  }
  officeInside(kit, solid, out);
}

// ---- On the fence (origin at its foot, facing +Z, less than 0.4 m deep) --------------------------------------------

const ON_FENCE: Record<FenceDetail['kind'], (kit: Kit) => void> = {
  extinguisher(kit) {
    kit.box('paint', 0xf2efe6, 0, 1.35, 0.03, 0.55, 1.1, 0.04);
    kit.box('paint', RED, 0, 1.76, 0.055, 0.45, 0.2, 0.02);
    kit.cyl('paint', RED, 0, 1.2, 0.16, 0.085, 0.085, 0.46, 14);
    kit.cyl('paint', RED, 0, 1.46, 0.16, 0.085, 0.03, 0.07, 14);
    kit.cyl('paint', DARK, 0, 1.53, 0.16, 0.025, 0.025, 0.08, 8);
    kit.box('paint', DARK, 0.04, 1.58, 0.16, 0.14, 0.025, 0.04);
    kit.bar('rubber', 0x333333, [0.03, 1.52, 0.18], [0.13, 1.3, 0.2], 0.025);
    kit.bar('rubber', 0x333333, [0.13, 1.3, 0.2], [0.11, 1.05, 0.2], 0.03);
    kit.box('paint', 0xf2efe6, 0, 1.2, 0.245, 0.1, 0.14, 0.01);
  },
  cabinet(kit) {
    kit.box('paint', 0xb9c1c4, 0, 1.25, 0.14, 0.8, 1.1, 0.26);
    kit.box('paint', 0xc9d0d2, 0, 1.25, 0.28, 0.72, 1.02, 0.02);
    kit.box('paint', 0x8b949a, 0, 1.83, 0.16, 0.9, 0.05, 0.34);
    kit.box('paint', DARK, 0.27, 1.25, 0.3, 0.04, 0.16, 0.03);
    kit.prism('paint', AMBER, [[-0.13, 0], [0.13, 0], [0, 0.23]], -0.1, 1.42, 0.3, 0.012);
    kit.box('paint', DARK, -0.1, 1.51, 0.31, 0.025, 0.09, 0.01, 0, 0, 0.25);
    for (const dx of [-0.2, 0, 0.2]) kit.cyl('paint', STEEL, dx, 0.36, 0.12, 0.028, 0.028, 0.72, 8);
    kit.cyl('paint', STEEL, 0.3, 2.1, 0.12, 0.025, 0.025, 0.5, 8);
  },
  hose(kit) {
    kit.box('paint', DARK, 0, 1.15, 0.03, 0.4, 0.4, 0.04);
    for (let i = 0; i < 3; i++) kit.geo('rubber', i % 2 ? 0x3f9a58 : 0x4fb06a, new THREE.TorusGeometry(0.25 - i * 0.025, 0.026, 6, 22), new THREE.Matrix4().setPosition(0, 1.15, 0.09 + i * 0.045));
    kit.cyl('paint', STEEL, 0, 1.15, 0.13, 0.06, 0.06, 0.22, 10, Math.PI / 2);
    kit.cyl('paint', STEEL, 0.42, 0.45, 0.08, 0.025, 0.025, 0.9, 8);
    kit.cyl('paint', STEEL, 0.42, 0.86, 0.14, 0.025, 0.025, 0.14, 8, Math.PI / 2);
    kit.box('paint', RED, 0.42, 0.94, 0.1, 0.12, 0.025, 0.03);
    kit.bar('rubber', 0x4fb06a, [0.42, 0.84, 0.2], [0.22, 1.0, 0.14], 0.035);
  },
  notice(kit) {
    kit.box('boards', WOOD, 0, 1.55, 0.04, 1.5, 1.0, 0.06);
    kit.box('fabric', 0xc79a62, 0, 1.55, 0.075, 1.38, 0.88, 0.01);
    kit.prism('boards', 0xd9a06a, [[-0.85, 0], [0.85, 0], [0, 0.22]], 0, 2.07, 0.1, 0.18);
    const notes: [number, number, number, number, number, number][] = [
      [-0.45, 1.65, 0.3, 0.42, 0xf7f3e6, 0.05], [-0.1, 1.72, 0.24, 0.3, 0xffe08a, -0.08], [0.22, 1.62, 0.28, 0.38, 0xf7f3e6, 0.03], [0.52, 1.7, 0.22, 0.22, 0x9ed3c4, 0.1],
      [-0.12, 1.32, 0.26, 0.2, 0xf2a59a, 0.06], [0.52, 1.34, 0.26, 0.26, 0xf7f3e6, -0.06], [-0.48, 1.28, 0.22, 0.16, 0x9cc3e6, -0.04],
    ];
    for (const [x, y, w, h, c, r] of notes) {
      kit.box('paint', c, x, y, 0.085, w, h, 0.008, 0, 0, r);
      if (h > 0.25) for (let k = 0; k < 4; k++) kit.box('paint', k ? 0x8b949a : 0x2f8f8a, x, y + h * (0.32 - k * 0.17), 0.091, w * (k ? 0.72 : 0.5), 0.014, 0.004, 0, 0, r);
      kit.cyl('paint', RED, x, y + h / 2 - 0.03, 0.095, 0.014, 0.014, 0.02, 6, Math.PI / 2);
    }
  },
  tools(kit) {
    for (const y of [1.0, 1.65]) kit.box('boards', WOOD, 0, y, 0.05, 1.7, 0.1, 0.05);
    const tool = (x: number, color: number, head: () => void) => { kit.cyl('boards', 0xe8c896, x, 1.1, 0.14, 0.018, 0.018, 1.5, 7); kit.box('paint', color, x, 1.65, 0.12, 0.08, 0.04, 0.12); head(); };
    tool(-0.65, DARK, () => { kit.box('paint', STEEL, -0.65, 0.34, 0.15, 0.24, 0.32, 0.025, 0, 0.1); kit.box('paint', RED, -0.65, 1.86, 0.14, 0.13, 0.03, 0.03); });
    tool(-0.25, DARK, () => { kit.box('boards', RED, -0.25, 0.36, 0.15, 0.36, 0.05, 0.07); kit.box('fabric', 0xd8b860, -0.25, 0.27, 0.15, 0.34, 0.14, 0.06); });
    tool(0.15, DARK, () => { kit.box('paint', 0x2f7fb0, 0.15, 0.36, 0.15, 0.34, 0.04, 0.03); for (let i = 0; i < 6; i++) kit.box('paint', 0x2f7fb0, 0.01 + i * 0.056, 0.29, 0.15, 0.014, 0.13, 0.02); });
    tool(0.52, DARK, () => { kit.box('paint', 0x5b6670, 0.52, 0.42, 0.15, 0.44, 0.03, 0.03); kit.box('rubber', 0xffffff, 0.52, 0.38, 0.15, 0.42, 0.05, 0.02); });
    kit.cyl('paint', AMBER, 0.8, 1.52, 0.2, 0.15, 0.1, 0.13, 12);
    kit.cyl('paint', AMBER, 0.8, 1.46, 0.21, 0.19, 0.19, 0.02, 12);
  },
  trellis(kit) {
    for (let i = 0; i < 5; i++) kit.box('boards', WOOD, -0.7 + i * 0.35, 1.25, 0.05, 0.035, 1.75, 0.02);
    for (let i = 0; i < 5; i++) kit.box('boards', WOOD, 0, 0.55 + i * 0.35, 0.07, 1.55, 0.035, 0.02);
    kit.box('boards', 0xd9a878, 0, 0.18, 0.21, 1.6, 0.36, 0.36);
    kit.box('dirt', 0xffffff, 0, 0.37, 0.21, 1.5, 0.02, 0.26);
  },
};

/** Leaves and flowers climbing a trellis: the common bushes, small and close to the boards. */
function climber(d: FenceDetail, x: number, z: number, ry: number, out: Dressing): void {
  const c = Math.cos(ry), s = Math.sin(ry), seed = Math.abs(d.t * 7.3);
  const add = (u: number, y: number, w: number, scale: number, color?: number) => out.sprigs.push({ x: x + u * c + w * s, z: z - u * s + w * c, y, scale, color, yaw: seed + u * 9 + y });
  add(-0.55, 0.28, 0.2, 0.46); add(-0.18, 0.28, 0.24, 0.4, d.color); add(0.2, 0.28, 0.2, 0.46); add(0.56, 0.28, 0.22, 0.42, d.color);
  // Leaves over the whole trellis, thinner towards the top, then the flowers in front of them.
  for (let i = 0; i < 8; i++) add((i % 2 ? 0.36 : -0.36) + Math.sin(seed + i * 2.3) * 0.16, 0.5 + i * 0.145, 0.13, 0.66 - i * 0.03);
  for (let i = 0; i < 9; i++) add(Math.sin(seed + i * 2.6) * 0.62, 0.62 + i * 0.13, 0.27, 0.24 + (i % 3) * 0.03, d.color);
}

// ---- Storage corners -----------------------------------------------------------------------------------------------

function storage(kit: Kit, solid: Solid): void {
  const s = SCENERY.storage;
  const ground = (r: { x: number; z: number; w: number; d: number }, h: number) => solid(r.x, h / 2, r.z, r.w, h, r.d);
  kit.at(s.forklift.x, 0, s.forklift.z, s.forklift.ry, () => forklift(kit));
  ground(s.forklift, 2);
  for (const t of s.tyres) {
    for (let i = 0; i < t.n; i++) kit.geo('rubber', 0xffffff, new THREE.TorusGeometry(0.29, 0.11, 8, 18).rotateX(Math.PI / 2), new THREE.Matrix4().setPosition(t.x + Math.sin(i * 5) * 0.03, 0.11 + i * 0.2, t.z + Math.cos(i * 4) * 0.03));
    ground(t, t.n * 0.2);
  }
  for (const d of s.drums) kit.at(d.x, 0, d.z, d.ry, () => {
    // Cable drum lying on its rims.
    for (const w of [-0.34, 0.34]) kit.cyl('boards', WOOD, 0, 0.6, w, 0.6, 0.6, 0.06, 20, Math.PI / 2);
    kit.cyl('rubber', d.color, 0, 0.6, 0, 0.44, 0.44, 0.62, 18, Math.PI / 2);
    for (let i = 0; i < 5; i++) kit.geo('rubber', d.color, new THREE.TorusGeometry(0.44, 0.03, 5, 18), new THREE.Matrix4().setPosition(0, 0.6, -0.24 + i * 0.12));
    for (const w of [-0.38, 0.38]) kit.cyl('paint', STEEL, 0, 0.6, w, 0.09, 0.09, 0.03, 10, Math.PI / 2);
    for (const dx of [-0.42, 0.42]) kit.prism('boards', 0xd9a878, [[-0.1, 0], [0.1, 0], [dx > 0 ? 0.1 : -0.1, 0.14]], dx * 1.05, 0, 0, 0.7);
  });
  for (const d of s.drums) ground(d, 1.2);
  for (const b of s.bigBags) {
    kit.box('fabric', 0xf4f0e4, b.x, 0.45, b.z, 0.92, 0.86, 0.92, b.x);
    kit.box('fabric', 0xe6dfcc, b.x, 0.9, b.z, 0.84, 0.08, 0.84, b.x);
    kit.box('paint', b.color, b.x, 0.5, b.z, 0.935, 0.12, 0.935, b.x);
    for (const [u, w] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) kit.at(b.x, 0, b.z, b.x, () => kit.bar('fabric', 0x2f7fb0, [u * 0.38, 0.86, w * 0.38], [u * 0.24, 1.12, w * 0.24], 0.05, 0.02));
    ground(b, 0.95);
  }
  // Gas bottles in their cage.
  const g = s.gas;
  kit.at(g.x, 0, g.z, g.ry, () => {
    kit.box('concrete', 0xffffff, 0, 0.05, 0, 1.5, 0.1, 0.8);
    for (let i = 0; i < 4; i++) {
      const x = -0.51 + i * 0.34, c = [0x2f7fb0, 0xf0a52e, 0x2f7fb0, 0xd2573a][i];
      kit.cyl('paint', c, x, 0.65, 0.02, 0.13, 0.13, 1.05, 12);
      kit.cyl('paint', c, x, 1.23, 0.02, 0.13, 0.05, 0.12, 12);
      kit.cyl('paint', STEEL, x, 1.33, 0.02, 0.04, 0.04, 0.12, 8);
    }
    for (const x of [-0.72, 0.72]) for (const z of [-0.36, 0.36]) kit.box('paint', DARK, x, 0.9, z, 0.05, 1.7, 0.05);
    for (let i = 0; i < 11; i++) kit.box('paint', STEEL, -0.6 + i * 0.12, 0.9, 0.36, 0.014, 1.6, 0.014);
    for (const y of [0.15, 0.9, 1.7]) for (const z of [-0.36, 0.36]) kit.box('paint', DARK, 0, y, z, 1.46, 0.04, 0.04);
    kit.box('corrugated', 0x9fb0b8, 0, 1.8, 0, 1.7, 0.04, 1.0, 0, 0.08);
    kit.box('paint', AMBER, 0, 1.35, 0.385, 0.36, 0.26, 0.012);
    kit.prism('paint', DARK, [[-0.08, 0], [0.08, 0], [0, 0.14]], 0, 1.28, 0.395, 0.01);
  });
  ground(g, 1.8);
  // Traffic cones: a stack and two on their own.
  const cone = (x: number, y: number, z: number) => {
    kit.box('rubber', 0xff8a4a, x, y + 0.02, z, 0.34, 0.04, 0.34, x);
    kit.cyl('paint', 0xf0632b, x, y + 0.27, z, 0.12, 0.03, 0.48, 12);
    kit.cyl('paint', 0xf7f3ea, x, y + 0.3, z, 0.095, 0.072, 0.12, 12);
  };
  for (let i = 0; i < 5; i++) cone(s.cones.x, i * 0.1, s.cones.z);
  for (const c of SCENERY.cones) cone(c.x, 0, c.z);
}

function forklift(kit: Kit): void {
  const Y = 0xf2b32a;
  kit.box('paint', Y, -0.35, 0.55, 0, 1.3, 0.5, 0.95);
  kit.box('paint', DARK, -0.98, 0.65, 0, 0.3, 0.8, 0.98);
  kit.box('paint', Y, -0.55, 0.85, 0, 0.7, 0.2, 0.85);
  kit.box('rubber', 0xffffff, -0.42, 1.0, 0, 0.45, 0.12, 0.5);
  kit.box('rubber', 0xffffff, -0.68, 1.28, 0, 0.1, 0.5, 0.48, 0, 0, 0.12);
  for (const z of [-0.42, 0.42]) {
    kit.bar('paint', DARK, [0.2, 0.75, z], [0.05, 2.05, z], 0.06);
    kit.bar('paint', DARK, [-0.95, 1.0, z], [-0.85, 2.05, z], 0.06);
    for (const [x, r] of [[0.15, 0.27], [-0.9, 0.23]]) {
      kit.cyl('rubber', 0xffffff, x, r, z * 1.12, r, r, 0.2, 16, Math.PI / 2);
      kit.cyl('paint', 0xe8e4d8, x, r, z * 1.36, r * 0.5, r * 0.5, 0.02, 12, Math.PI / 2);
    }
    kit.box('paint', DARK, 0.42, 1.1, z * 0.7, 0.09, 2.1, 0.08);
    kit.box('paint', STEEL, 0.95, 0.12, z * 0.6, 1.0, 0.04, 0.12);
    kit.box('paint', STEEL, 0.5, 0.42, z * 0.6, 0.05, 0.62, 0.12);
  }
  kit.box('paint', DARK, -0.4, 2.07, 0, 1.05, 0.05, 0.92);
  for (const y of [0.35, 0.7, 2.1]) kit.box('paint', DARK, 0.46, y, 0, 0.06, 0.08, 0.68);
  kit.cyl('paint', DARK, 0.02, 1.1, 0, 0.025, 0.025, 0.5, 6, 0, 0, 0.5);
  kit.geo('rubber', 0xffffff, new THREE.TorusGeometry(0.15, 0.02, 6, 16), new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, Math.PI / 2, 0.5)).setPosition(-0.1, 1.32, 0));
  kit.cyl('paint', AMBER, -0.75, 2.17, 0, 0.07, 0.06, 0.13, 10);
}

// ---- Office --------------------------------------------------------------------------------------------------------

function officeInside(kit: Kit, solid: Solid, out: Dressing): void {
  const o = WORLD.office, t = o.wallThickness, zb = o.z + o.d / 2 - t, x1 = o.x + o.w / 2 - t;
  // Rug.
  kit.box('fabric', 0x2f7f86, o.x + 0.2, 0.062, o.z - 0.35, 2.5, 0.012, 1.5);
  kit.box('fabric', 0xf0e4c8, o.x + 0.2, 0.066, o.z - 0.35, 2.3, 0.012, 1.3);
  kit.box('fabric', 0xd2703f, o.x + 0.2, 0.07, o.z - 0.35, 2.1, 0.012, 1.1);
  // Filing cabinet with a coffee machine on it.
  const fx = o.x - 0.55, fz = zb - 0.27;
  kit.box('paint', 0x7f949c, fx, 0.55, fz, 0.52, 1.0, 0.5);
  for (const y of [0.27, 0.58, 0.89]) {
    kit.box('paint', 0x93a8b0, fx, y, fz - 0.255, 0.46, 0.27, 0.02);
    kit.box('paint', DARK, fx, y + 0.06, fz - 0.275, 0.14, 0.025, 0.02);
    kit.box('paint', 0xf7f3e6, fx, y - 0.02, fz - 0.268, 0.12, 0.06, 0.006);
  }
  solid(fx, 0.5, fz, 0.52, 1.05, 0.5);
  kit.box('plastic', DARK, fx - 0.08, 1.09, fz, 0.24, 0.06, 0.28);
  kit.box('plastic', DARK, fx - 0.08, 1.25, fz + 0.09, 0.24, 0.3, 0.1);
  kit.box('plastic', RED, fx - 0.08, 1.4, fz, 0.24, 0.08, 0.28);
  kit.cyl('plastic', 0x6b4a34, fx - 0.08, 1.19, fz - 0.04, 0.07, 0.08, 0.13, 12);
  for (const [dx, c] of [[0.12, 0x2f8f8a], [0.2, 0xf0a52e]]) kit.cyl('plastic', c, fx + dx, 1.1, fz - 0.08 + dx * 0.6, 0.035, 0.038, 0.09, 10);
  // Corkboard with the week's papers, clock, framed picture.
  const bx = o.x - 0.6, by = 1.95;
  kit.box('boards', WOOD, bx, by, zb - 0.02, 1.3, 0.8, 0.04);
  kit.box('fabric', 0xc79a62, bx, by, zb - 0.045, 1.2, 0.7, 0.01);
  for (const [x, y, w, h, c, r] of [[-0.4, 0.05, 0.24, 0.34, 0xf7f3e6, 0.06], [-0.1, 0.1, 0.2, 0.2, 0xffe08a, -0.1], [0.16, 0.02, 0.24, 0.34, 0xf7f3e6, -0.03], [0.45, 0.12, 0.2, 0.2, 0x9ed3c4, 0.08], [-0.1, -0.2, 0.2, 0.16, 0xf2a59a, 0.04], [0.44, -0.16, 0.2, 0.2, 0x9cc3e6, -0.07]]) kit.box('paint', c, bx + x, by + y, zb - 0.056, w, h, 0.006, 0, 0, r);
  const cx = o.x + 1, cy = 2.15;
  kit.cyl('paint', DARK, cx, cy, zb - 0.03, 0.2, 0.2, 0.05, 22, Math.PI / 2);
  kit.cyl('paint', 0xf7f3e6, cx, cy, zb - 0.058, 0.175, 0.175, 0.01, 22, Math.PI / 2);
  kit.box('paint', DARK, cx - 0.035, cy + 0.03, zb - 0.068, 0.1, 0.018, 0.006, 0, 0, -0.6);
  kit.box('paint', DARK, cx, cy + 0.065, zb - 0.068, 0.012, 0.13, 0.006);
  // Coat hooks: a high-visibility vest and a helmet.
  const hz = o.z + 0.65;
  kit.box('boards', WOOD, x1 - 0.03, 1.75, hz, 0.04, 0.12, 0.95);
  for (const dz of [-0.32, 0, 0.32]) kit.box('paint', DARK, x1 - 0.09, 1.73, hz + dz, 0.1, 0.025, 0.025);
  kit.box('fabric', 0xf08a2b, x1 - 0.09, 1.38, hz - 0.3, 0.09, 0.66, 0.42);
  for (const y of [1.22, 1.38]) kit.box('fabric', 0xf2f0dc, x1 - 0.09, y, hz - 0.3, 0.1, 0.055, 0.43);
  kit.geo('plastic', 0xf7d34a, new THREE.SphereGeometry(0.15, 14, 7, 0, 6.29, 0, Math.PI / 2), new THREE.Matrix4().setPosition(x1 - 0.15, 1.7, hz + 0.3));
  kit.cyl('plastic', 0xf7d34a, x1 - 0.17, 1.7, hz + 0.3, 0.18, 0.18, 0.015, 14);
  // Plant in the corner.
  kit.cyl('paint', 0xf2efe6, x1 - 0.3, 0.24, zb - 0.3, 0.14, 0.19, 0.38, 14);
  kit.cyl('dirt', 0xffffff, x1 - 0.3, 0.43, zb - 0.3, 0.17, 0.17, 0.01, 12);
  out.sprigs.push({ x: x1 - 0.32, z: zb - 0.32, y: 0.42, scale: 0.5 }, { x: x1 - 0.36, z: zb - 0.3, y: 0.68, scale: 0.38 });
}
