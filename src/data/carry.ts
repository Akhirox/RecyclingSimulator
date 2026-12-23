/** Grab / carry / throw tuning (GDD § 9). */
export const CARRY = {
  /** Max distance from the eyes to grab an item (m). */
  reach: 2.8,
  /** Items heavier than this cannot be carried (kg). */
  maxCarryMassKg: 40,
  /** Hold distance in front of the camera (m), clamped from the grab distance. */
  holdDistanceMin: 1.3,
  holdDistanceMax: 2.0,
  /** Spring: desired velocity = error × stiffness (1/s). */
  linearStiffness: 14,
  /** Max force the player can apply (N). Heavier items accelerate less → feel sluggish. */
  maxForceN: 1100,
  /** A far item caught by the magnetic grip is pulled in at this speed (m/s). */
  pullSpeed: 9,
  /** Cluster grip: places of the extra items around the first one (right, up, away from the player; m). */
  clusterSlots: [[0.42, -0.12, 0.1], [-0.42, -0.12, 0.1], [0, 0.34, 0.15]] as [number, number, number][],
  /** Rotation spring (1/s) and max torque-equivalent angular acceleration for 1 kg (rad/s²). */
  angularStiffness: 10,
  maxAngularAccelPerKg: 900,
  /** Drop the item if it stays this far from the hold point (m) for `breakTimeS`. */
  breakDistance: 1.4,
  breakTimeS: 0.25,
  /** Same for the other items of a cluster grip: longer, they may come from the end of the magnetic reach. */
  extraBreakTimeS: 1,
  /** Throw at full power: impulse in N·s, clamped to a max speed (m/s). */
  throwImpulse: 170,
  maxThrowSpeed: 19,
  /** Hold right click to charge the throw: time to reach full power (s), and power of a quick tap (0..1). */
  throwChargeTimeS: 1.1,
  throwMinPower: 0.25,
  /** Upward bias added to the throw direction, for a nicer arc. */
  throwUpBias: 0.12,
  /** Player speed multiplier at max carry mass (linear from 1 at 0 kg). */
  minSpeedFactor: 0.45,
  /** After a throw, no grab is possible for this long (s), so a held left button does not re-catch the item. */
  regrabCooldownS: 0.4,
  /** Mouse wheel rotation step (degrees). */
  rotateStepDeg: 15,
  /** Top speed of the held item (m/s), and while it touches other items: it nudges a pile instead of plowing through. */
  maxHoldSpeed: 12,
  contactHoldSpeed: 3,
  /** While the held item touches other items, the player's force is multiplied by this. */
  contactForceFactor: 0.3,
};

/** Item spawning. */
export const SPAWN = {
  /** Linear/angular damping of loose items (helps them settle and sleep). */
  linearDamping: 0.05,
  angularDamping: 0.6,
  friction: 0.7,
  restitution: 0.12,
  /** Debug "spawn a lot": number of random items. */
  debugLotSize: 15,
};

/** Push broom (GDD § 9): a wide head on the ground in front of the player, that pushes several items at once. */
export const BROOM = {
  /** Head size (m): width across, height, thickness. */
  width: 1.7,
  height: 0.28,
  depth: 0.12,
  /** Distance of the head in front of the player's center (m). */
  reach: 1.25,
  /** Player speed × this while sweeping (no sprint). */
  speedFactor: 0.75,
  /** The head eases towards its target at this rate (1/s) when the player turns, so a quick turn doesn't flick items away. */
  turnRate: 9,
  /**
   * The head is a real body (not an unstoppable one): mass (kg) and the player's max push (N). Against a wall or a
   * too heavy pile it stops, instead of forcing the items through.
   */
  massKg: 25,
  maxForceN: 1400,
  /** Head follow spring (1/s), and top speed (m/s). */
  stiffness: 14,
  maxSpeed: 7,
  /** If the head lags this far behind (m) — stuck — it is lifted and brought back. */
  snapDistance: 0.9,
  /** Raised (left button released): head height above the ground (m), forward tilt (rad), and raise/lower rate (1/s). */
  liftHeight: 0.38,
  liftTilt: 0.55,
  liftRate: 10,
  handleColor: 0xb88a52,
  headColor: 0x2c6fb7,
  bristleColor: 0x26292d,
};

/** First-person hands (work gloves and jacket sleeves), in camera space: x right, y up, -z forward (m). */
export const HANDS = {
  /** The player is a sorting robot: painted forearms, dark joints, steel grippers with dark tips. */
  armColor: 0xe0a21c,
  jointColor: 0x2b2f35,
  gripperColor: 0x9ea7b0,
  tipColor: 0x3a3f46,
  /** Resting hands, low in the view, and the shoulders the forearms point to. */
  rest: { x: 0.26, y: -0.33, z: -0.56 },
  shoulder: { x: 0.2, y: -0.3, z: 0.08 },
  /** Holding an item: hands on its sides, this far from its center (clamped, m), never closer than `minZ`. */
  gripMin: 0.12,
  gripMax: 0.32,
  minZ: -0.32,
  /** Arm's reach (m from the shoulder): the hands go towards a far item, but no further. */
  reach: 0.72,
  /** The hands ease towards their pose at this rate (1/s). */
  followRate: 16,
  /** Time to close on the sledgehammer's handle; then they never lag behind it (s). */
  lockS: 0.15,
  /** Walking bob: amplitude (m) and strides per meter walked. */
  bobAmp: 0.014,
  bobPerM: 0.9,
};
