import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { ITEMS, ITEM_IDS, type ItemPart } from '../src/data/items';
import { COMPOSITE_IDS } from '../src/data/composites';
import { FIND_IDS } from '../src/data/findShapes';
import { itemGeometry, itemVariants } from '../src/entities/itemModels';
import { MATERIALS } from '../src/data/materials';
import { CARRY } from '../src/data/carry';
import { canCarry, carrySpeedFactor, throwSpeed, maxCarryAccel } from '../src/systems/carry';
import { shapeVolume } from '../src/entities/items';

const WASTE_IDS = ITEM_IDS.filter((id) => !ITEMS[id].find && !ITEMS[id].bale);

describe('item data', () => {
  it('has the 54 plain items, 8 composites, 16 finds and 3 bales with valid material, mass and parts', () => {
    expect(WASTE_IDS).toHaveLength(54 + COMPOSITE_IDS.length);
    expect(COMPOSITE_IDS).toHaveLength(8);
    expect(FIND_IDS).toHaveLength(16);
    expect(ITEM_IDS).toHaveLength(81);
    for (const id of ITEM_IDS) {
      const d = ITEMS[id];
      expect(d.id).toBe(id);
      expect(MATERIALS[d.material]).toBeDefined();
      expect(d.massKg).toBeGreaterThan(0);
      expect(d.parts.length).toBeGreaterThan(0);
      for (const p of d.parts) expect(shapeVolume(p.shape)).toBeGreaterThan(0);
    }
  });

  it('every item appears in at least one lot category', async () => {
    const { CATEGORIES } = await import('../src/data/economy');
    const used = new Set(Object.values(CATEGORIES).flatMap((c) => Object.keys(c.table)));
    for (const id of WASTE_IDS) expect(used.has(id)).toBe(true);
  });

  it('covers the 4 materials', () => {
    const mats = new Set(ITEM_IDS.map((id) => ITEMS[id].material));
    expect(mats).toEqual(new Set(['steel', 'aluminium', 'copper', 'waste']));
  });

  it('every v0.1 item can be carried', () => {
    for (const id of ITEM_IDS) expect(canCarry(ITEMS[id].massKg)).toBe(true);
  });
});

describe('item models', () => {
  it('are finite, light enough, and stay close to their colliders', () => {
    for (const id of ITEM_IDS) {
      const box = new THREE.Box3();
      for (const p of ITEMS[id].parts) box.union(partBox(p));
      box.expandByScalar(0.09);
      for (let k = 0; k < itemVariants(id) * (ITEMS[id].composite ? 3 : 1); k++) {
        const g = itemGeometry(id, k % itemVariants(id), Math.floor(k / itemVariants(id)));
        expect([...g.attributes.position.array].every(Number.isFinite), id).toBe(true);
        expect([...g.attributes.normal.array].every(Number.isFinite), id).toBe(true);
        const tris = g.index!.count / 3;
        expect(tris, id).toBeLessThan(ITEMS[id].find ? 4500 : 2200);
        const out = (['x', 'y', 'z'] as const).map((k) => Math.max(box.min[k] - g.boundingBox!.min[k], g.boundingBox!.max[k] - box.max[k]));
        // The bike's rear stays have no collider of their own.
        expect(Math.max(...out), `${id} sticks out of its colliders`).toBeLessThanOrEqual(id === 'bikeFrame' ? 0.13 : 0.03);
      }
    }
  });
});

/** Box around a collider part. */
function partBox(p: ItemPart): THREE.Box3 {
  const s = p.shape;
  const half = s.kind === 'box' ? [s.w / 2, s.h / 2, s.d / 2] : s.kind === 'cylinder' ? [s.r, s.h / 2, s.r]
    : s.kind === 'torus' ? [s.r + s.tube, s.tube, s.r + s.tube] : [s.rx, s.ry, s.rz];
  const h = new THREE.Vector3(...half);
  const rad = (p.rotDeg ?? [0, 0, 0]).map((d) => (d * Math.PI) / 180);
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rad[0], rad[1], rad[2])).setPosition(...(p.pos ?? [0, 0, 0]));
  return new THREE.Box3(h.clone().negate(), h).applyMatrix4(m);
}

describe('carry rules', () => {
  it('refuses items above the max carry mass', () => {
    expect(canCarry(CARRY.maxCarryMassKg)).toBe(true);
    expect(canCarry(CARRY.maxCarryMassKg + 0.1)).toBe(false);
  });

  it('slows the player more with heavier items', () => {
    expect(carrySpeedFactor(0)).toBe(1);
    expect(carrySpeedFactor(25)).toBeLessThan(carrySpeedFactor(5));
    expect(carrySpeedFactor(CARRY.maxCarryMassKg)).toBeCloseTo(CARRY.minSpeedFactor);
    expect(carrySpeedFactor(1000)).toBeCloseTo(CARRY.minSpeedFactor);
  });

  it('throws light items faster, capped', () => {
    expect(throwSpeed(0.5)).toBe(CARRY.maxThrowSpeed);
    expect(throwSpeed(25)).toBeLessThan(throwSpeed(5));
  });

  it('can always lift the heaviest carryable item against gravity', () => {
    expect(maxCarryAccel(CARRY.maxCarryMassKg)).toBeGreaterThan(9.81 * 1.5);
  });
});
