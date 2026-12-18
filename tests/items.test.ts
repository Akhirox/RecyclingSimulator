import { describe, it, expect } from 'vitest';
import { ITEMS, ITEM_IDS } from '../src/data/items';
import { MATERIALS } from '../src/data/materials';
import { CARRY } from '../src/data/carry';
import { canCarry, carrySpeedFactor, throwSpeed, maxCarryAccel } from '../src/systems/carry';
import { shapeVolume } from '../src/entities/items';

describe('item data', () => {
  it('has the 25 items with valid material, mass and parts', () => {
    expect(ITEM_IDS).toHaveLength(25);
    for (const id of ITEM_IDS) {
      const d = ITEMS[id];
      expect(d.id).toBe(id);
      expect(MATERIALS[d.material]).toBeDefined();
      expect(d.massKg).toBeGreaterThan(0);
      expect(d.parts.length).toBeGreaterThan(0);
      for (const p of d.parts) expect(shapeVolume(p.shape)).toBeGreaterThan(0);
    }
  });

  it('every item appears in at least one lot category', async () => {
    const { CATEGORIES } = await import('../src/data/economy');
    const used = new Set(Object.values(CATEGORIES).flatMap((c) => Object.keys(c.table)));
    for (const id of ITEM_IDS) expect(used.has(id)).toBe(true);
  });

  it('covers the 4 materials', () => {
    const mats = new Set(ITEM_IDS.map((id) => ITEMS[id].material));
    expect(mats).toEqual(new Set(['steel', 'aluminium', 'copper', 'waste']));
  });

  it('every v0.1 item can be carried', () => {
    for (const id of ITEM_IDS) expect(canCarry(ITEMS[id].massKg)).toBe(true);
  });
});

describe('carry rules', () => {
  it('refuses items above the max carry mass', () => {
    expect(canCarry(CARRY.maxCarryMassKg)).toBe(true);
    expect(canCarry(CARRY.maxCarryMassKg + 0.1)).toBe(false);
  });

  it('slows the player more with heavier items', () => {
    expect(carrySpeedFactor(0)).toBe(1);
    expect(carrySpeedFactor(25)).toBeLessThan(carrySpeedFactor(5));
    expect(carrySpeedFactor(CARRY.maxCarryMassKg)).toBeCloseTo(CARRY.minSpeedFactor);
    expect(carrySpeedFactor(1000)).toBeCloseTo(CARRY.minSpeedFactor);
  });

  it('throws light items faster, capped', () => {
    expect(throwSpeed(0.5)).toBe(CARRY.maxThrowSpeed);
    expect(throwSpeed(25)).toBeLessThan(throwSpeed(5));
  });

  it('can always lift the heaviest carryable item against gravity', () => {
    expect(maxCarryAccel(CARRY.maxCarryMassKg)).toBeGreaterThan(9.81 * 1.5);
  });
});
