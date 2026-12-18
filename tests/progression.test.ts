import { describe, it, expect } from 'vitest';
import { createInitialState, deserializeState, type GameState } from '../src/state/gameState';
import { beginDay, closeDay } from '../src/systems/day';
import { deposit, LANDFILL_ID } from '../src/systems/containers';
import { levelOf, nextTier, recyclingRate, lateDropoffPenalty } from '../src/systems/reputation';
import { arrivalWeights, makeRequest, acceptRequest, startUnloading, finishUnloading, expireRequests } from '../src/systems/requests';
import { containerDropped, checkPickup, completePickup, dropoffFor } from '../src/systems/dropoffs';
import { drawObjectives, checkObjectives, objectiveProgress } from '../src/systems/objectives';
import { REPUTATION, TIERS, OBJECTIVES } from '../src/data/progression';
import { ARRIVALS } from '../src/data/economy';

const setup = (rep = 0): GameState => {
  const s = createInitialState(11);
  s.reputation = rep;
  beginDay(s);
  s.clockMin = 9 * 60;
  return s;
};

describe('reputation tiers (GDD § 8.1)', () => {
  it('maps reputation to 5 levels', () => {
    expect(levelOf(0)).toBe(1);
    expect(levelOf(TIERS[1].at - 1)).toBe(1);
    expect(levelOf(TIERS[1].at)).toBe(2);
    expect(levelOf(100)).toBe(5);
    const n = nextTier(10)!;
    expect(n.level).toBe(2);
    expect(n.missing).toBe(TIERS[1].at - 10);
    expect(nextTier(100)).toBeNull();
  });

  it('unlocks bigger vehicles with the reputation', () => {
    const low = arrivalWeights(setup(0));
    expect(low.van).toBe(0);
    expect(low.dumpTruck).toBe(0);
    expect(low.car).toBeGreaterThan(0);
    const high = arrivalWeights(setup(TIERS[2].at));
    expect(high.van).toBeGreaterThan(0);
    expect(high.dumpTruck).toBeGreaterThan(0);
    expect(high.hookTruck).toBeGreaterThan(low.hookTruck);
  });

  it('goes up when a client is served, down when one leaves unanswered', () => {
    const s = setup(10);
    const r = makeRequest(s, 'car', 'toutVenant', 'a', s.clockMin);
    s.requests.push(r);
    acceptRequest(s, r.id);
    startUnloading(s, r.id);
    finishUnloading(s, r.id);
    expect(s.reputation).toBe(10 + REPUTATION.served);
    const r2 = makeRequest(s, 'car', 'toutVenant', 'b', s.clockMin);
    s.requests.push(r2);
    s.clockMin += ARRIVALS.patienceMin;
    expireRequests(s);
    expect(s.reputation).toBe(10 + REPUTATION.served + REPUTATION.clientLeft);
  });

  it('drop-offs: +3 on time, a penalty in proportion to the lateness, the most when taken back full', () => {
    expect(lateDropoffPenalty(1)).toBe(0);
    expect(lateDropoffPenalty(0.95)).toBe(-1);
    expect(lateDropoffPenalty(0)).toBe(-REPUTATION.dropoffLateMax);
    const run = (emptyAt: ((delay: number) => number) | null) => {
      const s = setup(20);
      const r = makeRequest(s, 'hookTruck', 'toutVenant', 'h', s.clockMin);
      s.requests.push(r);
      acceptRequest(s, r.id);
      containerDropped(s, r.id);
      const d = dropoffFor(s, r.id)!;
      const delay = d.deadlineMin - d.droppedAtMin;
      s.clockMin += emptyAt ? emptyAt(delay) : delay * 2;
      checkPickup(s, d, emptyAt !== null);
      completePickup(s, d, emptyAt !== null);
      return s.reputation - 20;
    };
    expect(run(() => 30)).toBe(REPUTATION.dropoffOnTime);
    expect(run((delay) => delay * 1.5)).toBe(-2);
    expect(run(null)).toBe(-REPUTATION.dropoffLateMax);
  });
});

describe('recycling rate (GDD § 8.3)', () => {
  it('counts only metal in the right bin as recycled, waste in the landfill as processed', () => {
    const s = setup();
    const steelBin = s.bins.find((b) => b.accepts === 'steel')!;
    deposit(s, steelBin.id, 'steel', 30);
    deposit(s, LANDFILL_ID, 'waste', 60);
    deposit(s, steelBin.id, 'copper', 10);
    expect(s.ledger.recycling).toEqual({ recycledKg: 30, totalKg: 100, errors: 1 });
    expect(recyclingRate(s.ledger.recycling)).toBeCloseTo(0.3);
    expect(s.recycling.totalKg).toBe(100);
    expect(recyclingRate({ recycledKg: 0, totalKg: 0, errors: 0 })).toBeNull();
  });
});

describe('daily objectives (GDD § 8.2)', () => {
  it('draws 3 different objectives each morning', () => {
    const s = setup();
    expect(s.objectives).toHaveLength(OBJECTIVES.perDay);
    for (let i = 0; i < 20; i++) {
      const o = drawObjectives(s);
      expect(new Set(o.map((x) => x.kind)).size).toBe(OBJECTIVES.perDay);
      for (const x of o) if (x.kind === 'sell') expect(x.material).toBeDefined();
    }
  });

  it('completes as soon as the target is reached: cash and reputation', () => {
    const s = setup(5);
    s.objectives = [{ kind: 'serve', target: 2, done: false, reward: 40 }];
    s.ledger.clients.served = 1;
    expect(checkObjectives(s).done).toHaveLength(0);
    s.ledger.clients.served = 2;
    const money = s.money;
    expect(checkObjectives(s).done).toHaveLength(1);
    expect(s.money).toBe(money + 40);
    expect(s.reputation).toBe(5 + REPUTATION.objective);
    expect(checkObjectives(s).done).toHaveLength(0); // once
  });

  it('"no sorting error" and the rate are judged at closing, with enough sorted', () => {
    const s = setup();
    const steel = s.bins.find((b) => b.accepts === 'steel')!.id;
    s.objectives = [
      { kind: 'noErrors', target: 0, done: false, reward: 40 },
      { kind: 'rate', target: 50, done: false, reward: 40 },
    ];
    deposit(s, steel, 'steel', 100);
    expect(checkObjectives(s).done).toHaveLength(0);
    expect(checkObjectives(s, true).done).toHaveLength(0); // 100 kg < minimum
    deposit(s, LANDFILL_ID, 'waste', 60);
    expect(objectiveProgress(s, s.objectives[1]).value).toBe(63);
    expect(checkObjectives(s, true).done.map((o) => o.kind)).toEqual(['noErrors', 'rate']);
    const t = setup();
    t.objectives = [{ kind: 'noErrors', target: 0, done: false, reward: 40 }];
    deposit(t, LANDFILL_ID, 'steel', 200);
    expect(objectiveProgress(t, t.objectives[0]).failed).toBe(true);
    expect(checkObjectives(t, true).done).toHaveLength(0);
  });

  it('the evening report carries reputation, objectives and recycling; high impact costs reputation', () => {
    const s = setup(30);
    s.impact = 70;
    s.objectives = [{ kind: 'serve', target: 99, done: false, reward: 40 }];
    const r = closeDay(s);
    expect(r.reputationBefore).toBe(30);
    expect(r.reputationAfter).toBe(30 + REPUTATION.highImpact);
    expect(r.objectives[0].done).toBe(false);
    expect(r.recyclingToday.totalKg).toBe(0);
  });

  it('loads a save from before reputation', () => {
    const s = createInitialState(1) as unknown as Record<string, unknown>;
    s.version = 6;
    delete s.reputation;
    delete s.objectives;
    delete s.recycling;
    const ledger = { ...(s.ledger as object) } as Record<string, unknown>;
    delete ledger.recycling;
    s.ledger = ledger;
    const back = deserializeState(JSON.stringify(s));
    expect(back.reputation).toBe(REPUTATION.start);
    expect(back.ledger.recycling.totalKg).toBe(0);
  });
});
