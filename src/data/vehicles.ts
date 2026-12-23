// Looks of the vehicles (GDD § 10): colors only, their dimensions are in WORLD.traffic. No real brand, no real logo.

export const VEHICLE_LOOK = {
  /** Private cars and vans pick one of WORLD.traffic.bodyColors; trucks pick a fleet: cab, stripe, body of the tipper. */
  dumpFleets: [
    { cab: 0x2f6db5, stripe: 0xf4f1e6, bed: 0x7f8c3f },
    { cab: 0xe0a21c, stripe: 0x2b2f35, bed: 0x8a5a3a },
    { cab: 0x3f8f5a, stripe: 0xf2c230, bed: 0x5b6a78 },
  ],
  hookFleets: [
    { cab: 0xe06a1f, stripe: 0xf4f1e6 },
    { cab: 0xf0ece0, stripe: 0x2f9d86 },
    { cab: 0xb83a35, stripe: 0xf2c230 },
  ],
  /** Emblem on the vans' flanks, with its stripe color. */
  vanLiveries: [
    { emblem: 'house', color: 0xf2b632 },
    { emblem: 'leaf', color: 0x5cb85c },
    { emblem: 'bolt', color: 0xe8553a },
    { emblem: 'none', color: 0xffffff },
  ] as const,
  /** Tipper: the tailgate opens this many times the bed's angle (1 = it hangs straight down). */
  tailgateSwing: 1.7,
  containerFrame: 0x1f5c50,
  /** Share of the cars that come with a loaded roof rack. */
  roofRackChance: 0.45,
};
