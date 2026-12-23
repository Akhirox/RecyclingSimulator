import type { ItemPart } from './items';

/**
 * "Trouvailles": rare finds hidden in the waste. Same format as the items (data/items.ts): `parts` are the colliders,
 * the visible shape is sculpted in entities/findModels.ts. Their front faces +Z.
 */
export type FindId =
  | 'goldenGnome' | 'vintageRadio' | 'gramophone' | 'cuckooClock' | 'toyRobot' | 'rocketToy' | 'divingHelmet' | 'typewriter'
  | 'arcadeCabinet' | 'trophyCup' | 'oldCamera' | 'musicBox' | 'sewingMachine' | 'globe' | 'crown' | 'ammonite';

export interface FindShape {
  massKg: number;
  parts: ItemPart[];
}

export const FIND_SHAPES: Record<FindId, FindShape> = {
  goldenGnome: {
    massKg: 4,
    parts: [
      { shape: { kind: 'cylinder', r: 0.15, h: 0.36 }, pos: [0, -0.12, 0] },
      { shape: { kind: 'cylinder', r: 0.09, h: 0.22 }, pos: [0, 0.17, 0] },
    ],
  },
  vintageRadio: { massKg: 5, parts: [{ shape: { kind: 'box', w: 0.5, h: 0.32, d: 0.2 } }] },
  gramophone: {
    massKg: 7,
    parts: [
      { shape: { kind: 'box', w: 0.38, h: 0.18, d: 0.38 }, pos: [0, -0.26, 0] },
      { shape: { kind: 'box', w: 0.42, h: 0.42, d: 0.32 }, pos: [0, 0.14, 0.02] },
    ],
  },
  cuckooClock: {
    massKg: 3,
    parts: [
      { shape: { kind: 'box', w: 0.36, h: 0.44, d: 0.2 }, pos: [0, 0.08, 0] },
      { shape: { kind: 'box', w: 0.18, h: 0.22, d: 0.08 }, pos: [0, -0.25, 0] },
    ],
  },
  toyRobot: {
    massKg: 1.5,
    parts: [
      { shape: { kind: 'box', w: 0.32, h: 0.24, d: 0.17 } },
      { shape: { kind: 'box', w: 0.17, h: 0.16, d: 0.15 }, pos: [0, 0.2, 0] },
      { shape: { kind: 'box', w: 0.22, h: 0.16, d: 0.2 }, pos: [0, -0.2, 0.01] },
    ],
  },
  rocketToy: {
    massKg: 1.2,
    parts: [
      { shape: { kind: 'cylinder', r: 0.1, h: 0.56 }, pos: [0, 0.07, 0] },
      { shape: { kind: 'box', w: 0.3, h: 0.16, d: 0.3 }, pos: [0, -0.25, 0] },
    ],
  },
  divingHelmet: {
    massKg: 12,
    parts: [
      { shape: { kind: 'cylinder', r: 0.2, h: 0.36 }, pos: [0, 0.05, 0] },
      { shape: { kind: 'cylinder', r: 0.25, h: 0.09 }, pos: [0, -0.175, 0] },
    ],
  },
  typewriter: {
    massKg: 9,
    parts: [
      { shape: { kind: 'box', w: 0.42, h: 0.16, d: 0.4 }, pos: [0, -0.04, 0] },
      { shape: { kind: 'box', w: 0.52, h: 0.08, d: 0.09 }, pos: [0, 0.08, -0.1] },
    ],
  },
  arcadeCabinet: { massKg: 12, parts: [{ shape: { kind: 'box', w: 0.44, h: 0.88, d: 0.42 } }] },
  trophyCup: {
    massKg: 3,
    parts: [
      { shape: { kind: 'cylinder', r: 0.11, h: 0.14 }, pos: [0, -0.21, 0] },
      { shape: { kind: 'cylinder', r: 0.14, h: 0.42 }, pos: [0, 0.07, 0] },
    ],
  },
  oldCamera: { massKg: 3, parts: [{ shape: { kind: 'box', w: 0.32, h: 0.3, d: 0.34 } }] },
  musicBox: {
    massKg: 2,
    parts: [
      { shape: { kind: 'box', w: 0.34, h: 0.16, d: 0.26 }, pos: [0, -0.1, 0] },
      { shape: { kind: 'box', w: 0.32, h: 0.22, d: 0.05 }, pos: [0, 0.07, -0.13] },
    ],
  },
  sewingMachine: {
    massKg: 11,
    parts: [
      { shape: { kind: 'box', w: 0.54, h: 0.09, d: 0.24 }, pos: [0, -0.165, 0] },
      { shape: { kind: 'box', w: 0.46, h: 0.3, d: 0.12 }, pos: [0.02, 0.03, 0] },
    ],
  },
  globe: {
    massKg: 2.5,
    parts: [
      { shape: { kind: 'cylinder', r: 0.17, h: 0.36 }, pos: [0, 0.06, 0] },
      { shape: { kind: 'cylinder', r: 0.14, h: 0.1 }, pos: [0, -0.2, 0] },
    ],
  },
  crown: { massKg: 1.5, parts: [{ shape: { kind: 'cylinder', r: 0.155, h: 0.2 } }] },
  ammonite: { massKg: 8, parts: [{ shape: { kind: 'cylinder', r: 0.21, h: 0.14 } }] },
};

export const FIND_IDS = Object.keys(FIND_SHAPES) as FindId[];
