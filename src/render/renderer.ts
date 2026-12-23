import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { ATMOSPHERE, LOOK, type WeatherId } from '../data/look';
import { PLAYER } from '../data/player';
import { newSample, sampleAtmosphere, sunDirection, WeatherMix, type AtmosphereSample } from './atmosphere';
import { Sky } from './sky';
import { Rain } from './weather';
import { setGroundWetness } from './groundMaterial';

/**
 * Renderer, scene, camera and lights (GDD § 10). The sun, the sky, the fog and the ambient light follow the time of
 * day and the weather (setAtmosphere); sharp shadows that follow the camera, filmic tone mapping and ambient
 * occlusion (can be turned off from the debug panel).
 */
export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private readonly sun: THREE.DirectionalLight;
  private readonly fill: THREE.DirectionalLight;
  private readonly hemi: THREE.HemisphereLight;
  private readonly sky = new Sky();
  private readonly rain: Rain;
  private readonly pmrem: THREE.PMREMGenerator;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private readonly envAt = { clock: -1e9, grey: -1 };
  /** Look of the sky and the light right now (read by the yard: lamps, wind...). */
  readonly atmosphere: AtmosphereSample = newSample();
  private weather: WeatherMix | null = null;
  private clock = 0;
  /** No day has started yet: the title screen has its own point of view. */
  private onTitle = false;
  private readonly composer: EffectComposer;
  private readonly ao: GTAOPass;
  /** Towards the sun's disc, and towards the light (moved by small steps, never too low). */
  private readonly discDir = new THREE.Vector3(0, 1, 0);
  private readonly sunDir = new THREE.Vector3(0, 1, 0);
  private readonly sunRight = new THREE.Vector3(1, 0, 0);
  private readonly sunUp = new THREE.Vector3(0, 0, 1);
  aoEnabled = LOOK.ao.enabled;
  /**
   * Objects the AO must not see (transparent effects such as dust): the AO pass draws the scene with its own opaque
   * material, so a soft sprite would become a dark square.
   */
  readonly aoHidden: THREE.Object3D[] = [];
  /** Plants whose geometry starts with `userData.aoCount` solid vertices, followed by cut-out leaves: solid part only. */
  readonly aoPartial: THREE.Mesh[] = [];
  /** Frame time watch: the AO turns itself off once if the game runs too slowly. */
  private readonly perf = { start: performance.now(), last: 0, sum: 0, n: 0, decided: false };

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(this.renderer.domElement);

    this.scene.fog = new THREE.Fog(0xffffff, ATMOSPHERE.fog.near, ATMOSPHERE.fog.far);
    this.scene.add(this.sky.group);
    // Image-based light and reflections from the same sky (metals need something to reflect).
    this.pmrem = new THREE.PMREMGenerator(this.renderer);

    this.camera = new THREE.PerspectiveCamera(PLAYER.fovDeg, window.innerWidth / window.innerHeight, 0.05, LOOK.viewDistance);
    this.camera.rotation.order = 'YXZ';

    this.hemi = new THREE.HemisphereLight();
    this.fill = new THREE.DirectionalLight(LOOK.fill.color);
    this.scene.add(this.hemi, this.fill);

    const sun = new THREE.DirectionalLight();
    sun.castShadow = true;
    sun.shadow.mapSize.set(LOOK.sun.shadowMap, LOOK.sun.shadowMap);
    const s = LOOK.sun.shadowHalf;
    Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: LOOK.sun.distance * 2 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.04;
    sun.shadow.radius = 3;
    this.scene.add(sun, sun.target);
    this.sun = sun;
    this.rain = new Rain(this.scene);
    this.aoHidden.push(this.sky.group, ...this.rain.objects);
    this.setAtmosphere(0, 'clear', 0);

    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: LOOK.msaa });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.ao = new GTAOPass(this.scene, this.camera, size.x, size.y);
    this.ao.updateGtaoMaterial({
      radius: LOOK.ao.radius, distanceExponent: LOOK.ao.distanceExponent, thickness: LOOK.ao.thickness,
      scale: LOOK.ao.scale, samples: LOOK.ao.samples,
    });
    this.ao.updatePdMaterial({ samples: LOOK.ao.denoiseSamples, rings: 2, radius: 6 });
    this.ao.blendIntensity = 1;
    const aoRender = this.ao.render.bind(this.ao);
    this.ao.render = (...args: Parameters<GTAOPass['render']>) => {
      const shown = this.aoHidden.filter((o) => o.visible);
      for (const o of shown) o.visible = false;
      for (const m of this.aoPartial) m.geometry.setDrawRange(0, m.geometry.userData.aoCount as number);
      aoRender(...args);
      for (const o of shown) o.visible = true;
      for (const m of this.aoPartial) m.geometry.setDrawRange(0, Infinity);
    };
    this.composer.addPass(this.ao);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(new ShaderPass(gradeShader()));
    this.sizeAo();

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.composer.setSize(window.innerWidth, window.innerHeight);
      this.sizeAo();
    });
  }

  private watchPerf(): void {
    const p = this.perf, now = performance.now();
    const dt = now - p.last;
    p.last = now;
    if (p.decided || !this.aoEnabled || now - p.start < LOOK.autoQuality.warmupMs || dt > 250 || document.hidden) return;
    p.sum += dt;
    if (++p.n < LOOK.autoQuality.frames) return;
    p.decided = true;
    if (p.sum / p.n > LOOK.autoQuality.maxFrameMs) {
      this.aoEnabled = false;
      console.info(`[render] ${(p.sum / p.n).toFixed(1)} ms/frame: ambient occlusion off`);
    }
  }

  /** The ambient occlusion is computed at a lower resolution (it is soft anyway), then blended at full size. */
  private sizeAo(): void {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.ao.setSize(Math.round(size.x * LOOK.ao.resolution), Math.round(size.y * LOOK.ao.resolution));
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  /**
   * Time of day and weather, each frame. `clockMin` = minutes since midnight (0 = no day yet: the title screen's
   * golden hour). The weather fades from one to the next; a jump of the clock (new day, load) applies at once.
   */
  setAtmosphere(clockMin: number, weather: WeatherId, frameDt: number): void {
    const A = ATMOSPHERE;
    const clock = clockMin > 0 ? clockMin : A.titleMin;
    if (!this.weather || Math.abs(clock - this.clock) > A.snapMin) this.weather = new WeatherMix(weather);
    else this.weather.approach(weather, 1 - Math.exp((-3 * frameDt) / A.transitionS));
    this.clock = clock;
    const onTitle = clockMin <= 0;
    // The player's hands hang from the camera: not on the title screen.
    if (onTitle || this.onTitle) for (const o of this.camera.children) o.visible = !onTitle;
    this.onTitle = onTitle;

    const s = sampleAtmosphere(clock, this.weather, this.atmosphere);
    const step = LOOK.sun.stepDeg;
    const snap = (v: number) => Math.round(v / step) * step;
    sunDirection(s.sunAz, s.sunEl, this.discDir);
    sunDirection(snap(s.sunAz), Math.max(LOOK.sun.minLightEl, snap(s.sunEl)), this.sunDir);
    this.sunRight.set(0, 1, 0).cross(this.sunDir).normalize();
    this.sunUp.crossVectors(this.sunDir, this.sunRight);
    this.sun.color.copy(s.sun);
    this.sun.intensity = s.sunIntensity;
    this.fill.position.set(-this.sunDir.x, 0.3, -this.sunDir.z);
    this.fill.intensity = s.fillIntensity;
    this.hemi.color.copy(s.hemiSky);
    this.hemi.groundColor.copy(s.hemiGround);
    this.hemi.intensity = s.hemiIntensity;
    this.renderer.toneMappingExposure = s.exposure;
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(s.horizon);
    fog.near = s.fogNear;
    fog.far = s.fogFar;
    this.scene.environmentIntensity = LOOK.envIntensity * s.env;
    this.sky.update(s, this.discDir, frameDt);
    this.rain.update(s.rain, frameDt);
    setGroundWetness(s.wet);

    const e = this.envAt;
    if (Math.abs(clock - e.clock) >= A.envEveryMin || Math.abs(s.grey - e.grey) >= A.envWeatherStep) {
      Object.assign(e, { clock, grey: s.grey });
      const old = this.envTarget;
      this.envTarget = this.sky.renderEnvironment(this.pmrem);
      this.scene.environment = this.envTarget.texture;
      old?.dispose();
    }
  }

  private titleCamera(): void {
    const v = ATMOSPHERE.titleView, rad = THREE.MathUtils.degToRad;
    const sway = v.swayDeg * Math.sin((performance.now() / 1000 / v.swayS) * Math.PI * 2);
    this.camera.position.set(v.x, v.y, v.z);
    this.camera.rotation.set(rad(v.pitchDeg), -rad(v.headingDeg + sway), 0, 'YXZ');
  }

  /** Keeps the sun's shadow box centered on the camera, snapped to its texels so shadows don't shimmer. */
  private followSun(cam: THREE.Camera): void {
    const texel = (2 * LOOK.sun.shadowHalf) / LOOK.sun.shadowMap;
    const p = cam.position;
    const u = p.x * this.sunRight.x + p.z * this.sunRight.z, v = p.x * this.sunUp.x + p.z * this.sunUp.z;
    const t = this.sun.target.position.set(p.x, 0, p.z);
    t.addScaledVector(this.sunRight, Math.round(u / texel) * texel - u);
    t.addScaledVector(this.sunUp, Math.round(v / texel) * texel - v);
    this.sun.position.copy(t).addScaledVector(this.sunDir, LOOK.sun.distance);
    this.sky.group.position.copy(p);
  }

  /** Renders with the post-processing (or with another camera, for debug captures). */
  render(cam: THREE.Camera = this.camera): void {
    if (this.onTitle) this.titleCamera();
    this.followSun(this.camera);
    if (cam === this.camera) this.watchPerf();
    if (cam === this.camera && this.aoEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, cam);
    }
  }
}

/** Final color grade in display space: saturation, contrast, warm highlights, light vignette. */
function gradeShader(): THREE.ShaderMaterialParameters & { uniforms: Record<string, THREE.IUniform> } {
  const g = LOOK.grade;
  return {
    uniforms: {
      tDiffuse: { value: null },
      saturation: { value: g.saturation },
      contrast: { value: g.contrast },
      vignette: { value: g.vignette },
      warmth: { value: g.warmth },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; uniform float saturation; uniform float contrast; uniform float vignette; uniform float warmth;
      varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        c = mix(vec3(l), c, saturation);
        c = (c - 0.5) * contrast + 0.5;
        c += vec3(warmth, warmth * 0.4, -warmth) * smoothstep(0.4, 1.0, l);
        vec2 d = vUv - 0.5;
        c *= 1.0 - vignette * dot(d, d) * 2.0;
        gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
      }`,
  };
}
