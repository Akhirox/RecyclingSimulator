import {
  DECOR, DECOR_FAMILIES, DECOR_ITEMS, DECOR_KINDS, LANDMARKS, LANDMARK_IDS, SITE_NAME, THEMES, THEME_GROUPS,
  type DecorFamily, type DecorKind, type LandmarkId, type ThemeGroup, type Unlock,
} from '../data/decor';
import type { GameState } from '../state/gameState';
import { charm, charmRank, charmReputation, decorPlacedCount, decorResale, decorStock, missing, ownsTheme, themeOf } from '../systems/decor';
import { fr } from '../i18n/fr';
import { ICONS, esc, hex, meter } from './kit';

/** The shop's decoration tab (GDD § 8.9). */

export interface DecorHandlers {
  buy(kind: DecorKind): void;
  sell(kind: DecorKind): void;
  /** Closes the shop with this one in hand (during the day only). */
  place(kind: DecorKind): void;
  theme(group: ThemeGroup, option: string): void;
  landmark(id: LandmarkId): void;
  name(name: string): void;
  picture(id: DecorKind | LandmarkId): string;
}

type Section = DecorFamily | 'themes' | 'works';
let section: Section = 'garden';

const lockText = (state: GameState, u?: Unlock) => {
  const m = missing(state, u);
  return m && fr.decor.lock[m.what](m.need);
};
const none = (hide: boolean) => (hide ? 'none' : '');

function itemCard(state: GameState, kind: DecorKind): string {
  const t = fr.decor, d = DECOR_ITEMS[kind], stock = decorStock(state, kind), placed = decorPlacedCount(state, kind), day = state.phase === 'work';
  const lock = lockText(state, d.unlock), ok = !lock && state.money >= d.price;
  return `<div class="card decor ${stock + placed > 0 ? 'owned' : ''}">
    <div class="decor-pic ${lock ? 'dim' : ''}"><i data-pic="${kind}"></i>
      <div class="stamp"><span class="badge-n ${none(!placed)}">${t.placed(placed)}</span><span class="badge-ok ${none(!stock)}">${t.stock(stock)}</span></div></div>
    <div class="card-name">${t.names[kind]}</div>
    <div class="card-text">${t.texts[kind]}</div>
    <div class="card-foot"><div class="cost">${fr.eur0(d.price)}<small>${t.points(d.charm)}</small></div>
      <div class="acts">${lock ? `<span class="lock">${lock}</span>` : `
        <button data-dsell="${kind}" class="${none(!stock)}">${t.sell(fr.eur0(decorResale(kind)))}</button>
        <button data-dplace="${kind}" class="${none(!stock || !day)}">${t.place}</button>
        <button class="primary" data-dbuy="${kind}" ${ok ? '' : 'disabled'}>${ok ? fr.shop.buyShort : fr.shop.noCash}</button>`}</div></div></div>`;
}

function workCard(state: GameState, id: LandmarkId): string {
  const t = fr.decor, d = LANDMARKS[id], own = state.decor.landmarks.includes(id), lock = own ? null : lockText(state, d.unlock), ok = !lock && state.money >= d.price;
  return `<div class="card decor ${own ? 'owned' : ''}">
    <div class="decor-pic ${lock ? 'dim' : ''}"><i data-pic="${id}"></i></div>
    <div class="card-name">${t.names[id]}</div>
    <div class="card-text">${t.texts[id]}</div>
    <div class="card-foot"><div class="cost">${fr.eur0(d.price)}<small>${t.points(d.charm)}</small></div>
      <div class="acts">${own ? `<span class="badge-ok">${t.built}</span>` : lock ? `<span class="lock">${lock}</span>`
    : `<button class="primary" data-dwork="${id}" ${ok ? '' : 'disabled'}>${ok ? fr.shop.buyShort : fr.shop.noCash}</button>`}</div></div></div>`;
}

function themes(state: GameState): string {
  const t = fr.decor, signOk = state.decor.ownSign || state.money >= SITE_NAME.price;
  const sign = `<div class="card theme"><div class="card-name">${t.signTitle}</div><div class="card-text">${t.signText}</div>
    <div class="sign-row"><input class="sign-name" maxlength="${SITE_NAME.max}" placeholder="${esc(t.signPlaceholder)}" value="${esc(state.decor.name)}" ${signOk ? '' : 'disabled'}>
      <button class="primary" data-act="sign" ${signOk ? '' : 'disabled'}>${state.decor.ownSign ? t.signChange : `${t.signButton} · ${fr.eur0(SITE_NAME.price)}`}</button></div></div>`;
  return sign + THEME_GROUPS.map((g) => {
    const now = themeOf(state, g).id;
    return `<div class="card theme"><div class="card-name">${t.groups[g]}</div><div class="paint-row">${THEMES[g].map((o) => {
      const own = ownsTheme(state, g, o.id), lock = own ? null : lockText(state, o.unlock), on = o.id === now;
      const note = on ? t.active : own ? t.use_ : lock ?? fr.eur0(o.price);
      return `<button class="paint-chip ${on ? 'on' : ''}" data-theme="${g}:${o.id}" ${!own && (lock || state.money < o.price) ? 'disabled' : ''}>
        <span class="paint-colors">${o.colors.map((c) => `<i style="background:${hex(c)}"></i>`).join('')}</span><b>${t.options[`${g}:${o.id}`]}</b><small>${note}</small></button>`;
    }).join('')}</div></div>`;
  }).join('');
}

export function decorHtml(state: GameState): string {
  const t = fr.decor, c = charm(state), { rank, next } = charmRank(c), from = DECOR.ranks[rank];
  const sections: [Section, string][] = [...DECOR_FAMILIES.map((f): [Section, string] => [f, t.families[f]]), ['themes', t.themesTitle], ['works', t.landmarksTitle]];
  const head = `<div class="charm-bar"><div class="charm-rank">${ICONS.star}<div><b>${t.ranks[rank]}</b><small>${t.charm} ${Math.round(c)}</small></div></div>
    <div class="charm-next">${meter(next === null ? 1 : (c - from) / (next - from), 'var(--accent)')}
      <small>${next === null ? t.top : t.nextRank(t.ranks[rank + 1], Math.ceil(next - c))} · ${t.reputation(Math.round(charmReputation(state)))}</small></div></div>`;
  const body = section === 'themes' ? `<p class="help">${t.themesIntro}</p><div class="theme-list">${themes(state)}</div>`
    : section === 'works' ? `<p class="help">${t.landmarksIntro}</p><div class="cards">${LANDMARK_IDS.map((l) => workCard(state, l)).join('')}</div>`
      : `<p class="help">${t.intro}<br><b>${t.howTo}</b></p><div class="cards">${DECOR_KINDS.filter((k) => DECOR_ITEMS[k].family === section).map((k) => itemCard(state, k)).join('')}</div>`;
  return `${head}<div class="opts decor-tabs">${sections.map(([id, label]) => `<button class="opt ${id === section ? 'on' : ''}" data-dsec="${id}">${label}</button>`).join('')}</div>${body}`;
}

const pictures = new Map<string, HTMLImageElement>();
/** Puts the pictures in: the known ones at once, the others drawn one by one so that the window opens without a hitch. */
function hang(root: HTMLElement, picture: DecorHandlers['picture']): void {
  const todo = [...root.querySelectorAll<HTMLElement>('[data-pic]')];
  const put = (o: HTMLElement) => {
    const id = o.dataset.pic!;
    let img = pictures.get(id);
    if (!img) {
      img = new Image();
      img.src = picture(id as DecorKind);
      pictures.set(id, img);
    }
    o.replaceWith(img);
  };
  const late = todo.filter((o) => { if (!pictures.has(o.dataset.pic!)) return true; put(o); return false; });
  const next = () => {
    const o = late.shift();
    if (!o?.isConnected) return;
    put(o);
    setTimeout(next, 0);
  };
  setTimeout(next, 0);
}

export function bindDecor(root: HTMLElement, h: DecorHandlers, redraw: () => void): void {
  const on = (sel: string, fn: (b: HTMLElement) => void) => root.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener('click', () => fn(b)));
  on('[data-dsec]', (b) => {
    section = b.dataset.dsec as Section;
    redraw();
    const body = root.querySelector('.win-body');
    if (body) body.scrollTop = 0;
  });
  on('[data-dbuy]', (b) => h.buy(b.dataset.dbuy as DecorKind));
  on('[data-dsell]', (b) => h.sell(b.dataset.dsell as DecorKind));
  on('[data-dplace]', (b) => h.place(b.dataset.dplace as DecorKind));
  on('[data-dwork]', (b) => h.landmark(b.dataset.dwork as LandmarkId));
  on('[data-theme]', (b) => { const [g, o] = b.dataset.theme!.split(':'); h.theme(g as ThemeGroup, o); });
  const field = root.querySelector<HTMLInputElement>('.sign-name');
  if (field) {
    const send = () => { const v = field.value; field.blur(); h.name(v); };
    // Typing must not trigger the game's keys.
    field.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') send();
      else if (e.key === 'Escape') field.blur();
    });
    field.addEventListener('keyup', (e) => e.stopPropagation());
    on('[data-act=sign]', send);
  }
  hang(root, h.picture);
}
