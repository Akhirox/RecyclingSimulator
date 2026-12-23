import * as THREE from 'three';
import { WORLD } from '../data/world';

/**
 * Translucent copy of a real model, to show where it will stand before it is placed (GDD § 3.4). Shares the model's
 * geometries: `show` with a new model, move `root`, `setValid` for the color.
 */
export class Ghost {
  readonly root = new THREE.Group();
  /** Writes the depth only, first: the inner and back faces do not show through each other. */
  private readonly depth = new THREE.MeshBasicMaterial({ colorWrite: false });
  private readonly tint = new THREE.MeshStandardMaterial({
    transparent: true, opacity: 0.62, depthWrite: false, roughness: 0.6, flatShading: true, emissiveIntensity: 0.45,
  });

  constructor(scene: THREE.Scene) {
    this.root.visible = false;
    scene.add(this.root);
    this.setValid(true);
  }

  /** `model`: at the origin, not rotated. Null: hides it. */
  show(model: THREE.Object3D | null): void {
    this.root.clear();
    this.root.visible = model !== null;
    if (!model) return;
    model.updateMatrixWorld(true);
    const inv = model.matrixWorld.clone().invert();
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.visible) return;
      const at = inv.clone().multiply(m.matrixWorld);
      [this.depth, this.tint].forEach((mat, i) => {
        const g = new THREE.Mesh(m.geometry, mat);
        g.matrixAutoUpdate = false;
        g.matrix.copy(at);
        g.renderOrder = 2 + i;
        this.root.add(g);
      });
    });
  }

  setValid(ok: boolean): void {
    const c = ok ? WORLD.layout.validColor : WORLD.layout.invalidColor;
    this.tint.color.setHex(c);
    this.tint.emissive.setHex(c);
  }
}
