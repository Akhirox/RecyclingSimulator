import { describe, expect, it } from 'vitest';
import { createInitialState, deserializeState, serializeState, type Request } from '../src/state/gameState';
import { beginDay } from '../src/systems/day';
import { nextToUnload } from '../src/systems/requests';
import { answerWeighing, drawWeighings, loadKg, makeWeighing, plausible, supplement, tickWeighing } from '../src/systems/weighing';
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

  it('pays and judges the four answers', () => {
    const run = (cheat: boolean, bill: boolean) => {
      const s = game();
      const r = req({ weighing: { excessKg: 100, excuse: 'people', aboard: 1, cheat, stage: 'asked', leftS: 9 } });
      s.requests = [r];
      const money = s.money;
      const out = answerWeighing(s, 'c1', bill)!;
      expect(s.money - money).toBe(out.eur);
      expect(answerWeighing(s, 'c1', bill)).toBeNull();
      return { ...out, rep: s.reputation - REPUTATION.start, bill: supplement(r), load: loadKg(r) };
    };
    const a = run(true, true), b = run(false, true), c = run(false, false), d = run(true, false);
    expect([a.right, b.right, c.right, d.right]).toEqual([true, false, true, false]);
    expect(a.eur).toBe(a.bill);
    expect(a.load).toBe(300);
    expect(b.load).toBe(200);
    expect(b.rep).toBeLessThan(0);
    expect(c.rep).toBeGreaterThan(0);
    expect(d.eur).toBe(0);
  });

  it('never blocks the road: the client leaves after a while, the gantry answers alone', () => {
    const s = game();
    const r = req({ weighing: { excessKg: 100, excuse: 'scale', aboard: 1, cheat: true, stage: 'road', leftS: 0 } });
    s.requests = [r];
    expect(tickWeighing(s, r, 1)).toBe('asked');
    let out: unknown = null, t = 0;
    while (!out && t < 200) { out = tickWeighing(s, r, 1); t++; }
    expect(out).toMatchObject({ kind: 'left' });
    expect(t).toBeLessThanOrEqual(WEIGHING.waitS + 1);
    const r2 = req({ id: 'c2', weighing: { excessKg: 100, excuse: 'scale', aboard: 1, cheat: true, stage: 'asked', leftS: WEIGHING.waitS } });
    s.requests = [r2];
    s.upgrades.gantry = 1;
    out = null; t = 0;
    while (!out && t < 200) { out = tickWeighing(s, r2, 1); t++; }
    expect(out).toMatchObject({ kind: 'billedCheat' });
    expect(t).toBeLessThan(5);
  });
});

describe('second dock', () => {
  it('never takes an odd weight: its way in does not cross the weighbridge', () => {
    const s = game();
    s.upgrades.dock2 = 1;
    const w = { excessKg: 100, excuse: 'scale' as const, aboard: 1, cheat: true, stage: 'road' as const, leftS: 9 };
    s.requests = [req({ status: 'queued', weighing: w }), req({ id: 'c2', status: 'queued' })];
    expect(nextToUnload(s, [50, 0])).toMatchObject({ request: { id: 'c1' }, dock: 0 });
    expect(nextToUnload(s, [9999, 0])).toMatchObject({ request: { id: 'c2' }, dock: 1 });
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
