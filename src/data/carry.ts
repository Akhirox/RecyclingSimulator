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
  /** Rotation spring (1/s) and max torque-equivalent angular acceleration for 1 kg (rad/s²). */
  angularStiffness: 10,
  maxAngularAccelPerKg: 900,
  /** Drop the item if it stays this far from the hold point (m) for `breakTimeS`. */
  breakDistance: 1.4,
  breakTimeS: 0.25,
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
  handleColor: 0xb88a52,
  headColor: 0x2c6fb7,
  bristleColor: 0x26292d,
};
