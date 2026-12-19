import { describe, it, expect } from 'vitest';
import { createInitialState } from '../src/state/gameState';
import {
  buildNavGrid, findPath, isFree, lineOfSight, pathLength, binSpots, landfillSpots, dropSpotsFor, chooseDrop, chooseItem,
  dockPark, robotObstacles, connected, type ItemView,
} from '../src/systems/robots';
import { ROBOT, robotTakes } from '../src/data/robots';
import { WORLD } from '../src/data/world';
import { buyMachine, placeMachine, cycleRobotFilter, snapMachine, feedsInto, machinesDailyCost, canPlaceMachine, receiverPose, toggleOverflow, overflowSides, overflowGate } from '../src/systems/machines';
import { MACHINES } from '../src/data/machines';
import { LANDFILL_ID } from '../src/systems/containers';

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

  it('takes the nearest item lying still in its area, of a kind it takes', () => {
    const s = fresh();
    const g = buildNavGrid(s);
    const dock = { x: 6, z: -4 };
    const items = [
      view({ id: 1, x: 1, z: -2 }),
      view({ id: 2, x: 3, z: -3 }),
      view({ id: 3, x: 4, z: -3, massKg: 35 }), // too heavy
      view({ id: 4, x: 4.5, z: -3.5, speed: 2 }), // still moving
      view({ id: 5, x: 5, z: -4, y: 1.3 }), // up on something
      view({ id: 6, x: 5.5, z: -4, material: 'waste' }),
      view({ id: 7, x: -10, z: -25 }), // out of its area
    ];
    const pick = (filter: 'all' | 'metals' | 'waste', skip = (_: number) => false) =>
      chooseItem(s, g, items, { x: 6, z: -4 }, dock, filter, skip)?.item.id;
    expect(pick('all')).toBe(6);
    expect(pick('metals')).toBe(2);
    expect(pick('waste')).toBe(6);
    expect(pick('metals', (id) => id === 2)).toBe(1);
  });

  it('leaves items in a bin or on a drop-off pad alone', () => {
    const s = fresh();
    const g = buildNavGrid(s);
    const b = s.bins[0];
    const pad = WORLD.dropPads.pads[0];
    const items = [view({ id: 1, x: b.x, z: b.z }), view({ id: 2, x: pad.x, z: pad.z })];
    expect(chooseItem(s, g, items, { x: 10, z: -4 }, { x: 6, z: -4 }, 'all', () => false)).toBeNull();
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
    const pick = (it: ItemView) => chooseItem(s, g, [it], { x: rec.x + 6, z: rec.z }, { x: rec.x + 6, z: rec.z }, 'all', () => false)?.item.id ?? null;
    expect(pick(edge)).toBe(1);
    expect(pick(middle)).toBeNull();
    expect(pick(funnel)).toBeNull();
  });

  it('filters by setting', () => {
    expect(robotTakes('all', 'copper')).toBe(true);
    expect(robotTakes('metals', 'waste')).toBe(false);
    expect(robotTakes('metals', 'aluminium')).toBe(true);
    expect(robotTakes('waste', 'steel')).toBe(false);
  });
});

describe('robots: the dock as a machine', () => {
  it('is bought, placed, set and billed like a machine, but never joins the line', () => {
    const s = fresh();
    expect(buyMachine(s, 'robot')).toBe(true);
    const id = placeMachine(s, 'robot', 6, -12, 0, false)!;
    expect(id).not.toBeNull();
    const m = s.machines.find((x) => x.id === id)!;
    expect(m.filter).toBe('all');
    expect(cycleRobotFilter(s, id)).toBe('metals');
    expect(cycleRobotFilter(s, id)).toBe('waste');
    expect(cycleRobotFilter(s, id)).toBe('all');
    expect(machinesDailyCost(s)).toBe(MACHINES.robot.dailyCost);
    // A belt placed right after it does not snap to it, and nothing feeds into it.
    buyMachine(s, 'belt');
    expect(snapMachine(s, 'x', 'belt', 6 + 0.7 + 1.5 + 0.3, -12, 0, false).linked).toBe(false);
    expect(feedsInto(s, m)).toBeNull();
  });

  it('parks on its pad, clear of its post, and robots can drive over other pads', () => {
    const s = fresh();
    buyMachine(s, 'robot');
    placeMachine(s, 'robot', 6, -12, 1, false);
    const d = s.machines[0];
    const g = buildNavGrid(s);
    const park = dockPark(d);
    expect(Math.hypot(park.x - d.x, park.z - d.z)).toBeLessThan(0.5);
    // Only the post is an obstacle.
    expect(robotObstacles(s).length).toBe(ROBOT.noGo.length + s.bins.length + 1);
    expect(findPath(g, { x: 0, z: -2 }, park)).not.toBeNull();
    expect(canPlaceMachine(s, 'y', 'robot', 0, 8, 0, false)).toBe(false); // not in the bay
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

  it('opens the gates with E, toward the robots near them', () => {
    const { s, rec } = withReceiver();
    expect(overflowSides(s, rec)).toEqual({ pos: false, neg: false });
    expect(toggleOverflow(s, rec.id)).toBe(true);
    // No robot near: both gates.
    expect(overflowSides(s, rec)).toEqual({ pos: true, neg: true });
    // A dock beside the +v gate: only that one.
    const gp = overflowGate(rec, 1);
    buyMachine(s, 'robot');
    const out = { x: gp.x + Math.sign(gp.x - rec.x) * 3, z: gp.z };
    expect(placeMachine(s, 'robot', out.x, out.z, 0, false)).toBeTruthy();
    expect(overflowSides(s, rec)).toEqual({ pos: true, neg: false });
    expect(toggleOverflow(s, rec.id)).toBe(false);
    expect(overflowSides(s, rec)).toEqual({ pos: false, neg: false });
  });

  it('leaves an item it could not deliver anywhere it can drive to', () => {
    const s = fresh();
    const g = buildNavGrid(s);
    // The landfill's stand points are reachable from the yard; the road is not.
    const lf = landfillSpots()[0];
    expect(connected(g, { x: 6, z: -12 }, lf.stand)).toBe(true);
    // Wall the robot in: a ring of bins around a point would do; simpler, a point inside the vehicle bay.
    expect(connected(g, { x: 6, z: -12 }, { x: 0, z: 20 })).toBe(false);
  });
});
