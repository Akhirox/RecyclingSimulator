import { fr } from '../i18n/fr';
import { MATERIALS } from '../data/materials';
import { COMPOSITE_COLOR } from '../data/composites';
import type { ItemDef } from '../data/items';
import { RARITIES } from '../data/finds';
import { isFind, rarityOf } from '../systems/finds';
import { canCarry } from '../systems/carry';
import { promptHtml, esc } from './kit';

/** Label under the crosshair: name, mass, material, outlined with the material color (GDD § 9). */
export class Reticle {
  private readonly el: HTMLDivElement;
  private readonly crosshair: HTMLElement;
  private lastKey = '';
  private readonly gauge: HTMLDivElement;
  private readonly gaugeFill: HTMLDivElement;
  private readonly hitmark: HTMLDivElement;

  constructor(root: HTMLElement) {
    this.crosshair = root.querySelector('.crosshair')!;
    this.hitmark = document.createElement('div');
    this.hitmark.className = 'hitmark';
    this.hitmark.innerHTML = '<i></i><i></i><i></i><i></i><b></b>';
    root.appendChild(this.hitmark);
    this.gauge = document.createElement('div');
    this.gauge.className = 'throw-gauge hidden';
    this.gauge.innerHTML = '<div class="fill"></div>';
    this.gaugeFill = this.gauge.querySelector('.fill')!;
    root.appendChild(this.gauge);
    this.el = document.createElement('div');
    this.el.className = 'reticle hidden';
    root.appendChild(this.el);
  }

  /** Flash around the crosshair: the player's item landed in the right container (with the combo), or the wrong one. */
  hit(ok: boolean, combo: number): void {
    const h = this.hitmark;
    h.classList.remove('good', 'bad', 'on');
    void h.offsetWidth;
    h.classList.add(ok ? 'good' : 'bad', 'on');
    h.querySelector('b')!.textContent = ok && combo >= 2 ? `×${combo}` : ok ? '' : '✕';
  }

  /** Throw power gauge, shown while the right button is held. */
  updateGauge(charge: number | null): void {
    this.gauge.classList.toggle('hidden', charge === null);
    if (charge === null) return;
    this.gaugeFill.style.width = `${Math.round(charge * 100)}%`;
    this.gaugeFill.classList.toggle('full', charge >= 1);
  }

  update(aimed: ItemDef | null, held: ItemDef | null, playing: boolean): void {
    const def = held ?? aimed;
    const key = `${playing}|${def?.id ?? ''}|${held ? 'h' : 'a'}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    this.crosshair.classList.toggle('aiming', !!aimed && !held);
    this.crosshair.classList.toggle('holding', !!held);
    if (!def || !playing) {
      this.el.classList.add('hidden');
      return;
    }
    const rarity = isFind(def.id) ? RARITIES[rarityOf(def.id)] : null;
    const color = `#${(rarity?.color ?? (def.composite ? COMPOSITE_COLOR : MATERIALS[def.material].color)).toString(16).padStart(6, '0')}`;
    const kind = isFind(def.id) ? fr.finds.rarity[rarityOf(def.id)] : def.composite ? fr.composite.kind : fr.materials[def.material];
    const heavy = !canCarry(def.massKg);
    const hint = def.find ? (held ? fr.finds.keepHint : fr.finds.grabHint) : heavy && !held ? fr.carry.tooHeavy : def.composite ? fr.composite.hint : held ? fr.carry.heldHint : fr.carry.grabHint;
    this.el.style.borderLeftColor = color;
    this.el.innerHTML =
      `<div class="name">${esc(fr.items[def.id])}</div>` +
      `<div class="meta"><span class="swatch" style="background:${color}"></span>${kind} · ${fr.kg(def.massKg)}</div>` +
      `<div class="hint${heavy && !held ? ' warn' : ''}">${heavy && !held ? esc(hint) : promptHtml(hint)}</div>`;
    this.el.classList.remove('hidden');
  }
}
