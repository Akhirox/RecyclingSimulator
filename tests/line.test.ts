import { describe, expect, it } from 'vitest';
import { LINE, LINE_TIERS, MACHINES, MACHINE_ORDER, type MachineKind } from '../src/data/machines';
import { COMPOSITES } from '../src/data/composites';
import { ITEMS } from '../src/data/items';
import { createInitialState, deserializeState, serializeState, type GameState, type MachineState } from '../src/state/gameState';
import { crush, crusherDrops, crusherKg, emptyHopper, hasRoom, overHopper, takeIn } from '../src/systems/crusher';
import { cycleSplit, lineInfo, lineOf, lines, nextTierPrice, setLineStopped, toggleStop, upgradeLine, upgradePiece } from '../src/systems/line';
import {
  buyMachine, canBuyMachine, feedsInto, machineFrame, machinePorts, machinesDailyCost, moveMachine, pieceSpeed, placeMachine, resaleValue, sampleBelt,
  sellTier, sellStock, stockOf, storeMachine, tierOf, toWorld, type BeltSample,
} from '../src/systems/machines';
import { buildDemoLine } from '../src/systems/demoLine';

const sample = (): BeltSample => ({ ax: 0, ay: 0, az: 0, lx: 0, lz: 0, offset: 0, surfaceY: 0, u: 0, fromStart: 0, toEnd: 0, inEjectZone: false, speed: 0, latTarget: 0, guard: true, yawRate: 0 });

function fresh(): GameState {
  const s = createInitialState(1);
  s.phase = 'evening';
  s.money = 1e5;
  return s;
}
function put(s: GameState, kind: MachineKind, x: number, z: number, rot: number, mirror: boolean): MachineState {
  const id = placeMachine(s, kind, x, z, rot, mirror);
  expect(id).not.toBeNull();
  return s.machines.find((m) => m.id === id)!;
}
function demo(): GameState {
  const s = fresh();
  buildDemoLine(s);
  return s;
}

describe('sorting line: stop and restart', () => {
  it('stops one piece, or everything connected to it, and saves it', () => {
    const s = demo();
    const id = s.machines[2].id;
    expect(toggleStop(s, id)).toBe(true);
    expect(s.machines.filter((m) => m.stopped)).toHaveLength(1);
    expect(deserializeState(serializeState(s)).machines[2].stopped).toBe(true);
    expect(toggleStop(s, id)).toBe(false);
    expect(setLineStopped(s, id, true)).toBe(lineOf(s, id).length);
    expect(lineOf(s, id).every((m) => m.stopped)).toBe(true);
    setLineStopped(s, id, false);
    expect(s.machines.some((m) => m.stopped)).toBe(false);
  });
  it('tells separate lines apart', () => {
    const s = fresh();
    s.inventory = { belt: 3 };
    placeMachine(s, 'belt', 8, -22, 0, false);
    placeMachine(s, 'belt', 11, -22, 0, false);
    placeMachine(s, 'belt', 8, -18, 0, false);
    expect(lines(s).map((l) => l.length).sort()).toEqual([1, 2]);
  });
});

describe('sorting line: speed tiers', () => {
  it('an older save has its machines at the first tier, running', () => {
    const s = demo();
    const old = JSON.parse(serializeState(s));
    delete old.stockTiers;
    for (const m of old.machines) for (const k of ['tier', 'stopped', 'split', 'hopper']) delete m[k];
    const back = deserializeState(JSON.stringify(old));
    expect(back.stockTiers).toEqual({});
    expect(back.machines.every((m) => tierOf(m) === 1 && !m.stopped)).toBe(true);
    expect(pieceSpeed(back.machines[0])).toBe(LINE.speed);
  });
  it('each tier is faster, dearer to run, and sorts more', () => {
    for (let i = 1; i < LINE_TIERS.length; i++) for (const k of ['speed', 'upkeep', 'itemsPerMin'] as const) {
      expect(LINE_TIERS[i][k]).toBeGreaterThan(LINE_TIERS[i - 1][k]);
    }
  });
  it('one piece: pays, speeds its belt up, costs more a day', () => {
    const s = demo();
    const m = s.machines.find((x) => x.kind === 'magnet')!;
    const cost = machinesDailyCost(s), price = nextTierPrice('magnet', 1)!, money = s.money;
    expect(upgradePiece(s, m.id)).toBe(true);
    expect(s.money).toBe(money - price);
    expect(machinesDailyCost(s)).toBeGreaterThan(cost);
    const b = sample();
    expect(sampleBelt(machineFrame(m), m.x, LINE.beltHeight + 0.2, m.z, b)).toBe(true);
    expect(b.speed).toBeCloseTo(LINE.speed * LINE_TIERS[1].speed);
    upgradePiece(s, m.id);
    expect(upgradePiece(s, m.id)).toBe(false);
    expect(tierOf(m)).toBe(LINE_TIERS.length);
  });
  it('a whole line: only the slow pieces are paid, and they are the bottleneck until then', () => {
    const s = demo();
    const id = s.machines[0].id, line = lineOf(s, id);
    upgradePiece(s, id);
    const info = lineInfo(line);
    expect(info.tier).toBe(1);
    expect(info.slow).toHaveLength(line.length - 1);
    expect(info.upgradePrice).toBe(line.slice(1).reduce((a, m) => a + nextTierPrice(m.kind, 1)!, 0));
    const money = s.money;
    expect(upgradeLine(s, id)).toBe(2);
    expect(s.money).toBe(money - info.upgradePrice!);
    expect(line.every((m) => tierOf(m) === 2)).toBe(true);
    expect(lineInfo(line).slow).toHaveLength(0);
    s.money = 0;
    expect(upgradeLine(s, id)).toBeNull();
  });
  it('a piece put away keeps its tier: placed first, sold last, resold for more', () => {
    const s = fresh();
    buyMachine(s, 'belt');
    buyMachine(s, 'belt');
    placeMachine(s, 'belt', 8, -22, 0, false);
    upgradePiece(s, s.machines[0].id);
    storeMachine(s, s.machines[0].id);
    expect(stockOf(s, 'belt')).toBe(2);
    expect(sellTier(s, 'belt')).toBe(1);
    expect(resaleValue('belt', 2)).toBeGreaterThan(resaleValue('belt', 1));
    const back = deserializeState(serializeState(s));
    sellStock(back, 'belt');
    placeMachine(back, 'belt', 8, -22, 0, false);
    expect(tierOf(back.machines[0])).toBe(2);
  });
});

describe('sorting line: splitter', () => {
  it('feeds the piece ahead and the one on its side, and cycles its settings', () => {
    for (const mirror of [false, true]) {
      const s = fresh();
      s.inventory = { splitter: 1, belt: 2 };
      const sp = put(s, 'splitter', 10, -20, 0, mirror);
      const { output, side } = machinePorts(sp);
      const rot = (q: { dx: number; dz: number }) => (q.dx === 0 ? (q.dz < 0 ? 1 : 3) : q.dx > 0 ? 0 : 2);
      const at = (q: { x: number; z: number; dx: number; dz: number }) => put(s, 'belt', q.x + q.dx * 1.5, q.z + q.dz * 1.5, rot(q), false);
      const a = at(output), b = at(side!);
      expect(feedsInto(s, sp)?.id).toBe(a.id);
      expect(feedsInto(s, sp, true)?.id).toBe(b.id);
      expect(lineOf(s, b.id)).toHaveLength(3);
      expect([cycleSplit(s, sp.id), cycleSplit(s, sp.id), cycleSplit(s, sp.id)]).toEqual(['straight', 'side', 'alternate']);
      expect(cycleSplit(s, a.id)).toBeNull();
    }
  });
});

describe('sorting line: crusher', () => {
  const withCrusher = () => {
    const s = fresh();
    s.inventory = { crusher: 1 };
    return { s, m: put(s, 'crusher', 10, -20, 0, false) };
  };
  it('is for sale once an optical sorter is owned', () => {
    const s = fresh();
    expect(canBuyMachine(s, 'crusher')).toBe(false);
    buyMachine(s, 'sorter');
    expect(canBuyMachine(s, 'crusher')).toBe(true);
    expect(MACHINES.crusher.requires).toBe('sorter');
  });
  it('turns every mixed item into its pieces, and loses nothing', () => {
    for (const id of Object.keys(COMPOSITES) as (keyof typeof COMPOSITES)[]) {
      const { m } = withCrusher();
      takeIn(m, id);
      let t = 0;
      while (!crush(m, 1 / 60) && t < 20) t += 1 / 60;
      expect(t).toBeGreaterThan(1);
      expect(t).toBeLessThan(8);
      expect(m.hopper!.out).toEqual(COMPOSITES[id].pieces);
      expect(m.hopper!.queue).toEqual([]);
    }
  });
  it('lets an ordinary item through unharmed', () => {
    const { m } = withCrusher();
    takeIn(m, 'bucket');
    for (let i = 0; i < 60; i++) crush(m, 1 / 60);
    expect(m.hopper!.out).toEqual(['bucket']);
  });
  it('holds a few items, none while stopped, and counts them until they are out', () => {
    const { s, m } = withCrusher();
    for (let i = 0; i < LINE.crusher.capacity; i++) {
      expect(hasRoom(m)).toBe(true);
      takeIn(m, 'crtTv');
    }
    expect(hasRoom(m)).toBe(false);
    const kg = ITEMS.crtTv.massKg * LINE.crusher.capacity;
    expect(crusherKg(s)).toBeCloseTo(kg);
    const back = deserializeState(serializeState(s));
    expect(crusherKg(back)).toBeCloseTo(kg);
    moveMachine(back, m.id, 12, -22, 1, true);
    expect(crusherKg(back)).toBeCloseTo(kg);
    expect(emptyHopper(back.machines[0])).toHaveLength(LINE.crusher.capacity);
    expect(crusherKg(back)).toBe(0);
    m.hopper = undefined;
    m.stopped = true;
    expect(hasRoom(m)).toBe(false);
  });
  it('robots drop above the hopper, standing clear of the machine', () => {
    for (const mirror of [false, true]) for (const rot of [0, 1, 2, 3]) {
      const s = fresh();
      s.inventory = { crusher: 1 };
      const m = put(s, 'crusher', 10, -20, rot, mirror);
      const [d] = crusherDrops(s), f = machineFrame(m);
      expect(overHopper(f, d.x, LINE.crusher.rimHeight, d.z)).toBe(true);
      const b = f.box;
      expect(d.stand.x > b.x0 && d.stand.x < b.x1 && d.stand.z > b.z0 && d.stand.z < b.z1).toBe(false);
      const belt = toWorld(f, 0, 0);
      expect(overHopper(f, belt.x, LINE.beltHeight + 0.2, belt.z)).toBe(false);
    }
  });
});

describe('inventory', () => {
  it('has a digit key for every kind of machine', () => {
    expect(MACHINE_ORDER.length).toBeLessThanOrEqual(10);
  });
});
