import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/physicsWorld';
import { SCENERY } from '../data/scenery';
import { boxGeo, scaleUV, surface } from '../render/textures';
import { flatMaterial } from '../render/materials';

/** Static decor of the yard: shipping container, pallets, barrels, a tank, lamp posts. Visual + simple colliders. */
export function buildProps(root: THREE.Object3D, physics: PhysicsWorld): void {
  const p = SCENERY.props;
  const R = physics.rapier;
  const solidBox = (x: number, y: number, z: number, w: number, h: number, d: number, rotY = 0) => {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    physics.world.createCollider(R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }));
  };
  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Shipping container: corrugated sides, frame, doors with bars.
  {
    const c = p.container;
    const g = new THREE.Group();
    g.position.set(c.x, 0, c.z);
    g.rotation.y = (c.rot * Math.PI) / 2;
    root.add(g);
    const L = c.length, W = c.width, H = c.height;
    const sides = surface('corrugated', { color: c.color });
    const frame = surface('paint', { color: new THREE.Color(c.color).multiplyScalar(0.7).getHex() });
    add(g, boxGeo(L, H - 0.2, W - 0.1), sides, 0, H / 2, 0);
    for (const [y, h] of [[0.08, 0.16], [H - 0.08, 0.16]]) add(g, boxGeo(L, h, W), frame, 0, y, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(g, boxGeo(0.16, H, 0.16), frame, sx * (L / 2 - 0.08), H / 2, sz * (W / 2 - 0.08));
    for (const sz of [-0.5, -0.2, 0.2, 0.5]) add(g, boxGeo(0.05, H - 0.4, 0.05), surface('paint', { color: 0x8a8f96, metalness: 0.6 }), L / 2 + 0.03, H / 2, sz * W);
    solidBox(c.x, H / 2, c.z, c.rot % 2 ? W : L, H, c.rot % 2 ? L : W);
  }

  // Pallet stacks.
  const wood = surface('wood', { color: 0xe0b98a });
  for (const s of p.pallets) {
    const ph = 0.144;
    for (let i = 0; i < s.stack; i++) {
      const g = new THREE.Group();
      g.position.set(s.x + (Math.sin(i * 7.1) * 0.04), i * ph, s.z + Math.cos(i * 3.3) * 0.04);
      g.rotation.y = Math.sin(i * 5.7) * 0.04;
      root.add(g);
      for (let k = 0; k < 5; k++) add(g, boxGeo(1.2, 0.022, 0.1), wood, 0, ph - 0.011, -0.4 + k * 0.2);
      for (const z of [-0.36, 0, 0.36]) add(g, boxGeo(1.2, 0.1, 0.1), wood, 0, 0.06, z);
      for (let k = 0; k < 3; k++) add(g, boxGeo(1.2, 0.02, 0.1), wood, 0, 0.01, -0.36 + k * 0.36);
    }
    solidBox(s.x, (s.stack * ph) / 2, s.z, 1.2, s.stack * ph, 0.8);
  }

  // Barrels: ribbed steel drums.
  for (const b of p.barrels) {
    const paint = surface('paint', { color: b.color, metalness: 0.3, roughness: 0.5 });
    const r = 0.3, h = 0.88;
    add(root, scaleUV(new THREE.CylinderGeometry(r, r, h, 24), 2 * Math.PI * r, h), paint, b.x, h / 2, b.z);
    for (const y of [0.3, 0.6]) add(root, new THREE.TorusGeometry(r, 0.018, 6, 24).rotateX(Math.PI / 2), paint, b.x, y, b.z);
    add(root, new THREE.CylinderGeometry(0.04, 0.04, 0.03, 8), flatMaterial(0x333333), b.x + 0.12, h + 0.01, b.z);
    physics.world.createCollider(R.ColliderDesc.cylinder(h / 2, r).setTranslation(b.x, h / 2, b.z));
  }

  // IBC tank: white tank in a steel cage on a pallet.
  {
    const t = p.tank;
    const s = 1.0;
    add(root, boxGeo(1.2, 0.15, 1.0), wood, t.x, 0.075, t.z);
    const tank = new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.35, transparent: true, opacity: 0.92 });
    add(root, new THREE.BoxGeometry(1.1, s, 0.92), tank, t.x, 0.15 + s / 2, t.z);
    const cage = surface('paint', { color: 0x9aa0a6, metalness: 0.7, roughness: 0.4 });
    for (let k = 0; k <= 4; k++) {
      add(root, boxGeo(0.03, s + 0.05, 0.03), cage, t.x - 0.56 + k * 0.28, 0.15 + s / 2, t.z - 0.47);
      add(root, boxGeo(0.03, s + 0.05, 0.03), cage, t.x - 0.56 + k * 0.28, 0.15 + s / 2, t.z + 0.47);
    }
    for (const y of [0.4, 0.8, 1.15]) for (const z of [-0.47, 0.47]) add(root, boxGeo(1.15, 0.03, 0.03), cage, t.x, y, t.z + z);
    add(root, new THREE.CylinderGeometry(0.15, 0.15, 0.08, 16), flatMaterial(0x2a2c30), t.x, 1.2, t.z);
    solidBox(t.x, 0.6, t.z, 1.2, 1.2, 1.0);
  }

  // Lamp posts outside the fence, the arm and lamp over it.
  const pole = surface('paint', { color: 0x5b6067, metalness: 0.5, roughness: 0.45 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0xfff0c8, emissiveIntensity: 0.4 });
  for (const l of p.lamps) {
    const inward = new THREE.Vector3(-Math.sign(Math.abs(l.x) > 30 ? l.x : 0), 0, -Math.sign(Math.abs(l.z) > 30 ? l.z : 0));
    const H = 6.5;
    add(root, new THREE.CylinderGeometry(0.07, 0.11, H, 12), pole, l.x, H / 2, l.z);
    const arm = add(root, boxGeo(1.6, 0.08, 0.08), pole, l.x + inward.x * 0.8, H - 0.1, l.z + inward.z * 0.8);
    arm.rotation.y = Math.atan2(-inward.z, inward.x);
    const head = add(root, boxGeo(0.6, 0.12, 0.3), pole, l.x + inward.x * 1.55, H - 0.2, l.z + inward.z * 1.55);
    head.rotation.y = arm.rotation.y;
    const glow = add(root, boxGeo(0.5, 0.02, 0.22), lampMat, l.x + inward.x * 1.55, H - 0.27, l.z + inward.z * 1.55);
    glow.rotation.y = arm.rotation.y;
  }
}
