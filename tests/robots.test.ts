import { SCENERY_SOLIDS } from '../src/data/decor';
import { describe, it, expect } from 'vitest';
import { createInitialState } from '../src/state/gameState';
import {
  buildNavGrid, findPath, isFree, lineOfSight, pathLength, binSpots, landfillSpots, dropSpotsFor, chooseDrop, chooseItem,
  compositeSpots, connected, duckAreas, garageBay, waitSpot, type ItemView, type RobotAbility,
} from '../src/systems/robots';
import { ROBOT, noFocus, type RobotJob } from '../src/data/robots';
import { robotTakes } from '../src/systems/team';
import { WORLD } from '../src/data/world';
import { buyMachine, machineFrame, placeMachine, receiverPose, toggleOverflow, overflowSides, overflowGate } from '../src/systems/machines';
import { buildDemoLine } from '../src/systems/demoLine';
import { LANDFILL_ID } from '../src/systems/containers';
import { overHopper } from '../src/systems/crusher';
import { LINE } from '../src/data/machines';

const fresh = () => {
  const s = createInitialState(1);
  s.money = 100000;
  return s;
};

describe('robots: yard map and routes', () => {
  it('blocks bins, vehicle bays and the landfill, leaves the yard open', () => {
    const s = fresh();
    const g = buildNavGrid(s);
    const bin = s.bins[0];
    expect(isFree(g, { x: bin.x, z: bin.z })).toBe(false);
    expect(isFree(g, { x: 0, z: 8 })).toBe(false); // unloading bay
    expect(isFree(g, { x: -17, z: -10 })).toBe(false); // landfill
    expect(isFree(g, { x: 0, z: 20 })).toBe(false); // road
    expect(isFree(g, { x: 0, z: -2 })).toBe(true); // unloading zone itself
    expect(isFree(g, { x: 6, z: -12 })).toBe(true);
  });

  it('finds a route around a row of bins, every leg clear', () => {
    const s = fresh();
    const g = buildNavGrid(s);
    // The three default bins stand side by side along z at x = 15.
    const a = { x: 15, z: -14 }, b = { x: 15, z: 1 };
    const p = findPath(g, a, b)!;
    expect(p).not.toBeNull();
    expect(p[0]).toEqual(a);
    expect(p[p.length - 1]).toEqual(b);
    expect(pathLength(p)).toBeGreaterThan(15);
    for (let i = 1; i < p.length; i++) expect(lineOfSight(g, p[i - 1], p[i])).toBe(true);
  });

  it('has no route into a walled-off spot', () => {
    const s = fresh();
    const g = buildNavGrid(s);
    expect(findPath(g, { x: 0, z: -2 }, { x: 0, z: 25 })).toBeNull();
  });

  it('routes from a stand point next to a bin (a blocked start) back into the yard', () => {
    const s = fresh();
    const g = buildNavGrid(s);
    const spot = binSpots(s.bins[1])[0];
    const p = findPath(g, spot.stand, { x: 0, z: -2 });
    expect(p).not.toBeNull();
  });
});

describe('robots: containers', () => {
  it('stands by a bin with the drop inside it, within reach', () => {
    const s = fresh();
    const g = buildNavGrid(s);
    const b = s.bins[0];
    const spots = binSpots(b);
    expect(spots.length).toBe(ROBOT.binStandsAlong.length * 2 + 1);
    const inner = { x0: b.x - WORLD.bins.length / 2, x1: b.x + WORLD.bins.length / 2, z0: b.z - WORLD.bins.width / 2, z1: b.z + WORLD.bins.width / 2 };
    for (const sp of spots) {
      expect(Math.hypot(sp.drop.x - sp.stand.x, sp.drop.z - sp.stand.z)).toBeLessThanOrEqual(ROBOT.reach);
      expect(sp.drop.x).toBeGreaterThan(inner.x0);
      expect(sp.drop.x).toBeLessThan(inner.x1);
      expect(sp.drop.z).toBeGreaterThan(inner.z0);
      expect(sp.drop.z).toBeLessThan(inner.z1);
    }
    // The middle bin of the row is reachable from its free long side at least.
    expect(chooseDrop(g, binSpots(s.bins[1]), { x: 0, z: -6 })).not.toBeNull();
  });

  it('drops waste over the landfill pit from the yard side', () => {
    const s = fresh();
    const g = buildNavGrid(s);
    const lf = WORLD.landfill;
    for (const sp of landfillSpots()) {
      expect(sp.drop.x).toBeLessThan(lf.x + lf.w / 2);
      expect(Math.abs(sp.drop.z - lf.z)).toBeLessThan(lf.opening / 2);
      expect(Math.hypot(sp.drop.x - sp.stand.x, sp.drop.z - sp.stand.z)).toBeLessThanOrEqual(ROBOT.reach);
    }
    const spot = chooseDrop(g, landfillSpots(), { x: 0, z: -6 });
    expect(spot).not.toBeNull();
    expect(findPath(g, { x: 0, z: -6 }, spot!.stand)).not.toBeNull();
  });

  it('takes each material to its own bins, waste to the landfill, nothing to a full bin', () => {
    const s = fresh();
    const steel = s.bins.find((b) => b.accepts === 'steel')!;
    expect(dropSpotsFor(s, 'steel', 5).every((d) => d.containerId === steel.id)).toBe(true);
    expect(dropSpotsFor(s, 'waste', 5).every((d) => d.containerId === LANDFILL_ID)).toBe(true);
    steel.contents.steel = steel.capacityKg;
    expect(dropSpotsFor(s, 'steel', 5)).toEqual([]);
  });
});

describe('robots: choosing an item', () => {
  const view = (o: Partial<ItemView>): ItemView => ({ id: 1, x: 0, y: 0.2, z: -2, speed: 0, massKg: 5, material: 'steel', ...o });
  const orders = (job: RobotJob, focus = noFocus()): RobotAbility => ({ takes: (it) => robotTakes({ job, focus }, it.material, it.def) });

  it('takes the nearest item lying still anywhere on the site, of a kind its job allows', () => {
    const s = fresh();
    const g = buildNavGrid(s);
    const items = [
      view({ id: 1, x: 1, z: -2 }),
      view({ id: 2, x: 3, z: -3 }),
      view({ id: 3, x: 4, z: -3, massKg: 35 }), // too heavy
      view({ id: 4, x: 4.5, z: -3.5, speed: 2 }), // still moving
      view({ id: 5, x: 5, z: -4, y: 1.3 }), // up on something
      view({ id: 6, x: 5.5, z: -4, material: 'waste' }),
    ];
    const pick = (job: RobotJob, skip = (_: number) => false) => chooseItem(s, g, items, { x: 6, z: -4 }, skip, [], orders(job))?.item.id;
    expect(pick('all')).toBe(6);
    expect(pick('metals')).toBe(2);
    expect(pick('waste')).toBe(6);
    expect(pick('metals', (id) => id === 2)).toBe(1);
    // The far end of the yard is part of its work too.
    expect(chooseItem(s, g, [view({ id: 7, x: -10, z: -25 })], { x: 26, z: -10 }, () => false)?.item.id).toBe(7);
  });

  it('sticks to its focus: materials, or precise items', () => {
    const s = fresh(), g = buildNavGrid(s), at = { x: 6, z: -4 };
    const items = [view({ id: 1, x: 5, def: 'radiator' }), view({ id: 2, x: 3, material: 'copper', def: 'copperPipe' })] as ItemView[];
    const pick = (focus: ReturnType<typeof noFocus>) => chooseItem(s, g, items, at, () => false, [], orders('all', focus))?.item.id;
    expect(pick(noFocus())).toBe(1);
    expect(pick({ mats: ['copper'], items: [] })).toBe(2);
    expect(pick({ mats: [], items: [items[1].def!] })).toBe(2);
    expect(pick({ mats: ['aluminium'], items: [] })).toBeUndefined();
  });

  it('clears its dock before nearer items elsewhere', () => {
    const s = fresh(), g = buildNavGrid(s);
    const items = [view({ id: 1, x: 9, z: -8 }), view({ id: 2, x: 1, z: -2 })];
    expect(chooseItem(s, g, items, { x: 10, z: -8 }, () => false)?.item.id).toBe(1);
    expect(chooseItem(s, g, items, { x: 10, z: -8 }, () => false, [], { dockFirst: 0 })?.item.id).toBe(2);
  });

  it('leaves items in a bin or on a drop-off pad alone, and composites while nothing takes them', () => {
    const s = fresh();
    const g = buildNavGrid(s);
    const b = s.bins[0];
    const pad = WORLD.dropPads.pads[0];
    const items = [view({ id: 1, x: b.x, z: b.z }), view({ id: 2, x: pad.x, z: pad.z }), view({ id: 3, x: 5, composite: true })];
    expect(compositeSpots(s)).toEqual([]);
    expect(chooseItem(s, g, items, { x: 10, z: -4 }, () => false)).toBeNull();
  });

  it('takes composites to a crusher that runs and has room, no more than it holds', () => {
    const s = fresh();
    s.machines.push({ id: 'c1', kind: 'crusher', x: 12, z: -8, rot: 0, mirror: false });
    const g = buildNavGrid(s), it1 = view({ id: 1, x: 8, z: -2, composite: true });
    const [spot] = compositeSpots(s);
    expect(spot.containerId).toBe('c1');
    expect(chooseDrop(g, [spot], { x: 8, z: -2 })).toBe(spot);
    // Let go over the hopper itself.
    expect(overHopper(machineFrame(s.machines[0]), spot.drop.x, 1.6, spot.drop.z)).toBe(true);
    const pick = (onTheWay: number) => chooseItem(s, g, [it1], { x: 10, z: -2 }, () => false, [], { compositesOnTheWay: onTheWay });
    expect(pick(0)?.item.id).toBe(1);
    expect(pick(LINE.crusher.capacity)).toBeNull();
    s.machines[0].stopped = true;
    expect(pick(0)).toBeNull();
  });

  it('reaches over a receiving floor\'s side wall, not into its funnel', () => {
    const s = fresh();
    buyMachine(s, 'receiver');
    const p = receiverPose();
    placeMachine(s, 'receiver', p.x, p.z, p.rot, p.mirror);
    const g = buildNavGrid(s);
    const rec = s.machines[0];
    // Along the floor's east edge, then in the middle of the funnel (toward the yard, −Z).
    const edge = view({ id: 1, x: rec.x + 4, z: rec.z + 3, y: 0.3 });
    const middle = view({ id: 2, x: rec.x, z: rec.z + 3, y: 0.3 });
    const funnel = view({ id: 3, x: rec.x + 3.5, z: rec.z - 1.5, y: 0.3 });
    const pick = (it: ItemView) => chooseItem(s, g, [it], { x: rec.x + 6, z: rec.z }, () => false)?.item.id ?? null;
    expect(pick(edge)).toBe(1);
    expect(pick(middle)).toBeNull();
    expect(pick(funnel)).toBeNull();
  });

  it('spreads over a container\'s stand points', () => {
    const s = fresh(), g = buildNavGrid(s), from = { x: 0, z: -6 };
    const spots = dropSpotsFor(s, 'steel', 5);
    const a = chooseDrop(g, spots, from)!, b = chooseDrop(g, spots, from, [a.stand])!;
    expect(Math.hypot(a.stand.x - b.stand.x, a.stand.z - b.stand.z)).toBeGreaterThan(ROBOT.radius * 2);
  });
});

describe('robots: the garage and waiting', () => {
  it('every bay leads to the whole yard', () => {
    const g = buildNavGrid(fresh());
    for (let i = 0; i < ROBOT.garage.bays + 3; i++) {
      const { front } = garageBay(i);
      expect(isFree(g, front), `bay ${i}`).toBe(true);
      expect(connected(g, front, { x: 0, z: -2 })).toBe(true);
    }
  });

  it('no prop of the scenery stands in the garage or on its forecourt', () => {
    const G = ROBOT.garage, m = 0.1; // The scenery's rectangles have a 10 cm margin.
    const area = { x0: G.x0, z0: G.z0, x1: G.spareX + ROBOT.radius, z1: G.z0 + G.bays * G.pitch };
    const hits = SCENERY_SOLIDS.filter((r) => r.x0 + m < area.x1 && r.x1 - m > area.x0 && r.z0 + m < area.z1 && r.z1 - m > area.z0);
    expect(hits).toEqual([]);
  });

  it('the demo line, with both docks, does not cut the yard in two: robots from the garage reach a container for everything', () => {
    const s = fresh();
    s.upgrades.dock2 = 1;
    buildDemoLine(s);
    const g = buildNavGrid(s), from = garageBay(0).front;
    for (const m of ['steel', 'aluminium', 'copper', 'waste'] as const) {
      expect(chooseDrop(g, dropSpotsFor(s, m, 5), from), m).not.toBeNull();
    }
  });

  it('waits aside: off the zone, clear of the stand points and of the others', () => {
    const s = fresh(), g = buildNavGrid(s), others = [{ x: 12, z: -6 }];
    const stand = binSpots(s.bins[1])[0].stand;
    const p = waitSpot(s, g, stand, others)!;
    for (const o of [...others, ...s.bins.flatMap(binSpots).map((x) => x.stand)]) expect(Math.hypot(o.x - p.x, o.z - p.z)).toBeGreaterThanOrEqual(ROBOT.waitClearM);
    const q = waitSpot(s, g, { x: 0, z: -2 }, [])!;
    expect(Math.abs(q.x) > 4.5 || Math.abs(q.z + 2) > 4).toBe(true);
  });

  it('drives under the middle of a straight belt, not through its legs', () => {
    const s = fresh();
    s.machines = [{ id: 'b', kind: 'belt', x: 4, z: -14, rot: 0, mirror: false }];
    const g = buildNavGrid(s);
    expect(isFree(g, { x: 4, z: -14 })).toBe(true);
    expect(isFree(g, { x: 2.6, z: -14 })).toBe(false);
    expect(lineOfSight(g, { x: 4, z: -16 }, { x: 4, z: -12 })).toBe(true);
    const [d] = duckAreas(s);
    expect(d.z0).toBeLessThan(-14.5);
    expect(d.z1).toBeGreaterThan(-13.5);
  });
});

describe('robots: receiving floor overflow', () => {
  const withReceiver = () => {
    const s = fresh();
    buyMachine(s, 'receiver');
    const p = receiverPose();
    placeMachine(s, 'receiver', p.x, p.z, p.rot, p.mirror);
    return { s, rec: s.machines[0] };
  };

  it('opens the gate on the side of the metal bins', () => {
    const { s, rec } = withReceiver();
    expect(overflowSides(s, rec)).toEqual({ pos: false, neg: false });
    expect(toggleOverflow(s, rec.id)).toBe(true);
    const sides = overflowSides(s, rec);
    expect(sides.pos).not.toBe(sides.neg);
    // The default bins stand to the east.
    expect(overflowGate(rec, sides.pos ? 1 : -1).x).toBeGreaterThan(rec.x);
    for (const b of s.bins) b.x = -b.x;
    expect(overflowSides(s, rec)).toEqual({ pos: sides.neg, neg: sides.pos });
    // Something right against that gate: the other one.
    const west = overflowGate(rec, sides.pos ? -1 : 1);
    Object.assign(s.bins[0], { x: west.x - 1.5, z: west.z });
    expect(overflowSides(s, rec)).toEqual(sides);
    // No bins at all: both.
    s.bins = [];
    expect(overflowSides(s, rec)).toEqual({ pos: true, neg: true });
    expect(toggleOverflow(s, rec.id)).toBe(false);
    expect(overflowSides(s, rec)).toEqual({ pos: false, neg: false });
  });

  it('leaves an item it could not deliver anywhere it can drive to', () => {
    const s = fresh();
    const g = buildNavGrid(s);
    const lf = landfillSpots()[0];
    expect(connected(g, { x: 6, z: -12 }, lf.stand)).toBe(true);
    expect(connected(g, { x: 6, z: -12 }, { x: 0, z: 20 })).toBe(false);
  });
});
