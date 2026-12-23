import { ITEMS, type ItemId } from '../data/items';
import { CATEGORIES, REQUESTS, type CategoryId } from '../data/economy';
import { CONTAINERS } from '../data/bins';
import type { MaterialMass } from '../state/gameState';
import { pickWeighted, randRange, type RngState } from './rng';

/**
 * Value (€) of one item for a player who sorts it correctly: resale for metals, minus landfill cost for waste. A
 * composite is worth its pieces.
 */
export function itemValue(id: ItemId, prices: MaterialMass): number {
  const d = ITEMS[id];
  if (d.composite) return d.composite.pieces.reduce((a, p) => a + itemValue(p, prices), 0);
  return d.material === 'waste' ? -d.massKg * CONTAINERS.landfillCostPerKg : d.massKg * prices[d.material];
}

/** Expected value per kg of a lot type, for a good sorter. */
export function expectedValuePerKg(type: CategoryId, prices: MaterialMass): number {
  let value = 0, mass = 0;
  for (const [id, w] of Object.entries(CATEGORIES[type].table) as [ItemId, number][]) {
    value += w * itemValue(id, prices);
    mass += w * ITEMS[id].massKg;
  }
  return value / mass;
}

/**
 * Draws the actual content of a lot: the mass varies around the announced one, and the table weights
 * are shaken per lot (luck), so a lot can be a bad or a great deal (GDD § 4.2). `composites`: false to leave them out.
 */
export function drawLot(type: CategoryId, nominalKg: number, rng: RngState, composites = true): ItemId[] {
  const table: Partial<Record<ItemId, number>> = {};
  for (const [id, w] of Object.entries(CATEGORIES[type].table) as [ItemId, number][]) {
    if (!composites && ITEMS[id].composite) continue;
    table[id] = w * randRange(rng, REQUESTS.luckFactor);
  }
  const target = nominalKg * randRange(rng, REQUESTS.massFactor);
  const out: ItemId[] = [];
  let mass = 0;
  while (mass < target) {
    const id = pickWeighted(rng, table);
    out.push(id);
    mass += ITEMS[id].massKg;
  }
  return out;
}

export function lotMass(items: ItemId[]): number {
  return items.reduce((s, id) => s + ITEMS[id].massKg, 0);
}

export function lotValue(items: ItemId[], prices: MaterialMass): number {
  return items.reduce((s, id) => s + itemValue(id, prices), 0);
}
