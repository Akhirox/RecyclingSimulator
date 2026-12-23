import type { MaterialId } from './materials';

/** Contracts over several days (GDD § 4.4): a target to reach, a deadline, a reward. */

export type ContractKind = 'deliver' | 'clean' | 'handSort';

export const CONTRACTS = {
  /** First day with offers, offers shown each morning, contracts running at once. */
  fromDay: 2,
  offers: 3,
  maxActive: 2,
  kindWeights: { deliver: 6, clean: 2, handSort: 2 } as Record<ContractKind, number>,
  deliver: {
    materials: { steel: 4, aluminium: 3, copper: 3 } as Partial<Record<MaterialId, number>>,
    /** Kilograms sold per day by a starting center, when there is no history yet. */
    startKgPerDay: { steel: 90, aluminium: 25, copper: 7, waste: 0 } as Record<MaterialId, number>,
    days: [2, 4] as [number, number],
    /** Target = usual kg per day × days × this. */
    effort: [0.75, 1.25] as [number, number],
    roundKg: { steel: 10, aluminium: 5, copper: 1, waste: 1 } as Record<MaterialId, number>,
    /** Only bins at least this pure count. */
    minPurity: [0.8, 0.95] as [number, number],
    /** Reward = share of the goods' value at the base price, plus a fixed part. */
    rewardShare: 0.45,
    rewardBase: 40,
  },
  clean: { days: [2, 4] as [number, number], rewardPerDay: 60 },
  handSort: { days: [1, 3] as [number, number], perDay: [45, 80] as [number, number], rewardPerItem: 0.8 },
  /** XP = reward € × this. */
  xpPerEur: 0.7,
  /** Names of the customers (fr.contracts.clients). */
  clientCount: 8,
};
