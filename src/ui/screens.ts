import { fr } from '../i18n/fr';
import { MATERIALS } from '../data/materials';
import type { GameState } from '../state/gameState';
import type { DayReport } from '../systems/day';
import { formatClock, canEndDay } from '../systems/day';
import { previewSale, saturation } from '../systems/market';
import { canAccept } from '../systems/requests';
import { dropoffFor, payoutFactor, dropoffDelayMin } from '../systems/dropoffs';
import { ARRIVALS } from '../data/economy';
import { objectivesHtml, reputationHtml, rateText } from './progressView';
import { zoneLimitKg, nextPrice, upgradeLevel, canBuy, EXTRA_BIN_MATERIALS } from '../systems/shop';
import { UPGRADES, type UpgradeId } from '../data/shop';
import type { MaterialId } from '../data/materials';

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const eur = fr.eur;
const fmt1 = (v: number) => v.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const signed = (v: number) => `${v >= 0 ? '+' : '−'}${eur(Math.abs(v))}`;

export interface OfficeHandlers {
  accept(requestId: string): void;
  refuse(requestId: string): void;
  sell(binId: string): void;
  endDay(): void;
  resume(): void;
  shop(): void;
}

/** Full-screen HTML screens (title, offers, office, report, game over). Only one is open at a time. */
export class Screens {
  private readonly el: HTMLDivElement;
  private open = false;

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'screen interactive hidden';
    root.appendChild(this.el);
  }

  get isOpen(): boolean {
    return this.open;
  }

  hide(): void {
    this.open = false;
    this.el.classList.add('hidden');
    this.el.innerHTML = '';
  }

  private show(html: string): void {
    this.open = true;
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

  showOffice(state: GameState, zoneKg: number, h: OfficeHandlers): void {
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
    const reqs = state.requests.filter((r) => r.status === 'waiting' || r.status === 'accepted' || r.status === 'unloading');
    const reqRows = reqs.length === 0 ? `<p class="help">${fr.requests.none}</p>` : reqs.map((r) => {
      const money = r.kind === 'buy' ? `<span class="neg">${fr.requests.youPay(eur(r.price))}</span>`
        : r.kind === 'dropoff' ? `<span class="pos">${fr.dropoff.request(eur(r.price))}</span><div class="detail">${fr.dropoff.delay(dropoffDelayMin(state, r.nominalKg))}</div>`
          : `<span class="pos">${fr.requests.clientPays(eur(r.price))}</span>`;
      let right: string, mid = '';
      if (r.status === 'waiting') {
        const left = r.deadlineMin - state.clockMin;
        const k = Math.max(0, left / ARRIVALS.patienceMin);
        const col = k > 0.5 ? '#8ef08a' : k > 0.25 ? '#f2c230' : '#ff6b5b';
        mid = `<div class="patience">${fr.requests.patience(left)}<span class="track"><span class="fill" style="width:${Math.round(k * 100)}%;background:${col}"></span></span></div>`;
        const ok = canAccept(state, r);
        const why = r.kind === 'dropoff' ? fr.dropoff.noPad : fr.requests.noCash;
        right = `<div class="acts"><button class="primary" data-accept="${r.id}" ${ok ? '' : 'disabled'}>${ok ? fr.requests.accept : why}</button><button data-refuse="${r.id}">${fr.requests.refuse}</button></div>`;
      } else if (r.kind === 'dropoff') {
        right = `<i>${fr.dropoff.rowIncoming(dropoffFor(state, r.id)!.padIndex + 1)}</i>`;
      } else {
        right = `<i>${r.status === 'unloading' ? fr.requests.unloading : zoneFull ? fr.requests.zoneFull : fr.requests.accepted}</i>`;
      }
      return `<div class="req-row ${r.status === 'waiting' ? '' : 'done'}">
        <div class="what"><b>${fr.categories[r.category]} ${fr.offers.approxKg(r.nominalKg)}</b><span class="detail">${fr.vehicles[r.vehicle]}</span></div>
        <div>${money}</div><div>${mid}</div>${right}</div>`;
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
    this.show(`
      <h2>${fr.office.title} — ${formatClock(state.clockMin)}</h2>
      <div class="cash">${fr.office.cash} : <b>${eur(state.money)}</b> · ${fr.office.soldToday(eur(soldToday))}</div>
      ${reputationHtml(state.reputation)}
      <h3>${fr.progress.objectivesTitle}</h3>
      <div class="objs">${objectivesHtml(state)}</div>
      <h3>${fr.requests.title}</h3>
      ${reqRows}
      <p class="help">${fr.requests.help(zoneLimitKg(state))}</p>
      ${dropRows ? `<h3>${fr.dropoff.title}</h3>${dropRows}` : ''}
      <h3>${fr.office.sellTitle}</h3>
      <div class="sell-head"><span></span><span>${fr.office.price}</span><span>${fr.office.saturation}</span><span></span><span></span><span></span></div>
      ${rows}
      <p class="help">${fr.office.sellHelp}</p>
      ${can ? '' : `<p class="err">${fr.office.unloading}</p>`}
      <div class="footer">
        <button data-act="resume">${fr.office.resume}</button>
        <button data-act="shop">${fr.office.shop}</button>
        <button data-act="end" ${can ? '' : 'disabled'}>${fr.office.endDay}</button>
      </div>`);
    this.on('[data-sell]', (b) => h.sell(b.dataset.sell!));
    this.on('[data-accept]', (b) => h.accept(b.dataset.accept!));
    this.on('[data-refuse]', (b) => h.refuse(b.dataset.refuse!));
    this.on('[data-act=resume]', h.resume);
    this.on('[data-act=shop]', h.shop);
    this.on('[data-act=end]', h.endDay);
  }

  showReport(state: GameState, r: DayReport, leftover: number, onNext: () => void): void {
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
        ${line(fr.report.fees, r.fees)}
        ${line(fr.report.purchases, -r.purchases)}
        <tr class="section"><td colspan="2">${fr.report.sales}</td></tr>
        ${sales}
        <tr class="section"><td colspan="2"></td></tr>
        ${r.dropoffs.returned + r.dropoffs.lost > 0 ? line(fr.report.dropoffs, r.dropoffs.paid, fr.report.dropoffsLine(r.dropoffs.returned, r.dropoffs.late, r.dropoffs.lost)) : ''}
        <tr><td>${fr.report.clients}<div class="detail">${fr.report.clientsLine(r.clients.served, r.clients.refused, r.clients.left, r.clients.missed)}</div></td><td></td></tr>
        ${line(fr.report.landfill, -r.landfillCost, fr.report.landfillLine(fr.kg(r.landfillKg), r.landfillMetalKg > 0 ? fr.kg(r.landfillMetalKg) : ''))}
        ${line(fr.report.charges, -r.charges)}
        ${r.fine > 0 ? line(fr.report.fine, -r.fine) : ''}
        ${r.bonuses > 0 ? line(fr.report.bonuses, r.bonuses) : ''}
        <tr class="sum"><td>${fr.report.endMoney}</td><td class="${r.endMoney < 0 ? 'neg' : ''}">${eur(r.endMoney)}</td></tr>
        <tr><td>${fr.report.stock}</td><td>${eur(r.stockValue)}</td></tr>
        <tr><td>${fr.report.impact}</td><td class="${impactCls}">${fmt1(r.impactBefore)} → ${fmt1(r.impactAfter)}</td></tr>
        <tr><td>${fr.progress.rate}<div class="detail">${fr.progress.rateHelp}</div></td><td>${fr.progress.rateLine(rateText(r.recyclingToday), rateText(r.recyclingTotal))}</td></tr>
        <tr class="section"><td colspan="2">${fr.report.progress}</td></tr>
        <tr class="block"><td colspan="2">${reputationHtml(r.reputationAfter, r.reputationBefore)}</td></tr>
        <tr class="block"><td colspan="2"><div class="objs">${objectivesHtml(state, r.objectives, false, true)}</div></td></tr>
      </table>
      <p class="help">${fr.report.leftover(leftover)} ${r.gameOver ? '' : fr.report.saved}</p>
      <div class="footer"><span></span><button class="primary" data-act="next">${fr.report.next}</button></div>`);
    this.on('[data-act=next]', onNext);
  }

  /** Shop (GDD § 8.4): in the evening between the report and the next day, or from the office during the day. */
  showShop(state: GameState, h: { buy(id: UpgradeId, material?: MaterialId): void; next(): void }): void {
    const day = state.phase === 'work';
    const t = fr.shop;
    const rows = UPGRADES.map((u) => {
      const lv = upgradeLevel(state, u.id), max = u.prices.length;
      const price = nextPrice(state, u.id);
      const ok = canBuy(state, u.id);
      let action: string;
      if (price === null) action = `<span class="pos"><b>${t.bought}</b></span>`;
      else if (u.id === 'extraBin') {
        action = `<div class="detail">${t.pickMaterial} ${fr.eur0(price)}</div><div class="acts">${EXTRA_BIN_MATERIALS.map((m) =>
          `<button class="primary" data-buy="${u.id}" data-mat="${m}" ${ok ? '' : 'disabled'}>${fr.binSigns[m]}</button>`).join('')}</div>`;
      } else action = `<button class="primary" data-buy="${u.id}" ${ok ? '' : 'disabled'}>${ok ? t.buy(fr.eur0(price)) : `${t.noCash} (${fr.eur0(price)})`}</button>`;
      return `<div class="shop-row ${price === null ? 'done' : ''}">
        <div><b>${t.names[u.id]}</b>${max > 1 ? ` <span class="detail">${t.level(lv, max)}</span>` : ''}
          <div class="detail">${t.effects[u.id]}</div><div class="detail chore">${t.chore(t.chores[u.id])}</div></div>
        <div class="buy">${action}</div></div>`;
    }).join('');
    this.show(`
      <h2>${day ? t.dayTitle : t.title(state.day + 1)}</h2>
      <div class="cash">${t.cash} : <b>${eur(state.money)}</b></div>
      <p class="help">${t.intro}</p>
      ${rows}
      <div class="footer"><span></span><button class="primary" data-act="next">${day ? t.back : t.next}</button></div>`);
    this.on('[data-buy]', (b) => h.buy(b.dataset.buy as UpgradeId, b.dataset.mat as MaterialId | undefined));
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
