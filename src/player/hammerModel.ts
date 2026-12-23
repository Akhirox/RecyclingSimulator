import * as THREE from 'three';
import { HAMMER, type HammerTier } from '../data/hammer';
import { rng, lathe, torus } from '../render/geometry';
import { sculpt, shade, tint, type Sculpt } from '../render/sculpt';

const L = HAMMER.length;

/** Sledgehammers, held by the butt: the handle goes up +Y from the origin, the head strikes towards +Z. */
export function hammerModel(tier: HammerTier): THREE.Group {
  const g = new THREE.Group();
  const m = sculpt((s) => MODELS[tier](s));
  m.castShadow = false;
  g.add(m);
  return g;
}

const MODELS: Record<HammerTier, (s: Sculpt) => void> = {
  /** Ash handle, forged head worn by the years. */
  basic(s) {
    const ash = tint('wood', 0xc7955a, { rough: 0.6 }), steel = tint('steelDark', 0x5a6470, { wear: 0.45 });
    // The handle swells at the butt and under the head.
    s.add(lathe([[0, 0], [0.019, 0.003], [0.022, 0.03], [0.018, 0.12], [0.0155, 0.38], [0.018, 0.62], [0.02, L + 0.04]], 12), ash);
    s.rod(tint('rubber', 0x2d2f33), 0.0215, 0.17, [0, 0.115, 0], [0, 0, 0], 12);
    s.rod(tint('white', 0xd9502f, { rough: 0.5 }), 0.0185, 0.035, [0, 0.6, 0], [0, 0, 0], 12);
    head(s, steel, 0.098, 0.098, 0.2);
    s.box(ash, 0.026, 0.014, 0.04, [0, L + 0.054, 0]);
    s.box('steelLight', 0.008, 0.016, 0.034, [0, L + 0.056, 0]);
  },
  /** Bigger head with hazard bands, fiberglass handle with an overstrike collar. */
  heavy(s) {
    const fiber = tint('white', 0xe0a21c, { rough: 0.45 }), grip = tint('rubber', 0x26292d);
    s.rod(fiber, 0.0175, L - 0.1, [0, L / 2 + 0.03, 0], [0, 0, 0], 12);
    s.add(lathe([[0, 0], [0.025, 0.004], [0.026, 0.02], [0.021, 0.05], [0.0225, 0.2], [0.02, 0.3], [0.0178, 0.31]], 14), grip);
    for (let i = 0; i < 7; i++) s.add(torus(0.0215, 0.003, 14, 5), grip, [0, 0.07 + i * 0.03, 0]);
    s.rod(grip, 0.027, 0.1, [0, L - 0.11, 0], [0, 0, 0], 12);
    head(s, tint('steelDark', 0x49525d, { wear: 0.35 }), 0.118, 0.118, 0.235);
    // Painted bands around the middle.
    for (const z of [-0.038, 0, 0.038]) s.box(z === 0 ? tint('black', 0x26292d) : tint('white', 0xf2c230, { wear: 0.3 }), 0.121, 0.121, 0.036, [0, L, z], [0, 0, 0], 0.03);
  },
  /** Steel tube, a piston in the head, its hose down the handle and a pressure light. */
  hydraulic(s) {
    const body = tint('white', 0xd9502f, { rough: 0.4, wear: 0.2 }), dark = tint('iron', 0x2b2f35);
    s.rod('steelLight', 0.0185, L - 0.08, [0, L / 2 + 0.02, 0], [0, 0, 0], 14);
    s.add(lathe([[0, 0], [0.026, 0.004], [0.027, 0.02], [0.022, 0.05], [0.0235, 0.22], [0.019, 0.24]], 14), tint('rubber', 0x26292d));
    for (const y of [0.33, 0.52]) s.rod(dark, 0.024, 0.02, [0, y, 0], [0, 0, 0], 12);
    s.add(lathe([[0.0075, 0], [0.0075, 0.5]], 8), tint('rubber', 0x1d1f23), [0.026, 0.24, -0.008]);
    s.rod(dark, 0.034, 0.09, [0, L - 0.1, 0], [0, 0, 0], 12);
    // Cylinder, rod, striking plate at the front; counterweight at the back.
    s.box(body, 0.122, 0.126, 0.15, [0, L, -0.01], [0, 0, 0], 0.024);
    s.rod('chrome', 0.036, 0.06, [0, L, 0.085], [90, 0, 0], 16);
    s.rod(dark, 0.062, 0.035, [0, L, 0.122], [90, 0, 0], 18, 0.008);
    s.rod(dark, 0.054, 0.04, [0, L, -0.1], [90, 0, 0], 18, 0.008);
    s.sides((k) => {
      s.rod('brass', 0.011, 0.012, [k * 0.064, L + 0.03, 0.03], [0, 0, 90], 8);
      s.rod('chrome', 0.009, 0.13, [k * 0.05, L - 0.068, 0], [90, 0, 0], 8);
      s.box(tint('white', 0xf6f1e2), 0.004, 0.03, 0.09, [k * 0.0615, L, -0.02], [0, 0, 0], 0.001);
    });
    s.box(tint('lamp', 0x5fe07a, { glow: 0.9 }), 0.03, 0.008, 0.016, [0, L + 0.065, -0.05]);
  },
};

/** Forged head: a block with chamfered edges, two round faces, chips along the rims. */
function head(s: Sculpt, ink: ReturnType<typeof tint>, w: number, h: number, d: number): void {
  s.box(ink, w, h, d - 0.05, [0, L, 0], [0, 0, 0], w * 0.24);
  s.box(shade(ink, 0.8), 0.062, h + 0.012, 0.062, [0, L, 0], [0, 0, 0], 0.008);
  const r = rng(Math.round(w * 1000));
  s.sides((k) => {
    s.rod(shade(ink, 1.35), w * 0.49, 0.036, [0, L, k * (d / 2 - 0.018)], [90, 0, 0], 16, 0.009);
    for (let i = 0; i < 4; i++) {
      const a = r() * Math.PI * 2;
      s.box(shade(ink, 0.6), 0.012, 0.006, 0.008, [Math.cos(a) * w * 0.46, L + Math.sin(a) * w * 0.46, k * (d / 2 - 0.004)], [0, 0, (a * 180) / Math.PI], 0.001);
    }
  });
}
