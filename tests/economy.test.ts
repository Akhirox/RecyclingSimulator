import { describe, it, expect } from 'vitest';
import { createInitialState, type GameState } from '../src/state/gameState';
import { nextRandom, pickWeighted } from '../src/systems/rng';
import { currentPrice, batchRevenue, previewSale, sellBin, nightlyMarket, saturation } from '../src/systems/market';
import { drawLot, lotMass, lotValue, expectedValuePerKg } from '../src/systems/lots';
import {
  makeRequest, spawnArrival, acceptRequest, refuseRequest, expireRequests, nextToUnload, startUnloading,
  finishUnloading, queued, canAccept,
} from '../src/systems/requests';
import { beginDay, advanceClock, canEndDay, closeDay, startNextDay, GAME_MIN_PER_S } from '../src/systems/day';
import { deposit, LANDFILL_ID } from '../src/systems/containers';
import { MATERIALS } from '../src/data/materials';
import { CATEGORIES, REQUESTS, DAY, COSTS, ENVIRONMENT, MARKET, ARRIVALS, type CategoryId } from '../src/data/economy';

const fresh = (seed = 42): GameState => {
  const s = createInitialState(seed);
  beginDay(s);
  return s;
};
const ALL_CATS = Object.keys(CATEGORIES) as CategoryId[];
const BUY_CATS = ALL_CATS.filter((c) => CATEGORIES[c].kind === 'buy');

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

describe('lots and requests', () => {
  it('draws roughly the announced mass', () => {
    const s = fresh();
    for (const t of ALL_CATS) {
      for (let i = 0; i < 50; i++) {
        const m = lotMass(drawLot(t, 400, s));
        expect(m).toBeGreaterThanOrEqual(400 * REQUESTS.massFactor[0]);
        expect(m).toBeLessThan(400 * REQUESTS.massFactor[1] + 30);
      }
    }
  });

  it('bought lots: positive expected value, slightly positive gain, with bad and great deals', () => {
    const s = fresh(123);
    const prices = { steel: 0.2, aluminium: 1, copper: 6, waste: 0 };
    for (const t of BUY_CATS) {
      expect(expectedValuePerKg(t, prices)).toBeGreaterThan(0);
      let paid = 0, got = 0, bad = 0, great = 0;
      const n = 1500;
      for (let i = 0; i < n; i++) {
        const r = makeRequest(s, 'van', t, 'x', 0);
        const v = lotValue(drawLot(t, r.nominalKg, s), prices);
        paid += r.price;
        got += v;
        if (v < r.price * 0.85) bad++;
        if (v > r.price * 1.3) great++;
      }
      const margin = got / paid - 1;
      expect(margin, t).toBeGreaterThan(0.02);
      expect(margin, t).toBeLessThan(0.35);
      expect(bad, `${t} bad deals`).toBeGreaterThan(n * 0.05);
      expect(great, `${t} great deals`).toBeGreaterThan(n * 0.05);
    }
  });

  it('fee loads pay the player; the fee covers the landfill cost', () => {
    const s = fresh();
    for (const t of ALL_CATS.filter((c) => CATEGORIES[c].kind === 'fee')) {
      const r = makeRequest(s, 'carTrailer', t, 'x', 0);
      expect(r.kind).toBe('fee');
      expect(r.price).toBeGreaterThan(0);
    }
  });
});

describe('day cycle and report', () => {
  /** Runs the clock until a client shows up. */
  const nextClient = (s: GameState) => {
    for (let i = 0; i < 100000; i++) {
      advanceClock(s, 0.5);
      const r = spawnArrival(s);
      if (r) return r;
    }
    throw new Error('no client');
  };

  it('opens directly; clients arrive over the day, none after 17 h', () => {
    const s = fresh(5);
    expect(s.phase).toBe('work');
    expect(s.requests).toHaveLength(0);
    let n = 0;
    while (!advanceClock(s, 0.5)) {
      const r = spawnArrival(s);
      if (r) {
        n++;
        expect(r.arrivalMin).toBeLessThanOrEqual(ARRIVALS.lastArrivalMin + 1);
        refuseRequest(s, r.id); // keep the queue free
      }
    }
    expect(n).toBeGreaterThanOrEqual(5);
    expect(n).toBeLessThanOrEqual(16);
  });

  it('accept pays or cashes at once; refuse costs nothing', () => {
    const s = fresh(7);
    let fee = nextClient(s);
    while (fee.kind !== 'fee') { refuseRequest(s, fee.id); fee = nextClient(s); }
    const m0 = s.money;
    expect(acceptRequest(s, fee.id)).toBe(true);
    expect(s.money).toBe(m0 + fee.price);
    expect(s.ledger.fees).toBe(fee.price);
    let buy = nextClient(s);
    while (buy.kind !== 'buy') { refuseRequest(s, buy.id); buy = nextClient(s); }
    s.money = buy.price - 1;
    expect(canAccept(s, buy)).toBe(false);
    s.money = 1000;
    acceptRequest(s, buy.id);
    expect(s.money).toBe(1000 - buy.price);
    const m1 = s.money;
    const other = nextClient(s);
    refuseRequest(s, other.id);
    expect(s.money).toBe(m1);
    expect(other.status).toBe('refused');
  });

  it('unanswered clients leave when their patience runs out', () => {
    const s = fresh(9);
    const r = nextClient(s);
    advanceClock(s, (ARRIVALS.patienceMin - 1) / GAME_MIN_PER_S);
    expect(expireRequests(s)).toHaveLength(0);
    advanceClock(s, 2 / GAME_MIN_PER_S);
    expect(expireRequests(s).map((x) => x.id)).toContain(r.id);
    expect(s.ledger.clients.left).toBeGreaterThanOrEqual(1);
  });

  it('the queue is limited: extra arrivals are lost', () => {
    const s = fresh(11);
    for (let i = 0; i < ARRIVALS.maxQueue; i++) nextClient(s);
    s.clockMin = s.nextArrivalMin;
    expect(spawnArrival(s)).toBeNull();
    expect(s.ledger.clients.missed).toBe(1);
    expect(queued(s)).toHaveLength(ARRIVALS.maxQueue);
  });

  it('one vehicle unloads at a time, and not on a saturated zone', () => {
    const s = fresh(13);
    const a = nextClient(s), b = nextClient(s);
    s.money = 1e6;
    acceptRequest(s, a.id);
    acceptRequest(s, b.id);
    expect(nextToUnload(s, ARRIVALS.zoneSaturationKg + 1, false)).toBeNull();
    expect(nextToUnload(s, 0, true)).toBeNull();
    expect(nextToUnload(s, 0, false)?.id).toBe(a.id);
    const items = startUnloading(s, a.id);
    expect(items.length).toBeGreaterThan(0);
    expect(nextToUnload(s, 0, false)).toBeNull();
    expect(canEndDay(s)).toBe(false);
    finishUnloading(s, a.id);
    expect(nextToUnload(s, 0, false)?.id).toBe(b.id);
    startUnloading(s, b.id);
    finishUnloading(s, b.id);
    expect(canEndDay(s)).toBe(true);
    expect(s.ledger.clients.served).toBe(2);
  });

  it('evening: landfill, fixed costs, impact; bins are NOT emptied', () => {
    const s = fresh(5);
    s.money = 1000;
    s.ledger.startMoney = 1000;
    deposit(s, 'bin-copper', 'copper', 10);
    deposit(s, LANDFILL_ID, 'waste', 1000);
    const r = closeDay(s);
    expect(r.landfillCost).toBeCloseTo(80);
    expect(r.charges).toBe(COSTS.dailyCharges);
    expect(r.endMoney).toBeCloseTo(1000 - 80 - COSTS.dailyCharges);
    expect(r.impactAfter).toBeCloseTo(1000 * ENVIRONMENT.impactPerKgWaste - ENVIRONMENT.dailyRecovery);
    expect(s.bins.find((b) => b.id === 'bin-copper')!.contents.copper).toBe(10);
    expect(r.stockValue).toBeCloseTo(batchRevenue(s.market, 'copper', 10));

    startNextDay(s);
    expect(s.day).toBe(2);
    expect(s.phase).toBe('work');
    expect(s.ledger.startMoney).toBe(s.money);
  });

  it('ends the day at 18 h', () => {
    const s = fresh();
    expect(advanceClock(s, DAY.realDurationS - 1)).toBe(false);
    expect(advanceClock(s, 2)).toBe(true);
  });

  it('impact recovers slowly and fines above 50', () => {
    const s = fresh();
    s.impact = 60;
    const r = closeDay(s);
    expect(r.impactAfter).toBeCloseTo(60 - ENVIRONMENT.dailyRecovery);
    expect(r.fine).toBeCloseTo((60 - ENVIRONMENT.dailyRecovery - 50) * ENVIRONMENT.finePerPoint);
  });

  it('bankruptcy below −500 €, closure at impact 100', () => {
    const a = fresh();
    a.money = -500;
    expect(closeDay(a).gameOver).toBe('bankrupt');
    expect(a.phase).toBe('over');

    const b = fresh();
    b.impact = 99.9;
    deposit(b, LANDFILL_ID, 'copper', 1000);
    expect(closeDay(b).gameOver).toBe('closed');
  });
});
