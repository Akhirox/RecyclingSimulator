import * as THREE from 'three';
import { WORLD } from '../data/world';
import { tint, type Ink, type Sculpt } from '../render/sculpt';
import * as geo from '../render/geometry';
import type { V2 } from '../render/geometry';
import { memo, Model } from './vehicleCabin';

/** What all the vehicles are made with: paints, body slices, wheel arches, wheels, number plates, linked parts. */

/** A wheel: `pivot` turns around Y to steer, `spin` around X to roll. */
export interface WheelRef {
  pivot: THREE.Group;
  spin: THREE.Group;
  r: number;
  front: boolean;
}

/** Shapes made once per size, shared by all the vehicles. */
export const ball = memo('ball', geo.ball), extrude = memo('extrude', geo.extrude), lathe = memo('lathe', geo.lathe), softBox = memo('softBox', geo.softBox);
export const rod = memo('rod', geo.rod), tube = memo('tube', geo.tube), torus = memo('torus', geo.torus);

export const T = () => WORLD.traffic;
/** Height the body pitches and rolls around (axles). */
export const BODY_Y = 0.55;

export const pick = <E>(list: readonly E[]): E => list[Math.floor(Math.random() * list.length)];
export const bodyPaint = (color: number) => tint('white', color, { rough: 0.24, metal: 0.12, wear: -0.08 });
export const truckPaint = (color: number) => tint('white', color, { rough: 0.32, metal: 0.1, wear: 0.12 });
export const INSIDE = tint('black', 0x17191d, { rough: 0.9 });
export const TRIM = tint('iron', 0x34373d, { rough: 0.75, metal: 0.05 });
export const PLATE = tint('white', 0xf6f4e8);

/** Side profile ([z, y] points) extruded across `width`, centered on x = 0, rounded edges. */
export const slice = (pts: V2[] | THREE.Shape, width: number, bevel = 0.07, steps = 2) => geo.extrude(pts, width, bevel, steps, 9).rotateY(-Math.PI / 2);

/** Narrows a body above the beltline `y0` (tumblehome). */
export const taper = (g: THREE.BufferGeometry, y0: number, k: number) => geo.warp(g, (p) => { if (p.y > y0) p.x *= 1 - (p.y - y0) * k; }, 38);

/** Lower body outline with wheel arches over `wheelsZ`; `top` runs from the rear bottom corner round to the front one. */
export function withArches(z0: number, z1: number, y0: number, wheelsZ: number[], archR: number, top: V2[]): THREE.Shape {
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
export const archLip = memo('arch', (r: number, t: number) => geo.torus(r, t, 12, 4, Math.PI).rotateX(-Math.PI / 2).rotateY(Math.PI / 2));
/** Number plate: white, a blue band, a few dark strokes for its characters. */
export function numberPlate(s: Sculpt, y: number, z: number, f: number, w = 0.5): void {
  s.box(PLATE, w, 0.115, 0.016, [0, y, z]);
  s.box(tint('white', 0x2f55b5), 0.045, 0.115, 0.018, [-f * (w / 2 - 0.022), y, z]);
  for (let i = 0; i < 7; i++) if (i !== 2 && i !== 5) s.box('black', 0.028, 0.055, 0.004, [f * (-w * 0.3 + i * w * 0.115), y, z + f * 0.009]);
}

export interface WheelLook { r: number; width: number; truck?: boolean }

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

export function addWheels(parent: THREE.Object3D, look: WheelLook, xs: number, zs: number[], out: WheelRef[]): void {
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

/** A part that poses itself from the one it is linked to, just before being drawn. */
export class Follower extends THREE.Group {
  constructor(private readonly follow: (o: THREE.Object3D) => void) {
    super();
  }

  override updateMatrixWorld(force?: boolean): void {
    this.follow(this);
    super.updateMatrixWorld(force);
  }
}

