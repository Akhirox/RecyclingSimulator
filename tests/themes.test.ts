import { describe, it, expect } from 'vitest';
import { BASE_ACCESS, CATEGORIES, REQUESTS, VEHICLES, type CategoryId, type VehicleKind } from '../src/data/economy';
import { ITEMS, type ItemId } from '../src/data/items';
import { MATERIAL_IDS, MATERIALS } from '../src/data/materials';
import { ON_SHOW, THEMES, THEME_IDS, THEMING } from '../src/data/themes';
import { fr, loadName } from '../src/i18n/fr';
import { createInitialState, type MaterialMass, type Request } from '../src/state/gameState';
import { drawLot, drawOnShow, drawTheme, expectedValuePerKg, loadTable, lotMass, materialsIn, themesFor } from '../src/systems/lots';
import { makeClient } from '../src/systems/requests';

const CATS = Object.keys(CATEGORIES) as CategoryId[];
const KINDS = Object.keys(VEHICLES) as VehicleKind[];
const PRICES = Object.fromEntries(Object.values(MATERIALS).map((m) => [m.id, m.basePricePerKg])) as MaterialMass;
/** Value per kg (€) of each category before the 23 new items came (base prices). */
const BEFORE: Record<CategoryId, number> = { toutVenant: 0.102, encombrants: 0.112, ferraille: 0.649, demolition: 0.338, cables: 2.973 };

const mixedShare = (t: Partial<Record<ItemId, number>>) => {
  const all = Object.entries(t) as [ItemId, number][];
  return all.reduce((a, [id, w]) => a + (ITEMS[id].composite ? w : 0), 0) / all.reduce((a, [, w]) => a + w, 0);
};

describe('the new things leave the economy as it was', () => {
  it('each category is worth the same per kg, within 5 %', () => {
    for (const c of CATS) expect(Math.abs(expectedValuePerKg(c, PRICES) / BEFORE[c] - 1), c).toBeLessThan(0.05);
  });

  it('a themed load is worth an ordinary one, with the same mass of each material and as many composites at most', () => {
    for (const id of THEME_IDS) for (const c of THEMES[id].categories) {
      expect(Math.abs(expectedValuePerKg(c, PRICES, id) / expectedValuePerKg(c, PRICES) - 1), `${id} ${c}`).toBeLessThan(0.02);
      const a = materialsIn(CATEGORIES[c].table).all, t = loadTable(c, id), b = materialsIn(t).all;
      for (const m of MATERIAL_IDS) expect(b[m], `${id} ${c} ${m}`).toBeCloseTo(a[m], 6);
      expect(Object.values(t).every((w) => w > 0), `${id} ${c}`).toBe(true);
      expect(mixedShare(t), `${id} ${c}`).toBeLessThan(0.12);
    }
  });

  it('a day of ordinary clients weighs what it did (1 100 kg for 9)', () => {
    let w = 0, kg = 0;
    for (const k of BASE_ACCESS.vehicles) { w += VEHICLES[k].weight; kg += (VEHICLES[k].weight * (VEHICLES[k].kg[0] + VEHICLES[k].kg[1])) / 2; }
    expect(w).toBeCloseTo(9);
    expect(Math.abs(kg / 1100 - 1)).toBeLessThan(0.02);
  });
});

describe('themes', () => {
  it('have a name, known items, and most of them in the tables of their categories', () => {
    for (const id of THEME_IDS) {
      const t = THEMES[id];
      expect(fr.themes[id], id).toBeTruthy();
      for (const c of t.categories) expect(t.items.filter((i) => CATEGORIES[c].table[i]).length, `${id} ${c}`).toBeGreaterThanOrEqual(5);
    }
  });

  it('can all be brought, by each of their vehicles', () => {
    for (const id of THEME_IDS) {
      const t = THEMES[id];
      for (const v of t.vehicles) expect(t.categories.some((c) => VEHICLES[v].categories[c]), `${v} ${id}`).toBe(true);
      expect(t.vehicles.some((v) => t.categories.some((c) => VEHICLES[v].categories[c] && themesFor(v, c).includes(id)))).toBe(true);
    }
  });

  it('come on about half of the loads, always from a fitting vehicle', () => {
    const s = createInitialState(5);
    let themed = 0;
    for (let i = 0; i < 1000; i++) {
      const t = drawTheme('pickup', 'encombrants', s);
      if (t) { themed++; expect(THEMES[t].vehicles).toContain('pickup'); expect(THEMES[t].categories).toContain('encombrants'); }
    }
    expect(Math.abs(themed / 1000 - THEMING.chance)).toBeLessThan(0.06);
  });

  it('are seen in the load: its things come out much more', () => {
    const s = createInitialState(6);
    const share = (theme?: 'bikeShop') => {
      let n = 0, all = 0;
      for (let i = 0; i < 30; i++) for (const id of drawLot('encombrants', 300, s, true, theme)) { all++; if (THEMES.bikeShop.items.includes(id)) n++; }
      return n / all;
    };
    expect(share('bikeShop')).toBeGreaterThan(share() * 1.6);
  });

  it('name the load, and an old save without one falls back on the category', () => {
    expect(loadName({ category: 'encombrants', theme: 'bikeShop' })).toBe(fr.themes.bikeShop);
    expect(loadName({ category: 'encombrants' })).toBe(fr.categories.encombrants);
    expect(loadName({ category: 'encombrants', theme: 'gone' })).toBe(fr.categories.encombrants);
  });
});

describe('what is seen on an open vehicle', () => {
  it('really is in the load, its typical things first, and costs no luck', () => {
    const s = createInitialState(8);
    for (const kind of KINDS.filter((k) => ON_SHOW[k])) for (let i = 0; i < 40; i++) {
      const cat = Object.keys(VEHICLES[kind].categories)[0] as CategoryId;
      const r: Request = { ...makeClient(s, kind, cat, `c${kind}${i}`, 0), status: 'queued' }, before = s.rng;
      const show = r.onShow = drawOnShow(r, s, true);
      expect(s.rng).toBe(before);
      // Over its share by one thing at most, like a whole lot.
      expect(lotMass(show.slice(0, -1)) - Math.max(0, ...show.map((id) => ITEMS[id].massKg))).toBeLessThan(r.nominalKg * REQUESTS.massFactor[0] * ON_SHOW[kind]!.share);
      if (r.theme) { const fit = show.map((id) => THEMES[r.theme!].items.includes(id)); expect(fit).toEqual([...fit].sort((a, b) => Number(b) - Number(a))); }
      s.requests.push(r);
      const lot = [...drawLot(r.category, r.nominalKg, s, true, r.theme, show)];
      for (const id of show) { const k = lot.indexOf(id); expect(k).toBeGreaterThanOrEqual(0); lot.splice(k, 1); }
    }
  });

  it('is nothing for a closed one', () => {
    const s = createInitialState(9);
    expect(drawOnShow(makeClient(s, 'van', 'ferraille', 'v', 0), s, true)).toEqual([]);
  });
});
