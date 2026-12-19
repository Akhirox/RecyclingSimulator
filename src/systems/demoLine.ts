import type { GameState, MachineState } from '../state/gameState';
import type { MachineKind } from '../data/machines';
import type { MaterialId } from '../data/materials';
import { machineFrame, machinePorts, receiverPose, toWorld } from './machines';

/**
 * Debug (F3): a complete sorting line, free, replacing the machines in place. The receiving floor covers the
 * unloading zone; the line runs north past the magnet and two optical sorters (aluminium, copper), each with its bin
 * under its chute on the east side, turns west along the back fence, comes back south and ends over the landfill's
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
  { kind: 'magnet', rot: 1, bin: 'steel' },
  { kind: 'belt', rot: 1 },
  { kind: 'sorter', rot: 1, target: 'aluminium', bin: 'aluminium' },
  { kind: 'belt', rot: 1 },
  { kind: 'sorter', rot: 1, target: 'copper', bin: 'copper' },
  { kind: 'corner', rot: 1, mirror: true },
  { kind: 'belt', rot: 2 },
  { kind: 'belt', rot: 2 },
  { kind: 'corner', rot: 2, mirror: true },
  { kind: 'belt', rot: 3 },
  { kind: 'belt', rot: 3 },
  { kind: 'belt', rot: 3 },
  { kind: 'belt', rot: 3 },
  { kind: 'belt', rot: 3 },
  { kind: 'corner', rot: 3 },
  { kind: 'belt', rot: 2 },
];

/** A bin under a separator's chute: its long side along the flow, its middle this far right of the belt. */
const BIN_OFFSET = 3.3;

const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function buildDemoLine(state: GameState): void {
  const line: MachineState[] = [{ id: 'demo-0', kind: 'receiver', ...receiverPose() }];
  STEPS.forEach((st, i) => {
    const prev = machinePorts(line[line.length - 1]).output;
    // Where this piece's input is when it stands at the origin: move it onto the previous output.
    const at0 = machinePorts({ kind: st.kind, x: 0, z: 0, rot: st.rot, mirror: !!st.mirror }).input!;
    const m: MachineState = {
      id: `demo-${i + 1}`, kind: st.kind, rot: st.rot, mirror: !!st.mirror,
      x: r3(prev.x - at0.x), z: r3(prev.z - at0.z),
      ...(st.target ? { target: st.target } : {}),
    };
    line.push(m);
    if (st.bin) {
      const bin = state.bins.find((b) => b.accepts === st.bin);
      const p = toWorld(machineFrame(m), 0, BIN_OFFSET);
      if (bin) Object.assign(bin, { x: r3(p.x), z: r3(p.z), rot: m.rot });
    }
  });
  state.machines = line;
  state.machineSeq = Math.max(state.machineSeq, line.length);
}
