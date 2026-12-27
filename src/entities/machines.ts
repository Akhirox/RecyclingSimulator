import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { PhysicsWorld } from '../physics/physicsWorld';
import type { GameState, MachineState } from '../state/gameState';
import { overflowSides, tierOf } from '../systems/machines';
import type { PieceStatus } from './conveyors';
import { MACHINES, LINE, LINE_TIERS, type MachineKind } from '../data/machines';
import { BARRIER_GROUPS } from '../physics/groups';
import { MATERIALS } from '../data/materials';
import { FACTORY } from '../data/factory';
import { contrastText, signMaterial } from '../render/materials';
import { Sculpt, tint, type Ink } from '../render/sculpt';
import { extrude, lathe, tube, type V3 } from '../render/geometry';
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

const YELLOW = 0xe8c22a, BLACK = 0x1d1f22;
const RUBBER: Ink = 'rubber', CHROME: Ink = 'steelLight';

interface Built {
  sig: string;
  /** Same as `sig` without what only changes its looks: the items lying there need not be lifted onto it again. */
  shape: string;
  group: THREE.Group;
  body: RAPIER.RigidBody;
  live: Live;
  x: number;
  z: number;
  /** Its speed, times the first tier's. */
  speed: number;
}

/** What moves or lights up on one piece. */
interface Live {
  belt: THREE.MeshStandardMaterial;
  slat: THREE.MeshStandardMaterial | null;
  lamp: THREE.MeshStandardMaterial;
  /** Crusher: its toothed rollers (turning around u) and which way each turns. */
  rolls: { mesh: THREE.Object3D; dir: number }[];
  /** Bin outlet: its press, and the claw over the bin. */
  press: THREE.Object3D | null;
  claw: THREE.Object3D | null;
  /** Its hood, sliding to the belt. */
  hood: THREE.Object3D | null;
}

/** What a piece is doing, for its looks. */
export interface PieceLook {
  status: PieceStatus;
  /** Its belt moves; a receiving floor's slats move; a crusher is crushing. */
  moving: boolean;
  floor: boolean;
  busy: boolean;
  /** Bin outlet: how far its hood goes. */
  reach?: number;
}

/** Beacon colors: running, stopped by the player, waiting, jammed. */
const LAMP: Record<PieceStatus, number> = { run: 0x3fe06a, stop: 0xff2a1c, wait: 0xff9a2e, jam: 0xff9a2e };

/** Belt surface: dark rubber with chevrons pointing along the flow (+u), one more and brighter per speed tier. */
function beltTexture(tier: number): THREE.CanvasTexture {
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
  g.strokeStyle = tier === 1 ? '#4a4f55' : `#${new THREE.Color(LINE_TIERS[tier - 1].accent).multiplyScalar(0.55).getHexString()}`;
  g.lineWidth = tier === 1 ? 10 : 8;
  for (let i = 0; i < tier; i++) {
    const x = 40 + (i - (tier - 1) / 2) * 22;
    g.beginPath();
    g.moveTo(x, 14);
    g.lineTo(x + 48 - tier * 6, 64);
    g.lineTo(x, 114);
    g.stroke();
  }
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
  /** Belt picture of each speed tier; every piece has its own copy, which moves only while the piece runs. */
  private readonly beltTex = LINE_TIERS.map((_, i) => beltTexture(i + 1));
  /** Meters per belt texture repeat. */
  private readonly tile = 0.5;

  private readonly slatTex = slatTexture();
  /** Models for the placing ghost, by kind, side and tier. */
  private readonly models = new Map<string, THREE.Group>();
  /** Small indicator lights of all the pieces: colored per vertex, blinking together. */
  private readonly ledMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  private time = 0;
  /** Meters per slat texture repeat (4 slats). */
  private readonly slatTile = 1.2;

  constructor(private readonly scene: THREE.Scene, private readonly physics: PhysicsWorld) {}

  private live(kind: MachineKind, tier: number): Live {
    const own = (t: THREE.Texture) => {
      const c = t.clone();
      c.needsUpdate = true;
      return c;
    };
    return {
      belt: new THREE.MeshStandardMaterial({ map: own(this.beltTex[tier - 1]), roughness: 0.9, metalness: 0 }),
      slat: kind === 'receiver' ? new THREE.MeshStandardMaterial({ map: own(this.slatTex), roughness: 0.55, metalness: 0.5 }) : null,
      lamp: new THREE.MeshStandardMaterial({ color: LAMP.run, emissive: LAMP.run, emissiveIntensity: 1.2 }),
      rolls: [], press: null, claw: null, hood: null,
    };
  }

  /** The model of a piece alone, at the origin, for the placing ghost. Kept: do not change it. */
  model(kind: MachineKind, mirror: boolean, tier = 1): THREE.Object3D {
    const key = `${kind}|${mirror}|${tier}`;
    let g = this.models.get(key);
    if (!g) {
      g = new THREE.Group();
      const m: MachineState = { id: '', kind, x: 0, z: 0, rot: 0, mirror, tier };
      const c = new PartContext(g, null, this.physics, mirror ? -1 : 1, () => {}, this.live(kind, tier), tier);
      this.assemble(c, m, { pos: false, neg: false });
      c.finish(this.ledMat);
      this.models.set(key, g);
    }
    return g;
  }

  /** The machine a collider belongs to. */
  fromCollider(handle: number): string | null {
    return this.byCollider.get(handle) ?? null;
  }

  /** Builds, rebuilds or removes pieces to match the state. Returns the pieces that are new, moved or reshaped. */
  syncFromState(state: GameState): MachineState[] {
    const changed: MachineState[] = [];
    const keep = new Set<string>();
    for (const m of state.machines) {
      keep.add(m.id);
      const gates = overflowSides(state, m);
      const shape = `${m.kind}|${m.x}|${m.z}|${m.rot}|${m.mirror}|${gates.pos ? 1 : 0}${gates.neg ? 1 : 0}`;
      const sig = `${shape}|${m.target ?? ''}|${m.split ?? ''}|${tierOf(m)}`;
      const b = this.built.get(m.id);
      if (b && b.sig === sig) continue;
      if (b) this.destroy(m.id);
      this.build(m, sig, shape, gates);
      if (b?.shape !== shape) changed.push(m);
    }
    for (const id of [...this.built.keys()]) if (!keep.has(id)) this.destroy(id);
    return changed;
  }

  /** Per rendered frame while the day goes on: belts and slats move with their piece, beacons show what it is doing. */
  frameUpdate(dt: number, look: (m: string) => PieceLook): void {
    this.time += dt;
    this.ledMat.color.setScalar(this.time % 1.2 < 0.75 ? 1.1 : 0.25);
    for (const [id, b] of this.built) {
      const l = look(id), k = b.speed;
      if (l.moving) b.live.belt.map!.offset.x -= (LINE.speed * k * dt) / this.tile;
      if (l.floor) b.live.slat?.map!.offset.set(b.live.slat.map!.offset.x - (LINE.receiver.floorSpeed * k * dt) / this.slatTile, 0);
      const lamp = b.live.lamp, c = LAMP[l.status];
      if (lamp.color.getHex() !== c) {
        lamp.color.setHex(c);
        lamp.emissive.setHex(c);
      }
      // Jammed: it flashes. Stopped: a steady red.
      lamp.emissiveIntensity = l.status === 'jam' ? (this.time % 0.5 < 0.25 ? 2.2 : 0.1) : 1.2;
      if (b.live.hood && l.reach) b.live.hood.scale.x = (l.reach + 0.05) / (LINE.extractor.outlet + 0.05);
      if (b.live.press && b.live.claw && l.busy) {
        // One bale: the claw digs and lifts, then the press comes down.
        const t = ((this.time * k) / FACTORY.bale.everyS) % 1, dig = Math.sin(Math.min(1, t / 0.55) * Math.PI);
        b.live.claw.position.y = -0.55 * dig;
        b.live.press.position.y = -0.42 * Math.sin(Math.max(0, (t - 0.55) / 0.45) * Math.PI);
      }
      if (b.live.rolls.length === 0) continue;
      const turning = l.status !== 'stop';
      for (const r of b.live.rolls) if (turning) r.mesh.rotation.x += r.dir * dt * (l.busy ? 5 : 1.6) * k;
      // It shakes while it works.
      const j = l.busy ? 0.006 : 0;
      b.group.position.set(b.x + (Math.random() - 0.5) * j, 0, b.z + (Math.random() - 0.5) * j);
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
    for (const m of [b.live.belt, b.live.slat, b.live.lamp]) {
      m?.map?.dispose();
      m?.dispose();
    }
    this.built.delete(id);
  }

  private build(m: MachineState, sig: string, shape: string, gates: { pos: boolean; neg: boolean }): void {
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
    const live = this.live(m.kind, tierOf(m));
    const ctx = new PartContext(group, body, this.physics, side, (h) => this.byCollider.set(h, m.id), live, tierOf(m));
    this.assemble(ctx, m, gates);
    ctx.finish(this.ledMat);
    this.built.set(m.id, { sig, shape, group, body, live, x: m.x, z: m.z, speed: LINE_TIERS[tierOf(m) - 1].speed });
  }

  /** Puts the parts of a piece together. */
  private assemble(ctx: PartContext, m: MachineState, gates: { pos: boolean; neg: boolean }): void {
    const L = MACHINES[m.kind].length;
    switch (m.kind) {
      case 'belt':
      case 'longBelt':
        this.straight(ctx, L, true, true);
        break;
      case 'magnet':
      case 'sorter':
        this.straight(ctx, L, true, false);
        // Low lip on the chute side.
        ctx.box(0, H + LINE.lipHeight / 2, LINE.beltWidth / 2 + 0.02, L, LINE.lipHeight, 0.04, C.rail, { friction: 0.1 });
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
      case 'splitter':
        this.splitter(ctx, L, m);
        break;
      case 'crusher':
        this.crusher(ctx, L);
        break;
      case 'extractor':
        this.extractor(ctx, L);
        break;
      case 'intake':
        this.intake(ctx, L);
        break;
    }
  }

  /** Bin outlet: a claw over the bin's rim, a press in a cabinet with an open window, a hood that drops the bales on the belt. */
  private extractor(c: PartContext, L: number): void {
    const teal = 0x2f7f86, dark = 0x2b2f35, h = L / 2, paint = c.paint(teal), top = 2.25;
    c.box(0, 0.09, 0, L, 0.18, 1.5, dark, { surface: 'paint' });
    // Cabinet: solid below, four posts and a roof around the press above.
    c.box(0, 0.75, 0, L - 0.1, 1.16, 1.3, teal, { surface: 'paint' });
    for (const u of [-1, 1]) for (const v of [-1, 1]) c.box(u * (h - 0.11), 1.78, v * 0.59, 0.12, 0.95, 0.12, teal, { collider: false, surface: 'paint' });
    c.box(0, 1.78, 0, L - 0.12, 0.95, 1.28, 0, { visual: false });
    c.box(0, top + 0.05, 0, L, 0.12, 1.42, teal, { collider: false, surface: 'paint' });
    c.box(0, 1.35, 0, L - 0.16, 0.05, 1.1, dark, { collider: false });
    for (const v of [-1, 1]) for (let i = 0; i < 6; i++) c.box(-h + 0.12 + i * 0.235, 0.3, v * 0.66, 0.12, 0.16, 0.012, i % 2 ? BLACK : YELLOW, { collider: false });
    // Two columns on the roof carry the press' cylinder.
    c.s.rod(CHROME, 0.09, 0.5, c.at(0.12, top + 0.28, 0), [0, 0, 0], 14);
    c.s.rod(paint, 0.15, 0.3, c.at(0.12, top + 0.42, 0), [0, 0, 0], 16);
    c.s.rod('iron', 0.17, 0.05, c.at(0.12, top + 0.58, 0), [0, 0, 0], 16);
    const press = new Sculpt();
    press.rod(CHROME, 0.06, 0.7, [0.12, 2.12, 0], [0, 0, 0], 12);
    press.box('steelDark', 0.72, 0.12, 0.72, [0.12, 1.86, 0]);
    c.live.press = press.mesh();
    c.group.add(c.live.press);
    // Boom and claw over the bin.
    for (const v of [-1, 1]) c.s.bar(c.paint(YELLOW), c.at(-h + 0.2, top + 0.06, v * 0.3), c.at(-h - 0.75, top + 0.26, v * 0.1), 0.045, 8);
    c.s.rod('iron', 0.09, 0.34, c.at(-h - 0.75, top + 0.26, 0), [90, 0, 0], 12);
    const claw = new Sculpt(), cu = -h - 0.75;
    claw.rod('iron', 0.016, 0.9, [cu, top - 0.16, 0], [0, 0, 0], 6);
    claw.rod(tint('white', YELLOW), 0.12, 0.14, [cu, top - 0.62, 0], [0, 0, 0], 12);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.785, x = Math.cos(a), z = Math.sin(a);
      claw.bar('steelDark', [cu + x * 0.08, top - 0.66, z * 0.08], [cu + x * 0.26, top - 0.8, z * 0.26], 0.03, 6);
      claw.bar('steelDark', [cu + x * 0.26, top - 0.8, z * 0.26], [cu + x * 0.06, top - 1.02, z * 0.06], 0.026, 6);
    }
    c.live.claw = claw.mesh();
    c.group.add(c.live.claw);
    // Outlet hood over the belt.
    const hood = new Sculpt();
    for (const v of [-1, 1]) hood.box(paint, 0.95, 0.42, 0.04, [0.42, 1.94, v * 0.42]);
    hood.box(paint, 0.97, 0.05, 0.9, [0.42, 2.17, 0]);
    for (let i = 0; i < 5; i++) hood.box(tint('white', 0x2c3036), 0.012, 0.4, 0.13, [0.91, 1.93, -0.32 + i * 0.16]);
    c.live.hood = hood.mesh();
    c.live.hood.position.x = h;
    c.group.add(c.live.hood);
    c.sign(0, 0.98, 0.665, 1.0, 0.3, fr.line.extractorSign, 0x23282d, 1);
    c.sign(0, 0.98, -0.665, 1.0, 0.3, fr.line.extractorSign, 0x23282d, -1);
    c.sign(0, 0.62, 0.665, 0.42, 0.15, fr.line.tier(c.tier), c.tier === 1 ? 0x23282d : new THREE.Color(c.accent).multiplyScalar(0.45).getHex(), 1);
    c.led(0.4, 0.62, 0.665, 0.05, 0.03, 0.012, 0x5fe36a);
    this.control(c, -h + 0.3, -0.72);
  }

  /** Refinery intake: a belt into a hood at the fence; what is not metal is pushed off to its right. */
  private intake(c: PartContext, L: number): void {
    const w = LINE.beltWidth, half = w / 2, teal = 0x2f7f86, u0 = 0.72, u1 = L / 2, um = (u0 + u1) / 2;
    this.straight(c, L, true, false);
    c.box(0, H + LINE.lipHeight / 2, half + 0.02, L, LINE.lipHeight, 0.04, C.rail, { friction: 0.1 });
    this.rail(c, (-L / 2 + 0.5) / 2, half + 0.05, L / 2 + 0.5);
    // Hood: posts, roof, rubber curtain, open on its right for what is thrown out.
    for (const u of [u0, u1 - 0.05]) for (const v of [-1, 1]) c.box(u, 1.35, v * 0.84, 0.1, 2.7, 0.1, teal, { surface: 'paint' });
    c.box(um, H + 0.75, -0.84, u1 - u0, 1.4, 0.05, teal, { collider: false, surface: 'paint' });
    c.box(um, 2.72, 0, u1 - u0 + 0.1, 0.12, 1.84, teal, { collider: false, surface: 'paint' });
    c.box(u1 - 0.02, H + 0.75, 0, 0.05, 1.5, 1.7, 0x1c2024, { surface: 'paint' });
    for (let i = 0; i < 7; i++) c.box(u0, 2.24, -0.6 + i * 0.2, 0.014, 0.8, 0.17, 0x2c3036, { collider: false });
    c.box(u0 - 0.02, 3.0, 0, 0.1, 0.52, 2.2, 0x23282d, { collider: false, surface: 'paint' });
    c.boardAcross(u0 - 0.08, 3.0, 2.1, 0.44, fr.line.intakeSign, teal);
    for (const v of [-1, 1]) for (let i = 0; i < 5; i++) c.box(u0 - 0.055, 0.5 + i * 0.22, v * 0.84, 0.012, 0.13, 0.11, i % 2 ? BLACK : YELLOW, { collider: false });
  }

  /** A straight belt at the line's height: frame, frictionless slab, moving surface, rails, legs, end rollers. */
  private straight(c: PartContext, L: number, leftRail: boolean, rightRail: boolean): void {
    const w = LINE.beltWidth;
    c.box(0, H - 0.07, 0, L, 0.14, w + 0.06, C.belt, { friction: 0 });
    c.plane(0, H + 0.003, 0, L, w, c.belt, this.tile);
    // Side beams, their top just under the belt so nothing catches on the eject side.
    for (const v of [-1, 1]) c.box(0, H - 0.16, v * (w / 2 + 0.07), L, 0.24, 0.1, c.frame, { collider: false, surface: 'paint' });
    if (leftRail) this.rail(c, 0, -(w / 2 + 0.05), L);
    if (rightRail) this.rail(c, 0, w / 2 + 0.05, L);
    for (const u of [-L / 2 + 0.25, L / 2 - 0.25]) for (const v of [-1, 1]) c.box(u, (H - 0.28) / 2, v * (w / 2 + 0.07), 0.09, H - 0.28, 0.09, C.leg, { surface: 'paint' });
    for (const u of [-L / 2 + 0.25, L / 2 - 0.25]) c.box(u, 0.25, 0, 0.06, 0.06, w + 0.14, C.leg, { collider: false });
    for (const u of [-L / 2 + 0.06, L / 2 - 0.06]) c.cylinderX(u, H - 0.07, 0, 0.07, w + 0.04, C.roller);
    for (const v of [-1, 1]) {
      const fv = v * (w / 2 + 0.07);
      // Flanges of the side beams, bearing housings of the end rollers, feet.
      for (const dy of [-0.045, -0.275]) c.box(0, H + dy, fv + v * 0.015, L - 0.01, 0.03, 0.12, c.frame, { collider: false });
      for (const u of [-L / 2 + 0.12, L / 2 - 0.12]) {
        c.box(u, H - 0.16, fv + v * 0.055, 0.16, 0.13, 0.03, c.accent, { collider: false });
        c.s.rod(CHROME, 0.03, 0.05, c.at(u, H - 0.16, fv + v * 0.075), [90, 0, 0], 8);
      }
      for (const u of [-L / 2 + 0.25, L / 2 - 0.25]) c.box(u, 0.012, fv, 0.18, 0.024, 0.16, C.leg, { collider: false });
      c.s.bar(tint('steel', C.leg), c.at(-L / 2 + 0.27, 0.28, fv), c.at(-L / 2 + 0.75, H - 0.28, fv), 0.022, 5);
      c.s.bar(tint('steel', C.leg), c.at(L / 2 - 0.27, 0.28, fv), c.at(L / 2 - 0.75, H - 0.28, fv), 0.022, 5);
    }
    // Return belt with its idlers, drive motor hanging under the outlet, its cable along the beam.
    c.box(0, H - 0.31, 0, L - 0.3, 0.02, w - 0.06, C.belt, { collider: false });
    for (const u of [-0.55, 0.35]) c.cylinderX(u, H - 0.35, 0, 0.04, w + 0.02, C.roller);
    this.motor(c, L / 2 - 0.62, H - 0.5, 0.28);
    if (c.tier > 1) this.motor(c, -L / 2 + 0.75, H - 0.5, 0.28);
    if (L > 4) for (const v of [-1, 1]) {
      const fv = v * (w / 2 + 0.07);
      c.box(0, (H - 0.28) / 2, fv, 0.09, H - 0.28, 0.09, C.leg, { surface: 'paint' });
      c.box(0, 0.012, fv, 0.18, 0.024, 0.16, C.leg, { collider: false });
    }
    this.tierMarks(c, L);
    this.control(c, -L / 2 + 0.62, -(w / 2 + 0.17));
    c.s.add(tube([c.at(L / 2 - 0.62, H - 0.4, 0.05), c.at(0.3, H - 0.38, -w / 2 + 0.05), c.at(-L / 2 + 0.3, H - 0.36, -w / 2 + 0.02)], 0.014, 5, 3), RUBBER);
    c.led(L / 2 - 0.4, H - 0.13, w / 2 + 0.128, 0.05, 0.03, 0.012, 0x5fe36a);
  }

  /** What tells a speed tier apart on the side beams: a plate, and from Mk II on, light strips and roller covers. */
  private tierMarks(c: PartContext, L: number): void {
    const v0 = LINE.beltWidth / 2 + 0.146;
    for (const v of [-1, 1]) {
      c.sign(L / 2 - 0.95, H - 0.16, v * v0, 0.42, 0.15, fr.line.tier(c.tier), c.tier === 1 ? 0x23282d : new THREE.Color(c.accent).multiplyScalar(0.45).getHex(), v);
      for (let i = 1; i < c.tier; i++) c.box(-0.3, H - 0.1 - i * 0.055, v * (v0 - 0.022), L - 1.9, 0.022, 0.012, c.accent, { collider: false, emissive: true });
    }
    if (c.tier < 3) return;
    for (const u of [-L / 2 + 0.06, L / 2 - 0.06]) for (const v of [-1, 1]) c.s.rod(tint('white', c.accent), 0.1, 0.03, c.at(u, H - 0.09, v * (LINE.beltWidth / 2 + 0.135)), [90, 0, 0], 12);
  }

  /** Switch post beside a piece: green button, red mushroom, and the beacon that shows what the piece is doing. */
  private control(c: PartContext, u: number, v: number, y0 = 0): void {
    const top = Math.max(1.45, y0 + 0.4), out = Math.sign(v) || -1;
    c.box(u, (y0 + top) / 2, v, 0.05, top - y0, 0.05, C.leg, { collider: false });
    if (y0 === 0) c.box(u, 0.012, v, 0.18, 0.024, 0.14, C.leg, { collider: false });
    c.box(u, top - 0.13, v + out * 0.02, 0.17, 0.27, 0.09, YELLOW, { collider: false });
    const f = v + out * 0.07;
    c.s.rod('iron', 0.045, 0.02, c.at(u, top - 0.19, f), [90, 0, 0], 12);
    c.s.rod(tint('white', 0xd3261c, { rough: 0.35 }), 0.04, 0.05, c.at(u, top - 0.19, f + out * 0.02), [90, 0, 0], 12);
    c.s.rod(tint('white', 0x39b557, { rough: 0.35 }), 0.026, 0.03, c.at(u, top - 0.07, f), [90, 0, 0], 10);
    c.s.rod('iron', 0.05, 0.03, c.at(u, top + 0.015, v), [0, 0, 0], 12);
    c.lamp(u, top + 0.095, v, new THREE.CylinderGeometry(0.045, 0.05, 0.13, 12), c.lampMat);
    c.s.rod('iron', 0.048, 0.02, c.at(u, top + 0.17, v), [0, 0, 0], 12);
  }

  /** Splitter: a straight belt, and rollers turning off to the right from the same input, with a nose between them. */
  private splitter(c: PartContext, L: number, m: MachineState): void {
    const w = LINE.beltWidth, half = w / 2, R = LINE.cornerRadius, pu = -L / 2, deg = Math.PI / 180;
    const at = (phi: number, r: number): [number, number] => [pu + Math.cos(phi) * r, R + Math.sin(phi) * r];
    c.box(0, H - 0.07, 0, L, 0.14, w + 0.06, C.belt, { friction: 0 });
    c.box((pu + pu + R + half) / 2, H - 0.07, (half + R) / 2, R + half, 0.14, R - half, C.belt, { friction: 0, visual: false });
    c.plane(0, H + 0.003, 0, L, w, c.belt, this.tile);
    const sector = (r0: number, r1: number, y: number, h: number, ink: Ink, a0 = -Math.PI / 2) => {
      const sh = new THREE.Shape();
      sh.absarc(0, 0, r1, a0, 0, false);
      sh.absarc(0, 0, r0, 0, a0, true);
      c.s.group([pu, y, R * c.side], [0, 0, 0], () => c.s.add(extrude(sh, h, 0, 1, 7).rotateX(Math.PI / 2), ink), [1, 1, c.side]);
    };
    const nose = -25 * deg, frame = c.paint(c.frame);
    sector(R - half, R + half, H - 0.012, 0.125, tint('rubber', C.belt));
    sector(R - half - 0.12, R - half - 0.02, H - 0.15, 0.24, frame);
    sector(R + half + 0.02, R + half + 0.12, H - 0.15, 0.24, frame, nose);
    sector(R + half + 0.06, R + half + 0.1, H + LINE.railHeight - 0.03, 0.045, c.paint(c.accent), nose);
    for (const phi of [-36, -26, -16, -6]) {
      const [u, v] = at(phi * deg, R);
      c.cylinderAlong(u, H + 0.004, v, Math.cos(phi * deg), Math.sin(phi * deg), 0.03, w, C.roller);
    }
    // Rails: all along the left, inside the curve, and both sides of the nose.
    this.rail(c, 0, -(half + 0.05), L);
    const arc = (r: number, a0: number, n: number) => {
      for (let k = 0; k < n; k++) {
        const [u0, v0] = at(a0 * (1 - k / n), r), [u1, v1] = at(a0 * (1 - (k + 1) / n), r);
        c.railSegment(u0, v0, u1, v1, LINE.railHeight);
      }
    };
    arc(R - half - 0.05, -90 * deg, 6);
    arc(R + half + 0.05, nose, 2);
    const [nu, nv] = at(nose, R + half + 0.05);
    this.rail(c, (nu + L / 2) / 2, half + 0.05, L / 2 - nu);
    c.s.rod(c.paint(c.accent), 0.06, LINE.railHeight + 0.08, c.at(nu, H + LINE.railHeight / 2, nv), [0, 0, 0], 12);
    for (const v of [-1, 1]) c.box(v < 0 ? 0 : (nu + L / 2) / 2, H - 0.16, v * (half + 0.07), v < 0 ? L : L / 2 - nu, 0.24, 0.1, c.frame, { collider: false, surface: 'paint' });
    for (const [u, v] of [[-L / 2 + 0.25, -half - 0.07], [L / 2 - 0.25, -half - 0.07], [L / 2 - 0.25, half + 0.07], at(-80 * deg, R - half - 0.05), at(-8 * deg, R - half - 0.05), at(-8 * deg, R + half + 0.05)]) {
      c.box(u, (H - 0.14) / 2, v, 0.09, H - 0.14, 0.09, C.leg, { surface: 'paint' });
      c.box(u, 0.012, v, 0.18, 0.024, 0.18, C.leg, { collider: false });
    }
    for (const u of [-L / 2 + 0.06, L / 2 - 0.06]) c.cylinderX(u, H - 0.07, 0, 0.07, w + 0.04, C.roller);
    this.motor(c, L / 2 - 0.62, H - 0.5, 0.1);
    this.motor(c, -0.35, H - 0.4, 0.75);
    this.control(c, -L / 2 + 0.62, -(half + 0.17));
    c.sign(0.55, H - 0.16, -(half + 0.13), 0.42, 0.15, fr.line.tier(c.tier), c.tier === 1 ? 0x23282d : new THREE.Color(c.accent).multiplyScalar(0.45).getHex(), -1);
    // Board over the fork: where the items go.
    const mode = m.split ?? 'alternate', bu = nu + 0.25;
    for (const v of [-(half + 0.14), half + 0.14]) c.box(bu, (H + 2.35) / 2, v, 0.07, 2.35 - H, 0.07, C.leg, { collider: false });
    c.box(bu, 2.32, 0, 0.1, 0.07, w + 0.36, C.leg, { collider: false });
    c.box(bu, 2.12, 0, 0.05, 0.36, 1.0, BLACK, { collider: false });
    // Arrows seen from the input: straight on (up), to the side.
    const on = 0x5fe36a, off = 0x39424a, side = mode !== 'straight', ahead = mode !== 'side';
    const arrow = (v: number, turn: number, lit: boolean) => c.s.group(c.at(bu - 0.035, 2.12, v), [0, -90, turn], () =>
      c.s.add(extrude([[-0.035, -0.13], [0.035, -0.13], [0.035, 0.02], [0.1, 0.02], [0, 0.13], [-0.1, 0.02], [-0.035, 0.02]], 0.012, 0), tint('white', lit ? on : off, { glow: lit ? 0.8 : 0 })));
    arrow(-0.22, 0, ahead);
    arrow(0.22, -90 * c.side, side);
  }

  /**
   * Crusher: a belt running past an open hopper with two toothed rollers; a covered lift behind it drops the pieces
   * back on the belt through a rubber curtain.
   */
  private crusher(c: PartContext, L: number): void {
    const K = LINE.crusher, h = K.hopper, w = LINE.beltWidth, half = w / 2, orange = C.crusher, dark = 0x2b2f35;
    this.straight(c, L, true, false);
    // Right-hand side of the belt: a lip along the hopper, a rail between it and the outlet, the return slide.
    c.box((h.u0 + h.u1) / 2, H + LINE.lipHeight / 2, half + 0.02, h.u1 - h.u0, LINE.lipHeight, 0.04, C.rail, { friction: 0.1 });
    this.rail(c, (h.u1 + 0.5) / 2, half + 0.05, 0.5 - h.u1);
    const su0 = 0.5, su1 = L / 2 - 0.02, sm = (su0 + su1) / 2, sa = Math.atan2(0.3, 0.72);
    c.box(sm, H + 0.13, half + 0.4, su1 - su0, 0.05, 0.8, C.chute, { friction: 0, rollU: -sa, surface: 'paint' });
    // Guide at the slide's end: back onto the belt, not past it.
    c.wallSegment(su1 - 0.3, half + 0.5, su1, half + 0.06, H - 0.02, LINE.railHeight + 0.05, C.rail);
    // Hopper: solid floor under the rollers, walls, a low lip toward the belt.
    const um = (h.u0 + h.u1) / 2, ul = h.u1 - h.u0, vm = (h.v0 + h.v1) / 2, vl = h.v1 - h.v0, rim = K.rimHeight, y0 = 0.42;
    c.box(um, y0 / 2 + 0.03, vm, ul, y0 - 0.06, vl, dark, { surface: 'paint' });
    c.box(um, (y0 + K.lipHeight) / 2, h.v0 + 0.03, ul, K.lipHeight - y0, 0.06, orange, { friction: 0.1, surface: 'paint' });
    c.box(um, K.lipHeight + 0.01, (half + h.v0) / 2 + 0.05, ul, 0.04, h.v0 - half + 0.06, C.chute, { friction: 0, surface: 'paint' });
    c.box(um, (y0 + rim) / 2, h.v1 - 0.04, ul, rim - y0, 0.08, orange, { friction: 0.1, surface: 'paint' });
    for (const u of [h.u0 + 0.04, h.u1 - 0.04]) c.box(u, (y0 + rim) / 2, vm, 0.08, rim - y0, vl, orange, { friction: 0.1, surface: 'paint' });
    // Nobody climbs in.
    c.box(um, 2.2, vm, ul, 1.4, vl, 0, { visual: false, playerOnly: true });
    // Collar with hazard stripes, ribs, corner posts.
    c.box(um, rim + 0.02, h.v1 - 0.04, ul + 0.1, 0.07, 0.16, BLACK, { collider: false });
    for (const u of [h.u0 + 0.04, h.u1 - 0.04]) {
      c.box(u, rim + 0.02, vm, 0.16, 0.07, vl + 0.06, BLACK, { collider: false });
      for (let i = 0; i < 5; i++) c.box(u, rim + 0.024, h.v0 + 0.2 + i * 0.34, 0.165, 0.07, 0.15, YELLOW, { collider: false });
    }
    for (let i = 0; i < 6; i++) c.box(h.u0 + 0.2 + i * 0.32, rim + 0.024, h.v1 - 0.04, 0.14, 0.07, 0.165, YELLOW, { collider: false });
    for (let i = 0; i < 4; i++) c.box(h.u0 + 0.3 + i * 0.47, (y0 + rim) / 2 - 0.02, h.v1 + 0.03, 0.1, rim - y0 - 0.1, 0.07, orange, { collider: false });
    for (const u of [h.u0 + 0.1, h.u1 - 0.1]) for (const v of [h.v0 + 0.1, h.v1 - 0.1]) c.box(u, 0.03, v, 0.26, 0.06, 0.26, C.leg, { collider: false });
    // Toothed rollers, seen from above, turning toward each other.
    for (const k of [-1, 1]) {
      const roll = new Sculpt();
      roll.rod('steel', 0.17, ul - 0.2, [0, 0, 0], [0, 0, 90], 14);
      for (let i = 0; i < 9; i++) {
        const x = -ul / 2 + 0.2 + i * ((ul - 0.4) / 8) + k * 0.05;
        roll.rod('iron', 0.215, 0.07, [x, 0, 0], [0, 0, 90], 14);
        for (let j = 0; j < 6; j++) {
          const a = (j / 6) * Math.PI * 2 + i * 0.35;
          roll.box('steelLight', 0.065, 0.12, 0.09, [x, Math.cos(a) * 0.25, Math.sin(a) * 0.25], [(a * 180) / Math.PI + 22 * k, 0, 0]);
        }
      }
      const mesh = roll.mesh();
      mesh.position.set(...c.at(um, K.rollerY, vm + k * 0.33));
      c.group.add(mesh);
      c.live.rolls.push({ mesh, dir: -k * c.side });
    }
    // Drive: two big motors on the back end wall, a belt guard, hydraulic hoses, a gauge.
    const bu = h.u0 - 0.09;
    c.box(bu, 0.75, vm, 0.1, 0.62, 1.15, dark, { collider: false, surface: 'paint' });
    for (const k of [-1, 1]) {
      const v = vm + k * 0.33;
      c.s.rod(tint('white', c.accent), 0.13, 0.05, c.at(bu - 0.07, K.rollerY, v), [0, 0, 90], 16);
      c.s.rod('steelLight', 0.05, 0.08, c.at(bu - 0.08, K.rollerY, v), [0, 0, 90], 10);
      c.s.add(tube([c.at(bu, 0.95, v), c.at(bu - 0.06, 1.25, v), c.at(h.u0 + 0.02, 1.42, v + 0.05)], 0.022, 6, 4), RUBBER);
    }
    // Closed lift behind the outlet, fed by a duct from under the rollers.
    const tu0 = 0.35, tu1 = L / 2 - 0.08, tm = (tu0 + tu1) / 2, tl = tu1 - tu0, tv0 = 1.36, tv1 = h.v1, th = 2.15;
    c.box((h.u1 + tu0) / 2, 0.27, vm + 0.2, tu0 - h.u1 + 0.06, 0.46, 0.8, dark, { surface: 'paint' });
    c.box(tm, th / 2, (tv0 + tv1) / 2 + 0.06, tl, th, tv1 - tv0 - 0.12, orange, { friction: 0.1, surface: 'paint' });
    c.box(tm, th + 0.03, (tv0 + tv1) / 2, tl + 0.1, 0.07, tv1 - tv0 + 0.1, dark, { collider: false });
    // Outlet: a frame around a dark opening, rubber strips.
    c.box(tm, 1.6, tv0 + 0.05, tl - 0.24, 0.8, 0.02, 0x0c0d0f, { collider: false });
    for (const u of [tu0 + 0.06, tu1 - 0.06]) c.box(u, 1.6, tv0 - 0.04, 0.12, 1.0, 0.2, orange, { collider: false });
    c.box(tm, 2.05, tv0 - 0.1, tl, 0.12, 0.34, orange, { collider: false });
    for (let i = 0; i < 9; i++) c.box(tu0 + 0.2 + i * ((tl - 0.4) / 8), 1.66 + (i % 2) * 0.03, tv0 - 0.02 - (i % 2) * 0.02, 0.15, 0.62, 0.012, BLACK, { collider: false });
    // Back of the lift: ribs, a hatch, the name, cooling fins, a chimney with its rain cap.
    for (let i = 0; i < 3; i++) c.box(tu0 + 0.2 + i * ((tl - 0.4) / 2), th / 2, tv1 + 0.02, 0.09, th - 0.2, 0.06, orange, { collider: false });
    c.s.rod('iron', 0.09, 0.5, c.at(tu1 - 0.3, th + 0.28, tv1 - 0.3), [0, 0, 0], 12);
    c.s.add(lathe([[0.16, 0], [0.13, 0.05], [0, 0.09]], 14), 'iron', c.at(tu1 - 0.3, th + 0.58, tv1 - 0.3));
    c.sign(um, 1.12, h.v1 + 0.075, 1.3, 0.34, fr.line.crusherSign, dark, 1);
    c.sign(tm, 1.95 + 0.1, tv0 - 0.275, 1.1, 0.16, fr.line.crusherSign, dark, -1);
    c.sign(um, 0.78, h.v1 + 0.075, 0.9, 0.18, fr.line.crusherWarning, 0x8a2018, 1);
    c.led(tu0 + 0.25, th + 0.1, tv0 + 0.2, 0.08, 0.08, 0.08, 0xffa21f);
    c.led(tu1 - 0.25, th + 0.1, tv0 + 0.2, 0.08, 0.08, 0.08, 0xffa21f);
  }

  /** A finned drive motor lying across the flow, with its gearbox and terminal box. */
  private motor(c: PartContext, u: number, y: number, v: number): void {
    const paint = tint('white', 0x2f7f9e, { rough: 0.45, metal: 0.2, wear: 0.2 });
    c.s.rod(paint, 0.1, 0.34, c.at(u, y, v), [90, 0, 0], 12);
    for (let i = 0; i < 5; i++) c.s.rod(paint, 0.115, 0.018, c.at(u, y, v - 0.11 + i * 0.055), [90, 0, 0], 12, 0);
    c.s.rod('iron', 0.105, 0.06, c.at(u, y, v + 0.19), [90, 0, 0], 12);
    c.box(u, y + 0.02, v - 0.25, 0.22, 0.24, 0.17, C.leg, { collider: false });
    c.box(u - 0.09, y + 0.09, v, 0.1, 0.08, 0.13, BLACK, { collider: false });
    c.box(u, y + 0.13, v - 0.1, 0.3, 0.025, 0.42, C.leg, { collider: false });
  }

  private rail(c: PartContext, u: number, v: number, len: number, alongV = false): void {
    const h = LINE.railHeight;
    if (alongV) c.box(u, H + h / 2, v, 0.06, h, len, C.rail, { friction: 0.1, surface: 'paint' });
    else {
      c.box(u, H + h / 2, v, len, h, 0.06, C.rail, { friction: 0.1 });
      const out = Math.sign(v) * 0.045;
      c.box(u, H + h - 0.03, v + out, len, 0.045, 0.03, c.accent, { collider: false });
      for (const du of [-len / 2 + 0.3, 0, len / 2 - 0.3]) c.box(u + du, H + h * 0.4, v + out, 0.07, h * 0.8, 0.035, C.leg, { collider: false });
    }
  }

  /**
   * Separators: a frictionless sloped plate from the belt's edge to the footprint's edge. No guard at the belt's edge:
   * it caught wide items riding past.
   */
  private chute(c: PartContext, L: number): void {
    const v0 = LINE.beltWidth / 2 + 0.03, v1 = MACHINES.magnet.right + LINE.chuteOverhang;
    const y0 = H - 0.02, y1 = LINE.chuteLipHeight;
    const len = Math.hypot(v1 - v0, y0 - y1);
    const a = Math.atan2(y0 - y1, v1 - v0);
    const cl = L - 0.1;
    // Rotated about u: the plate slopes down toward +v.
    c.box(0, (y0 + y1) / 2 - 0.03, (v0 + v1) / 2, cl, 0.05, len, C.chute, { friction: 0, rollU: a, surface: 'paint' });
    // A guard at the far end, clear of the belt's edge: what was knocked onto the plate goes down it, not past it.
    const g0 = v0 + LINE.chuteGuardGap, gm = (g0 + v1) / 2, gy = y0 + ((gm - v0) / (v1 - v0)) * (y1 - y0);
    c.box(cl / 2 - 0.03, gy + 0.1, gm, 0.05, 0.3, (v1 - g0) / Math.cos(a), C.chute, { friction: 0, rollU: a, surface: 'paint' });
    // Raised edges and stiffeners under the plate (visual), a yellow lip.
    const mid: V3 = [0, (y0 + y1) / 2, (v0 + v1) / 2];
    for (const k of [-1, 1]) c.box(k * (cl / 2 - 0.015), mid[1] - 0.02, mid[2], 0.03, 0.1, len, c.frame, { collider: false, rollU: a });
    for (const k of [-0.8, 0, 0.8]) c.box(k, mid[1] - 0.085, mid[2], 0.06, 0.06, len - 0.1, C.leg, { collider: false, rollU: a });
    c.box(0, y1 - 0.035, v1 - 0.03, cl, 0.05, 0.06, c.accent, { collider: false, rollU: a });
    // Support legs under the lip.
    const legV = MACHINES.magnet.right - 0.1;
    const legY = y0 - ((legV - v0) / (v1 - v0)) * (y0 - y1);
    for (const u of [-cl / 2 + 0.1, cl / 2 - 0.1]) c.box(u, legY / 2, legV, 0.08, legY, 0.08, C.leg, { surface: 'paint' });
  }

  /** Overband magnet: a blue housing over the belt, on posts on the far side, with a cross belt to the chute. */
  private magnet(c: PartContext): void {
    const y = H + LINE.hoodClearance;
    const pv = -LINE.postOffset;
    for (const u of [-0.95, 0.95]) c.box(u, y / 2 + 0.2, pv, 0.12, y + 0.4, 0.12, c.frame, { surface: 'paint' });
    c.box(0, y + 0.42, pv, 2.0, 0.12, 0.12, c.frame, { collider: false, surface: 'paint' });
    // Arm from the posts to the housing, then the housing over the belt and the chute side.
    c.box(0, y + 0.42, (pv - 0.6) / 2, 0.3, 0.1, -pv - 0.6 + 0.1, c.frame, { collider: false, surface: 'paint' });
    c.box(0, y + 0.2, 0.15, 1.3, 0.3, 1.5, C.magnet, { surface: 'paint' });
    c.plane(0, y + 0.03, 0.15, 1.2, 1.5, c.belt, this.tile, true);
    const steel = tint('steel', c.frame, { wear: 0.2 });
    // Cooling fins and lifting eyes on the coil housing, end rollers of the cross belt, hazard corners.
    for (let i = 0; i < 7; i++) c.box(-0.45 + i * 0.15, y + 0.385, 0.15, 0.04, 0.08, 1.1, C.magnet, { collider: false });
    for (const v of [-0.6, 0.9]) {
      c.s.rod(CHROME, 0.055, 1.26, c.at(0, y + 0.085, v), [0, 0, 90], 10);
      for (const u of [-0.5, 0.5]) c.s.bar(CHROME, c.at(u, y + 0.34, v * 0.8), c.at(u * 0.3, y + 0.62, v * 0.3 - 0.1), 0.014, 5);
    }
    for (const u of [-1, 1]) for (const v of [-0.56, 0.86]) for (let i = 0; i < 3; i++) c.box(u * 0.652, y + 0.12 + i * 0.08, v, 0.012, 0.08, 0.1, i % 2 ? BLACK : YELLOW, { collider: false });
    // Hoist trolley on the arm, motor of the cross belt, control box on a post, cables.
    c.box(0, y + 0.6, -0.1, 0.34, 0.2, 0.34, YELLOW, { collider: false });
    c.box(0, y + 0.52, (pv - 0.1) / 2, 0.16, 0.12, -pv + 0.1, c.frame, { collider: false });
    c.s.rod('iron', 0.09, 0.3, c.at(0.78, y + 0.2, 0.86), [0, 0, 90], 12);
    this.cabinet(c, -0.95, pv, 0x5fe36a);
    c.s.add(tube([c.at(-0.95, 1.55, pv), c.at(-0.9, y + 0.55, pv + 0.05), c.at(-0.4, y + 0.62, -0.5), c.at(-0.3, y + 0.38, -0.3)], 0.022, 6, 4), RUBBER);
    for (const u of [-0.95, 0.95]) {
      c.box(u, 0.015, pv, 0.26, 0.03, 0.24, C.leg, { collider: false });
      c.s.bar(steel, c.at(u, y + 0.1, pv), c.at(u * 0.6, y + 0.4, pv), 0.03, 6);
    }
    for (const v of [-1, 1]) c.sign(0, y + 0.2, 0.15 + v * 0.76, 1.1, 0.26, fr.machines.magnetSign, C.magnet, v);
  }

  /** Electric cabinet on a post at (u, v), its door facing away from the belt. */
  private cabinet(c: PartContext, u: number, v: number, led: number): void {
    const d = v - 0.1;
    c.box(u, 1.3, d, 0.34, 0.46, 0.12, 0xd8d2c4, { collider: false });
    c.box(u, 1.42, d - 0.062, 0.2, 0.1, 0.01, 0x16303a, { collider: false });
    c.s.rod('tail', 0.03, 0.03, c.at(u + 0.09, 1.2, d - 0.07), [90, 0, 0], 10);
    c.s.rod(tint('white', 0x46a05a), 0.022, 0.025, c.at(u, 1.2, d - 0.068), [90, 0, 0], 10);
    c.box(u - 0.13, 1.28, d - 0.066, 0.015, 0.12, 0.015, BLACK, { collider: false });
    for (let i = 0; i < 3; i++) c.led(u - 0.06 + i * 0.05, 1.42, d - 0.07, 0.028, 0.028, 0.006, i ? led : 0xffb040);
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
    c.box(0, H + 0.3, pv, 1.3, 0.08, 0.08, c.frame, { collider: false, surface: 'paint' });
    for (const u of [-0.75, 0.75]) c.box(u, 0.015, pv, 0.24, 0.03, 0.22, C.leg, { collider: false });
    // Hood details: a colored band, vents and a cooling fan on top, rubber curtains at both ends, light rail.
    const zc = (pv + 0.75) / 2 - 0.05, zw = 0.75 - pv;
    c.box(0, y + 0.345, zc, 1.62, 0.05, zw + 0.02, c.frame, { collider: false });
    c.box(0, y + 0.02, zc, 1.62, 0.04, zw + 0.02, c.frame, { collider: false });
    c.s.rod('iron', 0.2, 0.08, c.at(0.4, y + 0.4, zc), [0, 0, 0], 16);
    for (let i = 0; i < 3; i++) c.s.box('steelLight', 0.36, 0.015, 0.03, c.at(0.4, y + 0.445, zc), [0, i * 60, 0]);
    for (let i = 0; i < 5; i++) c.box(-0.5 + i * 0.09, y + 0.375, zc, 0.04, 0.02, 0.6, BLACK, { collider: false });
    for (const u of [-1, 1]) for (let i = 0; i < 8; i++) c.box(u * 0.79, y - 0.03, -0.55 + i * 0.155, 0.012, 0.1, 0.13, BLACK, { collider: false });
    // Air tank and hoses feeding the nozzles, control cabinet.
    c.s.rod(tint('white', 0x2f7f9e, { wear: 0.2 }), 0.12, 0.9, c.at(0.05, 0.55, pv + 0.02), [0, 0, 90], 14);
    for (const u of [-0.35, 0.45]) c.box(u, 0.55, pv, 0.05, 0.27, 0.27, C.leg, { collider: false });
    c.box(0, 0.4, pv, 1.5, 0.06, 0.08, C.leg, { collider: false });
    for (const u of [-0.3, 0.3]) c.s.add(tube([c.at(u, 0.66, pv), c.at(u * 1.3, 0.95, pv - 0.05), c.at(u, H + 0.28, pv)], 0.016, 5, 4), RUBBER);
    this.cabinet(c, -0.75, pv, MATERIALS[target].color);
    // The sign's text is white: a light material gets a darker plate.
    const tone = MATERIALS[target].color;
    const bg = contrastText(tone) === '#ffffff' ? tone : new THREE.Color(tone).multiplyScalar(0.3).getHex();
    const label = fr.machines.sorterSign(fr.binSigns[target]);
    const hc = (pv + 0.75) / 2 - 0.05, hh = (0.75 - pv) / 2;
    for (const v of [-1, 1]) c.sign(0, y + 0.18, hc + v * (hh + 0.01), 1.4, 0.28, label, bg, v);
  }

  /**
   * Corner: a quarter ring of radial rollers around the pivot (−L/2, R), between curved rails (polylines) on both
   * sides, on a frictionless deck.
   */
  private corner(c: PartContext, L: number): void {
    const R = LINE.cornerRadius, pu = -L / 2, pv = R;
    const d = MACHINES.corner;
    const deckU = (pu + (pu + R + d.left)) / 2;
    c.box(deckU, H - 0.07, (pv - R - d.left + pv) / 2 + 0, R + d.left, 0.14, R + d.left, C.belt, { friction: 0, visual: false });
    const at = (phi: number, r: number): [number, number] => [pu + Math.cos(phi) * r, pv + Math.sin(phi) * r];
    const deg = Math.PI / 180;
    for (let k = 0; k <= 9; k++) {
      const phi = (-90 + k * 10) * deg;
      const [u, v] = at(phi, R);
      c.cylinderAlong(u, H + 0.012, v, Math.cos(phi), Math.sin(phi), 0.035, LINE.beltWidth, C.roller);
    }
    // Rails: polylines just outside the belt, inside and outside the curve.
    // Deck and side beams following the curve; motor under it.
    const sector = (r0: number, r1: number, y: number, h: number, ink: Ink) => {
      const sh = new THREE.Shape();
      sh.absarc(0, 0, r1, -Math.PI / 2, 0, false);
      sh.absarc(0, 0, r0, 0, -Math.PI / 2, true);
      c.s.group([pu, y, pv * c.side], [0, 0, 0], () => c.s.add(extrude(sh, h, 0, 1, 7).rotateX(Math.PI / 2), ink), [1, 1, c.side]);
    };
    const half = LINE.beltWidth / 2, frame = c.paint(c.frame);
    sector(R - half, R + half, H - 0.07, 0.13, tint('rubber', C.belt));
    sector(R - half - 0.12, R - half - 0.02, H - 0.15, 0.24, frame);
    sector(R + half + 0.02, R + half + 0.12, H - 0.15, 0.24, frame);
    sector(R + half + 0.06, R + half + 0.1, H + LINE.railHeight - 0.03, 0.045, c.paint(c.accent));
    const [mu, mv] = at(-45 * deg, R);
    this.motor(c, mu, H - 0.33, mv);
    c.box(mu, H - 0.17, mv, 0.5, 0.05, 0.6, C.leg, { collider: false });
    const [ku, kv] = at(-45 * deg, R + half + 0.22);
    this.control(c, ku, kv);
    if (c.tier > 1) {
      const [nu, nv] = at(-70 * deg, R);
      this.motor(c, nu, H - 0.33, nv);
      for (let i = 1; i < c.tier; i++) sector(R + half + 0.12, R + half + 0.13, H - 0.12 - i * 0.055, 0.022, tint('white', c.accent, { glow: 0.6 }));
    }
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
        c.box(u, 0.012, v, 0.18, 0.024, 0.18, C.leg, { collider: false });
      }
    }
  }

  /** Feeder: a flat mouth on the ground between yellow walls, then an incline up to the belt height. */
  private feeder(c: PartContext, L: number): void {
    const half = LINE.feederMouthWidth / 2;
    const wallH = LINE.feederWallHeight;
    // Mouth: a moving surface painted on the ground (no collider: the ground carries the items).
    c.plane(-L / 2 + LINE.feederMouth / 2, 0.012, 0, LINE.feederMouth, LINE.feederMouthWidth, c.belt, this.tile);
    c.box(-L / 2 + 0.04, 0.01, 0, 0.08, 0.02, LINE.feederMouthWidth, 0xe8c22a, { collider: false });
    for (const v of [-1, 1]) {
      const wv = v * (half + 0.05);
      c.box(-L / 2 + LINE.feederMouth / 2, wallH / 2, wv, LINE.feederMouth, wallH, 0.1, C.feeder, { friction: 0.1, surface: 'paint' });
      // Hazard stripes on the mouth's walls.
      c.box(-L / 2 + 0.06, wallH / 2, wv, 0.12, wallH + 0.01, 0.11, 0x1d1f22, { collider: false });
    }
    // Flared caps, ribs and a warning beacon on the mouth's walls.
    for (const v of [-1, 1]) {
      const wv = v * (half + 0.05), um = -L / 2 + LINE.feederMouth / 2;
      c.box(um, wallH + 0.01, wv, LINE.feederMouth, 0.06, 0.15, BLACK, { collider: false });
      for (const du of [-0.4, 0.1, 0.55]) c.box(um + du, wallH / 2, wv + v * 0.07, 0.08, wallH, 0.05, C.feeder, { collider: false });
      c.s.rod('iron', 0.05, 0.05, c.at(-L / 2 + 0.12, wallH + 0.06, wv), [0, 0, 0], 10);
      c.led(-L / 2 + 0.12, wallH + 0.12, wv, 0.075, 0.08, 0.075, 0xffa21f);
    }
    this.incline(c, -L / 2 + LINE.feederMouth, 0, L / 2);
    this.control(c, L / 2 - 1, -(half + 0.05), 1.45);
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
    c.plane(cu + nU * 0.004, cy + nY * 0.004, 0, len, LINE.beltWidth + 0.2, c.belt, this.tile, false, a);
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
    // Walls: caps and ribs following the slope; braces between the legs; motor under the head.
    for (const v of [-1, 1]) {
      const wv = v * (half + 0.05), k = wallH;
      c.box(cu + nU * k, cy + nY * k, wv, len, 0.06, 0.15, BLACK, { collider: false, pitch: a });
      for (let i = 0; i < 4; i++) {
        const t = -len / 2 + 0.35 + (i * (len - 0.7)) / 3, m = wallH / 2 - 0.05;
        c.box(cu + Math.cos(a) * t + nU * m, cy + Math.sin(a) * t + nY * m, wv + v * 0.07, 0.09, wallH, 0.05, C.feeder, { collider: false, pitch: a });
      }
      c.s.bar(tint('steel', C.leg), c.at(u1 - 0.2, 0.15, wv), c.at(cu + 0.3, yAt(cu + 0.3) - 0.15, wv), 0.025, 6);
      for (const u of [u1 - 0.2, cu + 0.3]) c.box(u, 0.012, wv, 0.2, 0.024, 0.2, C.leg, { collider: false });
    }
    // Guides closing in to the next belt's width at the top: nothing stops beside its rails and falls off.
    const gu = u1 - LINE.inclineGuide, gy = yAt(gu) + 0.05;
    for (const v of [-1, 1]) c.wallSegment(gu, v * (half - 0.03), u1 - 0.02, v * (LINE.beltWidth / 2 + 0.06), gy, H + LINE.railHeight - gy, C.rail);
    this.motor(c, u1 - 0.45, H - 0.52, 0.45);
    if (c.tier > 1) this.motor(c, u1 - 0.45, H - 0.52, -0.35);
    for (let i = 1; i < c.tier; i++) for (const v of [-1, 1]) c.box(cu + nU * (0.25 + i * 0.07), cy + nY * (0.25 + i * 0.07), v * (half + 0.105), len - 0.5, 0.025, 0.012, c.accent, { collider: false, emissive: true, pitch: a });
    c.led(lu - 0.065, ly, half - 0.1, 0.01, 0.05, 0.05, 0xff5040);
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
    c.plane(u0 + (fl + fn) / 2, fh + 0.004, 0, fl + fn, W, c.slat, this.slatTile);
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
      // Caps and ribs of the walls, rams holding the gate.
      c.box(u0 + wl / 2, fh + h, v * (W / 2 + 0.05), wl, 0.06, 0.16, BLACK, { collider: false });
      for (let k = 0; k < 6; k++) c.box(u0 + 0.6 + (k * (wl - 1)) / 5, (fh + h) / 2, v * (W / 2 + 0.13), 0.1, fh + h - 0.03, 0.08, C.feeder, { collider: false });
      const ru = uf - ol / 2;
      c.s.bar(tint('white', 0xc8452e, { wear: 0.2 }), c.at(ru, fh + h + 1.22, v * (W / 2 + 0.05)), c.at(ru, fh + h + 0.8, v * (W / 2 + 0.05)), 0.05, 8);
      if (!overflow) c.s.bar(CHROME, c.at(ru, fh + h + 0.8, v * (W / 2 + 0.05)), c.at(ru, fh + h - 0.02, v * (W / 2 + 0.05)), 0.025, 8);
      c.led(uf, fh + h + 1.24, v * (W / 2 + 0.05), 0.1, 0.09, 0.1, overflow ? 0xffa21f : 0x5fe36a);
      // Posts at the corners.
      c.box(u0 + 0.1, (fh + h + 0.1) / 2, v * (W / 2 + 0.05), 0.14, fh + h + 0.1, 0.14, 0x1d1f22, { surface: 'paint' });
      c.box(uf, (fh + h + 1.2) / 2, v * (W / 2 + 0.05), 0.14, fh + h + 1.2, 0.14, 0x1d1f22, { surface: 'paint' });
    }
    // Control box with its running light, on the funnel's left.
    c.box(uk - 0.3, 0.6, -(mouthHalf + 0.7), 0.4, 1.2, 0.35, c.frame, { surface: 'paint' });
    const cv = -(mouthHalf + 0.7);
    c.lamp(uk - 0.3, 1.05, cv + 0.18, new THREE.BoxGeometry(0.12, 0.12, 0.02), c.lampMat);
    // Beacon on a stalk, buttons, rain cap, cable down to the deck.
    c.s.rod(CHROME, 0.02, 0.4, c.at(uk - 0.3, 1.4, cv), [0, 0, 0], 8);
    c.lamp(uk - 0.3, 1.66, cv, new THREE.CylinderGeometry(0.06, 0.07, 0.13, 14), c.lampMat);
    c.s.add(lathe([[0.085, 0], [0.07, 0.03], [0, 0.04]], 14), 'iron', c.at(uk - 0.3, 1.725, cv));
    c.box(uk - 0.3, 1.215, cv, 0.48, 0.03, 0.43, C.leg, { collider: false });
    for (const [du, ink] of [[-0.1, 'tail'], [0, 'amber'], [0.1, 'brass']] as const) c.s.rod(ink, 0.028, 0.03, c.at(uk - 0.3 + du, 0.92, cv + 0.185), [90, 0, 0], 10);
    c.box(uk - 0.3, 0.3, cv + 0.18, 0.3, 0.3, 0.012, C.leg, { collider: false });
    // Emergency stop: a big red mushroom on a yellow plate, on the side the player comes from.
    c.box(uk - 0.3, 0.98, cv - 0.185, 0.24, 0.24, 0.02, YELLOW, { collider: false });
    c.s.rod('iron', 0.06, 0.04, c.at(uk - 0.3, 0.98, cv - 0.21), [90, 0, 0], 14);
    c.s.rod(tint('white', 0xd3261c, { rough: 0.35 }), 0.09, 0.05, c.at(uk - 0.3, 0.98, cv - 0.25), [90, 0, 0], 18);
    c.sign(uk - 0.3, 0.72, cv - 0.182, 0.36, 0.2, fr.line.tier(c.tier), c.tier === 1 ? 0x23282d : new THREE.Color(c.accent).multiplyScalar(0.45).getHex(), -1);
    c.s.add(tube([c.at(uk - 0.45, 0.1, cv + 0.1), c.at(uk - 0.7, 0.03, cv + 0.25), c.at(uk - 0.9, 0.03, cv + 0.75)], 0.022, 6, 4), RUBBER);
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
  /** Painted sheet metal: chipped paint. */
  surface?: 'paint';
  emissive?: boolean;
  /** False: collider only. */
  visual?: boolean;
  /** Only the player bumps into it. */
  playerOnly?: boolean;
}

/** Builds parts of one piece in its flow frame, mirroring v when needed. */
class PartContext {
  /** Everything that doesn't move, merged into one mesh. */
  readonly s = new Sculpt();
  private readonly leds = new Sculpt();

  constructor(
    readonly group: THREE.Group,
    /** Null: only the looks (the placing ghost). */
    readonly body: RAPIER.RigidBody | null,
    readonly physics: PhysicsWorld,
    readonly side: number,
    readonly onCollider: (handle: number) => void,
    readonly live: Live,
    readonly tier: number,
  ) {}

  get belt(): THREE.Material { return this.live.belt; }
  get slat(): THREE.Material { return this.live.slat!; }
  get lampMat(): THREE.Material { return this.live.lamp; }
  get frame(): number { return LINE_TIERS[this.tier - 1].frame; }
  get accent(): number { return LINE_TIERS[this.tier - 1].accent; }

  private collide(desc: RAPIER.ColliderDesc): void {
    if (this.body) this.onCollider(this.physics.world.createCollider(desc, this.body).handle);
  }

  /** Position in the flow frame → in the group (mirrored). */
  at(u: number, y: number, v: number): V3 {
    return [u, y, v * this.side];
  }

  paint(color: number): Ink {
    return tint('white', color, { rough: 0.5, metal: 0.18, wear: 0.22 });
  }

  /** Puts the merged meshes in the group, once every part is there. */
  finish(ledMat: THREE.Material): void {
    this.group.add(this.s.mesh());
    if (!this.leds.triangles) return;
    const m = this.leds.mesh(ledMat);
    m.castShadow = m.receiveShadow = false;
    this.group.add(m);
  }

  /** A small blinking light. */
  led(u: number, y: number, v: number, lu: number, ly: number, lv: number, color: number): void {
    this.leds.box(tint('white', color), lu, ly, lv, this.at(u, y, v));
  }

  /** A light with a material of its own. */
  lamp(u: number, y: number, v: number, geo: THREE.BufferGeometry, mat: THREE.Material): void {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...this.at(u, y, v));
    this.group.add(m);
  }

  box(u: number, y: number, v: number, lu: number, ly: number, lv: number, color: number, o: BoxOpts = {}): void {
    const z = v * this.side;
    const rx = (o.rollU ?? 0) * this.side, rz = o.pitch ?? 0;
    if (o.visual !== false) {
      const ink = o.emissive ? tint('white', color, { glow: 0.6 }) : o.surface ? this.paint(color) : tint('white', color, { rough: 0.6, metal: 0.2 });
      this.s.box(ink, lu, ly, lv, [u, y, z], [THREE.MathUtils.radToDeg(rx), 0, THREE.MathUtils.radToDeg(rz)]);
    }
    if (o.collider === false) return;
    const R = this.physics.rapier;
    _q.setFromEuler(_e.set(rx, 0, rz, 'XYZ'));
    const desc = R.ColliderDesc.cuboid(lu / 2, ly / 2, lv / 2)
      .setTranslation(u, y, z)
      .setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })
      .setFriction(o.friction ?? 0.7);
    if (o.friction !== undefined && o.friction < 0.3) desc.setFrictionCombineRule(R.CoefficientCombineRule.Min);
    if (o.playerOnly) desc.setCollisionGroups(BARRIER_GROUPS);
    this.collide(desc);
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
    this.s.box(this.paint(LINE.colors.rail), len, h, 0.06, [(u0 + u1) / 2, H + h / 2, (z0 + z1) / 2], [0, THREE.MathUtils.radToDeg(yaw), 0]);
    const R = this.physics.rapier;
    _q.setFromEuler(_e.set(0, yaw, 0));
    const desc = R.ColliderDesc.cuboid(len / 2, h / 2, 0.03)
      .setTranslation((u0 + u1) / 2, H + h / 2, (z0 + z1) / 2)
      .setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })
      .setFriction(0.1)
      .setFrictionCombineRule(R.CoefficientCombineRule.Min);
    this.collide(desc);
  }

  /** A wall standing on y0, h high, from (u0, v0) to (u1, v1), with its collider. */
  wallSegment(u0: number, v0: number, u1: number, v1: number, y0: number, h: number, color: number): void {
    const len = Math.hypot(u1 - u0, v1 - v0);
    const z0 = v0 * this.side, z1 = v1 * this.side;
    const yaw = Math.atan2(-(z1 - z0), u1 - u0);
    const mid: V3 = [(u0 + u1) / 2, y0 + h / 2, (z0 + z1) / 2], turn: V3 = [0, THREE.MathUtils.radToDeg(yaw), 0];
    this.s.box(this.paint(color), len, h, 0.1, mid, turn);
    this.s.box(tint('white', BLACK), len, 0.06, 0.15, [mid[0], y0 + h, mid[2]], turn);
    const R = this.physics.rapier;
    _q.setFromEuler(_e.set(0, yaw, 0));
    const desc = R.ColliderDesc.cuboid(len / 2, h / 2, 0.05)
      .setTranslation((u0 + u1) / 2, y0 + h / 2, (z0 + z1) / 2)
      .setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })
      .setFriction(0.1)
      .setFrictionCombineRule(R.CoefficientCombineRule.Min);
    this.collide(desc);
  }

  /** Roller across the belt (axis along v). */
  cylinderX(u: number, y: number, v: number, r: number, len: number, color: number): void {
    this.s.rod(tint('steelLight', color), r, len, this.at(u, y, v), [90, 0, 0], 12, 0);
  }

  /** Short nozzle pointing toward +v. */
  cylinderV(u: number, y: number, v: number, r: number, len: number, color: number): void {
    this.s.rod(tint('steelLight', color), r, len, this.at(u, y, v), [90, 0, 0], 8);
  }

  /** A roller lying flat along the direction (du, dv). */
  cylinderAlong(u: number, y: number, v: number, du: number, dv: number, r: number, len: number, color: number): void {
    const k = len / 2;
    this.s.bar(tint('steelLight', color), this.at(u - du * k, y, v - dv * k), this.at(u + du * k, y, v + dv * k), r, 8);
  }

  /** A sign facing outward on the side `v` (±1) of a housing. */
  /** A sign across the flow, read by what comes in. */
  boardAcross(u: number, y: number, w: number, h: number, text: string, bg: number): void {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), signMaterial(text, bg));
    mesh.position.set(u, y, 0);
    mesh.rotation.y = -Math.PI / 2;
    this.group.add(mesh);
  }

  sign(u: number, y: number, v: number, w: number, h: number, text: string, bg: number, facing: number): void {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), signMaterial(text, bg));
    mesh.position.set(u, y, v * this.side + 0.005 * facing * this.side);
    mesh.rotation.y = facing * this.side > 0 ? 0 : Math.PI;
    this.group.add(mesh);
  }
}
