import * as THREE from 'three';
import { ATMOSPHERE } from '../data/look';
import type { AtmosphereSample } from '../render/atmosphere';

/**
 * The site's lamps. No real light (each one would cost on every pixel): a bright head, a halo that faces the camera
 * and a pool of light added to the ground, all following the atmosphere's lamp level.
 */
export class YardLights {
  /** Lamp heads: shared by every lamp. */
  readonly head = new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: ATMOSPHERE.lamp.color, emissiveIntensity: 0 });
  readonly objects: THREE.Object3D[] = [];
  private readonly halos: THREE.Vector4[] = [];
  private readonly pools: { x: number; z: number; r: number }[] = [];
  private readonly uniforms = { uLevel: { value: 0 }, uColor: { value: new THREE.Color(ATMOSPHERE.lamp.color) } };

  /** Halo of radius `r` around a lamp head. */
  halo(x: number, y: number, z: number, r: number): void {
    this.halos.push(new THREE.Vector4(x, y, z, r));
  }

  /** Light on the ground. */
  pool(x: number, z: number, r: number): void {
    this.pools.push({ x, z, r });
  }

  build(root: THREE.Object3D): void {
    const quad = new THREE.InstancedBufferGeometry();
    quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    quad.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(this.halos.flatMap((h) => [h.x, h.y, h.z, h.w])), 4));
    quad.instanceCount = this.halos.length;
    const common = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.uniforms };
    const halo = new THREE.Mesh(quad, new THREE.ShaderMaterial({
      ...common,
      vertexShader: /* glsl */ `
        attribute vec4 at; varying vec2 vP;
        void main() {
          vP = position.xy;
          vec4 v = viewMatrix * vec4(at.xyz, 1.0);
          v.xy += position.xy * at.w;
          v.z += 0.25;
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uLevel; uniform vec3 uColor; varying vec2 vP;
        void main() {
          float d = 1.0 - min(1.0, length(vP));
          gl_FragColor = vec4(uColor, (pow(d, 3.0) * 0.8 + pow(d, 12.0)) * uLevel * ${ATMOSPHERE.lamp.glowOpacity.toFixed(2)});
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    const flat = quad.clone() as THREE.InstancedBufferGeometry;
    flat.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(this.pools.flatMap((p) => [p.x, 0.02, p.z, p.r])), 4));
    flat.instanceCount = this.pools.length;
    const pool = new THREE.Mesh(flat, new THREE.ShaderMaterial({
      ...common, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16,
      vertexShader: /* glsl */ `
        attribute vec4 at; varying vec2 vP;
        void main() {
          vP = position.xy;
          gl_Position = projectionMatrix * viewMatrix * vec4(at.x + position.x * at.w, at.y, at.z + position.y * at.w, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uLevel; uniform vec3 uColor; varying vec2 vP;
        void main() {
          float d = 1.0 - min(1.0, length(vP));
          gl_FragColor = vec4(uColor, d * d * (1.6 - 0.6 * d) * uLevel * ${(ATMOSPHERE.lamp.poolOpacity * 0.6).toFixed(3)});
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    for (const o of [halo, pool]) {
      o.frustumCulled = false;
      o.renderOrder = 1;
      root.add(o);
      this.objects.push(o);
    }
  }

  update(a: AtmosphereSample): void {
    this.uniforms.uLevel.value = a.lamps;
    for (const o of this.objects) o.visible = a.lamps > 0.01;
    this.head.emissiveIntensity = 0.15 + a.lamps * ATMOSPHERE.lamp.emissive;
  }
}
