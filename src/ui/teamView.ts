import { fr } from '../i18n/fr';
import { MATERIALS, MATERIAL_IDS } from '../data/materials';
import { ROBOT_FILTERS, type RobotFilter } from '../data/robots';
import { ROBOT_UPGRADES, TEAM, TEAM_MODES, type RobotPost, type RobotUpgradeId, type TeamMode, type TeamPriority } from '../data/team';
import type { GameState } from '../state/gameState';
import {
  cleanName, freeSlots, levelOf, nextLevel, postsFor, profileOf, robotDocks, robotStats, robotUpkeep, tierOf, todayOf, upgradePrice,
} from '../systems/team';
import { ICONS, MACHINE_ICONS, esc, hex } from './kit';

/** What the robot is doing right now, and why it does nothing. Null when the center is closed. */
export interface RobotLive { status: string; limit: string | null; busy: number }

export interface TeamHandlers {
  live(machineId: string): RobotLive | null;
  order(machineId: string, o: { name?: string; filter?: RobotFilter; post?: RobotPost }): void;
  upgrade(machineId: string, id: RobotUpgradeId): void;
  team(o: { mode?: TeamMode; priority?: TeamPriority }): void;
}

const pick = (attr: string, value: string, label: string, on: boolean, extra = '') =>
  `<button ${attr}="${value}" class="opt ${on ? 'on' : ''}" ${extra}>${label}</button>`;

/** The crew (GDD § 8.8): orders for everyone, then a card per robot. Shown at the office and in the shop. */
export function teamHtml(state: GameState, live: (id: string) => RobotLive | null): string {
  const t = fr.team, docks = robotDocks(state), stock = state.team.pool.length;
  if (docks.length === 0) return `<p class="help">${stock > 0 ? t.allStored(stock) : t.none}</p>`;
  const today = docks.map((m) => todayOf(state, profileOf(state, m)));
  const upkeep = docks.reduce((a, m) => a + robotUpkeep(state, m), 0);
  const tile = (k: string, v: string) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div></div>`;
  const mats: TeamPriority[] = ['none', ...MATERIAL_IDS];
  const head = `<div class="stat-tiles">
      ${tile(t.crew, stock > 0 ? t.crewStock(docks.length, stock) : String(docks.length))}
      ${tile(t.sortedToday, String(today.reduce((a, d) => a + d.items, 0)))}
      ${tile(t.kgToday, fr.kg(today.reduce((a, d) => a + d.kg, 0)))}
      ${tile(t.upkeep, `${fr.eur0(upkeep)}`)}
    </div>
    <div class="row-card team-orders">
      <div><b>${t.mode}</b><div class="opts">${TEAM_MODES.map((m) => pick('data-mode', m, t.modes[m], state.team.mode === m)).join('')}</div>
        <div class="detail">${t.modeText[state.team.mode]}</div></div>
      <div><b>${t.priority}</b><div class="opts">${mats.map((m) => pick('data-priority', m,
        m === 'none' ? t.noPriority : `<span class="swatch" style="background:${hex(MATERIALS[m].color)}"></span>${fr.materials[m]}`, state.team.priority === m)).join('')}</div>
        <div class="detail">${t.priorityText}</div></div>
    </div>`;
  const cards = docks.map((m) => {
    const p = profileOf(state, m), lv = levelOf(p), next = nextLevel(p), slots = freeSlots(p), st = robotStats(state, m), d = todayOf(state, p);
    const l = live(m.id);
    const ups = ROBOT_UPGRADES.map((u) => {
      const tier = tierOf(p, u.id), price = upgradePrice(p, u.id);
      const dots = u.prices.map((_, i) => `<i class="${i < tier ? 'on' : ''}"></i>`).join('');
      const can = price !== null && slots > 0 && state.money >= price;
      const label = price === null ? t.maxed : fr.eur0(price);
      return `<button class="up ${can ? 'can' : ''}" data-up="${u.id}" data-bot="${m.id}" ${can ? '' : 'disabled'}>
        <span class="nm">${t.upgrades[u.id]}<span class="dots">${dots}</span></span><span class="pr">${label}</span><span class="tx">${t.upgradeText[u.id]}</span></button>`;
    }).join('');
    return `<div class="card robot-card ${slots > 0 ? 'owned' : ''}">
      <div class="card-top">${MACHINE_ICONS.robot}<div class="grow"><input class="bot-name" data-name="${m.id}" maxlength="${TEAM.nameMaxLength}" aria-label="${t.rename}">
        <div class="card-lvl">${fr.robots.name(p.num)} · ${t.level(lv)}</div></div></div>
      <div class="xp"><div class="mini"><span style="width:${Math.round((next ? next.ratio : 1) * 100)}%;background:var(--good)"></span></div><span class="detail">${next ? t.toNext(next.left) : t.top}</span></div>
      ${l ? `<div class="bot-status"><b class="${l.limit ? 'warn' : 'pos'}">${esc(l.status)}</b>${l.limit ? ` — ${esc(l.limit)}` : ''}<span class="detail">${t.busy(l.busy)}</span></div>` : ''}
      <div class="detail">${t.stats(d.items, fr.kg(d.kg), p.items, fr.kg(p.kg))}<br>
        ${t.abilities(st.speed.toLocaleString('fr-FR', { maximumFractionDigits: 1 }), st.maxMassKg, st.workRadius, fr.eur0(robotUpkeep(state, m)))}</div>
      <div class="opts"><span class="lbl">${t.takes}</span>${ROBOT_FILTERS.map((f) => pick('data-filter', f, fr.robots.filters[f], (m.filter ?? 'all') === f, `data-bot="${m.id}"`)).join('')}</div>
      <div class="opts"><span class="lbl">${t.post}</span>${postsFor(state, m).map((f) => pick('data-post', f, t.posts[f], p.post === f, `data-bot="${m.id}"`)).join('')}</div>
      <div class="ups-head">${slots > 0 ? `<span class="badge-ok">${t.slots(slots)}</span>` : `<span class="detail">${next ? t.slotNext : ''}</span>`}</div>
      <div class="ups">${ups}</div>
      </div>`;
  }).join('');
  return `${head}<div class="section-title">${ICONS.robot}${t.title}</div><div class="cards">${cards}</div><p class="help">${t.help}</p>`;
}

/** Plugs the crew panel's buttons and name fields. */
export function bindTeam(root: HTMLElement, state: GameState, h: TeamHandlers): void {
  const on = (sel: string, fn: (b: HTMLElement) => void) =>
    root.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener('click', () => fn(b)));
  on('[data-mode]', (b) => h.team({ mode: b.dataset.mode as TeamMode }));
  on('[data-priority]', (b) => h.team({ priority: b.dataset.priority as TeamPriority }));
  on('[data-filter]', (b) => h.order(b.dataset.bot!, { filter: b.dataset.filter as RobotFilter }));
  on('[data-post]', (b) => h.order(b.dataset.bot!, { post: b.dataset.post as RobotPost }));
  on('[data-up]', (b) => h.upgrade(b.dataset.bot!, b.dataset.up as RobotUpgradeId));
  root.querySelectorAll<HTMLInputElement>('.bot-name').forEach((f) => {
    const m = robotDocks(state).find((x) => x.id === f.dataset.name)!;
    const name = () => profileOf(state, m).name;
    f.value = name();
    // Typing must not trigger the game's keys (M, Tab...). Échap gives the old name back.
    f.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') f.blur();
      else if (e.key === 'Escape') {
        f.value = name();
        f.blur();
      }
    });
    f.addEventListener('keyup', (e) => e.stopPropagation());
    f.addEventListener('change', () => {
      const v = cleanName(f.value);
      if (v && v !== name()) h.order(m.id, { name: v });
      f.value = name();
    });
  });
}
