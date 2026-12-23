import { CATEGORIES, type VehicleKind } from '../data/economy';
import { WEIGHING, type ExcuseId } from '../data/weighing';
import type { GameState, Request, Weighing } from '../state/gameState';
import type { WeatherId } from '../data/look';
import { nextRandom, randRange } from './rng';

/**
 * Odd weights (GDD § 4.6): the scale does not match what the client declared, and they give a reason. Pure rules.
 * The talk itself, and the player's answer, are in reception.ts.
 */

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
    return { excessKg, excuse: pick(state, lies), aboard: 1, cheat: true };
  }
  const reasons = (['rain', 'people', 'tools'] as const).filter((e) => plausible(e, W.honestKg[e][1], r.vehicle, weather, 2));
  const excuse = pick(state, [...reasons]);
  return { excessKg: round(randRange(state, W.honestKg[excuse])), excuse, aboard: excuse === 'people' ? 2 : 1, cheat: false };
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
