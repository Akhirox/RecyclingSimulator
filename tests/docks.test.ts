import { describe, expect, it } from 'vitest';
import { COLLECTION, DOCKS, WASTE_SKIP } from '../src/data/docks';
import { DAY, SCHEDULE } from '../src/data/economy';
import { WORLD } from '../src/data/world';
import { createInitialState, deserializeState, serializeState, type GameState } from '../src/state/gameState';
import { beginDay } from '../src/systems/day';
import { deposit } from '../src/systems/containers';
import { collectBins, collectionDue } from '../src/systems/collection';
import { dockBlockers, dockCount } from '../src/systems/docks';
import { buildDemoLine } from '../src/systems/demoLine';
import { binFootprint, canPlaceBin, overlaps } from '../src/systems/layout';
import { buyMachine, canPlaceMachine, feedsInto, machineFootprint, machinePorts, placeMachine, receiverPose, storeMachine } from '../src/systems/machines';
import { previewSale, sellBin } from '../src/systems/market';
import { finishUnloading, nextToUnload, startUnloading } from '../src/systems/requests';
import { buildNavGrid, connected, dropSpotsFor, isFree } from '../src/systems/robots';
import { buyUpgrade, canBuy } from '../src/systems/shop';

function rich(dock2 = true): GameState {
  const s = createInitialState(5);
  s.money = 50000;
  beginDay(s);
  buyUpgrade(s, 'pros');
  if (dock2) expect(buyUpgrade(s, 'dock2')).toBe(true);
  return s;
}

describe('second dock', () => {
  it('opens with its waste skip, clear of everything, and brings clients', () => {
    const s = rich(false);
    expect(dockCount(s)).toBe(1);
    const m = s.money;
    expect(buyUpgrade(s, 'dock2')).toBe(true);
    expect(s.money).toBe(m - 3500);
    expect(dockCount(s)).toBe(2);
    const skip = s.bins.find((b) => b.accepts === 'waste')!;
    expect(skip.capacityKg).toBe(WASTE_SKIP.capacityKg);
    for (const b of s.bins) {
      expect(overlaps(binFootprint(b.x, b.z, b.rot), DOCKS[1].noBuild), b.id).toBe(false);
      expect(canPlaceBin(s, b.id, b.x, b.z, b.rot), b.id).toBe(true);
    }
    expect(canPlaceBin(s, skip.id, 23, 0, 0)).toBe(false);
    expect(buyUpgrade(s, 'dock2')).toBe(false);
  });

  it('moves the bins standing there', () => {
    const s = rich(false);
    Object.assign(s.bins[0], { x: 23, z: 0 });
    Object.assign(s.bins[1], { x: 23, z: 6 });
    expect(buyUpgrade(s, 'dock2')).toBe(true);
    for (const b of s.bins) expect(canPlaceBin(s, b.id, b.x, b.z, b.rot), b.id).toBe(true);
  });

  it('is refused while a machine stands there, and changes nothing', () => {
    const s = rich(false);
    buyMachine(s, 'robot');
    const id = placeMachine(s, 'robot', 23, 2, 0, false)!;
    Object.assign(s.bins[0], { x: 23, z: -3 });
    const before = serializeState(s);
    expect(dockBlockers(s).machines.map((m) => m.id)).toEqual([id]);
    expect(canBuy(s, 'dock2')).toBe(false);
    expect(buyUpgrade(s, 'dock2')).toBe(false);
    expect(serializeState(s)).toBe(before);
    storeMachine(s, id);
    expect(buyUpgrade(s, 'dock2')).toBe(true);
  });

  it('two vehicles unload at once, the emptiest dock first, a saturated one is left alone', () => {
    const s = rich();
    s.requests = s.requests.slice(0, 3).map((r) => ({ ...r, kind: 'fee' as const, status: 'queued' as const }));
    const [a, b, c] = s.requests;
    expect(nextToUnload(s, [200, 50])).toMatchObject({ request: { id: a.id }, dock: 1 });
    startUnloading(s, a.id, 1);
    expect(nextToUnload(s, [200, 50])).toMatchObject({ request: { id: b.id }, dock: 0 });
    expect(nextToUnload(s, [SCHEDULE.zoneSaturationKg + 1, 50])).toBeNull();
    startUnloading(s, b.id, 0);
    expect(nextToUnload(s, [0, 0])).toBeNull();
    finishUnloading(s, a.id);
    expect(nextToUnload(s, [0, 0])).toMatchObject({ request: { id: c.id }, dock: 1 });
    // The road decides too: only the first dock is reachable now.
    finishUnloading(s, b.id);
    expect(nextToUnload(s, [9, 0], (_r, dock) => dock === 0)).toMatchObject({ dock: 0 });
  });

  it('takes a receiving floor of its own, only once open', () => {
    const s = rich(false);
    const p = receiverPose(1);
    expect(canPlaceMachine(s, '', 'receiver', p.x, p.z, p.rot, p.mirror)).toBe(false);
    buyUpgrade(s, 'dock2');
    for (const dock of [0, 1]) {
      const q = receiverPose(dock);
      buyMachine(s, 'receiver');
      expect(placeMachine(s, 'receiver', q.x, q.z, q.rot, q.mirror)).toBeTruthy();
    }
    expect(canPlaceMachine(s, '', 'receiver', p.x, p.z, p.rot, p.mirror)).toBe(false);
  });

  it('has room for a complete line, ending over its waste skip', () => {
    const s = rich();
    buildDemoLine(s);
    for (const m of s.machines) expect(canPlaceMachine(s, m.id, m.kind, m.x, m.z, m.rot, m.mirror), m.id).toBe(true);
    for (const b of s.bins) expect(canPlaceBin(s, b.id, b.x, b.z, b.rot), b.id).toBe(true);
    const line = s.machines.filter((m) => m.id.startsWith('demo-1-'));
    for (let i = 0; i < line.length - 1; i++) expect(feedsInto(s, line[i])?.id).toBe(line[i + 1].id);
    const out = machinePorts(line[line.length - 1]).output, skip = s.bins.find((b) => b.accepts === 'waste')!;
    const f = binFootprint(skip.x, skip.z, skip.rot);
    expect(out.x > f.x0 && out.x < f.x1 && out.z > f.z0 && out.z < f.z1 + 0.01).toBe(true);
    for (const m of line.filter((x) => x.kind !== 'receiver')) {
      const mat = m.kind === 'magnet' ? 'steel' : m.target!, bin = s.bins.find((b) => b.id === `demo-bin-${mat}`)!;
      const bf = binFootprint(bin.x, bin.z, bin.rot), mf = machineFootprint(m.kind, m.x, m.z, m.rot, m.mirror);
      expect(m.mirror ? bf.x1 : bf.x0).toBeCloseTo(m.mirror ? mf.x0 : mf.x1, 3);
    }
  });

  it('robots keep out of its bay but reach its zone and its skip', () => {
    const s = rich();
    const g = buildNavGrid(s);
    expect(isFree(g, { x: 23, z: 8 })).toBe(false);
    expect(connected(g, { x: 8, z: -8 }, { x: 23, z: 0 })).toBe(true);
    expect(dropSpotsFor(s, 'waste', 5).some((d) => d.containerId === 'bin-waste-1')).toBe(true);
  });
});

describe('waste skip', () => {
  it('is hauled away for a price: no landfill use, no recycling', () => {
    const s = rich();
    const used = s.landfill.usedKg, rec = s.recycling.recycledKg;
    deposit(s, 'bin-waste-1', 'waste', 200);
    expect(s.recycling.recycledKg).toBe(rec);
    const m = s.money;
    expect(previewSale(s.market, s.bins.find((b) => b.id === 'bin-waste-1')!).revenue).toBeCloseTo(-200 * WASTE_SKIP.haulPerKg);
    expect(sellBin(s, 'bin-waste-1')!.revenue).toBeCloseTo(-200 * WASTE_SKIP.haulPerKg);
    expect(s.money).toBeCloseTo(m - 200 * WASTE_SKIP.haulPerKg);
    expect(s.landfill.usedKg).toBe(used);
  });
});

describe('collection contract', () => {
  it('comes for a nearly full bin, sells the fuller ones for its share, can be suspended', () => {
    const s = rich();
    const [steel, alu, copper] = s.bins;
    deposit(s, steel.id, 'steel', steel.capacityKg * COLLECTION.callAt + 1);
    expect(collectionDue(s)).toBe(false); // not bought
    expect(buyUpgrade(s, 'collect')).toBe(true);
    deposit(s, alu.id, 'aluminium', alu.capacityKg * COLLECTION.takeAt + 1);
    deposit(s, copper.id, 'copper', 5);
    expect(collectionDue(s)).toBe(true);
    s.collectionPaused = true;
    expect(collectionDue(s)).toBe(false);
    expect(collectBins(s)).toEqual([]);
    s.collectionPaused = false;
    s.clockMin = DAY.endMin - 1;
    expect(collectionDue(s)).toBe(false);
    s.clockMin = DAY.startMin;
    const full = previewSale(s.market, steel).revenue, m = s.money;
    const sold = collectBins(s);
    expect(sold.map((r) => r.material)).toEqual(['steel', 'aluminium']);
    expect(sold[0].revenue).toBeCloseTo(full * (1 - COLLECTION.discount));
    expect(s.money).toBeCloseTo(m + sold[0].revenue + sold[1].revenue);
    expect(collectionDue(s)).toBe(false);
  });
});

describe('older saves', () => {
  it('load without the second dock, the crew or the contract', () => {
    const s = createInitialState(1);
    s.money = 9000;
    buyMachine(s, 'robot');
    const old = JSON.parse(serializeState(s));
    delete old.team;
    delete old.collectionPaused;
    delete old.upgrades.dock2;
    delete old.upgrades.collect;
    const back = deserializeState(JSON.stringify(old));
    expect(back.upgrades.dock2).toBe(0);
    expect(back.team).toEqual({ mode: 'balanced', priority: 'none', pool: [], seq: 0 });
    expect(back.collectionPaused).toBe(false);
    expect(WORLD.unloadingZone).toBe(DOCKS[0].zone);
  });
});
