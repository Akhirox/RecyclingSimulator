import * as THREE from 'three';
import { TEAM } from '../data/team';
import type { RobotProfile } from '../state/gameState';
import { levelOf, tierOf } from '../systems/team';

/**
 * A robot's pennant (GDD § 8.8), on a mast at its back: its name, its level (a star each) and a color that changes
 * with the level. A better antenna makes a taller mast, and the
 * basket upgrade shows as a basket behind the turret. Kept apart from the robot's own model (robots.ts).
 */
export class RobotBadge {
  readonly group = new THREE.Group();
  private readonly canvas = document.createElement('canvas');
  private readonly tex: THREE.CanvasTexture;
  private readonly mast: THREE.Mesh;
  private readonly flag: THREE.Mesh;
  private readonly basket = new THREE.Group();
  /** Mast and pennant, hinged at the mast's foot. */
  private readonly hinge = new THREE.Group();
  private key = '';

  constructor() {
    const B = TEAM.badge;
    this.canvas.width = 256;
    this.canvas.height = 112;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mast = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 1, 6).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.6 }));
    this.mast.castShadow = true;
    // Two planes back to back, so the name reads the right way on both sides.
    const mat = new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.8 });
    this.flag = new THREE.Mesh(new THREE.PlaneGeometry(B.width, B.height).translate(-B.width / 2, 0, 0.004), mat);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(B.width, B.height).rotateY(Math.PI).translate(-B.width / 2, 0, -0.004), mat);
    this.flag.add(back);
    this.hinge.add(this.mast, this.flag);
    this.group.add(this.hinge, this.basket);
    this.hinge.position.set(B.x, B.y, B.z);
    // Open basket: a rim and four corner posts.
    const steel = new THREE.MeshStandardMaterial({ color: 0x3d4247, roughness: 0.5, metalness: 0.5 });
    const K = TEAM.basket, w = B.basket.w, d = B.basket.d, bar = 0.025;
    const add = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), steel);
      m.position.set(K.x + x, K.y + y, z);
      m.castShadow = true;
      this.basket.add(m);
    };
    for (const s of [-1, 1]) {
      add(w, bar, bar, 0, B.basket.h, (s * d) / 2);
      add(bar, bar, d, (s * w) / 2, B.basket.h, 0);
      for (const r of [-1, 1]) add(bar, B.basket.h, bar, (s * w) / 2, B.basket.h / 2, (r * d) / 2);
    }
  }

  /** Redraws when something changed; the pennant swings a little with the speed (m/s). `duck` (0..1): folded back. */
  update(p: RobotProfile, speed: number, time: number, duck = 0): void {
    this.hinge.rotation.z = duck * 1.45;
    this.flag.rotation.y = Math.sin(time * 5 + p.num) * Math.min(0.22, 0.03 + speed * 0.07);
    const B = TEAM.badge, lv = levelOf(p), h = B.mast + B.mastPerAntenna * tierOf(p, 'antenna');
    const key = `${p.name}|${lv}|${h}|${tierOf(p, 'basket')}`;
    if (key === this.key) return;
    this.key = key;
    this.mast.scale.y = h;
    this.flag.position.y = h - B.height / 2;
    this.basket.visible = tierOf(p, 'basket') > 0;
    const g = this.canvas.getContext('2d')!, W = this.canvas.width, H = this.canvas.height;
    const color = B.colors[Math.min(B.colors.length - 1, Math.floor((lv - 1) / 2))];
    g.fillStyle = color.back;
    g.fillRect(0, 0, W, H);
    g.fillStyle = color.ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let size = 56;
    do g.font = `800 ${size}px sans-serif`; while (g.measureText(p.name.toUpperCase()).width > W - 20 && --size > 20);
    g.fillText(p.name.toUpperCase(), W / 2, H * 0.36);
    g.font = '800 30px sans-serif';
    g.fillText(lv > 1 ? '★'.repeat(lv - 1) : '·', W / 2, H * 0.8);
    this.tex.needsUpdate = true;
  }

  dispose(): void {
    this.tex.dispose();
    this.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
  }
}
