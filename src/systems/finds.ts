import { FINDS, FIND_RULES, RARITIES, type FindId, type Rarity } from '../data/finds';
import { SKILL_EFFECT } from '../data/progress';
import { ITEMS, type ItemId } from '../data/items';
import type { GameState } from '../state/gameState';
import { dayEvent } from './dayEvents';
import { addXp, bumpStat } from './progress';
import { nextRandom, pickWeighted } from './rng';

/** Rare finds (GDD § 5.5): hidden in the loads, kept for the collection or sold. */

export function isFind(id: string): id is FindId {
  return FINDS.some((f) => f.id === id);
}

export function rarityOf(id: FindId): Rarity {
  return FINDS.find((f) => f.id === id)!.rarity;
}

export function findChance(state: GameState): number {
  const f = state.finds;
  if (state.player.stats.finds === 0 && f.loads + 1 < FIND_RULES.firstAtLoad) return 0;
  if (state.player.stats.finds === 0 && f.loadsSince + 1 >= FIND_RULES.firstAtLoad) return 1;
  return Math.min(1, (FIND_RULES.baseChance + FIND_RULES.pityStep * f.loadsSince)
    * (1 + SKILL_EFFECT.flairChance * (state.player.skills.flair ?? 0)) * (dayEvent(state)?.finds ?? 1));
}

/** Maybe slips a rare find somewhere into a load. */
export function maybeHideFind(state: GameState, lot: ItemId[]): ItemId[] {
  const hit = nextRandom(state) < findChance(state);
  state.finds.loads++;
  if (!hit) {
    state.finds.loadsSince++;
    return lot;
  }
  state.finds.loadsSince = 0;
  const table: Partial<Record<FindId, number>> = {};
  for (const f of FINDS) {
    const share = FINDS.filter((x) => x.rarity === f.rarity).length;
    // Pieces not in the collection yet come up twice as often.
    if (f.id in ITEMS) table[f.id] = (RARITIES[f.rarity].weight / share) * (state.finds.owned[f.id] ? 1 : 2);
  }
  if (Object.keys(table).length === 0) return lot;
  const at = Math.floor(nextRandom(state) * (lot.length + 1));
  return [...lot.slice(0, at), pickWeighted(state, table) as string as ItemId, ...lot.slice(at)];
}

export interface FindResult {
  id: FindId;
  rarity: Rarity;
  /** First of its kind: goes on display. Otherwise it is sold. */
  isNew: boolean;
  eur: number;
  xp: number;
}

/** The player keeps a find: the first of its kind goes on display, the others are sold. */
export function collectFind(state: GameState, id: FindId): FindResult {
  const rarity = rarityOf(id), r = RARITIES[rarity];
  const isNew = !state.finds.owned[id];
  state.finds.owned[id] = (state.finds.owned[id] ?? 0) + 1;
  state.ledger.finds++;
  const eur = isNew ? 0 : r.value;
  state.money += eur;
  state.ledger.bonuses += eur;
  if (isNew) bumpStat(state, 'finds', 1);
  return { id, rarity, isNew, eur, xp: addXp(state, isNew ? r.xp : r.xp / 4) };
}

/** A find that fell into a container (line, throw): damaged, sold for a part of its value. */
export function damagedFind(state: GameState, id: FindId): number {
  const eur = Math.round(RARITIES[rarityOf(id)].value * FIND_RULES.damagedFactor);
  state.money += eur;
  state.ledger.bonuses += eur;
  return eur;
}

/** How many different pieces are on display. */
export function collectionCount(state: GameState): number {
  return FINDS.filter((f) => (state.finds.owned[f.id] ?? 0) > 0).length;
}
