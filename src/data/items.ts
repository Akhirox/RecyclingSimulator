import type { MaterialId } from './materials';

/**
 * Item shapes are assemblies of primitives (GDD § 5.2). Each part is both a mesh and a collider.
 * Cylinders and tori are along/around the local Y axis (three.js and Rapier convention).
 * Sizes in meters, rotations in degrees.
 */
export type PartShape =
  | { kind: 'box'; w: number; h: number; d: number }
  | { kind: 'cylinder'; r: number; h: number; segments?: number; open?: boolean }
  /** Visual torus; its collider is a cylinder enclosing it. Lies flat in the XZ plane. */
  | { kind: 'torus'; r: number; tube: number }
  /** Lumpy blob (bags): dodecahedron scaled per axis; collider is a cuboid of the same extents. */
  | { kind: 'blob'; rx: number; ry: number; rz: number };

/** Surface of a part when it isn't the item's material (a wooden flange, a rubber tyre, a fabric cover…). */
export type ItemLook = 'rubber' | 'wood' | 'fabric' | 'plastic' | 'cardboard' | 'dark';

export interface ItemPart {
  shape: PartShape;
  pos?: [number, number, number];
  rotDeg?: [number, number, number];
  /** Multiplies the material color (0.6 = darker, 1.2 = lighter). Default 1. */
  shade?: number;
  /** Other surface for this part, with its own color. */
  look?: ItemLook;
  color?: number;
  /** Collider only (the visible shape is drawn by `visual` parts). */
  hidden?: boolean;
}

export type ItemId =
  | 'beam' | 'crumpledSheet' | 'drum' | 'bikeWheel'
  | 'rim' | 'canBag' | 'windowProfile'
  | 'cableReel' | 'copperPipe'
  | 'trashBag' | 'tire' | 'plank'
  | 'radiator' | 'cookingPot' | 'toolbox' | 'scaffoldTube'
  | 'ladder' | 'gardenChair'
  | 'hotWaterTank' | 'wireCoil'
  | 'mattress' | 'plasticChair' | 'cardboardBox' | 'bucket' | 'carpetRoll'
  | 'pallet' | 'woodenChair' | 'rubbleBag' | 'pvcPipe' | 'sofa'
  | 'barbecue' | 'fencePanel' | 'bikeFrame' | 'electricMotor';

export interface ItemDef {
  id: ItemId;
  material: MaterialId;
  massKg: number;
  parts: ItemPart[];
  /** Details drawn but not simulated (no collider, no mass). */
  visual?: ItemPart[];
  /** Continuous collision detection for thin or small items, so they do not tunnel through walls. */
  ccd?: boolean;
  /**
   * Angular damping override for round items: Rapier has no rolling resistance,
   * so drums and reels lying on their side would roll forever.
   */
  angularDamping?: number;
  /** A rare find (GDD § 5.5): never sorted, the player keeps it. */
  find?: true;
  /** Optional color override (e.g. wood planks still use the "waste" family but a lighter brown). */
  color?: number;
}

/** Angular damping of round items (they would roll forever otherwise). */
const ROLLING_DAMPING = 2.5;

export const ITEMS: Record<ItemId, ItemDef> = {
  // --- Steel ---
  beam: {
    id: 'beam', material: 'steel', massKg: 25,
    parts: [
      { shape: { kind: 'box', w: 1.6, h: 0.04, d: 0.2 }, pos: [0, 0.1, 0] },
      { shape: { kind: 'box', w: 1.6, h: 0.04, d: 0.2 }, pos: [0, -0.1, 0] },
      { shape: { kind: 'box', w: 1.6, h: 0.16, d: 0.04 }, shade: 0.85 },
    ],
  },
  crumpledSheet: {
    id: 'crumpledSheet', material: 'steel', massKg: 8, ccd: true,
    parts: [
      { shape: { kind: 'box', w: 0.5, h: 0.03, d: 0.7 }, pos: [-0.22, 0, 0], rotDeg: [0, 0, 18] },
      { shape: { kind: 'box', w: 0.5, h: 0.03, d: 0.7 }, pos: [0.22, 0, 0], rotDeg: [6, 0, -14], shade: 1.1 },
    ],
  },
  drum: {
    id: 'drum', material: 'steel', massKg: 4, angularDamping: ROLLING_DAMPING,
    parts: [
      { shape: { kind: 'cylinder', r: 0.2, h: 0.5, segments: 10 } },
      { shape: { kind: 'cylinder', r: 0.215, h: 0.03, segments: 10 }, pos: [0, 0.18, 0], shade: 0.8 },
      { shape: { kind: 'cylinder', r: 0.215, h: 0.03, segments: 10 }, pos: [0, -0.18, 0], shade: 0.8 },
    ],
    visual: [
      { shape: { kind: 'torus', r: 0.2, tube: 0.012 }, pos: [0, 0.06, 0], shade: 0.85 },
      { shape: { kind: 'torus', r: 0.2, tube: 0.012 }, pos: [0, -0.06, 0], shade: 0.85 },
      { shape: { kind: 'cylinder', r: 0.17, h: 0.01, segments: 16 }, pos: [0, 0.252, 0], shade: 0.9 },
      { shape: { kind: 'cylinder', r: 0.03, h: 0.03, segments: 8 }, pos: [0.1, 0.265, 0], look: 'dark' },
    ],
  },
  bikeWheel: {
    id: 'bikeWheel', material: 'steel', massKg: 2, angularDamping: ROLLING_DAMPING, ccd: true,
    parts: [
      { shape: { kind: 'torus', r: 0.32, tube: 0.025 }, rotDeg: [90, 0, 0] },
      { shape: { kind: 'cylinder', r: 0.04, h: 0.1, segments: 8 }, rotDeg: [90, 0, 0], shade: 0.7 },
      { shape: { kind: 'box', w: 0.62, h: 0.012, d: 0.012 }, shade: 1.2 },
      { shape: { kind: 'box', w: 0.62, h: 0.012, d: 0.012 }, rotDeg: [0, 0, 60], shade: 1.2 },
      { shape: { kind: 'box', w: 0.62, h: 0.012, d: 0.012 }, rotDeg: [0, 0, 120], shade: 1.2 },
    ],
    visual: [
      { shape: { kind: 'torus', r: 0.335, tube: 0.03 }, rotDeg: [90, 0, 0], look: 'rubber' },
      { shape: { kind: 'box', w: 0.62, h: 0.008, d: 0.008 }, rotDeg: [0, 0, 30], shade: 1.2 },
      { shape: { kind: 'box', w: 0.62, h: 0.008, d: 0.008 }, rotDeg: [0, 0, 90], shade: 1.2 },
      { shape: { kind: 'box', w: 0.62, h: 0.008, d: 0.008 }, rotDeg: [0, 0, 150], shade: 1.2 },
    ],
  },

  // --- Aluminium ---
  rim: {
    id: 'rim', material: 'aluminium', massKg: 9, angularDamping: ROLLING_DAMPING,
    parts: [
      { shape: { kind: 'cylinder', r: 0.26, h: 0.2, segments: 12, open: true } },
      { shape: { kind: 'cylinder', r: 0.24, h: 0.03, segments: 12 }, shade: 0.85 },
      { shape: { kind: 'cylinder', r: 0.06, h: 0.08, segments: 8 }, shade: 0.7 },
    ],
    visual: [
      { shape: { kind: 'box', w: 0.42, h: 0.03, d: 0.05 }, pos: [0, 0.03, 0], shade: 1.1 },
      { shape: { kind: 'box', w: 0.42, h: 0.03, d: 0.05 }, pos: [0, 0.03, 0], rotDeg: [0, 72, 0], shade: 1.1 },
      { shape: { kind: 'box', w: 0.42, h: 0.03, d: 0.05 }, pos: [0, 0.03, 0], rotDeg: [0, 144, 0], shade: 1.1 },
      { shape: { kind: 'torus', r: 0.255, tube: 0.015 }, pos: [0, 0.1, 0], shade: 1.15 },
    ],
  },
  canBag: {
    id: 'canBag', material: 'aluminium', massKg: 5, angularDamping: ROLLING_DAMPING,
    parts: [
      { shape: { kind: 'blob', rx: 0.3, ry: 0.28, rz: 0.26 }, shade: 0.95 },
      { shape: { kind: 'cylinder', r: 0.04, h: 0.12, segments: 6 }, pos: [0, 0.3, 0], shade: 0.8 },
    ],
    visual: [
      { shape: { kind: 'cylinder', r: 0.033, h: 0.12, segments: 12 }, pos: [0.12, 0.2, 0.08], rotDeg: [30, 0, 20], color: 0xc0392b },
      { shape: { kind: 'cylinder', r: 0.033, h: 0.12, segments: 12 }, pos: [-0.1, 0.22, -0.05], rotDeg: [-20, 0, -35], color: 0x2e86c1 },
      { shape: { kind: 'cylinder', r: 0.033, h: 0.12, segments: 12 }, pos: [0.0, 0.24, 0.12], rotDeg: [50, 0, 5], shade: 1.1 },
    ],
  },
  windowProfile: {
    id: 'windowProfile', material: 'aluminium', massKg: 3, ccd: true,
    parts: [
      { shape: { kind: 'box', w: 1.8, h: 0.08, d: 0.03 } },
      { shape: { kind: 'box', w: 1.8, h: 0.03, d: 0.07 }, pos: [0, -0.025, 0.02], shade: 0.9 },
    ],
  },

  // --- Copper ---
  cableReel: {
    id: 'cableReel', material: 'copper', massKg: 6, angularDamping: ROLLING_DAMPING,
    parts: [
      { shape: { kind: 'cylinder', r: 0.16, h: 0.24, segments: 10 }, rotDeg: [90, 0, 0] },
      { shape: { kind: 'cylinder', r: 0.22, h: 0.03, segments: 10 }, pos: [0, 0, 0.135], rotDeg: [90, 0, 0], look: 'wood', color: 0xc49a6c },
      { shape: { kind: 'cylinder', r: 0.22, h: 0.03, segments: 10 }, pos: [0, 0, -0.135], rotDeg: [90, 0, 0], look: 'wood', color: 0xc49a6c },
    ],
    visual: [
      { shape: { kind: 'torus', r: 0.165, tube: 0.012 }, pos: [0, 0, 0.08], rotDeg: [90, 0, 0], shade: 1.1 },
      { shape: { kind: 'torus', r: 0.165, tube: 0.012 }, pos: [0, 0, 0], rotDeg: [90, 0, 0], shade: 0.95 },
      { shape: { kind: 'torus', r: 0.165, tube: 0.012 }, pos: [0, 0, -0.08], rotDeg: [90, 0, 0], shade: 1.1 },
      { shape: { kind: 'cylinder', r: 0.05, h: 0.3, segments: 10 }, rotDeg: [90, 0, 0], look: 'wood', color: 0xa07a50 },
    ],
  },
  copperPipe: {
    id: 'copperPipe', material: 'copper', massKg: 3, ccd: true,
    parts: [
      { shape: { kind: 'cylinder', r: 0.035, h: 1.2, segments: 8 }, rotDeg: [0, 0, 90] },
      { shape: { kind: 'cylinder', r: 0.035, h: 0.3, segments: 8 }, pos: [0.6, 0.13, 0], shade: 1.1 },
    ],
    visual: [
      { shape: { kind: 'cylinder', r: 0.045, h: 0.07, segments: 12 }, pos: [0.6, 0, 0], rotDeg: [0, 0, 90], shade: 0.85 },
      { shape: { kind: 'cylinder', r: 0.045, h: 0.06, segments: 12 }, pos: [-0.6, 0, 0], rotDeg: [0, 0, 90], shade: 0.85 },
    ],
  },

  // --- Waste ---
  trashBag: {
    id: 'trashBag', material: 'waste', massKg: 6, angularDamping: ROLLING_DAMPING, color: 0x1f1f22,
    parts: [
      { shape: { kind: 'blob', rx: 0.32, ry: 0.36, rz: 0.3 } },
      { shape: { kind: 'blob', rx: 0.07, ry: 0.08, rz: 0.07 }, pos: [0, 0.38, 0], shade: 1.3 },
    ],
    visual: [
      { shape: { kind: 'box', w: 0.14, h: 0.03, d: 0.02 }, pos: [0.07, 0.45, 0], rotDeg: [0, 0, 35], shade: 1.3 },
      { shape: { kind: 'box', w: 0.14, h: 0.03, d: 0.02 }, pos: [-0.07, 0.45, 0], rotDeg: [0, 0, -35], shade: 1.3 },
    ],
  },
  tire: {
    id: 'tire', material: 'waste', massKg: 10, angularDamping: ROLLING_DAMPING, color: 0x232120,
    parts: [{ shape: { kind: 'torus', r: 0.29, tube: 0.11 } }],
    visual: [
      { shape: { kind: 'torus', r: 0.29, tube: 0.112 }, rotDeg: [0, 22, 0], shade: 1.15 },
    ],
  },
  plank: {
    id: 'plank', material: 'waste', massKg: 4, ccd: true, color: 0x7a5a3a,
    parts: [
      { shape: { kind: 'box', w: 1.0, h: 0.035, d: 0.16 } },
      { shape: { kind: 'box', w: 0.45, h: 0.035, d: 0.16 }, pos: [0.68, 0.06, 0], rotDeg: [0, 12, 18], shade: 0.9 },
    ],
    visual: [
      { shape: { kind: 'cylinder', r: 0.006, h: 0.06, segments: 6 }, pos: [-0.4, 0.04, 0.04], look: 'dark' },
      { shape: { kind: 'cylinder', r: 0.006, h: 0.06, segments: 6 }, pos: [-0.4, 0.04, -0.04], look: 'dark' },
    ],
  },

  // --- New: steel ---
  radiator: {
    id: 'radiator', material: 'steel', massKg: 18, ccd: true,
    parts: [{ shape: { kind: 'box', w: 1.0, h: 0.6, d: 0.1 } }],
    visual: [
      ...Array.from({ length: 11 }, (_, i): ItemPart => ({ shape: { kind: 'box', w: 0.04, h: 0.56, d: 0.13 }, pos: [-0.45 + i * 0.09, 0, 0], shade: 1.12 })),
      { shape: { kind: 'cylinder', r: 0.02, h: 0.08, segments: 8 }, pos: [-0.47, -0.32, 0], shade: 0.8 },
      { shape: { kind: 'cylinder', r: 0.02, h: 0.08, segments: 8 }, pos: [0.47, -0.32, 0], shade: 0.8 },
    ],
  },
  cookingPot: {
    id: 'cookingPot', material: 'steel', massKg: 1.5, angularDamping: ROLLING_DAMPING, ccd: true,
    parts: [
      { shape: { kind: 'cylinder', r: 0.16, h: 0.18, segments: 14, open: true }, shade: 1.15 },
      { shape: { kind: 'cylinder', r: 0.16, h: 0.01, segments: 14 }, pos: [0, -0.085, 0], shade: 0.9 },
    ],
    visual: [
      { shape: { kind: 'torus', r: 0.16, tube: 0.008 }, pos: [0, 0.09, 0], shade: 1.2 },
      { shape: { kind: 'box', w: 0.08, h: 0.025, d: 0.04 }, pos: [0.2, 0.05, 0], look: 'dark' },
      { shape: { kind: 'box', w: 0.08, h: 0.025, d: 0.04 }, pos: [-0.2, 0.05, 0], look: 'dark' },
    ],
  },
  toolbox: {
    id: 'toolbox', material: 'steel', massKg: 7,
    parts: [{ shape: { kind: 'box', w: 0.5, h: 0.22, d: 0.22 } }],
    visual: [
      { shape: { kind: 'box', w: 0.52, h: 0.015, d: 0.235 }, pos: [0, 0.06, 0], shade: 0.75 },
      { shape: { kind: 'box', w: 0.28, h: 0.025, d: 0.03 }, pos: [0, 0.16, 0], look: 'dark' },
      { shape: { kind: 'box', w: 0.02, h: 0.06, d: 0.03 }, pos: [0.13, 0.13, 0], look: 'dark' },
      { shape: { kind: 'box', w: 0.02, h: 0.06, d: 0.03 }, pos: [-0.13, 0.13, 0], look: 'dark' },
      { shape: { kind: 'box', w: 0.04, h: 0.05, d: 0.01 }, pos: [0.18, 0.05, 0.115], shade: 1.3 },
      { shape: { kind: 'box', w: 0.04, h: 0.05, d: 0.01 }, pos: [-0.18, 0.05, 0.115], shade: 1.3 },
    ],
  },
  scaffoldTube: {
    id: 'scaffoldTube', material: 'steel', massKg: 12, ccd: true, angularDamping: ROLLING_DAMPING,
    parts: [{ shape: { kind: 'cylinder', r: 0.025, h: 2.0, segments: 10 }, rotDeg: [0, 0, 90], shade: 1.05 }],
    visual: [
      { shape: { kind: 'box', w: 0.09, h: 0.09, d: 0.1 }, pos: [0.85, 0, 0], shade: 0.8 },
    ],
  },

  // --- New: aluminium ---
  ladder: {
    id: 'ladder', material: 'aluminium', massKg: 7, ccd: true,
    parts: [
      { shape: { kind: 'box', w: 2.0, h: 0.07, d: 0.025 }, pos: [0, 0, 0.2] },
      { shape: { kind: 'box', w: 2.0, h: 0.07, d: 0.025 }, pos: [0, 0, -0.2] },
    ],
    visual: [
      ...Array.from({ length: 7 }, (_, i): ItemPart => ({ shape: { kind: 'cylinder', r: 0.016, h: 0.4, segments: 8 }, pos: [-0.84 + i * 0.28, 0, 0], rotDeg: [90, 0, 0], shade: 0.9 })),
      { shape: { kind: 'box', w: 0.06, h: 0.09, d: 0.04 }, pos: [0.99, 0, 0.2], look: 'rubber' },
      { shape: { kind: 'box', w: 0.06, h: 0.09, d: 0.04 }, pos: [0.99, 0, -0.2], look: 'rubber' },
    ],
  },
  gardenChair: {
    id: 'gardenChair', material: 'aluminium', massKg: 3,
    parts: [
      { shape: { kind: 'box', w: 0.46, h: 0.03, d: 0.44 }, pos: [0, 0.0, 0] },
      { shape: { kind: 'box', w: 0.46, h: 0.42, d: 0.03 }, pos: [0, 0.22, -0.21], rotDeg: [-8, 0, 0] },
      { shape: { kind: 'box', w: 0.5, h: 0.42, d: 0.46 }, pos: [0, -0.22, 0], hidden: true },
    ],
    visual: [
      { shape: { kind: 'cylinder', r: 0.014, h: 0.44, segments: 8 }, pos: [-0.22, -0.22, -0.2], shade: 0.95 },
      { shape: { kind: 'cylinder', r: 0.014, h: 0.44, segments: 8 }, pos: [-0.22, -0.22, 0.2], shade: 0.95 },
      { shape: { kind: 'cylinder', r: 0.014, h: 0.44, segments: 8 }, pos: [0.22, -0.22, -0.2], shade: 0.95 },
      { shape: { kind: 'cylinder', r: 0.014, h: 0.44, segments: 8 }, pos: [0.22, -0.22, 0.2], shade: 0.95 },
      { shape: { kind: 'box', w: 0.44, h: 0.012, d: 0.012 }, pos: [0, -0.3, 0.2], shade: 0.95 },
      { shape: { kind: 'box', w: 0.44, h: 0.012, d: 0.012 }, pos: [0, -0.3, -0.2], shade: 0.95 },
      { shape: { kind: 'box', w: 0.04, h: 0.03, d: 0.42 }, pos: [0.23, 0.18, 0], shade: 0.9 },
      { shape: { kind: 'box', w: 0.04, h: 0.03, d: 0.42 }, pos: [-0.23, 0.18, 0], shade: 0.9 },
      { shape: { kind: 'box', w: 0.42, h: 0.025, d: 0.4 }, pos: [0, 0.02, 0], look: 'fabric', color: 0x3f7f6a },
    ],
  },

  // --- New: copper ---
  hotWaterTank: {
    id: 'hotWaterTank', material: 'copper', massKg: 22, angularDamping: ROLLING_DAMPING,
    parts: [{ shape: { kind: 'cylinder', r: 0.22, h: 0.85, segments: 16 } }],
    visual: [
      { shape: { kind: 'torus', r: 0.22, tube: 0.015 }, pos: [0, 0.3, 0], shade: 0.85 },
      { shape: { kind: 'torus', r: 0.22, tube: 0.015 }, pos: [0, -0.3, 0], shade: 0.85 },
      { shape: { kind: 'cylinder', r: 0.17, h: 0.06, segments: 16 }, pos: [0, 0.45, 0], shade: 0.9 },
      { shape: { kind: 'cylinder', r: 0.018, h: 0.2, segments: 8 }, pos: [0.08, 0.55, 0], shade: 1.1 },
      { shape: { kind: 'cylinder', r: 0.018, h: 0.2, segments: 8 }, pos: [-0.08, 0.55, 0], shade: 1.1 },
    ],
  },
  wireCoil: {
    id: 'wireCoil', material: 'copper', massKg: 4, angularDamping: ROLLING_DAMPING,
    parts: [{ shape: { kind: 'torus', r: 0.17, tube: 0.05 } }],
    visual: [
      { shape: { kind: 'torus', r: 0.17, tube: 0.052 }, rotDeg: [0, 30, 4], shade: 1.12 },
      { shape: { kind: 'torus', r: 0.15, tube: 0.03 }, pos: [0, 0.02, 0], rotDeg: [6, 0, 0], shade: 0.9 },
      { shape: { kind: 'box', w: 0.04, h: 0.06, d: 0.12 }, pos: [0.17, 0, 0], color: 0xe2e2e2, look: 'plastic' },
    ],
  },

  // --- New: waste ---
  mattress: {
    id: 'mattress', material: 'waste', massKg: 15, color: 0xe8e2d2,
    parts: [{ shape: { kind: 'box', w: 1.9, h: 0.18, d: 0.9 }, look: 'fabric', color: 0xe8e2d2 }],
    visual: [
      { shape: { kind: 'box', w: 1.92, h: 0.03, d: 0.92 }, pos: [0, 0.075, 0], look: 'fabric', color: 0x8fa9c9 },
      { shape: { kind: 'box', w: 1.92, h: 0.03, d: 0.92 }, pos: [0, -0.075, 0], look: 'fabric', color: 0x8fa9c9 },
    ],
  },
  plasticChair: {
    id: 'plasticChair', material: 'waste', massKg: 2.5, color: 0xf1efe8,
    parts: [
      { shape: { kind: 'box', w: 0.46, h: 0.04, d: 0.44 }, look: 'plastic', color: 0xf1efe8 },
      { shape: { kind: 'box', w: 0.46, h: 0.4, d: 0.04 }, pos: [0, 0.22, -0.2], rotDeg: [-10, 0, 0], look: 'plastic', color: 0xf1efe8 },
      { shape: { kind: 'box', w: 0.5, h: 0.42, d: 0.46 }, pos: [0, -0.23, 0], hidden: true },
    ],
    visual: [
      { shape: { kind: 'cylinder', r: 0.03, h: 0.44, segments: 8 }, pos: [-0.21, -0.23, -0.19], look: 'plastic', color: 0xe6e3da },
      { shape: { kind: 'cylinder', r: 0.03, h: 0.44, segments: 8 }, pos: [-0.21, -0.23, 0.19], look: 'plastic', color: 0xe6e3da },
      { shape: { kind: 'cylinder', r: 0.03, h: 0.44, segments: 8 }, pos: [0.21, -0.23, -0.19], look: 'plastic', color: 0xe6e3da },
      { shape: { kind: 'cylinder', r: 0.03, h: 0.44, segments: 8 }, pos: [0.21, -0.23, 0.19], look: 'plastic', color: 0xe6e3da },
      { shape: { kind: 'box', w: 0.04, h: 0.2, d: 0.4 }, pos: [0.23, 0.1, -0.02], look: 'plastic', color: 0xe6e3da },
      { shape: { kind: 'box', w: 0.04, h: 0.2, d: 0.4 }, pos: [-0.23, 0.1, -0.02], look: 'plastic', color: 0xe6e3da },
    ],
  },
  cardboardBox: {
    id: 'cardboardBox', material: 'waste', massKg: 1.2, color: 0xc49a63,
    parts: [{ shape: { kind: 'box', w: 0.45, h: 0.32, d: 0.35 }, look: 'cardboard', color: 0xffffff }],
    visual: [
      { shape: { kind: 'box', w: 0.2, h: 0.012, d: 0.36 }, pos: [0.12, 0.17, 0], rotDeg: [0, 0, -25], look: 'cardboard', color: 0xeeeeee },
      { shape: { kind: 'box', w: 0.46, h: 0.06, d: 0.005 }, pos: [0, 0.12, 0.176], look: 'plastic', color: 0xc9b48a },
    ],
  },
  bucket: {
    id: 'bucket', material: 'waste', massKg: 1, angularDamping: ROLLING_DAMPING, color: 0x2e86c1,
    parts: [
      { shape: { kind: 'cylinder', r: 0.15, h: 0.3, segments: 14, open: true }, look: 'plastic', color: 0x2e86c1 },
      { shape: { kind: 'cylinder', r: 0.13, h: 0.01, segments: 14 }, pos: [0, -0.145, 0], look: 'plastic', color: 0x2a78ad },
    ],
    visual: [
      { shape: { kind: 'torus', r: 0.15, tube: 0.012 }, pos: [0, 0.15, 0], look: 'plastic', color: 0x2a78ad },
      { shape: { kind: 'torus', r: 0.15, tube: 0.006 }, pos: [0, 0.15, 0], rotDeg: [90, 0, 0], look: 'dark' },
    ],
  },
  carpetRoll: {
    id: 'carpetRoll', material: 'waste', massKg: 9, angularDamping: ROLLING_DAMPING, color: 0x9c3b30,
    parts: [{ shape: { kind: 'cylinder', r: 0.13, h: 1.7, segments: 14 }, rotDeg: [0, 0, 90], look: 'fabric', color: 0x9c3b30 }],
    visual: [
      { shape: { kind: 'cylinder', r: 0.06, h: 1.71, segments: 10 }, rotDeg: [0, 0, 90], look: 'fabric', color: 0xd8c9a0 },
      { shape: { kind: 'torus', r: 0.13, tube: 0.012 }, pos: [0.5, 0, 0], rotDeg: [0, 0, 90], look: 'dark' },
      { shape: { kind: 'torus', r: 0.13, tube: 0.012 }, pos: [-0.5, 0, 0], rotDeg: [0, 0, 90], look: 'dark' },
    ],
  },

  // --- Added after the first test: more variety ---
  pallet: {
    id: 'pallet', material: 'waste', massKg: 15, color: 0xb08850,
    parts: [
      { shape: { kind: 'box', w: 1.2, h: 0.025, d: 0.8 }, pos: [0, 0.06, 0], look: 'wood', color: 0xb08850 },
      ...[-0.35, 0, 0.35].map((z): ItemPart => ({ shape: { kind: 'box', w: 1.2, h: 0.1, d: 0.1 }, pos: [0, -0.005, z], look: 'wood', color: 0x9c7442 })),
    ],
    visual: [
      ...[-0.27, -0.09, 0.09, 0.27].map((z): ItemPart => ({ shape: { kind: 'box', w: 1.21, h: 0.027, d: 0.03 }, pos: [0, 0.06, z], look: 'dark' })),
      ...[-0.5, 0, 0.5].map((x): ItemPart => ({ shape: { kind: 'box', w: 0.1, h: 0.022, d: 0.82 }, pos: [x, -0.065, 0], look: 'wood', color: 0xa57d4a })),
    ],
  },
  woodenChair: {
    id: 'woodenChair', material: 'waste', massKg: 4.5, color: 0x8a5a33,
    parts: [
      { shape: { kind: 'box', w: 0.42, h: 0.04, d: 0.4 }, look: 'wood', color: 0x8a5a33 },
      { shape: { kind: 'box', w: 0.42, h: 0.46, d: 0.03 }, pos: [0, 0.25, -0.19], look: 'wood', color: 0x7d5030 },
      { shape: { kind: 'box', w: 0.44, h: 0.44, d: 0.42 }, pos: [0, -0.24, 0], hidden: true },
    ],
    visual: [
      ...[[-0.18, -0.17], [-0.18, 0.17], [0.18, -0.17], [0.18, 0.17]].map(([x, z]): ItemPart => ({ shape: { kind: 'box', w: 0.04, h: 0.44, d: 0.04 }, pos: [x, -0.24, z], look: 'wood', color: 0x6e4528 })),
      { shape: { kind: 'box', w: 0.38, h: 0.03, d: 0.03 }, pos: [0, -0.3, 0.17], look: 'wood', color: 0x6e4528 },
      { shape: { kind: 'box', w: 0.38, h: 0.03, d: 0.03 }, pos: [0, -0.3, -0.17], look: 'wood', color: 0x6e4528 },
    ],
  },
  rubbleBag: {
    id: 'rubbleBag', material: 'waste', massKg: 28, color: 0xe9e6df,
    parts: [{ shape: { kind: 'blob', rx: 0.3, ry: 0.24, rz: 0.28 }, look: 'fabric', color: 0xe9e6df }],
    visual: [
      { shape: { kind: 'box', w: 0.1, h: 0.08, d: 0.09 }, pos: [0.05, 0.2, 0.03], rotDeg: [20, 30, 10], color: 0x9a948a },
      { shape: { kind: 'box', w: 0.08, h: 0.06, d: 0.1 }, pos: [-0.08, 0.19, -0.05], rotDeg: [-15, 10, 25], color: 0xb44a35 },
      { shape: { kind: 'box', w: 0.3, h: 0.02, d: 0.04 }, pos: [0, 0.02, 0.28], look: 'fabric', color: 0x2f6eb5 },
    ],
  },
  pvcPipe: {
    id: 'pvcPipe', material: 'waste', massKg: 2, ccd: true, angularDamping: ROLLING_DAMPING, color: 0x9ea3a8,
    parts: [{ shape: { kind: 'cylinder', r: 0.055, h: 2.0, segments: 12, open: true }, rotDeg: [0, 0, 90], look: 'plastic', color: 0x9ea3a8 }],
    visual: [
      { shape: { kind: 'cylinder', r: 0.066, h: 0.12, segments: 12 }, pos: [0.95, 0, 0], rotDeg: [0, 0, 90], look: 'plastic', color: 0x8c9196 },
      { shape: { kind: 'box', w: 0.5, h: 0.004, d: 0.02 }, pos: [0, 0.056, 0], look: 'dark' },
    ],
  },
  sofa: {
    id: 'sofa', material: 'waste', massKg: 38, color: 0x6b7f4a,
    parts: [
      { shape: { kind: 'box', w: 1.8, h: 0.4, d: 0.8 }, look: 'fabric', color: 0x6b7f4a },
      { shape: { kind: 'box', w: 1.8, h: 0.45, d: 0.2 }, pos: [0, 0.4, -0.3], look: 'fabric', color: 0x63764a },
    ],
    visual: [
      { shape: { kind: 'box', w: 0.18, h: 0.26, d: 0.8 }, pos: [0.81, 0.32, 0], look: 'fabric', color: 0x5d6f43 },
      { shape: { kind: 'box', w: 0.18, h: 0.26, d: 0.8 }, pos: [-0.81, 0.32, 0], look: 'fabric', color: 0x5d6f43 },
      { shape: { kind: 'box', w: 0.7, h: 0.12, d: 0.58 }, pos: [0.36, 0.26, 0.08], look: 'fabric', color: 0x7a8f55 },
      { shape: { kind: 'box', w: 0.7, h: 0.12, d: 0.58 }, pos: [-0.36, 0.26, 0.08], look: 'fabric', color: 0x7a8f55 },
      ...[[-0.8, -0.32], [-0.8, 0.32], [0.8, -0.32], [0.8, 0.32]].map(([x, z]): ItemPart => ({ shape: { kind: 'box', w: 0.06, h: 0.06, d: 0.06 }, pos: [x, -0.23, z], look: 'wood', color: 0x3d2a1a })),
    ],
  },
  barbecue: {
    id: 'barbecue', material: 'steel', massKg: 11, color: 0x2e2e30,
    parts: [
      { shape: { kind: 'cylinder', r: 0.28, h: 0.3, segments: 14 }, pos: [0, 0.12, 0] },
      { shape: { kind: 'box', w: 0.5, h: 0.6, d: 0.5 }, pos: [0, -0.33, 0], hidden: true },
    ],
    visual: [
      { shape: { kind: 'cylinder', r: 0.27, h: 0.08, segments: 14 }, pos: [0, 0.31, 0], shade: 0.85 },
      { shape: { kind: 'box', w: 0.1, h: 0.03, d: 0.03 }, pos: [0, 0.37, 0], look: 'wood', color: 0x5b3a22 },
      ...[0, 120, 240].map((a): ItemPart => ({
        shape: { kind: 'cylinder', r: 0.015, h: 0.62, segments: 6 },
        pos: [Math.cos((a * Math.PI) / 180) * 0.2, -0.3, Math.sin((a * Math.PI) / 180) * 0.2],
        rotDeg: [Math.sin((a * Math.PI) / 180) * 12, 0, -Math.cos((a * Math.PI) / 180) * 12], shade: 1.6,
      })),
      { shape: { kind: 'torus', r: 0.2, tube: 0.01 }, pos: [0, -0.4, 0], shade: 1.6 },
    ],
  },
  fencePanel: {
    id: 'fencePanel', material: 'steel', massKg: 10, ccd: true, color: 0x2f6b3a,
    parts: [{ shape: { kind: 'box', w: 1.6, h: 0.9, d: 0.02 } }],
    visual: [
      ...Array.from({ length: 9 }, (_, i): ItemPart => ({ shape: { kind: 'box', w: 0.012, h: 0.92, d: 0.03 }, pos: [-0.76 + i * 0.19, 0, 0], shade: 1.1 })),
      ...[-0.42, -0.14, 0.14, 0.42].map((y): ItemPart => ({ shape: { kind: 'box', w: 1.62, h: 0.012, d: 0.03 }, pos: [0, y, 0], shade: 1.1 })),
    ],
  },
  bikeFrame: {
    id: 'bikeFrame', material: 'aluminium', massKg: 2.5, ccd: true,
    parts: [
      { shape: { kind: 'cylinder', r: 0.022, h: 0.56, segments: 8 }, pos: [0.02, 0.2, 0], rotDeg: [0, 0, 90] },
      { shape: { kind: 'cylinder', r: 0.025, h: 0.66, segments: 8 }, pos: [0.04, -0.02, 0], rotDeg: [0, 0, -52] },
      { shape: { kind: 'cylinder', r: 0.02, h: 0.5, segments: 8 }, pos: [-0.24, -0.02, 0], rotDeg: [0, 0, 12] },
    ],
    visual: [
      { shape: { kind: 'cylinder', r: 0.014, h: 0.42, segments: 6 }, pos: [-0.43, -0.12, 0.05], rotDeg: [0, 0, 70], shade: 0.95 },
      { shape: { kind: 'cylinder', r: 0.014, h: 0.42, segments: 6 }, pos: [-0.43, -0.12, -0.05], rotDeg: [0, 0, 70], shade: 0.95 },
      { shape: { kind: 'cylinder', r: 0.03, h: 0.16, segments: 8 }, pos: [0.3, 0.17, 0], rotDeg: [0, 0, -18], shade: 0.8 },
      { shape: { kind: 'cylinder', r: 0.016, h: 0.36, segments: 6 }, pos: [0.36, -0.08, 0], rotDeg: [0, 0, -18], look: 'dark' },
      { shape: { kind: 'cylinder', r: 0.014, h: 0.48, segments: 6 }, pos: [0.33, 0.29, 0], rotDeg: [90, 0, 0], look: 'dark' },
      { shape: { kind: 'box', w: 0.22, h: 0.05, d: 0.1 }, pos: [-0.27, 0.27, 0], look: 'rubber' },
      { shape: { kind: 'cylinder', r: 0.06, h: 0.05, segments: 10 }, pos: [-0.2, -0.25, 0], rotDeg: [90, 0, 0], look: 'dark' },
    ],
  },
  electricMotor: {
    id: 'electricMotor', material: 'copper', massKg: 14, color: 0x3f6e9a,
    parts: [
      { shape: { kind: 'cylinder', r: 0.14, h: 0.32, segments: 12 }, rotDeg: [0, 0, 90] },
      { shape: { kind: 'box', w: 0.3, h: 0.04, d: 0.24 }, pos: [0, -0.14, 0], look: 'dark' },
    ],
    visual: [
      ...[-0.1, -0.05, 0, 0.05, 0.1].map((x): ItemPart => ({ shape: { kind: 'torus', r: 0.14, tube: 0.008 }, pos: [x, 0, 0], rotDeg: [0, 0, 90], shade: 0.85 })),
      { shape: { kind: 'torus', r: 0.1, tube: 0.03 }, pos: [0.17, 0, 0], rotDeg: [0, 0, 90], color: 0xc8743a },
      { shape: { kind: 'torus', r: 0.1, tube: 0.03 }, pos: [-0.17, 0, 0], rotDeg: [0, 0, 90], color: 0xc8743a },
      { shape: { kind: 'cylinder', r: 0.02, h: 0.12, segments: 8 }, pos: [0.23, 0, 0], rotDeg: [0, 0, 90], shade: 1.6 },
      { shape: { kind: 'box', w: 0.1, h: 0.06, d: 0.1 }, pos: [0, 0.16, 0], shade: 0.9 },
    ],
  },
};

export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
