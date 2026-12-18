import type { CategoryId, VehicleKind } from './economy';
import type { MaterialId } from './materials';

/** Reputation (GDD § 8.1): 0..100 in 5 tiers. */
export const REPUTATION = {
  max: 100,
  start: 0,
  /** Points gained or lost. */
  served: 1,
  clientLeft: -1,
  dropoffOnTime: 3,
  /** Late drop-off: −(this × lateness share), at least −1; a container taken back full costs the whole amount. */
  dropoffLateMax: 3,
  objective: 2,
  /** Each evening with an impact above the fine threshold. */
  highImpact: -3,
};

export interface Tier {
  /** Reputation needed. */
  at: number;
  /** Newly available vehicles and load categories from this tier on. */
  vehicles: VehicleKind[];
  categories: CategoryId[];
  /** Delay between arrivals × this. */
  intervalFactor: number;
  /** Hook-lift trucks' arrival weight × this. */
  hookWeightFactor: number;
  /** Objective cash rewards × this. */
  rewardFactor: number;
  /** Time given to empty a dropped container × this (the better known, the more demanding the clients). */
  dropoffDelayFactor: number;
}

/** Tiers (GDD § 8.1): bigger vehicles, new loads, more arrivals, better rewards. Index = level − 1. */
export const TIERS: Tier[] = [
  { at: 0, vehicles: ['car', 'carTrailer', 'hookTruck'], categories: ['toutVenant', 'encombrants', 'ferraille'], intervalFactor: 1, hookWeightFactor: 0.5, rewardFactor: 1, dropoffDelayFactor: 1 },
  { at: 15, vehicles: ['van'], categories: ['demolition'], intervalFactor: 0.92, hookWeightFactor: 1, rewardFactor: 1.25, dropoffDelayFactor: 0.9 },
  { at: 35, vehicles: ['dumpTruck'], categories: ['cables'], intervalFactor: 0.85, hookWeightFactor: 1.3, rewardFactor: 1.5, dropoffDelayFactor: 0.8 },
  { at: 60, vehicles: [], categories: [], intervalFactor: 0.78, hookWeightFactor: 1.5, rewardFactor: 1.75, dropoffDelayFactor: 0.72 },
  { at: 85, vehicles: [], categories: [], intervalFactor: 0.7, hookWeightFactor: 1.6, rewardFactor: 2, dropoffDelayFactor: 0.65 },
];

export type ObjectiveKind = 'serve' | 'sell' | 'noErrors' | 'rate' | 'dropoffsOnTime' | 'fees' | 'process';

export interface ObjectiveDef {
  kind: ObjectiveKind;
  /** Relative draw weight. */
  weight: number;
  /** Target per level (index = level − 1). For `rate`: percent; for `sell`: kg, see `sellKg`. */
  target: number[];
  /** Judged only at closing (otherwise completed as soon as the target is reached). */
  final: boolean;
}

/** Daily objectives (GDD § 8.2): 3 drawn each morning, all different. */
export const OBJECTIVES = {
  perDay: 3,
  /** Cash reward (€) before the tier's factor. */
  reward: 40,
  /** `noErrors` and `rate` need at least this much sorted (kg) to count. */
  minProcessedKg: 150,
  defs: [
    { kind: 'serve', weight: 1, target: [4, 5, 6, 7, 8], final: false },
    { kind: 'sell', weight: 1, target: [1, 1.5, 2, 2.5, 3], final: false },
    { kind: 'noErrors', weight: 0.8, target: [0, 0, 0, 0, 0], final: true },
    { kind: 'rate', weight: 0.8, target: [40, 45, 50, 55, 60], final: true },
    { kind: 'dropoffsOnTime', weight: 0.8, target: [1, 1, 2, 2, 3], final: false },
    { kind: 'fees', weight: 1, target: [100, 150, 220, 300, 400], final: false },
    { kind: 'process', weight: 1, target: [400, 600, 900, 1200, 1500], final: false },
  ] as ObjectiveDef[],
  /** `sell`: kg of the drawn material per target unit. */
  sellKg: { steel: 300, aluminium: 80, copper: 25 } as Partial<Record<MaterialId, number>>,
};
