import type { ItemId } from './items';
import type { MaterialId } from './materials';

/** Market (GDD § 5.4): daily drift + saturation by sales. */
export const MARKET = {
  /** Max deviation of the daily drift from the base price (±15 %). */
  maxDeviation: 0.15,
  /** Max nightly change of the drift. */
  dailyStep: 0.06,
  /** Saturation: price × exp(−pressure / sensitivity). Pressure = kg sold recently. */
  sensitivityKg: { steel: 4000, aluminium: 1200, copper: 300, waste: 1 } as Record<MaterialId, number>,
  /** Each night the sales pressure is multiplied by this (it fades out). */
  nightlyPressureDecay: 0.5,
};

export type CategoryId = 'toutVenant' | 'encombrants' | 'ferraille' | 'demolition' | 'cables';

export interface Category {
  id: CategoryId;
  /** 'buy' = the player buys the lot; 'fee' = the client pays an entry fee. */
  kind: 'buy' | 'fee';
  /** Entry fee per announced kg (€/kg), for 'fee' categories. */
  feePerKg?: number;
  /** Item draw table: relative weights (per item, not per kg). */
  table: Partial<Record<ItemId, number>>;
}

/** Load categories (GDD § 4.2). The content is described vaguely to the player. */
export const CATEGORIES: Record<CategoryId, Category> = {
  toutVenant: {
    id: 'toutVenant', kind: 'fee', feePerKg: 0.2,
    table: { trashBag: 6, plank: 3, tire: 1, drum: 0.8, canBag: 0.6, bikeWheel: 0.4, crumpledSheet: 0.5, copperPipe: 0.1, cardboardBox: 3, bucket: 1.5, plasticChair: 1, cookingPot: 0.8, wireCoil: 0.15 },
  },
  encombrants: {
    id: 'encombrants', kind: 'fee', feePerKg: 0.22,
    table: { tire: 4, plank: 4, drum: 2, rim: 1, bikeWheel: 1.5, trashBag: 2, mattress: 1.5, carpetRoll: 1.5, gardenChair: 1.2, plasticChair: 1.5, radiator: 0.8, ladder: 0.6, toolbox: 0.5 },
  },
  ferraille: {
    id: 'ferraille', kind: 'buy',
    table: { beam: 2, crumpledSheet: 5, drum: 5, bikeWheel: 4, rim: 2, canBag: 2, windowProfile: 2, cableReel: 0.6, copperPipe: 1, trashBag: 1.5, tire: 1, plank: 1.5, radiator: 2, cookingPot: 2.5, toolbox: 1.5, scaffoldTube: 1.5, gardenChair: 1, hotWaterTank: 0.3, bucket: 1 },
  },
  demolition: {
    id: 'demolition', kind: 'fee', feePerKg: 0.08,
    table: { beam: 4, crumpledSheet: 4, windowProfile: 4, copperPipe: 1.5, plank: 6, trashBag: 2, drum: 1, scaffoldTube: 2.5, radiator: 1.5, ladder: 1, carpetRoll: 1, cardboardBox: 1.5, hotWaterTank: 0.4 },
  },
  cables: {
    id: 'cables', kind: 'buy',
    table: { cableReel: 3, copperPipe: 2, drum: 1, crumpledSheet: 3, canBag: 1, trashBag: 2.5, windowProfile: 1, tire: 0.5, wireCoil: 2.5, hotWaterTank: 0.6, cardboardBox: 1.5, bucket: 0.8 },
  },
};

export const REQUESTS = {
  /** Lot price = expected value × U(min, max) (GDD § 4.2). */
  priceFactor: [0.75, 1.05] as [number, number],
  /** Entry fee × U(min, max). */
  feeFactor: [0.85, 1.25] as [number, number],
  /** Actual mass = nominal × U(min, max). */
  massFactor: [0.85, 1.15] as [number, number],
  /** Each table weight is multiplied by U(min, max) per lot: from bad deal to great deal. */
  luckFactor: [0.35, 1.65] as [number, number],
  roundKg: 10,
  roundEur: 5,
};

export type VehicleKind = 'car' | 'carTrailer' | 'van' | 'dumpTruck' | 'hookTruck';

export interface VehicleDef {
  id: VehicleKind;
  /** Relative arrival weight. */
  weight: number;
  /** Load mass range (kg). */
  kg: [number, number];
  /** Which loads this vehicle brings (relative weights). */
  categories: Partial<Record<CategoryId, number>>;
}

/**
 * Vehicles on the road (GDD § 4.1). Without reputation yet (R4), every kind can come;
 * the dump truck is rare.
 */
export const VEHICLES: Record<VehicleKind, VehicleDef> = {
  car: { id: 'car', weight: 5, kg: [30, 90], categories: { toutVenant: 5, encombrants: 3, ferraille: 3 } },
  carTrailer: { id: 'carTrailer', weight: 4, kg: [100, 300], categories: { toutVenant: 4, encombrants: 4, ferraille: 3 } },
  van: { id: 'van', weight: 2, kg: [200, 500], categories: { toutVenant: 2, encombrants: 2, ferraille: 3, cables: 2, demolition: 1 } },
  dumpTruck: { id: 'dumpTruck', weight: 0.6, kg: [500, 1200], categories: { demolition: 3, ferraille: 2, toutVenant: 2 } },
  /** Hook-lift truck: drops its container on a pad and comes back for it (GDD § 4.3). */
  hookTruck: { id: 'hookTruck', weight: 1.3, kg: [150, 400], categories: { toutVenant: 3, encombrants: 3, demolition: 1 } },
};

/** Dropped containers (GDD § 4.3): timed processing with a progressive late penalty. */
export const DROPOFF = {
  /** Entry fee (€/kg announced), higher than a plain dump; paid when the driver takes the container back. */
  feePerKg: 0.3,
  /**
   * Time given to empty the container, from the drop (game minutes): base + per kg announced, × the reputation
   * tier's dropoffDelayFactor. 300 kg at the start ≈ 165 min (about 2 min 45 real).
   */
  delayBaseMin: 60,
  delayPerKgMin: 0.35,
  /** The deadline is never later than closing time minus this. */
  closingMarginMin: 15,
  /** No hook-lift truck arrives after this time. */
  lastArrivalMin: 16 * 60,
  /** Payment = fee × max(0, 1 − lateness / (delay × this)): 0 € once the lateness equals the delay. */
  penaltyWindowFactor: 1,
};

/** Client flow (GDD § 4.2, § 4.5). Times in game minutes. */
export const ARRIVALS = {
  firstMin: 8 * 60 + 5,
  /** Delay between two arrivals: U(min, max). */
  intervalMin: [40, 70] as [number, number],
  /** Lunch lull: the delay is multiplied by `factor` inside this window. */
  lull: { fromMin: 12 * 60, toMin: 13 * 60 + 30, factor: 2 },
  /** No new client after this time. */
  lastArrivalMin: 17 * 60,
  /** Vehicles waiting at the gate (answered or not). An arrival is lost when the queue is full. */
  maxQueue: 3,
  /** A client leaves if not answered within this time. */
  patienceMin: 60,
  /** A vehicle won't unload while the unloading zone holds more than this (kg). */
  zoneSaturationKg: 400,
};

/** Day cycle (GDD § 3). Times in game minutes since midnight. */
export const DAY = {
  startMin: 8 * 60,
  endMin: 18 * 60,
  /** Real duration of a day (s). */
  realDurationS: 10 * 60,
};

export const COSTS = {
  /** Daily fixed costs (€), billed at the evening report (GDD § 3.3). */
  dailyCharges: 60,
};

/** Environment (GDD § 7). */
export const ENVIRONMENT = {
  /** Impact added per kg buried (300 kg ≈ +2.4). Metals in the landfill count more (lost resource). */
  impactPerKgWaste: 0.008,
  impactPerKgMetal: 0.025,
  /** Natural recovery, subtracted every evening. */
  dailyRecovery: 1,
  /** Above this, a daily fine: (impact − threshold) × finePerPoint (€). */
  fineThreshold: 50,
  finePerPoint: 25,
  /** Administrative closure (game over). */
  closureAt: 100,
};

export const GAME_OVER = {
  bankruptcyBelow: -500,
};

export const SAVE = {
  key: 'recycling-sim-save-v1',
};
