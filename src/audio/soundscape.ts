import * as THREE from 'three';
import { AUDIO, IMPACT, PLAYER_SOUND, DAY_SOUND, VEHICLE_SOUND, ITEM_SOUND, COMBO_SCALE } from '../data/audio';
import { PHYSICS } from '../data/physics';
import { LINE, MACHINES } from '../data/machines';
import type { CrusherSystem } from '../entities/crushers';
import type { CrashSound } from '../data/composites';
import type { GameState } from '../state/gameState';
import type { ItemManager, Item } from '../entities/items';
import type { CarrySystem } from '../player/carry';
import type { FpsController } from '../player/fpsController';
import type { Broom } from '../player/broom';
import type { ConveyorSystem } from '../entities/conveyors';
import type { Traffic } from '../entities/traffic';
import type { RobotSystem } from '../entities/robots';
import type { HandDeposit } from '../player/handRun';
import type { CommandBus } from '../core/commands';
import type { GameEvents } from '../core/events';
import { LANDFILL_ID } from '../systems/containers';
import { realSecondsLeft } from '../systems/day';
import { machineFrame, pieceSpeed, toWorld } from '../systems/machines';
import { AudioEngine, type Vec3 } from './engine';
import { Voices, type DecorSound, type Loop } from './voices';
import { RADIO } from '../data/audio';

export interface SoundscapeDeps {
  state: GameState;
  items: ItemManager;
  carry: CarrySystem;
  player: FpsController;
  broom: Broom;
  conveyors: ConveyorSystem;
  crushers: CrusherSystem;
  traffic: Traffic;
  robots: RobotSystem;
  commands: CommandBus;
  camera: THREE.Camera;
  /** A hard hit on the ground (for a dust puff). */
  onHeavyImpact: (pos: Vec3, k: number) => void;
}

interface VehicleSound { engine: Loop | null; hyd: Loop | null; beepT: number }

const _fwd = new THREE.Vector3(), _up = new THREE.Vector3(), _pos = new THREE.Vector3();

/** Listens to the game and plays the sounds (GDD § 10). Purely presentational: it never changes the game. */
export class Soundscape {
  readonly engine = new AudioEngine();
  private readonly v: Voices;
  private readonly prevV = new Map<number, { x: number; y: number; z: number }>();
  private readonly cooldown = new Map<number, number>();
  private time = 0;
  private prevHeldIds = new Set<number>();
  // Player
  private stepDist = 0;
  private wasGrounded = true;
  private minVy = 0;
  private prevHeld: Item | null = null;
  private lastCharge = 0;
  private broomOn = false;
  // Loops
  private conveyor: Loop | null = null;
  private clatter: Loop | null = null;
  private crusher: Loop | null = null;
  private scrape: Loop | null = null;
  private charge: Loop | null = null;
  private wind: Loop | null = null;
  private readonly vehicles = new Map<string, VehicleSound>();
  private readonly robotLoops = new Map<string, Loop | null>();
  // Day
  private prevLeft = Infinity;
  private prevPhase: GameState['phase'] | null = null;
  private prevCleared = false;
  private birdT = 4;

  constructor(private readonly d: SoundscapeDeps) {
    this.v = new Voices(this.engine);
    d.commands.observe((cmd) => {
      const before = d.state.money;
      switch (cmd.type) {
        case 'sellBin':
        case 'sellStock':
        case 'sellRobot':
          return () => (d.state.money > before ? this.v.cash() : this.v.denied());
        case 'buyUpgrade':
        case 'buyMachine':
        case 'buyRobot':
        case 'upgradeMachine':
        case 'upgradeLine':
        case 'placeOrder':
        case 'buyFactory':
        case 'buyDecor':
        case 'buyLandmark':
          return () => (d.state.money < before ? this.v.buy() : this.v.denied());
        case 'sellDecor':
          return () => this.v.cash();
        case 'placeDecor':
        case 'moveDecor':
          return () => this.v.decor('down', { x: cmd.x, y: 0.3, z: cmd.z });
        case 'storeDecor':
          return () => this.v.machineUp();
        case 'placeMachine':
        case 'moveMachine':
        case 'moveBin':
          return () => this.v.machineDown({ x: cmd.x, y: 0.3, z: cmd.z });
        case 'storeMachine':
          return () => this.v.machineUp();
        case 'setSorter':
        case 'setSplitter':
        case 'setPlant':
          return () => this.v.click();
        case 'toggleMachine':
        case 'stopLine':
          return () => {
            const m = d.state.machines.find((x) => x.id === cmd.machineId);
            if (m) this.v.machineSwitch(!m.stopped, cmd.type === 'stopLine', { x: m.x, y: 1, z: m.z });
          };
        default:
          return undefined;
      }
    });
    // Every button of the windows clicks.
    document.addEventListener('click', (e) => {
      if ((e.target as HTMLElement | null)?.closest?.('button')) this.v.click();
    }, true);
  }

  unlock(): void {
    this.engine.unlock();
  }

  // --- Events ------------------------------------------------------------------------------------------------

  deposit(e: GameEvents['itemDeposited'], hand: HandDeposit): void {
    if (e.containerId === LANDFILL_ID) this.v.landfillThump(e.position, e.kg);
    else this.v.binThud(e.position, e.kg);
    if (!hand.own) return;
    if (!e.correct) return this.v.wrong();
    const step = COMBO_SCALE[Math.min(COMBO_SCALE.length - 1, hand.combo - 1)];
    this.v.chime(e.material === 'waste' ? step - 12 : step, e.material === 'waste' ? 0 : e.kg * 5);
  }

  /** Level gained, challenge or contract done, rare find. */
  fanfare(kind: 'level' | 'small' | 'find'): void {
    this.v.arpeggio(kind === 'level' ? [0, 4, 7, 12, 16] : kind === 'find' ? [0, 7, 11, 14, 19, 23] : [0, 7, 12], kind === 'find' ? 0.11 : 0.08);
  }

  /** A composite item cracks, or bursts. */
  crash(kind: CrashSound, burst: boolean, pos: Vec3): void {
    this.v.crash(kind, burst, pos);
  }

  /** The sledgehammer: down through the air, then on something. `k`: 0..1 how hard. */
  hammerSwing(k: number): void {
    this.v.swing(k);
  }

  hammerHit(on: 'item' | 'composite' | 'ground' | 'solid', k: number, piston: boolean, pos: Vec3): void {
    this.v.hammer(on, k, pos);
    if (piston) this.v.piston(pos);
  }

  private refineryLoop: Loop | null = null;
  /** The refinery's nearest machine at work (null: silence). */
  refinery(at: Vec3 | null, on: boolean): void {
    if (at) {
      this.refineryLoop ??= this.v.conveyorLoop(at);
      this.refineryLoop?.at(at);
      this.refineryLoop?.set('speed', 0.6);
    }
    this.refineryLoop?.level(at && on ? 1 : 0, 0.3);
  }

  /** Tool taken out or put away. */
  tool(): void {
    this.v.throw(0.15);
  }

  /** Scrap tipped into the hand cart, or out of it. */
  cartLoad(pos: Vec3): void {
    this.v.crash('sheet', true, pos);
  }

  scan(): void {
    this.v.scan();
  }

  cash(): void {
    this.v.cash();
  }

  toast(): void {
    this.v.toast();
  }

  screen(open: boolean): void {
    if (open) this.v.open();
    else this.v.close();
  }

  // --- Physics step ------------------------------------------------------------------------------------------

  /** After the physics step: hits are sudden velocity changes. */
  fixedUpdate(dt: number): void {
    this.time += dt;
    const held = new Set(this.d.carry.heldItems.map((i) => i.id));
    const g = PHYSICS.gravity * dt;
    for (const it of this.d.items.all()) {
      const b = it.body;
      if (b.isSleeping()) {
        this.prevV.delete(it.id);
        continue;
      }
      const v = b.linvel();
      const p = this.prevV.get(it.id);
      // Not while held, nor the step it was let go (the throw itself is not a hit).
      if (p && !held.has(it.id) && !this.prevHeldIds.has(it.id) && !this.d.robots.isCarried(it.id)) {
        const dv = Math.hypot(v.x - p.x, v.y - p.y - g, v.z - p.z);
        if (dv > IMPACT.minDv && this.time >= (this.cooldown.get(it.id) ?? 0)) {
          this.cooldown.set(it.id, this.time + IMPACT.cooldownS);
          const k = Math.min(1, (dv - IMPACT.minDv) / (IMPACT.fullDv - IMPACT.minDv)) *
            (0.45 + 0.55 * Math.min(1, it.def.massKg / IMPACT.fullMassKg));
          const pos = b.translation();
          this.v.impact(ITEM_SOUND[it.def.id], k, it.def.massKg, pos);
          if (k > IMPACT.dustIntensity && pos.y < 0.8) this.d.onHeavyImpact(pos, k);
        }
      }
      if (p) { p.x = v.x; p.y = v.y; p.z = v.z; } else this.prevV.set(it.id, { x: v.x, y: v.y, z: v.z });
    }
    this.prevHeldIds = held;
    if (this.prevV.size > this.d.items.count + 64) {
      for (const id of [...this.prevV.keys()]) if (!this.d.items.get(id)) { this.prevV.delete(id); this.cooldown.delete(id); }
    }
  }

  // --- Frame -------------------------------------------------------------------------------------------------

  frameUpdate(dt: number, playing: boolean): void {
    if (!this.engine.ready) return;
    const cam = this.d.camera;
    cam.getWorldPosition(_pos);
    cam.getWorldDirection(_fwd);
    _up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    this.engine.setListener(_pos, _fwd, _up);
    this.ensureLoops();
    const world = playing ? 1 : 0;
    this.wind?.level(playing ? AUDIO.wind : AUDIO.windPaused, 0.5);

    this.player(dt, playing);
    this.machines(world);
    this.trafficSounds(dt, world);
    this.robotSounds(world);
    this.decorSounds(dt, world);
    this.day(playing);
    if (playing) this.birds(dt);
  }

  private ensureLoops(): void {
    this.wind ??= this.v.windLoop();
    this.scrape ??= this.v.scrapeLoop();
    this.charge ??= this.v.chargeLoop();
  }

  private player(dt: number, playing: boolean): void {
    const { player, carry, broom } = this.d;
    const vel = player.currentVelocity;
    const speed = Math.hypot(vel.x, vel.z);
    // Steps and landings.
    if (playing && player.grounded) {
      if (!this.wasGrounded && this.minVy < -PLAYER_SOUND.landSpeed) this.v.footstep(1);
      this.stepDist += speed * dt;
      if (this.stepDist >= PLAYER_SOUND.stepM) {
        this.stepDist = 0;
        this.v.footstep(Math.min(1, (carry.heldItem?.def.massKg ?? 0) / 30));
      }
      this.minVy = 0;
    } else if (!player.grounded) this.minVy = Math.min(this.minVy, vel.y);
    if (speed < 0.2) this.stepDist = PLAYER_SOUND.stepM * 0.6;
    this.wasGrounded = player.grounded;

    // Grab, let go, throw.
    const held = carry.heldItem;
    if (held !== this.prevHeld) {
      if (this.prevHeld) {
        const lv = this.prevHeld.body.linvel();
        if (Math.hypot(lv.x, lv.y, lv.z) > PLAYER_SOUND.throwSpeed) this.v.throw(this.lastCharge);
        else this.v.release();
      }
      if (held) this.v.grab();
      this.prevHeld = held;
    }
    const c = playing ? carry.throwChargeLevel : null;
    if (c !== null) this.lastCharge = c;
    this.charge?.level(c !== null ? 1 : 0, 0.03);
    if (c !== null) this.charge?.set('pitch', c);

    // Broom.
    if (broom.active !== this.broomOn) {
      this.broomOn = broom.active;
      this.v.throw(0.15);
    }
    this.scrape?.level(playing && broom.pressed ? Math.min(0.9, speed / 3.5) : 0, 0.06);
  }

  /** Weighbridge: a client is asked about their weight; a right or wrong answer. */
  weighbridge(k: 'ask' | 'right' | 'wrong'): void {
    this.v.weighbridge(k);
  }

  /** Somebody talks: `pos` null through the interphone. */
  mumble(hz: number, rate: number, letters: number, question: boolean, pos: Vec3 | null): void {
    this.v.mumble(hz, rate, Math.min(16, Math.max(3, Math.round(letters / 4))), question, pos);
  }

  private machines(world: number): void {
    const { state, conveyors } = this.d;
    const line = state.machines;
    const pieces = line.filter((m) => m.kind !== 'receiver');
    // The nearest receiving floor (one per dock).
    const rec = line.filter((m) => m.kind === 'receiver')
      .sort((a, b) => (a.x - _pos.x) ** 2 + (a.z - _pos.z) ** 2 - (b.x - _pos.x) ** 2 - (b.z - _pos.z) ** 2)[0];
    if (pieces.length > 0 || rec) {
      this.conveyor ??= this.v.conveyorLoop({ x: 0, y: 1, z: 0 });
      // The drone comes from the nearest piece.
      let best = Infinity, bx = 0, bz = 0, speed = 1;
      for (const m of line) {
        if (!conveyors.moving(m.id)) continue;
        const c = toWorld(machineFrame(m), MACHINES[m.kind].length / 2, 0);
        const d2 = (c.x - _pos.x) ** 2 + (c.z - _pos.z) ** 2;
        if (d2 < best) { best = d2; bx = c.x; bz = c.z; speed = pieceSpeed(m) / LINE.speed; }
      }
      // Everything stopped: silence.
      if (best < Infinity) this.conveyor?.at({ x: bx, y: 1, z: bz });
      this.conveyor?.set('speed', speed);
      this.conveyor?.level(best < Infinity ? 0.9 * world : 0, 0.2);
    } else if (this.conveyor) {
      this.conveyor.stop();
      this.conveyor = null;
    }
    if (rec) {
      const c = toWorld(machineFrame(rec), 3.8, 0);
      this.clatter ??= this.v.clatterLoop({ x: c.x, y: 0.3, z: c.z });
      this.clatter?.at({ x: c.x, y: 0.3, z: c.z });
      this.clatter?.level(conveyors.floorRunning(rec.id) && !rec.stopped ? world : 0, 0.15);
    } else if (this.clatter) {
      this.clatter.stop();
      this.clatter = null;
    }
    // Crushers: the growl of the nearest one at work, and its teeth.
    const near = this.d.crushers.working().sort((a, b) => (a.x - _pos.x) ** 2 + (a.z - _pos.z) ** 2 - (b.x - _pos.x) ** 2 - (b.z - _pos.z) ** 2)[0];
    if (near) this.crusher ??= this.v.crusherLoop(near);
    if (near) this.crusher?.at(near);
    this.crusher?.level(near ? world : 0, 0.25);
    for (const n of this.d.crushers.noises.splice(0)) {
      if (!world) continue;
      if (n.kind === 'done') this.v.crash(n.crash, true, n);
      else this.v.crusherBite(n.crash, n.kind === 'in' ? 1 : 0.6, n);
    }
    for (const e of conveyors.ejections.splice(0)) {
      if (!world) continue;
      if (e.magnet) this.v.magnetClank(e);
      else this.v.jet(e);
    }
  }

  private trafficSounds(dt: number, world: number): void {
    const seen = new Set<string>();
    for (const s of this.d.traffic.audioSources()) {
      seen.add(s.id);
      let vs = this.vehicles.get(s.id);
      if (!vs) {
        vs = { engine: VEHICLE_SOUND.silent.includes(s.kind) ? null : this.v.engineLoop({ x: s.x, y: 0.8, z: s.z }), hyd: null, beepT: 0 };
        this.vehicles.set(s.id, vs);
      }
      const pos = { x: s.x, y: 0.8, z: s.z };
      const sp = Math.abs(s.v);
      vs.engine?.at(pos);
      vs.engine?.set('hz', VEHICLE_SOUND.idleHz + sp * VEHICLE_SOUND.hzPerMps);
      vs.engine?.set('load', Math.min(1, sp / 5 + (s.hydraulics ? 0.4 : 0)));
      vs.engine?.level((s.idle && sp < 0.1 ? 0.45 : 0.8) * world, 0.25);
      if (s.hydraulics && !vs.hyd && !VEHICLE_SOUND.silent.includes(s.kind)) vs.hyd = this.v.hydraulicLoop(pos);
      vs.hyd?.at(pos);
      vs.hyd?.level(s.hydraulics ? world : 0, 0.15);
      if (world && s.v < -0.15 && VEHICLE_SOUND.beeper.includes(s.kind)) {
        vs.beepT -= dt;
        if (vs.beepT <= 0) {
          vs.beepT = VEHICLE_SOUND.beepEveryS;
          this.v.reverseBeep(pos);
        }
      } else vs.beepT = 0;
    }
    for (const [id, vs] of this.vehicles) {
      if (seen.has(id)) continue;
      vs.engine?.stop();
      vs.hyd?.stop();
      this.vehicles.delete(id);
    }
  }

  private robotSounds(world: number): void {
    const seen = new Set<string>();
    for (const r of this.d.robots.audioSources()) {
      seen.add(r.id);
      const pos = { x: r.x, y: 0.5, z: r.z };
      if (!this.robotLoops.has(r.id)) this.robotLoops.set(r.id, this.v.robotLoop(pos));
      const l = this.robotLoops.get(r.id);
      l?.at(pos);
      l?.set('speed', r.speed);
      l?.level(world, 0.2);
    }
    for (const [id, l] of this.robotLoops) {
      if (seen.has(id)) continue;
      l?.stop();
      this.robotLoops.delete(id);
    }
    for (const m of this.d.robots.armMoves.splice(0)) if (world) this.v.servo(m, m.up);
    for (const c of this.d.robots.chirps.splice(0)) if (world) this.v.chirp(c, c.kind);
  }

  /** A decoration answers. */
  decor(k: DecorSound, pos: Vec3): void {
    this.v.decor(k, pos);
  }

  private water: Loop | null = null;
  private radioT = 0;
  private radioStep = 0;

  /** The nearest fountain and radio; the arcade machine while somebody plays. */
  private decorSounds(dt: number, world: number): void {
    const near = (kind: 'fountain' | 'radio') => this.d.state.decor.placed.filter((p) => p.kind === kind && p.on)
      .sort((a, b) => (a.x - _pos.x) ** 2 + (a.z - _pos.z) ** 2 - (b.x - _pos.x) ** 2 - (b.z - _pos.z) ** 2)[0];
    const f = near('fountain');
    if (f) {
      this.water ??= this.v.waterLoop({ x: f.x, y: 0.8, z: f.z });
      this.water?.at({ x: f.x, y: 0.8, z: f.z });
      this.water?.level(world, 0.3);
    } else if (this.water) {
      this.water.stop();
      this.water = null;
    }
    const r = near('radio');
    if (!r || !world || Math.hypot(r.x - _pos.x, r.z - _pos.z) > RADIO.heardM) return;
    this.radioT -= dt;
    if (this.radioT > 0) return;
    // An endless easy tune: four chords, a bass, a wandering melody that rests every other bar.
    const n = this.radioStep++, step = n % 8, bar = Math.floor(n / 8), chord = RADIO.chords[bar % RADIO.chords.length], at = { x: r.x, y: 0.9, z: r.z };
    this.radioT += RADIO.stepS * (step % 2 ? 0.86 : 1.14);
    if (this.radioT < 0) this.radioT = 0;
    const hz = (semi: number) => 220 * 2 ** (semi / 12);
    if (step % 2 === 1) this.v.radioNote(0, 0.05, 'hat', at);
    if (step === 0 || step === 5) this.v.radioNote(hz(chord[0]), 0.5, 'bass', at);
    if (step === 0 || step === 3) for (const c of chord) this.v.radioNote(hz(c + 12), step ? 0.5 : 0.9, 'chord', at);
    const m = RADIO.melody[(n + Math.floor(bar / 8) * 5) % RADIO.melody.length];
    if (bar % 4 !== 3 && m !== null) this.v.radioNote(hz(m + 12), 0.42, 'lead', at);
  }

  private day(playing: boolean): void {
    const s = this.d.state;
    if (this.prevPhase === 'work' && s.phase !== 'work') this.v.horn();
    this.prevPhase = s.phase;
    if (s.phase !== 'work') {
      this.prevLeft = Infinity;
      this.prevCleared = false;
      return;
    }
    const cleared = s.ledger.clearedAtMin !== null;
    if (cleared && !this.prevCleared) this.v.fanfare();
    this.prevCleared = cleared;
    if (!playing) return;
    const left = realSecondsLeft(s);
    const D = DAY_SOUND;
    if (this.prevLeft > D.warnS && left <= D.warnS) this.v.warn(2, 660);
    else if (this.prevLeft > D.urgentS && left <= D.urgentS) this.v.warn(3, 880);
    else if (left <= D.ticksFromS && Math.ceil(left) !== Math.ceil(this.prevLeft) && left > 0) this.v.tick(left <= 3);
    this.prevLeft = left;
  }

  private birds(dt: number): void {
    this.birdT -= dt;
    if (this.birdT > 0) return;
    this.birdT = 3 + Math.random() * 7;
    const a = Math.random() * Math.PI * 2, r = 25 + Math.random() * 25;
    this.v.bird({ x: Math.cos(a) * r, y: 7 + Math.random() * 5, z: Math.sin(a) * r });
  }

  /** For the debug panel. */
  get voices(): number {
    return this.engine.activeVoices;
  }
}
