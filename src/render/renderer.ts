import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { LOOK } from '../data/look';
import { PLAYER } from '../data/player';

/**
 * Renderer, scene, camera and lights (GDD § 10). Warm sun with sharp shadows that follow the camera, sky gradient,
 * filmic tone mapping and ambient occlusion (can be turned off from the debug panel).
 */
export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private readonly sun: THREE.DirectionalLight;
  private readonly sky: THREE.Mesh;
  private readonly composer: EffectComposer;
  private readonly ao: GTAOPass;
  private readonly sunDir = new THREE.Vector3(...LOOK.sun.dir).normalize();
  aoEnabled = LOOK.ao.enabled;
  /**
   * Objects the AO must not see (transparent effects such as dust): the AO pass draws the scene with its own opaque
   * material, so a soft sprite would become a dark square.
   */
  readonly aoHidden: THREE.Object3D[] = [];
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
    this.renderer.toneMappingExposure = LOOK.exposure;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(LOOK.fog.color);
    this.scene.fog = new THREE.Fog(LOOK.fog.color, LOOK.fog.near, LOOK.fog.far);
    this.sky = skyDome();
    this.scene.add(this.sky);
    // Image-based light and reflections from the same sky (metals need something to reflect).
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.add(skyDome(50));
    this.scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    this.scene.environmentIntensity = LOOK.envIntensity;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(PLAYER.fovDeg, window.innerWidth / window.innerHeight, 0.05, 400);
    this.camera.rotation.order = 'YXZ';

    this.scene.add(new THREE.HemisphereLight(LOOK.hemi.sky, LOOK.hemi.ground, LOOK.hemi.intensity));
    const fill = new THREE.DirectionalLight(LOOK.fill.color, LOOK.fill.intensity);
    fill.position.set(-this.sunDir.x, 0.3, -this.sunDir.z);
    this.scene.add(fill);

    const sun = new THREE.DirectionalLight(LOOK.sun.color, LOOK.sun.intensity);
    sun.castShadow = true;
    sun.shadow.mapSize.set(LOOK.sun.shadowMap, LOOK.sun.shadowMap);
    const s = LOOK.sun.shadowHalf;
    Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: LOOK.sun.distance * 2 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.04;
    sun.shadow.radius = 3;
    this.scene.add(sun, sun.target);
    this.sun = sun;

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
      aoRender(...args);
      for (const o of shown) o.visible = true;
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

  /** Keeps the sun's shadow box centered on the camera, snapped to its texels so shadows don't shimmer. */
  private followSun(cam: THREE.Camera): void {
    const texel = (2 * LOOK.sun.shadowHalf) / LOOK.sun.shadowMap;
    const p = cam.position;
    const tx = Math.round(p.x / texel) * texel, tz = Math.round(p.z / texel) * texel;
    this.sun.target.position.set(tx, 0, tz);
    this.sun.position.set(tx, 0, tz).addScaledVector(this.sunDir, LOOK.sun.distance);
    this.sky.position.copy(p);
  }

  /** Renders with the post-processing (or with another camera, for debug captures). */
  render(cam: THREE.Camera = this.camera): void {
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

/** Big inverted sphere with a vertical gradient (zenith → horizon → ground). Ignores fog and depth. */
function skyDome(radius: number = LOOK.sky.radius): THREE.Mesh {
  const k = LOOK.sky;
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      zenith: { value: new THREE.Color(k.zenith) },
      horizon: { value: new THREE.Color(k.horizon) },
      ground: { value: new THREE.Color(k.ground) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 zenith; uniform vec3 horizon; uniform vec3 ground;
      varying vec3 vDir;
      void main() {
        float y = vDir.y;
        vec3 c = y > 0.0 ? mix(horizon, zenith, pow(smoothstep(0.0, 1.0, y), 0.55)) : mix(horizon, ground, smoothstep(0.0, -0.2, y));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 16), mat);
  m.renderOrder = -1;
  m.frustumCulled = false;
  return m;
}
