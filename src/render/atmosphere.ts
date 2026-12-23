import * as THREE from 'three';
import { ATMOSPHERE, LOOK, type SkyKey, type WeatherId, type WeatherLook } from '../data/look';

/** The sky and light values for one instant, after the time of day and the weather are mixed. */
export interface AtmosphereSample {
  zenith: THREE.Color; horizon: THREE.Color; glow: THREE.Color;
  sun: THREE.Color; sunIntensity: number; sunAz: number; sunEl: number;
  hemiSky: THREE.Color; hemiGround: THREE.Color; hemiIntensity: number; fillIntensity: number;
  exposure: number; env: number;
  cloudLight: THREE.Color; cloudShade: THREE.Color; cover: number; grey: number;
  fogNear: number; fogFar: number;
  wet: number; rain: number; lamps: number;
}

const COLORS = ['zenith', 'horizon', 'glow', 'sun', 'hemiSky', 'hemiGround', 'cloudLight', 'cloudShade'] as const;
const NUMBERS = ['sunIntensity', 'sunAz', 'sunEl', 'hemiIntensity', 'fillIntensity', 'exposure', 'lamps'] as const;
type WeatherNumber = Exclude<keyof WeatherLook, 'greyTint'>;

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Current weather mix: a WeatherLook whose values move towards the target's. */
export class WeatherMix {
  readonly look: WeatherLook;
  private readonly tint: THREE.Color;
  constructor(id: WeatherId) {
    this.look = { ...ATMOSPHERE.weather[id] };
    this.tint = new THREE.Color(this.look.greyTint);
  }

  get greyTint(): THREE.Color {
    return this.tint;
  }

  /** Moves every value by the fraction `k` (0..1) of the way to the target. */
  approach(id: WeatherId, k: number): void {
    const t = ATMOSPHERE.weather[id];
    for (const key of Object.keys(t) as (keyof WeatherLook)[]) {
      if (key === 'greyTint') continue;
      const n = key as WeatherNumber;
      this.look[n] += (t[n] - this.look[n]) * k;
    }
    this.tint.lerp(TINTS[id], k);
  }
}

const TINTS = Object.fromEntries(
  Object.entries(ATMOSPHERE.weather).map(([id, w]) => [id, new THREE.Color(w.greyTint)]),
) as Record<WeatherId, THREE.Color>;

type ParsedKey = Record<(typeof COLORS)[number], THREE.Color> & Record<(typeof NUMBERS)[number], number> & { at: number };
const KEYS: ParsedKey[] = ATMOSPHERE.keys.map((k: SkyKey) => {
  const o = { at: k.at } as ParsedKey;
  for (const c of COLORS) o[c] = new THREE.Color(k[c]);
  for (const n of NUMBERS) o[n] = k[n];
  return o;
});

export function newSample(): AtmosphereSample {
  const s = { env: 1, cover: 0, grey: 0, fogNear: 0, fogFar: 0, wet: 0, rain: 0 } as AtmosphereSample;
  for (const c of COLORS) s[c] = new THREE.Color();
  for (const n of NUMBERS) s[n] = 0;
  return s;
}

const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const tmp = new THREE.Color();

/** Fills `out` with the look at `clockMin` under the weather mix `w`. */
export function sampleAtmosphere(clockMin: number, w: WeatherMix, out: AtmosphereSample): AtmosphereSample {
  let i = 0;
  while (i < KEYS.length - 2 && clockMin > KEYS[i + 1].at) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const t = Math.max(0, Math.min(1, (clockMin - a.at) / (b.at - a.at)));
  // The sun moves at an even speed; the colors ease in and out of each key.
  const e = smooth(t);
  for (const c of COLORS) out[c].copy(a[c]).lerp(b[c], e);
  for (const n of NUMBERS) out[n] = a[n] + (b[n] - a[n]) * (n === 'sunAz' || n === 'sunEl' ? t : e);

  const l = w.look;
  // Grey skies keep the brightness of the hour: the tint is scaled by the horizon's luminance.
  tmp.copy(w.greyTint).multiplyScalar(0.35 + 0.65 * Math.min(1, lum(out.horizon) / 0.75));
  out.horizon.lerp(tmp, l.grey);
  out.glow.lerp(tmp, l.grey);
  tmp.multiplyScalar(0.72);
  out.zenith.lerp(tmp, l.grey);
  out.cloudLight.lerp(tmp.multiplyScalar(1.3), l.grey * 0.8);
  out.cloudShade.lerp(tmp.multiplyScalar(0.68), l.grey * 0.8);
  for (const c of [out.zenith, out.horizon, out.glow, out.cloudLight, out.cloudShade]) c.multiplyScalar(LOOK.sky.gain);
  tmp.setRGB(1, 1, 1);
  out.sun.lerp(tmp, l.grey * 0.5);
  out.sunIntensity *= l.sun;
  out.fillIntensity *= 0.4 + 0.6 * l.sun;
  out.hemiIntensity *= l.hemi;
  out.exposure *= l.exposure;
  out.env = l.env;
  out.cover = l.cover;
  out.grey = l.grey;
  out.fogNear = ATMOSPHERE.fog.near * l.fogNear;
  out.fogFar = ATMOSPHERE.fog.far * l.fogFar;
  out.wet = l.wet;
  out.rain = l.rain;
  out.lamps = Math.min(1, out.lamps + l.lamps);
  return out;
}

/** Unit vector towards the sun. Azimuth clockwise from north (−Z). */
export function sunDirection(azDeg: number, elDeg: number, out: THREE.Vector3): THREE.Vector3 {
  const az = THREE.MathUtils.degToRad(azDeg), el = THREE.MathUtils.degToRad(elDeg);
  return out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
}
