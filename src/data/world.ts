// Yard layout data (no three.js).

/**
 * Yard layout (GDD § 10). Units: meters. Y is up, the player spawns looking towards -Z.
 * Rectangles are given as center (x, z) + size (w along X, d along Z).
 */
export interface Rect { x: number; z: number; w: number; d: number }

export const WORLD = {
  ground: { halfSize: 30, thickness: 3, color: 0x9c9a94 },
  /**
   * Safety net: below these heights (m) something has fallen through the world. The player goes back to the start
   * point, an item back above the unloading zone (it still has to be dealt with).
   */
  fallReset: { playerY: -6, itemY: -8, itemDropY: 1.5 },
  skyColor: 0xbfd6e6,
  fog: { near: 45, far: 110 },

  unloadingZone: { x: 0, z: -2, w: 9, d: 8, lineWidth: 0.18, color: 0xf2c230 },

  /**
   * Sorting bins. Each bin has its own backstop panel (local +X side) with its sign, so bins placed side by side
   * form a wall that long throws bounce off. The player can move them (GDD § 3.4); the landfill stays put.
   */
  bins: {
    length: 4.2, width: 2.6, height: 1.5, wallThickness: 0.1,
    /** Semi-buried: the bin sits in a pit, its rim `rimHeight` above the ground (like in a real recycling centre). */
    rimHeight: 0.8,
    /** Concrete kerb around the pit (part of the footprint). */
    kerb: 0.2,
    /** Height of the invisible player-only wall above the rim. */
    playerBarrier: 1.6,
    /** Material name painted on both long sides. */
    label: { width: 1.9, height: 0.42 },
    bodyColor: 0x3d4a3f,
    /** Starting layout, one per bin of BIN_DEFS: center (x, z) and rotation in quarter turns. */
    defaultLayout: [
      { x: 15, z: -9.5, rot: 0 },
      { x: 15, z: -6.5, rot: 0 },
      { x: 15, z: -3.5, rot: 0 },
    ],
  },

  /**
   * Drop-off pads for the hook-lift trucks' containers (GDD § 4.3), north of the site road, west of the zone.
   * The truck drives past its pad, then reverses through a quarter turn onto it.
   */
  dropPads: {
    /** The third pad is an upgrade (GDD § 8.4). */
    pads: [{ x: -7.5, z: 3.5 }, { x: -11, z: 3.5 }, { x: -14.5, z: 3.5 }],
    /** Radius of the reversing quarter turn from the site road onto a pad. */
    reverseR: 4,
    container: { length: 4.4, width: 2.4, height: 1.1, wall: 0.08, color: 0x2f7d6d },
    lineColor: 0xe8e8e8,
    /** Gap between the truck's rear and the container's +Z end. */
    gap: 0.4,
    dropS: 2.2,
  },

  /** Yard layout editing (GDD § 3.4). Rectangles in world space, x0 < x1, z0 < z1. */
  layout: {
    gridStep: 0.5,
    /** Max distance (m) from the eye to the placement point. */
    maxReach: 8,
    /** Max distance to pick up a bin. */
    pickReach: 4,
    /** Placement must stay inside |x|, |z| ≤ this. */
    bound: 29.5,
    /** Where nothing can be placed: vehicle paths, unloading zone, drop-off pads, landfill, office. */
    noBuild: [
      // South of the site road: road, entrance drive with the weighbridge, office, lawn, staff parking.
      { x0: -30, z0: 12.5, x1: 30, z1: 30 },
      // Unloading zone and its bay; drop-off pads and their bays.
      { x0: -5.5, z0: -7, x1: 5.5, z1: 12.5 },
      { x0: -17, z0: 0.8, x1: -5.5, z1: 12.5 },
      // Landfill.
      { x0: -21.8, z0: -15.2, x1: -12.2, z1: -4.8 },
      // Decor corners (scenery props).
      { x0: -30, z0: -30, x1: -18.5, z1: -17.5 },
      { x0: 22.5, z0: -30, x1: 30, z1: -22.5 },
    ],
    validColor: 0x5fd35a, invalidColor: 0xff5b4b,
  },

  /**
   * Shelter (GDD § 8.4, bought): a roof on 4 posts over a sorting area. Only the posts are solid; bins can stand
   * under it. Size along local X (w) and Z (d).
   */
  shelter: {
    w: 10, d: 8, height: 4.3, post: 0.3, roofThickness: 0.25,
    postColor: 0x6e7378, roofColor: 0x8a929b,
  },

  /** Billboard by the road (GDD § 8.4, bought), facing the yard. */
  billboard: {
    x: 8, z: 44, w: 7, h: 3.2, bottom: 2.6,
    postColor: 0x4a4f55, panelColor: 0x2a3d55,
  },

  /** Landfill pit, on the left. Rectangle is the hole in the ground. */
  landfill: {
    x: -17, z: -10, w: 8, d: 9, depth: 2.5,
    floorColor: 0x5b4a3a,
    rail: { height: 1.25, thickness: 0.1, color: 0xd9a21b },
    /**
     * Opening in the rail on the yard side (+X), centered: items can be pushed or thrown in at ground level,
     * an invisible wall (player only) keeps the player from falling in.
     */
    opening: 6,
    playerBarrier: 1.6,
  },

  /** Two gates in the south fence: in at the east, out at the west (one-way loop). */
  gates: { entryX: 24, exitX: -24, width: 7, barrierColor: 0xd94a3a },

  /**
   * Site road (one-way, westwards along z, with a leg down to each gate) and the public road outside.
   * Vehicles drive on the right: on the public road, the westbound lane is the near one (smaller z).
   */
  road: {
    z: 16, width: 5.5, cornerR: 6, stepM: 0.6,
    lineColor: 0xeeeeea,
    outside: { z: 37, width: 8, length: 260 },
  },

  /**
   * Weighbridge on the entrance drive, between the gate and the bend (length along Z): every vehicle stops on it
   * (GDD § 4.6). It is long enough for the longest one, clear of the gate behind and of the barrier in front.
   */
  weighbridge: { x: 24, z: 25.7, length: 7.8, width: 3.6 },
  /** Barrier at the end of the weighbridge: closed until the driver is let in. The arm is hinged on its east post. */
  barrier: { z: 21.05, postX: 27.35, armLength: 5.4, armY: 1.02, openS: 0.9 },
  /** Reception, on the drivers' side of the entrance drive: weight display, interphone, agent's booth (once bought). */
  reception: {
    display: { x: 20.9, z: 20.2 },
    intercom: { x: 21.3, z: 24 },
    booth: { x: 19.5, z: 22, w: 1.6, d: 1.6 },
  },

  /**
   * Road traffic (GDD § 4.1). Vehicles are visual only (no collider). They queue on the public road, enter by the
   * east gate, stop on the weighbridge, reverse onto the unloading zone's bay (or a pad's), drive on and leave by the west gate.
   */
  traffic: {
    /** Public road lanes (z): westbound near lane where vehicles queue, far lane used to overtake the queue. */
    inLaneZ: 35, overtakeZ: 39,
    spawnX: 110, despawnX: -110,
    /** Queue on the near lane, east of the entry gate: front slot and spacing (along x). */
    queueFrontX: 36, queueSpacing: 9.5,
    /** Radius of the turns between the public road and the gates. */
    turnR: 5,
    /** Radius of the reversing quarter turn onto the unloading zone's bay. */
    zoneTurnR: 5,
    /** Where the load leaves the vehicle, behind its rear (m, min and spread), and how fast it is pushed out (m/s): far enough that it lands on the zone, not on its edge. */
    /** Places tried for each item, wait before trying again (s), and tries before it goes out anyway. */
    dumpPlaces: 6, dumpRetryS: 0.06, dumpMaxTries: 12,
    dumpBack: [1, 0.5], dumpPush: [2.5, 2.5],
    /** Gap between the vehicle's rear and the back edge (+Z) of the unloading zone. */
    stopGap: 0.6,
    speed: 7, reverseSpeed: 3.2, queueSpeed: 9,
    /** Stop (s) when switching between forward and reverse. */
    gearPauseS: 0.5,
    /** Driving (m/s²): acceleration, braking, and the sideways acceleration allowed in a turn (sets the turn speed). */
    accel: 2.2, decel: 2.8, lateralAccel: 2.2,
    /** Crawl speed (m/s) at the very end of a run, so the vehicle reaches its stop. */
    minSpeed: 0.5,
    /** The heading follows the path's chord over this length (m), then eases in over `yawRelaxM` of travel. */
    headingChordM: 2.4, yawRelaxM: 0.7,
    /** Suspension: body pitch (rad per m/s² of acceleration) and roll (rad per m/s² sideways), spring and damping. */
    pitchPerAccel: 0.01, rollPerAccel: 0.011, maxTilt: 0.032, springK: 60, springDamp: 9,
    /** Steering: the front wheels' max angle (rad), and how fast they turn (1/s). */
    maxSteer: 0.6, steerRate: 7,
    /** A vehicle leaving keeps the site "busy" until it is west of this x (past the bays it could block). */
    clearX: -6,
    openS: 1.1,
    tipAngleDeg: 42,
    hatchAngleDeg: 80,
    bodyColors: [0xc0392b, 0x2e86c1, 0xecf0f1, 0x34495e, 0x27ae60, 0xd68910, 0x7d3c98],
    chassisColor: 0x2a2c30, wheelColor: 0x1b1b1d, glassColor: 0x9cc3db,
    /** Per vehicle: overall length, width, delay between two dumped items (s), dump height (m). */
    kinds: {
      car: { length: 4.2, width: 1.8, dumpIntervalS: 0.25, dumpY: 0.9 },
      carTrailer: { length: 8.0, width: 1.8, dumpIntervalS: 0.08, dumpY: 0.8 },
      van: { length: 5.4, width: 2.1, dumpIntervalS: 0.12, dumpY: 1.0 },
      dumpTruck: { length: 7.2, width: 2.5, dumpIntervalS: 0.045, dumpY: 1.3 },
      hookTruck: { length: 7.0, width: 2.5, dumpIntervalS: 0, dumpY: 0 },
    },
    dumpTruck: { cabColor: 0x2f6db5, bedColor: 0x6b7a3a },
    hookTruck: { cabColor: 0xd35400 },
    trailerColor: 0x6e7378,
  },

  /** Site office: a cabin you walk into, with a desk and the computer (GDD § 3.2). Door on the yard side (−Z). */
  office: {
    x: 12, z: 23, w: 6, d: 4, height: 2.7, wallThickness: 0.15,
    door: { offsetX: -1.6, width: 1.3, height: 2.15 },
    window: { offsetX: 1.3, width: 2.2, bottom: 1.0, height: 1.0 },
    color: 0xe9e4d8, roofColor: 0x6b7178, floorColor: 0x8a7c6a, deskColor: 0x8b6b4a, pcColor: 0x2b2f34,
    /** Desk against the back wall (+Z), monitor facing the door. */
    desk: { offsetX: 1.0, w: 1.8, d: 0.75, h: 0.75 },
    screen: { w: 0.9, h: 0.55 },
    /** Max distance (m) to use the computer (click or E while looking at the screen). */
    interactDistance: 2.4,
    light: { color: 0xfff1d6, intensity: 14, distance: 9 },
    /** Gable roof, ridge along Z (door side). */
    roof: { rise: 1.3, overhang: 0.35 },
    /** Shelf units along the left wall: depth (X), width (Z), height, shelf heights, centers. */
    shelf: { d: 0.45, w: 1.3, h: 1.9, levels: [0.35, 0.95, 1.55], offsetsZ: [-0.4, 1.1] },
  },
};
