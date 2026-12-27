import { fr } from '../i18n/fr';

export interface DebugStats {
  fps: number;
  activeBodies: number;
  totalBodies: number;
  /** Sounds playing right now. */
  voices: number;
  robots: string;
  items: number;
  held: string;
  money: number;
  position: { x: number; y: number; z: number };
  grounded: boolean;
  /** Level, experience, combo. */
  progress: string;
  /** Items being pulled apart, mouse spikes ignored since the start. */
  fixes: string;
  /** Sorting line summary. */
  line: string;
  factory: string;
}

export interface DebugActions {
  addMoney(): void;
  spawnLot?(): void;
  spawnClient?(): void;
  endDay?(): void;
  toggleAo?(): void;
  demoLine?(): void;
  addXp?(): void;
  spawnFind?(): void;
  nextWeather?(): void;
}

/** F3 debug panel. Buttons are only clickable when the pointer is free (press Échap). */
export class DebugPanel {
  private readonly el: HTMLDivElement;
  private readonly stats: HTMLDivElement;
  private visible = false;

  constructor(root: HTMLElement, actions: DebugActions) {
    const d = fr.debug;
    this.el = document.createElement('div');
    this.el.className = 'debug interactive hidden';
    this.el.innerHTML = `<h3>${d.title}</h3><div class="stats"></div>`;
    this.stats = this.el.querySelector('.stats')!;

    const btn = (label: string, fn?: () => void) => {
      const b = document.createElement('button');
      b.textContent = fn ? label : `${label} ${d.notYet}`;
      b.disabled = !fn;
      if (fn) b.addEventListener('click', fn);
      this.el.appendChild(b);
    };
    btn(d.addMoney, actions.addMoney);
    btn(d.spawnLot, actions.spawnLot);
    btn(d.spawnClient, actions.spawnClient);
    btn(d.endDay, actions.endDay);
    btn(d.toggleAo, actions.toggleAo);
    btn(d.demoLine, actions.demoLine);
    btn(d.addXp, actions.addXp);
    btn(d.spawnFind, actions.spawnFind);
    btn(d.nextWeather, actions.nextWeather);
    root.appendChild(this.el);
  }

  toggle(): void {
    this.visible = !this.visible;
    this.el.classList.toggle('hidden', !this.visible);
  }

  get isVisible(): boolean {
    return this.visible;
  }

  update(s: DebugStats): void {
    if (!this.visible) return;
    const d = fr.debug;
    const row = (k: string, v: string) => `<div class="row"><span>${k}</span><span>${v}</span></div>`;
    const p = s.position;
    this.stats.innerHTML =
      row(d.fps, s.fps.toFixed(0)) +
      row(d.activeBodies, `${s.activeBodies}`) +
      row(d.totalBodies, `${s.totalBodies}`) +
      row(d.voices, `${s.voices}`) +
      row(d.robots, s.robots) +
      row(d.items, `${s.items}`) +
      row(d.held, s.held) +
      row(d.money, `${s.money.toLocaleString('fr-FR')} €`) +
      row(d.position, `${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}`) +
      row(d.grounded, s.grounded ? fr.yes : fr.no) +
      row(d.progress, s.progress) +
      row(d.fixes, s.fixes) +
      row(d.line, s.line) +
      row(d.factory, s.factory);
  }
}
