import { describe, it, expect } from 'vitest';
import { BREAKING, COMPOSITE_IDS } from '../src/data/composites';
import { CATEGORIES } from '../src/data/economy';
import { ITEMS, ITEM_IDS, type ItemId } from '../src/data/items';
import { MATERIAL_IDS } from '../src/data/materials';
import { throwSpeed } from '../src/systems/carry';
import { compositeSplit, compositesAllowed, hammerComposite, rewardBreak, throwComposite } from '../src/systems/composites';
import { LANDFILL_ID, binSale, depositMixed, totalMass } from '../src/systems/containers';
import { drawLot, itemValue } from '../src/systems/lots';
import { ejects, ejectsItem } from '../src/systems/machines';
import { createInitialState, deserializeState, serializeState, type MachineState } from '../src/state/gameState';

const DEFS = COMPOSITE_IDS.map((id) => ITEMS[id]);

describe('breaking composite items', () => {
  it('adds up the blows, shows it, then bursts', () => {
    const d = ITEMS.washingMachine, seen: string[] = [];
    for (let damage = 0, i = 0; i < 9 && seen.at(-1) !== 'broken'; i++) {
      const r = hammerComposite(d, damage, 1);
      expect(r.damage).toBeGreaterThan(damage);
      damage = r.damage;
      seen.push(r.effect);
    }
    expect(seen).toEqual(['cracked', 'nearly', 'nearly', 'broken']);
  });

  it('is a clean break on the first blow, or with a perfect one', () => {
    expect(hammerComposite(ITEMS.crtTv, 0, 9)).toMatchObject({ effect: 'broken', clean: true });
    expect(hammerComposite(ITEMS.crtTv, 1, 9)).toMatchObject({ effect: 'broken', clean: false });
    expect(hammerComposite(ITEMS.crtTv, 1, 9, true)).toMatchObject({ effect: 'broken', clean: true });
  });

  it('a hard throw cracks it but never breaks it; a soft one, or a fall from the hands, does nothing', () => {
    for (const d of DEFS) {
      expect(throwComposite(d, 0, Math.hypot(throwSpeed(d.massKg, 0), 4.5)), d.id).toMatchObject({ damage: 0, effect: 'none' });
      const hard = throwComposite(d, 0, throwSpeed(d.massKg, 1) + 3);
      expect(['cracked', 'nearly'], d.id).toContain(hard.effect);
      let damage = 0;
      for (let i = 0; i < 30; i++) damage = throwComposite(d, damage, 25).damage;
      expect(damage).toBeCloseTo(d.composite!.toughness * BREAKING.throwMaxShare);
      expect(throwComposite(d, damage, 25).effect).toBe('none');
    }
  });

  it('never breaks an ordinary item', () => {
    expect(hammerComposite(ITEMS.beam, 0, 100).effect).toBe('none');
    expect(throwComposite(ITEMS.beam, 0, 100).effect).toBe('none');
  });

  it('gives a premium and experience, more for a clean break, and counts it', () => {
    const s = createInitialState();
    const money = s.money, plain = rewardBreak(s, ITEMS.crtTv, false);
    expect(plain.eur).toBeGreaterThan(0);
    expect(s.money - money).toBe(plain.eur);
    expect(rewardBreak(s, ITEMS.crtTv, true).xp).toBeGreaterThan(plain.xp);
    expect(s.player.stats.broken).toBe(2);
  });
});

describe('pieces and materials', () => {
  it('bursts into 2 or 3 plain items of about its mass, of at least 2 materials', () => {
    for (const d of DEFS) {
      const pieces = d.composite!.pieces, sum = pieces.reduce((a, id) => a + ITEMS[id].massKg, 0);
      expect([2, 3]).toContain(pieces.length);
      expect(pieces.some((id) => ITEMS[id].composite)).toBe(false);
      expect(Math.abs(sum / d.massKg - 1), d.id).toBeLessThanOrEqual(0.1);
      expect(new Set(pieces.map((id) => ITEMS[id].material)).size, d.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('splits its own mass between its materials', () => {
    for (const d of DEFS) expect(totalMass(compositeSplit(d))).toBeCloseTo(d.massKg);
  });

  it('binned whole: one mistake, purity drops, nothing recycled', () => {
    const s = createInitialState(), bin = s.bins.find((b) => b.accepts === 'steel')!;
    bin.contents.steel = 100;
    const r = depositMixed(s, bin.id, compositeSplit(ITEMS.washingMachine));
    expect(r.correct).toBe(false);
    expect(r.kg).toBeCloseTo(ITEMS.washingMachine.massKg);
    expect(s.ledger.recycling.errors).toBe(1);
    expect(s.ledger.recycling.recycledKg).toBe(0);
    expect(totalMass(bin.contents)).toBeCloseTo(100 + ITEMS.washingMachine.massKg);
    expect(binSale(bin, { steel: 1, aluminium: 1, copper: 1, waste: 0 }).purity).toBeLessThan(1);
  });

  it('in the landfill: one mistake, all of it lost and paid for', () => {
    const s = createInitialState(), used = s.landfill.usedKg;
    expect(depositMixed(s, LANDFILL_ID, compositeSplit(ITEMS.crtTv)).correct).toBe(false);
    expect(s.landfill.usedKg - used).toBeCloseTo(ITEMS.crtTv.massKg);
    expect(s.ledger.recycling.errors).toBe(1);
  });

  it('is worth its pieces', () => {
    const prices = { steel: 0.2, aluminium: 1, copper: 5, waste: 0 };
    for (const d of DEFS) expect(itemValue(d.id, prices)).toBeCloseTo(d.composite!.pieces.reduce((a, id) => a + itemValue(id, prices), 0));
  });
});

describe('machines', () => {
  it('no separator takes a composite out, whatever it is set to', () => {
    const base = { id: 'm', x: 0, z: 0, rot: 0, mirror: false };
    const magnet = { ...base, kind: 'magnet' } as MachineState;
    expect(ejectsItem(magnet, ITEMS.beam)).toBe(true);
    for (const target of MATERIAL_IDS) {
      const sorter = { ...base, kind: 'sorter', target } as MachineState;
      expect(ejects(sorter, target)).toBe(true);
      for (const d of DEFS) expect(ejectsItem(sorter, d) || ejectsItem(magnet, d)).toBe(false);
    }
  });
});

describe('composites in the loads', () => {
  it('are 5 to 8 % of the items of each category', () => {
    for (const c of Object.values(CATEGORIES)) {
      const w = Object.entries(c.table) as [ItemId, number][];
      const share = w.filter(([id]) => ITEMS[id].composite).reduce((a, [, x]) => a + x, 0) / w.reduce((a, [, x]) => a + x, 0);
      expect(share, c.id).toBeGreaterThanOrEqual(0.05);
      expect(share, c.id).toBeLessThanOrEqual(0.08);
    }
  });

  it('not in the first two loads of a new game', () => {
    const s = createInitialState();
    expect(compositesAllowed(s)).toBe(false);
    s.finds.loads = 2;
    expect(compositesAllowed(s)).toBe(true);
    for (let i = 0; i < 40; i++) expect(drawLot('ferraille', 300, s, false).some((id) => ITEMS[id].composite)).toBe(false);
  });

  it('old saves without the counter get it at 0', () => {
    const s = createInitialState();
    delete (s.player.stats as Partial<typeof s.player.stats>).broken;
    expect(deserializeState(serializeState(s))!.player.stats.broken).toBe(0);
    expect(ITEM_IDS).toContain('washingMachine');
  });
});
