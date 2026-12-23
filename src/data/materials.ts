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
  steel: { id: 'steel', basePricePerKg: 0.25, color: 0x6d8bb0 },
  aluminium: { id: 'aluminium', basePricePerKg: 1.0, color: 0xdbe1e8 },
  copper: { id: 'copper', basePricePerKg: 6.0, color: 0xe57a2e },
  waste: { id: 'waste', basePricePerKg: 0, color: 0x7d5b3d },
};

export const MATERIAL_IDS: MaterialId[] = ['steel', 'aluminium', 'copper', 'waste'];

/**
 * A surface of the sculpted models (render/sculpt.ts): every vertex carries one, so a whole model is a single mesh.
 * Metals keep a moderate metalness on purpose: a true mirror only shows the sky and the dark ground, and steel,
 * aluminium and copper then all read as black from a few meters away.
 */
export interface Paint {
  color: number;
  /** Roughness and metalness, 0..1. */
  rough: number;
  metal: number;
  /** Own light, 0..1 (lamps, screens). */
  glow?: number;
  /** Wear, 0..1: share of the paint chipped down to rust. Negative: grime blotches, no chips (fabric, plastic…). */
  wear?: number;
}

const p = (color: number, rough: number, metal: number, wear = 0, glow = 0): Paint => ({ color, rough, metal, wear, glow });

/** The palette of the models. Color code of the materials (GDD § 5.1): steel blue-grey, aluminium silver, copper orange. */
export const PAINTS = {
  steel: p(0x7d95b3, 0.45, 0.35, 0.35),
  steelLight: p(0xa0b3ca, 0.36, 0.45, 0.12),
  steelDark: p(0x586f8b, 0.5, 0.35, 0.3),
  rust: p(0x9a5a38, 0.9, 0.05, -0.5),
  alu: p(0xe4eaf0, 0.28, 0.5),
  aluDark: p(0xb4bfca, 0.36, 0.5),
  aluBright: p(0xf8fbff, 0.2, 0.55),
  copper: p(0xf5822f, 0.28, 0.45),
  copperLight: p(0xffa04e, 0.22, 0.5),
  copperDark: p(0xc05a1e, 0.4, 0.4),
  verdigris: p(0x5fae93, 0.8, 0.05, -0.4),
  brass: p(0xe9b740, 0.25, 0.55),
  brassDark: p(0xb07f24, 0.36, 0.5),
  gold: p(0xffbf3a, 0.17, 0.6),
  goldDark: p(0xcf8226, 0.28, 0.55),
  silver: p(0xeef2f8, 0.16, 0.6),
  chrome: p(0xd6dde6, 0.12, 0.7),
  rubber: p(0x4b4540, 0.9, 0, -0.5),
  rubberLight: p(0x6a625a, 0.95, 0, -0.4),
  iron: p(0x3f454d, 0.55, 0.3, -0.2),
  black: p(0x2a2b30, 0.45, 0.1),
  wood: p(0xb98450, 0.75, 0, -0.6),
  woodDark: p(0x82552f, 0.7, 0, -0.5),
  woodPale: p(0xddb27a, 0.8, 0, -0.5),
  walnut: p(0x7a4524, 0.3, 0.05, -0.3),
  cardboard: p(0xcc9c62, 0.95, 0, -0.35),
  tape: p(0xe6d3a4, 0.4, 0),
  cream: p(0xf3ead6, 0.8, 0, -0.35),
  white: p(0xf6f4ee, 0.45, 0),
  glass: p(0x24394a, 0.05, 0.6),
  lamp: p(0xfff3cf, 0.2, 0.1, 0, 0.55),
  tail: p(0xe0301e, 0.25, 0.1, 0, 0.25),
  amber: p(0xffa21f, 0.3, 0.1, 0, 0.5),
} satisfies Record<string, Paint>;
export type PaintId = keyof typeof PAINTS;

/** Shader values of the sculpted models: chips of the paint, grain, and a little light of their own in the shade. */
export const SCULPT = {
  rustColor: 0x8d5636,
  /** Repeats per meter of the detail map (blotches and chips, then fine grain). */
  detailScale: 1.3,
  grainScale: 5.5,
  grain: 0.16,
  blotch: 0.2,
  /** Share of a surface's color added as light, so that nothing turns black in the shade. */
  lift: 0.1,
  /** Faces turned to the ground are darkened by this share (cheap ambient occlusion). */
  underside: 0.3,
};
