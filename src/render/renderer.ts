import * as THREE from 'three';
import { WORLD } from '../data/world';
import { PLAYER } from '../data/player';

/** Renderer, scene, camera and lights (GDD § 10: warm sun + ambient + simple shadows). */
export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(WORLD.skyColor);
    this.scene.fog = new THREE.Fog(WORLD.skyColor, WORLD.fog.near, WORLD.fog.far);

    this.camera = new THREE.PerspectiveCamera(PLAYER.fovDeg, window.innerWidth / window.innerHeight, 0.05, 300);
    this.camera.rotation.order = 'YXZ';

    const hemi = new THREE.HemisphereLight(0xdfeaf5, 0x6d6356, 1.45);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffe2b8, 2.4);
    sun.position.set(18, 30, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const s = 32;
    sun.shadow.camera.left = -s;
    sun.shadow.camera.right = s;
    sun.shadow.camera.top = s;
    sun.shadow.camera.bottom = -s;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 90;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
