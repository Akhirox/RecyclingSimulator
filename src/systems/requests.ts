import { BASE_ACCESS, CATEGORIES, DROPOFF, ORDERS, REQUESTS, SCHEDULE, VEHICLES, type CategoryId, type VehicleKind } from '../data/economy';
import { UPGRADES } from '../data/shop';
import { bookDropoff, freePad } from './dropoffs';
import type { GameState, OrderOffer, Request } from '../state/gameState';
import { drawLot, drawOnShow, drawTheme, expectedValuePerKg } from './lots';
import { compositesAllowed } from './composites';
import { currentPrices } from './market';
import { pickWeighted, randRange, type RngState } from './rng';
import type { ItemId } from '../data/items';
import { zoneLimitKg } from './shop';
import { dayEvent, entryFeeFactor } from './dayEvents';
import { maybeHideFind } from './finds';
import { dockCount } from './docks';
import { drawWeighings, loadKg } from './weighing';
import { gateRequest } from './reception';
import { reputationClients } from './reputation';

/**
 * Today's vehicles (GDD § 3.2, § 4): the clients are drawn each morning and all come in on their own; the player
 * only has to deal with the waste. Deliveries can be ordered on the computer on top of that, if they want.
 */

const round = (v: number, step: number) => Math.max(step, Math.round(v / step) * step);

/** Vehicles and loads the center takes today: the base ones plus the shop's expansions (GDD § 8.1). */
export function accessOf(state: GameState): { vehicles: Set<VehicleKind>; categories: Set<CategoryId> } {
  const vehicles = new Set(BASE_ACCESS.vehicles), categories = new Set(BASE_ACCESS.categories);
  for (const u of UPGRADES) {
    if ((state.upgrades[u.id] ?? 0) <= 0) continue;
    u.vehicles?.forEach((v) => vehicles.add(v));
    u.categories?.forEach((c) => categories.add(c));
  }
  return { vehicles, categories };
}

/** Clients per day: the base, plus what advertising and the expansions bring. */
export function dailyClientCount(state: GameState): number {
  let n = SCHEDULE.baseClients;
  for (const u of UPGRADES) n += (u.clients ?? 0) * (state.upgrades[u.id] ?? 0);
  return n;
}

/** Arrival weight per vehicle at `atMin`: only what the center takes; no hook-lift truck late in the day. */
export function arrivalWeights(state: GameState, atMin: number): Record<VehicleKind, number> {
  const { vehicles, categories } = accessOf(state);
  const weights = {} as Record<VehicleKind, number>;
  for (const v of Object.values(VEHICLES)) {
    const anyCat = Object.keys(v.categories).some((c) => categories.has(c as CategoryId));
    weights[v.id] = vehicles.has(v.id) && anyCat ? v.weight : 0;
  }
  if (atMin > DROPOFF.lastArrivalMin) weights.hookTruck = 0;
  return weights;
}

/** A client with its load and entry fee (a drop-off for a hook-lift truck). */
export function makeClient(
  state: GameState & RngState, vehicle: VehicleKind, category: CategoryId, id: string, arrivalMin: number,
): Request {
  const nominalKg = round(randRange(state, VEHICLES[vehicle].kg), REQUESTS.roundKg);
  const kind: Request['kind'] = vehicle === 'hookTruck' ? 'dropoff' : 'fee';
  const perKg = kind === 'dropoff' ? DROPOFF.feePerKg : CATEGORIES[category].feePerKg;
  const price = round(nominalKg * perKg * randRange(state, REQUESTS.feeFactor) * entryFeeFactor(state), REQUESTS.roundEur);
  const theme = drawTheme(vehicle, category, state);
  return { id, vehicle, category, ...(theme && { theme }), kind, nominalKg, price, arrivalMin, status: 'scheduled' };
}

/**
 * `n` arrival times spread over the opening hours, thinner at lunch: each lands at random inside its own slot,
 * so the day has no long gap and no pile-up.
 */
export function scheduleTimes(state: GameState, n: number): number[] {
  const S = SCHEDULE, step = 5;
  const weight = (m: number) => (m >= S.lull.fromMin && m < S.lull.toMin ? S.lull.factor : 1);
  let total = 0;
  for (let m = S.firstMin; m < S.lastMin; m += step) total += weight(m) * step;
  const times: number[] = [];
  for (let i = 0; i < n; i++) {
    let left = ((i + randRange(state, i === 0 ? S.firstSlotJitter : S.slotJitter)) / n) * total;
    let m = S.firstMin;
    while (m < S.lastMin && left > weight(m) * step) {
      left -= weight(m) * step;
      m += step;
    }
    times.push(Math.round(Math.min(S.lastMin, m + left / weight(m))));
  }
  return times;
}

/** The day's clients, drawn in the morning. */
export function drawSchedule(state: GameState): Request[] {
  const { categories } = accessOf(state);
  const n = Math.max(1, dailyClientCount(state) + reputationClients(state) + (dayEvent(state)?.clients ?? 0));
  const list = scheduleTimes(state, n).map((t) => {
    const vehicle = pickWeighted(state, arrivalWeights(state, t));
    const table = Object.fromEntries(Object.entries(VEHICLES[vehicle].categories)
      .filter(([c]) => categories.has(c as CategoryId))) as Record<CategoryId, number>;
    return makeClient(state, vehicle, pickWeighted(state, table), `d${state.day}-c${++state.requestSeq}`, t);
  });
  drawWeighings(state, list);
  return list;
}

/** The deliveries on offer on the computer today. */
export function drawOrders(state: GameState): OrderOffer[] {
  const { categories } = accessOf(state);
  const types = ORDERS.types.filter((o) => categories.has(o.category));
  const prices = currentPrices(state.market);
  const out: OrderOffer[] = [];
  for (let i = 0; i < ORDERS.perDay && types.length > 0; i++) {
    const o = types[Math.floor(randRange(state, [0, types.length - 1e-9]))];
    const nominalKg = round(randRange(state, o.kg), REQUESTS.roundKg);
    const value = expectedValuePerKg(o.category, prices) * nominalKg;
    out.push({
      id: `d${state.day}-o${i + 1}`, vehicle: o.vehicle, category: o.category, nominalKg,
      price: round(value * randRange(state, ORDERS.priceFactor), REQUESTS.roundEur),
      delayMin: Math.round(randRange(state, ORDERS.delayMin)),
      ordered: false,
    });
  }
  return out;
}

export function canOrder(state: GameState, offer: OrderOffer): boolean {
  return state.phase === 'work' && !offer.ordered && state.money >= offer.price && state.clockMin <= ORDERS.lastOrderMin;
}

/** Orders a delivery: paid now, it comes on the road after its delay. */
export function placeOrder(state: GameState, offerId: string): Request | null {
  const o = state.orders.find((x) => x.id === offerId);
  if (!o || !canOrder(state, o)) return null;
  o.ordered = true;
  state.money -= o.price;
  state.ledger.purchases += o.price;
  const req: Request = {
    id: o.id, vehicle: o.vehicle, category: o.category, kind: 'order', nominalKg: o.nominalKg, price: o.price,
    arrivalMin: state.clockMin + o.delayMin, status: 'scheduled',
  };
  state.requests.push(req);
  return req;
}

/** Vehicles on the road at the gate. */
export function queuedCount(state: GameState): number {
  return state.requests.filter((r) => r.status === 'queued').length;
}

/** Vehicles still to come or to unload today. */
export function pendingRequests(state: GameState): Request[] {
  return state.requests.filter((r) => r.status !== 'done');
}

/**
 * Vehicles due now come onto the road. With the queue full, they come a bit later. Returns the new arrivals.
 * A client pays their entry fee only when they unload: one turned away at closing (zone full) pays nothing.
 */
export function spawnArrivals(state: GameState): Request[] {
  if (state.phase !== 'work') return [];
  const out: Request[] = [];
  for (const r of state.requests) {
    if (r.status !== 'scheduled' || state.clockMin < r.arrivalMin) continue;
    if (queuedCount(state) >= SCHEDULE.maxQueue) {
      r.arrivalMin = state.clockMin + SCHEDULE.retryMin;
      continue;
    }
    r.status = 'queued';
    r.onShow = drawOnShow(r, state, compositesAllowed(state));
    out.push(r);
  }
  return out;
}

/**
 * Next vehicle to roll onto the weighbridge, in arrival order (GDD § 4.6): one that will have somewhere to go, so that
 * the bridge is not held up. A drop-off needs a free pad; a load needs a dock under the saturation threshold, counting
 * what is being dumped there. `canCome`: whether the road to the bridge is clear; if not yet, nobody jumps the queue.
 */
export function nextToGate(state: GameState, zoneKg: number[], canCome: (r: Request) => boolean = () => true): Request | null {
  if (state.phase !== 'work' || gateRequest(state)) return null;
  const limit = zoneLimitKg(state);
  const room = zoneKg.slice(0, dockCount(state)).some((kg, i) => kg + state.requests.reduce(
    (a, r) => a + (r.status === 'unloading' && r.kind !== 'dropoff' && (r.dock ?? 0) === i ? loadKg(r) : 0), 0) <= limit);
  let next: Request | null = null;
  for (const r of state.requests) {
    if (r.status !== 'queued' || (next && r.arrivalMin >= next.arrivalMin)) continue;
    if (r.kind === 'dropoff' ? freePad(state) >= 0 : room) next = r;
  }
  return next && canCome(next) ? next : null;
}

/** The vehicle may go to a dock: let in on the weighbridge. (On the road, `canGo` says no: it has to be weighed first.) */
const mayGoIn = (r: Request) => r.status === 'queued' || (r.status === 'gate' && r.gate?.stage === 'accepted');

/**
 * Next vehicle allowed in, in arrival order, and the dock it goes to: a dump needs a dock under the saturation
 * threshold (`zoneKg`: what lies on each) where nobody is unloading, the emptiest first; a drop-off needs a free pad.
 * `canGo`: whether the road there is clear (`dock` null: to the pad `pad`).
 */
export function nextToUnload(
  state: GameState, zoneKg: number[], canGo: (r: Request, dock: number | null, pad: number) => boolean = () => true,
): { request: Request; dock: number | null } | null {
  const limit = zoneLimitKg(state), pad = freePad(state);
  const docks = zoneKg.slice(0, dockCount(state)).map((kg, i) => ({ kg, i }))
    .filter((d) => d.kg <= limit && !state.requests.some((r) => r.status === 'unloading' && r.kind !== 'dropoff' && (r.dock ?? 0) === d.i))
    .sort((a, b) => a.kg - b.kg || a.i - b.i);
  for (const r of state.requests) {
    if (!mayGoIn(r)) continue;
    if (r.kind === 'dropoff') {
      if (pad >= 0 && canGo(r, null, pad)) return { request: r, dock: null };
      continue;
    }
    for (const d of docks) if (canGo(r, d.i, -1)) return { request: r, dock: d.i };
  }
  return null;
}

/**
 * The vehicle starts unloading (on unloading dock `dock`): the content is drawn now (a drop-off books its pad), a
 * client pays their fee.
 */
export function startUnloading(state: GameState, id: string, dock = 0): ItemId[] {
  const r = state.requests.find((x) => x.id === id);
  if (!r || !mayGoIn(r)) return [];
  if (r.kind === 'dropoff' && !bookDropoff(state, r)) return [];
  r.status = 'unloading';
  if (r.kind !== 'dropoff') r.dock = dock;
  if (r.kind === 'fee') {
    state.money += r.price;
    state.ledger.fees += r.price;
  }
  return maybeHideFind(state, drawLot(r.category, loadKg(r), state, compositesAllowed(state), r.theme, r.onShow));
}

export function finishUnloading(state: GameState, id: string): void {
  const r = state.requests.find((x) => x.id === id);
  if (!r || r.status !== 'unloading') return;
  r.status = 'done';
  if (r.kind !== 'order') state.ledger.clients.served++;
}
