import { describe, it, expect } from 'vitest';
import { FACTORY, FACTORY_SITE, METALS } from '../src/data/factory';
import { LINE, LINE_TIERS, MACHINES } from '../src/data/machines';
import { createInitialState, deserializeState, serializeState, type GameState, type MachineState } from '../src/state/gameState';
import { beginDay, closeDay, startNextDay } from '../src/systems/day';
import { buyFactory, cartCanLoad, cartKg, emptyCart, factoryKg, feedIntake, feedsFactory, haul, loadCart, storeCapacity, takeBale, tickFactory } from '../src/systems/factory';
import { INTAKE_ID, extractorLinks, outletLink } from '../src/systems/metalFlow';
import { snapMachine, storeMachine, canPlaceMachine, machinePorts } from '../src/systems/machines';
import { binFootprint } from '../src/systems/layout';
import { lines, lineInfo, lineOf } from '../src/systems/line';
import { depositBale } from '../src/systems/containers';

/** A mill, standing, and a steel bin beside the belts that lead to the intake. */
function site(...more: ('drone' | 'night' | 'store' | 'foundry')[]): GameState {
  const s = createInitialState(3);
  s.sandbox = true;
  s.money = 1e6;
  beginDay(s);
  for (const i of ['land', 'mill', ...more] as const) expect(buyFactory(s, i)).toBe(true);
  s.factory.plants.mill.buildLeft = 0;
  return s;
}
const S = FACTORY_SITE.intake;
const belt = (id: string, k: number): MachineState => ({ id, kind: 'belt', x: S.x - 3 * k, z: S.z, rot: 0, mirror: false, tier: 1 });

/** Two belts to the intake, a bin 3 m south of them, the outlet between. */
function linked(s: GameState): MachineState {
  s.machines.push(belt('a', 1), belt('b', 2));
  const b = s.bins.find((x) => x.accepts === 'steel')!, half = MACHINES.extractor.length / 2;
  const m: MachineState = { id: 'x', kind: 'extractor', x: S.x - 5, z: S.z + LINE.extractor.outlet + half, rot: 1, mirror: false, tier: 1 };
  Object.assign(b, { x: m.x, z: 0, rot: 0 });
  b.z = m.z + half - binFootprint(b.x, 0, 0).z0;
  s.machines.push(m);
  return m;
}

describe('metal to the refinery', () => {
  it('the first workshop comes with an intake and a cart, which stay where they are', () => {
    const s = site();
    expect(s.machines.filter((m) => m.kind === 'intake')).toHaveLength(1);
    expect(storeMachine(s, INTAKE_ID)).toBeFalsy();
    expect(s.factory.cart).not.toBeNull();
    expect(lines(s).flat().some((m) => m.kind === 'intake')).toBe(false);
  });

  it('an outlet works against a metal bin, over belts that go all the way', () => {
    const s = site(), m = linked(s);
    expect(outletLink(s, m)).toBe('ok');
    expect(extractorLinks(s)).toHaveLength(1);
    expect(lineOf(s, 'a').map((x) => x.id).sort()).toEqual(['a', 'b', 'x']);
    expect(lineInfo(lineOf(s, 'a')).tier).toBe(1);
    const a = s.machines.findIndex((x) => x.id === 'a'), [gone] = s.machines.splice(a, 1);
    expect(outletLink(s, m)).toBe('noLink');
    s.machines.push(gone);
    s.machines = s.machines.filter((x) => x.id !== 'b');
    expect(outletLink(s, m)).toBe('noBelt');
    s.bins.find((x) => x.accepts === 'steel')!.x -= 15;
    expect(outletLink(s, m)).toBe('noBin');
  });

  it('an outlet placed near a bin turns and sticks to it', () => {
    const s = site(), b = s.bins.find((x) => x.accepts === 'steel')!;
    const r = binFootprint(b.x, b.z, b.rot);
    for (const [x, z] of [[b.x, r.z0 - 1.1], [b.x, r.z1 + 1.1], [r.x0 - 1.1, b.z], [r.x1 + 1.1, b.z]]) {
      const p = snapMachine(s, 'x', 'extractor', x, z, 0, false);
      const m: MachineState = { id: 'x', kind: 'extractor', x: p.x, z: p.z, rot: p.rot ?? 0, mirror: false, tier: 1 };
      s.machines.push(m);
      expect(outletLink(s, m)).toBe('noBelt');
      s.machines.pop();
    }
  });

  it('three outlets and a belt line can be laid from the bins at their usual place to the intake', () => {
    const s = site();
    let n = 0;
    const lay = (kind: MachineState['kind'], x: number, z: number, rot: number, mirror = false) => {
      const p = snapMachine(s, `n${n}`, kind, x, z, rot, mirror);
      const m: MachineState = { id: `n${n++}`, kind, x: p.x, z: p.z, rot: p.rot ?? rot, mirror, tier: 1 };
      expect(p.linked, `${kind} ${n}`).toBe(true);
      expect(canPlaceMachine(s, m.id, kind, m.x, m.z, m.rot, mirror), `${kind} ${n}`).toBe(true);
      s.machines.push(m);
      return m;
    };
    const bins = ['copper', 'aluminium', 'steel'].map((a) => s.bins.find((b) => b.accepts === a)!);
    const outs = bins.map((b) => lay('extractor', binFootprint(b.x, b.z, b.rot).x0 - 1, b.z, 0));
    // From the intake back to the bins: west, a turn, then south past the three of them.
    const back = (kind: MachineState['kind'], rot: number, mirror = false) => {
      const i = machinePorts(s.machines.find((m) => m.kind !== 'extractor' && !s.machines.some((o) => machinePorts(o).output && Math.hypot(machinePorts(o).output!.x - machinePorts(m).input!.x, machinePorts(o).output!.z - machinePorts(m).input!.z) < 0.02))!).input!;
      // Dropped roughly there: it snaps.
      const o = machinePorts({ kind, x: 0, z: 0, rot, mirror }).output!;
      return lay(kind, i.x - o.x + 0.3, i.z - o.z - 0.2, rot, mirror);
    };
    back('longBelt', 0);
    back('longBelt', 0);
    back('belt', 0);
    back('corner', 1);
    for (let i = 0; i < 6; i++) back('belt', 1);
    expect(outs.map((m) => outletLink(s, m))).toEqual(['ok', 'ok', 'ok']);
    expect(new Set(extractorLinks(s).map((l) => l.binId)).size).toBe(3);
  });

  it('bales leave the bin and reach the store, no metal lost', () => {
    const s = site(), m = linked(s), b = s.bins.find((x) => x.accepts === 'steel')!;
    b.contents.steel = 60;
    expect(takeBale(s, b.id)).toBe('steel');
    expect(b.contents.steel).toBeCloseTo(60 - FACTORY.bale.kg.steel, 5);
    expect(feedIntake(s, 'steel', FACTORY.bale.kg.steel, true)).toBe(true);
    expect(b.contents.steel + factoryKg(s)).toBeCloseTo(60, 5);
    expect(feedsFactory(s, 'steel')).toBe(true);
    s.factory.feed.steel = false;
    expect(takeBale(s, b.id)).toBeNull();
    expect(m.kind).toBe('extractor');
    s.factory.stock.raw.copper = storeCapacity(s);
    expect(feedIntake(s, 'steel', 25, true)).toBe(false);
  });

  it('a bale is not recycled twice', () => {
    const s = site(), before = s.recycling.recycledKg;
    feedIntake(s, 'steel', 25, true);
    depositBale(s, s.bins.find((x) => x.accepts === 'steel')!.id, 'steel', 25);
    expect(s.recycling.recycledKg).toBe(before);
    feedIntake(s, 'steel', 10, false);
    expect(s.recycling.recycledKg).toBe(before + 10);
  });

  it('the drone always brings less than one outlet, whatever its level and the metal', () => {
    const drone = (Math.max(...FACTORY.drone.loadKg) * 60) / FACTORY.drone.tripS;
    for (const m of METALS) expect((FACTORY.bale.kg[m] * 60 * LINE_TIERS[0].speed) / FACTORY.bale.everyS).toBeGreaterThan(drone * 1.15);
  });

  it('the drone is bought, and waits for the bin to be full enough', () => {
    const none = site();
    none.bins.find((x) => x.accepts === 'steel')!.contents.steel = 800;
    for (let i = 0; i < 100; i++) tickFactory(none, 0.5);
    expect(none.factory.drone).toBeNull();
    const s = site('drone'), b = s.bins.find((x) => x.accepts === 'steel')!;
    s.factory.droneAt.steel = 0.5;
    b.contents.steel = b.capacityKg * 0.45;
    tickFactory(s, 0.5);
    expect(s.factory.drone).toBeNull();
    b.contents.steel = b.capacityKg * 0.55;
    tickFactory(s, 0.5);
    expect(s.factory.drone?.metal).toBe('steel');
  });

  it('the cart takes what it can carry and empties into the store', () => {
    const s = site(), b = s.bins.find((x) => x.accepts === 'steel')!;
    b.contents.steel = 250;
    expect(loadCart(s, b.id)).toBeCloseTo(FACTORY.cart.kg, 5);
    expect(cartCanLoad(s, b.id)).toBe(0);
    expect(b.contents.steel).toBeCloseTo(250 - FACTORY.cart.kg, 5);
    emptyCart(s);
    expect(cartKg(s)).toBeCloseTo(0, 5);
    expect(factoryKg(s)).toBeCloseTo(FACTORY.cart.kg, 5);
  });

  it('outlets also work at night', () => {
    const s = site('foundry', 'night', 'store');
    linked(s);
    s.bins.find((x) => x.accepts === 'steel')!.contents.steel = 400;
    closeDay(s);
    expect(startNextDay(s).powder).toBeGreaterThan(100);
    const acc = new Map<string, number>();
    haul(s, extractorLinks(s), 5, acc);
    expect(acc.size).toBeLessThanOrEqual(1);
  });

  it('saves: the cart, the thresholds; an old refinery keeps its drone and gets the intake', () => {
    const s = site();
    s.factory.cart!.load.copper = 12;
    s.factory.droneAt.copper = 0.75;
    const back = deserializeState(serializeState(s));
    expect(back.factory).toEqual(s.factory);
    expect(back.machines).toEqual(s.machines);
    const old = JSON.parse(serializeState(s));
    delete old.factory.rev;
    delete old.factory.cart;
    delete old.factory.droneAt;
    old.machines = [];
    old.factory.owned.drone = 1;
    const now = deserializeState(JSON.stringify(old));
    expect(now.factory.owned.drone).toBe(2);
    expect(now.factory.cart).not.toBeNull();
    expect(now.machines.some((m) => m.kind === 'intake')).toBe(true);
  });

  it('nothing is placed where the intake stands', () => {
    const s = site();
    expect(canPlaceMachine(s, 'n', 'belt', S.x, S.z + 2, 0, false)).toBe(false);
  });
});
