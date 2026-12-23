import * as THREE from 'three';
import { SCENERY } from '../data/scenery';
import { WORLD } from '../data/world';
import { fr } from '../i18n/fr';
import type { YardMaps } from '../render/groundMaterial';
import { pick, seeded, valueNoise } from '../render/noise';

/**
 * Paints the maps of the yard's ground: where the asphalt is, the white and yellow markings, the puddles, and the
 * stains and tire marks. Canvas x = world x (west → east), canvas y = world z (north → south).
 */

type Ctx = CanvasRenderingContext2D;
const H = WORLD.ground.halfSize;

function layer(size: number, bg: string): Ctx {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);
  // Draw in meters.
  ctx.scale(size / (2 * H), size / (2 * H));
  ctx.translate(H, H);
  ctx.fillStyle = ctx.strokeStyle = '#fff';
  ctx.lineCap = 'butt';
  return ctx;
}

export function paintYard(): YardMaps {
  const size = SCENERY.ground.mapSize;
  const asphalt = layer(size, '#000'), white = layer(size, '#000'), yellow = layer(size, '#000'), water = layer(size, '#000');
  paintAsphalt(asphalt);
  paintWhite(white);
  paintYellow(yellow);
  paintPuddles(water);

  const px = [asphalt, white, yellow, water].map((c) => c.getImageData(0, 0, size, size).data);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = px[0][i];
    data[i + 1] = px[1][i];
    data[i + 2] = px[2][i];
    data[i + 3] = px[3][i];
  }
  const masks = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  masks.generateMipmaps = true;
  masks.minFilter = THREE.LinearMipmapLinearFilter;
  masks.magFilter = THREE.LinearFilter;
  masks.anisotropy = 16;
  masks.needsUpdate = true;

  const t = layer(size, '#cccccc');
  paintTint(t);
  const tint = new THREE.CanvasTexture(t.canvas);
  tint.flipY = false;
  tint.anisotropy = 8;
  return { masks, tint, size };
}

/** The one-way loop: from the east gate, along the site road, to the west gate. */
function siteLoop(ctx: Ctx, off = 0): void {
  const r = WORLD.road, g = WORLD.gates, R = r.cornerR;
  ctx.beginPath();
  ctx.moveTo(g.entryX + off, H + 1);
  ctx.lineTo(g.entryX + off, r.z + R);
  ctx.arc(g.entryX - R, r.z + R, R + off, 0, -Math.PI / 2, true);
  ctx.lineTo(g.exitX + R, r.z - off);
  ctx.arc(g.exitX + R, r.z + R, R + off, -Math.PI / 2, Math.PI, true);
  ctx.lineTo(g.exitX - off, H + 1);
}

/** Where the vehicles drive: the loop, the apron in front of the pads and the zone, the staff car park. */
function paintAsphalt(ctx: Ctx): void {
  const r = WORLD.road, u = WORLD.unloadingZone, pads = WORLD.dropPads.pads, a = SCENERY.ground.apron;
  ctx.lineWidth = r.width;
  siteLoop(ctx);
  ctx.stroke();
  const top = r.z - r.width / 2;
  // Pads' apron and the bay of the unloading zone, with a rounded flare onto the road.
  const x0 = Math.min(...pads.map((p) => p.x)) - a.padMargin, x1 = u.x + u.w / 2 + a.zoneMargin;
  const zoneZ = u.z + u.d / 2, padZ = pads[0].z + WORLD.dropPads.container.length / 2 + a.padGap, step = u.x - u.w / 2 - a.zoneMargin;
  const f = a.flare;
  ctx.beginPath();
  ctx.moveTo(x0 - f, top + 0.05);
  ctx.quadraticCurveTo(x0, top, x0, top - f);
  ctx.lineTo(x0, padZ + 0.6);
  ctx.quadraticCurveTo(x0, padZ, x0 + 0.6, padZ);
  ctx.lineTo(step, padZ);
  ctx.lineTo(step, zoneZ);
  ctx.lineTo(x1, zoneZ);
  ctx.lineTo(x1, top - f);
  ctx.quadraticCurveTo(x1, top, x1 + f, top + 0.05);
  ctx.fill();
  const pk = SCENERY.south.parking;
  ctx.fillRect(pk.x0 - 0.1, r.z, pk.bays * pk.bayW + 0.2, H - r.z);
}

function lineDash(ctx: Ctx, x0: number, z0: number, x1: number, z1: number, w: number, dash: number[] = []): void {
  ctx.lineWidth = w;
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(x0, z0);
  ctx.lineTo(x1, z1);
  ctx.stroke();
  ctx.setLineDash([]);
}

function arrow(ctx: Ctx, x: number, z: number, dx: number, dz: number, len = 2.8): void {
  ctx.save();
  ctx.translate(x, z);
  ctx.rotate(Math.atan2(dx, -dz));
  ctx.beginPath();
  const h = len / 2, w = len * 0.24, s = len * 0.075;
  ctx.moveTo(0, -h);
  for (const [px, py] of [[w, -h + w * 1.6], [s, -h + w * 1.35], [s, h], [-s, h], [-s, -h + w * 1.35], [-w, -h + w * 1.6]]) ctx.lineTo(px, py);
  ctx.fill();
  ctx.restore();
}

function groundText(ctx: Ctx, text: string, x: number, z: number, h: number, rot = 0, stretch = 1.35): void {
  ctx.save();
  ctx.translate(x, z);
  ctx.rotate(rot);
  // Letters painted on roads are stretched along the way they are read.
  ctx.scale(h / 100, (h * stretch) / 100);
  ctx.font = '800 100px Bahnschrift, "Arial Narrow", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function paintWhite(ctx: Ctx): void {
  const r = WORLD.road, g = WORLD.gates, e = r.width / 2 - 0.3, lw = 0.13;
  // Edge lines of the loop: solid on the outside, broken along the bays on the yard side.
  ctx.lineWidth = lw;
  siteLoop(ctx, -e);
  ctx.stroke();
  ctx.setLineDash([1.2, 0.9]);
  siteLoop(ctx, e);
  ctx.stroke();
  ctx.setLineDash([]);
  for (const x of SCENERY.ground.arrowsX) arrow(ctx, x, r.z, -1, 0);
  arrow(ctx, g.entryX, 25.5, 0, -1);
  arrow(ctx, g.exitX, 24.5, 0, 1);
  // Stop line before the exit gate, readable by the drivers (they drive towards +Z).
  ctx.fillRect(g.exitX - e, H - 1.6, 2 * e, 0.35);
  groundText(ctx, fr.site.stop, g.exitX, H - 3, 1.1, Math.PI);

  // Crossing, then the footpath to the office door.
  const c = SCENERY.ground.crossing, o = WORLD.office;
  for (let z = r.z - r.width / 2 + 0.45; z < r.z + r.width / 2 - 0.2; z += c.stripe * 2) ctx.fillRect(c.x - c.width / 2, z, c.width, c.stripe);
  const doorX = o.x + o.door.offsetX, wx0 = c.x - c.width / 2, wx1 = c.x + c.width / 2;
  const fz0 = r.z + r.width / 2 + 0.15, fz1 = o.z - o.d / 2 - 0.12, pz = fz1 - c.pathW;
  ctx.lineWidth = 0.1;
  ctx.beginPath();
  ctx.moveTo(wx1, fz0);
  ctx.lineTo(wx1, pz);
  ctx.lineTo(doorX - 0.95, pz);
  ctx.moveTo(wx0, fz0);
  ctx.lineTo(wx0, fz1);
  ctx.lineTo(doorX - 0.95, fz1);
  ctx.stroke();
  // Yard side of the crossing.
  const nz = r.z - r.width / 2 - 0.15;
  for (const x of [wx0, wx1]) lineDash(ctx, x, nz, x, c.northZ, 0.1);
  walker(ctx, c.x, (nz + c.northZ) / 2, 1.7);
  walker(ctx, c.x, (fz0 + pz) / 2 + 0.1, 1.0);

  // Pads: a big number in each lane, and guide lines.
  const pads = WORLD.dropPads.pads;
  pads.forEach((p, i) => {
    groundText(ctx, String(i + 1), p.x, SCENERY.ground.padNumberZ, 1.6);
  });
  for (let i = 1; i < pads.length; i++) {
    const x = (pads[i - 1].x + pads[i].x) / 2;
    lineDash(ctx, x, 6.6, x, 11.4, 0.09, [0.7, 0.5]);
  }
  const u = WORLD.unloadingZone;
  groundText(ctx, fr.site.zone, u.x, u.z + u.d / 2 + 1.7, 0.95);
  for (const s of [-1, 1]) lineDash(ctx, u.x + s * 1.9, u.z + u.d / 2 + 3.2, u.x + s * 1.9, 12.4, 0.09, [0.7, 0.5]);

  // Staff car park.
  const pk = SCENERY.south.parking;
  for (let i = 0; i <= pk.bays; i++) lineDash(ctx, pk.x0 + i * pk.bayW, H - pk.depth - 0.3, pk.x0 + i * pk.bayW, H - 0.3, 0.11);
}

/** A simple walking figure. */
function walker(ctx: Ctx, x: number, z: number, h: number): void {
  ctx.save();
  ctx.translate(x, z - h / 2);
  ctx.scale(h, h);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(0.03, 0.09, 0.085, 0, Math.PI * 2);
  ctx.fill();
  for (const [w, pts] of [
    [0.13, [[0.02, 0.27], [-0.01, 0.55]]],
    [0.09, [[-0.01, 0.55], [0.13, 0.74], [0.15, 0.97]]],
    [0.09, [[-0.01, 0.55], [-0.08, 0.77], [-0.23, 0.94]]],
    [0.065, [[0.03, 0.26], [0.17, 0.42], [0.27, 0.4]]],
    [0.065, [[0.0, 0.26], [-0.14, 0.38], [-0.17, 0.53]]],
  ] as [number, number[][]][]) {
    ctx.lineWidth = w;
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.stroke();
  }
  ctx.restore();
}

/** Diagonal stripes clipped to a rectangle, with a border. */
function hatch(ctx: Ctx, x0: number, z0: number, x1: number, z1: number, step = 0.9, w = 0.16, border = true): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, z0, x1 - x0, z1 - z0);
  ctx.clip();
  const d = z1 - z0;
  for (let x = x0 - d; x < x1 + d; x += step) lineDash(ctx, x, z1, x + d, z0, w);
  ctx.restore();
  if (border) {
    ctx.lineWidth = 0.12;
    ctx.strokeRect(x0 + 0.06, z0 + 0.06, x1 - x0 - 0.12, z1 - z0 - 0.12);
  }
}

function paintYellow(ctx: Ctx): void {
  const u = WORLD.unloadingZone, lw = u.lineWidth;
  const x0 = u.x - u.w / 2, x1 = u.x + u.w / 2, z0 = u.z - u.d / 2, z1 = u.z + u.d / 2;
  ctx.lineWidth = lw;
  ctx.strokeRect(x0, z0, u.w, u.d);
  // Reinforced corners, hatched band where the trucks back up.
  ctx.lineWidth = lw * 2;
  ctx.lineJoin = 'miter';
  for (const [cx, cz, sx, sz] of [[x0, z0, 1, 1], [x1, z0, -1, 1], [x0, z1, 1, -1], [x1, z1, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(cx + sx * 1.1, cz);
    ctx.lineTo(cx, cz);
    ctx.lineTo(cx, cz + sz * 1.1);
    ctx.stroke();
  }
  hatch(ctx, x0, z1 - 1.1, x1, z1, 0.95, 0.17, false);
  lineDash(ctx, x0, z1 - 1.1, x1, z1 - 1.1, 0.1);

  // Danger strip along the landfill's opening.
  const p = WORLD.landfill;
  const lx = p.x + p.w / 2;
  hatch(ctx, lx, p.z - p.opening / 2, lx + SCENERY.ground.landfillStrip, p.z + p.opening / 2, 0.6, 0.15);
  // Keep-clear islands in the corners of the loop.
  for (const i of SCENERY.ground.islands) hatch(ctx, i.x0, i.z0, i.x1, i.z1, 1, 0.15);
  // Storage corners: broken outline.
  for (const s of SCENERY.ground.storage) {
    ctx.setLineDash([0.9, 0.5]);
    ctx.lineWidth = 0.12;
    ctx.strokeRect(s.x0, s.z0, s.x1 - s.x0, s.z1 - s.z0);
    ctx.setLineDash([]);
  }
}

/** Soft spots where the water gathers: height of the basin, 0..1. */
function paintPuddles(ctx: Ctx): void {
  const rnd = seeded(SCENERY.seed + 9);
  ctx.globalCompositeOperation = 'lighten';
  const blob = (x: number, z: number, r: number, k: number, flat = 0) => {
    const g = ctx.createRadialGradient(x, z, 0, x, z, r);
    const v = Math.round(255 * k);
    g.addColorStop(0, `rgb(${v},${v},${v})`);
    if (flat) g.addColorStop(flat, `rgb(${v},${v},${v})`);
    g.addColorStop(1, 'rgb(0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, z - r, 2 * r, 2 * r);
  };
  for (const p of SCENERY.ground.puddles) {
    for (let i = 0; i < 5; i++) blob(p.x + (rnd() - 0.5) * p.r * 1.5, p.z + (rnd() - 0.5) * p.r * 1.1, p.r * (0.55 + rnd() * 0.6), p.k * (0.9 + rnd() * 0.1), 0.45);
  }
  // Many small basins which only fill up in the rain.
  for (let i = 0; i < SCENERY.ground.rainPuddles; i++) {
    blob((rnd() - 0.5) * 2 * H, (rnd() - 0.5) * 2 * H, 0.7 + rnd() * 2.2, 0.45 + rnd() * 0.22);
  }
}

function paintTint(ctx: Ctx): void {
  const rnd = seeded(SCENERY.seed + 21);
  const soft = (x: number, z: number, r: number, rgb: string, a: number, sq = 1) => {
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate(rnd() * 3);
    ctx.scale(1, sq);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, `rgba(${rgb},${a})`);
    g.addColorStop(0.5, `rgba(${rgb},${a * 0.6})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(-r, -r, 2 * r, 2 * r);
    ctx.restore();
  };
  // Large, light variations.
  for (let i = 0; i < 70; i++) soft((rnd() - 0.5) * 60, (rnd() - 0.5) * 60, 3 + rnd() * 6, pick(rnd, ['222,218,208', '182,184,186', '200,192,178']), 0.22);
  // Paths worn by feet and wheelbarrows, from the unloading zone to the sorting side and the landfill.
  ctx.lineCap = 'round';
  for (const [x0, z0, x1, z1] of SCENERY.ground.wornPaths) {
    for (let i = 0; i < 26; i++) {
      const t = rnd();
      soft(x0 + (x1 - x0) * t + (rnd() - 0.5) * 1.6, z0 + (z1 - z0) * t + (rnd() - 0.5) * 1.6, 1 + rnd() * 1.3, '138,130,118', 0.13);
    }
  }

  // Footpath: a green carpet.
  const c = SCENERY.ground.crossing, o = WORLD.office, r = WORLD.road;
  ctx.fillStyle = 'rgba(96,170,112,0.62)';
  const wx = c.x - c.width / 2, fz0 = r.z + r.width / 2 + 0.15, fz1 = o.z - o.d / 2 - 0.12;
  ctx.fillRect(wx, fz0, c.width, fz1 - fz0);
  ctx.fillRect(wx + c.width, fz1 - c.pathW, o.x + o.door.offsetX - 0.95 - wx - c.width, c.pathW);
  ctx.fillRect(wx, c.northZ, c.width, r.z - r.width / 2 - 0.15 - c.northZ);

  // Tire marks: two dark bands following what the vehicles do (drive past, back up a quarter turn, leave).
  const tires = (draw: (off: number) => void, a: number, gauge = 0.8) => {
    for (const s of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        ctx.strokeStyle = `rgba(62,60,62,${a * (0.5 + rnd() * 0.5)})`;
        ctx.lineWidth = 0.1 + rnd() * 0.16;
        ctx.beginPath();
        draw(s * gauge + (rnd() - 0.5) * 0.4);
        ctx.stroke();
      }
    }
  };
  ctx.lineCap = 'butt';
  tires((off) => {
    const g = WORLD.gates, R = r.cornerR;
    ctx.moveTo(g.entryX + off, H);
    ctx.lineTo(g.entryX + off, r.z + R);
    ctx.arc(g.entryX - R, r.z + R, R + off, 0, -Math.PI / 2, true);
    ctx.lineTo(g.exitX + R, r.z - off);
    ctx.arc(g.exitX + R, r.z + R, R + off, -Math.PI / 2, Math.PI, true);
    ctx.lineTo(g.exitX - off, H);
  }, 0.2);
  const bay = (x: number, zEnd: number, R: number, a: number) => tires((off) => {
    ctx.moveTo(x - R, r.z + off);
    ctx.arc(x - R, r.z - R, R + off, Math.PI / 2, 0, true);
    ctx.lineTo(x + off, zEnd);
  }, a);
  const u = WORLD.unloadingZone;
  for (const j of [-0.5, 0, 0.45]) bay(u.x + j, u.z + u.d / 2 + 0.5, WORLD.traffic.zoneTurnR, 0.3);
  for (const p of WORLD.dropPads.pads.slice(0, 2)) bay(p.x, p.z + 2.6, WORLD.dropPads.reverseR, 0.26);

  // Oil where vehicles stop, rust near the landfill, scuffs in the zone.
  const splat = (x: number, z: number, s: number, rgb: string, a: number) => {
    for (let i = 0; i < 9; i++) soft(x + (rnd() - 0.5) * s, z + (rnd() - 0.5) * s, s * (0.12 + rnd() * 0.34), rgb, a, 0.6 + rnd() * 0.4);
  };
  for (const s of SCENERY.ground.oil) splat(s.x, s.z, s.s, '52,48,50', 0.26);
  for (const s of SCENERY.ground.rust) splat(s.x, s.z, s.s, '158,102,66', 0.16);
  for (let i = 0; i < 46; i++) {
    const x = u.x + (rnd() - 0.5) * u.w * 0.9, z = u.z + (rnd() - 0.5) * u.d * 0.85, a = rnd() * 6.3, l = 0.3 + rnd() * 1.1;
    ctx.strokeStyle = `rgba(${pick(rnd, ['92,86,80', '236,232,224'])},${0.2 + rnd() * 0.25})`;
    ctx.lineWidth = 0.03 + rnd() * 0.05;
    ctx.beginPath();
    ctx.moveTo(x, z);
    ctx.quadraticCurveTo(x + Math.cos(a) * l * 0.5, z + Math.sin(a) * l * 0.5 + 0.1, x + Math.cos(a) * l, z + Math.sin(a) * l);
    ctx.stroke();
  }

  // Drains: a line of grates, and manhole covers.
  for (const d of SCENERY.ground.drains) {
    ctx.fillStyle = 'rgba(96,98,102,0.9)';
    ctx.fillRect(d.x0, d.z - 0.17, d.x1 - d.x0, 0.34);
    ctx.fillStyle = 'rgba(28,28,30,0.95)';
    for (let x = d.x0 + 0.06; x < d.x1 - 0.06; x += 0.13) ctx.fillRect(x, d.z - 0.11, 0.06, 0.22);
    for (let x = d.x0; x < d.x1; x += 2.2) soft(x, d.z, 0.8 + rnd() * 0.6, '92,88,82', 0.2, 0.5);
  }
  for (const m of SCENERY.ground.manholes) {
    ctx.fillStyle = 'rgba(70,72,76,0.95)';
    ctx.beginPath();
    ctx.arc(m.x, m.z, 0.42, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = 'rgba(116,118,122,0.95)';
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) if (Math.hypot(i, j) < 3.3) ctx.fillRect(m.x + i * 0.105 - 0.035, m.z + j * 0.105 - 0.035, 0.07, 0.07);
    ctx.strokeStyle = 'rgba(30,30,32,0.9)';
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.arc(m.x, m.z, 0.44, 0, 6.3);
    ctx.stroke();
  }
  // Repairs: patches of another concrete with sealed edges.
  for (const r of SCENERY.ground.patches) {
    ctx.fillStyle = `rgba(${r.dark ? '136,136,140' : '232,228,220'},0.55)`;
    ctx.fillRect(r.x, r.z, r.w, r.d);
    ctx.strokeStyle = 'rgba(64,62,62,0.75)';
    ctx.lineWidth = 0.06;
    ctx.strokeRect(r.x, r.z, r.w, r.d);
  }

  // Hairline cracks.
  for (let i = 0; i < 26; i++) {
    let x = (rnd() - 0.5) * 56, z = (rnd() - 0.5) * 56, a = rnd() * 6.3;
    ctx.strokeStyle = 'rgba(70,66,62,0.5)';
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    ctx.moveTo(x, z);
    for (let k = 0; k < 9; k++) {
      a += (rnd() - 0.5) * 1.3;
      x += Math.cos(a) * 0.35;
      z += Math.sin(a) * 0.35;
      ctx.lineTo(x, z);
    }
    ctx.stroke();
  }

  // Moss and earth creeping in from the fence, with an uneven edge.
  const n = valueNoise(SCENERY.seed, 64);
  for (let t = -H; t < H; t += 0.22) {
    const d = 0.35 + 1.5 * n(t * 0.55 + 20, 3) ** 2;
    for (const [x, z, k] of [[t, -H, 1], [-H, t, 7], [H, t, 13], [t, H, 19]]) {
      const w = d * (0.6 + 0.8 * n(t * 1.7 + 9, k));
      if (z === H && Math.min(Math.abs(x - WORLD.gates.entryX), Math.abs(x - WORLD.gates.exitX)) < 3) continue;
      soft(x, z, w, pick(rnd, ['112,120,70', '124,108,80', '96,112,62']), 0.36);
    }
  }
}
