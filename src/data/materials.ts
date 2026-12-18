/** Materials (GDD § 5.1). Prices in €/kg. Waste is not sold: its disposal cost is CONTAINERS.landfillCostPerKg. */
export type MaterialId = 'steel' | 'aluminium' | 'copper' | 'waste';

export interface MaterialDef {
  id: MaterialId;
  /** Base resale price in €/kg (0 = not sellable). */
  basePricePerKg: number;
  /** Display color, shared by items and bins (GDD § 10). */
  color: number;
}

export const MATERIALS: Record<MaterialId, MaterialDef> = {
  steel: { id: 'steel', basePricePerKg: 0.2, color: 0x6f7f95 },
  aluminium: { id: 'aluminium', basePricePerKg: 1.0, color: 0xd3d7de },
  copper: { id: 'copper', basePricePerKg: 6.0, color: 0xc8743a },
  waste: { id: 'waste', basePricePerKg: 0, color: 0x4a3b2e },
};

export const MATERIAL_IDS: MaterialId[] = ['steel', 'aluminium', 'copper', 'waste'];
