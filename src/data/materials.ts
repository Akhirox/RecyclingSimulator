/** Materials (GDD § 5.1). Prices in €/kg. Waste is not sold: its disposal cost is CONTAINERS.landfillCostPerKg. */
export type MaterialId = 'steel' | 'aluminium' | 'copper' | 'waste';

export interface MaterialDef {
  id: MaterialId;
  /** Base resale price in €/kg (0 = not sellable). */
  basePricePerKg: number;
  /** Display color, shared by items and bins (GDD § 10). */
  color: number;
  /** Look of the items: painted/rusty steel, bare shiny metal, or dull matter. */
  finish: { roughness: number; metalness: number; worn: boolean };
}

export const MATERIALS: Record<MaterialId, MaterialDef> = {
  steel: { id: 'steel', basePricePerKg: 0.25, color: 0x6f7f95, finish: { roughness: 0.55, metalness: 0.45, worn: true } },
  aluminium: { id: 'aluminium', basePricePerKg: 1.0, color: 0xd3d7de, finish: { roughness: 0.3, metalness: 0.85, worn: false } },
  copper: { id: 'copper', basePricePerKg: 6.0, color: 0xc8743a, finish: { roughness: 0.32, metalness: 0.9, worn: false } },
  waste: { id: 'waste', basePricePerKg: 0, color: 0x4a3b2e, finish: { roughness: 0.85, metalness: 0, worn: false } },
};

export const MATERIAL_IDS: MaterialId[] = ['steel', 'aluminium', 'copper', 'waste'];
