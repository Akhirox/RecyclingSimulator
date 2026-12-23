import { CLEAR_DAYS, DAY_EVENTS, EVENT_CHANCE, WEATHER_WEIGHTS, type DayEventDef, type DayEventId } from '../data/dayEvents';
import { FIND_RULES } from '../data/finds';
import { SKILL_EFFECT } from '../data/progress';
import { MATERIAL_IDS } from '../data/materials';
import type { GameState } from '../state/gameState';
import { nextRandom, pickWeighted } from './rng';
import { reputationFee } from './reputation';

/** The day's event and weather (GDD § 3.6), and the factors they and the player's modules put on the rules. */

export function dayEvent(state: GameState): DayEventDef | null {
  return DAY_EVENTS.find((e) => e.id === state.today.event) ?? null;
}

/** Draws the next day's event (never the same twice in a row) and weather. Called at closing, so it can be announced. */
export function drawTomorrow(state: GameState): void {
  const day = state.day + 1;
  let event: DayEventId | null = null;
  if (nextRandom(state) < EVENT_CHANCE) {
    const table: Partial<Record<DayEventId, number>> = {};
    for (const e of DAY_EVENTS) if (day >= e.fromDay && e.id !== state.today.event) table[e.id] = e.weight;
    if (Object.keys(table).length > 0) event = pickWeighted(state, table);
  }
  const weather = day <= CLEAR_DAYS ? 'clear' : pickWeighted(state, WEATHER_WEIGHTS);
  state.tomorrow = { event, weather };
}

/** Price factors of the day: event × dealer module. */
export function refreshBoost(state: GameState): void {
  const dealer = 1 + SKILL_EFFECT.dealerPrice * (state.player.skills.dealer ?? 0);
  const price = dayEvent(state)?.price;
  state.market.boost = {};
  for (const m of MATERIAL_IDS) state.market.boost[m] = dealer * (price?.[m] ?? 1);
}

/** Factor on the clients' fees: event, welcome module, visitors of the collection. */
export function entryFeeFactor(state: GameState): number {
  const owned = Object.values(state.finds.owned).filter((n) => (n ?? 0) > 0).length;
  return (dayEvent(state)?.fee ?? 1)
    * (1 + SKILL_EFFECT.welcomeFee * (state.player.skills.welcome ?? 0))
    * (1 + FIND_RULES.feePerFind * owned)
    * reputationFee(state);
}
