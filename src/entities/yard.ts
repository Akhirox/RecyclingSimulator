import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/physicsWorld';
import { addStaticBox } from '../physics/bodyFactory';
import { WORLD } from '../data/world';
import { SCENERY } from '../data/scenery';
import { MATERIALS } from '../data/materials';
import { flatMaterial, signMaterial, contrastText } from '../render/materials';
import { boxGeo, planeGeo, planarUV, scaleUV, surface, decalMaterial } from '../render/textures';
import { addBushes, addTrees, seeded, type TreeSpot } from '../render/vegetation';
import { fr } from '../i18n/fr';
import { buildProps } from './props';
import { mergeStatic } from '../render/mergeStatic';

/** Builds the static yard: ground with the landfill pit, unloading zone, office, fence, and the scenery around. */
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
  buildScenery(root);
  buildGroundDetails(root);
  buildProps(root, physics);
  mergeStatic(root);
}

/** Collider only (the visual is built separately). */
function solid(physics: PhysicsWorld, x: number, y: number, z: number, w: number, h: number, d: number): void {
  const R = physics.rapier;
  physics.world.createCollider(R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z).setFriction(0.8));
}

/** Visual-only textured box. */
function deco(root: THREE.Object3D, x: number, y: number, z: number, w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], shadow = true): THREE.Mesh {
  const m = new THREE.Mesh(boxGeo(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  root.add(m);
  return m;
}

/** Roundabout inside the gate: asphalt ring, edge line, curbed grass island with a tree and bushes. */
function buildRoundabout(root: THREE.Object3D, physics: PhysicsWorld): void {
  const r = WORLD.roundabout;
  const flat = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(r.x, y, r.z);
    m.receiveShadow = true;
    root.add(m);
    return m;
  };
  flat(planarUV(new THREE.CircleGeometry(r.outerR, 64)), surface('asphalt'), 0.004);
  flat(new THREE.RingGeometry(r.outerR - 0.3, r.outerR - 0.18, 96), surface('paint', { color: r.lineColor }), 0.007);
  // Asphalt link to the gate.
  const g = WORLD.gate, H = WORLD.ground.halfSize;
  const link = new THREE.Mesh(planeGeo(g.width, H - r.z), surface('asphalt'));
  link.rotation.x = -Math.PI / 2;
  link.position.set(r.x, 0.003, (r.z + H) / 2);
  link.receiveShadow = true;
  root.add(link);

  // Island: curb + grass, solid (the player can step on it).
  const c = r.curb;
  const curb = new THREE.Mesh(scaleUV(new THREE.CylinderGeometry(r.islandR, r.islandR, c.height, 64, 1, true), 2 * Math.PI * r.islandR, c.height), surface('concrete', { color: 0xf2efe8 }));
  curb.position.set(r.x, c.height / 2, r.z);
  curb.receiveShadow = true;
  root.add(curb);
  const top = new THREE.Mesh(planarUV(new THREE.CircleGeometry(r.islandR, 64)), surface('grass'));
  top.rotation.x = -Math.PI / 2;
  top.position.set(r.x, c.height + 0.002, r.z);
  top.receiveShadow = true;
  root.add(top);
  const rim = new THREE.Mesh(new THREE.RingGeometry(r.islandR - c.width, r.islandR, 64), surface('concrete', { color: 0xf2efe8 }));
  rim.rotation.x = -Math.PI / 2;
  rim.position.set(r.x, c.height + 0.004, r.z);
  root.add(rim);
  const R = physics.rapier;
  physics.world.createCollider(R.ColliderDesc.cylinder(c.height / 2, r.islandR).setTranslation(r.x, c.height / 2, r.z));
  solid(physics, r.x, c.height + 0.8, r.z, 0.35, 1.6, 0.35);

  const island = new THREE.Group();
  island.position.y = c.height;
  root.add(island);
  addTrees(island, [{ x: r.x, z: r.z, scale: 0.95, leaf: 0xc9762e }], 7);
  const rnd = seeded(11);
  const bushes: TreeSpot[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rnd() * 0.3;
    bushes.push({ x: r.x + Math.cos(a) * 2.2, z: r.z + Math.sin(a) * 2.2, scale: 0.35 + rnd() * 0.2 });
  }
  addBushes(island, bushes, 12);
}

/** Ground = 4 concrete slabs around the landfill hole, plus the pit floor. */
function buildGround(root: THREE.Object3D, physics: PhysicsWorld): void {
  const H = WORLD.ground.halfSize;
  const T = WORLD.ground.thickness;
  const p = WORLD.landfill;
  const x0 = p.x - p.w / 2, x1 = p.x + p.w / 2;
  const z0 = p.z - p.d / 2, z1 = p.z + p.d / 2;
  const slab = (ax: number, bx: number, az: number, bz: number) => {
    const m = addStaticBox(root, physics, {
      x: (ax + bx) / 2, y: -T / 2, z: (az + bz) / 2,
      w: bx - ax, h: T, d: bz - az, color: 0xd2cbc0, castShadow: false, surface: 'concrete',
    });
    // Align the texture's slab joints on the world grid.
    const uv = m.geometry.attributes.uv as THREE.BufferAttribute;
    for (let i = 8; i < 12; i++) uv.setXY(i, uv.getX(i) + ax, uv.getY(i) - bz);
    uv.needsUpdate = true;
  };
  slab(-H, x0, -H, H);
  slab(x1, H, -H, H);
  slab(x0, x1, -H, z0);
  slab(x0, x1, z1, H);

  // Pit floor.
  addStaticBox(root, physics, {
    x: p.x, y: -p.depth - 0.25, z: p.z, w: p.w, h: 0.5, d: p.d, color: 0xffffff, castShadow: false, surface: 'dirt',
  });
}

function buildUnloadingZone(root: THREE.Object3D): void {
  const u = WORLD.unloadingZone;
  const lw = u.lineWidth;
  const mat = surface('paint', { color: u.color, roughness: 0.7, metalness: 0 });
  const line = (x: number, z: number, w: number, d: number, rot = 0) => {
    const m = new THREE.Mesh(boxGeo(w, 0.01, d), mat);
    m.position.set(x, 0.006, z);
    m.rotation.y = rot;
    m.receiveShadow = true;
    root.add(m);
  };
  line(u.x, u.z - u.d / 2, u.w, lw);
  line(u.x, u.z + u.d / 2, u.w, lw);
  line(u.x - u.w / 2, u.z, lw, u.d);
  line(u.x + u.w / 2, u.z, lw, u.d);
  // Hatched stripes along the front edge.
  const n = 7;
  for (let i = 0; i < n; i++) line(u.x - u.w / 2 + ((i + 0.5) * u.w) / n, u.z + u.d / 2 - 0.7, lw, 1.2, Math.PI / 4);
}

function buildLandfill(root: THREE.Object3D, physics: PhysicsWorld): void {
  const p = WORLD.landfill;
  const r = p.rail;
  // Earth walls inside the pit (the slabs' sides are behind them).
  const dirt = surface('dirt', { color: 0xd8c6b4 });
  const wall = (x: number, z: number, w: number, d: number) => deco(root, x, -p.depth / 2, z, w, p.depth, d, dirt, false);
  wall(p.x, p.z - p.d / 2 + 0.01, p.w, 0.02);
  wall(p.x, p.z + p.d / 2 - 0.01, p.w, 0.02);
  wall(p.x - p.w / 2 + 0.01, p.z, 0.02, p.d);
  wall(p.x + p.w / 2 - 0.01, p.z, 0.02, p.d);

  // Guard rails: posts and two hazard-striped bars, solid as one box per side.
  const hz = surface('hazard');
  const post = surface('paint', { color: 0x5b6067 });
  const side = (cx: number, cz: number, len: number, alongX: boolean) => {
    solid(physics, cx, r.height / 2, cz, alongX ? len : r.thickness, r.height, alongX ? r.thickness : len);
    for (const y of [r.height - 0.08, r.height * 0.5]) deco(root, cx, y, cz, alongX ? len : 0.08, 0.14, alongX ? 0.08 : len, hz);
    const n = Math.max(2, Math.round(len / 2) + 1);
    for (let i = 0; i < n; i++) {
      const t = -len / 2 + (i * len) / (n - 1);
      deco(root, cx + (alongX ? t : 0), r.height / 2, cz + (alongX ? 0 : t), 0.1, r.height, 0.1, post);
    }
  };
  side(p.x, p.z - p.d / 2 - r.thickness / 2, p.w, true);
  side(p.x, p.z + p.d / 2 + r.thickness / 2, p.w, true);
  side(p.x - p.w / 2 - r.thickness / 2, p.z, p.d + 0.2, false);
  side(p.x + p.w / 2 + r.thickness / 2, p.z, p.d + 0.2, false);

  // Sign facing +X (towards the hangar).
  const sw = 2.4, sh = 1.2, bottom = 1.8;
  const sx = p.x + p.w / 2 + 0.6;
  const sz = p.z + p.d / 2 + 0.6;
  addStaticBox(root, physics, { x: sx, y: (bottom + sh) / 2, z: sz, w: 0.1, h: bottom + sh, d: 0.1, color: 0x5b6067, surface: 'paint' });
  deco(root, sx, bottom + sh / 2, sz, 0.06, sh + 0.12, sw + 0.12, surface('paint', { color: 0x3d4147 }));
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(sw, sh),
    signMaterial(fr.binSigns.waste, MATERIALS.waste.color, contrastText(MATERIALS.waste.color)),
  );
  panel.position.set(sx + 0.035, bottom + sh / 2, sz);
  panel.rotation.y = Math.PI / 2;
  root.add(panel);
}

/** Gable triangle (base w, height h) extruded by depth t, centered on x, base at y0, at z. */
function gable(root: THREE.Object3D, x: number, y0: number, z: number, w: number, h: number, t: number, mat: THREE.Material): void {
  const shape = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  geo.translate(0, 0, -t / 2);
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y0, z);
  m.castShadow = true;
  m.receiveShadow = true;
  root.add(m);
}

/**
 * Office cabin: brick walls with a door and a window, tiled gable roof, timber frame, furnished inside (shelves,
 * boxes, desk, computer whose screen is driven by OfficePc).
 */
function buildOffice(root: THREE.Object3D, physics: PhysicsWorld): void {
  const o = WORLD.office;
  const t = o.wallThickness, H = o.height;
  const x0 = o.x - o.w / 2, x1 = o.x + o.w / 2, z0 = o.z - o.d / 2, z1 = o.z + o.d / 2;
  const brick = surface('brick');
  const wood = surface('wood');
  const timber = surface('wood', { color: 0xc98a55 });
  const wall = (x: number, y: number, z: number, w: number, h: number, d: number) =>
    addStaticBox(root, physics, { x, y, z, w, h, d, color: 0xffffff, material: brick });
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
    new THREE.MeshStandardMaterial({ color: 0xbfe0f0, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.2 }),
  );
  glass.position.set((wx0 + wx1) / 2, (wb + wt) / 2, fz);
  root.add(glass);
  solid(physics, (wx0 + wx1) / 2, (wb + wt) / 2, fz, o.window.width, o.window.height, t);

  // Window and door frames, window sill and mullion.
  const fr0 = 0.09, fd = t + 0.06;
  const frame = (cx: number, cy: number, w: number, h: number) => {
    deco(root, cx, cy + h / 2 + fr0 / 2, fz, w + 2 * fr0, fr0, fd, timber);
    deco(root, cx - w / 2 - fr0 / 2, cy, fz, fr0, h, fd, timber);
    deco(root, cx + w / 2 + fr0 / 2, cy, fz, fr0, h, fd, timber);
  };
  frame((wx0 + wx1) / 2, (wb + wt) / 2, o.window.width, o.window.height);
  deco(root, (wx0 + wx1) / 2, wb - 0.04, fz - 0.06, o.window.width + 0.3, 0.08, t + 0.2, timber);
  deco(root, (wx0 + wx1) / 2, (wb + wt) / 2, fz, 0.05, o.window.height, 0.05, timber);
  frame((dx0 + dx1) / 2, o.door.height / 2, o.door.width, o.door.height);
  // Open door leaf against the front wall, outside.
  deco(root, dx0 - 0.04, o.door.height / 2 - 0.02, z0 - 0.04 - o.door.width / 2 + 0.05, 0.05, o.door.height - 0.06, o.door.width - 0.1, surface('planks', { color: 0xd9a070 }));
  // Flower box under the window.
  deco(root, (wx0 + wx1) / 2, wb - 0.3, z0 - 0.25, o.window.width, 0.3, 0.35, surface('planks'));
  addBushes(root, [0, 1, 2, 3].map((i) => ({ x: wx0 + 0.3 + i * ((o.window.width - 0.6) / 3), z: z0 - 0.25, scale: 0.22, leaf: i % 2 ? 0x6f9a32 : 0xd9a43a })).map((s) => ({ ...s })), 31);
  // Lift the flower bushes onto the box.
  root.children[root.children.length - 1].position.y = wb - 0.1;

  // Floor and timber frame (corner posts, tie beams, ridge).
  deco(root, o.x, 0.01, o.z, o.w - 2 * t, 0.02, o.d - 2 * t, surface('planks', { color: 0xd8b48c }), false);
  for (const [px, pz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) {
    deco(root, px + (px < o.x ? 0.08 : -0.08), H / 2, pz + (pz < o.z ? -0.02 : 0.02), 0.18, H, 0.18, timber);
  }
  const rise = o.roof.rise;
  for (const z of [z0 + t + 0.1, z1 - t - 0.1]) deco(root, o.x, H - 0.08, z, o.w - 2 * t, 0.16, 0.14, timber);
  deco(root, o.x, H + rise - 0.25, o.z, 0.14, 0.18, o.d + 0.2, timber);
  deco(root, o.x, H + rise / 2 - 0.1, z0 + t + 0.1, 0.12, rise - 0.2, 0.12, timber);

  // Gables and roof: shingles on top, planks underneath.
  gable(root, o.x, H, z0 + t / 2, o.w, rise, t, brick);
  gable(root, o.x, H, z1 - t / 2, o.w, rise, t, brick);
  const half = o.w / 2 + o.roof.overhang;
  const slope = Math.atan2(rise, o.w / 2);
  const len = half / Math.cos(slope);
  const th = 0.14;
  const shingles = surface('shingles'), under = surface('planks', { color: 0xe0b890 });
  const roofMats = [wood, wood, shingles, under, wood, wood];
  for (const sgn of [-1, 1]) {
    const m = deco(root, 0, 0, 0, len, th, o.d + 2 * o.roof.overhang, roofMats);
    const cx = o.x + (sgn * len * Math.cos(slope)) / 2;
    const cy = H + rise - (len * Math.sin(slope)) / 2 + th / 2;
    m.position.set(cx, cy, o.z);
    m.rotation.z = -sgn * slope;
  }
  deco(root, o.x, H + rise + 0.06, o.z, 0.26, 0.14, o.d + 2 * o.roof.overhang + 0.02, surface('shingles', { color: 0xbb9988 }));
  solid(physics, o.x, H + 0.3, o.z, o.w, 0.6, o.d);

  // Desk and computer.
  const dk = o.desk;
  const deskX = o.x + dk.offsetX, deskZ = z1 - t - dk.d / 2;
  addStaticBox(root, physics, { x: deskX, y: dk.h - 0.03, z: deskZ, w: dk.w, h: 0.06, d: dk.d, color: 0xffffff, material: wood });
  for (const sx of [-1, 1]) {
    addStaticBox(root, physics, { x: deskX + sx * (dk.w / 2 - 0.05), y: (dk.h - 0.06) / 2, z: deskZ, w: 0.06, h: dk.h - 0.06, d: dk.d - 0.1, color: 0xffffff, material: wood, collider: false });
  }
  deco(root, deskX, dk.h * 0.35, deskZ + dk.d / 2 - 0.05, dk.w - 0.1, 0.04, 0.05, wood);
  const sc = o.screen;
  const mz = deskZ + 0.1;
  const beige = surface('paint', { color: 0xd8cfb8, metalness: 0, roughness: 0.55 });
  // Base unit, stand and a deep monitor shell behind the screen.
  deco(root, deskX, dk.h + 0.06, mz + 0.08, sc.w + 0.1, 0.12, 0.45, beige);
  deco(root, deskX, dk.h + 0.17, mz + 0.08, 0.2, 0.1, 0.2, beige);
  deco(root, deskX, dk.h + 0.22 + sc.h / 2, mz + 0.06, sc.w + 0.12, sc.h + 0.12, 0.06, beige);
  deco(root, deskX, dk.h + 0.22 + sc.h / 2, mz + 0.24, sc.w * 0.8, sc.h * 0.8, 0.3, beige);
  deco(root, deskX - 0.1, dk.h + 0.015, deskZ - 0.22, 0.5, 0.03, 0.16, flatMaterial(0x3a3f45));
  deco(root, deskX + 0.35, dk.h + 0.012, deskZ - 0.22, 0.08, 0.025, 0.12, flatMaterial(0x3a3f45));
  // Papers, mug.
  deco(root, deskX - 0.65, dk.h + 0.005, deskZ - 0.1, 0.25, 0.01, 0.32, flatMaterial(0xf4f1e8), false);
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.1, 12), flatMaterial(0xc0392b));
  mug.position.set(deskX + 0.7, dk.h + 0.05, deskZ - 0.05);
  root.add(mug);
  // Chair.
  const chair = flatMaterial(0x2f3a46);
  deco(root, deskX, 0.45, deskZ - 0.75, 0.5, 0.08, 0.5, chair);
  deco(root, deskX, 0.22, deskZ - 0.75, 0.08, 0.44, 0.08, chair);
  deco(root, deskX, 0.75, deskZ - 0.98, 0.46, 0.5, 0.06, chair);

  // Shelves along the left wall, with boxes and tools.
  const sh = o.shelf;
  const sx = x0 + t + sh.d / 2;
  for (const cz of sh.centersZ) {
    addStaticBox(root, physics, { x: sx, y: sh.h / 2, z: cz, w: sh.d, h: sh.h, d: sh.w, color: 0xffffff, material: wood, collider: true }).visible = false;
    for (const dz of [-sh.w / 2 + 0.04, sh.w / 2 - 0.04]) for (const dx of [-sh.d / 2 + 0.04, sh.d / 2 - 0.04]) deco(root, sx + dx, sh.h / 2, cz + dz, 0.07, sh.h, 0.07, timber);
    const rnd = seeded(Math.round(cz * 100));
    for (const y of sh.levels) {
      deco(root, sx, y, cz, sh.d, 0.04, sh.w, wood);
      let z = cz - sh.w / 2 + 0.08;
      while (z < cz + sh.w / 2 - 0.3) {
        const bw = 0.22 + rnd() * 0.25, bh = 0.15 + rnd() * 0.18;
        if (rnd() < 0.75) deco(root, sx + (rnd() - 0.5) * 0.06, y + 0.02 + bh / 2, z + bw / 2, sh.d * (0.6 + rnd() * 0.3), bh, bw, surface('cardboard'));
        z += bw + 0.05 + rnd() * 0.15;
      }
    }
  }
  // Workbench by the right wall with a vice-like block and a toolboard.
  const wbx = x1 - t - 0.3;
  addStaticBox(root, physics, { x: wbx, y: 0.85, z: z0 + 1.2, w: 0.6, h: 0.08, d: 1.4, color: 0xffffff, material: wood });
  for (const dz of [-0.62, 0.62]) deco(root, wbx, 0.42, z0 + 1.2 + dz, 0.55, 0.84, 0.07, timber);
  deco(root, x1 - t - 0.02, 1.45, z0 + 1.2, 0.03, 0.8, 1.3, surface('planks', { color: 0xe7c49a }));
  deco(root, wbx, 0.95, z0 + 0.8, 0.2, 0.12, 0.15, flatMaterial(0x4a6a8a));
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.3, 16), surface('paint', { color: 0x9aa3ab }));
  bucket.position.set(wbx, 0.15, z0 + 0.5);
  bucket.castShadow = true;
  root.add(bucket);

  // Lamp: a bulb under the ridge, and its light.
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffe2a8, emissiveIntensity: 3 }));
  bulb.position.set(o.x, H + 0.1, o.z);
  root.add(bulb);
  const light = new THREE.PointLight(o.light.color, o.light.intensity, o.light.distance);
  light.position.set(o.x, H, o.z);
  root.add(light);
  // Sign above the door.
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.4), signMaterial(fr.officeSign, 0x2a3d55));
  sign.position.set(o.x + o.door.offsetX, o.door.height + (H - o.door.height) / 2 + 0.05, z0 - 0.012);
  sign.rotation.y = Math.PI;
  root.add(sign);
  // Paved step in front of the door.
  deco(root, o.x + o.door.offsetX, 0.03, z0 - 0.6, 1.8, 0.06, 1.0, surface('blocks', { color: 0xd8cfc0 }), false);
}

/** Where the office monitor's screen is: center and the direction it faces. */
export function officeScreenPose(): { x: number; y: number; z: number } {
  const o = WORLD.office;
  const deskZ = o.z + o.d / 2 - o.wallThickness - o.desk.d / 2;
  return { x: o.x + o.desk.offsetX, y: o.desk.h + 0.22 + o.screen.h / 2, z: deskZ + 0.1 - 0.01 };
}

/** Wooden plank fence on a block base, with posts, and the gate. */
function buildFence(root: THREE.Object3D, physics: PhysicsWorld): void {
  const H = WORLD.ground.halfSize;
  const f = SCENERY.fence;
  const planks = surface('planks');
  const base = surface('blocks');
  const post = surface('wood', { color: 0x9c6a42 });
  const g = WORLD.gate;
  /** One straight run from a to b (along X if alongX), outward normal sign for posts. */
  const run = (cx: number, cz: number, len: number, alongX: boolean) => {
    const w = alongX ? len : f.thickness, d = alongX ? f.thickness : len;
    solid(physics, cx, f.height / 2, cz, w, f.height, d);
    deco(root, cx, f.base / 2, cz, alongX ? len : f.thickness + 0.08, f.base, alongX ? f.thickness + 0.08 : len, base);
    deco(root, cx, f.base + (f.height - f.base) / 2, cz, w, f.height - f.base, d, planks);
    // Posts and top rail on both faces.
    const n = Math.max(1, Math.round(len / f.postStep));
    for (let i = 0; i <= n; i++) {
      const t = -len / 2 + (i * len) / n;
      for (const s of [-1, 1]) {
        const off = s * (f.thickness / 2 + 0.06);
        deco(root, cx + (alongX ? t : off), f.height / 2 + 0.1, cz + (alongX ? off : t), 0.12, f.height + 0.2, 0.12, post);
      }
    }
    for (const s of [-1, 1]) {
      const off = s * (f.thickness / 2 + 0.04);
      deco(root, cx + (alongX ? 0 : off), f.height - 0.08, cz + (alongX ? off : 0), alongX ? len : 0.06, 0.1, alongX ? 0.06 : len, post);
    }
  };
  run(0, -H, 2 * H, true);
  run(-H, 0, 2 * H, false);
  run(H, 0, 2 * H, false);
  const seg = H - g.width / 2;
  run(-H + seg / 2, H, seg, true);
  run(H - seg / 2, H, seg, true);
  // Gate: an invisible barrier keeps the player in, vehicles (visual only) pass.
  solid(physics, 0, f.height / 2, H, g.width, f.height, f.thickness);
  for (const s of [-1, 1]) deco(root, s * (g.width / 2 + 0.25), 1.3, H, 0.5, 2.6, 0.5, base);
  deco(root, 0, 1.0, H + 0.3, g.width, 0.12, 0.12, surface('hazard', { color: 0xffd0c8 }));
  deco(root, g.width / 2 - 0.1, 0.55, H + 0.3, 0.3, 0.9, 0.3, surface('paint', { color: 0xd94a3a }));

  // Road outside, with its centre dashes.
  const road = new THREE.Mesh(planeGeo(g.width + 2, g.roadLength), surface('asphalt'));
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, -0.01, H + g.roadLength / 2);
  road.receiveShadow = true;
  root.add(road);
  const dash = surface('paint', { color: WORLD.roundabout.lineColor });
  for (let z = H + 2; z < H + g.roadLength; z += 4) deco(root, 0, -0.004, z + 1, 0.15, 0.01, 2, dash, false);
  // Curbs along the road.
  for (const s of [-1, 1]) deco(root, s * (g.width / 2 + 1.1), 0.05, H + g.roadLength / 2, 0.2, 0.12, g.roadLength, surface('concrete', { color: 0xeeeae2 }), false);
}

/** Grass all around, hedges along the fence, trees and distant hills. */
function buildScenery(root: THREE.Object3D): void {
  const s = SCENERY;
  const H = WORLD.ground.halfSize;
  // Grass around the yard only (the yard has its own slabs, and the landfill pit must stay open).
  const G = s.grassSize / 2;
  for (const [x0, z0, x1, z1] of [[-G, -G, G, -H], [-G, H, G, G], [-G, -H, -H, H], [H, -H, G, H]]) {
    const grass = new THREE.Mesh(planeGeo(x1 - x0, z1 - z0), surface('grass'));
    grass.rotation.x = -Math.PI / 2;
    grass.position.set((x0 + x1) / 2, -0.02, (z0 + z1) / 2);
    grass.receiveShadow = true;
    root.add(grass);
  }

  const rnd = seeded(s.seed);
  const road = (x: number, z: number) => Math.abs(x) < WORLD.gate.width / 2 + 3 && z > H - 2;
  // Hedges hugging the outside of the fence.
  const bushes: TreeSpot[] = [];
  for (let t = -H; t <= H; t += s.hedgeStep) {
    for (const [x, z] of [[t, -H - 1], [-H - 1, t], [H + 1, t], [t, H + 1]]) {
      const jx = x + (rnd() - 0.5) * 0.6, jz = z + (rnd() - 0.5) * 0.6;
      if (road(jx, jz)) continue;
      bushes.push({ x: jx, z: jz, scale: 0.7 + rnd() * 0.5 });
    }
  }
  addBushes(root, bushes, s.seed + 1);
  // Trees: a dense first row, then scattered.
  const trees: TreeSpot[] = [];
  let tries = 0;
  while (trees.length < s.trees && tries++ < 5000) {
    const near = trees.length < s.trees * 0.45;
    const ring = near ? H + 3 + rnd() * 8 : H + 10 + rnd() * s.treeFar;
    const a = rnd() * Math.PI * 2;
    // Square-ish ring: push points out to the square of half-size `ring`.
    const cx = Math.cos(a), cz = Math.sin(a);
    const k = ring / Math.max(Math.abs(cx), Math.abs(cz));
    const x = cx * k + (rnd() - 0.5) * 4, z = cz * k + (rnd() - 0.5) * 4;
    if (road(x, z) || (Math.abs(x) < 12 && z > H)) continue;
    if (trees.some((o) => Math.hypot(o.x - x, o.z - z) < 4)) continue;
    const autumn = rnd() < s.autumnShare;
    trees.push({ x, z, scale: 1 + rnd() * 0.9, leaf: autumn ? (rnd() < 0.5 ? 0xc9762e : 0xd98a36) : undefined });
  }
  addTrees(root, trees, s.seed + 2);

  // Distant low hills, faded by the fog.
  for (const h of s.hills) {
    const m = new THREE.Mesh(planarUV(new THREE.SphereGeometry(1, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2)), surface('grass', { color: 0xd8e6b0 }));
    m.scale.set(h.r, h.h, h.r * 0.7);
    m.position.set(h.x, -0.5, h.z);
    root.add(m);
  }
}

/** Tire tracks along the vehicle paths, stains, and weeds at the foot of the fence. */
function buildGroundDetails(root: THREE.Object3D): void {
  const tracks = decalMaterial('tracks');
  const strip = (x0: number, z0: number, x1: number, z1: number, w = 2.2) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const geo = new THREE.PlaneGeometry(w, len);
    scaleUV(geo, 1, len / 4);
    const m = new THREE.Mesh(geo, tracks);
    m.rotation.order = 'YXZ';
    m.rotation.set(-Math.PI / 2, Math.atan2(x1 - x0, z1 - z0), 0);
    m.position.set((x0 + x1) / 2, 0.012, (z0 + z1) / 2);
    m.receiveShadow = true;
    root.add(m);
  };
  const u = WORLD.unloadingZone, tr = WORLD.traffic, r = WORLD.roundabout, H = WORLD.ground.halfSize;
  strip(0, u.z + u.d / 2, 0, tr.zoneReverseZ + 2);
  strip(tr.inLaneX, H, tr.inLaneX, r.z + r.outerR - 0.5);
  strip(tr.outLaneX, H, tr.outLaneX, r.z + r.outerR - 0.5);
  strip(-r.outerR, WORLD.dropPads.swingZ, -20, WORLD.dropPads.swingZ);
  const ring = new THREE.Mesh(new THREE.RingGeometry(r.laneR - 1.1, r.laneR + 1.1, 96, 1), tracks);
  // Ring UVs: u across the lane, v around it.
  const uv = ring.geometry.attributes.uv as THREE.BufferAttribute;
  const pos = ring.geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    uv.setXY(i, (Math.hypot(x, y) - (r.laneR - 1.1)) / 2.2, (Math.atan2(y, x) * r.laneR) / 4);
  }
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(r.x, 0.012, r.z);
  root.add(ring);

  const rnd = seeded(77);
  const stain = decalMaterial('stain');
  for (let i = 0; i < 14; i++) {
    const size = 1.2 + rnd() * 2.2;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), stain);
    m.rotation.set(-Math.PI / 2, 0, rnd() * Math.PI * 2);
    m.position.set((rnd() - 0.5) * 2 * (H - 2), 0.011, (rnd() - 0.5) * 2 * (H - 2));
    root.add(m);
  }
  // Weeds along the inside of the fence.
  const weeds: TreeSpot[] = [];
  for (let t = -H + 0.5; t < H; t += 0.9 + rnd() * 1.8) {
    for (const [x, z] of [[t, -H + 0.25], [-H + 0.25, t], [H - 0.25, t], [t, H - 0.25]]) {
      if (rnd() < 0.45 || (Math.abs(x) < WORLD.gate.width / 2 + 0.6 && z > 0)) continue;
      weeds.push({ x, z, scale: 0.12 + rnd() * 0.16, leaf: rnd() < 0.5 ? 0x8aa83a : 0x6f9a32 });
    }
  }
  addBushes(root, weeds, 78);
}
