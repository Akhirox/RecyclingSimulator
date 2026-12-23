import * as THREE from 'three';
import { VEHICLE_LOOK } from '../data/vehicles';
import type { ItemId } from '../data/items';
import { shade, tint, type Ink, type Sculpt } from '../render/sculpt';
import type { V2, V3 } from '../render/geometry';
import { framed, furnish, headlight, hollow, inset, leaning, Model, openTop, person, shape as cached, type Crew } from './vehicleCabin';
import { cabinCharms, rearStickers } from './vehicleCharms';
import { LoadHeap } from './vehicleLoads';
import {
  archLip, ball, BODY_Y, bodyPaint, extrude, Follower, INSIDE, lathe, numberPlate, pick, rod, slice, softBox, T, taper, torus, TRIM, truckPaint, tube,
  withArches, type WheelRef,
} from './vehicleParts';

/** Light goods vehicles (GDD § 4.1): pickup, flatbed truck, cargo tricycle. Open: their load is seen on the road. */

const DEG = Math.PI / 180;
/** Share of a moving part's full travel, from its angle (rad). */
const opened = (angle: number, fullDeg: number) => THREE.MathUtils.clamp(Math.abs(angle) / (fullDeg * DEG), 0, 1);

// ---------- pickup ----------

/** `hatch` is only an angle here (the vehicle's own convention): the tailgate, hinged at its foot, follows it down. */
export function pickup(s: Sculpt, g: Sculpt, body: THREE.Group, L: number, W: number, color: number, crew: Crew, onShow: ItemId[]): { hatch: THREE.Group; wheelsZ: number[] } {
  const paint = bodyPaint(color), dk = shade(paint, 0.72), zf = L / 2, zr = -L / 2;
  const wz = [zf - 0.95, zr + 1.12], belt = 1.14, h = 1.74, k = 0.24, split = -0.42;
  const rb = split + 0.05, rt = split + 0.09, ft = 0.2, fb = 0.93, hw = W / 2 - 0.09;
  const at = (y: number) => 1 - Math.max(0, y - belt) * k;
  // Nose and doors; the cabin's hollow; the roof.
  s.add(cached('pickup body', () => openTop(slice(withArches(split, zf, 0.42, [wz[0]], 0.47, [
    [split, belt - 0.02], [split + 0.04, belt], [0.84, belt + 0.01], [0.98, belt + 0.02], [1.95, 1.09], [2.3, 1.02], [2.48, 0.86], [2.5, 0.55],
  ]), W, 0.08), (z, y) => y > belt - 0.03 && z > split + 0.05 && z < 0.86)), paint);
  hollow(s, [[split + 0.07, belt], [split + 0.08, 0.56], [0.82, 0.56], [0.84, belt + 0.01]], W / 2 - 0.085);
  const free = furnish(s, {
    seat: [0.42, 0.6, -0.02], wheel: { y: 1.11, z: 0.45, r: 0.19, tiltDeg: 24 }, crew: 'van', size: 1.02,
    dash: { hw: W / 2 - 0.1, profile: [[0.56, 0.8], [0.88, 0.76], [0.88, belt + 0.02], [0.68, belt], [0.55, 1.07]], hood: [belt + 0.03, 0.62] },
  }, crew);
  s.add(cached('pickup roof', () => taper(slice([[rt - 0.05, h - 0.09], [rt - 0.02, h - 0.01], [rt + 0.12, h + 0.03], [ft - 0.16, h + 0.03], [ft + 0.05, h - 0.04], [ft + 0.1, h - 0.09]], hw * 2 + 0.03, 0.035), belt, k)), paint);
  const yb = belt - 0.03, yt = h - 0.06, y0 = belt + 0.02, y1 = h - 0.1;
  const front = (y: number) => fb + ((ft - fb) * (y - yb)) / (yt - yb);
  // Bed: floor, headboard, ribbed sides cut around the wheels, wheel boxes.
  const zb0 = zr + 0.05, len = split - zb0, zm = (split + zb0) / 2;
  const liner = tint('iron', 0x3a3d42, { rough: 0.85, metal: 0.05, wear: -0.5 });
  s.box(liner, W - 0.16, 0.05, len, [0, 0.7, zm]);
  for (let i = 0; i < 7; i++) s.box(shade(liner, 1.25), 0.05, 0.012, len - 0.1, [-0.66 + i * 0.22, 0.729, zm]);
  s.box(paint, W - 0.1, 0.42, 0.05, [0, 0.92, split - 0.03]);
  s.box(TRIM, W - 0.5, 0.22, len, [0, 0.56, zm]);
  const side = () => slice(withArches(zr, split + 0.03, 0.42, [wz[1]], 0.47, [[zr, 1.12], [split + 0.03, 1.12]]), 0.1, 0.025);
  s.sides((e) => {
    s.add(cached('pickup bed side', side), paint, [e * (W / 2 - 0.05), 0, 0]);
    s.box(liner, 0.2, 0.3, 1.0, [e * (W / 2 - 0.19), 0.84, wz[1]], [0, 0, 0], 0.04);
    s.box(TRIM, 0.13, 0.03, len + 0.1, [e * (W / 2 - 0.05), 1.13, zm], [0, 0, 0], 0.01);
    for (const z of [split - 0.35, zr + 0.3]) s.rod('steelLight', 0.012, 0.09, [e * (W / 2 - 0.12), 1.06, z], [90, 0, 0], 6);
    // Side window, pillar, door seams, handle, mirror.
    framed(`pickup door ${e}`, s, g, paint, [[rb - 0.02, yb], [fb - 0.02, yb], [ft - 0.02, yt], [rt - 0.02, yt]],
      [[[rb + 0.1, y0], [front(y0) - 0.12, y0], [front(y1) - 0.1, y1], [rb + 0.12, y1]]], (z, y, d) => [e * (hw * at(y) + 0.006 + d), y, z]);
    s.bar(paint, [e * (hw * at(belt) - 0.03), belt - 0.02, fb - 0.03], [e * (hw * at(yt) - 0.03), yt, ft - 0.02], 0.036, 8);
    for (const z of [0.88, split + 0.08]) s.box(dk, 0.012, 0.52, 0.018, [e * (W / 2 - 0.001), 0.86, z]);
    s.box(dk, 0.012, 0.018, 1.22, [e * (W / 2 - 0.001), 0.6, 0.27]);
    s.box('chrome', 0.03, 0.03, 0.16, [e * (W / 2 + 0.005), 1.03, -0.12]);
    s.box(TRIM, 0.13, 0.03, 0.05, [e * (W / 2 - 0.02), 1.19, 0.76]);
    s.add(softBox(0.11, 0.18, 0.13, 0.04), TRIM, [e * (W / 2 + 0.09), 1.25, 0.77]);
    s.box('chrome', 0.085, 0.14, 0.01, [e * (W / 2 + 0.09), 1.25, 0.7]);
    // Step, arches, lights.
    s.add(tube([[e * (W / 2 + 0.02), 0.36, -0.3], [e * (W / 2 + 0.05), 0.33, -0.2], [e * (W / 2 + 0.05), 0.33, 0.85], [e * (W / 2 + 0.02), 0.36, 0.95]], 0.034, 7), TRIM);
    for (const z of wz) s.add(archLip(0.462, 0.04), TRIM, [e * (W / 2 - 0.01), 0.4, z]);
    s.add(softBox(0.36, 0.2, 0.12, 0.04), INSIDE, [e * 0.7, 0.86, zf - 0.03]);
    headlight(s, g, [e * 0.75, 0.865, zf + 0.045], 0.08);
    s.box('amber', 0.075, 0.12, 0.05, [e * 0.59, 0.865, zf + 0.02]);
    s.box('tail', 0.05, 0.3, 0.07, [e * (W / 2 - 0.045), 0.92, zr - 0.012]);
    s.box('amber', 0.05, 0.08, 0.072, [e * (W / 2 - 0.045), 0.73, zr - 0.012]);
    s.rod('lamp', 0.045, 0.03, [e * 0.62, 0.5, zf + 0.13], [90, 0, 0], 12);
  });
  // Windscreen and rear window.
  const ws = leaning([fb, belt], [ft, h - 0.06], 1), w0 = hw * at(belt) - 0.035, w1 = hw * at(h - 0.06) - 0.035;
  const screen: V2[] = [[-w0, 0], [w0, 0], [w1, ws.len], [-w1, ws.len]];
  framed('pickup screen', s, g, paint, screen, [inset(screen, 0.03)], ws.map, 0.03, 0.026, 0.06);
  const back = leaning([rb - 0.05, belt - 0.03], [rt - 0.04, h - 0.05], -1), b0 = hw - 0.03, b1 = hw * at(h) - 0.04;
  framed('pickup rear', s, g, paint, [[-b0, 0], [b0, 0], [b1, back.len], [-b1, back.len]], [[[-b0 + 0.13, 0.1], [b0 - 0.13, 0.1], [b1 - 0.13, back.len - 0.08], [-b1 + 0.13, back.len - 0.08]]], back.map, 0.04);
  // Face: wide grille, bumper with its tow hooks, plate; rear bumper.
  s.add(softBox(0.98, 0.24, 0.08, 0.03), INSIDE, [0, 0.85, zf + 0.0]);
  for (let i = 0; i < 3; i++) s.box(i === 1 ? paint : 'chrome', 0.94, i === 1 ? 0.05 : 0.02, 0.03, [0, 0.77 + i * 0.08, zf + 0.04]);
  s.add(softBox(W + 0.04, 0.22, 0.24, 0.06), TRIM, [0, 0.52, zf + 0.01]);
  s.sides((e) => s.add(torus(0.035, 0.012, 9, 5, Math.PI), tint('white', 0xd9342b), [e * 0.36, 0.44, zf + 0.125], [90, 0, 0]));
  numberPlate(s, 0.55, zf + 0.135, 1);
  s.box('chrome', W - 0.1, 0.12, 0.12, [0, 0.47, zr - 0.05], [0, 0, 0], 0.03);
  numberPlate(s, 0.47, zr - 0.115, -1, 0.44);
  s.sides((e) => s.bar('black', ws.map(e * 0.32 + 0.1, 0.02, 0.02), ws.map(e * 0.32 - 0.28, 0.12, 0.012), 0.009, 4));
  // What its owner added: a roll bar with lamps, a rack for long things, or nothing.
  const extra = pick(['bar', 'bar', 'rack', 'none'] as const);
  if (extra === 'bar') {
    s.add(tube([[-0.82, 1.1, split - 0.18], [-0.8, 1.62, split - 0.14], [-0.66, 1.8, split - 0.12], [0.66, 1.8, split - 0.12], [0.8, 1.62, split - 0.14], [0.82, 1.1, split - 0.18]], 0.036, 8), 'chrome');
    s.sides((e) => s.bar('chrome', [e * 0.8, 1.6, split - 0.14], [e * 0.83, 1.14, split - 0.75], 0.03, 7));
    for (const x of [-0.45, -0.15, 0.15, 0.45]) { s.rod('black', 0.075, 0.07, [x, 1.9, split - 0.11], [90, 0, 0], 12); s.rod('amber', 0.062, 0.02, [x, 1.9, split - 0.066], [90, 0, 0], 12); }
  } else if (extra === 'rack') {
    for (const z of [split - 0.12, zr + 0.14]) {
      s.sides((e) => s.box('iron', 0.05, 0.78, 0.05, [e * (W / 2 - 0.06), 1.5, z]));
      s.box('iron', W - 0.06, 0.05, 0.05, [0, 1.88, z]);
    }
    s.sides((e) => s.box('iron', 0.045, 0.045, len + 0.4, [e * (W / 2 - 0.06), 1.92, zm + 0.1]));
  }
  if (Math.random() < 0.5) s.bar('black', [-0.7, 1.12, 0.98], [-0.72, 1.95, 0.85], 0.007, 4);
  cabinCharms(s, { dash: [-0.3, belt + 0.02, 0.74], mirror: ws.map(0, ws.len * 0.84, -0.08), seat: free ? [-0.42, 0.6, -0.02] : null });

  // Tailgate.
  const hatch = new THREE.Group();
  const gate = new Follower((o) => { o.rotation.x = -opened(hatch.rotation.x, T().hatchAngleDeg) * 88 * DEG; });
  const t = new Model();
  t.box(paint, W - 0.22, 0.4, 0.06, [0, 0.2, 0], [0, 0, 0], 0.015);
  t.box(dk, W - 0.6, 0.2, 0.012, [0, 0.2, -0.031]);
  t.box('chrome', 0.2, 0.05, 0.02, [0, 0.31, -0.035]);
  t.box(TRIM, W - 0.24, 0.025, 0.08, [0, 0.405, 0]);
  rearStickers(t, 0.42, 0.2, -0.039, 0.15);
  gate.position.set(0, 0.72 - BODY_Y, zr + 0.03);
  gate.add(t.mesh());
  body.add(gate);
  if (onShow.length > 0) body.add(new LoadHeap(onShow, { w: 1.5, l: len - 0.1, h: 1.5 }, [0, 0.735 - BODY_Y, zm], () => opened(hatch.rotation.x, T().hatchAngleDeg)));
  return { hatch, wheelsZ: wz };
}

// ---------- flatbed truck ----------

export function flatbed(s: Sculpt, g: Sculpt, body: THREE.Group, L: number, W: number, crew: Crew, onShow: ItemId[]): { bed: THREE.Group; wheelsZ: number[] } {
  const look = pick(VEHICLE_LOOK.flatFleets), paint = truckPaint(look.cab), dk = shade(paint, 0.7), band = tint('white', look.stripe);
  const zf = L / 2, zr = -L / 2, zc = zf - 1.62, zw = zc + 0.22, belt = 1.42, top = 2.26;
  const wz = [zf - 0.82, zr + 1.25], half = (y: number) => (W / 2) * (1 - Math.max(0, y - 1.35) * 0.09);
  // Chassis, axles, rear mudguards.
  s.sides((e) => s.box(TRIM, 0.14, 0.2, L - 0.4, [e * 0.42, 0.62, -0.05]));
  for (const z of [zr + 0.3, -0.4, 0.9]) s.box(TRIM, 0.9, 0.1, 0.12, [0, 0.62, z]);
  for (const z of wz) s.rod('iron', 0.07, W - 0.6, [0, 0.42, z], [0, 0, 90], 8);
  // Cab over the engine.
  s.add(cached('flat cab', () => openTop(taper(slice(withArches(zc, zf, 0.5, [wz[0]], 0.5, [
    [zc, 2.1], [zc + 0.1, top], [zw, top], [zw, belt], [zf - 0.22, belt], [zf - 0.1, belt], [zf + 0.01, 1.2], [zf + 0.02, 0.6],
  ]), W, 0.1), 1.35, 0.09), (z, y) => Math.abs(y - belt) < 0.03 && z > zw - 0.01 && z < zf - 0.21)), paint);
  s.add(cached('flat roof', () => taper(slice([[zc + 0.05, 2.0], [zf - 0.4, 2.0], [zf - 0.47, 2.13], [zf - 0.68, top], [zc + 0.1, top]], W, 0.1), 1.35, 0.09)), paint);
  s.box(tint('black', VEHICLE_LOOK.cabin.trim, { rough: 0.9, glow: VEHICLE_LOOK.cabin.glow }), W - 0.24, 1.0, 0.03, [0, 1.66, zw + 0.012]);
  hollow(s, [[zw, belt], [zw + 0.01, 0.95], [zf - 0.23, 0.95], [zf - 0.22, belt]], W / 2 - 0.11);
  const free = furnish(s, {
    seat: [0.5, 1.06, zf - 0.98], wheel: { y: 1.53, z: zf - 0.55, r: 0.2, tiltDeg: 38 }, crew: 'truck', size: 1.02,
    dash: { hw: W / 2 - 0.12, profile: [[zf - 0.42, 1.1], [zf - 0.18, 1.1], [zf - 0.18, belt + 0.02], [zf - 0.33, belt + 0.03], [zf - 0.44, belt - 0.05]], hood: [belt + 0.05, zf - 0.34] },
  }, crew);
  const P0: V2 = [zf - 0.095, belt - 0.01], P1: V2 = [zf - 0.42, 2.06];
  const ws = leaning(P0, P1, 1), w0 = half(P0[1]) - 0.055, w1 = half(P1[1]) - 0.055;
  const screen: V2[] = [[-w0, 0], [w0, 0], [w1, ws.len], [-w1, ws.len]];
  framed('flat screen', s, g, paint, screen, [inset(screen, 0.045)], ws.map, 0.035, 0.032, 0.08);
  const zAt = (y: number) => P0[0] + ((P1[0] - P0[0]) * (y - P0[1])) / (P1[1] - P0[1]);
  s.sides((e) => {
    const x = W / 2;
    framed(`flat door ${e}`, s, g, paint, [[zc + 0.1, 1.36], [zAt(1.36) - 0.04, 1.36], [zAt(2.14) - 0.04, 2.14], [zc + 0.1, 2.14]],
      [[[zc + 0.42, 1.47], [zAt(1.47) - 0.13, 1.47], [zAt(2.0) - 0.12, 2.0], [zc + 0.42, 2.0]]], (z, y, d) => [e * (half(y) + 0.008 + d), y, z], 0.05, 0.016, 0.07);
    s.bar(paint, [e * (half(belt) - 0.055), belt - 0.03, P0[0] - 0.045], [e * (half(2.08) - 0.055), 2.08, P1[0] - 0.045], 0.05, 9);
    for (const z of [zc + 0.34, zf - 0.3]) s.box(dk, 0.014, 0.42, 0.02, [e * (x - 0.002), 1.18, z]);
    s.box(band, 0.014, 0.13, 1.5, [e * (x + 0.001), 1.12, zf - 0.84]);
    s.box('chrome', 0.035, 0.035, 0.17, [e * (x + 0.01), 1.3, zc + 0.52]);
    s.box('iron', 0.16, 0.05, 0.36, [e * (x - 0.09), 0.5, zc + 0.24]);
    s.add(tube([[e * (x - 0.1), 2.02, zf - 0.48], [e * (x + 0.2), 2.0, zf - 0.3], [e * (x + 0.2), 1.5, zf - 0.3], [e * (x - 0.04), 1.44, zf - 0.34]], 0.014, 5), 'black');
    s.add(softBox(0.2, 0.38, 0.1, 0.04), 'black', [e * (x + 0.21), 1.76, zf - 0.3]);
    s.box('chrome', 0.15, 0.32, 0.01, [e * (x + 0.21), 1.76, zf - 0.355]);
    s.add(archLip(0.5, 0.03), TRIM, [e * (x - 0.015), 0.48, wz[0]]);
    s.add(softBox(0.42, 0.24, 0.12, 0.06), INSIDE, [e * (x - 0.3), 0.86, zf + 0.0]);
    headlight(s, g, [e * (x - 0.22), 0.86, zf + 0.085], 0.095);
    s.box('amber', 0.1, 0.13, 0.06, [e * (x - 0.42), 0.86, zf + 0.045]);
    s.box('tail', 0.26, 0.12, 0.05, [e * (x - 0.24), 0.66, zr + 0.06]);
    s.box('amber', 0.08, 0.12, 0.052, [e * (x - 0.15), 0.66, zr + 0.06]);
    s.add(extrude([[-0.52, -0.02], [-0.44, 0.1], [-0.28, 0.15], [0.28, 0.15], [0.44, 0.1], [0.52, -0.02], [0.49, -0.02], [0.41, 0.075], [0.27, 0.12], [-0.27, 0.12], [-0.41, 0.075], [-0.49, -0.02]], 0.3, 0.005), TRIM, [e * (x - 0.18), 0.73, wz[1]], [0, -90, 0]);
    s.box('rubber', 0.28, 0.3, 0.016, [e * (x - 0.18), 0.48, wz[1] - 0.54]);
  });
  s.add(softBox(W * 0.5, 0.3, 0.06, 0.03), INSIDE, [0, 0.95, zf + 0.015]);
  for (let i = 0; i < 3; i++) s.box('chrome', W * 0.46, 0.024, 0.04, [0, 0.87 + i * 0.08, zf + 0.04]);
  s.rod(band, 0.075, 0.03, [0, 1.24, zf + 0.0], [80, 0, 0], 16);
  s.add(softBox(W + 0.04, 0.24, 0.26, 0.07), 'iron', [0, 0.56, zf - 0.0]);
  numberPlate(s, 0.57, zf + 0.135, 1);
  numberPlate(s, 0.62, zr + 0.09, -1, 0.44);
  s.sides((e) => s.bar('black', ws.map(e * 0.36 + 0.12, 0.03, 0.025), ws.map(e * 0.36 - 0.36, 0.13, 0.012), 0.011, 4));
  s.add(rod(0.2, 0.75, 14, 0.04), 'aluDark', [W / 2 - 0.3, 0.6, zc - 0.55], [90, 0, 0]);
  s.box(tint('white', look.cab, { wear: 0.4 }), 0.34, 0.32, 0.7, [-W / 2 + 0.28, 0.62, zc - 0.55], [0, 0, 0], 0.02);
  s.box('steelLight', 0.012, 0.05, 0.12, [-W / 2 + 0.105, 0.66, zc - 0.55]);
  // Roof: beacon, or a sign with the firm's emblem.
  if (Math.random() < 0.5) { s.rod('black', 0.095, 0.03, [0, top + 0.015, zc + 0.5], [0, 0, 0], 12); s.add(lathe([[0.08, 0], [0.076, 0.08], [0.045, 0.12], [0, 0.13]], 12), 'amber', [0, top + 0.03, zc + 0.5]); }
  else { s.add(softBox(1.1, 0.24, 0.12, 0.05), band, [0, top + 0.13, zc + 0.62]); for (let i = 0; i < 5; i++) s.box(paint, 0.12, 0.05, 0.02, [-0.36 + i * 0.18, top + 0.13, zc + 0.68]); }
  cabinCharms(s, { dash: [-0.32, belt + 0.04, zf - 0.34], mirror: ws.map(0, ws.len * 0.84, -0.08), seat: free ? [-0.5, 1.06, zf - 0.98] : null });

  // Tipping deck: planks, dropsides with their latches, headboard rack, tailboard hung from the top.
  const len = L - 1.84, bed = new THREE.Group(), b = new Model();
  bed.position.set(0, 0.86, zr);
  const board = tint('alu', 0xcfd6dc, { rough: 0.4, metal: 0.35 }), post = tint('white', look.bed, { rough: 0.5, metal: 0.1, wear: 0.3 });
  for (let i = 0; i < 9; i++) b.box(shade('wood', i % 2 ? 1 : 0.86), W / 9 - 0.008, 0.045, len - 0.04, [-W / 2 + W / 18 + (i * W) / 9, 0.05, len / 2]);
  b.box(post, W, 0.07, len, [0, 0.0, len / 2]);
  b.sides((e) => {
    b.box(TRIM, 0.12, 0.12, len - 0.1, [e * 0.42, -0.08, len / 2]);
    for (const y of [0.16, 0.29, 0.42]) b.box(board, 0.035, 0.115, len - 0.08, [e * (W / 2 - 0.02), y, len / 2], [0, 0, 0], 0.01);
    for (const z of [0.04, len / 2, len - 0.04]) {
      b.box(post, 0.06, 0.5, 0.08, [e * (W / 2 - 0.02), 0.24, z]);
      b.box('steelLight', 0.03, 0.1, 0.035, [e * (W / 2 + 0.02), 0.34, z]);
    }
    for (let i = 0; i < 4; i++) b.box(i % 2 ? 'white' : tint('white', 0xd9342b), 0.012, 0.05, 0.24, [e * (W / 2 + 0.004), 0.0, len * 0.14 + i * len * 0.24]);
  });
  b.box(board, W - 0.06, 0.42, 0.04, [0, 0.29, len - 0.03]);
  b.sides((e) => b.box(post, 0.06, 0.95, 0.06, [e * (W / 2 - 0.12), 0.5, len + 0.0]));
  for (const y of [0.7, 0.95]) b.box(post, W - 0.2, 0.045, 0.045, [0, y, len + 0.0]);
  for (const x of [-0.5, 0, 0.5]) b.box(post, 0.035, 0.45, 0.035, [x, 0.74, len + 0.0]);
  bed.add(b.mesh());
  const gate = new Follower((o) => { o.rotation.x = -bed.rotation.x * VEHICLE_LOOK.tailgateSwing; });
  const t = new Model();
  for (const y of [-0.32, -0.19, -0.06]) t.box(board, W - 0.1, 0.115, 0.035, [0, y, 0], [0, 0, 0], 0.01);
  t.sides((e) => t.box('steelLight', 0.05, 0.09, 0.03, [e * (W / 2 - 0.18), -0.06, -0.03]));
  rearStickers(t, -0.5, -0.19, -0.021, 0.16);
  gate.position.set(0, 0.48, 0.02);
  gate.add(t.mesh());
  bed.add(gate);
  if (onShow.length > 0) bed.add(new LoadHeap(onShow, { w: W - 0.12, l: len - 0.15, h: 1.55 }, [0, 0.075, len / 2], () => opened(bed.rotation.x, T().tipAngleDeg)));
  // Ram under the deck, 1 m long along +Z before being stretched.
  const foot = new THREE.Vector3(0, 0.55 - BODY_Y, zc - 1.7), reach = zc - 0.9 - zr, end = new THREE.Vector3();
  const ram = new Follower((o) => {
    const a = bed.rotation.x;
    end.set(0, bed.position.y - 0.08 - Math.sin(a) * reach, bed.position.z + Math.cos(a) * reach).sub(foot);
    o.rotation.x = -Math.atan2(end.y, end.z);
    o.scale.z = end.length();
  });
  const r = new Model();
  r.rod(tint('white', 0xf2b632), 0.075, 0.5, [0, 0, 0.25], [90, 0, 0], 12, 0);
  r.rod('chrome', 0.05, 0.5, [0, 0, 0.75], [90, 0, 0], 12, 0);
  ram.position.copy(foot);
  ram.add(r.mesh());
  body.add(ram);
  return { bed, wheelsZ: wz };
}

// ---------- cargo tricycle ----------

/** Spoked wheel on the X axis. */
function cycleWheel(r: number): THREE.Mesh {
  const s = new Model();
  s.group([0, 0, 0], [0, 0, 90], () => {
    s.add(torus(r - 0.022, 0.022, 24, 6), 'rubber');
    s.add(torus(r - 0.05, 0.011, 24, 4), 'aluBright');
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2, b = a + (i % 2 ? 0.4 : -0.4), e = i % 2 ? 0.03 : -0.03;
      s.bar('steelLight', [Math.cos(b) * 0.025, e, Math.sin(b) * 0.025], [Math.cos(a) * (r - 0.05), 0, Math.sin(a) * (r - 0.05)], 0.0035, 3);
    }
    s.rod('steelLight', 0.026, 0.09, [0, 0, 0], [0, 0, 0], 9);
    s.box({ ...tint('amber', 0xffa21f), glow: 0.1 }, 0.06, 0.016, 0.03, [r * 0.55, 0, 0]);
  });
  return s.mesh();
}

/** A limb between two points, moved every frame: 1 m long along +Z before being stretched. */
function limb(ink: Ink, r0: number, r1: number): THREE.Mesh {
  const s = new Model();
  s.add(tube([[0, 0, 0], [0, 0, 1]], (k) => r0 + (r1 - r0) * k, 7), ink);
  return s.mesh();
}

export function cargoTrike(s: Sculpt, root: THREE.Group, body: THREE.Group, L: number, W: number, crew: Crew, onShow: ItemId[]): { bed: THREE.Group; wheels: WheelRef[]; wheelsZ: number[] } {
  const look = pick(VEHICLE_LOOK.trikes), ink = bodyPaint(look.frame), box = bodyPaint(look.box), r = 0.33;
  const zr = -L / 2, zFront = L / 2 - r - 0.01, zRear = zr + 0.45;
  // Wheels: the steered one with its fork, the two behind on their axle.
  const wheels: WheelRef[] = [], proto = cycleWheel(r);
  for (const [x, z] of [[0, zFront], [-W / 2 + 0.05, zRear], [W / 2 - 0.05, zRear]]) {
    const pivot = new THREE.Group(), spin = new THREE.Group();
    pivot.position.set(x, r, z);
    spin.add(wheels.length ? proto.clone() : proto);
    pivot.add(spin);
    root.add(pivot);
    wheels.push({ pivot, spin, r, front: x === 0 });
  }
  const f = new Model();
  f.sides((e) => f.add(tube([[e * 0.045, 0, 0], [e * 0.05, 0.33, -0.06], [e * 0.02, 0.42, -0.1], [0, 0.44, -0.11]], 0.014, 6), 'chrome'));
  f.add(archLip(r + 0.03, 0.011), ink, [0, 0, 0], [-24, 0, 0], [3, 1, 1]);
  wheels[0].pivot.add(f.mesh());
  // Frame, saddle, handlebar, basket, lamp, bell.
  const bb: V3 = [0, 0.4, 0.3], post: V3 = [0, 0.95, -0.02], headT: V3 = [0, 1.0, zFront - 0.2], headB: V3 = [0, 0.74, zFront - 0.1];
  s.add(tube([headB, [0, 0.5, 0.62], bb], 0.027, 8, 3), ink);
  s.bar(ink, bb, post, 0.024, 8);
  s.bar(ink, [0, 0.72, 0.13], [0, 0.86, zFront - 0.15], 0.02, 8);
  s.bar(shade(ink, 0.75), headB, headT, 0.032, 9);
  s.sides((e) => {
    s.add(tube([[e * 0.03, 0.4, 0.28], [e * 0.2, 0.4, 0.0], [e * 0.34, 0.42, zRear + 0.1], [e * 0.34, 0.42, zr + 0.06]], 0.018, 6), ink);
    s.add(archLip(r + 0.035, 0.011), shade(box, 0.8), [e * (W / 2 - 0.05), r, zRear], [-20, 0, 0], [4, 1, 1]);
    s.add(tube([[0, 1.16, zFront - 0.27], [e * 0.16, 1.24, zFront - 0.3], [e * 0.25, 1.22, zFront - 0.48]], 0.014, 7, 3), 'chrome');
    s.bar('rubber', [e * 0.242, 1.222, zFront - 0.42], [e * 0.256, 1.218, zFront - 0.53], 0.019, 7);
    s.box('tail', 0.07, 0.05, 0.03, [e * 0.36, 0.44, zr + 0.035]);
  });
  s.rod('steelLight', 0.018, W - 0.14, [0, r, zRear], [0, 0, 90], 8);
  s.bar('chrome', headT, [0, 1.16, zFront - 0.27], 0.016, 7);
  s.add(softBox(0.2, 0.06, 0.28, 0.028, [1, 1, 3], (p) => { p.x *= p.z > 0 ? 1 - p.z * 4.6 : 1; }), tint('rubber', 0x6a4630), [0, 0.985, -0.03]);
  s.rod('chrome', 0.05, 0.07, [0, 1.0, zFront + 0.0], [90, 0, 0], 12);
  s.rod('lamp', 0.043, 0.01, [0, 1.0, zFront + 0.038], [90, 0, 0], 12);
  s.add(ball(0.026, 1), 'chrome', [-0.13, 1.255, zFront - 0.3]);
  s.bar('steelLight', [0, 0.43, 0.3], [0.04, 0.36, zRear], 0.006, 4);
  const basket = Math.random() < 0.5;
  if (basket) {
    s.box('wood', 0.34, 0.02, 0.24, [0, 1.06, zFront + 0.0]);
    s.sides((e) => { s.box('wood', 0.02, 0.17, 0.24, [e * 0.17, 1.14, zFront]); s.box('wood', 0.34, 0.17, 0.02, [0, 1.14, zFront + e * 0.12]); });
    s.add(ball(0.07, 1), tint('cream', 0x7fae5a), [-0.06, 1.23, zFront]);
    s.rod(tint('cream', 0xe0b070), 0.032, 0.36, [0.08, 1.27, zFront], [18, 0, 12], 8);
  }

  // The rider, legs turning with the wheels.
  if (crew !== 'empty') {
    let trousers: Ink = 'iron';
    const hip: V3 = [0, 1.0, -0.02];
    s.group(hip, [6, 0, 0], () => { trousers = person(s, VEHICLE_LOOK.people.vestChance.van, { y: 0.286, z: 0.398, r: 0.285, tiltDeg: 90 }, false).trousers; });
    const UP = 0.43, LOW = 0.46, crank = 0.12;
    const legs = [-1, 1].map((e) => {
      const thigh = limb(trousers, 0.075, 0.056), shin = limb(trousers, 0.054, 0.04), shoe = new Model();
      shoe.add(softBox(0.085, 0.07, 0.22, 0.03), tint('cream', 0x4a3a30), [0, 0.035, 0.04]);
      shoe.box('rubber', 0.1, 0.02, 0.09, [0, -0.012, 0.03]);
      return { e, thigh, shin, foot: shoe.mesh() };
    });
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), to = new THREE.Vector3(0, 0, 1), dir = new THREE.Vector3();
    const stretch = (m: THREE.Object3D, p: THREE.Vector3, q: THREE.Vector3) => {
      dir.subVectors(q, p);
      m.position.copy(p);
      m.scale.set(1, 1, dir.length());
      m.quaternion.setFromUnitVectors(to, dir.normalize());
    };
    const arms = new Model();
    arms.rod('steelLight', 0.016, 0.2, [0, 0, 0], [0, 0, 90], 8);
    arms.sides((e) => arms.box('steelLight', 0.014, crank, 0.024, [e * 0.075, (-e * crank) / 2, 0]));
    arms.add(torus(0.085, 0.008, 18, 4), 'steelDark', [0.045, 0, 0], [0, 0, 90]);
    const cranks = arms.mesh();
    const pedals = new Follower(() => {
      const turn = wheels[1].spin.rotation.x * 0.55;
      cranks.rotation.x = turn;
      for (const l of legs) {
        // Knee from the two lengths, always bending forward.
        b.set(l.e * 0.115, bb[1] - BODY_Y - l.e * Math.cos(turn) * crank + 0.075, bb[2] - l.e * Math.sin(turn) * crank - 0.03);
        a.set(l.e * 0.09, hip[1] - BODY_Y + 0.06, hip[2] + 0.06);
        const dy = b.y - a.y, dz = b.z - a.z, d = Math.min(Math.hypot(dy, dz), UP + LOW - 0.002), k = (UP * UP - LOW * LOW + d * d) / (2 * d), h = Math.sqrt(Math.max(0, UP * UP - k * k));
        c.set(l.e * 0.13, a.y + (dy * k + dz * h) / d, a.z + (dz * k - dy * h) / d);
        stretch(l.thigh, a, c);
        stretch(l.shin, c, b);
        l.foot.position.set(l.e * 0.12, b.y - 0.055, b.z + 0.02);
      }
    });
    cranks.position.set(0, bb[1] - BODY_Y, bb[2]);
    pedals.add(cranks, ...legs.flatMap((l) => [l.thigh, l.shin, l.foot]));
    body.add(pedals);
  }

  // Box: painted planks, open top, an emblem; it tips over its rear edge.
  const bed = new THREE.Group(), b = new Model(), w = W - 0.24, l = 1.0, h = 0.46;
  bed.position.set(0, 0.5, zr + 0.06);
  b.box('wood', w, 0.03, l, [0, 0.015, l / 2]);
  b.sides((e) => {
    for (const y of [0.11, 0.245, 0.38]) b.box(shade(box, y === 0.245 ? 0.93 : 1), 0.026, 0.13, l, [e * (w / 2 - 0.013), y, l / 2], [0, 0, 0], 0.008);
    b.box(shade(box, 0.72), 0.045, 0.03, l + 0.03, [e * (w / 2 - 0.013), h, l / 2]);
    for (const z of [0.05, l - 0.05]) b.box('steelDark', 0.036, h, 0.035, [e * (w / 2 - 0.012), h / 2, z]);
    b.rod('cream', 0.15, 0.012, [e * (w / 2 + 0.003), 0.245, l / 2], [0, 0, 90], 20);
    b.add(extrude([[-0.02, -0.1], [0.02, -0.1], [0.02, -0.02], [0.09, 0.03], [0.075, 0.055], [0.02, 0.03], [0.055, 0.1], [-0.055, 0.1], [-0.02, 0.03], [-0.075, 0.055], [-0.09, 0.03], [-0.02, -0.02]], 0.008, 0), box, [e * (w / 2 + 0.011), 0.24, l / 2], [0, 90, 0]);
  });
  for (const y of [0.11, 0.245, 0.38]) b.box(shade(box, y === 0.245 ? 0.93 : 1), w - 0.05, 0.13, 0.026, [0, y, l - 0.013], [0, 0, 0], 0.008);
  b.box(shade(box, 0.72), w, 0.03, 0.045, [0, h, l - 0.013]);
  // A flag on a whip, so that the trucks see it.
  b.bar('white', [w / 2 - 0.04, 0.3, l - 0.05], [w / 2 - 0.02, 1.5, l - 0.12], 0.006, 5);
  b.add(extrude([[0, 0], [-0.24, 0.08], [0, 0.16]], 0.006, 0), 'amber', [w / 2 - 0.02, 1.34, l - 0.12], [0, 90, 0]);
  bed.add(b.mesh());
  const gate = new Follower((o) => { o.rotation.x = -bed.rotation.x * VEHICLE_LOOK.tailgateSwing; });
  const t = new Model();
  for (const y of [-0.35, -0.215, -0.08]) t.box(shade(box, y === -0.215 ? 0.93 : 1), w - 0.04, 0.13, 0.026, [0, y, 0], [0, 0, 0], 0.008);
  t.box({ ...tint('tail', 0xe0301e), glow: 0.25 }, 0.1, 0.05, 0.02, [0, -0.3, -0.02]);
  rearStickers(t, 0, -0.16, -0.016, 0.16);
  gate.position.set(0, h - 0.005, 0.013);
  gate.add(t.mesh());
  bed.add(gate);
  if (onShow.length > 0) bed.add(new LoadHeap(onShow, { w: w - 0.04, l: l - 0.06, h: 1.15 }, [0, 0.035, l / 2], () => opened(bed.rotation.x, T().tipAngleDeg)));
  return { bed, wheels, wheelsZ: [zFront, zRear] };
}

