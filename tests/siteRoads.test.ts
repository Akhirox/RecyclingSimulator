import { describe, expect, it } from 'vitest';
import { DOCKS } from '../src/data/docks';
import { WORLD } from '../src/data/world';
import type { VehicleKind } from '../src/data/economy';
import { bayExit, bridgeRoute, padRoute, throughSite, zoneRoute, type Waypoint } from '../src/entities/routes';
import { SiteRoads, boxesOverlap, planRoute, sharesGround, vehicleBoxes } from '../src/entities/siteRoads';

const T = WORLD.traffic, dp = WORLD.dropPads, wb = WORLD.weighbridge;
const kinds = Object.keys(T.kinds) as VehicleKind[];

/** Where a vehicle parks: a dock, a pad, or the weighbridge where everybody stops first. */
interface Bay { name: string; kind: VehicleKind; x: number; z: number; yaw: number; in: Waypoint[]; out: Waypoint[] }

const bays: Bay[] = [
  ...DOCKS.flatMap((d, i) => kinds.filter((k) => k !== 'hookTruck').map((kind): Bay => {
    const z = d.zone.z + d.zone.d / 2 + T.stopGap + T.kinds[kind].length / 2;
    return { name: `dock${i + 1}/${kind}`, kind, x: d.zone.x, z, yaw: 0, in: zoneRoute(i, z), out: bayExit(d.zone.x, T.zoneTurnR) };
  })),
  ...dp.pads.map((p, i): Bay => {
    const z = p.z + dp.container.length / 2 + dp.gap + T.kinds.hookTruck.length / 2;
    return { name: `pad${i + 1}`, kind: 'hookTruck', x: p.x, z, yaw: 0, in: padRoute(i, z), out: bayExit(p.x, dp.reverseR) };
  }),
  ...kinds.map((kind): Bay => ({ name: `weighbridge/${kind}`, kind, x: wb.x, z: wb.z, yaw: Math.PI, in: bridgeRoute(T.queueFrontX, false), out: throughSite() })),
];
const group = (b: Bay) => b.name.split('/')[0];
const parked = (b: Bay) => planRoute(b.kind, b.x, b.z, b.yaw, []);

describe('site roads', () => {
  const plans = bays.map((b) => {
    const atGate = group(b) !== 'weighbridge';
    return {
      b, park: parked(b), out: planRoute(b.kind, b.x, b.z, b.yaw, b.out),
      in: atGate ? planRoute(b.kind, wb.x, wb.z, Math.PI, b.in) : planRoute(b.kind, T.queueFrontX, T.inLaneZ, -Math.PI / 2, b.in),
    };
  });

  it('every way in ends exactly on its bay', () => {
    for (const p of plans) {
      const end = new Set([...p.in.cells].filter((_, i) => p.in.until[i] === Infinity));
      const park = new Set(p.park.cells);
      const diff = [...park].filter((c) => !end.has(c)).length + [...end].filter((c) => !park.has(c)).length;
      expect(diff / park.size, p.b.name).toBeLessThan(0.1);
    }
  });

  it('the client on the weighbridge is in nobody\'s way out, and nobody parked is in the way of a client turned away', () => {
    const gate = plans.filter((p) => group(p.b) === 'weighbridge'), others = plans.filter((p) => group(p.b) !== 'weighbridge');
    for (const g of gate) for (const o of others) {
      expect(sharesGround(g.park, o.out), `${o.b.name} out past ${g.b.name}`).toBe(false);
      expect(sharesGround(o.park, g.out) || sharesGround(o.park, g.in), `${g.b.name} past ${o.b.name}`).toBe(false);
    }
  });

  it('no vehicle on the weighbridge reaches the barrier in front or stays in the queue lane behind', () => {
    for (const k of kinds) {
      const half = T.kinds[k].length / 2;
      expect(wb.z - half, k).toBeGreaterThan(WORLD.barrier.z + 0.2);
      expect(wb.z + half, k).toBeLessThan(T.inLaneZ - 1.5);
    }
  });

  it('two docks can be used at once: neither parked vehicle is in the way of the other dock', () => {
    for (const a of plans) for (const b of plans) {
      if (group(a.b) !== 'dock1' || group(b.b) !== 'dock2') continue;
      expect(sharesGround(a.park, b.park), `${a.b.name} ${b.b.name}`).toBe(false);
      expect(sharesGround(a.park, b.in) || sharesGround(a.park, b.out), `${b.b.name} past ${a.b.name}`).toBe(false);
      expect(sharesGround(b.park, a.in) || sharesGround(b.park, a.out), `${a.b.name} past ${b.b.name}`).toBe(false);
    }
  });

  it('parked vehicles can never block each other for good', () => {
    // a → b: a can't leave while b is parked. There must be no loop.
    const names = [...new Set(plans.map((p) => group(p.b)))];
    const edges = new Map(names.map((n) => [n, new Set<string>()]));
    for (const a of plans) for (const b of plans) if (group(a.b) !== group(b.b) && sharesGround(b.park, a.out)) edges.get(group(a.b))!.add(group(b.b));
    const seen = new Map<string, number>();
    const visit = (n: string, trail: string[]): void => {
      if (seen.get(n) === 1) throw new Error(`loop: ${[...trail, n].join(' > ')}`);
      if (seen.get(n) === 2) return;
      seen.set(n, 1);
      for (const m of edges.get(n)!) visit(m, [...trail, n]);
      seen.set(n, 2);
    };
    for (const n of names) visit(n, []);
  });

  it('a route is taken whole, freed behind the vehicle, and its parking spot kept', () => {
    const roads = new SiteRoads();
    const a = plans.find((p) => p.b.name === 'dock1/car')!, b = plans.find((p) => p.b.name === 'dock2/car')!;
    roads.reserve(a.in, 1);
    expect([...roads.blockers(b.in, 2)]).toEqual([1]);
    expect(roads.blockers(a.in, 1).size).toBe(0);
    roads.advance(1, 1e6);
    expect(roads.blockers(b.in, 2).size).toBe(0);
    expect([...roads.blockers(a.in, 2)]).toEqual([1]);
    roads.release(1);
    expect(roads.blockers(a.in, 2).size).toBe(0);
  });

  it('box overlap', () => {
    const box = (x: number, z: number, yaw: number) => vehicleBoxes('car', x, z, yaw)[0];
    expect(boxesOverlap(box(0, 0, 0), box(1.5, 0, 0))).toBe(true);
    expect(boxesOverlap(box(0, 0, 0), box(2.5, 0, 0))).toBe(false);
    expect(boxesOverlap(box(0, 0, 0), box(2.5, 0, Math.PI / 2))).toBe(true);
  });
});

