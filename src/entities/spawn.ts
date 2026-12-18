import * as THREE from 'three';
import type { ItemManager } from './items';
import type { ItemId } from '../data/items';
import type { Rect } from '../data/world';

/** Drops items in a loose pile above a rectangle, with random orientation. */
export function dropPile(items: ItemManager, ids: ItemId[], zone: Rect, rand: () => number = Math.random): void {
  const margin = 0.8;
  const e = new THREE.Euler();
  ids.forEach((id, i) => {
    const x = zone.x + (rand() - 0.5) * (zone.w - 2 * margin);
    const z = zone.z + (rand() - 0.5) * (zone.d - 2 * margin);
    const y = 0.8 + (i % 6) * 0.6 + rand() * 0.3;
    e.set(rand() * Math.PI, rand() * Math.PI * 2, rand() * Math.PI);
    items.spawn(id, { x, y, z }, new THREE.Quaternion().setFromEuler(e));
  });
}
