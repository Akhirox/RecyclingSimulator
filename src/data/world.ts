// Yard layout data (no three.js).

/**
 * Yard layout (GDD § 10). Units: meters. Y is up, the player spawns looking towards -Z.
 * Rectangles are given as center (x, z) + size (w along X, d along Z).
 */
export interface Rect { x: number; z: number; w: number; d: number }

export const WORLD = {
  ground: { halfSize: 30, thickness: 3, color: 0x9c9a94 },
  skyColor: 0xbfd6e6,
  fog: { near: 45, far: 110 },

  unloadingZone: { x: 0, z: -2, w: 9, d: 8, lineWidth: 0.18, color: 0xf2c230 },

  /**
   * Sorting bins. Each bin has its own backstop panel (local +X side) with its sign, so bins placed side by side
   * form a wall that long throws bounce off. The player can move them (GDD § 3.4); the landfill stays put.
   */
  bins: {
    length: 4.2, width: 2.6, height: 1.5, wallThickness: 0.1,
    backPanel: { thickness: 0.3, height: 3.6, color: 0x8b8f86 },
    sign: { width: 2.3, height: 1.1, bottom: 2.0 },
    bodyColor: 0x3d4a3f,
    /** Starting layout, one per bin of BIN_DEFS: center (x, z) and rotation in quarter turns. */
    defaultLayout: [
      { x: 15, z: -9, rot: 0 },
      { x: 15, z: -6.4, rot: 0 },
      { x: 15, z: -3.8, rot: 0 },
    ],
  },

  /**
   * Drop-off pads for the hook-lift trucks' containers (GDD § 4.3), left of the vehicle path.
   * The truck leaves the roundabout westwards along `swingZ`, then reverses through a quarter turn onto the pad.
   */
  dropPads: {
    /** The third pad is an upgrade (GDD § 8.4). */
    pads: [{ x: -9, z: 6 }, { x: -12.5, z: 6 }, { x: -16, z: 6 }],
    swingZ: 24,
    /** Radius of the forward swing out of the roundabout and of the reversing quarter turn. */
    swingR: 4, reverseR: 5,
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
      { x0: -5.5, z0: -7, x1: 5.5, z1: 30 },
      { x0: -7.5, z0: 12, x1: 7.5, z1: 30 },
      { x0: -25, z0: 3, x1: -5.5, z1: 26.5 },
      { x0: -21.5, z0: -8, x1: -12, z1: 2.6 },
      { x0: 6.5, z0: 13, x1: 13.5, z1: 19.5 },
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
    x: 15, z: 34, w: 7, h: 3.2, bottom: 2.6,
    postColor: 0x4a4f55, panelColor: 0x2a3d55,
  },

  /** Landfill pit, on the left. Rectangle is the hole in the ground. */
  landfill: {
    x: -17, z: -3, w: 8, d: 9, depth: 2.5,
    floorColor: 0x5b4a3a,
    rail: { height: 1.25, thickness: 0.1, color: 0xd9a21b },
  },

  /** Gate in the south fence (+Z), where trucks come in, and the road outside. */
  gate: { width: 8, roadLength: 80, roadColor: 0x55585c, barrierColor: 0xd94a3a },

  /**
   * Roundabout just inside the gate (GDD § 4.1): vehicles drive on the right and turn counter-clockwise around it.
   * Angles: position = center + r·(cos θ, −sin θ), so θ grows counter-clockwise seen from above (−Z up).
   */
  roundabout: {
    x: 0, z: 20,
    /** Radius of the driving line, of the island and of the asphalt's outer edge. */
    laneR: 5, islandR: 3, outerR: 6.6,
    curb: { width: 0.25, height: 0.18, color: 0xd5d5d0 },
    grassColor: 0x5f8f3e, asphaltColor: 0x55585c, lineColor: 0xeeeeea,
    /** Where vehicles join and leave the ring (degrees). */
    entryDeg: -45, exitDeg: 225,
    /** Driving line sampling step (m). */
    stepM: 0.6,
  },

  /**
   * Road traffic (GDD § 4.1). Vehicles are visual only (no collider). They queue on the in-lane (right-hand side of
   * the road), go round the roundabout, reverse to the unloading zone, then leave on the out-lane.
   */
  traffic: {
    inLaneX: 2, outLaneX: -2, overtakeX: -1.8,
    spawnZ: 105, despawnZ: 105,
    queueFrontZ: 37, queueSpacing: 9.5,
    /** Where vehicles turn off the road into the roundabout, and back onto it. */
    gateZ: 31,
    /** The reversing S-bend towards the zone ends on x = 0 at this z (then straight back). */
    zoneReverseZ: 11,
    /** Gap between the vehicle's rear and the back edge (+Z) of the unloading zone. */
    stopGap: 0.6,
    speed: 7, reverseSpeed: 3.2, queueSpeed: 9,
    /** Stop (s) when switching between forward and reverse. */
    gearPauseS: 0.5,
    /** Yaw blend length at path corners (m). */
    yawBlendM: 1.2,
    /** A vehicle leaving keeps the yard "busy" until it passes this z. */
    clearZ: 28,
    openS: 1.1,
    tipAngleDeg: 42,
    hatchAngleDeg: 95,
    bodyColors: [0xc0392b, 0x2e86c1, 0xecf0f1, 0x34495e, 0x27ae60, 0xd68910, 0x7d3c98],
    chassisColor: 0x2a2c30, wheelColor: 0x1b1b1d, glassColor: 0x9cc3db,
    /** Per vehicle: overall length, width, delay between two dumped items (s), dump height (m). */
    kinds: {
      car: { length: 4.2, width: 1.8, dumpIntervalS: 0.25, dumpY: 0.9 },
      carTrailer: { length: 7.4, width: 1.8, dumpIntervalS: 0.08, dumpY: 0.8 },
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
    x: 10, z: 17, w: 6, d: 4, height: 2.7, wallThickness: 0.15,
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
    shelf: { d: 0.45, w: 1.3, h: 1.9, levels: [0.35, 0.95, 1.55], centersZ: [16.6, 18.1] },
  },
};
