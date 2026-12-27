import { fr } from '../i18n/fr';
import { FACTORY, FACTORY_ITEMS, METALS, PLANTS, PLANT_IDS, STAGES, type FactoryItem, type Metal, type PlantId, type Product, type Stage } from '../data/factory';
import { MATERIALS } from '../data/materials';
import type { GameState } from '../state/gameState';
import { canBuyFactory, canDeliver, factoryKg, factoryLock, isBuilt, nextFactoryPrice, owned, plantRate, productPrice, productRevenue, readyGoods, storeCapacity } from '../systems/factory';
import { extractorLinks } from '../systems/metalFlow';
import { ICONS, MACHINE_ICONS, hex, info, tip } from './kit';

/** HTML of the refinery (GDD § 14): the computer's tab, and the shop's. Plain strings; the buttons are bound below. */

export interface FactoryHandlers {
  buy(item: FactoryItem): void;
  sell(stage: Product, metal: Metal): void;
  sellAll(): void;
  deliver(orderId: string): void;
  power(plant: PlantId): void;
  takes(plant: PlantId, metal: Metal): void;
  feed(metal: Metal): void;
  /** Share of its bin from which the drone goes for this metal. */
  droneAt(metal: Metal, at: number): void;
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
    <div class="tile"><div class="k">${t.arrival}</div><div class="v small">${t.outlets(extractorLinks(state).length)}</div><div class="detail">${f.owned.drone === 0 ? t.noDrone : `${t.drone} : ${!f.drone ? t.droneState.idle : `${f.drone.picked ? t.droneState.back : t.droneState.go} · ${fr.materials[f.drone.metal]}`}`}</div></div>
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
    const from = s === 'raw' && f.owned.drone > 0 && f.feed[m] ? `<div class="seg" ${tip(t.fromTip)}><small>${t.from}</small>${FACTORY.drone.thresholds.map((k) =>
      `<button data-fdrone="${m}|${k}" class="${f.droneAt[m] === k ? 'on' : ''}">${t.fromAt(k)}</button>`).join('')}</div>` : '';
    const toggle = s === 'raw' ? `<button data-ffeed="${m}" class="tg ${f.feed[m] ? 'on' : ''}" ${tip(t.fetchTip)}>${f.feed[m] ? t.fetchOn : t.fetchOff}</button>${from}`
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
    <div class="section-title">${ICONS.factory}${t.flow}${info(t.help)}</div>
    <div class="fx"><div></div>${heads}${rows}</div>
    <div class="row-card order"><div><b>${t.auto}</b>${info(t.autoText(FACTORY.autoShip.kg))}</div>
      <div class="${f.autoShip ? 'pos' : 'warn'}">${f.autoShip ? t.autoOn : t.autoOff}</div>
      <div class="end"><button data-fauto="${f.autoShip ? 0 : 1}">${f.autoShip ? t.turnOff : t.turnOn}</button>
      <button class="primary" data-fall ${ready.length > 0 ? '' : 'disabled'}>${t.sellAll(fr.eur0(all))}</button></div></div>
    <div class="section-title">${ICONS.paper}${t.orders}${info(t.ordersHelp)}</div>
    <div class="rows">${orders || `<p class="help">${t.noOrders}</p>`}</div>`;
}

/** The three ways to bring metal, side by side. */
function waysHtml(state: GameState): string {
  const t = fr.factory.shop, perMin = METALS.map((m) => (FACTORY.bale.kg[m] * 60) / FACTORY.bale.everyS), D = FACTORY.drone;
  const row = (id: 'cart' | 'belt' | 'drone', icon: string, rate: string, on: boolean) =>
    `<div class="way ${on ? 'on' : ''}">${icon}<div><b>${t.way[id]}</b><small>${t.wayNote[id]}</small></div><span>${rate}</span></div>`;
  return `<div class="ways">${row('cart', ICONS.cart, t.wayRate.cart(FACTORY.cart.kg), owned(state, 'mill') > 0)}
    ${row('drone', ICONS.truck, t.wayRate.drone((D.loadKg[Math.max(1, owned(state, 'drone'))] * 60) / D.tripS), owned(state, 'drone') > 0)}
    ${row('belt', MACHINE_ICONS.extractor, t.wayRate.belt(Math.min(...perMin), Math.max(...perMin)), extractorLinks(state).length > 0)}</div>`;
}

/** `pieces`: the shop's cards of the outlet and its belts. */
export function factoryShopHtml(state: GameState, pieces: string): string {
  const t = fr.factory.shop, f = state.factory;
  const card = ({ id, prices }: (typeof FACTORY_ITEMS)[number]) => {
    const lv = owned(state, id), price = nextFactoryPrice(state, id), lock = factoryLock(state, id), ok = canBuyFactory(state, id);
    let fact = '';
    if (id in PLANTS) {
      const now = plantRate(state, id as PlantId), step = FACTORY.speed[Math.min(lv, FACTORY.speed.length - 1)] / FACTORY.speed[Math.max(0, lv - 1)];
      fact = lv === 0 || price === null ? t.rate(now) : t.nextRate(now, now * step);
    } else if (id === 'store') fact = t.capacity(FACTORY.storeKg[lv], FACTORY.storeKg[lv + 1] ?? null);
    else if (id === 'drone') fact = lv === 0 ? t.load(FACTORY.drone.loadKg[1], null) : t.load(FACTORY.drone.loadKg[lv], FACTORY.drone.loadKg[lv + 1] ?? null);
    const action = price === null ? `<span class="badge-ok">${fr.shop.bought}</span>`
      : lock ? `<span class="detail">${'item' in lock ? fr.shop.requires(fr.factory.items[lock.item]) : t.needsLevel(lock.level)}</span>`
        : `<button class="primary" data-fbuy="${id}" ${ok ? '' : 'disabled'}>${ok ? (lv > 0 && prices.length > 1 ? t.upgrade : fr.shop.buyShort) : fr.shop.noCash}</button>`;
    const site = id in PLANTS && f.plants[id as PlantId].buildLeft > 0 ? ` · ${t.building}` : '';
    const more = id in PLANTS ? `\n${t.perDay(fr.eur0(PLANTS[id as PlantId].dailyCost))}` : '';
    return `<div class="card ${lv > 0 ? 'owned' : ''} ${lock ? 'locked' : ''}">
      <div class="card-top" ${tip(`${fr.factory.items[id]}|${fr.factory.effects[id]}${more}`)}>${id === 'land' ? ICONS.zone : id === 'drone' ? ICONS.truck : id === 'solar' ? ICONS.sun : id === 'night' ? ICONS.clock : id === 'store' ? ICONS.box : ICONS.factory}<div class="grow"><div class="card-name">${fr.factory.items[id]}</div>
        ${prices.length > 1 ? `<div class="card-lvl">${t.level(lv, prices.length)}${site}</div>` : ''}</div><i class="tip-i">i</i></div>
      <div class="card-text">${fr.factory.tags[id]}</div>${fact ? `<div class="chore">${fact}</div>` : ''}
      <div class="card-foot"><div class="cost">${price === null ? '' : fr.eur0(price)}</div>${action}</div></div>`;
  };
  const drone = FACTORY_ITEMS.filter((i) => i.id === 'drone').map(card).join('');
  const plants = `<div class="section-title">${ICONS.factory}${t.plants}${info(`${t.intro}\n${t.howTo}`)}</div>
    <div class="cards">${FACTORY_ITEMS.filter((i) => i.id !== 'drone').map(card).join('')}</div>`;
  const ways = `<div class="section-title">${ICONS.truck}${t.ways}${info(t.waysTip)}</div>${waysHtml(state)}<div class="cards">${pieces}${drone}</div>`;
  // Once there is a workshop, feeding it comes first.
  return owned(state, 'mill') > 0 ? ways + plants : plants + ways;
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
  on('[data-fdrone]', (b) => { const [m, k] = two(b.dataset.fdrone!); h.droneAt(m as Metal, Number(k)); });
  on('[data-fauto]', (b) => h.autoShip(b.dataset.fauto === '1'));
}
