import { fr } from '../i18n/fr';
import { FACTORY, FACTORY_ITEMS, METALS, PLANTS, PLANT_IDS, STAGES, type FactoryItem, type Metal, type PlantId, type Product, type Stage } from '../data/factory';
import { MATERIALS } from '../data/materials';
import type { GameState } from '../state/gameState';
import { canBuyFactory, canDeliver, factoryKg, factoryLock, isBuilt, nextFactoryPrice, owned, plantRate, productPrice, productRevenue, readyGoods, storeCapacity } from '../systems/factory';
import { ICONS, hex } from './kit';

/** HTML of the refinery (GDD § 14): the computer's tab, and the shop's. Plain strings; the buttons are bound below. */

export interface FactoryHandlers {
  buy(item: FactoryItem): void;
  sell(stage: Product, metal: Metal): void;
  sellAll(): void;
  deliver(orderId: string): void;
  power(plant: PlantId): void;
  takes(plant: PlantId, metal: Metal): void;
  feed(metal: Metal): void;
  autoShip(on: boolean): void;
}

const price2 = (v: number) => `${v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const color = (m: Metal) => hex(MATERIALS[m].color);

/** What a workshop is doing, in a few words. */
export function plantStatus(state: GameState, id: PlantId): string {
  const p = state.factory.plants[id], t = fr.factory.desk;
  if (p.buildLeft > 0) return `${t.state.build} (${Math.ceil(p.buildLeft)} s)`;
  if (!p.on) return t.state.stop;
  return p.batch ? t.working(p.batch.kg, fr.contracts.of[p.batch.metal], p.batch.left) : t.state.idle;
}

export function factoryHtml(state: GameState): string {
  const f = state.factory, t = fr.factory.desk;
  if (f.owned.land === 0) return `<p class="help">${t.empty}</p>`;
  if (f.owned.mill === 0) return `<p class="help">${t.noMill}</p>`;
  const kg = factoryKg(state), cap = storeCapacity(state), due = f.loads.reduce((a, l) => a + l.eur, 0);
  const tiles = `<div class="stat-tiles">
    <div class="tile ${kg > cap * 0.95 ? 'bad' : 'accent'}"><div class="k">${t.stock}</div><div class="v">${fr.kg(kg)}</div><div class="detail">/ ${fr.kg(cap)}${kg > cap * 0.95 ? ` · ${t.full}` : ''}</div></div>
    <div class="tile good"><div class="k">${t.sold}</div><div class="v">${fr.eur0(state.ledger.factory.sales)}</div></div>
    <div class="tile"><div class="k">${t.truck}</div><div class="v small">${t.truckState[f.truck?.phase ?? 'none']}</div><div class="detail">${due > 0 ? t.waiting(fr.eur0(due)) : '&nbsp;'}</div></div>
    <div class="tile"><div class="k">${t.drone}</div><div class="v small">${!f.drone ? t.droneState.idle : f.drone.picked ? t.droneState.back : t.droneState.go}</div><div class="detail">${f.drone ? fr.materials[f.drone.metal] : '&nbsp;'}</div></div>
  </div>`;
  const heads = STAGES.map((s) => {
    const id = PLANT_IDS.find((p) => PLANTS[p].to === s);
    if (!id) return `<div class="fx-head"><b>${fr.factory.stages[s]}</b><small>${t.fetch}</small></div>`;
    if (f.owned[id] === 0) return `<div class="fx-head off"><b>${fr.factory.stages[s]}</b><small>${t.noPlant}</small></div>`;
    const p = f.plants[id], run = isBuilt(state, id) && p.on && p.batch, k = p.batch ? 1 - p.batch.left / p.batch.totalS : 0;
    return `<div class="fx-head ${run ? 'run' : ''}"><b>${fr.factory.stages[s]}</b><small>${fr.factory.items[id]} : ${plantStatus(state, id)}</small>
      <div class="mini"><span style="width:${Math.round(k * 100)}%;background:var(--good)"></span></div>
      <button data-fpower="${id}" ${p.buildLeft > 0 ? 'disabled' : ''}>${p.on ? t.stop : t.start}</button></div>`;
  }).join('');
  const cell = (s: Stage, m: Metal) => {
    const v = f.stock[s][m], user = PLANT_IDS.find((p) => PLANTS[p].from === s), made = s === 'raw' || f.owned[PLANT_IDS.find((p) => PLANTS[p].to === s)!] > 0;
    if (!made && v < 0.05) return '<div class="fx-cell off"></div>';
    const toggle = s === 'raw' ? `<button data-ffeed="${m}" class="tg ${f.feed[m] ? 'on' : ''}">${f.feed[m] ? t.fetchOn : t.fetchOff}</button>`
      : user && f.owned[user] > 0 ? `<button data-ftakes="${user}|${m}" class="tg ${f.plants[user].takes[m] ? 'on' : ''}">${f.plants[user].takes[m] ? t.keepOn : t.keepOff}</button>` : '';
    const sell = s === 'raw' ? '' : `<small>${t.price(price2(productPrice(state, s, m)))}</small>
      <button data-fsell="${s}|${m}" class="primary ${v >= 1 ? '' : 'none'}">${t.sell(fr.eur0(productRevenue(state, s, m, v)))}</button>`;
    return `<div class="fx-cell ${v >= 0.05 ? 'has' : ''}" style="--mc:${color(m)}"><b>${fr.factory.kg(v)}</b>${sell}${toggle}</div>`;
  };
  const rows = METALS.map((m) => `<div class="fx-metal"><span class="swatch" style="background:${color(m)}"></span>${fr.materials[m]}</div>${STAGES.map((s) => cell(s, m)).join('')}`).join('');
  const orders = f.orders.map((o) => {
    const have = f.stock[o.stage][o.metal], ok = canDeliver(state, o);
    return `<div class="row-card contract" style="border-left-color:${color(o.metal)}"><div><b>${fr.factory.goods(o.kg, o.stage, o.metal)}</b><div class="detail">${fr.factory.clients[o.client]} · ${t.left(o.deadlineDay - state.day)}</div></div>
      <div><div class="mini"><span style="width:${Math.min(100, (have / o.kg) * 100).toFixed(0)}%;background:${color(o.metal)}"></span></div><div class="detail">${t.have(Math.min(have, o.kg), o.kg)}</div></div>
      <div class="get">${t.reward(fr.eur0(o.eur), o.xp)}</div><div class="end"><button class="primary" data-fdeliver="${o.id}" ${ok ? '' : 'disabled'}>${ok ? t.deliver : t.missing}</button></div></div>`;
  }).join('');
  const ready = readyGoods(state), all = ready.reduce((a, g) => a + productRevenue(state, g.stage, g.metal, g.kg), 0);
  return `${tiles}
    <div class="section-title">${ICONS.factory}${t.flow}</div>
    <div class="fx"><div></div>${heads}${rows}</div>
    <p class="help">${t.help}</p>
    <div class="row-card order"><div><b>${t.auto}</b><div class="detail">${t.autoText(FACTORY.autoShip.kg)}</div></div>
      <div class="${f.autoShip ? 'pos' : 'warn'}">${f.autoShip ? t.autoOn : t.autoOff}</div>
      <div class="end"><button data-fauto="${f.autoShip ? 0 : 1}">${f.autoShip ? t.turnOff : t.turnOn}</button>
      <button class="primary" data-fall ${ready.length > 0 ? '' : 'disabled'}>${t.sellAll(fr.eur0(all))}</button></div></div>
    <div class="section-title">${ICONS.paper}${t.orders}</div><p class="help">${t.ordersHelp}</p>
    <div class="rows">${orders || `<p class="help">${t.noOrders}</p>`}</div>`;
}

export function factoryShopHtml(state: GameState): string {
  const t = fr.factory.shop, f = state.factory;
  const cards = FACTORY_ITEMS.map(({ id, prices }) => {
    const lv = owned(state, id), price = nextFactoryPrice(state, id), lock = factoryLock(state, id), ok = canBuyFactory(state, id);
    let fact = '';
    if (id in PLANTS) {
      const now = plantRate(state, id as PlantId), step = FACTORY.speed[Math.min(lv, FACTORY.speed.length - 1)] / FACTORY.speed[Math.max(0, lv - 1)];
      fact = `${lv === 0 || price === null ? t.rate(now) : t.nextRate(now, now * step)} · ${t.perDay(fr.eur0(PLANTS[id as PlantId].dailyCost))}`;
    } else if (id === 'store') fact = t.capacity(FACTORY.storeKg[lv], FACTORY.storeKg[lv + 1] ?? null);
    else if (id === 'drone') fact = t.load(FACTORY.drone.loadKg[lv], FACTORY.drone.loadKg[lv + 1] ?? null);
    const action = price === null ? `<span class="badge-ok">${fr.shop.bought}</span>`
      : lock ? `<span class="detail">${'item' in lock ? fr.shop.requires(fr.factory.items[lock.item]) : t.needsLevel(lock.level)}</span>`
        : `<button class="primary" data-fbuy="${id}" ${ok ? '' : 'disabled'}>${ok ? (lv > 0 && prices.length > 1 ? t.upgrade : fr.shop.buyShort) : fr.shop.noCash}</button>`;
    const site = id in PLANTS && f.plants[id as PlantId].buildLeft > 0 ? ` · ${t.building}` : '';
    return `<div class="card ${lv > 0 ? 'owned' : ''} ${lock ? 'locked' : ''}">
      <div class="card-top">${id === 'land' ? ICONS.zone : id === 'drone' ? ICONS.truck : id === 'solar' ? ICONS.sun : id === 'night' ? ICONS.clock : id === 'store' ? ICONS.box : ICONS.factory}<div><div class="card-name">${fr.factory.items[id]}</div>
        ${prices.length > 1 || id === 'drone' ? `<div class="card-lvl">${t.level(id === 'drone' ? lv + 1 : lv, id === 'drone' ? prices.length + 1 : prices.length)}${site}</div>` : ''}</div></div>
      <div class="card-text">${fr.factory.effects[id]}</div>${fact ? `<div class="chore">${fact}</div>` : ''}
      <div class="card-foot"><div class="cost">${price === null ? '' : fr.eur0(price)}</div>${action}</div></div>`;
  }).join('');
  return `<p class="help">${t.intro}<br><b>${t.howTo}</b></p><div class="cards">${cards}</div>`;
}

/** Binds the buttons of both. */
export function bindFactory(on: (sel: string, fn: (el: HTMLElement) => void) => void, h: FactoryHandlers): void {
  const two = (v: string) => v.split('|');
  on('[data-fbuy]', (b) => h.buy(b.dataset.fbuy as FactoryItem));
  on('[data-fsell]', (b) => { const [s, m] = two(b.dataset.fsell!); h.sell(s as Product, m as Metal); });
  on('[data-fall]', () => h.sellAll());
  on('[data-fdeliver]', (b) => h.deliver(b.dataset.fdeliver!));
  on('[data-fpower]', (b) => h.power(b.dataset.fpower as PlantId));
  on('[data-ftakes]', (b) => { const [p, m] = two(b.dataset.ftakes!); h.takes(p as PlantId, m as Metal); });
  on('[data-ffeed]', (b) => h.feed(b.dataset.ffeed as Metal));
  on('[data-fauto]', (b) => h.autoShip(b.dataset.fauto === '1'));
}
