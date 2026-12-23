import type { UpgradeId } from './shop';

/** Sledgehammer (GDD § 5.6 and § 9): the player's tool to break composite items. Toughness is in data/composites.ts. */

export type HammerTier = 'basic' | 'heavy' | 'hydraulic';

export interface HammerDef {
  /** Damage of a plain blow, in "blows" (the unit of `CompositeDef.toughness`). */
  power: number;
  /** Duration of the wind-up and of the recovery, times this. */
  slow: number;
  /** Shock wave: composites within this distance (m) of the hit take this share of the damage; the rest is shaken. */
  areaM: number;
  areaShare: number;
  /** The upgrade that gives it (none: owned from the start). */
  upgrade?: UpgradeId;
}

/** Best last: the player holds the best one bought. */
export const HAMMERS: Record<HammerTier, HammerDef> = {
  basic: { power: 1, slow: 1, areaM: 0, areaShare: 0 },
  heavy: { power: 1.5, slow: 1.08, areaM: 0, areaShare: 0, upgrade: 'heavySledge' },
  hydraulic: { power: 2.5, slow: 1, areaM: 1.4, areaShare: 0.5, upgrade: 'hydroSledge' },
};
export const HAMMER_TIERS = Object.keys(HAMMERS) as HammerTier[];

export const HAMMER = {
  /** Length of the handle, butt to head (m). */
  length: 0.82,
  /** Distance from the eyes that a blow reaches (m), and the radius of the aim help around the exact aim. */
  reach: 2.4,
  assistM: 0.16,
  /** Player speed × this with the hammer out. */
  speedFactor: 0.92,
  /** Time to take it out (s): no blow before. */
  drawS: 0.22,

  /** Plain blow (left button): wind-up, strike, recovery (s). Held, the blows follow each other. */
  windupS: 0.24,
  strikeS: 0.1,
  recoverS: 0.28,
  /** Share of the recovery needed before the next blow of a chain. */
  chainAt: 0.7,

  /** Heavy overhead blow (right button held): time to raise the hammer, and to the full charge (s). */
  raiseS: 0.28,
  chargeS: 0.75,
  /** Let go within this time after the full charge: a perfect blow (s). Later, it is only a full one. */
  perfectS: 0.22,
  heavyStrikeS: 0.12,
  heavyRecoverS: 0.42,
  /** Damage of a fully charged blow, times this; a perfect one, times this again. */
  heavyPower: 1.9,
  perfectPower: 1.2,

  /** The hammer stops dead on what it hits (s): plain, heavy, and when the item bursts. */
  stopS: 0.045,
  heavyStopS: 0.075,
  burstStopS: 0.09,

  /** Ordinary items: impulse of a plain blow (N·s), speed limits (m/s), share going up, random spin (rad/s). */
  knockNs: 42,
  knockMax: 6.5,
  knockUp: 0.35,
  knockSpin: 5,
  /** Composites that hold: they barely move (m/s). */
  holdSpeed: 0.7,
  /** What the shock wave shakes: times this. */
  shakeShare: 0.35,

  /** The keys stay on screen until this many blows have landed. */
  learnBlows: 6,

  /** Camera kick (degrees down, for a plain blow), how much a heavy one adds, spring back (1/s). */
  kickDeg: 1.1,
  kickHeavy: 1.1,
  kickRate: 13,
};

/** Chips and sparks (render/debris.ts). */
export const DEBRIS = {
  chips: 150,
  sparks: 60,
  crack: 7,
  burst: 26,
  hitSparks: 9,
  lifeS: 1.1,
  sparkLifeS: 0.28,
  speed: 3.4,
  sparkSpeed: 6,
  sizeM: [0.018, 0.05] as [number, number],
  sparkColor: 0xffc65a,
};
