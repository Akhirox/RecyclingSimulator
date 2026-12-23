import { describe, it, expect } from 'vitest';
import { createInitialState, deserializeState, serializeState, type GameState, type MachineState } from '../src/state/gameState';
import {
  machineFootprint, machinePorts, snapMachine, canPlaceMachine, machineFrame, sampleBelt, beltVelocity, ejects,
  beltYawRate, buyMachine, moveMachine, cycleSorterTarget, machinesDailyCost, feedsInto, placeMachine, storeMachine,
  sellStock, stockOf, stockTotal, receiverPose, machineRects, type BeltSample,
} from '../src/systems/machines';
import { canPlaceBin } from '../src/systems/layout';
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

const sample = (): BeltSample => ({ ax: 0, ay: 0, az: 0, lx: 0, lz: 0, offset: 0, surfaceY: 0, u: 0, fromStart: 0, toEnd: 0, inEjectZone: false, speed: 0, latTarget: 0, guard: true, yawRate: 0 });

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
    // A belt flowing west whose end is on the landfill's rail; over the opening it may overhang the pit a bit.
    const x = LINE.landfillEdgeX + MACHINES.belt.length / 2;
    expect(canPlaceMachine(s, 'x', 'belt', x, WORLD.landfill.z, 2, false)).toBe(true);
    expect(canPlaceMachine(s, 'x', 'belt', x - LINE.landfillOverhang, WORLD.landfill.z, 2, false)).toBe(true);
    expect(canPlaceMachine(s, 'x', 'belt', x - LINE.landfillOverhang - 0.5, WORLD.landfill.z, 2, false)).toBe(false);
    // Not across the rail, beside the opening.
    const railZ = WORLD.landfill.z - WORLD.landfill.opening / 2 - 0.5;
    expect(canPlaceMachine(s, 'x', 'belt', x, railZ, 2, false)).toBe(true);
    expect(canPlaceMachine(s, 'x', 'belt', x - 0.5, railZ, 2, false)).toBe(false);
    // Bins can't go on a machine either.
    s.machines.push(piece('belt', 22, -14, 0, false, 'a'));
    expect(canPlaceMachine(s, 'y', 'belt', 22.5, -14, 0, false)).toBe(false);
    expect(canPlaceBin(s, bin.id, 22, -14, 0)).toBe(false);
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

  it('feeder incline: items close in toward the middle as they climb, enough to enter the next belt', () => {
    const f = machineFrame(piece('feeder', 0, 0));
    const o = sample();
    // Walk an item from the edge of the mouth up the incline.
    let z = 1.1, x = -3 + LINE.feederMouth + 0.05;
    while (x < 3) {
      const y = H * Math.max(0, (x - (-3 + LINE.feederMouth)) / (3 - (-3 + LINE.feederMouth))) + 0.1;
      if (!sampleBelt(f, x, y, z, o)) break;
      x += o.speed / 60;
      z += o.latTarget / 60;
    }
    expect(x).toBeGreaterThan(2.9);
    expect(Math.abs(z)).toBeLessThanOrEqual(LINE.inclineTopHalf + 0.05);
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
  it('buys into the inventory, places from it, puts back, sells from it at half price', () => {
    const s = fresh();
    s.money = 5000;
    expect(buyMachine(s, 'sorter')).toBe(true);
    expect(s.money).toBe(5000 - MACHINES.sorter.price);
    expect(stockOf(s, 'sorter')).toBe(1);
    expect(s.machines).toHaveLength(0);
    // Not on the road; then in the yard.
    expect(placeMachine(s, 'sorter', 0, 20, 0, false)).toBeNull();
    expect(stockOf(s, 'sorter')).toBe(1);
    const id = placeMachine(s, 'sorter', 22, -14, 1, true)!;
    expect(id).toBeTruthy();
    expect(stockOf(s, 'sorter')).toBe(0);
    expect(stockTotal(s)).toBe(0);
    expect(s.inventory).toEqual({});
    const m = s.machines.find((x) => x.id === id)!;
    expect(m).toMatchObject({ kind: 'sorter', x: 22, z: -14, rot: 1, mirror: true, target: 'aluminium' });
    expect(cycleSorterTarget(s, id)).toBe('copper');
    // None left to place.
    expect(placeMachine(s, 'sorter', 22, -20, 0, false)).toBeNull();
    expect(moveMachine(s, id, 20, -20, 0, false)).toBe(true);
    expect(moveMachine(s, id, 0, 0, 0, false)).toBe(false);
    // Belts can't be mirrored.
    buyMachine(s, 'belt');
    const b = placeMachine(s, 'belt', 22, -10, 0, true)!;
    expect(s.machines.find((x) => x.id === b)!.mirror).toBe(false);
    // Put away: back in the inventory, ids never reused.
    expect(storeMachine(s, id)).toBe('sorter');
    expect(s.machines.some((x) => x.id === id)).toBe(false);
    expect(stockOf(s, 'sorter')).toBe(1);
    expect(storeMachine(s, 'nope')).toBeNull();
    const again = placeMachine(s, 'sorter', 20, -20, 0, false)!;
    expect(again).not.toBe(id);
    storeMachine(s, again);
    const before = s.money;
    expect(sellStock(s, 'sorter')).toBe(MACHINES.sorter.price * LINE.resaleFactor);
    expect(s.money).toBe(before + MACHINES.sorter.price * LINE.resaleFactor);
    expect(sellStock(s, 'sorter')).toBe(0);
  });

  it('refuses without the money; placed machines never overlap', () => {
    const s = fresh();
    s.money = 100;
    expect(buyMachine(s, 'feeder')).toBe(false);
    expect(s.inventory).toEqual({});
    s.money = 100000;
    buyMachine(s, 'belt');
    buyMachine(s, 'belt');
    expect(placeMachine(s, 'belt', 22, -14, 0, false)).toBeTruthy();
    expect(placeMachine(s, 'belt', 22.5, -14, 0, false)).toBeNull();
    expect(stockOf(s, 'belt')).toBe(1);
  });

  it('receiving floor: only on the unloading zone, other pieces and bins may stand along its incline', () => {
    const s = fresh();
    s.money = 100000;
    buyMachine(s, 'receiver');
    const p = receiverPose();
    expect(placeMachine(s, 'receiver', 22, -14, 0, false)).toBeNull();
    expect(placeMachine(s, 'receiver', p.x, p.z, 0, false)).toBeNull();
    const id = placeMachine(s, 'receiver', p.x, p.z, p.rot, false)!;
    expect(id).toBeTruthy();
    // It covers the unloading zone, its back edge on the vehicles' side.
    const zone = WORLD.unloadingZone;
    const [floor, incline] = machineRects('receiver', p.x, p.z, p.rot, false);
    expect(floor.x0).toBeLessThanOrEqual(zone.x - zone.w / 2 + 0.5);
    expect(floor.x1).toBeGreaterThanOrEqual(zone.x + zone.w / 2 - 0.5);
    expect(floor.z1).toBeCloseTo(zone.z + zone.d / 2 - 0.1, 3);
    expect(floor.z0).toBeLessThan(zone.z - zone.d / 2);
    expect(incline.x1 - incline.x0).toBeLessThan(3);
    // A belt from its output; a bin beside its incline, not on it.
    const out = machinePorts(s.machines[0]).output;
    expect(out).toMatchObject({ dx: 0, dz: -1 });
    buyMachine(s, 'belt');
    const sp = snapMachine(s, '', 'belt', out.x, out.z - 1.4, 1, false);
    expect(sp.linked).toBe(true);
    expect(placeMachine(s, 'belt', sp.x, sp.z, 1, false)).toBeTruthy();
    const bin = s.bins[0];
    const midZ = (incline.z0 + incline.z1) / 2;
    expect(canPlaceBin(s, bin.id, incline.x1 + 2.4, midZ, 0)).toBe(true);
    expect(canPlaceBin(s, bin.id, incline.x1 + 1.5, midZ, 0)).toBe(false);
  });

  it('receiving floor: dumped items ride slowly, squeeze into the funnel, climb to the belt height', () => {
    const p = receiverPose();
    const m = piece('receiver', p.x, p.z, p.rot, false, 'r');
    const f = machineFrame(m);
    const R = LINE.receiver;
    const o = sample();
    // On the floor, near its side: slow, toward the yard (−Z), drifting to the middle, no jam guard.
    expect(sampleBelt(f, 3.5, R.floorHeight + 0.2, 0, o)).toBe(true);
    expect(o.speed).toBeCloseTo(R.floorSpeed, 5);
    expect(o.az).toBeCloseTo(-1, 5);
    expect(o.guard).toBe(false);
    expect(Math.sign(o.latTarget * o.lx)).toBe(-1);
    // Walk items from all over the floor through the field: they all reach the output, inside the incline's walls.
    for (const x0 of [-4, -2, 0, 2.5, 4]) {
      let q = { x: x0, y: R.floorHeight + 0.2, z: 1.2 }, v = { x: 0, y: 0, z: 0 };
      let maxOff = 0;
      for (let i = 0; i < 60 * 60; i++) {
        if (!sampleBelt(f, q.x, q.y, q.z, o)) break;
        const half = o.surfaceY > R.floorHeight + 0.01 || q.z < p.z + MACHINES.receiver.length / 2 - R.floorLength - R.funnelLength
          ? LINE.feederMouthWidth / 2 : Infinity;
        if (half !== Infinity) maxOff = Math.max(maxOff, Math.abs(o.offset));
        v = beltVelocity(o, v);
        q = { x: q.x + v.x / 60, y: 0, z: q.z + v.z / 60 };
        sampleBelt(f, q.x, o.surfaceY + 0.2, q.z, o);
        q.y = o.surfaceY + 0.2;
      }
      const out = machinePorts(m).output;
      expect(q.z, `from x ${x0}`).toBeLessThan(out.z + 0.1);
      expect(maxOff, `from x ${x0}`).toBeLessThan(LINE.feederMouthWidth / 2 - 0.3);
    }
  });

  it('bills electricity and upkeep each evening', () => {
    const s = fresh();
    s.money = 10000;
    buyMachine(s, 'feeder');
    buyMachine(s, 'magnet');
    buyMachine(s, 'belt');
    // Only placed machines run: the one in the inventory costs nothing.
    placeMachine(s, 'feeder', 22, -14, 0, false);
    placeMachine(s, 'magnet', 20, -24, 0, false);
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
    buyMachine(s, 'belt');
    placeMachine(s, 'belt', 22, -14, 0, false);
    const back = deserializeState(serializeState(s));
    expect(back.machines).toEqual(s.machines);
    expect(back.inventory).toEqual({ belt: 1 });
    const old = JSON.parse(serializeState(createInitialState(1)));
    delete old.machines;
    delete old.machineSeq;
    delete old.inventory;
    const loaded = deserializeState(JSON.stringify(old));
    expect(loaded.machines).toEqual([]);
    expect(loaded.machineSeq).toBe(0);
    expect(loaded.inventory).toEqual({});
  });
});

describe('sorting line: demo line (F3)', () => {
  it('is a valid, fully connected line from the unloading zone to the landfill, each bin against its chute', async () => {
    const { buildDemoLine } = await import('../src/systems/demoLine');
    const { binFootprint } = await import('../src/systems/layout');
    const s = fresh();
    // A spare bin where the line goes: moved aside.
    s.bins.push({ ...s.bins[0], id: 'spare', contents: { ...s.bins[0].contents }, x: 3.5, z: -17.5, rot: 0 });
    buildDemoLine(s);
    for (const m of s.machines) expect(canPlaceMachine(s, m.id, m.kind, m.x, m.z, m.rot, m.mirror), m.id).toBe(true);
    for (const b of s.bins) expect(canPlaceBin(s, b.id, b.x, b.z, b.rot), b.id).toBe(true);
    // Every piece feeds the next one; the last one ends on the landfill's rail, inside its opening.
    for (let i = 0; i < s.machines.length - 1; i++) expect(feedsInto(s, s.machines[i])?.id).toBe(s.machines[i + 1].id);
    expect(s.machines[0].kind).toBe('receiver');
    const end = machinePorts(s.machines[s.machines.length - 1]).output;
    expect(end.x).toBeLessThan(LINE.landfillEdgeX);
    expect(end.x).toBeGreaterThanOrEqual(LINE.landfillEdgeX - LINE.landfillOverhang);
    expect(Math.abs(end.z - WORLD.landfill.z)).toBeLessThan(WORLD.landfill.opening / 2 - 0.8);
    // Each separator's bin touches the chute side of its footprint (the lip above its wall) and spans its eject zone.
    for (const m of s.machines.filter((x) => x.kind === 'magnet' || x.kind === 'sorter')) {
      const mat = m.kind === 'magnet' ? 'steel' : m.target!;
      const bin = s.bins.find((b) => b.accepts === mat)!;
      const bf = binFootprint(bin.x, bin.z, bin.rot), mf = machineFootprint(m.kind, m.x, m.z, m.rot, m.mirror);
      // Flow north, chute east, or west when mirrored.
      if (m.mirror) expect(bf.x1).toBeCloseTo(mf.x0, 3);
      else expect(bf.x0).toBeCloseTo(mf.x1, 3);
      expect(bf.z0).toBeLessThan(m.z - LINE.ejectZone - 0.5);
      expect(bf.z1).toBeGreaterThan(m.z + LINE.ejectZone + 0.5);
    }
  });
});
