/** FPS controller tuning. Distances in m, speeds in m/s. */
export const PLAYER = {
  /** Capsule: total height = 2 * (halfHeight + radius). */
  capsuleHalfHeight: 0.5,
  capsuleRadius: 0.35,
  /** Eye height above the feet. */
  eyeHeight: 1.62,
  walkSpeed: 4.5,
  sprintSpeed: 7.5,
  /** Horizontal acceleration (m/s²) on the ground and in the air. */
  groundAccel: 45,
  airAccel: 12,
  jumpHeight: 1.0,
  /** Extra gravity multiplier when falling, for a less floaty jump. */
  fallGravityMultiplier: 1.6,
  maxFallSpeed: 30,
  /** Character controller parameters. */
  skinOffset: 0.02,
  autostepHeight: 0.3,
  autostepMinWidth: 0.2,
  /** A height change bigger than this in one physics step (m) is smoothed for the eyes, caught up at this rate (1/s). */
  stepSmoothFrom: 0.03,
  stepSmoothRate: 14,
  snapToGround: 0.3,
  maxSlopeClimbDeg: 45,
  /** Mouse look, in radians per pixel. */
  mouseSensitivity: 0.0022,
  fovDeg: 75,
  /** Impulses applied to dynamic bodies the player walks into. */
  characterMass: 30,
  spawn: { x: 6, y: 0.1, z: 10 },
  spawnYawDeg: 0,
  /** Sitting down or getting up (1/s). */
  sitRate: 3,
};

/** Lone mouse spikes reported by the browser while the pointer is locked (core/mouseFilter.ts). Pixels, ms. */
export const MOUSE_FILTER = {
  /** Never suspicious below this. */
  minPx: 150,
  /** Suspicious above this speed, and this many times bigger than the event before. */
  maxPxPerMs: 11,
  jumpFactor: 3,
  /** Time credited between two events. */
  minGapMs: 8,
  maxGapMs: 120,
  /** Confirmed by the next event if it goes the same way with at least this share of it, within this time. */
  confirmShare: 0.25,
  confirmMs: 60,
};
