import * as THREE from 'three';
import { TEAM } from '../data/team';
import type { RobotProfile } from '../state/gameState';
import { levelOf, tierOf } from '../systems/team';

/**
 * A robot's pennant (GDD § 8.8), on a mast at its back: its name, its level (a star each) and a color that changes
 * with the level. A better antenna makes a taller mast. Kept apart from the robot's own model (robots.ts).
 */
export class RobotBadge {
  readonly group = new THREE.Group();
  private readonly canvas = document.createElement('canvas');
  private readonly tex: THREE.CanvasTexture;
  private readonly mast: THREE.Mesh;
  private readonly flag: THREE.Mesh;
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
    this.group.position.set(B.x, B.y, B.z);
    this.group.add(this.mast, this.flag);
  }

  /** Redraws when something changed; the pennant swings a little with the speed (m/s). */
  update(p: RobotProfile, speed: number, time: number): void {
    this.flag.rotation.y = Math.sin(time * 5 + p.num) * Math.min(0.22, 0.03 + speed * 0.07);
    const B = TEAM.badge, lv = levelOf(p), h = B.mast + B.mastPerAntenna * tierOf(p, 'antenna');
    const key = `${p.name}|${lv}|${h}`;
    if (key === this.key) return;
    this.key = key;
    this.mast.scale.y = h;
    this.flag.position.y = h - B.height / 2;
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
