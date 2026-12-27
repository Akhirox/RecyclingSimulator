import { fr } from '../i18n/fr';
import { ITEMS, type ItemId } from '../data/items';
import { MATERIALS, MATERIAL_IDS, type MaterialId } from '../data/materials';
import { ROBOT, jobTakes, type RobotFocus, type RobotJob } from '../data/robots';
import { ROBOT_UPGRADES, TEAM, TEAM_MODES, type RobotUpgradeId, type TeamMode, type TeamPriority } from '../data/team';
import type { GameState, RobotProfile } from '../state/gameState';
import {
  canBuyRobot, cleanName, crewFull, crewUpkeep, freeSlots, jobsFor, levelOf, nextLevel, robotById, robotResale, robotStats, robotUpkeep,
  tierOf, todayOf, toggleFocus, upgradePrice,
} from '../systems/team';
import { ICONS, brief, esc, hex, info, tip } from './kit';

/** What the robot is doing right now, and why it does nothing. Null when the center is closed. */
export interface RobotLive { status: string; limit: string | null; busy: number }

export interface TeamHandlers {
  live(robotId: string): RobotLive | null;
  buy(): void;
  sell(robotId: string): void;
  order(robotId: string, o: { name?: string; job?: RobotJob; focus?: RobotFocus }): void;
  orderAll(robotId: string): void;
  upgrade(robotId: string, id: RobotUpgradeId): void;
  team(o: { mode?: TeamMode; priority?: TeamPriority }): void;
}

/** What is unfolded or half-clicked in the panel: it survives the panel's redraws, not the save. */
const openItems = new Set<string>();
let selling: string | null = null;
/** The robot whose details are shown. */
let chosen = '';

const pick = (attr: string, value: string, label: string, on: boolean, extra = '') =>
  `<button ${attr}="${value}" class="opt ${on ? 'on' : ''}" ${extra}>${label}</button>`;
const swatch = (m: MaterialId) => `<span class="swatch" style="background:${hex(MATERIALS[m].color)}"></span>`;

/** Buying a robot (shop, Robots tab). */
export function buyRobotHtml(state: GameState): string {
  const t = fr.robots, n = state.team.robots.length, ok = canBuyRobot(state), full = crewFull(state);
  return `<div class="row-card buy-bot">${ICONS.robot}<div><b>${t.cardName}</b>${info(`${t.cardName}|${t.card}\n${t.intro}`)}<div class="detail">${t.tag} · ${t.owned(n, ROBOT.garage.bays)}</div></div>
    <div class="cost">${fr.eur0(ROBOT.price)}<small>${t.perDay(fr.eur0(ROBOT.dailyCost))}</small></div>
    <button class="primary" data-buyrobot ${ok ? '' : 'disabled'}>${ok ? t.buy : full ? t.garageFull : fr.shop.noCash}</button></div>`;
}

/** What a robot sticks to: materials, then precise items on demand. Nothing chosen: whatever its job allows. */
function focusHtml(p: RobotProfile): string {
  const t = fr.team, f = p.focus, bot = `data-bot="${p.id}"`, open = openItems.has(p.id);
  const mats = MATERIAL_IDS.filter((m) => jobTakes(p.job, m));
  const none = f.mats.length === 0 && f.items.length === 0;
  const items = (Object.keys(ITEMS) as ItemId[]).filter((id) => !ITEMS[id].find && !ITEMS[id].composite && !ITEMS[id].bale && jobTakes(p.job, ITEMS[id].material));
  return `<div class="opts"><span class="lbl">${t.focus}${info(t.focusTip)}</span>${pick('data-focusall', '1', t.focusAll, none, bot)}${
    mats.map((m) => pick('data-focusmat', m, `${swatch(m)}${fr.materials[m]}`, f.mats.includes(m), bot)).join('')
  }<button class="opt ${f.items.length > 0 ? 'on' : ''}" data-focusopen="${p.id}">${t.focusItems(f.items.length)} ${open ? '▴' : '▾'}</button></div>
    ${open ? `<div class="opts items">${mats.flatMap((m) => items.filter((id) => ITEMS[id].material === m)).map((id) =>
    pick('data-focusitem', id, `${swatch(ITEMS[id].material)}${esc(fr.items[id])}`, f.items.includes(id), bot)).join('')}</div>` : ''}`;
}

/** Everything about one robot: orders, facts, upgrades. */
function robotHtml(state: GameState, p: RobotProfile, l: RobotLive | null): string {
  const t = fr.team, next = nextLevel(p), slots = freeSlots(p), st = robotStats(state, p), d = todayOf(state, p);
  const bot = `data-bot="${p.id}"`, sure = selling === p.id, back = fr.eur0(robotResale(p));
  const fact = (k: string, v: string, more = '') => `<div ${more ? tip(more) : ''}><small>${k}</small><b>${v}</b></div>`;
  const ups = ROBOT_UPGRADES.map((u) => {
    const tier = tierOf(p, u.id), price = upgradePrice(p, u.id);
    const dots = u.prices.map((_, i) => `<i class="${i < tier ? 'on' : ''}"></i>`).join('');
    const can = price !== null && slots > 0 && state.money >= price;
    return `<div ${tip(`${t.upgrades[u.id]}|${t.upgradeText[u.id]}`)}><button class="up ${can ? 'can' : ''}" data-up="${u.id}" ${bot} ${can ? '' : 'disabled'}>
      <span class="nm">${t.upgrades[u.id]}</span><span class="dots">${dots}</span><span class="pr">${price === null ? t.maxed : fr.eur0(price)}</span></button></div>`;
  }).join('');
  return `<div class="robot-card" style="--job:${hex(ROBOT.jobColors[p.job])}">
    <div class="bot-head"><input class="bot-name" data-name="${p.id}" maxlength="${TEAM.nameMaxLength}" aria-label="${t.rename}">
      <div class="xp"><b>${t.level(levelOf(p))}</b><div class="mini"><span style="width:${Math.round((next ? next.ratio : 1) * 100)}%;background:var(--good)"></span></div><span class="detail">${next ? t.toNext(next.left) : t.top}</span></div></div>
    <div class="bot-status">${l ? `<b class="${l.limit ? 'warn' : 'pos'}">${esc(l.status)}</b>${l.limit ? ` : ${esc(l.limit)}` : ''}` : ''}</div>
    <div class="opts"><span class="lbl">${t.job}</span>${jobsFor(state, p).map((j) => pick('data-job', j, t.jobs[j], p.job === j, `${bot} ${tip(t.jobText[j])}`)).join('')}</div>
    ${focusHtml(p)}
    <div class="facts">${fact(t.facts.today, `${t.objects(d.items)} · ${fr.kg(d.kg)}`)}${fact(t.facts.total, `${t.objects(p.items)} · ${fr.kg(p.kg)}`)}
      ${l ? fact(t.facts.busy, t.busy(l.busy), t.busyTip) : ''}${fact(t.facts.speed, `${st.speed.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} m/s`)}
      ${fact(t.facts.lift, `${st.maxMassKg} kg`)}${fact(t.facts.upkeep, `${fr.eur0(robotUpkeep(state, p))} / j`)}</div>
    <div class="ups-head"><b>${t.upgradesTitle}</b>${info(t.help)}${slots > 0 ? `<span class="badge-ok">${t.slots(slots)}</span>` : ''}</div>
    <div class="ups">${ups}</div>
    <div class="acts">${state.team.robots.length > 1 ? `<button data-orderall="${p.id}">${t.applyAll}</button>` : ''}
      <button class="${sure ? 'danger' : ''}" data-sellrobot="${p.id}">${sure ? t.sellSure(back) : t.sell(back)}</button></div></div>`;
}

/** The crew (GDD § 8.8): orders for everyone, the list, and the robot picked in it. Shown at the office and in the shop. */
export function teamHtml(state: GameState, live: (id: string) => RobotLive | null): string {
  const t = fr.team, robots = state.team.robots;
  if (robots.length === 0) return brief(t.none);
  const today = robots.map((p) => todayOf(state, p)), items = today.reduce((a, d) => a + d.items, 0);
  const mats: TeamPriority[] = ['none', ...MATERIAL_IDS];
  const head = `<div class="row-card team-orders">
      <div class="opts"><span class="lbl">${t.mode}</span>${TEAM_MODES.map((m) => pick('data-mode', m, t.modes[m], state.team.mode === m, tip(t.modeText[m]))).join('')}</div>
      <div class="opts"><span class="lbl">${t.priority}${info(t.priorityText)}</span>${mats.map((m) => pick('data-priority', m,
        m === 'none' ? t.noPriority : `${swatch(m)}${fr.materials[m]}`, state.team.priority === m)).join('')}</div>
      <div class="team-sum"><span>${t.sortedToday} <b>${t.objects(items)} · ${fr.kg(today.reduce((a, d) => a + d.kg, 0))}</b></span><span>${t.upkeep} <b>${fr.eur0(crewUpkeep(state))}</b></span></div>
    </div>`;
  const now = robots.find((p) => p.id === chosen) ?? robots[0];
  const list = robots.map((p) => {
    const l = live(p.id), slots = freeSlots(p);
    return `<button class="bot-row ${p === now ? 'on' : ''}" data-pickbot="${p.id}" style="--job:${hex(ROBOT.jobColors[p.job])}">
      <span class="nm">${esc(p.name)}</span><span class="lv">${t.level(levelOf(p))}${slots > 0 ? `<i class="badge">${slots}</i>` : ''}</span>
      <small class="${l?.limit ? 'warn' : ''}">${l ? esc(l.status) : '&nbsp;'}</small><small class="jb">${t.jobs[p.job]}</small></button>`;
  }).join('');
  return `${head}<div class="crew"><div class="bot-list">${list}</div>${robotHtml(state, now, live(now.id))}</div>`;
}

/** Plugs the crew panel's buttons and name fields. `redraw`: after something only the panel knows. */
export function bindTeam(root: HTMLElement, state: GameState, h: TeamHandlers, redraw: () => void): void {
  const on = (sel: string, fn: (b: HTMLElement) => void) =>
    root.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener('click', () => fn(b)));
  const focus = (b: HTMLElement, what: { mat?: MaterialId; item?: ItemId }) => {
    const p = robotById(state, b.dataset.bot!);
    if (p) h.order(p.id, { focus: toggleFocus(p.focus, what) });
  };
  on('[data-buyrobot]', () => h.buy());
  on('[data-pickbot]', (b) => {
    chosen = b.dataset.pickbot!;
    redraw();
  });
  on('[data-mode]', (b) => h.team({ mode: b.dataset.mode as TeamMode }));
  on('[data-priority]', (b) => h.team({ priority: b.dataset.priority as TeamPriority }));
  on('[data-job]', (b) => h.order(b.dataset.bot!, { job: b.dataset.job as RobotJob }));
  on('[data-focusall]', (b) => h.order(b.dataset.bot!, { focus: { mats: [], items: [] } }));
  on('[data-focusmat]', (b) => focus(b, { mat: b.dataset.focusmat as MaterialId }));
  on('[data-focusitem]', (b) => focus(b, { item: b.dataset.focusitem as ItemId }));
  on('[data-focusopen]', (b) => {
    const id = b.dataset.focusopen!;
    if (!openItems.delete(id)) openItems.add(id);
    redraw();
  });
  on('[data-orderall]', (b) => h.orderAll(b.dataset.orderall!));
  on('[data-up]', (b) => h.upgrade(b.dataset.bot!, b.dataset.up as RobotUpgradeId));
  on('[data-sellrobot]', (b) => {
    const id = b.dataset.sellrobot!;
    if (selling === id) {
      selling = null;
      return h.sell(id);
    }
    // A second click on the same button sells; it forgets after a while.
    selling = id;
    setTimeout(() => { if (selling === id) selling = null; }, 5000);
    redraw();
  });
  root.querySelectorAll<HTMLInputElement>('.bot-name').forEach((f) => {
    const id = f.dataset.name!;
    const name = () => robotById(state, id)?.name ?? '';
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
      if (v && v !== name()) h.order(id, { name: v });
      f.value = name();
    });
  });
}
