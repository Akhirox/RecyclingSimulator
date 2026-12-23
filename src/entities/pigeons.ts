import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SCENERY } from '../data/scenery';

interface Pigeon { x: number; z: number; y: number; yaw: number; tx: number; tz: number; wait: number; peck: number; fly: number; from: THREE.Vector3; to: THREE.Vector3 }

/** A few pigeons pecking about: they walk, and fly off to another spot when somebody comes close. */
export class Pigeons {
  readonly objects: THREE.InstancedMesh[];
  private readonly list: Pigeon[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private readonly s = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private spot = 0;

  constructor(root: THREE.Object3D) {
    const P = SCENERY.pigeons, mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
    const wing = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
    this.objects = [new THREE.InstancedMesh(body(), mat, P.count), new THREE.InstancedMesh(wingGeo(), wing, P.count * 2)];
    const c = new THREE.Color(), tones = [0xffffff, 0xd8dce4, 0xf6e6d8, 0xb8bec8];
    for (let i = 0; i < P.count; i++) {
      const [x, z] = this.around(P.spots[0]);
      this.list.push({ x, z, y: 0, yaw: Math.random() * 6, tx: x, tz: z, wait: Math.random() * 4, peck: Math.random() * 6, fly: -1, from: new THREE.Vector3(), to: new THREE.Vector3() });
      c.setHex(tones[i % tones.length]);
      this.objects[0].setColorAt(i, c);
      for (const k of [0, 1]) this.objects[1].setColorAt(i * 2 + k, c);
    }
    for (const o of this.objects) { o.frustumCulled = false; root.add(o); }
    this.objects[0].castShadow = true;
  }

  private around([x, z]: readonly [number, number]): [number, number] {
    const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * SCENERY.pigeons.spread;
    return [x + Math.cos(a) * d, z + Math.sin(a) * d];
  }

  /** `eye`: where the player is. */
  update(dt: number, eye: { x: number; z: number }, rain: boolean): void {
    const P = SCENERY.pigeons;
    for (const o of this.objects) o.visible = !rain;
    if (rain) return;
    if (this.list.some((b) => b.fly < 0 && Math.hypot(b.x - eye.x, b.z - eye.z) < P.scareM)) {
      // The whole flock leaves, for the spot farthest from the player among the next ones.
      const next = P.spots.map((s, i) => ({ i, d: Math.hypot(s[0] - eye.x, s[1] - eye.z) })).filter((s) => s.i !== this.spot).sort((a, b) => b.d - a.d);
      this.spot = next[Math.floor(Math.random() * 2)].i;
      for (const b of this.list) if (b.fly < 0) {
        const [x, z] = this.around(P.spots[this.spot]);
        b.from.set(b.x, b.y, b.z);
        b.to.set(x, 0, z);
        b.fly = 0;
        b.yaw = Math.atan2(x - b.x, z - b.z);
      }
    }
    this.list.forEach((b, i) => {
      let pitch = 0, bob = 0, flap = 0;
      if (b.fly >= 0) {
        const len = b.from.distanceTo(b.to);
        b.fly = Math.min(1, b.fly + (dt * P.flySpeed) / Math.max(4, len));
        const k = b.fly;
        b.x = b.from.x + (b.to.x - b.from.x) * k;
        b.z = b.from.z + (b.to.z - b.from.z) * k;
        b.y = Math.sin(Math.PI * Math.pow(k, 0.8)) * (P.flyHeight + (i % 3) * 0.7);
        pitch = -0.6 * Math.cos(Math.PI * k);
        flap = 1;
        if (k >= 1) { b.fly = -1; b.y = 0; b.tx = b.x; b.tz = b.z; b.wait = Math.random() * 2; }
      } else if (b.wait > 0) {
        b.wait -= dt;
        b.peck += dt;
        // Pecks by bursts.
        const t = b.peck % 3;
        pitch = t < 1.2 ? Math.max(0, Math.sin(t * 10.5)) * 0.75 : 0;
        if (b.wait <= 0) [b.tx, b.tz] = this.around(P.spots[this.spot]);
      } else {
        const dx = b.tx - b.x, dz = b.tz - b.z, d = Math.hypot(dx, dz);
        if (d < 0.05) b.wait = 1 + Math.random() * 5;
        else {
          const want = Math.atan2(dx, dz);
          b.yaw += Math.atan2(Math.sin(want - b.yaw), Math.cos(want - b.yaw)) * Math.min(1, dt * 6);
          b.x += (dx / d) * Math.min(d, dt * 0.35);
          b.z += (dz / d) * Math.min(d, dt * 0.35);
          b.peck += dt;
          bob = Math.abs(Math.sin(b.peck * 9)) * 0.008;
        }
      }
      this.q.setFromEuler(this.e.set(pitch, b.yaw, 0, 'YXZ'));
      this.m.compose(this.p.set(b.x, b.y + bob, b.z), this.q, this.one);
      this.objects[0].setMatrixAt(i, this.m);
      const a = Math.sin((performance.now() / 1000) * 32 + i) * 0.95;
      for (const side of [-1, 1]) {
        // Folded: hidden in the body.
        this.q.setFromEuler(this.e.set(pitch, b.yaw, side * a, 'YXZ'));
        this.m.compose(this.p.set(b.x, b.y + 0.15, b.z), this.q, this.s.set(side * flap || 0.0001, flap || 0.0001, flap || 0.0001));
        this.objects[1].setMatrixAt(i * 2 + (side > 0 ? 1 : 0), this.m);
      }
    });
    for (const o of this.objects) o.instanceMatrix.needsUpdate = true;
  }
}

const BODY = 0x8d97a6, NECK = 0x3f7a6a, FOOT = 0xd2706a;

function tint(g: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const o = g.index ? g.toNonIndexed() : g, c = new THREE.Color(color), n = o.attributes.position.count;
  o.deleteAttribute('uv');
  o.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
  return o;
}

function body(): THREE.BufferGeometry {
  const at = (g: THREE.BufferGeometry, c: number, x: number, y: number, z: number) => tint(g.translate(x, y, z), c);
  return mergeGeometries([
    at(new THREE.SphereGeometry(0.075, 10, 8).scale(1, 0.95, 1.7).rotateX(-0.2), BODY, 0, 0.13, 0),
    at(new THREE.SphereGeometry(0.047, 8, 7).scale(1, 1.6, 1).rotateX(0.35), NECK, 0, 0.2, 0.1),
    at(new THREE.SphereGeometry(0.036, 8, 7), 0x6e7888, 0, 0.268, 0.128),
    at(new THREE.ConeGeometry(0.012, 0.04, 5).rotateX(Math.PI / 2), 0x34383e, 0, 0.262, 0.178),
    at(new THREE.BoxGeometry(0.075, 0.014, 0.12).rotateX(0.15), 0x4a525e, 0, 0.115, -0.165),
    ...[-1, 1].flatMap((s) => [
      at(new THREE.SphereGeometry(0.05, 8, 6).scale(0.35, 0.85, 2).rotateX(-0.15), 0x9fa8b6, s * 0.066, 0.14, -0.03),
      at(new THREE.BoxGeometry(0.012, 0.04, 0.09).rotateX(-0.15), 0x4a525e, s * 0.083, 0.13, -0.05),
      at(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 5), FOOT, s * 0.028, 0.035, 0.01),
      at(new THREE.BoxGeometry(0.03, 0.006, 0.045), FOOT, s * 0.028, 0.004, 0.02),
      at(new THREE.SphereGeometry(0.007, 5, 4), 0xf08a2b, s * 0.031, 0.276, 0.138),
    ]),
  ])!;
}

/** One wing, spread towards +X. */
function wingGeo(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0.03, 0, 0.08, 0.2, 0.01, 0.07, 0.03, 0, -0.08, 0.2, 0.01, 0.07, 0.2, 0.01, -0.07, 0.03, 0, -0.08, 0.2, 0.01, 0.07, 0.36, 0, -0.03, 0.2, 0.01, -0.07], 3));
  g.computeVertexNormals();
  return tint(g, 0xaab2be);
}
