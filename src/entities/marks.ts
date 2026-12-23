import * as THREE from 'three';
import { COMPOSITE_COLOR } from '../data/composites';
import type { ItemManager } from './items';
import { MATERIALS } from '../data/materials';
import { SCANNER } from '../data/progress';

const MAX = 160;
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Marks floating in the world: the scanner's colored diamonds over the items (seen through the piles), the glint of
 * the rare finds, and the arrow of the guided first steps.
 */
export class Marks {
  private readonly diamonds: THREE.InstancedMesh;
  private readonly glints: THREE.Sprite[] = [];
  private readonly arrow: THREE.Group;
  private scanLeft = 0;
  private cooldown = 0;
  private radius = 0;
  private origin = { x: 0, z: 0 };
  private time = 0;
  /** Kept out of the ambient occlusion pass. */
  readonly objects: THREE.Object3D[] = [];

  constructor(scene: THREE.Scene, private readonly items: ItemManager) {
    const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, toneMapped: false });
    this.diamonds = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.085, 0), mat, MAX);
    this.diamonds.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    this.diamonds.count = 0;
    this.diamonds.frustumCulled = false;
    this.diamonds.renderOrder = 5;
    scene.add(this.diamonds);

    const tex = glintTexture();
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xffe9a8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      s.visible = false;
      s.renderOrder = 4;
      this.glints.push(s);
      scene.add(s);
    }

    this.arrow = new THREE.Group();
    const am = new THREE.MeshBasicMaterial({ color: 0xffc21f, toneMapped: false });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.5, 4).rotateX(Math.PI), am);
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.4, 0.16).translate(0, 0.42, 0), am);
    this.arrow.add(cone, stem);
    this.arrow.scale.setScalar(0.6);
    this.arrow.visible = false;
    scene.add(this.arrow);
    this.objects.push(this.diamonds, this.arrow, ...this.glints);
  }

  /** Starts a scan. Returns false while recharging. */
  scan(from: { x: number; z: number }, radius: number): boolean {
    if (this.cooldown > 0) return false;
    this.origin = { x: from.x, z: from.z };
    this.radius = radius;
    this.scanLeft = SCANNER.showS;
    this.cooldown = SCANNER.cooldownS;
    return true;
  }

  frameUpdate(dt: number, target: { x: number; y: number; z: number } | null): void {
    this.time += dt;
    this.scanLeft = Math.max(0, this.scanLeft - dt);
    this.cooldown = Math.max(0, this.cooldown - dt);
    // The scan spreads from the player in a second.
    const spread = Math.min(1, (SCANNER.showS - this.scanLeft) * 1.6) * this.radius;
    let n = 0, g = 0;
    _q.setFromAxisAngle(UP, this.time * 2.5);
    const fade = Math.min(1, this.scanLeft * 2);
    for (const it of this.items.all()) {
      const p = it.object.position;
      if (it.def.find && g < this.glints.length) {
        // A short twinkle now and then, out of step from one find to the next.
        const phase = (this.time * 0.8 + it.id * 0.37) % 1;
        const k = phase < 0.35 ? Math.sin((phase / 0.35) * Math.PI) : 0;
        const s = this.glints[g++];
        s.visible = k > 0.02;
        s.position.set(p.x, p.y + 0.3, p.z);
        s.scale.setScalar(0.25 + 0.65 * k);
        s.material.rotation = phase * 2;
        s.material.opacity = k;
      }
      if (this.scanLeft <= 0 || n >= MAX) continue;
      const d = Math.hypot(p.x - this.origin.x, p.z - this.origin.z);
      if (d > spread) continue;
      _p.set(p.x, p.y + 0.38 + 0.04 * Math.sin(this.time * 4 + it.id), p.z);
      const size = (it.def.find ? 2 : 1) * fade;
      _m.compose(_p, _q, _s.set(size, size * 1.4, size));
      this.diamonds.setMatrixAt(n, _m);
      this.diamonds.setColorAt(n, _c.setHex(it.def.find ? SCANNER.finds : it.def.composite ? COMPOSITE_COLOR : MARK_COLOR[it.def.material]));
      n++;
    }
    for (; g < this.glints.length; g++) this.glints[g].visible = false;
    this.diamonds.count = n;
    if (n > 0) {
      this.diamonds.instanceMatrix.needsUpdate = true;
      this.diamonds.instanceColor!.needsUpdate = true;
    }
    this.arrow.visible = !!target;
    if (target) {
      this.arrow.position.set(target.x, target.y + 0.5 + 0.16 * Math.sin(this.time * 4), target.z);
      this.arrow.rotation.y = this.time * 1.6;
    }
  }
}

/** Brighter than the materials themselves, to read at a glance. */
const MARK_COLOR = {
  steel: 0x4f9dff, aluminium: 0xffffff, copper: 0xff7a1f, waste: 0xe8437f,
} satisfies Record<keyof typeof MATERIALS, number>;

function glintTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.translate(32, 32);
  for (const [len, w] of [[30, 3], [30, 3], [15, 2.4], [15, 2.4]] as const) {
    const grad = g.createLinearGradient(-len, 0, len, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(-len, 0); g.lineTo(0, -w); g.lineTo(len, 0); g.lineTo(0, w);
    g.fill();
    g.rotate(len === 30 ? Math.PI / 2 : Math.PI / 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
