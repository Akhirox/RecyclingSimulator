import { fr } from '../i18n/fr';
import type { GameState, RecyclingTally } from '../state/gameState';
import { formatClock } from '../systems/day';
import { recyclingRate } from '../systems/containers';

/** Shared HTML for the day's goal (HUD and office) and the recycling rate (report). */

/** The goal's lines: vehicles arrived, waste on the site, next vehicle. `wasteKg`: what is lying on the site. */
export function goalHtml(state: GameState, wasteKg: number): string {
  const total = state.requests.length;
  const arrived = state.requests.filter((r) => r.status !== 'scheduled').length;
  const done = state.requests.filter((r) => r.status === 'done').length;
  const cleared = state.ledger.clearedAtMin;
  /** Mass already put in a container today: the waste bar shows the share dealt with. */
  const processed = state.ledger.recycling.totalKg;
  const next = state.requests.filter((r) => r.status === 'scheduled').sort((a, b) => a.arrivalMin - b.arrivalMin)[0];
  const line = (ok: boolean, label: string, value: string, ratio: number) => `<div class="obj ${ok ? 'done' : ''}">
      <span class="mark">${ok ? '✓' : '○'}</span><span class="label">${label}</span><span class="state">${value}</span>
      <span class="bar"><span style="width:${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%"></span></span></div>`;
  const nextText = next
    ? fr.goal.next(formatClock(next.arrivalMin), next.kind === 'order' ? fr.planning.order : `${fr.vehicles[next.vehicle]} ${fr.offers.approxKg(next.nominalKg)}`)
    : fr.goal.noneLeft;
  return `${line(done === total, fr.goal.vehicles, `${arrived} / ${total}`, total > 0 ? arrived / total : 1)}
    ${line(done === total && wasteKg <= 0, fr.goal.waste, fr.kg(wasteKg), wasteKg <= 0 ? 1 : processed / (processed + wasteKg))}
    <div class="goal-foot">${cleared !== null ? `<b class="pos">${fr.goal.cleared(formatClock(cleared))}</b>` : nextText}</div>`;
}

export function rateText(t: RecyclingTally): string {
  const r = recyclingRate(t);
  return r === null ? fr.progress.none : `${Math.round(r * 100)} %`;
}
