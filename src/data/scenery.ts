// Decor around the yard (no three.js). Visual only.

export const SCENERY = {
  seed: 1234,
  /** Wooden fence: total height, block base height, thickness, distance between posts. */
  fence: { height: 2.4, base: 0.35, thickness: 0.2, postStep: 3 },
  grassSize: 480,
  hedgeStep: 2.2,
  trees: 140,
  /** How far beyond the first row trees are scattered (m). */
  treeFar: 70,
  autumnShare: 0.18,
  /** Props in the yard's corners (solid; their area is in WORLD.layout.noBuild). */
  props: {
    container: { x: -26.3, z: -21, rot: 1, color: 0x2f6f9a, length: 6.1, width: 2.44, height: 2.6 },
    pallets: [
      { x: -21.5, z: -27.5, stack: 6 }, { x: -19.9, z: -27.6, stack: 3 }, { x: 26.5, z: -27.5, stack: 5 }, { x: 24.8, z: -27.6, stack: 8 },
    ],
    barrels: [
      { x: -22.8, z: -24.6, color: 0x2e6db0 }, { x: -22.1, z: -25.4, color: 0x2e6db0 }, { x: -21.3, z: -24.7, color: 0xc0392b },
      { x: 27.8, z: -24.2, color: 0x2e8b57 }, { x: 27.1, z: -23.4, color: 0x2e8b57 },
    ],
    tank: { x: 23.8, z: -24.6 },
    /** Lamp posts just outside the fence, leaning over it. */
    lamps: [
      { x: -31, z: -15 }, { x: -31, z: 15 }, { x: 31, z: -15 }, { x: 31, z: 15 }, { x: -15, z: -31 }, { x: 15, z: -31 },
    ],
  },
  /** South of the site road: the staff's lawn and car park. */
  south: {
    lawn: { x0: -19.5, z0: 21, x1: -2, z1: 29.6 },
    trees: [{ x: -16, z: 25.5, scale: 1.1 }, { x: -6.5, z: 27, scale: 0.9, leaf: 0xc9762e }],
    bushes: [{ x: -18.5, z: 22, scale: 0.55 }, { x: -3, z: 22.2, scale: 0.5 }, { x: -11, z: 29, scale: 0.6 }, { x: -18.7, z: 28.7, scale: 0.6 }],
    picnic: { x: -11, z: 24.5 },
    bench: { x: -5, z: 24 },
    parking: { x0: 0.5, bayW: 2.8, bays: 2, depth: 5, parked: [{ kind: 'van' as const, bay: 0 }, { kind: 'car' as const, bay: 1 }] },
  },
  hills: [
    { x: -120, z: -150, r: 70, h: 18 },
    { x: 40, z: -170, r: 90, h: 24 },
    { x: 160, z: -60, r: 60, h: 14 },
    { x: -170, z: 40, r: 80, h: 20 },
    { x: 150, z: 120, r: 70, h: 16 },
  ],
};
