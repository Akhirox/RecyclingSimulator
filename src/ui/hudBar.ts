import { fr } from '../i18n/fr';
import type { GameState } from '../state/gameState';
import { formatClock, realSecondsLeft } from '../systems/day';
import { ENVIRONMENT, DAY } from '../data/economy';
import { MACHINE_ORDER, type MachineKind } from '../data/machines';
import { queuedCount } from '../systems/requests';
import { payoutFactor } from '../systems/dropoffs';
import { zoneLimitKg } from '../systems/shop';
import { stockOf, stockTier, stockTotal } from '../systems/machines';
import { goalHtml } from './goalView';
import { levelBar, todayLines } from './progressViews';
import { canInstallAny, tutorialStep } from '../systems/progress';
import { askedRequest } from '../systems/weighing';
import { TIPS, type TipId } from '../data/tips';
import { starsHtml, weighingHtml } from './helpViews';
import { TUTORIAL } from '../data/progress';
import { ICONS, MACHINE_ICONS, meter, promptHtml, esc } from './kit';

/**
 * In-game HUD (GDD § 7, § 12), laid out like a simulator's: day, clock and closing countdown top left; money and the
 * day's goal top right; alerts top center; site gauges bottom left; the inventory hotbar bottom center; the
 * interaction prompt (key caps) under the crosshair; notifications on the right.
 */
export class HudBar {
  private readonly status: HTMLDivElement;
  private readonly right: HTMLDivElement;
  private readonly alerts: HTMLDivElement;
  private readonly gauges: HTMLDivElement;
  private readonly hotbar: HTMLDivElement;
  private readonly prompt: HTMLDivElement;
  private readonly toasts: HTMLDivElement;
  private readonly level: HTMLDivElement;
  private readonly combo: HTMLDivElement;
  private readonly guide: HTMLDivElement;
  private readonly tip: HTMLDivElement;
  private readonly weigh: HTMLDivElement;
  private readonly badge: HTMLDivElement;
  private gaugeRows = 0;
  private tipLeft = 0;
  private tipWait = 0;
  /** Real seconds left at the last update, to announce the warnings once. */
  private lastLeft = Infinity;
  private readonly keys = new Map<HTMLElement, string>();
  private lastPrompt = '';
  private visible = false;
  private readonly moneyEl: HTMLDivElement;
  private readonly goalEl: HTMLDivElement;
  private readonly deltas: HTMLDivElement;
  private shownMoney: number | null = null;
  private moneyTarget = 0;
  private lastMoneyT = 0;
  /** Called on each toast (its sound). */
  onToast: (() => void) | null = null;
  private readonly root: HTMLElement;

  constructor(root: HTMLElement) {
    this.root = root;
    const div = (cls: string) => {
      const d = document.createElement('div');
      d.className = `${cls} hidden`;
      root.appendChild(d);
      return d;
    };
    this.status = div('hud-status');
    this.right = div('hud-right');
    this.moneyEl = document.createElement('div');
    this.goalEl = document.createElement('div');
    this.deltas = document.createElement('div');
    this.deltas.className = 'money-deltas';
    this.right.append(this.moneyEl, this.deltas, this.goalEl);
    this.alerts = div('hud-alerts');
    this.gauges = div('hud-gauges');
    this.hotbar = div('hotbar');
    this.prompt = div('prompt');
    this.level = div('hud-level');
    this.combo = div('hud-combo');
    this.guide = div('hud-guide');
    this.tip = div('hud-guide tip');
    this.weigh = div('hud-weigh');
    this.badge = div('hud-dev');
    this.badge.innerHTML = `${esc(fr.dev.badge)} · ${esc(fr.dev.badgeKey)}`;
    this.toasts = document.createElement('div');
    this.toasts.className = 'toasts';
    root.appendChild(this.toasts);
  }

  setVisible(v: boolean): void {
    this.visible = v;
    for (const el of [this.status, this.right, this.alerts, this.gauges]) el.classList.toggle('hidden', !v);
    this.level.classList.toggle('hidden', !v);
    if (!v) this.combo.classList.add('hidden');
    if (!v) for (const el of [this.guide, this.tip, this.weigh, this.badge]) el.classList.add('hidden');
    if (!v) this.hotbar.classList.add('hidden');
  }

  /** Sets the HTML only when it changed (the HUD is updated every frame). */
  private set(el: HTMLElement, html: string): void {
    if (this.keys.get(el) === html) return;
    this.keys.set(el, html);
    el.innerHTML = html;
  }

  /** `wasteKg`: waste still on the site (the day's goal). */
  update(s: GameState, zoneKg: number[], wasteKg: number): void {
    this.updateStatus(s);
    // Money and goal.
    const waste = Math.round(wasteKg);
    if (s.sandbox) this.set(this.moneyEl, `<div class="hud-money">${ICONS.coin}<span class="num">∞ €</span></div>`);
    else this.updateMoney(s.money);
    this.set(this.goalEl, `<div class="hud-goal"><div class="head">${ICONS.check}${fr.goal.title}</div><div class="body">${goalHtml(s, waste)}</div>${todayLines(s)}</div>`);
    // Alerts: clients at the gate, drop-off containers, a saturated zone.
    const waiting = queuedCount(s);
    const zones = zoneKg.map((kg) => Math.min(1, kg / zoneLimitKg(s)));
    const drops = s.dropoffs.filter((d) => d.status === 'onPad' || (d.status === 'pickup' && d.emptiedAtMin === null)).map((d) => {
      const left = d.deadlineMin - s.clockMin, n = d.padIndex + 1;
      if (left > 0) return `<div class="alert ${left < 20 ? 'warn' : ''}">${ICONS.box}${fr.dropoff.hud(n, Math.ceil(left))}</div>`;
      return `<div class="alert bad">${ICONS.box}${fr.dropoff.hudLate(n, Math.round((1 - payoutFactor(d, s.clockMin)) * 100))}</div>`;
    }).join('');
    this.set(this.alerts, `
      ${waiting > 0 ? `<div class="alert warn">${ICONS.truck}${fr.hud.waiting(waiting)}</div>` : ''}
      ${zones.every((z) => z >= 1) ? `<div class="alert bad">${ICONS.zone}${fr.hud.zoneFull}</div>` : ''}
      ${drops}`);
    // Gauges.
    const impact = s.impact;
    const fill = s.landfill.usedKg / s.landfill.capacityKg;
    const impactColor = impact >= ENVIRONMENT.fineThreshold ? 'var(--bad)' : impact >= ENVIRONMENT.fineThreshold * 0.6 ? 'var(--accent)' : 'var(--good)';
    const g = (icon: string, name: string, ratio: number, color: string, val: string, full = false, mark?: number) =>
      `<div class="gauge ${full ? 'full' : ''}">${icon}<span class="name">${name}</span>${meter(ratio, color, mark)}<span class="val">${val}</span></div>`;
    this.set(this.gauges, `
      ${g(ICONS.truck, fr.hud.vehicles, s.requests.length ? s.requests.filter((r) => r.status !== 'scheduled').length / s.requests.length : 0, 'var(--info)',
        `${s.requests.filter((r) => r.status !== 'scheduled').length}/${s.requests.length}`)}
      ${zones.map((zone, i) => g(ICONS.zone, zones.length > 1 ? fr.docks.gauge(i + 1) : fr.hud.zone, zone, zone >= 1 ? 'var(--bad)' : 'var(--accent)', `${Math.round(zone * 100)} %`, zone >= 1)).join('')}
      <div class="gauge">${ICONS.people}<span class="name">${fr.reputation.name}</span>${starsHtml(s)}<span class="val"></span></div>
      ${g(ICONS.leaf, fr.hud.impact, impact / 100, impactColor, impact.toFixed(0), false, ENVIRONMENT.fineThreshold / 100)}
      ${g(ICONS.pit, fr.hud.landfill, fill, '#c9a27a', `${Math.round(fill * 100)} %`)}`);
    // The level card sits right above, whatever the number of rows.
    if (this.gaugeRows !== this.gauges.childElementCount && this.gauges.offsetHeight > 0) {
      this.gaugeRows = this.gauges.childElementCount;
      this.level.style.bottom = `${this.gauges.offsetHeight + 22}px`;
    }
  }

  /** Level bar, combo in progress (`left`: time left, 0..1), guided first step. */
  updateProgress(s: GameState, combo: number, left: number): void {
    if (!this.visible) return;
    this.set(this.level, `${levelBar(s)}${canInstallAny(s) ? `<div class="lv-hint">${promptHtml(fr.robot.hudPoint)}</div>` : ''}`);
    this.combo.classList.toggle('hidden', combo < 2);
    if (combo >= 2) {
      const tier = combo >= 30 ? 3 : combo >= 15 ? 2 : combo >= 6 ? 1 : 0;
      this.set(this.combo, `<div class="cb t${tier}"><small>${fr.sort.combo}</small><b>×${combo}</b><div class="bar"><span></span></div></div>`);
      (this.combo.querySelector('.bar span') as HTMLElement).style.width = `${(left * 100).toFixed(0)}%`;
    }
    const step = tutorialStep(s);
    this.guide.classList.toggle('hidden', !step);
    if (step) {
      const [text, keys] = splitKeys(fr.tutorial.steps[step]);
      this.set(this.guide, `<div class="head">${ICONS.star}${fr.tutorial.title}<span>${fr.tutorial.step(s.player.tutorial + 1, TUTORIAL.steps.length)}</span></div>
        <div class="body">${esc(text)}${keys ? `<div class="keys">${promptHtml(keys)}</div>` : ''}</div>`);
    }
  }

  /** Tips (one at a time), the client on the weighbridge, the dev mode's badge. `next` gives the next tip due. */
  updateHelp(s: GameState, dt: number, nearBridge: boolean, next: () => TipId | null): void {
    if (!this.visible) return;
    this.badge.classList.toggle('hidden', !s.sandbox);
    this.weigh.classList.toggle('hidden', !askedRequest(s));
    this.set(this.weigh, weighingHtml(s, nearBridge));
    this.tipLeft -= dt;
    this.tipWait -= dt;
    // Under the first steps' card, when both are there.
    const top = this.guide.classList.contains('hidden') ? 146 : 156 + this.guide.offsetHeight;
    if (this.tipLeft > 0) {
      this.tip.classList.remove('hidden');
      this.tip.style.top = `${top}px`;
      return;
    }
    this.tip.classList.add('hidden');
    if (this.tipWait > 0) return;
    this.tipWait = 0.5;
    const id = next();
    if (!id) return;
    this.tipLeft = TIPS.showS;
    this.tipWait = TIPS.showS + TIPS.gapS;
    this.set(this.tip, `<div class="head">${ICONS.star}${fr.tips.title}<span>${esc(fr.tips.names[id])}</span></div>
      <div class="body">${esc(fr.tips.text[id])}<div class="keys">${promptHtml(fr.tips.more)}</div></div>`);
  }

  /** "+12 XP" rising from the level bar. */
  xpGain(xp: number): void {
    if (xp <= 0) return;
    const d = document.createElement('div');
    d.className = 'xp-gain';
    d.textContent = fr.sort.xp(xp);
    this.root.appendChild(d);
    setTimeout(() => d.remove(), 1100);
  }

  /** Day, clock and the closing countdown (real time): orange, then red and blinking near the end. */
  private updateStatus(s: GameState): void {
    const left = realSecondsLeft(s);
    if (s.phase === 'work') {
      for (const t of [DAY.warnS, DAY.urgentS]) {
        if (this.lastLeft > t && left <= t) this.toast(fr.toast.closingSoon(mmss(t)));
      }
    }
    this.lastLeft = left;
    const level = left <= DAY.urgentS ? 'urgent' : left <= DAY.warnS ? 'warn' : '';
    const done = 1 - left / DAY.realDurationS;
    this.set(this.status, `
      <div class="top"><div class="day"><small>${fr.hud.dayLabel}</small><b>${s.day}</b></div>
        <div class="clock">${ICONS.clock}<span class="num">${formatClock(s.clockMin)}</span></div></div>
      <div class="closing ${level}"><div class="row"><span>${fr.hud.closing}</span><span class="time num">${mmss(Math.ceil(left))}</span></div>
        <div class="bar"><span style="width:${(done * 100).toFixed(1)}%"></span></div></div>`);
  }

  /**
   * Inventory hotbar: shown while something waits in the inventory or a piece is being placed. `selected`: the kind
   * being placed from the inventory.
   */
  updateHotbar(s: GameState, selected: MachineKind | null): void {
    const show = this.visible && (stockTotal(s) > 0 || selected !== null);
    this.hotbar.classList.toggle('hidden', !show);
    if (!show) return;
    const slots = MACHINE_ORDER.map((k, i) => {
      const n = stockOf(s, k);
      return `<div class="slot ${n === 0 ? 'empty' : ''} ${selected === k ? 'sel' : ''}"><span class="key">${(i + 1) % 10}</span>
        ${n > 0 ? `<span class="qty">×${n}</span>` : ''}${stockTier(s, k) > 1 ? `<span class="mk">${fr.line.tier(stockTier(s, k))}</span>` : ''}${MACHINE_ICONS[k]}<span class="nm">${fr.machines.short[k]}</span></div>`;
    }).join('');
    this.set(this.hotbar, `<div class="title">${fr.machines.hotbarTitle}</div><div class="slots">${slots}</div>`);
  }

  /** The money counter rolls to its new value; each change floats under it as +X € / −X €. */
  private updateMoney(money: number): void {
    const now = performance.now() / 1000;
    const dt = Math.min(0.1, now - this.lastMoneyT);
    this.lastMoneyT = now;
    if (this.shownMoney === null) {
      this.shownMoney = money;
      this.moneyTarget = money;
    }
    const delta = money - this.moneyTarget;
    if (Math.abs(delta) >= 0.5) {
      const d = document.createElement('div');
      d.className = `money-delta ${delta > 0 ? 'up' : 'down'}`;
      d.textContent = `${delta > 0 ? '+' : '−'}${fr.eur(Math.abs(delta))}`;
      this.deltas.prepend(d);
      while (this.deltas.children.length > 4) this.deltas.lastElementChild!.remove();
      setTimeout(() => d.remove(), 1800);
    }
    this.moneyTarget = money;
    this.shownMoney += (money - this.shownMoney) * Math.min(1, dt * 7);
    if (Math.abs(money - this.shownMoney) < 0.01) this.shownMoney = money;
    const moving = money !== this.shownMoney ? (money > this.shownMoney ? 'rolling up' : 'rolling down') : '';
    this.set(this.moneyEl, `<div class="hud-money ${money < 0 ? 'neg' : ''} ${moving}">${ICONS.coin}<span class="num">${fr.eur(this.shownMoney)}</span></div>`);
  }

  /** A big stamp in the middle of the screen: goal reached, level gained, rare find (in the color of its rarity). */
  banner(title: string, sub: string, kind: 'goal' | 'level' | 'find' = 'goal', color?: string): void {
    this.root.querySelectorAll('.banner').forEach((x) => x.remove());
    const b = document.createElement('div');
    b.className = `banner k-${kind}`;
    if (color) b.style.setProperty('--c', color);
    b.innerHTML = `<div class="stripe"></div><div class="t">${esc(title)}</div><div class="s">${esc(sub)}</div>`;
    this.root.appendChild(b);
    setTimeout(() => b.classList.add('out'), 2600);
    setTimeout(() => b.remove(), 3200);
  }

  setPrompt(text: string | null): void {
    this.prompt.classList.toggle('hidden', !text);
    if (!text || text === this.lastPrompt) return;
    this.lastPrompt = text;
    this.prompt.innerHTML = promptHtml(text);
  }

  toast(text: string): void {
    this.onToast?.();
    const t = document.createElement('div');
    t.className = 'toast';
    t.innerHTML = esc(text);
    this.toasts.appendChild(t);
    while (this.toasts.children.length > 5) this.toasts.firstElementChild!.remove();
    setTimeout(() => t.classList.add('out'), 3800);
    setTimeout(() => t.remove(), 4400);
  }
}

/** "Text · KEY : action" → text and prompt. */
function splitKeys(t: string): [string, string] {
  const i = t.lastIndexOf(' · ');
  return i < 0 ? [t, ''] : [t.slice(0, i), t.slice(i + 3)];
}

/** Seconds as m:ss. */
function mmss(sec: number): string {
  const m = Math.floor(sec / 60), r = Math.floor(sec % 60);
  return `${m}:${r.toString().padStart(2, '0')}`;
}
