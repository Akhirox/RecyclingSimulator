import { fr } from '../i18n/fr';
import type { GameState } from '../state/gameState';
import { formatClock, realSecondsLeft } from '../systems/day';
import { ENVIRONMENT, DAY } from '../data/economy';
import { queuedCount } from '../systems/requests';
import { payoutFactor } from '../systems/dropoffs';
import { zoneLimitKg } from '../systems/shop';
import { goalHtml } from './goalView';

/** Top HUD: day, clock, money, impact and landfill gauges (GDD § 7, § 12), toasts and the interaction prompt. */
export class HudBar {
  private readonly bar: HTMLDivElement;
  private readonly prompt: HTMLDivElement;
  private readonly toasts: HTMLDivElement;
  private readonly objectives: HTMLDivElement;
  private readonly timer: HTMLDivElement;
  private lastTimerKey = '';
  /** Real seconds left at the last update, to announce the warnings once. */
  private lastLeft = Infinity;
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
    this.timer = document.createElement('div');
    this.timer.className = 'hud-timer hidden';
    root.appendChild(this.timer);
  }

  setVisible(v: boolean): void {
    this.bar.classList.toggle('hidden', !v);
    this.objectives.classList.toggle('hidden', !v);
    this.timer.classList.toggle('hidden', !v);
  }

  /** `wasteKg`: waste still on the site (the day's goal). */
  update(s: GameState, zoneKg: number, wasteKg: number): void {
    const impact = s.impact;
    const fill = s.landfill.usedKg / s.landfill.capacityKg;
    const waiting = queuedCount(s);
    const done = s.requests.filter((r) => r.status !== 'scheduled').length;
    const zone = Math.min(1, zoneKg / zoneLimitKg(s));
    const drops = s.dropoffs.filter((d) => d.status === 'onPad' || (d.status === 'pickup' && d.emptiedAtMin === null)).map((d) => {
      const left = d.deadlineMin - s.clockMin, n = d.padIndex + 1;
      if (left > 0) return `<span class="cell drop ${left < 20 ? 'warn' : ''}">${fr.dropoff.hud(n, Math.ceil(left))}</span>`;
      return `<span class="cell drop neg">${fr.dropoff.hudLate(n, Math.round((1 - payoutFactor(d, s.clockMin)) * 100))}</span>`;
    }).join('');
    this.updateGoal(s, wasteKg);
    this.updateTimer(s);
    const key = `${drops}|${done}/${s.requests.length}|${Math.round(wasteKg)}|${s.day}|${Math.floor(s.clockMin)}|${Math.round(s.money * 100)}|${impact.toFixed(1)}|${fill.toFixed(3)}|${waiting}|${zone.toFixed(2)}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    const impactColor = impact >= ENVIRONMENT.fineThreshold ? '#ff6b5b' : impact >= ENVIRONMENT.fineThreshold * 0.6 ? '#f2c230' : '#8ef08a';
    this.bar.innerHTML = `
      <span class="cell"><b>${fr.hud.day(s.day)}</b></span>
      <span class="cell clock">${formatClock(s.clockMin)}</span>
      <span class="cell money ${s.money < 0 ? 'neg' : ''}">${fr.eur(s.money)}</span>
      <span class="cell">${fr.hud.vehicles(done, s.requests.length)}</span>
      <span class="cell ${wasteKg > 0 ? '' : 'pos'}">${fr.hud.waste(fr.kg(Math.round(wasteKg)))}</span>
      ${waiting > 0 ? `<span class="cell clients">${fr.hud.waiting(waiting)}</span>` : ''}
      ${drops}
      <span class="cell gauge"><label>${zone >= 1 ? `<b class="neg">${fr.hud.zoneFull}</b>` : fr.hud.zone}</label><span class="track"><span class="fill" style="width:${(zone * 100).toFixed(0)}%;background:${zone >= 1 ? '#ff6b5b' : '#f2c230'}"></span></span></span>
      <span class="cell gauge"><label>${fr.hud.impact}</label><span class="track"><span class="fill" style="width:${impact}%;background:${impactColor}"></span><span class="mark" style="left:${ENVIRONMENT.fineThreshold}%"></span></span><span>${impact.toFixed(0)}</span></span>
      <span class="cell gauge"><label>${fr.hud.landfill}</label><span class="track"><span class="fill" style="width:${(fill * 100).toFixed(1)}%;background:#c9a27a"></span></span><span>${Math.round(fill * 100)} %</span></span>`;
  }

  /** Closing countdown (real time), under the top bar: orange, then red and blinking near the end. */
  private updateTimer(s: GameState): void {
    const left = realSecondsLeft(s);
    if (s.phase === 'work') {
      for (const t of [DAY.warnS, DAY.urgentS]) {
        if (this.lastLeft > t && left <= t) this.toast(fr.toast.closingSoon(mmss(t)));
      }
    }
    this.lastLeft = left;
    const level = left <= DAY.urgentS ? 'urgent' : left <= DAY.warnS ? 'warn' : '';
    const done = 1 - left / DAY.realDurationS;
    const key = `${Math.ceil(left)}|${level}|${done.toFixed(3)}`;
    if (key === this.lastTimerKey) return;
    this.lastTimerKey = key;
    this.timer.className = `hud-timer ${level} ${this.timer.classList.contains('hidden') ? 'hidden' : ''}`;
    this.timer.innerHTML = `<span class="label">${fr.hud.closing}</span><span class="time">${mmss(Math.ceil(left))}</span>
      <span class="track"><span class="fill" style="width:${(done * 100).toFixed(1)}%"></span></span>`;
  }

  /** The day's goal, top right. */
  private updateGoal(s: GameState, wasteKg: number): void {
    const html = `<div class="title">${fr.goal.title}</div>${goalHtml(s, Math.round(wasteKg))}`;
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

/** Seconds as m:ss. */
function mmss(sec: number): string {
  const m = Math.floor(sec / 60), r = Math.floor(sec % 60);
  return `${m}:${r.toString().padStart(2, '0')}`;
}
