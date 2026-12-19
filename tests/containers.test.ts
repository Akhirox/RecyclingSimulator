import { describe, it, expect } from 'vitest';
import { createInitialState, emptyMass, type BinState } from '../src/state/gameState';
import { deposit, binSale, canDeposit, landfillCostToday, landfillRemainingKg, LANDFILL_ID } from '../src/systems/containers';
import { CONTAINERS } from '../src/data/bins';

const bin = (contents: Partial<Record<'steel' | 'aluminium' | 'copper' | 'waste', number>>): BinState => ({
  id: 'b', accepts: 'copper', capacityKg: 1000, x: 0, z: 0, rot: 0, contents: { ...emptyMass(), ...contents },
});
const prices = { steel: 0.2, aluminium: 1, copper: 6, waste: -0.08 };

describe('binSale (purity)', () => {
  it('pays full price for a pure bin', () => {
    const s = binSale(bin({ copper: 10 }), prices);
    expect(s.purity).toBe(1);
    expect(s.multiplier).toBe(1);
    expect(s.value).toBeCloseTo(60);
  });

  it('10 % errors give −20 % (GDD example)', () => {
    const s = binSale(bin({ copper: 9, steel: 1 }), prices);
    expect(s.purity).toBeCloseTo(0.9);
    expect(s.multiplier).toBeCloseTo(0.8);
    expect(s.value).toBeCloseTo(9 * 6 * 0.8);
  });

  it('is worth nothing at 50 % errors or more', () => {
    expect(binSale(bin({ copper: 5, waste: 5 }), prices).value).toBe(0);
    expect(binSale(bin({ copper: 2, waste: 8 }), prices).value).toBe(0);
  });

  it('handles an empty bin', () => {
    const s = binSale(bin({}), prices);
    expect(s.value).toBe(0);
    expect(s.purity).toBe(1);
  });
});

describe('deposit', () => {
  it('adds to the right bin and flags correctness', () => {
    const st = createInitialState();
    const r1 = deposit(st, 'bin-copper', 'copper', 6);
    const r2 = deposit(st, 'bin-copper', 'steel', 4);
    expect(r1.correct).toBe(true);
    expect(r2.correct).toBe(false);
    const b = st.bins.find((x) => x.id === 'bin-copper')!;
    expect(b.contents.copper).toBe(6);
    expect(b.contents.steel).toBe(4);
  });

  it('fills the landfill for good and bills today\'s mass', () => {
    const st = createInitialState();
    expect(deposit(st, LANDFILL_ID, 'waste', 100).correct).toBe(true);
    expect(deposit(st, LANDFILL_ID, 'copper', 5).correct).toBe(false);
    expect(st.landfill.usedKg).toBe(105);
    expect(landfillCostToday(st)).toBeCloseTo(105 * CONTAINERS.landfillCostPerKg);
    expect(landfillRemainingKg(st)).toBe(20_000 - 105);
  });

  it('refuses items that do not fit in a bin (capacity)', () => {
    const st = createInitialState();
    const b = st.bins.find((x) => x.id === 'bin-copper')!;
    b.contents.copper = b.capacityKg - 5;
    expect(canDeposit(st, 'bin-copper', 5)).toBe(true);
    expect(canDeposit(st, 'bin-copper', 6)).toBe(false);
    st.landfill.usedKg = st.landfill.capacityKg;
    expect(canDeposit(st, LANDFILL_ID, 1)).toBe(false);
  });

  it('rejects unknown containers', () => {
    expect(() => deposit(createInitialState(), 'nope', 'steel', 1)).toThrow();
  });
});
