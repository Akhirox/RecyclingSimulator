import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/physicsWorld';
import { BREAK_BLOCK } from '../data/composites';
import { Kit, paintedMaterial } from '../render/kit';
import { seeded } from '../render/noise';
import { fr } from '../i18n/fr';
import type { Item } from './items';

/** Extra reach (m) when looking for a contact: the item may already be bouncing off. */
const TOUCH_M = 0.12;
const CONCRETE = 0xb9b4aa, STEEL = 0x5d6872, DARK = 0x33383e;

/**
 * Breaking block (GDD § 5.6): concrete in a steel frame, a target painted on the two faces the player throws at
 * (towards the unloading zone and towards the bins), hazard stripes on its foot. Composite items thrown at it take
 * three times the damage.
 */
export class BreakBlock {
  private readonly collider: RAPIER.Collider;

  constructor(scene: THREE.Object3D, physics: PhysicsWorld) {
    const b = BREAK_BLOCK, R = physics.rapier;
    this.collider = physics.world.createCollider(
      R.ColliderDesc.cuboid(b.w / 2, b.h / 2, b.d / 2).setTranslation(b.x, b.h / 2, b.z).setFriction(0.8));

    const root = new THREE.Group();
    root.name = 'break-block';
    scene.add(root);
    const kit = new Kit();
    const target = targetMaterial(), stripes = stripeMaterial();
    const { w, d, h } = b, foot = 0.3, cap = 0.12, rim = 0.09;
    kit.at(b.x, 0, b.z, 0, () => {
      // Concrete core, set back from the steel frame that holds it.
      kit.box('concrete', CONCRETE, 0, h / 2, 0, w - 0.05, h - 0.04, d - 0.05);
      for (const x of [-1, 1]) for (const z of [-1, 1]) kit.box('paint', STEEL, x * (w / 2 - rim / 2), h / 2, z * (d / 2 - rim / 2), rim, h, rim);
      kit.box('paint', STEEL, 0, h - cap / 2, 0, w, cap, d);
      kit.box('paint', DARK, 0, foot / 2, 0, w, foot, d);
      // Lifting eyes.
      for (const x of [-0.5, 0.5]) {
        kit.box('paint', DARK, x, h + 0.05, 0, 0.05, 0.1, 0.2);
        kit.cyl('paint', STEEL, x, h + 0.09, 0, 0.055, 0.055, 0.08, 10, 0, 0, Math.PI / 2);
      }
      for (const [ry, half, wide] of [[Math.PI, d / 2, w], [Math.PI / 2, w / 2, d], [0, d / 2, w], [-Math.PI / 2, w / 2, d]] as const) {
        const nx = Math.sin(ry), nz = Math.cos(ry);
        kit.panel(stripes, nx * (half + 0.004), foot / 2, nz * (half + 0.004), wide, foot, ry);
        for (const s of [-1, 1]) for (const y of [foot + 0.12, h - cap - 0.1]) {
          kit.at(nx * (half + 0.005), y, nz * (half + 0.005), ry, () => kit.cyl('paint', DARK, s * (wide / 2 - rim / 2), 0, 0, 0.022, 0.022, 0.02, 6, Math.PI / 2));
        }
      }
      // The two target faces: north (the zone) and east (the bins).
      const th = h - foot - cap;
      kit.panel(target, 0, foot + th / 2, -(d / 2 - 0.02), w - 2 * rim, th, Math.PI);
      kit.panel(target, w / 2 - 0.02, foot + th / 2, 0, d - 2 * rim, th, Math.PI / 2);
    });
    kit.build(root, true);
  }

  /** Whether this item is against the block. */
  touches(it: Item): boolean {
    for (let i = 0; i < it.body.numColliders(); i++) if (it.body.collider(i).contactCollider(this.collider, TOUCH_M)) return true;
    return false;
  }
}

function targetMaterial(): THREE.Material {
  return paintedMaterial(512, 512, (ctx) => {
    ctx.fillStyle = '#bdb8ad';
    ctx.fillRect(0, 0, 512, 512);
    const rings: [number, string][] = [[208, '#e9e4d8'], [166, '#d9502f'], [122, '#e9e4d8'], [78, '#d9502f'], [34, '#f2c230']];
    for (const [r, c] of rings) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(256, 228, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#2b2f34';
    ctx.font = 'bold 50px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fr.composite.blockSign, 256, 477, 490);
    // Worn by the hits: chips and scuffs, mostly around the middle.
    const rnd = seeded(7);
    for (let i = 0; i < 90; i++) {
      const a = rnd() * Math.PI * 2, q = rnd() * rnd() * 230;
      ctx.fillStyle = rnd() < 0.6 ? 'rgba(150,145,135,0.9)' : 'rgba(70,68,64,0.55)';
      ctx.beginPath();
      ctx.ellipse(256 + Math.cos(a) * q, 228 + Math.sin(a) * q, 2 + rnd() * 9, 1.5 + rnd() * 4, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }, { roughness: 0.85 });
}

function stripeMaterial(): THREE.Material {
  return paintedMaterial(512, 96, (ctx) => {
    ctx.fillStyle = '#f2c230';
    ctx.fillRect(0, 0, 512, 96);
    ctx.fillStyle = '#26292d';
    for (let x = -96; x < 512; x += 85.33) {
      ctx.beginPath();
      ctx.moveTo(x, 96);
      ctx.lineTo(x + 43, 96);
      ctx.lineTo(x + 139, 0);
      ctx.lineTo(x + 96, 0);
      ctx.fill();
    }
  });
}
