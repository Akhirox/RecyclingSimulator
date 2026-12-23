import { BREAKING, type CompositeDef } from '../data/composites';
import { ITEMS, type ItemDef } from '../data/items';
import { XP } from '../data/progress';
import type { GameState, MaterialMass } from '../state/gameState';
import { emptyMass } from '../state/gameState';
import { addXp, bumpStat } from './progress';

/** Composite items (GDD § 5.6): what a hit does to them, what they are made of. Pure. */

export interface HitResult {
  /** Total damage (in blows) after the hit. */
  damage: number;
  /** none: too soft. cracked / nearly: still in one piece. broken: it bursts. */
  effect: 'none' | 'cracked' | 'nearly' | 'broken';
  /** Broken neatly: by its very first hit, or by a perfect one. */
  clean: boolean;
}

/** A composite that has already taken `damage` gets a blow of the sledgehammer of this power (in blows). */
export function hammerComposite(def: ItemDef, damage: number, power: number, perfect = false): HitResult {
  const c = def.composite;
  if (!c || power <= 0) return { damage, effect: 'none', clean: false };
  const total = damage + power;
  // (Half a percent of tolerance: three thirds make a whole.)
  if (total >= c.toughness * 0.995) return { damage: c.toughness, effect: 'broken', clean: damage === 0 || perfect };
  return { damage: total, effect: crackOf(c, total), clean: false };
}

function crackOf(c: CompositeDef, damage: number): 'cracked' | 'nearly' {
  return 1 - damage / c.toughness < BREAKING.nearlyShare ? 'nearly' : 'cracked';
}

/** Thrown by the player, its speed changed by `dv` (m/s) as it hit something: it may crack, it never bursts. */
export function throwComposite(def: ItemDef, damage: number, dv: number): HitResult {
  const c = def.composite, none: HitResult = { damage, effect: 'none', clean: false };
  if (!c || dv <= c.minDv) return none;
  const total = Math.min(c.toughness * BREAKING.throwMaxShare, damage + BREAKING.throwDamage * ((dv / c.minDv) ** 2 - 1));
  return total > damage ? { damage: total, effect: crackOf(c, total), clean: false } : none;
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

/** Dismantling premium of a composite taken apart on the site, by the hammer or by the crusher (€). */
export function crushPremium(state: GameState, def: ItemDef): number {
  const eur = Math.round(def.massKg * BREAKING.premiumPerKg);
  state.money += eur;
  state.ledger.bonuses += eur;
  return eur;
}

/** The player broke one with the hammer: experience, counter and dismantling premium. Returns what was given. */
export function rewardBreak(state: GameState, def: ItemDef, clean: boolean): { xp: number; eur: number } {
  bumpStat(state, 'broken', 1);
  const eur = crushPremium(state, def);
  return { xp: addXp(state, XP.breakItem + (clean ? XP.cleanBreak : 0)), eur };
}
