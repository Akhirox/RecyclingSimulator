import * as THREE from 'three';
import { WORLD } from '../data/world';
import { Kit } from '../render/kit';
import type { PhysicsWorld } from '../physics/physicsWorld';
import { fr } from '../i18n/fr';
import { ScaleDisplay } from './scaleDisplay';

/** The weighbridge's screens (GDD § 4.6): one for the drivers, a bigger one for the yard and the office. */
export class WeighbridgeDisplay {
  private readonly driver = new ScaleDisplay(1.15, 0.45, '#ff7a3a');
  private readonly yard = new ScaleDisplay(1.9, 0.95, '#ff7a3a');
  /** Shown weight, rolling towards the real one like a scale settling. */
  private shown = 0;

  constructor(scene: THREE.Scene, physics: PhysicsWorld) {
    // On a mast past the barrier: the drivers' screen faces them (+Z), the yard's faces the docks (−Z).
    const { x, z } = WORLD.reception.display, kit = new Kit();
    kit.box('paint', 0x5b6067, x, 1.8, z, 0.12, 3.6, 0.12);
    kit.box('paint', 0x2a2c30, x, 1.95, z + 0.12, 1.27, 0.57, 0.14);
    kit.box('paint', 0x2a2c30, x, 3.1, z - 0.12, 2.04, 1.09, 0.14);
    kit.build(scene, true);
    this.driver.mesh.position.set(x, 1.95, z + 0.195);
    this.yard.mesh.position.set(x, 3.1, z - 0.195);
    this.yard.mesh.rotation.y = Math.PI;
    scene.add(this.driver.mesh, this.yard.mesh);
    const R = physics.rapier;
    physics.world.createCollider(R.ColliderDesc.cuboid(0.1, 1.1, 0.1).setTranslation(x, 1.1, z));
  }

  /** `kg`: what stands on the bridge; `declaredKg`: shown too when the two do not match. */
  update(dt: number, kg: number, declaredKg: number | null): void {
    this.shown += (kg - this.shown) * Math.min(1, dt * 5);
    if (Math.abs(kg - this.shown) < 3) this.shown = kg;
    const n = Math.round(this.shown / 5) * 5, t = fr.reception.bridge;
    if (declaredKg === null) {
      const text = `${n.toLocaleString('fr-FR')} kg`;
      this.driver.draw([{ text, size: 110, bold: true, color: '#ff9a5a' }]);
      this.yard.draw([{ text, size: 120, bold: true, color: '#ff9a5a' }]);
      return;
    }
    const lines = [{ text: t.declared(declaredKg), size: 60, color: '#e8f0f5' }, { text: t.weighed(n), size: 72, bold: true, color: '#ff5b4b' }];
    this.driver.draw([lines[1]]);
    this.yard.draw(lines);
  }
}
