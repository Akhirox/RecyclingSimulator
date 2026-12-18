import * as THREE from 'three';
import { ScaleDisplay } from './scaleDisplay';
import { officeScreenPose } from './yard';
import { WORLD } from '../data/world';
import type { GameState } from '../state/gameState';
import { formatClock } from '../systems/day';
import { waitingCount } from '../systems/requests';
import { fr } from '../i18n/fr';

const _p = new THREE.Vector3();

/**
 * The office computer: a live mini screen in the world; looking at it and clicking (or E) opens the full interface.
 */
export class OfficePc {
  private readonly display: ScaleDisplay;
  private readonly center: THREE.Vector3;
  private refresh = 0;

  constructor(scene: THREE.Scene) {
    const s = WORLD.office.screen;
    this.display = new ScaleDisplay(s.w, s.h, '#2a7fd4');
    const p = officeScreenPose();
    this.center = new THREE.Vector3(p.x, p.y, p.z);
    this.display.mesh.position.copy(this.center);
    this.display.mesh.rotation.y = Math.PI;
    scene.add(this.display.mesh);
  }

  /** Whether the eye ray hits the screen within reach. */
  isAimed(eye: THREE.Vector3, dir: THREE.Vector3): boolean {
    const o = WORLD.office;
    if (dir.z <= 1e-3 || eye.z > this.center.z) return false;
    const t = (this.center.z - eye.z) / dir.z;
    if (t > o.interactDistance) return false;
    _p.copy(eye).addScaledVector(dir, t);
    return Math.abs(_p.x - this.center.x) <= o.screen.w / 2 + 0.15 && Math.abs(_p.y - this.center.y) <= o.screen.h / 2 + 0.15;
  }

  update(s: GameState, dt: number): void {
    this.refresh -= dt;
    if (this.refresh > 0) return;
    this.refresh = 0.5;
    const waiting = waitingCount(s);
    this.display.draw([
      { text: `${formatClock(s.clockMin)} · ${fr.eur(s.money)}`, size: 34, bold: true },
      waiting > 0
        ? { text: fr.hud.waiting(waiting), size: 38, color: '#f2a33a', bold: true }
        : { text: fr.requests.none, size: 28, color: '#9fb0bf' },
      { text: fr.office.clickToOpen, size: 26, color: '#7fb5e6' },
    ]);
  }
}
