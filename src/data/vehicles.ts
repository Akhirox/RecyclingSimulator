// Looks of the vehicles (GDD § 10): colors only, their dimensions are in WORLD.traffic. No real brand, no real logo.

export const VEHICLE_LOOK = {
  /** Private cars and vans pick one of WORLD.traffic.bodyColors; trucks pick a fleet: cab, stripe, body of the tipper. */
  dumpFleets: [
    { cab: 0x2f6db5, stripe: 0xf4f1e6, bed: 0x7f8c3f },
    { cab: 0xe0a21c, stripe: 0x2b2f35, bed: 0x8a5a3a },
    { cab: 0x3f8f5a, stripe: 0xf2c230, bed: 0x5b6a78 },
    { cab: 0xb5483a, stripe: 0xf4f1e6, bed: 0x6a6f74 },
    { cab: 0xe9e4d6, stripe: 0x3f78bd, bed: 0x3f78bd },
  ],
  hookFleets: [
    { cab: 0xe06a1f, stripe: 0xf4f1e6 },
    { cab: 0xf0ece0, stripe: 0x2f9d86 },
    { cab: 0xb83a35, stripe: 0xf2c230 },
    { cab: 0x35677f, stripe: 0xf4f1e6 },
    { cab: 0x6d8f3a, stripe: 0xf4f1e6 },
  ],
  flatFleets: [
    { cab: 0xf0ece0, stripe: 0xd9442f, bed: 0x8a3a30 },
    { cab: 0x3f8f92, stripe: 0xf4f1e6, bed: 0x34555c },
    { cab: 0xe3ae38, stripe: 0x2b2f35, bed: 0x4a4f55 },
    { cab: 0x6f7f4a, stripe: 0xf2c230, bed: 0x4a4238 },
  ],
  trikes: [
    { frame: 0xc2503c, box: 0xe9b64a },
    { frame: 0x3f8f7a, box: 0xeae2cc },
    { frame: 0x3f6fa8, box: 0xd9744a },
  ],
  /** Little things that make them somebody's: how often on the dashboard, at the mirror, a dog in the free seat, stickers behind, a mascot on a truck's grille. */
  charms: { dash: 0.45, mirror: 0.4, dog: 0.14, stickers: 0.45, mascot: 0.3 },
  /** Emblem on the vans' flanks, with its stripe color. */
  vanLiveries: [
    { emblem: 'house', color: 0xf2b632 },
    { emblem: 'leaf', color: 0x5cb85c },
    { emblem: 'bolt', color: 0xe8553a },
    { emblem: 'drop', color: 0x2f8fd0 },
    { emblem: 'wrench', color: 0x4a5a78 },
    { emblem: 'flower', color: 0xd9607a },
    { emblem: 'none', color: 0xffffff },
  ] as const,
  /** Tipper: the tailgate opens this many times the bed's angle (1 = it hangs straight down). */
  tailgateSwing: 1.7,
  containerFrame: 0x1f5c50,
  /** Share of the cars that come with a loaded roof rack. */
  roofRackChance: 0.45,
  /** Windows: tint, opacity, strength of the sky's reflection; clear lenses of the headlights. */
  glass: { color: 0x2b4450, opacity: 0.27, rough: 0.06, reflect: 2.2, lens: 0xf4f8ff },
  /** Cabins: trim, dashboard, seats. `glow`: light of their own, or they would be too dark behind the glass. */
  cabin: { glow: 0.07, trim: 0x4d473f, dash: 0x383430, floor: 0x2b2826, seats: [0x59606b, 0x7a6552, 0x46607c, 0x6b4a48] },
  /** The people in the vehicles: everything is drawn at random. */
  people: {
    passengerChance: { car: 0.4, van: 0.35, truck: 0.15 }, glow: 0.14, headScale: 1.1,
    skins: [0xf0c4a0, 0xe0a87c, 0xc68a5e, 0x9a6844, 0x6f4a32],
    hairs: [0x2b221d, 0x5a3a24, 0x8a5a30, 0xd9a850, 0xb04a22, 0xb9b4ac],
    tops: [0x3f78bd, 0xc2503c, 0xe3ae38, 0x57935a, 0x8a5aa8, 0xe8e2d2, 0x3f8f92],
    trousers: [0x34455e, 0x4a4238, 0x3a3d42],
    /** Work clothes (truck drivers wear them more often): high-visibility vests and their bands. */
    vests: [0xf28a1c, 0xd6e02e], vestBand: 0xeef0ea, vestChance: { car: 0.08, van: 0.35, truck: 0.7 },
    caps: [0xc2503c, 0x2f5fa8, 0x3a7d4f, 0xe3ae38, 0x33363c],
    hairStyles: ['short', 'short', 'quiff', 'bun', 'long', 'bald', 'cap', 'cap', 'beanie'] as const,
    beardChance: 0.3, moustacheChance: 0.25, glassesChance: 0.25, sleevesChance: 0.55,
  },
  /** A driver's head follows the player within `lookM` (m), unless they stand behind (`lookMaxFrom`, rad); waving arm. */
  driver: { lookM: 11, lookMaxFrom: 2.4, maxYaw: 1.35, idleYaw: 0.16, turnRate: 6, waveRate: 11, waveSwing: 0.32 },
};
