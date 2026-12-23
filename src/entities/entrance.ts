import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { WORLD } from '../data/world';
import { fr } from '../i18n/fr';
import type { PhysicsWorld } from '../physics/physicsWorld';
import { Kit, paintedMaterial } from '../render/kit';
import type { GameState } from '../state/gameState';

const DARK = 0x2a2c30, STEEL = 0x5b6067, BLUE = 0x2f6f9a, AMBER = 0xf0a52e, CREAM = 0xf0ece0;
const FONT = 'Bahnschrift, "Arial Narrow", system-ui, sans-serif';

/**
 * The reception after the weighbridge (GDD § 4.6): the barrier with its lights, the interphone and the reception
 * robot's booth, which appear once bought.
 */
export class Entrance {
  /** 0 = barrier down, 1 = up. */
  private open = 0;
  private readonly arm = new THREE.Group();
  private readonly armBody: RAPIER.Collider;
  private readonly red = new THREE.MeshStandardMaterial({ color: 0x5a1712, emissive: 0xff2a14 });
  private readonly green = new THREE.MeshStandardMaterial({ color: 0x124a1c, emissive: 0x28ff52 });
  private readonly call = new THREE.MeshStandardMaterial({ color: 0x4a3410, emissive: 0xffa41c });
  private readonly intercom = new THREE.Group();
  private readonly booth = new THREE.Group();
  private readonly robot = new THREE.Group();
  private readonly robotArm = new THREE.Group();
  private readonly solids: { intercom: RAPIER.Collider; booth: RAPIER.Collider };
  private t = 0;

  constructor(scene: THREE.Scene, physics: PhysicsWorld) {
    const B = WORLD.barrier, L = B.armLength;
    const kit = new Kit();
    // Barrier: cabinet on a concrete foot, light on top; fork the arm rests in.
    kit.box('concrete', 0xc9c3b8, B.postX + 0.05, 0.06, B.z, 0.62, 0.12, 0.62);
    kit.box('paint', AMBER, B.postX + 0.08, 0.62, B.z, 0.36, 1.0, 0.42);
    kit.box('paint', DARK, B.postX + 0.08, 1.15, B.z, 0.42, 0.08, 0.48);
    kit.box('paint', DARK, B.postX + 0.262, 0.7, B.z, 0.012, 0.5, 0.26);
    kit.box('paint', DARK, B.postX + 0.1, 1.45, B.z + 0.1, 0.16, 0.52, 0.14);
    const fx = B.postX - L + 0.12;
    kit.box('paint', STEEL, fx, 0.46, B.z, 0.09, 0.92, 0.09);
    kit.box('paint', STEEL, fx, 0.93, B.z, 0.12, 0.05, 0.26);
    for (const s of [-1, 1]) kit.box('paint', STEEL, fx, 1.03, B.z + s * 0.11, 0.12, 0.17, 0.04);
    kit.build(scene, true);
    const lamp = new THREE.SphereGeometry(0.055, 14, 10);
    for (const [mat, y] of [[this.red, 1.58], [this.green, 1.36]] as const) {
      const m = new THREE.Mesh(lamp, mat);
      m.position.set(B.postX + 0.1, y, B.z + 0.17);
      scene.add(m);
    }
    const bar = new Kit(false);
    const n = 9, step = L / n;
    for (let i = 0; i < n; i++) bar.box('paint', i % 2 ? 0xc8321f : CREAM, -(i + 0.5) * step, 0, 0, step, 0.12, 0.07);
    bar.box('paint', DARK, 0.28, 0, 0, 0.56, 0.2, 0.12);
    // Round STOP plate in the middle of the arm, for the drivers.
    const stop = paintedMaterial(128, 128, (c) => {
      c.fillStyle = '#c8321f';
      c.beginPath();
      c.arc(64, 64, 62, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#fff';
      c.fillRect(22, 50, 84, 28);
    }, { transparent: true });
    bar.cyl('paint', STEEL, -L / 2, 0.03, 0.045, 0.21, 0.21, 0.02, 24, Math.PI / 2);
    bar.geo(stop, 0xffffff, new THREE.PlaneGeometry(0.4, 0.4), new THREE.Matrix4().setPosition(-L / 2, 0.03, 0.06), false);
    bar.build(this.arm, true);
    this.arm.position.set(B.postX, B.armY, B.z);
    scene.add(this.arm);

    const R = physics.rapier;
    const solid = (x: number, y: number, z: number, w: number, h: number, d: number) =>
      physics.world.createCollider(R.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setTranslation(x, y, z).setFriction(0.8));
    solid(B.postX + 0.08, 0.6, B.z, 0.45, 1.2, 0.5);
    this.armBody = solid(B.postX - L / 2, B.armY, B.z, L, 0.5, 0.1);

    this.buildIntercom(scene);
    this.buildBooth(scene);
    const i = WORLD.reception.intercom, b = WORLD.reception.booth;
    this.solids = { intercom: solid(i.x, 0.8, i.z, 0.24, 1.6, 0.24), booth: solid(b.x, 1.1, b.z, b.w, 2.2, b.d) };
  }

  private buildIntercom(scene: THREE.Scene): void {
    const p = WORLD.reception.intercom, kit = new Kit();
    kit.box('concrete', 0xc9c3b8, 0, 0.05, 0, 0.36, 0.1, 0.36);
    kit.cyl('paint', STEEL, 0, 0.6, 0, 0.045, 0.045, 1.1, 12);
    kit.box('plastic', BLUE, 0, 1.32, 0, 0.16, 0.42, 0.28);
    kit.box('paint', DARK, 0.02, 1.56, 0, 0.26, 0.04, 0.34);
    const plate = paintedMaterial(128, 192, (c) => {
      c.fillStyle = '#e8edf1';
      c.fillRect(0, 0, 128, 192);
      c.fillStyle = '#2a2c30';
      for (let y = 0; y < 4; y++) for (let x = 0; x < 7; x++) c.fillRect(22 + x * 13, 18 + y * 14, 7, 7);
      c.font = `800 25px ${FONT}`;
      c.textAlign = 'center';
      c.fillText(fr.reception.bridge.plate, 64, 176, 118);
    });
    kit.panel(plate, 0.0815, 1.32, 0, 0.2, 0.34, Math.PI / 2);
    kit.build(this.intercom, true);
    const button = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 16), this.call);
    button.rotation.z = Math.PI / 2;
    button.position.set(0.09, 1.29, 0);
    this.intercom.add(button);
    this.intercom.position.set(p.x, 0, p.z);
    scene.add(this.intercom);
  }

  /** A hut open towards the drivers (+X), with the robot behind its counter. */
  private buildBooth(scene: THREE.Scene): void {
    const b = WORLD.reception.booth, kit = new Kit(), w = b.w, d = b.d, t = 0.07, h = 2.25;
    kit.box('concrete', 0xc9c3b8, 0, 0.04, 0, w + 0.16, 0.08, d + 0.16);
    // Low walls all round, an opening framed above: the robot shows from the yard too.
    kit.box('plastic', CREAM, -w / 2 + t / 2, 0.5, 0, t, 1, d);
    kit.box('plastic', CREAM, -w / 2 + t / 2, h - 0.15, 0, t, 0.3, d);
    for (const s of [-1, 1]) {
      kit.box('plastic', CREAM, t / 2, 0.5, s * (d / 2 - t / 2), w - t, 1, t);
      kit.box('plastic', CREAM, t / 2, h - 0.15, s * (d / 2 - t / 2), w - t, 0.3, t);
      for (const e of [-1, 1]) kit.box('plastic', BLUE, e * (w / 2 - 0.045), h / 2, s * (d / 2 - 0.045), 0.1, h - 0.01, 0.1);
    }
    kit.box('plastic', BLUE, w / 2 - 0.06, 0.48, 0, 0.09, 0.96, d - 0.2);
    kit.box('boards', 0xe2c69c, w / 2 - 0.04, 1.01, 0, 0.36, 0.06, d - 0.2);
    kit.box('plastic', BLUE, 0.06, h + 0.05, 0, w + 0.42, 0.1, d + 0.3);
    kit.box('plastic', AMBER, w / 2 + 0.275, h + 0.05, 0, 0.012, 0.05, d + 0.3);
    const sign = paintedMaterial(384, 80, (c) => {
      c.fillStyle = '#2f6f9a';
      c.fillRect(0, 0, 384, 80);
      c.fillStyle = '#f6f1e4';
      c.font = `800 56px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(fr.reception.bridge.booth, 192, 44, 360);
    });
    kit.box('paint', DARK, w / 2 + 0.02, h - 0.16, 0, 0.05, 0.3, 1.26);
    kit.panel(sign, w / 2 + 0.047, h - 0.16, 0, 1.2, 0.25, Math.PI / 2);
    kit.build(this.booth, true);

    // The robot: a round-shouldered body, a screen for a face, a cap; it looks towards +X.
    const body = new Kit(false);
    body.cyl('plastic', CREAM, 0, 1.03, 0, 0.2, 0.17, 0.55, 20);
    body.box('plastic', BLUE, 0.17, 1.12, 0, 0.05, 0.16, 0.2);
    body.cyl('paint', STEEL, 0, 1.34, 0, 0.05, 0.05, 0.1, 12);
    body.box('plastic', CREAM, 0, 1.52, 0, 0.26, 0.27, 0.36);
    body.box('paint', DARK, 0.128, 1.52, 0, 0.02, 0.2, 0.29);
    body.cyl('plastic', BLUE, -0.02, 1.685, 0, 0.17, 0.15, 0.07, 20);
    body.box('plastic', BLUE, 0.16, 1.663, 0, 0.14, 0.02, 0.24);
    body.bar('paint', STEEL, [0, 1.2, -0.2], [0.24, 1.07, -0.24], 0.06);
    const eyes = new THREE.MeshStandardMaterial({ color: 0x0b2a33, emissive: 0x5fe0ff, emissiveIntensity: 1.6 });
    for (const s of [-1, 1]) body.geo(eyes, 0xffffff, new THREE.SphereGeometry(0.032, 12, 8), new THREE.Matrix4().setPosition(0.13, 1.54, s * 0.07), false);
    body.build(this.robot, true);
    const arm = new Kit(false);
    arm.bar('paint', STEEL, [0, 0, 0], [0.06, 0.28, 0.12], 0.06);
    arm.box('plastic', CREAM, 0.07, 0.33, 0.14, 0.05, 0.12, 0.1);
    arm.build(this.robotArm, true);
    this.robotArm.position.set(0, 1.2, 0.2);
    this.robot.add(this.robotArm);
    this.booth.add(this.robot);
    this.booth.position.set(b.x, 0, b.z);
    scene.add(this.booth);
  }

  /** `open`: a vehicle was let in; `waiting`: a client is waiting for an answer; the player's feet at (px, pz). */
  update(state: GameState, dt: number, open: boolean, waiting: boolean, px: number, pz: number): void {
    const B = WORLD.barrier;
    this.t += dt;
    this.open = THREE.MathUtils.clamp(this.open + ((open ? 1 : -1) * dt) / B.openS, 0, 1);
    const k = this.open;
    this.arm.rotation.z = -1.5 * k * k * (3 - 2 * k);
    // Closed, the arm stops the player too, unless they stand right under it.
    const under = Math.abs(pz - B.z) < 0.55 && px < B.postX && px > B.postX - B.armLength - 0.4;
    const solid = k < 0.1 && !under;
    if (this.armBody.isEnabled() !== solid && (k >= 0.1 || !under)) this.armBody.setEnabled(solid);
    const up = k > 0.85;
    this.red.emissiveIntensity = up ? 0.05 : 2;
    this.green.emissiveIntensity = up ? 2 : 0.05;

    const bought = state.upgrades.intercom > 0, agent = state.upgrades.agent > 0;
    this.show(this.intercom, this.solids.intercom, bought);
    this.show(this.booth, this.solids.booth, agent);
    this.call.emissiveIntensity = waiting && this.t % 0.9 < 0.5 ? 2.2 : 0.08;
    if (!agent) return;
    // Turned to the client while one is there, and waving them in.
    const turn = waiting || open ? -0.75 : Math.sin(this.t * 0.4) * 0.5 - 0.4;
    this.robot.rotation.y += (turn - this.robot.rotation.y) * Math.min(1, dt * 5);
    this.robot.position.y = Math.sin(this.t * 2.2) * 0.008;
    const lift = open ? 0.1 + Math.sin(this.t * 9) * 0.35 : 2.5;
    this.robotArm.rotation.x += (lift - this.robotArm.rotation.x) * Math.min(1, dt * 9);
  }

  private show(group: THREE.Group, body: RAPIER.Collider, on: boolean): void {
    group.visible = on;
    if (body.isEnabled() !== on) body.setEnabled(on);
  }
}
