import type { CategoryId, VehicleKind } from './economy';

/**
 * Shop (GDD § 8.4): equipment removes a chore; expansions bring more clients and new waste (§ 8.1),
 * for when the player clears the days too easily.
 */

export type UpgradeId =
  | 'ads' | 'pros' | 'dropoffs' | 'demolition' | 'cables'
  | 'tablet' | 'binSize' | 'extraBin' | 'zone' | 'trolley' | 'pad' | 'intercom' | 'agent'
  | 'dock2' | 'collect' | 'heavySledge' | 'hydroSledge';

export interface UpgradeDef {
  id: UpgradeId;
  /** 'growth': more work and more income; 'gear': makes the work easier. */
  group: 'growth' | 'gear';
  /** Price of each level (€); the number of levels is the length. */
  prices: number[];
  /** Only for sale once this one is bought. */
  requires?: UpgradeId;
  /** Clients added to each day, per level. */
  clients?: number;
  /** Vehicles and loads that start coming. */
  vehicles?: VehicleKind[];
  categories?: CategoryId[];
}

export const UPGRADES: UpgradeDef[] = [
  { id: 'ads', group: 'growth', prices: [300, 650, 1100], clients: 2 },
  { id: 'pros', group: 'growth', prices: [500], clients: 1, vehicles: ['van', 'flatbed'] },
  { id: 'dropoffs', group: 'growth', prices: [600], clients: 1, vehicles: ['hookTruck'] },
  { id: 'demolition', group: 'growth', prices: [900], requires: 'pros', clients: 1, vehicles: ['dumpTruck'], categories: ['demolition'] },
  { id: 'cables', group: 'growth', prices: [1000], requires: 'pros', clients: 1, categories: ['cables'] },
  { id: 'dock2', group: 'growth', prices: [3500], requires: 'pros', clients: 3 },
  { id: 'tablet', group: 'gear', prices: [450] },
  { id: 'binSize', group: 'gear', prices: [350, 700] },
  { id: 'extraBin', group: 'gear', prices: [600, 900, 1200, 1500] },
  { id: 'zone', group: 'gear', prices: [400] },
  { id: 'trolley', group: 'gear', prices: [300] },
  { id: 'heavySledge', group: 'gear', prices: [280] },
  { id: 'hydroSledge', group: 'gear', prices: [1100], requires: 'heavySledge' },
  { id: 'pad', group: 'gear', prices: [700], requires: 'dropoffs' },
  { id: 'intercom', group: 'gear', prices: [350] },
  { id: 'agent', group: 'gear', prices: [900], requires: 'intercom' },
  { id: 'collect', group: 'gear', prices: [1200], requires: 'pros' },
];

export const SHOP = {
  /** Given back for the shelter, which the game no longer has (€). */
  shelterRefund: 800,
  /** Bin capacity × (1 + this × level). */
  binSizeStep: 0.5,
  /** Unloading-zone saturation threshold (kg) with the bigger zone. */
  zoneBigKg: 700,
  /** Player speed factor at max carry mass with the trolley (instead of CARRY.minSpeedFactor). */
  trolleyMinSpeedFactor: 0.78,
};
