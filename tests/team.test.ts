import { describe, expect, it } from 'vitest';
import { MACHINES } from '../src/data/machines';
import { ROBOT } from '../src/data/robots';
import { ROBOT_UPGRADES, TEAM } from '../src/data/team';
import { WORLD } from '../src/data/world';
import { createInitialState, deserializeState, serializeState, type GameState } from '../src/state/gameState';
import { beginDay } from '../src/systems/day';
import { buyMachine, machinesDailyCost, moveMachine, placeMachine, resaleValue, sellStock, storeMachine } from '../src/systems/machines';
import { buildNavGrid, chooseItem, padStandFor, type ItemView } from '../src/systems/robots';
import {
  cleanName, ensureTeam, freeSlots, levelOf, nextLevel, postsFor, recordSorted, robotStats, todayOf, upgradePrice, upgradeRobot, workCenter,
} from '../src/systems/team';

function crew(n: number): GameState {
  const s = createInitialState(5);
  s.money = 50000;
  beginDay(s);
  for (let i = 0; i < n; i++) {
    buyMachine(s, 'robot');
    expect(placeMachine(s, 'robot', 8, -14 + i * 3, 0, false)).toBeTruthy();
  }
  return s;
}
const item = (o: Partial<ItemView>): ItemView => ({ id: 1, x: 0, y: 0.2, z: 0, speed: 0, massKg: 5, material: 'steel', ...o });

describe('crew: identity', () => {
  it('each robot has its own number and name, kept when its dock is moved, stored and placed again', () => {
    const s = crew(2);
    const [a, b] = s.machines;
    expect([a.bot!.num, b.bot!.num]).toEqual([1, 2]);
    expect(a.bot!.name).not.toBe(b.bot!.name);
    a.bot!.items = 120;
    a.filter = 'metals';
    a.bot!.post = 'dock1';
    expect(moveMachine(s, a.id, 12, -14, 1, false)).toBe(true);
    expect(s.machines.find((m) => m.id === a.id)!.bot!.items).toBe(120);
    storeMachine(s, a.id);
    storeMachine(s, b.id);
    expect(s.team.pool.map((p) => p.num)).toEqual([1, 2]);
    // The most experienced comes out first, with its orders.
    placeMachine(s, 'robot', 8, -14, 0, false);
    expect(s.machines[0]).toMatchObject({ filter: 'metals', bot: { num: 1, items: 120, post: 'dock1' } });
    expect(s.team.pool.map((p) => p.num)).toEqual([2]);
  });

  it('selling takes the least experienced one and pays back part of its upgrades', () => {
    const s = crew(2);
    s.machines.forEach((m) => { m.bot!.items = 120; });
    expect(upgradeRobot(s, s.machines[0].id, 'motor')).toBe(true);
    for (const m of [...s.machines]) storeMachine(s, m.id);
    expect(sellStock(s, 'robot')).toBe(resaleValue('robot'));
    expect(s.team.pool.map((p) => p.num)).toEqual([1]);
    expect(sellStock(s, 'robot')).toBe(resaleValue('robot') + Math.round(250 * TEAM.upgradeResale));
    expect(s.team.pool).toEqual([]);
    buyMachine(s, 'robot');
    expect(s.team.pool[0].num).toBe(3);
  });

  it('is saved; robots from an older save get an identity, once', () => {
    const s = crew(1);
    buyMachine(s, 'robot');
    recordSorted(s, s.machines[0], 4);
    const back = deserializeState(serializeState(s));
    expect(back).toEqual(s);
    for (const m of back.machines) delete m.bot;
    back.team.pool = [];
    back.team.seq = 0;
    ensureTeam(back);
    const once = serializeState(back);
    ensureTeam(back);
    expect(serializeState(back)).toBe(once);
    expect(back.machines[0].bot!.num).toBe(1);
    expect(back.team.pool.map((p) => p.num)).toEqual([2]);
  });

  it('names are tidied', () => {
    expect(cleanName('  Jean   Paul ')).toBe('Jean Paul');
    expect(cleanName('   ')).toBe('');
    expect(cleanName('x'.repeat(50)).length).toBe(TEAM.nameMaxLength);
  });
});

describe('crew: experience and upgrades', () => {
  it('sorting gives levels, each level one upgrade slot', () => {
    const s = crew(1);
    const m = s.machines[0], p = m.bot!;
    expect(levelOf(p)).toBe(1);
    expect(upgradeRobot(s, m.id, 'motor')).toBe(false);
    let ups = 0;
    for (let i = 0; i < TEAM.levels[1]; i++) if (recordSorted(s, m, 2)) ups++;
    expect(ups).toBe(1);
    expect(levelOf(p)).toBe(2);
    expect(nextLevel(p)).toEqual({ ratio: 0, left: TEAM.levels[2] - TEAM.levels[1] });
    expect(todayOf(s, p)).toMatchObject({ items: 40, kg: 80 });
    s.day++;
    expect(todayOf(s, p)).toEqual({ items: 0, kg: 0 });
    const money = s.money;
    expect(upgradeRobot(s, m.id, 'motor')).toBe(true);
    expect(s.money).toBe(money - 250);
    expect(freeSlots(p)).toBe(0);
    expect(upgradeRobot(s, m.id, 'basket')).toBe(false);
  });

  it('a top robot has to choose: fewer slots than upgrades; tiers and money are limits', () => {
    const s = crew(1);
    const m = s.machines[0], p = m.bot!;
    p.items = 1e6;
    expect(nextLevel(p)).toBeNull();
    expect(freeSlots(p)).toBeLessThan(ROBOT_UPGRADES.reduce((a, u) => a + u.prices.length, 0));
    for (let i = 0; i < 3; i++) expect(upgradeRobot(s, m.id, 'motor')).toBe(true);
    expect(upgradePrice(p, 'motor')).toBeNull();
    expect(upgradeRobot(s, m.id, 'motor')).toBe(false);
    s.money = 0;
    expect(upgradeRobot(s, m.id, 'lift')).toBe(false);
  });

  it('upgrades and the crew\'s mode change what a robot does and costs', () => {
    const s = crew(1);
    const m = s.machines[0];
    expect(robotStats(s, m)).toEqual({
      speed: ROBOT.speed, accel: ROBOT.accel, turnRate: ROBOT.turnRate, pickS: ROBOT.pickS, dropS: ROBOT.dropS,
      maxMassKg: ROBOT.maxMassKg, workRadius: ROBOT.workRadius, basket: 0, crane: false,
    });
    expect(machinesDailyCost(s)).toBe(MACHINES.robot.dailyCost);
    m.bot!.items = 1e6;
    for (const u of ['motor', 'basket', 'lift', 'antenna', 'crane'] as const) upgradeRobot(s, m.id, u);
    expect(robotStats(s, m)).toMatchObject({ speed: ROBOT.speed * 1.25, maxMassKg: 40, workRadius: 17, basket: 1, crane: true });
    expect(machinesDailyCost(s)).toBe(MACHINES.robot.dailyCost + 5);
    s.team.mode = 'turbo';
    expect(robotStats(s, m).speed).toBeCloseTo(ROBOT.speed * 1.25 * 1.25);
    expect(machinesDailyCost(s)).toBe(2 * (MACHINES.robot.dailyCost + 5));
    s.team.mode = 'eco';
    expect(machinesDailyCost(s)).toBe((MACHINES.robot.dailyCost + 5) / 2);
  });
});

describe('crew: orders', () => {
  it('posts: only those that exist; the work area follows', () => {
    const s = crew(1);
    const m = s.machines[0], home = { x: 1, z: 2 };
    expect(postsFor(s, m)).toEqual(['auto', 'dock1']);
    m.bot!.post = 'dock2';
    expect(workCenter(s, m, home)).toEqual(home); // not open yet
    s.upgrades.dock2 = 1;
    expect(workCenter(s, m, home)).toMatchObject({ x: 23, z: 0 });
    m.bot!.ups.crane = 1;
    expect(postsFor(s, m)).toEqual(['auto', 'dock1', 'dock2', 'pads']);
  });

  it('priority material first, then the nearest', () => {
    const s = crew(0);
    const g = buildNavGrid(s), at = { x: 8, z: -8 };
    const items = [item({ id: 1, x: 7, z: -8 }), item({ id: 2, x: 2, z: -8, material: 'copper' }), item({ id: 3, x: 4, z: -8, material: 'copper' })];
    const pick = (priority?: 'copper' | 'aluminium') => chooseItem(s, g, items, at, at, 'all', () => false, [], { priority })?.item.id;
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
    expect(chooseItem(s, g, list, at, at, 'all', () => false, [], { workRadius: 30 })?.item.id).toBe(2);
    const r = chooseItem(s, g, list, at, at, 'all', () => false, [], { workRadius: 30, crane: true, containersFirst: true })!;
    expect(r.item.id).toBe(1);
    const reach = Math.hypot(r.stand.x - list[0].x, r.stand.z - list[0].z);
    expect(reach).toBeLessThan(TEAM.craneReach);
    expect(padStandFor(s, { x: 0, z: 0 })).toBeNull();
    // The far end of the container is within reach too.
    expect(Math.hypot(r.stand.x - (pad.x + 1), r.stand.z - (pad.z + 2.1))).toBeLessThan(TEAM.craneReach + 0.12);
  });
});
