import * as THREE from 'three';
import { DEBRIS } from '../data/hammer';
import { rng } from './geometry';

interface Bit { p: THREE.Vector3; v: THREE.Vector3; axis: THREE.Vector3; angle: number; spin: number; age: number; life: number; size: number }

const FAR = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color();
const _x = new THREE.Vector3(1, 0, 0), _d = new THREE.Vector3();

/** Chips flying off what the hammer breaks, and sparks off what it doesn't: two pools of instances, no physics body. */
export class Debris {
  private readonly chips: Pool;
  private readonly sparks: Pool;
  readonly objects: THREE.Object3D[];

  constructor(scene: THREE.Object3D) {
    const chip = new THREE.TetrahedronGeometry(1);
    chip.scale(1, 0.45, 0.8);
    this.chips = new Pool(DEBRIS.chips, chip, new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.1, flatShading: true }), false);
    this.sparks = new Pool(DEBRIS.sparks, new THREE.BoxGeometry(1, 0.009, 0.009), new THREE.MeshBasicMaterial({ color: DEBRIS.sparkColor, toneMapped: false }), true);
    this.objects = [this.chips.mesh, this.sparks.mesh];
    scene.add(...this.objects);
  }

  /** `n` chips from `pos`, in colors picked on `from` (the vertex colors of a model). `dir`: the way they mostly go. */
  burst(pos: THREE.Vector3, n: number, from: THREE.BufferGeometry, dir: THREE.Vector3, spread = 0.12): void {
    const col = from.getAttribute('color') as THREE.BufferAttribute | undefined;
    for (let i = 0; i < n; i++) {
      if (col) _c.fromBufferAttribute(col, Math.floor(Math.random() * col.count));
      else _c.setHex(0x9a9a9a);
      const b = this.chips.next(_c);
      b.p.copy(pos).add(_d.randomDirection().multiplyScalar(spread * Math.random()));
      b.v.randomDirection().multiplyScalar(DEBRIS.speed * (0.3 + 0.7 * Math.random())).addScaledVector(dir, DEBRIS.speed * 0.25);
      b.v.y = Math.abs(b.v.y) * 0.9 + 0.8;
      b.axis.randomDirection();
      b.spin = 8 + Math.random() * 16;
      b.size = DEBRIS.sizeM[0] + Math.random() ** 2 * (DEBRIS.sizeM[1] - DEBRIS.sizeM[0]);
      b.life = DEBRIS.lifeS * (0.7 + 0.5 * Math.random());
    }
  }

  /** Sparks from `pos`, away from the surface (`normal`). `scale`: smaller right in front of the eyes. */
  spark(pos: THREE.Vector3, normal: THREE.Vector3, n = DEBRIS.hitSparks, scale = 1): void {
    for (let i = 0; i < n; i++) {
      const b = this.sparks.next(null);
      b.p.copy(pos);
      b.v.randomDirection().add(normal).setLength(DEBRIS.sparkSpeed * scale * (0.35 + 0.65 * Math.random()));
      b.life = DEBRIS.sparkLifeS * (0.5 + Math.random());
      b.size = scale;
    }
  }

  update(dt: number): void {
    this.chips.update(dt);
    this.sparks.update(dt);
  }
}

class Pool {
  readonly mesh: THREE.InstancedMesh;
  private readonly bits: Bit[];
  private at = 0;
  private alive = false;

  constructor(n: number, geo: THREE.BufferGeometry, mat: THREE.Material, private readonly streak: boolean) {
    this.mesh = new THREE.InstancedMesh(geo, mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.visible = false;
    const r = rng(9);
    this.bits = Array.from({ length: n }, () => ({
      p: new THREE.Vector3(), v: new THREE.Vector3(), axis: new THREE.Vector3(r(), r(), r()).normalize(), angle: 0, spin: 0, age: 1, life: 0, size: 0,
    }));
    if (!streak) _c.setHex(0xffffff);
    for (let i = 0; i < n; i++) {
      this.mesh.setMatrixAt(i, FAR);
      if (!streak) this.mesh.setColorAt(i, _c);
    }
  }

  next(color: THREE.Color | null): Bit {
    const b = this.bits[this.at];
    if (color) {
      this.mesh.setColorAt(this.at, color);
      this.mesh.instanceColor!.needsUpdate = true;
    }
    this.at = (this.at + 1) % this.bits.length;
    b.age = 0;
    this.alive = true;
    return b;
  }

  update(dt: number): void {
    if (!this.alive || dt <= 0) return;
    this.alive = false;
    this.bits.forEach((b, i) => {
      if (b.age >= b.life) return;
      b.age += dt;
      if (b.age >= b.life) return this.mesh.setMatrixAt(i, FAR);
      this.alive = true;
      b.v.y -= 9.81 * dt;
      b.p.addScaledVector(b.v, dt);
      if (b.p.y < 0.02 && b.v.y < 0) {
        b.p.y = 0.02;
        b.v.set(b.v.x * 0.5, -b.v.y * 0.35, b.v.z * 0.5);
        b.spin *= 0.4;
      }
      const left = Math.min(1, (1 - b.age / b.life) * 3);
      if (this.streak) {
        _q.setFromUnitVectors(_x, _d.copy(b.v).normalize());
        _s.set(b.v.length() * 0.018, left * b.size, left * b.size);
      } else {
        b.angle += b.spin * dt;
        _q.setFromAxisAngle(b.axis, b.angle);
        _s.setScalar(b.size * left);
      }
      this.mesh.setMatrixAt(i, _m.compose(b.p, _q, _s));
    });
    this.mesh.visible = this.alive;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
