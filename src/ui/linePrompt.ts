import { LINE } from '../data/machines';
import type { PieceStatus } from '../entities/conveyors';
import type { OutletInfo } from '../entities/metalLine';
import { fr } from '../i18n/fr';
import type { MachineState } from '../state/gameState';
import { nextTierPrice } from '../systems/line';
import { tierOf } from '../systems/machines';

/** Prompt for the line piece under the crosshair: its keys, then what it is doing. */
export function linePrompt(m: MachineState, status: PieceStatus, chuteFull: boolean, traffic: { perMin: number; holds: number }, outlet: OutletInfo | null = null): string {
  const t = fr.line, tier = tierOf(m), price = nextTierPrice(m.kind, tier);
  const parts = [t.stopKey(!!m.stopped)];
  if (m.kind === 'sorter') parts.push(t.sorterKey(fr.materials[m.target ?? 'aluminium']));
  if (m.kind === 'receiver') parts.push(t.gateKey(!!m.overflow));
  if (m.kind === 'splitter') parts.push(t.splitKey(t.split[m.split ?? 'alternate']));
  if (price !== null) parts.push(t.upgradeKey(t.tier(tier + 1), fr.eur0(price)));
  parts.push(t.moveKeys);
  if (outlet) {
    const what = m.stopped ? t.status.stop : outlet.link !== 'ok' ? t.outlet[outlet.link] : status === 'run' ? t.outlet.run(fr.materialsLower[outlet.metal ?? 'steel']) : t.outlet.wait;
    return `${parts.join(' · ')} · ${fr.machines.names[m.kind]} ${t.tier(tier)}, ${what}`;
  }
  const facts = [`${fr.machines.names[m.kind]} ${t.tier(tier)}`, chuteFull && !m.stopped ? t.chuteFull : t.status[status]];
  const n = Math.round(traffic.perMin);
  if (!m.stopped && n > 0) facts.push(t.perMin(n));
  if (m.kind === 'crusher' && m.hopper?.queue.length) facts.push(t.inside(m.hopper.queue.length));
  if (!m.stopped && traffic.holds >= LINE.bottleneckShare) facts.push(t.bottleneck(Math.round(traffic.holds * 100)));
  return `${parts.join(' · ')} · ${facts.join(', ')}`;
}
