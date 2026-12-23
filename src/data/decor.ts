import { SCENERY } from './scenery';
import { WORLD } from './world';

/** Buyable decorations (GDD § 8.9): placed objects, themes, landmarks, and the charm they give. */

export type DecorFamily = 'garden' | 'comfort' | 'fun' | 'light' | 'art';
export type DecorKind =
  | 'gnome' | 'flamingo' | 'flowerBed' | 'pottedTree' | 'topiary' | 'flowerCart' | 'birdHouse' | 'beehive'
  | 'bench' | 'bikeRack' | 'picnicTable' | 'radio' | 'coffee' | 'vending' | 'catBasket' | 'arcade'
  | 'pinwheel' | 'flag' | 'tubeMan' | 'clock' | 'fountain'
  | 'pathLight' | 'lampPost' | 'garland' | 'neon'
  | 'dogSculpture' | 'dragonfly' | 'robotSculpture' | 'goldCan' | 'trophy' | 'goldRobot';

/** What must be reached before it can be bought. */
export interface Unlock { level?: number; reputation?: number; finds?: number; day?: number; sortedT?: number; cleanDays?: number }

/** What E does in front of it. `toggle`: on or off, saved. */
export type DecorUse = 'sit' | 'drink' | 'pet' | 'play' | 'honk' | 'toggle';

export interface DecorDef {
  family: DecorFamily;
  price: number;
  /** Footprint (m): local X × Z, and height. */
  w: number; d: number; h: number;
  /** Charm of the first one; each further copy brings `DECOR.repeat` times the one before. */
  charm: number;
  unlock?: Unlock;
  use?: DecorUse;
}

export const DECOR_ITEMS: Record<DecorKind, DecorDef> = {
  gnome: { family: 'fun', price: 35, w: 0.4, d: 0.4, h: 0.75, charm: 2 },
  flamingo: { family: 'fun', price: 45, w: 0.4, d: 0.5, h: 1.05, charm: 2 },
  flowerBed: { family: 'garden', price: 60, w: 1.7, d: 0.8, h: 0.6, charm: 3 },
  pottedTree: { family: 'garden', price: 90, w: 0.8, d: 0.8, h: 2.3, charm: 3 },
  birdHouse: { family: 'garden', price: 80, w: 0.4, d: 0.4, h: 2.1, charm: 2 },
  topiary: { family: 'garden', price: 140, w: 0.8, d: 0.8, h: 1.7, charm: 4 },
  flowerCart: { family: 'garden', price: 190, w: 0.9, d: 1.6, h: 0.9, charm: 4, unlock: { level: 3 } },
  beehive: { family: 'garden', price: 320, w: 0.7, d: 0.7, h: 1.2, charm: 5, unlock: { level: 5 } },
  bench: { family: 'comfort', price: 110, w: 1.8, d: 0.7, h: 0.95, charm: 3, use: 'sit' },
  bikeRack: { family: 'comfort', price: 160, w: 2.2, d: 1.7, h: 1, charm: 3 },
  picnicTable: { family: 'comfort', price: 220, w: 1.9, d: 1.8, h: 2.4, charm: 5, use: 'sit' },
  radio: { family: 'comfort', price: 260, w: 0.7, d: 0.6, h: 1.1, charm: 4, unlock: { level: 2 }, use: 'toggle' },
  coffee: { family: 'comfort', price: 480, w: 1.9, d: 1.1, h: 2.4, charm: 7, unlock: { level: 4 }, use: 'drink' },
  vending: { family: 'comfort', price: 650, w: 1, d: 0.9, h: 1.95, charm: 6, unlock: { level: 5 }, use: 'drink' },
  catBasket: { family: 'comfort', price: 750, w: 0.9, d: 0.8, h: 0.7, charm: 9, unlock: { reputation: 55 }, use: 'pet' },
  arcade: { family: 'fun', price: 1900, w: 0.85, d: 1, h: 1.95, charm: 12, unlock: { level: 9 }, use: 'play' },
  flag: { family: 'fun', price: 130, w: 0.5, d: 0.5, h: 5, charm: 3 },
  pinwheel: { family: 'fun', price: 340, w: 0.8, d: 0.8, h: 4.4, charm: 5, unlock: { level: 4 } },
  tubeMan: { family: 'fun', price: 420, w: 1, d: 1, h: 4.2, charm: 7, unlock: { day: 5 }, use: 'toggle' },
  clock: { family: 'fun', price: 850, w: 0.6, d: 0.6, h: 3.6, charm: 8, unlock: { cleanDays: 5 } },
  fountain: { family: 'art', price: 2600, w: 2.8, d: 2.8, h: 2.2, charm: 16, unlock: { level: 8 } },
  pathLight: { family: 'light', price: 60, w: 0.3, d: 0.3, h: 0.75, charm: 2 },
  lampPost: { family: 'light', price: 170, w: 0.5, d: 0.5, h: 3.5, charm: 4 },
  garland: { family: 'light', price: 280, w: 5, d: 0.5, h: 2.9, charm: 6, unlock: { level: 3 } },
  neon: { family: 'light', price: 620, w: 2.3, d: 0.5, h: 2.7, charm: 8, unlock: { level: 6 }, use: 'toggle' },
  dogSculpture: { family: 'art', price: 700, w: 0.7, d: 1.4, h: 1.1, charm: 8, unlock: { level: 6 } },
  dragonfly: { family: 'art', price: 950, w: 1.4, d: 1.4, h: 2.6, charm: 9, unlock: { level: 7 } },
  robotSculpture: { family: 'art', price: 1400, w: 1.5, d: 1.2, h: 3, charm: 12, unlock: { level: 8 }, use: 'honk' },
  goldCan: { family: 'art', price: 1200, w: 1, d: 1, h: 2, charm: 10, unlock: { sortedT: 10 } },
  trophy: { family: 'art', price: 2200, w: 1.1, d: 1.1, h: 2.4, charm: 13, unlock: { finds: 5 } },
  goldRobot: { family: 'art', price: 7500, w: 1.4, d: 1.4, h: 3.2, charm: 24, unlock: { level: 15 } },
};
export const DECOR_FAMILIES: DecorFamily[] = ['garden', 'comfort', 'fun', 'light', 'art'];
/** Shop order: family by family, cheapest first. */
export const DECOR_KINDS = (Object.keys(DECOR_ITEMS) as DecorKind[]).sort((a, b) =>
  DECOR_FAMILIES.indexOf(DECOR_ITEMS[a].family) - DECOR_FAMILIES.indexOf(DECOR_ITEMS[b].family) || DECOR_ITEMS[a].price - DECOR_ITEMS[b].price);

/** Themes: bought once each, then switched at will. The first of each group is the free original. */
export type ThemeGroup = 'fence' | 'office' | 'markings' | 'arms' | 'bins';
export interface ThemeOption {
  id: string;
  price: number;
  /** Colors, by group: fence [planks, posts]; office [walls, roof, awning]; markings [white, yellow]; arms [shell]; bins: a swatch. */
  colors: number[];
  unlock?: Unlock;
}
export const THEMES: Record<ThemeGroup, ThemeOption[]> = {
  fence: [
    { id: 'wood', price: 0, colors: [0xfff1de, 0x4d555c] },
    { id: 'white', price: 250, colors: [0xffffff, 0xd8dde0] },
    { id: 'green', price: 250, colors: [0x86b878, 0x2f5a3c] },
    { id: 'blue', price: 250, colors: [0x7fb2dc, 0x2b4a6a] },
    { id: 'red', price: 400, colors: [0xd8705c, 0x4a2622], unlock: { level: 4 } },
    { id: 'graphite', price: 600, colors: [0x747c86, 0xf0a52e], unlock: { level: 7 } },
  ],
  office: [
    { id: 'stone', price: 0, colors: [0xffffff, 0xffffff, 0xd2573a] },
    { id: 'seaside', price: 450, colors: [0xdff0ff, 0x6fa6e0, 0x2f7fb0] },
    { id: 'forest', price: 450, colors: [0xc4dcae, 0x7fa86a, 0x3a7a4a] },
    { id: 'candy', price: 700, colors: [0xffc9d4, 0xb48ad8, 0xe0608a], unlock: { level: 5 } },
    { id: 'night', price: 900, colors: [0x7c8798, 0x5a6274, 0xf0b323], unlock: { reputation: 65 } },
  ],
  markings: [
    { id: 'classic', price: 0, colors: [0xe9e7de, 0xf0b323] },
    { id: 'mint', price: 200, colors: [0xe6f4ea, 0x3fc79a] },
    { id: 'sky', price: 200, colors: [0xe4eef8, 0x4aa8ec] },
    { id: 'coral', price: 200, colors: [0xf6e8e2, 0xff7058] },
  ],
  arms: [
    { id: 'yellow', price: 0, colors: [0xf2b632] },
    { id: 'red', price: 150, colors: [0xd23c2e] },
    { id: 'blue', price: 150, colors: [0x2f7fd0] },
    { id: 'green', price: 150, colors: [0x3f9e52] },
    { id: 'violet', price: 300, colors: [0x7a4ac8], unlock: { level: 6 } },
    { id: 'white', price: 300, colors: [0xf0f0ea], unlock: { level: 6 } },
    { id: 'gold', price: 2500, colors: [0xffbf3a], unlock: { level: 12 } },
  ],
  bins: [
    { id: 'used', price: 0, colors: [0x8d7a68] },
    { id: 'new', price: 500, colors: [0xdfe8f0] },
    { id: 'veteran', price: 300, colors: [0x8d5636] },
  ],
};
export const THEME_GROUPS: ThemeGroup[] = ['fence', 'office', 'markings', 'arms', 'bins'];
/** Finish of the bins, by theme: chipped paint, roughness, metalness. */
export const BIN_FINISH: Record<string, { wear: number; rough: number; metal: number }> = {
  used: { wear: 0.4, rough: 0.45, metal: 0.18 }, new: { wear: 0, rough: 0.2, metal: 0.25 }, veteran: { wear: 1.6, rough: 0.7, metal: 0.1 },
};

/** Big works, each in its own place. `area`: ground kept free of decorations once built. */
export type LandmarkId = 'mural' | 'greenRoof' | 'pond' | 'solar' | 'totem' | 'balloon';
export interface LandmarkDef { price: number; charm: number; unlock?: Unlock; area?: { x0: number; z0: number; x1: number; z1: number } }
export const LANDMARKS: Record<LandmarkId, LandmarkDef> = {
  mural: { price: 1300, charm: 12, unlock: { level: 4 } },
  greenRoof: { price: 1900, charm: 12, unlock: { level: 6 } },
  pond: { price: 2900, charm: 18, unlock: { level: 7 }, area: { x0: -17.4, z0: 21.4, x1: -12.4, z1: 24.6 } },
  solar: { price: 4800, charm: 20, unlock: { level: 9 } },
  totem: { price: 7000, charm: 24, unlock: { level: 11, reputation: 60 } },
  balloon: { price: 14000, charm: 40, unlock: { level: 14, reputation: 70 } },
};
export const LANDMARK_IDS = Object.keys(LANDMARKS) as LandmarkId[];
/** Where they stand. */
export const LANDMARK_AT = {
  mural: { x: 17, z: -29.86, w: 11, h: 1.9, y: 1.33 },
  pond: { x: -14.9, z: 23, rx: 2.35, rz: 1.45 },
  solar: { x0: 0.4, x1: 6.2, z0: 24.5, z1: 29.6, h: 3.1 },
  totem: { x: 28, z: 14.4, h: 9 },
  balloon: { x: -47, z: 14, y: 21, r: 6.5 },
};

/** The centre's own name on the gate. */
export const SITE_NAME = { price: 350, max: 22 };

/** Where the eyes are once seated (local, m), and which way they look. */
export const SEATS: Partial<Record<DecorKind, { x: number; y: number; z: number; yaw: number }>> = {
  bench: { x: 0, y: 1.18, z: 0.05, yaw: Math.PI }, picnicTable: { x: 0.42, y: 1.2, z: 0.72, yaw: 0 },
};
export const DRINK_KINDS = ['coffee', 'vending'] as const;
/** The dev tools' decorated yard: one of (almost) everything, where a player with taste would put it. */
export const SHOW_YARD: [DecorKind, number, number, number][] = [
  // A square around the fountain, east of the docks.
  ['fountain', 21, 3, 0], ['bench', 21, -0.25, 0], ['bench', 21, 6.25, 4], ['bench', 24.5, 3, 6],
  ['topiary', 18.75, 0.75, 0], ['topiary', 23.25, 0.75, 0], ['topiary', 18.75, 5.25, 0], ['topiary', 23.25, 5.25, 0],
  ['flowerBed', 18, 3, 2], ['lampPost', 17.75, -0.5, 0], ['lampPost', 24.5, 6.75, 0], ['garland', 21, 7.75, 0], ['garland', 21, -1.75, 0],
  ['coffee', 17, 10.5, 4], ['vending', 19.25, 10.75, 4], ['arcade', 20.75, 10.75, 4], ['picnicTable', 23.5, 10, 0], ['catBasket', 15.25, 10.75, 3], ['radio', 25.25, 10.75, 5],
  ['goldRobot', 28, 3, 6], ['goldCan', 28.25, 0, 6], ['trophy', 28.25, 6, 6], ['topiary', 28.25, 1.5, 0], ['topiary', 28.25, 4.5, 0],
  ['neon', 24.5, -4, 6], ['robotSculpture', 27.5, -4.5, 7], ['dogSculpture', 19, -3.5, 1], ['clock', 16.25, 1.5, 2], ['bikeRack', 27.25, 9.5, 2],
  ['tubeMan', 16, -5, 0], ['flag', 9.75, 28.75, 0], ['pinwheel', -2.5, 28.75, 0], ['dragonfly', -9, 21.75, 0], ['flowerCart', -7, 21.5, 1],
  ['beehive', -4.5, 29, 4], ['birdHouse', -8.75, 28, 4], ['gnome', -12, 21, 5], ['gnome', -11.25, 21.25, 4], ['flamingo', -17.75, 21.25, 3], ['pottedTree', 8, 25.75, 0],
  ['pathLight', -10, 20, 0], ['pathLight', -6, 20, 0], ['pathLight', -14, 20, 0], ['pottedTree', 15.5, 7.75, 0], ['pottedTree', 26.75, 7.5, 0],
];
/** Length of a game on the arcade machine (s). */
export const ARCADE_S = 8;

export const DECOR = {
  /** Placement: finer than the machines, eighths of a turn. */
  gridStep: 0.25,
  rotSteps: 8,
  maxReach: 7,
  pickReach: 4,
  bound: 29.75,
  /** Part of the price given back. */
  resale: 0.6,
  /** Placed at once at most: keeps the game fluid. */
  maxPlaced: 80,
  repeat: 0.55,
  /** Charm: names of the levels by threshold, and what it does to the reputation. */
  ranks: [0, 15, 45, 90, 150, 230],
  themeCharm: 4,
  nameCharm: 3,
  /** The reputation settles this much higher at most, reached little by little (half of it at `reputationHalf`). */
  reputationMax: 20,
  reputationHalf: 70,
  /** A visitor out of this many says something nice (from the second rank on). */
  commentEvery: 3,
  /** Areas closed to machines where decorations may still stand. */
  open: [
    { x0: -30, z0: 12.5, x1: 30, z1: 30 }, { x0: -30, z0: -30, x1: -18.5, z1: -17.5 }, { x0: 22.5, z0: -30, x1: 30, z1: -22.5 },
  ],
  /** ...except there: the site road and its two legs, the reception beside the weighbridge, the way to the office door, the finds corner. */
  closed: [
    { x0: -30, z0: 12.5, x1: 30, z1: 19.1 }, { x0: 18.4, z0: 19.1, x1: 28, z1: 30 }, { x0: -27.4, z0: 19.1, x1: -20.2, z1: 30 },
    { x0: 6.2, z0: 19.1, x1: 11.4, z1: 20.95 }, { x0: 6.2, z0: 20.9, x1: 9.1, z1: 25.2 },
  ],
};

const box = (x: number, z: number, w: number, d: number) => ({ x0: x - w / 2, z0: z - d / 2, x1: x + w / 2, z1: z + d / 2 });
/** The scenery's own solid things, where a decoration may otherwise stand. */
export const SCENERY_SOLIDS = [
  box(WORLD.office.x, WORLD.office.z, WORLD.office.w + 0.5, WORLD.office.d + 0.3),
  ...[...SCENERY.south.trees, ...SCENERY.south.birches].map((t) => box(t.x, t.z, 0.6, 0.6)),
  box(SCENERY.south.picnic.x, SCENERY.south.picnic.z, 2, 1.8), box(SCENERY.south.bench.x, SCENERY.south.bench.z, 1.7, 0.7),
  { x0: 0.4, z0: 24.4, x1: 6.2, z1: 30 },
  ...SCENERY.office.planters.map((p) => box(p.x, p.z, 1.2, 0.6)),
  box(SCENERY.office.vending.x + 0.05, SCENERY.office.vending.z, 0.9, 1.1), box(SCENERY.office.bench.x, SCENERY.office.bench.z, 1.8, 0.7),
  box(SCENERY.office.bikeRack.x, SCENERY.office.bikeRack.z, 2.2, 1.6), ...SCENERY.office.flags.map((f) => box(f.x, f.z, 0.5, 0.5)),
  box(SCENERY.props.container.x, SCENERY.props.container.z, SCENERY.props.container.width + 0.2, SCENERY.props.container.length + 0.2),
  ...SCENERY.props.pallets.map((p) => box(p.x, p.z, 1.4, 1.2)), ...SCENERY.props.barrels.map((p) => box(p.x, p.z, 0.7, 0.7)),
  box(SCENERY.props.tank.x, SCENERY.props.tank.z, 1.4, 1.4),
  ...[SCENERY.storage.forklift, SCENERY.storage.gas, ...SCENERY.storage.tyres, ...SCENERY.storage.drums, ...SCENERY.storage.bigBags].map((p) => box(p.x, p.z, p.w + 0.2, p.d + 0.2)),
];
