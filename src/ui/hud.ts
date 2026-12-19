import { fr } from '../i18n/fr';
import { ICONS, keycap, esc } from './kit';

/** The controls as key caps (title and pause screens). */
export function controlsCard(): string {
  const rows = fr.controls.map(([k, v]) => {
    const caps = k.split(/ \/ | – /).map(keycap).join(k.includes('–') ? '<span class="or">–</span>' : '');
    return `<div class="k">${caps}</div><div>${esc(v)}</div>`;
  }).join('');
  return `<div class="controls-card"><div class="card-head">${ICONS.gear}${fr.ui.controls}</div><div class="rows">${rows}</div></div>`;
}

/** Crosshair + pause overlay ("click to resume"). */
export class Hud {
  private readonly overlay: HTMLDivElement;
  private readonly crosshair: HTMLDivElement;

  constructor(root: HTMLElement, onRequestPlay: () => void) {
    this.crosshair = document.createElement('div');
    this.crosshair.className = 'crosshair hidden';
    root.appendChild(this.crosshair);

    this.overlay = document.createElement('div');
    this.overlay.className = 'overlay interactive';
    this.overlay.innerHTML = `
      <div class="logo">
        <div class="stripe"></div>
        <div class="paused-title">${fr.paused}</div>
        <div class="sub">${fr.gameTitle}</div>
        <div><span class="resume-hint">${ICONS.play}${fr.clickToPlay}</span></div>
      </div>
      ${controlsCard()}`;
    this.overlay.addEventListener('click', onRequestPlay);
    root.appendChild(this.overlay);
  }

  /** The pause overlay shows when the pointer is free and no screen is open. */
  update(playing: boolean, screenOpen: boolean): void {
    this.overlay.classList.toggle('hidden', playing || screenOpen);
    this.crosshair.classList.toggle('hidden', !playing);
  }
}
