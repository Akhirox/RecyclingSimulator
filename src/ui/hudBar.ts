import { fr } from '../i18n/fr';
import type { GameState } from '../state/gameState';
import { formatClock } from '../systems/day';
import { ENVIRONMENT } from '../data/economy';
import { waitingCount } from '../systems/requests';
import { payoutFactor } from '../systems/dropoffs';
import { levelOf, nextTier } from '../systems/reputation';
import { zoneLimitKg } from '../systems/shop';
import { objectivesHtml } from './progressView';

/** Top HUD: day, clock, money, impact and landfill gauges (GDD § 7, § 12), toasts and the interaction prompt. */
export class HudBar {
  private readonly bar: HTMLDivElement;
  private readonly prompt: HTMLDivElement;
  private readonly toasts: HTMLDivElement;
  private readonly objectives: HTMLDivElement;
  private lastKey = '';
  private lastObjKey = '';

  constructor(root: HTMLElement) {
    this.bar = document.createElement('div');
    this.bar.className = 'hudbar hidden';
    root.appendChild(this.bar);
    this.prompt = document.createElement('div');
    this.prompt.className = 'prompt hidden';
    root.appendChild(this.prompt);
    this.toasts = document.createElement('div');
    this.toasts.className = 'toasts';
    root.appendChild(this.toasts);
    this.objectives = document.createElement('div');
    this.objectives.className = 'hud-objectives hidden';
    root.appendChild(this.objectives);
  }

  setVisible(v: boolean): void {
    this.bar.classList.toggle('hidden', !v);
    this.objectives.classList.toggle('hidden', !v);
  }

  update(s: GameState, zoneKg: number): void {
    const impact = s.impact;
    const fill = s.landfill.usedKg / s.landfill.capacityKg;
    const waiting = waitingCount(s);
    const zone = Math.min(1, zoneKg / zoneLimitKg(s));
    const drops = s.dropoffs.filter((d) => d.status === 'onPad' || (d.status === 'pickup' && d.emptiedAtMin === null)).map((d) => {
      const left = d.deadlineMin - s.clockMin, n = d.padIndex + 1;
      if (left > 0) return `<span class="cell drop ${left < 20 ? 'warn' : ''}">${fr.dropoff.hud(n, Math.ceil(left))}</span>`;
      return `<span class="cell drop neg">${fr.dropoff.hudLate(n, Math.round((1 - payoutFactor(d, s.clockMin)) * 100))}</span>`;
    }).join('');
    this.updateObjectives(s);
    const n = nextTier(s.reputation);
    const key = `${drops}|${s.reputation}|${s.day}|${Math.floor(s.clockMin)}|${Math.round(s.money * 100)}|${impact.toFixed(1)}|${fill.toFixed(3)}|${waiting}|${zone.toFixed(2)}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    const impactColor = impact >= ENVIRONMENT.fineThreshold ? '#ff6b5b' : impact >= ENVIRONMENT.fineThreshold * 0.6 ? '#f2c230' : '#8ef08a';
    this.bar.innerHTML = `
      <span class="cell"><b>${fr.hud.day(s.day)}</b></span>
      <span class="cell clock">${formatClock(s.clockMin)}</span>
      <span class="cell money ${s.money < 0 ? 'neg' : ''}">${fr.eur(s.money)}</span>
      <span class="cell rep" title="${fr.progress.reputation}">${fr.progress.hudRep(levelOf(s.reputation), s.reputation)}<span class="track"><span class="fill" style="width:${Math.round((n ? n.progress : 1) * 100)}%;background:#f2c230"></span></span></span>
      ${waiting > 0 ? `<span class="cell clients">${fr.hud.waiting(waiting)}</span>` : ''}
      ${drops}
      <span class="cell gauge"><label>${zone >= 1 ? `<b class="neg">${fr.hud.zoneFull}</b>` : fr.hud.zone}</label><span class="track"><span class="fill" style="width:${(zone * 100).toFixed(0)}%;background:${zone >= 1 ? '#ff6b5b' : '#f2c230'}"></span></span></span>
      <span class="cell gauge"><label>${fr.hud.impact}</label><span class="track"><span class="fill" style="width:${impact}%;background:${impactColor}"></span><span class="mark" style="left:${ENVIRONMENT.fineThreshold}%"></span></span><span>${impact.toFixed(0)}</span></span>
      <span class="cell gauge"><label>${fr.hud.landfill}</label><span class="track"><span class="fill" style="width:${(fill * 100).toFixed(1)}%;background:#c9a27a"></span></span><span>${Math.round(fill * 100)} %</span></span>`;
  }

  /** Today's objectives, top right. */
  private updateObjectives(s: GameState): void {
    const html = `<div class="title">${fr.progress.objectivesTitle}</div>${objectivesHtml(s, s.objectives, true)}`;
    if (html === this.lastObjKey) return;
    this.lastObjKey = html;
    this.objectives.innerHTML = html;
  }

  setPrompt(text: string | null): void {
    this.prompt.classList.toggle('hidden', !text);
    if (text) this.prompt.textContent = text;
  }

  toast(text: string): void {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = text;
    this.toasts.appendChild(t);
    setTimeout(() => t.classList.add('out'), 3200);
    setTimeout(() => t.remove(), 3800);
  }
}
