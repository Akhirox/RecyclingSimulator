import * as THREE from 'three';
import type { ItemId } from '../data/items';
import type { FindId } from '../data/findShapes';
import type { CompositeId } from '../data/composites';
import { FIND_MODELS } from './findModels';
import { COMPOSITE_MODELS } from './compositeModels';
import { VARIETY_MODELS, type VarietyId } from './varietyModels';
import { Sculpt, sculptMaterial, shade, tint, type Ink } from '../render/sculpt';
import { ball, bevelBox, extrude, lathe, rng, rod, sheet, softBox, torus, tube, warp, type V2, type V3 } from '../render/geometry';

/**
 * Visible shapes of the items (GDD § 5.2 and § 10): each kind is sculpted here as one mesh, inside the colliders given by
 * `parts` in data/items.ts. Some kinds have variants (colors, details), picked per instance.
 * Color code: whatever its accents, an item is mostly blue-grey (steel), bright silver (aluminium), vivid orange (copper)
 * or a warm, matte, clearly non-metal color (waste).
 */
export interface ItemModel {
  variants?: number;
  /** `damage`: 0 whole, 1 cracked, 2 nearly broken (composites only, GDD § 5.6). */
  build(s: Sculpt, variant: number, damage?: number): void;
}

const TAU = Math.PI * 2;
const pick = <T>(list: readonly T[], i: number): T => list[i % list.length];

/** Drinks can standing on Y. */
function can(s: Sculpt, ink: Ink, at: V3, rot: V3): void {
  s.group(at, rot, () => {
    s.add(lathe([[0, -0.055], [0.026, -0.058], [0.033, -0.046], [0.033, 0.044], [0.025, 0.058], [0, 0.054]], 7), 'aluBright');
    s.add(lathe([[0.0342, -0.034], [0.0342, 0.032]], 7), ink);
  });
}

/** Bag: turned profile gathered into folds towards its neck. `fold` deepens the creases. */
function bag(profile: V2[], seg: number, sx: number, sz: number, fold: number, seed: number): THREE.BufferGeometry {
  const top = profile[profile.length - 1][1], r = rng(seed), ph = [r() * TAU, r() * TAU, r() * TAU];
  return warp(lathe(profile, seg), (v) => {
    const a = Math.atan2(v.z, v.x), t = THREE.MathUtils.clamp(v.y / top, 0, 1);
    const k = 1 + fold * (0.25 + t) * Math.sin(a * 7 + ph[0] + v.y * 5) + 0.05 * Math.sin(a * 3 + ph[1]) * Math.sin(v.y * 14 + ph[2]) + fold * 0.35 * Math.sin(a * 11 + v.y * 23);
    v.x *= k * sx;
    v.z *= k * sz;
  });
}

/** Pressed metal: crushed sheets in layers, held by two straps. */
const baleModel = (main: Ink, light: Ink, dark: Ink): ItemModel => ({
  variants: 3,
  build(s, v) {
    const r = rng(31 + v);
    s.box(dark, 0.53, 0.35, 0.41);
    for (let l = 0; l < 7; l++) {
      const y = -0.165 + l * 0.055;
      s.box(l % 2 ? main : light, 0.555 - r() * 0.02, 0.046, 0.435 - r() * 0.02, [(r() - 0.5) * 0.012, y, (r() - 0.5) * 0.012], [(r() - 0.5) * 3, (r() - 0.5) * 2, (r() - 0.5) * 3]);
      for (let i = 0; i < 3; i++) s.box(i % 2 ? dark : light, 0.07 + r() * 0.1, 0.05, 0.03, [(r() - 0.5) * 0.4, y, (r() < 0.5 ? -1 : 1) * 0.207], [r() * 40, 0, (r() - 0.5) * 30]);
    }
    for (const x of [-0.14, 0.14]) {
      s.box('iron', 0.035, 0.392, 0.45, [x, 0, 0]);
      s.box('steelLight', 0.05, 0.02, 0.06, [x, 0.195, 0.05]);
    }
  },
});

const BASE_MODELS: Record<Exclude<ItemId, FindId | CompositeId | VarietyId>, ItemModel> = {
  baleSteel: baleModel('steel', 'steelLight', 'steelDark'),
  baleAluminium: baleModel('alu', 'aluBright', 'alu'),
  baleCopper: baleModel('copper', 'copperLight', 'copperDark'),
  // --- Steel ---------------------------------------------------------------------------------------------------
  beam: {
    variants: 2,
    build(s, v) {
      const web = 0.022;
      const I: V2[] = [
        [-0.1, -0.12], [0.1, -0.12], [0.1, -0.088], [web + 0.022, -0.08], [web, -0.055], [web, 0.055], [web + 0.022, 0.08], [0.1, 0.088], [0.1, 0.12],
        [-0.1, 0.12], [-0.1, 0.088], [-web - 0.022, 0.08], [-web, 0.055], [-web, -0.055], [-web - 0.022, -0.08], [-0.1, -0.088],
      ];
      s.add(extrude(I, 1.6, 0.006), 'steel', [0, 0, 0], [0, 90, 0]);
      for (const x of [-0.62, -0.5]) for (const z of [-1, 1]) s.rod('steelDark', 0.022, 0.012, [x, 0, z * (web + 0.004)], [90, 0, 0], 8);
      if (v === 1) {
        // A welded end plate with its bolts.
        s.box('steelLight', 0.03, 0.26, 0.22, [0.79, 0, 0]);
        for (const y of [-0.085, 0.085]) for (const z of [-0.07, 0.07]) s.rod('rust', 0.017, 0.03, [0.81, y, z], [0, 0, 90], 6);
      } else {
        s.box('rust', 0.16, 0.012, 0.19, [0.3, 0.121, 0]);
      }
    },
  },
  crumpledSheet: {
    variants: 2,
    build(s, v) {
      const nx = 12, nz = 8, r = rng(11 + v * 5);
      const bump = Array.from({ length: (nx + 1) * (nz + 1) }, () => r() - 0.5);
      s.add(sheet(nx, nz, 0.014, (u, w) => {
        const x = u * 0.92, i = Math.round((u + 0.5) * nx), j = Math.round((w + 0.5) * nz), b = bump[i * (nz + 1) + j];
        const tent = x < 0 ? (x + 0.22) * 0.32 : 0.03 - (x - 0.22) * 0.25;
        const wave = v === 0 ? (i % 2 ? 0.016 : -0.016) : 0;
        return [x + b * 0.03, tent + wave + b * 0.055, w * 0.7 + bump[(i * 7 + j * 3) % bump.length] * 0.03];
      }), { ...shade('steel', v ? 1.1 : 1), wear: 0.6 });
      s.add(tube([[-0.44, -0.03, -0.3], [-0.2, 0.05, -0.33], [0.05, 0.1, -0.34], [0.4, 0.02, -0.33]], 0.012, 5, 3), 'steelLight');
      for (const [x, z] of [[-0.38, 0.25], [0.36, 0.22], [0.33, -0.2]]) s.rod('rust', 0.02, 0.02, [x, x < 0 ? -0.02 : 0.02, z], [0, 0, x < 0 ? 18 : -14], 6);
    },
  },
  drum: {
    variants: 3,
    build(s, v) {
      const r = 0.2;
      s.add(warp(lathe([
        [0, -0.235], [r - 0.025, -0.235], [r - 0.02, -0.25], [r + 0.008, -0.25], [r + 0.008, -0.232], [r - 0.004, -0.222], [r - 0.004, -0.1], [r + 0.012, -0.085],
        [r - 0.004, -0.07], [r - 0.004, 0.07], [r + 0.012, 0.085], [r - 0.004, 0.1], [r - 0.004, 0.222], [r + 0.008, 0.232], [r + 0.008, 0.25], [r - 0.02, 0.25], [r - 0.025, 0.235], [0, 0.235],
      ], 20), (p) => {
        // A dent in its side.
        const d = Math.hypot(p.x - 0.16, p.y - 0.02, p.z - 0.12);
        if (d < 0.14) { const k = 1 - 0.16 * (1 - d / 0.14); p.x *= k; p.z *= k; }
      }, 40), { ...shade('steel', pick([1, 0.86, 1.12], v)), wear: 0.45 });
      s.add(lathe([[r + 0.001, 0.115], [r + 0.001, 0.2]], 20), tint('steel', pick([0xf2b632, 0xf0ece0, 0xe2603c], v), { wear: 0.5 }));
      s.rod('steelLight', 0.032, 0.025, [0.11, 0.245, 0], [0, 0, 0], 8);
      s.rod('steelLight', 0.018, 0.02, [-0.12, 0.243, 0.03], [0, 0, 0], 6);
    },
  },
  bikeWheel: {
    build(s) {
      s.group([0, 0, 0], [90, 0, 0], () => {
        s.add(torus(0.343, 0.021, 26, 6), 'rubber');
        s.add(lathe([[0.3, -0.016], [0.33, -0.022], [0.33, 0.022], [0.3, 0.016], [0.3, -0.016]], 26), 'steelLight');
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * TAU, e = i % 2 ? 0.035 : -0.035, b = a + (i % 4 < 2 ? 0.5 : -0.5);
          s.bar('steelLight', [Math.cos(b) * 0.03, e, Math.sin(b) * 0.03], [Math.cos(a) * 0.305, 0, Math.sin(a) * 0.305], 0.004, 3);
        }
        s.rod('steel', 0.03, 0.1, [0, 0, 0], [0, 0, 0], 10);
        s.rod('steelDark', 0.055, 0.012, [0, 0.036, 0], [0, 0, 0], 12);
        s.rod('steelLight', 0.012, 0.15, [0, 0, 0], [0, 0, 0], 6);
        s.box({ ...shade('amber', 1), glow: 0.05 }, 0.05, 0.02, 0.028, [0.2, 0, 0.02]);
      });
    },
  },
  radiator: {
    build(s) {
      for (let i = 0; i < 11; i++) s.box('steelLight', 0.074, 0.56 - (i % 2) * 0.012, 0.115, [-0.45 + i * 0.09, 0, 0], [0, 0, 0], 0.026);
      for (const y of [-0.21, 0.21]) s.rod('steel', 0.034, 1.0, [0, y, 0], [0, 0, 90], 8);
      s.rod('steelDark', 0.022, 0.05, [0.52, 0.21, 0], [0, 0, 90], 8);
      s.rod({ ...tint('white', 0xf4e9d2) }, 0.036, 0.06, [0.5, -0.27, 0], [0, 0, 0], 10);
      for (const x of [-0.45, 0.45]) s.box('steelDark', 0.05, 0.07, 0.13, [x, -0.29, 0]);
    },
  },
  cookingPot: {
    variants: 2,
    build(s, v) {
      const enamel = { ...tint('steel', pick([0x6f86a6, 0x8496b0], v)), rough: 0.22, wear: 0.35 };
      s.add(lathe([[0, -0.09], [0.14, -0.09], [0.158, -0.072], [0.158, 0.078]], 18), enamel);
      s.add(torus(0.158, 0.008, 18, 5), 'steelLight', [0, 0.082, 0]);
      s.add(lathe([[0.15, 0.08], [0.15, -0.066], [0.134, -0.08], [0, -0.08]], 18), 'steelDark');
      s.sides((k) => s.add(tube([[k * 0.155, 0.045, -0.045], [k * 0.2, 0.05, -0.035], [k * 0.2, 0.05, 0.035], [k * 0.155, 0.045, 0.045]], 0.011, 6), 'black'));
    },
  },
  toolbox: {
    variants: 2,
    build(s, v) {
      const lid: V2[] = [[-0.115, 0], [0.115, 0], [0.115, 0.02], [0.07, 0.07], [-0.07, 0.07], [-0.115, 0.02]];
      s.box({ ...tint('steel', 0x4e74a8) }, 0.5, 0.15, 0.22, [0, -0.035, 0]);
      s.add(extrude(lid, 0.51, 0.006), 'steel', [0, 0.042, 0], [0, 90, 0]);
      s.box(tint('steel', v ? 0xf2b632 : 0xd9442f), 0.506, 0.03, 0.226, [0, -0.06, 0]);
      s.sides((k) => {
        s.box('steelLight', 0.045, 0.06, 0.014, [k * 0.16, 0.035, 0.116]);
        s.box('steelDark', 0.03, 0.02, 0.02, [k * 0.16, 0.05, 0.122]);
        s.box('steelDark', 0.02, 0.045, 0.03, [k * 0.12, 0.125, 0]);
        for (const z of [-1, 1]) s.box('steelLight', 0.03, 0.15, 0.03, [k * 0.24, -0.035, z * 0.1]);
      });
      s.add(tube([[-0.125, 0.14, 0], [-0.1, 0.165, 0], [0.1, 0.165, 0], [0.125, 0.14, 0]], 0.014, 7), 'black');
    },
  },
  scaffoldTube: {
    build(s) {
      s.add(lathe([[0.017, -1], [0.027, -1], [0.027, 1], [0.017, 1]], 10), 'steelLight', [0, 0, 0], [0, 0, 90]);
      s.sides((k) => s.rod('black', 0.018, 0.004, [k * 0.985, 0, 0], [0, 0, 90], 8));
      s.add(lathe([[0.0275, -0.12], [0.0275, 0.12]], 10), tint('steel', 0xf2b632, { wear: 0.6 }), [-0.8, 0, 0], [0, 0, 90]);
      // Swivel coupler with its bolts.
      s.group([0.78, 0, 0], [0, 0, 0], () => {
        s.add(lathe([[0.03, -0.035], [0.044, -0.035], [0.044, 0.035], [0.03, 0.035]], 10), 'steelDark', [0, 0, 0], [0, 0, 90]);
        s.box('steelDark', 0.06, 0.035, 0.05, [0, 0.05, 0]);
        s.box('rust', 0.05, 0.03, 0.045, [0, -0.045, 0.01]);
        s.rod('steelLight', 0.009, 0.1, [0, 0.055, 0.03], [90, 0, 0], 6);
        s.rod('steelLight', 0.018, 0.018, [0, 0.055, 0.075], [90, 0, 0], 6);
      });
    },
  },
  barbecue: {
    build(s) {
      const bowl = { ...tint('steel', 0x65788f), rough: 0.25, wear: 0.3 };
      s.add(lathe([[0, -0.04], [0.12, -0.03], [0.22, 0.03], [0.275, 0.13], [0.282, 0.16]], 18), bowl);
      s.add(torus(0.28, 0.012, 18, 5), 'steelLight', [0, 0.165, 0]);
      s.add(lathe([[0.284, 0.17], [0.272, 0.22], [0.2, 0.29], [0.1, 0.325], [0, 0.332]], 18), { ...shade(bowl, 1.18) });
      s.rod('steelLight', 0.045, 0.012, [0.12, 0.33, 0.05], [0, 0, -16], 10);
      s.sides((k) => s.rod('steelLight', 0.008, 0.05, [k * 0.055, 0.345, 0], [0, 0, 0], 5));
      s.rod('wood', 0.018, 0.16, [0, 0.368, 0], [0, 0, 90], 8);
      const foot = (deg: number, y: number, r: number): V3 => [Math.cos((deg / 180) * Math.PI) * r, y, Math.sin((deg / 180) * Math.PI) * r];
      for (const a of [90, 210, 330]) s.bar('steelLight', foot(a, 0.02, 0.17), foot(a, -0.62, 0.25), 0.015, 6);
      for (const a of [210, 330]) s.group(foot(a, -0.56, 0.245), [0, 0, 90], () => { s.rod('rubber', 0.07, 0.045, [0, 0, 0], [0, 0, 0], 12); s.rod('steelLight', 0.03, 0.055, [0, 0, 0], [0, 0, 0], 8); });
      s.add(lathe([[0, -0.4], [0.2, -0.4], [0.215, -0.38]], 14), 'steel');
      s.add(torus(0.21, 0.008, 14, 4), 'steelLight', [0, -0.385, 0]);
    },
  },
  fencePanel: {
    build(s) {
      const W = 0.79, H = 0.44;
      s.add(tube([[-W, -H, 0], [W, -H, 0], [W, H, 0], [-W, H, 0], [-W, -H, 0]], 0.018, 6), 'steel');
      const r = rng(4);
      for (let i = 0; i < 13; i++) { const x = -0.68 + i * 0.1133, k = (r() - 0.5) * 0.03; s.add(tube([[x, -H, 0.006], [x + k, 0, 0.006 + k], [x, H, 0.006]], 0.007, 4), 'steelLight'); }
      for (let i = 0; i < 6; i++) s.bar('steelLight', [-W, -0.34 + i * 0.136, -0.006], [W, -0.34 + i * 0.136, -0.006], 0.007, 4);
      s.sides((k) => s.box('steelDark', 0.05, 0.05, 0.05, [k * W, 0.25, 0]));
      s.box(tint('white', 0xf2c230), 0.26, 0.16, 0.012, [0.25, 0.1, 0.018]);
      s.box('black', 0.18, 0.025, 0.014, [0.25, 0.125, 0.018]);
      s.box('black', 0.12, 0.02, 0.014, [0.25, 0.075, 0.018]);
    },
  },

  // --- Aluminium ----------------------------------------------------------------------------------------------
  rim: {
    build(s) {
      s.add(lathe([[0.225, -0.1], [0.262, -0.1], [0.262, -0.085], [0.24, -0.075], [0.215, -0.045], [0.215, 0.035], [0.24, 0.07], [0.262, 0.085], [0.262, 0.1], [0.244, 0.104], [0.232, 0.075], [0.205, 0.04], [0.205, -0.045], [0.225, -0.085], [0.225, -0.1]], 22), 'alu');
      const spoke: V2[] = [[0.035, -0.028], [0.13, -0.016], [0.222, -0.03], [0.222, 0.03], [0.13, 0.016], [0.035, 0.028]];
      for (let i = 0; i < 5; i++) {
        const a = i * 72;
        s.group([0, 0.05, 0], [0, a, 0], () => {
          s.sides((k) => s.add(extrude(spoke, 0.03, 0.007), 'aluBright', [0, 0, 0], [90, 0, 0], [1, 1, 1]).add(rod(0.011, 0.02, 6), 'aluDark', [Math.cos(k * 0.6) * 0.048, 0.02, Math.sin(k * 0.6) * 0.048]));
        });
      }
      s.add(lathe([[0, 0.0], [0.07, 0.0], [0.07, 0.055], [0.05, 0.075], [0.028, 0.075], [0.022, 0.085], [0, 0.088]], 14), 'alu');
      s.rod(tint('white', 0xd9442f), 0.018, 0.006, [0, 0.089, 0], [0, 0, 0], 10);
    },
  },
  canBag: {
    variants: 2,
    build(s, v) {
      const sack = tint('white', pick([0xd5e2ee, 0xe9eef2], v), { rough: 0.25, metal: 0.25 });
      s.add(bag([[0, -0.27], [0.16, -0.265], [0.26, -0.19], [0.29, -0.06], [0.275, 0.05], [0.24, 0.13], [0.255, 0.165], [0.235, 0.15]], 16, 1.02, 0.9, 0.03, 3 + v), sack);
      const inks = [tint('white', 0xd9342b, { rough: 0.25, metal: 0.3 }), 'alu', tint('white', 0x2fa8d8, { rough: 0.25, metal: 0.3 }), 'aluDark', tint('white', 0x57b04a, { rough: 0.25, metal: 0.3 }), 'alu'] as Ink[];
      const r = rng(21 + v);
      for (let i = 0; i < 13; i++) {
        const a = i * 2.4, q = i < 8 ? 0.15 : 0.06;
        can(s, inks[i % inks.length], [Math.cos(a) * q, i < 8 ? 0.155 + r() * 0.03 : 0.225 + r() * 0.03, Math.sin(a) * q * 0.9], [40 + r() * 100, r() * 360, r() * 60]);
      }
      s.add(torus(0.245, 0.013, 16, 4), tint('white', 0xf0b429), [0, 0.135, 0], [0, 0, 0], [1.02, 1, 0.9]);
    },
  },
  windowProfile: {
    build(s) {
      const P: V2[] = [[-0.035, -0.04], [0.055, -0.04], [0.055, -0.022], [0.02, -0.018], [0.02, 0.014], [0.03, 0.02], [0.03, 0.04], [-0.012, 0.04], [-0.012, 0.022], [-0.018, 0.018], [-0.018, -0.02], [-0.035, -0.024]];
      s.add(extrude(P, 1.8, 0.003), 'aluBright', [0, 0, 0], [0, 90, 0], [-1, 1, 1]);
      s.box('black', 1.74, 0.012, 0.01, [0, -0.016, 0.04]);
      s.box('black', 1.74, 0.012, 0.012, [0, 0.03, 0.028]);
      // Corner bracket still screwed on, and a scrap of the crosspiece.
      s.box('aluDark', 0.12, 0.05, 0.05, [0.82, 0.0, 0.03]);
      for (const x of [0.79, 0.85]) s.rod('steel', 0.009, 0.01, [x, 0, 0.057], [90, 0, 0], 6);
      s.box('alu', 0.05, 0.075, 0.06, [-0.42, 0.0, 0.02]);
      s.box(tint('white', 0x66b2e8), 0.14, 0.004, 0.03, [0.2, 0.042, 0.01]);
    },
  },
  ladder: {
    build(s) {
      const C: V2[] = [[-0.035, -0.0125], [0.035, -0.0125], [0.035, 0.0125], [0.026, 0.0125], [0.022, -0.003], [-0.022, -0.003], [-0.026, 0.0125], [-0.035, 0.0125]];
      s.sides((k) => {
        s.add(extrude(C, 2, 0.002), 'alu', [0, 0, k * 0.2], [k > 0 ? 0 : 180, 90, 90]);
        s.box('rubber', 0.07, 0.09, 0.045, [0.98, 0, k * 0.2], [0, 0, 8]);
        s.box('aluDark', 0.05, 0.085, 0.034, [-0.985, 0, k * 0.2]);
      });
      for (let i = 0; i < 7; i++) {
        const x = -0.84 + i * 0.28;
        s.box('aluBright', 0.036, 0.034, 0.4, [x, 0, 0], [0, 0, 0], 0.009);
        s.sides((k) => s.rod('aluDark', 0.024, 0.006, [x, 0, k * 0.214], [90, 0, 0], 8));
      }
      s.box(tint('white', 0xf2c230), 0.18, 0.045, 0.004, [0.62, 0, 0.215]);
      s.box(tint('white', 0xd9442f), 0.06, 0.03, 0.005, [0.67, 0, 0.215]);
    },
  },
  gardenChair: {
    variants: 3,
    build(s, v) {
      const web = tint('cream', pick([0x3f9a6d, 0xe8b93a, 0x3f8fb5], v));
      const web2 = tint('cream', 0xf3ead6);
      s.sides((k) => {
        const x = k * 0.235;
        // Side frame in one bent tube: front leg, armrest, back leg.
        s.add(tube([[x, -0.42, 0.21], [x, 0.15, 0.2], [x, 0.185, 0.17], [x, 0.185, -0.17], [x, 0.14, -0.2], [x, -0.42, -0.2]], 0.014, 6), 'alu');
        s.add(tube([[x * 0.94, 0.0, 0.22], [x * 0.94, 0, -0.17], [x * 0.94, 0.03, -0.2], [x * 0.94, 0.42, -0.255]], 0.014, 6), 'aluBright');
        s.box('aluDark', 0.045, 0.022, 0.36, [x, 0.202, 0]);
        for (const z of [-0.2, 0.21]) s.rod('black', 0.02, 0.03, [x, -0.42, z], [0, 0, 0], 7);
      });
      s.bar('alu', [-0.22, 0.42, -0.255], [0.22, 0.42, -0.255], 0.014, 6);
      s.bar('alu', [-0.22, 0, 0.22], [0.22, 0, 0.22], 0.014, 6);
      for (const z of [-0.2, 0.205]) s.bar('alu', [-0.235, -0.3, z], [0.235, -0.3, z], 0.01, 5);
      for (let i = 0; i < 5; i++) {
        const x = -0.17 + i * 0.085, ink = i % 2 ? web2 : web;
        s.box(ink, 0.068, 0.01, 0.42, [x, 0.006, 0.01]);
        s.box(ink, 0.068, 0.41, 0.01, [x, 0.22, -0.222], [-8, 0, 0]);
      }
    },
  },
  bikeFrame: {
    variants: 2,
    build(s, v) {
      const decal = tint('white', pick([0xd9342b, 0x2f8fd0], v), { rough: 0.3, metal: 0.2 });
      const bb: V3 = [-0.19, -0.23, 0], seat: V3 = [-0.29, 0.22, 0], head: V3 = [0.29, 0.2, 0], head2: V3 = [0.32, 0.1, 0], axle: V3 = [-0.5, -0.19, 0];
      s.bar('alu', seat, head, 0.022, 8);
      s.bar('alu', bb, head2, 0.027, 8);
      s.bar('alu', bb, [-0.31, 0.31, 0], 0.021, 8);
      s.bar('aluDark', [0.275, 0.26, 0], [0.335, 0.05, 0], 0.03, 8);
      s.sides((k) => {
        s.add(tube([[bb[0], bb[1], k * 0.02], [-0.3, -0.22, k * 0.05], [axle[0], axle[1], k * 0.055]], 0.012, 5), 'alu');
        s.add(tube([[seat[0], seat[1] - 0.02, k * 0.018], [-0.36, 0.08, k * 0.045], [axle[0], axle[1], k * 0.055]], 0.011, 5), 'alu');
        s.add(tube([[0.335, 0.05, k * 0.02], [0.35, 0.01, k * 0.045], [0.43, -0.24, k * 0.05]], 0.014, 5), 'aluBright');
        s.add(tube([[0.29, 0.33, 0], [0.31, 0.335, k * 0.07], [0.27, 0.34, k * 0.13]], 0.012, 5), 'aluDark');
        s.rod('rubber', 0.017, 0.05, [0.272, 0.339, k * 0.112], [90, 0, 0], 7);
      });
      s.bar('aluDark', [0.27, 0.24, 0], [0.285, 0.33, 0], 0.014, 6);
      s.bar(decal, [0.0, 0.211, 0], [0.18, 0.205, 0], 0.0245, 8);
      s.bar(decal, [-0.03, -0.127, 0], [0.16, -0.005, 0], 0.029, 8);
      s.add(softBox(0.24, 0.05, 0.12, 0.024, [2, 1, 1], (p) => { p.z *= p.x > 0 ? 1 - p.x * 5 : 1.1; }), 'rubber', [-0.31, 0.33, 0]);
      s.rod('aluDark', 0.065, 0.012, [bb[0], bb[1], 0.045], [90, 0, 0], 14);
      s.rod('aluDark', 0.03, 0.09, bb, [90, 0, 0], 8);
      s.bar('aluDark', [bb[0], bb[1], 0.055], [bb[0] + 0.1, bb[1] - 0.06, 0.06], 0.01, 5);
      s.box('black', 0.07, 0.016, 0.05, [bb[0] + 0.1, bb[1] - 0.06, 0.08]);
    },
  },

  // --- Copper -------------------------------------------------------------------------------------------------
  cableReel: {
    build(s) {
      s.group([0, 0, 0], [90, 0, 0], () => {
        const coil: V2[] = [];
        for (let i = 0; i < 6; i++) { const y = -0.115 + i * 0.0385; coil.push([0.155, y], [0.172, y + 0.0095], [0.172, y + 0.029]); }
        coil.push([0.155, 0.116]);
        s.add(lathe(coil, 18), 'copper');
        s.sides((k) => {
          s.add(rod(0.22, 0.026, 18, 0.005), 'wood', [0, k * 0.135, 0]);
          // Planks of the flange, its hub and bolts.
          for (const x of [-0.075, 0.075]) s.box('woodDark', 0.006, 0.004, 0.4, [x, k * 0.1485, 0]);
          s.rod('woodPale', 0.07, 0.014, [0, k * 0.15, 0], [0, 0, 0], 12);
          s.rod('black', 0.03, 0.02, [0, k * 0.151, 0], [0, 0, 0], 8);
          for (let i = 0; i < 3; i++) s.rod('steel', 0.011, 0.014, [Math.cos(i * 2.1) * 0.12, k * 0.151, Math.sin(i * 2.1) * 0.12], [0, 0, 0], 6);
        });
      });
      s.add(tube([[0.1, 0.13, 0.06], [0.16, 0.1, 0.05], [0.2, 0.02, 0.04], [0.195, -0.08, 0.06]], 0.011, 6, 3), 'copperLight');
    },
  },
  copperPipe: {
    build(s) {
      s.add(tube([[-0.6, 0, 0], [0.5, 0, 0], [0.57, 0.025, 0], [0.6, 0.09, 0], [0.6, 0.28, 0]], 0.033, 10), 'copper');
      const ring = lathe([[0.03, -0.035], [0.044, -0.03], [0.044, 0.03], [0.03, 0.035]], 10);
      s.add(ring, 'copperLight', [-0.57, 0, 0], [0, 0, 90]);
      s.add(ring, 'copperLight', [0.47, 0, 0], [0, 0, 90]);
      s.add(ring, 'copperLight', [0.6, 0.12, 0]);
      s.add(ring, 'verdigris', [0.6, 0.26, 0], [0, 0, 0], [1, 0.6, 1]);
      s.add(lathe([[0.0345, -0.08], [0.0345, 0.07]], 10), 'copperDark', [0.1, 0, 0], [0, 0, 90]);
      // A stub with its brass tap.
      s.rod('copper', 0.024, 0.07, [-0.2, 0.05, 0], [0, 0, 0], 8);
      s.box('brass', 0.055, 0.045, 0.05, [-0.2, 0.09, 0]);
      s.box(tint('white', 0xd9342b), 0.12, 0.014, 0.024, [-0.18, 0.12, 0]);
      s.rod('black', 0.026, 0.004, [-0.603, 0, 0], [0, 0, 90], 8);
      s.rod('black', 0.026, 0.004, [0.6, 0.281, 0], [0, 0, 0], 8);
    },
  },
  hotWaterTank: {
    build(s) {
      s.add(warp(lathe([[0, -0.425], [0.12, -0.42], [0.2, -0.385], [0.222, -0.33], [0.222, 0.3], [0.205, 0.37], [0.13, 0.42], [0, 0.435]], 20), (p) => {
        const d = Math.hypot(p.x + 0.12, p.y - 0.05, p.z - 0.18);
        if (d < 0.2) { p.x *= 0.93; p.z *= 0.93; }
      }, 40), 'copper');
      for (const y of [-0.3, 0, 0.29]) s.add(torus(0.222, 0.011, 20, 5), 'copperLight', [0, y, 0]);
      s.sides((k) => {
        s.add(tube([[k * 0.08, 0.4, 0], [k * 0.08, 0.47, 0], [k * 0.1, 0.5, 0], [k * 0.15, 0.51, 0]], 0.019, 7), 'copper');
        s.rod('brass', 0.03, 0.03, [k * 0.08, 0.45, 0], [0, 0, 0], 6);
      });
      s.rod('brass', 0.045, 0.03, [0, 0.16, 0.225], [90, 0, 0], 12);
      s.rod('white', 0.036, 0.008, [0, 0.16, 0.241], [90, 0, 0], 12);
      s.box('black', 0.006, 0.03, 0.004, [0.004, 0.166, 0.246], [0, 0, -30]);
      s.add(lathe([[0.224, -0.22], [0.224, -0.06]], 6, 1.3), 'cream', [0, 0, 0], [0, -52, 0]);
      s.rod('verdigris', 0.03, 0.05, [0.0, -0.3, 0.22], [90, 0, 0], 8);
    },
  },
  wireCoil: {
    build(s) {
      const loops: [number, number, number, number, Ink][] = [[0.172, -0.026, 3, 0, 'copper'], [0.15, -0.012, -4, 2, 'copperDark'], [0.182, 0.006, 2, -3, 'copperLight'], [0.158, 0.026, -3, 4, 'copper'], [0.176, 0.036, 5, 2, 'copperLight']];
      for (const [r, y, a, b, ink] of loops) s.add(torus(r, 0.0185, 18, 5), ink, [0, y, 0], [a, 0, b]);
      s.add(tube([[0.17, 0.04, 0.03], [0.21, 0.06, 0.06], [0.215, 0.05, 0.13], [0.17, 0.02, 0.18]], 0.014, 5, 3), 'copperLight');
      for (const a of [20, 140, 260]) s.group([0, 0, 0], [0, a, 0], () => s.add(lathe([[0.054, -0.014], [0.054, 0.014]], 8), 'cream', [0.166, 0.006, 0], [90, 0, 0]));
    },
  },
  electricMotor: {
    build(s) {
      s.group([0, 0, 0], [0, 0, 90], () => {
        // Cast end bells around the exposed copper windings.
        const coil: V2[] = [];
        for (let i = 0; i < 6; i++) { const y = -0.1 + i * 0.0335; coil.push([0.128, y], [0.143, y + 0.009], [0.143, y + 0.025]); }
        coil.push([0.128, 0.101]);
        s.add(lathe(coil, 18), 'copper');
        s.sides((k) => {
          s.add(lathe([[0, -0.035], [0.13, -0.035], [0.148, -0.018], [0.148, 0.02], [0.11, 0.038], [0.045, 0.045], [0, 0.045]], 14), 'iron', [0, k * 0.13, 0], [0, 0, k > 0 ? 0 : 180]);
          s.add(torus(0.098, 0.017, 16, 5), 'copperLight', [0, k * 0.164, 0]);
        });
        s.rod('steelLight', 0.02, 0.14, [0, -0.2, 0], [0, 0, 0], 8);
        for (const a of [45, 135, 225, 315]) s.rod('iron', 0.012, 0.25, [Math.cos((a * Math.PI) / 180) * 0.146, 0, Math.sin((a * Math.PI) / 180) * 0.146], [0, 0, 0], 5);
      });
      s.sides((k) => s.box('iron', 0.3, 0.035, 0.07, [0, -0.145, k * 0.085]));
      s.box('iron', 0.24, 0.05, 0.12, [0, -0.12, 0]);
      s.box('copperDark', 0.11, 0.055, 0.1, [0, 0.162, 0]);
      s.box('brass', 0.07, 0.035, 0.006, [0, 0.16, 0.052]);
      s.add(tube([[0.05, 0.16, 0], [0.1, 0.19, 0.02], [0.14, 0.15, 0.05]], 0.009, 5, 3), tint('white', 0xd9342b));
    },
  },

  // --- Waste --------------------------------------------------------------------------------------------------
  trashBag: {
    variants: 3,
    build(s, v) {
      const film = tint('black', pick([0x5a4d44, 0x66683f, 0x6d4a3a], v), { rough: 0.32, metal: 0, wear: -0.4 });
      s.add(bag([[0, -0.34], [0.17, -0.335], [0.28, -0.25], [0.315, -0.1], [0.3, 0.05], [0.235, 0.19], [0.13, 0.29], [0.055, 0.345], [0.045, 0.37]], 26, 1, 0.94, 0.1, 5 + v), film);
      s.add(torus(0.05, 0.016, 10, 5), tint('white', pick([0xf0b429, 0xd9442f, 0xf3ead6], v)), [0, 0.365, 0]);
      // Gathered top: a crumpled tuft and the two ears of the knot.
      s.add(bag([[0.04, 0], [0.075, 0.045], [0.1, 0.08], [0.06, 0.075], [0, 0.05]], 14, 1, 0.8, 0.16, 9 + v), shade(film, 1.2), [0, 0.375, 0]);
      s.sides((k) => s.add(softBox(0.12, 0.05, 0.03, 0.014, [1, 1, 1], (p) => { p.y += p.x * p.x * 3; }), shade(film, 1.25), [k * 0.09, 0.4, 0], [0, 0, k * 32]));
    },
  },
  tire: {
    build(s) {
      const N = 36;
      const g = lathe([[0.185, -0.075], [0.2, -0.105], [0.3, -0.112], [0.365, -0.096], [0.398, -0.06], [0.398, -0.012], [0.386, 0], [0.398, 0.012], [0.398, 0.06], [0.365, 0.096], [0.3, 0.112], [0.2, 0.105], [0.185, 0.075], [0.2, 0.05], [0.2, -0.05], [0.185, -0.075]], N);
      s.add(warp(g, (p) => {
        const r = Math.hypot(p.x, p.z);
        if (r < 0.36) return;
        // Tread blocks, staggered between the two halves.
        const j = Math.round((Math.atan2(p.z, p.x) / TAU) * N), k = (j + (p.y > 0 ? 0 : 1)) % 2 ? 0.962 : 1.008;
        p.x *= k; p.z *= k;
      }, 28), 'rubber');
      s.sides((k) => s.add(lathe(k > 0 ? [[0.292, 0.1135], [0.268, 0.1115]] : [[0.268, -0.1115], [0.292, -0.1135]], 24), tint('cream', 0xe8dcc0)));
      s.sides((k) => s.add(torus(0.215, 0.008, 20, 4), 'rubberLight', [0, k * 0.106, 0]));
    },
  },
  plank: {
    variants: 2,
    build(s, v) {
      const ink = v ? 'woodPale' : 'wood';
      const jag: V2[] = [[-0.5, -0.08], [0.42, -0.08], [0.52, -0.05], [0.44, -0.03], [0.55, 0.0], [0.46, 0.025], [0.53, 0.05], [0.4, 0.08], [-0.5, 0.08]];
      s.add(extrude(jag, 0.036, 0.005), ink, [0, 0, 0], [-90, 0, 0]);
      const end: V2[] = [[-0.2, -0.08], [0.225, -0.08], [0.225, 0.08], [-0.24, 0.08], [-0.16, 0.05], [-0.25, 0.02], [-0.17, -0.01], [-0.26, -0.045]];
      s.group([0.68, 0.06, 0], [0, 12, 18], () => {
        s.add(extrude(end, 0.036, 0.005), ink, [0, 0, 0], [-90, 0, 0]);
        s.box('woodDark', 0.3, 0.004, 0.005, [0.03, 0.0185, 0.03]);
      });
      for (const [x, z, l] of [[-0.12, 0.035, 0.6], [-0.05, -0.03, 0.75], [-0.3, 0.0, 0.3]]) s.box('woodDark', l, 0.004, 0.005, [x, 0.0185, z]);
      s.rod('woodDark', 0.018, 0.004, [0.15, 0.0185, 0.01], [0, 0, 0], 8);
      for (const z of [-0.04, 0.04]) { s.rod('rust', 0.005, 0.07, [-0.42, 0.035, z], [0, 0, z * 300], 5); s.rod('rust', 0.011, 0.005, [-0.42 - z * 0.2, 0.07, z], [0, 0, 0], 6); }
      s.box(tint('cream', 0xd9563c), 0.09, 0.037, 0.162, [-0.3, 0, 0]);
    },
  },
  mattress: {
    variants: 2,
    build(s, v) {
      const cloth = tint('cream', pick([0xf0e2c4, 0xe9d3c2], v)), piping = tint('cream', pick([0xc7694a, 0x7f9d6a], v));
      s.add(softBox(1.9, 0.18, 0.9, 0.05, [12, 1, 6], (p) => {
        if (Math.abs(p.y) < 0.05) return;
        // Quilting: valleys along the seams.
        const a = Math.abs(Math.sin((p.x / 0.3) * Math.PI)) * Math.abs(Math.sin((p.z / 0.267) * Math.PI));
        p.y += Math.sign(p.y) * (a * 0.028 - 0.018);
      }), cloth);
      for (const y of [-0.075, 0.075]) s.add(tube([[-0.92, y, -0.42], [0.92, y, -0.42], [0.92, y, 0.42], [-0.92, y, 0.42]], 0.014, 5, 0, true), piping);
      for (const z of [-0.267, 0, 0.267]) for (let i = 0; i < 5; i++) s.add(rod(0.02, 0.012, 6), piping, [-0.6 + i * 0.3, 0.075, z]);
      s.box(piping, 0.2, 0.06, 0.01, [0.5, 0, 0.452]);
    },
  },
  plasticChair: {
    variants: 3,
    build(s, v) {
      const pl = tint('white', pick([0xe0573f, 0xefb63a, 0x66ad58], v), { rough: 0.4 });
      s.add(softBox(0.46, 0.04, 0.44, 0.018, [4, 1, 4], (p) => { p.y -= 0.022 * Math.cos(p.x * 6) * Math.cos(p.z * 5) - 0.012; }), pl);
      s.group([0, 0.22, -0.2], [-10, 0, 0], () => {
        // Back: a frame with slats, its top edge arched.
        s.add(tube([[-0.21, -0.2, 0], [-0.215, 0.1, 0], [-0.15, 0.185, -0.005], [0.15, 0.185, -0.005], [0.215, 0.1, 0], [0.21, -0.2, 0]], 0.022, 6), pl);
        for (let i = 0; i < 5; i++) s.box(pl, 0.05, 0.36, 0.018, [-0.136 + i * 0.068, -0.01, 0]);
      });
      s.sides((k) => {
        s.add(tube([[k * 0.225, -0.44, 0.215], [k * 0.215, 0, 0.19], [k * 0.23, 0.17, 0.16]], 0.024, 6), pl);
        s.add(tube([[k * 0.225, -0.44, -0.22], [k * 0.205, 0, -0.185]], 0.026, 6), pl);
        s.box(pl, 0.055, 0.022, 0.38, [k * 0.23, 0.185, -0.02], [-4, 0, 0]);
      });
    },
  },
  cardboardBox: {
    variants: 2,
    build(s, v) {
      const w = 0.45, h = 0.3, d = 0.35, t = 0.012, c = 'cardboard';
      s.box(c, w, t, d, [0, -h / 2, 0]);
      s.sides((k) => { s.box(c, w, h, t, [0, 0, k * (d / 2 - t / 2)]); s.box(c, t, h, d, [k * (w / 2 - t / 2), 0, 0]); });
      s.box(shade('cardboard', 0.5), w - 0.03, 0.01, d - 0.03, [0, 0.04, 0]);
      // Open flaps, a crumpled ball of paper sticking out, tape, printing.
      s.box(shade('cardboard', 1.12), w, 0.008, 0.15, [0, h / 2 + 0.026, d / 2 + 0.052], [28, 0, 0]);
      s.box(shade('cardboard', 1.12), w, 0.008, 0.15, [0, h / 2 + 0.03, -d / 2 - 0.035], [-40, 0, 0]);
      s.box(shade('cardboard', 1.05), 0.13, 0.008, d - 0.02, [w / 2 - 0.05, h / 2 + 0.005, 0], [0, 0, -8]);
      const r = rng(2 + v);
      s.add(warp(ball(0.1, 1), (p) => p.multiplyScalar(0.85 + r() * 0.3), 0), 'cream', [-0.07, 0.09, 0.02]);
      s.sides((k) => s.box('tape', 0.06, 0.16, 0.004, [0, -0.07, k * (d / 2 + 0.001)]));
      const ink = tint('cardboard', v ? 0x8a3f2a : 0x5b4a38);
      for (const x of [0.12, 0.17]) { s.box(ink, 0.012, 0.07, 0.004, [x, -0.06, d / 2 + 0.001]); s.box(ink, 0.03, 0.012, 0.004, [x, -0.028, d / 2 + 0.001], [0, 0, 0]); }
      s.box(ink, 0.12, 0.03, 0.004, [-0.13, -0.09, d / 2 + 0.001]);
    },
  },
  bucket: {
    variants: 3,
    build(s, v) {
      const pl = tint('white', pick([0xe2463a, 0xf0b429, 0x4fae5c], v), { rough: 0.35 });
      s.add(lathe([[0, -0.15], [0.112, -0.15], [0.12, -0.14], [0.147, 0.115], [0.156, 0.12], [0.156, 0.15], [0.146, 0.15], [0.11, -0.135], [0, -0.135]], 18), pl);
      s.add(torus(0.151, 0.007, 18, 4), shade(pl, 0.85), [0, 0.09, 0]);
      s.add(tube([[-0.155, 0.125, 0], [-0.13, 0.05, 0.1], [0, 0.02, 0.165], [0.13, 0.05, 0.1], [0.155, 0.125, 0]], 0.005, 5, 4), 'iron');
      s.rod('white', 0.012, 0.09, [0, 0.02, 0.165], [0, 0, 90], 7);
      s.sides((k) => s.box(shade(pl, 0.85), 0.022, 0.04, 0.05, [k * 0.156, 0.125, 0]));
      s.add(lathe([[0, -0.03], [0.128, -0.03]].reverse() as V2[], 14), tint('cream', 0xbcae98));
    },
  },
  carpetRoll: {
    variants: 3,
    build(s, v) {
      const pile = tint('cream', pick([0xc2473a, 0xc98a35, 0x6f8f4a], v), { wear: -0.7 });
      const out: V2[] = [], inn: V2[] = [];
      const turns = 2.6, n = 38;
      for (let i = 0; i <= n; i++) {
        const t = i / n, a = t * turns * TAU, r = 0.035 + t * 0.096;
        out.push([Math.cos(a) * r, Math.sin(a) * r]);
        inn.push([Math.cos(a) * (r - 0.024), Math.sin(a) * (r - 0.024)]);
      }
      s.add(creasedSpiral(out, inn, 1.7), pile, [0, 0, 0], [0, 90, 0]);
      s.rod(tint('cream', 0xd9c79a), 0.125, 1.67, [0, 0, 0], [0, 0, 90], 12);
      for (const x of [-0.48, 0.5]) s.add(lathe([[0.134, -0.025], [0.134, 0.025]], 14), 'cream', [x, 0, 0], [0, 0, 90]);
      s.box('cream', 0.05, 0.02, 0.05, [0.5, 0.137, 0]);
    },
  },
  pallet: {
    build(s) {
      const r = rng(8);
      for (let i = 0; i < 6; i++) {
        const z = -0.345 + i * 0.138;
        s.box(shade('woodPale', 0.86 + r() * 0.22), i === 4 ? 0.82 : 1.2, 0.024, 0.108, [i === 4 ? -0.19 : 0, 0.06, z], [0, (r() - 0.5) * 1.5, 0], 0.004);
      }
      for (const x of [-0.53, 0, 0.53]) {
        s.box('wood', 0.1, 0.022, 0.8, [x, 0.037, 0], [0, 0, 0], 0.004);
        for (const z of [-0.34, 0, 0.34]) s.box('woodDark', 0.13, 0.082, 0.11, [x, -0.014, z], [0, 0, 0], 0.008);
      }
      for (const z of [-0.34, 0, 0.34]) s.box('wood', 1.2, 0.02, 0.1, [0, -0.065, z], [0, 0, 0], 0.004);
      s.box(tint('cream', 0x3f6fae), 0.132, 0.05, 0.006, [0, -0.012, 0.396]);
    },
  },
  woodenChair: {
    variants: 2,
    build(s, v) {
      const w: Ink = v ? 'wood' : tint('wood', 0xa5653a), dk = shade(w, 0.8);
      s.add(softBox(0.42, 0.045, 0.4, 0.016, [1, 1, 1]), w);
      const leg = lathe([[0, -0.22], [0.015, -0.22], [0.02, -0.14], [0.025, -0.06], [0.016, -0.045], [0.026, -0.03], [0.022, 0.06], [0.027, 0.2], [0, 0.2]], 7);
      for (const x of [-0.18, 0.18]) for (const z of [-0.17, 0.17]) s.add(leg, dk, [x * 1.03, -0.22, z * 1.03], [z * 22, 0, -x * 22]);
      for (const z of [-0.17, 0.17]) s.bar(dk, [-0.18, -0.29, z], [0.18, -0.29, z], 0.011, 6);
      s.sides((k) => { s.bar(dk, [k * 0.18, -0.3, -0.17], [k * 0.18, -0.3, 0.17], 0.011, 6); s.add(tube([[k * 0.185, 0, -0.18], [k * 0.19, 0.25, -0.19], [k * 0.185, 0.47, -0.215]], 0.017, 6), dk); });
      const rail: V2[] = [[-0.2, -0.045], [0.2, -0.045], [0.2, 0.02], [0.1, 0.045], [-0.1, 0.045], [-0.2, 0.02]];
      s.add(extrude(rail, 0.026, 0.006), w, [0, 0.43, -0.212], [-6, 0, 0]);
      s.box(w, 0.36, 0.045, 0.02, [0, 0.24, -0.19], [-4, 0, 0]);
      for (const x of [-0.1, 0, 0.1]) s.bar(w, [x, 0.02, -0.182], [x, 0.41, -0.208], 0.01, 6);
      // One broken leg brace, a patch of old paint.
      s.box(tint('cream', 0x6fa39a), 0.421, 0.046, 0.09, [0, 0, 0.12]);
    },
  },
  rubbleBag: {
    build(s) {
      const sack = tint('cream', 0xefdfba);
      s.add(bag([[0, -0.23], [0.2, -0.225], [0.28, -0.16], [0.29, -0.02], [0.262, 0.09], [0.275, 0.155], [0.25, 0.15]], 18, 1, 0.94, 0.03, 13), sack);
      s.add(warp(ball(0.25, 2), (p) => { p.y *= 0.42; }), tint('cream', 0xa99a86), [0, 0.09, 0]);
      const r = rng(17), inks: Ink[] = [tint('cream', 0xc4583c), tint('cream', 0xb9ad9b), tint('cream', 0xd87a52), tint('cream', 0x9b8d7d)];
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4, q = i ? 0.09 + r() * 0.08 : 0;
        s.add(bevelBox(0.09 + r() * 0.05, 0.06 + r() * 0.03, 0.08 + r() * 0.05, 0.012), inks[i % 4], [Math.cos(a) * q, 0.175 + r() * 0.03, Math.sin(a) * q], [r() * 80, r() * 360, r() * 60]);
      }
      s.add(lathe([[0.293, -0.09], [0.294, -0.03]], 18), tint('cream', 0xd9563c), [0, 0, 0], [0, 0, 0], [1.02, 1, 0.965]);
    },
  },
  pvcPipe: {
    variants: 2,
    build(s, v) {
      const pvc = tint('white', pick([0xead9b0, 0xd9b98a], v), { rough: 0.4, wear: -0.3 });
      s.add(lathe([[0.046, -1], [0.055, -1], [0.055, 0.86], [0.068, 0.88], [0.068, 1], [0.056, 1], [0.046, 0.9], [0.046, -1]], 14), pvc, [0, 0, 0], [0, 0, -90]);
      s.add(torus(0.0665, 0.007, 14, 5), tint('white', 0x3a3632), [0.94, 0, 0], [0, 0, 90]);
      s.box(tint('white', 0xc9432f), 1.3, 0.004, 0.014, [-0.15, 0.0555, 0]);
      for (let i = 0; i < 4; i++) s.box(tint('white', 0x5b4a38), 0.12, 0.003, 0.016, [-0.6 + i * 0.32, 0.052, 0.022], [22, 0, 0]);
      s.add(lathe([[0.0565, -0.05], [0.0565, 0.05]], 14), 'tape', [-0.78, 0, 0], [0, 0, 90]);
    },
  },
  sofa: {
    variants: 3,
    build(s, v) {
      const cloth = tint('cream', pick([0xb39362, 0x7f9447, 0xa84a52], v), { wear: -0.6 });
      const lightC = shade(cloth, 1.18), dk = shade(cloth, 0.82);
      s.add(softBox(1.62, 0.22, 0.76, 0.04, [2, 1, 1]), dk, [0, -0.075, 0.01]);
      s.sides((k) => {
        // Rolled arms.
        s.add(softBox(0.19, 0.42, 0.78, 0.05, [1, 1, 1]), cloth, [k * 0.805, 0.0, 0]);
        s.add(rod(0.115, 0.8, 14, 0.02), cloth, [k * 0.81, 0.25, 0], [90, 0, 0]);
        s.add(rod(0.05, 0.81, 10, 0.01), dk, [k * 0.81, 0.25, 0], [90, 0, 0]);
        // Seat and back cushions, puffed.
        s.add(softBox(0.7, 0.17, 0.62, 0.06, [3, 1, 3], (p) => { if (p.y > 0) p.y += 0.035 * Math.cos(p.x * 4) * Math.cos(p.z * 4.4); }), lightC, [k * 0.355, 0.13, 0.08]);
        s.add(softBox(0.7, 0.42, 0.17, 0.06, [3, 3, 1], (p) => { if (p.z > 0) p.z += 0.045 * Math.cos(p.x * 4) * Math.cos(p.y * 6); }), lightC, [k * 0.355, 0.41, -0.15], [-12, 0, 0]);
        s.add(rod(0.016, 0.02, 7), dk, [k * 0.355, 0.42, -0.02], [80, 0, 0]);
        for (const z of [-0.3, 0.32]) s.add(rod(0.022, 0.07, 7, 0.004, 0.034), 'woodDark', [k * 0.8, -0.215, z]);
      });
      s.add(softBox(1.72, 0.56, 0.18, 0.06, [2, 1, 1], (p) => { if (p.y > 0) p.y += 0.03 * Math.cos(p.x * 1.7); }), cloth, [0, 0.33, -0.3]);
      // A torn corner, its foam showing.
      s.add(ball(0.055, 1), tint('cream', 0xf4e08c), [0.58, 0.23, 0.36], [0, 0, 0], [1.5, 0.6, 0.6]);
    },
  },
};

/** Rolled strip (carpet): outer and inner spirals, extruded. */
function creasedSpiral(out: V2[], inn: V2[], depth: number): THREE.BufferGeometry {
  return extrude([...out, ...[...inn].reverse()], depth, 0);
}

export const ITEM_MODELS: Record<ItemId, ItemModel> = { ...BASE_MODELS, ...VARIETY_MODELS, ...COMPOSITE_MODELS, ...FIND_MODELS };

const cache = new Map<string, THREE.BufferGeometry>();

/** Number of looks of an item kind. */
export function itemVariants(id: ItemId): number {
  return ITEM_MODELS[id].variants ?? 1;
}

/** The (shared) geometry of an item kind. */
export function itemGeometry(id: ItemId, variant = 0, damage = 0): THREE.BufferGeometry {
  const key = `${id}|${variant}|${damage}`;
  let g = cache.get(key);
  if (!g) {
    const s = new Sculpt();
    ITEM_MODELS[id].build(s, variant, damage);
    cache.set(key, (g = s.build()));
  }
  return g;
}

/** A new mesh of an item (geometry and material are shared). */
export function itemMesh(id: ItemId, variant = 0): THREE.Mesh {
  const m = new THREE.Mesh(itemGeometry(id, variant), sculptMaterial());
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
