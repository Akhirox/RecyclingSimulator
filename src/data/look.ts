/** Weather of a day (GDD § 10). */
export type WeatherId = 'clear' | 'cloudy' | 'rain' | 'mist';

// Visual style values (no three.js): light, sky, post-processing.

/** Warm, saturated "cartoon realistic" look: soft shadows, ambient occlusion, painted textures. */
export const LOOK = {
  exposure: 0.92,
  /** Sky reflections and ambient light from the sky. */
  envIntensity: 0.55,
  sky: { zenith: 0x2f7fd6, horizon: 0xc6dff0, ground: 0x9db070, radius: 260 },
  fog: { color: 0xc6dceb, near: 80, far: 220 },
  hemi: { sky: 0xc4dcff, ground: 0x7a6a48, intensity: 0.45 },
  sun: {
    color: 0xffd8a4, intensity: 3.6,
    /** Direction from the target towards the sun (normalized at use). */
    dir: [0.55, 0.85, 0.35] as const,
    /** The shadow box follows the camera: half size and texture size. */
    shadowHalf: 30, shadowMap: 4096, distance: 60,
  },
  /** Bounce light from the sunlit ground. */
  fill: { color: 0xffe9c9, intensity: 0.45 },
  ao: { enabled: true, radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 8, denoiseSamples: 8, resolution: 0.5 },
  msaa: 4,
  /** Turn the AO off if the average frame time over `frames` frames (after the warm-up) is above maxFrameMs. */
  autoQuality: { warmupMs: 4000, frames: 180, maxFrameMs: 22 },
  grade: { saturation: 1.22, contrast: 1.08, vignette: 0.35, warmth: 0.025 },
};
