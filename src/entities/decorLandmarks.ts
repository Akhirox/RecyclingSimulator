import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { AtmosphereSample } from '../render/atmosphere';
import type { GameState } from '../state/gameState';
import { LANDMARK_AT, LANDMARK_IDS, type LandmarkId } from '../data/decor';
import { WORLD } from '../data/world';
import { Kit, drawRecycleMark, paintedMaterial } from '../render/kit';
import { Sculpt, tint, type Ink } from '../render/sculpt';
import { ball, extrude, lathe, rng, sheet, tube } from '../render/geometry';
import { addBushes, addFlowers, addTufts, type PlantSpot } from '../render/vegetation';
import { decorSkin, recycleArrows, type Skin } from './decorModels';
import { YardLights } from './yardLights';
import { renderPicture } from '../render/pictures';

/** The big works of the shop (GDD § 8.9), each built in its own place when it is bought. */

const P = (color: number, rough = 0.5, wear = 0): Ink => tint('white', color, { rough, wear });
const lit = (color: number) => tint('lamp', color, { glow: 0 });

interface Built {
  /** Drawn by the AO pass, and not (leaves, water, far things). */
  root: THREE.Group;
  soft: THREE.Group;
  /** Solid boxes: center, size. */
  solids: [number, number, number, number, number, number][];
  lights?: YardLights;
  update?(t: number, a: AtmosphereSample): void;
}

const mesh = (g: THREE.BufferGeometry, skin: Skin, cast = true): THREE.Mesh => {
  const m = new THREE.Mesh(g, decorSkin(skin));
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
};

const BUILD: Record<LandmarkId, () => Built> = {
  mural() {
    const M = LANDMARK_AT.mural, root = new THREE.Group(), kit = new Kit(false), z = M.z + 0.17;
    kit.box('boards', 0xb98450, M.x, M.y, z - 0.02, M.w + 0.24, M.h + 0.2, 0.05);
    const mat = paintedMaterial(2048, 354, (g) => paintMural(g, 2048, 354), { roughness: 0.85 });
    kit.panel(mat, M.x, M.y, z + 0.012, M.w, M.h);
    const lights = new YardLights();
    for (const s of [-1, 0, 1]) {
      const x = M.x + s * M.w * 0.33, y = M.y + M.h / 2;
      kit.box('paint', 0x3a4046, x, y + 0.22, z + 0.14, 0.05, 0.05, 0.34);
      kit.box('paint', 0x3a4046, x, y + 0.2, z + 0.32, 0.5, 0.07, 0.09);
      lights.halo(x, y + 0.12, z + 0.34, 0.6);
      lights.pool(x, z + 1, 2.4);
    }
    kit.build(root, false);
    mat.emissive.setHex(0xffe0b0);
    mat.emissiveMap = mat.map;
    return { root, soft: new THREE.Group(), solids: [], lights, update: (_t, a) => { mat.emissiveIntensity = a.lamps * 0.35; } };
  },

  greenRoof() {
    const o = WORLD.office, root = new THREE.Group(), soft = new THREE.Group(), r = o.roof, half = o.w / 2 + r.overhang, D = o.d + 2 * r.overhang;
    const kit = new Kit(false), slope = Math.atan2(r.rise, o.w / 2), len = half / Math.cos(slope);
    const top = (dx: number) => o.height + r.rise - Math.abs(dx) * Math.tan(slope) + 0.14 / Math.cos(slope);
    for (const s of [-1, 1]) {
      kit.box('grass', 0xffffff, o.x + (s * half) / 2, top(half / 2) + 0.05, o.z, len - 0.05, 0.12, D - 0.06, 0, 0, -s * slope);
      kit.box('boards', 0x9a6a3c, o.x + s * (half - 0.02), top(half) + 0.06, o.z, 0.07, 0.24, D + 0.06, 0, 0, -s * slope);
      for (const z of [-1, 1]) kit.box('boards', 0x9a6a3c, o.x + (s * half) / 2, top(half / 2) + 0.06, o.z + (z * D) / 2, len, 0.22, 0.07, 0, 0, -s * slope);
    }
    kit.box('grass', 0xffffff, o.x, top(0) + 0.05, o.z, 0.4, 0.1, D - 0.06);
    const R = rng(8), tufts: PlantSpot[] = [], flowers: PlantSpot[] = [];
    // Around the solar panels: the ridge, the eaves, both ends.
    for (let i = 0; i < 150; i++) {
      const dx = (R() - 0.5) * 2 * (half - 0.15), dz = (R() - 0.5) * (D - 0.3);
      if (Math.abs(Math.abs(dx) - o.w * 0.27) < 1.05 && Math.abs(dz) < 1.95) continue;
      const p = { x: o.x + dx, y: top(dx) + 0.1, z: o.z + dz };
      if (i % 3 === 0) flowers.push({ ...p, scale: 1 + R() * 0.6 });
      else tufts.push({ ...p, scale: 0.5 + R() * 0.5 });
    }
    const bushes = [[0.1, -1.9], [-0.15, 0.5], [0.05, 1.7], [-2.95, -1.9], [2.9, 1.95]].map(([dx, dz]) => ({ x: o.x + dx, y: top(dx) + 0.02, z: o.z + dz, scale: 0.42 }));
    addTufts(soft, tufts, 51);
    addFlowers(soft, flowers, 52);
    addBushes(soft, bushes, 53);
    kit.build(root, true);
    // Butterflies.
    const flies = [0xf2c53a, 0xf6f4ee, 0xf07a3c, 0x6fb0f0].map((color, i) => {
      const g = new THREE.Group();
      for (const s of [-1, 1]) {
        const q = new Sculpt();
        q.add(extrude([[0, -0.035], [0.055, -0.045], [0.07, 0.03], [0, 0.02]], 0.004, 0.001), P(color, 0.8), [0, 0, 0], [-90, 0, s < 0 ? 180 : 0]);
        g.add(mesh(q.build(), 'paint', false));
      }
      soft.add(g);
      return { g, k: i * 1.9 };
    });
    return {
      root, soft, solids: [],
      update: (t, a) => flies.forEach(({ g, k }) => {
        const u = t * 0.35 + k;
        g.visible = a.rain < 0.3 && a.lamps < 0.6;
        g.position.set(o.x + Math.sin(u) * 2.6 + Math.sin(u * 2.7) * 0.5, top(0) + 0.35 + 0.25 * Math.sin(u * 3.1), o.z - 1.2 + Math.cos(u * 0.8) * 1.6);
        g.rotation.y = u + Math.PI / 2;
        g.children.forEach((w, i) => { w.rotation.z = (i ? 1 : -1) * (0.2 + 0.9 * Math.abs(Math.sin(t * 11 + k))); });
      }),
    };
  },

  pond() {
    const A = LANDMARK_AT.pond, root = new THREE.Group(), soft = new THREE.Group(), s = new Sculpt(), R = rng(21), y = 0.05;
    root.position.set(A.x, 0, A.z);
    soft.position.copy(root.position);
    const at = (a: number, k: number): [number, number] => [Math.cos(a) * A.rx * k * (1 + 0.05 * Math.sin(a * 3)), Math.sin(a) * A.rz * k * (1 + 0.06 * Math.cos(a * 2))];
    const disc = (k: number, h: number) => sheet(40, 1, 0.004, (u, v) => {
      const [x, z] = at((u + 0.5) * Math.PI * 2, (0.5 - v) * k);
      return [x, h, z];
    }, 60);
    s.add(disc(1.02, y + 0.012), tint('cream', 0x2f4a42, { rough: 0.95 }));
    for (let i = 0; i < 34; i++) {
      const [x, z] = at((i / 34) * 6.283 + R() * 0.08, 1.03 + R() * 0.05), r = 0.1 + R() * 0.11;
      s.add(ball(r, 1, (v) => { v.y *= 0.65; v.x *= 1.2; }), tint('cream', [0xb9b2a4, 0xa8a398, 0xcfc8ba, 0x98948c][i % 4], { rough: 0.95, wear: -0.7 }), [x, y + 0.03, z], [R() * 25, R() * 360, 0]);
    }
    // Reeds and bulrushes on the far side, water lilies.
    for (let i = 0; i < 46; i++) {
      const a = 0.35 + (i % 23) * 0.075 + (i > 22 ? 2.6 : 0) + R() * 0.05, [x, z] = at(a, 0.93 - R() * 0.12), h = 0.5 + R() * 0.55, l = (R() - 0.5) * 0.25;
      s.add(tube([[x, y, z], [x + l * 0.4, y + h * 0.6, z], [x + l, y + h, z + 0.05]], (t) => 0.012 * (1 - t * 0.75), 4), P(i % 3 ? 0x6f9a3e : 0x8fae4c, 0.8));
      if (i % 5 === 0) s.rod(P(0x6a3f22, 0.9), 0.02, 0.15, [x + l * 0.9, y + h * 0.94, z + 0.04], [0, 0, -l * 40], 8);
    }
    for (let i = 0; i < 9; i++) {
      const [x, z] = at(3.6 + i * 0.3, 0.45 + 0.35 * R()), k = 0.7 + R() * 0.6;
      s.add(lathe([[0.13, 0], [0.135, 0.008], [0, 0.012]], 14), P(0x5fa04a, 0.6), [x, y + 0.05, z], [0, R() * 360, 0], [k, 1, k]);
      if (i % 3 === 0) for (let j = 0; j < 7; j++) {
        s.add(ball(0.045, 1, (v) => { v.x *= 0.4; v.y *= 1.4; }), P(0xf6b8d0, 0.6), [x + Math.cos(j * 0.9) * 0.03, y + 0.09, z + Math.sin(j * 0.9) * 0.03], [0, -j * 51, 28]);
      }
    }
    root.add(s.mesh());
    soft.add(mesh(disc(1, y + 0.045), 'water', false));
    addBushes(soft, [{ x: -2.35, z: 1.2, scale: 0.6, y: 0.03 }, { x: 2.3, z: 1.3, scale: 0.5, y: 0.03 }], 61);
    addFlowers(soft, Array.from({ length: 14 }, (_, i) => { const [x, z] = at(i * 0.449, 1.2); return { x, z, y, scale: 1.1 }; }), 62);
    const ducks = [0x2f7a4a, 0x8a6a48, 0xf2d050].map((head, i) => {
      const q = new Sculpt(), body = [0xb8b2a8, 0xa07c56, 0xf4da66][i];
      q.add(ball(0.13, 3, (v) => { v.z *= 1.5; v.x *= 0.95; v.y *= 0.75; if (v.z < -0.08) v.y += (-0.08 - v.z) * 0.75; }), P(body, 0.85), [0, 0.05, 0]);
      q.sides((e) => q.add(ball(0.1, 2, (v) => { v.x *= 0.3; v.z *= 1.45; v.y *= 0.65; }), P(i === 2 ? 0xeccb50 : 0x7a6a5c, 0.85), [e * 0.115, 0.085, -0.03]));
      q.add(tube([[0, 0.08, 0.13], [0, 0.17, 0.18], [0, 0.24, 0.17]], 0.042, 9, 3), P(head, 0.6));
      if (i === 0) q.rod('white', 0.046, 0.016, [0, 0.16, 0.176], [12, 0, 0], 12);
      q.add(ball(0.064, 2), P(head, 0.6), [0, 0.265, 0.185]);
      q.add(ball(0.045, 1, (v) => { v.y *= 0.35; v.z *= 1.3; }), P(0xf0a02e, 0.5), [0, 0.25, 0.26]);
      q.sides((e) => q.add(ball(0.009, 1), 'black', [e * 0.045, 0.285, 0.225]));
      const m = mesh(q.build(), 'paint');
      m.scale.setScalar(i === 2 ? 0.62 : 1);
      root.add(m);
      return m;
    });
    return {
      root, soft, solids: [[A.x, 0.35, A.z, A.rx * 1.75, 0.7, A.rz * 1.5], [A.x, 0.35, A.z, A.rx * 1.2, 0.7, A.rz * 1.95]],
      update: (t) => ducks.forEach((d, i) => {
        // The duckling follows the second duck; the drake dives now and then.
        const w = i === 0 ? 1 : -1, u = i === 0 ? t * 0.16 : -t * 0.12 + (i === 2 ? 2.42 : 2), k = i === 0 ? 0.6 : 0.42;
        const dip = i === 0 ? Math.min(1, Math.max(0, Math.sin(t * 0.23) - 0.93) * 25) : 0;
        d.position.set(Math.cos(u) * A.rx * k, y + 0.045 + 0.008 * Math.sin(t * 2.2 + i), Math.sin(u) * A.rz * k);
        d.rotation.set(dip * 1.1, Math.atan2(-Math.sin(u) * A.rx * w, Math.cos(u) * A.rz * w), 0.04 * Math.sin(t * 1.9 + i * 2), 'YXZ');
      }),
    };
  },

  solar() {
    const S = LANDMARK_AT.solar, root = new THREE.Group(), kit = new Kit(), lights = new YardLights();
    const cx = (S.x0 + S.x1) / 2, cz = (S.z0 + S.z1) / 2, w = S.x1 - S.x0, d = S.z1 - S.z0, rise = 0.7, tilt = Math.atan2(rise, d);
    const solids: Built['solids'] = [];
    for (const x of [S.x0, S.x1]) for (const [z, h] of [[S.z0 + 0.15, S.h], [S.z1 - 0.15, S.h + rise]]) {
      kit.box('paint', 0xf0ece0, x, h / 2, z, 0.16, h, 0.16);
      kit.box('concrete', 0xffffff, x, 0.1, z, 0.42, 0.2, 0.42);
      kit.bar('paint', 0xf0ece0, [x, h - 0.75, z], [x + (x < cx ? 0.65 : -0.65), h - 0.06, z], 0.08);
      solids.push([x, h / 2, z, 0.26, h, 0.26]);
    }
    kit.at(cx, S.h + rise / 2 + 0.06, cz, 0, () => {
      for (const x of [-w / 2, 0, w / 2]) kit.box('paint', 0xf0ece0, x, 0, 0, 0.12, 0.16, d + 0.5, 0, -tilt);
      const nx = 5, nz = 3, pw = (w + 0.5) / nx, pd = (d + 0.7) / nz, k = Math.tan(tilt);
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const x = (i - (nx - 1) / 2) * pw, z = (j - (nz - 1) / 2) * pd, y = 0.14 + z * k;
        kit.box('paint', 0xdfe4e6, x, y, z, pw - 0.05, 0.05, pd - 0.05, 0, -tilt);
        kit.box('plastic', 0x1d3f78, x, y + 0.022, z, pw - 0.13, 0.05, pd - 0.13, 0, -tilt);
        for (const u of [-0.25, 0, 0.25]) {
          kit.box('plastic', 0x9fbde0, x + u * pw, y + 0.05, z, 0.014, 0.01, pd - 0.14, 0, -tilt);
          kit.box('plastic', 0x9fbde0, x, y + 0.05 + u * pd * k, z + u * pd, pw - 0.14, 0.01, 0.014, 0, -tilt);
        }
      }
    });
    kit.geo(lights.head, 0xffffff, new THREE.BoxGeometry(w * 0.7, 0.05, 0.1), new THREE.Matrix4().setPosition(cx, S.h + rise / 2 - 0.09, cz), false);
    for (const x of [-1.6, 0, 1.6]) lights.halo(cx + x, S.h + 0.24, cz, 0.7);
    lights.pool(cx - 1.4, cz, 3.4);
    lights.pool(cx + 1.4, cz, 3.4);
    kit.build(root, true);
    // Charging post at the corner.
    const q = new Sculpt(), px = S.x1 + 0.02, pz = S.z0 - 0.2;
    q.box(P(0x2f9e6a, 0.4), 0.34, 1.35, 0.22, [px, 0.68, pz], [0, 0, 0], 0.03);
    q.box(tint('glass', 0x8ff0c0, { glow: 0.4 }), 0.22, 0.16, 0.01, [px, 1.12, pz - 0.115]);
    q.add(extrude([[0.02, 0.1], [-0.05, -0.02], [-0.005, -0.02], [-0.02, -0.1], [0.05, 0.02], [0.005, 0.02]], 0.012, 0.002), 'white', [px, 0.85, pz - 0.115]);
    root.add(q.mesh());
    solids.push([px, 0.7, pz, 0.4, 1.4, 0.3]);
    return { root, soft: new THREE.Group(), solids, lights };
  },

  totem() {
    const T = LANDMARK_AT.totem, root = new THREE.Group(), soft = new THREE.Group(), s = new Sculpt(), H = T.h - 1.9;
    root.position.set(T.x, 0, T.z);
    s.add(lathe([[0.95, 0], [1, 0.08], [0.9, 0.35], [0, 0.35]], 6), tint('cream', 0xd9d2c4, { rough: 0.9, wear: -0.5 }));
    // Three blades joined by rings.
    for (let i = 0; i < 3; i++) s.group([0, 0, 0], [0, i * 120, 0], () => {
      s.add(extrude([[0.16, 0.3], [0.62, 0.3], [0.3, H], [0.1, H]], 0.1, 0.015), P([0x2f6f9a, 0x2f9e6a, 0xf0a52e][i], 0.4, 0.05));
      s.add(extrude([[0.6, 0.3], [0.67, 0.3], [0.35, H + 0.05], [0.29, H + 0.05]], 0.13, 0.01), 'white');
    });
    for (const y of [1.4, 3, 4.6, 6.2]) s.rod('steelLight', 0.24 - y * 0.012, 0.08, [0, y, 0], [0, 0, 0], 18);
    s.rod('steelDark', 0.09, 0.9, [0, H + 0.3, 0]);
    root.add(s.mesh());
    const g = new Sculpt();
    for (let i = 0; i < 3; i++) g.group([0, 0, 0], [0, i * 120, 0], () => g.bar(lit(0xfff0c8), [0.655, 0.6, 0.075], [0.345, H - 0.2, 0.075], 0.014));
    root.add(mesh(g.build(), 'lamp', false));
    const ring = new Sculpt();
    for (const a of recycleArrows(0.82, 0.24, 0.16)) ring.add(a, lit(0x3cff8a));
    const head = mesh(ring.build(), 'neon');
    head.position.y = T.h - 0.75;
    root.add(head);
    const lights = new YardLights();
    lights.halo(T.x, T.h - 0.75, T.z, 2.6);
    lights.pool(T.x, T.z, 4.5);
    return { root, soft, solids: [[T.x, 2, T.z, 1.5, 4, 1.5]], lights, update: (t) => { head.rotation.y = t * 0.6; } };
  },

  balloon() {
    const B = LANDMARK_AT.balloon, root = new THREE.Group(), soft = new THREE.Group(), s = new Sculpt(), n = 16;
    const colors = [0xf0a52e, 0xf6f1e4, 0x2f9e6a, 0xf6f1e4];
    // Envelope: gores, wide at the top, narrow at the mouth. v from the mouth (−0.5) to the crown (0.5).
    const prof = (v: number): [number, number] => {
      const a = (0.5 - v) * Math.PI * 0.86;
      return [Math.sin(a) * B.r * (1 - 0.6 * Math.max(0, -v * 2) ** 2), Math.cos(a) * B.r * 1.12];
    };
    for (let i = 0; i < n; i++) s.add(sheet(3, 16, 0.02, (u, v) => {
      const [r, y] = prof(v), a = ((i + 0.5 + u) / n) * Math.PI * 2, bulge = 1 + 0.035 * Math.cos(u * Math.PI);
      return [Math.cos(a) * r * bulge, y, Math.sin(a) * r * bulge];
    }, 60), P(colors[i % 4], 0.7));
    s.add(lathe([[0.4, B.r * 1.105], [0.4, B.r * 1.13], [0, B.r * 1.14]], 14), P(0xd2573a, 0.7));
    const [mr, my] = prof(-0.5), by = my - 3.1;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283;
      s.bar('iron', [Math.cos(a) * mr, my, Math.sin(a) * mr], [Math.cos(a) * 0.62, by + 1, Math.sin(a) * 0.62], 0.02, 4);
    }
    s.add(lathe([[0, 0], [0.6, 0.02], [0.72, 0.95], [0.78, 1.0], [0.72, 1.05], [0.66, 1.0], [0.56, 0.1], [0, 0.1]], 12), tint('wood', 0xb07a42, { wear: -1 }), [0, by, 0]);
    for (const y of [0.3, 0.62]) s.add(lathe([[0.645 + y * 0.09, y], [0.68 + y * 0.09, y + 0.04], [0.645 + y * 0.09, y + 0.08]], 12), 'woodDark', [0, by, 0]);
    s.rod('steelLight', 0.14, 0.3, [0, by + 1.9, 0]);
    const fire = new Sculpt();
    fire.add(lathe([[0, 0], [0.16, 0.25], [0.1, 0.8], [0, 1.3]], 10), lit(0xffb040));
    const flame = mesh(fire.build(), 'neon', false);
    flame.position.y = by + 2;
    const fly = new THREE.Group();
    fly.add(mesh(s.build(), 'paint', false), flame);
    // The recycling mark on two sides.
    const mark = paintedMaterial(256, 256, (g) => drawRecycleMark(g, 128, 128, 110, '#24536f'), { transparent: true });
    for (const k of [0, 1]) {
      const g = new THREE.PlaneGeometry(1, 1, 8, 8), p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const a = p.getX(i) * 0.95, [r, y] = prof(p.getY(i) * 0.36 + 0.04), q = r * 1.04 + 0.06;
        p.setXYZ(i, Math.sin(a) * q, y, Math.cos(a) * q);
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mark);
      m.rotation.y = Math.PI / 2 + k * Math.PI;
      fly.add(m);
    }
    const rope = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]), new THREE.LineBasicMaterial({ color: 0x4a4038 }));
    rope.position.set(B.x, 0.8, B.z);
    soft.add(fly, rope);
    const base = new Sculpt();
    base.rod(tint('cream', 0xc9c3b6, { wear: -0.8 }), 2.4, 0.2, [B.x, 0, B.z], [0, 0, 0], 26);
    base.box(P(0x2f6f9a, 0.5, 0.4), 1.2, 0.7, 0.9, [B.x, 0.4, B.z]);
    root.add(base.mesh());
    return {
      root, soft, solids: [],
      update: (t) => {
        fly.position.set(B.x + Math.sin(t * 0.13) * 1.6, B.y + Math.sin(t * 0.21) * 0.7, B.z + Math.cos(t * 0.1) * 1.6);
        fly.rotation.set(0.03 * Math.sin(t * 0.4), t * 0.03, 0.03 * Math.cos(t * 0.33));
        const h = fly.position.y + by - 0.8;
        rope.scale.y = h;
        rope.rotation.set((fly.position.z - B.z) / h, 0, -(fly.position.x - B.x) / h);
        flame.visible = Math.sin(t * 0.7) > 0.55;
        flame.scale.y = 1 + 0.2 * Math.sin(t * 30);
      },
    };
  },
};

/** The fresco: hills, a river, the town, a sorting truck, the sun with its three arrows. */
function paintMural(g: CanvasRenderingContext2D, W: number, H: number): void {
  const r = rng(5), sky = g.createLinearGradient(0, 0, 0, H);
  const dot = (x: number, y: number, q: number) => { g.beginPath(); g.arc(x, y, q, 0, 7); g.fill(); };
  sky.addColorStop(0, '#3f8fc8');
  sky.addColorStop(0.55, '#ffd9a0');
  sky.addColorStop(1, '#ffb27a');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  const sx = W * 0.5, sy = H * 0.42;
  for (let i = 0; i < 28; i++) {
    g.save();
    g.translate(sx, sy);
    g.rotate((i / 28) * 6.283);
    g.fillStyle = i % 2 ? 'rgba(255,240,190,.30)' : 'rgba(255,200,120,.16)';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(W, -W * 0.115);
    g.lineTo(W, W * 0.115);
    g.fill();
    g.restore();
  }
  g.fillStyle = '#ffe9b0';
  dot(sx, sy, 92);
  drawRecycleMark(g, sx, sy, 76, '#f08a2e');
  const hill = (y: number, amp: number, k: number, c: string) => {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(0, H);
    for (let x = 0; x <= W; x += 16) g.lineTo(x, y + Math.sin(x * k + y) * amp + Math.sin(x * k * 2.3 + y * 2) * amp * 0.4);
    g.lineTo(W, H);
    g.fill();
  };
  hill(H * 0.52, 26, 0.0052, '#8a9ac0');
  hill(H * 0.62, 24, 0.0068, '#5f9a8a');
  hill(H * 0.74, 18, 0.0055, '#5fa05a');
  // Town on the right, turbines on the left.
  const roofs = ['#d2573a', '#e08a3c', '#b8483a', '#8a5aa0'];
  for (let i = 0; i < 26; i++) {
    const x = W * 0.68 + i * 24, h = 26 + r() * 44, y = H * 0.8;
    g.fillStyle = ['#f6ecd8', '#f2dcc0', '#e8e4e0'][i % 3];
    g.fillRect(x, y - h, 23, h);
    g.fillStyle = roofs[i % 4];
    g.beginPath();
    g.moveTo(x - 3, y - h);
    g.lineTo(x + 11, y - h - 17);
    g.lineTo(x + 26, y - h);
    g.fill();
    g.fillStyle = '#4a6a8a';
    for (let k = 0; k < h - 14; k += 15) g.fillRect(x + 5 + (k % 2) * 7, y - h + 7 + k, 6, 8);
  }
  for (const [x, y, s] of [[150, 190, 1], [290, 170, 1.25], [420, 200, 0.85]]) {
    g.strokeStyle = g.fillStyle = '#ffffff';
    g.lineWidth = 6 * s;
    g.beginPath();
    g.moveTo(x, y + 90 * s);
    g.lineTo(x, y);
    g.stroke();
    for (let i = 0; i < 3; i++) {
      g.save();
      g.translate(x, y);
      g.rotate(i * 2.094 + s);
      g.beginPath();
      g.moveTo(0, -4);
      g.lineTo(58 * s, -1);
      g.lineTo(0, 7);
      g.fill();
      g.restore();
    }
  }
  // River, meadow, trees, flowers.
  g.fillStyle = '#5fc0e0';
  g.beginPath();
  g.moveTo(W * 0.52, H * 0.74);
  g.bezierCurveTo(W * 0.4, H * 0.8, W * 0.72, H * 0.86, W * 0.42, H);
  g.lineTo(W * 0.62, H);
  g.bezierCurveTo(W * 0.78, H * 0.88, W * 0.48, H * 0.8, W * 0.54, H * 0.74);
  g.fill();
  hill(H * 0.93, 9, 0.011, '#3f8a48');
  for (let i = 0; i < 34; i++) {
    const x = r() * W, y = H * (0.84 + r() * 0.1), s = 16 + r() * 22;
    if (Math.abs(x - W * 0.55) < 180) continue;
    g.fillStyle = '#6a4326';
    g.fillRect(x - 3, y - s * 0.4, 6, s * 0.8);
    g.fillStyle = ['#2f7a3c', '#4a9a48', '#79b04a', '#e0a83c'][i % 4];
    for (const [dx, dy, q] of [[0, -1, 1], [-0.6, -0.6, 0.7], [0.6, -0.6, 0.7]]) dot(x + dx * s, y + dy * s - s * 0.2, s * q * 0.8);
  }
  // The truck and its load.
  g.save();
  g.translate(W * 0.27, H * 0.86);
  for (const [c, x, y, w, h] of [['#f0a52e', 0, -86, 64, 66], ['#bfe8f6', 8, -76, 36, 26], ['#2f6f9a', -150, -70, 146, 50], ['#24536f', -150, -26, 214, 10]] as [string, number, number, number, number][]) {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  }
  ['#8ea4c0', '#f5822f', '#e4eaf0', '#d23c2e', '#8ea4c0', '#5fae93'].forEach((c, i) => { g.fillStyle = c; dot(-132 + i * 22, -78, 13); });
  drawRecycleMark(g, -78, -46, 19, '#f6f1e4');
  for (const x of [-120, -90, 36]) {
    g.fillStyle = '#22262a';
    dot(x, -14, 16);
    g.fillStyle = '#c8ced4';
    dot(x, -14, 7);
  }
  g.restore();
  for (let i = 0; i < 260; i++) { g.fillStyle = ['#ffd23c', '#ff6a5a', '#ffffff', '#f08ac0'][i % 4]; dot(r() * W, H * (0.95 + r() * 0.05), 2 + r() * 3.5); }
  g.strokeStyle = '#33475a';
  g.lineWidth = 3;
  for (let i = 0; i < 9; i++) {
    const x = W * (0.3 + r() * 0.5), y = H * (0.08 + r() * 0.2), s = 9 + r() * 8;
    g.beginPath();
    g.moveTo(x - s, y - s * 0.5);
    g.quadraticCurveTo(x - s * 0.4, y - s, x, y);
    g.quadraticCurveTo(x + s * 0.4, y - s, x + s, y - s * 0.5);
    g.stroke();
  }
  // Brush strokes, and the planks showing through.
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '60,30,20'},${r() * 0.05})`; g.fillRect(r() * W, r() * H, 20 + r() * 90, 1 + r() * 4); }
  g.fillStyle = 'rgba(40,20,10,.16)';
  for (let x = 0; x < W; x += 60) g.fillRect(x, 0, 2.5, H);
}

/** Distance of the shop's pictures, in sizes of the model. */
const PICTURE_FAR: Record<LandmarkId, number> = { mural: 1, greenRoof: 1.35, pond: 1.2, solar: 1.6, totem: 2, balloon: 2 };

/** Builds and animates the works the player owns. */
export class DecorLandmarks {
  /** Not drawn by the AO pass. */
  readonly aoHidden = [new THREE.Group()];
  private readonly built = new Map<LandmarkId, { b: Built; solids: ReturnType<PhysicsWorld['world']['createCollider']>[] }>();
  private readonly pictures = new Map<LandmarkId, string>();
  private t = 0;

  constructor(private readonly scene: THREE.Scene, private readonly physics: PhysicsWorld) {
    scene.add(...this.aoHidden);
  }

  sync(state: GameState): void {
    for (const id of LANDMARK_IDS) {
      const has = this.built.get(id), want = state.decor.landmarks.includes(id);
      if (want && !has) {
        const b = BUILD[id](), R = this.physics.rapier;
        this.scene.add(b.root);
        this.aoHidden[0].add(b.soft);
        b.lights?.build(b.soft);
        const solids = b.solids.map(([x, y, z, w, h, d]) => this.physics.world.createCollider(R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z)));
        this.built.set(id, { b, solids });
        b.update?.(this.t, { lamps: 0, rain: 0 } as AtmosphereSample);
      } else if (!want && has) {
        has.b.root.removeFromParent();
        has.b.soft.removeFromParent();
        for (const c of has.solids) this.physics.world.removeCollider(c, false);
        this.built.delete(id);
      }
    }
  }

  update(dt: number, a: AtmosphereSample): void {
    this.t += dt;
    for (const { b } of this.built.values()) {
      b.lights?.update(a);
      b.update?.(this.t, a);
    }
  }

  /** Picture for the shop, rendered once. */
  picture(id: LandmarkId): string {
    let url = this.pictures.get(id);
    if (!url) {
      const b = BUILD[id](), g = new THREE.Group();
      b.update?.(3, { lamps: 0, rain: 0 } as AtmosphereSample);
      g.add(b.root, b.soft);
      if (id === 'balloon') {
        b.root.removeFromParent();
        for (const o of b.soft.children.filter((x) => x instanceof THREE.Line)) o.removeFromParent();
      }
      this.pictures.set(id, (url = renderPicture(g, 240, 160, PICTURE_FAR[id])));
    }
    return url;
  }
}
