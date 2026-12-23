import * as THREE from 'three';
import { VEHICLE_LOOK } from '../data/vehicles';
import { Sculpt, shade, tint, type Ink } from '../render/sculpt';
import type { Paint } from '../data/materials';
import { ball, bevelBox, creased, lathe, rod, softBox, torus, tube, type V2, type V3 } from '../render/geometry';

/**
 * What is seen through a vehicle's windows (GDD § 10): the shared glass, framed windows, the hollow of the cabin, its
 * seats and dashboard, and the people sitting in it. Front = +Z, the driver sits on the left (+X).
 */

const pick = <E>(list: readonly E[]): E => list[Math.floor(Math.random() * list.length)];

/** Shapes used again and again: built once (Sculpt only reads them). */
const shapes = new Map<string, THREE.BufferGeometry>();
export function shape(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = shapes.get(key);
  if (!g) shapes.set(key, (g = make()));
  return g;
}
/** The same shape maker, remembering what it made for the same numbers. Never change the result (rotate, warp...). */
export const memo = <A extends unknown[]>(name: string, make: (...a: A) => THREE.BufferGeometry) =>
  (...a: A): THREE.BufferGeometry => shape(`${name}${JSON.stringify(a)}`, () => make(...a));

/** Thinner than this, a box keeps sharp edges: its chamfer would be under 7 mm, for nearly four times the triangles. */
const SHARP_BELOW = 0.036;
const memoBox = memo('box', (w: number, h: number, d: number, bevel?: number) => {
  if (bevel || Math.min(w, h, d) > SHARP_BELOW) return bevelBox(w, h, d, bevel);
  const g = new THREE.BoxGeometry(w, h, d);
  g.deleteAttribute('uv');
  return g;
});
const memoRod = memo('rod', (r: number, h: number, seg: number, bevel?: number) =>
  bevel === 0 ? lathe([[0, -h / 2], [r, -h / 2], [r, h / 2], [0, h / 2]], seg) : rod(r, h, seg, bevel)), memoTube = memo('tube', tube);

/** The driver's moving parts: head (turns), left arm on the wheel or, instead, raised and waving. `at`: the head's place. */
export interface DriverRig {
  head: THREE.Group;
  rest: THREE.Group;
  wave: THREE.Group;
  at: THREE.Vector3;
}

/** Sculpt whose basic parts are remembered from one vehicle to the next: a client's arrival must not freeze the picture. */
export class Model extends Sculpt {
  /** The driver's moving parts, in this model's frame (`furnish`). */
  rig: DriverRig | null = null;
  override box(ink: Ink, w: number, h: number, d: number, at?: V3, rot?: V3, bevel?: number): this {
    return this.add(memoBox(w, h, d, bevel), ink, at, rot);
  }
  override rod(ink: Ink, r: number, h: number, at?: V3, rot?: V3, seg = 12, bevel?: number): this {
    return this.add(memoRod(r, h, seg, bevel), ink, at, rot);
  }
  override bar(ink: Ink, a: V3, b: V3, r: number, seg = 7): this {
    return this.add(memoTube([a, b], r, seg), ink);
  }
}

// ---------- glass ----------

let glassMat: THREE.MeshStandardMaterial | null = null;

/** The one material of all the windows: a light tint that lets the cabin show, with the sky's reflection on top at full strength. */
function glassMaterial(): THREE.MeshStandardMaterial {
  if (glassMat) return glassMat;
  const look = VEHICLE_LOOK.glass;
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: look.rough, metalness: 0, transparent: true, opacity: look.opacity, depthWrite: false, premultipliedAlpha: true,
  });
  m.onBeforeCompile = (sh) => {
    // Reflections are not faded by the opacity: they cover what is behind them.
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 shine = totalSpecular * ${look.reflect.toFixed(2)};
      float cover = clamp(diffuseColor.a + max(shine.r, max(shine.g, shine.b)) * 0.5, 0.0, 0.92);
      gl_FragColor = vec4((totalDiffuse * diffuseColor.a + shine) / cover, cover);`);
  };
  glassMat = m;
  return m;
}

/**
 * The windows of one moving part. They cast no shadow, and are skipped when the scene is drawn with an override
 * material (ambient occlusion pass): it would see them as solid walls.
 */
export function glassMesh(g: Sculpt): THREE.Mesh {
  const m = g.mesh(glassMaterial());
  m.castShadow = false;
  m.receiveShadow = false;
  m.onBeforeRender = (_r, _s, _c, geometry, material) => {
    geometry.setDrawRange(0, (material as THREE.Material) === glassMat ? Infinity : 0);
  };
  return m;
}

const PANE = (): Ink => tint('glass', VEHICLE_LOOK.glass.color);
const LENS = (): Ink => tint('glass', VEHICLE_LOOK.glass.lens);

// ---------- panels with windows ----------

/** Position of a panel's point: (u, v) along the panel, `d` out of it. */
export type PanelMap = (u: number, v: number, d: number) => V3;

const area = (p: V2[]) => p.reduce((a, [x, y], i) => { const q = p[(i + 1) % p.length]; return a + x * q[1] - q[0] * y; }, 0) / 2;

/** Convex outline (counterclockwise) moved inwards by `k`. */
export function inset(pts: V2[], k: number): V2[] {
  const n = pts.length;
  const line = (i: number) => {
    const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % n], l = Math.hypot(x1 - x0, y1 - y0);
    const nx = -(y1 - y0) / l, ny = (x1 - x0) / l;
    return { nx, ny, c: nx * x0 + ny * y0 + k };
  };
  return pts.map((_, i) => {
    const a = line((i - 1 + n) % n), b = line(i), det = a.nx * b.ny - a.ny * b.nx;
    return [(a.c * b.ny - b.c * a.ny) / det, (a.nx * b.c - b.nx * a.c) / det];
  });
}

/** Outline with its corners rounded over `r`. */
function rounded(pts: V2[], r: number, steps = 2): V2[] {
  return pts.flatMap((p, i) => {
    const a = pts[(i - 1 + pts.length) % pts.length], b = pts[(i + 1) % pts.length];
    const to = (q: V2): V2 => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]), k = Math.min(r, l * 0.45) / l; return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]; };
    const s = to(a), e = to(b);
    return Array.from({ length: steps + 1 }, (_, j): V2 => {
      const t = j / steps, u = 1 - t;
      return [u * u * s[0] + 2 * u * t * p[0] + t * t * e[0], u * u * s[1] + 2 * u * t * p[1] + t * t * e[1]];
    });
  });
}

/** Panel with holes, its outer face at `d`, `t` thick (0: a single face, seen from outside only). */
function panel(outline: V2[], holes: V2[][], d: number, t: number, map: PanelMap): THREE.BufferGeometry {
  const rings = [outline, ...holes].map((r, i) => ((area(r) > 0) === (i === 0) ? r : [...r].reverse()));
  const all = rings.flat();
  const vec = (r: V2[]) => r.map(([x, y]) => new THREE.Vector2(x, y));
  const pos: number[] = [], idx: number[] = [];
  for (const [u, v] of all) pos.push(...map(u, v, d));
  if (t > 0) for (const [u, v] of all) pos.push(...map(u, v, d - t));
  const n = all.length;
  for (const f of THREE.ShapeUtils.triangulateShape(vec(rings[0]), rings.slice(1).map(vec))) {
    const [a, b, c] = area(f.map((i) => all[i])) > 0 ? f : [f[0], f[2], f[1]];
    idx.push(a, b, c);
    if (t > 0) idx.push(n + a, n + c, n + b);
  }
  if (t > 0) {
    let base = 0;
    for (const r of rings) {
      for (let i = 0; i < r.length; i++) { const a = base + i, b = base + ((i + 1) % r.length); idx.push(a, n + a, n + b, a, n + b, b); }
      base += r.length;
    }
  }
  // A mirrored map turns the faces inside out.
  const [u, v] = all[0], o = new THREE.Vector3(...map(u, v, 0)), e = 0.01;
  const du = new THREE.Vector3(...map(u + e, v, 0)).sub(o), dv = new THREE.Vector3(...map(u, v + e, 0)).sub(o), dd = new THREE.Vector3(...map(u, v, e)).sub(o);
  if (du.cross(dv).dot(dd) < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return creased(g, 35);
}

/** A painted frame around its windows: each one with its black seal, and the glass set a little back. Outlines counterclockwise. `key` names this exact shape. */
export function framed(key: string, s: Sculpt, g: Sculpt, paint: Ink, outline: V2[], windows: V2[][], map: PanelMap, t = 0.04, seal = 0.014, r = 0.045): void {
  s.add(shape(`${key} frame`, () => panel(outline, windows.map((w) => rounded(w, r)), 0, t, map)), paint);
  windows.forEach((w, i) => {
    s.add(shape(`${key} seal ${i}`, () => panel(rounded(inset(w, -0.004), r), [rounded(inset(w, seal), r * 0.8)], -0.006, 0, map)), 'black');
    g.add(shape(`${key} pane ${i}`, () => panel(rounded(w, r, 1), [], -0.014, 0, map)), PANE());
  });
}

/** Flat panel leaning in the (z, y) plane, from its foot to its top: v runs up along it, u is x (or −x seen from behind). */
export function leaning(foot: V2, top: V2, facing: 1 | -1): { map: PanelMap; len: number } {
  const dz = top[0] - foot[0], dy = top[1] - foot[1], len = Math.hypot(dz, dy);
  return { len, map: (u, v, d) => [u, foot[1] + (dy * v) / len - (facing * dz * d) / len, foot[0] + (dz * v) / len + (facing * dy * d) / len] };
}

/** Opens an extruded body: removes the faces that run across its width where `inside(z, y)` holds at their middle. */
export function openTop(geo: THREE.BufferGeometry, inside: (z: number, y: number) => boolean): THREE.BufferGeometry {
  const p = geo.attributes.position, I = geo.index!, keep: number[] = [];
  for (let i = 0; i < I.count; i += 3) {
    const t = [I.getX(i), I.getX(i + 1), I.getX(i + 2)], xs = t.map((k) => p.getX(k));
    const mid = (get: (k: number) => number) => t.reduce((a, k) => a + get(k), 0) / 3;
    if (Math.max(...xs) - Math.min(...xs) > 0.6 && inside(mid((k) => p.getZ(k)), mid((k) => p.getY(k)))) continue;
    keep.push(...t);
  }
  geo.setIndex(keep);
  return geo;
}

/** The hollow under an opened body, seen from above: `floor` runs from its rear rim down and up to its front rim ([z, y]). */
export function hollow(s: Sculpt, floor: V2[], hw: number): void {
  const key = `hollow${JSON.stringify(floor)}`;
  s.add(shape(key, () => {
    const pos: number[] = [], idx: number[] = [];
    for (let i = 0; i < floor.length - 1; i++) {
      const [[z0, y0], [z1, y1]] = [floor[i], floor[i + 1]], b = pos.length / 3;
      pos.push(-hw, y0, z0, hw, y0, z0, hw, y1, z1, -hw, y1, z1);
      idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    return creased(g, 1);
  }), tint('black', VEHICLE_LOOK.cabin.floor, { rough: 0.95 }));
  // Side cards, facing inwards.
  s.sides((e) => s.add(shape(`${key}${e}`, () => panel(floor, [], 0, 0, (u, v, d) => [e * (hw - d), v, u])), tint('black', VEHICLE_LOOK.cabin.trim, { rough: 0.9, glow: VEHICLE_LOOK.cabin.glow })));
}

// ---------- headlights ----------

/** Round headlight facing +Z: bezel, reflector bowl, bulb, clear bulging lens. Its rim is at `at`, the bowl 0.03 behind. */
export function headlight(s: Sculpt, g: Sculpt, at: V3, r: number, bezel: Ink = 'chrome'): void {
  const turned = (key: string, pts: V2[], seg: number) => shape(`${key}${r}`, () => lathe(pts, seg).rotateX(Math.PI / 2));
  s.add(turned('bezel', [[r * 1.16, -0.07], [r * 1.16, 0.012], [r * 1.06, 0.028], [r * 0.95, 0]], 16), bezel, at);
  s.add(turned('bowl', [[r * 0.96, 0.004], [r * 0.7, -0.022], [0, -0.03]], 12), tint('chrome', 0xf2f6fb, { rough: 0.2 }), at);
  s.add(turned('bulb', [[r * 0.42, -0.028], [r * 0.36, 0.004], [0, 0.014]], 8), 'lamp', at);
  g.add(turned('lens', [[r, 0.008], [r * 0.7, 0.032], [0, 0.043]], 14), LENS(), at);
}

// ---------- people ----------

const R = 0.118;
/** Head ball: narrower jaw, flat cheeks. */
const headShape = (v: THREE.Vector3): void => {
  v.y *= 1.12;
  if (v.y < 0) { v.x *= 1 + v.y * 1.5; v.z *= 1 + v.y * 0.6; }
  v.x *= 0.95;
};
/** Part of a slightly bigger head above a line going from `front` (face) to `back` (nape): hair, hats. */
const scalp = (grow: number, front: number, back: number) => () => trimmed(ball(R * grow, 2, (v) => {
  headShape(v);
  const t = THREE.MathUtils.smoothstep(v.z, -0.03, 0.06);
  v.y = Math.max(v.y, back + (front - back) * t);
}), (v) => v.y > back + (front - back) * THREE.MathUtils.smoothstep(v.z, -0.03, 0.06) + 1e-4);

/** Without the faces that have no corner in the visible part (`seen`): they are inside the head. */
function trimmed(g: THREE.BufferGeometry, seen: (v: THREE.Vector3) => boolean): THREE.BufferGeometry {
  const p = g.attributes.position as THREE.BufferAttribute, I = g.index!, v = new THREE.Vector3(), keep: number[] = [];
  for (let i = 0; i < I.count; i += 3) {
    const f = [I.getX(i), I.getX(i + 1), I.getX(i + 2)];
    if (f.some((k) => seen(v.fromBufferAttribute(p, k)))) keep.push(...f);
  }
  g.setIndex(keep);
  return g;
}

type HairStyle = (typeof VEHICLE_LOOK.people.hairStyles)[number];

function head(s: Sculpt, skin: Paint): void {
  const P = VEHICLE_LOOK.people;
  const hair = tint('cream', pick(P.hairs), { wear: 0, rough: 0.85, glow: P.glow });
  const style: HairStyle = pick(P.hairStyles);
  s.add(shape('neck', () => lathe([[0.05, -0.07], [0.05, 0.07]], 9)), shade(skin, 0.9), [0, -0.13, -0.012]);
  s.add(shape('head', () => ball(R, 2, headShape)), skin);
  s.add(shape('nose', () => ball(0.026, 0, (v) => { if (v.y > 0) { v.x *= 0.7; v.z -= v.y * 0.5; } })), shade(skin, 0.94), [0, -0.012, R * 1.0]);
  s.sides((e) => {
    s.add(shape('ear', () => ball(0.031, 0, (v) => { v.x *= 0.5; })), shade(skin, 0.94), [e * R * 0.96, -0.004, -0.004]);
    s.add(shape('eye', () => lathe([[0.0165, 0], [0.013, 0.006], [0, 0.008]], 9)), 'black', [e * 0.043, 0.022, R * 0.93], [90 - 5, 0, -e * 20], [0.85, 1, 1.2]);
    s.add(shape('glint', () => lathe([[0.005, 0], [0, 0.002]], 5)), tint('white', 0xffffff), [e * 0.043 + 0.005, 0.029, R * 0.93 + 0.0075], [90, 0, 0]);
    s.add(shape('brow', () => tube([[-0.021, 0, 0], [0.021, 0, 0]], 0.0065, 5)), style === 'bald' ? shade(hair, 0.8) : hair, [e * 0.045, 0.054, R * 0.9], [0, e * 20, -e * 7]);
  });
  // Smile, or what hides it.
  s.add(shape('smile', () => tube([[-0.032, 0.008, -0.006], [-0.014, -0.003, 0.002], [0.014, -0.003, 0.002], [0.032, 0.008, -0.006]], 0.0048, 4)), tint('cream', 0x8c3f35, { wear: 0 }), [0, -0.054, R * 0.89]);
  if (style !== 'long' && style !== 'bun') {
    if (Math.random() < P.beardChance) {
      s.add(shape('beard', () => trimmed(ball(R * 1.05, 2, (v) => { headShape(v); v.y = Math.min(v.y, v.z > 0.05 ? -0.066 : -0.02); if (v.z < 0) v.z *= 0.3; }), (v) => v.y < (v.z > 0.05 ? -0.067 : -0.021))), hair);
      s.add(shape('stache', () => bevelBox(0.075, 0.018, 0.02, 0.006)), hair, [0, -0.04, R * 0.93]);
    } else if (Math.random() < P.moustacheChance) {
      s.sides((e) => s.add(shape('half stache', () => ball(0.024, 1, (v) => { v.y *= 0.5; v.z *= 0.5; })), hair, [e * 0.019, -0.039, R * 0.95], [0, 0, -e * 14]));
    }
  }
  if (Math.random() < P.glassesChance) {
    s.sides((e) => {
      s.add(shape('rim', () => torus(0.031, 0.0045, 11, 3).rotateX(Math.PI / 2)), 'black', [e * 0.044, 0.02, R * 1.03], [0, e * 12, 0]);
      s.bar('black', [e * 0.074, 0.024, R * 0.96], [e * 0.112, 0.022, 0], 0.004, 4);
    });
    s.bar('black', [-0.013, 0.024, R * 1.05], [0.013, 0.024, R * 1.05], 0.004, 4);
  }
  if (style === 'bald') { s.add(shape('crown', () => ball(R * 1.05, 2, (v) => { headShape(v); v.y = THREE.MathUtils.clamp(v.y, -0.05, 0.035); if (v.z > 0.01) { v.z = 0.01; v.x *= 0.9; } })), hair); return; }
  if (style === 'long' || style === 'bun') s.add(shape('hair low', scalp(1.1, 0.068, style === 'bun' ? -0.06 : -0.1)), hair, [0, 0.002, -0.006]);
  else s.add(shape('hair', scalp(1.07, 0.07, -0.045)), hair, [0, 0.002, -0.004]);
  if (style === 'long') s.add(shape('mane', () => softBox(0.23, 0.27, 0.11, 0.05, [2, 2, 1], (v) => { v.x *= 1 - v.y * 0.5; })), hair, [0, -0.07, -0.075]);
  if (style === 'bun') s.add(shape('bun', () => ball(0.052, 1)), hair, [0, 0.115, -0.07]);
  if (style === 'quiff') s.add(shape('quiff', () => softBox(0.17, 0.06, 0.11, 0.03, [2, 1, 1], (v) => { v.y += v.z * 0.35; })), hair, [0, 0.118, 0.045]);
  if (style === 'cap') {
    const cap = tint('cream', pick(P.caps), { wear: 0, glow: P.glow });
    s.add(shape('cap', scalp(1.13, 0.066, 0.03)), cap, [0, 0.004, 0]);
    s.add(shape('visor', () => softBox(0.17, 0.014, 0.12, 0.007, [4, 1, 2], (v) => { v.y -= v.x * v.x * 2.4 + Math.max(0, v.z) * 0.15; if (v.z > 0) v.x *= 1 - v.z * 3; })), shade(cap, 0.82), [0, 0.079, 0.155]);
    s.add(shape('button', () => ball(0.011, 0)), shade(cap, 0.82), [0, 0.154, 0]);
  }
  if (style === 'beanie') {
    const wool = tint('cream', pick(P.caps), { wear: -0.5, glow: P.glow });
    s.add(shape('beanie', scalp(1.14, 0.06, 0.0)), wool, [0, 0.012, 0]);
    s.add(shape('beanie rim', () => torus(R * 1.05, 0.02, 14, 5)), shade(wool, 1.2), [0, 0.066, -0.002], [8, 0, 0], [0.97, 1, 1.02]);
  }
}

export interface Hold { y: number; z: number; r: number; tiltDeg: number }

/** Somebody sitting: hips on the origin, facing +Z, hands on the wheel (given from the hips), or in their lap. `legs`: false to add moving ones. */
export function person(s: Model, vestChance: number, hold: Hold | null, legs = true): { trousers: Paint } {
  const P = VEHICLE_LOOK.people;
  const cloth = (c: number) => tint('cream', c, { wear: -0.15, rough: 0.9, glow: P.glow });
  const vest = Math.random() < vestChance;
  const top = cloth(pick(P.tops)), over = vest ? cloth(pick(P.vests)) : top;
  const trousers = cloth(pick(P.trousers)), long = vest || Math.random() < P.sleevesChance;
  const skin = tint('cream', pick(P.skins), { wear: 0, rough: 0.7, glow: P.glow });
  const build = pick([0.95, 1.02, 1.09]);
  s.add(shape('hips', () => bevelBox(0.36, 0.2, 0.3, 0.05)), trousers, [0, 0.09, 0.03]);
  if (legs) s.sides((e) => s.add(shape(`thigh${e}`, () => tube([[e * 0.1, 0.09, 0.08], [e * 0.13, 0.12, 0.46]], 0.075, 6)), trousers));
  s.add(shape('torso', () => softBox(0.43, 0.52, 0.25, 0.1, [2, 3, 1], (v) => {
    const t = (v.y + 0.26) / 0.52;
    v.x *= 0.86 + 0.16 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5);
    if (v.z > 0) v.z *= 0.9 + 0.22 * Math.sin(t * Math.PI);
    // Sloping shoulders.
    if (v.y > 0.12) v.y -= Math.abs(v.x) * 0.28;
  })), over, [0, 0.36, 0], [0, 0, 0], [build, 1, build]);
  if (vest) {
    const band = tint('white', P.vestBand, { rough: 0.3 });
    s.add(shape('band', () => softBox(0.435, 0.045, 0.268, 0.1)), band, [0, 0.3, 0.006], [0, 0, 0], [build, 1, build]);
    s.sides((e) => s.add(shape('strap', () => bevelBox(0.045, 0.26, 0.012)), band, [e * 0.105 * build, 0.43, 0.137 * build], [-4, 0, 0]));
    s.box(shade(over, 0.7), 0.012, 0.34, 0.01, [0, 0.36, 0.14 * build], [-3, 0, 0]);
  } else if (long) {
    // Zip and collar of a jacket.
    s.box(shade(top, 0.6), 0.012, 0.36, 0.01, [0, 0.37, 0.139 * build], [-3, 0, 0]);
  }
  s.add(shape('collar', () => torus(0.064, 0.02, 11, 4)), long ? shade(top, 0.8) : shade(top, 0.9), [0, 0.605, 0.0], [12, 0, 0], [1.05, 1, 1]);
  const arm = `${build}${hold ? `${hold.y}/${hold.z}` : ''}`;
  const limb = (s: Sculpt, e: number, raised = false) => {
    const sh: V3 = [e * 0.205 * build, 0.52, 0];
    let elbow: V3 = [e * 0.285, 0.3, 0.1], hand: V3 = [e * 0.09, 0.2, 0.3];
    if (hold) {
      const a = 0.5, t = (hold.tiltDeg * Math.PI) / 180, up = Math.sin(a) * hold.r;
      hand = [e * Math.cos(a) * hold.r, hold.y + up * Math.cos(t), hold.z + up * Math.sin(t) - 0.012];
      elbow = [e * 0.3, 0.33, hand[2] * 0.42];
    }
    if (raised) {
      elbow = [e * 0.35, 0.47, 0.17];
      hand = [e * 0.36, 0.76, 0.24];
    }
    const mid = (k: number): V3 => [elbow[0] + (hand[0] - elbow[0]) * k, elbow[1] + (hand[1] - elbow[1]) * k, elbow[2] + (hand[2] - elbow[2]) * k];
    s.add(shape(`arm${e}${arm}${raised ? 'up' : ''}`, () => tube([sh, [(sh[0] + elbow[0]) / 2 + e * 0.012, (sh[1] + elbow[1]) / 2, elbow[2] * 0.4], elbow, mid(0.2)], (k) => 0.062 - k * 0.014, 6, 1)), top);
    s.bar(long ? top : skin, mid(0.12), mid(0.9), long ? 0.043 : 0.036, 7);
    if (long) s.bar(shade(top, 0.8), mid(0.84), mid(0.93), 0.047, 7);
    s.add(shape('hand', () => ball(0.043, 1, (v) => { v.y *= 0.85; })), skin, hand);
    s.add(shape('thumb', () => ball(0.017, 0)), skin, [hand[0] - e * 0.03, hand[1] + 0.02, hand[2] - 0.025]);
    if (raised) s.add(shape('fingers', () => softBox(0.075, 0.085, 0.03, 0.013, [2, 1, 1])), skin, [hand[0], hand[1] + 0.055, hand[2]]);
  };
  limb(s, -1);
  const tilt: V3 = [Math.random() * 6 - 2, (Math.random() - 0.5) * 26, (Math.random() - 0.5) * 6], size: V3 = [P.headScale, P.headScale, P.headScale];
  if (!hold) {
    limb(s, 1);
    s.group(NECK, tilt, () => head(s, skin), size);
    return { trousers };
  }
  // The driver's head and window-side arm move: meshes of their own.
  const part = (pivot: V3, make: (m: Model) => void): THREE.Group => {
    const g = new THREE.Group(), m = new Model();
    m.group([-pivot[0], -pivot[1], -pivot[2]], [0, 0, 0], () => make(m));
    s.matrix.multiply(new THREE.Matrix4().makeTranslation(...pivot)).decompose(g.position, g.quaternion, g.scale);
    g.add(m.mesh());
    return g;
  };
  const elbowUp: V3 = [0.35, 0.47, 0.17];
  const rig = { head: part(NECK, (m) => m.group(NECK, [0, 0, 0], () => head(m, skin), size)), rest: part([0, 0, 0], (m) => limb(m, 1)), wave: part(elbowUp, (m) => limb(m, 1, true)) };
  rig.wave.visible = false;
  s.rig = { ...rig, at: rig.head.position.clone() };
  return { trousers };
}

/** Where the head sits on somebody sitting (hips at the origin). */
const NECK: V3 = [0, 0.755, 0.015];

// ---------- seats and dashboard ----------

/** Seat whose cushion top is at `at`, facing +Z, with its headrest. */
function seat(s: Sculpt, at: V3, ink: Ink): void {
  s.group(at, [0, 0, 0], () => {
    s.add(shape('cushion', () => bevelBox(0.48, 0.13, 0.5, 0.04)), ink, [0, -0.05, 0.08]);
    s.group([0, 0, -0.17], [-7, 0, 0], () => {
      s.add(shape('back', () => softBox(0.47, 0.66, 0.12, 0.05, [1, 1, 1], (v) => { if (v.y > 0) v.x *= 1 - v.y * 0.45; })), ink, [0, 0.31, -0.03]);
      s.add(shape('headrest', () => bevelBox(0.27, 0.17, 0.09, 0.035)), shade(ink, 0.85), [0, 0.76, -0.025]);
      s.sides((e) => s.add(shape('post', () => lathe([[0.009, -0.06], [0.009, 0.06]], 5)), 'steelLight', [e * 0.07, 0.66, -0.03]));
    });
  });
}

export interface CabinPlan {
  /** Driver's seat cushion: x (the passenger's is mirrored), height, z. */
  seat: V3;
  /** Center of the steering wheel, its radius, and its tilt from upright. */
  wheel: { y: number; z: number; r: number; tiltDeg: number };
  /** Dashboard: half width, side profile [z, y] (counterclockwise is not required), and the top of the instrument hood. */
  dash: { hw: number; profile: V2[]; hood: [number, number] };
  /** Whose clothes and company: people.vestChance, people.passengerChance. */
  crew: 'car' | 'van' | 'truck';
  /** Size of the people (taller cabins, bigger figures). */
  size?: number;
}

/** Who is inside: nobody (parked), the driver alone, with a passenger, or as it comes. */
export type Crew = 'empty' | 'alone' | 'two' | 'any';

/** Dashboard, steering wheel, seats, and (unless `crew` is 'empty') a driver, sometimes with a passenger. */
/** Returns whether the passenger's seat is free. */
export function furnish(s: Model, c: CabinPlan, crew: Crew): boolean {
  const K = VEHICLE_LOOK.cabin, P = VEHICLE_LOOK.people, [x, y, z] = c.seat, w = c.wheel;
  const dash = tint('black', K.dash, { rough: 0.85, glow: K.glow }), fabric = tint('cream', pick(K.seats), { wear: -0.2, rough: 0.95, glow: K.glow });
  s.add(shape(`dash${JSON.stringify(c.dash)}`, () => panel(c.dash.profile, [], 0, c.dash.hw * 2, (u, v, d) => [c.dash.hw + d, v, u])), dash);
  const [hy, hz] = c.dash.hood;
  s.add(shape('hood', () => bevelBox(0.36, 0.09, 0.17, 0.035)), shade(dash, 1.25), [x, hy, hz]);
  s.box(tint('white', 0x9fd8e8, { glow: 0.3 }), 0.24, 0.035, 0.006, [x, hy + 0.008, hz - 0.086]);
  s.box(tint('black', 0x15171a), 0.24, 0.13, 0.02, [0, hy + 0.01, hz - 0.03], [12, 0, 0]);
  // Steering wheel and its column.
  s.group([x, w.y, w.z], [w.tiltDeg - 90, 0, 0], () => {
    s.add(shape(`rim${w.r}`, () => torus(w.r, 0.0165, 18, 5)), tint('black', 0x1c1d20));
    s.add(shape('boss', () => rod(0.055, 0.035, 10)), tint('black', 0x34373d));
    for (const a of [0, 180, 270]) s.group([0, 0, 0], [0, a, 0], () => s.box(tint('black', 0x34373d), w.r, 0.014, 0.034, [w.r / 2, 0, 0]));
    s.rod('black', 0.03, 0.3, [0, -0.16, 0], [0, 0, 0], 7);
  });
  const k = c.size ?? 1;
  const sit = (px: number, hold: Hold | null) => s.group([px, y, z], [0, 0, 0], () => person(s, P.vestChance[c.crew], hold), [k, k, k]);
  s.sides((e) => seat(s, [e * x, y, z], fabric));
  if (crew === 'empty') return false;
  sit(x, { y: (w.y - y) / k, z: (w.z - z) / k, r: w.r / k, tiltDeg: w.tiltDeg });
  if (crew !== 'two' && (crew !== 'any' || Math.random() >= P.passengerChance[c.crew])) return true;
  sit(-x, null);
  return false;
}

/** Rear bench with two headrests. */
export function bench(s: Sculpt, w: number, at: V3): void {
  const fabric = tint('cream', VEHICLE_LOOK.cabin.seats[0], { wear: -0.2, rough: 0.95, glow: VEHICLE_LOOK.cabin.glow });
  s.group(at, [0, 0, 0], () => {
    s.box(fabric, w, 0.14, 0.44, [0, -0.05, 0.1], [0, 0, 0], 0.04);
    s.box(fabric, w, 0.5, 0.12, [0, 0.22, -0.16], [-8, 0, 0], 0.04);
    s.sides((e) => s.add(shape('headrest', () => bevelBox(0.27, 0.17, 0.09, 0.035)), shade(fabric, 0.85), [e * w * 0.27, 0.54, -0.2]));
  });
}
