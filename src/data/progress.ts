/** Player progression (GDD § 9.1): the player is a sorting robot who gains experience and installs modules. */

export type SkillId = 'arms' | 'legs' | 'reach' | 'cluster' | 'rhythm' | 'scanner' | 'dealer' | 'welcome' | 'flair';

export interface SkillDef {
  id: SkillId;
  maxLevel: number;
  /** Player level from which it can be installed. */
  fromLevel: number;
}

export const SKILLS: SkillDef[] = [
  { id: 'arms', maxLevel: 3, fromLevel: 2 },
  { id: 'legs', maxLevel: 3, fromLevel: 2 },
  { id: 'cluster', maxLevel: 3, fromLevel: 2 },
  { id: 'reach', maxLevel: 3, fromLevel: 3 },
  { id: 'rhythm', maxLevel: 3, fromLevel: 3 },
  { id: 'scanner', maxLevel: 3, fromLevel: 4 },
  { id: 'welcome', maxLevel: 3, fromLevel: 5 },
  { id: 'dealer', maxLevel: 3, fromLevel: 5 },
  { id: 'flair', maxLevel: 3, fromLevel: 6 },
];

/** What each level of a module adds. */
export const SKILL_EFFECT = {
  /** Arms: throw impulse and carry force +15 %, and this share of the heavy-load slowdown removed. */
  armsForce: 0.15,
  armsSlowdown: 0.2,
  /** Legs: walking and sprint speed. */
  legsSpeed: 0.08,
  /** Reach (m) of the magnetic grip. */
  reachM: 1.3,
  /** Extra same-material items held at once, per level, up to this total mass (kg). */
  clusterItems: 1,
  clusterMaxKg: 40,
  /** Combo window (s). */
  rhythmS: 2,
  /** Scanner: radius (m) at level 1, added per level. */
  scannerBaseM: 9,
  scannerStepM: 5,
  /** Sale prices, entry fees and chance of a rare find, per level. */
  dealerPrice: 0.03,
  welcomeFee: 0.05,
  flairChance: 0.3,
};

/** Scanner pulse: how long the marks stay (s), and the wait before the next one (s, real). */
export const SCANNER = { showS: 6, cooldownS: 9, finds: 0xffd447 };

export const XP = {
  /**
   * XP to go from level `n` to the next: first × n^power. A module must feel earned: about one every day or two
   * at first, then one every four or five days (an average player: level 5 after a week, 10 after a month).
   */
  first: 200,
  power: 1.3,
  /** Curve of the saves from before (first level, growth per level): they keep their level. */
  oldCurve: { first: 100, growth: 1.2 },
  /** Item sorted by hand into the right container: base + per kg. */
  itemBase: 1.5,
  itemPerKg: 0.08,
  /** Multiplier per step of combo, capped. */
  comboStep: 0.05,
  comboMax: 2,
  /** Throws landing right from at least this far (m): this much XP per meter. */
  longThrowM: 5,
  longThrowPerM: 0.4,
  /** Composite item broken by the player (its pieces are then sorted as usual), and in a single hit. */
  breakItem: 3,
  cleanBreak: 3,
  /** The rest of the job counts too, so that a big automated center keeps the player growing. */
  clientServed: 3,
  perEuroSold: 0.03,
  dayCleared: 40,
};

/** Combo: right deposits by hand chain up when they follow each other within this time (s). */
export const COMBO = {
  windowS: 8,
  /** Every this many in a row, a cash bonus: this much × the tier. */
  every: 10,
  bonusEur: 2,
  /** Highest tier paid. */
  maxTier: 5,
};

/** Lifetime counters shown and used by the challenges. */
export type StatId =
  | 'sorted' | 'sortedKg' | 'wasteSorted' | 'bestCombo' | 'bestThrow' | 'soldEur' | 'cleanDays' | 'bestStreak'
  | 'clients' | 'finds' | 'contracts' | 'perfectDays' | 'broken' | 'refinedKg' | 'pours' | 'orders';

export interface MilestoneDef {
  id: string;
  stat: StatId;
  target: number;
  xp: number;
  eur: number;
}

const tiers = (stat: StatId, rows: [number, number, number][]): MilestoneDef[] =>
  rows.map(([target, xp, eur]) => ({ id: `${stat}-${target}`, stat, target, xp, eur }));

/** Challenges (GDD § 9.1): a target on a lifetime counter, paid once. */
export const MILESTONES: MilestoneDef[] = [
  ...tiers('sorted', [[50, 20, 30], [250, 60, 80], [1000, 150, 200], [4000, 400, 500]]),
  ...tiers('sortedKg', [[500, 20, 30], [3000, 80, 100], [15000, 250, 300]]),
  ...tiers('bestCombo', [[5, 20, 0], [15, 40, 40], [30, 100, 100], [60, 250, 250]]),
  ...tiers('bestThrow', [[8, 20, 0], [12, 60, 50], [18, 180, 150]]),
  ...tiers('broken', [[5, 20, 0], [40, 80, 100], [200, 250, 300]]),
  ...tiers('cleanDays', [[1, 20, 0], [7, 100, 100], [25, 300, 400]]),
  ...tiers('bestStreak', [[3, 40, 50], [10, 200, 250]]),
  ...tiers('perfectDays', [[1, 40, 50], [10, 250, 300]]),
  ...tiers('soldEur', [[1000, 30, 0], [10000, 150, 200], [50000, 500, 1000]]),
  ...tiers('clients', [[20, 20, 0], [150, 120, 150]]),
  ...tiers('finds', [[1, 20, 0], [6, 100, 150], [16, 750, 2000]]),
  ...tiers('contracts', [[1, 30, 0], [10, 200, 300]]),
  ...tiers('refinedKg', [[200, 60, 0], [5000, 250, 500], [40000, 800, 3000]]),
  ...tiers('pours', [[1, 40, 0], [25, 200, 300], [120, 500, 1000]]),
  ...tiers('orders', [[1, 40, 0], [12, 300, 800]]),
];

/** Grade of a day, from a score out of 100 (GDD § 3.2). */
export const GRADE = {
  /** Points: site cleared; no sorting error (falls to 0 at `errorShareZero` of the items); time left at clearing. */
  cleared: 55,
  accuracy: 30,
  errorShareZero: 0.12,
  early: 15,
  /** Game minutes left at clearing for the full "early" points. */
  earlyFullMin: 90,
  /** Minimum score per grade, best first, and its XP. */
  steps: [
    { grade: 'S', min: 92, xp: 80 },
    { grade: 'A', min: 80, xp: 45 },
    { grade: 'B', min: 60, xp: 25 },
    { grade: 'C', min: 25, xp: 10 },
    { grade: 'D', min: 0, xp: 0 },
  ] as const,
};
export type Grade = (typeof GRADE.steps)[number]['grade'];

/** Guided first steps, in order (GDD § 3.5). XP for each, and a starting gift at the end. */
export const TUTORIAL = {
  steps: ['grab', 'metal', 'waste', 'throw', 'combo', 'module', 'sell', 'clear'] as const,
  xp: 15,
  giftEur: 100,
  /** Throw distance (m) and combo that validate their steps. */
  throwM: 4,
  combo: 3,
};
export type TutorialStep = (typeof TUTORIAL.steps)[number];
