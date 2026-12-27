import { FACTORY_SITE } from '../data/factory';
import { LINE, LINE_TIERS, MACHINES } from '../data/machines';
import type { GameState, MachineState } from '../state/gameState';
import { binFootprint, canPlaceBin, findFreeSpot, overlaps } from './layout';
import { feedsInto, machineFrame, machineRects, sampleBelt, storeMachine, tierOf, toWorld, type BeltSample } from './machines';
import { clearDecor } from './decor';

/** Metal on its way from the bins to the refinery (GDD § 14): bin outlets, the belts they reach, the intake. Pure rules. */

export const INTAKE_ID = 'intake';

/** The metal bin an outlet stands against, if any. */
export function outletBin(state: GameState, m: MachineState): string | null {
  const p = toWorld(machineFrame(m), -MACHINES.extractor.length / 2 - 0.1, 0);
  return state.bins.find((b) => {
    const r = binFootprint(b.x, b.z, b.rot);
    return b.accepts !== 'waste' && p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1;
  })?.id ?? null;
}

const sample = {} as BeltSample;

/** Where an outlet's bales drop: over the middle of the belt its hood reaches, one that starts there or runs past it. */
export function outletDrop(state: GameState, m: MachineState): { belt: MachineState; x: number; z: number; reach: number } | null {
  const f = machineFrame(m), E = LINE.extractor;
  let best: { belt: MachineState; x: number; z: number; reach: number } | null = null, off = Infinity;
  for (let i = 0; E.reach.min + i * 0.1 <= E.reach.max + 1e-6; i++) {
    const reach = E.reach.min + i * 0.1, p = toWorld(f, MACHINES.extractor.length / 2 + reach, 0);
    for (const o of state.machines) {
      if (o.id === m.id || !sampleBelt(machineFrame(o), p.x, LINE.beltHeight + E.landY, p.z, sample)) continue;
      // The nearest to a belt's middle; for a belt going straight away, as close as possible.
      const d = Math.abs(sample.offset) + reach * 0.01;
      if (d < off - 1e-6) { off = d; best = { belt: o, x: p.x, z: p.z, reach }; }
    }
  }
  return best;
}

export const outletBelt = (state: GameState, m: MachineState): MachineState | null => outletDrop(state, m)?.belt ?? null;

/** Whether what rides on this piece can end up in the intake. */
export function reachesIntake(state: GameState, from: MachineState): boolean {
  const seen = new Set<string>(), todo = [from];
  for (let m = todo.pop(); m; m = todo.pop()) {
    if (m.kind === 'intake') return true;
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    for (const side of [false, true]) {
      const n = feedsInto(state, m, side);
      if (n) todo.push(n);
    }
  }
  return false;
}

export type OutletLink = 'ok' | 'noBin' | 'noBelt' | 'noLink';

export function outletLink(state: GameState, m: MachineState): OutletLink {
  if (!outletBin(state, m)) return 'noBin';
  const belt = outletBelt(state, m);
  return !belt ? 'noBelt' : reachesIntake(state, belt) ? 'ok' : 'noLink';
}

/** Outlets that work: running, against a bin, with belts all the way to the refinery. */
export function extractorLinks(state: GameState): { id: string; binId: string; speed: number }[] {
  return state.machines.filter((m) => m.kind === 'extractor' && !m.stopped && outletLink(state, m) === 'ok')
    .map((m) => ({ id: m.id, binId: outletBin(state, m)!, speed: LINE_TIERS[tierOf(m) - 1].speed }));
}

/** Once the first workshop is bought: the intake at the fence and the cart. What stands there makes room. */
export function openIntake(state: GameState): void {
  const f = state.factory, S = FACTORY_SITE.intake;
  if (f.owned.mill === 0) return;
  f.cart ??= { ...FACTORY_SITE.cart, load: { copper: 0, aluminium: 0, steel: 0 } };
  if (state.machines.some((m) => m.kind === 'intake')) return;
  clearDecor(state, [S.noBuild]);
  for (const m of [...state.machines]) if (machineRects(m.kind, m.x, m.z, m.rot, m.mirror, true).some((r) => overlaps(r, S.noBuild))) storeMachine(state, m.id);
  for (const b of state.bins) {
    if (!overlaps(binFootprint(b.x, b.z, b.rot), S.noBuild)) continue;
    const spot = findFreeSpot((x, z) => canPlaceBin(state, b.id, x, z, b.rot), b);
    if (spot) Object.assign(b, spot);
  }
  // As fast as the fastest belts: it never holds a line back.
  state.machines.push({ id: INTAKE_ID, kind: 'intake', x: S.x, z: S.z, rot: 0, mirror: false, tier: LINE_TIERS.length });
}
