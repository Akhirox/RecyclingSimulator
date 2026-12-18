import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/physicsWorld';
import { addStaticBox } from '../physics/bodyFactory';
import { WORLD } from '../data/world';
import { MATERIALS } from '../data/materials';
import { flatMaterial, signMaterial, contrastText } from '../render/materials';
import { fr } from '../i18n/fr';

/** Builds the static yard: ground with the landfill pit, unloading zone, office, fence. Bins: see bins.ts. */
export function buildYard(scene: THREE.Scene, physics: PhysicsWorld): void {
  const root = new THREE.Group();
  root.name = 'yard';
  scene.add(root);

  buildGround(root, physics);
  buildUnloadingZone(root);
  buildLandfill(root, physics);
  buildOffice(root, physics);
  buildFence(root, physics);
  buildRoundabout(root, physics);
}

/** Roundabout inside the gate: asphalt ring, edge line, curbed grass island with a small tree. */
function buildRoundabout(root: THREE.Object3D, physics: PhysicsWorld): void {
  const r = WORLD.roundabout;
  const flat = (geo: THREE.BufferGeometry, color: number, y: number) => {
    const m = new THREE.Mesh(geo, flatMaterial(color));
    m.rotation.x = -Math.PI / 2;
    m.position.set(r.x, y, r.z);
    m.receiveShadow = true;
    root.add(m);
    return m;
  };
  flat(new THREE.CircleGeometry(r.outerR, 48), r.asphaltColor, 0.004);
  flat(new THREE.RingGeometry(r.outerR - 0.3, r.outerR - 0.18, 64), r.lineColor, 0.007);
  // Asphalt link to the gate.
  const g = WORLD.gate, H = WORLD.ground.halfSize;
  const z0 = r.z, z1 = H;
  const link = new THREE.Mesh(new THREE.PlaneGeometry(g.width, z1 - z0), flatMaterial(r.asphaltColor));
  link.rotation.x = -Math.PI / 2;
  link.position.set(r.x, 0.003, (z0 + z1) / 2);
  link.receiveShadow = true;
  root.add(link);

  // Island: curb + grass, solid (the player can step on it).
  const c = r.curb;
  const curb = new THREE.Mesh(new THREE.CylinderGeometry(r.islandR, r.islandR, c.height, 40), flatMaterial(c.color));
  curb.position.set(r.x, c.height / 2, r.z);
  curb.receiveShadow = true;
  root.add(curb);
  const grass = new THREE.Mesh(new THREE.CylinderGeometry(r.islandR - c.width, r.islandR - c.width, 0.02, 40), flatMaterial(r.grassColor));
  grass.position.set(r.x, c.height + 0.005, r.z);
  grass.receiveShadow = true;
  root.add(grass);
  const R = physics.rapier;
  physics.world.createCollider(R.ColliderDesc.cylinder(c.height / 2, r.islandR).setTranslation(r.x, c.height / 2, r.z));

  // Tree.
  const trunkH = 1.6;
  addStaticBox(root, physics, { x: r.x, y: c.height + trunkH / 2, z: r.z, w: 0.3, h: trunkH, d: 0.3, color: 0x6b4a2e });
  const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 0), flatMaterial(0x3f7a35));
  leaves.position.set(r.x, c.height + trunkH + 0.9, r.z);
  leaves.castShadow = true;
  root.add(leaves);
  for (const [dx, dz, s] of [[0.9, 0.5, 0.45], [-0.7, -0.6, 0.4], [0.3, -1.0, 0.35], [-1.1, 0.8, 0.4]]) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), flatMaterial(0x4d8a3c));
    b.position.set(r.x + dx * 1.8, c.height + s * 0.6, r.z + dz * 1.8);
    root.add(b);
  }
}

/** Ground = 4 concrete slabs around the landfill hole, plus the pit floor. */
function buildGround(root: THREE.Object3D, physics: PhysicsWorld): void {
  const H = WORLD.ground.halfSize;
  const T = WORLD.ground.thickness;
  const p = WORLD.landfill;
  const x0 = p.x - p.w / 2, x1 = p.x + p.w / 2;
  const z0 = p.z - p.d / 2, z1 = p.z + p.d / 2;
  const c = WORLD.ground.color;
  const slab = (ax: number, bx: number, az: number, bz: number) =>
    addStaticBox(root, physics, {
      x: (ax + bx) / 2, y: -T / 2, z: (az + bz) / 2,
      w: bx - ax, h: T, d: bz - az, color: c, castShadow: false,
    });
  slab(-H, x0, -H, H);
  slab(x1, H, -H, H);
  slab(x0, x1, -H, z0);
  slab(x0, x1, z1, H);

  // Pit floor.
  addStaticBox(root, physics, {
    x: p.x, y: -p.depth - 0.25, z: p.z, w: p.w, h: 0.5, d: p.d, color: p.floorColor, castShadow: false,
  });
}

function buildUnloadingZone(root: THREE.Object3D): void {
  const u = WORLD.unloadingZone;
  const lw = u.lineWidth;
  const mat = flatMaterial(u.color);
  const line = (x: number, z: number, w: number, d: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.01, d), mat);
    m.position.set(x, 0.006, z);
    m.receiveShadow = true;
    root.add(m);
  };
  line(u.x, u.z - u.d / 2, u.w, lw);
  line(u.x, u.z + u.d / 2, u.w, lw);
  line(u.x - u.w / 2, u.z, lw, u.d);
  line(u.x + u.w / 2, u.z, lw, u.d);
  // Hatched stripes along the front edge.
  const n = 7;
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.01, 1.2), mat);
    m.position.set(u.x - u.w / 2 + ((i + 0.5) * u.w) / n, 0.006, u.z + u.d / 2 - 0.7);
    m.rotation.y = Math.PI / 4;
    root.add(m);
  }
}

function buildLandfill(root: THREE.Object3D, physics: PhysicsWorld): void {
  const p = WORLD.landfill;
  const r = p.rail;
  const y = r.height / 2;
  const color = r.color;
  addStaticBox(root, physics, { x: p.x, y, z: p.z - p.d / 2 - r.thickness / 2, w: p.w, h: r.height, d: r.thickness, color });
  addStaticBox(root, physics, { x: p.x, y, z: p.z + p.d / 2 + r.thickness / 2, w: p.w, h: r.height, d: r.thickness, color });
  addStaticBox(root, physics, { x: p.x - p.w / 2 - r.thickness / 2, y, z: p.z, w: r.thickness, h: r.height, d: p.d + 0.2, color });
  addStaticBox(root, physics, { x: p.x + p.w / 2 + r.thickness / 2, y, z: p.z, w: r.thickness, h: r.height, d: p.d + 0.2, color });

  // Sign facing +X (towards the hangar).
  const sw = 2.4, sh = 1.2, bottom = 1.8;
  const sx = p.x + p.w / 2 + 0.6;
  const sz = p.z + p.d / 2 + 0.6;
  addStaticBox(root, physics, { x: sx, y: (bottom + sh) / 2, z: sz, w: 0.1, h: bottom + sh, d: 0.1, color: 0x4a4f55 });
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(sw, sh),
    signMaterial(fr.binSigns.waste, MATERIALS.waste.color, contrastText(MATERIALS.waste.color)),
  );
  panel.position.set(sx + 0.06, bottom + sh / 2, sz);
  panel.rotation.y = Math.PI / 2;
  root.add(panel);
}

/** Office cabin: walls with a door gap and a window, roof, desk, monitor (its screen is driven by OfficePc). */
function buildOffice(root: THREE.Object3D, physics: PhysicsWorld): void {
  const o = WORLD.office;
  const t = o.wallThickness, H = o.height;
  const x0 = o.x - o.w / 2, x1 = o.x + o.w / 2, z0 = o.z - o.d / 2, z1 = o.z + o.d / 2;
  const wall = (x: number, y: number, z: number, w: number, h: number, d: number, collider = true) =>
    addStaticBox(root, physics, { x, y, z, w, h, d, color: o.color, collider });
  // Back, left, right walls.
  wall(o.x, H / 2, z1 - t / 2, o.w, H, t);
  wall(x0 + t / 2, H / 2, o.z, t, H, o.d);
  wall(x1 - t / 2, H / 2, o.z, t, H, o.d);
  // Front wall (−Z) with a door gap and a window.
  const dx0 = o.x + o.door.offsetX - o.door.width / 2, dx1 = o.x + o.door.offsetX + o.door.width / 2;
  const wx0 = o.x + o.window.offsetX - o.window.width / 2, wx1 = o.x + o.window.offsetX + o.window.width / 2;
  const fz = z0 + t / 2;
  wall((x0 + dx0) / 2, H / 2, fz, dx0 - x0, H, t);
  wall((dx0 + dx1) / 2, (o.door.height + H) / 2, fz, o.door.width, H - o.door.height, t);
  wall((dx1 + wx0) / 2, H / 2, fz, wx0 - dx1, H, t);
  wall((wx1 + x1) / 2, H / 2, fz, x1 - wx1, H, t);
  const wb = o.window.bottom, wt = wb + o.window.height;
  wall((wx0 + wx1) / 2, wb / 2, fz, o.window.width, wb, t);
  wall((wx0 + wx1) / 2, (wt + H) / 2, fz, o.window.width, H - wt, t);
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(o.window.width, o.window.height),
    new THREE.MeshStandardMaterial({ color: 0x9cc3db, transparent: true, opacity: 0.25, roughness: 0.1 }),
  );
  glass.position.set((wx0 + wx1) / 2, (wb + wt) / 2, fz);
  root.add(glass);
  addStaticBox(root, physics, { x: (wx0 + wx1) / 2, y: (wb + wt) / 2, z: fz, w: o.window.width, h: o.window.height, d: t, color: 0, collider: true }).visible = false;
  // Roof and floor.
  addStaticBox(root, physics, { x: o.x, y: H + 0.1, z: o.z, w: o.w + 0.4, h: 0.2, d: o.d + 0.4, color: o.roofColor });
  addStaticBox(root, physics, { x: o.x, y: 0.01, z: o.z, w: o.w - 2 * t, h: 0.02, d: o.d - 2 * t, color: o.floorColor, collider: false, castShadow: false });
  // Desk and monitor.
  const dk = o.desk;
  const deskX = o.x + dk.offsetX, deskZ = z1 - t - dk.d / 2;
  addStaticBox(root, physics, { x: deskX, y: dk.h - 0.03, z: deskZ, w: dk.w, h: 0.06, d: dk.d, color: o.deskColor });
  for (const sx of [-1, 1]) {
    addStaticBox(root, physics, { x: deskX + sx * (dk.w / 2 - 0.05), y: (dk.h - 0.06) / 2, z: deskZ, w: 0.06, h: dk.h - 0.06, d: dk.d - 0.1, color: o.deskColor, collider: false });
  }
  const sc = o.screen;
  const mz = deskZ + 0.1;
  addStaticBox(root, physics, { x: deskX, y: dk.h + 0.12, z: mz + 0.05, w: 0.08, h: 0.24, d: 0.08, color: o.pcColor, collider: false });
  addStaticBox(root, physics, { x: deskX, y: dk.h + 0.22 + sc.h / 2, z: mz + 0.04, w: sc.w + 0.08, h: sc.h + 0.08, d: 0.05, color: o.pcColor, collider: false });
  addStaticBox(root, physics, { x: deskX - 0.1, y: dk.h + 0.015, z: deskZ - 0.2, w: 0.5, h: 0.03, d: 0.16, color: 0x3a3f45, collider: false });
  // Chair.
  addStaticBox(root, physics, { x: deskX, y: 0.45, z: deskZ - 0.75, w: 0.5, h: 0.08, d: 0.5, color: 0x2f3a46, collider: false });
  addStaticBox(root, physics, { x: deskX, y: 0.22, z: deskZ - 0.75, w: 0.08, h: 0.44, d: 0.08, color: 0x2f3a46, collider: false });
  // Lamp.
  const light = new THREE.PointLight(o.light.color, o.light.intensity, o.light.distance);
  light.position.set(o.x, H - 0.3, o.z);
  root.add(light);
  // Sign above the door.
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.5), signMaterial(fr.officeSign, 0x2a3d55));
  sign.position.set(o.x + o.door.offsetX, H - 0.05 + 0.0, z0 - 0.01);
  sign.position.y = o.door.height + (H - o.door.height) / 2;
  sign.rotation.y = Math.PI;
  root.add(sign);
}

/** Where the office monitor's screen is: center and the direction it faces. */
export function officeScreenPose(): { x: number; y: number; z: number } {
  const o = WORLD.office;
  const deskZ = o.z + o.d / 2 - o.wallThickness - o.desk.d / 2;
  return { x: o.x + o.desk.offsetX, y: o.desk.h + 0.22 + o.screen.h / 2, z: deskZ + 0.1 - 0.01 };
}

function buildFence(root: THREE.Object3D, physics: PhysicsWorld): void {
  const H = WORLD.ground.halfSize;
  const h = 2.2, t = 0.2, c = 0x7a8088;
  addStaticBox(root, physics, { x: 0, y: h / 2, z: -H, w: 2 * H, h, d: t, color: c });
  // South fence with the truck gate: an invisible barrier keeps the player in, the truck (visual only) passes.
  const g = WORLD.gate;
  const seg = H - g.width / 2;
  addStaticBox(root, physics, { x: -H + seg / 2, y: h / 2, z: H, w: seg, h, d: t, color: c });
  addStaticBox(root, physics, { x: H - seg / 2, y: h / 2, z: H, w: seg, h, d: t, color: c });
  addStaticBox(root, physics, { x: 0, y: h / 2, z: H, w: g.width, h, d: t, color: c, collider: true, castShadow: false }).visible = false;
  addStaticBox(root, physics, { x: 0, y: 1.0, z: H + 0.3, w: g.width, h: 0.12, d: 0.12, color: g.barrierColor, collider: false });
  // Road outside.
  const road = new THREE.Mesh(new THREE.PlaneGeometry(g.width + 2, g.roadLength), flatMaterial(g.roadColor));
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, -0.01, H + g.roadLength / 2);
  road.receiveShadow = true;
  root.add(road);
  const dash = flatMaterial(WORLD.roundabout.lineColor);
  for (let z = H + 2; z < H + g.roadLength; z += 4) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.01, 2), dash);
    m.position.set(0, 0.0, z + 1);
    root.add(m);
  }
  addStaticBox(root, physics, { x: -H, y: h / 2, z: 0, w: t, h, d: 2 * H, color: c });
  addStaticBox(root, physics, { x: H, y: h / 2, z: 0, w: t, h, d: 2 * H, color: c });
}
