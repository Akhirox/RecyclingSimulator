import * as THREE from 'three';

/** Seeded random numbers and tiling value noise, shared by the procedural decor. */
export type Rnd = () => number;

export function seeded(seed: number): Rnd {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const pick = <T>(rnd: Rnd, a: readonly T[]): T => a[Math.floor(rnd() * a.length)];

/** Smooth value noise in 0..1, repeating every `period` cells. */
export function valueNoise(seed: number, period: number): (x: number, y: number) => number {
  const rnd = seeded(seed);
  const grid = Float32Array.from({ length: period * period }, () => rnd());
  const at = (i: number, j: number) => grid[(((j % period) + period) % period) * period + (((i % period) + period) % period)];
  const s = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), u = s(x - i), v = s(y - j);
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
}

let noiseTex: THREE.DataTexture | null = null;

/** Tiling 256 px texture with three different fractal noises in R, G and B (fine grain in A). */
export function noiseTexture(): THREE.DataTexture {
  if (noiseTex) return noiseTex;
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  for (let c = 0; c < 4; c++) {
    const octaves = [0, 1, 2, 3, 4].map((o) => valueNoise(100 + c * 17 + o, (c === 3 ? 16 : 4) << o));
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let v = 0, amp = 0.5, sum = 0;
        for (let o = 0; o < octaves.length; o++) {
          const p = ((c === 3 ? 16 : 4) << o) / size;
          v += octaves[o](x * p, y * p) * amp;
          sum += amp;
          amp *= 0.5;
        }
        // Stretch the contrast: fractal value noise stays close to 0.5.
        data[(y * size + x) * 4 + c] = Math.max(0, Math.min(255, ((v / sum - 0.5) * 1.9 + 0.5) * 255));
      }
    }
  }
  noiseTex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTex.magFilter = THREE.LinearFilter;
  noiseTex.generateMipmaps = true;
  noiseTex.anisotropy = 4;
  noiseTex.needsUpdate = true;
  return noiseTex;
}
