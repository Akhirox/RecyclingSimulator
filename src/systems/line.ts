import { LINE_TIERS, MACHINES, SPLIT_MODES, type MachineKind, type SplitMode } from '../data/machines';
import type { GameState, MachineState } from '../state/gameState';
import { feedsInto, tierOf, tierValue } from './machines';
import { outletBelt } from './metalFlow';

/** Running the sorting line (GDD § 8.5): connected pieces, stop and restart, speed tiers. Pure. */

const find = (state: GameState, id: string): MachineState | undefined => state.machines.find((m) => m.id === id);

/** Every piece connected to this one, itself included, in the state's order. */
export function lineOf(state: GameState, id: string): MachineState[] {
  return lines(state).find((l) => l.some((m) => m.id === id)) ?? [];
}

/** The connected lines, each in the state's order. */
export function lines(state: GameState): MachineState[][] {
  // The refinery's intake is nobody's to stop or speed up.
  const pieces = state.machines.filter((m) => m.kind !== 'intake');
  const group = new Map(pieces.map((m) => [m.id, m.id]));
  const root = (id: string): string => (group.get(id) === id ? id : root(group.get(id)!));
  for (const m of pieces) for (const side of [false, true]) {
    const n = feedsInto(state, m, side);
    if (n && n.kind !== 'intake') group.set(root(m.id), root(n.id));
  }
  // A bin outlet goes with the belt it drops on.
  for (const m of pieces) {
    const b = m.kind === 'extractor' ? outletBelt(state, m) : null;
    if (b && b.kind !== 'intake') group.set(root(m.id), root(b.id));
  }
  const out = new Map<string, MachineState[]>();
  for (const m of pieces) {
    const r = root(m.id);
    if (!out.has(r)) out.set(r, []);
    out.get(r)!.push(m);
  }
  return [...out.values()];
}

/** Stops or restarts one piece. Returns whether it is now stopped, null if it is not a line piece. */
export function toggleStop(state: GameState, id: string): boolean | null {
  const m = find(state, id);
  if (!m) return null;
  setStopped(m, !m.stopped);
  return !!m.stopped;
}

/** Emergency stop, or restart, of everything connected to this piece. Returns the number of pieces. */
export function setLineStopped(state: GameState, id: string, stopped: boolean): number {
  const line = lineOf(state, id);
  for (const m of line) setStopped(m, stopped);
  return line.length;
}

function setStopped(m: MachineState, stopped: boolean): void {
  if (stopped) m.stopped = true;
  else delete m.stopped;
}

/** Splitter: its next setting. */
export function cycleSplit(state: GameState, id: string): SplitMode | null {
  const m = find(state, id);
  if (m?.kind !== 'splitter') return null;
  m.split = SPLIT_MODES[(SPLIT_MODES.indexOf(m.split ?? SPLIT_MODES[0]) + 1) % SPLIT_MODES.length];
  return m.split;
}

/** Price of a piece's next speed tier, null at the last one. */
export function nextTierPrice(kind: MachineKind, tier: number): number | null {
  return tier >= LINE_TIERS.length ? null : tierValue(kind, tier + 1) - tierValue(kind, tier);
}

const canPay = (state: GameState, eur: number) => state.money >= eur && (state.phase === 'work' || state.phase === 'evening');

/** Buys a placed piece's next speed tier. */
export function upgradePiece(state: GameState, id: string): boolean {
  const m = find(state, id);
  const price = m ? nextTierPrice(m.kind, tierOf(m)) : null;
  if (!m || price === null || !canPay(state, price)) return false;
  state.money -= price;
  m.tier = tierOf(m) + 1;
  return true;
}

/** What a connected line can do, and what holds it back. */
export interface LineInfo {
  pieces: MachineState[];
  /** Its slowest speed tier: the one that sets its pace. */
  tier: number;
  /** The pieces at that tier when others are faster (the bottleneck); empty when they are all alike. */
  slow: MachineState[];
  itemsPerMin: number;
  stopped: number;
  /** Price of bringing every piece to the tier above `tier`; null at the last one. */
  upgradePrice: number | null;
}

export function lineInfo(pieces: MachineState[]): LineInfo {
  const tier = Math.min(...pieces.map(tierOf));
  const slow = pieces.filter((m) => tierOf(m) === tier);
  return {
    pieces, tier, slow: slow.length < pieces.length ? slow : [],
    itemsPerMin: LINE_TIERS[tier - 1].itemsPerMin,
    stopped: pieces.filter((m) => m.stopped).length,
    upgradePrice: tier >= LINE_TIERS.length ? null : slow.reduce((a, m) => a + nextTierPrice(m.kind, tier)!, 0),
  };
}

/** Brings every piece of a line to the tier above its slowest one. Returns that tier, null if it can't be paid. */
export function upgradeLine(state: GameState, id: string): number | null {
  const line = lineOf(state, id);
  if (line.length === 0) return null;
  const info = lineInfo(line);
  if (info.upgradePrice === null || !canPay(state, info.upgradePrice)) return null;
  state.money -= info.upgradePrice;
  for (const m of line) if (tierOf(m) === info.tier) m.tier = info.tier + 1;
  return info.tier + 1;
}

/** Whether a line starts at a dock's receiving floor or a feeder (a few loose belts are not worth a row in the shop). */
export function isRealLine(pieces: MachineState[]): boolean {
  return pieces.some((m) => MACHINES[m.kind].price >= MACHINES.feeder.price);
}
