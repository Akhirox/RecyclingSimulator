/** Rare finds hidden in the clients' waste (GDD § 5.5). */

export type FindId =
  | 'goldenGnome' | 'vintageRadio' | 'gramophone' | 'cuckooClock' | 'toyRobot' | 'rocketToy' | 'divingHelmet' | 'typewriter'
  | 'arcadeCabinet' | 'trophyCup' | 'oldCamera' | 'musicBox' | 'sewingMachine' | 'globe' | 'crown' | 'ammonite';

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';

export const RARITIES: Record<Rarity, { weight: number; value: number; xp: number; color: number }> = {
  common: { weight: 52, value: 40, xp: 40, color: 0xb9c6d2 },
  rare: { weight: 30, value: 90, xp: 90, color: 0x5fc8ff },
  epic: { weight: 14, value: 220, xp: 200, color: 0xc58bff },
  legendary: { weight: 4, value: 600, xp: 500, color: 0xffc93c },
};

export const FINDS: { id: FindId; rarity: Rarity }[] = [
  { id: 'vintageRadio', rarity: 'common' },
  { id: 'oldCamera', rarity: 'common' },
  { id: 'globe', rarity: 'common' },
  { id: 'typewriter', rarity: 'common' },
  { id: 'sewingMachine', rarity: 'common' },
  { id: 'rocketToy', rarity: 'common' },
  { id: 'toyRobot', rarity: 'rare' },
  { id: 'musicBox', rarity: 'rare' },
  { id: 'cuckooClock', rarity: 'rare' },
  { id: 'trophyCup', rarity: 'rare' },
  { id: 'gramophone', rarity: 'rare' },
  { id: 'ammonite', rarity: 'epic' },
  { id: 'divingHelmet', rarity: 'epic' },
  { id: 'arcadeCabinet', rarity: 'epic' },
  { id: 'crown', rarity: 'legendary' },
  { id: 'goldenGnome', rarity: 'legendary' },
];

export const FIND_RULES = {
  /** Chance that a client's load hides one; each load without raises the next chance (until one shows up). */
  baseChance: 0.1,
  pityStep: 0.035,
  /** Never before this many loads in a new game, always at this one: the first find is part of the discovery. */
  firstAtLoad: 5,
  /** A find that ends up in a bin or the landfill is damaged: sold for this share of its value, not collected. */
  damagedFactor: 0.3,
  /** Each find on display attracts visitors: entry fees +1 %. */
  feePerFind: 0.01,
};
