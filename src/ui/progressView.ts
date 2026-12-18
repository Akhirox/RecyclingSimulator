import { fr } from '../i18n/fr';
import { OBJECTIVES, TIERS, type Tier } from '../data/progression';
import type { GameState, Objective, RecyclingTally } from '../state/gameState';
import { objectiveProgress } from '../systems/objectives';
import { levelOf, nextTier, recyclingRate } from '../systems/reputation';

/** Shared HTML for reputation, objectives and recycling rate (HUD, office, report). */

export function objectiveLabel(o: Objective): string {
  const t = fr.objectives;
  switch (o.kind) {
    case 'serve': return t.serve(o.target);
    case 'sell': return t.sell(o.target, t.sellOf[o.material ?? 'steel']);
    case 'noErrors': return t.noErrors;
    case 'rate': return t.rate(o.target);
    case 'dropoffsOnTime': return t.dropoffsOnTime(o.target);
    case 'fees': return t.fees(fr.eur0(o.target));
    case 'process': return t.process(o.target);
  }
}

/** Progress text next to the label ("3 / 5", "2 erreurs", "48 %"). */
function progressText(state: GameState, o: Objective): string {
  const p = objectiveProgress(state, o);
  switch (o.kind) {
    case 'noErrors': return p.failed ? fr.objectives.errors(p.value) : fr.progress.atClosing;
    case 'rate': return `${p.value} % · ${fr.progress.atClosing}`;
    case 'fees': return `${fr.eur0(Math.floor(p.value))} / ${fr.eur0(o.target)}`;
    case 'sell':
    case 'process': return `${Math.floor(p.value)} / ${o.target} kg`;
    default: return `${p.value} / ${o.target}`;
  }
}

/** One line per objective, with a bar. `compact` for the HUD; `closed` (evening report): unmet = failed. */
export function objectivesHtml(state: GameState, objectives = state.objectives, compact = false, closed = false): string {
  return objectives.map((o) => {
    const p = objectiveProgress(state, o);
    if (closed && !o.done) p.failed = true;
    const cls = o.done ? 'done' : p.failed ? 'failed' : '';
    const mark = o.done ? '✓' : p.failed ? '✗' : '○';
    const extra = o.kind === 'noErrors' || o.kind === 'rate' ? ` ${fr.objectives.minSorted(OBJECTIVES.minProcessedKg)}` : '';
    return `<div class="obj ${cls}">
      <span class="mark">${mark}</span>
      <span class="label">${objectiveLabel(o)}${compact ? '' : `<span class="detail">${extra}</span>`}</span>
      <span class="state">${o.done ? fr.progress.reward(fr.eur0(o.reward)) : closed ? fr.progress.missed : progressText(state, o)}</span>
      <span class="bar"><span style="width:${Math.round((o.done ? 1 : p.ratio) * 100)}%"></span></span>
    </div>`;
  }).join('');
}

/** What a tier unlocks, as a short list. */
export function unlocksText(tier: Tier, prev: Tier | null): string {
  const parts = [
    ...tier.vehicles.map((v) => fr.vehicles[v]),
    ...tier.categories.map((c) => fr.categories[c]),
  ];
  if (prev && tier.intervalFactor < prev.intervalFactor) parts.push(fr.progress.moreClients);
  if (prev && tier.hookWeightFactor > prev.hookWeightFactor) parts.push(fr.progress.moreHook);
  if (prev && tier.rewardFactor > prev.rewardFactor) parts.push(fr.progress.betterRewards);
  return parts.join(', ');
}

/** Reputation bar towards the next tier, with what it unlocks. */
export function reputationHtml(reputation: number, before?: number): string {
  const lv = levelOf(reputation);
  const n = nextTier(reputation);
  const delta = before === undefined ? '' : (() => {
    const d = Math.round(reputation - before);
    return d === 0 ? '' : ` <span class="${d > 0 ? 'pos' : 'neg'}">(${d > 0 ? '+' : '−'}${Math.abs(d)})</span>`;
  })();
  const bar = `<span class="repbar"><span style="width:${Math.round((n ? n.progress : 1) * 100)}%"></span></span>`;
  const next = n
    ? `${fr.progress.toNext(n.missing, n.level)}<div class="detail">${fr.progress.unlocks(unlocksText(n.tier, TIERS[n.level - 2]))}</div>`
    : fr.progress.maxLevel;
  return `<div class="rep"><b>${fr.progress.level(lv)}</b> · ${fr.progress.reputation} ${Math.round(reputation)}${delta} ${bar}<div class="next">${next}</div></div>`;
}

export function rateText(t: RecyclingTally): string {
  const r = recyclingRate(t);
  return r === null ? fr.progress.none : `${Math.round(r * 100)} %`;
}
