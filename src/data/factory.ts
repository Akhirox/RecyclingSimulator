import type { MaterialId } from './materials';

/**
 * The refinery (GDD § 14), the late game: a plot of land east of the yard, workshops built on it one by one. Sorted metal
 * is flown there from the bins, ground into powder, cast, pressed into ingots, rolled into coils: each step sells for more.
 */

/** What the metal goes through. 'raw' comes from the bins and is not sold from here. */
export type Stage = 'raw' | 'powder' | 'cast' | 'ingot' | 'coil';
export type Product = Exclude<Stage, 'raw'>;
export const STAGES: Stage[] = ['raw', 'powder', 'cast', 'ingot', 'coil'];
export const PRODUCTS: Product[] = ['powder', 'cast', 'ingot', 'coil'];

export type Metal = Exclude<MaterialId, 'waste'>;
/** Dearest first: the order the workshops take them in. */
export const METALS: Metal[] = ['copper', 'aluminium', 'steel'];

/** A workshop: takes one stage, makes the next. */
export type PlantId = 'mill' | 'foundry' | 'press' | 'coiler';
export const PLANT_IDS: PlantId[] = ['mill', 'foundry', 'press', 'coiler'];

export interface PlantDef {
  from: Stage;
  to: Product;
  /** Most metal in one batch (kg), and the time it takes: `setupS` + kg / rate, at level 1. */
  batchKg: number;
  setupS: number;
  kgPerS: number;
  /** Electricity: per day, and per kg made (€). */
  dailyCost: number;
  energyPerKg: number;
}

export const PLANTS: Record<PlantId, PlantDef> = {
  mill: { from: 'raw', to: 'powder', batchKg: 60, setupS: 4, kgPerS: 2, dailyCost: 10, energyPerKg: 0.02 },
  foundry: { from: 'powder', to: 'cast', batchKg: 90, setupS: 14, kgPerS: 2.6, dailyCost: 18, energyPerKg: 0.05 },
  press: { from: 'cast', to: 'ingot', batchKg: 60, setupS: 4, kgPerS: 2, dailyCost: 12, energyPerKg: 0.03 },
  coiler: { from: 'ingot', to: 'coil', batchKg: 90, setupS: 10, kgPerS: 2.4, dailyCost: 22, energyPerKg: 0.05 },
};

/** Everything bought for the refinery. Workshops, warehouse and drone have levels. */
export type FactoryItem = 'land' | PlantId | 'store' | 'drone' | 'night' | 'solar';

export interface FactoryItemDef {
  id: FactoryItem;
  /** Price of each level (€). */
  prices: number[];
  requires?: FactoryItem;
  /** Player's robot level needed for the first one. */
  level: number;
}

export const FACTORY_ITEMS: FactoryItemDef[] = [
  { id: 'land', prices: [6000], level: 8 },
  { id: 'mill', prices: [4000, 5000, 9000], requires: 'land', level: 8 },
  { id: 'store', prices: [2500, 5000, 11000], requires: 'mill', level: 8 },
  { id: 'foundry', prices: [8000, 8000, 14000], requires: 'mill', level: 9 },
  { id: 'press', prices: [7000, 7000, 12000], requires: 'foundry', level: 10 },
  { id: 'coiler', prices: [16000, 14000, 24000], requires: 'press', level: 12 },
  { id: 'drone', prices: [2500, 4000, 6000], requires: 'mill', level: 8 },
  { id: 'solar', prices: [5500], requires: 'mill', level: 9 },
  { id: 'night', prices: [9000], requires: 'foundry', level: 11 },
];

export const FACTORY = {
  /** Speed of a workshop at each level. */
  speed: [1, 1.7, 2.8],
  /** A workshop bought during the day is being built for this long (s); bought in the evening, it is ready in the morning. */
  buildS: 40,
  /** Smallest batch started (kg). */
  minBatchKg: 4,
  /** What can be stored in all (kg): without a warehouse, then with each of its levels. */
  storeKg: [500, 2000, 5000, 12000],
  storeDailyCost: 5,

  /** Most of the store one metal may take before it is ground: the conveyors would fill it with steel. */
  rawShare: 0.3,
  /** Bin outlets: mass of a bale, and one every `everyS` seconds (at speed tier 1). */
  bale: { kg: { steel: 25, aluminium: 12, copper: 8 } as Record<Metal, number>, everyS: 5 },
  /** Hand cart: its load (kg), the player's pace pushing it, how close to a bin or to the intake it must be (m). */
  cart: { kg: 100, pace: 0.8, reachM: 1.7 },
  /**
   * Freight drone: a round trip (s), when it picks up (share of the trip), its load at each level (kg; 0: not bought).
   * Handy, but always slower than one bin outlet. It goes once a bin is filled to the share the player sets.
   */
  drone: {
    tripS: 26, pickAt: 0.45, loadKg: [0, 14, 24, 34], minKg: { copper: 3, aluminium: 6, steel: 10 } as Record<Metal, number>,
    thresholds: [0, 0.25, 0.5, 0.75],
  },

  /**
   * Casting (foundry): over the last `windowS` seconds of a batch the metal gets hotter, from 0 to 1. Poured by hand
   * between `from` and `to`, it pays `bonusShare` of the batch's value; left alone, it pours by itself, with no bonus.
   */
  pour: { windowS: 9, from: 0.62, to: 0.84, bonusShare: 0.12, xp: 6 },

  /** Trucks that take the goods away (s): on their way in, being loaded, on their way out. */
  truck: { comeS: 11, loadS: 7, leaveS: 11 },
  /** Automatic shipping: once this much is ready to go (kg), or this long before closing (game minutes). */
  autoShip: { kg: 300, beforeCloseMin: 50 },

  /** Price of a product: this many times the metal's base price. Steel gains the most. */
  value: {
    powder: { steel: 2.0, aluminium: 1.5, copper: 1.25 },
    cast: { steel: 3.0, aluminium: 2.1, copper: 1.5 },
    ingot: { steel: 4.2, aluminium: 2.8, copper: 1.8 },
    coil: { steel: 6.2, aluminium: 3.9, copper: 2.35 },
  } as Record<Product, Record<Metal, number>>,
  /** Industry buys a lot: how slowly each product's price falls when selling (see MARKET.sensitivityKg). */
  sensitivityKg: { steel: 6000, aluminium: 2400, copper: 700 } as Record<Metal, number>,

  /** Industrial orders: how many on the board, days to deliver, price against the plain one, size (kg) at foundry level 1. */
  orders: {
    count: 3, chance: 0.75, days: [2, 5] as [number, number], priceFactor: 1.4, xpPerEur: 0.12,
    kg: { steel: [150, 420], aluminium: [30, 110], copper: [8, 30] } as Record<Metal, [number, number]>,
    roundKg: { steel: 10, aluminium: 5, copper: 1 } as Record<Metal, number>,
    metals: { steel: 5, aluminium: 4, copper: 3 } as Record<Metal, number>,
    /** Weight of the best product made here, of the one before, and of the others. */
    best: 5, second: 2, other: 1,
    clientCount: 8,
  },

  /** Night shift: the refinery works this long (s) between two days. Solar roofs: share taken off the electricity bill. */
  nightS: 260,
  solarShare: 0.6,
};

interface Area { x0: number; z0: number; x1: number; z1: number }

/** Where things stand (m). `ry`: a workshop's open front faces +Z when 0. */
export const FACTORY_SITE = {
  land: { x0: 30, z0: -29, x1: 65, z1: 7 } as Area,
  /** Way through the yard's east fence, between two of its posts, and the ground kept free in front of it. */
  gate: { z0: -15, z1: -9, noBuild: { x0: 26.5, z0: -15, x1: 30, z1: -9 } as Area },
  /** Where the conveyors hand the metal over, at the fence (center; flow toward +X), and the ground kept free around it. */
  intake: { x: 28.2, z: -20.5, noBuild: { x0: 26.7, z0: -21.4, x1: 30, z1: -15 } as Area },
  /** Where the hand cart waits at first. */
  cart: { x: 27.8, z: -17.2, yaw: Math.PI / 2 },
  /** Workshops: center, footprint, height. */
  plants: {
    mill: { x: 37.5, z: -22.5, ry: 0 },
    foundry: { x: 48.5, z: -22.5, ry: 0 },
    press: { x: 38.7, z: -1, ry: Math.PI },
    coiler: { x: 48.5, z: -1, ry: Math.PI },
  } as Record<PlantId, { x: number; z: number; ry: number }>,
  plant: { w: 9.4, d: 9.4, h: 5.2 },
  /** Warehouse: open to the west, loading dock on the truck's side. */
  store: { x: 56, z: -12, w: 5, d: 13, h: 4.6 },
  /** The trucks' lane, going south, and where one stops. */
  lane: { x: 61.6, z0: -25.5, z1: 3.5, width: 4.2, r: 4.5, stopZ: -12, farX: 135 },
  /** Where the drone drops the metal, and rests. */
  hopper: { x: 36.9, z: -23.4, y: 6.4 },
  pad: { x: 32, z: -6.9, y: 0.35 },
};
