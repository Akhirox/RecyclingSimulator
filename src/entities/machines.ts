import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { GameState, MachineState } from '../state/gameState';
import { overflowSides } from '../systems/machines';
import { MACHINES, LINE } from '../data/machines';
import { ROBOT } from '../data/robots';
import { MATERIALS } from '../data/materials';
import { signMaterial } from '../render/materials';
import { boxGeo, surface } from '../render/textures';
import { fr } from '../i18n/fr';

/**
 * The sorting line in the world (GDD § 8.5): one fixed body and one group of meshes per piece, rebuilt from the
 * GameState whenever a piece is bought, moved, set or sold. Items are moved by entities/conveyors.ts.
 *
 * Parts are laid out in the piece's flow frame (u along the flow, v to its right, y up); `side` = −1 mirrors v.
 */

const H = LINE.beltHeight;
const C = LINE.colors;
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _up = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();

interface Built {
  sig: string;
  group: THREE.Group;
  body: RAPIER.RigidBody;
}

/** Shared animated belt surface: dark rubber with chevrons pointing along the flow (+u). */
function beltTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#26292d';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 300; i++) {
    g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
    g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
  g.strokeStyle = '#4a4f55';
  g.lineWidth = 10;
  g.beginPath();
  g.moveTo(40, 14);
  g.lineTo(88, 64);
  g.lineTo(40, 114);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Receiving floor: steel slats across the flow, worn and dented, running slowly toward +u. */
function slatTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#5b6067';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 4; i++) {
    const x = i * 32;
    const grad = g.createLinearGradient(x, 0, x + 32, 0);
    grad.addColorStop(0, '#6e747b');
    grad.addColorStop(0.8, '#555a60');
    grad.addColorStop(1, '#2c2f33');
    g.fillStyle = grad;
    g.fillRect(x, 0, 32, 128);
  }
  for (let i = 0; i < 500; i++) {
    g.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${Math.random() * 0.18})` : `rgba(190,120,60,${Math.random() * 0.12})`;
    g.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class MachineField {
  private readonly built = new Map<string, Built>();
  private readonly byCollider = new Map<number, string>();
  private readonly beltTex = beltTexture();
  private readonly beltMat: THREE.MeshStandardMaterial;
  /** Meters per belt texture repeat. */
  private readonly tile = 0.5;

  private readonly slatTex = slatTexture();
  /** The receiving floor's running light: green while the floor runs, orange while its level sensor stops it. */
  private readonly lampMat = new THREE.MeshStandardMaterial({ color: 0x45e06a, emissive: 0x45e06a, emissiveIntensity: 1.2 });
  private readonly slatMat: THREE.MeshStandardMaterial;
  /** Meters per slat texture repeat (4 slats). */
  private readonly slatTile = 1.2;

  constructor(private readonly scene: THREE.Scene, private readonly physics: PhysicsWorld) {
    this.beltMat = new THREE.MeshStandardMaterial({ map: this.beltTex, roughness: 0.9, metalness: 0 });
    this.slatMat = new THREE.MeshStandardMaterial({ map: this.slatTex, roughness: 0.55, metalness: 0.5 });
  }

  /** The machine a collider belongs to. */
  fromCollider(handle: number): string | null {
    return this.byCollider.get(handle) ?? null;
  }

  /** Another body that counts as part of a machine when aimed at (a robot, for its dock). Null: forget it. */
  linkCollider(handle: number, machineId: string | null): void {
    if (machineId) this.byCollider.set(handle, machineId);
    else this.byCollider.delete(handle);
  }

  /** Builds, rebuilds or removes pieces to match the state. Returns the pieces (re)built. */
  syncFromState(state: GameState): MachineState[] {
    const changed: MachineState[] = [];
    const keep = new Set<string>();
    for (const m of state.machines) {
      keep.add(m.id);
      const gates = overflowSides(state, m);
      const sig = `${m.kind}|${m.x}|${m.z}|${m.rot}|${m.mirror}|${m.target ?? ''}|${gates.pos ? 1 : 0}${gates.neg ? 1 : 0}`;
      const b = this.built.get(m.id);
      if (b && b.sig === sig) continue;
      if (b) this.destroy(m.id);
      this.build(m, sig, gates);
      changed.push(m);
    }
    for (const id of [...this.built.keys()]) if (!keep.has(id)) this.destroy(id);
    return changed;
  }

  /**
   * Per rendered frame while playing: the belts run; the receiving floor while its sensor lets it, or always with its
   * overflow gates open (the lamp turns orange either way when the funnel is full).
   */
  frameUpdate(dt: number, floorRunning: boolean, overflow = false): void {
    this.beltTex.offset.x -= (LINE.speed * dt) / this.tile;
    if (floorRunning || overflow) this.slatTex.offset.x -= (LINE.receiver.floorSpeed * dt) / this.slatTile;
    const c = floorRunning ? 0x45e06a : 0xff9a2e;
    if (this.lampMat.color.getHex() !== c) {
      this.lampMat.color.setHex(c);
      this.lampMat.emissive.setHex(c);
    }
  }

  private destroy(id: string): void {
    const b = this.built.get(id);
    if (!b) return;
    for (let i = 0; i < b.body.numColliders(); i++) this.byCollider.delete(b.body.collider(i).handle);
    this.physics.world.removeRigidBody(b.body);
    this.scene.remove(b.group);
    b.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.built.delete(id);
  }

  private build(m: MachineState, sig: string, gates: { pos: boolean; neg: boolean }): void {
    const R = this.physics.rapier;
    const yaw = (m.rot * Math.PI) / 2;
    const group = new THREE.Group();
    group.name = `machine-${m.id}`;
    group.position.set(m.x, 0, m.z);
    group.rotation.y = yaw;
    this.scene.add(group);
    _q.setFromEuler(_e.set(0, yaw, 0));
    const body = this.physics.world.createRigidBody(
      R.RigidBodyDesc.fixed().setTranslation(m.x, 0, m.z).setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }),
    );
    const side = m.mirror ? -1 : 1;
    const ctx = new PartContext(group, body, this.physics, side, (h) => this.byCollider.set(h, m.id));
    const def = MACHINES[m.kind];
    const L = def.length;

    switch (m.kind) {
      case 'belt':
        this.straight(ctx, L, true, true);
        break;
      case 'magnet':
      case 'sorter':
        this.straight(ctx, L, true, false);
        // Low lip on the chute side.
        ctx.box(0, H + LINE.lipHeight / 2, LINE.beltWidth / 2 + 0.02, L, LINE.lipHeight, 0.04, C.rail, { friction: 0.1, surface: 'paint' });
        this.chute(ctx, L);
        if (m.kind === 'magnet') this.magnet(ctx);
        else this.optical(ctx, m);
        break;
      case 'corner':
        this.corner(ctx, L);
        break;
      case 'feeder':
        this.feeder(ctx, L);
        break;
      case 'receiver':
        this.receiver(ctx, L, gates);
        break;
      case 'robot':
        this.dock(ctx);
        break;
    }
    this.built.set(m.id, { sig, group, body });
  }

  /** A robot's dock: a low charging pad with hazard stripes, and a post at its back with a charging plate. */
  private dock(c: PartContext): void {
    const D = ROBOT.dock, K = ROBOT.colors;
    c.box(0, D.padHeight / 2, 0, D.size, D.padHeight, D.size, K.pad, { surface: 'paint' });
    // Stripes along the pad's edges (visual).
    for (const v of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        c.box(-D.size / 2 + 0.14 + i * 0.28, D.padHeight + 0.003, v * (D.size / 2 - 0.08), 0.14, 0.006, 0.12, i % 2 ? 0x1c1d20 : K.stripe, { collider: false });
      }
    }
    const u = D.size / 2 - D.post / 2;
    c.box(u, D.postHeight / 2, 0, D.post, D.postHeight, D.post, K.body, { surface: 'paint' });
    c.box(u - D.post / 2 - 0.02, 0.55, 0, 0.04, 0.3, 0.22, 0x8d949b, { collider: false, surface: 'paint' });
    c.box(u, D.postHeight + 0.05, 0, D.post + 0.04, 0.1, D.post + 0.04, K.dark, { collider: false });
    c.box(u, D.postHeight + 0.14, 0, 0.08, 0.08, 0.08, 0x5fe36a, { collider: false, emissive: true });
  }

  /** A straight belt at the line's height: frame, frictionless slab, moving surface, rails, legs, end rollers. */
  private straight(c: PartContext, L: number, leftRail: boolean, rightRail: boolean): void {
    const w = LINE.beltWidth;
    c.box(0, H - 0.07, 0, L, 0.14, w + 0.06, C.belt, { friction: 0 });
    c.plane(0, H + 0.003, 0, L, w, this.beltMat, this.tile);
    // Side beams, their top just under the belt so nothing catches on the eject side.
    for (const v of [-1, 1]) c.box(0, H - 0.16, v * (w / 2 + 0.07), L, 0.24, 0.1, C.frame, { collider: false, surface: 'paint' });
    if (leftRail) this.rail(c, 0, -(w / 2 + 0.05), L);
    if (rightRail) this.rail(c, 0, w / 2 + 0.05, L);
    for (const u of [-L / 2 + 0.25, L / 2 - 0.25]) for (const v of [-1, 1]) c.box(u, (H - 0.28) / 2, v * (w / 2 + 0.07), 0.09, H - 0.28, 0.09, C.leg, { surface: 'paint' });
    for (const u of [-L / 2 + 0.25, L / 2 - 0.25]) c.box(u, 0.25, 0, 0.06, 0.06, w + 0.14, C.leg, { collider: false });
    for (const u of [-L / 2 + 0.06, L / 2 - 0.06]) c.cylinderX(u, H - 0.07, 0, 0.07, w + 0.04, C.roller);
  }

  private rail(c: PartContext, u: number, v: number, len: number, alongV = false): void {
    const h = LINE.railHeight;
    if (alongV) c.box(u, H + h / 2, v, 0.06, h, len, C.rail, { friction: 0.1, surface: 'paint' });
    else c.box(u, H + h / 2, v, len, h, 0.06, C.rail, { friction: 0.1, surface: 'paint' });
  }

  /**
   * Separators: a frictionless sloped plate from the belt's edge to the footprint's edge. No end guards: they stood
   * at the belt's edge and caught wide items riding past (ejected items land well inside the plate anyway).
   */
  private chute(c: PartContext, L: number): void {
    const v0 = LINE.beltWidth / 2 + 0.03, v1 = MACHINES.magnet.right + LINE.chuteOverhang;
    const y0 = H - 0.02, y1 = LINE.chuteLipHeight;
    const len = Math.hypot(v1 - v0, y0 - y1);
    const a = Math.atan2(y0 - y1, v1 - v0);
    const cl = L - 0.1;
    // Rotated about u: the plate slopes down toward +v.
    c.box(0, (y0 + y1) / 2 - 0.03, (v0 + v1) / 2, cl, 0.05, len, C.chute, { friction: 0, rollU: a, surface: 'paint' });
    // Support legs under the lip.
    const legV = MACHINES.magnet.right - 0.1;
    const legY = y0 - ((legV - v0) / (v1 - v0)) * (y0 - y1);
    for (const u of [-cl / 2 + 0.1, cl / 2 - 0.1]) c.box(u, legY / 2, legV, 0.08, legY, 0.08, C.leg, { surface: 'paint' });
  }

  /** Overband magnet: a blue housing over the belt, on posts on the far side, with a cross belt to the chute. */
  private magnet(c: PartContext): void {
    const y = H + LINE.hoodClearance;
    const pv = -LINE.postOffset;
    for (const u of [-0.95, 0.95]) c.box(u, y / 2 + 0.2, pv, 0.12, y + 0.4, 0.12, C.frame, { surface: 'paint' });
    c.box(0, y + 0.42, pv, 2.0, 0.12, 0.12, C.frame, { collider: false, surface: 'paint' });
    // Arm from the posts to the housing, then the housing over the belt and the chute side.
    c.box(0, y + 0.42, (pv - 0.6) / 2, 0.3, 0.1, -pv - 0.6 + 0.1, C.frame, { collider: false, surface: 'paint' });
    c.box(0, y + 0.2, 0.15, 1.3, 0.3, 1.5, C.magnet, { surface: 'paint' });
    c.plane(0, y + 0.03, 0.15, 1.2, 1.5, this.beltMat, this.tile, true);
    for (const v of [-1, 1]) c.sign(0, y + 0.2, 0.15 + v * 0.76, 1.1, 0.26, fr.machines.magnetSign, C.magnet, v);
  }

  /** Optical sorter: a light hood with a camera, a lamp of the target material's color and a row of air nozzles. */
  private optical(c: PartContext, m: MachineState): void {
    const target = m.target ?? 'aluminium';
    const y = H + LINE.hoodClearance;
    const pv = -LINE.postOffset;
    for (const u of [-0.75, 0.75]) c.box(u, y / 2 + 0.15, pv, 0.1, y + 0.3, 0.1, C.leg, { surface: 'paint' });
    c.box(0, y + 0.18, (pv + 0.75) / 2 - 0.05, 1.6, 0.36, 0.75 - pv, C.hood, { surface: 'paint' });
    // Lamp underneath, colored like the target material.
    c.box(0, y - 0.01, -0.05, 1.3, 0.03, 0.12, MATERIALS[target].color, { collider: false, emissive: true });
    c.box(0.55, y - 0.05, -0.05, 0.12, 0.08, 0.12, 0x1d2126, { collider: false });
    // Air nozzles on the far side, blowing toward the chute.
    for (let i = 0; i < 6; i++) c.cylinderV(-0.5 + i * 0.2, H + 0.3, pv + 0.08, 0.025, 0.1, C.roller);
    c.box(0, H + 0.3, pv, 1.3, 0.08, 0.08, C.frame, { collider: false, surface: 'paint' });
    const label = fr.machines.sorterSign(fr.binSigns[target]);
    const hc = (pv + 0.75) / 2 - 0.05, hh = (0.75 - pv) / 2;
    for (const v of [-1, 1]) c.sign(0, y + 0.18, hc + v * (hh + 0.01), 1.4, 0.3, label, MATERIALS[target].color, v);
  }

  /**
   * Corner: a quarter ring of radial rollers around the pivot (−L/2, R), between curved rails (polylines) on both
   * sides, on a frictionless deck.
   */
  private corner(c: PartContext, L: number): void {
    const R = LINE.cornerRadius, pu = -L / 2, pv = R;
    const d = MACHINES.corner;
    const deckU = (pu + (pu + R + d.left)) / 2;
    c.box(deckU, H - 0.07, (pv - R - d.left + pv) / 2 + 0, R + d.left, 0.14, R + d.left, C.belt, { friction: 0 });
    const at = (phi: number, r: number): [number, number] => [pu + Math.cos(phi) * r, pv + Math.sin(phi) * r];
    const deg = Math.PI / 180;
    for (let k = 0; k <= 9; k++) {
      const phi = (-90 + k * 10) * deg;
      const [u, v] = at(phi, R);
      c.cylinderAlong(u, H + 0.012, v, Math.cos(phi), Math.sin(phi), 0.035, LINE.beltWidth, C.roller);
    }
    // Rails: polylines just outside the belt, inside and outside the curve.
    const seg = 6;
    for (const rr of [R - LINE.beltWidth / 2 - 0.05, R + LINE.beltWidth / 2 + 0.05]) {
      for (let k = 0; k < seg; k++) {
        const a0 = (-90 + (k * 90) / seg) * deg, a1 = (-90 + ((k + 1) * 90) / seg) * deg;
        const [u0, v0] = at(a0, rr), [u1, v1] = at(a1, rr);
        c.railSegment(u0, v0, u1, v1, LINE.railHeight);
      }
    }
    for (const phi of [-80, -45, -10]) {
      for (const rr of [R - LINE.beltWidth / 2 - 0.05, R + LINE.beltWidth / 2 + 0.05]) {
        const [u, v] = at(phi * deg, rr);
        c.box(u, (H - 0.14) / 2, v, 0.09, H - 0.14, 0.09, C.leg, { surface: 'paint' });
      }
    }
  }

  /** Feeder: a flat mouth on the ground between yellow walls, then an incline up to the belt height. */
  private feeder(c: PartContext, L: number): void {
    const half = LINE.feederMouthWidth / 2;
    const wallH = LINE.feederWallHeight;
    // Mouth: a moving surface painted on the ground (no collider: the ground carries the items).
    c.plane(-L / 2 + LINE.feederMouth / 2, 0.012, 0, LINE.feederMouth, LINE.feederMouthWidth, this.beltMat, this.tile);
    c.box(-L / 2 + 0.04, 0.01, 0, 0.08, 0.02, LINE.feederMouthWidth, 0xe8c22a, { collider: false });
    for (const v of [-1, 1]) {
      const wv = v * (half + 0.05);
      c.box(-L / 2 + LINE.feederMouth / 2, wallH / 2, wv, LINE.feederMouth, wallH, 0.1, C.feeder, { friction: 0.1, surface: 'paint' });
      // Hazard stripes on the mouth's walls.
      c.box(-L / 2 + 0.06, wallH / 2, wv, 0.12, wallH + 0.01, 0.11, 0x1d1f22, { collider: false });
    }
    this.incline(c, -L / 2 + LINE.feederMouth, 0, L / 2);
  }

  /**
   * Incline from (u0, y0) up to the belt height at u1, as wide as the feeder's mouth: frictionless slab, belt, walls,
   * legs, leveling bar and the top roller.
   */
  private incline(c: PartContext, u0: number, y0: number, u1: number): void {
    const run = u1 - u0, rise = H - y0;
    const a = Math.atan2(rise, run);
    const len = Math.hypot(run, rise);
    const half = LINE.feederMouthWidth / 2;
    const wallH = LINE.feederWallHeight;
    const nU = -Math.sin(a), nY = Math.cos(a);
    const cu = (u0 + u1) / 2, cy = (y0 + H) / 2;
    const yAt = (u: number) => y0 + ((u - u0) / run) * rise;
    // Slab: its top surface through (u0, y0) and (u1, H).
    c.box(cu - nU * 0.07, cy - nY * 0.07, 0, len, 0.14, LINE.feederMouthWidth, C.chute, { friction: 0, pitch: a, surface: 'paint' });
    c.plane(cu + nU * 0.004, cy + nY * 0.004, 0, len, LINE.beltWidth + 0.2, this.beltMat, this.tile, false, a);
    for (const v of [-1, 1]) {
      const wv = v * (half + 0.05);
      c.box(cu + nU * (wallH / 2 - 0.07), cy + nY * (wallH / 2 - 0.07), wv, len, wallH + 0.14, 0.1, C.feeder, { friction: 0.1, pitch: a, surface: 'paint' });
      for (const u of [u1 - 0.2, cu + 0.3]) {
        const top = yAt(u);
        c.box(u, top / 2, wv, 0.1, top, 0.1, C.leg, { surface: 'paint' });
      }
    }
    // Leveling bar (yellow and black) across the incline, on two posts.
    const lu = u0 + LINE.levelerAt;
    const ly = yAt(lu) + LINE.levelerHeight + 0.08;
    c.box(lu, ly, 0, 0.12, 0.16, LINE.feederMouthWidth + 0.2, 0xe8c22a, { friction: 0.1 });
    for (let k = -2; k <= 2; k++) c.box(lu, ly, k * 0.5, 0.125, 0.165, 0.2, 0x1d1f22, { collider: false });
    for (const v of [-1, 1]) c.box(lu, ly / 2, v * (half + 0.08), 0.08, ly + 0.08, 0.08, C.leg, { surface: 'paint' });
    c.cylinderX(u1 - 0.06, H - 0.07, 0, 0.07, LINE.beltWidth + 0.2, C.roller);
  }

  /**
   * Receiving floor: a wide slatted floor on the unloading zone (open on the vehicles' side), side walls, a funnel
   * whose walls close in to the feeder's width, then the feeder's incline up to the belt height.
   */
  private receiver(c: PartContext, L: number, gates: { pos: boolean; neg: boolean }): void {
    const R = LINE.receiver;
    const fh = R.floorHeight, W = R.floorWidth, fl = R.floorLength, fn = R.funnelLength;
    const u0 = -L / 2, uf = u0 + fl, uk = uf + fn;
    const mouthHalf = LINE.feederMouthWidth / 2;
    // Deck under the floor and the funnel (frictionless: the field moves the items), and the slats on top.
    c.box(u0 + (fl + fn) / 2, fh / 2, 0, fl + fn, fh, W + 0.2, C.leg, { friction: 0, surface: 'paint' });
    c.plane(u0 + (fl + fn) / 2, fh + 0.004, 0, fl + fn, W, this.slatMat, this.slatTile);
    // Hazard edge on the vehicles' side (open: items are dumped over it).
    c.box(u0 + 0.06, fh + 0.006, 0, 0.12, 0.012, W + 0.2, 0xe8c22a, { collider: false });
    for (let k = -8; k <= 8; k += 2) c.box(u0 + 0.06, fh + 0.008, k * 0.25 * W / 4.25, 0.125, 0.012, 0.25, 0x1d1f22, { collider: false });
    // Side walls along the floor, then the funnel's slanted walls.
    const h = R.sideWallHeight, fwH = LINE.feederWallHeight;
    // The side walls stop short of the funnel: the overflow gates fill the gap, lowered (closed) or raised (open).
    const ol = R.overflowLength, wl = fl - ol;
    for (const v of [-1, 1]) {
      const overflow = v > 0 ? gates.pos : gates.neg;
      c.box(u0 + wl / 2, fh + h / 2, v * (W / 2 + 0.05), wl, h, 0.1, C.feeder, { friction: 0.1, surface: 'paint' });
      const gy = overflow ? fh + h + 0.75 : fh + h / 2;
      c.box(uf - ol / 2, gy, v * (W / 2 + 0.05), ol - 0.16, h, 0.08, 0xe8c22a, { friction: 0.1, surface: 'paint', collider: !overflow });
      for (let k = 0; k < 3; k++) c.box(uf - ol + 0.3 + k * 0.55, gy, v * (W / 2 + 0.1), 0.22, h * 0.9, 0.012, 0x1d1f22, { collider: false });
      // Guide posts the gate slides in, tall enough to hold it raised.
      for (const u of [uf - ol + 0.04]) c.box(u, (fh + h + 1.2) / 2, v * (W / 2 + 0.05), 0.1, fh + h + 1.2, 0.12, 0x1d1f22, { surface: 'paint' });
      c.box(uf - ol / 2, fh + h + 1.25, v * (W / 2 + 0.05), ol, 0.08, 0.12, 0x1d1f22, { collider: false });
      c.wallSegment(uf, v * (W / 2 + 0.05), uk, v * (mouthHalf + 0.05), fh, fwH, C.feeder);
      // Posts at the corners.
      c.box(u0 + 0.1, (fh + h + 0.1) / 2, v * (W / 2 + 0.05), 0.14, fh + h + 0.1, 0.14, 0x1d1f22, { surface: 'paint' });
      c.box(uf, (fh + h + 1.2) / 2, v * (W / 2 + 0.05), 0.14, fh + h + 1.2, 0.14, 0x1d1f22, { surface: 'paint' });
    }
    // Control box with its running light, on the funnel's left.
    c.box(uk - 0.3, 0.6, -(mouthHalf + 0.7), 0.4, 1.2, 0.35, C.frame, { surface: 'paint' });
    const lamp = c.box(uk - 0.3, 1.05, -(mouthHalf + 0.52), 0.12, 0.12, 0.02, 0x45e06a, { collider: false });
    lamp.material = this.lampMat;
    c.sign(uk - 0.3, 0.75, -(mouthHalf + 0.7) + 0.18, 0.36, 0.2, fr.machines.receiverSign, C.frame, 1);
    this.incline(c, uk, fh, L / 2);
  }
}

interface BoxOpts {
  /** Default true. */
  collider?: boolean;
  /** Collider friction; 0 is frictionless whatever the item's own friction (Min combine rule). */
  friction?: number;
  /** Rotation about v (incline, nose up toward +u), radians. */
  pitch?: number;
  /** Rotation about u (roll), radians. */
  rollU?: number;
  surface?: 'paint';
  emissive?: boolean;
}

const plainMats = new Map<number, THREE.Material>();
const litMats = new Map<number, THREE.Material>();
const metalMats = new Map<number, THREE.Material>();
function plain(color: number): THREE.Material {
  let m = plainMats.get(color);
  if (!m) plainMats.set(color, (m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.3, flatShading: true })));
  return m;
}
function lit(color: number): THREE.Material {
  let m = litMats.get(color);
  if (!m) litMats.set(color, (m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.2 })));
  return m;
}
function metal(color: number): THREE.Material {
  let m = metalMats.get(color);
  if (!m) metalMats.set(color, (m = new THREE.MeshStandardMaterial({ color, metalness: 0.7, roughness: 0.35 })));
  return m;
}

/** Builds parts of one piece in its flow frame, mirroring v when needed. */
class PartContext {
  constructor(
    readonly group: THREE.Group,
    readonly body: RAPIER.RigidBody,
    readonly physics: PhysicsWorld,
    readonly side: number,
    readonly onCollider: (handle: number) => void,
  ) {}

  box(u: number, y: number, v: number, lu: number, ly: number, lv: number, color: number, o: BoxOpts = {}): THREE.Mesh {
    const z = v * this.side;
    const mat = o.emissive ? lit(color) : o.surface ? surface('paint', { color, metalness: 0.35 }) : plain(color);
    const mesh = new THREE.Mesh(o.surface ? boxGeo(lu, ly, lv) : new THREE.BoxGeometry(lu, ly, lv), mat);
    mesh.position.set(u, y, z);
    mesh.rotation.set((o.rollU ?? 0) * this.side, 0, o.pitch ?? 0, 'XYZ');
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    if (o.collider === false) return mesh;
    const R = this.physics.rapier;
    _q.setFromEuler(_e.set((o.rollU ?? 0) * this.side, 0, o.pitch ?? 0, 'XYZ'));
    const desc = R.ColliderDesc.cuboid(lu / 2, ly / 2, lv / 2)
      .setTranslation(u, y, z)
      .setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })
      .setFriction(o.friction ?? 0.7);
    if (o.friction !== undefined && o.friction < 0.3) desc.setFrictionCombineRule(R.CoefficientCombineRule.Min);
    const col = this.physics.world.createCollider(desc, this.body);
    this.onCollider(col.handle);
    return mesh;
  }

  /**
   * A flat moving surface (visual only), its texture running along +u. `alongV`: runs along +v instead (the magnet's
   * cross belt). `pitch`: tilted like the feeder's incline.
   */
  plane(u: number, y: number, v: number, lu: number, lv: number, mat: THREE.Material, tile: number, alongV = false, pitch = 0): void {
    const g = new THREE.PlaneGeometry(lu, lv).rotateX(-Math.PI / 2);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      const a = uv.getX(i) * (lu / tile), b = uv.getY(i) * (lv / tile);
      uv.setXY(i, alongV ? b * this.side : a, alongV ? a : b);
    }
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.set(u, y, v * this.side);
    mesh.rotation.z = pitch;
    if (alongV) mesh.rotation.x = Math.PI;
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  /** A rail from (u0, v0) to (u1, v1), with its collider. */
  railSegment(u0: number, v0: number, u1: number, v1: number, h: number): void {
    const len = Math.hypot(u1 - u0, v1 - v0) + 0.06;
    const z0 = v0 * this.side, z1 = v1 * this.side;
    const yaw = Math.atan2(-(z1 - z0), u1 - u0);
    const mesh = new THREE.Mesh(boxGeo(len, h, 0.06), surface('paint', { color: LINE.colors.rail, metalness: 0.35 }));
    mesh.position.set((u0 + u1) / 2, H + h / 2, (z0 + z1) / 2);
    mesh.rotation.y = yaw;
    mesh.castShadow = true;
    this.group.add(mesh);
    const R = this.physics.rapier;
    _q.setFromEuler(_e.set(0, yaw, 0));
    const desc = R.ColliderDesc.cuboid(len / 2, h / 2, 0.03)
      .setTranslation((u0 + u1) / 2, H + h / 2, (z0 + z1) / 2)
      .setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })
      .setFriction(0.1)
      .setFrictionCombineRule(R.CoefficientCombineRule.Min);
    this.onCollider(this.physics.world.createCollider(desc, this.body).handle);
  }

  /** A wall standing on y0, h high, from (u0, v0) to (u1, v1), with its collider. */
  wallSegment(u0: number, v0: number, u1: number, v1: number, y0: number, h: number, color: number): void {
    const len = Math.hypot(u1 - u0, v1 - v0);
    const z0 = v0 * this.side, z1 = v1 * this.side;
    const yaw = Math.atan2(-(z1 - z0), u1 - u0);
    const mesh = new THREE.Mesh(boxGeo(len, h, 0.1), surface('paint', { color, metalness: 0.35 }));
    mesh.position.set((u0 + u1) / 2, y0 + h / 2, (z0 + z1) / 2);
    mesh.rotation.y = yaw;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    const R = this.physics.rapier;
    _q.setFromEuler(_e.set(0, yaw, 0));
    const desc = R.ColliderDesc.cuboid(len / 2, h / 2, 0.05)
      .setTranslation((u0 + u1) / 2, y0 + h / 2, (z0 + z1) / 2)
      .setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })
      .setFriction(0.1)
      .setFrictionCombineRule(R.CoefficientCombineRule.Min);
    this.onCollider(this.physics.world.createCollider(desc, this.body).handle);
  }

  /** Roller across the belt (axis along v). */
  cylinderX(u: number, y: number, v: number, r: number, len: number, color: number): void {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10).rotateX(Math.PI / 2), metal(color));
    mesh.position.set(u, y, v * this.side);
    this.group.add(mesh);
  }

  /** Short vertical-ish nozzle pointing toward +v. */
  cylinderV(u: number, y: number, v: number, r: number, len: number, color: number): void {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.7, len, 8).rotateX(Math.PI / 2), metal(color));
    mesh.position.set(u, y, v * this.side);
    this.group.add(mesh);
  }

  /** A roller lying flat along the direction (du, dv). */
  cylinderAlong(u: number, y: number, v: number, du: number, dv: number, r: number, len: number, color: number): void {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), metal(color));
    mesh.position.set(u, y, v * this.side);
    mesh.quaternion.setFromUnitVectors(_up, _d.set(du, 0, dv * this.side).normalize());
    this.group.add(mesh);
  }

  /** A sign facing outward on the side `v` (±1) of a housing. */
  sign(u: number, y: number, v: number, w: number, h: number, text: string, bg: number, facing: number): void {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), signMaterial(text, bg));
    mesh.position.set(u, y, v * this.side + 0.005 * facing * this.side);
    mesh.rotation.y = facing * this.side > 0 ? 0 : Math.PI;
    this.group.add(mesh);
  }
}
