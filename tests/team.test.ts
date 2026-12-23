import { describe, expect, it } from 'vitest';
import { ROBOT, noFocus } from '../src/data/robots';
import { ROBOT_UPGRADES, TEAM } from '../src/data/team';
import { WORLD } from '../src/data/world';
import { createInitialState, deserializeState, serializeState, type GameState } from '../src/state/gameState';
import { beginDay } from '../src/systems/day';
import { machinesDailyCost } from '../src/systems/machines';
import { buildNavGrid, chooseItem, padStandFor, type ItemView } from '../src/systems/robots';
import {
  applyToAll, buyRobot, canBuyRobot, cleanName, crewUpkeep, freeSlots, jobsFor, levelOf, nextJob, nextLevel, recordSorted, robotStats, robotTakes,
  sellRobot, setJob, todayOf, toggleFocus, upgradePrice, upgradeRobot,
} from '../src/systems/team';

function crew(n: number): GameState {
  const s = createInitialState(5);
  s.money = 50000;
  beginDay(s);
  for (let i = 0; i < n; i++) expect(buyRobot(s)).not.toBeNull();
  return s;
}
const item = (o: Partial<ItemView>): ItemView => ({ id: 1, x: 0, y: 0.2, z: 0, speed: 0, massKg: 5, material: 'steel', ...o });

describe('crew: buying and selling', () => {
  it('a bought robot is at work at once: nothing in the inventory, nothing to place', () => {
    const s = crew(2);
    const [a, b] = s.team.robots;
    expect(s.money).toBe(50000 - 2 * ROBOT.price);
    expect([a.num, b.num]).toEqual([1, 2]);
    expect(a.name).not.toBe(b.name);
    expect(a).toMatchObject({ job: 'all', focus: noFocus() });
    expect(s.machines).toEqual([]);
    expect(Object.values(s.inventory).reduce((x, n) => x + (n ?? 0), 0)).toBe(0);
  });

  it('stops at the garage\'s last bay, or without money', () => {
    const s = crew(ROBOT.garage.bays);
    expect(canBuyRobot(s)).toBe(false);
    expect(buyRobot(s)).toBeNull();
    sellRobot(s, s.team.robots[0].id);
    s.money = ROBOT.price - 1;
    expect(buyRobot(s)).toBeNull();
    s.money = ROBOT.price;
    expect(buyRobot(s)!.num).toBe(ROBOT.garage.bays + 1);
  });

  it('selling pays back part of the robot and of its upgrades', () => {
    const s = crew(2);
    const [a, b] = s.team.robots;
    a.items = 120;
    upgradeRobot(s, a.id, 'motor');
    expect(sellRobot(s, a.id)).toBe(ROBOT.price * ROBOT.resale + 200 * TEAM.upgradeResale);
    expect(s.team.robots).toEqual([b]);
    expect(sellRobot(s, a.id)).toBe(0);
  });

  it('is saved', () => {
    const s = crew(2);
    s.team.robots[0].focus = { mats: ['copper'], items: [] };
    recordSorted(s, s.team.robots[0], 4);
    expect(deserializeState(serializeState(s))).toEqual(s);
  });

  it('names are tidied', () => {
    expect(cleanName('  Jean   Paul ')).toBe('Jean Paul');
    expect(cleanName('   ')).toBe('');
    expect(cleanName('x'.repeat(50)).length).toBe(TEAM.nameMaxLength);
  });
});

describe('crew: saves from before the garage', () => {
  const bot = (num: number, o = {}) => ({ num, name: `Bot${num}`, items: 120, kg: 300, today: { day: 1, items: 0, kg: 0 }, ups: { motor: 1 }, spent: 200, post: 'auto', ...o });
  const old = (machines: object[], inventory: object, pool: object[], seq: number) => {
    const s = JSON.parse(serializeState(crew(0)));
    s.machines = [{ id: 'm1', kind: 'belt', x: 5, z: -14, rot: 0, mirror: false }, ...machines];
    s.inventory = { ...s.inventory, ...inventory };
    s.team = { mode: 'eco', priority: 'copper', pool, seq };
    return s;
  };

  it('every dock, placed or in stock, becomes a robot with all it had', () => {
    const o = old([
      { id: 'm2', kind: 'robot', x: 8, z: -14, rot: 0, mirror: false, filter: 'metals', bot: bot(1) },
      { id: 'm3', kind: 'robot', x: 8, z: -10, rot: 0, mirror: false, filter: 'waste', bot: bot(2, { post: 'dock1' }) },
    ], { robot: 2 }, [bot(3, { filter: 'waste' })], 3);
    const s = deserializeState(JSON.stringify(o));
    expect(s.money).toBe(o.money);
    expect(s.machines.map((m) => m.kind)).toEqual(['belt']);
    expect('robot' in s.inventory).toBe(false);
    expect(s.team.mode).toBe('eco');
    const r = s.team.robots;
    expect(r.map((p) => p.num)).toEqual([1, 2, 3, 4]);
    expect(new Set(r.map((p) => p.id)).size).toBe(4);
    expect(r[0]).toMatchObject({ name: 'Bot1', items: 120, kg: 300, ups: { motor: 1 }, spent: 200, job: 'metals', focus: noFocus() });
    expect(r[1]).toMatchObject({ job: 'dock1', focus: { mats: ['waste'], items: [] } });
    expect(r[2].job).toBe('waste');
    // Done once: a second trip changes nothing.
    expect(deserializeState(serializeState(s))).toEqual(s);
  });

  it('a save from before the crew keeps its robots too', () => {
    const o = old([{ id: 'm2', kind: 'robot', x: 8, z: -14, rot: 0, mirror: false }], { robot: 1 }, [], 0);
    delete o.team;
    const s = deserializeState(JSON.stringify(o));
    expect(s.team.robots.map((p) => p.num)).toEqual([1, 2]);
  });
});

describe('crew: experience and upgrades', () => {
  it('sorting gives levels, each level one upgrade slot', () => {
    const s = crew(1);
    const p = s.team.robots[0];
    expect(levelOf(p)).toBe(1);
    expect(upgradeRobot(s, p.id, 'motor')).toBe(false);
    let ups = 0;
    for (let i = 0; i < TEAM.levels[1]; i++) if (recordSorted(s, p, 2)) ups++;
    expect(ups).toBe(1);
    expect(levelOf(p)).toBe(2);
    expect(nextLevel(p)).toEqual({ ratio: 0, left: TEAM.levels[2] - TEAM.levels[1] });
    expect(todayOf(s, p)).toMatchObject({ items: 40, kg: 80 });
    s.day++;
    expect(todayOf(s, p)).toEqual({ items: 0, kg: 0 });
    const money = s.money;
    expect(upgradeRobot(s, p.id, 'motor')).toBe(true);
    expect(s.money).toBe(money - 200);
    expect(freeSlots(p)).toBe(0);
    expect(upgradeRobot(s, p.id, 'basket')).toBe(false);
  });

  it('a top robot has to choose: fewer slots than upgrades; tiers and money are limits', () => {
    const s = crew(1);
    const p = s.team.robots[0];
    p.items = 1e6;
    expect(nextLevel(p)).toBeNull();
    expect(freeSlots(p)).toBeLessThan(ROBOT_UPGRADES.reduce((a, u) => a + u.prices.length, 0));
    for (let i = 0; i < 3; i++) expect(upgradeRobot(s, p.id, 'motor')).toBe(true);
    expect(upgradePrice(p, 'motor')).toBeNull();
    expect(upgradeRobot(s, p.id, 'motor')).toBe(false);
    s.money = 0;
    expect(upgradeRobot(s, p.id, 'lift')).toBe(false);
  });

  it('upgrades and the crew\'s mode change what a robot does and costs', () => {
    const s = crew(1);
    const p = s.team.robots[0];
    expect(robotStats(s, p)).toEqual({
      speed: ROBOT.speed, accel: ROBOT.accel, turnRate: ROBOT.turnRate, pickS: ROBOT.pickS, dropS: ROBOT.dropS,
      maxMassKg: ROBOT.maxMassKg, basket: 0, crane: false,
    });
    expect(machinesDailyCost(s)).toBe(ROBOT.dailyCost);
    p.items = 1e6;
    for (const u of ['motor', 'basket', 'lift', 'antenna', 'crane'] as const) upgradeRobot(s, p.id, u);
    expect(robotStats(s, p)).toMatchObject({ speed: ROBOT.speed * 1.25, maxMassKg: 40, basket: 1, crane: true });
    expect(robotStats(s, p).pickS).toBeCloseTo(ROBOT.pickS / 1.35);
    expect(crewUpkeep(s)).toBe(ROBOT.dailyCost + 5);
    s.team.mode = 'turbo';
    expect(robotStats(s, p).speed).toBeCloseTo(ROBOT.speed * 1.25 * 1.25);
    expect(machinesDailyCost(s)).toBe(2 * (ROBOT.dailyCost + 5));
    s.team.mode = 'eco';
    expect(machinesDailyCost(s)).toBe((ROBOT.dailyCost + 5) / 2);
  });
});

describe('crew: orders', () => {
  it('jobs: only those that make sense; E goes through them', () => {
    const s = crew(1);
    const p = s.team.robots[0];
    expect(jobsFor(s, p)).toEqual(['all', 'metals', 'waste', 'dock1', 'follow']);
    expect(setJob(s, p, 'dock2')).toBe(false);
    s.upgrades.dock2 = 1;
    p.ups.crane = 1;
    expect(jobsFor(s, p)).toEqual(['all', 'metals', 'waste', 'dock1', 'dock2', 'pads', 'follow']);
    const seen = jobsFor(s, p).map(() => { p.job = nextJob(s, p); return p.job; });
    expect(new Set(seen).size).toBe(7);
    expect(p.job).toBe('all');
  });

  it('job and focus together say what it takes', () => {
    const f = toggleFocus(noFocus(), { mat: 'copper' });
    expect(f).toEqual({ mats: ['copper'], items: [] });
    expect(toggleFocus(f, { mat: 'copper' })).toEqual(noFocus());
    expect(robotTakes({ job: 'all', focus: noFocus() }, 'waste')).toBe(true);
    expect(robotTakes({ job: 'metals', focus: noFocus() }, 'waste')).toBe(false);
    expect(robotTakes({ job: 'waste', focus: noFocus() }, 'steel')).toBe(false);
    expect(robotTakes({ job: 'metals', focus: f }, 'steel')).toBe(false);
    expect(robotTakes({ job: 'metals', focus: f }, 'copper')).toBe(true);
  });

  it('the same orders for everyone, each with its own copy; who can\'t do the job keeps its own', () => {
    const s = crew(3);
    const [a, b, c] = s.team.robots;
    a.ups.crane = c.ups.crane = 1;
    Object.assign(a, { job: 'pads', focus: { mats: ['steel'], items: [] } });
    b.job = 'metals';
    applyToAll(s, a);
    expect([b.job, c.job]).toEqual(['metals', 'pads']);
    a.focus.mats.push('copper');
    expect(b.focus.mats).toEqual(['steel']);
  });

  it('priority material first, then the nearest', () => {
    const s = crew(0);
    const g = buildNavGrid(s), at = { x: 8, z: -8 };
    const items = [item({ id: 1, x: 7, z: -8 }), item({ id: 2, x: 2, z: -8, material: 'copper' }), item({ id: 3, x: 4, z: -8, material: 'copper' })];
    const pick = (priority?: 'copper' | 'aluminium') => chooseItem(s, g, items, at, () => false, [], { priority })?.item.id;
    expect(pick()).toBe(1);
    expect(pick('copper')).toBe(3);
    expect(pick('aluminium')).toBe(1);
  });

  it('a telescopic arm takes items out of a client\'s container, standing on its yard side', () => {
    const s = crew(0);
    const pad = WORLD.dropPads.pads[0];
    s.dropoffs = [{ requestId: 'r', padIndex: 0, fee: 10, status: 'onPad', deadlineMin: 900, emptiedAtMin: null }] as unknown as GameState['dropoffs'];
    const g = buildNavGrid(s), at = { x: 0, z: -10 };
    const list = [item({ id: 1, x: pad.x, z: pad.z + 1.5, y: 0.6 }), item({ id: 2, x: 2, z: -10 })];
    expect(chooseItem(s, g, list, at, () => false)?.item.id).toBe(2);
    const r = chooseItem(s, g, list, at, () => false, [], { crane: true, containersFirst: true })!;
    expect(r.item.id).toBe(1);
    const reach = Math.hypot(r.stand.x - list[0].x, r.stand.z - list[0].z);
    expect(reach).toBeLessThan(TEAM.craneReach);
    expect(padStandFor(s, { x: 0, z: 0 })).toBeNull();
    // The far end of the container is within reach too.
    expect(Math.hypot(r.stand.x - (pad.x + 1), r.stand.z - (pad.z + 2.1))).toBeLessThan(TEAM.craneReach + 0.12);
  });
});
