import * as THREE from 'three';
import type { FindId } from '../data/findShapes';
import type { ItemModel } from './itemModels';
import { shade, tint, type Ink } from '../render/sculpt';
import { ball, extrude, lathe, rod, softBox, torus, tube, warp, type V2, type V3 } from '../render/geometry';

/** The rare finds: premium finishes (gold, brass, lacquer) and one strong silhouette each. Front = +Z. */

const TAU = Math.PI * 2;
const lacquer = (color: number) => tint('white', color, { rough: 0.16, metal: 0.05, wear: 0 });
const RED = lacquer(0xd8322c), TEAL = lacquer(0x1f9e97), IVORY = lacquer(0xf7ecd2), JET = lacquer(0x26242b);

export const FIND_MODELS: Record<FindId, ItemModel> = {
  goldenGnome: {
    build(s) {
      // Boots, belly, beard, nose, pointed hat, and a lantern: gold all over, two tones so that the shapes read.
      s.rod('goldDark', 0.15, 0.04, [0, -0.28, 0], [0, 0, 0], 20);
      s.sides((k) => s.add(ball(0.06, 1), 'goldDark', [k * 0.055, -0.235, 0.05], [0, 0, 0], [0.9, 0.7, 1.4]));
      s.add(lathe([[0.06, -0.24], [0.115, -0.2], [0.135, -0.13], [0.125, -0.05], [0.09, 0.02], [0.05, 0.05], [0, 0.06]], 18), 'gold');
      s.add(torus(0.134, 0.013, 18, 5), 'goldDark', [0, -0.13, 0]);
      s.box('brass', 0.05, 0.04, 0.02, [0, -0.13, 0.137]);
      s.add(ball(0.085, 2), 'gold', [0, 0.06, 0]);
      s.add(warp(lathe([[0, -0.17], [0.03, -0.13], [0.066, -0.05], [0.08, 0.02], [0.05, 0.05], [0, 0.05]], 14), (p) => {
        p.x *= 1 + 0.12 * Math.sin(p.y * 90); p.z *= 0.55;
      }), tint('gold', 0xffe49a), [0, 0.035, 0.065], [-12, 0, 0]);
      s.add(ball(0.024, 1), 'gold', [0, 0.075, 0.108]);
      s.sides((k) => { s.add(ball(0.01, 1), JET, [k * 0.03, 0.1, 0.088]); s.add(ball(0.035, 1), tint('gold', 0xffe49a), [k * 0.032, 0.045, 0.108], [0, 0, k * -20], [1.2, 0.5, 0.6]); });
      s.add(warp(lathe([[0.104, -0.01], [0.108, 0.015], [0.088, 0.035], [0.06, 0.1], [0.03, 0.16], [0, 0.2]], 16), (p) => { p.x += p.y > 0.05 ? (p.y - 0.05) * (p.y - 0.05) * 2.2 : 0; }), 'goldDark', [0, 0.105, 0]);
      s.sides((k) => { s.add(tube([[k * 0.1, 0.0, 0], [k * 0.155, -0.05, 0.03], [k * 0.135, -0.1, 0.09]], 0.027, 7, 3), 'gold'); s.add(ball(0.03, 1), tint('gold', 0xffe49a), [k * 0.132, -0.105, 0.1]); });
      s.add(lathe([[0, -0.06], [0.026, -0.06], [0.03, -0.045], [0.03, 0], [0.012, 0.022], [0, 0.026]], 8), { ...tint('lamp', 0xffd070), glow: 0.35 }, [0.14, -0.165, 0.11]);
      s.add(torus(0.016, 0.004, 10, 4), 'goldDark', [0.14, -0.13, 0.11], [90, 0, 0]);
    },
  },

  vintageRadio: {
    build(s) {
      const arch = new THREE.Shape();
      arch.moveTo(-0.24, -0.14); arch.lineTo(0.24, -0.14); arch.lineTo(0.24, 0.04); arch.absarc(0.13, 0.04, 0.11, 0, Math.PI / 2, false); arch.lineTo(-0.13, 0.15);
      arch.absarc(-0.13, 0.04, 0.11, Math.PI / 2, Math.PI, false); arch.lineTo(-0.24, -0.14);
      s.add(extrude(arch, 0.19, 0.016, 2), { ...tint('walnut', 0x9b4f24), rough: 0.16 });
      s.box('walnut', 0.5, 0.025, 0.2, [0, -0.145, 0]);
      // Speaker cloth behind brass bars, the lit dial, knobs.
      s.box(tint('cream', 0xe9cf95), 0.22, 0.2, 0.006, [-0.1, 0.01, 0.097]);
      for (let i = 0; i < 5; i++) s.box('brass', 0.01, 0.21, 0.012, [-0.18 + i * 0.04, 0.01, 0.101]);
      s.add(torus(0.075, 0.01, 22, 6), 'brass', [0.125, 0.045, 0.1], [90, 0, 0]);
      s.rod({ ...tint('lamp', 0xffdf9c), glow: 0.3 }, 0.07, 0.008, [0.125, 0.045, 0.098], [90, 0, 0], 20);
      s.box(RED, 0.006, 0.06, 0.006, [0.137, 0.062, 0.105], [0, 0, -24]);
      for (let i = 0; i < 7; i++) { const a = 0.3 + i * 0.42; s.box(JET, 0.004, 0.012, 0.004, [0.125 + Math.cos(a) * 0.057, 0.045 + Math.sin(a) * 0.057, 0.103], [0, 0, (a * 360) / TAU - 90]); }
      for (const x of [0.075, 0.175]) { s.rod(IVORY, 0.026, 0.03, [x, -0.085, 0.108], [90, 0, 0], 12); s.rod('brass', 0.012, 0.034, [x, -0.085, 0.108], [90, 0, 0], 8); }
      s.sides((k) => s.box('brass', 0.03, 0.02, 0.03, [k * 0.2, -0.158, 0.07]));
    },
  },

  gramophone: {
    build(s) {
      s.box({ ...tint('walnut', 0x8a4520), rough: 0.18 }, 0.34, 0.12, 0.34, [0, -0.25, 0]);
      for (const [y, w] of [[-0.325, 0.38], [-0.185, 0.36]]) s.box('walnut', w, 0.028, w, [0, y, 0]);
      s.box('brass', 0.12, 0.05, 0.006, [0, -0.25, 0.172]);
      s.rod(JET, 0.14, 0.012, [0.0, -0.162, 0.01], [0, 0, 0], 24);
      s.add(torus(0.09, 0.002, 20, 3), 'iron', [0, -0.156, 0.01]);
      s.rod(RED, 0.045, 0.006, [0.0, -0.155, 0.01], [0, 0, 0], 14);
      // The fluted horn, on its curved neck, opening forward and up.
      const flute = (p: THREE.Vector3) => {
        const r = Math.hypot(p.x, p.z), a = Math.atan2(p.z, p.x), k = 1 + 0.055 * Math.max(0, (r - 0.05) / 0.15) * Math.cos(a * 9);
        p.x *= k; p.z *= k;
      };
      const horn: V2[] = [[0.018, -0.17], [0.026, -0.08], [0.045, 0.0], [0.082, 0.065], [0.14, 0.11], [0.205, 0.128]];
      s.group([0, 0.16, 0.07], [52, 0, 0], () => {
        s.add(warp(lathe(horn, 36), flute), 'brass');
        s.add(warp(lathe([...horn].reverse().map(([r, y]): V2 => [r - 0.004, y + 0.004]), 36), flute), 'gold');
      });
      s.add(tube([[0.0, 0.055, -0.065], [0, 0.0, -0.135], [0, -0.08, -0.155], [0, -0.17, -0.14]], 0.02, 8, 4), 'brassDark');
      s.add(tube([[0, -0.1, -0.15], [0.09, -0.11, -0.11], [0.075, -0.135, 0.0]], 0.009, 6, 3), 'chrome');
      s.rod('chrome', 0.024, 0.02, [0.073, -0.14, 0.01], [90, 0, 0], 10);
      s.add(tube([[0.17, -0.25, 0.05], [0.22, -0.25, 0.05], [0.22, -0.2, 0.05]], 0.008, 6), 'brassDark');
      s.rod(JET, 0.014, 0.04, [0.235, -0.2, 0.05], [0, 0, 90], 8);
    },
  },

  cuckooClock: {
    build(s) {
      const wd = tint('walnut', 0x94552c), green = lacquer(0x4d8f43);
      const house: V2[] = [[-0.13, -0.12], [0.13, -0.12], [0.13, 0.08], [0, 0.21], [-0.13, 0.08]];
      s.add(extrude(house, 0.13, 0.008), wd, [0, 0.05, -0.02]);
      // Roof with shingle rows, leaves around the dial.
      s.sides((k) => {
        s.group([k * 0.085, 0.19, 0], [0, 0, k * -45], () => { for (let i = 0; i < 4; i++) s.box(i % 2 ? RED : shade(RED, 0.78), 0.068, 0.022, 0.2, [k * (-0.09 + i * 0.06), 0.014 - i * 0.004, 0], [0, 0, k * -5]); });
        for (let i = 0; i < 4; i++) s.add(ball(0.034, 1), green, [k * (0.115 + (i % 2) * 0.02), 0.06 - i * 0.055, 0.055], [0, 0, k * (30 + i * 25)], [1.4, 0.6, 0.4]);
      });
      s.rod(IVORY, 0.08, 0.014, [0, 0.01, 0.05], [90, 0, 0], 22);
      s.add(torus(0.08, 0.008, 22, 5), 'brass', [0, 0.01, 0.055], [90, 0, 0]);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; s.box(JET, 0.005, i % 3 ? 0.012 : 0.02, 0.004, [Math.sin(a) * 0.064, 0.01 + Math.cos(a) * 0.064, 0.058], [0, 0, (-a * 360) / TAU]); }
      s.box(JET, 0.007, 0.05, 0.005, [0.012, 0.03, 0.061], [0, 0, -28]);
      s.box(JET, 0.007, 0.036, 0.005, [-0.015, 0.018, 0.061], [0, 0, 60]);
      // The bird on its perch, out of its little door.
      s.box(JET, 0.06, 0.066, 0.006, [0, 0.145, 0.046]);
      s.box(green, 0.03, 0.066, 0.006, [-0.045, 0.145, 0.06], [0, -50, 0]);
      s.bar('woodPale', [0, 0.118, 0.04], [0, 0.118, 0.12], 0.006, 5);
      s.add(ball(0.026, 1), lacquer(0x3f8fd0), [0, 0.145, 0.095], [20, 0, 0], [0.85, 0.9, 1.3]);
      s.add(ball(0.018, 1), lacquer(0x3f8fd0), [0, 0.17, 0.115]);
      s.add(rod(0.007, 0.022, 5, 0.001, 0.001), 'amber', [0, 0.168, 0.14], [90, 0, 0]);
      // Pendulum and the two pine cone weights.
      s.box('brassDark', 0.008, 0.18, 0.004, [0, -0.16, -0.0]);
      s.rod('brass', 0.034, 0.012, [0, -0.245, 0], [90, 0, 0], 14);
      s.sides((k) => {
        s.box('brassDark', 0.005, 0.14, 0.004, [k * 0.07, -0.14, 0.0]);
        s.add(lathe([[0, -0.07], [0.012, -0.06], [0.022, -0.04], [0.018, -0.035], [0.026, -0.01], [0.021, -0.005], [0.026, 0.02], [0.014, 0.04], [0, 0.045]], 8), 'brassDark', [k * 0.07, -0.25 + k * 0.03, 0.0]);
      });
    },
  },

  toyRobot: {
    build(s) {
      s.add(softBox(0.22, 0.23, 0.16, 0.022), TEAL);
      s.box(IVORY, 0.16, 0.12, 0.01, [0, 0.02, 0.08]);
      s.rod({ ...tint('lamp', 0xffb347), glow: 0.35 }, 0.02, 0.014, [-0.045, 0.045, 0.086], [90, 0, 0], 12);
      s.rod({ ...tint('lamp', 0xff5c46), glow: 0.3 }, 0.02, 0.014, [0.005, 0.045, 0.086], [90, 0, 0], 12);
      s.rod('brass', 0.018, 0.014, [0.052, 0.045, 0.086], [90, 0, 0], 12);
      for (let i = 0; i < 4; i++) s.box(JET, 0.012, 0.035, 0.012, [-0.05 + i * 0.033, -0.012, 0.083]);
      s.add(softBox(0.16, 0.13, 0.14, 0.02), RED, [0, 0.195, 0]);
      s.box('chrome', 0.2, 0.02, 0.09, [0, 0.122, 0]);
      s.sides((k) => {
        s.add(torus(0.027, 0.008, 14, 5), 'chrome', [k * 0.036, 0.21, 0.072], [90, 0, 0]);
        s.rod({ ...tint('lamp', 0xfff27a), glow: 0.45 }, 0.024, 0.012, [k * 0.036, 0.21, 0.07], [90, 0, 0], 12);
        s.rod('brass', 0.026, 0.02, [k * 0.088, 0.2, 0], [0, 0, 90], 10);
        // Arms with clamp hands, big feet.
        s.rod('chrome', 0.03, 0.04, [k * 0.125, 0.065, 0], [0, 0, 90], 10);
        s.box(TEAL, 0.045, 0.14, 0.055, [k * 0.145, 0.005, 0.01], [-12, 0, 0]);
        s.add(torus(0.026, 0.009, 9, 5, Math.PI * 1.45), RED, [k * 0.145, -0.085, 0.035], [0, 50, 90]);
        s.box('chrome', 0.05, 0.07, 0.055, [k * 0.055, -0.14, 0]);
        s.add(softBox(0.092, 0.095, 0.19, 0.02), RED, [k * 0.056, -0.225, 0.015]);
      });
      s.box(JET, 0.07, 0.014, 0.01, [0, 0.152, 0.071]);
      s.bar('chrome', [0, 0.25, 0], [0, 0.3, 0], 0.006, 6);
      s.add(ball(0.017, 1), 'gold', [0, 0.31, 0]);
      // Wind-up key at the back.
      s.rod('brass', 0.008, 0.05, [0, 0, -0.1], [90, 0, 0], 6);
      s.sides((k) => s.add(torus(0.022, 0.007, 10, 4), 'brass', [k * 0.024, 0, -0.125], [90, 0, 0]));
    },
  },

  rocketToy: {
    build(s) {
      s.add(lathe([[0.05, -0.24], [0.078, -0.2], [0.1, -0.08], [0.102, 0.02], [0.088, 0.14]], 20), IVORY);
      s.add(lathe([[0.0885, 0.14], [0.07, 0.21], [0.04, 0.28], [0.012, 0.325], [0, 0.33]], 20), RED);
      s.add(ball(0.014, 1), 'gold', [0, 0.338, 0]);
      for (const [y, r] of [[-0.17, 0.09], [0.135, 0.091]]) s.add(torus(r, 0.007, 20, 5), 'gold', [0, y, 0]);
      s.add(lathe([[0.1005, -0.1], [0.1035, -0.02]], 20), RED);
      s.add(torus(0.036, 0.01, 16, 6), 'gold', [0, 0.055, 0.098], [86, 0, 0]);
      s.add(ball(0.034, 1), { ...tint('glass', 0x57c4ea), glow: 0.08 }, [0, 0.055, 0.09], [0, 0, 0], [1, 1, 0.45]);
      s.add(lathe([[0.03, -0.3], [0.055, -0.29], [0.045, -0.235]], 14), 'chrome');
      s.add(ball(0.035, 1), { ...tint('lamp', 0xff9a2e), glow: 0.4 }, [0, -0.285, 0], [0, 0, 0], [1, 0.8, 1]);
      const fin: V2[] = [[0.07, -0.1], [0.095, 0.0], [0.16, -0.1], [0.175, -0.21], [0.14, -0.21], [0.08, -0.15]];
      for (let i = 0; i < 4; i++) s.group([0, -0.115, 0], [0, 45 + i * 90, 0], () => s.add(extrude(fin, 0.022, 0.006), RED));
    },
  },

  divingHelmet: {
    build(s) {
      const cu = tint('brass', 0xc08a34, { rough: 0.24 });
      s.add(lathe([[0.15, -0.13], [0.185, -0.06], [0.198, 0.03], [0.185, 0.12], [0.14, 0.19], [0.07, 0.228], [0, 0.236]], 24), cu);
      s.add(torus(0.158, 0.022, 24, 7), 'gold', [0, -0.125, 0]);
      s.add(warp(lathe([[0.25, -0.215], [0.245, -0.185], [0.2, -0.155], [0.155, -0.135]], 24), (p) => { p.z *= 1.02; }), cu);
      s.add(torus(0.247, 0.011, 24, 5), 'gold', [0, -0.21, 0]);
      for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; s.rod('gold', 0.013, 0.02, [Math.cos(a) * 0.222, -0.166, Math.sin(a) * 0.222], [0, 0, 0], 6); }
      // Windows: front and both sides, with their guards.
      for (const [a, r] of [[0, 0.075], [82, 0.052], [-82, 0.052]] as const) {
        s.group([0, 0.05, 0], [0, a, 0], () => {
          s.add(lathe([[r + 0.022, 0], [r + 0.022, 0.03], [r + 0.006, 0.045], [r - 0.004, 0.036], [r - 0.004, 0.02]], 18), 'gold', [0, 0, 0.17], [90, 0, 0]);
          s.rod('glass', r, 0.02, [0, 0, 0.196], [90, 0, 0], 18);
          for (let i = 0; i < 6; i++) s.rod('goldDark', 0.009, 0.014, [Math.cos(i * 1.047) * (r + 0.013), Math.sin(i * 1.047) * (r + 0.013), 0.207], [90, 0, 0], 5);
          for (const x of a ? [-0.017, 0.017] : [-0.025, 0.025]) { s.bar('gold', [x, -r, 0.214], [x, r, 0.214], 0.0055, 5); s.bar('gold', [-r, x, 0.216], [r, x, 0.216], 0.0055, 5); }
        });
      }
      s.rod('gold', 0.03, 0.05, [0, 0.245, 0], [0, 0, 0], 10);
      s.add(torus(0.03, 0.008, 12, 5), 'goldDark', [0, 0.28, 0], [90, 0, 0]);
      s.sides((k) => s.add(tube([[k * 0.09, 0.15, -0.13], [k * 0.12, 0.17, -0.18], [k * 0.12, 0.12, -0.21]], 0.02, 7, 2), 'gold'));
      s.rod(RED, 0.02, 0.022, [-0.12, -0.05, 0.155], [70, 0, 38], 8);
    },
  },

  typewriter: {
    build(s) {
      const c = lacquer(0x2f8f83);
      const side: V2[] = [[-0.19, -0.1], [0.2, -0.1], [0.2, -0.06], [0.06, 0.01], [0.02, 0.06], [-0.19, 0.06]];
      s.add(extrude(side, 0.42, 0.016, 2), c, [0, 0, 0], [0, -90, 0]);
      s.box(JET, 0.3, 0.03, 0.01, [0, 0.03, 0.045], [-45, 0, 0]);
      s.box('gold', 0.15, 0.018, 0.012, [0, 0.015, 0.062], [-45, 0, 0]);
      // Four rows of round keys and the space bar, on the sloped front.
      s.group([0, -0.022, 0.13], [27, 0, 0], () => {
        s.box(JET, 0.36, 0.006, 0.15, [0, 0.008, 0]);
        for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++) s.add(rod(0.0135, 0.014, 7, 0.003), IVORY, [-0.145 + i * 0.0355 + r * 0.006, 0.022, -0.05 + r * 0.038]);
        s.box(IVORY, 0.18, 0.014, 0.018, [0, 0.022, 0.062]);
      });
      // Carriage, paper, lever, knobs.
      s.box('chrome', 0.46, 0.03, 0.07, [0, 0.07, -0.1]);
      s.rod(JET, 0.031, 0.42, [0, 0.1, -0.1], [0, 0, 90], 14);
      s.sides((k) => s.rod(JET, 0.028, 0.03, [k * 0.245, 0.1, -0.1], [0, 0, 90], 12));
      s.add(tube([[-0.23, 0.1, -0.09], [-0.25, 0.13, -0.05], [-0.25, 0.14, 0.02]], 0.007, 5, 2), 'chrome');
      s.add(warp(softBox(0.24, 0.14, 0.004, 0.002, [1, 4, 1]), (p) => { p.z -= (p.y + 0.07) * (p.y + 0.07) * 1.2; }), 'white', [0, 0.168, -0.115], [-6, 0, 0]);
      for (let i = 0; i < 3; i++) s.box(JET, 0.16 - i * 0.03, 0.005, 0.003, [-0.01 - i * 0.015, 0.2 - i * 0.018, -0.1195], [-10, 0, 0]);
      s.sides((k) => { for (const z of [-0.14, 0.15]) s.rod('rubber', 0.018, 0.02, [k * 0.17, -0.11, z], [0, 0, 0], 8); });
    },
  },

  arcadeCabinet: {
    build(s) {
      const side: V2[] = [[-0.2, -0.44], [0.13, -0.44], [0.13, -0.08], [0.21, -0.02], [0.21, 0.02], [0.08, 0.1], [0.045, 0.27], [0.15, 0.31], [0.15, 0.44], [-0.2, 0.44]];
      s.add(extrude(side, 0.38, 0.004), JET, [0, 0, 0], [0, -90, 0]);
      const purple = lacquer(0x6a3bb8);
      s.sides((k) => {
        s.add(extrude(side, 0.026, 0.006), purple, [k * 0.205, 0, 0], [0, -90, 0]);
        // Sunburst stripes on the flanks.
        for (let i = 0; i < 3; i++) s.box([RED, lacquer(0xffb020), TEAL][i], 0.004, 0.05, 0.27, [k * 0.219, -0.3 + i * 0.075, -0.035], [k * 0 - 14, 0, 0]);
      });
      s.box({ ...tint('lamp', 0xffc53d), glow: 0.35 }, 0.37, 0.1, 0.012, [0, 0.375, 0.152]);
      for (let i = 0; i < 5; i++) s.box(i % 2 ? RED : purple, 0.045, 0.055 - (i % 2) * 0.015, 0.008, [-0.12 + i * 0.06, 0.375, 0.158], [0, 0, i % 2 ? 45 : 0]);
      // Screen: a tiny game of falling blocks.
      s.group([0, 0.19, 0.075], [-11.5, 0, 0], () => {
        s.box(JET, 0.36, 0.2, 0.016);
        s.box({ ...tint('glass', 0x18305a), glow: 0.12 }, 0.3, 0.17, 0.01, [0, 0, 0.007]);
        const px: [number, number, number][] = [[-3, -2, 0], [-2, -2, 0], [-1, -2, 1], [0, -2, 2], [1, -2, 2], [2, -2, 0], [3, -2, 1], [-3, -1, 1], [0, -1, 2], [3, -1, 1], [0, 1, 0], [1, 1, 0], [1, 2, 0]];
        for (const [x, y, c] of px) s.box({ ...tint('lamp', [0xff5a4a, 0xffd23f, 0x4fe08a][c]), glow: 0.4 }, 0.03, 0.026, 0.006, [x * 0.036, y * 0.032, 0.013]);
      });
      s.group([0, 0.055, 0.145], [31, 0, 0], () => {
        s.box(lacquer(0xffb020), 0.36, 0.012, 0.13);
        s.rod(JET, 0.024, 0.008, [-0.1, 0.01, 0], [0, 0, 0], 12);
        s.bar('chrome', [-0.1, 0, 0], [-0.1, 0.06, 0], 0.007, 6);
        s.add(ball(0.022, 1), RED, [-0.1, 0.07, 0]);
        for (let i = 0; i < 4; i++) s.rod([RED, TEAL, IVORY, purple][i], 0.019, 0.02, [0.03 + (i % 2) * 0.055, 0.012, -0.025 + Math.floor(i / 2) * 0.05], [0, 0, 0], 10);
      });
      // Coin door.
      s.box('chrome', 0.16, 0.2, 0.012, [0, -0.27, 0.132]);
      s.sides((k) => { s.box(JET, 0.045, 0.06, 0.008, [k * 0.035, -0.23, 0.137]); s.box({ ...tint('lamp', 0xff5a4a), glow: 0.4 }, 0.02, 0.03, 0.008, [k * 0.035, -0.23, 0.14]); });
      s.box(JET, 0.08, 0.035, 0.008, [0, -0.325, 0.137]);
    },
  },

  trophyCup: {
    build(s) {
      s.box('walnut', 0.2, 0.05, 0.2, [0, -0.255, 0], [0, 0, 0], 0.01);
      s.box('walnut', 0.155, 0.075, 0.155, [0, -0.195, 0], [0, 0, 0], 0.01);
      s.box('gold', 0.1, 0.04, 0.006, [0, -0.195, 0.079]);
      s.add(lathe([[0.065, -0.157], [0.06, -0.135], [0.022, -0.115], [0.018, -0.085], [0.034, -0.07], [0.018, -0.055], [0.024, -0.03], [0.075, 0.0], [0.115, 0.06], [0.13, 0.14], [0.136, 0.215], [0.148, 0.225], [0.146, 0.235], [0.132, 0.23], [0.12, 0.1], [0.06, 0.02], [0, 0.01]], 24), 'gold');
      s.add(torus(0.126, 0.008, 24, 5), 'goldDark', [0, 0.115, 0]);
      s.sides((k) => s.add(tube([[k * 0.13, 0.2, 0], [k * 0.19, 0.22, 0], [k * 0.215, 0.15, 0], [k * 0.17, 0.08, 0], [k * 0.105, 0.04, 0]], 0.014, 7, 4), 'gold'));
      // Star on the front.
      const star: V2[] = Array.from({ length: 10 }, (_, i): V2 => { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.022 : 0.052; return [Math.cos(a) * r, Math.sin(a) * r]; });
      s.add(extrude(star, 0.016, 0.004), tint('gold', 0xfff0b0), [0, 0.165, 0.134], [-6, 0, 0]);
      s.add(tube([[0.03, -0.075, 0.03], [0.06, -0.1, 0.06], [0.075, -0.15, 0.085], [0.07, -0.2, 0.09]], 0.012, 4, 3), RED);
    },
  },

  oldCamera: {
    build(s) {
      const wd = { ...tint('walnut', 0x9a5226), rough: 0.2 };
      s.add(softBox(0.3, 0.28, 0.11, 0.014), wd, [0, 0, -0.1]);
      s.box('brass', 0.02, 0.285, 0.115, [-0.13, 0, -0.1]);
      s.box('brass', 0.02, 0.285, 0.115, [0.13, 0, -0.1]);
      // Bellows: pleated, narrowing towards the lens board.
      for (let i = 0; i < 6; i++) { const w = 0.225 - i * 0.017; s.box(i % 2 ? shade(RED, 0.8) : RED, w, w, 0.024, [0, 0, -0.035 + i * 0.022], [0, 0, 0], 0.01); }
      s.box(wd, 0.19, 0.2, 0.022, [0, 0, 0.1]);
      s.add(lathe([[0.062, 0], [0.062, 0.018], [0.05, 0.022], [0.05, 0.055], [0.056, 0.058], [0.056, 0.068], [0.042, 0.068], [0.036, 0.045]], 20), 'brass', [0, 0, 0.108], [90, 0, 0]);
      s.add(ball(0.038, 2), tint('glass', 0x3a6da8), [0, 0, 0.145], [0, 0, 0], [1, 1, 0.45]);
      s.box('brassDark', 0.24, 0.016, 0.22, [0, -0.135, 0.02]);
      s.sides((k) => { s.rod('brass', 0.017, 0.02, [k * 0.13, -0.12, 0.06], [0, 0, 90], 8); s.bar('brass', [k * 0.105, -0.13, 0.1], [k * 0.105, 0.05, 0.105], 0.006, 5); });
      s.add(tube([[-0.06, 0.145, -0.1], [-0.05, 0.17, -0.1], [0.05, 0.17, -0.1], [0.06, 0.145, -0.1]], 0.01, 6), 'rubber');
      s.box('brass', 0.05, 0.035, 0.05, [0.1, 0.155, -0.08]);
      s.rod('glass', 0.012, 0.01, [0.1, 0.155, -0.053], [90, 0, 0], 8);
    },
  },

  musicBox: {
    build(s) {
      const c = lacquer(0xe85a86), w = 0.32, d = 0.24, bot = -0.175;
      s.box(c, w, 0.012, d, [0, bot + 0.012, 0]);
      s.sides((k) => { s.box(c, w, 0.13, 0.014, [0, -0.1, k * (d / 2 - 0.007)]); s.box(c, 0.014, 0.13, d, [k * (w / 2 - 0.007), -0.1, 0]); for (const z of [-1, 1]) { s.box('gold', 0.026, 0.135, 0.026, [k * (w / 2 - 0.006), -0.1, z * (d / 2 - 0.006)]); s.add(ball(0.016, 1), 'gold', [k * (w / 2 - 0.01), bot, z * (d / 2 - 0.01)]); } });
      s.box(lacquer(0x6b2a55), w - 0.02, 0.01, d - 0.02, [0, -0.06, 0]);
      // Open lid with its mirror, golden heart on the front, the dancer.
      s.group([0, -0.035, -0.12], [-14, 0, 0], () => { s.box(c, w, 0.2, 0.016, [0, 0.1, 0]); s.box('chrome', w - 0.05, 0.155, 0.006, [0, 0.1, 0.009]); s.box('gold', w + 0.006, 0.012, 0.022, [0, 0.2, 0]); });
      const h = new THREE.Shape();
      h.moveTo(0, -0.035); h.bezierCurveTo(-0.06, 0.0, -0.035, 0.045, 0, 0.018); h.bezierCurveTo(0.035, 0.045, 0.06, 0.0, 0, -0.035);
      s.add(extrude(h, 0.012, 0.003, 1, 6), 'gold', [0, -0.105, d / 2 + 0.002]);
      s.rod('gold', 0.045, 0.012, [0, -0.05, 0.01], [0, 0, 0], 16);
      s.bar(IVORY, [0, -0.045, 0.01], [0.004, 0.02, 0.01], 0.006, 6);
      s.add(warp(lathe([[0.058, 0.008], [0.03, 0.025], [0.012, 0.04], [0.016, 0.07], [0, 0.076]], 16), (p) => { const r = Math.hypot(p.x, p.z); if (r > 0.04) p.y += 0.008 * Math.cos(Math.atan2(p.z, p.x) * 8); }), IVORY, [0.004, 0.0, 0.01]);
      s.add(ball(0.017, 1), tint('cream', 0xf2c9a4), [0.004, 0.093, 0.01]);
      s.add(ball(0.009, 1), JET, [0.004, 0.112, 0.004]);
      s.sides((k) => s.add(tube([[k * 0.014, 0.065, 0.01], [k * 0.034, 0.1, 0.012], [k * 0.008, 0.135, 0.01]], 0.0045, 5, 3), tint('cream', 0xf2c9a4)));
      s.add(tube([[w / 2, -0.11, 0.03], [w / 2 + 0.025, -0.11, 0.03], [w / 2 + 0.025, -0.075, 0.03]], 0.006, 5), 'gold');
      s.add(ball(0.012, 1), IVORY, [w / 2 + 0.026, -0.068, 0.03]);
    },
  },

  sewingMachine: {
    build(s) {
      s.box('walnut', 0.54, 0.05, 0.24, [0, -0.185, 0], [0, 0, 0], 0.012);
      s.box(JET, 0.46, 0.03, 0.17, [0, -0.145, 0]);
      // The arm in one sweep: column, beam, head.
      const arm = new THREE.Shape();
      arm.moveTo(0.1, -0.135); arm.lineTo(0.2, -0.135); arm.lineTo(0.205, 0.08); arm.quadraticCurveTo(0.2, 0.15, 0.13, 0.15); arm.lineTo(-0.16, 0.135);
      arm.quadraticCurveTo(-0.215, 0.13, -0.215, 0.08); arm.lineTo(-0.215, -0.03); arm.lineTo(-0.14, -0.03); arm.lineTo(-0.135, 0.04); arm.quadraticCurveTo(-0.12, 0.06, -0.06, 0.06); arm.lineTo(0.07, 0.05); arm.quadraticCurveTo(0.11, 0.03, 0.1, -0.135);
      s.add(extrude(arm, 0.09, 0.02, 2), JET);
      // Gold ornaments and the band of the bed.
      s.sides((k) => {
        s.add(tube([[-0.13, 0.095, k * 0.046], [-0.06, 0.115, k * 0.046], [0.0, 0.08, k * 0.046], [0.06, 0.115, k * 0.046], [0.13, 0.09, k * 0.046]], 0.0055, 5, 4), 'gold');
        for (const x of [-0.06, 0.06]) s.rod('gold', 0.013, 0.006, [x, 0.088, k * 0.046], [90, 0, 0], 10);
        s.box('gold', 0.44, 0.006, 0.006, [0, -0.135, k * 0.084]);
        s.rod('gold', 0.026, 0.006, [0.15, -0.02, k * 0.046], [90, 0, 0], 12);
      });
      s.rod('chrome', 0.008, 0.11, [-0.178, -0.075, 0], [0, 0, 0], 6);
      s.box('chrome', 0.05, 0.008, 0.045, [-0.178, -0.122, 0.0]);
      s.rod('chrome', 0.014, 0.014, [-0.178, 0.145, 0], [0, 0, 0], 8);
      // Hand wheel, thread spool.
      s.add(torus(0.07, 0.013, 20, 6), JET, [0.235, 0.075, 0], [0, 0, 90]);
      for (const a of [0, 60, 120]) s.box('chrome', 0.012, 0.13, 0.014, [0.235, 0.075, 0], [a, 0, 0]);
      s.rod('gold', 0.022, 0.045, [0.23, 0.075, 0], [0, 0, 90], 10);
      s.rod(RED, 0.022, 0.05, [0.06, 0.185, 0], [0, 0, 0], 10);
      for (const y of [0.157, 0.213]) s.rod('woodPale', 0.026, 0.008, [0.06, y, 0], [0, 0, 0], 10);
      s.box(TEAL, 0.17, 0.006, 0.22, [-0.17, -0.127, 0.02]);
    },
  },

  globe: {
    build(s) {
      s.add(lathe([[0, -0.25], [0.135, -0.25], [0.14, -0.232], [0.12, -0.215], [0.05, -0.2], [0.028, -0.17], [0.022, -0.13], [0, -0.13]], 20), 'walnut');
      s.add(torus(0.126, 0.007, 20, 5), 'brass', [0, -0.22, 0]);
      s.group([0, 0.06, 0], [0, 0, -23], () => {
        s.add(ball(0.152, 4), tint('white', 0x2f8fc4, { rough: 0.25 }));
        // Continents: pads laid on the sphere.
        const land: [number, number, number, number, number][] = [
          [10, 25, 0.06, 1.0, 0], [18, -8, 0.055, 0.8, 1], [22, -26, 0.032, 0.7, 1], [55, 42, 0.075, 0.7, 2], [92, 38, 0.07, 0.8, 0], [78, 15, 0.036, 0.8, 1], [134, -25, 0.045, 0.7, 2],
          [-100, 45, 0.07, 0.8, 0], [-85, 22, 0.036, 0.7, 1], [-62, -8, 0.05, 1, 2], [-66, -32, 0.03, 1.5, 0], [-42, 70, 0.036, 0.9, 1], [160, 62, 0.05, 0.5, 2],
        ];
        for (const [lon, lat, r, k, c] of land) s.group([0, 0, 0], [0, lon, 0], () => s.group([0, 0, 0], [-lat, 0, 0], () =>
          s.add(warp(ball(r, 1), (p) => { const a = Math.atan2(p.y, p.x); const q = 1 + 0.18 * Math.sin(a * 3 + lon); p.x *= q; p.y *= q; }), tint('cream', [0xe3b95a, 0x8fb354, 0xd9964a][c], { rough: 0.35 }), [0, 0, 0.143], [0, 0, 0], [1, k, 0.24])));
        s.sides((k) => s.add(ball(0.04, 1), IVORY, [0, k * 0.143, 0], [0, 0, 0], [1, 0.35, 1]));
        s.add(torus(0.1535, 0.0025, 28, 3), 'gold');
        s.sides((k) => s.rod('brass', 0.012, 0.03, [0, k * 0.168, 0], [0, 0, 0], 8));
        s.add(torus(0.18, 0.009, 24, 6, Math.PI), 'brass', [0, 0, 0], [90, 0, 90]);
      });
      s.bar('brass', [0.02, -0.14, 0], [0.075, -0.105, 0], 0.012, 7);
    },
  },

  crown: {
    build(s) {
      const N = 40;
      const band: V2[] = [[0.13, -0.09], [0.142, -0.09], [0.142, -0.035], [0.15, 0.02], [0.156, 0.09], [0.15, 0.09], [0.14, 0.02], [0.13, -0.035], [0.13, -0.09]];
      s.add(warp(lathe(band, N), (p) => {
        if (p.y < -0.0) return;
        // Eight points cut out of the band.
        const a = Math.atan2(p.z, p.x), t = Math.abs((((a / TAU) * 8) % 1 + 1) % 1 - 0.5) * 2;
        p.y = 0.0 + (p.y + 0.0) * (0.12 + 0.9 * t);
      }, 32), 'gold');
      for (const y of [-0.083, -0.036]) s.add(torus(0.143, 0.008, 28, 5), 'goldDark', [0, y, 0]);
      const gems: Ink[] = [tint('glass', 0xe0243c, { glow: 0.12 }), tint('glass', 0x2a74e8, { glow: 0.12 }), tint('glass', 0x27b56a, { glow: 0.12 })];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU, c = Math.cos(a), z = Math.sin(a);
        s.add(ball(0.014, 1), IVORY, [c * 0.155, 0.098, z * 0.155]);
        s.group([0, -0.059, 0], [0, (-i * 360) / 8 - 22.5, 0], () => s.add(ball(0.02, 0), gems[i % 3], [0.142, 0, 0], [0, 0, 0], [0.6, 0.85, 1]));
        s.group([0, -0.059, 0], [0, (-i * 360) / 8, 0], () => s.add(ball(0.009, 1), IVORY, [0.145, 0, 0]));
      }
      // Velvet cap.
      s.add(lathe([[0.132, -0.06], [0.125, 0.0], [0.09, 0.04], [0, 0.055]], 20), tint('cream', 0xb01f45, { rough: 0.95 }));
    },
  },

  ammonite: {
    build(s) {
      // Logarithmic spiral of growing, ribbed whorls, cut and polished.
      const pts: V3[] = [], n = 120, turns = 3.1;
      const R = (t: number) => 0.012 * Math.exp(t * 2.52);
      for (let i = 0; i <= n; i++) { const t = i / n, a = t * turns * TAU; pts.push([Math.cos(a) * R(t), 0, Math.sin(a) * R(t)]); }
      s.add(tube(pts, (t) => R(t) * (Math.round(t * n) % 4 < 2 ? 0.335 : 0.285), 8), tint('brass', 0xd98a3d, { rough: 0.22, metal: 0.35 }));
      s.add(tube(pts.map(([x, , z], i): V3 => [x * 1.0, R(i / n) * 0.325, z]), (t) => R(t) * 0.05, 4), tint('gold', 0xffe3a0));
      s.add(ball(0.04, 1), tint('cream', 0x6b4a3a, { rough: 0.6 }), [pts[n][0], 0, pts[n][2]], [0, 0, 0], [1, 1, 0.4]);
      // A bit of its bedrock underneath.
      s.add(warp(ball(0.15, 2), (p) => { p.y = Math.max(p.y * 0.3, -0.03); const k = 1 + 0.1 * Math.sin(p.x * 40) * Math.cos(p.z * 33); p.x *= k; p.z *= k; }, 25), tint('cream', 0x9c8f80), [0.0, -0.036, 0]);
    },
  },
};
