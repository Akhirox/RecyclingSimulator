import { describe, it, expect } from 'vitest';
import { BREAKING, BREAK_BLOCK, COMPOSITE_IDS } from '../src/data/composites';
import { CATEGORIES } from '../src/data/economy';
import { ITEMS, ITEM_IDS, type ItemId } from '../src/data/items';
import { MATERIAL_IDS } from '../src/data/materials';
import { throwSpeed } from '../src/systems/carry';
import { breakBlockRect, compositeSplit, compositesAllowed, hitComposite, hitDamage, rewardBreak } from '../src/systems/composites';
import { LANDFILL_ID, binSale, depositMixed, totalMass } from '../src/systems/containers';
import { noBuildAreas, robotNoGo } from '../src/systems/docks';
import { overlaps } from '../src/systems/layout';
import { drawLot, itemValue } from '../src/systems/lots';
import { ejects, ejectsItem, machineRects, receiverPose } from '../src/systems/machines';
import { createInitialState, deserializeState, serializeState, type MachineState } from '../src/state/gameState';

const DEFS = COMPOSITE_IDS.map((id) => ITEMS[id]);

describe('breaking composite items', () => {
  it('ignores soft hits, whatever their number, even on the block', () => {
    for (const d of DEFS) {
      const soft = d.composite!.minDv * 0.99;
      expect(hitDamage(d.composite!, soft, true)).toBe(0);
      expect(hitComposite(d, 0, soft, true)).toEqual({ damage: 0, effect: 'none', clean: false });
    }
  });

  it('a full throw at the block breaks each one, an uncharged one at the ground none', () => {
    for (const d of DEFS) {
      // A flying item gains speed as it falls: at least the speed of the throw is lost against the block.
      const full = Math.hypot(throwSpeed(d.massKg, 1), 4.5);
      expect(hitComposite(d, 0, full, true).effect, d.id).toBe('broken');
      expect(hitComposite(d, 0, Math.hypot(throwSpeed(d.massKg, 0), 4.5), false).effect, d.id).toBe('none');
    }
  });

  it('counts three times on the block', () => {
    const c = ITEMS.crtTv.composite!;
    expect(hitDamage(c, 12, true)).toBeCloseTo(BREAKING.blockFactor * hitDamage(c, 12, false));
  });

  it('adds up the hits, then bursts', () => {
    const d = ITEMS.crtTv, dv = d.composite!.minDv * 1.2;
    let damage = 0, hits = 0, effect = 'none';
    while (effect !== 'broken' && hits < 50) {
      const r = hitComposite(d, damage, dv, false);
      expect(r.damage).toBeGreaterThan(damage);
      ({ damage, effect } = r);
      expect(r.clean).toBe(false);
      hits++;
    }
    expect(hits).toBeGreaterThan(1);
    expect(effect).toBe('broken');
  });

  it('is a clean break only on the first hit', () => {
    expect(hitComposite(ITEMS.crtTv, 0, 60, true)).toMatchObject({ effect: 'broken', clean: true });
    expect(hitComposite(ITEMS.crtTv, 1, 60, true)).toMatchObject({ effect: 'broken', clean: false });
  });

  it('never breaks an ordinary item', () => {
    expect(hitComposite(ITEMS.beam, 0, 100, true).effect).toBe('none');
  });

  it('gives experience, more for a clean break, and counts it', () => {
    const s = createInitialState();
    const plain = rewardBreak(s, false);
    expect(rewardBreak(s, true)).toBeGreaterThan(plain);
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

describe('machines, robots and the block', () => {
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

  it('the block is out of bounds for buildings and robots, and clear of the receiving floor', () => {
    const s = createInitialState(), r = breakBlockRect();
    expect(noBuildAreas(s)).toContainEqual(r);
    expect(robotNoGo(s).some((n) => n.x0 <= r.x0 && n.x1 >= r.x1 && n.z0 <= r.z0 && n.z1 >= r.z1)).toBe(true);
    const p = receiverPose(0);
    expect(machineRects('receiver', p.x, p.z, p.rot, p.mirror, true).some((m) => overlaps(m, r))).toBe(false);
    // Inside the dock's own margins: it takes nothing away from saved layouts, nor from the robots.
    expect(r.x1).toBeLessThanOrEqual(5.5);
    // The widest vehicle backs up along x = 0.
    expect(BREAK_BLOCK.x - BREAK_BLOCK.w / 2).toBeGreaterThan(2.5);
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
