import {
  DECOR, DECOR_ITEMS, DECOR_KINDS, LANDMARKS, SCENERY_SOLIDS, SITE_NAME, THEMES, THEME_GROUPS,
  SHOW_YARD, type DecorKind, type LandmarkId, type ThemeGroup, type ThemeOption, type Unlock,
} from '../data/decor';
import type { DecorPlaced, GameState } from '../state/gameState';
// Circular with layout.ts and docks.ts, but only used inside functions.
import { binFootprint, overlaps, type Rect } from './layout';
import { machineFootprints } from './machines';
import { noBuildAreas } from './docks';
import { levelInfo } from './progress';

/** Decorations (GDD § 8.9): buying, placing, themes, landmarks, charm. Pure. */

export interface Pose { x: number; z: number; rot: number }

const wrap = (rot: number) => ((Math.round(rot) % DECOR.rotSteps) + DECOR.rotSteps) % DECOR.rotSteps;
export const decorAngle = (rot: number) => (rot * 2 * Math.PI) / DECOR.rotSteps;
export const snapDecor = (v: number) => Math.round(v / DECOR.gridStep) * DECOR.gridStep;

/** Half sizes of the footprint, and its axes in the world. */
function frame(kind: DecorKind, p: Pose) {
  const a = decorAngle(p.rot), c = Math.cos(a), s = Math.sin(a), def = DECOR_ITEMS[kind];
  return { c, s, hw: def.w / 2, hd: def.d / 2, x: p.x, z: p.z };
}
/** Bounding rectangle of a decoration on the ground. */
export function decorRect(kind: DecorKind, p: Pose): Rect {
  const f = frame(kind, p);
  const ex = Math.abs(f.c) * f.hw + Math.abs(f.s) * f.hd, ez = Math.abs(f.s) * f.hw + Math.abs(f.c) * f.hd;
  return { x0: p.x - ex, z0: p.z - ez, x1: p.x + ex, z1: p.z + ez };
}
/** Whether a (turned) decoration covers part of a rectangle grown by `m`. */
export function decorHits(kind: DecorKind, p: Pose, r: Rect, m = 0): boolean {
  const g = { x0: r.x0 - m, z0: r.z0 - m, x1: r.x1 + m, z1: r.z1 + m };
  if (!overlaps(decorRect(kind, p), g)) return false;
  const f = frame(kind, p), cx = (g.x0 + g.x1) / 2 - p.x, cz = (g.z0 + g.z1) / 2 - p.z, hx = (g.x1 - g.x0) / 2, hz = (g.z1 - g.z0) / 2;
  // Separating axes of the decoration: local X is (c, −s), local Z is (s, c).
  const e = 1e-3;
  return Math.abs(cx * f.c - cz * f.s) < f.hw + Math.abs(f.c) * hx + Math.abs(f.s) * hz - e
    && Math.abs(cx * f.s + cz * f.c) < f.hd + Math.abs(f.s) * hx + Math.abs(f.c) * hz - e;
}
/** Whether two decorations overlap. */
function decorMeet(ka: DecorKind, a: Pose, kb: DecorKind, b: Pose): boolean {
  const A = frame(ka, a), B = frame(kb, b), dx = b.x - a.x, dz = b.z - a.z;
  for (const [ax, az] of [[A.c, -A.s], [A.s, A.c], [B.c, -B.s], [B.s, B.c]]) {
    const ext = (f: typeof A) => f.hw * Math.abs(f.c * ax - f.s * az) + f.hd * Math.abs(f.s * ax + f.c * az);
    if (Math.abs(dx * ax + dz * az) >= ext(A) + ext(B) - 1e-3) return false;
  }
  return true;
}

const same = (a: Rect, b: Rect) => a.x0 === b.x0 && a.z0 === b.z0 && a.x1 === b.x1 && a.z1 === b.z1;

/** Where no decoration can stand today, whatever the player placed. */
export function decorNoGo(state: GameState): Rect[] {
  return [
    ...noBuildAreas(state).filter((r) => !DECOR.open.some((o) => same(o, r))),
    ...DECOR.closed, ...SCENERY_SOLIDS,
    ...state.decor.landmarks.flatMap((l) => LANDMARKS[l].area ?? []),
  ];
}

/** Whether a decoration (`id`: itself, when moved) can stand there. */
export function canPlaceDecor(state: GameState, id: string | null, kind: DecorKind, p: Pose): boolean {
  const r = decorRect(kind, p), B = DECOR.bound;
  if (r.x0 < -B || r.x1 > B || r.z0 < -B || r.z1 > B) return false;
  if (!id && state.decor.placed.length >= DECOR.maxPlaced) return false;
  if (decorNoGo(state).some((a) => decorHits(kind, p, a))) return false;
  if (state.bins.some((b) => decorHits(kind, p, binFootprint(b.x, b.z, b.rot)))) return false;
  if (machineFootprints(state, undefined, true).some((m) => decorHits(kind, p, m))) return false;
  return state.decor.placed.every((o) => o.id === id || !decorMeet(kind, p, o.kind, o));
}

/** Whether a decoration stands in one of these rectangles (bins and machines go elsewhere). */
export function decorInWay(state: GameState, rects: Rect[]): boolean {
  return state.decor.placed.some((d) => rects.some((r) => decorHits(d.kind, d, r)));
}
/** Puts the decorations standing in an area back in stock. Returns how many. */
export function clearDecor(state: GameState, rects: Rect[]): number {
  const inside = state.decor.placed.filter((d) => rects.some((r) => decorHits(d.kind, d, r)));
  for (const d of inside) storeDecor(state, d.id);
  return inside.length;
}
/** Footprints robots drive around. */
export function decorObstacles(state: GameState): Rect[] {
  return state.decor.placed.map((d) => decorRect(d.kind, d));
}

// ---- Unlocking and buying -----------------------------------------------------------------------------------------

/** The first condition still missing, or null when it can be bought. */
export function missing(state: GameState, u: Unlock | undefined): { what: keyof Unlock; need: number } | null {
  if (!u) return null;
  const have: Record<keyof Unlock, number> = {
    level: levelInfo(state.player.xp).level, reputation: state.reputation, day: state.day,
    finds: Object.values(state.finds.owned).filter((n) => (n ?? 0) > 0).length,
    sortedT: state.player.stats.sortedKg / 1000, cleanDays: state.player.stats.cleanDays,
  };
  for (const k of Object.keys(u) as (keyof Unlock)[]) if (have[k] < u[k]!) return { what: k, need: u[k]! };
  return null;
}

export const decorStock = (state: GameState, kind: DecorKind) => state.decor.stock[kind] ?? 0;
export const decorPlacedCount = (state: GameState, kind: DecorKind) => state.decor.placed.filter((d) => d.kind === kind).length;
export const decorResale = (kind: DecorKind) => Math.round(DECOR_ITEMS[kind].price * DECOR.resale);
const addStock = (state: GameState, kind: DecorKind, n: number) => { state.decor.stock[kind] = decorStock(state, kind) + n; };

function pay(state: GameState, price: number, unlock?: Unlock): boolean {
  if (state.money < price || missing(state, unlock)) return false;
  state.money -= price;
  return true;
}
export function buyDecor(state: GameState, kind: DecorKind): boolean {
  if (!pay(state, DECOR_ITEMS[kind].price, DECOR_ITEMS[kind].unlock)) return false;
  addStock(state, kind, 1);
  return true;
}
/** Sells one from the stock. Returns the refund, 0 if there is none. */
export function sellDecor(state: GameState, kind: DecorKind): number {
  if (decorStock(state, kind) <= 0) return 0;
  addStock(state, kind, -1);
  state.money += decorResale(kind);
  return decorResale(kind);
}
/** Next kind in stock after `after`, in shop order. */
export function nextInStock(state: GameState, after: DecorKind | null): DecorKind | null {
  const list = DECOR_KINDS.filter((k) => decorStock(state, k) > 0);
  if (list.length === 0) return null;
  const from = after ? DECOR_KINDS.indexOf(after) : -1;
  return list.find((k) => DECOR_KINDS.indexOf(k) > from) ?? list[0];
}

export function placeDecor(state: GameState, kind: DecorKind, p: Pose): DecorPlaced | null {
  const at = { x: p.x, z: p.z, rot: wrap(p.rot) };
  if (decorStock(state, kind) <= 0 || !canPlaceDecor(state, null, kind, at)) return null;
  addStock(state, kind, -1);
  const d: DecorPlaced = { id: `d${++state.decor.seq}`, kind, ...at, on: true };
  state.decor.placed.push(d);
  return d;
}
export function moveDecor(state: GameState, id: string, p: Pose): boolean {
  const d = state.decor.placed.find((o) => o.id === id), at = { x: p.x, z: p.z, rot: wrap(p.rot) };
  if (!d || !canPlaceDecor(state, id, d.kind, at)) return false;
  Object.assign(d, at);
  return true;
}
export function storeDecor(state: GameState, id: string): DecorKind | null {
  const i = state.decor.placed.findIndex((o) => o.id === id);
  if (i < 0) return null;
  const [d] = state.decor.placed.splice(i, 1);
  addStock(state, d.kind, 1);
  return d.kind;
}
/** Switches one on or off. Returns its new setting, null if it has no switch. */
export function toggleDecor(state: GameState, id: string): boolean | null {
  const d = state.decor.placed.find((o) => o.id === id);
  if (!d || DECOR_ITEMS[d.kind].use !== 'toggle') return null;
  return (d.on = !d.on);
}

// ---- Themes, name, landmarks --------------------------------------------------------------------------------------

/** The option in use of a group. */
export function themeOf(state: GameState, group: ThemeGroup): ThemeOption {
  return THEMES[group].find((o) => o.id === state.decor.theme[group]) ?? THEMES[group][0];
}
export function ownsTheme(state: GameState, group: ThemeGroup, id: string): boolean {
  return id === THEMES[group][0].id || state.decor.themes.includes(`${group}:${id}`);
}
/** Uses an option, buying it first if needed. False: too expensive or locked. */
export function applyTheme(state: GameState, group: ThemeGroup, id: string): boolean {
  const o = THEMES[group].find((x) => x.id === id);
  if (!o) return false;
  if (!ownsTheme(state, group, id)) {
    if (!pay(state, o.price, o.unlock)) return false;
    state.decor.themes.push(`${group}:${id}`);
  }
  state.decor.theme[group] = id;
  return true;
}

export function cleanSiteName(name: string): string {
  return name.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, SITE_NAME.max).trim();
}
/** Names the centre (the sign is paid once). An empty name brings the original back. */
export function nameSite(state: GameState, name: string): boolean {
  if (!state.decor.ownSign) {
    if (!pay(state, SITE_NAME.price)) return false;
    state.decor.ownSign = true;
  }
  state.decor.name = cleanSiteName(name);
  return true;
}

export function buyLandmark(state: GameState, id: LandmarkId): boolean {
  if (state.decor.landmarks.includes(id) || !pay(state, LANDMARKS[id].price, LANDMARKS[id].unlock)) return false;
  state.decor.landmarks.push(id);
  const area = LANDMARKS[id].area;
  if (area) clearDecor(state, [area]);
  return true;
}

// ---- Charm --------------------------------------------------------------------------------------------------------

/** Charm of `n` copies of one kind: each one brings less than the one before. */
export function kindCharm(kind: DecorKind, n: number): number {
  return (DECOR_ITEMS[kind].charm * (1 - DECOR.repeat ** n)) / (1 - DECOR.repeat);
}
export function charm(state: GameState): number {
  const d = state.decor, n = new Map<DecorKind, number>();
  for (const p of d.placed) n.set(p.kind, (n.get(p.kind) ?? 0) + 1);
  let sum = 0;
  for (const [k, c] of n) sum += kindCharm(k, c);
  for (const l of d.landmarks) sum += LANDMARKS[l].charm;
  for (const g of THEME_GROUPS) if (themeOf(state, g).price > 0) sum += DECOR.themeCharm;
  if (d.name) sum += DECOR.nameCharm;
  return sum;
}
/** Rank reached (index), and the charm of the next one (null at the top). */
export function charmRank(value: number): { rank: number; next: number | null } {
  let rank = 0;
  while (rank + 1 < DECOR.ranks.length && value >= DECOR.ranks[rank + 1]) rank++;
  return { rank, next: DECOR.ranks[rank + 1] ?? null };
}
/** How much higher the reputation settles thanks to the charm. */
export function charmReputation(state: GameState): number {
  const c = charm(state);
  return (DECOR.reputationMax * c) / (c + DECOR.reputationHalf);
}
/** What a served visitor (their number) remarks on: a decoration, or null when they keep quiet. */
export function visitorRemark(state: GameState, visitor: number): DecorKind | LandmarkId | null {
  if (visitor % DECOR.commentEvery !== 0 || charmRank(charm(state)).rank < 1) return null;
  const all = [...new Set<DecorKind | LandmarkId>([...state.decor.placed.map((p) => p.kind), ...state.decor.landmarks])];
  return all.length ? all[Math.floor(visitor / DECOR.commentEvery) % all.length] : null;
}

/** Tests: everything unlocked is not needed — one of each, all the themes and works, for free. */
export function giveAllDecor(state: GameState): void {
  for (const k of DECOR_KINDS) if (decorStock(state, k) + decorPlacedCount(state, k) === 0) addStock(state, k, 1);
  for (const g of THEME_GROUPS) for (const o of THEMES[g].slice(1)) if (!ownsTheme(state, g, o.id)) state.decor.themes.push(`${g}:${o.id}`);
  for (const l of Object.keys(LANDMARKS) as LandmarkId[]) {
    if (state.decor.landmarks.includes(l)) continue;
    state.decor.landmarks.push(l);
    const area = LANDMARKS[l].area;
    if (area) clearDecor(state, [area]);
  }
  state.decor.ownSign = true;
}

/** Tests: the whole yard decorated, themes and works included. */
export function buildDecorYard(state: GameState): void {
  giveAllDecor(state);
  for (const [kind, x, z, rot] of SHOW_YARD) {
    if (decorStock(state, kind) <= 0) addStock(state, kind, 1);
    placeDecor(state, kind, { x, z, rot });
  }
}
