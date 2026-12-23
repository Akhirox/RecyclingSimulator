import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/physicsWorld';
import { MATERIALS } from '../data/materials';
import { SCENERY } from '../data/scenery';
import { WORLD } from '../data/world';
import { fr } from '../i18n/fr';
import { findsCorner } from './findsCorner';
import { sceneryDetails } from './sceneryDetails';
import { Kit, drawRecycleMark, paintedMaterial } from '../render/kit';
import { windUniforms, type PlantSpot } from '../render/vegetation';
import { surface } from '../render/textures';
import type { YardLights } from './yardLights';

/** Details that make the place lived in: entrance gate, fence posters, office equipment, the staff's corner. */

type Solid = (x: number, y: number, z: number, w: number, h: number, d: number) => void;
const STEEL = 0x8b939a, DARK = 0x3a4046, BLUE = 0x2f6f9a, AMBER = 0xf0a52e;
const FONT = 'Bahnschrift, "Arial Narrow", system-ui, sans-serif';

/** The board over the entry gate: the centre's name can be changed (GDD § 8.9). */
export const gateSign: { draw(name: string): void } = { draw: () => undefined };

export interface Dressing {
  bushes: PlantSpot[]; sprigs: PlantSpot[];
  flowers: PlantSpot[];
}

export function dressYard(root: THREE.Object3D, physics: PhysicsWorld, lights: YardLights): Dressing {
  const R = physics.rapier;
  const solid: Solid = (x, y, z, w, h, d) => {
    physics.world.createCollider(R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z).setFriction(0.8));
  };
  const kit = new Kit();
  const out: Dressing = { bushes: [], sprigs: [], flowers: [] };
  entrance(kit, lights, out);
  posters(kit);
  office(kit, solid, lights, out);
  findsCorner(kit, solid, lights, out);
  staffCorner(root, kit, solid, out);
  sceneryDetails(kit, solid, out);
  lamps(kit, lights);
  kit.build(root, true);
  return out;
}

/** Arch over the entry gate: lattice posts, a curved sign with the site's mark, lamps; a smaller one at the exit. */
function entrance(kit: Kit, lights: YardLights, out: Dressing): void {
  const g = WORLD.gates, H = WORLD.ground.halfSize, w = WORLD.road.width;
  const gx = g.entryX, span = w + 1.7, top = 5, z = H + 0.9;
  for (const s of [-1, 1]) {
    const x = gx + (s * span) / 2;
    kit.box('blocks', 0xffffff, x, 0.4, z, 0.8, 0.8, 0.8);
    for (const dx of [-0.2, 0.2]) for (const dz of [-0.2, 0.2]) kit.box('paint', BLUE, x + dx, 0.8 + (top - 0.8) / 2, z + dz, 0.09, top - 0.8, 0.09);
    for (let y = 1.2, i = 0; y < top; y += 0.62, i++) {
      for (const dz of [-0.2, 0.2]) kit.bar('paint', BLUE, [x - 0.2, y - 0.3 * (i % 2 ? 1 : -1), z + dz], [x + 0.2, y + 0.3 * (i % 2 ? 1 : -1), z + dz], 0.05);
    }
    // Wall lamps on the gate pillars.
    lights.halo(x, 3.3, z + 0.42, 0.9);
    kit.geo(lights.head, 0xffffff, new THREE.SphereGeometry(0.13, 10, 8), new THREE.Matrix4().setPosition(x, 3.3, z + 0.38), false);
    kit.box('paint', DARK, x, 3.47, z + 0.34, 0.3, 0.06, 0.3);
    lights.pool(x, z + 1.2, 3.2);
  }
  // Curved board.
  const bw = span + 1.1, bh = 1.05, rise = 0.55;
  const shape = new THREE.Shape();
  shape.moveTo(-bw / 2, 0);
  shape.lineTo(bw / 2, 0);
  shape.lineTo(bw / 2, bh);
  shape.quadraticCurveTo(0, bh + rise * 2, -bw / 2, bh);
  let board!: CanvasRenderingContext2D;
  const paintBoard = (name: string) => {
    const ctx = board;
    ctx.fillStyle = '#2f6f9a';
    ctx.fillRect(0, 0, 1024, 200);
    ctx.fillStyle = '#f0a52e';
    ctx.fillRect(0, 184, 1024, 16);
    drawRecycleMark(ctx, 112, 112, 58, '#f6f1e4');
    drawRecycleMark(ctx, 912, 112, 58, '#f6f1e4');
    ctx.fillStyle = '#f6f1e4';
    ctx.font = `800 84px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 512, 116, 640);
  };
  const mat = paintedMaterial(1024, 200, (ctx) => { board = ctx; paintBoard(fr.site.name); });
  gateSign.draw = (name) => { paintBoard(name); mat.map!.needsUpdate = true; };
  for (const f of [1, -1]) {
    const geo = new THREE.ShapeGeometry(shape, 14);
    const pos = geo.attributes.position as THREE.BufferAttribute, uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / bw + 0.5, pos.getY(i) / (bh + rise));
    kit.geo(mat, 0xffffff, geo, new THREE.Matrix4().makeRotationY(f > 0 ? 0 : Math.PI).setPosition(gx, top - 0.35, z + f * 0.09), false);
  }
  const body = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false, curveSegments: 14 });
  body.translate(0, 0, -0.08);
  kit.geo('paint', 0x24536f, body, new THREE.Matrix4().setPosition(gx, top - 0.35, z));

  // Exit: a plain portal with the thanks board.
  const ex = g.exitX;
  for (const s of [-1, 1]) {
    kit.box('paint', BLUE, ex + (s * span) / 2, 2.2, z, 0.24, 4.4, 0.24);
    lights.halo(ex + (s * span) / 2, 4.6, z, 0.8);
    kit.geo(lights.head, 0xffffff, new THREE.SphereGeometry(0.13, 10, 8), new THREE.Matrix4().setPosition(ex + (s * span) / 2, 4.55, z), false);
    lights.pool(ex + (s * span) / 2, z + 0.5, 3);
  }
  kit.box('paint', BLUE, ex, 4.2, z, span + 0.24, 0.9, 0.12);
  const bye = paintedMaterial(768, 96, (ctx) => {
    ctx.fillStyle = '#2f6f9a';
    ctx.fillRect(0, 0, 768, 96);
    ctx.fillStyle = '#f6f1e4';
    ctx.font = `800 58px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fr.site.thanks, 384, 52, 730);
  });
  kit.panel(bye, ex, 4.2, z - 0.07, span, 0.8, Math.PI);

  // Planters with bushes on both sides of the gates, a letter box by the entry.
  for (const x of [gx - span / 2 - 1.5, ex + span / 2 + 1.5]) {
    kit.box('boards', 0xf0dcc0, x, 0.28, z + 0.5, 1.5, 0.56, 0.6);
    out.bushes.push({ x: x - 0.35, z: z + 0.5, y: 0.42, scale: 0.5 }, { x: x + 0.35, z: z + 0.5, y: 0.42, scale: 0.55 });
    out.flowers.push({ x: x - 0.1, z: z + 0.65, y: 0.52, scale: 1.1 }, { x: x + 0.5, z: z + 0.62, y: 0.52, scale: 1 });
  }
  const mx = gx - span / 2 - 0.35;
  kit.box('paint', DARK, mx, 0.55, z + 1.2, 0.08, 1.1, 0.08);
  kit.box('paint', AMBER, mx, 1.22, z + 1.2, 0.34, 0.3, 0.46);
  kit.cyl('paint', AMBER, mx, 1.37, z + 1.2, 0.17, 0.17, 0.46, 12, Math.PI / 2);
  kit.box('paint', DARK, mx, 1.27, z + 1.44, 0.24, 0.03, 0.01);
}

/** Boards on the inside of the fence: one per material color, a safety board and the opening hours. */
function posters(kit: Kit): void {
  const H = WORLD.ground.halfSize, y = 1.5, off = 0.27;
  // One atlas for all the boards: 4 × 2 cells.
  const cell = 256;
  const mats = (['aluminium', 'copper', 'steel', 'waste'] as const).filter((m) => m in MATERIALS);
  const atlas = paintedMaterial(cell * 4, cell * 2, (ctx) => {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const frame = (i: number, bg: string, fn: () => void) => {
      ctx.save();
      ctx.translate((i % 4) * cell, Math.floor(i / 4) * cell);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, cell, cell);
      fn();
      ctx.restore();
    };
    mats.forEach((m, i) => frame(i, '#f4efe2', () => {
      const c = `#${MATERIALS[m].color.toString(16).padStart(6, '0')}`;
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, cell, 176);
      drawRecycleMark(ctx, cell / 2, 88, 62, 'rgba(255,255,255,0.92)');
      ctx.fillStyle = '#26292c';
      ctx.font = `800 44px ${FONT}`;
      ctx.fillText(fr.materials[m].toUpperCase(), cell / 2, 216, cell - 24);
    }));
    frame(4, '#f0b323', () => {
      ctx.fillStyle = '#26292c';
      ctx.beginPath();
      ctx.moveTo(128, 26);
      ctx.lineTo(216, 170);
      ctx.lineTo(40, 170);
      ctx.fill();
      ctx.fillStyle = '#f0b323';
      ctx.fillRect(119, 74, 18, 54);
      ctx.fillRect(119, 138, 18, 18);
      ctx.fillStyle = '#26292c';
      ctx.font = `800 38px ${FONT}`;
      ctx.fillText(fr.site.caution, 128, 214, cell - 20);
    });
    frame(5, '#2f6f9a', () => {
      ctx.fillStyle = '#f6f1e4';
      ctx.font = `800 46px ${FONT}`;
      ctx.fillText(fr.site.hoursTitle, 128, 60, cell - 20);
      ctx.font = `800 62px ${FONT}`;
      ctx.fillText(fr.site.hours, 128, 142, cell - 24);
      ctx.fillStyle = '#f0a52e';
      ctx.fillRect(28, 196, 200, 10);
    });
  });
  const board = (i: number, x: number, z: number, ry: number, s = 1.15) => {
    const nx = Math.sin(ry), nz = Math.cos(ry);
    kit.box('paint', DARK, x, y, z, s + 0.08, s + 0.08, 0.04, ry);
    const g = new THREE.PlaneGeometry(s, s);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let k = 0; k < 4; k++) uv.setXY(k, ((i % 4) + uv.getX(k)) / 4, (1 - Math.floor(i / 4) + uv.getY(k)) / 2);
    kit.geo(atlas, 0xffffff, g, new THREE.Matrix4().makeRotationY(ry).setPosition(x + nx * 0.035, y, z + nz * 0.035), false);
  };
  mats.forEach((_, i) => board(i, 4.5 + (i - 1.5) * 3, -H + off, 0));
  board(4, -9, -H + off, 0);
  board(4, H - off, -14.6, -Math.PI / 2);
  board(5, 21, H - off, Math.PI, 1.3);
  board(4, -H + off, -10, Math.PI / 2);
}

function office(kit: Kit, solid: Solid, lights: YardLights, out: Dressing): void {
  const o = WORLD.office, s = SCENERY.office;
  const z0 = o.z - o.d / 2;
  // Solar panels on both slopes of the roof.
  const slope = Math.atan2(o.roof.rise, o.w / 2);
  for (const sgn of [-1, 1]) {
    kit.at(o.x + sgn * o.w * 0.27, o.height + o.roof.rise * 0.46 + 0.3, o.z, 0, () => {
      const c = Math.cos(slope), k = -sgn * Math.sin(slope);
      for (const dz of [-1.32, 0, 1.32]) {
        kit.box('paint', 0xc9ced2, 0, 0, dz, 2.1, 0.05, 1.24, 0, 0, -sgn * slope);
        kit.box('plastic', 0x1d3a66, 0, 0.022, dz, 2.0, 0.05, 1.14, 0, 0, -sgn * slope);
        for (const u of [-0.5, 0, 0.5]) kit.box('plastic', 0x8fa9c8, u * c, u * k + 0.05, dz, 0.018, 0.012, 1.14, 0, 0, -sgn * slope);
        kit.box('plastic', 0x8fa9c8, 0, 0.05, dz, 2.0, 0.012, 0.018, 0, 0, -sgn * slope);
      }
    });
  }
  // Air conditioner, aerial, gutters, meter box.
  const zb = o.z + o.d / 2;
  kit.box('paint', 0xe6e6e0, o.x + 1.6, 1.9, zb + 0.2, 0.95, 0.65, 0.38);
  kit.cyl('paint', DARK, o.x + 1.6, 1.9, zb + 0.4, 0.24, 0.24, 0.02, 16, Math.PI / 2);
  kit.cyl('paint', STEEL, o.x + 0.4, o.height + o.roof.rise + 0.9, o.z + 1.6, 0.025, 0.02, 1.8, 6);
  for (const [y, w] of [[1.7, 0.7], [1.45, 0.5], [1.2, 0.9]]) kit.box('paint', STEEL, o.x + 0.4, o.height + o.roof.rise + y - 0.05, o.z + 1.6, w, 0.03, 0.03);
  for (const sgn of [-1, 1]) {
    const gx = o.x + sgn * (o.w / 2 + o.roof.overhang);
    kit.box('paint', 0x6b7178, gx, o.height - 0.12, o.z, 0.12, 0.1, o.d + 2 * o.roof.overhang);
    kit.cyl('paint', 0x6b7178, o.x + sgn * (o.w / 2 + 0.08), o.height / 2 - 0.05, z0 + 0.1, 0.045, 0.045, o.height - 0.2, 8);
  }
  // Lantern by the door, awning over the window.
  const lx = o.x + o.door.offsetX + o.door.width / 2 + 0.28;
  kit.box('paint', DARK, lx, 2.05, z0 - 0.1, 0.14, 0.05, 0.2);
  kit.geo(lights.head, 0xffffff, new THREE.CylinderGeometry(0.06, 0.05, 0.18, 8), new THREE.Matrix4().setPosition(lx, 1.92, z0 - 0.14), false);
  lights.halo(lx, 1.92, z0 - 0.2, 0.75);
  lights.pool(lx, z0 - 1.1, 2.6);
  const wx = o.x + o.window.offsetX, wy = o.window.bottom + o.window.height + 0.28;
  for (let i = 0; i < 8; i++) {
    if (i % 2) kit.box('fabric', 0xf4efe2, wx + (i - 3.5) * 0.32, wy, z0 - 0.38, 0.32, 0.04, 0.8, 0, 0.42);
    // Its own material: the office's colors can be changed (entities/siteThemes).
    else kit.geo(surface('fabric', { color: 0xd2573a }), 0xffffff, new THREE.BoxGeometry(0.32, 0.04, 0.8), new THREE.Matrix4().makeRotationX(0.42).setPosition(wx + (i - 3.5) * 0.32, wy, z0 - 0.38), false);
  }

  // Planters in front, drinks machine and bench beside.
  for (const p of s.planters) {
    kit.box('boards', 0xf0dcc0, p.x, 0.25, p.z, 1.1, 0.5, 0.5);
    solid(p.x, 0.25, p.z, 1.1, 0.5, 0.5);
    out.bushes.push({ x: p.x - 0.25, z: p.z, y: 0.38, scale: 0.42 }, { x: p.x + 0.28, z: p.z, y: 0.38, scale: 0.38 });
    out.flowers.push({ x: p.x, z: p.z - 0.12, y: 0.46, scale: 1 }, { x: p.x + 0.4, z: p.z - 0.14, y: 0.46, scale: 0.9 });
  }
  const v = s.vending;
  kit.box('paint', 0xc0392b, v.x + 0.05, 0.95, v.z, 0.8, 1.9, 1.0);
  solid(v.x + 0.05, 0.95, v.z, 0.8, 1.9, 1.0);
  const front = paintedMaterial(256, 480, (ctx) => {
    ctx.fillStyle = '#c0392b';
    ctx.fillRect(0, 0, 256, 480);
    ctx.fillStyle = '#16323c';
    ctx.fillRect(18, 70, 168, 300);
    const cans = ['#f0b323', '#3a9a5a', '#e8e4d8', '#2f7fb0', '#d2573a', '#8e6ac0'];
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) { ctx.fillStyle = cans[(r * 2 + c) % 6]; ctx.fillRect(28 + c * 31, 84 + r * 58, 20, 38); }
    ctx.fillStyle = '#cfd6da';
    for (let r = 0; r < 4; r++) ctx.fillRect(204, 120 + r * 34, 34, 22);
    ctx.fillStyle = '#1b1b1d';
    ctx.fillRect(30, 398, 150, 48);
    ctx.fillStyle = '#f6f1e4';
    ctx.font = `800 42px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(fr.site.drinks, 128, 50, 230);
  });
  kit.panel(front, v.x + 0.46, 0.95, v.z, 0.96, 1.84, Math.PI / 2);
  bench(kit, solid, s.bench.x, s.bench.z);
}

function bench(kit: Kit, solid: Solid, x: number, z: number): void {
  for (const dz of [-0.14, 0, 0.14]) kit.box('boards', 0xf0dcc0, x, 0.46, z + dz, 1.7, 0.05, 0.11);
  for (const y of [0.68, 0.84]) kit.box('boards', 0xf0dcc0, x, y, z + 0.24, 1.7, 0.11, 0.04, 0, -0.15);
  for (const dx of [-0.65, 0.65]) {
    kit.box('paint', DARK, x + dx, 0.22, z, 0.06, 0.44, 0.38);
    kit.box('paint', DARK, x + dx, 0.66, z + 0.22, 0.05, 0.5, 0.05, 0, -0.15);
  }
  solid(x, 0.45, z + 0.05, 1.7, 0.9, 0.5);
}

/** Flag poles, bike rack with two bikes, little garden. */
function staffCorner(root: THREE.Object3D, kit: Kit, solid: Solid, out: Dressing): void {
  const s = SCENERY.office;
  const bk = s.bikeRack;
  for (let i = 0; i < 4; i++) {
    const x = bk.x + (i - 1.5) * 0.55;
    kit.bar('paint', STEEL, [x, 0, bk.z - 0.3], [x, 0.75, bk.z - 0.3], 0.05);
    kit.bar('paint', STEEL, [x, 0.75, bk.z - 0.3], [x, 0.75, bk.z + 0.3], 0.05);
    kit.bar('paint', STEEL, [x, 0, bk.z + 0.3], [x, 0.75, bk.z + 0.3], 0.05);
  }
  solid(bk.x, 0.45, bk.z, 2.0, 0.9, 1.5);
  bike(kit, bk.x - 0.55, bk.z, 0x2f9e6a);
  bike(kit, bk.x + 0.55, bk.z, 0xd2573a);

  const H = s.flagHeight;
  const holder = new Kit(false);
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  cloth.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, windUniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float k = uv.x;
        float f = uTime * 5.0 - k * 5.5 + position.z * 1.7;
        transformed.z += sin(f) * 0.16 * k * uWind;
        transformed.y -= k * k * 0.3 / uWind + cos(f) * 0.04 * k;`);
  };
  for (const f of s.flags) {
    kit.cyl('paint', 0xdfe3e5, f.x, H / 2, f.z, 0.06, 0.04, H, 8);
    kit.cyl('paint', AMBER, f.x, H + 0.05, f.z, 0.07, 0.07, 0.12, 8);
    kit.cyl('concrete', 0xffffff, f.x, 0.08, f.z, 0.22, 0.2, 0.16, 10);
    solid(f.x, 1, f.z, 0.2, 2, 0.2);
    // The wind blows towards −X.
    const g = new THREE.PlaneGeometry(1.7, 1.0, 12, 2);
    const uv = g.attributes.uv as THREE.BufferAttribute, pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (0.85 - pos.getX(i)) / 1.7, uv.getY(i));
    holder.geo(cloth, f.color, g, new THREE.Matrix4().setPosition(f.x - 0.9, H - 0.6, f.z), false);
  }
  for (const m of holder.build(root, true)) m.frustumCulled = false;

  const g = s.garden;
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    out.flowers.push({ x: g.x0 + 0.3, z: g.z0 + 0.4 + t * 5, scale: 1.1 }, { x: g.x0 + 0.5 + t * 3.6, z: g.z1 - 0.35, scale: 1 + 0.3 * (i % 2) });
  }
  out.bushes.push({ x: g.x1 - 0.4, z: g.z0 + 0.4, scale: 0.6 }, { x: g.x0 + 0.4, z: g.z1 - 0.5, scale: 0.65 }, { x: g.x1 - 0.9, z: g.z1 - 0.5, scale: 0.55 });
}

function bike(kit: Kit, x: number, z: number, color: number): void {
  const w = 0.33;
  for (const dz of [-0.52, 0.52]) {
    kit.geo('rubber', 0xffffff, new THREE.TorusGeometry(w, 0.025, 6, 20).rotateY(Math.PI / 2), new THREE.Matrix4().setPosition(x, w, z + dz));
    kit.cyl('paint', STEEL, x, w, z + dz, 0.03, 0.03, 0.08, 6, 0, 0, Math.PI / 2);
  }
  const a: [number, number, number] = [x, 0.34, z - 0.05], seat: [number, number, number] = [x, 0.85, z - 0.2], head: [number, number, number] = [x, 0.86, z + 0.34];
  for (const [p, q] of [[a, seat], [a, head], [[x, 0.8, z - 0.18], head], [a, [x, w, z - 0.52]], [[x, 0.78, z - 0.18], [x, w, z - 0.52]], [[x, 0.98, z + 0.3], [x, w, z + 0.52]]] as [[number, number, number], [number, number, number]][]) kit.bar('paint', color, p, q, 0.035);
  kit.box('rubber', 0xffffff, x, 0.9, z - 0.22, 0.12, 0.05, 0.24);
  kit.box('paint', DARK, x, 1.0, z + 0.28, 0.48, 0.03, 0.03);
}

/** Lamp posts just outside the fence, leaning over it, with a curved arm. */
function lamps(kit: Kit, lights: YardLights): void {
  const H = 6.6, reach = 1.9;
  for (const l of SCENERY.props.lamps) {
    const ix = Math.abs(l.x) > 30 ? -Math.sign(l.x) : 0, iz = Math.abs(l.z) > 30 ? -Math.sign(l.z) : 0;
    kit.cyl('concrete', 0xffffff, l.x, 0.2, l.z, 0.24, 0.2, 0.4, 10);
    kit.cyl('paint', DARK, l.x, H / 2, l.z, 0.11, 0.07, H, 10);
    let prev: [number, number, number] = [l.x, H, l.z];
    for (let i = 1; i <= 5; i++) {
      const a = (i / 5) * Math.PI * 0.42;
      const d = reach * Math.sin(a) / Math.sin(Math.PI * 0.42), y = H + 0.75 * (1 - Math.cos(a)) / (1 - Math.cos(Math.PI * 0.42)) * 0.8;
      const p: [number, number, number] = [l.x + ix * d, y, l.z + iz * d];
      kit.bar('paint', DARK, prev, p, 0.09);
      prev = p;
    }
    const [hx, hy, hz] = prev;
    kit.cyl('paint', DARK, hx, hy - 0.04, hz, 0.34, 0.1, 0.24, 14);
    kit.geo(lights.head, 0xffffff, new THREE.SphereGeometry(0.24, 14, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.5, 1), new THREE.Matrix4().setPosition(hx, hy - 0.15, hz), false);
    lights.halo(hx, hy - 0.25, hz, 1.7);
    lights.pool(hx + ix * 1.5, hz + iz * 1.5, 7);
  }
}
