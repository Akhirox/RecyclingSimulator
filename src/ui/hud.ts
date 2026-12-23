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

/** The volume control of the pause screen. */
export interface SoundControl {
  get(): { volume: number; muted: boolean };
  setVolume(v: number): void;
}

/** Crosshair + pause overlay ("click to resume"). */
export class Hud {
  private readonly overlay: HTMLDivElement;
  private readonly crosshair: HTMLDivElement;
  private readonly free: HTMLDivElement;
  private readonly volumeVal: HTMLSpanElement;
  private readonly slider: HTMLInputElement;

  constructor(root: HTMLElement, onRequestPlay: () => void, private readonly sound: SoundControl) {
    this.crosshair = document.createElement('div');
    this.crosshair.className = 'crosshair hidden';
    root.appendChild(this.crosshair);

    this.free = document.createElement('div');
    this.free.className = 'free-pointer hidden';
    this.free.textContent = fr.freePointer;
    root.appendChild(this.free);

    this.overlay = document.createElement('div');
    this.overlay.className = 'overlay interactive';
    this.overlay.innerHTML = `
      <div class="logo">
        <div class="stripe"></div>
        <div class="paused-title">${fr.paused}</div>
        <div class="sub">${fr.gameTitle}</div>
        <div><span class="resume-hint">${ICONS.play}${fr.clickToPlay}</span></div>
        <label class="volume">${fr.sound.volume}<input type="range" min="0" max="100" step="5"><span class="val"></span></label>
      </div>
      ${controlsCard()}`;
    this.slider = this.overlay.querySelector('.volume input')!;
    this.volumeVal = this.overlay.querySelector('.volume .val')!;
    this.slider.addEventListener('input', () => {
      this.sound.setVolume(Number(this.slider.value) / 100);
      this.refreshVolume();
    });
    // Using the slider must not resume the game.
    this.overlay.querySelector('.volume')!.addEventListener('click', (e) => e.stopPropagation());
    this.overlay.addEventListener('click', onRequestPlay);
    root.appendChild(this.overlay);
    this.refreshVolume();
  }

  refreshVolume(): void {
    const { volume, muted } = this.sound.get();
    this.slider.value = String(Math.round(volume * 100));
    this.volumeVal.textContent = muted ? '—' : `${Math.round(volume * 100)} %`;
  }

  /** `playing`: the pointer drives the robot; `paused`: the game is stopped. Neither: it runs, waiting for the pointer. */
  update(playing: boolean, paused: boolean, screenOpen: boolean): void {
    this.overlay.classList.toggle('hidden', !paused || screenOpen);
    this.crosshair.classList.toggle('hidden', !playing);
    this.free.classList.toggle('hidden', playing || paused || screenOpen);
  }
}
