import type { ItemId } from './items';

/**
 * Composite items (GDD § 5.6): several materials in one object. Binned whole they are a mistake; broken with the
 * sledgehammer, they burst into existing items that are then sorted as usual. Their colliders are in data/items.ts.
 */
export type CompositeId = 'washingMachine' | 'crtTv' | 'officeChair' | 'glazedWindow' | 'deskFan'
  | 'microwave' | 'miniFridge' | 'bicycle';

/** What they sound like when they crack and burst. */
export type CrashSound = 'glass' | 'sheet' | 'plastic';

export interface CompositeDef {
  /** What it bursts into (about the same total mass); their materials are the composite's own. */
  pieces: ItemId[];
  /** Blows of the first sledgehammer it takes to burst (data/hammer.ts); a full charge counts for almost two. */
  toughness: number;
  /** Thrown by hand, a hit that changes its speed by less than this (m/s) does nothing. A fall is about 5 to 7. */
  minDv: number;
  crash: CrashSound;
}

export const COMPOSITES: Record<CompositeId, CompositeDef> = {
  washingMachine: { pieces: ['crumpledSheet', 'electricMotor', 'drum'], toughness: 3.4, minDv: 6.5, crash: 'sheet' },
  crtTv: { pieces: ['crumpledSheet', 'trashBag'], toughness: 2, minDv: 7.6, crash: 'glass' },
  officeChair: { pieces: ['plasticChair', 'windowProfile', 'bikeWheel'], toughness: 1.7, minDv: 8.2, crash: 'plastic' },
  glazedWindow: { pieces: ['windowProfile', 'plank', 'windowProfile'], toughness: 1.15, minDv: 8.2, crash: 'glass' },
  deskFan: { pieces: ['bikeWheel', 'windowProfile', 'bucket'], toughness: 0.9, minDv: 8.2, crash: 'sheet' },
  microwave: { pieces: ['crumpledSheet', 'wireCoil'], toughness: 1.5, minDv: 7.6, crash: 'glass' },
  miniFridge: { pieces: ['crumpledSheet', 'heatCoil', 'trashBag'], toughness: 2.6, minDv: 7, crash: 'sheet' },
  bicycle: { pieces: ['bikeFrame', 'bikeWheel', 'bikeWheel'], toughness: 1.1, minDv: 8.2, crash: 'sheet' },
};
export const COMPOSITE_IDS = Object.keys(COMPOSITES) as CompositeId[];

/** Breaking rules. The hammer breaks; a hard throw by the player only cracks. Never a load falling off a vehicle or a belt. */
export const BREAKING = {
  /** Under this share of its toughness left, "nearly broken". */
  nearlyShare: 0.45,
  /** Hard throw: damage (blows) when it hits at twice the energy of `minDv`, and the share of the toughness it can't pass. */
  throwDamage: 0.5,
  throwMaxShare: 0.7,
  /** A thrown item can be damaged for this long (s). */
  armedS: 4,
  /** One hit = the largest speed change over this many physics steps; then the next one only after `gapS`. */
  windowSteps: 3,
  minHitDv: 1.5,
  gapS: 0.25,
  /** Pieces: speed away from the middle and upwards (m/s), and share of the item's own speed they keep. */
  burstSpeed: 1.4,
  burstUp: 1.9,
  /** Speed added along the blow (m/s), so that the pieces do not land on the player's feet. */
  burstPush: 0.8,
  keepSpeed: 0.12,
  /** Random spin of the pieces (rad/s, full range). */
  burstSpin: 3,
  /** Dismantling premium paid for each item broken by the player or the crusher (€/kg of the item). */
  premiumPerKg: 0.4,
  /** Loads of a new game without any, to learn the basics first. */
  firstLoadsWithout: 2,
};

/** Color of the composites in the interface and the scanner (the materials have theirs). */
export const COMPOSITE_COLOR = 0xb58cff;
