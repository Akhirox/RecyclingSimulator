import type { ItemId } from './items';

/**
 * Composite items (GDD § 5.6): several materials in one object. Binned whole they are a mistake; thrown hard enough,
 * they burst into existing items that are then sorted as usual. Their colliders are in data/items.ts.
 */
export type CompositeId = 'washingMachine' | 'crtTv' | 'officeChair' | 'glazedWindow' | 'deskFan'
  | 'microwave' | 'miniFridge' | 'bicycle';

/** What they sound like when they crack and burst. */
export type CrashSound = 'glass' | 'sheet' | 'plastic';

export interface CompositeDef {
  /** What it bursts into (about the same total mass); their materials are the composite's own. */
  pieces: ItemId[];
  /** A hit that changes its speed by less than this (m/s) does nothing. A fall from the hands is about 5 to 7. */
  minDv: number;
  /**
   * Energy per kg (J/kg) it takes, above that of `minDv` at each hit, before it bursts. The heavier it is, the slower
   * the player throws it: the washing machine gives in for less.
   */
  toughness: number;
  crash: CrashSound;
}

export const COMPOSITES: Record<CompositeId, CompositeDef> = {
  washingMachine: { pieces: ['crumpledSheet', 'electricMotor', 'drum'], minDv: 6.5, toughness: 5, crash: 'sheet' },
  crtTv: { pieces: ['crumpledSheet', 'trashBag'], minDv: 7.6, toughness: 45, crash: 'glass' },
  officeChair: { pieces: ['plasticChair', 'windowProfile', 'bikeWheel'], minDv: 8.2, toughness: 36, crash: 'plastic' },
  glazedWindow: { pieces: ['windowProfile', 'plank', 'windowProfile'], minDv: 8.2, toughness: 30, crash: 'glass' },
  deskFan: { pieces: ['bikeWheel', 'windowProfile', 'bucket'], minDv: 8.2, toughness: 45, crash: 'sheet' },
  microwave: { pieces: ['crumpledSheet', 'wireCoil'], minDv: 7.6, toughness: 45, crash: 'glass' },
  miniFridge: { pieces: ['crumpledSheet', 'heatCoil', 'trashBag'], minDv: 7, toughness: 18, crash: 'sheet' },
  bicycle: { pieces: ['bikeFrame', 'bikeWheel', 'bikeWheel'], minDv: 8.2, toughness: 40, crash: 'sheet' },
};
export const COMPOSITE_IDS = Object.keys(COMPOSITES) as CompositeId[];

/** Breaking rules. Only what the player threw can break: never a load falling off a vehicle or a belt. */
export const BREAKING = {
  /** Damage of a hit on the breaking block, times this. */
  blockFactor: 3,
  /** Under this share of its toughness left, "nearly broken". */
  nearlyShare: 0.4,
  /** A thrown item can be damaged for this long (s). */
  armedS: 4,
  /** One hit = the largest speed change over this many physics steps; then the next one only after `gapS`. */
  windowSteps: 3,
  minHitDv: 1.5,
  gapS: 0.25,
  /** Pieces: speed away from the middle and upwards (m/s), and share of the item's own speed they keep. */
  burstSpeed: 1.3,
  burstUp: 1.6,
  keepSpeed: 0.12,
  /** Random spin of the pieces (rad/s, full range). */
  burstSpin: 3,
  /** Loads of a new game without any, to learn the basics first. */
  firstLoadsWithout: 2,
};

/** Color of the composites in the interface and the scanner (the materials have theirs). */
export const COMPOSITE_COLOR = 0xb58cff;

/**
 * Breaking block: concrete and steel, by the first unloading dock. Inside the dock's own no-build and no-drive
 * margin, east of the vehicles' bay: it takes no room from the player's layout (nor from existing saves).
 */
export const BREAK_BLOCK = {
  x: 4.6, z: 3.05, w: 1.6, d: 1.3, h: 1.9,
  /** Nothing is built and no robot drives this close around it (m). */
  margin: 0.1,
};
