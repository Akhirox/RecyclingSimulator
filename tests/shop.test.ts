import { describe, it, expect } from 'vitest';
import { createInitialState, deserializeState, serializeState, type GameState } from '../src/state/gameState';
import { beginDay, closeDay } from '../src/systems/day';
import {
  buyUpgrade, canBuy, nextPrice, binCapacityKg, zoneLimitKg, isAvailable, padCount, carryMinSpeedFactor,
} from '../src/systems/shop';
import { freePad } from '../src/systems/dropoffs';
import { canPlaceBin } from '../src/systems/layout';
import { UPGRADES, SHOP } from '../src/data/shop';
import { SCHEDULE } from '../src/data/economy';
import { accessOf, dailyClientCount } from '../src/systems/requests';
import { CARRY } from '../src/data/carry';
import { BIN_DEFS } from '../src/data/bins';
import { carrySpeedFactor } from '../src/systems/carry';

/** An evening with plenty of cash. */
const evening = (money = 10_000): GameState => {
  const s = createInitialState(5);
  beginDay(s);
  closeDay(s);
  s.money = money;
  return s;
};
const price = (id: string, lv = 0) => UPGRADES.find((u) => u.id === id)!.prices[lv];

describe('evening shop (GDD § 8.4)', () => {
  it('with the cash, up to the last level, day or evening', () => {
    const s = evening(price('tablet') - 1);
    expect(canBuy(s, 'tablet')).toBe(false);
    s.money += 1;
    expect(buyUpgrade(s, 'tablet')).toBe(true);
    expect(s.money).toBe(0);
    expect(nextPrice(s, 'tablet')).toBeNull();
    s.money = 9999;
    expect(buyUpgrade(s, 'tablet')).toBe(false);
    const w = createInitialState(1);
    w.money = 9999;
    beginDay(w);
    expect(buyUpgrade(w, 'zone')).toBe(true); // during the day too
  });

  it('bigger bins: +50 % per level, extra bins included', () => {
    const s = evening();
    buyUpgrade(s, 'binSize');
    for (const b of s.bins) expect(b.capacityKg).toBeCloseTo(BIN_DEFS.find((d) => d.accepts === b.accepts)!.capacityKg * 1.5);
    buyUpgrade(s, 'extraBin', 'copper');
    expect(s.bins).toHaveLength(4);
    const extra = s.bins[3];
    expect(extra.accepts).toBe('copper');
    expect(extra.capacityKg).toBeCloseTo(binCapacityKg(s, 'copper'));
    expect(canPlaceBin(s, extra.id, extra.x, extra.z, extra.rot)).toBe(true);
    buyUpgrade(s, 'binSize');
    expect(extra.capacityKg).toBeCloseTo(BIN_DEFS.find((d) => d.accepts === 'copper')!.capacityKg * 2);
  });

  it('zone, trolley and third pad change the rules', () => {
    const s = evening();
    expect(zoneLimitKg(s)).toBe(SCHEDULE.zoneSaturationKg);
    expect(padCount(s)).toBe(2);
    expect(carryMinSpeedFactor(s)).toBe(CARRY.minSpeedFactor);
    expect(buyUpgrade(s, 'pad')).toBe(false); // needs the drop-off expansion first
    for (const id of ['zone', 'trolley', 'dropoffs', 'pad'] as const) expect(buyUpgrade(s, id)).toBe(true);
    expect(zoneLimitKg(s)).toBe(SHOP.zoneBigKg);
    expect(padCount(s)).toBe(3);
    expect(carrySpeedFactor(CARRY.maxCarryMassKg, carryMinSpeedFactor(s))).toBeCloseTo(SHOP.trolleyMinSpeedFactor);
    s.dropoffs.push(
      { requestId: 'a', padIndex: 0, fee: 1, status: 'onPad', droppedAtMin: 0, deadlineMin: 0, emptiedAtMin: null, paid: 0 },
      { requestId: 'b', padIndex: 1, fee: 1, status: 'onPad', droppedAtMin: 0, deadlineMin: 0, emptiedAtMin: null, paid: 0 },
    );
    expect(freePad(s)).toBe(2);
  });

  it('a save with the old shelter gets its price back', () => {
    const s = evening(), old = JSON.parse(serializeState(s));
    old.upgrades.shelter = 1;
    old.shelter = { x: 1, z: 1, rot: 0 };
    const back = deserializeState(JSON.stringify(old));
    expect(back.money).toBe(s.money + SHOP.shelterRefund);
    expect(deserializeState(serializeState(back)).money).toBe(back.money);
  });

  it('expansions bring clients, vehicles and loads; some need another one first', () => {
    const s = evening();
    const base = dailyClientCount(s);
    expect(accessOf(s).vehicles.has('van')).toBe(false);
    expect(isAvailable(s, 'demolition')).toBe(false);
    expect(buyUpgrade(s, 'demolition')).toBe(false);
    expect(buyUpgrade(s, 'ads')).toBe(true);
    expect(buyUpgrade(s, 'pros')).toBe(true);
    expect(buyUpgrade(s, 'demolition')).toBe(true);
    const a = accessOf(s);
    expect(a.vehicles.has('van') && a.vehicles.has('dumpTruck')).toBe(true);
    expect(a.categories.has('demolition')).toBe(true);
    expect(dailyClientCount(s)).toBe(base + 2 + 1 + 1);
  });

  it('saves from before the new day loop are not loaded', () => {
    const s = createInitialState(1) as unknown as Record<string, unknown>;
    s.version = 8;
    expect(() => deserializeState(JSON.stringify(s))).toThrow();
  });
});
