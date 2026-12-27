// Decor around the yard (no three.js). Visual only.

/** A thing hanging on the fence, inside: side, position along it (m). `color`: flowers of a trellis. */
export interface FenceDetail { kind: 'extinguisher' | 'cabinet' | 'hose' | 'notice' | 'tools' | 'trellis'; side: 'n' | 's' | 'e' | 'w'; t: number; color?: number }
const FLOWERS = { pink: 0xe88fb0, violet: 0xa88ae0, white: 0xf6eede, yellow: 0xf2cc4a, red: 0xe0604a };

export const SCENERY = {
  seed: 1234,
  /** Wooden fence: total height, block base height, thickness, distance between posts. */
  fence: { height: 2.4, base: 0.35, thickness: 0.2, postStep: 3, tint: 0xfff1de, postColor: 0x4d555c },
  /** Length (m) of the public road's mesh; its ends are lost in the haze. */
  roadLength: 900,
  hedgeStep: 3.1,

  /** The yard's painted ground (see entities/yardPaint and render/groundMaterial). Meters, world x / z. */
  ground: {
    /** Size (px) of the maps covering the whole yard. */
    mapSize: 2048,
    /** Concrete slabs and the joints between them. */
    slab: 5, joint: 0.035,
    concreteTint: 0xf4f1ea, asphaltTint: 0xe6e8ee, white: 0xe9e7de, yellow: 0xf0b323,
    /** Asphalt in front of the pads and the unloading zone. */
    apron: { padMargin: 2, padGap: 0.3, zoneMargin: 0.9, flare: 2.6 },
    arrowsX: [15.8, 3.4, -9.2, -16],
    padNumberZ: 8.3,
    /** Pedestrian crossing on the site road and the footpath to the office. */
    crossing: { x: 7.2, width: 1.8, stripe: 0.45, pathW: 1.0, northZ: 8.6 },
    landfillStrip: 0.8,
    islands: [{ x0: 25.6, z0: 13, x1: 29.4, z1: 15.8 }, { x0: -29.4, z0: 13, x1: -25.6, z1: 15.8 }],
    storage: [{ x0: -29.3, z0: -29.3, x1: -18.8, z1: -17.8 }, { x0: 22.8, z0: -29.3, x1: 29.3, z1: -22.8 }],
    wornPaths: [[5, -2, 13, -6.5], [-5, -4, -12, -10], [7.2, 9, 5, -1], [2, -6, 12, -14]] as [number, number, number, number][],
    /** k: how full the basin is (above 0.82 there is always water in it). */
    puddles: [
      { x: -9.5, z: -20.5, r: 1.7, k: 0.98 }, { x: 21, z: 4.5, r: 1.5, k: 0.96 }, { x: -25.5, z: 5, r: 1.8, k: 0.97 },
      { x: 10.5, z: -24.5, r: 1.4, k: 0.95 }, { x: -20.5, z: 18.4, r: 1.2, k: 0.95 }, { x: 27, z: -9, r: 1.5, k: 0.96 },
    ],
    rainPuddles: 60,
    drains: [{ x0: -11, x1: 27, z: -15 }, { x0: 8, x1: 27, z: 7.5 }],
    manholes: [{ x: 9.2, z: 2.6 }, { x: -20.6, z: 7.6 }, { x: 19.4, z: -19.4 }, { x: -2.5, z: 17 }],
    patches: [
      { x: 16.2, z: 8.6, w: 3.2, d: 2.1, dark: true }, { x: -4.2, z: -21.8, w: 2.6, d: 3.6, dark: false }, { x: 6.4, z: -13.2, w: 2.2, d: 1.6, dark: true },
      { x: 20.6, z: -13.6, w: 4.2, d: 1.8, dark: false }, { x: -24.6, z: -1.2, w: 2.4, d: 3.2, dark: true }, { x: -9.8, z: -27.4, w: 3.4, d: 1.8, dark: true },
    ],
    oil: [
      { x: 0.4, z: 4.6, s: 1.5 }, { x: -7.2, z: 9.4, s: 1.2 }, { x: -11.4, z: 7.4, s: 1 }, { x: 12, z: 16.4, s: 1.4 },
      { x: 1.9, z: 27, s: 1.1 }, { x: 4.8, z: 26.8, s: 0.9 }, { x: -22.4, z: -24.2, s: 1.3 }, { x: 24.4, z: 25, s: 1 },
    ],
    rust: [{ x: -11.4, z: -10, s: 2.4 }, { x: -24, z: -20.5, s: 2.2 }, { x: 14, z: -6.5, s: 3 }, { x: 25.4, z: -26, s: 2 }],
  },

  /** Land around: flat near the site, then hills. Half size (m) of the square mesh, and where the hills start. */
  terrain: { extent: 900, flat: 95, hillHeight: 62, roadCorridor: 34, segments: 176, rings: 30 },

  /** Trees. Near ones cast shadows; `clear` rectangles keep the views on the landmarks open. */
  trees: {
    near: 52, mid: 170, forest: 900,
    midFrom: 52, midTo: 150,
    clear: [
      { x0: -20, z0: -62, x1: 54, z1: -30 }, { x0: -46, z0: -56, x1: -18, z1: -34 }, { x0: -48, z0: -30, x1: -30, z1: 16 },
      { x0: 30, z0: -34, x1: 70, z1: 12 }, { x0: 60, z0: -31, x1: 140, z1: -20 }, { x0: 60, z0: -2, x1: 140, z1: 9 }, { x0: 2, z0: 41, x1: 14, z1: 48 }, { x0: -340, z0: -131, x1: 340, z1: -113 },
    ],
    /** Rows of poplars: from (x0, z0) to (x1, z1). */
    poplars: [
      { x0: -70, z0: 46, x1: -14, z1: 46, step: 7 }, { x0: 22, z0: 46, x1: 78, z1: 46, step: 7 },
      { x0: 72, z0: -17, x1: 72, z1: -5, step: 6 }, { x0: 72, z0: 13, x1: 72, z1: 31, step: 6 },
    ],
  },
  tufts: 420, flowers: 130,

  /** Landmarks around the site, all outside the fence. */
  landmarks: {
    hall: { x: 3, z: -47, w: 36, d: 18, eave: 7.6, teeth: 5, toothRise: 2.6, wall: 0xf0e8d8, band: 0x2f7f86, roof: 0x9aa7ad, trim: 0xf0a52e, doors: [-11, -2, 7] },
    silos: [{ x: 27.5, z: -42, r: 2.3, h: 10.5 }, { x: 32.6, z: -43.5, r: 2.3, h: 10.5 }],
    waterTower: { x: 45, z: -44, h: 17, r: 3.4, color: 0xf2efe6, stripe: 0xd2573a },
    gantry: { x: -33, z: -44, span: 20, depth: 10, h: 11.5, color: 0xeda42a },
    heaps: [{ x: -32, z: -44, r: 7.5, h: 5.2 }, { x: -38.5, z: -17, r: 5, h: 4.4 }],
    excavator: { x: -37.5, z: -7.5, rot: 2.95, color: 0xeb8a1e },
    bales: { x: -35.2, z: 1.5, rows: 6, cols: 2, layers: 4 },
    containers: [
      { x: 36, z: -15, level: 0, color: 0x2e7d8c }, { x: 36, z: -15, level: 1, color: 0xc4502f }, { x: 36, z: -8.4, level: 0, color: 0xd9a22b },
      { x: 36, z: -8.4, level: 1, color: 0x3a6ea5 }, { x: 36.1, z: -8.6, level: 2, color: 0x7a9a4a }, { x: 36, z: -1.8, level: 0, color: 0xb5452f },
      { x: 39, z: -14, level: 0, color: 0x6a7f8a }, { x: 39, z: -14.2, level: 1, color: 0xe0d9c8 }, { x: 39, z: -14, level: 2, color: 0x2f6f9a }, { x: 36, z: -1.7, level: 1, color: 0xe0d9c8 },
    ],
    pylons: { from: { x: 210, z: -330 }, to: { x: 120, z: 260 }, count: 7, h: 30 },
    turbines: [{ x: -250, z: -150, s: 1 }, { x: -300, z: -60, s: 1.1 }, { x: -215, z: -235, s: 0.95 }, { x: -330, z: 60, s: 1.1 }, { x: -120, z: -330, s: 1 }],
    town: { x: 215, z: 60, houses: 70, spread: 75 },
    factory: { x: 95, z: -250 },
    farm: { x: -62, z: 86 },
    mast: { x: -190, z: -290, h: 70 },
    /** Blocks of flats at the edge of the town, and the crane building another one: x, z, floors. */
    flats: [[150, -30, 9], [172, -52, 7], [196, -36, 11]],
    crane: { x: 160, z: -84, h: 46 },
    castle: { x: 60, z: 330 },
  },

  /** Viaduct north of the site, and its train. */
  railway: { z: -122, height: 13, width: 5, span: 14, half: 330, cars: 5, carLength: 17, speed: 24, first: 12, everyS: 75 },
  /** Cars going east on the far lane of the public road. They hold before `holdX` while a client is on that lane. */
  passing: { z: 39, half: 330, speed: 14, gapS: 16, holdX: 4, vehicles: [{ color: 0x3f8fb5, lorry: false }, { color: 0xd2703f, lorry: true }, { color: 0xe9c84a, lorry: false }] },
  /** Pigeons: where the flock settles (x, z), always where the player builds nothing; how close one may come (m). */
  pigeons: { count: 8, spread: 1.5, scareM: 4.5, flySpeed: 9, flyHeight: 4.5, spots: [[-9.6, 21.9], [-20.6, -22], [25.6, -25.2], [3, 21.9], [-7.5, 25.8], [-27.4, 14.4]] as [number, number][] },

  /** Animated touches. */
  life: {
    birds: { count: 11, height: 26, radius: 85, speed: 7 },
    leaves: 26,
    smoke: { puffs: 9, riseS: 16 },
  },

  /** Props in the yard's corners (solid; their area is in WORLD.layout.noBuild). */
  props: {
    container: { x: -26.3, z: -21, rot: 1, color: 0x2f6f9a, length: 6.1, width: 2.44, height: 2.6 },
    pallets: [
      { x: -21.5, z: -27.5, stack: 6 }, { x: -19.9, z: -27.6, stack: 3 }, { x: 26.5, z: -27.5, stack: 5 }, { x: 24.8, z: -27.6, stack: 8 },
    ],
    barrels: [
      { x: -23.4, z: -28.4, color: 0x2e6db0 }, { x: -22.9, z: -29, color: 0x2e6db0 }, { x: -22.5, z: -28.3, color: 0xc0392b },
      { x: 27.8, z: -24.2, color: 0x2e8b57 }, { x: 27.1, z: -23.4, color: 0x2e8b57 },
    ],
    tank: { x: 23.8, z: -24.6 },
    /** Lamp posts just outside the fence, leaning over it. */
    lamps: [
      { x: -31, z: -15 }, { x: -31, z: 15 }, { x: 31, z: -16.6 }, { x: 31, z: 15 }, { x: -15, z: -31 }, { x: 15, z: -31 },
    ],
  },
  /** Fence, inside, between its posts (every 3 m). Kept clear of the posters, of the mural's place and of the gates. */
  fenceDetails: [
    { kind: 'trellis', side: 'n', t: -16.5, color: FLOWERS.pink }, { kind: 'cabinet', side: 'n', t: -12.6 }, { kind: 'extinguisher', side: 'n', t: -7.4 },
    { kind: 'trellis', side: 'n', t: -4.5, color: FLOWERS.white },
    { kind: 'extinguisher', side: 'w', t: -14.2 }, { kind: 'trellis', side: 'w', t: -7.5, color: FLOWERS.violet }, { kind: 'tools', side: 'w', t: -1.5 },
    { kind: 'trellis', side: 'w', t: 1.5, color: FLOWERS.yellow }, { kind: 'notice', side: 'w', t: 4.5 }, { kind: 'trellis', side: 'w', t: 10.5, color: FLOWERS.pink },
    { kind: 'cabinet', side: 'e', t: -22.4 }, { kind: 'trellis', side: 'e', t: -16.5, color: FLOWERS.red }, { kind: 'extinguisher', side: 'e', t: -8.4 },
    { kind: 'trellis', side: 'e', t: -4.5, color: FLOWERS.white }, { kind: 'hose', side: 'e', t: -1.6 }, { kind: 'trellis', side: 'e', t: 4.5, color: FLOWERS.violet },
    { kind: 'notice', side: 'e', t: 7.5 }, { kind: 'trellis', side: 'e', t: 10.5, color: FLOWERS.pink },
    { kind: 'trellis', side: 's', t: -15.9, color: FLOWERS.white }, { kind: 'hose', side: 's', t: -7.4 }, { kind: 'trellis', side: 's', t: -4.35, color: FLOWERS.red },
    { kind: 'trellis', side: 's', t: 13, color: FLOWERS.yellow },
  ] as FenceDetail[],
  /** What is stored in the two corners (solid): center and footprint. */
  storage: {
    forklift: { x: 26.6, z: -25.7, ry: 0.12, w: 2.7, d: 1.6 },
    tyres: [{ x: -28.9, z: -28.9, w: 0.8, d: 0.8, n: 5 }, { x: -28.05, z: -29, w: 0.8, d: 0.8, n: 3 }, { x: -28.8, z: -28.05, w: 0.8, d: 0.8, n: 4 }],
    drums: [{ x: -24.3, z: -28.9, ry: 0.1, color: 0xd2573a, w: 1.2, d: 0.8 }, { x: -25.9, z: -28.7, ry: -0.15, color: 0x2f7fb0, w: 1.2, d: 0.9 }, { x: 29, z: -26, ry: 1.5, color: 0x3f9a58, w: 0.9, d: 1.2 }],
    bigBags: [{ x: 23.6, z: -26.4, color: 0x2f9e6a, w: 1.1, d: 1.1 }, { x: 23.4, z: -27.7, color: 0x2f7fb0, w: 1.1, d: 1.1 }],
    gas: { x: 28.6, z: -29.1, ry: 0, w: 1.6, d: 0.9 },
    cones: { x: 23.2, z: -29.2 },
  },
  /** Traffic cones on the painted islands, off the vehicles' path. Not solid. */
  cones: [{ x: 26.4, z: 13.6 }, { x: 28.6, z: 13.5 }, { x: -26.4, z: 13.6 }, { x: -28.6, z: 13.6 }, { x: 24, z: -28.6 }],
  /** South of the site road: the staff's lawn and car park. */
  south: {
    lawn: { x0: -19.5, z0: 21, x1: -2, z1: 29.6 },
    trees: [{ x: -16, z: 25.5, scale: 0.8 }, { x: -6.5, z: 27.4, scale: 0.72 }],
    birches: [{ x: -13.2, z: 28.2, scale: 0.8 }, { x: -18.4, z: 24.4, scale: 0.7 }],
    bushes: [{ x: -18.5, z: 22, scale: 0.9 }, { x: -3, z: 22.2, scale: 0.8 }, { x: -11, z: 29, scale: 1 }, { x: -18.7, z: 28.7, scale: 1 }],
    picnic: { x: -11, z: 24.5 },
    bench: { x: -5, z: 24 },
    parking: { x0: 0.5, bayW: 2.8, bays: 2, depth: 5, parked: [{ kind: 'van' as const, bay: 0 }, { kind: 'car' as const, bay: 1 }] },
  },

  /** Around the office and the car park. All solid. */
  office: {
    planters: [{ x: 12.1, z: 20.4 }, { x: 15.6, z: 20.7 }],
    vending: { x: 15.45, z: 22.3 },
    bench: { x: 17.2, z: 21.2 },
    bikeRack: { x: 17.6, z: 27.4 },
    flags: [{ x: 19.9, z: 25.6, color: 0x2f9e6a }, { x: 19.9, z: 27.2, color: 0xf2efe6 }, { x: 19.9, z: 28.8, color: 0x2f7fb0 }],
    flagHeight: 7,
    garden: { x0: 15.9, z0: 23.6, x1: 20.3, z1: 29.6 },
  },
};
