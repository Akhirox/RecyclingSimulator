import { fr } from '../i18n/fr';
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
import { MACHINES, MACHINE_ORDER, type MachineKind } from '../data/machines';
import { canBuyMachine, machineCount } from '../systems/machines';

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const eur = fr.eur;
const fmt1 = (v: number) => v.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const signed = (v: number) => `${v >= 0 ? '+' : '−'}${eur(Math.abs(v))}`;

export interface OfficeHandlers {
  order(offerId: string): void;
  sell(binId: string): void;
  endDay(): void;
  resume(): void;
  shop(): void;
}

/** Full-screen HTML screens (title, offers, office, report, game over). Only one is open at a time. */
export class Screens {
  private readonly el: HTMLDivElement;
  private open = false;
  /** What Échap does on the open screen (close it, or go back one level), or null when it can't be closed. */
  private onEscape: (() => void) | null = null;

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'screen interactive hidden';
    root.appendChild(this.el);
    // The pointer is free while a screen is open, so the page gets Échap.
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape' || !this.open || !this.onEscape || e.repeat) return;
      e.preventDefault();
      this.onEscape();
    });
  }

  get isOpen(): boolean {
    return this.open;
  }

  hide(): void {
    this.open = false;
    this.onEscape = null;
    this.el.classList.add('hidden');
    this.el.innerHTML = '';
  }

  private show(html: string, onEscape: (() => void) | null = null): void {
    this.open = true;
    this.onEscape = onEscape;
    if (document.pointerLockElement) document.exitPointerLock();
    this.el.innerHTML = `<div class="panel">${html}</div>`;
    this.el.classList.remove('hidden');
  }

  private on(selector: string, fn: (el: HTMLElement) => void): void {
    this.el.querySelectorAll<HTMLElement>(selector).forEach((b) => b.addEventListener('click', () => fn(b)));
  }

  showTitle(saveDay: number | null, onNew: () => void, onContinue: () => void): void {
    const rows = fr.controls.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
    this.show(`
      <h1>${fr.gameTitle}</h1>
      <p class="sub">${fr.title.subtitle}</p>
      <div class="actions column">
        ${saveDay !== null ? `<button class="primary" data-act="continue">${fr.title.continue(saveDay)}</button>` : ''}
        <button class="${saveDay === null ? 'primary' : ''}" data-act="new">${fr.title.newGame}</button>
      </div>
      <table class="controls">${rows}</table>`);
    this.on('[data-act=new]', onNew);
    this.on('[data-act=continue]', onContinue);
  }

  /** `wasteKg`: waste still on the site (the day's goal). */
  showOffice(state: GameState, zoneKg: number, wasteKg: number, h: OfficeHandlers): void {
    const m = state.market;
    const rows = state.bins.map((b) => {
      const mat = b.accepts;
      const p = previewSale(m, b);
      const trend = m.drift[mat] - m.prevDrift[mat];
      const arrow = trend > 0.005 ? '<span class="up">▲</span>' : trend < -0.005 ? '<span class="down">▼</span>' : '<span>■</span>';
      const sat = saturation(m, mat);
      const full = p.totalKg >= b.capacityKg - 0.01;
      const purityCls = p.purity >= 0.95 ? 'pos' : p.purity >= 0.8 ? 'warn' : 'neg';
      return `<div class="sell-row">
        <div class="mat"><span class="swatch" style="background:${hex(MATERIALS[mat].color)}"></span><b>${fr.binSigns[mat]}</b></div>
        <div class="price">${arrow} ${p.pricePerKg.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €/kg</div>
        <div class="sat" title="${fr.office.saturation}"><span class="track"><span class="fill" style="width:${Math.round(sat * 100)}%"></span></span></div>
        <div class="stock">${fr.kg(p.totalKg)} / ${fr.kg(b.capacityKg)} ${full ? `<b class="neg">${fr.office.full}</b>` : ''}
          ${p.totalKg > 0 ? `<div class="detail ${purityCls}">${fr.office.purity(p.purity)}</div>` : ''}</div>
        <div class="get">${p.totalKg > 0 ? fr.office.youGet(eur(p.revenue)) : fr.office.empty}</div>
        <button class="primary" data-sell="${b.id}" ${p.totalKg > 0 ? '' : 'disabled'}>${fr.office.sell}</button>
      </div>`;
    }).join('');
    const zoneFull = zoneKg > zoneLimitKg(state);
    const noPad = freePad(state) < 0;
    const planRows = [...state.requests].sort((a, b) => a.arrivalMin - b.arrivalMin).map((r) => {
      const money = r.kind === 'order' ? `<span class="neg">${fr.planning.ordered(eur(r.price))}</span>`
        : r.kind === 'dropoff' ? `<span class="pos">${fr.planning.dropoffPays(eur(r.price))}</span>`
          : `<span class="pos">${fr.planning.clientPays(eur(r.price))}</span>`;
      const st = r.status === 'scheduled' ? fr.planning.scheduled(formatClock(r.arrivalMin))
        : r.status === 'queued' ? (r.kind === 'dropoff' ? (noPad ? fr.planning.noPad : fr.planning.queued) : zoneFull ? fr.planning.zoneFull : fr.planning.queued)
          : r.status === 'unloading' ? fr.planning.unloading : `✓ ${fr.planning.done}`;
      const who = r.kind === 'order' ? fr.planning.order : fr.vehicles[r.vehicle];
      return `<div class="req-row ${r.status === 'done' ? 'done' : ''}">
        <div class="what"><b>${fr.categories[r.category]} ${fr.offers.approxKg(r.nominalKg)}</b><span class="detail">${who}</span></div>
        <div>${money}</div><div></div><i>${st}</i></div>`;
    }).join('');
    const orderRows = state.orders.map((o) => {
      const ok = canOrder(state, o);
      const label = o.ordered ? fr.orders.ordered : state.clockMin > ORDERS.lastOrderMin ? fr.orders.tooLate
        : ok ? fr.orders.buy(fr.eur0(o.price)) : `${fr.orders.noCash} (${fr.eur0(o.price)})`;
      return `<div class="req-row ${o.ordered ? 'done' : ''}">
        <div class="what"><b>${fr.categories[o.category]} ${fr.offers.approxKg(o.nominalKg)}</b><span class="detail">${fr.vehicles[o.vehicle]}</span></div>
        <div class="detail">${fr.orders.row(o.delayMin)}</div><div></div>
        <div class="acts"><button class="primary" data-order="${o.id}" ${ok ? '' : 'disabled'}>${label}</button></div></div>`;
    }).join('');
    const dropRows = state.dropoffs.filter((d) => d.status === 'onPad' || d.status === 'pickup').map((d) => {
      const r = state.requests.find((x) => x.id === d.requestId)!;
      const n = d.padIndex + 1;
      const f = payoutFactor(d, state.clockMin);
      const st = d.status === 'pickup' && d.emptiedAtMin !== null ? fr.dropoff.rowPickup(n)
        : state.clockMin > d.deadlineMin ? `<span class="neg">${fr.dropoff.rowLate(n, Math.round((1 - f) * 100))}</span>`
          : fr.dropoff.rowOnPad(n, formatClock(d.deadlineMin));
      return `<div class="req-row done"><div class="what"><b>${fr.categories[r.category]} ${fr.offers.approxKg(r.nominalKg)}</b><span class="detail">${fr.vehicles[r.vehicle]}</span></div>
        <div><span class="pos">${eur(d.fee * f)}</span></div><div></div><i>${st}</i></div>`;
    }).join('');
    const soldToday = state.ledger.sales.reduce((a, x) => a + x.revenue, 0);
    const can = canEndDay(state);
    const waste = Math.round(wasteKg);
    const closeNote = !can ? `<p class="err">${fr.goal.notYet}</p>`
      : waste > 0 ? `<p class="err">${fr.goal.closeWarning(fr.kg(waste), fr.eur0(leftoverPenalty(waste)))}</p>` : '';
    this.show(`
      <h2>${fr.office.title} — ${formatClock(state.clockMin)}</h2>
      <div class="cash">${fr.office.cash} : <b>${eur(state.money)}</b> · ${fr.office.soldToday(eur(soldToday))} · ${fr.goal.streak(state.streak)}</div>
      <h3>${fr.goal.title}</h3>
      <div class="objs">${goalHtml(state, waste)}</div>
      <h3>${fr.planning.title}</h3>
      ${planRows}
      <p class="help">${fr.planning.help(zoneLimitKg(state))}</p>
      ${dropRows ? `<h3>${fr.dropoff.title}</h3>${dropRows}` : ''}
      ${orderRows ? `<h3>${fr.orders.title}</h3><p class="help">${fr.orders.help}</p>${orderRows}` : ''}
      <h3>${fr.office.sellTitle}</h3>
      <div class="sell-head"><span></span><span>${fr.office.price}</span><span>${fr.office.saturation}</span><span></span><span></span><span></span></div>
      ${rows}
      <p class="help">${fr.office.sellHelp}</p>
      ${closeNote}
      <div class="footer">
        <button data-act="resume">${fr.office.resume}</button>
        <button data-act="shop">${fr.office.shop}</button>
        <button data-act="end" ${can ? '' : 'disabled'}>${fr.office.endDay}</button>
      </div>`, h.resume);
    this.on('[data-sell]', (b) => h.sell(b.dataset.sell!));
    this.on('[data-order]', (b) => h.order(b.dataset.order!));
    this.on('[data-act=resume]', h.resume);
    this.on('[data-act=shop]', h.shop);
    this.on('[data-act=end]', h.endDay);
  }

  showReport(r: DayReport, leftover: number, onNext: () => void): void {
    const line = (label: string, value: number, detail = '') =>
      `<tr><td>${label}${detail ? `<div class="detail">${detail}</div>` : ''}</td><td class="${value < 0 ? 'neg' : value > 0 ? 'pos' : ''}">${signed(value)}</td></tr>`;
    const sales = r.sales.length === 0
      ? `<tr><td colspan="2" class="detail">${fr.report.noSales}</td></tr>`
      : r.sales.map((s) => line(fr.binSigns[s.material], s.revenue, fr.report.saleLine(fr.kg(s.totalKg), s.purity, formatClock(s.atMin)))).join('');
    const impactCls = r.impactAfter > 50 ? 'neg' : '';
    this.show(`
      <h2>${fr.report.title(r.day)}</h2>
      <table class="report">
        <tr class="sum"><td>${fr.report.startMoney}</td><td>${eur(r.startMoney)}</td></tr>
        <tr class="section"><td colspan="2">${fr.report.goal}</td></tr>
        ${r.cleared ? line(fr.report.clearBonus, r.clearBonus, fr.report.cleared(r.clearedAtMin === null ? null : formatClock(r.clearedAtMin), r.streak))
          : line(fr.report.leftover(fr.kg(Math.round(r.leftoverKg))), -r.leftoverPenalty)}
        <tr class="section"><td colspan="2"></td></tr>
        ${line(fr.report.fees, r.fees, fr.report.clientsLine(r.clients.served, r.clients.total))}
        ${r.purchases > 0 ? line(fr.report.purchases, -r.purchases) : ''}
        <tr class="section"><td colspan="2">${fr.report.sales}</td></tr>
        ${sales}
        <tr class="section"><td colspan="2"></td></tr>
        ${r.dropoffs.returned + r.dropoffs.lost > 0 ? line(fr.report.dropoffs, r.dropoffs.paid, fr.report.dropoffsLine(r.dropoffs.returned, r.dropoffs.late, r.dropoffs.lost)) : ''}
        ${line(fr.report.landfill, -r.landfillCost, fr.report.landfillLine(fr.kg(r.landfillKg), r.landfillMetalKg > 0 ? fr.kg(r.landfillMetalKg) : ''))}
        ${line(fr.report.charges, -r.charges)}
        ${r.machineCost > 0 ? line(fr.report.machines, -r.machineCost) : ''}
        ${r.fine > 0 ? line(fr.report.fine, -r.fine) : ''}
        <tr class="sum"><td>${fr.report.endMoney}</td><td class="${r.endMoney < 0 ? 'neg' : ''}">${eur(r.endMoney)}</td></tr>
        <tr><td>${fr.report.stock}</td><td>${eur(r.stockValue)}</td></tr>
        <tr><td>${fr.report.impact}</td><td class="${impactCls}">${fmt1(r.impactBefore)} → ${fmt1(r.impactAfter)}</td></tr>
        <tr><td>${fr.progress.rate}<div class="detail">${fr.progress.rateHelp}</div></td><td>${fr.progress.rateLine(rateText(r.recyclingToday), rateText(r.recyclingTotal))}</td></tr>
      </table>
      ${r.cleared && !r.gameOver ? `<p class="help"><b>${fr.report.tooEasy}</b></p>` : ''}
      <p class="help">${fr.report.leftoverItems(leftover)} ${r.gameOver ? '' : fr.report.saved}</p>
      <div class="footer"><span></span><button class="primary" data-act="next">${fr.report.next}</button></div>`);
    this.on('[data-act=next]', onNext);
  }

  /** Shop (GDD § 8.4): in the evening between the report and the next day, or from the office during the day. */
  showShop(state: GameState, h: { buy(id: UpgradeId, material?: MaterialId): void; buyMachine(kind: MachineKind): void; next(): void }): void {
    const day = state.phase === 'work';
    const t = fr.shop;
    const row = (u: UpgradeDef) => {
      const lv = upgradeLevel(state, u.id), max = u.prices.length;
      const price = nextPrice(state, u.id);
      const ok = canBuy(state, u.id);
      let action: string;
      if (price === null) action = `<span class="pos"><b>${t.bought}</b></span>`;
      else if (!isAvailable(state, u.id)) action = `<span class="detail">${t.requires(t.names[u.requires!])}</span>`;
      else if (u.id === 'extraBin') {
        action = `<div class="detail">${t.pickMaterial} ${fr.eur0(price)}</div><div class="acts">${EXTRA_BIN_MATERIALS.map((m) =>
          `<button class="primary" data-buy="${u.id}" data-mat="${m}" ${ok ? '' : 'disabled'}>${fr.binSigns[m]}</button>`).join('')}</div>`;
      } else action = `<button class="primary" data-buy="${u.id}" ${ok ? '' : 'disabled'}>${ok ? t.buy(fr.eur0(price)) : `${t.noCash} (${fr.eur0(price)})`}</button>`;
      const chore = t.chores[u.id] ? `<div class="detail chore">${t.chore(t.chores[u.id])}</div>` : '';
      return `<div class="shop-row ${price === null ? 'done' : ''}">
        <div><b>${t.names[u.id]}</b>${max > 1 ? ` <span class="detail">${t.level(lv, max)}</span>` : ''}
          <div class="detail">${t.effects[u.id]}</div>${chore}</div>
        <div class="buy">${action}</div></div>`;
    };
    const mt = fr.machines;
    const machineRows = MACHINE_ORDER.map((k) => {
      const d = MACHINES[k], n = machineCount(state, k), ok = canBuyMachine(state, k);
      const chore = mt.chores[k] ? `<div class="detail chore">${t.chore(mt.chores[k])}</div>` : '';
      return `<div class="shop-row">
        <div><b>${mt.names[k]}</b>${n > 0 ? ` <span class="detail">${mt.owned(n)}</span>` : ''}
          <div class="detail">${mt.effects[k]} <i>${mt.perDay(fr.eur0(d.dailyCost))}</i></div>${chore}</div>
        <div class="buy"><button class="primary" data-machine="${k}" ${ok ? '' : 'disabled'}>${ok ? mt.buy(fr.eur0(d.price)) : `${t.noCash} (${fr.eur0(d.price)})`}</button></div></div>`;
    }).join('');
    const growth = UPGRADES.filter((u) => u.group === 'growth').map(row).join('');
    const gear = UPGRADES.filter((u) => u.group === 'gear').map(row).join('');
    this.show(`
      <h2>${day ? t.dayTitle : t.title(state.day + 1)}</h2>
      <div class="cash">${t.cash} : <b>${eur(state.money)}</b></div>
      <p class="help">${t.intro}</p>
      <h3>${t.growthTitle}</h3>
      <p class="help">${t.growthIntro}<br><b>${t.tomorrow(dailyClientCount(state))}</b></p>
      ${growth}
      <h3>${t.gearTitle}</h3>
      <p class="help">${t.gearIntro}</p>
      ${gear}
      <h3>${mt.title}</h3>
      <p class="help">${mt.intro}<br>${mt.howTo}</p>
      ${machineRows}
      <div class="footer"><span></span><button class="primary" data-act="next">${day ? t.back : t.next}</button></div>`, day ? h.next : null);
    this.on('[data-buy]', (b) => h.buy(b.dataset.buy as UpgradeId, b.dataset.mat as MaterialId | undefined));
    this.on('[data-machine]', (b) => h.buyMachine(b.dataset.machine as MachineKind));
    this.on('[data-act=next]', h.next);
  }

  showGameOver(reason: 'bankrupt' | 'closed', days: number, onRestart: () => void): void {
    this.show(`
      <h1 class="bad">${reason === 'bankrupt' ? fr.gameOver.bankrupt : fr.gameOver.closed}</h1>
      <p>${reason === 'bankrupt' ? fr.gameOver.bankruptText : fr.gameOver.closedText}</p>
      <p>${fr.gameOver.survived(days)}</p>
      <div class="actions"><button class="primary" data-act="restart">${fr.gameOver.restart}</button></div>`);
    this.on('[data-act=restart]', onRestart);
  }
}
