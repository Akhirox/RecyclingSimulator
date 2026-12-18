import { OBJECTIVES, REPUTATION, type ObjectiveDef, type ObjectiveKind } from '../data/progression';
import type { MaterialId } from '../data/materials';
import type { GameState, Objective } from '../state/gameState';
import { addReputation, levelOf, recyclingRate, tierOf } from './reputation';
import { pickWeighted } from './rng';

/** Daily objectives (GDD § 8.2). */

const defOf = (o: Objective): ObjectiveDef => OBJECTIVES.defs.find((d) => d.kind === o.kind)!;

/** Draws the day's objectives (all different), scaled to the reputation level. */
export function drawObjectives(state: GameState): Objective[] {
  const lv = levelOf(state.reputation);
  const reward = Math.round(OBJECTIVES.reward * tierOf(state.reputation).rewardFactor);
  const pool = Object.fromEntries(OBJECTIVES.defs.map((d) => [d.kind, d.weight])) as Record<string, number>;
  const out: Objective[] = [];
  while (out.length < OBJECTIVES.perDay && Object.keys(pool).length > 0) {
    const kind = pickWeighted(state, pool) as ObjectiveKind;
    delete pool[kind];
    const def = OBJECTIVES.defs.find((d) => d.kind === kind)!;
    let target = def.target[lv - 1];
    let material: MaterialId | undefined;
    if (kind === 'sell') {
      material = pickWeighted(state, Object.fromEntries(Object.keys(OBJECTIVES.sellKg).map((m) => [m, 1])) as Record<MaterialId, number>);
      target = Math.round(target * OBJECTIVES.sellKg[material]!);
    }
    out.push({ kind, target, material, done: false, reward });
  }
  return out;
}

export interface ObjectiveProgress {
  value: number;
  target: number;
  /** 0..1 for the bar. */
  ratio: number;
  /** Already impossible today (an error was made). */
  failed: boolean;
}

export function objectiveProgress(state: GameState, o: Objective): ObjectiveProgress {
  const L = state.ledger;
  const sorted = L.recycling.totalKg;
  const enough = Math.min(1, sorted / OBJECTIVES.minProcessedKg);
  let value: number, ratio: number, failed = false;
  switch (o.kind) {
    case 'serve': value = L.clients.served; break;
    case 'sell': value = L.sales.filter((s) => s.material === o.material).reduce((a, s) => a + s.correctKg, 0); break;
    case 'dropoffsOnTime': value = L.dropoffs.returned - L.dropoffs.late; break;
    case 'fees': value = L.fees + L.dropoffs.paid; break;
    case 'process': value = sorted; break;
    case 'noErrors':
      value = L.recycling.errors;
      failed = value > 0;
      return { value, target: 0, ratio: failed ? 0 : enough, failed };
    case 'rate': {
      value = Math.round((recyclingRate(L.recycling) ?? 0) * 100);
      ratio = Math.min(1, value / o.target) * enough;
      return { value, target: o.target, ratio, failed };
    }
  }
  return { value, target: o.target, ratio: Math.min(1, value / o.target), failed };
}

/** Whether the objective is met now. `final` objectives only count at closing. */
function met(state: GameState, o: Objective, closing: boolean): boolean {
  const def = defOf(o);
  if (def.final && !closing) return false;
  const p = objectiveProgress(state, o);
  const enough = state.ledger.recycling.totalKg >= OBJECTIVES.minProcessedKg;
  if (o.kind === 'noErrors') return enough && !p.failed;
  if (o.kind === 'rate') return enough && p.value >= o.target;
  return p.value >= o.target;
}

/**
 * Completes the objectives that are met (during the day, or every one at `closing`): cash reward and reputation.
 * Returns the newly completed ones and the tier reached, if any.
 */
export function checkObjectives(state: GameState, closing = false): { done: Objective[]; levelUp: number | null } {
  const done: Objective[] = [];
  let levelUp: number | null = null;
  for (const o of state.objectives) {
    if (o.done || !met(state, o, closing)) continue;
    o.done = true;
    state.money += o.reward;
    state.ledger.bonuses += o.reward;
    levelUp = addReputation(state, REPUTATION.objective) ?? levelUp;
    done.push(o);
  }
  return { done, levelUp };
}
