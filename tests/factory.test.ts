import { describe, it, expect } from 'vitest';
import { FACTORY, FACTORY_ITEMS, METALS, PLANT_IDS, PRODUCTS } from '../src/data/factory';
import { createInitialState, deserializeState, serializeState, type GameState } from '../src/state/gameState';
import { beginDay, closeDay, startNextDay } from '../src/systems/day';
import { collectBins, collectionDue } from '../src/systems/collection';
import { basePrice, buyFactory, canBuyFactory, deliverOrder, drawFactoryOrders, factoryKg, factoryLock, pour, pourHeat, productPrice, readyGoods, shipProduct, storeCapacity, tickFactory } from '../src/systems/factory';
import { binCapacityKg } from '../src/systems/shop';
import { MATERIALS } from '../src/data/materials';

/** A working day with these bought and standing. */
function site(...items: (typeof FACTORY_ITEMS)[number]['id'][]): GameState {
  const s = createInitialState(7);
  s.sandbox = true;
  s.money = 1e6;
  beginDay(s);
  for (const i of ['land' as const, ...items]) expect(buyFactory(s, i)).toBe(true);
  for (const p of PLANT_IDS) s.factory.plants[p].buildLeft = 0;
  return s;
}
const run = (s: GameState, sec: number) => { const out = []; for (let t = 0; t < sec; t += 0.1) out.push(...tickFactory(s, 0.1)); return out; };
const bin = (s: GameState, m: string) => s.bins.find((b) => b.accepts === m)!;

describe('refinery', () => {
  it('each step sells for more than the one before, and more than the sorted metal', () => {
    for (const m of METALS) {
      let last = MATERIALS[m].basePricePerKg;
      for (const p of PRODUCTS) { expect(basePrice(p, m)).toBeGreaterThan(last * 1.15); last = basePrice(p, m); }
    }
  });

  it('is bought in order, from a level on, and built under the player’s eyes', () => {
    const s = createInitialState(1);
    s.money = 1e6;
    beginDay(s);
    expect(factoryLock(s, 'land')).toEqual({ level: 8 });
    s.player.xp = 1e6;
    expect(factoryLock(s, 'mill')).toEqual({ item: 'land' });
    expect(buyFactory(s, 'mill')).toBe(false);
    expect(buyFactory(s, 'land')).toBe(true);
    expect(buyFactory(s, 'mill')).toBe(true);
    expect(s.factory.plants.mill.buildLeft).toBe(FACTORY.buildS);
    expect(run(s, FACTORY.buildS + 1).some((e) => e.type === 'built')).toBe(true);
    s.money = 10;
    expect(canBuyFactory(s, 'foundry')).toBe(false);
  });

  it('takes metal from the bins to coils without losing or making any', () => {
    const s = site('mill', 'store', 'foundry', 'press', 'coiler', 'drone', 'drone', 'drone');
    bin(s, 'steel').contents.steel = 300;
    s.factory.droneAt.steel = 0;
    run(s, 700);
    expect(bin(s, 'steel').contents.steel + factoryKg(s)).toBeCloseTo(300, 4);
    expect(s.factory.stock.coil.steel).toBeGreaterThan(200);
    expect(s.ledger.factory.energy).toBeGreaterThan(0);
  });

  it('a dirty bin gives less, and a full store stops the drone', () => {
    const s = site('mill', 'drone', 'drone', 'drone');
    s.factory.droneAt.steel = 0;
    s.factory.plants.mill.on = false;
    expect(run(s, 30)).toHaveLength(0);
    s.factory.plants.mill.on = true;
    Object.assign(bin(s, 'steel').contents, { steel: 40, waste: 10 });
    run(s, 25);
    expect(factoryKg(s)).toBeCloseTo(40 * 0.6, 3);
    expect(bin(s, 'steel').contents.waste).toBeCloseTo(0, 5);
    bin(s, 'steel').contents.steel = 1200;
    run(s, 700);
    expect(factoryKg(s)).toBeLessThanOrEqual(storeCapacity(s) + 1e-6);
    expect(factoryKg(s)).toBeGreaterThan(storeCapacity(s) - 20);
  });

  it('leaves alone the metals the player keeps, and hides from the collection truck those it uses', () => {
    const s = site('mill', 'drone');
    s.upgrades.collect = 1;
    const b = bin(s, 'steel');
    b.contents.steel = binCapacityKg(s, 'steel');
    expect(collectionDue(s)).toBe(false);
    expect(collectBins(s)).toHaveLength(0);
    s.factory.feed.steel = false;
    expect(collectionDue(s)).toBe(true);
    run(s, 30);
    expect(factoryKg(s)).toBe(0);
  });

  it('casting: poured in the green, a batch pays a bonus', () => {
    const at = (heat: number) => {
      const s = site('mill', 'foundry');
      s.factory.stock.powder.copper = 60;
      run(s, 0.2);
      expect(pour(s)).toBeNull();
      while ((pourHeat(s) ?? 0) < heat) tickFactory(s, 0.05);
      const money = s.money, r = pour(s)!;
      tickFactory(s, 0.05);
      expect(s.factory.stock.cast.copper).toBeCloseTo(60, 5);
      expect(s.money - money).toBe(r.eur);
      return r;
    };
    expect(at(0.2).result).toBe('cold');
    expect(at(0.7)).toMatchObject({ result: 'perfect' });
    expect(at(0.7).eur).toBeGreaterThan(50);
    expect(at(0.95).result).toBe('hot');
  });

  it('sells through a truck that pays when it leaves; the price falls with what is sold, and recovers', () => {
    const s = site('mill');
    s.factory.stock.powder.steel = 400;
    const money = s.money, p = productPrice(s, 'powder', 'steel');
    const l = shipProduct(s, 'powder', 'steel')!;
    expect(l.eur).toBeLessThan(400 * p);
    expect(s.money).toBe(money);
    expect(run(s, 30).some((e) => e.type === 'shipped')).toBe(true);
    expect(s.money).toBeCloseTo(money + l.eur, 4);
    expect(productPrice(s, 'powder', 'steel')).toBeLessThan(p);
    // Sold just before closing: paid all the same.
    s.factory.stock.powder.steel = 100;
    const l2 = shipProduct(s, 'powder', 'steel')!;
    const r = closeDay(s);
    expect(r.factory.sales).toBeCloseTo(l.eur + l2.eur, 4);
    expect(r.factory.cost).toBeGreaterThan(0);
  });

  it('orders pay more than the market, and leave when late', () => {
    const s = site('mill', 'foundry');
    for (let i = 0; i < 20 && s.factory.orders.length < 3; i++) drawFactoryOrders(s);
    const o = s.factory.orders[0];
    expect(o.eur).toBeGreaterThan(o.kg * basePrice(o.stage, o.metal) * 1.2);
    expect(deliverOrder(s, o.id)).toBeNull();
    s.factory.stock[o.stage][o.metal] = o.kg + 5;
    expect(deliverOrder(s, o.id)).toBe(o);
    expect(s.factory.stock[o.stage][o.metal]).toBeCloseTo(5, 5);
    expect(s.factory.orders).not.toContain(o);
    s.day += 10;
    const old = s.factory.orders.map((x) => x.id);
    drawFactoryOrders(s);
    expect(s.factory.orders.some((x) => old.includes(x.id))).toBe(false);
  });

  it('automatic shipping sends what nothing here uses, but keeps what is ordered', () => {
    const s = site('mill', 'foundry');
    s.factory.orders = [];
    s.factory.plants.foundry.on = false;
    s.factory.stock.cast.steel = 350;
    expect(readyGoods(s).map((g) => g.stage)).toEqual(['cast']);
    s.factory.autoShip = true;
    s.factory.orders = [{ id: 'a', client: 0, stage: 'cast', metal: 'steel', kg: 900, eur: 1, xp: 1, deadlineDay: 9 }];
    run(s, 1);
    expect(s.factory.loads).toHaveLength(0);
    s.factory.orders = [];
    run(s, 1);
    expect(s.factory.loads).toHaveLength(1);
  });

  it('the night shift works between two days', () => {
    const s = site('mill', 'foundry', 'night');
    s.factory.stock.raw.steel = 200;
    closeDay(s);
    const made = startNextDay(s);
    expect(made.powder).toBeGreaterThan(100);
    expect(s.ledger.factory.energy).toBeGreaterThan(0);
  });

  it('is saved, and a save from before it loads', () => {
    const s = site('mill');
    s.factory.stock.powder.copper = 12;
    expect(deserializeState(serializeState(s)).factory).toEqual(s.factory);
    const old = JSON.parse(serializeState(s));
    delete old.factory;
    delete old.ledger.factory;
    const back = deserializeState(JSON.stringify(old));
    expect(back.factory.owned.land).toBe(0);
    expect(back.ledger.factory.sales).toBe(0);
  });
});
