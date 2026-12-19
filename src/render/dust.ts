import * as THREE from 'three';

/** Dust puffs where heavy things hit the ground (pooled sprites, no texture file). */

const POOL = 48;
const LIFE_S = 0.9;

interface Puff {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  size: number;
}

function puffTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Dust {
  private readonly puffs: Puff[] = [];
  private next = 0;

  /** The sprites, to keep them out of the AO pass. */
  readonly objects: THREE.Object3D[] = [];

  constructor(scene: THREE.Scene) {
    const tex = puffTexture();
    for (let i = 0; i < POOL; i++) {
      const mat = new THREE.SpriteMaterial({ map: tex, color: 0xc4b59c, transparent: true, depthWrite: false, opacity: 0 });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.renderOrder = 2;
      scene.add(sprite);
      this.objects.push(sprite);
      this.puffs.push({ sprite, mat, vx: 0, vy: 0, vz: 0, age: LIFE_S, size: 1 });
    }
  }

  /** A puff at `pos`; `k` (0..1) is the strength of the hit. */
  spawn(pos: { x: number; y: number; z: number }, k: number): void {
    const n = 3 + Math.round(k * 4);
    for (let i = 0; i < n; i++) {
      const p = this.puffs[this.next];
      this.next = (this.next + 1) % POOL;
      const a = Math.random() * Math.PI * 2, s = 0.6 + Math.random() * 1.2 * k;
      p.vx = Math.cos(a) * s;
      p.vz = Math.sin(a) * s;
      p.vy = 0.3 + Math.random() * 0.6;
      p.age = 0;
      p.size = 0.35 + 0.5 * k + Math.random() * 0.2;
      p.sprite.position.set(pos.x + Math.cos(a) * 0.15, Math.max(0.08, pos.y - 0.1), pos.z + Math.sin(a) * 0.15);
      p.sprite.visible = true;
    }
  }

  update(dt: number): void {
    for (const p of this.puffs) {
      if (p.age >= LIFE_S) continue;
      p.age += dt;
      if (p.age >= LIFE_S) {
        p.sprite.visible = false;
        continue;
      }
      const t = p.age / LIFE_S;
      const drag = Math.exp(-3 * dt);
      p.vx *= drag;
      p.vz *= drag;
      p.vy *= drag;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      const sz = p.size * (0.6 + 1.4 * t);
      p.sprite.scale.set(sz, sz, sz);
      p.mat.opacity = 0.55 * (1 - t) * Math.min(1, t * 8);
    }
  }
}
