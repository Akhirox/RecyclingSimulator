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
