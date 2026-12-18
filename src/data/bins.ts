import type { MaterialId } from './materials';

/** Recycling bins (GDD § 5.3). The landfill is handled separately. */
export interface BinDef {
  id: string;
  /** The material this bin is meant for. */
  accepts: MaterialId;
  /** Max mass (kg). A full bin refuses items (GDD § 5.3): sell to empty it. */
  capacityKg: number;
}

export const BIN_DEFS: BinDef[] = [
  { id: 'bin-steel', accepts: 'steel', capacityKg: 1200 },
  { id: 'bin-aluminium', accepts: 'aluminium', capacityKg: 500 },
  { id: 'bin-copper', accepts: 'copper', capacityKg: 250 },
];

export const CONTAINERS = {
  /** Purity penalty: multiplier = max(0, 1 - factor × incorrect share). */
  purityPenaltyFactor: 2,
  /** Landfill cost per kg (€), billed at the evening report. */
  landfillCostPerKg: 0.08,
  /** An item must stay inside a container this long (s) before it is counted and removed. */
  depositDelayS: 0.35,
  /** "+X kg" popup: duration (s) and rise (m). */
  popupDurationS: 1.3,
  popupRiseM: 0.9,
};
