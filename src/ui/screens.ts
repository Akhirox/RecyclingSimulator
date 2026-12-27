import { fr, loadName } from '../i18n/fr';
import { MATERIALS } from '../data/materials';
import type { GameState } from '../state/gameState';
import type { DayReport } from '../systems/day';
import { formatClock, canEndDay, leftoverPenalty } from '../systems/day';
import { previewSale, saturation } from '../systems/market';
import { canOrder, dailyClientCount } from '../systems/requests';
import { freePad, payoutFactor } from '../systems/dropoffs';
import { ORDERS } from '../data/economy';
import { goalHtml, rateText } from './goalView';
import { zoneLimitKg, nextPrice, upgradeLevel, canBuy, isAvailable, EXTRA_BIN_MATERIALS } from '../systems/shop';
import { UPGRADES, type UpgradeDef, type UpgradeId } from '../data/shop';
import type { MaterialId } from '../data/materials';
import { FEED_ORDER, MACHINES, MACHINE_ORDER, LINE_ORDER, type MachineKind } from '../data/machines';
import { canBuyMachine, isUnlocked, machineCount, sellTier, stockOf, resaleValue } from '../systems/machines';
import { lineSpeedHtml } from './lineView';
import { bindFactory, factoryHtml, factoryShopHtml, type FactoryHandlers } from './factoryView';
import { canDeliver } from '../systems/factory';
import { ICONS, MACHINE_ICONS, brief, hex, info, keycap, tip } from './kit';
import { Tooltip } from './tooltip';
import { controlsCard } from './hud';
import { bindDecor, decorHtml, type DecorHandlers } from './decorView';
import { logbookHtml, reputationTile } from './helpViews';
import { devHtml, type DevAction, type DevLabels } from './devView';
import { challengesHtml, collectionHtml, contractsHtml, levelBar, modulesHtml, moodHtml, contractText, rankName } from './progressViews';
import { canInstallAny, levelInfo, skillPoints } from '../systems/progress';
import type { SkillId } from '../data/progress';
import { canAccept } from '../systems/contracts';
import { teamHtml, bindTeam, buyRobotHtml, type TeamHandlers } from './teamView';
import { dockBlockers } from '../systems/docks';
import { freeSlots } from '../systems/team';
import { COLLECTION } from '../data/docks';

const eur = fr.eur;
const fmt1 = (v: number) => v.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const signed = (v: number) => (Math.abs(v) < 0.005 ? eur(0) : `${v > 0 ? "+" : "−"}${eur(Math.abs(v))}`);

export interface OfficeHandlers {
  order(offerId: string): void;
  sell(binId: string): void;
  endDay(): void;
  resume(): void;
  shop(): void;
  contract(id: string): void;
  pauseCollection(paused: boolean): void;
  team: TeamHandlers;
  factory: FactoryHandlers;
}

export interface TitleHandlers {
  newGame(): void;
  resume(): void;
  dev(): void;
}

export interface RobotHandlers {
  install(id: SkillId): void;
  close(): void;
}

export interface ShopHandlers {
  buy(id: UpgradeId, material?: MaterialId): void;
  buyMachine(kind: MachineKind): void;
  /** Brings the whole line this machine belongs to one speed tier up. */
  upgradeLine(machineId: string): void;
  sellStock(kind: MachineKind): void;
  robot(): void;
  next(): void;
  team: TeamHandlers;
  decor: DecorHandlers;
  factory: FactoryHandlers;
}

type OfficeTab = 'site' | 'sell' | 'contracts' | 'orders' | 'team' | 'factory';
type RobotTab = 'modules' | 'challenges' | 'collection';
type ShopTab = 'line' | 'robots' | 'gear' | 'growth' | 'factory' | 'decor';

interface WindowOpts {
  icon: string;
  title: string;
  sub?: string;
  money?: number;
  /** Échap closes it (shown in the corner). */
  closable?: boolean;
  tabs?: { id: string; label: string; icon: string; badge?: number }[];
  tab?: string;
  body: string;
  foot?: string;
  narrow?: boolean;
}

/** The key that opened a window closes it too. */
const WINDOW_KEYS: Record<string, string> = { office: 'Tab', robot: 'KeyC', logbook: 'KeyH', dev: 'F2' };

/** Full-screen screens (title, office, shop, report, game over), drawn as game windows. Only one is open at a time. */
export class Screens {
  private readonly el: HTMLDivElement;
  private readonly tips: Tooltip;
  private open = false;
  /** What Échap does on the open screen (close it, or go back one level), or null when it can't be closed. */
  private onEscape: (() => void) | null = null;
  private officeTab: OfficeTab = 'site';
  private shopTab: ShopTab = 'gear';
  private robotTab: RobotTab = 'modules';
  /** Picture of a rare find (rendered by the game), set by main. */
  findPicture: (id: string) => string | null = () => null;
  /** Which window is shown, to keep its scroll position when it is redrawn (after a sale, a purchase). */
  private shown = '';
  private lastHtml = '';
  private pressed = false;
  /** The window was just (re)built: its buttons need their handlers. Unchanged, it keeps the ones it has. */
  private fresh = false;

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'screen interactive hidden';
    root.appendChild(this.el);
    this.tips = new Tooltip(root, this.el);
    this.el.addEventListener('pointerdown', () => { this.pressed = true; });
    window.addEventListener('pointerup', () => { this.pressed = false; });
    // The pointer is free while a screen is open, so the page gets Échap.
    window.addEventListener('keydown', (e) => {
      if (!this.open || !this.onEscape || e.repeat) return;
      // Échap, or the key that opened the window, unless a name is being typed.
      const typing = e.target instanceof HTMLInputElement;
      if (e.code !== 'Escape' && (typing || e.code !== WINDOW_KEYS[this.current])) return;
      e.preventDefault();
      this.onEscape();
    });
  }

  /** Redrawing it now would get in the way: a button is being pressed, a name typed. */
  get isBusy(): boolean {
    return this.pressed || (document.activeElement instanceof HTMLInputElement && this.el.contains(document.activeElement));
  }

  /** The game stops behind these (Échap does nothing, or it is not the working day); it runs behind the others. */
  get stopsGame(): boolean {
    return this.open && ['title', 'report', 'gameover'].includes(this.current);
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** The open window ('office', 'robot'…), or '' when none is. */
  get current(): string {
    return this.open ? this.shown.split('|')[0] : '';
  }

  hide(): void {
    this.open = false;
    this.onEscape = null;
    this.shown = '';
    this.el.classList.add('hidden');
    this.el.innerHTML = '';
    this.tips.refresh();
  }

  private showRaw(id: string, html: string, onEscape: (() => void) | null): void {
    const same = this.open && this.shown === id;
    // Drawn again while the game runs: nothing to do if nothing changed.
    this.fresh = !(same && html === this.lastHtml);
    if (!this.fresh) return;
    this.lastHtml = html;
    const prev = this.el.querySelector('.win-body')?.scrollTop ?? 0;
    this.open = true;
    this.shown = id;
    this.onEscape = onEscape;
    if (document.pointerLockElement) document.exitPointerLock();
    this.el.innerHTML = html;
    this.el.classList.remove('hidden');
    const body = this.el.querySelector('.win-body');
    if (body && same) body.scrollTop = prev;
    this.tips.refresh();
  }

  private window(id: string, o: WindowOpts, onEscape: (() => void) | null, onTab?: (id: string) => void): void {
    const tabs = o.tabs ? `<div class="tabs">${o.tabs.map((t) =>
      `<button data-tab="${t.id}" class="${t.id === o.tab ? 'on' : ''}">${t.icon}${t.label}${t.badge ? `<span class="badge">${t.badge}</span>` : ''}</button>`).join('')}</div>` : '';
    this.showRaw(`${id}|${o.tab ?? ''}`, `<div class="win ${o.narrow ? 'narrow' : ''}">
      <div class="win-head">
        <div class="win-title">${o.icon}<div><h2>${o.title}</h2>${o.sub ? `<div class="win-sub">${o.sub}</div>` : ''}</div></div>
        <div class="win-chips">
          ${o.money !== undefined ? `<span class="chip money">${ICONS.coin}<span class="num">${eur(o.money)}</span></span>` : ''}
          ${o.closable ? `<span class="chip esc">${keycap('Échap')} ${fr.ui.close}</span>` : ''}
        </div>
      </div>
      ${tabs}
      <div class="win-body">${o.body}</div>
      ${o.foot ? `<div class="win-foot">${o.foot}</div>` : ''}
    </div>`, onEscape);
    if (onTab) this.on('[data-tab]', (b) => onTab(b.dataset.tab!));
  }

  private on(selector: string, fn: (el: HTMLElement) => void): void {
    if (!this.fresh) return;
    this.el.querySelectorAll<HTMLElement>(selector).forEach((b) => b.addEventListener('click', () => fn(b)));
  }

  /** `saveDay`, `devDay`: day of the saved game, and of the dev mode's one. */
  showTitle(saveDay: number | null, devDay: number | null, h: TitleHandlers): void {
    this.showRaw('title', `<div class="title-screen">
      <div class="logo">
        <div class="stripe"></div>
        <h1>${fr.title.logo1}<br><span>${fr.title.logo2}</span></h1>
        <div class="sub">${fr.title.subtitle}</div>
        <div class="menu">
          ${saveDay !== null ? `<button class="primary" data-act="continue">${ICONS.play}${fr.title.continue(saveDay)}</button>` : ''}
          <button class="${saveDay === null ? 'primary' : ''}" data-act="new">${ICONS.robot}${fr.title.newGame}</button>
          <button class="dev" data-act="dev">${ICONS.gear}<span>${devDay !== null ? fr.dev.resume(devDay) : fr.dev.button}<small>${fr.dev.hint}</small></span></button>
        </div>
      </div>
      ${controlsCard()}
    </div>`, null);
    this.on('[data-act=new]', h.newGame);
    this.on('[data-act=continue]', h.resume);
    this.on('[data-act=dev]', h.dev);
  }

  /** Logbook (H): the basics and the tips. */
  showLogbook(state: GameState, onClose: () => void): void {
    this.window('logbook', { icon: ICONS.paper, title: fr.tips.book, sub: fr.tips.bookSub, closable: true, body: logbookHtml(state) }, onClose);
  }

  /** Dev mode's tools (F2). */
  showDev(labels: DevLabels, act: (a: DevAction) => void, onClose: () => void): void {
    this.window('dev', { icon: ICONS.gear, title: fr.dev.title, sub: fr.dev.sub, closable: true, body: devHtml(labels) }, onClose);
    this.on('[data-dev]', (b) => act(b.dataset.dev as DevAction));
  }

  /** `wasteKg`: waste still on the site (the day's goal). */
  showOffice(state: GameState, zoneKg: number[], wasteKg: number, h: OfficeHandlers): void {
    const tab = this.officeTab;
    const waste = Math.round(wasteKg);
    const can = canEndDay(state);
    const soldToday = state.ledger.sales.reduce((a, x) => a + x.revenue, 0);
    const sellable = state.bins.filter((b) => previewSale(state.market, b).totalKg > 0).length;
    const orderable = state.orders.filter((o) => canOrder(state, o)).length;
    const body = tab === 'site' ? this.officeSite(state, zoneKg, waste, soldToday)
      : tab === 'sell' ? this.officeSell(state) : tab === 'team' ? teamHtml(state, h.team.live) : tab === 'contracts' ? contractsHtml(state) : tab === 'factory' ? factoryHtml(state) : this.officeOrders(state);
    const slots = state.team.robots.filter((p) => freeSlots(p) > 0).length;
    const closeNote = !can ? `<p class="err">${fr.goal.notYet}</p>`
      : waste > 0 ? `<p class="err">${fr.goal.closeWarning(fr.kg(waste), fr.eur0(leftoverPenalty(waste)))}</p>` : '';
    this.window('office', {
      icon: ICONS.monitor, title: fr.office.title, sub: `${fr.hud.day(state.day)} · ${formatClock(state.clockMin)}`, money: state.money, closable: true,
      tabs: [
        { id: 'site', label: fr.office.tabSite, icon: ICONS.calendar },
        { id: 'sell', label: fr.office.tabSell, icon: ICONS.chart, badge: sellable },
        { id: 'contracts', label: fr.contracts.tab, icon: ICONS.paper, badge: canAccept(state) ? state.contracts.offers.length : 0 },
        { id: 'orders', label: fr.office.tabOrders, icon: ICONS.phone, badge: orderable },
        { id: 'team', label: fr.team.tab, icon: ICONS.robot, badge: slots },
        ...(state.factory.owned.land > 0 ? [{ id: 'factory', label: fr.factory.tab, icon: ICONS.factory, badge: state.factory.orders.filter((o) => canDeliver(state, o)).length }] : []),
      ],
      tab, body,
      foot: `<button data-act="resume">${fr.office.resume}</button>
        <button data-act="shop">${ICONS.cart}${fr.office.shop}</button>
        <span class="grow">${closeNote}</span>
        <button class="${can && waste <= 0 ? 'primary' : 'danger'}" data-act="end" ${can ? '' : 'disabled'}>${fr.office.endDay}</button>`,
    }, h.resume, (id) => {
      this.officeTab = id as OfficeTab;
      this.showOffice(state, zoneKg, wasteKg, h);
    });
    this.on('[data-sell]', (b) => h.sell(b.dataset.sell!));
    this.on('[data-contract]', (b) => h.contract(b.dataset.contract!));
    this.on('[data-order]', (b) => h.order(b.dataset.order!));
    this.on('[data-collect]', (b) => h.pauseCollection(b.dataset.collect === 'pause'));
    if (tab === 'team' && this.fresh) bindTeam(this.el, state, h.team, () => this.showOffice(state, zoneKg, wasteKg, h));
    if (tab === 'factory') bindFactory((s, f) => this.on(s, f), h.factory);
    this.on('[data-act=resume]', h.resume);
    this.on('[data-act=shop]', h.shop);
    this.on('[data-act=end]', h.endDay);
  }

  private officeSite(state: GameState, zoneKg: number[], waste: number, soldToday: number): string {
    const zoneFull = zoneKg.every((kg) => kg > zoneLimitKg(state));
    const noPad = freePad(state) < 0;
    const planRows = [...state.requests].sort((a, b) => a.arrivalMin - b.arrivalMin).map((r) => {
      const money = r.kind === 'order' ? `<span class="neg">${fr.planning.ordered(eur(r.price))}</span>`
        : r.kind === 'dropoff' ? `<span class="pos">${fr.planning.dropoffPays(eur(r.price))}</span>`
          : `<span class="pos">${fr.planning.clientPays(eur(r.price))}</span>`;
      const live = r.status === 'queued' || r.status === 'gate' || r.status === 'unloading';
      const st = r.status === 'scheduled' ? fr.planning.scheduledShort
        : r.status === 'queued' ? (r.kind === 'dropoff' ? (noPad ? fr.planning.noPad : fr.planning.queued) : zoneFull ? fr.planning.zoneFull : fr.planning.queued)
          : r.status === 'gate' ? fr.reception.atGate : r.status === 'unloading' ? fr.planning.unloading : `✓ ${fr.planning.done}`;
      const who = r.kind === 'order' ? fr.planning.order : fr.vehicles[r.vehicle];
      const edge = live ? 'var(--accent)' : r.status === 'done' ? 'var(--good)' : 'var(--line-2)';
      return `<div class="row-card plan ${r.status === 'done' ? 'done' : ''}" style="border-left-color:${edge}">
        <div class="time">${formatClock(r.arrivalMin)}</div>
        <div><b>${loadName(r)} ${fr.offers.approxKg(r.nominalKg)}</b><div class="detail">${r.theme ? `${fr.categories[r.category]} · ${who}` : who}</div></div>
        <div>${money}</div><div class="st ${live ? 'live' : ''}">${st}</div></div>`;
    }).join('');
    const dropRows = state.dropoffs.filter((d) => d.status === 'onPad' || d.status === 'pickup').map((d) => {
      const r = state.requests.find((x) => x.id === d.requestId)!;
      const n = d.padIndex + 1;
      const f = payoutFactor(d, state.clockMin);
      const st = d.status === 'pickup' && d.emptiedAtMin !== null ? fr.dropoff.rowPickup(n)
        : state.clockMin > d.deadlineMin ? `<span class="neg">${fr.dropoff.rowLate(n, Math.round((1 - f) * 100))}</span>`
          : fr.dropoff.rowOnPad(n, formatClock(d.deadlineMin));
      return `<div class="row-card plan"><div class="time">P${n}</div><div><b>${loadName(r)} ${fr.offers.approxKg(r.nominalKg)}</b>
        <div class="detail">${fr.vehicles[r.vehicle]}</div></div><div><span class="pos">${eur(d.fee * f)}</span></div><div class="st">${st}</div></div>`;
    }).join('');
    const arrived = state.requests.filter((r) => r.status !== 'scheduled').length;
    return `${moodHtml(state.today, fr.events.today)}
      <div class="stat-tiles">
        ${reputationTile(state)}
        <div class="tile ${waste > 0 ? 'accent' : 'good'}"><div class="k">${fr.goal.waste}</div><div class="v">${fr.kg(waste)}</div></div>
        <div class="tile"><div class="k">${fr.hud.vehicles}</div><div class="v">${arrived} / ${state.requests.length}</div></div>
        <div class="tile good"><div class="k">${fr.office.soldTodayLabel}</div><div class="v">${fr.eur0(soldToday)}</div></div>
        <div class="tile ${state.streak > 0 ? 'accent' : ''}"><div class="k">${fr.office.streakLabel}</div><div class="v">${state.streak}</div></div>
      </div>
      <div class="section-title">${ICONS.check}${fr.goal.title}</div>
      <div class="goal-box">${goalHtml(state, waste)}</div>
      <div class="section-title">${ICONS.calendar}${fr.planning.title}${info(fr.planning.help(zoneLimitKg(state)))}</div>
      <div class="rows">${planRows}</div>
      ${dropRows ? `<div class="section-title">${ICONS.box}${fr.dropoff.title}</div><div class="rows">${dropRows}</div>` : ''}`;
  }

  private officeSell(state: GameState): string {
    const m = state.market;
    const rows = state.bins.map((b) => {
      const mat = b.accepts;
      const p = previewSale(m, b);
      const trend = m.drift[mat] - m.prevDrift[mat];
      const arrow = trend > 0.005 ? '<span class="up">▲</span>' : trend < -0.005 ? '<span class="down">▼</span>' : '<span class="detail">■</span>';
      const sat = saturation(m, mat);
      const ratio = p.totalKg / b.capacityKg;
      const full = p.totalKg >= b.capacityKg - 0.01;
      const purityCls = p.purity >= 0.95 ? 'pos' : p.purity >= 0.8 ? 'warn' : 'neg';
      const color = hex(MATERIALS[mat].color);
      return `<div class="row-card sell" style="border-left-color:${color}">
        <div class="mat-name"><span class="swatch" style="background:${color}"></span>${fr.binNames[mat]}</div>
        <div class="price">${mat === 'waste' ? '' : `${arrow} `}${p.pricePerKg.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €/kg</div>
        <div>${mat === 'waste' ? '' : `<div class="mini"><span style="width:${Math.round(sat * 100)}%;background:linear-gradient(90deg,var(--accent),var(--bad))"></span></div>`}</div>
        <div class="stock"><b>${fr.kg(p.totalKg)}</b> <span class="detail">/ ${fr.kg(b.capacityKg)}</span> ${full ? `<b class="neg">${fr.office.full}</b>` : ''}
          <div class="mini"><span style="width:${Math.round(Math.min(1, ratio) * 100)}%;background:${color}"></span></div>
          ${p.totalKg > 0 ? `<div class="detail ${purityCls}">${fr.office.purity(p.purity)}</div>` : ''}</div>
        <div class="get">${p.totalKg > 0 ? (mat === 'waste' ? `<span class="neg">${fr.collection.haulCost(eur(-p.revenue))}</span>` : fr.office.youGet(eur(p.revenue))) : `<span class="detail">${fr.office.empty}</span>`}</div>
        <div class="end"><button class="primary" data-sell="${b.id}" ${p.totalKg > 0 ? '' : 'disabled'}>${mat === 'waste' ? fr.collection.haul : fr.office.sell}</button></div>
      </div>`;
    }).join('');
    return `
      <div class="col-head sell"><span>${fr.office.material}</span><span>${fr.office.price}</span><span>${fr.office.saturation}</span><span>${fr.office.stock}</span><span></span><span></span></div>
      <div class="rows">${rows}</div>
      ${this.collectionRow(state)}
      ${brief(fr.office.sellHelp)}`;
  }

  /** Collection contract (GDD § 8.8), once bought: running, or suspended to sell by hand. */
  private collectionRow(state: GameState): string {
    if (upgradeLevel(state, 'collect') === 0) return '';
    const off = state.collectionPaused, c = fr.collection;
    return `<div class="row-card order" style="margin-top:10px"><div><b>${c.title}</b>${info(c.text(COLLECTION.callAt, COLLECTION.takeAt, COLLECTION.discount))}</div>
      <div class="${off ? 'warn' : 'pos'}">${off ? c.paused : c.running}</div>
      <div class="end"><button data-collect="${off ? 'run' : 'pause'}">${off ? c.resume : c.pause}</button></div></div>`;
  }

  private officeOrders(state: GameState): string {
    const rows = state.orders.map((o) => {
      const ok = canOrder(state, o);
      const label = o.ordered ? fr.orders.ordered : state.clockMin > ORDERS.lastOrderMin ? fr.orders.tooLate
        : ok ? fr.orders.buy(fr.eur0(o.price)) : `${fr.orders.noCash} (${fr.eur0(o.price)})`;
      return `<div class="row-card order ${o.ordered ? 'done' : ''}">
        <div><b>${fr.categories[o.category]} ${fr.offers.approxKg(o.nominalKg)}</b><div class="detail">${fr.vehicles[o.vehicle]}</div></div>
        <div class="detail">${fr.orders.row(o.delayMin)}</div>
        <div class="end"><button class="primary" data-order="${o.id}" ${ok ? '' : 'disabled'}>${label}</button></div></div>`;
    }).join('');
    return `${brief(fr.orders.help)}<div class="rows">${rows || `<p class="help">${fr.orders.none}</p>`}</div>`;
  }

  showReport(state: GameState, r: DayReport, leftover: number, onNext: () => void): void {
    const line = (label: string, value: number, detail = '') =>
      `<tr><td>${label}${detail ? `<div class="detail">${detail}</div>` : ''}</td><td class="${value < 0 ? 'neg' : value > 0 ? 'pos' : ''}">${signed(value)}</td></tr>`;
    const sales = r.sales.length === 0
      ? `<tr><td colspan="2" class="detail">${fr.report.noSales}</td></tr>`
      : r.sales.map((s) => line(fr.binNames[s.material], s.revenue, fr.report.saleLine(fr.kg(s.totalKg), s.purity, formatClock(s.atMin)))).join('');
    const result = r.endMoney - r.startMoney;
    const extras = [
      ...r.contracts.map((c) => `${c.ok ? '✓' : '✕'} ${contractText(c.contract)}`),
      ...(r.inspection ? [r.inspection.ok ? fr.day.inspectionOk : fr.day.inspectionBad] : []),
    ].join('<br>');
    const body = `<div class="report-grid">
      <table class="report">
        <tr class="sum"><td>${fr.report.startMoney}</td><td>${eur(r.startMoney)}</td></tr>
        <tr class="section"><td colspan="2">${fr.report.goal}</td></tr>
        ${r.cleared ? line(fr.report.clearBonus, r.clearBonus, fr.report.cleared(r.clearedAtMin === null ? null : formatClock(r.clearedAtMin), r.streak))
          : line(fr.report.leftover(fr.kg(Math.round(r.leftoverKg))), -r.leftoverPenalty)}
        <tr class="section"><td colspan="2">${fr.report.income}</td></tr>
        ${line(fr.report.fees, r.fees, fr.report.clientsLine(r.clients.served, r.clients.total))}
        ${r.dropoffs.returned + r.dropoffs.lost > 0 ? line(fr.report.dropoffs, r.dropoffs.paid, fr.report.dropoffsLine(r.dropoffs.returned, r.dropoffs.late, r.dropoffs.lost)) : ''}
        ${sales}
        ${r.factory.sales > 0 ? line(fr.factory.report.sales, r.factory.sales, fr.factory.report.shipped(r.factory.kg)) : ''}
        ${r.bonuses > 0 ? line(fr.day.bonuses, r.bonuses, extras) : extras ? `<tr><td colspan="2" class="detail">${extras}</td></tr>` : ''}
        <tr class="section"><td colspan="2">${fr.report.costs}</td></tr>
        ${r.purchases > 0 ? line(fr.report.purchases, -r.purchases) : ''}
        ${line(fr.report.landfill, -r.landfillCost, fr.report.landfillLine(fr.kg(r.landfillKg), r.landfillMetalKg > 0 ? fr.kg(r.landfillMetalKg) : ''))}
        ${line(fr.report.charges, -r.charges)}
        ${r.machineCost > 0 ? line(fr.report.machines, -r.machineCost) : ''}
        ${r.factory.cost > 0 ? line(fr.factory.report.cost, -r.factory.cost) : ''}
        ${r.fine > 0 ? line(fr.report.fine, -r.fine) : ''}
        <tr class="sum"><td>${fr.report.endMoney}</td><td class="${r.endMoney < 0 ? 'neg' : ''}">${eur(r.endMoney)}</td></tr>
      </table>
      <div>
        <div class="verdict ${r.cleared ? 'ok' : 'bad'}"><div class="big">${r.cleared ? fr.report.verdictOk : fr.report.verdictBad}</div>
          <div class="small">${r.cleared ? fr.goal.streak(r.streak) : fr.report.streakLost}</div></div>
        <div class="grade g-${r.grade}"><div class="letter">${r.grade}</div><div><small>${fr.day.grade}</small>
          <span>${fr.day.xpToday} : <b>+${r.xp} XP</b></span><span>${fr.day.bestCombo} : <b>×${r.bestCombo}</b></span>
          <span>${fr.day.handSorted} : <b>${r.handSorted}</b></span></div></div>
        ${levelBar(state)}
        <div class="side-tiles">
          <div class="tile ${result >= 0 ? 'good' : 'bad'}"><div class="k">${fr.report.result}</div><div class="v ${result >= 0 ? 'pos' : 'neg'}">${signed(result)}</div></div>
          <div class="tile accent"><div class="k">${fr.progress.rate}</div><div class="v">${rateText(r.recyclingToday)}</div><div class="detail">${fr.progress.rateLine(rateText(r.recyclingToday), rateText(r.recyclingTotal))}</div></div>
          <div class="tile ${r.impactAfter > 50 ? 'bad' : ''}"><div class="k">${fr.report.impact}</div><div class="v">${fmt1(r.impactBefore)} → ${fmt1(r.impactAfter)}</div></div>
          ${reputationTile(state, r.reputationChange)}
          <div class="tile"><div class="k">${fr.report.stock}</div><div class="v">${eur(r.stockValue)}</div></div>
        </div>
      </div>
    </div>
    ${r.gameOver ? '' : moodHtml(r.tomorrow, fr.events.tomorrow)}
    ${r.cleared && !r.gameOver ? `<p class="help"><b>${fr.report.tooEasy}</b></p>` : ''}`;
    this.window('report', {
      icon: ICONS.chart, title: fr.report.title(r.day), sub: `${fr.report.leftoverItems(leftover)} ${r.gameOver ? '' : fr.report.saved}`, body,
      foot: `<span class="grow"></span><button class="primary" data-act="next">${fr.report.next}</button>`,
    }, null);
    this.on('[data-act=next]', onNext);
  }

  /** Shop (GDD § 8.4): in the evening between the report and the next day, or from the office during the day. */
  showShop(state: GameState, h: ShopHandlers): void {
    const day = state.phase === 'work';
    const t = fr.shop;
    const tab = this.shopTab;
    const card = (u: UpgradeDef) => {
      const lv = upgradeLevel(state, u.id), max = u.prices.length;
      const price = nextPrice(state, u.id);
      const ok = canBuy(state, u.id);
      let action: string;
      if (price === null) action = `<span class="badge-ok">${t.bought}</span>`;
      else if (!isAvailable(state, u.id)) action = `<span class="detail">${t.requires(t.names[u.requires!])}</span>`;
      else if (u.id === 'dock2' && this.dockBlocked(state)) action = `<span class="detail neg">${this.dockBlocked(state)}</span>`;
      else if (u.id === 'extraBin') {
        action = `<div class="acts">${EXTRA_BIN_MATERIALS.map((m) =>
          `<button class="primary" data-buy="${u.id}" data-mat="${m}" ${ok ? '' : 'disabled'}>${fr.binNames[m]}</button>`).join('')}</div>`;
      } else action = `<button class="primary" data-buy="${u.id}" ${ok ? '' : 'disabled'}>${ok ? t.buyShort : t.noCash}</button>`;
      return `<div class="card ${lv > 0 ? 'owned' : ''}">
        <div class="card-top" ${tip(`${t.names[u.id]}|${t.effects[u.id]}${t.chores[u.id] ? `\n${t.chore(t.chores[u.id])}` : ''}`)}>${u.group === 'growth' ? ICONS.grow : ICONS.gear}<div class="grow"><div class="card-name">${t.names[u.id]}</div>
          ${max > 1 ? `<div class="card-lvl">${t.level(lv, max)}</div>` : ''}</div><i class="tip-i">i</i></div>
        <div class="card-text">${t.tags[u.id]}</div>
        <div class="card-foot"><div class="cost">${price === null ? '' : fr.eur0(price)}${u.id === 'extraBin' && price !== null ? `<small>${t.pickMaterial}</small>` : ''}</div>${action}</div></div>`;
    };
    const mt = fr.machines;
    const machineCards = (kinds: MachineKind[]) => kinds.map((k) => {
      const i = MACHINE_ORDER.indexOf(k);
      const d = MACHINES[k], placed = machineCount(state, k), stock = stockOf(state, k), ok = canBuyMachine(state, k);
      return `<div class="card ${placed + stock > 0 ? 'owned' : ''}">
        <div class="card-top" ${tip(`${mt.names[k]}|${mt.effects[k]}${mt.chores[k] ? `\n${t.chore(mt.chores[k])}` : ''}`)}>${MACHINE_ICONS[k]}<div class="grow"><div class="card-name">${mt.names[k]}</div><div class="card-lvl">${mt.slot((i + 1) % 10)}</div></div><i class="tip-i">i</i></div>
        <div class="stamp"><span class="badge-n ${placed > 0 ? '' : 'none'}">${mt.owned(placed)}</span><span class="badge-ok ${stock > 0 ? '' : 'none'}">${mt.inStock(stock)}</span></div>
        <div class="card-text">${mt.tags[k]}</div>
        <div class="card-foot"><div class="cost">${fr.eur0(d.price)}<small>${mt.perDay(fr.eur0(d.dailyCost))}</small></div>
          <div class="acts"><button data-sellstock="${k}" class="${stock > 0 ? '' : 'none'}">${mt.sellOne(fr.eur0(resaleValue(k, sellTier(state, k))))}</button>
          <button class="primary" data-machine="${k}" ${ok ? '' : 'disabled'}>${ok ? t.buyShort : isUnlocked(state, k) ? t.noCash : fr.line.requires(mt.names[d.requires!])}</button></div></div></div>`;
    }).join('');
    let body: string;
    if (tab === 'line') body = `${brief(mt.intro, mt.howTo)}${lineSpeedHtml(state)}<div class="cards">${machineCards(LINE_ORDER)}</div>`;
    else if (tab === 'robots') body = `${buyRobotHtml(state)}${state.team.robots.length > 0 ? teamHtml(state, h.team.live) : ''}`;
    else if (tab === 'gear') body = `${brief(`${t.gearIntro} ${t.intro}`)}<div class="cards">${UPGRADES.filter((u) => u.group === 'gear').map(card).join('')}</div>`;
    else if (tab === 'factory') body = factoryShopHtml(state, machineCards(FEED_ORDER));
    else if (tab === 'decor') body = decorHtml(state);
    else body = `<p class="help"><b>${t.tomorrow(dailyClientCount(state))}</b>${info(t.growthIntro)}</p><div class="cards">${UPGRADES.filter((u) => u.group === 'growth').map(card).join('')}</div>`;
    this.window('shop', {
      icon: ICONS.cart, title: day ? t.dayTitle : t.title(state.day + 1), sub: t.sub, money: state.money, closable: day,
      tabs: [
        { id: 'line', label: mt.title, icon: MACHINE_ICONS.belt },
        { id: 'robots', label: fr.robots.title, icon: ICONS.robot },
        { id: 'gear', label: t.gearTitle, icon: ICONS.gear },
        { id: 'growth', label: t.growthTitle, icon: ICONS.grow },
        { id: 'factory', label: fr.factory.tab, icon: ICONS.factory },
        { id: 'decor', label: fr.decor.title, icon: ICONS.flower },
      ],
      tab, body,
      foot: `<button data-act="robot">${ICONS.robot}${fr.robot.title}${canInstallAny(state) ? `<span class="badge">${skillPoints(state)}</span>` : ''}</button>
        <span class="grow">${day ? '' : moodHtml(state.tomorrow, fr.events.tomorrow)}</span><button class="primary" data-act="next">${day ? t.back : t.next}</button>`,
    }, day ? h.next : null, (id) => {
      this.shopTab = id as ShopTab;
      this.showShop(state, h);
    });
    if (tab === 'robots' && this.fresh) bindTeam(this.el, state, h.team, () => this.showShop(state, h));
    if (tab === 'decor' && this.fresh) bindDecor(this.el, h.decor, () => this.showShop(state, h));
    if (tab === 'factory') bindFactory((s, f) => this.on(s, f), h.factory);
    this.on('[data-buy]', (b) => h.buy(b.dataset.buy as UpgradeId, b.dataset.mat as MaterialId | undefined));
    this.on('[data-machine]', (b) => h.buyMachine(b.dataset.machine as MachineKind));
    this.on('[data-upline]', (b) => h.upgradeLine(b.dataset.upline!));
    this.on('[data-sellstock]', (b) => h.sellStock(b.dataset.sellstock as MachineKind));
    this.on('[data-act=robot]', h.robot);
    this.on('[data-act=next]', h.next);
  }

  /** The player's robot (GDD § 9.1): modules, challenges, rare finds. */
  showRobot(state: GameState, h: RobotHandlers): void {
    const tab = this.robotTab;
    const level = levelInfo(state.player.xp).level;
    this.window('robot', {
      icon: ICONS.robot, title: fr.robot.title, sub: fr.robot.sub(level, rankName(level)), closable: true,
      tabs: [
        { id: 'modules', label: fr.robot.tabModules, icon: ICONS.gear, badge: canInstallAny(state) ? skillPoints(state) : 0 },
        { id: 'challenges', label: fr.robot.tabChallenges, icon: ICONS.trophy },
        { id: 'collection', label: fr.robot.tabCollection, icon: ICONS.star },
      ],
      tab,
      body: tab === 'modules' ? modulesHtml(state) : tab === 'challenges' ? challengesHtml(state) : collectionHtml(state, this.findPicture),
      foot: `<span class="grow"></span><button class="primary" data-act="close">${fr.ui.close}</button>`,
    }, h.close, (id) => {
      this.robotTab = id as RobotTab;
      this.showRobot(state, h);
    });
    this.on('[data-skill]', (b) => h.install(b.dataset.skill as SkillId));
    this.on('[data-act=close]', h.close);
  }

  /** What the player must move before the second dock can open, or an empty text. */
  private dockBlocked(state: GameState): string {
    const b = dockBlockers(state);
    const names = b.machines.map((m) => fr.machines.names[m.kind]);
    return names.length > 0 ? fr.docks.blocked([...new Set(names)].join(', ')) : '';
  }

  showGameOver(reason: 'bankrupt' | 'closed', days: number, onRestart: () => void): void {
    this.window('gameover', {
      icon: ICONS.alert, title: reason === 'bankrupt' ? fr.gameOver.bankrupt : fr.gameOver.closed, narrow: true,
      body: `<div class="verdict bad"><div class="big">${reason === 'bankrupt' ? fr.gameOver.bankrupt : fr.gameOver.closed}</div>
        <div class="small">${reason === 'bankrupt' ? fr.gameOver.bankruptText : fr.gameOver.closedText}</div></div>
        <p class="help"><b>${fr.gameOver.survived(days)}</b></p>`,
      foot: `<span class="grow"></span><button class="primary" data-act="restart">${fr.gameOver.restart}</button>`,
    }, null);
    this.on('[data-act=restart]', onRestart);
  }
}
