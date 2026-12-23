import * as THREE from 'three';
import { SCENERY } from '../data/scenery';
import { WORLD } from '../data/world';
import { noiseTexture } from './noise';
import { surfaceMaps } from './textures';
import { ROOF_GLSL, roofUniforms } from './weather';

/**
 * Ground materials. The yard is one surface: concrete slabs and asphalt, joints, painted markings, stains and
 * puddles all come from one shader and a few maps of the whole yard (see entities/yardPaint). Nothing is laid on top
 * of anything, so there is no z-fighting, whatever the distance.
 */

const wetness = { value: 0 };

/** Colors of the yard's painted markings (the player can change them, GDD § 8.9). */
export const groundPaint = { white: { value: new THREE.Color(SCENERY.ground.white) }, yellow: { value: new THREE.Color(SCENERY.ground.yellow) } };

/** 0..1: wet, darker and glossier ground, with bigger puddles. */
export function setGroundWetness(v: number): void {
  wetness.value = v;
}

export interface YardMaps {
  /** Linear masks: R asphalt, G white paint, B yellow paint, A how easily water stays there. */
  masks: THREE.Texture;
  /** Linear multiplier (0.8 = neutral): stains, tire marks, worn paths. */
  tint: THREE.Texture;
  size: number;
}

const COMMON = /* glsl */ `
  varying vec3 vWorld;
  uniform sampler2D uNoise; uniform float uWet;
  float gRough; vec3 gNormal; float gUp;
  vec3 mapNormal(sampler2D t, vec2 uv, float s) {
    vec3 n = texture2D(t, uv).xyz * 2.0 - 1.0;
    return vec3(n.x * s, n.z, -n.y * s);
  }`;

/** Adds the world position, the roughness and the normal computed by `body` to a standard material. */
function patch(mat: THREE.MeshStandardMaterial, uniforms: Record<string, THREE.IUniform>, head: string, body: string, key: string): void {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, { uNoise: { value: noiseTexture() }, uWet: wetness });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld; varying float vUp;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz; vUp = normal.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\nvarying float vUp;\n${head}`)
      .replace('#include <map_fragment>', `gUp = step(0.5, vUp); gNormal = vec3(0.0, 1.0, 0.0); gRough = roughness;\n${body}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (gUp > 0.5) normal = normalize(mat3(viewMatrix) * normalize(gNormal + (inverseTransformDirection(normal, viewMatrix) - vec3(0.0, 1.0, 0.0))));');
  };
  mat.customProgramCacheKey = () => key;
}

/** The yard's ground (60 × 60 m around the origin). */
export function yardGroundMaterial(maps: YardMaps): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  const slab = surfaceMaps('slab'), tar = surfaceMaps('tarmac');
  const g = SCENERY.ground, H = WORLD.ground.halfSize;
  const f = (v: number) => v.toFixed(4);
  patch(mat, {
    uMasks: { value: maps.masks }, uTint: { value: maps.tint },
    uSlab: { value: slab.map }, uSlabN: { value: slab.normalMap }, uTar: { value: tar.map }, uTarN: { value: tar.normalMap },
    uWhite: groundPaint.white, uYellow: groundPaint.yellow,
    uConcrete: { value: new THREE.Color(g.concreteTint) }, uAsphalt: { value: new THREE.Color(g.asphaltTint) },
    ...roofUniforms,
  }, /* glsl */ `
    uniform sampler2D uMasks, uTint, uSlab, uSlabN, uTar, uTarN;
    uniform vec3 uWhite, uYellow, uConcrete, uAsphalt;
    ${ROOF_GLSL}
    // Paint edges stay crisp up close, and turn into plain coverage when a texel gets smaller than a pixel.
    float crisp(float m, float w) { return clamp((m - 0.5) / (2.0 * w) + 0.5, 0.0, 1.0); }
  `, /* glsl */ `
    {
      vec2 w = vWorld.xz;
      vec2 uvM = w / ${f(2 * H)} + 0.5;
      vec4 mk = texture2D(uMasks, uvM);
      vec3 tint = texture2D(uTint, uvM).rgb * 1.25;
      vec2 dx = dFdx(w), dy = dFdy(w);
      float px = 0.5 * (length(dx) + length(dy));
      float edge = clamp(px * ${f(maps.size / (2 * H))} * 0.6, 0.12, 0.5);
      vec4 big = texture2D(uNoise, w * 0.021);
      vec4 mid = texture2D(uNoise, w * 0.17 + 0.3);

      // Concrete: every slab has its own tone and its own piece of the texture.
      vec2 cell = floor(w / ${f(g.slab)}), fr = fract(w / ${f(g.slab)});
      vec4 h = fract(sin(vec4(dot(cell, vec2(12.99, 78.23)), dot(cell, vec2(39.35, 11.14)), dot(cell, vec2(73.16, 52.24)), dot(cell, vec2(9.15, 27.17)))) * 43758.5453);
      vec2 us = w / ${f(slab.tile)} + h.xy * 5.0;
      vec3 con = textureGrad(uSlab, us, dx / ${f(slab.tile)}, dy / ${f(slab.tile)}).rgb * uConcrete;
      con *= 0.92 + 0.11 * h.z + (big.r - 0.5) * 0.2;
      // A few slabs were poured later (lighter) or are older.
      con *= 1.0 + 0.09 * step(0.88, h.w) - 0.1 * step(h.w, 0.1);
      con = mix(con, con * vec3(1.03, 1.0, 0.95), h.w);
      vec2 jd = min(fr, 1.0 - fr) * ${f(g.slab)};
      float jw = ${f(g.joint / 2)};
      vec2 aa = max(fwidth(w), vec2(0.002));
      vec2 jl = (1.0 - smoothstep(vec2(jw) - aa * 0.5, vec2(jw) + aa, jd)) * min(vec2(1.0), jw * 2.0 / aa);
      float joint = max(jl.x, jl.y);
      // Slightly worn, lighter slab edges next to the joints.
      con *= 1.0 + 0.05 * (1.0 - smoothstep(0.0, 0.12, min(jd.x, jd.y)));
      con *= 1.0 - joint * 0.5;

      // Asphalt: two scales mixed by noise, so the repeat can't be seen.
      vec2 ut = w / ${f(tar.tile)};
      vec3 tar = mix(texture2D(uTar, ut).rgb, texture2D(uTar, ut.yx * 0.63 + 0.37).rgb, smoothstep(0.35, 0.65, big.g)) * uAsphalt;
      tar *= 0.9 + 0.24 * (big.b - 0.5) + 0.1 * mid.r;

      float a = crisp(mk.r + (mid.a - 0.5) * 0.22 * step(0.02, mk.r) * step(mk.r, 0.98), edge);
      vec3 col = mix(con, tar, a);
      // A thin dirty line where the asphalt meets the concrete.
      col *= 1.0 - 0.28 * (1.0 - smoothstep(0.0, 0.5, abs(mk.r - 0.5))) * step(px, 0.15);
      gRough = mix(0.88, 0.93, a);
      vec2 nS = mix(mapNormal(uSlabN, us, 0.7).xz, mapNormal(uTarN, ut, 0.7).xz, a);

      // Paint, worn off by patches.
      float worn = smoothstep(0.2, 0.42, mid.g * 0.6 + mid.a * 0.4);
      float white = crisp(mk.g, edge) * mix(0.5, 0.95, worn);
      float yellow = crisp(mk.b, edge) * mix(0.55, 0.97, worn);
      col = mix(col, uWhite, white);
      col = mix(col, uYellow, yellow);
      gRough = mix(gRough, 0.7, max(white, yellow));
      col *= tint;

      // Water: damp film everywhere, puddles where the mask says so. Dry under the roofs.
      float wet = uWet * (1.0 - underRoof(vWorld + vec3(0.0, 0.1, 0.0)));
      float level = mk.a + (mid.b - 0.5) * 0.2 + (texture2D(uNoise, w * 0.55).r - 0.5) * 0.16;
      float puddle = smoothstep(0.0, 0.09, level - mix(0.82, 0.4, wet)) * step(0.02, mk.a);
      float damp = max(wet * (0.75 + 0.25 * mid.r), smoothstep(-0.16, 0.02, level - mix(0.82, 0.4, wet)) * step(0.02, mk.a) * 0.6);
      col *= mix(1.0, mix(0.52, 0.62, a), damp);
      col *= mix(1.0, 0.6, puddle);
      gRough = mix(gRough, 0.3, damp * 0.85);
      gRough = mix(gRough, 0.07 + 0.12 * uWet, puddle);
      nS *= (1.0 - puddle) * mix(1.0, 0.5, wet);
      gNormal = normalize(vec3(nS.x, 1.0, nS.y));
      diffuseColor.rgb = gUp > 0.5 ? col : con * 0.6;
    }
  `, 'yard-ground');
  return mat;
}

/** Everything outside the yard: grass up close, a painted map of fields and woods far away. */
export function terrainMaterial(fields: THREE.Texture, extent: number): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.96 });
  const turf = surfaceMaps('turf');
  patch(mat, { uFields: { value: fields }, uTurf: { value: turf.map }, uTurfN: { value: turf.normalMap } }, /* glsl */ `
    uniform sampler2D uFields, uTurf, uTurfN;
  `, /* glsl */ `
    {
      vec2 w = vWorld.xz;
      vec2 ut = w / ${turf.tile.toFixed(3)};
      vec4 big = texture2D(uNoise, w * 0.013), mid = texture2D(uNoise, w * 0.09 + 0.4);
      vec3 grass = mix(texture2D(uTurf, ut).rgb, texture2D(uTurf, ut.yx * 0.57 + 0.21).rgb, smoothstep(0.35, 0.65, mid.g));
      grass *= 0.8 + 0.4 * big.r + 0.2 * (mid.r - 0.5);
      grass *= vec3(0.94, 0.92, 0.92);
      grass = mix(grass, grass * vec3(1.18, 1.04, 0.84), smoothstep(0.45, 0.8, big.g) * 0.8);
      vec3 far = texture2D(uFields, w / ${(2 * extent).toFixed(1)} + 0.5).rgb * (0.86 + 0.28 * mid.b);
      float d = max(abs(w.x), abs(w.y));
      diffuseColor.rgb = mix(grass, far, smoothstep(75.0, 120.0, d)) * mix(1.0, 0.72, uWet);
      gRough = mix(0.96, 0.7, uWet);
      gUp = 1.0;
      vec2 n = mapNormal(uTurfN, ut, 0.6).xz * (1.0 - smoothstep(20.0, 70.0, d));
      gNormal = vec3(n.x, 1.0, n.y);
    }
  `, 'terrain');
  return mat;
}

/** Asphalt outside the yard (public road and gate aprons), in world coordinates so the pieces match. */
export function roadMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.93 });
  const tar = surfaceMaps('tarmac');
  patch(mat, {
    uTar: { value: tar.map }, uTarN: { value: tar.normalMap }, uAsphalt: { value: new THREE.Color(SCENERY.ground.asphaltTint) },
  }, 'uniform sampler2D uTar, uTarN; uniform vec3 uAsphalt;', /* glsl */ `
    {
      vec2 w = vWorld.xz, ut = w / ${tar.tile.toFixed(3)};
      vec4 big = texture2D(uNoise, w * 0.021), mid = texture2D(uNoise, w * 0.17 + 0.3);
      vec3 col = mix(texture2D(uTar, ut).rgb, texture2D(uTar, ut.yx * 0.63 + 0.37).rgb, smoothstep(0.35, 0.65, big.g)) * uAsphalt;
      col *= 0.9 + 0.24 * (big.b - 0.5) + 0.1 * mid.r;
      float damp = uWet * (0.75 + 0.25 * mid.r);
      diffuseColor.rgb = col * mix(1.0, 0.7, damp);
      gRough = mix(0.93, 0.38, damp);
      vec2 n = mapNormal(uTarN, ut, 0.7).xz * mix(1.0, 0.5, uWet);
      gNormal = vec3(n.x, 1.0, n.y);
    }
  `, 'road');
  return mat;
}
