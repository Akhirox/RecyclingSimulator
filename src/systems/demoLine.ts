import type { GameState, MachineState } from '../state/gameState';
import type { MachineKind } from '../data/machines';
import type { MaterialId } from '../data/materials';
import { machinePorts } from './machines';

/**
 * Debug (F3): a complete sorting line, free, replacing the machines in place. The feeder's mouth is by the unloading
 * zone; the line runs west along the north of the yard, past the magnet and two optical sorters (aluminium, copper),
 * each with its bin against its chute, then jogs south and ends over the landfill's opening.
 */
export const DEMO_FEEDER = { x: 9.95, z: -10.1 };

interface Step {
  kind: MachineKind;
  rot: number;
  mirror?: boolean;
  target?: MaterialId;
  /** Bin to put against this separator's chute. */
  bin?: MaterialId;
}

const STEPS: Step[] = [
  { kind: 'corner', rot: 1, mirror: true },
  { kind: 'magnet', rot: 2, bin: 'steel' },
  { kind: 'belt', rot: 2 },
  { kind: 'sorter', rot: 2, target: 'aluminium', bin: 'aluminium' },
  { kind: 'belt', rot: 2 },
  { kind: 'sorter', rot: 2, target: 'copper', bin: 'copper' },
  { kind: 'corner', rot: 2, mirror: true },
  { kind: 'belt', rot: 3 },
  { kind: 'corner', rot: 3 },
  { kind: 'belt', rot: 2 },
];

export function buildDemoLine(state: GameState): void {
  const line: MachineState[] = [{ id: 'demo-0', kind: 'feeder', ...DEMO_FEEDER, rot: 1, mirror: false }];
  STEPS.forEach((st, i) => {
    const prev = machinePorts(line[line.length - 1]).output;
    // Where this piece's input is when it stands at the origin: move it onto the previous output.
    const at0 = machinePorts({ kind: st.kind, x: 0, z: 0, rot: st.rot, mirror: !!st.mirror }).input!;
    const m: MachineState = {
      id: `demo-${i + 1}`, kind: st.kind, rot: st.rot, mirror: !!st.mirror,
      x: Math.round((prev.x - at0.x) * 1000) / 1000, z: Math.round((prev.z - at0.z) * 1000) / 1000,
      ...(st.target ? { target: st.target } : {}),
    };
    line.push(m);
    if (st.bin) {
      const bin = state.bins.find((b) => b.accepts === st.bin);
      // Bins (rot 0) are 3 m deep with their kerb; the chute's lip is 1.8 m north of the belt (flow west: right = north).
      if (bin) Object.assign(bin, { x: m.x, z: Math.round((m.z - 1.8 - 1.5) * 1000) / 1000, rot: 0 });
    }
  });
  state.machines = line;
  state.machineSeq = Math.max(state.machineSeq, line.length);
}
