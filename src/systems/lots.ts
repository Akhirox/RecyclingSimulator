import { ITEMS, type ItemId } from '../data/items';
import { CATEGORIES, REQUESTS, type CategoryId, type VehicleKind } from '../data/economy';
import { CONTAINERS } from '../data/bins';
import { MATERIAL_IDS, type MaterialId } from '../data/materials';
import { ON_SHOW, THEMES, THEMING, type ThemeId } from '../data/themes';
import type { MaterialMass, Request } from '../state/gameState';
import { nextRandom, pickWeighted, randRange, type RngState } from './rng';

/**
 * Value (€) of one item for a player who sorts it correctly: resale for metals, minus landfill cost for waste. A
 * composite is worth its pieces.
 */
export function itemValue(id: ItemId, prices: MaterialMass): number {
  const d = ITEMS[id];
  if (d.composite) return d.composite.pieces.reduce((a, p) => a + itemValue(p, prices), 0);
  return d.material === 'waste' ? -d.massKg * CONTAINERS.landfillCostPerKg : d.massKg * prices[d.material];
}

type LotTable = Partial<Record<ItemId, number>>;

const sum = (o: Partial<Record<string, number>>) => Object.values(o).reduce<number>((a, v) => a + (v ?? 0), 0);

/** Mass of each material in a table (a composite counts for its pieces), and how much of it is in composites. */
export function materialsIn(table: LotTable): { all: Record<MaterialId, number>; mixed: Record<MaterialId, number> } {
  const zero = () => Object.fromEntries(MATERIAL_IDS.map((m) => [m, 0])) as Record<MaterialId, number>;
  const all = zero(), mixed = zero();
  for (const [id, w] of Object.entries(table) as [ItemId, number][]) {
    const pieces = ITEMS[id].composite?.pieces;
    for (const p of pieces ?? [id]) {
      all[ITEMS[p].material] += w * ITEMS[p].massKg;
      if (pieces) mixed[ITEMS[p].material] += w * ITEMS[p].massKg;
    }
  }
  return { all, mixed };
}

/**
 * Draw table of a category, seen through a theme: the theme's items come out more, the others less, but there are as
 * many composites as usual and each material keeps its mass (what the composites hold is taken from the loose things).
 * The story changes, not the economy.
 */
export function loadTable(type: CategoryId, theme?: ThemeId): LotTable {
  const base = CATEGORIES[type].table, t = theme && THEMES[theme];
  if (!t) return base;
  const mixed: LotTable = {}, loose: LotTable = {}, before: LotTable = {};
  for (const [id, w] of Object.entries(base) as [ItemId, number][]) {
    const k = w * (t.items.includes(id) ? THEMING.focus : THEMING.rest);
    if (ITEMS[id].composite) { mixed[id] = k; before[id] = w; } else loose[id] = k;
  }
  const goal = materialsIn(base).all, held = materialsIn(mixed).mixed, raw = materialsIn(loose).all;
  let k = sum(before) / sum(mixed);
  // Never more of a material in the composites than most of what the category has of it.
  for (const m of MATERIAL_IDS) if (held[m] > 0) k = Math.min(k, (goal[m] * THEMING.mostInComposites) / held[m]);
  const out: LotTable = {};
  for (const id of Object.keys(mixed) as ItemId[]) out[id] = mixed[id]! * k;
  for (const id of Object.keys(loose) as ItemId[]) { const m = ITEMS[id].material; out[id] = (loose[id]! * (goal[m] - held[m] * k)) / raw[m]; }
  return out;
}

/** The themes this vehicle can bring for this category. */
export function themesFor(vehicle: VehicleKind, category: CategoryId): ThemeId[] {
  return Object.values(THEMES).filter((t) => t.vehicles.includes(vehicle) && t.categories.includes(category)).map((t) => t.id);
}

/** Where a load comes from, or undefined for an ordinary one. */
export function drawTheme(vehicle: VehicleKind, category: CategoryId, rng: RngState): ThemeId | undefined {
  const fit = themesFor(vehicle, category);
  if (nextRandom(rng) >= THEMING.chance || fit.length === 0) return undefined;
  return pickWeighted(rng, Object.fromEntries(fit.map((id) => [id, THEMES[id].weight])) as Partial<Record<ThemeId, number>>);
}

/** Expected value per kg of a lot type, for a good sorter. */
export function expectedValuePerKg(type: CategoryId, prices: MaterialMass, theme?: ThemeId): number {
  let value = 0, mass = 0;
  for (const [id, w] of Object.entries(loadTable(type, theme)) as [ItemId, number][]) {
    value += w * itemValue(id, prices);
    mass += w * ITEMS[id].massKg;
  }
  return value / mass;
}

/**
 * Draws the actual content of a lot: the mass varies around the announced one, and the table weights
 * are shaken per lot (luck), so a lot can be a bad or a great deal (GDD § 4.2). `composites`: false to leave them out;
 *  `theme`: where the load comes from; `onShow`: what everybody has already seen on the vehicle.
 */
export function drawLot(type: CategoryId, nominalKg: number, rng: RngState, composites = true, theme?: ThemeId, onShow: ItemId[] = []): ItemId[] {
  const table: Partial<Record<ItemId, number>> = {};
  for (const [id, w] of Object.entries(loadTable(type, theme)) as [ItemId, number][]) {
    if (!composites && ITEMS[id].composite) continue;
    table[id] = w * randRange(rng, REQUESTS.luckFactor);
  }
  const target = nominalKg * randRange(rng, REQUESTS.massFactor);
  const out: ItemId[] = [...onShow];
  let mass = lotMass(out);
  while (mass < target) {
    const id = pickWeighted(rng, table);
    out.push(id);
    mass += ITEMS[id].massKg;
  }
  return out;
}

/**
 * Open vehicles: the first part of the load is drawn when they arrive, what fits their theme on top, so that what is
 * seen on them (`ON_SHOW.items` things) really comes out. Its own random numbers: it doesn't change the rest of the day.
 */
export function drawOnShow(r: Pick<Request, 'id' | 'vehicle' | 'category' | 'theme' | 'nominalKg'>, seed: RngState, composites: boolean): ItemId[] {
  const show = ON_SHOW[r.vehicle];
  if (!show) return [];
  const rng: RngState = { rng: [...r.id].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) | 0, seed.rng) };
  const table = Object.fromEntries(Object.entries(loadTable(r.category, r.theme)).filter(([id]) => composites || !ITEMS[id as ItemId].composite)) as LotTable;
  const out: ItemId[] = [];
  let left = r.nominalKg * REQUESTS.massFactor[0] * show.share;
  while (left > 0) {
    const id = pickWeighted(rng, table);
    left -= ITEMS[id].massKg;
    out.push(id);
  }
  const typical = r.theme ? THEMES[r.theme].items : [];
  return out.sort((a, b) => Number(typical.includes(b)) - Number(typical.includes(a)));
}

export function lotMass(items: ItemId[]): number {
  return items.reduce((s, id) => s + ITEMS[id].massKg, 0);
}

export function lotValue(items: ItemId[], prices: MaterialMass): number {
  return items.reduce((s, id) => s + itemValue(id, prices), 0);
}
