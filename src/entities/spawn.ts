import * as THREE from 'three';
import type { ItemManager } from './items';
import type { ItemId } from '../data/items';
import type { Rect } from '../data/world';

/** Drops items in a loose pile above a rectangle, with random orientation. */
export function dropPile(items: ItemManager, ids: ItemId[], zone: Rect, rand: () => number = Math.random): void {
  const margin = 0.8;
  const e = new THREE.Euler();
  ids.forEach((id, i) => {
    // Not inside another item: a few tries, then higher and higher.
    const p = { x: 0, y: 0, z: 0 }, q = new THREE.Quaternion();
    for (let k = 0; k < 12; k++) {
      p.x = zone.x + (rand() - 0.5) * (zone.w - 2 * margin);
      p.z = zone.z + (rand() - 0.5) * (zone.d - 2 * margin);
      p.y = 0.8 + (i % 6) * 0.6 + rand() * 0.3 + Math.max(0, k - 5) * 0.4;
      q.setFromEuler(e.set(rand() * Math.PI, rand() * Math.PI * 2, rand() * Math.PI));
      if (!items.overlaps(id, p, q)) break;
    }
    items.spawn(id, p, q);
  });
}
