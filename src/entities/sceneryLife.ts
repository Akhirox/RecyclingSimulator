import * as THREE from 'three';
import { SCENERY } from '../data/scenery';
import type { AtmosphereSample } from '../render/atmosphere';
import { windUniforms } from '../render/vegetation';

/** Small moving things: birds, drifting leaves, chimney smoke, wind turbines. All moved in shaders or cheaply. */
export class SceneryLife {
  /** Transparent or thin things the AO pass must skip. */
  readonly objects: THREE.Object3D[] = [];
  private readonly time = windUniforms.uTime;
  private readonly smokeUniforms = { uTime: this.time, uColor: { value: new THREE.Color() }, uFog: { value: new THREE.Color() } };
  private readonly birdUniforms = { uTime: this.time, uColor: { value: new THREE.Color(0x2c3038) }, uShow: { value: 1 } };
  private readonly leafUniforms = { uTime: this.time, uLight: { value: new THREE.Color() }, uWind: windUniforms.uWind };

  constructor(root: THREE.Object3D, private readonly rotors: THREE.Object3D[], chimneys: THREE.Vector3[]) {
    this.objects.push(this.birds(), this.leaves(), this.smoke(chimneys));
    for (const o of this.objects) {
      o.frustumCulled = false;
      root.add(o);
    }
  }

  update(dt: number, a: AtmosphereSample): void {
    this.time.value += dt;
    // Stronger wind under the rain.
    windUniforms.uWind.value = 1 + a.rain * 1.1;
    this.rotors.forEach((r, i) => { r.rotation.z -= dt * (0.75 + 0.1 * (i % 3)) * (1 + a.rain * 0.5); });
    this.smokeUniforms.uColor.value.copy(a.cloudLight).lerp(a.cloudShade, 0.35);
    this.smokeUniforms.uFog.value.copy(a.horizon);
    this.birdUniforms.uShow.value = a.rain > 0.3 ? 0 : 1;
    this.leafUniforms.uLight.value.copy(a.sun).multiplyScalar(0.2 + 0.18 * a.sunIntensity).add(a.hemiSky.clone().multiplyScalar(0.3));
  }

  private instanced(geo: THREE.BufferGeometry, n: number, mat: THREE.ShaderMaterial): THREE.Mesh {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', geo.attributes.position);
    if (geo.index) g.setIndex(geo.index);
    const seed = new Float32Array(n * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = n;
    return new THREE.Mesh(g, mat);
  }

  /** A loose flock circling over the site, wings flapping by bursts. */
  private birds(): THREE.Mesh {
    const b = SCENERY.life.birds;
    const geo = new THREE.BufferGeometry();
    // Body and two bent wings (x = span).
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
      0, 0, 0.32, 0.06, 0, -0.05, -0.06, 0, -0.05, 0, 0, -0.34, -0.06, 0, -0.05, 0.06, 0, -0.05,
      0.04, 0, 0.12, 0.45, 0, 0.02, 0.04, 0, -0.1, 0.45, 0, 0.02, 0.95, 0, -0.14, 0.42, 0, -0.12,
      -0.04, 0, 0.12, -0.04, 0, -0.1, -0.45, 0, 0.02, -0.45, 0, 0.02, -0.42, 0, -0.12, -0.95, 0, -0.14,
    ], 3));
    return this.instanced(geo, b.count, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: this.birdUniforms,
      vertexShader: /* glsl */ `
        attribute vec4 seed; uniform float uTime, uShow;
        void main() {
          float a = uTime * ${(b.speed / b.radius).toFixed(4)} + seed.x * 0.55;
          float r = ${b.radius.toFixed(1)} * (0.75 + 0.25 * sin(uTime * 0.05)) + seed.y * 9.0;
          vec3 c = vec3(cos(a) * r - 10.0, ${b.height.toFixed(1)} + seed.z * 8.0 + sin(uTime * 0.4 + seed.w * 6.0) * 1.5, sin(a) * r * 0.8 - 12.0);
          float flap = sin(uTime * (9.0 + seed.w * 3.0) + seed.x * 6.0) * smoothstep(-0.3, 0.4, sin(uTime * 0.7 + seed.y * 6.0));
          vec3 p = position * 0.8;
          p.y += abs(p.x) * (0.25 + flap * 0.7);
          float h = -a;
          p = vec3(p.x * cos(h) + p.z * sin(h), p.y + p.x * 0.25, -p.x * sin(h) + p.z * cos(h));
          gl_Position = uShow < 0.5 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(c + p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        void main() {
          gl_FragColor = vec4(uColor, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
  }

  /** A few leaves crossing the site on the wind, above head height for most of their way. */
  private leaves(): THREE.Mesh {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.05, 0, 0, 0, 0.012, 0.025, 0.055, 0, 0, -0.05, 0, 0, 0.055, 0, 0, 0, 0.012, -0.025], 3));
    return this.instanced(geo, SCENERY.life.leaves, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: this.leafUniforms,
      vertexShader: /* glsl */ `
        attribute vec4 seed; uniform float uTime; varying float vK;
        void main() {
          vK = seed.w;
          float life = 14.0 + seed.x * 10.0;
          float t = fract(uTime / life + seed.y);
          vec3 c = vec3(mix(34.0, -34.0, t), 0.0, (seed.z - 0.5) * 60.0 + sin(uTime * 0.5 + seed.x * 20.0) * 2.5);
          c.y = mix(5.0 + seed.w * 3.0, 0.4, t) + sin(uTime * 1.7 + seed.y * 30.0) * 0.5;
          float a = uTime * (1.5 + seed.x * 2.0) + seed.z * 6.0, b = uTime * (2.0 + seed.y) + seed.w * 6.0;
          vec3 p = position;
          p = vec3(p.x, p.y * cos(b) - p.z * sin(b), p.y * sin(b) + p.z * cos(b));
          p = vec3(p.x * cos(a) + p.z * sin(a), p.y + p.x * sin(b) * 0.6, -p.x * sin(a) + p.z * cos(a));
          gl_Position = projectionMatrix * viewMatrix * vec4(c + p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLight; varying float vK;
        void main() {
          gl_FragColor = vec4(mix(vec3(0.42, 0.38, 0.08), vec3(0.62, 0.26, 0.06), vK) * uLight, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
  }

  /** Puffs rising from the far chimneys, bent by the wind. */
  private smoke(chimneys: THREE.Vector3[]): THREE.Mesh {
    const s = SCENERY.life.smoke, n = s.puffs * chimneys.length;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const c = chimneys[i % chimneys.length];
      at.set([c.x, c.y, c.z, (Math.floor(i / chimneys.length) + (i % chimneys.length) * 0.4) / s.puffs], i * 4);
    }
    g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4));
    g.instanceCount = n;
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.smokeUniforms,
      vertexShader: /* glsl */ `
        attribute vec4 at; uniform float uTime; varying vec2 vP; varying float vT, vS;
        void main() {
          float t = fract(uTime / ${s.riseS.toFixed(1)} + at.w);
          vT = t; vP = position.xy; vS = at.w;
          vec3 c = at.xyz + vec3(-34.0 * t * t - 6.0 * t, 26.0 * sqrt(t), 5.0 * t);
          float r = mix(2.0, 11.0, t);
          vec4 v = viewMatrix * vec4(c, 1.0);
          v.xy += position.xy * r;
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor, uFog; varying vec2 vP; varying float vT, vS;
        void main() {
          float d = length(vP + 0.12 * vec2(sin(vP.y * 5.0 + vS * 20.0), cos(vP.x * 4.0 + vS * 9.0)));
          float a = (1.0 - smoothstep(0.35, 1.0, d)) * smoothstep(0.0, 0.08, vT) * (1.0 - vT);
          gl_FragColor = vec4(mix(uColor * (0.86 + 0.16 * vP.y), uFog, 0.35), a * 0.7);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    return mesh;
  }
}
