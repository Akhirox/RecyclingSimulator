import { fr } from '../i18n/fr';
import { MATERIALS } from '../data/materials';
import { COMPOSITE_COLOR } from '../data/composites';
import type { ItemDef } from '../data/items';
import { RARITIES } from '../data/finds';
import { isFind, rarityOf } from '../systems/finds';
import { canCarry } from '../systems/carry';
import { blowsLeft } from '../systems/hammer';
import type { HammerTier } from '../data/hammer';
import { promptHtml, esc } from './kit';

/** The sledgehammer is out: which one, and the damage taken by the composite aimed at. */
export interface HammerAim { tier: HammerTier; damage: number; hint: boolean }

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

  /** Throw power gauge, shown while the right button is held. With a `zone`: a needle to stop inside it (the melt). */
  updateGauge(charge: number | null, perfect = false, zone: { from: number; to: number } | null = null): void {
    this.gauge.classList.toggle('melt', zone !== null);
    if (zone) {
      const a = `${zone.from * 100}%`, b = `${zone.to * 100}%`;
      this.gauge.style.background = `linear-gradient(90deg, #3d6f9e ${a}, #58d06a ${a}, #58d06a ${b}, #e0523a ${b})`;
    } else this.gauge.style.background = '';
    this.gauge.classList.toggle('perfect', perfect);
    this.gauge.classList.toggle('hidden', charge === null);
    if (charge === null) return;
    this.gaugeFill.style.width = `${Math.round(charge * 100)}%`;
    this.gaugeFill.classList.toggle('full', charge >= 1);
  }

  update(aimed: ItemDef | null, held: ItemDef | null, playing: boolean, hammer: HammerAim | null = null): void {
    const def = held ?? aimed;
    const key = `${playing}|${def?.id ?? ''}|${held ? 'h' : 'a'}|${hammer ? `${hammer.tier}${hammer.damage}${hammer.hint}` : ''}`;
    if (key === this.lastKey) return;
    this.lastKey = key;

    this.crosshair.classList.toggle('aiming', !!aimed && !held);
    this.crosshair.classList.toggle('holding', !!held);
    this.crosshair.classList.toggle('hammer', !!hammer);
    this.crosshair.classList.toggle('strike', !!hammer && !!def?.composite);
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
    // Hammer in hand: how far from breaking.
    if (hammer) {
      const c = def.composite, left = c && blowsLeft(c.toughness, hammer.damage, hammer.tier);
      this.el.innerHTML =
        `<div class="name">${esc(fr.items[def.id])}</div>` +
        `<div class="meta"><span class="swatch" style="background:${color}"></span>${c ? fr.hammer.left(left!) : kind}</div>` +
        (c ? `<div class="crack-bar"><i style="width:${Math.round(100 * Math.max(0, 1 - hammer.damage / c.toughness))}%"></i></div>` : '') +
        (c && hammer.hint ? `<div class="hint">${promptHtml(fr.hammer.hint)}</div>` : '');
      this.el.classList.remove('hidden');
      return;
    }
    this.el.innerHTML =
      `<div class="name">${esc(fr.items[def.id])}</div>` +
      `<div class="meta"><span class="swatch" style="background:${color}"></span>${kind} · ${fr.kg(def.massKg)}</div>` +
      `<div class="hint${heavy && !held ? ' warn' : ''}">${heavy && !held ? esc(hint) : promptHtml(hint)}</div>`;
    this.el.classList.remove('hidden');
  }
}
