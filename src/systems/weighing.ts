import { CATEGORIES, type VehicleKind } from '../data/economy';
import { WEIGHING, type ExcuseId } from '../data/weighing';
import type { GameState, Request, Weighing } from '../state/gameState';
import type { WeatherId } from '../data/look';
import { nextRandom, randRange } from './rng';
import { addReputation } from './reputation';
import { addXp } from './progress';

/** Weighbridge checks (GDD § 4.6): the weight does not match, the client gives a reason, the player judges. Pure rules. */

/** Whether the reason given holds up: everything it takes is on the screen or in the sky. */
export function plausible(excuse: ExcuseId, excessKg: number, vehicle: VehicleKind, weather: WeatherId, aboard: number): boolean {
  switch (excuse) {
    case 'rain': return weather === 'rain';
    case 'people': return aboard > 1 && excessKg <= WEIGHING.peopleMaxKg;
    case 'tools': return WEIGHING.workVehicles.includes(vehicle) && excessKg <= WEIGHING.toolsMaxKg;
    case 'scale': return false;
  }
}

const round = (kg: number) => Math.max(WEIGHING.roundKg, Math.round(kg / WEIGHING.roundKg) * WEIGHING.roundKg);
const pick = <T>(state: GameState, list: T[]): T => list[Math.min(list.length - 1, Math.floor(nextRandom(state) * list.length))];

/** An odd weight for this client. */
export function makeWeighing(state: GameState, r: Pick<Request, 'vehicle' | 'nominalKg'>): Weighing {
  const W = WEIGHING, weather = state.today.weather;
  if (nextRandom(state) < W.cheatShare) {
    const excessKg = round(Math.max(W.cheatMinKg, r.nominalKg * randRange(state, W.cheatExtra)));
    const lies = (['rain', 'people', 'tools', 'scale'] as ExcuseId[]).filter((e) => !plausible(e, excessKg, r.vehicle, weather, 1));
    return { excessKg, excuse: pick(state, lies), aboard: 1, cheat: true, stage: 'road', leftS: W.waitS };
  }
  const reasons = (['rain', 'people', 'tools'] as const).filter((e) => plausible(e, W.honestKg[e][1], r.vehicle, weather, 2));
  const excuse = pick(state, [...reasons]);
  return { excessKg: round(randRange(state, W.honestKg[excuse])), excuse, aboard: excuse === 'people' ? 2 : 1, cheat: false, stage: 'road', leftS: W.waitS };
}

/** Morning: a few of the day's clients have an odd weight. A cheat's hidden waste really is in the load. */
export function drawWeighings(state: GameState, requests: Request[]): void {
  const W = WEIGHING;
  if (state.day < W.fromDay) return;
  const paying = requests.filter((r) => r.kind === 'fee' && !W.exempt.includes(r.vehicle));
  let n = 0;
  for (const [i, r] of paying.entries()) {
    if (n >= W.maxPerDay) break;
    const first = state.day === W.fromDay && i === Math.min(1, paying.length - 1);
    if (!first && nextRandom(state) >= W.chance) continue;
    r.weighing = makeWeighing(state, r);
    n++;
  }
}

/** What the client really brings (kg). */
export function loadKg(r: Request): number {
  return r.nominalKg + (r.weighing?.cheat ? r.weighing.excessKg : 0);
}

/** Supplement asked if the player bills the difference (€). */
export function supplement(r: Request): number {
  if (!r.weighing) return 0;
  return Math.max(WEIGHING.minEur, Math.round(r.weighing.excessKg * CATEGORIES[r.category].feePerKg * WEIGHING.billFactor));
}

/** The client waiting on the bridge for an answer. */
export function askedRequest(state: GameState): Request | null {
  return state.requests.find((r) => r.weighing?.stage === 'asked') ?? null;
}

/** The vehicle must stop on the bridge. */
export function mustStop(r: Request | undefined): boolean {
  return !!r?.weighing && r.weighing.stage !== 'done';
}

export type WeighResult = { kind: 'billedCheat' | 'billedHonest' | 'trustedHonest' | 'fooled' | 'left'; eur: number; rep: number; right: boolean };

/** The player's answer: bill the difference, or let the client pass. `auto`: by the checking gantry (no reward for judging). */
export function answerWeighing(state: GameState, id: string, bill: boolean, auto = false): WeighResult | null {
  const r = state.requests.find((x) => x.id === id), w = r?.weighing;
  if (!r || !w || w.stage !== 'asked') return null;
  w.stage = 'done';
  const eur = bill ? supplement(r) : !w.cheat ? WEIGHING.tipEur : 0;
  const right = bill === w.cheat;
  let rep = bill ? (w.cheat ? WEIGHING.rep.billCheat : WEIGHING.rep.billHonest) : !w.cheat ? WEIGHING.rep.trustHonest : 0;
  if (auto) rep = Math.min(rep, 1);
  state.money += eur;
  state.ledger.fees += eur;
  if (right && !auto) addXp(state, WEIGHING.xp);
  addReputation(state, rep);
  return { kind: bill ? (w.cheat ? 'billedCheat' : 'billedHonest') : w.cheat ? 'fooled' : 'trustedHonest', eur, rep, right };
}

/** Time passes for the client on the bridge (`onBridge`: stopped there). Returns the outcome if it is settled without the player. */
export function tickWeighing(state: GameState, r: Request, dt: number): WeighResult | 'asked' | null {
  const w = r.weighing;
  if (!w || w.stage === 'done') return null;
  if (w.stage === 'road') {
    w.stage = 'asked';
    w.leftS = WEIGHING.waitS;
    return 'asked';
  }
  w.leftS -= dt;
  if ((state.upgrades.gantry ?? 0) > 0 && w.leftS < WEIGHING.waitS - WEIGHING.gantryS) return answerWeighing(state, r.id, w.cheat, true);
  if (w.leftS > 0) return null;
  w.stage = 'done';
  return { kind: 'left', eur: 0, rep: 0, right: false };
}
