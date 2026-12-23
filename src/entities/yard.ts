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
import { BARRIER_GROUPS } from '../physics/groups';
import { buildProps } from './props';
import { buildVehicle } from './vehicleModels';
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
  buildRoads(root, physics);
  buildSouthArea(root, physics);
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

/** Asphalt strip from (x0, z0) to (x1, z1), `w` wide, at height y, with UVs in meters. */
function strip(root: THREE.Object3D, mat: THREE.Material, x0: number, z0: number, x1: number, z1: number, w: number, y: number, vScale = 1): THREE.Mesh {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const geo = scaleUV(new THREE.PlaneGeometry(w, len), w, len / vScale);
  const m = new THREE.Mesh(geo, mat);
  m.rotation.order = 'YXZ';
  m.rotation.set(-Math.PI / 2, Math.atan2(x1 - x0, z1 - z0), 0);
  m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  m.receiveShadow = true;
  root.add(m);
  return m;
}

/**
 * Quarter-ring of road around center (cx, cz), radius r, from angle a0 (radians, measured as world
 * (cos a, −sin a)) over π/2, `w` wide.
 */
function bend(root: THREE.Object3D, mat: THREE.Material, cx: number, cz: number, r: number, a0: number, w: number, y: number): void {
  const m = new THREE.Mesh(planarUV(new THREE.RingGeometry(r - w / 2, r + w / 2, 24, 1, a0, Math.PI / 2)), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(cx, y, cz);
  m.receiveShadow = true;
  root.add(m);
}

/** A sign panel on two posts, facing `faceZ` (−1 = towards −Z). */
function signPost(root: THREE.Object3D, physics: PhysicsWorld, x: number, z: number, text: string, bg: number, w = 2.2, h = 0.7, bottom = 1.6, faceZ = 1): void {
  const pole = surface('paint', { color: 0x5b6067, metalness: 0.4 });
  for (const dx of [-w / 2 + 0.15, w / 2 - 0.15]) deco(root, x + dx, (bottom + h) / 2, z, 0.08, bottom + h, 0.08, pole);
  solid(physics, x, (bottom + h) / 2, z, w, bottom + h, 0.1);
  deco(root, x, bottom + h / 2, z, w + 0.08, h + 0.08, 0.04, surface('paint', { color: 0x3d4147 }));
  for (const f of [faceZ, -faceZ]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), signMaterial(text, bg));
    panel.position.set(x, bottom + h / 2, z + f * 0.025);
    panel.rotation.y = f > 0 ? 0 : Math.PI;
    root.add(panel);
  }
}

/**
 * Roads: the one-way site loop (east gate → west along the site road → west gate), the public road outside and
 * the turns between them, the weighbridge, markings and signs.
 */
function buildRoads(root: THREE.Object3D, physics: PhysicsWorld): void {
  const r = WORLD.road, g = WORLD.gates, H = WORLD.ground.halfSize, t = WORLD.traffic;
  const asphalt = surface('asphalt');
  const w = r.width, R = r.cornerR, y = 0.005;
  // Site loop.
  strip(root, asphalt, g.entryX, H + 0.5, g.entryX, r.z + R, w, y);
  bend(root, asphalt, g.entryX - R, r.z + R, R, 0, w, y);
  strip(root, asphalt, g.entryX - R, r.z, g.exitX + R, r.z, w, y);
  bend(root, asphalt, g.exitX + R, r.z + R, R, Math.PI / 2, w, y);
  strip(root, asphalt, g.exitX, r.z + R, g.exitX, H + 0.5, w, y);
  // Public road and the turns from/to the gates.
  const o = r.outside;
  strip(root, asphalt, -o.length / 2, o.z, o.length / 2, o.z, o.width, -0.01);
  const T = t.turnR;
  for (const [gx, a0, cx] of [[g.entryX, Math.PI, g.entryX + T], [g.exitX, -Math.PI / 2, g.exitX - T]] as const) {
    strip(root, asphalt, gx, H - 0.5, gx, H + 1, w, -0.005);
    bend(root, asphalt, cx, H, T, a0, w, -0.008);
  }
  // Grass shoulders between the fence and the public road are the scenery's; curbs along the public road.
  const curb = surface('concrete', { color: 0xeeeae2 });
  for (const zz of [o.z - o.width / 2 - 0.1, o.z + o.width / 2 + 0.1]) deco(root, 0, 0.04, zz, o.length, 0.1, 0.2, curb, false);

  // Markings: edge lines on the site road, centre dashes and edge lines outside, arrows.
  const line = decalMaterial('line');
  const lw = 0.14, e = w / 2 - 0.3;
  for (const s of [-1, 1]) {
    strip(root, line, g.entryX - R, r.z + s * e, g.exitX + R, r.z + s * e, lw, 0.012, 2);
    strip(root, line, g.entryX + s * e, H - 0.3, g.entryX + s * e, r.z + R, lw, 0.012, 2);
    strip(root, line, g.exitX + s * e, H - 0.3, g.exitX + s * e, r.z + R, lw, 0.012, 2);
    strip(root, line, -o.length / 2, o.z + s * (o.width / 2 - 0.3), o.length / 2, o.z + s * (o.width / 2 - 0.3), lw, -0.004, 2);
  }
  for (let x = -o.length / 2; x < o.length / 2; x += 4) strip(root, line, x, o.z, x + 2, o.z, 0.14, -0.004, 2);
  // Edge lines follow the bends of the site loop and the turns from/to the public road.
  for (const rr of [R - e, R + e]) {
    bend(root, line, g.entryX - R, r.z + R, rr, 0, lw, 0.012);
    bend(root, line, g.exitX + R, r.z + R, rr, Math.PI / 2, lw, 0.012);
  }
  for (const rr of [T - e, T + e]) {
    bend(root, line, g.entryX + T, H, rr, Math.PI, lw, -0.002);
    bend(root, line, g.exitX - T, H, rr, -Math.PI / 2, lw, -0.002);
  }
  const arrow = decalMaterial('arrow');
  const arrowAt = (x: number, z: number, dx: number, dz: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.8), arrow);
    m.rotation.order = 'YXZ';
    m.rotation.set(-Math.PI / 2, Math.atan2(-dx, -dz), 0);
    m.position.set(x, 0.013, z);
    root.add(m);
  };
  arrowAt(g.entryX, 26, 0, -1);
  for (const x of [8, -9, -15]) arrowAt(x, r.z, -1, 0);
  arrowAt(g.exitX, 26, 0, 1);

  // Weighbridge: a steel deck flush with the road, concrete frame, ramps, and its display.
  const wb = WORLD.weighbridge;
  deco(root, wb.x, 0.012, r.z, wb.length + 0.4, 0.02, wb.width + 0.4, surface('concrete', { color: 0xc9c3b8 }), false);
  deco(root, wb.x, 0.035, r.z, wb.length, 0.05, wb.width, surface('paint', { color: 0x6b7077, metalness: 0.6, roughness: 0.45 }), false);
  for (let k = 1; k < 4; k++) deco(root, wb.x - wb.length / 2 + (k * wb.length) / 4, 0.062, r.z, 0.06, 0.01, wb.width, surface('paint', { color: 0x3d4147 }), false);
  for (const s of [-1, 1]) deco(root, wb.x + s * (wb.length / 2 + 0.1), 0.03, r.z, 0.3, 0.04, wb.width, surface('hazard'), false);
  // Display past the west end of the deck, facing the trucks as they drive off it (towards +X), clear of the office.
  const dispX = wb.x - wb.length / 2 - 1.2, dispZ = r.z + w / 2 + 0.9;
  deco(root, dispX, 1.1, dispZ, 0.12, 2.2, 0.12, surface('paint', { color: 0x5b6067 }));
  deco(root, dispX, 2.3, dispZ, 0.18, 0.55, 1.3, surface('paint', { color: 0x2a2c30 }));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.4), new THREE.MeshBasicMaterial({ map: signMaterial('0 000 kg', 0x111111, '#ff7a3a').map }));
  screen.position.set(dispX + 0.095, 2.3, dispZ);
  screen.rotation.y = Math.PI / 2;
  root.add(screen);
  solid(physics, dispX, 1.1, dispZ, 0.2, 2.2, 0.2);

  // Signs at the gates, facing the public road.
  signPost(root, physics, g.entryX + w / 2 + 1.6, H + 2.2, fr.site.entry, 0x1f7a4a, 2.4, 0.7, 1.8, 1);
  signPost(root, physics, g.exitX - w / 2 - 1.6, H + 2.2, fr.site.exit, 0xb03a2e, 2.4, 0.7, 1.8, 1);
  // Site name over the entry: a gantry.
  const gx = g.entryX, span = w + 1.6, gh = 4.6;
  for (const s of [-1, 1]) deco(root, gx + (s * span) / 2, gh / 2, H + 0.8, 0.22, gh, 0.22, surface('paint', { color: 0x2f6f9a, metalness: 0.4 }));
  deco(root, gx, gh, H + 0.8, span + 0.3, 0.22, 0.22, surface('paint', { color: 0x2f6f9a, metalness: 0.4 }));
  const name = new THREE.Mesh(new THREE.PlaneGeometry(span - 0.4, 0.75), signMaterial(fr.site.name, 0x2f6f9a));
  name.position.set(gx, gh - 0.55, H + 0.92);
  root.add(name);
  const nameBack = name.clone();
  nameBack.position.z = H + 0.68;
  nameBack.rotation.y = Math.PI;
  root.add(nameBack);
}

/** The landfill pit floor. The yard's ground itself (with the pit and the bins' holes) is built by YardGround. */
function buildGround(root: THREE.Object3D, physics: PhysicsWorld): void {
  const p = WORLD.landfill;
  // Pit floor.
  addStaticBox(root, physics, {
    x: p.x, y: -p.depth - 0.25, z: p.z, w: p.w, h: 0.5, d: p.d, color: 0xffffff, castShadow: false, surface: 'dirt',
  });
}

/** `at`: the zone to paint (the second dock's, or the first one). */
export function buildUnloadingZone(root: THREE.Object3D, at: { x: number; z: number; w: number; d: number } = WORLD.unloadingZone): void {
  const u = { ...WORLD.unloadingZone, ...at };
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
  // Yard side: rail stubs on both ends of the opening.
  const ex = p.x + p.w / 2 + r.thickness / 2;
  const stub = (p.d + 0.2 - p.opening) / 2;
  for (const s of [-1, 1]) side(ex, p.z + s * (p.opening / 2 + stub / 2), stub, false);
  // Opening: yellow-black edge painted on the slab, and a wall only the player bumps into.
  const edge = new THREE.Mesh(boxGeo(0.3, 0.01, p.opening), hz);
  edge.position.set(p.x + p.w / 2 + 0.15, 0.006, p.z);
  edge.receiveShadow = true;
  root.add(edge);
  const R = physics.rapier;
  physics.world.createCollider(
    R.ColliderDesc.cuboid(0.05, p.playerBarrier / 2, p.opening / 2).setTranslation(ex, p.playerBarrier / 2, p.z).setCollisionGroups(BARRIER_GROUPS),
  );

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
  // Frames sit slightly inside the opening so their faces never coincide with the wall's cut faces (no z-fighting).
  const frame = (cx: number, cy: number, w0: number, h0: number) => {
    const w = w0 - 0.03, h = h0 - 0.03;
    deco(root, cx, cy + h / 2 + fr0 / 2, fz, w + 2 * fr0, fr0, fd, timber);
    deco(root, cx - w / 2 - fr0 / 2, cy, fz, fr0, h, fd, timber);
    deco(root, cx + w / 2 + fr0 / 2, cy, fz, fr0, h, fd, timber);
  };
  frame((wx0 + wx1) / 2, (wb + wt) / 2, o.window.width, o.window.height);
  deco(root, (wx0 + wx1) / 2, wb - 0.025, fz - 0.06, o.window.width + 0.3, 0.08, t + 0.21, timber);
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
  for (const cz of sh.offsetsZ.map((dz) => o.z + dz)) {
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

/** Wooden plank fence on a block base, with posts, and the two gates. */
function buildFence(root: THREE.Object3D, physics: PhysicsWorld): void {
  const H = WORLD.ground.halfSize;
  const f = SCENERY.fence;
  const planks = surface('planks');
  const base = surface('blocks');
  const post = surface('wood', { color: 0x9c6a42 });
  const g = WORLD.gates;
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
  // South fence: three runs around the entry (east) and exit (west) gates.
  const gw = g.width / 2;
  run((-H + g.exitX - gw) / 2, H, g.exitX - gw + H, true);
  run((g.exitX + gw + g.entryX - gw) / 2, H, g.entryX - gw - (g.exitX + gw), true);
  run((g.entryX + gw + H) / 2, H, H - g.entryX - gw, true);
  for (const gx of [g.entryX, g.exitX]) {
    // Invisible barrier keeps the player in; vehicles (visual only) pass. Block pillars and a raised barrier arm.
    solid(physics, gx, f.height / 2, H, g.width, f.height, f.thickness);
    for (const s of [-1, 1]) {
      deco(root, gx + s * (gw + 0.25), 1.3, H, 0.5, 2.6, 0.5, base);
      solid(physics, gx + s * (gw + 0.25), 1.3, H, 0.5, 2.6, 0.5);
    }
    const px = gx + gw - 0.1;
    deco(root, px, 0.55, H + 0.5, 0.35, 1.1, 0.35, surface('paint', { color: g.barrierColor }));
    const arm = deco(root, 0, 0, 0, g.width - 0.4, 0.12, 0.12, surface('hazard', { color: 0xffd0c8 }));
    arm.geometry.translate(-(g.width - 0.4) / 2, 0, 0);
    arm.position.set(px, 1.05, H + 0.5);
    arm.rotation.z = -1.3;
  }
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
  const o = WORLD.road.outside;
  const road = (x: number, z: number) => (z > H - 0.5 && z < o.z + o.width / 2 + 2.5)
    || [WORLD.gates.entryX, WORLD.gates.exitX].some((gx) => Math.abs(x - gx) < WORLD.gates.width / 2 + 3 && z > H - 2 && z < o.z);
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
    if (road(x, z)) continue;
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
    const geo = scaleUV(new THREE.PlaneGeometry(w, len), 1, len / 4);
    const m = new THREE.Mesh(geo, tracks);
    m.rotation.order = 'YXZ';
    m.rotation.set(-Math.PI / 2, Math.atan2(x1 - x0, z1 - z0), 0);
    m.position.set((x0 + x1) / 2, 0.014, (z0 + z1) / 2);
    root.add(m);
  };
  const u = WORLD.unloadingZone, rd = WORLD.road, g = WORLD.gates, H = WORLD.ground.halfSize;
  strip(u.x, u.z + u.d / 2, u.x, rd.z - 1);
  for (const p of WORLD.dropPads.pads) strip(p.x, p.z + 2.5, p.x, rd.z - 1.5);
  strip(g.entryX - rd.cornerR, rd.z, g.exitX + rd.cornerR, rd.z);
  strip(g.entryX, H, g.entryX, rd.z + rd.cornerR);
  strip(g.exitX, H, g.exitX, rd.z + rd.cornerR);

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
      if (rnd() < 0.45 || (z > 0 && [WORLD.gates.entryX, WORLD.gates.exitX].some((gx) => Math.abs(x - gx) < WORLD.gates.width / 2 + 0.6))) continue;
      weeds.push({ x, z, scale: 0.12 + rnd() * 0.16, leaf: rnd() < 0.5 ? 0x8aa83a : 0x6f9a32 });
    }
  }
  addBushes(root, weeds, 78);
}

/**
 * Between the site road and the south fence: a lawn with trees and a picnic table (the staff's break corner),
 * and the staff car park with two parked vehicles. Office: see buildOffice.
 */
function buildSouthArea(root: THREE.Object3D, physics: PhysicsWorld): void {
  const a = SCENERY.south;
  const H = WORLD.ground.halfSize;
  const l = a.lawn;
  const lawn = new THREE.Mesh(planeGeo(l.x1 - l.x0, l.z1 - l.z0), surface('grass'));
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.set((l.x0 + l.x1) / 2, 0.008, (l.z0 + l.z1) / 2);
  lawn.receiveShadow = true;
  root.add(lawn);
  const curb = surface('concrete', { color: 0xeeeae2 });
  const cw = 0.18;
  deco(root, (l.x0 + l.x1) / 2, 0.06, l.z0, l.x1 - l.x0 + cw, 0.12, cw, curb, false);
  deco(root, l.x0, 0.06, (l.z0 + l.z1) / 2, cw, 0.12, l.z1 - l.z0, curb, false);
  deco(root, l.x1, 0.06, (l.z0 + l.z1) / 2, cw, 0.12, l.z1 - l.z0, curb, false);
  addTrees(root, a.trees, 91);
  for (const t of a.trees) solid(physics, t.x, 1.2, t.z, 0.35, 2.4, 0.35);
  addBushes(root, a.bushes, 92);

  // Picnic table and a bench.
  const wood = surface('wood', { color: 0xc7925e });
  const pt = a.picnic;
  addStaticBox(root, physics, { x: pt.x, y: 0.74, z: pt.z, w: 1.9, h: 0.06, d: 0.8, color: 0xffffff, material: wood });
  for (const s of [-1, 1]) {
    addStaticBox(root, physics, { x: pt.x, y: 0.44, z: pt.z + s * 0.68, w: 1.9, h: 0.05, d: 0.28, color: 0xffffff, material: wood });
    for (const dx of [-0.75, 0.75]) deco(root, pt.x + dx, 0.37, pt.z + s * 0.25, 0.08, 0.74, 0.08, wood);
  }
  const b = a.bench;
  addStaticBox(root, physics, { x: b.x, y: 0.45, z: b.z, w: 1.6, h: 0.05, d: 0.4, color: 0xffffff, material: wood });
  deco(root, b.x, 0.75, b.z + 0.2, 1.6, 0.35, 0.05, wood);
  for (const dx of [-0.65, 0.65]) deco(root, b.x + dx, 0.22, b.z, 0.08, 0.44, 0.36, surface('paint', { color: 0x2a2c30 }));

  // Staff car park: painted bays and two parked vehicles.
  const pk = a.parking;
  const line = decalMaterial('line');
  for (let i = 0; i <= pk.bays; i++) {
    const x = pk.x0 + i * pk.bayW;
    const m = new THREE.Mesh(scaleUV(new THREE.PlaneGeometry(0.12, pk.depth), 1, 1), line);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.012, H - pk.depth / 2 - 0.3);
    root.add(m);
  }
  pk.parked.forEach((p, i) => {
    const v = buildVehicle(p.kind);
    v.root.position.set(pk.x0 + (p.bay + 0.5) * pk.bayW, 0, H - pk.depth / 2 - 0.3);
    v.root.rotation.y = Math.PI;
    root.add(v.root);
    const k = WORLD.traffic.kinds[p.kind];
    solid(physics, v.root.position.x, 1, v.root.position.z, k.width, 2, k.length);
    void i;
  });
}
