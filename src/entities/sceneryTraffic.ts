import * as THREE from 'three';
import { SCENERY } from '../data/scenery';
import { Kit } from '../render/kit';
import { terrainHeight } from './sceneryTerrain';

const DARK = 0x2a3038, GLASS = 0x54707f;

/** The viaduct across the valley north of the site. Its ends go into the hills. */
export function viaduct(kit: Kit): void {
  const v = SCENERY.railway, s = v.span, top = v.height, r = s * 0.4;
  const arch = new THREE.Shape([new THREE.Vector2(-s / 2, 0), new THREE.Vector2(s / 2, 0), new THREE.Vector2(s / 2, top), new THREE.Vector2(-s / 2, top)]);
  const hole = new THREE.Path();
  hole.moveTo(-r, 0.01);
  hole.lineTo(-r, top - r - 1.6);
  hole.absarc(0, top - r - 1.6, r, Math.PI, 0, true);
  hole.lineTo(r, 0.01);
  arch.holes.push(hole);
  const w = v.width;
  for (let x = -v.half; x <= v.half; x += s) {
    const y = terrainHeight(x, v.z);
    if (y > top + 1) continue;
    const g = new THREE.ExtrudeGeometry(arch, { depth: w, bevelEnabled: false, curveSegments: 8 });
    kit.geo('grain', 0xd8c4a4, g.translate(x, 0, v.z - w / 2), undefined, false);
  }
  kit.box('grain', 0xb8a488, 0, top + 0.1, v.z, v.half * 2, 0.4, w + 0.9);
  for (const dz of [-1, 1]) kit.box('grain', 0xcdb898, 0, top + 0.75, v.z + dz * (w / 2 + 0.2), v.half * 2, 0.9, 0.35);
}

/** What goes by in the distance: a train on the viaduct, cars on the far lane of the public road. No colliders, no shadows. */
export class SceneryTraffic {
  private readonly train = new THREE.Group();
  private readonly cars: { o: THREE.Group; wait: number; speed: number }[] = [];
  private trainWait = SCENERY.railway.first;

  get objects(): THREE.Object3D[] {
    return [this.train];
  }

  constructor(root: THREE.Object3D) {
    const kit = new Kit(false), v = SCENERY.railway;
    for (let i = 0; i < v.cars; i++) this.car(kit, i);
    kit.build(this.train, false);
    this.train.position.set(0, v.height + 0.3, v.z);
    this.train.visible = false;
    root.add(this.train);
    for (const [i, c] of SCENERY.passing.vehicles.entries()) {
      const o = new THREE.Group(), k = new Kit(false);
      (c.lorry ? lorry : saloon)(k, c.color);
      k.build(o, false);
      o.visible = false;
      root.add(o);
      this.cars.push({ o, wait: SCENERY.passing.gapS * (i + 0.3), speed: SCENERY.passing.speed });
    }
  }

  private car(kit: Kit, i: number): void {
    const v = SCENERY.railway, L = v.carLength, x = -i * (L + 0.8), nose = i === 0 || i === v.cars - 1;
    kit.box('paint', 0xf2ead8, x, 1.9, 0, L, 2.7, 2.8);
    kit.box('paint', 0x2f8f8a, x, 1.05, 0, L + 0.02, 0.9, 2.84);
    kit.box('paint', 0x8a949a, x, 3.3, 0, L - 0.4, 0.2, 2.4);
    kit.box('paint', DARK, x, 0.35, 0, L - 2, 0.5, 2.2);
    for (const dz of [-1.42, 1.42]) {
      for (let k = 0; k < 7; k++) kit.box('paint', GLASS, x - L / 2 + 2 + k * ((L - 4) / 6), 2.35, dz, 1.5, 0.9, 0.03);
      kit.box('paint', 0xf0a52e, x, 1.55, dz * 1.005, L, 0.12, 0.03);
    }
    if (nose) {
      const e = i === 0 ? 1 : -1;
      kit.box('paint', 0xf0a52e, x + e * (L / 2 + 0.05), 1.2, 0, 0.12, 1.2, 2.7);
      kit.box('paint', DARK, x + e * (L / 2 + 0.05), 2.45, 0, 0.12, 1.0, 2.4);
    }
  }

  /** `busy`: a client's vehicle is on the far lane, before the entrance. */
  update(dt: number, busy: boolean): void {
    const v = SCENERY.railway, p = SCENERY.passing;
    if (!this.train.visible) {
      if ((this.trainWait -= dt) <= 0) {
        this.train.visible = true;
        this.train.position.x = -v.half;
      }
    } else if ((this.train.position.x += v.speed * dt) > v.half + v.cars * (v.carLength + 1)) {
      this.train.visible = false;
      this.trainWait = v.everyS * (0.7 + Math.random() * 0.6);
    }
    for (const c of this.cars) {
      if (!c.o.visible) {
        if ((c.wait -= dt) > 0 || busy) continue;
        c.o.visible = true;
        c.o.position.set(-p.half, 0, p.z);
        continue;
      }
      const x = c.o.position.x;
      c.speed += ((busy && x < p.holdX && x > p.holdX - 40 ? Math.min(p.speed, Math.max(0, p.holdX - x) * 0.6) : p.speed) - c.speed) * Math.min(1, dt * 2.5);
      if ((c.o.position.x += c.speed * dt) > p.half) {
        c.o.visible = false;
        c.wait = p.gapS * (this.cars.length * 0.6 + Math.random() * this.cars.length);
      }
    }
  }
}

function wheels(kit: Kit, xs: number[], r: number, w: number): void {
  for (const x of xs) for (const s of [-1, 1]) {
    kit.cyl('paint', 0x23262a, x, r, s * w, r, r, 0.22, 14, Math.PI / 2);
    kit.cyl('paint', 0xb8c0c4, x, r, s * (w + 0.115), r * 0.55, r * 0.55, 0.01, 10, Math.PI / 2);
  }
}

function saloon(kit: Kit, color: number): void {
  kit.box('paint', color, 0, 0.62, 0, 3.9, 0.55, 1.65);
  kit.prism('paint', GLASS, [[-1.45, 0], [0.95, 0], [0.3, 0.55], [-1.05, 0.55]], -0.1, 0.88, 0, 1.45);
  kit.box('paint', color, -0.48, 1.45, 0, 1.45, 0.06, 1.42);
  for (const x of [-1.98, 1.98]) kit.box('paint', DARK, x, 0.42, 0, 0.1, 0.18, 1.6);
  for (const s of [-1, 1]) {
    kit.box('paint', 0xfff3c8, 1.96, 0.7, s * 0.6, 0.04, 0.16, 0.28);
    kit.box('paint', 0xc8392b, -1.96, 0.7, s * 0.6, 0.04, 0.16, 0.28);
    kit.box('paint', color, -0.42, 1.15, s * 0.72, 0.09, 0.6, 0.05);
  }
  wheels(kit, [-1.2, 1.2], 0.32, 0.76);
}

function lorry(kit: Kit, color: number): void {
  kit.box('paint', 0xf2ead8, -1.1, 2.05, 0, 5, 2.4, 2.2);
  kit.box('paint', color, -1.1, 1.5, 0, 5.02, 0.35, 2.22);
  kit.box('paint', color, 2.4, 1.6, 0, 1.7, 1.9, 2.1);
  kit.box('paint', GLASS, 3.26, 1.95, 0, 0.03, 0.8, 1.8);
  for (const s of [-1, 1]) { kit.box('paint', GLASS, 2.6, 1.95, s * 1.06, 0.9, 0.7, 0.02); kit.box('paint', 0xfff3c8, 3.27, 0.95, s * 0.75, 0.03, 0.18, 0.3); }
  kit.box('paint', DARK, 0, 0.65, 0, 6.6, 0.3, 1.8);
  wheels(kit, [-2.4, 2.3], 0.46, 0.9);
}
