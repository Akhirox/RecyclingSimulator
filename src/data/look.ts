// Visual style values (no three.js): light, sky, time of day, weather, post-processing.

export type WeatherId = 'clear' | 'cloudy' | 'rain' | 'mist';

/** What the sky and the light look like at one moment of the day. Angles in degrees. */
export interface SkyKey {
  /** Game minutes since midnight. */
  at: number;
  zenith: number;
  horizon: number;
  /** Warm halo around the sun, near the horizon. */
  glow: number;
  sun: number;
  sunIntensity: number;
  /** Azimuth clockwise from north (−Z), so 90 = east (+X), 180 = south. */
  sunAz: number;
  sunEl: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  fillIntensity: number;
  exposure: number;
  cloudLight: number;
  cloudShade: number;
  /** 0..1: how much the yard lamps, windows and gate lights are on. */
  lamps: number;
}

/** How a weather changes the clear-sky look (multipliers unless noted). */
export interface WeatherLook {
  /** 0..1: how many of the clouds are out. */
  cover: number;
  /** 0..1: how far the sky turns to the flat `greyTint` color. */
  grey: number;
  greyTint: number;
  sun: number;
  hemi: number;
  env: number;
  exposure: number;
  fogNear: number;
  fogFar: number;
  /** 0..1 wet ground, falling rain. */
  wet: number;
  rain: number;
  /** Added to the lamps' level. */
  lamps: number;
}

/** Warm, saturated "cartoon realistic" look: soft shadows, ambient occlusion, painted textures. */
export const LOOK = {
  /** Camera far plane (m): the hills go up to there. */
  viewDistance: 1100,
  /** Sky reflections and ambient light from the sky. */
  envIntensity: 0.6,
  /** `gain` brightens the sky (and the haze) before the filmic curve, which darkens it. */
  sky: { radius: 260, ground: 0x8f9a72, gain: 1.28 },
  sun: {
    /** The shadow box follows the camera: half size and texture size. */
    shadowHalf: 30, shadowMap: 4096, distance: 70,
    /** The light never comes lower than this (deg), so shadows don't cover the whole yard at dusk. */
    minLightEl: 15,
    /** The light's direction moves by steps of this angle (deg): too small to be seen, no shimmering in between. */
    stepDeg: 0.12,
  },
  /** Bounce light from the sunlit ground. */
  fill: { color: 0xffe9c9 },
  ao: { enabled: true, radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 8, denoiseSamples: 8, resolution: 0.5 },
  msaa: 4,
  /** Turn the AO off if the average frame time over `frames` frames (after the warm-up) is above maxFrameMs. */
  autoQuality: { warmupMs: 4000, frames: 180, maxFrameMs: 22 },
  grade: { saturation: 1.16, contrast: 1.07, vignette: 0.24, warmth: 0.02 },
};

export const ATMOSPHERE = {
  /** Time of day shown on the title screen, and before the first day starts. */
  titleMin: 1062,
  /** Title screen camera: position (m), heading (deg, clockwise from north), pitch (deg), and its slow sway. */
  titleView: { x: 21.5, y: 3.6, z: 11.5, headingDeg: 282, pitchDeg: 1.5, swayDeg: 5, swayS: 50 },
  /** Weather changes fade over this long (s). A clock jump larger than `snapMin` (new day, load) applies at once. */
  transitionS: 14,
  snapMin: 20,
  /** The reflection map is redrawn when the clock has moved this much (min) or the weather mix by `envWeatherStep`. */
  envEveryMin: 55,
  envWeatherStep: 0.34,
  keys: [
    { // Cool, fresh morning.
      at: 480, zenith: 0x3f8fdc, horizon: 0xd9ecf2, glow: 0xffe9c2, sun: 0xffe6c0, sunIntensity: 3.1, sunAz: 104, sunEl: 27,
      hemiSky: 0xc2dcff, hemiGround: 0x7d7660, hemiIntensity: 0.62, fillIntensity: 0.45, exposure: 0.95,
      cloudLight: 0xffffff, cloudShade: 0xb4c6dc, lamps: 0,
    },
    { // Bright noon.
      at: 750, zenith: 0x2a7ad6, horizon: 0xcfe6f4, glow: 0xfff3da, sun: 0xfff0d6, sunIntensity: 3.7, sunAz: 172, sunEl: 58,
      hemiSky: 0xc6e0ff, hemiGround: 0x857b62, hemiIntensity: 0.6, fillIntensity: 0.45, exposure: 0.9,
      cloudLight: 0xffffff, cloudShade: 0xa9bfd8, lamps: 0,
    },
    { // The afternoon warms up.
      at: 930, zenith: 0x3a82d0, horizon: 0xe6e6da, glow: 0xffe2ac, sun: 0xffdfae, sunIntensity: 3.7, sunAz: 222, sunEl: 42,
      hemiSky: 0xcadcf6, hemiGround: 0x85745a, hemiIntensity: 0.6, fillIntensity: 0.45, exposure: 0.92,
      cloudLight: 0xfffaf0, cloudShade: 0xb3bdd0, lamps: 0,
    },
    { // Golden hour.
      at: 1050, zenith: 0x3f80cc, horizon: 0xffd596, glow: 0xffb254, sun: 0xffc07a, sunIntensity: 4.0, sunAz: 252, sunEl: 21,
      hemiSky: 0xf0dfc6, hemiGround: 0x9a7448, hemiIntensity: 0.8, fillIntensity: 0.75, exposure: 1.0,
      cloudLight: 0xffeccb, cloudShade: 0xcfa896, lamps: 0.1,
    },
    { // The sun gets low.
      at: 1105, zenith: 0x4f6fb4, horizon: 0xf9bb8c, glow: 0xff9248, sun: 0xffab6c, sunIntensity: 3.3, sunAz: 266, sunEl: 11,
      hemiSky: 0xeed4c4, hemiGround: 0x967052, hemiIntensity: 1.0, fillIntensity: 0.9, exposure: 1.1,
      cloudLight: 0xffd3a4, cloudShade: 0xa987a8, lamps: 0.65,
    },
    { // Pink dusk at closing time.
      at: 1140, zenith: 0x3c4f96, horizon: 0xf09a92, glow: 0xff7446, sun: 0xffa078, sunIntensity: 2.2, sunAz: 274, sunEl: 4.5,
      hemiSky: 0xe0cfd4, hemiGround: 0x8a6b5c, hemiIntensity: 1.25, fillIntensity: 1.0, exposure: 1.2,
      cloudLight: 0xffb795, cloudShade: 0x7f6c9e, lamps: 1,
    },
  ] as SkyKey[],
  /** Linear fog on a clear day (m). Its color is the sky's horizon. */
  fog: { near: 45, far: 980 },
  weather: {
    clear: { cover: 0.42, grey: 0, greyTint: 0xc4d2dc, sun: 1, hemi: 1, env: 1, exposure: 1, fogNear: 1, fogFar: 1, wet: 0, rain: 0, lamps: 0 },
    cloudy: { cover: 0.95, grey: 0.6, greyTint: 0xbccad6, sun: 0.42, hemi: 1.75, env: 1.35, exposure: 1.02, fogNear: 0.8, fogFar: 0.7, wet: 0, rain: 0, lamps: 0.1 },
    rain: { cover: 1, grey: 0.88, greyTint: 0x9fb0be, sun: 0.16, hemi: 2.1, env: 1.45, exposure: 1.06, fogNear: 0.3, fogFar: 0.34, wet: 1, rain: 1, lamps: 0.75 },
    mist: { cover: 0.6, grey: 0.72, greyTint: 0xd8dfe0, sun: 0.4, hemi: 1.8, env: 1.4, exposure: 1.0, fogNear: 0.1, fogFar: 0.125, wet: 0.25, rain: 0, lamps: 0.5 },
  } as Record<WeatherId, WeatherLook>,
  /** Painted cumulus clouds around the horizon, turning slowly around the camera. */
  clouds: { seed: 4, count: 30, driftDegPerS: 0.1, minEl: 5, maxEl: 38, minSize: 36, maxSize: 96 },
  rain: {
    drops: 2600,
    /** Size (m) of the box of rain around the camera, and speed (m/s). */
    box: [26, 14, 26] as const,
    speed: 15, length: 0.5, width: 0.011, wind: [1.6, 0.7] as const,
    color: 0xd6e4ee, opacity: 0.34,
    splashes: 420, splashSize: 0.17, splashS: 0.42,
  },
  /** Wind (vegetation, flags, leaves): sway amplitude per weather and speed. */
  wind: { sway: 0.055, speed: 1.35 },
  lamp: { color: 0xffd79a, emissive: 5, poolOpacity: 0.55, glowOpacity: 0.7, windowEmissive: 1.6 },
};
