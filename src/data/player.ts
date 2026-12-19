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
  snapToGround: 0.3,
  maxSlopeClimbDeg: 45,
  /** Mouse look, in radians per pixel. */
  mouseSensitivity: 0.0022,
  fovDeg: 75,
  /** Impulses applied to dynamic bodies the player walks into. */
  characterMass: 30,
  spawn: { x: 6, y: 0.1, z: 10 },
  spawnYawDeg: 0,
};
