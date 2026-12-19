import * as THREE from 'three';
import { CONTAINERS } from '../data/bins';

export type PopupKind = 'good' | 'bad' | 'neutral';

interface Popup {
  el: HTMLDivElement;
  pos: THREE.Vector3;
  age: number;
}

const _v = new THREE.Vector3();

/** Floating "+6 kg cuivre" texts anchored in the world and projected to the screen. */
export class Popups {
  private readonly list: Popup[] = [];

  constructor(private readonly root: HTMLElement) {}

  spawn(pos: { x: number; y: number; z: number }, text: string, kind: PopupKind, big = false): void {
    const el = document.createElement('div');
    el.className = `popup ${kind}${big ? ' big' : ''}`;
    el.textContent = text;
    this.root.appendChild(el);
    // Stack simultaneous popups so they do not overlap.
    const stack = this.list.filter((p) => p.age < 0.4).length;
    this.list.push({ el, pos: new THREE.Vector3(pos.x, pos.y + 0.4 + stack * 0.3, pos.z), age: 0 });
  }

  update(camera: THREE.Camera, dt: number): void {
    const dur = CONTAINERS.popupDurationS;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.age += dt;
      if (p.age >= dur) {
        p.el.remove();
        this.list.splice(i, 1);
        continue;
      }
      const t = p.age / dur;
      _v.copy(p.pos);
      _v.y += t * CONTAINERS.popupRiseM;
      _v.project(camera);
      if (_v.z > 1) { p.el.style.opacity = '0'; continue; }
      const x = (_v.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-_v.y * 0.5 + 0.5) * window.innerHeight;
      p.el.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${1 + 0.25 * Math.max(0, 1 - t * 5)})`;
      p.el.style.opacity = String(t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3);
    }
  }
}
