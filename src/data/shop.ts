/** Evening shop (GDD § 8.4): each upgrade removes a chore the player really feels. */

export type UpgradeId = 'tablet' | 'binSize' | 'extraBin' | 'zone' | 'trolley' | 'billboard' | 'shelter' | 'pad';

export interface UpgradeDef {
  id: UpgradeId;
  /** Price of each level (€); the number of levels is the length. */
  prices: number[];
}

export const UPGRADES: UpgradeDef[] = [
  { id: 'tablet', prices: [450] },
  { id: 'binSize', prices: [350, 700] },
  { id: 'extraBin', prices: [600, 900] },
  { id: 'zone', prices: [400] },
  { id: 'trolley', prices: [300] },
  { id: 'billboard', prices: [500] },
  { id: 'pad', prices: [700] },
  { id: 'shelter', prices: [800] },
];

export const SHOP = {
  /** Bin capacity × (1 + this × level). */
  binSizeStep: 0.5,
  /** Unloading-zone saturation threshold (kg) with the bigger zone. */
  zoneBigKg: 700,
  /** Player speed factor at max carry mass with the trolley (instead of CARRY.minSpeedFactor). */
  trolleyMinSpeedFactor: 0.78,
  /** Arrivals × this with the billboard (delay ÷ 1.2). */
  billboardArrivalBoost: 1.2,
};
