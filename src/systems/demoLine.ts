import type { BinState, GameState, MachineState } from '../state/gameState';
import type { MachineKind } from '../data/machines';
import type { MaterialId } from '../data/materials';
import { addWasteSkip, dockCount } from './docks';
import { emptyMass } from '../state/gameState';
import { binCapacityKg } from './shop';
import { machineFootprints, machineFrame, machinePorts, receiverPose, toWorld } from './machines';
import { binFootprint, canPlaceBin, findFreeSpot } from './layout';
import { clearDecor } from './decor';

/**
 * Debug (F3): a complete sorting line, free, replacing the machines in place. The receiving floor covers the
 * unloading zone; the line runs north past the crusher, the magnet and two optical sorters (aluminium, copper), each with its bin
 * under its chute (the aluminium one on the west side), turns west along the back fence, comes back south and ends over the landfill's
 * opening.
 */

interface Step {
  kind: MachineKind;
  rot: number;
  mirror?: boolean;
  target?: MaterialId;
  /** Bin to put under this separator's chute. */
  bin?: MaterialId;
}

/** Rotations: 1 = north (−Z), 2 = west, 3 = south. Corners turn right, or left when mirrored. */
const STEPS: Step[] = [
  { kind: 'crusher', rot: 1, mirror: true },
  { kind: 'magnet', rot: 1, bin: 'steel' },
  { kind: 'sorter', rot: 1, mirror: true, target: 'aluminium', bin: 'aluminium' },
  { kind: 'sorter', rot: 1, target: 'copper', bin: 'copper' },
  { kind: 'corner', rot: 1, mirror: true },
  { kind: 'longBelt', rot: 2 },
  { kind: 'corner', rot: 2, mirror: true },
  { kind: 'longBelt', rot: 3 },
  { kind: 'longBelt', rot: 3 },
  { kind: 'belt', rot: 3 },
  { kind: 'corner', rot: 3 },
  { kind: 'belt', rot: 2 },
];

/**
 * The second dock's line, when it is open: short, straight north between its own bins (on alternate sides), ending over
 * its waste skip.
 */
const STEPS_2: Step[] = [
  { kind: 'magnet', rot: 1, bin: 'steel' },
  { kind: 'sorter', rot: 1, mirror: true, target: 'aluminium', bin: 'aluminium' },
  { kind: 'sorter', rot: 1, target: 'copper', bin: 'copper' },
];
/** From the last piece's output to the middle of the skip standing across it (clear of the copper bin). */
const SKIP_OFFSET = { x: -0.5, z: -1.5 };

/** A bin under a separator's chute: its long side along the flow, its middle this far right of the belt. */
const BIN_OFFSET = 3.3;

const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function buildDemoLine(state: GameState): void {
  const line1 = layLine(0, STEPS, (mat) => state.bins.find((b) => b.accepts === mat));
  const line2 = dockCount(state) > 1 ? layLine(1, STEPS_2, (mat) => {
    const id = `demo-bin-${mat}`;
    let bin = state.bins.find((b) => b.id === id);
    if (!bin) state.bins.push((bin = { id, accepts: mat, capacityKg: binCapacityKg(state, mat), contents: emptyMass(), x: 0, z: 0, rot: 0 }));
    return bin;
  }) : [];
  if (line2.length > 0) {
    if (!state.bins.some((b) => b.accepts === 'waste')) addWasteSkip(state);
    const out = machinePorts(line2[line2.length - 1]).output;
    Object.assign(state.bins.find((b) => b.accepts === 'waste')!, { x: r3(out.x + SKIP_OFFSET.x), z: r3(out.z + SKIP_OFFSET.z), rot: 0 });
  }
  state.machines = [...line1, ...line2, ...state.machines.filter((m) => m.kind === 'intake')];
  state.machineSeq = Math.max(state.machineSeq, state.machines.length);
  // Other bins in the way go to the nearest free spot; the lines' own stay (the first of each material, and the second line's).
  for (const b of state.bins) {
    if (b.id.startsWith('demo-bin-') || state.bins.find((x) => x.accepts === b.accepts) === b || canPlaceBin(state, b.id, b.x, b.z, b.rot)) continue;
    const at = findFreeSpot((x, z) => canPlaceBin(state, b.id, x, z, b.rot), b);
    if (at) Object.assign(b, at);
  }
  clearDecor(state, [...machineFootprints(state, undefined, true), ...state.bins.map((b) => binFootprint(b.x, b.z, b.rot))]);
}

/** Pieces end to end from dock `dock`'s receiving floor, each separator with its bin. */
function layLine(dock: number, steps: Step[], binFor: (mat: MaterialId) => BinState | undefined): MachineState[] {
  const line: MachineState[] = [{ id: `demo-${dock}-0`, kind: 'receiver', ...receiverPose(dock) }];
  steps.forEach((st, i) => {
    const prev = machinePorts(line[line.length - 1]).output;
    // Where this piece's input is when it stands at the origin: move it onto the previous output.
    const at0 = machinePorts({ kind: st.kind, x: 0, z: 0, rot: st.rot, mirror: !!st.mirror }).input!;
    const m: MachineState = {
      id: `demo-${dock}-${i + 1}`, kind: st.kind, rot: st.rot, mirror: !!st.mirror,
      x: r3(prev.x - at0.x), z: r3(prev.z - at0.z),
      ...(st.target ? { target: st.target } : {}),
    };
    line.push(m);
    if (st.bin) {
      const bin = binFor(st.bin);
      const p = toWorld(machineFrame(m), 0, BIN_OFFSET);
      if (bin) Object.assign(bin, { x: r3(p.x), z: r3(p.z), rot: m.rot });
    }
  });
  return line;
}
