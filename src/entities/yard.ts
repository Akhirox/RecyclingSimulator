import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/physicsWorld';
import { addStaticBox } from '../physics/bodyFactory';
import { WORLD } from '../data/world';
import { SCENERY } from '../data/scenery';
import { FACTORY_SITE } from '../data/factory';
import { MATERIALS } from '../data/materials';
import { flatMaterial, signMaterial, contrastText } from '../render/materials';
import { boxGeo, planeGeo, scaleUV, surface } from '../render/textures';
import { addBushes, addSprigs, addFlowers, addTrees, addTufts, type PlantSpot } from '../render/vegetation';
import { roadMaterial } from '../render/groundMaterial';
import { pick, seeded } from '../render/noise';
import type { AtmosphereSample } from '../render/atmosphere';
import { ATMOSPHERE } from '../data/look';
import { fr } from '../i18n/fr';
import { BARRIER_GROUPS } from '../physics/groups';
import { buildProps } from './props';
import { buildVehicle } from './vehicleModels';
import { mergeStatic } from '../render/mergeStatic';
import { buildTerrain, buildTrees } from './sceneryTerrain';
import { buildLandmarks } from './sceneryLandmarks';
import { SceneryLife } from './sceneryLife';
import { YardLights } from './yardLights';
import { dressYard } from './yardDressing';
import { Pigeons } from './pigeons';
import { SceneryTraffic } from './sceneryTraffic';

/** The static decor, with what moves in it. */
export interface Yard {
  /** What the AO pass must not draw: far away, transparent, or leafy (its material ignores the cut-outs). */
  aoHidden: THREE.Object3D[];
  /** Plants the AO pass draws without their leaf cards. */
  aoPartial: THREE.Mesh[];
  /** Stands on the land that is for sale (entities/refinery.ts hides it). */
  containers: THREE.Object3D;
  /** Each frame: lamps, wind, smoke, birds, wind turbines. */
  update(frameDt: number, atmosphere: AtmosphereSample, eye: { x: number; z: number }, farLaneBusy: boolean): void;
}

/** Builds the static yard: landfill pit, office, fence, roads, staff area, and the scenery around. */
export function buildYard(scene: THREE.Scene, physics: PhysicsWorld): Yard {
  const root = new THREE.Group();
  root.name = 'yard';
  scene.add(root);

  buildPitFloor(root, physics);
  buildLandfill(root, physics);
  buildOffice(root, physics);
  buildFence(root, physics);
  buildRoads(root, physics);
  buildSouthArea(root, physics);
  buildProps(root, physics);
  mergeStatic(root);

  const lights = new YardLights();
  const dressing = dressYard(root, physics, lights);
  lights.build(root);

  const plants = new THREE.Group(), far = new THREE.Group();
  root.add(plants, far);
  const landHedge = new THREE.Group();
  buildPlants(plants, dressing.bushes, dressing.flowers, landHedge);
  addSprigs(plants, dressing.sprigs, SCENERY.seed + 5);
  buildTrees(plants, far);
  buildTerrain(far);
  const marks = buildLandmarks(far);
  marks.containers.add(landHedge);
  const life = new SceneryLife(root, marks.rotors, marks.chimneys);
  const traffic = new SceneryTraffic(root), pigeons = new Pigeons(root);
  far.traverse((o) => { if (!marks.rotors.includes(o)) { o.updateMatrix(); o.matrixAutoUpdate = false; } });

  const aoPartial: THREE.Mesh[] = [], aoHidden: THREE.Object3D[] = [far, ...lights.objects, ...life.objects, ...traffic.objects, ...pigeons.objects];
  for (const o of plants.children as THREE.Mesh[]) (o.geometry.userData.aoCount ? aoPartial : aoHidden).push(o);

  const lamp = root.getObjectByName('office-lamp') as THREE.PointLight;
  return {
    containers: marks.containers,
    aoHidden,
    aoPartial,
    update(dt, a, eye, farLaneBusy) {
      life.update(dt, a);
      traffic.update(dt, farLaneBusy);
      pigeons.update(dt, eye, a.rain > 0.3 || a.lamps > 0.8);
      lights.update(a);
      marks.windows.emissiveIntensity = a.lamps * ATMOSPHERE.lamp.windowEmissive;
      lamp.intensity = WORLD.office.light.intensity * (1 + a.lamps * 0.6);
    },
  };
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

/** Flat strip from (x0, z0) to (x1, z1), `w` wide, at height y, with UVs in meters. */
function strip(root: THREE.Object3D, mat: THREE.Material, x0: number, z0: number, x1: number, z1: number, w: number, y: number, layer = 0): void {
  const m = new THREE.Mesh(scaleUV(new THREE.PlaneGeometry(w, Math.hypot(x1 - x0, z1 - z0)), w, 1), mat);
  m.rotation.order = 'YXZ';
  m.rotation.set(-Math.PI / 2, Math.atan2(x1 - x0, z1 - z0), 0);
  m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  m.receiveShadow = true;
  m.renderOrder = layer;
  root.add(m);
}

/**
 * Quarter-ring around center (cx, cz), radius r, from angle a0 (radians, measured as world (cos a, −sin a)) over
 * π/2, `w` wide.
 */
function bend(root: THREE.Object3D, mat: THREE.Material, cx: number, cz: number, r: number, a0: number, w: number, y: number): void {
  const m = new THREE.Mesh(new THREE.RingGeometry(r - w / 2, r + w / 2, 24, 1, a0, Math.PI / 2), mat);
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
 * Roads outside the yard: the public road and the turns from and to the gates (the site loop itself is painted on
 * the yard's ground), the weighbridge and the signs.
 */
function buildRoads(root: THREE.Object3D, physics: PhysicsWorld): void {
  const r = WORLD.road, g = WORLD.gates, H = WORLD.ground.halfSize, t = WORLD.traffic;
  const asphalt = roadMaterial();
  const w = r.width, o = r.outside, half = SCENERY.roadLength / 2, y = -0.01;
  strip(root, asphalt, -half, o.z, half, o.z, o.width, y);
  const T = t.turnR;
  for (const [gx, a0, cx] of [[g.entryX, Math.PI, g.entryX + T], [g.exitX, -Math.PI / 2, g.exitX - T]] as const) {
    strip(root, asphalt, gx, H, gx, H + 1, w, y);
    bend(root, asphalt, cx, H, T, a0, w, y);
  }
  // Curbs along the public road, open in front of the gates.
  const curb = surface('concrete', { color: 0xeeeae2 });
  const north = o.z - o.width / 2 - 0.1, open = [g.exitX - T - 0.4, g.exitX + w / 2 + 0.1, g.entryX - w / 2 - 0.1, g.entryX + T + 0.4];
  deco(root, 0, 0.0, o.z + o.width / 2 + 0.1, 2 * half, 0.14, 0.2, curb, false);
  for (const [x0, x1] of [[-half, open[0]], [open[1], open[2]], [open[3], half]]) deco(root, (x0 + x1) / 2, 0, north, x1 - x0, 0.14, 0.2, curb, false);

  // Markings of the public road: painted strips a little above the asphalt, pulled towards the camera.
  const line = new THREE.MeshStandardMaterial({ color: SCENERY.ground.white, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -40 });
  for (const s of [-1, 1]) strip(root, line, -half, o.z + s * (o.width / 2 - 0.35), half, o.z + s * (o.width / 2 - 0.35), 0.14, 0.005);
  for (let x = -half; x < half; x += 6) strip(root, line, x, o.z, x + 3, o.z, 0.14, 0.005);

  // Weighbridge on the entrance drive: a steel deck flush with the road, concrete frame, ramps (its screens and the
  // barrier: entities/weighbridge.ts and entrance.ts).
  const wb = WORLD.weighbridge;
  deco(root, wb.x, 0.012, wb.z, wb.width + 0.4, 0.02, wb.length + 0.4, surface('concrete', { color: 0xc9c3b8 }), false);
  deco(root, wb.x, 0.035, wb.z, wb.width, 0.05, wb.length, surface('paint', { color: 0x6b7077, metalness: 0.6, roughness: 0.45 }), false);
  for (let k = 1; k < 4; k++) deco(root, wb.x, 0.062, wb.z - wb.length / 2 + (k * wb.length) / 4, wb.width, 0.01, 0.06, surface('paint', { color: 0x3d4147 }), false);
  for (const s of [-1, 1]) deco(root, wb.x, 0.03, wb.z + s * (wb.length / 2 + 0.1), wb.width, 0.04, 0.3, surface('hazard'), false);

  // Signs at the gates, facing the public road.
  signPost(root, physics, g.entryX + w / 2 + 2.6, H + 1.3, fr.site.entry, 0x1f7a4a, 2.4, 0.7, 1.8, 1);
  signPost(root, physics, g.exitX - w / 2 - 2.6, H + 1.3, fr.site.exit, 0xb03a2e, 2.4, 0.7, 1.8, 1);
}

/** The landfill pit floor. The yard's ground itself (with the pit and the bins' holes) is built by YardGround. */
function buildPitFloor(root: THREE.Object3D, physics: PhysicsWorld): void {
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
  // Opening: a wall only the player bumps into (the warning strip is painted on the ground).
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
  deco(root, (wx0 + wx1) / 2, wb - 0.3, z0 - 0.25, o.window.width, 0.3, 0.35, surface('boards'));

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
  light.name = 'office-lamp';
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

/** One straight run of wooden fence, centered there. `open`: ends (−1, 1) that go into a gate pillar, without a post of their own. */
export function fenceRun(root: THREE.Object3D, block: (x: number, y: number, z: number, w: number, h: number, d: number) => void, cx: number, cz: number, len: number, alongX: boolean, open: readonly number[] = []): void {
  const f = SCENERY.fence;
  const planks = surface('boards', { color: f.tint });
  const base = surface('blocks');
  const post = surface('paint', { color: f.postColor, metalness: 0.35 });
  const cap = surface('boards', { color: 0xd8c8b4 });
  {
    const w = alongX ? len : f.thickness, d = alongX ? f.thickness : len;
    block(cx, f.height / 2, cz, w, f.height, d);
    deco(root, cx, f.base / 2, cz, alongX ? len : f.thickness + 0.08, f.base, alongX ? f.thickness + 0.08 : len, base);
    deco(root, cx, f.base + (f.height - f.base) / 2, cz, w, f.height - f.base, d, planks);
    // Posts and top rail on both faces.
    const n = Math.max(1, Math.round(len / f.postStep));
    for (let i = 0; i <= n; i++) {
      if ((i === 0 && open.includes(-1)) || (i === n && open.includes(1))) continue;
      const t = -len / 2 + (i * len) / n;
      for (const s of [-1, 1]) {
        const off = s * (f.thickness / 2 + 0.06);
        deco(root, cx + (alongX ? t : off), f.height / 2 + 0.1, cz + (alongX ? off : t), 0.1, f.height + 0.2, 0.1, post);
      }
    }
    for (const s of [-1, 1]) {
      const off = s * (f.thickness / 2 + 0.04);
      deco(root, cx + (alongX ? 0 : off), f.height - 0.08, cz + (alongX ? off : 0), alongX ? len : 0.06, 0.1, alongX ? 0.06 : len, cap);
    }
    deco(root, cx, f.height + 0.03, cz, alongX ? len : 0.34, 0.06, alongX ? 0.34 : len, cap);
  }
}

/** The yard's fence, and the two gates. The way through to the refinery's land belongs to entities/refinery.ts. */
function buildFence(root: THREE.Object3D, physics: PhysicsWorld): void {
  const H = WORLD.ground.halfSize, f = SCENERY.fence, g = WORLD.gates;
  const base = surface('blocks'), cap = surface('boards', { color: 0xd8c8b4 });
  const run = (cx: number, cz: number, len: number, alongX: boolean, open?: readonly number[]) =>
    fenceRun(root, (...b) => solid(physics, ...b), cx, cz, len, alongX, open);
  run(0, -H, 2 * H, true);
  run(-H, 0, 2 * H, false);
  const way = FACTORY_SITE.gate;
  run(H, (-H + way.z0) / 2, way.z0 + H, false);
  run(H, (way.z1 + H) / 2, H - way.z1, false);
  // South fence: three runs around the entry (east) and exit (west) gates.
  const gw = g.width / 2, pw = gw + 0.25;
  // Each run ends in the middle of the pillar: no face of the one lies in a face of the other.
  run((-H + g.exitX - pw) / 2, H, g.exitX - pw + H, true, [1]);
  run((g.exitX + pw + g.entryX - pw) / 2, H, g.entryX - pw - (g.exitX + pw), true, [-1, 1]);
  run((g.entryX + pw + H) / 2, H, H - g.entryX - pw, true, [-1]);
  for (const gx of [g.entryX, g.exitX]) {
    // Invisible barrier keeps the player in; vehicles (visual only) pass. Block pillars; a raised barrier arm at the exit (the entrance's is
    // at the weighbridge: entities/entrance.ts).
    solid(physics, gx, f.height / 2, H, g.width, f.height, f.thickness);
    for (const s of [-1, 1]) {
      deco(root, gx + s * pw, 1.36, H, 0.52, 2.72, 0.52, base);
      deco(root, gx + s * pw, 2.76, H, 0.62, 0.08, 0.62, cap);
      solid(physics, gx + s * pw, 1.3, H, 0.5, 2.6, 0.5);
    }
    if (gx === g.entryX) continue;
    const px = gx + gw - 0.1;
    deco(root, px, 0.55, H + 0.5, 0.35, 1.1, 0.35, surface('paint', { color: g.barrierColor }));
    const arm = deco(root, 0, 0, 0, g.width - 0.4, 0.12, 0.12, surface('hazard', { color: 0xffd0c8 }));
    arm.geometry.translate(-(g.width - 0.4) / 2, 0, 0);
    arm.position.set(px, 1.05, H + 0.5);
    arm.rotation.z = -1.54;
  }
}

/** Hedges and flowers outside the fence, weeds and tufts at its foot, the bushes of the planters and the lawn. */
function buildPlants(root: THREE.Object3D, bushes: PlantSpot[], flowers: PlantSpot[], landHedge: THREE.Object3D): void {
  const s = SCENERY, H = WORLD.ground.halfSize, g = WORLD.gates, o = WORLD.office;
  const rnd = seeded(s.seed);
  const nearGate = (x: number, m: number) => [g.entryX, g.exitX].some((gx) => Math.abs(x - gx) < g.width / 2 + m);
  const list: PlantSpot[] = [...bushes, ...s.south.bushes];
  // Hedges hugging the outside of the fence, in groups.
  for (let t = -H; t <= H; t += s.hedgeStep) {
    for (const [u, w] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
      if (rnd() < 0.3) continue;
      // As far from the fence as it is wide: no leaf through the boards.
      const scale = 1.3 + rnd() * (w > 0 ? 0.7 : 1.5), off = H + 0.15 + scale * 0.92, along = t + (rnd() - 0.5) * 1.2;
      const x = u ? u * off : along, z = w ? w * off : along;
      if (z > H && nearGate(x, 6)) continue;
      if (x > H && z > FACTORY_SITE.gate.z0 - 2.5 && z < FACTORY_SITE.gate.z1 + 2.5) continue;
      list.push({ x, z, y: -0.06, scale, color: rnd() < 0.22 ? pick(rnd, [0xe8a0bc, 0xf2ead8, 0xc0a4e4, 0xf0d060]) : undefined });
    }
  }
  // Weeds growing inside, in the southern corners (things are stored in the others).
  for (const [cx, cz] of [[-H, H], [H, H]]) {
    for (let i = 0; i < 4; i++) list.push({ x: cx - Math.sign(cx) * (0.5 + rnd() * 1.6), z: cz - Math.sign(cz) * (0.45 + rnd() * 0.5), scale: 0.4 + rnd() * 0.4 });
  }
  // Those on the land for sale go with it.
  const L = FACTORY_SITE.land, onLand = (p: PlantSpot) => p.x > H && p.z > L.z0 - 1 && p.z < L.z1 + 1.5;
  addBushes(root, list.filter((p) => !onLand(p)), s.seed + 1);
  addBushes(landHedge, list.filter(onLand), s.seed + 7);
  // Flower box under the office window.
  const wx = o.x + o.window.offsetX, boxZ = o.z - o.d / 2 - 0.25, boxY = o.window.bottom - 0.16;
  for (let i = 0; i < 7; i++) flowers.push({ x: wx + (i / 6 - 0.5) * (o.window.width - 0.35), z: boxZ, y: boxY, scale: 1 });

  const tufts: PlantSpot[] = [];
  const l = s.south.lawn, gd = s.office.garden;
  const inside = (r: { x0: number; z0: number; x1: number; z1: number }, m: number) => ({ x: r.x0 + m + rnd() * (r.x1 - r.x0 - 2 * m), z: r.z0 + m + rnd() * (r.z1 - r.z0 - 2 * m) });
  while (tufts.length < s.tufts) {
    const k = rnd();
    if (k < 0.55) {
      // Foot of the fence, inside.
      const t = (rnd() - 0.5) * 2 * (H - 0.3), e = H - 0.18 - rnd() * rnd() * 0.9;
      const [x, z] = [[t, -e], [-e, t], [e, t], [t, e]][Math.floor(rnd() * 4)];
      if (z > H - 2 && nearGate(x, 0.4)) continue;
      tufts.push({ x, z, scale: 0.6 + rnd() * 0.8 });
    } else if (k < 0.85) tufts.push({ ...inside(l, 0.3), y: 0.05, scale: 0.5 + rnd() * 0.6 });
    else tufts.push({ ...inside(gd, 0.2), y: 0.05, scale: 0.5 + rnd() * 0.6 });
  }
  addTufts(root, tufts, s.seed + 2);
  for (let i = 0; i < s.flowers; i++) {
    if (i % 3 === 0) flowers.push({ ...inside(l, 0.4), y: 0.05, scale: 0.8 + rnd() * 0.5 });
    else {
      // Verge between the fence and the public road.
      const x = (rnd() - 0.5) * 2 * H, z = H + 0.8 + rnd() * 1.6;
      if (!nearGate(x, 6)) flowers.push({ x, z, y: -0.06, scale: 0.9 + rnd() * 0.7 });
    }
  }
  addFlowers(root, flowers, s.seed + 3);
  addTrees(root, 'broadleaf', s.south.trees, 91, true, 1);
  addTrees(root, 'birch', s.south.birches, 93, true, 1);
}

/**
 * Between the site road and the south fence: a lawn with trees and a picnic table (the staff's break corner),
 * and the staff car park with two parked vehicles. Office: see buildOffice.
 */
function buildSouthArea(root: THREE.Object3D, physics: PhysicsWorld): void {
  const a = SCENERY.south;
  const H = WORLD.ground.halfSize;
  const l = a.lawn;
  const turf = surface('turf');
  // Slightly raised, behind its curb: no flicker against the ground.
  for (const r of [l, SCENERY.office.garden]) {
    const lawn = new THREE.Mesh(planeGeo(r.x1 - r.x0, r.z1 - r.z0), turf);
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.set((r.x0 + r.x1) / 2, 0.05, (r.z0 + r.z1) / 2);
    lawn.receiveShadow = true;
    root.add(lawn);
  }
  const curb = surface('concrete', { color: 0xeeeae2 });
  const cw = 0.18;
  for (const r of [l, SCENERY.office.garden]) {
    deco(root, (r.x0 + r.x1) / 2, 0.06, r.z0, r.x1 - r.x0 + cw, 0.12, cw, curb, false);
    deco(root, r.x0, 0.06, (r.z0 + r.z1) / 2, cw, 0.12, r.z1 - r.z0, curb, false);
    deco(root, r.x1, 0.06, (r.z0 + r.z1) / 2, cw, 0.12, r.z1 - r.z0, curb, false);
  }
  for (const t of [...a.trees, ...a.birches]) solid(physics, t.x, 1.2, t.z, 0.4, 2.4, 0.4);

  // Picnic table and a bench.
  const wood = surface('boards', { color: 0xf0d8b8 });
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

  // Staff car park: two parked vehicles (the bays are painted on the ground).
  const pk = a.parking;
  pk.parked.forEach((p) => {
    const v = buildVehicle(p.kind, 'empty');
    v.root.position.set(pk.x0 + (p.bay + 0.5) * pk.bayW, 0, H - pk.depth / 2 - 0.3);
    v.root.rotation.y = Math.PI;
    root.add(v.root);
    const k = WORLD.traffic.kinds[p.kind];
    solid(physics, v.root.position.x, 1, v.root.position.z, k.width, 2, k.length);
  });
}
