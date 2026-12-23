import { fr } from '../i18n/fr';
import { FINDS, FIND_RULES, RARITIES } from '../data/finds';
import { CONTRACTS } from '../data/contracts';
import { MILESTONES, SKILLS } from '../data/progress';
import { MATERIALS } from '../data/materials';
import type { Contract, DayMood, GameState } from '../state/gameState';
import { canInstall, levelInfo, skillLevel, skillPoints } from '../systems/progress';
import { canAccept } from '../systems/contracts';
import { collectionCount } from '../systems/finds';
import { ICONS, SKILL_ICONS, hex } from './kit';

/** HTML of the progression views (robot window, contracts tab, day's event). Plain strings, no logic. */

export function rankName(level: number): string {
  const r = fr.robot.ranks;
  return r[Math.min(r.length - 1, Math.floor((level - 1) / 4))];
}

export function levelBar(state: GameState): string {
  const l = levelInfo(state.player.xp);
  return `<div class="level"><b>${l.level}</b><div class="lv-main"><div class="lv-row"><span>${rankName(l.level)}</span><span>${fr.robot.xp(l.into, l.need)}</span></div>
    <div class="lv-bar"><span style="width:${((l.into / l.need) * 100).toFixed(1)}%"></span></div></div></div>`;
}

export function modulesHtml(state: GameState): string {
  const points = skillPoints(state), level = levelInfo(state.player.xp).level;
  const cards = SKILLS.map((d) => {
    const lv = skillLevel(state, d.id), max = lv >= d.maxLevel, locked = level < d.fromLevel;
    const pips = Array.from({ length: d.maxLevel }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
    const action = max ? `<span class="badge-ok">${fr.robot.maxed}</span>`
      : locked ? `<span class="detail">${fr.robot.needLevel(d.fromLevel)}</span>`
        : `<button class="primary" data-skill="${d.id}" ${canInstall(state, d.id) ? '' : 'disabled'}>${fr.robot.install}</button>`;
    return `<div class="card ${lv > 0 ? 'owned' : ''} ${locked ? 'locked' : ''}">
      <div class="card-top">${SKILL_ICONS[d.id]}<div><div class="card-name">${fr.robot.names[d.id]}</div><div class="pips">${pips}</div></div></div>
      <div class="card-text">${fr.robot.effects[d.id]}</div><div class="card-foot"><span></span>${action}</div></div>`;
  }).join('');
  return `${levelBar(state)}
    <p class="help">${fr.robot.intro}<br><b class="${points > 0 ? 'warn' : ''}">${points > 0 ? fr.robot.points(points) : fr.robot.noPoints}</b></p>
    <div class="cards">${cards}</div>`;
}

export function challengesHtml(state: GameState): string {
  const st = state.player.stats;
  const done = (id: string) => state.player.milestones.includes(id);
  // One line per counter: its next target (or its last one, reached).
  const stats = [...new Set(MILESTONES.map((m) => m.stat))];
  const rows = stats.map((stat) => {
    const all = MILESTONES.filter((m) => m.stat === stat);
    const m = all.find((x) => !done(x.id)) ?? all[all.length - 1];
    const ok = done(m.id), v = Math.min(m.target, st[stat]);
    const pips = all.map((x) => `<i class="${done(x.id) ? 'on' : ''}"></i>`).join('');
    return `<div class="row-card chal ${ok ? 'done' : ''}" style="border-left-color:${ok ? 'var(--good)' : 'var(--accent)'}">
      <div><b>${fr.challenges.stats[stat](m.target)}</b><div class="pips">${pips}</div></div>
      <div><div class="mini"><span style="width:${((v / m.target) * 100).toFixed(1)}%;background:${ok ? 'var(--good)' : 'var(--accent)'}"></span></div>
        <div class="detail">${v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} / ${m.target.toLocaleString('fr-FR')}</div></div>
      <div class="st">${ok ? `✓ ${fr.challenges.done}` : `${m.xp} XP${m.eur ? ` · ${fr.eur0(m.eur)}` : ''}`}</div></div>`;
  }).join('');
  return `<p class="help">${fr.challenges.intro}</p><div class="rows">${rows}</div>`;
}

/** `picture`: image of a find (data URL), or null while there is none. */
export function collectionHtml(state: GameState, picture: (id: string) => string | null): string {
  const n = collectionCount(state);
  const cells = FINDS.map((f) => {
    const c = state.finds.owned[f.id] ?? 0, color = hex(RARITIES[f.rarity].color), img = picture(f.id);
    return `<div class="find ${c ? '' : 'unknown'}" style="border-top-color:${color}">
      <div class="pic">${img ? `<img src="${img}" alt="">` : ICONS.star}</div>
      <b>${c ? fr.items[f.id as keyof typeof fr.items] : '???'}</b>
      <span class="rar" style="color:${color}">${fr.finds.rarity[f.rarity]}</span>
      ${c > 1 ? `<span class="qty">${fr.finds.copies(c)}</span>` : ''}</div>`;
  }).join('');
  return `<p class="help">${fr.finds.intro(n, FINDS.length, Math.round(n * FIND_RULES.feePerFind * 100))}</p><div class="finds">${cells}</div>`;
}

export function contractText(c: Contract): string {
  const w = fr.contracts.what;
  return c.kind === 'deliver' ? w.deliver(c.target, fr.contracts.of[c.material!], c.minPurity ?? 0)
    : c.kind === 'clean' ? w.clean(c.target) : w.handSort(c.target);
}

function contractRow(state: GameState, c: Contract, action: string): string {
  const color = c.material ? hex(MATERIALS[c.material].color) : 'var(--accent)';
  const active = c.deadlineDay !== null;
  const when = active ? fr.contracts.left(c.deadlineDay! - state.day) : fr.contracts.days(c.days);
  const bar = active ? `<div class="mini"><span style="width:${Math.min(100, (c.done / c.target) * 100).toFixed(1)}%;background:${color}"></span></div>
    <div class="detail">${fr.contracts.progress(c.done, c.target, c.kind === 'deliver' ? ' kg' : '')}</div>` : '';
  return `<div class="row-card contract" style="border-left-color:${color}">
    <div><b>${contractText(c)}</b><div class="detail">${fr.contracts.clients[c.client]} · ${when}</div></div>
    <div>${bar}</div><div class="get">${fr.contracts.reward(fr.eur0(c.rewardEur), c.rewardXp)}</div><div class="end">${action}</div></div>`;
}

export function contractsHtml(state: GameState): string {
  const b = state.contracts, ok = canAccept(state);
  const active = b.active.map((c) => contractRow(state, c, '')).join('');
  const offers = b.offers.map((c) => contractRow(state, c,
    `<button class="primary" data-contract="${c.id}" ${ok ? '' : 'disabled'}>${ok ? fr.contracts.accept : fr.contracts.full}</button>`)).join('');
  return `<p class="help">${fr.contracts.intro(CONTRACTS.maxActive)}</p>
    <div class="section-title">${ICONS.paper}${fr.contracts.active}</div><div class="rows">${active || `<p class="help">${fr.contracts.noneActive}</p>`}</div>
    <div class="section-title">${ICONS.star}${fr.contracts.offers}</div><div class="rows">${offers || (state.day < CONTRACTS.fromDay ? `<p class="help">${fr.contracts.noOffers}</p>` : '')}</div>`;
}

/** Today's event and the running contracts, as short lines under the day's goal (HUD). */
export function todayLines(state: GameState): string {
  const e = state.today.event;
  const event = e ? `<div class="today-ev"><b>${fr.events.names[e]}</b> ${fr.events.effects[e]}</div>` : '';
  const lines = state.contracts.active.map((c) => `<div class="obj"><span class="mark"></span><span class="label">${contractText(c)}</span>
    <span class="state">${Math.floor(c.done)}/${c.target}</span><span class="bar"><span style="width:${Math.min(100, (c.done / c.target) * 100).toFixed(0)}%"></span></span></div>`).join('');
  return event || lines ? `<div class="today">${event}${lines}</div>` : '';
}

export function moodHtml(mood: DayMood, title: string): string {
  const icon = mood.weather === 'rain' ? ICONS.rain : mood.weather === 'clear' ? ICONS.sun : ICONS.cloud;
  const e = mood.event;
  return `<div class="mood ${e ? 'on' : ''}"><div class="wx">${icon}<small>${fr.events.weather[mood.weather]}</small></div>
    <div><small>${title}</small><b>${e ? fr.events.names[e] : fr.events.nothing}</b>${e ? `<div class="detail">${fr.events.effects[e]}</div>` : ''}</div></div>`;
}
