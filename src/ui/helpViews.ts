import { fr } from '../i18n/fr';
import { TIP_ORDER } from '../data/tips';
import type { GameState } from '../state/gameState';
import { reputationFee, reputationStars } from '../systems/reputation';
import { esc } from './kit';

/** Logbook (H): the basics, then every tip, those not met yet greyed. */
export function logbookHtml(state: GameState): string {
  const t = fr.tips;
  const card = (title: string, text: string, off = false) =>
    `<div class="card note ${off ? 'locked' : ''}"><div class="card-name">${esc(title)}</div><div class="card-text">${esc(text)}</div>${off ? `<div class="detail">${t.unseen}</div>` : ''}</div>`;
  const seen = (id: (typeof TIP_ORDER)[number]) => state.player.tips.includes(id);
  const tips = [...TIP_ORDER].sort((a, b) => Number(seen(b)) - Number(seen(a)));
  return `<h3>${t.basics}</h3><div class="cards">${t.basicsList.map(([a, b]) => card(a, b)).join('')}</div>
    <h3>${t.advice}</h3><div class="cards">${tips.map((id) => card(t.names[id], t.text[id], !seen(id))).join('')}</div>`;
}

/** Reputation as stars, with what it changes. */
export function starsHtml(state: GameState): string {
  const s = reputationStars(state);
  const stars = [1, 2, 3, 4, 5].map((i) => `<i class="${s >= i ? 'on' : s >= i - 0.5 ? 'half' : ''}">★</i>`).join('');
  return `<span class="stars" title="${fr.reputation.stars(s)}">${stars}</span>`;
}

export function reputationTile(state: GameState, change?: number): string {
  const c = change === undefined || Math.abs(change) < 0.5 ? '' : ` <small class="${change > 0 ? 'pos' : 'neg'}">${change > 0 ? '+' : '−'}${Math.abs(Math.round(change))}</small>`;
  return `<div class="tile"><div class="k">${fr.reputation.name}</div><div class="v">${starsHtml(state)}${c}</div>
    <div class="detail">${fr.reputation.fee((reputationFee(state) - 1) * 100)}</div></div>`;
}
