import { fr } from '../i18n/fr';

/** Crosshair + "click to play" / pause overlay. */
export class Hud {
  private readonly overlay: HTMLDivElement;
  private readonly crosshair: HTMLDivElement;

  constructor(root: HTMLElement, onRequestPlay: () => void) {
    this.crosshair = document.createElement('div');
    this.crosshair.className = 'crosshair hidden';
    root.appendChild(this.crosshair);

    this.overlay = document.createElement('div');
    this.overlay.className = 'overlay interactive';
    const rows = fr.controls.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
    this.overlay.innerHTML = `<h1>${fr.gameTitle}</h1><div class="cta">${fr.clickToPlay}</div><table>${rows}</table>`;
    this.overlay.addEventListener('click', onRequestPlay);
    root.appendChild(this.overlay);
  }

  /** The pause overlay shows when the pointer is free and no screen is open. */
  update(playing: boolean, screenOpen: boolean): void {
    this.overlay.classList.toggle('hidden', playing || screenOpen);
    this.crosshair.classList.toggle('hidden', !playing);
  }
}
