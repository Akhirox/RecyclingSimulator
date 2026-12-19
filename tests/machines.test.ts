import { describe, it, expect } from 'vitest';
import { createInitialState, deserializeState, serializeState, type GameState, type MachineState } from '../src/state/gameState';
import {
  machineFootprint, machinePorts, snapMachine, canPlaceMachine, machineFrame, sampleBelt, beltVelocity, ejects,
  beltYawRate, buyMachine, sellMachine, moveMachine, cycleSorterTarget, machinesDailyCost, feedsInto, type BeltSample,
} from '../src/systems/machines';
import { canPlaceBin, canPlaceShelter } from '../src/systems/layout';
import { closeDay, beginDay } from '../src/systems/day';
import { MACHINES, LINE } from '../src/data/machines';
import { COSTS } from '../src/data/economy';
import { WORLD } from '../src/data/world';

const H = LINE.beltHeight;

function fresh(): GameState {
  const s = createInitialState(42);
  beginDay(s);
  return s;
}

function piece(kind: MachineState['kind'], x: number, z: number, rot = 0, mirror = false, id = `t${Math.random()}`): MachineState {
  return { id, kind, x, z, rot, mirror, ...(kind === 'sorter' ? { target: 'aluminium' as const } : {}) };
}

const sample = (): BeltSample => ({ ax: 0, ay: 0, az: 0, lx: 0, lz: 0, offset: 0, surfaceY: 0, u: 0, inEjectZone: false, yawRate: 0 });

describe('sorting line: geometry', () => {
  it('footprints follow the rotation and the chute side', () => {
    expect(machineFootprint('belt', 0, 0, 0, false)).toEqual({ x0: -1.5, z0: -0.8, x1: 1.5, z1: 0.8 });
    expect(machineFootprint('belt', 0, 0, 1, false)).toEqual({ x0: -0.8, z0: -1.5, x1: 0.8, z1: 1.5 });
    // Chute on the right of the flow (+Z for a flow along +X), on the left when mirrored.
    expect(machineFootprint('magnet', 0, 0, 0, false)).toEqual({ x0: -1.5, z0: -1.35, x1: 1.5, z1: 1.8 });
    expect(machineFootprint('magnet', 0, 0, 0, true)).toEqual({ x0: -1.5, z0: -1.8, x1: 1.5, z1: 1.35 });
  });

  it('ports: in at the back, out at the front; corners turn right, or left when mirrored', () => {
    const b = machinePorts(piece('belt', 0, 0));
    expect(b.input).toMatchObject({ x: -1.5, z: 0, dx: 1, dz: 0 });
    expect(b.output).toMatchObject({ x: 1.5, z: 0, dx: 1, dz: 0 });
    const r1 = machinePorts(piece('belt', 0, 0, 1)).output;
    expect(r1.x).toBeCloseTo(0);
    expect(r1.z).toBeCloseTo(-1.5);
    expect(r1.dz).toBeCloseTo(-1);
    const R = LINE.cornerRadius, L2 = MACHINES.corner.length / 2;
    expect(machinePorts(piece('corner', 0, 0)).input).toMatchObject({ x: -L2, z: 0, dx: 1, dz: 0 });
    expect(machinePorts(piece('corner', 0, 0)).output).toMatchObject({ x: -L2 + R, z: R, dx: 0, dz: 1 });
    expect(machinePorts(piece('corner', 0, 0, 0, true)).output).toMatchObject({ x: -L2 + R, z: -R, dx: 0, dz: -1 });
    expect(machinePorts(piece('feeder', 0, 0)).input).toBeNull();
    expect(machinePorts(piece('feeder', 0, 0)).output).toMatchObject({ x: 3, z: 0 });
  });

  it('snaps a piece onto the end of another, in both directions', () => {
    const s = fresh();
    s.machines.push(piece('belt', 20, -15, 0, false, 'a'));
    // Input near A's output.
    expect(snapMachine(s, 'b', 'belt', 23.4, -14.8, 0, false)).toEqual({ x: 23, z: -15, linked: true });
    // Output near A's input.
    expect(snapMachine(s, 'b', 'belt', 16.8, -15.3, 0, false)).toEqual({ x: 17, z: -15, linked: true });
    // Wrong direction or too far: no snap.
    expect(snapMachine(s, 'b', 'belt', 23.4, -14.8, 2, false).linked).toBe(false);
    expect(snapMachine(s, 'b', 'belt', 25, -15, 0, false).linked).toBe(false);
  });

  it('chains a belt, a corner and a belt into a line that feeds through', () => {
    const s = fresh();
    s.machines.push(piece('belt', 20, -15, 0, false, 'a'));
    const c = snapMachine(s, 'c', 'corner', 22.4, -15.2, 0, false);
    expect(c).toMatchObject({ x: 22.7, z: -15, linked: true });
    s.machines.push(piece('corner', c.x, c.z, 0, false, 'c'));
    // The corner's output points to +Z: a belt turned 3 quarter turns flows along +Z.
    const b = snapMachine(s, 'b', 'belt', 23, -12, 3, false);
    expect(b).toMatchObject({ x: 23.1, z: -11.9, linked: true });
    s.machines.push(piece('belt', b.x, b.z, 3, false, 'b'));
    expect(feedsInto(s, s.machines[0])?.id).toBe('c');
    expect(feedsInto(s, s.machines[1])?.id).toBe('b');
    expect(feedsInto(s, s.machines[2])).toBeNull();
    for (const m of s.machines) expect(canPlaceMachine(s, m.id, m.kind, m.x, m.z, m.rot, m.mirror)).toBe(true);
  });

  it('placement: not on a bin, a machine, the road or the unloading zone; may reach the landfill rail', () => {
    const s = fresh();
    const bin = s.bins[0];
    expect(canPlaceMachine(s, 'x', 'belt', bin.x, bin.z, 0, false)).toBe(false);
    expect(canPlaceMachine(s, 'x', 'belt', 0, 0, 0, false)).toBe(false);
    expect(canPlaceMachine(s, 'x', 'belt', 0, 20, 0, false)).toBe(false);
    expect(canPlaceMachine(s, 'x', 'belt', 22, -14, 0, false)).toBe(true);
    // A belt flowing west whose end is on the landfill's rail.
    const x = LINE.landfillEdgeX + MACHINES.belt.length / 2;
    expect(canPlaceMachine(s, 'x', 'belt', x, WORLD.landfill.z, 2, false)).toBe(true);
    expect(canPlaceMachine(s, 'x', 'belt', x - 0.5, WORLD.landfill.z, 2, false)).toBe(false);
    // Bins and the shelter's posts can't go on a machine either.
    s.machines.push(piece('belt', 22, -14, 0, false, 'a'));
    expect(canPlaceMachine(s, 'y', 'belt', 22.5, -14, 0, false)).toBe(false);
    expect(canPlaceBin(s, bin.id, 22, -14, 0)).toBe(false);
    s.shelter = null;
    expect(canPlaceShelter(s, 22 + 5 - 0.15, -14 + 4 - 0.15, 0)).toBe(false);
  });

  it('the chute lip overhangs: a bin can stand under it, another machine cannot', () => {
    const s = fresh();
    s.machines.push(piece('magnet', 20, -20, 0, false, 'mag'));
    // Chute on +Z: footprint to z = -18.2, lip to -18.2 + overhang.
    const binZ = -20 + MACHINES.magnet.right + 1.5;
    expect(canPlaceBin(s, s.bins[0].id, 20, binZ, 0)).toBe(true);
    const beltZ = -20 + MACHINES.magnet.right + 0.8 + 0.1;
    expect(canPlaceMachine(s, 'b', 'belt', 20, beltZ, 0, false)).toBe(false);
    expect(canPlaceMachine(s, 'b', 'belt', 20, beltZ + LINE.chuteOverhang, 0, false)).toBe(true);
  });
});

describe('sorting line: velocity field', () => {
  it('carries an item lying on a belt, along the flow, toward the center line', () => {
    const f = machineFrame(piece('belt', 0, 0));
    const o = sample();
    expect(sampleBelt(f, 0.5, H + 0.2, 0.3, o)).toBe(true);
    expect(o).toMatchObject({ ax: 1, ay: 0, az: 0, offset: 0.3 });
    // Below the belt, past its end, or off its side: not carried.
    expect(sampleBelt(f, 0.5, 0.3, 0, o)).toBe(false);
    expect(sampleBelt(f, 1.6, H + 0.2, 0, o)).toBe(false);
    expect(sampleBelt(f, 0, H + 0.2, 0.8, o)).toBe(false);
    // Turned: the flow follows.
    const g = machineFrame(piece('belt', 0, 0, 1));
    expect(sampleBelt(g, 0.1, H + 0.2, -1, o)).toBe(true);
    expect(o.az).toBeCloseTo(-1);
  });

  it('eases the velocity to the belt speed and centers the item', () => {
    const f = machineFrame(piece('belt', 0, 0));
    const o = sample();
    let v = { x: 0, y: 0, z: 0 };
    let z = 0.4;
    for (let i = 0; i < 120; i++) {
      sampleBelt(f, 0, H + 0.2, z, o);
      v = beltVelocity(o, v);
      z += v.z / 60;
    }
    expect(v.x).toBeCloseTo(LINE.speed, 3);
    expect(Math.abs(z)).toBeLessThan(0.05);
    expect(v.y).toBe(0);
  });

  it('feeder: flat mouth on the ground, then an incline up to the belt height', () => {
    const f = machineFrame(piece('feeder', 0, 0));
    const o = sample();
    expect(sampleBelt(f, -2.6, 0.2, 0.8, o)).toBe(true);
    expect(o.surfaceY).toBe(0);
    expect(o.ay).toBe(0);
    expect(sampleBelt(f, 2.9, H + 0.1, 0, o)).toBe(true);
    expect(o.surfaceY).toBeCloseTo(H * (2.9 - (-3 + LINE.feederMouth)) / (3 - (-3 + LINE.feederMouth)));
    expect(o.ay).toBeGreaterThan(0.2);
    expect(Math.hypot(o.ax, o.ay, o.az)).toBeCloseTo(1);
  });

  it('corner: the flow turns from the input direction to the output direction', () => {
    const f = machineFrame(piece('corner', 0, 0));
    const o = sample();
    expect(sampleBelt(f, -1.18, H + 0.2, 0, o)).toBe(true);
    expect(o.ax).toBeCloseTo(1, 1);
    expect(sampleBelt(f, 0.4, H + 0.2, 1.58, o)).toBe(true);
    expect(o.az).toBeCloseTo(1, 1);
    expect(o.offset).toBeCloseTo(0, 1);
    // Items turn with the flow: from +X to +Z is a negative rotation around +Y.
    expect(o.yawRate).toBeCloseTo(-LINE.speed / LINE.cornerRadius);
    // Mirrored: turns the other way.
    const g = machineFrame(piece('corner', 0, 0, 0, true));
    expect(sampleBelt(g, 0.4, H + 0.2, -1.58, o)).toBe(true);
    expect(o.az).toBeCloseTo(-1, 1);
  });

  it('follows the line end to end: an item walked along the field goes from the feeder to the last belt', () => {
    const s = fresh();
    s.machines.push(piece('feeder', 10, -20, 0, false, 'f'));
    const add = (id: string, kind: MachineState['kind'], x: number, z: number, rot: number) => {
      const p = snapMachine(s, id, kind, x, z, rot, false);
      expect(p.linked).toBe(true);
      s.machines.push(piece(kind, p.x, p.z, rot, false, id));
    };
    add('b1', 'belt', 14.6, -20, 0);
    add('c1', 'corner', 17, -20, 0);
    add('b2', 'belt', 17.4, -16.9, 3);
    const frames = s.machines.map(machineFrame);
    const o = sample();
    let p = { x: 7.6, y: 0.15, z: -19.6 }, v = { x: 0, y: 0, z: 0 };
    let last = '';
    for (let i = 0; i < 60 * 40 && p.z < -15; i++) {
      const fr = frames.find((f) => sampleBelt(f, p.x, p.y, p.z, o));
      if (!fr) break;
      last = fr.m.id;
      v = beltVelocity(o, v);
      // Stick to the surface (the physics would).
      p = { x: p.x + v.x / 60, y: 0, z: p.z + v.z / 60 };
      sampleBelt(fr, p.x, o.surfaceY + 0.15, p.z, o);
      p.y = o.surfaceY + 0.15;
    }
    expect(last).toBe('b2');
    expect(p.z).toBeGreaterThan(-15.8);
  });

  it('turns a long item to lie along a straight belt, whichever end is ahead', () => {
    const f = machineFrame(piece('belt', 0, 0));
    const o = sample();
    sampleBelt(f, 0, H + 0.2, 0, o);
    // Integrate the yaw of an item lying across the belt (axis along Z), then slightly off the flow, reversed.
    for (const start of [Math.PI / 2 - 0.05, Math.PI - 0.3, -0.4]) {
      let yaw = start, w = 0;
      for (let i = 0; i < 60 * 4; i++) {
        w = beltYawRate(o, w, Math.cos(yaw), -Math.sin(yaw));
        yaw += w / 60;
      }
      const off = Math.abs(Math.sin(yaw));
      expect(off).toBeLessThan(0.05);
    }
    // No long axis: its spin just fades.
    expect(Math.abs(beltYawRate(o, 2))).toBeLessThan(2);
  });

  it('separators: the magnet takes steel, the optical sorter its chosen material', () => {
    const mag = piece('magnet', 0, 0), opt = piece('sorter', 0, 0);
    expect(ejects(mag, 'steel')).toBe(true);
    expect(ejects(mag, 'aluminium')).toBe(false);
    expect(ejects(opt, 'aluminium')).toBe(true);
    expect(ejects(opt, 'copper')).toBe(false);
    const o = sample();
    expect(sampleBelt(machineFrame(mag), 0.2, H + 0.2, 0, o)).toBe(true);
    expect(o.inEjectZone).toBe(true);
    expect(sampleBelt(machineFrame(mag), 1.2, H + 0.2, 0, o)).toBe(true);
    expect(o.inEjectZone).toBe(false);
  });
});

describe('sorting line: economy and save', () => {
  it('buys, sells back at half price, moves and sets machines', () => {
    const s = fresh();
    s.money = 5000;
    const id = buyMachine(s, 'sorter')!;
    expect(id).toBeTruthy();
    expect(s.money).toBe(5000 - MACHINES.sorter.price);
    const m = s.machines.find((x) => x.id === id)!;
    expect(canPlaceMachine(s, id, m.kind, m.x, m.z, m.rot, m.mirror)).toBe(true);
    expect(m.target).toBe('aluminium');
    expect(cycleSorterTarget(s, id)).toBe('copper');
    expect(moveMachine(s, id, 22, -14, 1, true)).toBe(true);
    expect(m).toMatchObject({ x: 22, z: -14, rot: 1, mirror: true });
    expect(moveMachine(s, id, 0, 0, 0, false)).toBe(false);
    // Belts can't be mirrored.
    const b = buyMachine(s, 'belt')!;
    const bx = s.machines.find((x) => x.id === b)!;
    moveMachine(s, b, bx.x, bx.z, 0, true);
    expect(bx.mirror).toBe(false);
    const before = s.money;
    expect(sellMachine(s, id)).toBe(MACHINES.sorter.price * LINE.resaleFactor);
    expect(s.money).toBe(before + MACHINES.sorter.price * LINE.resaleFactor);
    expect(s.machines.some((x) => x.id === id)).toBe(false);
  });

  it('refuses without the money, and new machines never overlap', () => {
    const s = fresh();
    s.money = 100;
    expect(buyMachine(s, 'feeder')).toBeNull();
    s.money = 100000;
    for (let i = 0; i < 12; i++) expect(buyMachine(s, i % 2 ? 'feeder' : 'magnet')).toBeTruthy();
    for (const m of s.machines) expect(canPlaceMachine(s, m.id, m.kind, m.x, m.z, m.rot, m.mirror)).toBe(true);
  });

  it('bills electricity and upkeep each evening', () => {
    const s = fresh();
    s.money = 10000;
    buyMachine(s, 'feeder');
    buyMachine(s, 'magnet');
    const cost = MACHINES.feeder.dailyCost + MACHINES.magnet.dailyCost;
    expect(machinesDailyCost(s)).toBe(cost);
    const before = s.money;
    const r = closeDay(s, 0);
    expect(r.machineCost).toBe(cost);
    expect(r.endMoney).toBe(before + r.clearBonus - r.landfillCost - COSTS.dailyCharges - cost - r.fine);
  });

  it('machines are saved, and an older save without them loads with none', () => {
    const s = fresh();
    s.money = 10000;
    buyMachine(s, 'belt');
    const back = deserializeState(serializeState(s));
    expect(back.machines).toEqual(s.machines);
    const old = JSON.parse(serializeState(createInitialState(1)));
    delete old.machines;
    delete old.machineSeq;
    const loaded = deserializeState(JSON.stringify(old));
    expect(loaded.machines).toEqual([]);
    expect(loaded.machineSeq).toBe(0);
  });
});

describe('sorting line: demo line (F3)', () => {
  it('is a valid, fully connected line from the unloading zone to the landfill, each bin against its chute', async () => {
    const { buildDemoLine } = await import('../src/systems/demoLine');
    const { binFootprint } = await import('../src/systems/layout');
    const s = fresh();
    buildDemoLine(s);
    for (const m of s.machines) expect(canPlaceMachine(s, m.id, m.kind, m.x, m.z, m.rot, m.mirror), m.id).toBe(true);
    for (const b of s.bins) expect(canPlaceBin(s, b.id, b.x, b.z, b.rot), b.id).toBe(true);
    // Every piece feeds the next one; the last one ends on the landfill's rail, inside its opening.
    for (let i = 0; i < s.machines.length - 1; i++) expect(feedsInto(s, s.machines[i])?.id).toBe(s.machines[i + 1].id);
    const end = machinePorts(s.machines[s.machines.length - 1]).output;
    expect(end.x).toBeCloseTo(LINE.landfillEdgeX, 3);
    expect(Math.abs(end.z - WORLD.landfill.z)).toBeLessThan(WORLD.landfill.opening / 2 - 0.8);
    // Each separator's bin touches the chute side of its footprint and spans its eject zone.
    for (const m of s.machines.filter((x) => x.kind === 'magnet' || x.kind === 'sorter')) {
      const mat = m.kind === 'magnet' ? 'steel' : m.target!;
      const bin = s.bins.find((b) => b.accepts === mat)!;
      const bf = binFootprint(bin.x, bin.z, bin.rot), mf = machineFootprint(m.kind, m.x, m.z, m.rot, m.mirror);
      expect(bf.z1).toBeCloseTo(mf.z0, 3);
      expect(bf.x0).toBeLessThan(m.x - LINE.ejectZone - 0.5);
      expect(bf.x1).toBeGreaterThan(m.x + LINE.ejectZone + 0.5);
    }
  });
});
