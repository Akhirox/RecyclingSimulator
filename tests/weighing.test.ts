import { describe, expect, it } from 'vitest';
import { createInitialState, deserializeState, serializeState, type Request } from '../src/state/gameState';
import { beginDay } from '../src/systems/day';
import { drawWeighings, makeWeighing, plausible } from '../src/systems/weighing';
import { addReputation, closeReputation, reputationClients, reputationFee } from '../src/systems/reputation';
import { REPUTATION, WEIGHING } from '../src/data/weighing';

const req = (over: Partial<Request> = {}): Request => ({
  id: 'c1', vehicle: 'carTrailer', category: 'toutVenant', kind: 'fee', nominalKg: 200, price: 60, arrivalMin: 500, status: 'unloading', ...over,
});
const game = (seed = 1) => { const s = createInitialState(seed); beginDay(s); return s; };

describe('weighbridge checks', () => {
  it('always gives the player what it takes to judge: a cheat\'s reason never holds up, an honest one always does', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const s = game(seed);
      s.today.weather = seed % 2 ? 'rain' : 'clear';
      for (const vehicle of ['car', 'carTrailer', 'van', 'dumpTruck'] as const) {
        const w = makeWeighing(s, { vehicle, nominalKg: 60 + seed });
        expect(plausible(w.excuse, w.excessKg, vehicle, s.today.weather, w.aboard)).toBe(!w.cheat);
        expect(w.excessKg).toBeGreaterThan(0);
      }
    }
  });

  it('spares the first day, shows one on the second, and stays rare', () => {
    const s = game();
    expect(s.requests.some((r) => r.weighing)).toBe(false);
    s.day = WEIGHING.fromDay;
    const list = [req(), req({ id: 'c2' }), req({ id: 'c3' })];
    drawWeighings(s, list);
    expect(list[1].weighing).toBeDefined();
    s.day = 9;
    const many = Array.from({ length: 40 }, (_, i) => req({ id: `m${i}` }));
    drawWeighings(s, many);
    expect(many.filter((r) => r.weighing).length).toBeLessThanOrEqual(WEIGHING.maxPerDay);
  });
});

describe('reputation', () => {
  it('moves fees and clients, within bounds, and is saved', () => {
    const s = game();
    expect(reputationFee(s)).toBe(1);
    addReputation(s, 500);
    expect(s.reputation).toBe(100);
    expect(reputationFee(s)).toBeCloseTo(1 + REPUTATION.feeSpread);
    expect(reputationClients(s)).toBe(1);
    expect(deserializeState(serializeState(s)).reputation).toBe(100);
    addReputation(s, -500);
    expect(reputationClients(s)).toBe(-1);
  });
  it('grows with clean days and falls with clients never served', () => {
    const s = game();
    expect(closeReputation(s, { cleared: true, gradeS: true, turnedAway: 0, leftoverKg: 0 })).toBeGreaterThan(0);
    expect(closeReputation(s, { cleared: false, gradeS: false, turnedAway: 9, leftoverKg: 900 })).toBeGreaterThanOrEqual(REPUTATION.turnedAwayMin + REPUTATION.leftover - 1);
    expect(s.reputation).toBeLessThan(REPUTATION.start);
  });
});
