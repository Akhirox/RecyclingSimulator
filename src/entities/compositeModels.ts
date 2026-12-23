import * as THREE from 'three';
import type { CompositeId } from '../data/composites';
import type { ItemModel } from './itemModels';
import { shade, tint, type Ink, type Sculpt } from '../render/sculpt';
import { ball, extrude, lathe, rng, rod, softBox, torus, tube, warp, type V2, type V3 } from '../render/geometry';

/**
 * Composite items (GDD § 5.6): household things of several materials. Each has three states, `damage` 0 (whole),
 * 1 (cracked) and 2 (nearly broken): what is loose hangs, glass is starred, panels are dented.
 */

const TAU = Math.PI * 2;
const pick = <T>(list: readonly T[], i: number): T => list[i % list.length];

/**
 * Star of broken glass, flat, in the XY plane at `z` and seen from `face` (1: +Z, -1: -Z): uneven rays from (x, y)
 * with bits of rings between them, kept where `inside` says there is glass.
 */
function star(s: Sculpt, ink: Ink, x: number, y: number, z: number, r: number, seed: number, face = 1, inside: (x: number, y: number) => boolean = () => true): void {
  const rnd = rng(seed), rays = 9, pos: number[] = [], nor: number[] = [], idx: number[] = [];
  const a = Array.from({ length: rays }, (_, i) => ((i + (rnd() - 0.5) * 0.7) / rays) * TAU);
  const line = (x0: number, y0: number, x1: number, y1: number, w0: number, w1: number) => {
    // Cut at the edge of the glass.
    let k = 1;
    while (k > 0.05 && !inside(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k)) k -= 0.05;
    const ex = x0 + (x1 - x0) * k, ey = y0 + (y1 - y0) * k, l = Math.hypot(ex - x0, ey - y0);
    if (l < 0.01 || !inside(x0, y0)) return;
    const nx = -(ey - y0) / l / 2, ny = (ex - x0) / l / 2, b = pos.length / 3;
    pos.push(x0 + nx * w0, y0 + ny * w0, z, x0 - nx * w0, y0 - ny * w0, z, ex - nx * w1, ey - ny * w1, z, ex + nx * w1, ey + ny * w1, z);
    for (let i = 0; i < 4; i++) nor.push(0, 0, face);
    idx.push(...(face > 0 ? [b, b + 1, b + 2, b, b + 2, b + 3] : [b, b + 2, b + 1, b, b + 3, b + 2]));
  };
  for (let i = 0; i < rays; i++) {
    // Each ray bends once.
    const l = r * (0.65 + rnd() * 0.5), bend = a[i] + (rnd() - 0.5) * 0.35;
    const mx = x + Math.cos(a[i]) * l * 0.5, my = y + Math.sin(a[i]) * l * 0.5;
    line(x, y, mx, my, 0.009, 0.006);
    if (inside(mx, my)) line(mx, my, mx + Math.cos(bend) * l * 0.5, my + Math.sin(bend) * l * 0.5, 0.006, 0.002);
    const b = a[(i + 1) % rays], q = r * (0.2 + 0.25 * rnd());
    if (rnd() < 0.8) line(x + Math.cos(a[i]) * q, y + Math.sin(a[i]) * q, x + Math.cos(b) * q, y + Math.sin(b) * q, 0.005, 0.004);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  s.add(g, ink);
}

/** Zigzag crack through points of a flat face, as thin dark bars. */
function crack(s: Sculpt, ink: Ink, pts: V3[], w = 0.008): void {
  for (let i = 1; i < pts.length; i++) s.bar(ink, pts[i - 1], pts[i], w * (1 - 0.12 * i), 4);
}

export const COMPOSITE_MODELS: Record<CompositeId, ItemModel> = {
  washingMachine: {
    variants: 3,
    build(s, v, dmg = 0) {
      const enamel = tint('white', pick([0xeef0ee, 0xd9dcd8, 0xe9dfc6], v), { rough: 0.3, wear: 0.15 + dmg * 0.25 });
      const dark = tint('black', 0x2c3036, { rough: 0.35 });
      const W = 0.58, H = 0.8, D = 0.5;
      // Shell: dented once hit.
      s.add(softBox(W, H - 0.04, D, 0.022, dmg ? [3, 4, 1] : [1, 1, 1], (p) => {
        if (!dmg) return;
        const dent = (x: number, y: number, z: number, r: number, k: number) => {
          const d = Math.hypot(p.x - x, p.y - y, p.z - z);
          if (d < r) { const t = k * (1 - d / r); p.x *= 1 - t; p.z *= 1 - t * 0.8; p.y -= t * 0.05; }
        };
        dent(W / 2, 0.12, 0.05, 0.3, 0.3);
        if (dmg > 1) { dent(-W / 2, -0.1, 0.1, 0.34, 0.42); dent(-0.2, H / 2, -0.1, 0.3, 0.3); }
      }), enamel, [0, 0.0, -0.02]);
      s.box(shade(enamel, 0.94), W + 0.004, 0.035, D + 0.02, [0, H / 2 - 0.015, -0.015], [0, 0, dmg > 1 ? 4 : 0], 0.012);
      s.box(dark, W - 0.03, 0.045, D - 0.03, [0, -H / 2 + 0.005, -0.02]);
      s.sides((k) => { for (const z of [-0.2, 0.17]) s.rod('rubber', 0.026, 0.03, [k * 0.23, -H / 2 - 0.02, z], [0, 0, 0], 8); });
      // Control panel, crooked when nearly broken.
      s.group([0, 0.305, 0.235], [0, 0, dmg > 1 ? -7 : 0], () => {
        s.box(shade(enamel, 0.86), W - 0.02, 0.115, 0.016, [0, 0, 0]);
        s.box(shade(enamel, 1.08), 0.16, 0.075, 0.02, [-0.185, 0, 0.002]);
        s.box(shade(enamel, 0.6), 0.09, 0.006, 0.022, [-0.185, -0.012, 0.003]);
        s.rod('steelLight', 0.036, 0.03, [0.2, 0, 0.018], [90, 0, 0], 16);
        s.box(dark, 0.006, 0.026, 0.004, [0.2, 0.016, 0.034]);
        s.box({ ...tint('black', 0x1c3a2c), glow: 0.02 }, 0.1, 0.036, 0.006, [0.04, 0.012, 0.009]);
        for (let i = 0; i < 4; i++) s.rod(i === 3 ? tint('white', 0xd9442f) : 'steelLight', 0.009, 0.01, [0.0 + i * 0.027, -0.028, 0.011], [90, 0, 0], 8);
      });
      s.box('steelLight', 0.07, 0.012, 0.006, [-0.21, -0.32, 0.232]);
      s.box(shade(enamel, 0.75), 0.1, 0.075, 0.006, [0.2, -0.31, 0.231]);
      // Porthole: drum, gasket, and the round door (ajar, then hanging on one hinge).
      s.group([0, -0.03, 0.228], [90, 0, 0], () => {
        s.add(lathe([[0.2, -0.004], [0.2, 0.016], [0.17, 0.024], [0.155, 0.012]], 22), 'rubber');
        s.add(lathe([[0.158, 0.012], [0.15, -0.02], [0, -0.022]], 22), dmg ? 'steelLight' : dark);
        if (dmg) for (let i = 0; i < 5; i++) s.rod(dark, 0.009, 0.004, [Math.cos(i * 2.4) * 0.05 * Math.sqrt(i), -0.0185, Math.sin(i * 2.4) * 0.05 * Math.sqrt(i)], [0, 0, 0], 6);
      });
      const glass = tint('white', 0x34505c, { rough: 0.08, metal: 0.35, wear: 0 });
      const swing: V3 = dmg === 0 ? [0, 0, 0] : dmg === 1 ? [0, -14, 0] : [0, -18, -11];
      s.group([-0.2, dmg > 1 ? -0.045 : -0.03, 0.246], swing, () => {
        s.group([0.2, 0, 0], [90, 0, 0], () => {
          s.add(lathe([[0.142, -0.006], [0.19, -0.006], [0.196, 0.006], [0.186, 0.022], [0.15, 0.03], [0.138, 0.018]], 24), v === 1 ? 'steel' : 'steelLight');
          s.add(lathe([[0.142, 0.016], [0.1, 0.03], [0.05, 0.036], [0, 0.038]], 20), glass);
        });
        s.box(dark, 0.022, 0.07, 0.016, [0.374, 0, 0.024]);
        if (dmg) star(s, tint('white', 0xe9f4f6), 0.17, 0.03, 0.043, dmg > 1 ? 0.12 : 0.08, 5);
      });
      s.sides((k) => s.box('steel', 0.02, 0.03, 0.02, [-0.205, -0.03 + k * 0.06, 0.24]));
      // Back: hoses and the plate over the drive.
      s.box('steel', 0.4, 0.5, 0.01, [0, -0.06, -0.272]);
      s.add(torus(0.1, 0.008, 18, 5), 'steelDark', [0, -0.05, -0.276], [90, 0, 0]);
      s.add(tube([[0.2, 0.25, -0.28], [0.23, 0.0, -0.283], [0.17, -0.25, -0.28]], 0.014, 6, 3), dark);
    },
  },

  crtTv: {
    variants: 3,
    build(s, v, dmg = 0) {
      const shell = pick<Ink>([tint('black', 0x3b3a3d, { rough: 0.55 }), tint('wood', 0x8a5632, { rough: 0.45 }), tint('white', 0xc9c4b5, { rough: 0.5 })], v);
      const trim = v === 1 ? tint('black', 0x2b2724, { rough: 0.4 }) : shade(shell, 0.72);
      const W = 0.62, H = 0.46;
      // Front frame around the screen.
      for (const [w, h, x, y] of [[W, 0.05, 0, 0.205], [W, 0.075, 0, -0.1925], [0.045, 0.34, -0.2875, 0.015], [0.115, 0.34, 0.2525, 0.015]]) s.box(shell, w, h, 0.2, [x, y, 0.105], [0, 0, 0], 0.012);
      s.box(trim, W - 0.05, H - 0.05, 0.12, [0, 0, 0.07]);
      // Bulged tube.
      const cx = -0.035, cy = 0.012, sw = 0.45, sh = 0.335;
      const bulge = (x: number, y: number) => 0.034 * (1 - (x / (sw / 2)) ** 2 * 0.55 - (y / (sh / 2)) ** 2 * 0.45);
      s.add(softBox(sw, sh, 0.05, 0.02, [6, 5, 1], (p) => { if (p.z > 0) p.z += bulge(p.x, p.y); }), tint('black', dmg > 1 ? 0x202528 : 0x3d4f52, { rough: 0.07, metal: 0.3, wear: 0 }), [cx, cy, 0.148]);
      if (dmg) {
        const inn = (x: number, y: number) => Math.abs(x) < sw / 2 - 0.015 && Math.abs(y) < sh / 2 - 0.015;
        s.group([cx, cy, 0], [0, 0, 0], () => star(s, tint('white', 0xdfeef0), 0.04, 0.03, 0.2085, dmg > 1 ? 0.24 : 0.16, 3, 1, inn));
        if (dmg > 1) s.add(extrude([[-0.05, -0.03], [0.02, -0.055], [0.06, 0.0], [0.03, 0.045], [-0.03, 0.05]], 0.006, 0), tint('black', 0x070809, { rough: 0.9 }), [cx + 0.04, cy + 0.03, 0.2075]);
      }
      // Knobs, speaker slots and a lit button on the right.
      for (const y of [0.13, 0.065]) {
        s.rod('steelLight', 0.026, 0.02, [0.255, y, 0.212], [90, 0, 0], 14);
        s.box(trim, 0.005, 0.02, 0.004, [0.255, y + 0.01, 0.2235]);
      }
      for (let i = 0; i < 6; i++) s.box(trim, 0.07, 0.007, 0.006, [0.255, 0.01 - i * 0.018, 0.2055]);
      s.box(tint('white', 0xd9442f), 0.022, 0.014, 0.01, [0.255, -0.125, 0.207]);
      s.box('steelLight', 0.1, 0.016, 0.005, [-0.18, -0.19, 0.207]);
      // Back housing narrowing round the tube, with vents and the cable.
      const back = tint('black', 0x33333a, { rough: 0.7 });
      s.add(softBox(0.52, 0.4, 0.25, 0.02, [1, 1, 2], (p) => { const k = 1 - Math.max(0, -p.z + 0.02) * 1.9; p.x *= k; p.y = p.y * k - 0.0; }), back, [0, -0.005, -0.1]);
      s.box(back, 0.16, 0.14, 0.05, [0, -0.01, -0.232]);
      for (let i = 0; i < 5; i++) s.box(shade(back, 1.7), 0.2 - i * 0.012, 0.008, 0.006, [0, 0.17 - i * 0.012, -0.04 - i * 0.03], [-24, 0, 0]);
      s.add(tube([[0.05, -0.05, -0.25], [0.14, -0.12, -0.255], [0.2, -0.19, -0.2], [0.24, -0.205, -0.06]], 0.008, 5, 3), 'rubber');
      if (dmg > 1) {
        // The case is splitting at the top.
        crack(s, tint('black', 0x0c0c0d), [[-0.24, 0.231, 0.18], [-0.16, 0.232, 0.12], [-0.19, 0.232, 0.06], [-0.08, 0.232, 0.01]], 0.01);
        s.box(shell, 0.2, 0.05, 0.014, [0.16, 0.222, 0.205], [18, 0, -9]);
      }
      // Indoor antenna on some, bent by the first hit.
      if (v !== 0) {
        s.rod(trim, 0.035, 0.03, [0.05, 0.235, 0.05], [0, 0, 0], 12, 0.008);
        s.sides((k) => s.bar('steelLight', [0.05, 0.24, 0.05], [0.05 + k * (dmg && k > 0 ? 0.2 : 0.09), dmg && k > 0 ? 0.255 : 0.305, 0.03], 0.0045, 5));
      }
    },
  },

  officeChair: {
    variants: 3,
    build(s, v, dmg = 0) {
      const cloth = tint('cream', pick([0x3f6f8f, 0x8a3f45, 0x5b6a4a], v), { wear: -0.5 });
      const pl = tint('black', 0x34363a, { rough: 0.5 });
      const foam = tint('cream', 0xf0dc8a);
      // Seat.
      s.add(softBox(0.49, 0.085, 0.46, 0.035, [3, 1, 3], (p) => { if (p.y > 0) p.y += 0.012 * Math.cos(p.x * 6) * Math.cos(p.z * 6); p.x *= 1 - Math.max(0, -p.z) * 0.22; }), cloth, [0, 0.005, 0.01]);
      s.box(pl, 0.4, 0.022, 0.38, [0, -0.045, 0]);
      // Back, on its bent bar; it leans further and further.
      const lean = [0, -13, -26][dmg];
      s.group([0, 0.05, -0.215], [-8 + lean * 0.38, 0, dmg > 1 ? 9 : 0], () => {
        s.add(softBox(0.43, 0.44, 0.07, 0.034, [4, 3, 1], (p) => { p.z += 0.5 * p.x * p.x - 0.012; p.x *= 1 - Math.max(0, p.y) * 0.25; }), cloth, [0, 0.33, -0.012]);
        s.add(softBox(0.36, 0.37, 0.03, 0.014, [2, 1, 1], (p) => { p.z += 0.5 * p.x * p.x; }), pl, [0, 0.33, -0.046]);
        if (dmg) {
// Torn cloth, the foam bulging out.
          const k = dmg > 1 ? 1.5 : 1;
          const tear: V2[] = [[-0.075, 0.06], [-0.03, 0.035], [0.0, 0.05], [0.07, -0.02], [0.06, -0.05], [0.025, -0.035], [-0.01, -0.06], [-0.06, -0.01]];
          s.add(extrude(tear.map(([x, y]): V2 => [x * k * 1.18, y * k * 1.18]), 0.004, 0), shade(cloth, 0.45), [-0.04, 0.38, 0.0265], [0, 0, 0]);
          s.add(extrude(tear.map(([x, y]): V2 => [x * k, y * k]), 0.02, 0.004), foam, [-0.04, 0.38, 0.024]);
        }
      });
      s.add(tube([[0, -0.055, 0.02], [0, -0.06, -0.2], [0, -0.01, -0.262], [0, 0.18, -0.275]], 0.017, 7, 3), 'steelLight');
      // Armrests: one comes off its screws.
      s.sides((k) => {
        const loose = dmg > 1 && k > 0;
        s.group([k * 0.235, -0.04, 0], [0, 0, loose ? -20 : 0], () => {
          s.add(tube([[k * -0.03, 0, 0.0], [k * 0.02, 0.0, 0], [k * 0.025, 0.2, -0.02]], 0.013, 6), 'aluDark');
          s.add(softBox(0.05, 0.028, 0.24, 0.012), pl, [k * 0.022, 0.215, 0]);
        });
      });
      // Gas lift and lever.
      s.box(pl, 0.13, 0.035, 0.15, [0, -0.065, 0]);
      s.rod('steelLight', 0.018, 0.16, [0, -0.15, 0], [0, 0, 0], 12);
      s.rod(pl, 0.032, 0.15, [0, -0.27, 0], [0, 0, 0], 12);
      s.bar(pl, [0.05, -0.06, 0.03], [0.21, -0.075, 0.05], 0.007, 5);
      // Star base on five castors; the nearly broken one has lost a castor and a leg droops.
      const alu = v === 2 ? pl : 'alu' as Ink;
      s.rod(alu, 0.045, 0.05, [0, -0.345, 0], [0, 0, 0], 14);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + 0.3, bad = dmg > 0 && i === 1;
        s.group([0, -0.35, 0], [0, (a * 180) / Math.PI, 0], () => {
          s.add(tube([[0.03, 0.005, 0], [0.16, 0, 0], [0.275, bad ? -0.045 : -0.02, 0]], (t) => 0.021 - t * 0.007, 5), alu);
          if (bad && dmg > 1) return;
          s.group([0.272, -0.062, 0], [bad ? 35 : 0, i * 50, 0], () => {
            s.sides((k) => s.rod(pl, 0.029, 0.016, [0, 0, k * 0.013], [90, 0, 0], 9));
            s.box('steelDark', 0.026, 0.026, 0.036, [0, 0.02, 0]);
          });
        });
      }
    },
  },

  glazedWindow: {
    variants: 3,
    build(s, v, dmg = 0) {
      const frame: Ink = pick<Ink>(['alu', tint('wood', 0xa9744a), tint('white', 0xf1efe8, { rough: 0.35 })], v);
      const inner = shade(frame, 0.86);
      const W = 1.03, H = 0.88, t = 0.062;
      s.sides((k) => {
        s.box(frame, W, t, 0.068, [0, k * (H / 2 - t / 2), 0], [0, 0, 0], 0.01);
        s.box(frame, t, H - 2 * t, 0.068, [k * (W / 2 - t / 2), 0, 0], [0, 0, 0], 0.01);
        s.box('rubber', W - 2 * t, 0.008, 0.03, [0, k * (H / 2 - t - 0.004), 0]);
        s.box('rubber', 0.008, H - 2 * t, 0.03, [k * (W / 2 - t - 0.004), 0, 0]);
      });
      // Two casements side by side; their panes: light sheets, crossed by the reflection of the sky.
      const loose = dmg > 1 ? 5 : 0;
      s.sides((k) => s.group([k * 0.2265, 0, 0], [0, 0, k > 0 ? -loose : 0], () => {
        const cw = 0.435, ch = 0.74, c = 0.04;
        s.sides((q) => {
          s.box(inner, cw, c, 0.05, [0, q * (ch / 2 - c / 2), 0.004]);
          s.box(inner, c, ch - 2 * c, 0.05, [q * (cw / 2 - c / 2), 0, 0.004]);
        });
        const gw = cw - 2 * c, gh = ch - 2 * c;
        const glass = tint('white', 0x9cc3cf, { rough: 0.05, metal: 0.45, wear: 0 });
        const broken = dmg > 1 && k > 0;
        if (broken) {
          // Teeth of glass left in the frame.
          const teeth: V2[][] = [[[-gw / 2, -gh / 2], [gw / 2, -gh / 2], [gw / 2, -gh * 0.2], [gw * 0.2, -gh * 0.36], [0, -gh * 0.22], [-gw * 0.25, -gh * 0.38], [-gw / 2, -gh * 0.05]],
            [[gw / 2, gh / 2], [-gw / 2, gh / 2], [-gw / 2, gh * 0.24], [-gw * 0.15, gh * 0.36], [gw * 0.1, gh * 0.2], [gw / 2, gh * 0.33]]];
          for (const p of teeth) s.add(extrude(p, 0.006, 0), glass);
        } else {
          s.box(glass, gw, gh, 0.006);
          for (const z of [-1, 1]) for (const [x, w] of [[-0.05, 0.05], [0.03, 0.02]]) {
            s.add(extrude([[x - 0.12, -gh * 0.42], [x - 0.12 + w, -gh * 0.42], [x + 0.1 + w, gh * 0.42], [x + 0.1, gh * 0.42]], 0.0015, 0), tint('white', 0xd2e8ee, { rough: 0.05, metal: 0.3, wear: 0 }), [0, 0, z * 0.0035]);
          }
          if (dmg) {
            const inn = (x: number, y: number) => Math.abs(x) < gw / 2 && Math.abs(y) < gh / 2;
            for (const z of [-1, 1]) if (k > 0 || dmg > 1) star(s, tint('white', 0xffffff, { rough: 0.4 }), 0.03 * z * k, 0.08, z * 0.0055, 0.32, 11, z, inn);
          }
        }
      }));
      // Handle and hinges.
      s.box('steelLight', 0.026, 0.09, 0.012, [0.03, -0.02, 0.034]);
      s.box('steelLight', 0.018, 0.1, 0.014, [0.03, dmg ? -0.05 : -0.055, 0.044], [0, 0, dmg ? 35 : 0]);
      s.sides((k) => { for (const y of [-0.26, 0.26]) s.rod('steel', 0.011, 0.07, [k * 0.448, y, 0.034], [0, 0, 0], 8); });
      if (v === 1) s.box(tint('white', 0xf3ead6), 0.2, 0.03, 0.004, [-0.3, 0.41, 0.0355]);
    },
  },

  deskFan: {
    variants: 3,
    build(s, v, dmg = 0) {
      const body = tint('white', pick([0xe9e6da, 0x86b7ad, 0xd86a4a], v), { rough: 0.35, wear: 0.1 });
      const dark = tint('black', 0x33363b);
      // Base, neck, buttons.
      s.add(lathe([[0, -0.31], [0.148, -0.31], [0.152, -0.296], [0.14, -0.275], [0.06, -0.262], [0, -0.26]], 20), body);
      s.rod('rubber', 0.12, 0.01, [0, -0.309, 0], [0, 0, 0], 18);
      for (let i = 0; i < 4; i++) s.box(i === 3 ? tint('white', 0xd9342b) : dark, 0.018, 0.012, 0.026, [-0.036 + i * 0.024, -0.262, 0.085], [12, 0, 0]);
      s.add(lathe([[0.026, -0.27], [0.02, -0.18], [0.02, -0.06]], 12), 'steelLight', [0, 0, -0.03]);
      const tilt = [0, 9, 20][dmg];
      s.group([0, -0.06, -0.03], [tilt, 0, dmg > 1 ? 13 : 0], () => {
        // Motor.
        s.add(lathe([[0, -0.075], [0.045, -0.07], [0.062, -0.045], [0.064, 0.03], [0.05, 0.05], [0, 0.052]], 16), body, [0, 0.18, -0.03], [90, 0, 0]);
        s.box(dark, 0.034, 0.09, 0.05, [0, 0.07, -0.01]);
        s.group([0, 0.18, 0.06], [90, 0, 0], () => {
          // Blades on Z after the turn, then the two halves of the cage.
          for (let i = 0; i < 3; i++) {
            if (dmg > 1 && i === 2) continue;
            const blade: V2[] = [[0.02, -0.022], [0.09, -0.075], [0.165, -0.07], [0.185, -0.01], [0.15, 0.055], [0.07, 0.045], [0.02, 0.022]];
            s.group([0, 0, 0], [0, i * 120 + 20, 0], () => s.add(extrude(blade, 0.006, 0.002), tint('aluBright', v === 1 ? 0xe6d79a : 0xb9d3dc, { rough: 0.2 }), [0, 0, 0], [78, 0, 0]));
          }
          s.rod('steelLight', 0.032, 0.04, [0, 0.004, 0], [0, 0, 0], 14);
          const wire: Ink = 'steelLight', R = 0.215;
          const dent = dmg ? 0.03 : 0;
          s.add(torus(R, 0.007, 26, 5), wire);
          s.sides((k) => {
            s.add(torus(R * 0.62, 0.0035, 18, 4), wire, [0, k * 0.055, 0]);
            for (let i = 0; i < 13; i++) {
              if (dmg > 1 && k > 0 && (i === 3 || i === 4 || i === 5)) continue;
              const a = (i / 13) * TAU, hit = k > 0 && i > 1 && i < 7 ? dent : 0;
              s.add(tube([[Math.cos(a) * R, 0, Math.sin(a) * R], [Math.cos(a) * R * 0.62, k * 0.055 - hit, Math.sin(a) * R * 0.62], [Math.cos(a) * 0.03, k * 0.068, Math.sin(a) * 0.03]], 0.0028, 3), wire);
            }
          });
          s.rod(body, 0.036, 0.012, [0, 0.07, 0], [0, 0, 0], 16);
          s.rod(tint('white', 0xd9342b), 0.014, 0.004, [0, 0.077, 0], [0, 0, 0], 10);
        });
      });
      s.add(tube([[0, -0.27, -0.13], [0.07, -0.285, -0.16], [0.14, -0.3, -0.09]], 0.007, 5, 3), 'rubber');
    },
  },

  microwave: {
    variants: 3,
    build(s, v, dmg = 0) {
      const shell = pick<Ink>([tint('white', 0xeceae2, { rough: 0.35, wear: 0.1 }), tint('black', 0x43464c, { rough: 0.4 }), tint('white', 0xc9584a, { rough: 0.35, wear: 0.1 })], v);
      const dark = tint('black', 0x24272b, { rough: 0.3 }), W = 0.5, H = 0.29, D = 0.36;
      // Case, its top dented by the hits.
      s.add(softBox(W, H - 0.02, D, 0.018, dmg ? [3, 1, 2] : [1, 1, 1], (p) => {
        if (!dmg || p.y < 0) return;
        const d = Math.hypot(p.x - 0.1, p.z + 0.02);
        if (d < 0.2) p.y -= 0.04 * dmg * (1 - d / 0.2);
      }), shell, [0, 0.006, -0.012]);
      s.sides((k) => { for (const z of [-0.14, 0.12]) s.rod('rubber', 0.018, 0.02, [k * 0.2, -H / 2 + 0.002, z], [0, 0, 0], 6); });
      // Oven behind the door, seen once it hangs open: light walls, the glass plate.
      const open = [0, 16, 42][dmg];
      s.box(shade(shell, 0.8), W - 0.01, H - 0.035, 0.012, [0, 0.006, 0.168]);
      s.box(tint('white', 0xbfc4c2, { rough: 0.3 }), 0.3, 0.2, 0.006, [-0.075, 0.006, 0.173]);
      s.box(dark, 0.27, 0.17, 0.006, [-0.075, 0.006, 0.1745]);
      s.box({ ...tint('lamp', 0xffd98a), glow: 0.1 }, 0.03, 0.02, 0.004, [0.035, 0.07, 0.178]);
      s.add(lathe([[0, 0], [0.1, 0], [0.104, 0.008], [0, 0.004]], 14), 'glass', [-0.075, -0.07, 0.172], [0, 0, 0], [1, 1, 0.16]);
      // Door on its left hinge, meshed window, handle.
      s.group([-0.238, 0.006, 0.176], [0, -open * 0.35, dmg > 1 ? -6 : 0], () => {
        const w = 0.335, h = H - 0.045;
        s.add(softBox(w, h, 0.022, 0.009), shell, [w / 2, 0, 0]);
        s.add(softBox(w - 0.08, h - 0.075, 0.008, 0.004), tint('black', 0x1c2226, { rough: 0.08, metal: 0.3 }), [w / 2 - 0.012, 0, 0.01]);
        for (let i = 0; i < 5; i++) s.box(tint('black', 0x3d474d), w - 0.11, 0.004, 0.003, [w / 2 - 0.012, -0.055 + i * 0.0275, 0.0145], [0, 0, 0], 0);
        s.box('steelLight', 0.014, h - 0.06, 0.018, [w - 0.018, 0, 0.0195]);
        if (dmg) star(s, tint('white', 0xe4eef0), w / 2, 0.01, 0.0168, dmg > 1 ? 0.12 : 0.08, 7, 1, (x, y) => Math.abs(x - w / 2 + 0.012) < (w - 0.09) / 2 && Math.abs(y) < (h - 0.085) / 2);
      });
      // Panel: clock, keys, knob.
      s.group([0.172, 0.006, 0.18], [0, 0, dmg > 1 ? 5 : 0], () => {
        s.box(dark, 0.118, H - 0.05, 0.012);
        s.box({ ...tint('black', dmg > 1 ? 0x20302a : 0x57e0a0), glow: dmg > 1 ? 0 : 0.18 }, 0.08, 0.03, 0.004, [0, 0.085, 0.008]);
        for (let i = 0; i < 9; i++) s.box(i === 8 ? tint('white', 0x57a04a) : tint('white', 0xd8d6cc), 0.022, 0.014, 0.004, [-0.03 + (i % 3) * 0.03, 0.045 - Math.floor(i / 3) * 0.022, 0.008], [0, 0, 0], 0);
        s.rod('steelLight', 0.026, 0.016, [0, -0.065, 0.012], [90, 0, 0], 12);
        s.box(dark, 0.005, 0.02, 0.003, [0, -0.057, 0.021]);
      });
      // Vents, cord.
      s.sides((k) => { for (let i = 0; i < 5; i++) s.box(dark, 0.004, 0.06, 0.008, [k * (W / 2 + 0.0005), 0.05, -0.13 + i * 0.022], [0, 0, 0], 0); });
      s.add(tube([[0.12, -0.05, -0.19], [0.17, -0.09, -0.2], [0.1, -0.12, -0.2], [0.0, -0.1, -0.195]], 0.007, 5, 3), 'rubber');
      if (dmg > 1) crack(s, 'black', [[-0.22, 0.1435, 0.02], [-0.14, 0.144, -0.03], [-0.16, 0.144, -0.09], [-0.08, 0.144, -0.14]], 0.007);
    },
  },

  miniFridge: {
    variants: 3,
    build(s, v, dmg = 0) {
      const enamel = tint('white', pick([0xf0eee6, 0x9cc7bd, 0xe5b04a], v), { rough: 0.28, wear: 0.08 + dmg * 0.18 }), inner = tint('white', 0xdfe8ea, { rough: 0.4 });
      const W = 0.5, H = 0.8, D = 0.42;
      const dent = (g: number) => (p: THREE.Vector3) => {
        if (dmg < g) return;
        const d = Math.hypot(p.x - W / 2, p.y - 0.12, p.z);
        if (d < 0.26) p.x -= 0.07 * dmg * (1 - d / 0.26);
      };
      s.add(softBox(W, H, D, 0.03, dmg ? [3, 5, 3] : [1, 1, 1], dent(1)), enamel, [0, 0.01, -0.04]);
      s.box(tint('black', 0x33363c), W - 0.05, 0.05, D - 0.06, [0, -0.395, -0.04]);
      s.box(shade(inner, 0.7), W - 0.05, H - 0.06, 0.008, [0, 0.01, 0.172]);
      // Door: round, chrome handle; it ends up ajar, a shelf showing with what was forgotten on it.
      const open = [0, 9, 20][dmg];
      if (dmg) {
        s.box(shade(inner, 0.45), W - 0.11, H - 0.12, 0.008, [0, 0.01, 0.175]);
        for (const y of [-0.16, 0.08]) s.box(inner, W - 0.11, 0.012, 0.012, [0, y, 0.18]);
      }
      s.group([-W / 2 + 0.01, 0.01, 0.182], [0, -open * 0.6, dmg > 1 ? -2 : 0], () => {
        const w = W - 0.01;
        s.add(softBox(w, H - 0.01, 0.06, 0.028, [2, 2, 1], (p) => { if (p.z > 0) p.z += 0.012 * Math.cos((p.x / w) * 3) * Math.cos((p.y / H) * 3); }), enamel, [w / 2, 0, 0.032]);
        s.box('rubber', w - 0.03, H - 0.04, 0.01, [w / 2, 0, -0.001]);
        s.box('chrome', 0.022, 0.17, 0.02, [w - 0.045, 0.14, 0.076], [0, 0, dmg > 1 ? 14 : 0], 0.008);
        s.sides((k) => s.box('chrome', 0.02, 0.02, 0.03, [w - 0.045, 0.14 + k * 0.07, 0.064]));
        s.box('chrome', 0.12, 0.022, 0.006, [0.1, 0.32, 0.0665]);
        // Magnets and a child's drawing.
        s.box('cream', 0.12, 0.15, 0.003, [0.19, 0.03, 0.0735], [0, 0, 5]);
        s.rod(tint('white', 0xf2b632), 0.022, 0.004, [0.22, 0.065, 0.075], [90, 0, 0], 10);
        s.add(extrude([[-0.03, -0.03], [0.03, -0.03], [0.03, 0.005], [0, 0.03], [-0.03, 0.005]], 0.003, 0), tint('white', 0xd9563c), [0.175, 0.005, 0.0755]);
        for (const [x, y, c] of [[0.17, 0.105, 0xd9342b], [0.33, -0.1, 0x3f9a6d], [0.3, 0.24, 0x2f8fd0]]) s.rod(tint('white', c), 0.014, 0.01, [x, y, 0.075], [90, 0, 0], 10);
      });
      s.sides((k) => s.rod('steel', 0.012, 0.03, [-W / 2 + 0.012, 0.01 + k * 0.37, 0.19], [0, 0, 0], 8));
      // Back: its copper grid and the black compressor.
      const path: V3[] = [];
      for (let i = 0; i < 7; i++) { const x = i % 2 ? 0.19 : -0.19, y = 0.32 - i * 0.075; path.push([x, y, -0.262], [-x, y, -0.262]); }
      s.add(tube(path, 0.0065, 4), 'copper');
      s.add(rod(0.075, 0.13, 14, 0.03), 'black', [0.05, -0.31, -0.2]);
      s.add(tube([[0.05, -0.24, -0.2], [0.1, -0.2, -0.25], [0.19, -0.14, -0.262]], 0.0065, 5, 3), 'copper');
      if (dmg > 1) crack(s, 'black', [[0.252, 0.25, 0.1], [0.235, 0.18, 0.04], [0.23, 0.12, 0.08], [0.236, 0.02, 0.0]], 0.008);
    },
  },

  bicycle: {
    variants: 3,
    build(s, v, dmg = 0) {
      const ink = tint('white', pick([0xd9442f, 0x3f9a8a, 0x3f6fb5], v), { rough: 0.3, metal: 0.15, wear: 0.15 }), lug = shade(ink, 0.75);
      // Wheels: the front one buckles.
      const wheel = (x: number, bent: number) => s.group([x, -0.15, 0], [90, 0, 0], () => {
        const wob = (r: number) => (p: THREE.Vector3) => { if (bent) p.y += bent * 0.02 * Math.sin(Math.atan2(p.z, p.x) * 2) * (Math.hypot(p.x, p.z) / r); };
        s.add(warp(torus(0.325, 0.017, 20, 4), wob(0.325)), 'rubber');
        s.add(warp(torus(0.303, 0.009, 20, 3), wob(0.325)), 'aluBright');
        for (let i = 0; i < 12; i++) {
          if (bent > 1 && i % 5 === 1) continue;
          const a = (i / 12) * TAU, b = a + (i % 2 ? 0.45 : -0.45), e = i % 2 ? 0.024 : -0.024;
          s.bar('steelLight', [Math.cos(b) * 0.025, e, Math.sin(b) * 0.025], [Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3], 0.003, 3);
        }
        s.rod('steelLight', 0.022, 0.07, [0, 0, 0], [0, 0, 0], 7);
      });
      wheel(-0.53, 0);
      wheel(0.53, dmg);
      const bb: V3 = [-0.1, -0.17, 0], seat: V3 = [-0.22, 0.24, 0], head: V3 = [0.33, 0.26, 0], head2: V3 = [0.36, 0.14, 0], ax: V3 = [-0.53, -0.15, 0];
      // A step-through frame for the second one.
      if (v === 1) s.add(tube([[-0.17, 0.08, 0], [0.0, -0.02, 0], [0.18, 0.04, 0], head], 0.016, 6, 2), ink);
      else s.bar(ink, seat, head, 0.016, 6);
      s.bar(ink, bb, head2, 0.019, 6);
      s.bar(ink, bb, [-0.24, 0.31, 0], 0.016, 6);
      s.bar(lug, [0.32, 0.3, 0], [0.375, 0.1, 0], 0.021, 6);
      s.sides((k) => {
        s.add(tube([[bb[0], bb[1], k * 0.02], [-0.3, -0.16, k * 0.032], [ax[0], ax[1], k * 0.036]], 0.009, 4), ink);
        s.add(tube([[seat[0], seat[1] - 0.02, k * 0.014], [-0.36, 0.06, k * 0.032], [ax[0], ax[1], k * 0.036]], 0.008, 4), ink);
        s.add(tube([[0.375, 0.1, k * 0.028], [0.42, -0.02, k * 0.032], [0.53, -0.15, k * 0.036]], 0.011, 4), dmg > 1 ? 'rust' : ink);
      });
      // Saddle, handlebar (turned askew by the hits), bell, lamp.
      s.bar('steelLight', [-0.235, 0.28, 0], [-0.255, 0.4, 0], 0.012, 7);
      s.add(softBox(0.24, 0.045, 0.13, 0.02, [2, 1, 1], (p) => { p.z *= p.x > 0 ? 1 - p.x * 5.6 : 1; p.y += p.x < -0.05 ? 0.008 : 0; }), tint('rubber', 0x5b4030), [-0.24, 0.42, 0], [0, 0, dmg > 1 ? 14 : 0]);
      s.group([0.315, 0.32, 0], [0, [0, 12, 30][dmg], 0], () => {
        s.bar('steelLight', [0, -0.03, 0], [-0.01, 0.1, 0], 0.012, 7);
        s.sides((k) => {
          s.add(tube([[0.03, 0.1, 0], [0.045, 0.125, k * 0.08], [0.0, 0.135, k * 0.17], [-0.045, 0.13, k * 0.215]], 0.0095, 5, 1), 'steelLight');
          s.bar('rubber', [-0.012, 0.135, k * 0.175], [-0.05, 0.13, k * 0.222], 0.015, 7);
        });
        s.bar('steelLight', [-0.01, 0.1, 0], [0.035, 0.1, 0], 0.012, 6);
        s.add(ball(0.02, 0), 'chrome', [0.03, 0.135, -0.09]);
        if (dmg < 2) { s.add(lathe([[0, -0.04], [0.02, -0.035], [0.034, 0.012], [0.03, 0.018]], 10), 'chrome', [0.075, 0.03, 0], [0, 0, -90]); s.rod('lamp', 0.029, 0.006, [0.091, 0.03, 0], [0, 0, 90], 10); }
      });
      // Drive: chainring, crank and pedals, chain (hanging once hit), rear cog.
      s.add(torus(0.062, 0.007, 14, 3), 'steelDark', [bb[0], bb[1], 0.036], [90, 0, 0]);
      for (let i = 0; i < 3; i++) s.group([bb[0], bb[1], 0.036], [0, 0, i * 60], () => s.box('steelDark', 0.12, 0.012, 0.005, [0, 0, 0], [0, 0, 0], 0));
      s.sides((k) => { s.bar('steelLight', [bb[0], bb[1], k * 0.045], [bb[0] + k * 0.1, bb[1] - k * 0.09, k * 0.05], 0.008, 5); });
      s.rod('steelLight', 0.018, 0.1, bb, [90, 0, 0], 7);
      s.sides((k) => s.box('rubber', 0.07, 0.018, 0.035, [bb[0] + k * 0.1, bb[1] - k * 0.09, k * 0.052], [0, 0, 0], 0));
      s.rod('steelDark', 0.032, 0.008, [ax[0], ax[1], 0.034], [90, 0, 0], 10);
      s.bar('steelDark', [bb[0], bb[1] + 0.062, 0.036], [ax[0], ax[1] + 0.032, 0.036], 0.0045, 4);
      s.add(tube(dmg ? [[bb[0], bb[1] - 0.062, 0.036], [-0.24, -0.3, 0.05], [-0.4, -0.29, 0.05], [ax[0], ax[1] - 0.032, 0.036]] : [[bb[0], bb[1] - 0.062, 0.036], [ax[0], ax[1] - 0.032, 0.036]], 0.0045, 4, dmg ? 3 : 0), 'steelDark');
      // Mudguard; a rack or a basket.
      s.add(torus(0.352, 0.012, 12, 4, Math.PI * 0.72), lug, [ax[0], ax[1], 0], [-90, 0, 0], [1, 2, 1]);
      if (v !== 0) {
        s.group([-0.52, 0.225, 0], [0, 0, dmg > 1 ? 10 : 0], () => { s.sides((k) => { s.bar('steelLight', [-0.14, 0, k * 0.05], [0.24, 0, k * 0.035], 0.006, 5); }); for (const x of [-0.13, -0.03, 0.07]) s.bar('steelLight', [x, 0, -0.05], [x, 0, 0.05], 0.005, 4); });
      }
    },
  },
};
