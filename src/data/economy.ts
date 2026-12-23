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
  /** Entry fee paid by a visiting client, per announced kg (€/kg). Scrap pays little: its value is in the resale. */
  feePerKg: number;
  /** Item draw table: relative weights (per item, not per kg). */
  table: Partial<Record<ItemId, number>>;
}

/**
 * Load categories (GDD § 4.2). The content is described vaguely to the player. Composites (GDD § 5.6) are 5 to 8 % of
 * the items; the washing machine (a motor inside: 14 kg of copper) stays rare in the everyday loads.
 */
export const CATEGORIES: Record<CategoryId, Category> = {
  toutVenant: {
    id: 'toutVenant', feePerKg: 0.3,
    table: { trashBag: 6, plank: 3, tire: 1, drum: 0.8, canBag: 0.6, bikeWheel: 0.4, crumpledSheet: 0.5, copperPipe: 0.1, cardboardBox: 3, bucket: 1.5, plasticChair: 1, cookingPot: 0.8, wireCoil: 0.15, woodenChair: 1, pvcPipe: 0.8, pallet: 0.6, washingMachine: 0.02, crtTv: 0.4, officeChair: 0.35, deskFan: 0.35 },
  },
  encombrants: {
    id: 'encombrants', feePerKg: 0.32,
    table: { tire: 4, plank: 4, drum: 2, rim: 1, bikeWheel: 1.5, trashBag: 2, mattress: 1.5, carpetRoll: 1.5, gardenChair: 1.2, plasticChair: 1.5, radiator: 0.8, ladder: 0.6, toolbox: 0.5, sofa: 1, woodenChair: 1.2, pallet: 1, barbecue: 0.6, bikeFrame: 0.6, washingMachine: 0.05, crtTv: 0.7, officeChair: 0.5, glazedWindow: 0.2, deskFan: 0.3 },
  },
  ferraille: {
    id: 'ferraille', feePerKg: 0.06,
    table: { beam: 2, crumpledSheet: 5, drum: 5, bikeWheel: 4, rim: 2, canBag: 2, windowProfile: 2, cableReel: 0.6, copperPipe: 1, trashBag: 1.5, tire: 1, plank: 1.5, radiator: 2, cookingPot: 2.5, toolbox: 1.5, scaffoldTube: 1.5, gardenChair: 1, hotWaterTank: 0.3, bucket: 1, barbecue: 1, fencePanel: 1.5, bikeFrame: 1, washingMachine: 0.35, crtTv: 0.6, officeChair: 0.4, glazedWindow: 0.5, deskFan: 0.7 },
  },
  demolition: {
    id: 'demolition', feePerKg: 0.18,
    table: { beam: 4, crumpledSheet: 4, windowProfile: 3, copperPipe: 1.5, plank: 6, trashBag: 2, drum: 1, scaffoldTube: 2.5, radiator: 1.5, ladder: 1, carpetRoll: 1, cardboardBox: 1.5, hotWaterTank: 0.3, rubbleBag: 4, pallet: 2, pvcPipe: 2, fencePanel: 1, washingMachine: 0.2, glazedWindow: 2.3 },
  },
  cables: {
    id: 'cables', feePerKg: 0.06,
    table: { cableReel: 3, copperPipe: 2, drum: 1, crumpledSheet: 3, canBag: 1, trashBag: 2.5, windowProfile: 1, tire: 0.5, wireCoil: 2.5, hotWaterTank: 0.6, cardboardBox: 1.5, bucket: 0.8, electricMotor: 1.2, pvcPipe: 0.8, washingMachine: 0.3, crtTv: 0.6, deskFan: 0.5 },
  },
};

export const REQUESTS = {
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

/** Vehicles on the road (GDD § 4.1). Which ones come depends on what the center has opened (§ 8.1). */
export const VEHICLES: Record<VehicleKind, VehicleDef> = {
  car: { id: 'car', weight: 5, kg: [30, 90], categories: { toutVenant: 5, encombrants: 3, ferraille: 3 } },
  carTrailer: { id: 'carTrailer', weight: 4, kg: [100, 300], categories: { toutVenant: 4, encombrants: 4, ferraille: 3 } },
  van: { id: 'van', weight: 3, kg: [200, 500], categories: { toutVenant: 2, encombrants: 2, ferraille: 3, cables: 3, demolition: 1 } },
  dumpTruck: { id: 'dumpTruck', weight: 1.5, kg: [500, 1200], categories: { demolition: 4, ferraille: 2, toutVenant: 1 } },
  /** Hook-lift truck: drops its container on a pad and comes back for it (GDD § 4.3). */
  hookTruck: { id: 'hookTruck', weight: 2, kg: [150, 400], categories: { toutVenant: 3, encombrants: 3, demolition: 1 } },
};

/** What a brand-new center accepts (GDD § 8.1); the rest is opened in the shop. */
export const BASE_ACCESS = {
  vehicles: ['car', 'carTrailer'] as VehicleKind[],
  categories: ['toutVenant', 'encombrants', 'ferraille'] as CategoryId[],
};

/**
 * The day's clients (GDD § 3.2, § 4.5): drawn each morning, they all come in, the player has nothing to accept.
 * Times in game minutes.
 */
export const SCHEDULE = {
  /** Clients per day for a brand-new center; the shop's expansions add more. */
  baseClients: 6,
  firstMin: 8 * 60 + 10,
  lastMin: 16 * 60 + 30,
  /** Lunch lull: arrivals are this times less dense inside the window. */
  lull: { fromMin: 12 * 60, toMin: 13 * 60 + 30, factor: 0.4 },
  /** Each arrival lands at a random point of its slot, between these fractions. */
  slotJitter: [0.15, 0.85] as [number, number],
  /** The first client comes early in its slot: the day starts with something to do. */
  firstSlotJitter: [0, 0.15] as [number, number],
  /** Vehicles waiting on the road at most; a client due while the queue is full comes this much later. */
  maxQueue: 4,
  retryMin: 10,
  /** A vehicle won't unload while the unloading zone holds more than this (kg). */
  zoneSaturationKg: 400,
};

/** Optional deliveries ordered on the computer (GDD § 4.2): bought lots of scrap, to sort and resell. */
export interface OrderType {
  category: CategoryId;
  vehicle: VehicleKind;
  kg: [number, number];
}

export const ORDERS = {
  /** Offers on the computer each morning. */
  perDay: 3,
  /** Price = expected value of the lot for a good sorter × U(min, max): a good sorter makes a profit. */
  priceFactor: [0.6, 0.9] as [number, number],
  /** Delivery comes this long after the order (game minutes). */
  delayMin: [15, 35] as [number, number],
  /** Too late to order after this time. */
  lastOrderMin: 16 * 60,
  types: [
    { category: 'ferraille', vehicle: 'carTrailer', kg: [150, 300] },
    { category: 'ferraille', vehicle: 'van', kg: [300, 500] },
    { category: 'ferraille', vehicle: 'dumpTruck', kg: [600, 1000] },
    { category: 'cables', vehicle: 'van', kg: [120, 300] },
  ] as OrderType[],
};

/** The day's goal (GDD § 3.2): every waste on the site dealt with before closing. */
export const DAY_GOAL = {
  /** Bonus for a cleared day: base + perStreak × (consecutive cleared days − 1, capped). */
  bonusBase: 60,
  bonusPerStreak: 15,
  streakCap: 10,
  /** Waste left on the site at closing: storage penalty per kg (the same pile is billed again every evening). */
  leftoverPerKg: 0.1,
};

/** Dropped containers (GDD § 4.3): timed processing with a progressive late penalty. */
export const DROPOFF = {
  /** Entry fee (€/kg announced), higher than a plain dump; paid when the driver takes the container back. */
  feePerKg: 0.3,
  /**
   * Time given to empty the container, from the drop (game minutes): base + per kg announced.
   * 300 kg ≈ 165 min (about 2 min 45 real).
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

/** Day cycle (GDD § 3). Times in game minutes since midnight. */
export const DAY = {
  startMin: 8 * 60,
  /** Closing time: the last clients come by 16 h 30, the rest of the day is for clearing the site. */
  endMin: 19 * 60,
  /** Real duration of a day (s): 8 h → 19 h in 13 min 12 s (50 game minutes per real minute). */
  realDurationS: 13.2 * 60,
  /** The closing countdown turns orange, then red and blinking, under these real times (s). */
  warnS: 120,
  urgentS: 60,
};

export const COSTS = {
  /** Daily fixed costs (€), billed at the evening report (GDD § 3.3). */
  dailyCharges: 40,
};

/** Environment (GDD § 7). */
export const ENVIRONMENT = {
  /** Impact added per kg buried (500 kg ≈ +1.5). Metals in the landfill count more (lost resource). */
  impactPerKgWaste: 0.003,
  impactPerKgMetal: 0.025,
  /**
   * Natural recovery every evening: this much, plus this share of the impact. A steady burying settles the impact at
   * (added − 1) / share: about 14 for 800 kg of waste a day, 35 for 1 500 kg, 65 (fines) for 2 500 kg.
   */
  dailyRecovery: 1,
  dailyRecoveryShare: 0.1,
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
  devKey: 'recycling-sim-dev-save-v1',
  /** Dev mode: the money never goes under this. */
  devMoney: 1_000_000,
};
