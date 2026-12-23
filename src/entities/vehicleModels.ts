import * as THREE from 'three';
import type { VehicleKind } from '../data/economy';
import { VEHICLE_LOOK } from '../data/vehicles';
import { WORLD } from '../data/world';
import { shade, tint, type Ink, type Sculpt } from '../render/sculpt';
import { bench, framed, furnish, glassMesh, headlight, hollow, inset, leaning, memo, Model, openTop, shape as cached, type Crew, type DriverRig } from './vehicleCabin';
import * as geo from '../render/geometry';
import type { V2 } from '../render/geometry';

/**
 * Vehicles (GDD § 10), stylized but detailed: chunky bodies cut from side profiles with rounded edges, a hollow cabin
 * seen through its windows (vehicleCabin.ts), lights, mirrors, dirt and loads. Front = +Z, origin at the center on the ground. Everything that
 * moves together is one mesh (body, each wheel, bed, hatch, container), plus one for its glass.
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
  /** The driver's moving parts (their place is given in the root). */
  driver?: DriverRig;
  bed?: THREE.Group;
  hatch?: THREE.Group;
  /** Hook-lift truck: the client's container, sitting on the rear of the chassis. */
  cargo?: THREE.Group;
}

/** Shapes made once per size, shared by all the vehicles. */
const ball = memo('ball', geo.ball), extrude = memo('extrude', geo.extrude), lathe = memo('lathe', geo.lathe), softBox = memo('softBox', geo.softBox);
const rod = memo('rod', geo.rod), tube = memo('tube', geo.tube), torus = memo('torus', geo.torus);

const T = () => WORLD.traffic;
/** Height the body pitches and rolls around (axles). */
const BODY_Y = 0.55;

const pick = <E>(list: readonly E[]): E => list[Math.floor(Math.random() * list.length)];
const bodyPaint = (color: number) => tint('white', color, { rough: 0.24, metal: 0.12, wear: -0.08 });
const truckPaint = (color: number) => tint('white', color, { rough: 0.32, metal: 0.1, wear: 0.12 });
const INSIDE = tint('black', 0x17191d, { rough: 0.9 });
const TRIM = tint('iron', 0x34373d, { rough: 0.75, metal: 0.05 });
const PLATE = tint('white', 0xf6f4e8);

/** Side profile ([z, y] points) extruded across `width`, centered on x = 0, rounded edges. */
const slice = (pts: V2[] | THREE.Shape, width: number, bevel = 0.07, steps = 2) => geo.extrude(pts, width, bevel, steps, 9).rotateY(-Math.PI / 2);

/** Narrows a body above the beltline `y0` (tumblehome). */
const taper = (g: THREE.BufferGeometry, y0: number, k: number) => geo.warp(g, (p) => { if (p.y > y0) p.x *= 1 - (p.y - y0) * k; }, 38);

/** Lower body outline with wheel arches over `wheelsZ`; `top` runs from the rear bottom corner round to the front one. */
function withArches(z0: number, z1: number, y0: number, wheelsZ: number[], archR: number, top: V2[]): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(z1, y0);
  for (const wz of [...wheelsZ].sort((a, b) => b - a)) {
    s.lineTo(wz + archR, y0);
    s.absarc(wz, y0 - 0.02, archR, 0, Math.PI, false);
  }
  s.lineTo(z0, y0);
  for (const [z, y] of top) s.lineTo(z, y);
  return s;
}

/** Half ring over a wheel, open downwards. */
const archLip = memo('arch', (r: number, t: number) => geo.torus(r, t, 12, 4, Math.PI).rotateX(-Math.PI / 2).rotateY(Math.PI / 2));
/** Number plate: white, a blue band, a few dark strokes for its characters. */
function numberPlate(s: Sculpt, y: number, z: number, f: number, w = 0.5): void {
  s.box(PLATE, w, 0.115, 0.016, [0, y, z]);
  s.box(tint('white', 0x2f55b5), 0.045, 0.115, 0.018, [-f * (w / 2 - 0.022), y, z]);
  for (let i = 0; i < 7; i++) if (i !== 2 && i !== 5) s.box('black', 0.028, 0.055, 0.004, [f * (-w * 0.3 + i * w * 0.115), y, z + f * 0.009]);
}

interface WheelLook { r: number; width: number; truck?: boolean }

function wheelMesh({ r, width, truck }: WheelLook): THREE.Mesh {
  const s = new Model();
  const h = width / 2, rim = r * 0.62, N = 14;
  s.group([0, 0, 0], [0, 0, 90], () => {
    s.add(geo.warp(geo.lathe([[rim, -h * 0.8], [r * 0.8, -h], [r * 0.97, -h * 0.85], [r, -h * 0.5], [r, h * 0.5], [r * 0.97, h * 0.85], [r * 0.8, h], [rim, h * 0.8]], N), (p) => {
      const d = Math.hypot(p.x, p.z);
      if (d > r * 0.96 && Math.round((Math.atan2(p.z, p.x) / (Math.PI * 2)) * N) % 2) { p.x *= 0.975; p.z *= 0.975; }
    }, 30), 'rubber');
    // The outer face carries the rim's detail (+Y here, −X once in place); the inner one is a plain disc.
    s.rod('iron', rim * 1.02, h, [0, -h * 0.2, 0], [0, 0, 0], 12, 0);
    {
      const metal: Ink = truck ? tint('white', 0xe9e4d6, { rough: 0.4, wear: 0.25 }) : 'chrome';
      s.add(lathe([[0, h * 0.3], [rim * 0.45, h * 0.34], [rim * 0.8, h * 0.2], [rim * 0.88, h * 0.78], [rim * 1.03, h * 0.88]].reverse() as V2[], 14), truck ? metal : 'iron');
      if (truck) {
        for (let i = 0; i < 6; i++) s.rod('iron', r * 0.045, h * 0.2, [Math.cos(i * 1.047) * rim * 0.62, h * 0.36, Math.sin(i * 1.047) * rim * 0.62], [0, 0, 0], 5, 0);
        s.rod(metal, rim * 0.3, h * 0.5, [0, h * 0.4, 0], [0, 0, 0], 10, 0);
      } else {
        for (let i = 0; i < 5; i++) s.group([0, h * 0.72, 0], [0, i * 72, 0], () => s.box(metal, rim * 0.92, h * 0.16, rim * 0.24, [rim * 0.48, 0, 0]));
        s.rod(metal, rim * 0.26, h * 0.3, [0, h * 0.74, 0], [0, 0, 0], 10, 0);
      }
    }
  });
  return s.mesh();
}

/** One mesh per size of wheel, shared by all the vehicles. */
const wheels = new Map<number, THREE.Mesh>();

function addWheels(parent: THREE.Object3D, look: WheelLook, xs: number, zs: number[], out: WheelRef[]): void {
  const proto = wheels.get(look.r) ?? wheelMesh(look);
  wheels.set(look.r, proto);
  const front = Math.max(...zs);
  for (const z of zs) for (const x of [-xs, xs]) {
    const pivot = new THREE.Group(), spin = new THREE.Group();
    pivot.position.set(x, look.r, z);
    const w = proto.clone();
    if (x > 0) w.rotation.y = Math.PI;
    spin.add(w);
    pivot.add(spin);
    parent.add(pivot);
    out.push({ pivot, spin, r: look.r, front: z === front });
  }
}

// ---------- client container ----------

let containerGeo: THREE.BufferGeometry | null = null;

/** A client's container (open top), long axis along Z, origin at the center on the ground. */
export function buildContainerMesh(): THREE.Group {
  const g = new THREE.Group();
  const s = new Model();
  const mesh = s.mesh();
  mesh.geometry = containerGeo ??= containerSculpt().build();
  g.add(mesh);
  return g;
}

function containerSculpt(): Sculpt {
  const c = WORLD.dropPads.container;
  const s = new Model();
  const L = c.length, W = c.width, H = c.height, t = c.wall;
  const skin = tint('white', c.color, { rough: 0.5, metal: 0.15, wear: 0.35 });
  const frame = tint('white', VEHICLE_LOOK.containerFrame, { rough: 0.5, metal: 0.15, wear: 0.4 });
  const inside = shade(skin, 0.72);
  s.box(tint('iron', 0x5a5248, { wear: -0.8 }), W - 0.02, t, L - 0.02, [0, t / 2, 0]);
  s.sides((k) => {
    s.box(inside, t * 0.5, H - 0.04, L - 0.04, [k * (W / 2 - t * 0.75), H / 2, 0]);
    s.box(skin, t * 0.5, H - 0.04, L - 0.02, [k * (W / 2 - t * 0.25), H / 2, 0]);
    s.box(skin, W, H - 0.02, t, [0, H / 2, k * (L / 2 - t / 2)]);
    // Pressed ribs, top rail, skids.
    for (let i = 0; i <= 8; i++) s.box(i % 8 ? skin : frame, 0.05, H - 0.1, i % 8 ? 0.13 : 0.12, [k * (W / 2 + 0.02), H / 2, -L / 2 + 0.06 + (i * (L - 0.12)) / 8], [0, 0, 0], 0.02);
    s.box(frame, 0.13, 0.11, L + 0.06, [k * (W / 2), H, 0], [0, 0, 0], 0.025);
    s.box(TRIM, 0.13, 0.14, L, [k * W * 0.3, -0.02, 0]);
    // Rear rollers and lifting lugs.
    s.add(rod(0.1, 0.18, 12), 'iron', [k * (W / 2 - 0.25), 0.08, -L / 2 + 0.1], [0, 0, 90]);
    for (const z of [-L / 2 + 0.55, L / 2 - 0.55]) s.add(torus(0.05, 0.018, 9, 5, Math.PI), 'steelLight', [k * (W / 2 + 0.05), H - 0.16, z], [90, 90, 0]);
    // Reflective strips.
    for (const z of [-L * 0.32, L * 0.32]) s.box(tint('white', 0xf4f1e6), 0.012, 0.09, 0.42, [k * (W / 2 + 0.05), 0.2, z]);
  });
  for (const z of [-L / 2, L / 2]) s.box(frame, W + 0.12, 0.11, 0.12, [0, H, z], [0, 0, 0], 0.025);
  // Rear doors: seam, bars, handles.
  s.box(frame, 0.04, H - 0.12, 0.03, [0, H / 2, -L / 2 - 0.01]);
  for (const x of [-0.75, -0.3, 0.3, 0.75]) s.rod('steelLight', 0.02, H - 0.15, [x, H / 2, -L / 2 - 0.035], [0, 0, 0], 7);
  s.sides((k) => s.box('steelLight', 0.26, 0.03, 0.03, [k * 0.42, 0.5, -L / 2 - 0.055]));
  // Hook loop at the front, on its braced headboard.
  s.add(tube([[-0.2, H * 0.45, L / 2 + 0.02], [-0.16, H * 0.8, L / 2 + 0.12], [0.16, H * 0.8, L / 2 + 0.12], [0.2, H * 0.45, L / 2 + 0.02]], 0.035, 7), 'steelDark');
  s.sides((k) => s.box(frame, 0.1, H - 0.05, 0.07, [k * 0.55, H / 2, L / 2 + 0.03]));
  return s;
}

// ---------- car ----------

type CarShape = 'hatch' | 'wagon' | 'mini';

/** Small car centered at z = cz. Returns its body parts, and its tailgate pivot. */
function car(s: Model, g: Sculpt, cz: number, color: number, shape: CarShape, crew: Crew): { hatch: THREE.Group; wheelsZ: number[] } {
  const W = 1.8, belt = 0.96, k = 0.26;
  const paint = bodyPaint(color), dk = shade(paint, 0.72);
  const wz = [1.3, -1.3];
  // Roof line per shape: rear bottom and top of the cabin, front top, windscreen foot.
  const cab = shape === 'wagon' ? { rb: -2.04, rt: -1.84, ft: 0.28, fb: 0.95, h: 1.5 }
    : shape === 'mini' ? { rb: -1.98, rt: -1.6, ft: 0.42, fb: 0.98, h: 1.58 } : { rb: -1.98, rt: -1.3, ft: 0.26, fb: 0.98, h: 1.47 };
  const at = (y: number) => 1 - Math.max(0, y - belt) * k;
  const hw = W / 2 - 0.09;
  const inPlace = (fn: () => void) => s.group([0, 0, cz], [0, 0, 0], () => g.group([0, 0, cz], [0, 0, 0], fn));
  inPlace(() => {
    s.add(cached('car body', () => openTop(slice(withArches(-2.08, 2.08, 0.3, wz, 0.42, [[-2.12, 0.5], [-2.1, 0.86], [-2.0, belt], [-1.8, belt], [0.86, belt + 0.015], [0.98, belt + 0.02], [1.75, 0.88], [2.03, 0.78], [2.12, 0.62], [2.12, 0.4]]), W, 0.08), (z, y) => y > belt - 0.02 && z > -1.8 && z < 0.86)), paint);
    // Cabin: the hollow below the windows, seats, people; then the roof and the window frames.
    hollow(s, [[-1.8, belt], [-1.79, 0.74], [-0.87, 0.74], [-0.86, 0.42], [0.84, 0.42], [0.86, belt + 0.015]], W / 2 - 0.085);
    bench(s, 1.36, [0, 0.62, -0.72]);
    furnish(s, {
      seat: [0.37, 0.42, -0.1], wheel: { y: 0.93, z: 0.4, r: 0.18, tiltDeg: 24 }, crew: 'car',
      dash: { hw: W / 2 - 0.1, profile: [[0.56, 0.66], [0.9, 0.6], [0.9, 0.985], [0.68, 0.965], [0.54, 0.9]], hood: [0.985, 0.6] },
    }, crew);
    s.add(cached(`car roof ${shape}`, () => taper(slice([[cab.rt - 0.1, cab.h - 0.09], [cab.rt - 0.03, cab.h - 0.01], [cab.rt + 0.25, cab.h + 0.03], [cab.ft - 0.2, cab.h + 0.03], [cab.ft + 0.05, cab.h - 0.04], [cab.ft + 0.1, cab.h - 0.09]], hw * 2 + 0.03, 0.035), belt, k)), paint);
    s.sides((e) => {
      const x = (y: number, o = 0.008) => e * (hw * at(y) + o);
      // Side windows, in one frame from the windscreen to the tailgate.
      const yb = belt - 0.03, yt = cab.h - 0.06, y0 = belt + 0.015, y1 = cab.h - 0.1;
      const front = (y: number) => cab.fb + ((cab.ft - cab.fb) * (y - yb)) / (yt - yb), rear = (y: number) => cab.rb + ((cab.rt - cab.rb) * (y - yb)) / (yt - yb);
      const pane = (a0: number, a1: number, b0: number, b1: number): V2[] => [[a0, y0], [b0, y0], [b1, y1], [a1, y1]];
      const last = rear(y0) + 0.2, lastTop = rear(y1) + 0.17;
      const panes = [pane(-0.36, -0.36, front(y0) - 0.12, front(y1) - 0.1)];
      if (shape === 'wagon') panes.push(pane(-1.2, -1.2, -0.47, -0.47), pane(last, lastTop, -1.3, -1.3));
      else panes.push(pane(last, lastTop, -0.47, -0.47));
      framed(`car side ${shape} ${e}`, s, g, paint, [[cab.rb, yb], [cab.fb - 0.02, yb], [cab.ft - 0.02, yt], [cab.rt, yt]], panes, (z, y, d) => [e * (hw * at(y) + 0.006 + d), y, z]);
      s.bar(paint, [x(belt - 0.02, -0.03), belt - 0.02, cab.fb - 0.03], [x(yt, -0.03), yt, cab.ft - 0.02], 0.036, 8);
      // Doors, handles, sill, side strip, mirror.
      for (const z of [0.88, -0.42]) s.box(dk, 0.012, 0.5, 0.018, [e * (W / 2 - 0.001), 0.7, z]);
      s.box(dk, 0.012, 0.018, 1.32, [e * (W / 2 - 0.001), 0.45, 0.23]);
      for (const z of [0.12, -0.72]) s.box('chrome', 0.03, 0.03, 0.15, [e * (W / 2 + 0.005), 0.86, z]);
      s.box(TRIM, 0.05, 0.09, 1.74, [e * (W / 2 - 0.02), 0.32, 0]);
      s.box(TRIM, 0.03, 0.05, 1.66, [e * (W / 2 - 0.002), 0.6, 0]);
      s.box(TRIM, 0.12, 0.03, 0.05, [e * (W / 2 - 0.03), 1.0, 0.78]);
      s.add(softBox(0.1, 0.13, 0.2, 0.04), paint, [e * (W / 2 + 0.07), 1.05, 0.79]);
      s.box('chrome', 0.075, 0.1, 0.01, [e * (W / 2 + 0.07), 1.05, 0.69]);
      // Wheel arch lips.
      for (const z of wz) s.add(archLip(0.415, 0.026), TRIM, [e * (W / 2 - 0.02), 0.28, z]);
      // Round headlights, indicators; stacked tail lights.
      headlight(s, g, [e * 0.62, 0.72, 2.145], 0.105);
      s.add(rod(0.134, 0.3, 18, 0.03), paint, [e * 0.62, 0.72, 1.975], [90, 0, 0]);
      s.box('amber', 0.12, 0.07, 0.04, [e * 0.62, 0.53, 2.115]);
      s.box('tail', 0.16, 0.2, 0.05, [e * 0.75, 0.76, -2.105]);
      s.box('amber', 0.16, 0.06, 0.052, [e * 0.75, 0.625, -2.105]);
      // Wipers.
      s.bar('black', [e * 0.35, belt + 0.02, cab.fb + 0.02], [e * 0.35 - 0.36, belt + 0.16, cab.fb - 0.16], 0.009, 4);
    });
    // Grille, bumpers, plates, exhaust, hood crease.
    s.box(INSIDE, 0.8, 0.13, 0.03, [0, 0.72, 2.115]);
    for (let i = 0; i < 3; i++) s.box('chrome', 0.76, 0.016, 0.03, [0, 0.685 + i * 0.035, 2.125]);
    for (const [y, z] of [[0.4, 2.1], [0.42, -2.1]]) s.add(softBox(W + 0.03, 0.17, 0.2, 0.06), TRIM, [0, y, z]);
    numberPlate(s, 0.41, 2.21, 1);
    numberPlate(s, 0.42, -2.21, -1);
    s.rod('chrome', 0.032, 0.14, [-0.55, 0.28, -2.14], [90, 0, 0], 8);
    s.bar('black', [0.55, cab.h, cab.rt + 0.35], [0.55, cab.h + 0.34, cab.rt + 0.12], 0.006, 4);
    // Windscreen, and the mirror behind it.
    const ws = leaning([cab.fb, belt - 0.01], [cab.ft, cab.h - 0.06], 1), w0 = hw * at(belt) - 0.035, w1 = hw * at(cab.h - 0.06) - 0.035;
    const screen: V2[] = [[-w0, 0], [w0, 0], [w1, ws.len], [-w1, ws.len]];
    framed(`car screen ${shape}`, s, g, paint, screen, [inset(screen, 0.028)], ws.map, 0.03, 0.024, 0.06);
    const [, my, mz] = ws.map(0, ws.len * 0.86, -0.07);
    s.box('black', 0.2, 0.055, 0.025, [0, my, mz], [-14, 0, 0]);
    // Boot opening, under the tailgate.
    s.box(INSIDE, W - 0.42, 0.36, 0.05, [0, 0.8, -2.09]);
    if (Math.random() < VEHICLE_LOOK.roofRackChance) roofRack(s, cab.h + 0.04, (cab.rt + cab.ft) / 2, hw * at(cab.h) - 0.08);
  });

  // Tailgate: rear window and panel, hinged at the roof's rear edge.
  const hatch = new THREE.Group();
  const hy = cab.h, hz = cab.rt;
  hatch.position.set(0, hy, cz + hz);
  const h = new Model(), hg = new Model();
  h.group([0, -hy, -hz], [0, 0, 0], () => hg.group([0, -hy, -hz], [0, 0, 0], () => {
    const e0 = hw - 0.06, e1 = hw * at(cab.h) - 0.07, o = 0.035;
    const top: V2 = [cab.h - 0.03, cab.rt - o], low: V2 = [belt - 0.03, cab.rb - o - 0.03];
    const mix = (t: number): V2 => [low[0] + (top[0] - low[0]) * t, low[1] + (top[1] - low[1]) * t - 0.012];
    const a = mix(0.16), b = mix(0.88);
    const rw = leaning([low[1], low[0]], [top[1], top[0]], -1), door: V2[] = [[-e0, 0], [e0, 0], [e1, rw.len], [-e1, rw.len]];
    framed(`car tailgate ${shape}`, h, hg, paint, door, [[[-e0 + 0.1, 0.07], [e0 - 0.1, 0.07], [e1 - 0.08, rw.len - 0.07], [-e1 + 0.08, rw.len - 0.07]]], rw.map, 0.045);
    h.add(softBox(W - 0.36, 0.36, 0.06, 0.025), paint, [0, 0.77, -2.125]);
    h.box('chrome', 0.3, 0.035, 0.03, [0, 0.66, -2.16]);
    h.box('tail', 0.3, 0.025, 0.03, [0, b[0] + 0.05, b[1] + 0.01]);
    h.bar('black', [0, a[0], a[1] - 0.02], [0.26, a[0] + 0.1, (a[1] * 0.75 + b[1] * 0.25) - 0.02], 0.009, 4);
  }));
  hatch.add(h.mesh(), glassMesh(hg));
  return { hatch, wheelsZ: wz.map((z) => z + cz) };
}

/** Roof rack carrying a client's odds and ends, strapped down. */
function roofRack(s: Sculpt, y: number, z: number, hw: number): void {
  s.sides((e) => { s.bar('iron', [e * hw, y + 0.06, z - 0.6], [e * hw, y + 0.06, z + 0.6], 0.016, 6); for (const dz of [-0.5, 0.5]) s.box('iron', 0.04, 0.08, 0.05, [e * hw, y + 0.02, z + dz]); });
  for (const dz of [-0.5, 0, 0.5]) s.box('steelLight', hw * 2, 0.025, 0.05, [0, y + 0.07, z + dz]);
  if (Math.random() < 0.5) {
    s.rod(tint('cream', 0xc2473a), 0.12, 1.5, [-0.28, y + 0.2, z], [90, 0, 0], 12);
    s.rod('cream', 0.05, 1.51, [-0.28, y + 0.2, z], [90, 0, 0], 8);
    s.box('cardboard', 0.5, 0.32, 0.55, [0.24, y + 0.24, z - 0.15], [0, 6, 0]);
    s.box('tape', 0.06, 0.324, 0.555, [0.24, y + 0.241, z - 0.15], [0, 6, 0]);
  } else {
    s.add(softBox(1.1, 0.17, 1.5, 0.05, [2, 1, 3]), 'cream', [0, y + 0.17, z], [0, 3, 0]);
    s.box('woodDark', 0.4, 0.26, 0.4, [0.1, y + 0.38, z + 0.2], [0, 24, 0]);
  }
  for (const dz of [-0.32, 0.36]) s.add(tube([[-hw, y + 0.08, z + dz], [-hw + 0.12, y + 0.36, z + dz], [hw - 0.12, y + 0.42, z + dz], [hw, y + 0.08, z + dz]], 0.012, 4), 'amber');
}

// ---------- van ----------

function emblem(kind: (typeof VEHICLE_LOOK.vanLiveries)[number]['emblem']): V2[] {
  if (kind === 'house') return [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.04], [0.28, 0.04], [0, 0.28], [-0.28, 0.04], [-0.2, 0.04]];
  if (kind === 'bolt') return [[-0.02, 0.3], [-0.18, -0.03], [-0.03, -0.03], [-0.08, -0.3], [0.18, 0.07], [0.03, 0.07], [0.1, 0.3]];
  return Array.from({ length: 16 }, (_, i): V2 => { const t = i / 15, a = t * Math.PI, w = 0.14 * Math.sin(a); return i < 8 ? [-0.24 + t * 0.96, -0.05 + w + t * 0.2] : [0.72 - t * 0.96, 0.15 - w - (t - 0.5) * 0.4]; });
}

function van(s: Model, g: Sculpt, L: number, W: number, color: number, crew: Crew): { hatch: THREE.Group; wheelsZ: number[] } {
  const paint = bodyPaint(color), dk = shade(paint, 0.72);
  const wz = [L / 2 - 1.0, -L / 2 + 1.0], zf = L / 2, zr = -L / 2, k = 0.05;
  const high = Math.random() < 0.5 ? 0.14 : 0;
  const top = 2.4 + high;
  const zb = 0.93, belt = 1.42, half = (y: number) => (W / 2) * (1 - Math.max(0, y - 1.2) * k);
  s.add(cached(`van body ${high}`, () => openTop(taper(slice(withArches(zr, zf, 0.4, wz, 0.48, [
    [zr, 2.25 + high], [zr + 0.12, top], [zb, top], [zb, belt], [zf - 0.94, belt], [zf - 0.86, belt], [zf - 0.2, 1.2], [zf, 1.0], [zf + 0.02, 0.55],
  ]), W, 0.1), 1.2, k), (z, y) => y > belt - 0.02 && y < belt + 0.02 && z > zb - 0.01 && z < zf - 0.94)), paint);
  // Cab: its roof, the bulkhead of the load bay, seats and people.
  s.add(cached(`van nose ${high}`, () => taper(slice([[zb - 0.2, 2.14], [zf - 1.31, 2.14], [zf - 1.4, 2.28 + high * 0.6], [zf - 1.75, top], [zb - 0.2, top]], W, 0.1), 1.2, k)), paint);
  s.box(tint('black', VEHICLE_LOOK.cabin.trim, { rough: 0.9, glow: VEHICLE_LOOK.cabin.glow }), W - 0.2, 1.3, 0.03, [0, 1.6, zb + 0.012]);
  hollow(s, [[zb, belt], [zb + 0.01, 0.92], [zf - 0.95, 0.92], [zf - 0.94, belt]], W / 2 - 0.105);
  furnish(s, {
    seat: [0.5, 1.02, zb + 0.25], wheel: { y: 1.49, z: zf - 1.1, r: 0.2, tiltDeg: 36 }, crew: 'van', size: 1.06,
    dash: { hw: W / 2 - 0.12, profile: [[zf - 1.06, 1.1], [zf - 0.9, 1.1], [zf - 0.9, belt + 0.02], [zf - 0.98, belt + 0.03], [zf - 1.07, 1.36]], hood: [belt + 0.05, zf - 0.97] },
  }, crew);
  // Windscreen.
  const p0: V2 = [zf - 0.85, belt - 0.01], p1: V2 = [zf - 1.32, 2.17];
  const ws = leaning(p0, p1, 1), w0 = half(p0[1]) - 0.05, w1 = half(p1[1]) - 0.05;
  const screen: V2[] = [[-w0, 0], [w0, 0], [w1, ws.len], [-w1, ws.len]];
  framed('van screen', s, g, paint, screen, [inset(screen, 0.035)], ws.map, 0.035, 0.032, 0.08);
  s.sides((e) => {
    const x = W / 2 - 0.004;
    const zAt = (y: number) => p0[0] + ((p1[0] - p0[0]) * (y - p0[1])) / (p1[1] - p0[1]);
    const door: V2[] = [[0.86, 1.36], [zAt(1.36) - 0.04, 1.36], [zAt(2.26) - 0.04, 2.26], [0.86, 2.26]];
    framed(`van door ${e}`, s, g, paint, door, [[[1.0, 1.46], [zAt(1.46) - 0.13, 1.46], [zAt(2.13) - 0.12, 2.13], [1.0, 2.13]]], (z, y, d) => [e * (half(y) + 0.008 + d), y, z], 0.05, 0.016, 0.07);
    s.bar(paint, [e * (half(belt) - 0.05), belt - 0.03, p0[0] - 0.045], [e * (half(2.15) - 0.05), 2.15, p1[0] - 0.045], 0.05, 9);
    s.box(dk, 0.014, 1.5, 0.02, [e * x, 1.24, 0.855]);
    s.box(dk, 0.014, 1.75, 0.02, [e * x, 1.3, -0.55]);
    s.box(TRIM, 0.03, 0.05, 2.2, [e * (x + 0.004), 1.62, -0.35]);
    for (const z of [0.72, 1.05]) s.box('chrome', 0.03, 0.035, 0.18, [e * (x + 0.012), 1.26, z]);
    s.box(TRIM, 0.05, 0.12, L - 3.0, [e * (W / 2 - 0.015), 0.48, 0]);
    s.box(TRIM, 0.03, 0.09, L - 3.0, [e * (W / 2), 0.86, 0]);
    s.bar('black', [e * (W / 2 - 0.05), 1.5, zf - 1.05], [e * (W / 2 + 0.14), 1.55, zf - 1.05], 0.018, 5);
    s.add(softBox(0.14, 0.36, 0.13, 0.04), 'black', [e * (W / 2 + 0.17), 1.62, zf - 1.05]);
    s.box('chrome', 0.1, 0.3, 0.012, [e * (W / 2 + 0.17), 1.62, zf - 1.12]);
    for (const z of wz) s.add(archLip(0.475, 0.03), TRIM, [e * (W / 2 - 0.015), 0.38, z]);
    // Headlights: a dark housing with the big lamp, the small one and the indicator.
    s.add(softBox(0.54, 0.28, 0.2, 0.09), INSIDE, [e * (W / 2 - 0.31), 0.97, zf - 0.06], [-6, e * 6, 0]);
    headlight(s, g, [e * (W / 2 - 0.23), 0.975, zf + 0.055], 0.105);
    headlight(s, g, [e * (W / 2 - 0.455), 0.965, zf + 0.06], 0.065);
    s.box('amber', 0.05, 0.17, 0.12, [e * (W / 2 - 0.055), 0.97, zf - 0.07], [0, e * 12, 0], 0.02);
    s.box('tail', 0.11, 0.42, 0.05, [e * (W / 2 - 0.1), 1.15, zr - 0.015]);
    s.box('amber', 0.11, 0.12, 0.05, [e * (W / 2 - 0.1), 0.85, zr - 0.015]);
    s.bar('black', ws.map(e * 0.3 + 0.1, 0.01, 0.025), ws.map(e * 0.3 - 0.36, 0.13, 0.015), 0.011, 4);
  });
  // Livery: a stripe and an emblem on the flanks.
  const liv = pick(VEHICLE_LOOK.vanLiveries);
  if (liv.emblem !== 'none') {
    const ink = tint('white', liv.color), field = tint('white', 0xf7f4ea);
    s.sides((e) => {
      s.box(ink, 0.012, 0.16, 2.6, [e * (W / 2 + 0.003), 1.05, -0.75]);
      s.rod(field, 0.38, 0.02, [e * (W / 2 - 0.018), 1.95, -1.55], [0, 0, 90 + e * 2.6], 22);
      s.add(extrude(emblem(liv.emblem), 0.02, 0.003), ink, [e * (W / 2 - 0.004), 1.94, -1.55], [0, 90, 0]);
    });
  }
  // Front: grille, bumper; roof vent and ladder rack.
  s.box(INSIDE, W * 0.5, 0.26, 0.04, [0, 0.9, zf + 0.012]);
  for (let i = 0; i < 3; i++) s.box('chrome', W * 0.48, 0.025, 0.04, [0, 0.83 + i * 0.075, zf + 0.025]);
  s.add(softBox(W + 0.05, 0.26, 0.26, 0.08), TRIM, [0, 0.52, zf - 0.02]);
  s.add(softBox(W + 0.05, 0.2, 0.24, 0.07), TRIM, [0, 0.5, zr + 0.02]);
  numberPlate(s, 0.55, zf + 0.115, 1);
  numberPlate(s, 0.5, zr - 0.105, -1);
  if (Math.random() < 0.6) {
    for (const z of [-1.9, -0.7, 0.4]) { s.box('iron', W - 0.3, 0.04, 0.06, [0, top + 0.1, z]); s.sides((e) => s.box('iron', 0.05, 0.12, 0.06, [e * (W / 2 - 0.2), top + 0.05, z])); }
    s.sides((e) => s.box('aluBright', 0.05, 0.07, 2.9, [0.35 + e * 0.2, top + 0.16, -0.75]));
    for (let i = 0; i < 9; i++) s.box('alu', 0.4, 0.035, 0.04, [0.35, top + 0.16, -2.0 + i * 0.31]);
    s.rod(tint('white', 0xd98a5a), 0.07, 2.4, [-0.5, top + 0.19, -0.7], [90, 0, 0], 10);
  } else {
    s.add(lathe([[0.2, 0], [0.18, 0.09], [0, 0.1]], 14), TRIM, [0, top, -1.1]);
  }
  // Cargo bay (dark opening), and the rear doors lifting as one hatch.
  s.box(INSIDE, W - 0.34, 1.58, 0.03, [0, 1.44, zr - 0.005]);
  const hatch = new THREE.Group();
  hatch.position.set(0, 2.32, zr - 0.05);
  const h = new Model(), hg = new Model();
  const doors: V2[] = [[-W / 2 + 0.12, -1.74], [W / 2 - 0.12, -1.74], [W / 2 - 0.12, -0.02], [-W / 2 + 0.12, -0.02]];
  const port = (x: number): V2[] => [[x - 0.28, -0.62], [x + 0.28, -0.62], [x + 0.28, -0.18], [x - 0.28, -0.18]];
  framed('van rear', h, hg, paint, doors, [port(-0.44), port(0.44)], (u, v, d) => [u, v, -0.05 - d], 0.06, 0.018, 0.06);
  h.box(dk, 0.02, 1.7, 0.02, [0, -0.88, -0.055]);
  h.sides((e) => {
    for (const y of [-0.2, -0.85, -1.5]) h.box(TRIM, 0.09, 0.06, 0.05, [e * (W / 2 - 0.15), y, -0.05]);
  });
  h.box('chrome', 0.05, 0.22, 0.035, [0.08, -1.0, -0.075]);
  h.box(PLATE, 0.44, 0.1, 0.012, [-0.42, -1.05, -0.058]);
  hatch.add(h.mesh(), glassMesh(hg));
  return { hatch, wheelsZ: wz };
}

// ---------- trucks ----------

/** Truck chassis and cab (front at +L/2). Returns the cab's rear z. */
function truckFront(s: Model, g: Sculpt, L: number, W: number, cab: number, stripe: number, wheelsZ: number[], crew: Crew): number {
  const zf = L / 2, zr = zf - 2.0;
  const paint = truckPaint(cab), dk = shade(paint, 0.7), band = tint('white', stripe);
  // Chassis rails and cross members.
  s.sides((e) => s.box(TRIM, 0.18, 0.28, L - 0.3, [e * 0.45, 0.75, -0.05]));
  for (const z of [-L / 2 + 0.5, 0, L / 2 - 2.6]) s.box(TRIM, 1.0, 0.12, 0.14, [0, 0.72, z]);
  for (const z of wheelsZ) s.rod('iron', 0.09, W - 0.8, [0, 0.5, z], [0, 0, 90], 8);
  // Cab.
  const belt = 1.74, half = (y: number) => (W / 2) * (1 - Math.max(0, y - 1.7) * 0.07), zw = zr + 0.32;
  s.add(cached(`cab body ${L}`, () => openTop(taper(slice(withArches(zr, zf, 0.72, [wheelsZ[0]], 0.62, [
    [zr, 2.8], [zr + 0.12, 2.98], [zw, 2.98], [zw, belt], [zf - 0.14, belt], [zf - 0.02, belt], [zf + 0.03, 1.5], [zf + 0.03, 0.8],
  ]), W, 0.11), 1.7, 0.07), (z, y) => Math.abs(y - belt) < 0.02 && z > zw && z < zf - 0.14)), paint);
  s.add(cached(`cab roof ${L}`, () => taper(slice([[zr + 0.06, 2.7], [zf - 0.1, 2.7], [zf - 0.16, 2.84], [zf - 0.42, 2.98], [zr + 0.12, 2.98]], W, 0.11), 1.7, 0.07)), paint);
  s.box(tint('black', VEHICLE_LOOK.cabin.trim, { rough: 0.9, glow: VEHICLE_LOOK.cabin.glow }), W - 0.24, 1.35, 0.03, [0, 2.05, zw + 0.012]);
  hollow(s, [[zw, belt], [zw + 0.01, 1.35], [zf - 0.15, 1.35], [zf - 0.14, belt]], W / 2 - 0.115);
  furnish(s, {
    seat: [0.6, 1.56, zf - 1.05], wheel: { y: 1.98, z: zf - 0.56, r: 0.22, tiltDeg: 42 }, crew: 'truck', size: 1.1,
    dash: { hw: W / 2 - 0.13, profile: [[zf - 0.36, 1.45], [zf - 0.12, 1.45], [zf - 0.12, belt + 0.02], [zf - 0.3, belt + 0.05], [zf - 0.4, belt - 0.06]], hood: [belt + 0.08, zf - 0.3] },
  }, crew);
  const P0: V2 = [zf - 0.015, belt], P1: V2 = [zf - 0.135, 2.76];
  const ws = leaning(P0, P1, 1), w0 = half(P0[1]) - 0.06, w1 = half(P1[1]) - 0.06;
  const screen: V2[] = [[-w0, 0], [w0, 0], [w1, ws.len], [-w1, ws.len]];
  framed(`cab screen ${L}`, s, g, paint, screen, [inset(screen, 0.05)], ws.map, 0.035, 0.035, 0.09);
  s.add(cached('visor plate', () => softBox(0.36, 0.09, 0.012, 0.005)), tint('white', 0xf2c230), ws.map(-0.62, 0.12, -0.05), [-7, 0, 0]);
  s.sides((e) => {
    const x = W / 2;
    // Door: window, seams, handle, stripe; steps, mirror, lights.
    const door: V2[] = [[zr + 0.2, 1.66], [zf - 0.07, 1.66], [zf - 0.19, 2.84], [zr + 0.2, 2.84]];
    framed(`cab door ${L} ${e}`, s, g, paint, door, [[[zr + 0.62, 1.8], [zf - 0.2, 1.8], [zf - 0.3, 2.68], [zr + 0.62, 2.68]], [[zr + 0.36, 1.95], [zr + 0.5, 1.95], [zr + 0.5, 2.62], [zr + 0.36, 2.62]]],
      (z, y, d) => [e * (half(y) + 0.006 + d), y, z], 0.05, 0.018, 0.07);
    s.bar(paint, [e * (half(belt) - 0.06), belt - 0.03, P0[0] - 0.055], [e * (half(2.78) - 0.06), 2.78, P1[0] - 0.055], 0.062, 9);
    for (const z of [zr + 0.52, zf - 0.2]) s.box(dk, 0.014, 0.55, 0.02, [e * (x - 0.002), 1.5, z]);
    s.box(band, 0.014, 0.12, 1.86, [e * (x + 0.002), 1.42, zf - 1.0]);
    s.box(band, 0.014, 0.04, 1.86, [e * (x + 0.002), 1.3, zf - 1.0]);
    s.box('chrome', 0.035, 0.05, 0.2, [e * (x + 0.012), 1.66, zr + 0.72]);
    s.box('chrome', 0.03, 0.6, 0.03, [e * (x + 0.03), 1.9, zr + 0.52]);
    s.box('iron', 0.2, 0.05, 0.42, [e * (x - 0.12), 0.42, zr + 0.24]);
    s.box('iron', 0.2, 0.05, 0.42, [e * (x - 0.12), 0.72, zr + 0.24]);
    s.add(tube([[e * (x - 0.1), 2.72, zf - 0.3], [e * (x + 0.26), 2.7, zf - 0.12], [e * (x + 0.28), 1.9, zf - 0.12], [e * (x - 0.05), 1.82, zf - 0.2]], 0.018, 5), 'black');
    s.add(softBox(0.24, 0.52, 0.12, 0.045), 'black', [e * (x + 0.28), 2.34, zf - 0.12]);
    s.box('chrome', 0.18, 0.44, 0.012, [e * (x + 0.28), 2.34, zf - 0.185]);
    s.add(archLip(0.62, 0.035), TRIM, [e * (x - 0.02), 0.7, wheelsZ[0]]);
    s.add(softBox(0.52, 0.28, 0.14, 0.07), INSIDE, [e * (x - 0.36), 1.03, zf + 0.02]);
    headlight(s, g, [e * (x - 0.27), 1.03, zf + 0.115], 0.1);
    headlight(s, g, [e * (x - 0.49), 1.03, zf + 0.115], 0.078);
    s.box('amber', 0.1, 0.2, 0.12, [e * (x - 0.07), 1.03, zf + 0.0]);
    // Beacons on the roof, horns.
    s.add(lathe([[0.1, 0], [0.095, 0.1], [0.06, 0.15], [0, 0.16]], 12), 'amber', [e * 0.72, 3.0, zr + 0.55]);
    s.rod('black', 0.115, 0.03, [e * 0.72, 2.99, zr + 0.55], [0, 0, 0], 12);
    s.add(lathe([[0.02, -0.25], [0.025, 0.1], [0.06, 0.2]], 10), 'chrome', [e * 0.2, 3.05, zf - 0.8], [90, 0, 0]);
    // Mudguards and flaps of the rear axles, tail lights, reflectors.
    const zc = (wheelsZ[1] + wheelsZ[2]) / 2;
    s.add(extrude([[-1.12, 0.0], [-1.02, 0.18], [-0.7, 0.26], [0.7, 0.26], [1.02, 0.18], [1.12, 0.0], [1.08, 0.0], [0.98, 0.14], [0.68, 0.21], [-0.68, 0.21], [-0.98, 0.14], [-1.08, 0]], 0.42, 0.006), TRIM, [e * (x - 0.22), 0.86, zc], [0, -90, 0]);
    s.box('rubber', 0.4, 0.42, 0.02, [e * (x - 0.22), 0.55, zc - 1.12]);
    s.box('tail', 0.34, 0.15, 0.06, [e * (x - 0.28), 0.82, -L / 2 + 0.02]);
    s.box('amber', 0.1, 0.15, 0.062, [e * (x - 0.17), 0.82, -L / 2 + 0.02]);
  });
  // Face: grille with its chrome bars, bumper with fog lights, visor, emblem.
  s.add(softBox(W * 0.56, 0.62, 0.08, 0.035), INSIDE, [0, 1.36, zf + 0.015]);
  for (let i = 0; i < 4; i++) s.box('chrome', W * 0.52, 0.035, 0.05, [0, 1.15 + i * 0.13, zf + 0.05]);
  s.rod(band, 0.13, 0.05, [0, 1.36, zf + 0.06], [90, 0, 0], 16);
  s.rod(paint, 0.085, 0.056, [0, 1.36, zf + 0.06], [90, 0, 0], 6);
  s.add(softBox(W + 0.05, 0.36, 0.34, 0.09), 'iron', [0, 0.66, zf + 0.0]);
  s.box(band, W - 0.7, 0.05, 0.02, [0, 0.78, zf + 0.165]);
  s.sides((e) => s.rod('lamp', 0.055, 0.03, [e * 0.85, 0.64, zf + 0.165], [90, 0, 0], 12));
  numberPlate(s, 0.64, zf + 0.175, 1, 0.6);
  s.add(cached(`cab visor ${L}`, () => slice([[zf - 0.32, 2.86], [zf + 0.1, 2.82], [zf + 0.12, 2.86], [zf - 0.28, 2.97]], W - 0.3, 0.01, 1)), dk);
  for (const u of [0.95, -0.05]) s.bar('black', ws.map(u, 0.03, 0.03), ws.map(u - 0.7, 0.16, 0.012), 0.013, 4);
  // Fuel tank with straps, air tanks, toolbox, exhaust stack with its shield.
  s.add(rod(0.29, 1.05, 18, 0.05), 'chrome', [W / 2 - 0.34, 0.7, zr - 0.62], [90, 0, 0]);
  for (const z of [-0.35, 0.35]) s.add(lathe([[0.296, -0.03], [0.296, 0.03]], 18), 'iron', [W / 2 - 0.34, 0.7, zr - 0.62 + z], [90, 0, 0]);
  for (const y of [0.56, 0.86]) s.add(rod(0.13, 0.9, 12, 0.04), 'iron', [-W / 2 + 0.28, y, zr - 0.6], [90, 0, 0]);
  s.rod('chrome', 0.075, 1.9, [-W / 2 + 0.24, 2.2, zr - 0.13], [0, 0, 0], 10);
  s.add(lathe([[0.1, -0.5], [0.1, 0.5]], 12), 'iron', [-W / 2 + 0.24, 2.1, zr - 0.13]);
  s.rod('chrome', 0.078, 0.2, [-W / 2 + 0.24, 3.18, zr - 0.18], [-28, 0, 0], 10);
  s.box(TRIM, W - 0.2, 0.12, 0.1, [0, 0.52, -L / 2 + 0.05]);
  numberPlate(s, 0.72, -L / 2 - 0.01, -1);
  return zr;
}

function hookLift(s: Sculpt, L: number, zr: number): void {
  const arm = tint('steelDark', 0x4a525c, { wear: 0.25 }), yellow = tint('white', 0xf2b632, { wear: 0.3 });
  s.sides((e) => {
    s.box(arm, 0.14, 0.12, zr + L / 2 - 0.2, [e * 0.42, 0.92, (zr - L / 2) / 2]);
    s.add(rod(0.11, 0.2, 14), 'iron', [e * 0.6, 0.92, -L / 2 + 0.12], [0, 0, 90]);
    // Rams: painted barrel, chrome rod.
    s.bar(yellow, [e * 0.34, 0.95, zr - 1.75], [e * 0.34, 1.4, zr - 0.95], 0.075, 9);
    s.bar('chrome', [e * 0.34, 1.4, zr - 0.95], [e * 0.3, 1.78, zr - 0.45], 0.042, 8);
  });
  // Mast behind the cab, bent over the hook.
  s.add(cached('mast', () => slice([[zr - 0.52, 0.85], [zr - 0.16, 0.85], [zr - 0.16, 2.55], [zr - 0.3, 2.72], [zr - 0.95, 2.72], [zr - 1.0, 2.5], [zr - 0.55, 2.42]], 0.34, 0.02, 1)), arm);
  for (let i = 0; i < 4; i++) s.box(i % 2 ? 'black' : yellow, 0.35, 0.2, 0.02, [0, 1.1 + i * 0.2, zr - 0.525]);
  s.add(tube([[0, 2.5, zr - 0.92], [0, 2.32, zr - 0.95], [0, 2.22, zr - 0.84], [0, 2.28, zr - 0.72]], 0.05, 8, 3), 'steelLight');
  s.add(tube([[0.18, 0.95, zr - 0.3], [0.24, 1.6, zr - 0.2], [0.2, 2.3, zr - 0.2], [0.17, 2.55, zr - 0.5]], 0.02, 5, 3), 'rubber');
}

/** A part that poses itself from the one it is linked to, just before being drawn. */
class Follower extends THREE.Group {
  constructor(private readonly follow: (o: THREE.Object3D) => void) {
    super();
  }

  override updateMatrixWorld(force?: boolean): void {
    this.follow(this);
    super.updateMatrixWorld(force);
  }
}

function tipperBed(W: number, len: number, color: number): THREE.Group {
  const bed = new THREE.Group();
  const s = new Model();
  const steel = tint('white', color, { rough: 0.5, metal: 0.15, wear: 0.45 }), rib = shade(steel, 0.78), inner = tint('steelDark', 0x6e6860, { wear: 0.8 });
  s.box(rib, W, 0.1, len, [0, 0.05, len / 2]);
  s.box(inner, W - 0.2, 0.05, len - 0.16, [0, 0.12, len / 2]);
  s.sides((e) => {
    const x = e * (W / 2 - 0.05);
    s.box(steel, 0.05, 0.92, len, [x + e * 0.025, 0.55, len / 2]);
    s.box(inner, 0.05, 0.9, len - 0.1, [x - e * 0.025, 0.54, len / 2]);
    s.box(rib, 0.17, 0.12, len + 0.04, [x, 1.04, len / 2], [0, 0, 0], 0.03);
    for (let i = 0; i <= 6; i++) s.add(extrude([[-0.06, -0.46], [0.06, -0.46], [0.04, 0.46], [-0.04, 0.46]], 0.09, 0.01), rib, [x + e * 0.07, 0.53, 0.08 + (i * (len - 0.16)) / 6], [0, 90, 0]);
    for (let i = 0; i < 3; i++) s.box(tint('white', i % 2 ? 0xf4f1e6 : 0xd9342b), 0.012, 0.07, 0.3, [e * (W / 2 + 0.115), 0.12, len * (0.25 + i * 0.25)]);
    s.box(TRIM, 0.14, 0.14, len - 0.1, [e * 0.5, -0.05, len / 2]);
    // Tailgate hinges.
    s.rod('steelLight', 0.045, 0.16, [e * (W / 2 - 0.1), 1.06, 0.0], [0, 0, 90], 8);
  });
  // Headboard with its cab guard and window bars.
  s.box(steel, W, 1.28, 0.1, [0, 0.72, len - 0.05]);
  s.add(cached('cab guard', () => slice([[len - 0.06, 1.3], [len + 0.48, 1.42], [len + 0.48, 1.48], [len - 0.06, 1.42]], W - 0.1, 0.012, 1)), rib);
  for (const x of [-0.75, -0.25, 0.25, 0.75]) s.box(rib, 0.08, 1.2, 0.06, [x, 0.7, len + 0.01]);
  bed.add(s.mesh());
  // Tailgate hanging from its top hinges: it swings open as the bed tips.
  const g = new Model(), hinge = 1.06;
  g.group([0, -hinge, 0], [0, 0, 0], () => {
    g.box(steel, W - 0.04, 0.9, 0.08, [0, 0.56, 0.0]);
    for (let i = 0; i < 3; i++) g.box(rib, W - 0.02, 0.08, 0.08, [0, 0.22 + i * 0.32, -0.04]);
    for (const x of [-0.6, 0, 0.6]) g.box(rib, 0.09, 0.86, 0.07, [x, 0.56, -0.04]);
    g.add(tube([[-0.9, 0.95, -0.07], [-0.6, 0.72, -0.09], [-0.3, 0.95, -0.07]], 0.014, 4, 3), 'steelLight');
  });
  const gate = new Follower((o) => { o.rotation.x = -bed.rotation.x * VEHICLE_LOOK.tailgateSwing; });
  gate.position.set(0, hinge, 0.02);
  gate.add(g.mesh());
  bed.add(gate);
  return bed;
}

function trailerParts(tr: Sculpt, bed: Sculpt, tw: number, tl: number, bedFront: number, axleZ: number): void {
  const steel = tint('steel', 0x8d99a6, { wear: 0.35 }), wood = 'wood';
  // Coupling head sitting on the tow ball (the pivot), with its lever; A-frame drawbar; jockey wheel; mudguards.
  tr.add(softBox(0.12, 0.1, 0.26, 0.035), 'steelLight', [0, 0.52, -0.07]);
  tr.bar(tint('white', 0xd9342b), [0, 0.58, -0.02], [0, 0.62, -0.2], 0.014, 5);
  tr.sides((e) => tr.bar(TRIM, [e * 0.03, 0.48, -0.15], [e * (tw / 2 - 0.12), 0.48, bedFront - 0.05], 0.036, 6));
  tr.bar(TRIM, [0, 0.46, -0.15], [0, 0.46, axleZ], 0.034, 6);
  tr.rod('steelLight', 0.028, 0.44, [0.17, 0.46, (bedFront - 0.17) / 2], [0, 0, 0], 8);
  tr.rod('rubber', 0.08, 0.055, [0.17, 0.22, (bedFront - 0.17) / 2], [0, 0, 90], 12);
  tr.rod('iron', 0.035, tw, [0, 0.3, axleZ], [0, 0, 90], 8);
  tr.sides((e) => tr.add(extrude([[-0.44, -0.1], [-0.36, 0.06], [-0.2, 0.13], [0.2, 0.13], [0.36, 0.06], [0.44, -0.1], [0.41, -0.1], [0.34, 0.03], [0.19, 0.1], [-0.19, 0.1], [-0.34, 0.03], [-0.41, -0.1]], 0.27, 0.005), TRIM, [e * (tw / 2 + 0.09), 0.56, axleZ], [0, -90, 0]));
  // Bed: planks floor, ribbed sides, corner posts, lights.
  for (let i = 0; i < 8; i++) bed.box(shade(wood, i % 2 ? 1 : 0.88), tw / 8 - 0.008, 0.05, tl - 0.04, [-tw / 2 + tw / 16 + (i * tw) / 8, 0.045, tl / 2]);
  bed.box(TRIM, tw, 0.05, tl, [0, 0.0, tl / 2]);
  bed.sides((e) => {
    const x = e * (tw / 2 - 0.02);
    bed.box(steel, 0.04, 0.38, tl, [x, 0.25, tl / 2]);
    for (const y of [0.17, 0.32]) bed.box(shade(steel, 1.12), 0.05, 0.05, tl - 0.1, [x, y, tl / 2]);
    bed.box('steelLight', 0.075, 0.05, tl + 0.05, [x, 0.45, tl / 2]);
    for (const z of [0.03, tl / 2, tl - 0.03]) bed.box(TRIM, 0.08, 0.44, 0.07, [x + e * 0.01, 0.23, z]);
    bed.box('tail', 0.2, 0.11, 0.05, [e * (tw / 2 - 0.16), 0.08, -0.02]);
    bed.box('amber', 0.07, 0.11, 0.052, [e * (tw / 2 - 0.3), 0.08, -0.02]);
    bed.rod('steelLight', 0.012, 0.12, [e * (tw / 2 - 0.1), 0.4, -0.02], [0, 0, 20], 5);
  });
  for (const z of [0.03, tl - 0.03]) bed.box(steel, tw - 0.08, 0.38, 0.04, [0, 0.25, z]);
  for (const y of [0.17, 0.32]) bed.box(shade(steel, 1.12), tw - 0.12, 0.045, 0.05, [0, y, 0.03]);
  numberPlate(bed, 0.24, -0.005, -1, 0.44);
}

let warm = false;
/** Makes the shapes of every kind of vehicle once, with the first one (while the game loads), not when a client arrives. */
function warmUp(): void {
  warm = true;
  for (let i = 0; i < WARM_ROUNDS; i++) for (const kind of Object.keys(T().kinds) as VehicleKind[]) buildVehicle(kind);
}
/** Enough draws to meet nearly all the variants. */
const WARM_ROUNDS = 4;

/** Builds a vehicle: a body that pitches and rolls on its own, wheels on steering pivots, and its moving parts. `crew`: who is inside. */
export function buildVehicle(kind: VehicleKind, crew: Crew = 'any'): VehicleModel {
  if (!warm) warmUp();
  const k = T().kinds[kind];
  const L = k.length, W = k.width;
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = BODY_Y;
  root.add(body);
  const s = new Model(), g = new Model();
  const wheels: WheelRef[] = [];
  const model: VehicleModel = { root, body, wheels, wheelBase: 1 };
  /** Hangs a moving part on the body, its position given in the vehicle's frame. */
  const hang = (g: THREE.Group): THREE.Group => {
    g.position.y -= BODY_Y;
    body.add(g);
    return g;
  };
  let zs: number[] = [];

  switch (kind) {
    case 'car': {
      const c = car(s, g, 0, pick(T().bodyColors), pick(['hatch', 'wagon', 'mini'] as const), crew);
      model.hatch = hang(c.hatch);
      zs = c.wheelsZ;
      addWheels(root, { r: 0.33, width: 0.25 }, W / 2 - 0.15, zs, wheels);
      break;
    }
    case 'carTrailer': {
      const tl = 2.6, tw = 1.6;
      const cz = L / 2 - 2.1, hitchZ = L / 2 - 4.25;
      const c = car(s, g, cz, pick(T().bodyColors), pick(['hatch', 'wagon'] as const), crew);
      hang(c.hatch);
      zs = c.wheelsZ;
      addWheels(root, { r: 0.33, width: 0.25 }, W / 2 - 0.15, zs, wheels);
      // Tow bar under the bumper, its neck, and the ball the trailer pivots on.
      s.box(TRIM, 0.1, 0.07, 0.36, [0, 0.33, hitchZ + 0.2]);
      s.box(TRIM, 0.045, 0.12, 0.045, [0, 0.39, hitchZ]);
      s.add(ball(0.045, 1), 'chrome', [0, 0.47, hitchZ]);
      // The trailer hangs on the tow ball: its group's origin is the hitch, everything else is relative to it.
      const tr = new THREE.Group();
      tr.position.z = hitchZ;
      root.add(tr);
      const axleZ = -L / 2 + tl / 2 - hitchZ;
      const bed = new THREE.Group();
      bed.position.set(0, 0.55, -L / 2 - hitchZ);
      const ts = new Model(), bs = new Model();
      trailerParts(ts, bs, tw, tl, -L / 2 + tl - hitchZ, axleZ);
      bed.add(bs.mesh());
      tr.add(ts.mesh(), bed);
      const own: WheelRef[] = [];
      addWheels(tr, { r: 0.3, width: 0.2 }, tw / 2 + 0.09, [axleZ], own);
      wheels.push(...own.map((w) => ({ ...w, front: false })));
      model.bed = bed;
      model.trailer = { group: tr, hitchZ, axleDist: -axleZ };
      break;
    }
    case 'van': {
      const v = van(s, g, L, W, pick(T().bodyColors), crew);
      model.hatch = hang(v.hatch);
      zs = v.wheelsZ;
      addWheels(root, { r: 0.38, width: 0.27 }, W / 2 - 0.16, zs, wheels);
      break;
    }
    case 'hookTruck':
    case 'dumpTruck': {
      zs = [L / 2 - 1.1, -L / 2 + 2.4, -L / 2 + 1.3];
      if (kind === 'hookTruck') {
        const f = pick(VEHICLE_LOOK.hookFleets);
        hookLift(s, L, truckFront(s, g, L, W, f.cab, f.stripe, zs, crew));
        const cargo = buildContainerMesh();
        cargo.position.set(0, 0.95, -L / 2 + WORLD.dropPads.container.length / 2 + 0.2);
        model.cargo = hang(cargo);
      } else {
        const f = pick(VEHICLE_LOOK.dumpFleets);
        const zr = truckFront(s, g, L, W, f.cab, f.stripe, zs, crew);
        const bed = tipperBed(W, L - 2.2, f.bed);
        bed.position.set(0, 0.95, -L / 2);
        model.bed = hang(bed);
        // Telescopic ram from the chassis to the bed's sub-frame, 1 m long along +Z before being stretched.
        const foot = new THREE.Vector3(0, 0.62 - BODY_Y, zr - 1.5), reach = zr - 0.7 + L / 2;
        const top = new THREE.Vector3();
        const ram = new Follower((o) => {
          const a = bed.rotation.x;
          top.set(0, bed.position.y - Math.sin(a) * reach, bed.position.z + Math.cos(a) * reach).sub(foot);
          o.rotation.x = -Math.atan2(top.y, top.z);
          o.scale.z = top.length();
        });
        const rs = new Model();
        rs.rod(tint('white', 0xf2b632), 0.1, 0.4, [0, 0, 0.2], [90, 0, 0], 12, 0);
        rs.rod('steelLight', 0.078, 0.4, [0, 0, 0.5], [90, 0, 0], 12, 0);
        rs.rod('chrome', 0.055, 0.4, [0, 0, 0.8], [90, 0, 0], 12, 0);
        ram.position.copy(foot);
        ram.add(rs.mesh());
        body.add(ram);
      }
      addWheels(root, { r: 0.5, width: 0.4, truck: true }, W / 2 - 0.2, zs, wheels);
      break;
    }
  }
  for (const mesh of [s.mesh(), glassMesh(g)]) {
    mesh.position.y = -BODY_Y;
    body.add(mesh);
  }
  if (s.rig) {
    model.driver = s.rig;
    for (const part of [s.rig.head, s.rig.rest, s.rig.wave]) hang(part);
  }
  model.wheelBase = Math.max(1, Math.max(...zs) - Math.min(...zs));
  return model;
}
