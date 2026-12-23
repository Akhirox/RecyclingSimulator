import * as THREE from 'three';
import { WORLD } from '../data/world';
import { fr } from '../i18n/fr';
import { ScaleDisplay } from './scaleDisplay';

/** The weighbridge's screens (GDD § 4.6): one for the drivers, a bigger one for the yard and the office. */
export class WeighbridgeDisplay {
  private readonly driver = new ScaleDisplay(1.15, 0.45, '#ff7a3a');
  private readonly yard = new ScaleDisplay(1.9, 0.95, '#ff7a3a');
  /** Shown weight, rolling towards the real one like a scale settling. */
  private shown = 0;

  constructor(scene: THREE.Scene) {
    const wb = WORLD.weighbridge, z = WORLD.road.z + WORLD.road.width / 2 + 0.65, x = wb.x - wb.length / 2 + 0.2;
    this.driver.mesh.position.set(x + 0.095, 2.3, z);
    this.driver.mesh.rotation.y = Math.PI / 2;
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.04, 1.09, 0.12), new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.6 }));
    box.position.set(x - 0.2, 3.1, z + 0.02);
    box.castShadow = true;
    this.yard.mesh.position.set(x - 0.2, 3.1, z - 0.045);
    this.yard.mesh.rotation.y = Math.PI;
    scene.add(this.driver.mesh, box, this.yard.mesh);
  }

  /** `kg`: what stands on the bridge; `declaredKg`: shown too when the two do not match. */
  update(dt: number, kg: number, declaredKg: number | null): void {
    this.shown += (kg - this.shown) * Math.min(1, dt * 5);
    if (Math.abs(kg - this.shown) < 3) this.shown = kg;
    const n = Math.round(this.shown / 5) * 5, t = fr.weighing.bridge;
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
