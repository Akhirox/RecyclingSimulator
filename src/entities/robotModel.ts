import * as THREE from 'three';
import { sculpt, shade, tint, type Sculpt } from '../render/sculpt';
import { ball, extrude, lathe, softBox, torus, tube } from '../render/geometry';
import { ROBOT } from '../data/robots';

/** The sorting robot's model (GDD § 8.7); entities/robots.ts moves it. */

/** Arm: shoulder height above the ground, its offset forward of the robot's center, the two segments' lengths. */
export const SHOULDER_Y = 0.98;
export const SHOULDER_FWD = 0.12;
export const L1 = 0.85;
export const L2 = 0.85;
/** How far the mast comes down to drive under a belt (m). */
export const DUCK_M = 0.66;

export interface BotView {
  root: THREE.Group;
  turret: THREE.Group;
  /** Shortens as the turret comes down. */
  mast: THREE.Group;
  /** Light bars, front and back: the color of its job. */
  job: THREE.MeshStandardMaterial;
  upper: THREE.Group;
  fore: THREE.Group;
  wrist: THREE.Group;
  fingers: THREE.Mesh[];
  wheels: THREE.Mesh[];
  eyes: THREE.MeshStandardMaterial;
  /** Head on its neck: turns, nods and tilts on its own. */
  head: THREE.Group;
  /** The two eyes, resized and tilted to make faces. */
  eyeL: THREE.Mesh;
  eyeR: THREE.Mesh;
  mouth: THREE.Mesh;
  antenna: THREE.Group;
  /** Own clock (s), offset per robot so that they never move in step. */
  clock: number;
  /** Speed eased, for the antenna's whip and the body's pitch. */
  lag: number;
}


/** A small yellow robot: wheeled base, mast, a round head with a screen for a face, a two-segment arm. Forward is +X. */
export function buildBotView(): BotView {
  const C = ROBOT.colors;
  const body = tint('white', C.body, { rough: 0.32, metal: 0.12, wear: 0.12 });
  const deep = shade(body, 0.72), dark = tint('iron', C.dark, { rough: 0.7 }), metal = tint('steelLight', C.metal);
  const white = tint('white', 0xf6f1e2, { rough: 0.35 });
  const eyes = new THREE.MeshStandardMaterial({ color: C.eye, emissive: C.eye, emissiveIntensity: 1.6, roughness: 0.4 });
  const group = (parent: THREE.Object3D, x: number, y: number, z: number, fn?: (s: Sculpt) => void): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    if (fn) g.add(sculpt(fn));
    parent.add(g);
    return g;
  };
  const root = new THREE.Group();
  root.name = 'robot';
  // Base: a rounded tub over a dark skirt, bumpers, wheel arches, head lights, battery hatch, mast in its bellows.
  root.add(sculpt((s) => {
    s.add(softBox(0.9, 0.17, 0.6, 0.05), dark, [0, 0.2, 0]);
    s.add(softBox(0.94, 0.26, 0.74, 0.1), body, [0, 0.38, 0]);
    s.add(softBox(0.7, 0.14, 0.54, 0.06), white, [-0.02, 0.52, 0]);
    s.sides((k) => {
      s.add(softBox(0.1, 0.12, 0.72, 0.04), dark, [k * 0.46, 0.25, 0]);
      for (const x of [-0.3, 0.3]) s.add(torus(0.165, 0.028, 12, 5, Math.PI), deep, [x, 0.17, k * 0.375], [-90, 0, 0]);
      s.box(dark, 0.26, 0.05, 0.012, [0, 0.37, k * 0.372]);
      for (let i = 0; i < 4; i++) s.group([-0.09 + i * 0.06, 0.37, k * 0.378], [0, 0, -30], () => s.box(body, 0.022, 0.055, 0.008));
      s.add(lathe([[0.055, 0], [0.05, 0.02], [0, 0.03]], 12), 'lamp', [0.462, 0.4, k * 0.24], [0, 0, -90]);
      s.add(torus(0.056, 0.012, 14, 4), dark, [0.462, 0.4, k * 0.24], [0, 0, 90]);
      s.box('tail', 0.02, 0.05, 0.1, [-0.468, 0.42, k * 0.24]);
      s.box('copper', 0.03, 0.05, 0.04, [-0.515, 0.25, k * 0.06]);
    });
    s.box(dark, 0.24, 0.012, 0.34, [-0.2, 0.594, 0]);
    for (let i = 0; i < 4; i++) s.box(white, 0.02, 0.012, 0.28, [-0.27 + i * 0.045, 0.6, 0]);
  }));
  const mast = group(root, 0, 0.55, 0, (s) => {
    s.rod(metal, 0.075, 0.42, [0, 0.21, 0], [0, 0, 0], 14);
    for (let i = 0; i < 5; i++) s.add(torus(0.085 - i * 0.003, 0.018, 14, 5), dark, [0, 0.07 + i * 0.036, 0]);
    s.add(tube([[-0.12, 0.05, 0.12], [-0.17, 0.2, 0.13], [-0.1, 0.35, 0.08]], 0.013, 5, 4), 'copper');
  });
  const job = new THREE.MeshStandardMaterial({ color: C.eye, emissive: C.eye, emissiveIntensity: 1.3, roughness: 0.4 });
  for (const x of [-0.472, 0.472]) {
    const bar = new THREE.Mesh(softBox(0.02, 0.035, 0.26, 0.008), job);
    bar.position.set(x, 0.47, 0);
    root.add(bar);
  }
  // Wheels: the axle is the wheel's local Z, it spins with rotation.z; the spokes show the turning.
  const wheels: THREE.Mesh[] = [];
  const proto = sculpt((s) => {
    s.add(lathe([[0.085, -0.045], [0.12, -0.055], [0.14, -0.035], [0.14, 0.035], [0.12, 0.055], [0.085, 0.045]], 18), 'rubber', [0, 0, 0], [90, 0, 0]);
    s.rod(white, 0.09, 0.07, [0, 0, 0], [90, 0, 0], 14);
    s.sides((k) => {
      for (let i = 0; i < 3; i++) s.box(deep, 0.15, 0.024, 0.012, [0, 0, k * 0.038], [0, 0, i * 60]);
      s.rod(metal, 0.026, 0.03, [0, 0, k * 0.045], [90, 0, 0], 8);
    });
  });
  for (const x of [-0.3, 0.3]) for (const z of [-0.41, 0.41]) {
    const w = proto.clone();
    w.position.set(x, 0.14, z);
    root.add(w);
    wheels.push(w);
  }
  // Turret on the mast, with the shoulder's bracket.
  const turret = group(root, 0, SHOULDER_Y, 0, (s) => {
    s.rod(dark, 0.15, 0.09, [0, -0.05, 0], [0, 0, 0], 16);
    s.rod(body, 0.13, 0.05, [0, 0.01, 0], [0, 0, 0], 16);
    s.sides((k) => s.add(softBox(0.2, 0.15, 0.035, 0.015), deep, [SHOULDER_FWD - 0.03, 0, k * 0.085]));
    s.rod(metal, 0.035, 0.13, [-0.06, 0.08, 0], [0, 0, 0], 10);
  });
  // Head: a rounded shell with ear caps, a dark glass face with eyes and a mouth, a springy antenna.
  const head = group(turret, -0.06, 0.26, 0, (s) => {
    s.add(softBox(0.34, 0.29, 0.44, 0.11), body);
    s.add(softBox(0.06, 0.22, 0.36, 0.028), white, [0.145, 0.0, 0]);
    s.add(softBox(0.05, 0.18, 0.31, 0.022), tint('glass', 0x10202b, { rough: 0.12, metal: 0.3 }), [0.162, 0.0, 0]);
    s.sides((k) => {
      s.rod(dark, 0.075, 0.05, [-0.02, 0, k * 0.23], [90, 0, 0], 14);
      s.rod(white, 0.045, 0.05, [-0.02, 0, k * 0.243], [90, 0, 0], 12);
    });
    s.box(deep, 0.2, 0.02, 0.1, [-0.03, 0.148, 0]);
  });
  const lit = (geo: THREE.BufferGeometry, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, eyes);
    m.position.set(x, y, z);
    head.add(m);
    return m;
  };
  const eyeGeo = lathe([[0.034, -0.004], [0.034, 0.004], [0.028, 0.008], [0, 0.009]], 16).rotateZ(-Math.PI / 2).scale(1, 1.25, 1);
  const eyeL = lit(eyeGeo, 0.186, 0.022, -0.075), eyeR = lit(eyeGeo, 0.186, 0.022, 0.075);
  const mouth = lit(tube([[0, 0.012, -0.034], [0, -0.004, -0.018], [0, -0.008, 0], [0, -0.004, 0.018], [0, 0.012, 0.034]], 0.006, 5, 2), 0.188, -0.05, 0);
  const antenna = group(head, -0.1, 0.13, 0.11, (s) => {
    for (let i = 0; i < 4; i++) s.add(torus(0.016, 0.005, 8, 4), metal, [0, 0.015 + i * 0.012, 0]);
    s.bar(metal, [0, 0, 0], [0, 0.2, 0], 0.006, 5);
    s.add(ball(0.026, 1), 'tail', [0, 0.215, 0]);
  });
  // Arm: shoulder forward of the mast; painted segments with a ram and hoses, big round joints.
  const upper = group(turret, SHOULDER_FWD, 0, 0, (s) => {
    s.rod(dark, 0.085, 0.15, [0, 0, 0], [90, 0, 0], 16);
    s.sides((k) => s.rod(white, 0.05, 0.02, [0, 0, k * 0.08], [90, 0, 0], 12));
    s.add(extrude([[0.02, -0.06], [L1 - 0.02, -0.042], [L1 - 0.02, 0.042], [0.02, 0.06]], 0.09, 0.02), body);
    s.sides((k) => s.box(dark, 0.36, 0.03, 0.006, [L1 * 0.5, 0, k * 0.046]));
    s.bar(dark, [0.1, -0.085, 0], [0.45, -0.075, 0], 0.024, 8);
    s.bar(metal, [0.45, -0.075, 0], [0.72, -0.05, 0], 0.013, 6);
    s.add(tube([[0.05, 0.07, 0.03], [0.4, 0.075, 0.035], [0.8, 0.07, 0.03], [L1, 0.09, 0.03]], 0.011, 5, 2), 'rubber');
  });
  const fore = group(upper, L1, 0, 0, (s) => {
    s.rod(dark, 0.07, 0.15, [0, 0, 0], [90, 0, 0], 14);
    s.sides((k) => s.rod(body, 0.042, 0.02, [0, 0, k * 0.08], [90, 0, 0], 12));
    s.add(extrude([[0.02, -0.045], [L2 - 0.03, -0.03], [L2 - 0.03, 0.03], [0.02, 0.045]], 0.07, 0.016), white);
    s.box(body, 0.1, 0.075, 0.08, [L2 * 0.72, 0, 0]);
    s.box(dark, 0.05, 0.079, 0.084, [L2 * 0.72 + 0.09, 0, 0]);
    s.add(tube([[0.02, 0.07, 0.02], [0.3, 0.06, 0.02], [0.65, 0.055, 0.02], [L2 - 0.03, 0.04, 0.02]], 0.01, 5, 2), 'rubber');
  });
  const wrist = group(fore, L2, 0, 0, (s) => {
    s.rod(dark, 0.048, 0.1, [0, 0, 0], [90, 0, 0], 12);
    s.rod(metal, 0.032, 0.05, [0, -0.02, 0], [0, 0, 0], 10);
    s.add(softBox(0.1, 0.05, 0.26, 0.018), dark, [0, -0.045, 0]);
    s.box(body, 0.104, 0.018, 0.1, [0, -0.04, 0]);
  });
  const fingerGeo = [-1, 1].map((k) => sculpt((s) => {
    s.box(metal, 0.055, 0.1, 0.026, [0, 0.015, 0]);
    s.box(metal, 0.05, 0.075, 0.022, [0, -0.045, -k * 0.012], [k * 18, 0, 0]);
    s.box('rubber', 0.054, 0.06, 0.012, [0, -0.045, -k * 0.026], [k * 18, 0, 0]);
  }));
  const fingers = fingerGeo.map((f, i) => {
    f.position.set(0, -0.12, i ? 0.11 : -0.11);
    wrist.add(f);
    return f;
  });
  return { root, turret, mast, job, upper, fore, wrist, fingers, wheels, eyes, head, eyeL, eyeR, mouth, antenna, clock: Math.random() * 10, lag: 0 };
}
