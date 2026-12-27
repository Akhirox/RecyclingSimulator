import type { ItemId } from './items';

/** Sound (GDD § 10): every sound is synthesized with the WebAudio API, no audio file. */

export const AUDIO = {
  /** Saved settings (separate from the game save). */
  settingsKey: 'recycling-sim-audio',
  defaultVolume: 0.8,
  /** Bus levels under the master volume. */
  bus: { sfx: 0.9, ambience: 0.35, ui: 0.6 },
  /** One-shot sounds playing at once; beyond, new world sounds are dropped (UI sounds always play). */
  maxVoices: 28,
  /** Spatial sounds: full level within refM, then 1/distance; silent past maxM. */
  refM: 3,
  maxM: 70,
  rolloff: 1.1,
  /** Wind level while playing, and behind the pause screen (the testers found 1 / 0.3 too loud). */
  wind: 0.4,
  windPaused: 0.12,
};

/** Impacts: detected from a sudden velocity change of a loose item (the physics has no contact events here). */
export const IMPACT = {
  /** Velocity change in one physics step (m/s) that counts as a hit, besides gravity. */
  minDv: 1.3,
  /** Change giving the loudest hit. */
  fullDv: 7,
  /** An item can't sound again before this (s). */
  cooldownS: 0.09,
  /** Hits heavier than this intensity raise a dust puff on the ground. */
  dustIntensity: 0.55,
  /** Mass giving full weight to a hit (kg). */
  fullMassKg: 18,
};

/** Player sounds. */
export const PLAYER_SOUND = {
  /** Distance between two robot steps (m). */
  stepM: 1.9,
  /** Falling faster than this when touching the ground: a landing clunk (m/s). */
  landSpeed: 3.5,
  /** An item released faster than this was thrown (m/s). */
  throwSpeed: 3.5,
  /** A deposit counts as the player's own if they held the item this recently (s). */
  handledS: 8,
};

/** Day sounds: closing warnings at these real seconds left, ticks over the last ones. */
export const DAY_SOUND = {
  warnS: 120,
  urgentS: 60,
  ticksFromS: 10,
};

/** Vehicles: engine pitch, reverse beeper. */
export const VEHICLE_SOUND = {
  idleHz: 32,
  hzPerMps: 9,
  beepEveryS: 0.9,
  /** Vehicles with a reverse beeper (pros' vehicles). */
  beeper: ['van', 'dumpTruck', 'hookTruck', 'flatbed'] as string[],
  /** No engine, no pump. */
  silent: ['cargoTrike'] as string[],
};

export type ImpactSound =
  | 'metalSolid' | 'metalHollow' | 'metalSheet' | 'metalPipe' | 'cans' | 'wire'
  | 'wood' | 'plastic' | 'rubber' | 'bag' | 'soft' | 'cardboard' | 'rubble';

/** How each item sounds when it hits something. */
export const ITEM_SOUND: Record<ItemId, ImpactSound> = {
  baleSteel: 'metalSolid',
  baleAluminium: 'metalSheet',
  baleCopper: 'metalSolid',
  beam: 'metalSolid',
  electricMotor: 'metalSolid',
  rim: 'metalSolid',
  drum: 'metalHollow',
  radiator: 'metalHollow',
  hotWaterTank: 'metalHollow',
  cookingPot: 'metalHollow',
  barbecue: 'metalHollow',
  toolbox: 'metalHollow',
  crumpledSheet: 'metalSheet',
  fencePanel: 'metalSheet',
  copperPipe: 'metalPipe',
  scaffoldTube: 'metalPipe',
  windowProfile: 'metalPipe',
  ladder: 'metalPipe',
  gardenChair: 'metalPipe',
  bikeFrame: 'metalPipe',
  bikeWheel: 'metalPipe',
  canBag: 'cans',
  wireCoil: 'wire',
  cableReel: 'wood',
  plank: 'wood',
  pallet: 'wood',
  woodenChair: 'wood',
  plasticChair: 'plastic',
  bucket: 'plastic',
  pvcPipe: 'plastic',
  tire: 'rubber',
  trashBag: 'bag',
  mattress: 'soft',
  carpetRoll: 'soft',
  sofa: 'soft',
  cardboardBox: 'cardboard',
  rubbleBag: 'rubble',
  washingMachine: 'metalHollow',
  shoppingTrolley: 'metalPipe',
  gasBottle: 'metalHollow',
  wheelbarrow: 'metalSheet',
  bathtub: 'metalSolid',
  tinCan: 'cans',
  satelliteDish: 'metalSheet',
  roadSign: 'metalSheet',
  keg: 'metalHollow',
  coffeePot: 'cans',
  ventDuct: 'metalSheet',
  copperCauldron: 'metalHollow',
  tapSet: 'metalPipe',
  heatCoil: 'wire',
  suitcase: 'cardboard',
  gardenGnome: 'rubble',
  skateboard: 'wood',
  teddyBear: 'soft',
  toilet: 'rubble',
  parasol: 'wood',
  guitar: 'wood',
  microwave: 'metalSheet',
  miniFridge: 'metalHollow',
  bicycle: 'metalPipe',
  crtTv: 'plastic',
  officeChair: 'plastic',
  glazedWindow: 'wood',
  deskFan: 'metalSheet',
  goldenGnome: 'metalSolid',
  vintageRadio: 'wood',
  gramophone: 'wood',
  cuckooClock: 'wood',
  toyRobot: 'plastic',
  rocketToy: 'plastic',
  divingHelmet: 'metalHollow',
  typewriter: 'metalSolid',
  arcadeCabinet: 'wood',
  trophyCup: 'metalHollow',
  oldCamera: 'wood',
  musicBox: 'wood',
  sewingMachine: 'metalSolid',
  globe: 'plastic',
  crown: 'metalPipe',
  ammonite: 'rubble',
};

/** Correct deposits chain up a pentatonic scale (semitones above the base note). */
export const COMBO_SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

/** A sorting robot's voice, by mood: beeps from one pitch to another (Hz), each this long (s). */
export type Chirp = 'hello' | 'job' | 'ok' | 'level' | 'sad' | 'sleep';
export const CHIRPS: Record<Chirp, [number, number, number][]> = {
  hello: [[520, 780, 0.12], [780, 700, 0.07], [880, 1180, 0.16]],
  job: [[700, 720, 0.07], [930, 950, 0.1]],
  ok: [[820, 1040, 0.08]],
  level: [[620, 640, 0.08], [780, 800, 0.08], [930, 950, 0.08], [1240, 1260, 0.2]],
  sad: [[560, 480, 0.14], [430, 330, 0.2]],
  sleep: [[620, 420, 0.2], [420, 300, 0.28]],
};

/** The site radio's tune: chords (semitones from A3), one bar each, and the melody (one note per step, null: rest). */
export const RADIO = {
  stepS: 0.3,
  heardM: 32,
  chords: [[-4, 0, 3, 7], [-7, -4, 0, 3], [1, 5, 8, 12], [-2, 2, 5, 8]],
  melody: [15, null, 12, 10, null, 8, 10, null, 12, null, null, 8, 5, null, 3, null, 8, 10, 12, null, 17, null, 15, 12, null, 10, null, 8, null, null, null, null] as (number | null)[],
};
