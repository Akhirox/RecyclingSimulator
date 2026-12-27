import { fr } from '../i18n/fr';
import type { GameState } from '../state/gameState';
import { isRealLine, lineInfo, lines } from '../systems/line';
import { info } from './kit';
import { pieceDailyCost, tierOf } from '../systems/machines';

/** Shop, sorting line tab: each connected line, its pace, what slows it down, and the button to speed it all up. */
export function lineSpeedHtml(state: GameState): string {
  const all = lines(state).filter(isRealLine);
  if (all.length === 0) return '';
  const t = fr.line.shop;
  const rows = all.map((pieces, i) => {
    const l = lineInfo(pieces);
    const names = [...new Set(l.slow.map((m) => fr.machines.names[m.kind]))];
    const slow = names.length === 0 ? t.even : t.slow(names.slice(0, 3).join(', ') + (names.length > 3 ? '…' : ''));
    const cost = pieces.reduce((a, m) => a + pieceDailyCost(m.kind, tierOf(m)), 0);
    const facts = [t.pieces(pieces.length), t.rate(l.itemsPerMin), t.perDay(fr.eur0(cost)), ...(l.stopped > 0 ? [t.stopped(l.stopped)] : [])];
    const act = l.upgradePrice === null ? `<span class="badge-ok">${t.best}</span>`
      : `<button class="primary" data-upline="${pieces[0].id}" ${state.money >= l.upgradePrice ? '' : 'disabled'}>${t.upgrade(fr.line.tier(l.tier + 1), fr.eur0(l.upgradePrice))}</button>`;
    return `<div class="line-row"><b>${t.line(i + 1)}</b><span class="mk t${l.tier}">${fr.line.tier(l.tier)}</span><div>${facts.join(' · ')}<small>${slow}</small></div>${act}</div>`;
  }).join('');
  return `<div class="line-speed"><h3>${t.title}${info(t.intro)}</h3>${rows}</div>`;
}
