import { describe, it, expect } from 'vitest';
import { createInitialState, type GameState } from '../src/state/gameState';
import { nextRandom, pickWeighted } from '../src/systems/rng';
import { currentPrice, batchRevenue, previewSale, sellBin, nightlyMarket, saturation } from '../src/systems/market';
import { drawLot, lotMass, lotValue } from '../src/systems/lots';
import {
  makeClient, spawnArrivals, nextToUnload, startUnloading, finishUnloading, queuedCount, placeOrder, canOrder,
  dailyClientCount, accessOf, drawSchedule,
} from '../src/systems/requests';
import { beginDay, advanceClock, canEndDay, closeDay, startNextDay, isCleared, clearBonus, realSecondsLeft, GAME_MIN_PER_S } from '../src/systems/day';
import { deposit, LANDFILL_ID, recyclingRate } from '../src/systems/containers';
import { MATERIALS } from '../src/data/materials';
import { ITEMS } from '../src/data/items';
import { CATEGORIES, REQUESTS, DAY, COSTS, ENVIRONMENT, MARKET, SCHEDULE, ORDERS, DAY_GOAL, type CategoryId } from '../src/data/economy';
import { CONTAINERS } from '../src/data/bins';

const fresh = (seed = 42): GameState => {
  const s = createInitialState(seed);
  beginDay(s);
  return s;
};
const ALL_CATS = Object.keys(CATEGORIES) as CategoryId[];

describe('rng', () => {
  it('is reproducible from its seed and in [0,1)', () => {
    const a = { rng: 7 }, b = { rng: 7 };
    for (let i = 0; i < 100; i++) {
      const x = nextRandom(a);
      expect(x).toBe(nextRandom(b));
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it('respects weights roughly', () => {
    const s = { rng: 1 };
    let a = 0;
    for (let i = 0; i < 10000; i++) if (pickWeighted(s, { a: 3, b: 1 }) === 'a') a++;
    expect(a / 10000).toBeGreaterThan(0.7);
    expect(a / 10000).toBeLessThan(0.8);
  });
});

describe('market (GDD § 5.4)', () => {
  it('starts at the base price', () => {
    const s = fresh();
    expect(currentPrice(s.market, 'copper')).toBeCloseTo(MATERIALS.copper.basePricePerKg);
  });

  it('daily drift stays within ±15 % and the pressure fades by half each night', () => {
    const s = fresh();
    s.market.pressure.copper = 400;
    nightlyMarket(s.market, s);
    expect(s.market.pressure.copper).toBeCloseTo(200);
    for (let d = 0; d < 500; d++) {
      nightlyMarket(s.market, s);
      for (const m of ['steel', 'aluminium', 'copper'] as const) {
        expect(s.market.drift[m]).toBeGreaterThanOrEqual(0.85 - 1e-9);
        expect(s.market.drift[m]).toBeLessThanOrEqual(1.15 + 1e-9);
      }
    }
  });

  it('selling lowers the price (anti one-trick): a full copper bin (250 kg) ≈ −57 %', () => {
    const s = fresh();
    const bin = s.bins.find((b) => b.accepts === 'copper')!;
    bin.contents.copper = 250;
    const before = currentPrice(s.market, 'copper');
    sellBin(s, bin.id);
    const after = currentPrice(s.market, 'copper');
    expect(after / before).toBeCloseTo(Math.exp(-250 / MARKET.sensitivityKg.copper));
    expect(saturation(s.market, 'copper')).toBeGreaterThan(0.5);
  });

  it('a big batch is paid at the average price over the batch (less than kg × current price)', () => {
    const s = fresh();
    const r = batchRevenue(s.market, 'copper', 250);
    expect(r).toBeLessThan(250 * 6);
    expect(r).toBeGreaterThan(250 * 6 * Math.exp(-250 / 300));
    // Selling in two halves gives the same total as one batch (no exploit by splitting).
    const half1 = batchRevenue(s.market, 'copper', 125);
    s.market.pressure.copper += 125;
    const half2 = batchRevenue(s.market, 'copper', 125);
    expect(half1 + half2).toBeCloseTo(r);
  });

  it('sellBin pays the preview, empties the bin, logs the sale; purity still applies', () => {
    const s = fresh();
    const bin = s.bins.find((b) => b.accepts === 'steel')!;
    bin.contents.steel = 90;
    bin.contents.copper = 10; // 10 % errors → −20 %
    const p = previewSale(s.market, bin);
    expect(p.multiplier).toBeCloseTo(0.8);
    const money = s.money;
    const rec = sellBin(s, bin.id)!;
    expect(rec.revenue).toBeCloseTo(p.revenue);
    expect(s.money).toBeCloseTo(money + p.revenue);
    expect(bin.contents.steel + bin.contents.copper).toBe(0);
    expect(s.ledger.sales).toHaveLength(1);
    expect(sellBin(s, bin.id)).toBeNull();
  });
});

describe('lots, clients and orders', () => {
  it('draws roughly the announced mass', () => {
    const s = fresh();
    // A lot stops with the item that reaches its target: it can be over by that item, at most the heaviest one.
    const heaviest = Math.max(...Object.values(ITEMS).map((d) => d.massKg));
    for (const t of ALL_CATS) {
      for (let i = 0; i < 50; i++) {
        const m = lotMass(drawLot(t, 400, s));
        expect(m).toBeGreaterThanOrEqual(400 * REQUESTS.massFactor[0]);
        expect(m).toBeLessThan(400 * REQUESTS.massFactor[1] + heaviest);
      }
    }
  });

  it('every client pays an entry fee; a hook-lift truck makes a drop-off', () => {
    const s = fresh();
    for (const t of ALL_CATS) {
      const r = makeClient(s, 'carTrailer', t, 'x', 0);
      expect(r.kind).toBe('fee');
      expect(r.price).toBeGreaterThan(0);
    }
    expect(makeClient(s, 'hookTruck', 'toutVenant', 'y', 0).kind).toBe('dropoff');
  });

  it('ordered lots: a good sorter makes a profit, with bad and great deals', () => {
    const s = fresh(123);
    s.money = 1e9;
    const prices = { steel: 0.2, aluminium: 1, copper: 6, waste: 0 };
    s.upgrades.pros = 1;
    s.upgrades.cables = 1;
    let paid = 0, got = 0, bad = 0, great = 0, n = 0;
    for (let day = 0; day < 400; day++) {
      beginDay(s);
      s.clockMin = 9 * 60;
      for (const o of s.orders) {
        const r = placeOrder(s, o.id)!;
        expect(r.kind).toBe('order');
        const v = lotValue(drawLot(r.category, r.nominalKg, s), prices);
        paid += r.price; got += v; n++;
        if (v < r.price * 0.85) bad++;
        if (v > r.price * 1.3) great++;
      }
    }
    expect(got / paid - 1).toBeGreaterThan(0.08);
    expect(got / paid - 1).toBeLessThan(0.7);
    expect(bad).toBeGreaterThan(n * 0.03);
    expect(great).toBeGreaterThan(n * 0.05);
  });

  it('an order is paid at once, comes after its delay, only once and not too late', () => {
    const s = fresh(17);
    s.clockMin = 9 * 60;
    const o = s.orders[0];
    const m = s.money;
    const r = placeOrder(s, o.id)!;
    expect(s.money).toBe(m - o.price);
    expect(s.ledger.purchases).toBe(o.price);
    expect(r.arrivalMin).toBe(9 * 60 + o.delayMin);
    expect(placeOrder(s, o.id)).toBeNull();
    const late = s.orders[1];
    s.clockMin = ORDERS.lastOrderMin + 1;
    expect(canOrder(s, late)).toBe(false);
    s.clockMin = 9 * 60;
    s.money = late.price - 1;
    expect(canOrder(s, late)).toBe(false);
  });

  it('cable orders and loads only once cables are opened', () => {
    const s = fresh(3);
    for (let d = 0; d < 30; d++) {
      beginDay(s);
      expect(s.orders.some((o) => o.category === 'cables')).toBe(false);
      expect(s.requests.some((r) => r.category === 'cables' || r.vehicle === 'van' || r.vehicle === 'hookTruck')).toBe(false);
    }
    s.upgrades.pros = 1;
    s.upgrades.cables = 1;
    expect(accessOf(s).categories.has('cables')).toBe(true);
    let seen = false;
    for (let d = 0; d < 30 && !seen; d++) {
      beginDay(s);
      seen = s.orders.some((o) => o.category === 'cables');
    }
    expect(seen).toBe(true);
  });
});

describe('day cycle and report', () => {
  it('opens directly with the day\'s clients scheduled over the opening hours', () => {
    const s = fresh(5);
    expect(s.phase).toBe('work');
    expect(s.requests).toHaveLength(SCHEDULE.baseClients);
    expect(s.ledger.clients.total).toBe(SCHEDULE.baseClients);
    expect(s.orders).toHaveLength(ORDERS.perDay);
    for (const r of s.requests) {
      expect(r.status).toBe('scheduled');
      expect(r.arrivalMin).toBeGreaterThanOrEqual(SCHEDULE.firstMin);
      expect(r.arrivalMin).toBeLessThanOrEqual(SCHEDULE.lastMin);
    }
    const t = s.requests.map((r) => r.arrivalMin);
    expect([...t].sort((a, b) => a - b)).toEqual(t);
  });

  it('advertising and expansions add clients', () => {
    const s = fresh(6);
    s.upgrades.ads = 2;
    s.upgrades.pros = 1;
    expect(dailyClientCount(s)).toBe(SCHEDULE.baseClients + 4 + 1);
    expect(drawSchedule(s)).toHaveLength(SCHEDULE.baseClients + 5);
  });

  it('clients come on their own and pay their entry fee when they unload, not at the gate', () => {
    const s = fresh(7);
    const first = s.requests.find((r) => r.kind === 'fee')!;
    s.requests = [first];
    s.clockMin = first.arrivalMin - 1;
    expect(spawnArrivals(s)).toHaveLength(0);
    const m = s.money;
    s.clockMin = first.arrivalMin;
    expect(spawnArrivals(s).map((r) => r.id)).toEqual([first.id]);
    expect(first.status).toBe('queued');
    expect(s.money).toBe(m);
    startUnloading(s, first.id);
    expect(s.money).toBe(m + first.price);
    expect(s.ledger.fees).toBe(first.price);
  });

  it('the queue on the road is limited: the next ones come a bit later', () => {
    const s = fresh(11);
    s.upgrades.ads = 3;
    beginDay(s);
    s.clockMin = DAY.endMin - 1;
    spawnArrivals(s);
    expect(queuedCount(s)).toBe(SCHEDULE.maxQueue);
    const later = s.requests.filter((r) => r.status === 'scheduled');
    expect(later.length).toBeGreaterThan(0);
    for (const r of later) expect(r.arrivalMin).toBe(DAY.endMin - 1 + SCHEDULE.retryMin);
  });

  it('one vehicle unloads at a time, not on a saturated zone; closing once all came', () => {
    const s = fresh(13);
    s.requests = s.requests.slice(0, 2).map((r) => ({ ...r, kind: 'fee' as const }));
    const [a, b] = s.requests;
    s.clockMin = b.arrivalMin;
    spawnArrivals(s);
    expect(nextToUnload(s, [SCHEDULE.zoneSaturationKg + 1])).toBeNull();
    expect(nextToUnload(s, [0], () => false)).toBeNull();
    expect(nextToUnload(s, [0])?.request.id).toBe(a.id);
    expect(startUnloading(s, a.id).length).toBeGreaterThan(0);
    expect(nextToUnload(s, [0])).toBeNull();
    expect(canEndDay(s)).toBe(false);
    finishUnloading(s, a.id);
    expect(nextToUnload(s, [0])?.request.id).toBe(b.id);
    startUnloading(s, b.id);
    finishUnloading(s, b.id);
    expect(canEndDay(s)).toBe(true);
    expect(isCleared(s, 12)).toBe(false);
    expect(isCleared(s, 0)).toBe(true);
    expect(s.ledger.clients.served).toBe(2);
  });

  it('the goal: a cleared day pays a bonus that grows with the streak; waste left costs and resets it', () => {
    const s = fresh(21);
    const m = s.money;
    const r1 = closeDay(s, 0);
    expect(r1.cleared).toBe(true);
    expect(r1.clearBonus).toBe(DAY_GOAL.bonusBase);
    expect(s.streak).toBe(1);
    startNextDay(s);
    expect(closeDay(s, 0).clearBonus).toBe(DAY_GOAL.bonusBase + DAY_GOAL.bonusPerStreak);
    expect(clearBonus(100)).toBe(DAY_GOAL.bonusBase + DAY_GOAL.bonusPerStreak * DAY_GOAL.streakCap);
    startNextDay(s);
    const before = s.money;
    const r3 = closeDay(s, 200);
    expect(r3.cleared).toBe(false);
    expect(r3.leftoverPenalty).toBe(200 * DAY_GOAL.leftoverPerKg);
    expect(s.streak).toBe(0);
    expect(before - s.money).toBeCloseTo(r3.leftoverPenalty + r3.charges + r3.landfillCost + r3.fine);
    expect(m).toBeGreaterThan(0);
  });

  it('evening: landfill, fixed costs, impact; bins are NOT emptied', () => {
    const s = fresh(5);
    s.money = 1000;
    s.ledger.startMoney = 1000;
    deposit(s, 'bin-copper', 'copper', 10);
    deposit(s, LANDFILL_ID, 'waste', 1000);
    const r = closeDay(s);
    expect(r.landfillCost).toBeCloseTo(1000 * CONTAINERS.landfillCostPerKg);
    expect(r.charges).toBe(COSTS.dailyCharges);
    expect(r.endMoney).toBeCloseTo(1000 - 1000 * CONTAINERS.landfillCostPerKg - COSTS.dailyCharges + DAY_GOAL.bonusBase);
    expect(r.impactAfter).toBeCloseTo(1000 * ENVIRONMENT.impactPerKgWaste - ENVIRONMENT.dailyRecovery);
    expect(s.bins.find((b) => b.id === 'bin-copper')!.contents.copper).toBe(10);
    expect(r.stockValue).toBeCloseTo(batchRevenue(s.market, 'copper', 10));

    startNextDay(s);
    expect(s.day).toBe(2);
    expect(s.phase).toBe('work');
    expect(s.ledger.startMoney).toBe(s.money);
  });

  it('ends the day at closing time, with a real-time countdown', () => {
    const s = fresh();
    expect(realSecondsLeft(s)).toBeCloseTo(DAY.realDurationS);
    expect(advanceClock(s, DAY.realDurationS - 1)).toBe(false);
    expect(realSecondsLeft(s)).toBeCloseTo(1);
    expect(advanceClock(s, 2)).toBe(true);
    expect(realSecondsLeft(s)).toBe(0);
  });

  it('leaves at least two real minutes after the last scheduled arrival', () => {
    expect((DAY.endMin - SCHEDULE.lastMin) / GAME_MIN_PER_S).toBeGreaterThanOrEqual(120);
  });

  it('impact recovers slowly (faster when high) and fines above 50', () => {
    const s = fresh();
    s.impact = 60;
    const r = closeDay(s);
    const after = 60 - ENVIRONMENT.dailyRecovery - ENVIRONMENT.dailyRecoveryShare * 60;
    expect(r.impactAfter).toBeCloseTo(after);
    expect(r.fine).toBeCloseTo((after - 50) * ENVIRONMENT.finePerPoint);
  });

  it('a steady burying settles the impact instead of piling it up to the closure', () => {
    const s = fresh();
    for (let d = 0; d < 120; d++) {
      deposit(s, LANDFILL_ID, 'waste', 1500);
      closeDay(s);
      s.phase = 'work';
    }
    const settled = (1500 * ENVIRONMENT.impactPerKgWaste - ENVIRONMENT.dailyRecovery) / ENVIRONMENT.dailyRecoveryShare;
    expect(s.impact).toBeCloseTo(settled, 0);
    expect(s.impact).toBeLessThan(ENVIRONMENT.fineThreshold);
  });

  it('bankruptcy below −500 €, closure at impact 100', () => {
    const a = fresh();
    a.money = -500 - DAY_GOAL.bonusBase;
    expect(closeDay(a).gameOver).toBe('bankrupt');
    expect(a.phase).toBe('over');

    const b = fresh();
    b.impact = 99.9;
    deposit(b, LANDFILL_ID, 'copper', 1000);
    expect(closeDay(b).gameOver).toBe('closed');
  });
});

describe('recycling rate (GDD § 8.3)', () => {
  it('counts only metal in the right bin as recycled, waste in the landfill as processed', () => {
    const s = fresh();
    const steelBin = s.bins.find((b) => b.accepts === 'steel')!;
    deposit(s, steelBin.id, 'steel', 30);
    deposit(s, LANDFILL_ID, 'waste', 60);
    deposit(s, steelBin.id, 'copper', 10);
    expect(recyclingRate(s.ledger.recycling)).toBeCloseTo(30 / 100);
    expect(s.ledger.recycling.errors).toBe(1);
    expect(recyclingRate({ recycledKg: 0, totalKg: 0, errors: 0 })).toBeNull();
  });
});

describe('balance: a cleared day pays (tester feedback)', () => {
  it('a brand-new center earns at least 150 € on an average cleared day', async () => {
    const { VEHICLES, BASE_ACCESS } = await import('../src/data/economy');
    const { CONTAINERS } = await import('../src/data/bins');
    // Average client of a new center: vehicle mass × category fee, weighted like the draw.
    let wSum = 0, kgSum = 0, feeSum = 0;
    for (const v of BASE_ACCESS.vehicles) {
      const def = VEHICLES[v];
      const kg = (def.kg[0] + def.kg[1]) / 2;
      const cats = Object.entries(def.categories).filter(([c]) => BASE_ACCESS.categories.includes(c as CategoryId));
      const cw = cats.reduce((a, [, w]) => a + (w ?? 0), 0);
      const fee = cats.reduce((a, [c, w]) => a + CATEGORIES[c as CategoryId].feePerKg * (w ?? 0), 0) / cw;
      wSum += def.weight;
      kgSum += def.weight * kg;
      feeSum += def.weight * kg * fee;
    }
    const kgPerClient = kgSum / wSum;
    const feeFactor = (REQUESTS.feeFactor[0] + REQUESTS.feeFactor[1]) / 2;
    const fees = (SCHEDULE.baseClients * feeSum * feeFactor) / wSum;
    // Pessimistic: every kg goes to the landfill, no metal sold.
    const landfill = SCHEDULE.baseClients * kgPerClient * CONTAINERS.landfillCostPerKg;
    const net = fees - landfill - COSTS.dailyCharges + DAY_GOAL.bonusBase;
    expect(net).toBeGreaterThan(150);
  });
});
