import type { Mood } from '../systems/reception';
import { fr } from '../i18n/fr';
import { esc, ICONS, keycap, promptHtml } from './kit';

/** What the reception card shows. */
export interface CardData {
  name: string;
  /** Vehicle, category, temper. */
  sub: string;
  intercom: boolean;
  lines: { you: boolean; text: string }[];
  facts: { label: string; value: string; odd?: boolean }[];
  /** Saturation (0..1+) of each open dock, or null when it is about the pads. */
  docks: { label: string; ratio: number }[] | null;
  answers: { key: string; label: string; kind: '' | 'good' | 'bad' | 'warn' }[];
}

const face = (mood: Mood) => `<svg class="face" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="${
  mood === 'happy' ? 'M7.5 14a5 5 0 0 0 9 0' : mood === 'calm' ? 'M8 15.5h8' : 'M7.5 17a5 5 0 0 1 9 0M6.5 8.5l3 1.4M17.5 8.5l-3 1.4'}"/><path class="eyes" d="M9 10.5h.01M15 10.5h.01"/></svg>`;

/**
 * The reception's texts on screen (GDD § 4.6): the dialogue card, the notice that a client waits, what a driver says
 * above their vehicle, and their mood. No pointer needed: the game goes on behind.
 */
export class ReceptionView {
  private readonly card: HTMLDivElement;
  private readonly pill: HTMLDivElement;
  private readonly bubble: HTMLDivElement;
  private readonly mood: HTMLDivElement;
  private readonly html = new Map<HTMLElement, string>();
  private lastBar = -1;
  private lastMood: Mood | null = null;

  constructor(root: HTMLElement) {
    this.card = this.div(root, 'gate-card');
    this.pill = this.div(root, 'gate-pill');
    this.bubble = this.div(root, 'gate-bubble');
    this.mood = this.div(root, 'gate-mood');
  }

  private div(root: HTMLElement, cls: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = `${cls} hidden`;
    root.appendChild(el);
    return el;
  }

  private set(el: HTMLElement, html: string | null): void {
    el.classList.toggle('hidden', html === null);
    if (html === null || this.html.get(el) === html) return;
    this.html.set(el, html);
    el.innerHTML = html;
  }

  showCard(d: CardData | null): void {
    if (!d) { this.set(this.card, null); return; }
    const t = fr.reception;
    const before = this.html.get(this.card);
    this.set(this.card, `
      <div class="who">${d.intercom ? `<span class="tel">${ICONS.phone}${t.intercom}</span>` : ''}<b>${esc(d.name)}</b><span class="sub">${esc(d.sub)}</span>
        <span class="wait"><i></i></span></div>
      <div class="talk">${d.lines.map((l) => `<p class="${l.you ? 'you' : ''}">${l.you ? `<em>${t.you} :</em> ` : ''}${esc(l.text)}</p>`).join('')}</div>
      <div class="facts">${d.facts.map((f) => `<span class="${f.odd ? 'odd' : ''}"><small>${esc(f.label)}</small><b>${esc(f.value)}</b></span>`).join('')}${
        (d.docks ?? []).map((k) => `<span><small>${esc(k.label)}</small><u class="${k.ratio > 1 ? 'full' : ''}"><i style="width:${Math.min(100, Math.round(k.ratio * 100))}%"></i></u></span>`).join('')}</div>
      <div class="answers">${d.answers.map((a) => `<span class="${a.kind}">${keycap(a.key)}${esc(a.label)}</span>`).join('')}</div>`);
    if (this.html.get(this.card) !== before) this.lastBar = -1;
  }

  /** Patience left (0..1), in the card and above the vehicle. */
  patience(left: number, mood: Mood): void {
    const k = Math.round(left * 100);
    if (k === this.lastBar && mood === this.lastMood) return;
    this.lastBar = k;
    if (mood !== this.lastMood) {
      this.lastMood = mood;
      this.set(this.mood, `${face(mood)}<span class="wait"><i></i></span>`);
      this.mood.dataset.mood = this.card.dataset.mood = mood;
    }
    for (const el of [this.card, this.mood]) {
      const bar = el.querySelector<HTMLElement>('.wait i');
      if (bar) bar.style.width = `${k}%`;
    }
  }

  showPill(text: string | null, action: string | null, odd: boolean): void {
    this.set(this.pill, text === null ? null : `${odd ? ICONS.alert : ICONS.truck}<b>${esc(text)}</b>${action ? promptHtml(action) : ''}`);
    this.pill.classList.toggle('odd', odd);
  }

  /** What a driver says, above their head at (x, y) px. */
  showBubble(text: string | null, x = 0, y = 0): void {
    this.set(this.bubble, text === null ? null : esc(text));
    if (text !== null) this.bubble.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }

  showMood(on: boolean, x = 0, y = 0): void {
    this.mood.classList.toggle('hidden', !on);
    if (on) this.mood.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }
}
