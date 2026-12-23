import type { MaterialId } from './materials';
import { FIND_IDS, FIND_SHAPES, type FindId } from './findShapes';
import { COMPOSITES, type CompositeDef, type CompositeId } from './composites';

/**
 * Colliders of the items (GDD § 5.2): assemblies of primitives. The visible shapes are sculpted to fit them in
 * entities/itemModels.ts. Cylinders and tori are along/around the local Y axis (three.js and Rapier convention).
 * Sizes in meters, rotations in degrees.
 */
export type PartShape =
  | { kind: 'box'; w: number; h: number; d: number }
  | { kind: 'cylinder'; r: number; h: number }
  /** Ring lying flat in the XZ plane; its collider is a cylinder enclosing it. */
  | { kind: 'torus'; r: number; tube: number }
  /** Bag of these radii; its collider is a cuboid of 85 % of them. */
  | { kind: 'blob'; rx: number; ry: number; rz: number };

export interface ItemPart {
  shape: PartShape;
  pos?: [number, number, number];
  rotDeg?: [number, number, number];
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
  | 'barbecue' | 'fencePanel' | 'bikeFrame' | 'electricMotor'
  | CompositeId
  | FindId;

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
  /** A rare find (data/findShapes.ts, GDD § 5.5): in no lot table, never sorted, the player keeps it. */
  find?: true;
  /** Made of several materials (data/composites.ts, GDD § 5.6). Its `material` is then where a line takes it: waste. */
  composite?: CompositeDef;
}

/** Angular damping of round items (they would roll forever otherwise). */
const ROLLING_DAMPING = 2.5;

/** The finds: carried like waste. */
function findDef(id: FindId): ItemDef {
  const f = FIND_SHAPES[id];
  return { id, material: 'waste', massKg: f.massKg, parts: f.parts, angularDamping: ROLLING_DAMPING, ccd: true, find: true };
}

export const ITEMS: Record<ItemId, ItemDef> = {

  // --- Steel ---
  beam: {
    id: 'beam', material: 'steel', massKg: 25,
    parts: [
      { shape: { kind: 'box', w: 1.6, h: 0.04, d: 0.2 }, pos: [0, 0.1, 0] },
      { shape: { kind: 'box', w: 1.6, h: 0.04, d: 0.2 }, pos: [0, -0.1, 0] },
      { shape: { kind: 'box', w: 1.6, h: 0.16, d: 0.04 } },
    ],
  },
  crumpledSheet: {
    id: 'crumpledSheet', material: 'steel', massKg: 8, ccd: true,
    parts: [
      { shape: { kind: 'box', w: 0.5, h: 0.03, d: 0.7 }, pos: [-0.22, 0, 0], rotDeg: [0, 0, 18] },
      { shape: { kind: 'box', w: 0.5, h: 0.03, d: 0.7 }, pos: [0.22, 0, 0], rotDeg: [6, 0, -14] },
    ],
  },
  drum: {
    id: 'drum', material: 'steel', massKg: 4, angularDamping: ROLLING_DAMPING,
    parts: [
      { shape: { kind: 'cylinder', r: 0.2, h: 0.5 } },
      { shape: { kind: 'cylinder', r: 0.215, h: 0.03 }, pos: [0, 0.18, 0] },
      { shape: { kind: 'cylinder', r: 0.215, h: 0.03 }, pos: [0, -0.18, 0] },
    ],
  },
  bikeWheel: {
    id: 'bikeWheel', material: 'steel', massKg: 2, angularDamping: ROLLING_DAMPING, ccd: true,
    parts: [
      { shape: { kind: 'torus', r: 0.32, tube: 0.025 }, rotDeg: [90, 0, 0] },
      { shape: { kind: 'cylinder', r: 0.04, h: 0.1 }, rotDeg: [90, 0, 0] },
      { shape: { kind: 'box', w: 0.62, h: 0.012, d: 0.012 } },
      { shape: { kind: 'box', w: 0.62, h: 0.012, d: 0.012 }, rotDeg: [0, 0, 60] },
      { shape: { kind: 'box', w: 0.62, h: 0.012, d: 0.012 }, rotDeg: [0, 0, 120] },
    ],
  },

  // --- Aluminium ---
  rim: {
    id: 'rim', material: 'aluminium', massKg: 9, angularDamping: ROLLING_DAMPING,
    parts: [
      { shape: { kind: 'cylinder', r: 0.26, h: 0.2 } },
      { shape: { kind: 'cylinder', r: 0.24, h: 0.03 } },
      { shape: { kind: 'cylinder', r: 0.06, h: 0.08 } },
    ],
  },
  canBag: {
    id: 'canBag', material: 'aluminium', massKg: 5, angularDamping: ROLLING_DAMPING,
    parts: [
      { shape: { kind: 'blob', rx: 0.3, ry: 0.28, rz: 0.26 } },
      { shape: { kind: 'cylinder', r: 0.04, h: 0.12 }, pos: [0, 0.3, 0] },
    ],
  },
  windowProfile: {
    id: 'windowProfile', material: 'aluminium', massKg: 3, ccd: true,
    parts: [
      { shape: { kind: 'box', w: 1.8, h: 0.08, d: 0.03 } },
      { shape: { kind: 'box', w: 1.8, h: 0.03, d: 0.07 }, pos: [0, -0.025, 0.02] },
    ],
  },

  // --- Copper ---
  cableReel: {
    id: 'cableReel', material: 'copper', massKg: 6, angularDamping: ROLLING_DAMPING,
    parts: [
      { shape: { kind: 'cylinder', r: 0.16, h: 0.24 }, rotDeg: [90, 0, 0] },
      { shape: { kind: 'cylinder', r: 0.22, h: 0.03 }, pos: [0, 0, 0.135], rotDeg: [90, 0, 0] },
      { shape: { kind: 'cylinder', r: 0.22, h: 0.03 }, pos: [0, 0, -0.135], rotDeg: [90, 0, 0] },
    ],
  },
  copperPipe: {
    id: 'copperPipe', material: 'copper', massKg: 3, ccd: true,
    parts: [
      { shape: { kind: 'cylinder', r: 0.035, h: 1.2 }, rotDeg: [0, 0, 90] },
      { shape: { kind: 'cylinder', r: 0.035, h: 0.3 }, pos: [0.6, 0.13, 0] },
    ],
  },

  // --- Waste ---
  trashBag: {
    id: 'trashBag', material: 'waste', massKg: 6, angularDamping: ROLLING_DAMPING,
    parts: [
      { shape: { kind: 'blob', rx: 0.32, ry: 0.36, rz: 0.3 } },
      { shape: { kind: 'blob', rx: 0.07, ry: 0.08, rz: 0.07 }, pos: [0, 0.38, 0] },
    ],
  },
  tire: {
    id: 'tire', material: 'waste', massKg: 10, angularDamping: ROLLING_DAMPING,
    parts: [{ shape: { kind: 'torus', r: 0.29, tube: 0.11 } }],
  },
  plank: {
    id: 'plank', material: 'waste', massKg: 4, ccd: true,
    parts: [
      { shape: { kind: 'box', w: 1.0, h: 0.035, d: 0.16 } },
      { shape: { kind: 'box', w: 0.45, h: 0.035, d: 0.16 }, pos: [0.68, 0.06, 0], rotDeg: [0, 12, 18] },
    ],
  },

  // --- New: steel ---
  radiator: {
    id: 'radiator', material: 'steel', massKg: 18, ccd: true,
    parts: [{ shape: { kind: 'box', w: 1.0, h: 0.6, d: 0.1 } }],
  },
  cookingPot: {
    id: 'cookingPot', material: 'steel', massKg: 1.5, angularDamping: ROLLING_DAMPING, ccd: true,
    parts: [
      { shape: { kind: 'cylinder', r: 0.16, h: 0.18 } },
      { shape: { kind: 'cylinder', r: 0.16, h: 0.01 }, pos: [0, -0.085, 0] },
    ],
  },
  toolbox: {
    id: 'toolbox', material: 'steel', massKg: 7,
    parts: [{ shape: { kind: 'box', w: 0.5, h: 0.22, d: 0.22 } }],
  },
  scaffoldTube: {
    id: 'scaffoldTube', material: 'steel', massKg: 12, ccd: true, angularDamping: ROLLING_DAMPING,
    parts: [{ shape: { kind: 'cylinder', r: 0.025, h: 2.0 }, rotDeg: [0, 0, 90] }],
  },

  // --- New: aluminium ---
  ladder: {
    id: 'ladder', material: 'aluminium', massKg: 7, ccd: true,
    parts: [
      { shape: { kind: 'box', w: 2.0, h: 0.07, d: 0.025 }, pos: [0, 0, 0.2] },
      { shape: { kind: 'box', w: 2.0, h: 0.07, d: 0.025 }, pos: [0, 0, -0.2] },
    ],
  },
  gardenChair: {
    id: 'gardenChair', material: 'aluminium', massKg: 3,
    parts: [
      { shape: { kind: 'box', w: 0.46, h: 0.03, d: 0.44 }, pos: [0, 0.0, 0] },
      { shape: { kind: 'box', w: 0.46, h: 0.42, d: 0.03 }, pos: [0, 0.22, -0.21], rotDeg: [-8, 0, 0] },
      { shape: { kind: 'box', w: 0.5, h: 0.42, d: 0.46 }, pos: [0, -0.22, 0] },
    ],
  },

  // --- New: copper ---
  hotWaterTank: {
    id: 'hotWaterTank', material: 'copper', massKg: 22, angularDamping: ROLLING_DAMPING,
    parts: [{ shape: { kind: 'cylinder', r: 0.22, h: 0.85 } }],
  },
  wireCoil: {
    id: 'wireCoil', material: 'copper', massKg: 4, angularDamping: ROLLING_DAMPING,
    parts: [{ shape: { kind: 'torus', r: 0.17, tube: 0.05 } }],
  },

  // --- New: waste ---
  mattress: {
    id: 'mattress', material: 'waste', massKg: 15,
    parts: [{ shape: { kind: 'box', w: 1.9, h: 0.18, d: 0.9 } }],
  },
  plasticChair: {
    id: 'plasticChair', material: 'waste', massKg: 2.5,
    parts: [
      { shape: { kind: 'box', w: 0.46, h: 0.04, d: 0.44 } },
      { shape: { kind: 'box', w: 0.46, h: 0.4, d: 0.04 }, pos: [0, 0.22, -0.2], rotDeg: [-10, 0, 0] },
      { shape: { kind: 'box', w: 0.5, h: 0.42, d: 0.46 }, pos: [0, -0.23, 0] },
    ],
  },
  cardboardBox: {
    id: 'cardboardBox', material: 'waste', massKg: 1.2,
    parts: [{ shape: { kind: 'box', w: 0.45, h: 0.32, d: 0.35 } }],
  },
  bucket: {
    id: 'bucket', material: 'waste', massKg: 1, angularDamping: ROLLING_DAMPING,
    parts: [
      { shape: { kind: 'cylinder', r: 0.15, h: 0.3 } },
      { shape: { kind: 'cylinder', r: 0.13, h: 0.01 }, pos: [0, -0.145, 0] },
    ],
  },
  carpetRoll: {
    id: 'carpetRoll', material: 'waste', massKg: 9, angularDamping: ROLLING_DAMPING,
    parts: [{ shape: { kind: 'cylinder', r: 0.13, h: 1.7 }, rotDeg: [0, 0, 90] }],
  },

  // --- Added after the first test: more variety ---
  pallet: {
    id: 'pallet', material: 'waste', massKg: 15,
    parts: [
      { shape: { kind: 'box', w: 1.2, h: 0.025, d: 0.8 }, pos: [0, 0.06, 0] },
      ...[-0.35, 0, 0.35].map((z): ItemPart => ({ shape: { kind: 'box', w: 1.2, h: 0.1, d: 0.1 }, pos: [0, -0.005, z] })),
    ],
  },
  woodenChair: {
    id: 'woodenChair', material: 'waste', massKg: 4.5,
    parts: [
      { shape: { kind: 'box', w: 0.42, h: 0.04, d: 0.4 } },
      { shape: { kind: 'box', w: 0.42, h: 0.46, d: 0.03 }, pos: [0, 0.25, -0.19] },
      { shape: { kind: 'box', w: 0.44, h: 0.44, d: 0.42 }, pos: [0, -0.24, 0] },
    ],
  },
  rubbleBag: {
    id: 'rubbleBag', material: 'waste', massKg: 28,
    parts: [{ shape: { kind: 'blob', rx: 0.3, ry: 0.24, rz: 0.28 } }],
  },
  pvcPipe: {
    id: 'pvcPipe', material: 'waste', massKg: 2, ccd: true, angularDamping: ROLLING_DAMPING,
    parts: [{ shape: { kind: 'cylinder', r: 0.055, h: 2.0 }, rotDeg: [0, 0, 90] }],
  },
  sofa: {
    id: 'sofa', material: 'waste', massKg: 38,
    parts: [
      { shape: { kind: 'box', w: 1.8, h: 0.4, d: 0.8 } },
      { shape: { kind: 'box', w: 1.8, h: 0.45, d: 0.2 }, pos: [0, 0.4, -0.3] },
    ],
  },
  barbecue: {
    id: 'barbecue', material: 'steel', massKg: 11,
    parts: [
      { shape: { kind: 'cylinder', r: 0.28, h: 0.3 }, pos: [0, 0.12, 0] },
      { shape: { kind: 'box', w: 0.5, h: 0.6, d: 0.5 }, pos: [0, -0.33, 0] },
    ],
  },
  fencePanel: {
    id: 'fencePanel', material: 'steel', massKg: 10, ccd: true,
    parts: [{ shape: { kind: 'box', w: 1.6, h: 0.9, d: 0.02 } }],
  },
  bikeFrame: {
    id: 'bikeFrame', material: 'aluminium', massKg: 2.5, ccd: true,
    parts: [
      { shape: { kind: 'cylinder', r: 0.022, h: 0.56 }, pos: [0.02, 0.2, 0], rotDeg: [0, 0, 90] },
      { shape: { kind: 'cylinder', r: 0.025, h: 0.66 }, pos: [0.04, -0.02, 0], rotDeg: [0, 0, -52] },
      { shape: { kind: 'cylinder', r: 0.02, h: 0.5 }, pos: [-0.24, -0.02, 0], rotDeg: [0, 0, 12] },
    ],
  },
  electricMotor: {
    id: 'electricMotor', material: 'copper', massKg: 14,
    parts: [
      { shape: { kind: 'cylinder', r: 0.14, h: 0.32 }, rotDeg: [0, 0, 90] },
      { shape: { kind: 'box', w: 0.3, h: 0.04, d: 0.24 }, pos: [0, -0.14, 0] },
    ],
  },

  // --- Composites: several materials, to be broken first ---
  washingMachine: {
    id: 'washingMachine', material: 'waste', massKg: 26, ccd: true, composite: COMPOSITES.washingMachine,
    parts: [{ shape: { kind: 'box', w: 0.58, h: 0.82, d: 0.56 } }],
  },
  crtTv: {
    id: 'crtTv', material: 'waste', massKg: 14, ccd: true, composite: COMPOSITES.crtTv,
    parts: [
      { shape: { kind: 'box', w: 0.62, h: 0.46, d: 0.22 }, pos: [0, 0, 0.11] },
      { shape: { kind: 'box', w: 0.46, h: 0.36, d: 0.24 }, pos: [0, -0.02, -0.12] },
    ],
  },
  officeChair: {
    id: 'officeChair', material: 'waste', massKg: 8, ccd: true, composite: COMPOSITES.officeChair,
    parts: [
      { shape: { kind: 'box', w: 0.5, h: 0.1, d: 0.48 } },
      { shape: { kind: 'box', w: 0.46, h: 0.52, d: 0.09 }, pos: [0, 0.36, -0.24], rotDeg: [-8, 0, 0] },
      { shape: { kind: 'cylinder', r: 0.05, h: 0.34 }, pos: [0, -0.2, 0] },
      { shape: { kind: 'cylinder', r: 0.31, h: 0.12 }, pos: [0, -0.4, 0] },
    ],
  },
  glazedWindow: {
    id: 'glazedWindow', material: 'waste', massKg: 10, ccd: true, composite: COMPOSITES.glazedWindow,
    parts: [{ shape: { kind: 'box', w: 1.05, h: 0.9, d: 0.08 } }],
  },
  deskFan: {
    id: 'deskFan', material: 'waste', massKg: 6, ccd: true, angularDamping: ROLLING_DAMPING, composite: COMPOSITES.deskFan,
    parts: [
      { shape: { kind: 'cylinder', r: 0.23, h: 0.2 }, pos: [0, 0.12, 0], rotDeg: [90, 0, 0] },
      { shape: { kind: 'box', w: 0.08, h: 0.16, d: 0.1 }, pos: [0, -0.18, -0.03] },
      { shape: { kind: 'cylinder', r: 0.15, h: 0.06 }, pos: [0, -0.28, 0] },
    ],
  },

  // --- Rare finds ---
  ...(Object.fromEntries(FIND_IDS.map((id) => [id, findDef(id)])) as Record<FindId, ItemDef>),
};

export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
