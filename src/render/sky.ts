import * as THREE from 'three';
import { ATMOSPHERE, LOOK } from '../data/look';
import type { AtmosphereSample } from './atmosphere';
import { noiseTexture, seeded, type Rnd } from './noise';

/**
 * The sky: a dome with a gradient, the sun's disc and halo and thin high clouds, plus a ring of painted cumulus
 * clouds. Everything follows the camera and is drawn before the scene, without writing depth.
 */
export class Sky {
  readonly group = new THREE.Group();
  private readonly dome: THREE.ShaderMaterial;
  private readonly clouds: THREE.ShaderMaterial;
  private readonly cloudMesh: THREE.InstancedMesh;
  private readonly envScene = new THREE.Scene();
  private readonly envDome: THREE.ShaderMaterial;

  constructor() {
    this.dome = domeMaterial();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(LOOK.sky.radius, 32, 24), this.dome);
    dome.renderOrder = -10;
    dome.frustumCulled = false;
    this.clouds = cloudMaterial();
    this.cloudMesh = cloudRing(this.clouds);
    this.group.add(dome, this.cloudMesh);
    // The reflections use the same sky without the sun's disc (it would make bright speckles).
    this.envDome = domeMaterial();
    this.envDome.uniforms.disc.value = 0;
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), this.envDome));
  }

  update(s: AtmosphereSample, sunDir: THREE.Vector3, dt: number): void {
    for (const m of [this.dome, this.envDome]) {
      const u = m.uniforms;
      u.zenith.value.copy(s.zenith);
      u.horizon.value.copy(s.horizon);
      u.glow.value.copy(s.glow);
      u.cloudLight.value.copy(s.cloudLight);
      u.sunDir.value.copy(sunDir);
      u.sunVisible.value = Math.max(0, 1 - s.grey * 1.3);
      u.cover.value = s.cover;
      u.grey.value = s.grey;
      u.time.value += dt;
    }
    const c = this.clouds.uniforms;
    c.light.value.copy(s.cloudLight);
    c.shade.value.copy(s.cloudShade);
    c.horizon.value.copy(s.horizon);
    c.glow.value.copy(s.glow);
    c.sunDir.value.copy(sunDir);
    c.cover.value = s.cover;
    c.grey.value = s.grey;
    this.cloudMesh.rotation.y += THREE.MathUtils.degToRad(ATMOSPHERE.clouds.driftDegPerS) * dt;
  }

  /** Renders the reflection map of the current sky. The caller disposes the previous one. */
  renderEnvironment(pmrem: THREE.PMREMGenerator): THREE.WebGLRenderTarget {
    return pmrem.fromScene(this.envScene, 0.04);
  }
}

function domeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: {
      zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, glow: { value: new THREE.Color() },
      ground: { value: new THREE.Color(LOOK.sky.ground) }, cloudLight: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunVisible: { value: 1 }, disc: { value: 1 },
      cover: { value: 0.4 }, grey: { value: 0 }, time: { value: 0 }, noise: { value: noiseTexture() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 zenith, horizon, glow, ground, cloudLight, sunDir;
      uniform float sunVisible, disc, cover, grey, time;
      uniform sampler2D noise;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float y = max(d.y, 0.0);
        float low = 1.0 - smoothstep(0.1, 0.75, sunDir.y);
        float side = max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-4), normalize(vec3(sunDir.x, 0.0, sunDir.z))), 0.0);
        // With a low sun, the far side of the horizon is cooler; the haze gives way quickly to clean blue.
        float hl = dot(horizon, vec3(0.2126, 0.7152, 0.0722));
        vec3 hz = mix(horizon, hl * vec3(0.98, 0.98, 1.12), low * (1.0 - side) * 0.5);
        vec3 c = mix(hz, zenith, pow(smoothstep(0.0, 0.8, y), mix(0.6, 0.5, low)));
        float cl = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = max(vec3(0.0), mix(vec3(cl), c, 1.0 + 0.3 * low * (1.0 - grey)));
        // Halo: wide and low along the horizon on the sun's side, tight around the disc.
        float ds = max(dot(d, sunDir), 0.0);
        c = mix(c, glow, side * side * low * exp(-y * 5.0) * 0.75);
        c += glow * sunVisible * (pow(ds, 14.0) * 0.12 + pow(ds, 90.0) * 0.35 + pow(ds, 900.0) * 1.1);
        // Thin high clouds, streaked by the wind.
        vec2 p = d.xz / (y + 0.16);
        float n = texture2D(noise, p * vec2(0.035, 0.075) + time * vec2(0.0006, 0.0002)).r * 0.65
                + texture2D(noise, p * vec2(0.11, 0.19) + time * vec2(0.0011, 0.0)).g * 0.35;
        float thin = smoothstep(0.78 - cover * 0.42, 1.0, n + 0.12) * smoothstep(0.04, 0.3, y);
        c = mix(c, cloudLight, thin * 0.55);
        // Overcast: slow, heavy rolls.
        float roll = texture2D(noise, p * vec2(0.05, 0.08) + time * vec2(0.0012, 0.0004)).b;
        c *= 1.0 + grey * (roll - 0.55) * 0.55 * smoothstep(0.02, 0.25, y);
        float sd = smoothstep(0.99955, 0.99982, ds) * disc * sunVisible;
        c = mix(c, vec3(4.5, 4.0, 3.2) * mix(glow, vec3(1.0), 0.45), sd);
        c = mix(c, mix(ground * horizon, horizon, 0.35), smoothstep(0.0, -0.12, d.y));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Clouds are blended but drawn with the opaque objects (right after the dome), so the hills hide them. */
function cloudMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    depthWrite: false, depthTest: false, fog: false, transparent: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      map: { value: cloudAtlas() },
      light: { value: new THREE.Color() }, shade: { value: new THREE.Color() }, horizon: { value: new THREE.Color() },
      glow: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, cover: { value: 0.4 }, grey: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 cell; // atlas offset (xy), cover threshold, flip
      varying vec2 vUv; varying vec3 vDir; varying float vShow;
      uniform float cover, grey;
      void main() {
        vUv = vec2(mix(uv.x, 1.0 - uv.x, cell.w), uv.y) * 0.5 + cell.xy;
        // Under a grey sky the heaps melt into the overcast.
        vShow = smoothstep(cell.z, cell.z + 0.18, cover) * (1.0 - 0.85 * smoothstep(0.45, 0.85, grey));
        // Always level with the screen: a tilted cloud looks wrong.
        vec4 w = modelMatrix * vec4(instanceMatrix[3].xyz, 1.0);
        vec2 size = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz)) * position.xy;
        vec4 v = viewMatrix * w;
        v.xy += size;
        vDir = w.xyz + vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * size.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * size.y - cameraPosition;
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform vec3 light, shade, horizon, glow, sunDir;
      varying vec2 vUv; varying vec3 vDir; varying float vShow;
      void main() {
        vec4 t = texture2D(map, vUv);
        vec3 d = normalize(vDir);
        float ds = max(dot(d, sunDir), 0.0);
        vec3 c = mix(shade, light, smoothstep(0.15, 0.95, t.r));
        // Bright rims against the sun, and haze near the horizon.
        c += glow * pow(ds, 8.0) * (1.0 - t.a * 0.6) * 0.8;
        c = mix(c, horizon, 0.7 * (1.0 - smoothstep(0.0, 0.32, d.y)));
        gl_FragColor = vec4(c, t.a * vShow * 0.96);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function cloudRing(mat: THREE.Material): THREE.InstancedMesh {
  const c = ATMOSPHERE.clouds;
  const rnd = seeded(c.seed);
  const geo = new THREE.PlaneGeometry(1, 0.5);
  const cells = new Float32Array(c.count * 4);
  const mesh = new THREE.InstancedMesh(geo, mat, c.count);
  const o = new THREE.Object3D();
  const R = LOOK.sky.radius * 0.9;
  for (let i = 0; i < c.count; i++) {
    const k = Math.pow(rnd(), 1.5);
    const el = THREE.MathUtils.degToRad(c.minEl + (c.maxEl - c.minEl) * k);
    const az = ((i + rnd() * 0.8) / c.count) * Math.PI * 2 * 3;
    o.position.set(Math.cos(az) * Math.cos(el) * R, Math.sin(el) * R, Math.sin(az) * Math.cos(el) * R);
    o.lookAt(0, 0, 0);
    // Higher clouds are nearer: bigger.
    const s = c.minSize + (c.maxSize - c.minSize) * (0.35 * rnd() + 0.65 * k);
    o.scale.set(s * 1.25, s, 1);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    cells.set([(i % 2) * 0.5, (Math.floor(i / 2) % 2) * 0.5, ((i * 7) % c.count) / c.count * 0.8, rnd() < 0.5 ? 0 : 1], i * 4);
  }
  geo.setAttribute('cell', new THREE.InstancedBufferAttribute(cells, 4));
  mesh.renderOrder = -9;
  mesh.frustumCulled = false;
  return mesh;
}

/** Four painted cumulus clouds (2 × 2). Red is how much light a puff gets, alpha its shape. */
function cloudAtlas(): THREE.CanvasTexture {
  const W = 1024, H = 512, w = W / 2, h = H / 2;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;
  const rnd = seeded(ATMOSPHERE.clouds.seed + 50);
  for (let k = 0; k < 4; k++) paintCloud(ctx, (k % 2) * w, Math.floor(k / 2) * h, w, h, rnd);
  const t = new THREE.CanvasTexture(cv);
  t.anisotropy = 4;
  return t;
}

function paintCloud(out: CanvasRenderingContext2D, ox: number, oy: number, w: number, h: number, rnd: Rnd): void {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d')!;
  const base = h * 0.8;
  const puffs: { x: number; y: number; r: number }[] = [];
  const bumps = 2 + Math.floor(rnd() * 2);
  const peaks = Array.from({ length: bumps }, (_, i) => ({ x: 0.27 + (0.46 * (i + 0.2 + rnd() * 0.6)) / bumps, a: 0.55 + rnd() * 0.45 }));
  for (let i = 0; i < 130; i++) {
    const u = 0.1 + rnd() * 0.8;
    // Envelope: a few rounded peaks on a flat base.
    let top = 0.16 * Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.06) / 0.88)));
    for (const p of peaks) top = Math.max(top, 0.62 * p.a * Math.exp(-((u - p.x) ** 2) / 0.012));
    const v = rnd() * top;
    const r = h * (0.045 + 0.06 * rnd() + 0.2 * top * (1 - 0.75 * v / (top + 0.01)));
    puffs.push({ x: u * w, y: base - v * h - r * 0.4, r });
  }
  // Highest first: the lower puffs are in front.
  puffs.sort((a, b) => a.y - b.y);
  for (const p of puffs) {
    const lit = 1 - Math.min(1, Math.max(0, (p.y - h * 0.15) / (h * 0.72)));
    const hi = Math.round(135 + 120 * Math.min(1, lit * 1.5 + 0.1)), lo = Math.round(hi * 0.66);
    const g = ctx.createRadialGradient(p.x - p.r * 0.25, p.y - p.r * 0.45, p.r * 0.1, p.x, p.y, p.r);
    g.addColorStop(0, `rgba(${hi},0,0,0.95)`);
    g.addColorStop(0.6, `rgba(${Math.round((hi * 1.6 + lo) / 2.6)},0,0,0.6)`);
    g.addColorStop(1, `rgba(${lo},0,0,0)`);
    ctx.fillStyle = g;
    ctx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
  }
  // Flat, soft base.
  ctx.globalCompositeOperation = 'destination-out';
  const g = ctx.createLinearGradient(0, base - h * 0.1, 0, base + h * 0.08);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = g;
  ctx.fillRect(0, base - h * 0.1, w, h);
  out.drawImage(cv, ox, oy);
}
