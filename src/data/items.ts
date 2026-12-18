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

export interface ItemPart {
  shape: PartShape;
  pos?: [number, number, number];
  rotDeg?: [number, number, number];
  /** Multiplies the material color (0.6 = darker, 1.2 = lighter). Default 1. */
  shade?: number;
}

export type ItemId =
  | 'beam' | 'crumpledSheet' | 'drum' | 'bikeWheel'
  | 'rim' | 'canBag' | 'windowProfile'
  | 'cableReel' | 'copperPipe'
  | 'trashBag' | 'tire' | 'plank';

export interface ItemDef {
  id: ItemId;
  material: MaterialId;
  massKg: number;
  parts: ItemPart[];
  /** Continuous collision detection for thin or small items, so they do not tunnel through walls. */
  ccd?: boolean;
  /**
   * Angular damping override for round items: Rapier has no rolling resistance,
   * so drums and reels lying on their side would roll forever.
   */
  angularDamping?: number;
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
  },

  // --- Aluminium ---
  rim: {
    id: 'rim', material: 'aluminium', massKg: 9, angularDamping: ROLLING_DAMPING,
    parts: [
      { shape: { kind: 'cylinder', r: 0.26, h: 0.2, segments: 12, open: true } },
      { shape: { kind: 'cylinder', r: 0.24, h: 0.03, segments: 12 }, shade: 0.85 },
      { shape: { kind: 'cylinder', r: 0.06, h: 0.08, segments: 8 }, shade: 0.7 },
    ],
  },
  canBag: {
    id: 'canBag', material: 'aluminium', massKg: 5, angularDamping: ROLLING_DAMPING,
    parts: [
      { shape: { kind: 'blob', rx: 0.3, ry: 0.28, rz: 0.26 }, shade: 0.95 },
      { shape: { kind: 'cylinder', r: 0.04, h: 0.12, segments: 6 }, pos: [0, 0.3, 0], shade: 0.8 },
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
      { shape: { kind: 'cylinder', r: 0.22, h: 0.03, segments: 10 }, pos: [0, 0, 0.135], rotDeg: [90, 0, 0], shade: 0.7 },
      { shape: { kind: 'cylinder', r: 0.22, h: 0.03, segments: 10 }, pos: [0, 0, -0.135], rotDeg: [90, 0, 0], shade: 0.7 },
    ],
  },
  copperPipe: {
    id: 'copperPipe', material: 'copper', massKg: 3, ccd: true,
    parts: [
      { shape: { kind: 'cylinder', r: 0.035, h: 1.2, segments: 8 }, rotDeg: [0, 0, 90] },
      { shape: { kind: 'cylinder', r: 0.035, h: 0.3, segments: 8 }, pos: [0.6, 0.13, 0], shade: 1.1 },
    ],
  },

  // --- Waste ---
  trashBag: {
    id: 'trashBag', material: 'waste', massKg: 6, angularDamping: ROLLING_DAMPING, color: 0x1f1f22,
    parts: [
      { shape: { kind: 'blob', rx: 0.32, ry: 0.36, rz: 0.3 } },
      { shape: { kind: 'blob', rx: 0.07, ry: 0.08, rz: 0.07 }, pos: [0, 0.38, 0], shade: 1.3 },
    ],
  },
  tire: {
    id: 'tire', material: 'waste', massKg: 10, angularDamping: ROLLING_DAMPING, color: 0x232120,
    parts: [{ shape: { kind: 'torus', r: 0.29, tube: 0.11 } }],
  },
  plank: {
    id: 'plank', material: 'waste', massKg: 4, ccd: true, color: 0x7a5a3a,
    parts: [
      { shape: { kind: 'box', w: 1.0, h: 0.035, d: 0.16 } },
      { shape: { kind: 'box', w: 0.45, h: 0.035, d: 0.16 }, pos: [0.68, 0.06, 0], rotDeg: [0, 12, 18], shade: 0.9 },
    ],
  },
};

export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
