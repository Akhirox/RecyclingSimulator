import type { ItemId } from '../data/items';
import type { ItemModel } from './itemModels';
import { shade, tint, type Ink } from '../render/sculpt';
import { ball, extrude, lathe, softBox, torus, tube, warp, type V2, type V3 } from '../render/geometry';

/**
 * More waste items (GDD § 5.2), chosen for their silhouette: things everybody has thrown away once. Same rules as
 * itemModels.ts: one mesh each, inside the colliders of data/items.ts, mostly in the color of their material.
 */
export type VarietyId = Extract<ItemId,
  | 'shoppingTrolley' | 'gasBottle' | 'wheelbarrow' | 'bathtub' | 'tinCan'
  | 'satelliteDish' | 'roadSign' | 'keg' | 'coffeePot' | 'ventDuct'
  | 'copperCauldron' | 'tapSet' | 'heatCoil'
  | 'suitcase' | 'gardenGnome' | 'skateboard' | 'teddyBear' | 'toilet' | 'parasol' | 'guitar'>;

const TAU = Math.PI * 2;
const pick = <T>(list: readonly T[], i: number): T => list[i % list.length];
const paint = (color: number, rough = 0.4) => tint('white', color, { rough });
const cloth = (color: number) => tint('cream', color, { wear: -0.5 });
const DARK = tint('black', 0x33363c);

export const VARIETY_MODELS: Record<VarietyId, ItemModel> = {
  // --- Steel ---------------------------------------------------------------------------------------------------
  shoppingTrolley: {
    variants: 3,
    build(s, v) {
      const accent = paint(pick([0xd9442f, 0x2f8fd0, 0xf0b429], v));
      // Basket: hoops around it and bars down its sides, narrower at the front and at the bottom.
      const ring = (t: number): V3[] => {
        const y = -0.08 + t * 0.44, w = 0.2 + t * 0.055, z0 = -0.35 - t * 0.03, z1 = 0.36 + t * 0.09;
        return [[-w, y, z0], [w, y, z0], [w * 0.86, y, z1], [-w * 0.86, y, z1]];
      };
      for (const t of [0, 0.25, 0.5, 0.75]) s.add(tube(ring(t), 0.0055, 4, 0, true), 'steelLight');
      s.add(tube(ring(1), 0.011, 6, 0, true), 'steelLight');
      const a = ring(0), b = ring(1);
      for (let side = 0; side < 4; side++) {
        const n = side % 2 ? 9 : 6, p = (r: V3[], k: number): V3 => {
          const q = r[(side + 1) % 4], o = r[side];
          return [o[0] + (q[0] - o[0]) * k, o[1], o[2] + (q[2] - o[2]) * k];
        };
        for (let i = 0; i < n; i++) s.bar('steelLight', p(a, i / n), p(b, i / n), 0.0045, 3);
      }
      for (let i = 1; i < 7; i++) s.bar('steelLight', [-0.19, -0.08, -0.35 + i * 0.1], [0.19, -0.08, -0.35 + i * 0.1], 0.0045, 3);
      // Frame, lower tray, castors.
      s.sides((k) => {
        s.add(tube([[k * 0.25, 0.42, -0.47], [k * 0.24, 0.1, -0.4], [k * 0.23, -0.34, -0.36], [k * 0.2, -0.38, 0.34]], 0.014, 6), 'steel');
        s.bar('steel', [k * 0.17, -0.09, 0.3], [k * 0.2, -0.37, 0.12], 0.012, 6);
        for (const z of [-0.33, 0.32]) {
          s.box('steelDark', 0.03, 0.05, 0.04, [k * 0.2, -0.395, z]);
          s.rod('rubber', 0.042, 0.022, [k * 0.2, -0.43, z + 0.012], [0, 0, 90], 10);
        }
      });
      for (let i = 0; i < 5; i++) s.bar('steelLight', [-0.2, -0.365, -0.24 + i * 0.13], [0.2, -0.365, -0.24 + i * 0.13], 0.005, 3);
      // Handle with its coin lock, child seat flap.
      s.rod(accent, 0.02, 0.5, [0, 0.42, -0.47], [0, 0, 90], 9);
      s.box(accent, 0.07, 0.05, 0.05, [0.13, 0.42, -0.47]);
      s.box(shade(accent, 0.9), 0.36, 0.13, 0.012, [0, 0.27, -0.345], [8, 0, 0]);
      if (v === 1) s.add(warp(ball(0.1, 1), (p) => p.multiplyScalar(0.9 + 0.12 * Math.sin(p.x * 70 + p.y * 50)), 0), 'cream', [0.05, 0.02, 0.18]);
    },
  },
  gasBottle: {
    variants: 3,
    build(s, v) {
      const body = shade('steel', pick([1, 1.18, 0.88], v)), band = paint(pick([0xd9442f, 0x3fa066, 0xf0b429], v));
      s.add(lathe([[0, -0.265], [0.09, -0.26], [0.142, -0.225], [0.154, -0.17], [0.154, 0.06], [0.135, 0.125], [0.085, 0.165], [0.04, 0.175], [0, 0.175]], 20), body);
      s.add(lathe([[0.12, -0.28], [0.13, -0.28], [0.13, -0.235]], 18), 'steelDark');
      s.add(lathe([[0.1555, -0.13], [0.1555, 0.0]], 20), band);
      s.add(torus(0.1535, 0.006, 20, 4), 'steelLight', [0, 0.045, 0]);
      // Collar with its two hand holes, valve and tap.
      for (const a of [20, 200]) s.group([0, 0, 0], [0, a, 0], () => s.add(lathe([[0.088, 0.155], [0.096, 0.155], [0.098, 0.31], [0.092, 0.318], [0.086, 0.31], [0.088, 0.155]], 9, TAU * 0.36), body));
      s.add(torus(0.093, 0.009, 18, 5), body, [0, 0.31, 0]);
      s.rod('brass', 0.022, 0.07, [0, 0.205, 0], [0, 0, 0], 8);
      s.rod('brass', 0.014, 0.06, [0.03, 0.215, 0], [0, 0, 90], 7);
      s.rod(band, 0.032, 0.018, [0, 0.25, 0], [0, 0, 0], 9);
      s.box('white', 0.075, 0.07, 0.004, [0, -0.065, 0.1565]);
      s.add(extrude([[-0.02, -0.022], [0.02, -0.022], [0.012, 0.008], [0, 0.026], [-0.013, 0.006]], 0.004, 0), paint(0xe07a1f), [0, -0.065, 0.1595]);
    },
  },
  wheelbarrow: {
    variants: 2,
    build(s, v) {
      const tray = shade('steel', v ? 0.92 : 1.1), grip = paint(v ? 0x3fa066 : 0xe07a1f);
      // Tray: sloping sides, open on top (outside, then inside).
      const corner = (y: number, k: number): V3[] => [[-0.2 - k * 0.1, y, -0.24 - k * 0.09], [0.2 + k * 0.1, y, -0.24 - k * 0.09], [0.2 + k * 0.1, y, 0.24 + k * 0.19], [-0.2 - k * 0.1, y, 0.24 + k * 0.19]];
      s.add(softBox(0.6, 0.26, 0.74, 0.03, [1, 1, 1], (p) => {
        const k = (p.y + 0.13) / 0.26;
        p.x *= 0.68 + 0.32 * k; p.z = p.z * (0.66 + 0.34 * k) + 0.02 * k;
      }), tray, [0, 0.07, 0.04]);
      s.add(tube(corner(0.2, 1), 0.012, 6, 0, true), 'steelLight');
      s.add(softBox(0.54, 0.02, 0.66, 0.01), shade('steelDark', 0.62), [0, 0.193, 0.06]);
      // Old mortar, dried in the bottom.
      s.add(warp(ball(0.2, 2), (p) => { p.y = Math.max(0, p.y) * 0.22; p.x *= 1 + 0.2 * Math.sin(p.z * 25); }), tint('cream', 0xb9ada0), [0.02, 0.2, 0.12]);
      s.sides((k) => {
        s.add(tube([[k * 0.05, -0.2, 0.56], [k * 0.14, -0.1, 0.3], [k * 0.21, -0.055, -0.05], [k * 0.26, 0.03, -0.72]], 0.016, 7), 'steelDark');
        s.rod(grip, 0.022, 0.13, [k * 0.257, 0.026, -0.73], [84, 0, 0], 8);
        s.add(tube([[k * 0.2, -0.05, -0.08], [k * 0.22, -0.34, -0.2], [k * 0.22, -0.35, -0.26], [k * 0.225, -0.03, -0.3]], 0.013, 6), 'steelDark');
      });
      s.bar('steelDark', [-0.22, -0.2, -0.24], [0.22, -0.2, -0.24], 0.011, 6);
      s.group([0, -0.2, 0.56], [0, 0, 90], () => {
        s.add(torus(0.138, 0.04, 20, 7), 'rubber');
        s.add(lathe([[0.02, -0.03], [0.108, -0.02], [0.108, 0.02], [0.02, 0.03]], 14), grip);
        s.rod('steelLight', 0.014, 0.12, [0, 0, 0], [0, 0, 0], 7);
      });
    },
  },
  bathtub: {
    variants: 2,
    build(s, v) {
      const out = shade('steelLight', v ? 0.92 : 1.06), inn = tint('white', 0xe6edf2, { rough: 0.22, metal: 0.12, wear: 0.12 });
      // Oval shell: outside, rolled rim, inside.
      const oval = (pts: V2[], ink: Ink) => s.add(warp(lathe(pts, 30), (p) => {
        const r = Math.hypot(p.x, p.z), n = 3.2;
        if (r < 1e-6) return;
        const c = p.x / r, q = p.z / r;
        const k = 1 / Math.pow(Math.abs(c) ** n + Math.abs(q) ** n, 1 / n);
        p.x *= k * 2.12; p.z *= k;
      }, 45), ink);
      oval([[0, -0.2], [0.24, -0.2], [0.28, -0.16], [0.31, 0.0], [0.325, 0.19]], out);
      oval([[0.325, 0.185], [0.352, 0.192], [0.352, 0.216], [0.335, 0.226], [0.308, 0.216]], inn);
      oval([[0.308, 0.216], [0.29, 0.0], [0.265, -0.13], [0.22, -0.165], [0, -0.165]], inn);
      // Lion feet, drain, overflow, rust under the taps.
      s.sides((k) => { for (const z of [-0.17, 0.17]) { s.add(ball(0.05, 1), 'steelDark', [k * 0.46, -0.2, z], [0, 0, 0], [1, 0.8, 1]); s.add(lathe([[0, -0.03], [0.034, -0.03], [0.026, 0.02], [0, 0.03]], 8), 'steelDark', [k * 0.48, -0.23, z * 1.08]); } });
      s.rod('chrome', 0.03, 0.008, [0.5, -0.163, 0], [0, 0, 0], 12);
      s.rod(DARK, 0.018, 0.009, [0.5, -0.162, 0], [0, 0, 0], 10);
      s.rod('chrome', 0.028, 0.012, [0.612, 0.06, 0], [0, 0, 82], 12);
      s.box(tint('rust', 0xb06a44), 0.006, 0.12, 0.03, [0.6, -0.02, 0.005], [0, 0, -8]);
      s.sides((k) => s.rod('steelDark', 0.016, 0.006, [0.7, 0.225, k * 0.07], [0, 0, 0], 8));
      if (v) s.add(softBox(0.09, 0.05, 0.06, 0.02), paint(0xf0b429), [-0.2, -0.14, 0.06]);
    },
  },
  tinCan: {
    variants: 3,
    build(s, v) {
      const label = paint(pick([0xd9442f, 0x57a04a, 0xe8963a], v));
      s.add(lathe([[0, -0.068], [0.054, -0.068], [0.056, -0.074], [0.059, -0.07], [0.056, -0.06], [0.056, 0.06], [0.059, 0.07], [0.056, 0.074], [0.053, 0.066], [0.053, -0.06], [0, -0.06]], 14), 'steelLight');
      s.add(lathe([[0.0572, -0.045], [0.0572, 0.045]], 14), label);
      s.add(lathe([[0.0578, -0.012], [0.0578, 0.014]], 14), 'cream');
      if (v === 1) s.add(lathe([[0, 0.0], [0.052, 0.0], [0.052, 0.004], [0, 0.004]], 14), 'steel', [-0.035, 0.085, 0], [0, 0, 62]);
      else s.rod(tint('cream', 0x8a4b32), 0.05, 0.004, [0, 0.03, 0], [0, 0, 0], 12);
    },
  },

  // --- Aluminium ----------------------------------------------------------------------------------------------
  satelliteDish: {
    variants: 2,
    build(s, v) {
      const R = 0.41, deep = (r: number) => -0.055 + 0.11 * (r / R) ** 2;
      const face: V2[] = [0.41, 0.33, 0.24, 0.15, 0.07, 0].map((r): V2 => [r, deep(r)]);
      s.add(lathe([...[...face].reverse().map(([r, y]): V2 => [r, y - 0.012]), [R + 0.006, 0.05], [R, 0.058]], 26), 'aluDark');
      s.add(lathe(face, 26), v ? tint('alu', 0xd2d8dc) : 'alu');
      s.add(torus(R, 0.007, 26, 5), 'aluBright', [0, 0.054, 0]);
      // Arm to the receiver head, in front of the dish.
      s.add(tube([[0.38, 0.03, 0], [0.4, 0.07, 0], [0.13, 0.31, 0]], 0.012, 6), 'aluDark');
      s.group([0.1, 0.3, 0], [0, 0, 20], () => {
        s.add(lathe([[0, -0.07], [0.03, -0.065], [0.034, -0.04], [0.02, -0.02], [0.02, 0.03], [0, 0.035]], 12), tint('white', 0xe9e4d6));
        s.box(DARK, 0.03, 0.03, 0.03, [0.012, 0.03, 0]);
      });
      s.add(tube([[0.12, 0.33, 0.01], [0.26, 0.24, 0.025], [0.4, 0.08, 0.02], [0.405, 0.0, 0.03]], 0.005, 4, 3), 'black');
      // Bracket behind.
      s.box('aluDark', 0.12, 0.05, 0.1, [0, -0.085, 0]);
      s.rod('steelLight', 0.025, 0.14, [0, -0.135, 0], [90, 0, 0], 10);
      s.sides((k) => { s.box('aluDark', 0.015, 0.11, 0.05, [k * 0.045, -0.135, 0]); s.rod('steel', 0.01, 0.02, [k * 0.06, -0.14, 0], [0, 0, 90], 6); });
      if (v) for (const [x, z, a] of [[-0.18, 0.1, 30], [-0.1, -0.19, 100]] as const) s.add(softBox(0.07, 0.004, 0.03, 0.002), paint(0xf3f0e4), [x, deep(Math.hypot(x, z)) + 0.004, z], [0, a, 0]);
      else s.box(paint(0x2f6fb5), 0.16, 0.004, 0.05, [-0.15, deep(0.15) + 0.007, 0], [0, 0, -12]);
    },
  },
  roadSign: {
    variants: 3,
    build(s, v) {
      s.add(lathe([[0.024, -0.75], [0.031, -0.75], [0.031, 0.75], [0, 0.752]], 10), 'alu', [-0.1, 0, -0.03], [0, 0, -90]);
      s.group([0.52, 0, 0.012], [0, 0, -90], () => {
        const red = paint(0xd9342b, 0.35), white = paint(0xf8f6ee, 0.35);
        if (v === 0) {
          // Round: end of a speed limit nobody respected.
          s.rod('aluBright', 0.315, 0.012, [0, 0, 0], [90, 0, 0], 26);
          s.rod(red, 0.305, 0.004, [0, 0, 0.007], [90, 0, 0], 26);
          s.rod(white, 0.232, 0.004, [0, 0, 0.009], [90, 0, 0], 24);
          s.add(tube([[-0.13, 0.09, 0], [-0.05, 0.09, 0], [-0.05, 0.0, 0], [-0.11, 0.0, 0], [-0.05, 0.0, 0], [-0.05, -0.09, 0], [-0.13, -0.09, 0]], 0.014, 4), DARK, [0, 0, 0.008], [0, 0, 0], [1, 1, 0.3]);
          s.add(tube([[0.04, 0.09, 0], [0.13, 0.09, 0], [0.13, -0.09, 0], [0.04, -0.09, 0]], 0.014, 4, 0, true), DARK, [0, 0, 0.008], [0, 0, 0], [1, 1, 0.3]);
        } else if (v === 1) {
          // Triangle: a bump ahead.
          const tri = (r: number): V2[] => [90, 210, 330].map((a): V2 => [Math.cos((a * Math.PI) / 180) * r, Math.sin((a * Math.PI) / 180) * r - 0.04]);
          s.add(extrude(tri(0.345), 0.012, 0.002), 'aluBright');
          s.add(extrude(tri(0.33), 0.004, 0), red, [0, 0, 0.007]);
          s.add(extrude(tri(0.225), 0.004, 0), white, [0, 0, 0.0095]);
          s.add(extrude([[-0.11, -0.1], [0.11, -0.1], [0.1, -0.08], [0.05, -0.065], [0.03, -0.02], [0, 0.0], [-0.03, -0.02], [-0.05, -0.065], [-0.1, -0.08]], 0.004, 0), DARK, [0, 0, 0.012]);
        } else {
          // Square: this way.
          s.add(extrude([[-0.21, -0.21], [0.21, -0.21], [0.21, 0.21], [-0.21, 0.21]], 0.012, 0.003), 'aluBright');
          s.box(paint(0x2f6fc0, 0.35), 0.4, 0.4, 0.004, [0, 0, 0.007]);
          s.add(extrude([[-0.04, -0.14], [0.04, -0.14], [0.04, 0.02], [0.11, 0.02], [0, 0.15], [-0.11, 0.02], [-0.04, 0.02]], 0.004, 0), white, [0, 0, 0.011]);
        }
        for (const y of [-0.1, 0.1]) { s.box('aluDark', 0.12, 0.028, 0.02, [0, y, -0.014]); s.rod('steel', 0.009, 0.012, [0.045, y, -0.028], [90, 0, 0], 6); }
      });
      // Its concrete foot, pulled out with it.
      s.add(warp(ball(0.07, 1), (p) => { p.x *= 1.15; p.multiplyScalar(0.8 + 0.12 * Math.sin(p.y * 80 + p.z * 60)); }, 0), tint('cream', 0xaaa195), [-0.8, 0, -0.03], [0, 0, 0], [1, 0.62, 0.62]);
    },
  },
  keg: {
    variants: 2,
    build(s, v) {
      s.add(lathe([[0, -0.15], [0.13, -0.16], [0.172, -0.145], [0.188, -0.1], [0.19, -0.075], [0.204, -0.06], [0.19, -0.045], [0.192, 0.045], [0.205, 0.06], [0.19, 0.075], [0.188, 0.1], [0.172, 0.145], [0.13, 0.16], [0, 0.165]], 22), 'alu');
      s.sides((k) => s.add(lathe([[0.158, 0.13], [0.176, 0.13], [0.176, 0.2], [0.166, 0.21], [0.156, 0.2], [0.158, 0.13]], 22), 'aluDark', [0, 0, 0], [k > 0 ? 0 : 180, 0, 0]));
      // Hand holes in the top collar, the valve, a painted ring.
      for (let i = 0; i < 3; i++) s.group([0, 0.17, 0], [0, i * 120, 0], () => s.box(DARK, 0.005, 0.026, 0.1, [0.175, 0, 0]));
      s.rod('steelLight', 0.032, 0.03, [0, 0.175, 0], [0, 0, 0], 12);
      s.rod(DARK, 0.018, 0.034, [0, 0.176, 0], [0, 0, 0], 8);
      s.add(lathe([[0.1935, -0.03], [0.1945, 0.03]], 22), paint(v ? 0x2f8f6a : 0xc2503c));
      s.box('cream', 0.11, 0.05, 0.004, [0, 0, 0.195]);
    },
  },
  coffeePot: {
    variants: 2,
    build(s, v) {
      // Eight flat sides, tight waist, spout and black handle.
      const facets = (pts: V2[], ink: Ink) => s.add(warp(lathe(pts, 8), () => {}, 25), ink);
      facets([[0, -0.115], [0.066, -0.115], [0.062, -0.095], [0.05, -0.012], [0.052, 0.0]], 'aluDark');
      facets([[0.052, 0.0], [0.05, 0.01], [0.064, 0.085], [0.06, 0.088], [0, 0.088]], v ? paint(0xd9442f, 0.3) : 'aluBright');
      facets([[0.062, 0.088], [0.05, 0.1], [0.02, 0.108], [0, 0.108]], 'alu');
      s.rod(DARK, 0.011, 0.022, [0, 0.116, 0], [0, 0, 0], 8);
      s.add(torus(0.052, 0.004, 16, 4), 'aluDark', [0, 0, 0]);
      s.add(extrude([[-0.02, -0.03], [0.012, 0.02], [-0.02, 0.02]], 0.03, 0.003), 'aluBright', [-0.066, 0.066, 0], [0, 180, 0]);
      s.add(tube([[0.055, 0.078, 0], [0.115, 0.082, 0], [0.122, 0.06, 0], [0.108, -0.01, 0]], 0.0095, 6), 'black');
      s.rod('brass', 0.008, 0.012, [0, -0.07, 0.06], [90, 0, 0], 6);
    },
  },
  ventDuct: {
    build(s) {
      // Flexible foil hose: a tube whose radius goes up and down.
      const path: V3[] = [];
      for (let i = 0; i <= 44; i++) {
        const t = i / 44, x = -0.57 + t * 1.09;
        path.push([x, t < 0.55 ? 0 : 0.92 * (t - 0.55) ** 1.45, 0.012 * Math.sin(t * 9)]);
      }
      s.add(tube(path, (t) => (Math.round(t * 44) % 2 ? 0.113 : 0.099), 12), 'aluBright');
      const end = path[44];
      s.rod(DARK, 0.09, 0.006, [-0.573, 0, 0], [0, 0, 90], 12);
      s.add(lathe([[0.1, -0.03], [0.118, -0.03], [0.118, 0.02], [0.1, 0.02]], 14), 'aluDark', [-0.54, 0, 0], [0, 0, 90]);
      s.group(end, [0, 0, -54], () => {
        s.rod(DARK, 0.09, 0.006, [0, 0.003, 0], [0, 0, 0], 12);
        s.add(lathe([[0.1, -0.025], [0.118, -0.02], [0.122, 0.0], [0.108, 0.004]], 14), 'aluDark', [0, 0, 0]);
      });
      s.add(lathe([[0.1155, -0.035], [0.1155, 0.035]], 12), 'tape', [-0.12, 0, 0], [0, 0, 90]);
      s.box('steel', 0.05, 0.025, 0.025, [-0.54, 0.12, 0]);
    },
  },

  // --- Copper -------------------------------------------------------------------------------------------------
  copperCauldron: {
    build(s) {
      // Hammered jam pan: outside, rim, darker inside.
      s.add(warp(lathe([[0, -0.115], [0.15, -0.112], [0.185, -0.095], [0.205, -0.05], [0.222, 0.095]], 22), (p) => {
        const a = Math.atan2(p.z, p.x), k = 1 + 0.008 * Math.sin(a * 11) * Math.sin(p.y * 60);
        p.x *= k; p.z *= k;
      }, 40), 'copper');
      s.add(torus(0.225, 0.011, 24, 6), 'copperLight', [0, 0.1, 0]);
      s.add(lathe([[0.22, 0.1], [0.198, -0.045], [0.178, -0.085], [0.145, -0.1], [0, -0.103]], 22), 'copperDark');
      s.sides((k) => {
        s.add(tube([[k * 0.215, 0.07, -0.05], [k * 0.25, 0.078, -0.035], [k * 0.25, 0.078, 0.035], [k * 0.215, 0.07, 0.05]], 0.01, 6), 'brass');
        for (const z of [-0.055, 0.055]) s.rod('brass', 0.016, 0.01, [k * 0.214, 0.066, z], [0, 0, 90], 7);
      });
      s.add(warp(lathe([[0, 0], [0.12, 0], [0.14, 0.004]].reverse() as V2[], 14), (p) => { p.x *= 1 + 0.15 * Math.sin(p.z * 30); }), 'verdigris', [0.02, -0.098, 0.01]);
    },
  },
  tapSet: {
    variants: 2,
    build(s, v) {
      // Old mixer tap: brass body, swan neck, two cross handles, copper tails.
      s.add(lathe([[0, -0.13], [0.026, -0.13], [0.03, -0.1], [0.024, -0.06], [0.024, 0.06], [0.03, 0.1], [0.026, 0.13], [0, 0.13]], 12), 'copperLight', [0, 0, 0], [0, 0, 90]);
      s.add(tube([[0, 0.02, 0], [0, 0.11, 0], [0, 0.18, 0.02], [0, 0.205, 0.08], [0, 0.18, 0.14], [0, 0.13, 0.148]], 0.0145, 8, 2), 'copperLight');
      s.rod('brass', 0.024, 0.03, [0, 0.035, 0], [0, 0, 0], 8);
      s.rod('brass', 0.019, 0.022, [0, 0.128, 0.148], [0, 0, 0], 8);
      s.sides((k) => {
        s.group([k * 0.115, 0, 0.0], [90, 0, 0], () => {
          s.rod('copper', 0.02, 0.05, [0, 0.022, 0], [0, 0, 0], 9);
          for (const a of [25, 115]) s.group([0, 0.042, 0], [0, a, 0], () => s.box(v ? 'white' : 'brass', 0.072, 0.013, 0.015));
          s.rod(paint(k > 0 ? 0xd9342b : 0x2f7fd0), 0.011, 0.012, [0, 0.05, 0], [0, 0, 0], 8);
        });
        s.add(tube([[k * 0.1, -0.02, 0], [k * 0.1, -0.09, 0], [k * (v ? 0.085 : 0.1), -0.165, 0.008]], 0.011, 7), 'copper');
        s.rod('brass', 0.021, 0.022, [k * 0.1, -0.04, 0], [0, 0, 0], 6);
      });
    },
  },
  heatCoil: {
    build(s) {
      const path: V3[] = [], turns = 6.5, n = 96;
      for (let i = 0; i <= n; i++) {
        const t = i / n, a = t * turns * TAU;
        path.push([Math.cos(a) * 0.15, -0.185 + t * 0.37, Math.sin(a) * 0.15]);
      }
      s.add(tube(path, 0.0175, 6), 'copper');
      const e = path[n];
      s.add(tube([path[0], [0.15, -0.2, -0.05], [0.12, -0.205, -0.09]], 0.0175, 6), 'copperLight');
      s.add(tube([e, [e[0] * 0.8, 0.205, e[2] - 0.03], [e[0] * 0.3, 0.21, e[2] - 0.04]], 0.0175, 6), 'copperLight');
      s.rod('brass', 0.026, 0.03, [0.12, -0.2, -0.1], [90, 0, 35], 6);
      // Two flat bars keep the turns apart.
      for (const a of [40, 220]) s.group([0, 0, 0], [0, a, 0], () => { s.box('copperDark', 0.01, 0.4, 0.026, [0.129, 0, 0]); for (let i = 0; i < 3; i++) s.rod('verdigris', 0.009, 0.014, [0.122, -0.14 + i * 0.14, 0], [0, 0, 90], 6); });
    },
  },

  // --- Waste --------------------------------------------------------------------------------------------------
  suitcase: {
    variants: 3,
    build(s, v) {
      const skin = tint('cream', pick([0xa86a3c, 0x9c4b48, 0x7d8a52], v), { wear: -0.45, rough: 0.6 }), dk = shade(skin, 0.68);
      s.add(softBox(0.6, 0.4, 0.1, 0.028), skin, [0, 0, 0.048]);
      s.add(softBox(0.6, 0.4, 0.1, 0.028), shade(skin, 0.94), [0, 0, -0.048]);
      s.box(dk, 0.604, 0.404, 0.012, [0, 0, 0]);
      // Straps, corners, locks, handle.
      for (const x of [-0.17, 0.17]) { s.box(dk, 0.036, 0.408, 0.204, [x, 0, 0], [0, 0, 0], 0.006); s.box('brass', 0.046, 0.036, 0.006, [x, 0.09, 0.105]); }
      s.sides((k) => s.sides((q) => s.sides((z) => s.add(softBox(0.075, 0.075, 0.05, 0.02), dk, [k * 0.268, q * 0.168, z * 0.079]))));
      for (const x of [-0.09, 0.09]) s.box('brass', 0.04, 0.02, 0.045, [x, 0.2, 0]);
      s.add(tube([[-0.075, 0.2, 0], [-0.065, 0.245, 0], [0.065, 0.245, 0], [0.075, 0.2, 0]], 0.012, 6), dk);
      // Souvenirs of its travels.
      const st = (x: number, y: number, c: number, a: number, round = false) => {
        s.group([x, y, 0.0995], [0, 0, a], () => {
          if (round) { s.rod(paint(c), 0.045, 0.003, [0, 0, 0], [90, 0, 0], 14); s.rod('cream', 0.03, 0.004, [0, 0, 0], [90, 0, 0], 12); s.rod(paint(c), 0.014, 0.005, [0, 0, 0], [90, 0, 0], 8); }
          else { s.box('cream', 0.1, 0.065, 0.003); s.box(paint(c), 0.09, 0.03, 0.004, [0, -0.01, 0]); s.rod(paint(0xf2b632), 0.011, 0.0045, [0.022, 0.016, 0], [90, 0, 0], 8); }
        });
      };
      if (v !== 1) st(-0.05, 0.07, 0x2f8fd0, 12);
      st(0.06, -0.08, 0xd9442f, -8, true);
      if (v !== 0) st(-0.235, -0.04, 0x3f9a6d, -16, true);
      // A sock caught in the closing.
      s.add(softBox(0.07, 0.11, 0.022, 0.01, [1, 2, 1], (p) => { if (p.y < -0.02) p.x -= 0.02; }), paint(0xf0b429, 0.9), [-0.02, -0.225, 0], [0, 0, 6], [1, 0.5, 1]);
    },
  },
  gardenGnome: {
    variants: 3,
    build(s, v) {
      const coat = cloth(pick([0x4f86b5, 0x5a9a56, 0xc98a35], v)), hat = cloth(pick([0xd9442f, 0xc23b52, 0x3f8f7a], v));
      const skin = tint('cream', 0xf0b48c, { wear: -0.2 }), beard = tint('cream', 0xf8f3e6);
      s.rod(cloth(0x7fa05a), 0.14, 0.04, [0, -0.28, 0], [0, 0, 0], 18);
      s.sides((k) => s.add(ball(0.055, 1), cloth(0x5b4030), [k * 0.055, -0.235, 0.045], [0, 0, 0], [0.9, 0.7, 1.4]));
      s.add(lathe([[0.06, -0.24], [0.112, -0.2], [0.13, -0.13], [0.12, -0.05], [0.085, 0.02], [0, 0.05]], 16), coat);
      s.add(torus(0.128, 0.012, 16, 5), cloth(0x4a352a), [0, -0.13, 0]);
      s.box('brass', 0.045, 0.036, 0.016, [0, -0.13, 0.134]);
      s.add(ball(0.083, 2), skin, [0, 0.06, 0]);
      s.add(warp(lathe([[0, -0.17], [0.03, -0.13], [0.066, -0.05], [0.08, 0.02], [0.05, 0.05], [0, 0.05]], 12), (p) => { p.x *= 1 + 0.1 * Math.sin(p.y * 90); p.z *= 0.55; }), beard, [0, 0.03, 0.06], [-12, 0, 0]);
      s.add(ball(0.024, 1), shade(skin, 0.92), [0, 0.072, 0.104]);
      s.sides((k) => {
        s.add(ball(0.01, 1), 'black', [k * 0.03, 0.098, 0.084]);
        s.add(tube([[k * 0.095, 0.0, 0], [k * 0.135, -0.05, 0.03], [k * 0.12, -0.1, 0.075]], 0.026, 6, 2), coat);
        s.add(ball(0.027, 1), skin, [k * 0.116, -0.105, 0.085]);
      });
      // Pointed hat, bent for one of them; what he holds: a fishing rod's stump, a daisy, a lantern gone dark.
      s.add(warp(lathe([[0.096, -0.01], [0.098, 0.012], [0.08, 0.035], [0.045, 0.1], [0.02, 0.145], [0, 0.165]], 14), (p) => { p.x += p.y > 0.05 ? (p.y - 0.05) ** 2 * (v === 1 ? 5 : 1.5) : 0; }), hat, [0, 0.105, 0]);
      if (v === 0) s.bar('wood', [0.116, -0.2, 0.095], [0.116, 0.1, 0.1], 0.008, 5);
      if (v === 1) { s.bar(cloth(0x5a9a56), [0.116, -0.16, 0.1], [0.116, 0.01, 0.1], 0.005, 4); s.rod('white', 0.028, 0.008, [0.116, 0.02, 0.104], [70, 0, 0], 8); s.rod('amber', 0.011, 0.012, [0.116, 0.021, 0.106], [70, 0, 0], 8); }
      if (v === 2) { s.rod(DARK, 0.024, 0.055, [0.116, -0.165, 0.1], [0, 0, 0], 8); s.add(torus(0.014, 0.004, 9, 4), DARK, [0.116, -0.13, 0.1], [90, 0, 0]); }
    },
  },
  skateboard: {
    variants: 3,
    build(s, v) {
      const art = paint(pick([0xe0573f, 0x3f9ac0, 0x9a5fb0], v)), wheel = paint(pick([0xf0b429, 0xf3ead6, 0x66c06a], v));
      const board = (w: number, h: number, d: number, dy: number) => softBox(w, h, d, h * 0.45, [10, 1, 2], (p) => {
        // Round ends, nose and tail kicked up.
        const e = Math.abs(p.x) / (w / 2);
        if (e > 0.72) p.z *= Math.sqrt(Math.max(0.12, 1 - ((e - 0.72) / 0.28) ** 2 * 0.86));
        if (e > 0.66) p.y += (e - 0.66) * 0.1;
        p.y += dy + Math.abs(p.z) * 0.05;
      });
      s.add(board(0.78, 0.014, 0.2, 0), 'woodPale', [0, 0.02, 0]);
      s.add(board(0.776, 0.006, 0.196, 0), tint('black', 0x4a443f, { rough: 0.95 }), [0, 0.029, 0]);
      s.add(board(0.6, 0.004, 0.13, 0), art, [0, 0.0115, 0]);
      s.sides((k) => {
        s.group([k * 0.22, 0, 0], [0, 0, 0], () => {
          s.box('steelLight', 0.075, 0.014, 0.05, [0, 0.004, 0]);
          s.add(tube([[0, -0.01, -0.02], [0, -0.03, 0], [0, -0.01, 0.02]], 0.014, 6), 'steel');
          s.rod('steel', 0.011, 0.15, [0, -0.042, 0], [90, 0, 0], 8);
          // One wheel is missing on the third.
          s.sides((z) => { if (v === 2 && k > 0 && z > 0) return; s.rod(wheel, 0.029, 0.034, [0, -0.046, z * 0.068], [90, 0, 0], 12, 0.008); s.rod(DARK, 0.011, 0.036, [0, -0.046, z * 0.068], [90, 0, 0], 8); });
        });
        for (const x of [-0.022, 0.022]) for (const z of [-0.018, 0.018]) s.rod('steelLight', 0.004, 0.003, [k * 0.22 + x, 0.0335, z], [0, 0, 0], 5);
      });
      s.add(extrude([[-0.05, -0.012], [0.0, -0.03], [-0.005, -0.006], [0.05, 0.004], [0.0, 0.034], [0.006, 0.01]], 0.003, 0), paint(0xf3ead6), [0.05, 0.0335, 0], [-90, 0, 20]);
    },
  },
  teddyBear: {
    variants: 3,
    build(s, v) {
      const fur = tint('cream', pick([0xc08a50, 0x9a6a48, 0xd9b98c], v), { wear: -0.9, rough: 1 }), pale = tint('cream', 0xf0ddba, { wear: -0.6 });
      const fuzzy = (r: number) => ball(r, 2, (p) => p.multiplyScalar(1 + 0.03 * Math.sin(p.x * 160) * Math.sin(p.y * 140 + p.z * 120)));
      s.add(fuzzy(0.155), fur, [0, -0.1, 0], [0, 0, 0], [1, 1.12, 0.92]);
      s.add(ball(0.11, 2), pale, [0, -0.1, 0.062], [0, 0, 0], [0.9, 1.1, 0.8]);
      s.group([0, 0.15, 0.01], [0, 0, v === 1 ? 10 : -5], () => {
        s.add(fuzzy(0.13), fur, [0, 0, 0], [0, 0, 0], [1.06, 0.98, 0.96]);
        s.add(ball(0.056, 1), pale, [0, -0.03, 0.1], [0, 0, 0], [1.1, 0.85, 0.75]);
        s.add(ball(0.02, 1), 'black', [0, -0.012, 0.142], [0, 0, 0], [1.3, 0.8, 0.8]);
        s.bar('black', [0, -0.025, 0.143], [0, -0.05, 0.138], 0.003, 4);
        s.sides((k) => {
          s.add(ball(0.05, 1), fur, [k * 0.1, 0.095, -0.005], [0, 0, 0], [1, 1, 0.55]);
          s.add(ball(0.032, 1), pale, [k * 0.1, 0.095, 0.016], [0, 0, 0], [1, 1, 0.45]);
          // A button instead of an eye.
          if (v === 1 && k > 0) { s.rod(paint(0xd9442f), 0.021, 0.008, [0.047, 0.026, 0.119], [80, 0, -20], 10); s.sides((q) => s.rod('black', 0.004, 0.01, [0.047 + q * 0.007, 0.028, 0.122], [80, 0, -20], 5)); }
          else s.add(ball(0.0135, 0), 'black', [k * 0.047, 0.026, 0.115]);
        });
      });
      s.sides((k) => {
        s.add(tube([[k * 0.115, 0.0, 0.02], [k * 0.175, -0.05, 0.05], [k * 0.17, -0.12, 0.09]], (t) => 0.043 + t * 0.008, 8, 2), fur);
        s.add(ball(0.05, 1), fur, [k * 0.168, -0.125, 0.093]);
        s.add(tube([[k * 0.075, -0.2, 0.0], [k * 0.12, -0.215, 0.13]], 0.055, 8), fur);
        s.add(ball(0.06, 1), fur, [k * 0.125, -0.21, 0.145], [0, 0, 0], [0.95, 1.05, 0.8]);
        s.add(ball(0.036, 1), pale, [k * 0.128, -0.21, 0.178], [0, 0, 0], [1, 1.1, 0.45]);
      });
      // Bow tie, and stuffing coming out of a seam.
      const bow = paint(pick([0xd9442f, 0x2f8fd0, 0x3f9a6d], v), 0.8);
      s.sides((k) => s.add(softBox(0.07, 0.055, 0.022, 0.01, [1, 1, 1], (p) => { p.y *= 0.55 + Math.max(0, k * p.x + 0.035) * 9; }), bow, [k * 0.038, 0.028, 0.135], [-10, 0, 0]));
      s.add(ball(0.014, 0), shade(bow, 0.8), [0, 0.028, 0.142]);
      s.add(ball(0.026, 1, (p) => p.multiplyScalar(0.9 + 0.2 * Math.sin(p.x * 300))), 'white', [-0.142, -0.13, 0.03]);
    },
  },
  toilet: {
    variants: 2,
    build(s, v) {
      const china = tint('cream', v ? 0xe9cfc0 : 0xf6f1e4, { rough: 0.18, wear: -0.15 }), lid = v ? 'wood' : tint('cream', 0xe2dac6, { rough: 0.35 });
      // Foot, bowl, open seat, water tank.
      s.add(softBox(0.22, 0.32, 0.36, 0.05, [1, 3, 1], (p) => { const t = (p.y + 0.16) / 0.32; const k = 1 - 0.32 * Math.sin(t * Math.PI) + 0.1 * t; p.x *= k; p.z = p.z * (0.84 + 0.16 * t) + 0.015 * t; }), china, [0, -0.225, 0]);
      const oval = (pts: V2[], ink: Ink, y = 0) => s.add(warp(lathe(pts, 20), (p) => { p.z *= p.z > 0 ? 1.12 : 0.9; }, 45), ink, [0, y, 0.06]);
      oval([[0.06, -0.13], [0.13, -0.08], [0.178, 0.0], [0.188, 0.04], [0.18, 0.05], [0.14, 0.05], [0.125, 0.02], [0.08, -0.06], [0, -0.075]], china);
      s.add(lathe([[0, 0], [0.085, 0]].reverse() as V2[], 14), tint('glass', 0x5f97a0, { metal: 0.1 }), [0, -0.045, 0.06]);
      oval([[0.125, 0.052], [0.19, 0.052], [0.192, 0.062], [0.182, 0.068], [0.128, 0.066], [0.125, 0.052]], lid);
      s.add(warp(lathe([[0, -0.008], [0.182, -0.008], [0.186, 0], [0.18, 0.008], [0, 0.01]], 20), (p) => { p.z *= p.z > 0 ? 1.12 : 0.9; }, 45), lid, [0, 0.235, -0.085], [-84, 0, 0]);
      s.add(softBox(0.4, 0.31, 0.165, 0.035), china, [0, 0.19, -0.215]);
      s.add(softBox(0.42, 0.035, 0.18, 0.015), shade(china, 0.97), [0, 0.36, -0.215]);
      s.rod('chrome', 0.026, 0.014, [0, 0.38, -0.215], [0, 0, 0], 12);
      s.rod(DARK, 0.045, 0.02, [0, -0.2, -0.185], [90, 0, 0], 12);
      s.sides((k) => s.rod('steelLight', 0.012, 0.012, [k * 0.075, -0.375, 0.1], [0, 0, 0], 6));
      // A chip out of the tank's corner, and a crack from it.
      s.add(tube([[0.19, 0.3, -0.128], [0.13, 0.24, -0.1305], [0.15, 0.17, -0.1315], [0.09, 0.1, -0.1315]], 0.0035, 4), tint('cream', 0x7a6a58));
    },
  },
  parasol: {
    variants: 3,
    build(s, v) {
      const a = cloth(pick([0xe0573f, 0x3f9a8a, 0xe8b93a], v)), b = tint('cream', 0xf6eedb);
      // Closed: striped folds gathered around the pole, tied up.
      s.group([0, 0, 0], [0, 0, -90], () => {
        const prof: V2[] = [[0.03, -0.2], [0.082, -0.2], [0.086, -0.12], [0.07, 0.1], [0.052, 0.14], [0.062, 0.2], [0.062, 0.45], [0.045, 0.68], [0.02, 0.84], [0, 0.86]];
        const fold = (p: { x: number; y: number; z: number }) => {
          const an = Math.atan2(p.z, p.x), k = 1 + 0.13 * Math.cos(an * 8) * Math.min(1, (0.86 - p.y) * 3);
          p.x *= k; p.z *= k;
        };
        for (let i = 0; i < 8; i++) s.group([0, 0, 0], [0, (i * 360) / 8, 0], () => s.add(warp(lathe(prof, 4, TAU / 8), fold, 60), i % 2 ? a : b));
        // Scalloped edge.
        for (let i = 0; i < 8; i++) s.group([0, 0, 0], [0, (i + 0.5) * 45, 0], () => s.add(softBox(0.012, 0.07, 0.05, 0.005), i % 2 ? b : a, [0.079, -0.215, 0], [0, 0, 4]));
        s.add(torus(0.056, 0.009, 14, 5), 'woodDark', [0, 0.14, 0]);
        s.add(lathe([[0, -1.02], [0.02, -1.02], [0.02, -0.1], [0, -0.1]], 9), 'wood');
        s.rod('brass', 0.024, 0.06, [0, -0.62, 0], [0, 0, 0], 9);
        s.add(ball(0.022, 1), 'wood', [0, 0.87, 0]);
      });
    },
  },
  guitar: {
    variants: 3,
    build(s, v) {
      const top = tint('wood', pick([0xe0a255, 0xc4532e, 0x8f5a34], v), { rough: 0.3, wear: -0.2 }), side = tint('walnut', 0x7a4a2a);
      // Body outline: two rounded bouts and a waist, along X.
      const out: V2[] = [], n = 26;
      for (let i = 0; i < n; i++) {
        const t = (i / n) * TAU, x = Math.cos(t), r = 0.128 + 0.05 * (0.5 - 0.5 * x) - 0.032 * Math.exp(-((x - 0.12) ** 2) / 0.05);
        out.push([-0.26 + x * 0.225, Math.sin(t) * r * 1.0]);
      }
      s.add(extrude(out, 0.082, 0.006), side);
      const small = out.map(([x, y]): V2 => [-0.26 + (x + 0.26) * 0.97, y * 0.96]);
      s.add(extrude(small, 0.006, 0.002), top, [0, 0, 0.042]);
      s.rod(DARK, 0.046, 0.003, [-0.2, 0, 0.0455], [90, 0, 0], 18);
      s.add(torus(0.052, 0.005, 20, 4), 'cream', [-0.2, 0, 0.0455], [90, 0, 0], [1, 0.4, 1]);
      s.box('woodDark', 0.024, 0.13, 0.012, [-0.36, 0, 0.049]);
      // Neck, frets, head with its pegs; the strings hang loose.
      s.box('woodDark', 0.42, 0.045, 0.014, [0.09, 0, 0.049]);
      s.box('wood', 0.3, 0.038, 0.024, [0.15, 0, 0.034]);
      for (let i = 0; i < 9; i++) s.box('brass', 0.004, 0.045, 0.003, [-0.06 + i * 0.038 - i * i * 0.0006, 0, 0.0565]);
      s.group([0.38, 0, 0.034], [0, 9, 0], () => {
        s.box('wood', 0.17, 0.062, 0.02, [0.05, 0, 0], [0, 0, 0], 0.005);
        s.sides((k) => { for (let i = 0; i < 3; i++) { s.rod('steelLight', 0.005, 0.03, [0.0 + i * 0.045, k * 0.04, 0], [0, 0, 0], 5); s.box('cream', 0.018, 0.012, 0.014, [0.0 + i * 0.045, k * 0.055, 0]); } });
      });
      for (let i = 0; i < 3; i++) s.bar('steelLight', [-0.355, -0.014 + i * 0.014, 0.058], [0.34, -0.012 + i * 0.012, 0.06], 0.0015, 3);
      s.add(tube([[-0.355, 0.03, 0.058], [-0.2, 0.06, 0.09], [-0.05, 0.1, 0.075], [0.04, 0.05, 0.08], [0.1, 0.075, 0.07]], 0.0018, 3, 4), 'steelLight');
      if (v === 1) s.add(extrude([[0, 0.03], [0.008, 0.01], [0.03, 0.01], [0.013, -0.004], [0.018, -0.026], [0, -0.013], [-0.018, -0.026], [-0.013, -0.004], [-0.03, 0.01], [-0.008, 0.01]], 0.003, 0), paint(0xf0b429), [-0.42, 0.08, 0.0465]);
      if (v === 2) s.add(extrude([[-0.05, -0.02], [0.03, -0.04], [0.05, 0.0], [0.0, 0.03], [-0.04, 0.02]], 0.004, 0), 'black', [-0.4, -0.08, 0.0455]);
    },
  },
};
