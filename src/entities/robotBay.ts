import * as THREE from 'three';
import type { PhysicsWorld } from '../physics/physicsWorld';
import { ROBOT } from '../data/robots';
import { garageBay } from '../systems/robots';
import { Kit, drawRecycleMark, paintedMaterial } from '../render/kit';
import { fr } from '../i18n/fr';
import { ScaleDisplay } from './scaleDisplay';

/** What the garage shows of a robot, in the order of the bays. `open`: its shutter, 0..1. */
export interface BayRobot { name: string; status: string; parked: boolean; open: number }

const G = ROBOT.garage;
const FRONT = G.x0 + G.depth;
const LENGTH = G.bays * G.pitch;
const Z1 = G.z0 + LENGTH;
const MID = G.z0 + LENGTH / 2;
const DOOR = { w: G.pitch - 0.14, h: 2.12 };
const LED = { empty: 0x2a3036, away: 0x6ff7ff, charging: 0x5fe36a };

/**
 * The robots' garage (GDD § 8.7): a shed in the yard's north-west corner, one numbered bay per robot with its charger and
 * its shutter (shut until a robot is bought), and a board with what each of them is doing.
 */
export class RobotGarage {
  private readonly shutters: { mesh: THREE.Mesh; map: THREE.Texture; open: number; collider: { setEnabled(on: boolean): void } }[] = [];
  private readonly leds: THREE.MeshStandardMaterial[] = [];
  private readonly board = new ScaleDisplay(3.5, 0.86, '#f2b632');
  private time = 0;

  constructor(scene: THREE.Scene, physics: PhysicsWorld) {
    const root = new THREE.Group();
    root.name = 'robotGarage';
    this.shell(root);
    for (let i = 0; i < G.bays; i++) this.bay(root, i, physics);
    this.board.mesh.position.set(FRONT + 0.1, G.height + 0.53, Z1 - 1.95);
    this.board.mesh.rotation.y = Math.PI / 2;
    root.add(this.board.mesh);
    scene.add(root);
    const box = (x0: number, x1: number, z0: number, z1: number) => this.block(physics, x0, x1, z0, z1);
    box(G.x0 - 0.12, G.x0, G.z0 - 0.1, Z1 + 0.1);
    box(G.x0, FRONT, G.z0 - 0.12, G.z0);
    box(G.x0, FRONT, Z1, Z1 + 0.12);
  }

  private block(physics: PhysicsWorld, x0: number, x1: number, z0: number, z1: number) {
    const R = physics.rapier, h = G.height / 2;
    const body = physics.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation((x0 + x1) / 2, h, (z0 + z1) / 2));
    return physics.world.createCollider(R.ColliderDesc.cuboid((x1 - x0) / 2, h, (z1 - z0) / 2), body);
  }

  private shell(root: THREE.Group): void {
    const k = new Kit(), wall = 0x3f5a66, steel = 0x59636c, yellow = ROBOT.colors.body;
    const H = G.height, D = G.depth, cx = G.x0 + D / 2;
    k.box('concrete', 0xb9b9b2, cx + 0.15, 0.015, MID, D + 0.5, 0.03, LENGTH + 0.3);
    k.box('corrugated', wall, G.x0 - 0.06, H / 2, MID, 0.12, H, LENGTH + 0.24);
    for (const z of [G.z0 - 0.06, Z1 + 0.06]) k.box('corrugated', wall, cx, H / 2, z, D, H, 0.12);
    // Roof, a little overhang; the fascia carries the sign and the board.
    k.box('corrugated', 0x4a555e, cx + 0.05, H + 0.05, MID, D + 0.5, 0.1, LENGTH + 0.5, 0, 0, -0.03);
    k.box('paint', 0x26323a, FRONT, H + 0.53, MID, 0.16, 1.02, LENGTH + 0.3);
    k.box('paint', yellow, FRONT + 0.02, H + 1.08, MID, 0.2, 0.09, LENGTH + 0.36);
    k.box('hazard', 0xffffff, FRONT + 0.02, H - 0.06, MID, 0.18, 0.16, LENGTH + 0.3);
    k.box('paint', 0x26323a, FRONT, (DOOR.h + H - 0.14) / 2, MID, 0.12, H - 0.14 - DOOR.h, LENGTH);
    for (let i = 0; i <= G.bays; i++) k.box('paint', steel, FRONT, H / 2, G.z0 + i * G.pitch, 0.14, H, 0.14);
    const sign = paintedMaterial(1024, 176, (c) => {
      c.fillStyle = '#26323a';
      c.fillRect(0, 0, 1024, 176);
      drawRecycleMark(c, 92, 88, 58, '#f2b632');
      c.fillStyle = '#f7f3e6';
      c.font = '700 92px Bahnschrift, "DIN Alternate", "Arial Narrow", sans-serif';
      c.textBaseline = 'middle';
      c.fillText(fr.robots.garage, 180, 94, 820);
    });
    k.panel(sign, FRONT + 0.09, H + 0.53, G.z0 + 2.65, 4.9, 0.84, Math.PI / 2);
    // Parking lines on the forecourt.
    for (let i = 0; i <= G.bays; i++) k.box('paint', 0xe8c23a, FRONT + 0.75, 0.034, G.z0 + i * G.pitch, 1.1, 0.008, 0.07);
    k.build(root, true);
    // A light strip along the ceiling.
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, LENGTH - 0.4), new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0xffe9b8, emissiveIntensity: 1.1 }));
    strip.position.set(G.x0 + 0.5, H - 0.1, MID);
    root.add(strip);
  }

  private bay(root: THREE.Group, i: number, physics: PhysicsWorld): void {
    const z = garageBay(i).park.z, k = new Kit();
    // Charger on the back wall: cabinet, cable, contact.
    k.box('paint', 0xe4e6e2, G.x0 + 0.1, 1.0, z, 0.2, 0.62, 0.42);
    k.box('paint', 0x2a2d31, G.x0 + 0.21, 1.1, z, 0.02, 0.2, 0.3);
    k.box('rubber', 0x1c1e21, G.x0 + 0.24, 0.42, z, 0.3, 0.1, 0.3);
    k.bar('rubber', 0x1c1e21, [G.x0 + 0.16, 0.72, z + 0.12], [G.x0 + 0.2, 0.45, z + 0.12], 0.04);
    k.build(root, false);
    const led = new THREE.MeshStandardMaterial({ color: LED.empty, emissive: LED.empty, emissiveIntensity: 1.5 });
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.07, 0.24), led);
    lamp.position.set(G.x0 + 0.235, 1.1, z);
    const over = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.34), led);
    over.position.set(FRONT + 0.075, DOOR.h + 0.11, z);
    root.add(lamp, over);
    this.leds.push(led);
    // Roller shutter: hangs from the lintel, and shows only its lower part as it goes up.
    const mat = paintedMaterial(128, 256, (c) => {
      for (let y = 0; y < 256; y += 16) {
        const g = c.createLinearGradient(0, y, 0, y + 16);
        g.addColorStop(0, '#d9dde0');
        g.addColorStop(0.75, '#a9b0b5');
        g.addColorStop(1, '#737a80');
        c.fillStyle = g;
        c.fillRect(0, y, 128, 16);
      }
      c.fillStyle = '#2f3a42';
      c.fillRect(0, 244, 128, 12);
      c.font = '700 96px Bahnschrift, "DIN Alternate", "Arial Narrow", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(i + 1), 64, 120);
    });
    const geo = new THREE.PlaneGeometry(DOOR.w, DOOR.h);
    geo.translate(0, -DOOR.h / 2, 0);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(FRONT + 0.02, DOOR.h, z);
    mesh.rotation.y = Math.PI / 2;
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    const collider = this.block(physics, FRONT - 0.05, FRONT + 0.05, z - G.pitch / 2, z + G.pitch / 2);
    this.shutters.push({ mesh, map: mat.map!, open: 0, collider });
  }

  update(dt: number, robots: BayRobot[]): void {
    this.time += dt;
    this.shutters.forEach((s, i) => {
      const r = robots[i], want = r ? r.open : 0;
      if (s.open !== want) {
        const step = dt / ROBOT.garage.shutterS;
        s.open += Math.max(-step, Math.min(step, want - s.open));
        const left = Math.max(0.03, 1 - s.open);
        s.mesh.scale.y = left;
        s.map.repeat.y = left;
        s.collider.setEnabled(s.open < 0.5);
      }
      const led = this.leds[i], c = !r ? LED.empty : r.parked ? LED.charging : LED.away;
      if (led.color.getHex() !== c) {
        led.color.setHex(c);
        led.emissive.setHex(c);
      }
      led.emissiveIntensity = r?.parked ? 1 + 0.6 * Math.sin(this.time * 2 + i) : 1.3;
    });
    if (robots.length === 0) {
      this.board.draw([{ text: fr.robots.boardEmpty, size: 44, bold: true, color: '#f2b632' }]);
      return;
    }
    // Two robots at a time, in turn.
    const pages = Math.ceil(robots.length / 2), page = Math.floor(this.time / 3.5) % pages;
    this.board.draw(robots.slice(page * 2, page * 2 + 2).map((r) => ({ text: `${r.name} · ${r.status}`, size: 38, bold: true, color: r.parked ? '#8df09a' : '#bff6ff' })));
  }
}
