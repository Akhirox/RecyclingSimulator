import { extractorLinks, openIntake } from './metalFlow';
import { FACTORY, FACTORY_ITEMS, FACTORY_SITE, METALS, PLANTS, PLANT_IDS, PRODUCTS, STAGES, type FactoryItem, type Metal, type PlantId, type Product, type Stage } from '../data/factory';
import { DAY, MARKET } from '../data/economy';
import { MATERIALS } from '../data/materials';
import { XP } from '../data/progress';
import type { BinState, FactoryLoad, FactoryOrder, GameState } from '../state/gameState';
import { binSale } from './containers';
import { currentPrices } from './market';
import { addXp, bumpStat, levelInfo } from './progress';
import { nextRandom, pickWeighted, randRange } from './rng';

/** The refinery (GDD § 14): buying, transport, batches, casting, sales and orders. Pure rules. */

export type FactoryEvent =
  | { type: 'built'; plant: PlantId }
  | { type: 'picked'; metal: Metal; kg: number }
  | { type: 'dropped'; metal: Metal; kg: number }
  /** Metal handed over at the intake, by belt or by cart. */
  | { type: 'fed'; metal: Metal; kg: number }
  | { type: 'batch'; plant: PlantId; metal: Metal; kg: number }
  | { type: 'shipped'; eur: number; kg: number; orders: number };

const EPS = 1e-6;

// ---- Buying ----------------------------------------------------------------------------------------------------------

export const itemDef = (id: FactoryItem) => FACTORY_ITEMS.find((i) => i.id === id)!;
export const owned = (state: GameState, id: FactoryItem): number => state.factory.owned[id];
export const nextFactoryPrice = (state: GameState, id: FactoryItem): number | null => itemDef(id).prices[owned(state, id)] ?? null;

/** What is missing before this can be bought: another one first, or a level. */
export function factoryLock(state: GameState, id: FactoryItem): { item: FactoryItem } | { level: number } | null {
  const d = itemDef(id);
  if (d.requires && owned(state, d.requires) === 0) return { item: d.requires };
  if (owned(state, id) === 0 && !state.sandbox && levelInfo(state.player.xp).level < d.level) return { level: d.level };
  return null;
}

export function canBuyFactory(state: GameState, id: FactoryItem): boolean {
  const p = nextFactoryPrice(state, id);
  return p !== null && state.money >= p && !factoryLock(state, id) && (state.phase === 'work' || state.phase === 'evening');
}

export function buyFactory(state: GameState, id: FactoryItem): boolean {
  if (!canBuyFactory(state, id)) return false;
  state.money -= nextFactoryPrice(state, id)!;
  state.factory.owned[id]++;
  // A new workshop is built under the player's eyes, or overnight. A better one keeps working.
  if (isPlant(id) && state.factory.owned[id] === 1) state.factory.plants[id].buildLeft = state.phase === 'work' ? FACTORY.buildS : 0;
  if (id === 'mill' && state.factory.owned.mill === 1) {
    openIntake(state);
    if (state.factory.orders.length === 0) drawFactoryOrders(state);
  }
  return true;
}

const isPlant = (id: FactoryItem): id is PlantId => id in PLANTS;

/** Bought and standing. */
export const isBuilt = (state: GameState, id: PlantId): boolean => owned(state, id) > 0 && state.factory.plants[id].buildLeft <= 0;
export const plantSpeed = (state: GameState, id: PlantId): number => FACTORY.speed[Math.max(0, owned(state, id) - 1)];

/** Time of a batch (s) at the workshop's level. */
export const batchS = (state: GameState, id: PlantId, kg: number): number => (PLANTS[id].setupS + kg / PLANTS[id].kgPerS) / plantSpeed(state, id);

/** What a workshop makes at full pace (kg per real minute). */
export const plantRate = (state: GameState, id: PlantId): number => (PLANTS[id].batchKg / batchS(state, id, PLANTS[id].batchKg)) * 60;

// ---- Store -----------------------------------------------------------------------------------------------------------

const total = (r: Record<Metal, number>) => METALS.reduce((a, m) => a + r[m], 0);

export const storeCapacity = (state: GameState): number => FACTORY.storeKg[owned(state, 'store')];

/** Everything on the site: in store, in the machines, on the drone, waiting for the truck (kg). */
export function factoryKg(state: GameState): number {
  const f = state.factory;
  return STAGES.reduce((a, s) => a + total(f.stock[s]), 0)
    + PLANT_IDS.reduce((a, p) => a + (f.plants[p].batch?.kg ?? 0), 0)
    + (f.drone?.kg ?? 0) + f.loads.reduce((a, l) => a + l.kg, 0);
}

/** The workshop that uses a product here, if one is there and takes this metal. */
export function consumer(state: GameState, stage: Stage, metal: Metal): PlantId | null {
  const id = PLANT_IDS.find((p) => PLANTS[p].from === stage)!;
  return id && isBuilt(state, id) && state.factory.plants[id].on && state.factory.plants[id].takes[metal] ? id : null;
}

// ---- Drone -----------------------------------------------------------------------------------------------------------

/** Room left for a metal waiting to be ground (kg): in the store, and in its own share of it. */
export function rawRoom(state: GameState, metal: Metal): number {
  const cap = storeCapacity(state);
  return Math.max(0, Math.min(cap - factoryKg(state), cap * FACTORY.rawShare - state.factory.stock.raw[metal]));
}

/** The refinery wants this metal now, at least `kg` of it. */
export function wanted(state: GameState, metal: string, kg: number): metal is Metal {
  return metal !== 'waste' && state.factory.feed[metal as Metal] && consumer(state, 'raw', metal as Metal) !== null && rawRoom(state, metal as Metal) >= kg;
}

/** This metal goes to the refinery by itself: its bins are not for the collection truck, unless the store is full. */
export function feedsFactory(state: GameState, metal: string): metal is Metal {
  return wanted(state, metal, FACTORY.drone.minKg[metal as Metal])
    && (owned(state, 'drone') > 0 || extractorLinks(state).some((l) => state.bins.find((b) => b.id === l.binId)!.accepts === metal));
}

/** Takes good metal out of a bin (kg), impurities thrown away with their share of it. */
function takeGood(state: GameState, bin: BinState, upTo: number): number {
  const good = goodKg(state, bin), kg = Math.max(0, Math.min(good, upTo));
  if (kg <= EPS) return 0;
  for (const m of Object.keys(bin.contents) as (keyof typeof bin.contents)[]) bin.contents[m] *= 1 - kg / good;
  return kg;
}

/** Bin outlet: presses one bale out of a bin. Null if the refinery does not want it, or there is not enough. */
export function takeBale(state: GameState, binId: string): Metal | null {
  const bin = state.bins.find((b) => b.id === binId);
  if (!bin || bin.accepts === 'waste') return null;
  const kg = FACTORY.bale.kg[bin.accepts];
  if (!wanted(state, bin.accepts, kg) || goodKg(state, bin) < kg) return null;
  takeGood(state, bin, kg);
  return bin.accepts;
}

/**
 * An item reaches the intake: its metal goes in store. False if there is no room for it. A bale was counted as recycled
 * when it entered its bin; an item straight from the sorting line is now.
 */
export function feedIntake(state: GameState, metal: Metal, kg: number, bale: boolean): boolean {
  if (storeCapacity(state) - factoryKg(state) < kg) return false;
  state.factory.stock.raw[metal] += kg;
  if (!bale) for (const t of [state.recycling, state.ledger.recycling]) {
    t.totalKg += kg;
    t.recycledKg += kg;
  }
  return true;
}

/** What the bin outlets bring without their belts being played (night shift, economy model). `acc`: time since each one's last bale. */
export function haul(state: GameState, links: { id: string; binId: string; speed: number }[], dt: number, acc: Map<string, number>): void {
  for (const l of links) {
    const t = (acc.get(l.id) ?? 0) + dt * l.speed;
    if (t < FACTORY.bale.everyS) { acc.set(l.id, t); continue; }
    const m = takeBale(state, l.binId);
    if (m) state.factory.stock.raw[m] += FACTORY.bale.kg[m];
    acc.set(l.id, m ? t - FACTORY.bale.everyS : FACTORY.bale.everyS);
  }
}

// ---- Hand cart -------------------------------------------------------------------------------------------------------

export const cartKg = (state: GameState): number => (state.factory.cart ? total(state.factory.cart.load) : 0);

/** What the cart could take from a bin now (kg). */
export function cartCanLoad(state: GameState, binId: string): number {
  const bin = state.bins.find((b) => b.id === binId);
  if (!state.factory.cart || !bin || bin.accepts === 'waste') return 0;
  const kg = Math.min(goodKg(state, bin), FACTORY.cart.kg - cartKg(state));
  return kg >= 1 ? kg : 0;
}

export function loadCart(state: GameState, binId: string): number {
  const most = cartCanLoad(state, binId), bin = state.bins.find((b) => b.id === binId);
  if (most <= 0 || !bin) return 0;
  const kg = takeGood(state, bin, most);
  state.factory.cart!.load[bin.accepts as Metal] += kg;
  return kg;
}

/** Empties the cart into the intake, as far as there is room. */
export function emptyCart(state: GameState): { metal: Metal; kg: number }[] {
  const c = state.factory.cart, out: { metal: Metal; kg: number }[] = [];
  if (!c) return out;
  for (const m of METALS) {
    const kg = Math.min(c.load[m], storeCapacity(state) - factoryKg(state));
    if (kg <= EPS) continue;
    c.load[m] -= kg;
    state.factory.stock.raw[m] += kg;
    out.push({ metal: m, kg });
  }
  return out;
}

/** Good metal a bin would give (kg): impurities spoil some of it, as they do for a sale. */
function goodKg(state: GameState, bin: BinState): number {
  const s = binSale(bin, currentPrices(state.market));
  return s.correctKg * s.multiplier;
}

function sendDrone(state: GameState): void {
  const f = state.factory;
  if (f.owned.drone === 0) return;
  // The fullest bin first, so that none overflows.
  let best: BinState | null = null, fill = 0;
  for (const b of state.bins) {
    const min = FACTORY.drone.minKg[b.accepts as Metal];
    if (!wanted(state, b.accepts, min) || goodKg(state, b) < min) continue;
    const k = b.contents[b.accepts] / b.capacityKg;
    if (k < f.droneAt[b.accepts]) continue;
    if (k > fill) { fill = k; best = b; }
  }
  if (best) f.drone = { binId: best.id, metal: best.accepts as Metal, kg: 0, left: FACTORY.drone.tripS, picked: false };
}

/** The drone is over the bin: takes a load, impurities thrown away with their share of the metal. */
function pick(state: GameState): number {
  const d = state.factory.drone!, bin = state.bins.find((b) => b.id === d.binId);
  d.picked = true;
  if (!bin) return 0;
  return (d.kg = takeGood(state, bin, Math.min(rawRoom(state, d.metal), FACTORY.drone.loadKg[state.factory.owned.drone])));
}

function dropLoad(state: GameState): FactoryEvent | null {
  const f = state.factory, d = f.drone!;
  f.drone = null;
  if (d.kg <= EPS) return null;
  f.stock.raw[d.metal] += d.kg;
  return { type: 'dropped', metal: d.metal, kg: d.kg };
}

// ---- Workshops -------------------------------------------------------------------------------------------------------

function startBatch(state: GameState, id: PlantId): void {
  const p = state.factory.plants[id], def = PLANTS[id], from = state.factory.stock[def.from];
  if (!p.on || p.batch) return;
  const metal = METALS.find((m) => p.takes[m] && from[m] >= FACTORY.minBatchKg);
  if (!metal) return;
  const kg = Math.min(def.batchKg, from[metal]), totalS = batchS(state, id, kg);
  from[metal] -= kg;
  p.batch = { metal, kg, totalS, left: totalS };
}

function endBatch(state: GameState, id: PlantId): FactoryEvent {
  const f = state.factory, b = f.plants[id].batch!;
  f.plants[id].batch = null;
  f.stock[PLANTS[id].to][b.metal] += b.kg;
  state.ledger.factory.energy += b.kg * PLANTS[id].energyPerKg * energyFactor(state);
  bumpStat(state, 'refinedKg', b.kg);
  return { type: 'batch', plant: id, metal: b.metal, kg: b.kg };
}

const energyFactor = (state: GameState) => (owned(state, 'solar') > 0 ? 1 - FACTORY.solarShare : 1);

/** Casting: how hot the metal is (0..1) once it can be poured, or null. */
export function pourHeat(state: GameState): number | null {
  const b = state.factory.plants.foundry.batch, W = FACTORY.pour.windowS;
  return isBuilt(state, 'foundry') && b && b.left <= Math.min(W, b.totalS) ? 1 - b.left / Math.min(W, b.totalS) : null;
}

export interface Pour { result: 'cold' | 'perfect' | 'hot'; eur: number; xp: number }

/** The player pours. In the green, the batch pays a bonus at once. */
export function pour(state: GameState): Pour | null {
  const heat = pourHeat(state), b = state.factory.plants.foundry.batch;
  if (heat === null || !b || state.phase !== 'work') return null;
  const P = FACTORY.pour, ok = heat >= P.from && heat <= P.to;
  b.left = 0;
  if (!ok) return { result: heat < P.from ? 'cold' : 'hot', eur: 0, xp: 0 };
  const eur = Math.max(1, Math.round(b.kg * basePrice('cast', b.metal) * P.bonusShare));
  state.money += eur;
  state.ledger.bonuses += eur;
  bumpStat(state, 'pours', 1);
  return { result: 'perfect', eur, xp: addXp(state, P.xp) };
}

// ---- Selling ---------------------------------------------------------------------------------------------------------

export const basePrice = (stage: Product, metal: Metal): number => MATERIALS[metal].basePricePerKg * FACTORY.value[stage][metal];

/** Price per kg now: follows the metal's market, and falls as this product is sold. */
export function productPrice(state: GameState, stage: Product, metal: Metal): number {
  const m = state.market;
  return basePrice(stage, metal) * m.drift[metal] * (m.boost?.[metal] ?? 1) * Math.exp(-state.factory.pressure[stage][metal] / FACTORY.sensitivityKg[metal]);
}

/** Exact revenue of selling `kg` now. */
export function productRevenue(state: GameState, stage: Product, metal: Metal, kg: number): number {
  const S = FACTORY.sensitivityKg[metal];
  return productPrice(state, stage, metal) * S * (1 - Math.exp(-kg / S));
}

/** Sells the whole stock of a product: a truck comes for it, and pays when it leaves. */
export function shipProduct(state: GameState, stage: Product, metal: Metal): FactoryLoad | null {
  const f = state.factory, kg = f.stock[stage][metal];
  if (state.phase !== 'work' || kg < 0.5) return null;
  const load: FactoryLoad = { stage, metal, kg, eur: productRevenue(state, stage, metal, kg) };
  f.pressure[stage][metal] += kg;
  f.stock[stage][metal] = 0;
  f.loads.push(load);
  return load;
}

export function canDeliver(state: GameState, o: FactoryOrder): boolean {
  return state.phase === 'work' && state.factory.stock[o.stage][o.metal] >= o.kg - EPS;
}

export function deliverOrder(state: GameState, id: string): FactoryOrder | null {
  const f = state.factory, o = f.orders.find((x) => x.id === id);
  if (!o || !canDeliver(state, o)) return null;
  f.orders = f.orders.filter((x) => x !== o);
  f.stock[o.stage][o.metal] = Math.max(0, f.stock[o.stage][o.metal] - o.kg);
  f.loads.push({ stage: o.stage, metal: o.metal, kg: o.kg, eur: o.eur, order: { client: o.client, xp: o.xp } });
  return o;
}

/** Products nothing here uses any further, ready to be sold. */
export function readyGoods(state: GameState): { stage: Product; metal: Metal; kg: number }[] {
  return PRODUCTS.flatMap((stage) => METALS.filter((m) => state.factory.stock[stage][m] >= 1 && consumer(state, stage, m) === null)
    .map((metal) => ({ stage, metal, kg: state.factory.stock[stage][metal] })));
}

function autoShip(state: GameState): void {
  const f = state.factory;
  if (!f.autoShip || f.truck || f.loads.length > 0) return;
  // What the orders ask for stays here.
  const ready = readyGoods(state).filter((g) => !f.orders.some((o) => o.stage === g.stage && o.metal === g.metal));
  const kg = ready.reduce((a, g) => a + g.kg, 0);
  if (kg >= FACTORY.autoShip.kg || (kg >= 5 && state.clockMin >= DAY.endMin - FACTORY.autoShip.beforeCloseMin)) for (const g of ready) shipProduct(state, g.stage, g.metal);
}

/** The truck leaves with everything: paid. */
function payLoads(state: GameState): FactoryEvent | null {
  const f = state.factory;
  if (f.loads.length === 0) return null;
  let eur = 0, kg = 0, orders = 0;
  for (const l of f.loads) {
    eur += l.eur;
    kg += l.kg;
    if (l.order) { orders++; addXp(state, l.order.xp); }
  }
  f.loads = [];
  state.money += eur;
  state.ledger.factory.sales += eur;
  state.ledger.factory.kg += kg;
  addXp(state, eur * XP.perEuroSold);
  bumpStat(state, 'soldEur', eur);
  bumpStat(state, 'orders', orders);
  return { type: 'shipped', eur, kg, orders };
}

function tickTruck(state: GameState, dt: number): FactoryEvent | null {
  const f = state.factory, T = FACTORY.truck;
  if (!f.truck) {
    if (f.loads.length > 0) f.truck = { phase: 'come', left: T.comeS };
    return null;
  }
  f.truck.left -= dt;
  if (f.truck.left > 0) return null;
  if (f.truck.phase === 'come') f.truck = { phase: 'load', left: T.loadS };
  else if (f.truck.phase === 'load') {
    f.truck = { phase: 'leave', left: T.leaveS };
    return payLoads(state);
  } else f.truck = null;
  return null;
}

// ---- Orders ----------------------------------------------------------------------------------------------------------

/** Morning: late orders are gone, new ones come in for what is made here. */
export function drawFactoryOrders(state: GameState): void {
  const f = state.factory, O = FACTORY.orders;
  f.orders = f.orders.filter((o) => o.deadlineDay >= state.day);
  const made = PLANT_IDS.filter((p) => owned(state, p) > 0).map((p) => PLANTS[p].to).reverse();
  if (made.length === 0) return;
  const weights = Object.fromEntries(made.map((s, i) => [s, i === 0 ? O.best : i === 1 ? O.second : O.other])) as Record<Product, number>;
  for (let i = f.orders.length; i < O.count; i++) {
    if (nextRandom(state) > O.chance) continue;
    const stage = pickWeighted(state, weights), metal = pickWeighted(state, O.metals), plant = PLANT_IDS.find((p) => PLANTS[p].to === stage)!;
    const step = O.roundKg[metal], kg = Math.max(step, Math.round((randRange(state, O.kg[metal]) * Math.sqrt(plantSpeed(state, plant))) / step) * step);
    const eur = Math.round((kg * basePrice(stage, metal) * O.priceFactor) / 5) * 5;
    f.orders.push({
      id: `f${++f.seq}`, client: Math.floor(nextRandom(state) * O.clientCount), stage, metal, kg, eur,
      xp: Math.round(eur * O.xpPerEur), deadlineDay: state.day + Math.round(randRange(state, O.days)) - 1,
    });
  }
}

// ---- Time ------------------------------------------------------------------------------------------------------------

/** One step of the refinery. The caller decides when it runs (the working day, the night shift). */
export function tickFactory(state: GameState, dt: number): FactoryEvent[] {
  const f = state.factory, out: FactoryEvent[] = [];
  if (f.owned.land === 0) return out;
  for (const id of PLANT_IDS) {
    const p = f.plants[id];
    if (p.buildLeft > 0) {
      p.buildLeft = Math.max(0, p.buildLeft - dt);
      if (p.buildLeft === 0) out.push({ type: 'built', plant: id });
      continue;
    }
    if (f.owned[id] === 0) continue;
    if (p.batch && p.on) {
      p.batch.left -= dt;
      if (p.batch.left <= 0) out.push(endBatch(state, id));
    }
    startBatch(state, id);
  }
  if (f.drone) {
    const d = f.drone;
    d.left -= dt;
    if (!d.picked && d.left <= FACTORY.drone.tripS * (1 - FACTORY.drone.pickAt)) {
      const kg = pick(state);
      if (kg > 0) out.push({ type: 'picked', metal: d.metal, kg });
    }
    if (d.left <= 0) {
      const e = dropLoad(state);
      if (e) out.push(e);
    }
  } else sendDrone(state);
  autoShip(state);
  const e = tickTruck(state, dt);
  if (e) out.push(e);
  return out;
}

/** Closing time: what was sold is paid, the drone comes home, the building sites are finished overnight. */
export function closeFactory(state: GameState): void {
  const f = state.factory;
  payLoads(state);
  f.truck = null;
  if (f.drone) dropLoad(state);
  for (const id of PLANT_IDS) f.plants[id].buildLeft = 0;
}

/** Electricity and upkeep of the day (€). */
export function factoryDailyCost(state: GameState): number {
  const fixed = PLANT_IDS.reduce((a, p) => a + (owned(state, p) > 0 ? PLANTS[p].dailyCost : 0), 0) * energyFactor(state);
  return fixed + owned(state, 'store') * FACTORY.storeDailyCost + state.ledger.factory.energy;
}

/** A new morning: prices recover, orders come in, the night shift has worked. Returns what it made (kg per product). */
export function factoryMorning(state: GameState): Partial<Record<Product, number>> {
  const f = state.factory, made: Partial<Record<Product, number>> = {};
  if (f.owned.land === 0) return made;
  for (const s of PRODUCTS) for (const m of METALS) f.pressure[s][m] *= MARKET.nightlyPressureDecay;
  if (f.owned.night > 0) {
    // Nobody ships at night.
    const auto = f.autoShip;
    f.autoShip = false;
    const links = extractorLinks(state), acc = new Map<string, number>();
    for (let t = 0; t < FACTORY.nightS; t += 0.5, haul(state, links, 0.5, acc)) for (const e of tickFactory(state, 0.5)) if (e.type === 'batch') made[PLANTS[e.plant].to] = (made[PLANTS[e.plant].to] ?? 0) + e.kg;
    f.autoShip = auto;
  }
  drawFactoryOrders(state);
  return made;
}

/** The refinery's part of the yard kept free, once the land is bought. */
export const factoryNoBuild = (state: GameState) => [
  ...(owned(state, 'land') > 0 ? [FACTORY_SITE.gate.noBuild] : []), ...(owned(state, 'mill') > 0 ? [FACTORY_SITE.intake.noBuild] : []),
];
