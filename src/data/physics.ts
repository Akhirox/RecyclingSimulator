/** Physics tuning (CLAUDE.md rule 5). */
export const PHYSICS = {
  /** Fixed physics step, in seconds (60 Hz). */
  fixedDt: 1 / 60,
  /** Max physics steps per rendered frame (avoids the spiral of death). */
  maxSubSteps: 5,
  gravity: -9.81,
  /** Budget of active (awake) dynamic bodies. */
  maxActiveBodies: 400,
  /** Solver iterations (Rapier default 4): more = steadier piles. */
  solverIterations: 8,
  /** Thin item parts get a thicker collider than their mesh, so piles do not jitter (m). */
  minColliderThickness: 0.06,
  /** Contact skin of item colliders (m): small gap that stabilizes resting contacts. */
  contactSkin: 0.005,
  /**
   * Speed limits of loose items (m/s, rad/s), above the fastest throw: only an item squeezed out of a pile or a wall
   * reaches them, and it would fly off unrealistically.
   */
  maxItemSpeed: 29,
  maxItemSpin: 25,
};

/** Items stuck into each other are taken apart (entities/untangle.ts). */
export const UNTANGLE = {
  /** Deeper than this (m) for this long (s): stuck. */
  minDepthM: 0.025,
  confirmS: 0.2,
  /** Apart once this far from each other (m). */
  clearM: 0.004,
  /** Items looked at per physics step, and pairs taken apart at once. */
  perStep: 12,
  maxPairs: 6,
  /** The lighter one eases up and sideways (m/s), reaching that speed at this rate (1/s). */
  upSpeed: 0.9,
  sideSpeed: 0.7,
  easeRate: 12,
  /** Collides again anyway after this (s), and is left alone for this long (s). */
  giveUpS: 1.5,
  restS: 1,
};
