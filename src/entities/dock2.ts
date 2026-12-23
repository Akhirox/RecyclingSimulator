import * as THREE from 'three';
import { DOCKS } from '../data/docks';
import { WORLD } from '../data/world';
import { dockCount } from '../systems/docks';
import type { GameState } from '../state/gameState';
import { signMaterial } from '../render/materials';
import { surface } from '../render/textures';
import { fr } from '../i18n/fr';
import { buildUnloadingZone } from './yard';

/** The second unloading dock (GDD § 8.8): its painted zone, and a numbered sign by each dock once both are open. */
export class DockMarkings {
  private readonly group = new THREE.Group();

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    const post = surface('paint', { color: 0x5b6067 });
    DOCKS.forEach((d, i) => {
      if (i > 0) buildUnloadingZone(this.group, d.zone);
      // On the side vehicles don't come from, by the vehicles' edge of the zone.
      const x = d.zone.x + d.zone.w / 2 + 0.6, z = d.zone.z + d.zone.d / 2 + 0.4;
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.9, 0.1), post);
      pole.position.set(x, 1.45, z);
      pole.castShadow = true;
      this.group.add(pole);
      const mat = signMaterial(fr.docks.sign(i + 1), WORLD.unloadingZone.color, '#1c1d20');
      for (const s of [-1, 1]) {
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.6), mat);
        panel.position.set(x, 2.55, z + s * 0.06);
        panel.rotation.y = s > 0 ? 0 : Math.PI;
        this.group.add(panel);
      }
    });
    this.group.visible = false;
  }

  sync(state: GameState): void {
    this.group.visible = dockCount(state) > 1;
  }
}
