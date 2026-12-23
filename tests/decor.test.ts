import { describe, expect, it } from 'vitest';
import { createInitialState, deserializeState, serializeState, type GameState } from '../src/state/gameState';
import {
  applyTheme, buyDecor, buyLandmark, canPlaceDecor, charm, charmRank, charmReputation, cleanSiteName, decorHits, giveAllDecor, kindCharm, missing, moveDecor,
  nameSite, nextInStock, ownsTheme, placeDecor, sellDecor, storeDecor, themeOf, toggleDecor, visitorRemark,
} from '../src/systems/decor';
import { DECOR, DECOR_ITEMS, DECOR_KINDS, LANDMARK_IDS, THEMES, THEME_GROUPS, type DecorKind } from '../src/data/decor';
import { DOCKS, ROADS } from '../src/data/docks';
import { WORLD } from '../src/data/world';
import { VEHICLES, type VehicleKind } from '../src/data/economy';
import { bridgeRoute, throughSite, bayExit, padRoute, zoneRoute } from '../src/entities/routes';
import { planRoute } from '../src/entities/siteRoads';
import { canPlaceBin } from '../src/systems/layout';
import { closeReputation } from '../src/systems/reputation';
import { openSecondDock } from '../src/systems/docks';
import { buildNavGrid } from '../src/systems/robots';
import { REPUTATION } from '../src/data/weighing';
import { fr } from '../src/i18n/fr';

const rich = (): GameState => Object.assign(createInitialState(1), { money: 1e6 });
const put = (s: GameState, kind: DecorKind, x: number, z: number, rot = 0) => {
  s.decor.stock[kind] = 1;
  return placeDecor(s, kind, { x, z, rot });
};

describe('decorations: buying and placing', () => {
  it('go from the shop to the stock, the yard and back', () => {
    const s = rich();
    expect(buyDecor(s, 'bench')).toBe(true);
    expect(s.money).toBe(1e6 - DECOR_ITEMS.bench.price);
    const d = placeDecor(s, 'bench', { x: -25, z: 8, rot: 9 })!;
    expect(d.rot).toBe(1);
    expect(s.decor.stock.bench).toBe(0);
    expect(placeDecor(s, 'bench', { x: -25, z: 4, rot: 0 })).toBeNull();
    expect(moveDecor(s, d.id, { x: -25, z: 4, rot: 2 })).toBe(true);
    expect(storeDecor(s, d.id)).toBe('bench');
    expect(sellDecor(s, 'bench')).toBe(Math.round(DECOR_ITEMS.bench.price * DECOR.resale));
    expect(sellDecor(s, 'bench')).toBe(0);
  });
  it('need the money and the progress', () => {
    const s = rich();
    expect(buyDecor(s, 'goldRobot')).toBe(false);
    expect(missing(s, DECOR_ITEMS.trophy.unlock)).toEqual({ what: 'finds', need: 5 });
    s.money = 10;
    expect(buyDecor(s, 'gnome')).toBe(false);
  });
  it('stay off the working areas, on the lawn and along the fence', () => {
    const s = rich();
    const ok = (x: number, z: number, k: DecorKind = 'gnome') => canPlaceDecor(s, null, k, { x, z, rot: 0 });
    expect(ok(0, -2)).toBe(false);
    expect(ok(0, 8)).toBe(false);
    expect(ok(-11, 4)).toBe(false);
    expect(ok(-17, -10)).toBe(false);
    expect(ok(0, 16)).toBe(false);
    expect(ok(10.4, 20)).toBe(false);
    expect(ok(12, 23)).toBe(false);
    expect(ok(15, -6.5)).toBe(false);
    expect(ok(-8, 23)).toBe(true);
    expect(ok(29.4, 0)).toBe(true);
    expect(ok(13.8, 19.9)).toBe(true);
    expect(ok(-20, -20)).toBe(true);
    expect(ok(29.9, 0)).toBe(false);
  });
  it('never stand where a vehicle drives', () => {
    const s = rich();
    const T = WORLD.traffic, nz = Math.round((ROADS.z1 - ROADS.z0) / ROADS.cell);
    s.upgrades.dock2 = 1;
    s.upgrades.pad = 1;
    const cells = new Set<number>();
    const add = (k: VehicleKind, pts: ReturnType<typeof bayExit>, x: number, z: number, yaw: number) => {
      for (const c of planRoute(k, x, z, yaw, pts).cells) cells.add(c);
    };
    for (const kind of Object.keys(VEHICLES) as VehicleKind[]) {
      const L = T.kinds[kind].length;
      if (kind === 'hookTruck') WORLD.dropPads.pads.forEach((p, i) => {
        const stop = p.z + WORLD.dropPads.container.length / 2 + WORLD.dropPads.gap + L / 2;
        add(kind, [...bridgeRoute(T.queueFrontX, false), ...padRoute(i, stop)], T.queueFrontX, T.inLaneZ, -Math.PI / 2);
        add(kind, bayExit(p.x, WORLD.dropPads.reverseR), p.x, stop, 0);
      });
      else DOCKS.forEach((d, i) => {
        const stop = d.zone.z + d.zone.d / 2 + T.stopGap + L / 2;
        add(kind, [...bridgeRoute(T.queueFrontX, false), ...zoneRoute(i, stop)], T.queueFrontX, T.inLaneZ, -Math.PI / 2);
        add(kind, bayExit(d.zone.x, T.zoneTurnR), d.zone.x, stop, 0);
      });
    }
    add('van', [...bridgeRoute(T.queueFrontX, false), ...throughSite()], T.queueFrontX, T.inLaneZ, -Math.PI / 2);
    const wrong: string[] = [];
    for (const c of cells) {
      const x = ROADS.x0 + (Math.floor(c / nz) + 0.5) * ROADS.cell, z = ROADS.z0 + ((c % nz) + 0.5) * ROADS.cell;
      if (Math.abs(x) < 29.5 && z < 29.5 && canPlaceDecor(s, null, 'pathLight', { x, z, rot: 0 })) wrong.push(`${x},${z}`);
    }
    expect(wrong).toEqual([]);
  });
  it('turned by an eighth, they only collide where they really are', () => {
    expect(decorHits('garland', { x: 0, z: 0, rot: 1 }, { x0: 1, z0: 1, x1: 2, z1: 2 })).toBe(false);
    expect(decorHits('garland', { x: 0, z: 0, rot: 1 }, { x0: 1, z0: -2, x1: 2, z1: -1 })).toBe(true);
    const s = rich();
    put(s, 'garland', -25, 4, 1);
    s.decor.stock.gnome = 1;
    expect(canPlaceDecor(s, null, 'gnome', { x: -23.5, z: 5.5, rot: 0 })).toBe(true);
    expect(canPlaceDecor(s, null, 'gnome', { x: -23.5, z: 2.5, rot: 0 })).toBe(false);
  });
  it('are obstacles for bins and robots', () => {
    const s = rich();
    const free = buildNavGrid(s).blocked.reduce((a, b) => a + b, 0);
    expect(canPlaceBin(s, 'x', 10, -20, 0)).toBe(true);
    expect(put(s, 'fountain', 10, -20)).not.toBeNull();
    expect(canPlaceBin(s, 'x', 10, -20, 0)).toBe(false);
    expect(buildNavGrid(s).blocked.reduce((a, b) => a + b, 0)).toBeGreaterThan(free);
  });
  it('give way to the second dock and to the pond', () => {
    const s = rich();
    s.decor.stock.bench = 2;
    placeDecor(s, 'bench', { x: 23, z: 5, rot: 0 });
    placeDecor(s, 'bench', { x: -14.5, z: 22.5, rot: 0 });
    expect(s.decor.placed.length).toBe(2);
    s.upgrades.dock2 = 1;
    openSecondDock(s);
    expect(s.decor.placed.length).toBe(1);
    s.player.xp = 1e6;
    expect(buyLandmark(s, 'pond')).toBe(true);
    expect(buyLandmark(s, 'pond')).toBe(false);
    expect(s.decor.stock.bench).toBe(2);
    expect(canPlaceDecor(s, null, 'bench', { x: -14.5, z: 22.5, rot: 0 })).toBe(false);
  });
  it('are capped in number, and switch', () => {
    const s = rich();
    const d = put(s, 'neon', -25, 4)!;
    expect(toggleDecor(s, d.id)).toBe(false);
    expect(toggleDecor(s, put(s, 'gnome', -25, 6)!.id)).toBeNull();
    s.decor.placed.push(...Array.from({ length: DECOR.maxPlaced }, (_, i) => ({ ...d, id: `x${i}` })));
    expect(canPlaceDecor(s, null, 'gnome', { x: -25, z: 0, rot: 0 })).toBe(false);
  });
  it('are taken out of the stock one kind after the other', () => {
    const s = rich();
    expect(nextInStock(s, null)).toBeNull();
    s.decor.stock = { gnome: 1, bench: 1 };
    const a = nextInStock(s, null)!, b = nextInStock(s, a)!;
    expect(new Set([a, b]).size).toBe(2);
    expect(nextInStock(s, b)).toBe(a);
  });
});

describe('decorations: themes, name, charm', () => {
  it('themes are paid once, then switched for free', () => {
    const s = rich();
    expect(applyTheme(s, 'fence', 'blue')).toBe(true);
    const left = s.money;
    expect(applyTheme(s, 'fence', 'wood')).toBe(true);
    expect(applyTheme(s, 'fence', 'blue')).toBe(true);
    expect(s.money).toBe(left);
    expect(themeOf(s, 'fence').id).toBe('blue');
    expect(applyTheme(s, 'arms', 'gold')).toBe(false);
    expect(ownsTheme(s, 'arms', 'gold')).toBe(false);
  });
  it('names the centre', () => {
    const s = rich();
    expect(cleanSiteName('  Chez <b>  Léo ')).toBe('Chez b Léo');
    expect(nameSite(s, 'Recyclerie des Tilleuls')).toBe(true);
    const left = s.money;
    expect(nameSite(s, '')).toBe(true);
    expect(s.money).toBe(left);
  });
  it('copies bring less and less charm', () => {
    expect(kindCharm('gnome', 1)).toBeCloseTo(2);
    expect(kindCharm('gnome', 50)).toBeLessThan(2 / (1 - DECOR.repeat) + 1e-9);
    const s = rich();
    expect(charm(s)).toBe(0);
    put(s, 'bench', -25, 4);
    expect(charm(s)).toBeCloseTo(DECOR_ITEMS.bench.charm);
    expect(charmRank(0)).toEqual({ rank: 0, next: DECOR.ranks[1] });
    expect(charmRank(1e6)).toEqual({ rank: DECOR.ranks.length - 1, next: null });
  });
  it('lift the reputation gently, within bounds', () => {
    const s = rich();
    giveAllDecor(s);
    expect(charmReputation(s)).toBeGreaterThan(5);
    expect(charmReputation(s)).toBeLessThan(DECOR.reputationMax);
    const quiet = { cleared: false, gradeS: false, turnedAway: 0, leftoverKg: 0 };
    expect(closeReputation(s, quiet)).toBeCloseTo(REPUTATION.drift);
    for (let i = 0; i < 200; i++) closeReputation(s, quiet);
    expect(s.reputation).toBeCloseTo(REPUTATION.start + charmReputation(s));
  });
  it('visitors only comment on what is there', () => {
    const s = rich();
    expect(visitorRemark(s, 3)).toBeNull();
    s.decor.landmarks.push('pond');
    expect(visitorRemark(s, 3)).toBe('pond');
    expect(visitorRemark(s, 4)).toBeNull();
  });
  it('survive a save, and older saves get none', () => {
    const s = rich();
    put(s, 'bench', -25, 4);
    applyTheme(s, 'fence', 'blue');
    expect(deserializeState(serializeState(s)).decor).toEqual(s.decor);
    const old = JSON.parse(serializeState(s));
    delete old.decor;
    expect(deserializeState(JSON.stringify(old)).decor.placed).toEqual([]);
  });
  it('all have their texts', () => {
    const t = fr.decor;
    for (const k of DECOR_KINDS) for (const m of [t.names, t.texts, t.remarks]) expect(m[k].length).toBeGreaterThan(1);
    for (const l of LANDMARK_IDS) for (const m of [t.names, t.texts, t.remarks]) expect(m[l].length).toBeGreaterThan(1);
    for (const g of THEME_GROUPS) for (const o of THEMES[g]) expect(t.options[`${g}:${o.id}`]?.length ?? 0).toBeGreaterThan(1);
    expect(t.ranks.length).toBe(DECOR.ranks.length);
    for (const k of DECOR_KINDS) if (DECOR_ITEMS[k].use) expect(t.use[k]).toBeTruthy();
  });
});
