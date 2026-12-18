import * as THREE from 'three';
import type { GameState } from '../state/gameState';
import { WORLD } from '../data/world';
import { flatMaterial, signMaterial } from '../render/materials';
import { fr } from '../i18n/fr';

/** Billboard by the road (GDD § 8.4), shown once bought. Visual only, outside the fence. */
export class Billboard {
  private readonly group = new THREE.Group();

  constructor(scene: THREE.Scene) {
    const b = WORLD.billboard;
    for (const dx of [-b.w / 3, b.w / 3]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, b.bottom + b.h, 0.25), flatMaterial(b.postColor));
      post.position.set(b.x + dx, (b.bottom + b.h) / 2, b.z + 0.2);
      post.castShadow = true;
      this.group.add(post);
    }
    const back = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.2, b.h + 0.2, 0.2), flatMaterial(b.postColor));
    back.position.set(b.x, b.bottom + b.h / 2, b.z + 0.05);
    back.castShadow = true;
    this.group.add(back);
    // Faces the yard (−Z) and the road.
    for (const [dz, rot] of [[-0.06, Math.PI], [0.16, 0]] as const) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(b.w, b.h), signMaterial(fr.shop.billboardText, b.panelColor));
      panel.position.set(b.x, b.bottom + b.h / 2, b.z + dz);
      panel.rotation.y = rot;
      this.group.add(panel);
    }
    this.group.visible = false;
    scene.add(this.group);
  }

  sync(state: GameState): void {
    this.group.visible = state.upgrades.billboard > 0;
  }
}
