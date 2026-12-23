import * as THREE from 'three';
import { ATMOSPHERE } from '../data/look';
import { WORLD } from '../data/world';

/** A roof the rain does not go through: rectangle on the ground and height (m). */
export interface Roof { x0: number; z0: number; x1: number; z1: number; y: number }

const MAX_ROOFS = 4;

/** Uniforms shared by the rain and the wet ground. */
export const roofUniforms = {
  uRoofs: { value: Array.from({ length: MAX_ROOFS }, () => new THREE.Vector4(0, 0, 0, 0)) },
  uRoofY: { value: new THREE.Vector4(0, 0, 0, 0) },
};

/** Slots: 0 is the office (fixed), 1 the player's shelter. */
function setRoof(slot: number, r: Roof | null): void {
  roofUniforms.uRoofs.value[slot].set(r?.x0 ?? 0, r?.z0 ?? 0, r?.x1 ?? 0, r?.z1 ?? 0);
  roofUniforms.uRoofY.value.setComponent(slot, r?.y ?? 0);
}

{
  const o = WORLD.office, m = o.roof.overhang;
  setRoof(0, { x0: o.x - o.w / 2 - m, z0: o.z - o.d / 2 - m, x1: o.x + o.w / 2 + m, z1: o.z + o.d / 2 + m, y: o.height + 0.3 });
}

/** The player's shelter keeps the rain off (null = not bought). */
export function setShelterRoof(p: { x: number; z: number; rot: number } | null): void {
  const s = WORLD.shelter, w = (p && p.rot % 2 ? s.d : s.w) / 2 + 0.3, d = (p && p.rot % 2 ? s.w : s.d) / 2 + 0.3;
  setRoof(1, p && { x0: p.x - w, z0: p.z - d, x1: p.x + w, z1: p.z + d, y: s.height });
}

/** GLSL: 1 when the point is under a roof. */
export const ROOF_GLSL = /* glsl */ `
  uniform vec4 uRoofs[${MAX_ROOFS}]; uniform vec4 uRoofY;
  float underRoof(vec3 p) {
    float k = 0.0;
    for (int i = 0; i < ${MAX_ROOFS}; i++) {
      vec4 r = uRoofs[i];
      if (p.x > r.x && p.x < r.z && p.z > r.y && p.z < r.w && p.y < uRoofY[i]) k = 1.0;
    }
    return k;
  }`;

/** Rain around the camera: falling streaks and splashes on the ground, all moved by the shaders. */
export class Rain {
  readonly objects: THREE.Mesh[];
  private readonly uniforms = {
    uTime: { value: 0 }, uAmount: { value: 0 }, uColor: { value: new THREE.Color(ATMOSPHERE.rain.color) }, ...roofUniforms,
  };

  constructor(scene: THREE.Scene) {
    this.objects = [this.streaks(), this.splashes()];
    for (const o of this.objects) {
      o.frustumCulled = false;
      o.visible = false;
      o.renderOrder = 3;
      scene.add(o);
    }
  }

  update(amount: number, dt: number): void {
    const on = amount > 0.01;
    for (const o of this.objects) o.visible = on;
    this.uniforms.uAmount.value = amount;
    if (on) this.uniforms.uTime.value = (this.uniforms.uTime.value + dt) % 3600;
  }

  private seeds(geo: THREE.InstancedBufferGeometry, n: number): void {
    const a = new Float32Array(n * 4);
    for (let i = 0; i < a.length; i++) a[i] = Math.random();
    geo.setAttribute('seed', new THREE.InstancedBufferAttribute(a, 4));
    geo.instanceCount = n;
  }

  private quad(): THREE.InstancedBufferGeometry {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    return geo;
  }

  private streaks(): THREE.Mesh {
    const r = ATMOSPHERE.rain;
    const geo = this.quad();
    this.seeds(geo, r.drops);
    const [bx, by, bz] = r.box;
    return new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 seed; uniform float uTime, uAmount; varying float vA;
        ${ROOF_GLSL}
        void main() {
          vec3 box = vec3(${bx.toFixed(1)}, ${by.toFixed(1)}, ${bz.toFixed(1)});
          vec3 vel = vec3(${r.wind[0].toFixed(2)}, -${r.speed.toFixed(1)} * (0.85 + 0.3 * seed.w), ${r.wind[1].toFixed(2)});
          vec3 p = seed.xyz * box + vel * uTime;
          vec3 origin = cameraPosition - vec3(box.x, box.y * 0.35, box.z) * vec3(0.5, 1.0, 0.5);
          p = origin + mod(p - origin, box);
          vec3 dir = normalize(vel);
          vec3 toCam = cameraPosition - p;
          float dist = length(toCam);
          vec3 side = normalize(cross(dir, toCam));
          float hide = max(underRoof(p), step(p.y, 0.0));
          hide = max(hide, step(uAmount, fract(seed.w * 7.31)));
          vec3 w = p - dir * position.y * ${r.length.toFixed(2)} + side * position.x * ${r.width.toFixed(4)} * (1.0 + dist * 0.12);
          vA = (1.0 - position.y) * smoothstep(1.2, 2.8, dist) * (1.0 - smoothstep(9.0, 13.0, dist));
          gl_Position = hide > 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; varying float vA;
        void main() {
          gl_FragColor = vec4(uColor, vA * ${r.opacity.toFixed(2)});
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
  }

  private splashes(): THREE.Mesh {
    const r = ATMOSPHERE.rain;
    const geo = this.quad();
    this.seeds(geo, r.splashes);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.uniforms,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
      vertexShader: /* glsl */ `
        attribute vec4 seed; uniform float uTime, uAmount; varying vec2 vP; varying float vT;
        ${ROOF_GLSL}
        void main() {
          float t = uTime / ${r.splashS.toFixed(2)} + seed.z * 10.0;
          float n = floor(t);
          vT = fract(t);
          // A new place at each life, wrapped around the camera.
          vec2 s = fract(seed.xy + vec2(n * 0.618, n * 0.381));
          vec2 o = cameraPosition.xz - 9.0;
          vec2 c = o + mod(s * 18.0 - o, 18.0);
          vP = vec2(position.x * 2.0, position.y * 2.0 - 1.0);
          vec3 w = vec3(c.x, 0.015, c.y) + vec3(vP.x, 0.0, vP.y) * 0.5 * ${r.splashSize.toFixed(2)} * (0.35 + 0.65 * vT);
          float hide = max(underRoof(vec3(c.x, 0.1, c.y)), step(uAmount, seed.w));
          hide = max(hide, step(30.0, max(abs(c.x), abs(c.y))));
          gl_Position = hide > 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; varying vec2 vP; varying float vT;
        void main() {
          float d = length(vP);
          float ring = smoothstep(0.6, 0.85, d) * (1.0 - smoothstep(0.85, 1.0, d)) + (1.0 - smoothstep(0.0, 0.3, d)) * (1.0 - vT);
          gl_FragColor = vec4(uColor, ring * (1.0 - vT) * 0.5);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    return new THREE.Mesh(geo, mat);
  }
}
