import { ARRIVALS, CATEGORIES, DROPOFF, REQUESTS, VEHICLES, type CategoryId, type VehicleKind } from '../data/economy';
import { bookDropoff, freePad } from './dropoffs';
import type { GameState, Request } from '../state/gameState';
import { expectedValuePerKg, drawLot } from './lots';
import { currentPrices } from './market';
import { pickWeighted, randRange, type RngState } from './rng';
import type { ItemId } from '../data/items';
import { REPUTATION } from '../data/progression';
import { arrivalDelayFactor, zoneLimitKg } from './shop';
import { addReputation, tierOf, unlockedCategories, unlockedVehicles } from './reputation';

/**
 * Live client requests (GDD § 4): vehicles arrive at the gate, the player accepts or refuses
 * on the office computer before their patience runs out, accepted vehicles unload one at a time.
 */

const round = (v: number, step: number) => Math.max(step, Math.round(v / step) * step);

/** Builds a request: a lot to buy, or a load whose owner pays an entry fee. */
export function makeRequest(
  state: GameState & RngState, vehicle: VehicleKind, category: CategoryId, id: string, arrivalMin: number,
): Request {
  const c = CATEGORIES[category];
  const nominalKg = round(randRange(state, VEHICLES[vehicle].kg), REQUESTS.roundKg);
  let price: number;
  const kind: Request['kind'] = vehicle === 'hookTruck' ? 'dropoff' : c.kind;
  if (kind === 'dropoff') {
    price = round(nominalKg * DROPOFF.feePerKg * randRange(state, REQUESTS.feeFactor), REQUESTS.roundEur);
  } else if (kind === 'buy') {
    const ev = expectedValuePerKg(category, currentPrices(state.market)) * nominalKg;
    price = round(ev * randRange(state, REQUESTS.priceFactor), REQUESTS.roundEur);
  } else {
    price = round(nominalKg * (c.feePerKg ?? 0) * randRange(state, REQUESTS.feeFactor), REQUESTS.roundEur);
  }
  return {
    id, vehicle, category, kind, nominalKg, price, arrivalMin,
    deadlineMin: arrivalMin + ARRIVALS.patienceMin, status: 'waiting',
  };
}

/** Delay until the next arrival, longer during the lunch lull. */
export function scheduleNextArrival(state: GameState): void {
  const l = ARRIVALS.lull;
  let delay = randRange(state, ARRIVALS.intervalMin);
  if (state.clockMin >= l.fromMin && state.clockMin < l.toMin) delay *= l.factor;
  delay *= tierOf(state.reputation).intervalFactor * arrivalDelayFactor(state);
  state.nextArrivalMin = state.clockMin + delay;
}

/** Vehicles at the gate, answered or not, that have not entered the yard yet. */
export function queued(state: GameState): Request[] {
  return state.requests.filter((r) => r.status === 'waiting' || r.status === 'accepted');
}

export function waitingCount(state: GameState): number {
  return state.requests.filter((r) => r.status === 'waiting').length;
}

/** New client if it's time. Returns it, or null (none due, too late, or queue full → lost). */
export function spawnArrival(state: GameState): Request | null {
  if (state.phase !== 'work' || state.clockMin < state.nextArrivalMin) return null;
  if (state.nextArrivalMin > ARRIVALS.lastArrivalMin) return null;
  scheduleNextArrival(state);
  if (queued(state).length >= ARRIVALS.maxQueue) {
    state.ledger.clients.missed++;
    return null;
  }
  const { vehicle, category } = drawClient(state);
  const req = makeRequest(state, vehicle, category, `d${state.day}-c${++state.requestSeq}`, state.clockMin);
  state.requests.push(req);
  return req;
}

/** Weight table restricted to the reputation's unlocks (GDD § 8.1). */
export function arrivalWeights(state: GameState): Record<VehicleKind, number> {
  const vehicles = unlockedVehicles(state.reputation), cats = unlockedCategories(state.reputation);
  const weights = {} as Record<VehicleKind, number>;
  for (const v of Object.values(VEHICLES)) {
    const anyCat = Object.keys(v.categories).some((c) => cats.has(c as CategoryId));
    weights[v.id] = vehicles.has(v.id) && anyCat ? v.weight : 0;
  }
  weights.hookTruck *= tierOf(state.reputation).hookWeightFactor;
  if (state.clockMin > DROPOFF.lastArrivalMin) weights.hookTruck = 0;
  return weights;
}

function drawClient(state: GameState): { vehicle: VehicleKind; category: CategoryId } {
  const vehicle = pickWeighted(state, arrivalWeights(state));
  const cats = unlockedCategories(state.reputation);
  const table = Object.fromEntries(Object.entries(VEHICLES[vehicle].categories).filter(([c]) => cats.has(c as CategoryId))) as Record<CategoryId, number>;
  return { vehicle, category: pickWeighted(state, table) };
}

/** A buy lot needs the cash; a drop-off needs a free pad. */
export function canAccept(state: GameState, req: Request): boolean {
  if (req.status !== 'waiting') return false;
  if (req.kind === 'buy') return state.money >= req.price;
  if (req.kind === 'dropoff') return freePad(state) >= 0;
  return true;
}

/** Accept: money changes hands now (the player pays a lot, or cashes the entry fee). */
export function acceptRequest(state: GameState, id: string): boolean {
  const r = state.requests.find((x) => x.id === id);
  if (!r || !canAccept(state, r)) return false;
  if (r.kind === 'dropoff' && !bookDropoff(state, r)) return false;
  r.status = 'accepted';
  if (r.kind === 'dropoff') return true;
  if (r.kind === 'buy') {
    state.money -= r.price;
    state.ledger.purchases += r.price;
  } else {
    state.money += r.price;
    state.ledger.fees += r.price;
  }
  return true;
}

export function refuseRequest(state: GameState, id: string): boolean {
  const r = state.requests.find((x) => x.id === id);
  if (!r || r.status !== 'waiting') return false;
  r.status = 'refused';
  state.ledger.clients.refused++;
  return true;
}

/** Clients whose patience ran out leave. Returns them. */
export function expireRequests(state: GameState): Request[] {
  const out: Request[] = [];
  for (const r of state.requests) {
    if (r.status === 'waiting' && state.clockMin >= r.deadlineMin) {
      r.status = 'left';
      state.ledger.clients.left++;
      addReputation(state, REPUTATION.clientLeft);
      out.push(r);
    }
  }
  return out;
}

/**
 * Next accepted vehicle allowed in: none unloading; dumps wait for the zone to be under the saturation
 * threshold, drop-offs (they go to their pad) don't.
 */
export function nextToUnload(state: GameState, zoneKg: number, yardBusy: boolean): Request | null {
  if (yardBusy) return null;
  if (state.requests.some((r) => r.status === 'unloading')) return null;
  const zoneOk = zoneKg <= zoneLimitKg(state);
  return state.requests.find((r) => r.status === 'accepted' && (zoneOk || r.kind === 'dropoff')) ?? null;
}

/** The vehicle starts unloading: the content is drawn now. */
export function startUnloading(state: GameState, id: string): ItemId[] {
  const r = state.requests.find((x) => x.id === id);
  if (!r || r.status !== 'accepted') return [];
  r.status = 'unloading';
  return drawLot(r.category, r.nominalKg, state);
}

export function finishUnloading(state: GameState, id: string): void {
  const r = state.requests.find((x) => x.id === id);
  if (!r || r.status !== 'unloading') return;
  r.status = 'done';
  state.ledger.clients.served++;
  addReputation(state, REPUTATION.served);
}

/** Closing: unanswered clients go away (not counted as lost). */
export function sendAwayWaiting(state: GameState): Request[] {
  const out = state.requests.filter((r) => r.status === 'waiting');
  for (const r of out) r.status = 'refused';
  return out;
}
