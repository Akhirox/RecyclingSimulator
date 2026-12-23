import { BREAKING, BREAK_BLOCK, type CompositeDef } from '../data/composites';
import { ITEMS, type ItemDef } from '../data/items';
import { XP } from '../data/progress';
import type { GameState, MaterialMass } from '../state/gameState';
import { emptyMass } from '../state/gameState';
import type { Rect } from './layout';
import { addXp, bumpStat } from './progress';

/** Composite items (GDD § 5.6): what a hit does to them, what they are made of. Pure. */

/**
 * Damage of a hit that changed the item's speed by `dv` (m/s): its energy per kg (J/kg) above that
 * of its softest harmful hit. Per kg, so that light and heavy items follow the same rule.
 */
export function hitDamage(def: CompositeDef, dv: number, onBlock: boolean): number {
  const over = Math.max(0, dv * dv - def.minDv ** 2) / 2;
  return over * (onBlock ? BREAKING.blockFactor : 1);
}

export interface HitResult {
  /** Total damage (J/kg) after the hit. */
  damage: number;
  /** none: too soft. cracked / nearly: still in one piece. broken: it bursts. */
  effect: 'none' | 'cracked' | 'nearly' | 'broken';
  /** Broken by its very first hit. */
  clean: boolean;
}

/** A composite that has already taken `damage` is hit. */
export function hitComposite(def: ItemDef, damage: number, dv: number, onBlock: boolean): HitResult {
  const c = def.composite, d = c ? hitDamage(c, dv, onBlock) : 0;
  if (!c || d <= 0) return { damage, effect: 'none', clean: false };
  const total = damage + d, tough = c.toughness;
  if (total >= tough) return { damage: tough, effect: 'broken', clean: damage === 0 };
  return { damage: total, effect: 1 - total / tough < BREAKING.nearlyShare ? 'nearly' : 'cracked', clean: false };
}

/** Mass (kg) of each material in a composite: that of its pieces, brought to its own mass. */
export function compositeSplit(def: ItemDef): MaterialMass {
  const out = emptyMass(), pieces = def.composite?.pieces ?? [];
  const total = pieces.reduce((a, id) => a + ITEMS[id].massKg, 0);
  for (const id of pieces) out[ITEMS[id].material] += (ITEMS[id].massKg / total) * def.massKg;
  return out;
}

/** Whether the next load may hold composites: not the first ones of a new game. */
export function compositesAllowed(state: GameState): boolean {
  return state.day > 1 || state.finds.loads >= BREAKING.firstLoadsWithout;
}

/** The player broke one: experience and counter. Returns the XP given. */
export function rewardBreak(state: GameState, clean: boolean): number {
  bumpStat(state, 'broken', 1);
  return addXp(state, XP.breakItem + (clean ? XP.cleanBreak : 0));
}

/** Ground kept clear around the breaking block: nothing is built there, no robot drives there. */
export function breakBlockRect(margin = BREAK_BLOCK.margin): Rect {
  const b = BREAK_BLOCK;
  return { x0: b.x - b.w / 2 - margin, z0: b.z - b.d / 2 - margin, x1: b.x + b.w / 2 + margin, z1: b.z + b.d / 2 + margin };
}
