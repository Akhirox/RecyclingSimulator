import { describe, it, expect } from 'vitest';
import { HAMMER, HAMMERS, HAMMER_TIERS } from '../src/data/hammer';
import { COMPOSITES, COMPOSITE_IDS } from '../src/data/composites';
import { PHYSICS } from '../src/data/physics';
import { ITEMS, ITEM_IDS } from '../src/data/items';
import { UPGRADES } from '../src/data/shop';
import { blowsLeft, hammerTier, knockSpeed, Swing, type Blow } from '../src/systems/hammer';
import { hammerComposite } from '../src/systems/composites';
import { createInitialState } from '../src/state/gameState';

const DT = 1 / 60;
/** Plays a swing; `hold` says which buttons are down at a time. Returns when the blows land and what they are worth. */
function play(s: Swing, seconds: number, hold: (t: number) => { left?: boolean; right?: boolean }): { t: number; blow: Blow }[] {
  const out: { t: number; blow: Blow }[] = [];
  for (let t = 0; t < seconds; t += DT) {
    const h = hold(t);
    if (s.update(DT, !!h.left, !!h.right) === 'impact') out.push({ t, blow: s.blow });
  }
  return out;
}
const plain = (tier: keyof typeof HAMMERS): Blow => ({ heavy: false, charge: 0, perfect: false, power: HAMMERS[tier].power });

describe('sledgehammer: the swing', () => {
  it('a click is one blow, after the wind-up and the strike', () => {
    const hits = play(new Swing(), 2, (t) => ({ left: t < 0.05 }));
    expect(hits).toHaveLength(1);
    expect(hits[0].t).toBeGreaterThan(HAMMER.windupS + HAMMER.strikeS - DT);
    expect(hits[0].t).toBeLessThan(HAMMER.windupS + HAMMER.strikeS + 5 * DT);
    expect(hits[0].blow).toMatchObject({ heavy: false, power: 1 });
  });

  it('held, the blows follow each other faster than one by one', () => {
    const hits = play(new Swing(), 3, () => ({ left: true }));
    expect(hits.length).toBeGreaterThanOrEqual(5);
    expect(hits[1].t - hits[0].t).toBeLessThan(HAMMER.windupS + HAMMER.strikeS + HAMMER.recoverS);
  });

  it('a heavy blow grows with the charge, and is perfect when let go right after the full charge', () => {
    const at = (hold: number) => play(new Swing(), hold + 1, (t) => ({ right: t < hold }))[0].blow;
    const short = at(0.1), half = at(HAMMER.chargeS / 2), full = at(HAMMER.chargeS + HAMMER.perfectS / 2), late = at(HAMMER.chargeS + HAMMER.perfectS + 0.3);
    expect(short.power).toBeLessThan(half.power);
    expect(half.power).toBeLessThan(late.power);
    expect(late.power).toBeCloseTo(HAMMER.heavyPower);
    expect(late.perfect).toBe(false);
    expect(full.perfect).toBe(true);
    expect(full.power).toBeCloseTo(HAMMER.heavyPower * HAMMER.perfectPower);
  });

  it('stays stuck for a moment on what it hits, and can be put away at any time', () => {
    const s = new Swing();
    while (s.update(DT, true, false) !== 'impact');
    s.land(0.05);
    expect(s.phase).toBe('stop');
    s.reset();
    expect(s.busy).toBe(false);
    s.land(0.05);
    expect(s.phase).toBe('idle');
  });
});

describe('sledgehammer: the damage', () => {
  /** Blows of this power until it bursts. */
  const count = (id: (typeof COMPOSITE_IDS)[number], power: number) => {
    for (let n = 1, damage = 0; n < 50; n++) {
      const r = hammerComposite(ITEMS[id], damage, power);
      if (r.effect === 'broken') return n;
      damage = r.damage;
    }
    return 50;
  };

  it('1 to 3 blows for everyday items, 4 at most, half as many with full charges', () => {
    for (const id of COMPOSITE_IDS) {
      const n = count(id, 1);
      expect(n, id).toBeLessThanOrEqual(ITEMS[id].massKg < 20 ? 3 : 4);
      expect(blowsLeft(COMPOSITES[id].toughness, 0, 'basic'), id).toBe(n);
      expect(count(id, HAMMER.heavyPower), id).toBeLessThanOrEqual(2);
    }
    expect(count('washingMachine', 1)).toBeGreaterThanOrEqual(3);
  });

  it('each hammer of the shop is stronger; the hydraulic one breaks everything in 1 or 2', () => {
    for (const id of COMPOSITE_IDS) {
      expect(count(id, HAMMERS.heavy.power), id).toBeLessThanOrEqual(count(id, 1));
      expect(count(id, HAMMERS.hydraulic.power), id).toBeLessThanOrEqual(2);
    }
    expect(count('washingMachine', HAMMERS.heavy.power)).toBeLessThan(count('washingMachine', 1));
  });

  it('the player holds the best one bought', () => {
    const s = createInitialState();
    expect(hammerTier(s)).toBe('basic');
    s.upgrades.heavySledge = 1;
    expect(hammerTier(s)).toBe('heavy');
    s.upgrades.hydroSledge = 1;
    expect(hammerTier(s)).toBe('hydraulic');
    for (const t of HAMMER_TIERS) if (HAMMERS[t].upgrade) expect(UPGRADES.some((u) => u.id === HAMMERS[t].upgrade)).toBe(true);
  });

  it('knocks light things further than heavy ones, always under the speed limit', () => {
    const top: Blow = { heavy: true, charge: 1, perfect: true, power: 5 };
    expect(knockSpeed(2, plain('basic'))).toBeGreaterThan(knockSpeed(25, plain('basic')));
    for (const id of ITEM_IDS) expect(knockSpeed(ITEMS[id].massKg, top)).toBeLessThan(PHYSICS.maxItemSpeed / 2);
  });
});
