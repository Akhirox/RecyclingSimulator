import { describe, it, expect } from 'vitest';
import R from '@dimforge/rapier3d-compat';
import { settleRound } from '../src/physics/settle';

describe('round items at rest', () => {
  it('stop, and can still be aimed at and moved', async () => {
    await R.init();
    const w = new R.World({ x: 0, y: -9.81, z: 0 });
    w.timestep = 1 / 60;
    w.createCollider(R.ColliderDesc.cuboid(20, 0.5, 20).setTranslation(0, -0.5, 0));
    const list = Array.from({ length: 24 }, (_, i) => {
      const body = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation((i % 5) * 0.45, 0.4 + (i % 3) * 0.5, Math.floor(i / 5) * 0.45).setRotation({ x: 0.7071, y: 0, z: 0, w: 0.7071 }));
      w.createCollider(R.ColliderDesc.cylinder(0.08 + (i % 4) * 0.1, 0.06 + (i % 3) * 0.05).setMass(1).setContactSkin(0.005), body);
      return { body, slow: 0 };
    });
    for (let k = 0; k < 60 * 12; k++) {
      w.step();
      for (const o of list) if (!o.body.isSleeping()) o.slow = settleRound(o.body, o.slow, 1 / 60);
    }
    expect(list.filter((o) => o.body.isSleeping()).length).toBeGreaterThan(12);
    for (const { body } of list) {
      const p = body.translation();
      const hit = w.castRay(new R.Ray({ x: p.x, y: 6, z: p.z }, { x: 0, y: -1, z: 0 }), 20, true);
      expect(hit?.collider.parent()).toBeTruthy();
      body.wakeUp();
      for (let k = 0; k < 15; k++) { body.setLinvel({ x: 0, y: 3, z: 0 }, true); w.step(); }
      expect(body.translation().y - p.y).toBeGreaterThan(0.1);
    }
    w.free();
  });

  it('no code forces a body to sleep', () => {
    const files = import.meta.glob<string>('../src/**/*.ts', { query: '?raw', import: 'default', eager: true });
    expect(Object.keys(files).length).toBeGreaterThan(50);
    for (const [f, text] of Object.entries(files)) if (!f.endsWith('settle.ts')) expect(text, f).not.toMatch(/\.sleep\(\)/);
  });
});
