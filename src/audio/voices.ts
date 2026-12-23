import { CHIRPS, type Chirp, type ImpactSound } from '../data/audio';
import type { CrashSound } from '../data/composites';
import { setPannerPos, type AudioEngine, type Bus, type Vec3 } from './engine';

/**
 * Sound recipes: each one builds a small WebAudio graph that plays once (one-shots) or a persistent graph with
 * a few controls (loops). Every sound is made of oscillators and filtered noise.
 */

export type DecorSound = 'down' | 'switch' | 'coffee' | 'can' | 'cat' | 'honk' | 'arcade' | 'win' | 'blip';

interface FilterSpec { type: BiquadFilterType; freq: number; q?: number; freqEnd?: number }

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class Voices {
  constructor(private readonly e: AudioEngine) {}

  /** Decaying oscillator, optionally gliding to `freqEnd`. */
  private tone(dest: AudioNode, t: number, freq: number, decay: number, amp: number, type: OscillatorType = 'sine', freqEnd?: number, attack = 0.002): void {
    const ctx = this.e.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + decay);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(amp, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + decay + 0.05);
  }

  /** Decaying filtered noise. */
  private burst(dest: AudioNode, t: number, dur: number, amp: number, f: FilterSpec, dark = false, attack = 0.001): void {
    const ctx = this.e.ctx!;
    const n = this.e.noise(dark);
    const off = Math.random() * 1.5;
    const flt = ctx.createBiquadFilter();
    flt.type = f.type;
    flt.frequency.setValueAtTime(f.freq, t);
    if (f.freqEnd) flt.frequency.exponentialRampToValueAtTime(f.freqEnd, t + dur);
    flt.Q.value = f.q ?? 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(amp, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(flt).connect(g).connect(dest);
    n.start(t, off, dur + 0.05);
  }

  /** Struck metal: inharmonic partials over a short click. */
  private ring(dest: AudioNode, t: number, base: number, ratios: readonly number[], decay: number, amp: number, type: OscillatorType = 'triangle'): void {
    ratios.forEach((r, i) => this.tone(dest, t, base * r * rnd(0.995, 1.005), decay / Math.sqrt(1 + i * 0.7), amp / (1 + i * 0.9), type));
  }

  private start(bus: Bus, life: number, pos?: Vec3): { o: AudioNode; t: number } | null {
    const o = this.e.out(bus, life, pos);
    return o ? { o, t: this.e.now + 0.005 } : null;
  }

  // --- Items -------------------------------------------------------------------------------------------------

  /** An item hits something. `k`: 0..1 hit strength (already weighted by mass). */
  impact(kind: ImpactSound, k: number, massKg: number, pos: Vec3): void {
    const s = this.start('sfx', 1.4, pos);
    if (!s) return;
    const { o, t } = s;
    const a = 0.15 + 0.85 * k;
    const heavy = 1 / Math.sqrt(1 + massKg / 12);
    switch (kind) {
      case 'metalSolid':
        this.burst(o, t, 0.05, 0.5 * a, { type: 'bandpass', freq: 2200 });
        this.ring(o, t, rnd(140, 190) * heavy * 1.6, [1, 2.32, 4.25, 6.63], 0.5, 0.35 * a);
        this.tone(o, t, 70 * heavy + 30, 0.12, 0.45 * a, 'sine');
        break;
      case 'metalHollow':
        this.burst(o, t, 0.25, 0.35 * a, { type: 'lowpass', freq: 500 }, true);
        this.ring(o, t, rnd(110, 160) * heavy * 1.8, [1, 1.59, 2.14, 2.83, 3.9], 0.9, 0.28 * a);
        break;
      case 'metalSheet':
        this.burst(o, t, 0.35, 0.45 * a, { type: 'bandpass', freq: rnd(1800, 2600), q: 0.6, freqEnd: 900 });
        this.ring(o, t, rnd(300, 420), [1, 2.7, 4.1], 0.3, 0.12 * a, 'square');
        break;
      case 'metalPipe':
        this.burst(o, t, 0.03, 0.3 * a, { type: 'highpass', freq: 3000 });
        this.ring(o, t, rnd(620, 900) * (0.6 + 0.4 * heavy), [1, 2.76, 5.4, 8.9], 0.7, 0.22 * a, 'sine');
        break;
      case 'cans':
        for (let i = 0; i < 5; i++) {
          const ti = t + i * rnd(0.015, 0.04);
          this.burst(o, ti, 0.04, 0.25 * a, { type: 'bandpass', freq: rnd(2500, 4500), q: 3 });
          this.tone(o, ti, rnd(1400, 2200), 0.08, 0.06 * a, 'sine');
        }
        break;
      case 'wire':
        this.burst(o, t, 0.12, 0.35 * a, { type: 'bandpass', freq: 1200, q: 1.5 });
        this.ring(o, t, rnd(250, 330), [1, 2.4], 0.18, 0.12 * a);
        break;
      case 'wood':
        this.tone(o, t, rnd(150, 230) * (0.7 + 0.3 * heavy), 0.11, 0.6 * a, 'sine');
        this.burst(o, t, 0.07, 0.4 * a, { type: 'bandpass', freq: rnd(700, 1000), q: 1.4 });
        break;
      case 'plastic':
        this.tone(o, t, rnd(420, 650), 0.06, 0.35 * a, 'sine', undefined, 0.001);
        this.burst(o, t, 0.05, 0.35 * a, { type: 'bandpass', freq: rnd(1800, 2600), q: 2 });
        break;
      case 'rubber':
        this.tone(o, t, rnd(120, 150), 0.18, 0.6 * a, 'sine', 55);
        this.burst(o, t, 0.08, 0.25 * a, { type: 'lowpass', freq: 400 }, true);
        break;
      case 'bag':
        this.burst(o, t, 0.16, 0.6 * a, { type: 'lowpass', freq: 320 }, true);
        this.burst(o, t, 0.12, 0.15 * a, { type: 'highpass', freq: 3500 });
        break;
      case 'soft':
        this.burst(o, t, 0.22, 0.55 * a, { type: 'lowpass', freq: 220 }, true, 0.01);
        break;
      case 'cardboard':
        this.burst(o, t, 0.09, 0.4 * a, { type: 'bandpass', freq: 850, q: 1.2 });
        this.tone(o, t, 110, 0.08, 0.3 * a);
        break;
      case 'rubble':
        this.burst(o, t, 0.25, 0.6 * a, { type: 'lowpass', freq: 600 }, true);
        for (let i = 0; i < 6; i++) this.burst(o, t + rnd(0, 0.12), 0.02, 0.12 * a, { type: 'highpass', freq: 2500 });
        break;
    }
  }

  /**
   * A composite item cracks (`burst` false) or bursts. Kept short, low-passed and soft: it is heard all day. The hit
   * itself already has its own sound.
   */
  crash(kind: CrashSound, burst: boolean, pos: Vec3): void {
    const s = this.start('sfx', 1.3, pos);
    if (!s) return;
    const { o, t } = s, a = burst ? 1 : 0.5;
    if (kind === 'glass') {
      // A dull crack, then a few shards tinkling down.
      this.burst(o, t, 0.09, 0.32 * a, { type: 'bandpass', freq: 2400, q: 0.7, freqEnd: 1300 });
      this.tone(o, t, 170, 0.09, 0.3 * a, 'sine', 90);
      for (let i = 0; i < (burst ? 9 : 3); i++) {
        const ti = t + 0.03 + rnd(0, 0.42) * (burst ? 1 : 0.4);
        this.tone(o, ti, rnd(1700, 3600), rnd(0.07, 0.18), rnd(0.02, 0.05) * a, 'sine');
      }
      if (burst) this.burst(o, t + 0.05, 0.4, 0.07, { type: 'bandpass', freq: 3600, q: 0.8, freqEnd: 2200 }, false, 0.02);
    } else if (kind === 'sheet') {
      // Tin crumpling: a low rumble, two or three rattles.
      this.burst(o, t, burst ? 0.4 : 0.2, 0.4 * a, { type: 'bandpass', freq: 900, q: 0.8, freqEnd: 330 });
      this.ring(o, t, rnd(130, 160), [1, 1.72, 2.6], burst ? 0.5 : 0.25, 0.16 * a);
      for (let i = 1; i < (burst ? 4 : 2); i++) this.ring(o, t + i * rnd(0.08, 0.12), rnd(230, 380), [1, 2.4], 0.13, 0.07 * a);
    } else {
      // Plastic snapping: dry clicks over a hollow knock.
      this.tone(o, t, rnd(230, 280), 0.09, 0.35 * a, 'sine', 140);
      for (let i = 0; i < (burst ? 5 : 2); i++) {
        this.burst(o, t + i * rnd(0.025, 0.055), 0.035, (0.3 * a) / (1 + i * 0.4), { type: 'bandpass', freq: rnd(1100, 1900), q: 1.6 });
      }
      if (burst) this.burst(o, t, 0.2, 0.18, { type: 'lowpass', freq: 500 }, true);
    }
  }

  /** The sledgehammer cuts the air. */
  swing(k: number): void {
    const s = this.start('sfx', 0.4);
    if (!s) return;
    this.burst(s.o, s.t, 0.16 + 0.05 * k, 0.16 + 0.22 * k, { type: 'bandpass', freq: 260, q: 1.4, freqEnd: 900 + 500 * k }, false, 0.07);
  }

  /** The sledgehammer lands: the weight behind the blow, then what it met. The item's own cracking is `crash`. */
  hammer(on: 'item' | 'composite' | 'ground' | 'solid', k: number, pos: Vec3): void {
    const s = this.start('sfx', 1.2, pos);
    if (!s) return;
    const { o, t } = s, a = 0.45 + 0.55 * k;
    // The weight: a low thump, felt more than heard.
    this.tone(o, t, 88, 0.16 + 0.08 * k, 0.6 * a, 'sine', 40);
    this.burst(o, t, 0.05, 0.35 * a, { type: 'lowpass', freq: 900 });
    if (on === 'ground') {
      this.burst(o, t, 0.14, 0.35 * a, { type: 'bandpass', freq: 520, q: 0.8, freqEnd: 240 }, true);
      this.ring(o, t, rnd(560, 620), [1, 2.41, 4.1], 0.22, 0.1 * a);
    } else if (on === 'solid') {
      this.ring(o, t, rnd(300, 340), [1, 2.32, 3.86, 5.9], 0.6, 0.17 * a);
      this.burst(o, t, 0.03, 0.25 * a, { type: 'bandpass', freq: 2600, q: 1 });
    } else if (on === 'item') this.ring(o, t, rnd(420, 480), [1, 2.4], 0.14, 0.08 * a);
  }

  /** The piston of the hydraulic hammer fires. */
  piston(pos: Vec3): void {
    const s = this.start('sfx', 0.6, pos);
    if (!s) return;
    this.tone(s.o, s.t, 130, 0.12, 0.3, 'triangle', 46);
    this.burst(s.o, s.t + 0.05, 0.3, 0.12, { type: 'highpass', freq: 2600 }, false, 0.02);
  }

  /** Something landing in a bin: the bin body booms a little. */
  binThud(pos: Vec3, massKg: number): void {
    const s = this.start('sfx', 1, pos);
    if (!s) return;
    const k = Math.min(1, 0.3 + massKg / 20);
    this.ring(s.o, s.t, rnd(62, 75), [1, 1.48, 2.1], 0.7, 0.35 * k, 'sine');
    this.burst(s.o, s.t, 0.12, 0.3 * k, { type: 'lowpass', freq: 300 }, true);
  }

  /** Something buried: a dull thump in the earth. */
  landfillThump(pos: Vec3, massKg: number): void {
    const s = this.start('sfx', 0.5, pos);
    if (!s) return;
    const k = Math.min(1, 0.3 + massKg / 20);
    this.burst(s.o, s.t, 0.25, 0.5 * k, { type: 'lowpass', freq: 180 }, true, 0.005);
    this.tone(s.o, s.t, 60, 0.15, 0.3 * k);
  }

  // --- Feedback ----------------------------------------------------------------------------------------------

  /** Correct sorting by the player: a bright note that climbs with the combo. */
  chime(semitones: number, value: number): void {
    const s = this.start('ui', 1.2);
    if (!s) return;
    const f = 660 * Math.pow(2, semitones / 12);
    const a = 0.14 + Math.min(0.1, value / 200);
    this.tone(s.o, s.t, f, 0.5, a, 'sine');
    this.tone(s.o, s.t, f * 2, 0.25, a * 0.35, 'sine');
    this.tone(s.o, s.t + 0.06, f * 1.5, 0.4, a * 0.5, 'triangle');
  }

  /** Wrong container. */
  wrong(): void {
    const s = this.start('ui', 0.5);
    if (!s) return;
    const lp = this.e.ctx!.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    lp.connect(s.o);
    this.tone(lp, s.t, 150, 0.32, 0.13, 'square');
    this.tone(lp, s.t, 141, 0.32, 0.13, 'square');
  }

  // --- Player ------------------------------------------------------------------------------------------------

  /** Robot step: a rubber pad on concrete, barely there (it plays all day long); a heavy load makes it duller. */
  footstep(heavy: number): void {
    const s = this.start('sfx', 0.3);
    if (!s) return;
    const a = rnd(0.028, 0.04) + 0.09 * heavy;
    this.burst(s.o, s.t, rnd(0.05, 0.07), a, { type: 'lowpass', freq: rnd(260, 420), q: 0.5 });
    if (heavy > 0.3) this.tone(s.o, s.t, rnd(58, 68), 0.09, 0.3 * a);
  }

  grab(): void {
    const s = this.start('sfx', 0.3);
    if (!s) return;
    const k = rnd(0.9, 1.1);
    this.burst(s.o, s.t, 0.03, 0.14, { type: 'bandpass', freq: 1500 * k, q: 1.2 });
    this.tone(s.o, s.t, 210 * k, 0.07, 0.07, 'triangle', 300 * k);
  }

  release(): void {
    const s = this.start('sfx', 0.2);
    if (!s) return;
    this.burst(s.o, s.t, 0.03, 0.08, { type: 'bandpass', freq: rnd(1100, 1500), q: 1.2 });
  }

  throw(charge: number): void {
    const s = this.start('sfx', 0.5);
    if (!s) return;
    const a = 0.2 + 0.4 * charge;
    this.burst(s.o, s.t, 0.3, a, { type: 'bandpass', freq: 350, q: 1.2, freqEnd: 1600 + 1400 * charge }, false, 0.04);
    this.burst(s.o, s.t, 0.02, 0.2, { type: 'bandpass', freq: 3600, q: 2 });
  }

  // --- Machines and vehicles ---------------------------------------------------------------------------------

  /** Optical sorter's air jet. */
  jet(pos: Vec3): void {
    const s = this.start('sfx', 0.4, pos);
    if (!s) return;
    this.burst(s.o, s.t, 0.2, 0.55, { type: 'highpass', freq: 2200 }, false, 0.005);
    this.burst(s.o, s.t, 0.06, 0.3, { type: 'bandpass', freq: 900, q: 2 });
  }

  /** Overhead magnet grabbing a piece of steel. */
  magnetClank(pos: Vec3): void {
    const s = this.start('sfx', 0.8, pos);
    if (!s) return;
    this.burst(s.o, s.t, 0.04, 0.5, { type: 'bandpass', freq: 1800 });
    this.ring(s.o, s.t, 210, [1, 2.4, 3.9], 0.45, 0.25);
    this.tone(s.o, s.t, 55, 0.2, 0.35, 'sine');
  }

  reverseBeep(pos: Vec3): void {
    const s = this.start('sfx', 0.3, pos);
    if (!s) return;
    const lp = this.e.ctx!.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1500;
    lp.connect(s.o);
    const g = this.e.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, s.t);
    g.gain.linearRampToValueAtTime(0.07, s.t + 0.02);
    g.gain.setValueAtTime(0.07, s.t + 0.18);
    g.gain.linearRampToValueAtTime(0.0001, s.t + 0.22);
    const o = this.e.ctx!.createOscillator();
    o.type = 'square';
    o.frequency.value = 880;
    o.connect(g).connect(lp);
    o.start(s.t);
    o.stop(s.t + 0.25);
  }

  /** A machine placed (heavy steel set down) or picked up (servo lift). */
  machineDown(pos: Vec3): void {
    const s = this.start('sfx', 1, pos);
    if (!s) return;
    this.tone(s.o, s.t, 55, 0.25, 0.6);
    this.burst(s.o, s.t, 0.2, 0.45, { type: 'lowpass', freq: 500 }, true);
    this.ring(s.o, s.t + 0.02, 160, [1, 2.3, 3.7], 0.4, 0.18);
  }

  /** A line machine stopping (its motor winds down on a clunk) or starting again. `whole`: the entire line. */
  machineSwitch(on: boolean, whole: boolean, pos: Vec3): void {
    const s = this.start('sfx', 1.4, whole ? undefined : pos);
    if (!s) return;
    this.burst(s.o, s.t, 0.03, 0.35, { type: 'bandpass', freq: 1500, q: 1.5 });
    if (on) {
      this.tone(s.o, s.t + 0.05, 48, 0.8, 0.16, 'sawtooth', 120, 0.25);
      if (whole) for (const k of [0, 0.22]) this.tone(s.o, s.t + k, 620, 0.16, 0.09, 'triangle');
      return;
    }
    this.tone(s.o, s.t + 0.02, 130, whole ? 1.1 : 0.6, 0.2, 'sawtooth', 26);
    this.tone(s.o, s.t, 62, 0.22, 0.5);
    if (whole) for (const k of [0, 0.2, 0.4]) this.tone(s.o, s.t + k, 470, 0.17, 0.1, 'square', 300);
  }

  /** Crusher: something heavy dropping into it, or its teeth biting. */
  crusherBite(crash: CrashSound, k: number, pos: Vec3): void {
    const s = this.start('sfx', 0.5, pos);
    if (!s) return;
    this.tone(s.o, s.t, rnd(60, 85), 0.16, 0.4 * k, 'sawtooth', 38);
    this.burst(s.o, s.t, rnd(0.08, 0.2), 0.42 * k, { type: 'bandpass', freq: crash === 'glass' ? rnd(1900, 3000) : crash === 'sheet' ? rnd(600, 1200) : rnd(900, 1600), q: 1.1 });
    if (crash === 'sheet') this.ring(s.o, s.t, rnd(170, 300), [1, 1.8, 2.7], 0.16, 0.1 * k);
  }

  machineUp(): void {
    const s = this.start('ui', 0.5);
    if (!s) return;
    this.tone(s.o, s.t, 300, 0.3, 0.08, 'sawtooth', 700);
    this.burst(s.o, s.t, 0.3, 0.15, { type: 'bandpass', freq: 600, freqEnd: 2400 }, false, 0.05);
  }

  // --- Interface and day -------------------------------------------------------------------------------------

  click(): void {
    const s = this.start('ui', 0.1);
    if (!s) return;
    this.tone(s.o, s.t, 1800, 0.03, 0.12, 'square');
    this.burst(s.o, s.t, 0.015, 0.15, { type: 'highpass', freq: 4000 });
  }

  open(): void {
    const s = this.start('ui', 0.4);
    if (!s) return;
    this.tone(s.o, s.t, 520, 0.12, 0.12, 'triangle');
    this.tone(s.o, s.t + 0.07, 780, 0.18, 0.12, 'triangle');
    this.burst(s.o, s.t, 0.12, 0.06, { type: 'bandpass', freq: 1200, freqEnd: 3000 });
  }

  close(): void {
    const s = this.start('ui', 0.4);
    if (!s) return;
    this.tone(s.o, s.t, 700, 0.1, 0.1, 'triangle');
    this.tone(s.o, s.t + 0.06, 470, 0.16, 0.1, 'triangle');
  }

  /** Cash register: the drawer bell and a few coins. */
  cash(): void {
    const s = this.start('ui', 1.4);
    if (!s) return;
    this.burst(s.o, s.t, 0.05, 0.25, { type: 'bandpass', freq: 1500, q: 1.5 });
    this.ring(s.o, s.t + 0.05, 2093, [1, 1.5, 2.01, 2.76], 1.1, 0.12, 'sine');
    for (let i = 0; i < 6; i++) {
      const ti = s.t + 0.15 + i * rnd(0.03, 0.07);
      this.tone(s.o, ti, rnd(3200, 4800), 0.07, 0.05, 'sine');
    }
  }

  /** Rising notes (semitones above the base), `gap` seconds apart. */
  arpeggio(semitones: number[], gap: number): void {
    const s = this.start('ui', 1.6);
    if (!s) return;
    semitones.forEach((n, i) => {
      const f = 523 * Math.pow(2, n / 12), t = s.t + i * gap, last = i === semitones.length - 1;
      this.tone(s.o, t, f, last ? 0.9 : 0.3, 0.12, 'triangle');
      this.tone(s.o, t, f * 2, last ? 0.7 : 0.2, 0.04, 'sine');
    });
  }

  /** Scanner pulse: a rising sweep of short pings. */
  scan(): void {
    const s = this.start('ui', 0.9);
    if (!s) return;
    for (let i = 0; i < 5; i++) this.tone(s.o, s.t + i * 0.06, 700 + i * 260, 0.16, 0.07 - i * 0.01, 'sine');
  }

  /** Decorations used or placed (GDD § 8.9). */
  decor(k: DecorSound, pos: Vec3): void {
    const s = this.start('sfx', 1.8, pos);
    if (!s) return;
    const { o, t } = s;
    switch (k) {
      case 'down': this.tone(o, t, 120, 0.14, 0.3); this.burst(o, t, 0.08, 0.2, { type: 'lowpass', freq: 900 }); break;
      case 'switch': this.burst(o, t, 0.02, 0.35, { type: 'bandpass', freq: 2400, q: 2 }); this.tone(o, t + 0.03, 440, 0.12, 0.08, 'triangle'); break;
      case 'coffee':
        // Steam, then the coffee dripping into the cup.
        this.burst(o, t, 0.7, 0.16, { type: 'highpass', freq: 3500 }, false, 0.1);
        for (let i = 0; i < 7; i++) this.tone(o, t + 0.75 + i * 0.09, 700 + (i % 3) * 180 + i * 30, 0.05, 0.05, 'sine', 1100);
        break;
      case 'can':
        this.tone(o, t, 62, 0.25, 0.25);
        for (const d of [0.3, 0.42, 0.58]) this.ring(o, t + d, 520, [1, 1.7, 2.9], 0.12, 0.14);
        this.burst(o, t + 1.0, 0.03, 0.3, { type: 'bandpass', freq: 3200, q: 1.5 });
        this.burst(o, t + 1.03, 0.45, 0.12, { type: 'highpass', freq: 5000 });
        break;
      case 'cat':
        this.tone(o, t, 520, 0.22, 0.09, 'sawtooth', 820, 0.08);
        this.tone(o, t + 0.2, 820, 0.35, 0.08, 'sawtooth', 430, 0.03);
        for (let i = 0; i < 22; i++) this.burst(o, t + 0.55 + i * 0.045, 0.035, 0.12, { type: 'lowpass', freq: 220 }, true, 0.01);
        break;
      case 'honk': for (const d of [0, 0.32]) for (const f of [233, 294, 349]) this.tone(o, t + d, f, d ? 0.55 : 0.24, 0.12, 'sawtooth', f * 0.985, 0.02); break;
      case 'arcade': [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(o, t + i * 0.09, f, 0.1, 0.05, 'square')); break;
      case 'win': [784, 988, 1175, 1568].forEach((f, i) => this.tone(o, t + i * 0.11, f, 0.2, 0.05, 'square')); break;
      case 'blip': this.tone(o, t, 300 + Math.floor(Math.random() * 8) * 110, 0.07, 0.03, 'square'); break;
    }
  }

  /** One note of the site radio: small speaker, soft. */
  radioNote(freq: number, long: number, kind: 'bass' | 'chord' | 'lead' | 'hat', pos: Vec3): void {
    const s = this.start('sfx', long + 0.2, pos);
    if (!s) return;
    const ctx = this.e.ctx!, hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 260;
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    hp.connect(lp).connect(s.o);
    if (kind === 'hat') this.burst(hp, s.t, 0.05, 0.05, { type: 'highpass', freq: 2200 });
    else this.tone(hp, s.t, freq, long, kind === 'bass' ? 0.16 : kind === 'lead' ? 0.06 : 0.035, kind === 'lead' ? 'triangle' : 'sine', undefined, 0.012);
  }

  /** Falling water (fountain). */
  waterLoop(pos: Vec3): Loop | null {
    return this.loop('sfx', pos, (ctx, out) => {
      const sources: AudioScheduledSourceNode[] = [];
      for (const [f, q, a, wob] of [[900, 0.6, 0.11, 0.9], [2600, 0.8, 0.06, 2.3], [420, 1.5, 0.12, 0.37]]) {
        const n = this.e.noise(false, true), bp = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
        bp.type = 'bandpass';
        bp.frequency.value = f;
        bp.Q.value = q;
        g.gain.value = a;
        lfo.frequency.value = wob;
        lg.gain.value = a * 0.35;
        lfo.connect(lg).connect(g.gain);
        n.connect(bp).connect(g).connect(out);
        sources.push(n, lfo);
      }
      return sources;
    });
  }

  /** Purchase: a rubber stamp and a small bell. */
  buy(): void {
    const s = this.start('ui', 0.9);
    if (!s) return;
    this.tone(s.o, s.t, 90, 0.12, 0.45);
    this.burst(s.o, s.t, 0.06, 0.35, { type: 'lowpass', freq: 1200 });
    this.ring(s.o, s.t + 0.08, 1568, [1, 2.01, 3.0], 0.6, 0.1, 'sine');
  }

  denied(): void {
    const s = this.start('ui', 0.4);
    if (!s) return;
    this.tone(s.o, s.t, 220, 0.1, 0.12, 'square');
    this.tone(s.o, s.t + 0.13, 196, 0.14, 0.12, 'square');
  }

  toast(): void {
    const s = this.start('ui', 0.5);
    if (!s) return;
    this.tone(s.o, s.t, 988, 0.18, 0.07, 'sine');
    this.tone(s.o, s.t + 0.09, 1319, 0.25, 0.06, 'sine');
  }

  /** Weighbridge: two soft chimes to call the player; up for a right answer, down for a wrong one. */
  weighbridge(k: 'ask' | 'right' | 'wrong'): void {
    const s = this.start('ui', 0.8);
    if (!s) return;
    const notes = k === 'ask' ? [660, 880] : k === 'right' ? [523, 784] : [330, 247];
    notes.forEach((hz, i) => this.tone(s.o, s.t + i * 0.16, hz, 0.3, 0.12, 'triangle'));
  }

  /**
   * Somebody mumbles: `count` syllables at `rate` per second around `hz`, each one a buzz through two moving vowel
   * filters. The pitch sinks at the end, or climbs for a question. `pos` null: a telephone voice, without bass.
   */
  mumble(hz: number, rate: number, count: number, question: boolean, pos: Vec3 | null): void {
    const life = count / rate + 0.5;
    const s = pos ? this.start('sfx', life, pos) : this.start('ui', life);
    if (!s) return;
    const ctx = this.e.ctx!, end = s.t + count / rate + 0.1;
    const osc = ctx.createOscillator(), breath = ctx.createOscillator(), breathGain = ctx.createGain(), env = ctx.createGain(), out = ctx.createGain();
    osc.type = 'sawtooth';
    breath.type = 'sine';
    breath.frequency.value = 5.5;
    breathGain.gain.value = hz * 0.015;
    breath.connect(breathGain).connect(osc.frequency);
    env.gain.setValueAtTime(0.0001, s.t);
    out.gain.value = pos ? 1.1 : 0.55;
    const f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter();
    f1.type = f2.type = 'bandpass';
    f1.Q.value = 5;
    f2.Q.value = 9;
    const cut = ctx.createBiquadFilter();
    cut.type = pos ? 'lowpass' : 'highpass';
    cut.frequency.value = pos ? 3200 : 700;
    osc.connect(env);
    env.connect(f1).connect(cut);
    env.connect(f2).connect(cut);
    cut.connect(out).connect(s.o);
    // First two formants of a few vowels, a little higher for a higher voice.
    const vowels = [[730, 1200], [420, 2000], [300, 2250], [480, 950], [340, 850], [560, 1650]], size = 0.88 + hz / 900;
    let t = s.t;
    for (let i = 0; i < count; i++) {
      const d = (1 / rate) * rnd(0.75, 1.25), k = i / Math.max(1, count - 1);
      const slope = k < 0.7 ? 1.05 - k * 0.12 : question ? 1 + (k - 0.7) * 1.1 : 0.96 - (k - 0.7) * 0.5;
      const [a, b] = vowels[Math.floor(Math.random() * vowels.length)];
      osc.frequency.linearRampToValueAtTime(hz * slope * rnd(0.94, 1.08), t + d * 0.4);
      f1.frequency.linearRampToValueAtTime(a * size, t + d * 0.35);
      f2.frequency.linearRampToValueAtTime(b * size, t + d * 0.35);
      // A pause now and then, like between words.
      const loud = i > 0 && i < count - 1 && Math.random() < 0.14 ? 0.02 : rnd(0.55, 0.9);
      env.gain.linearRampToValueAtTime(loud, t + d * 0.3);
      env.gain.linearRampToValueAtTime(0.06, t + d * 0.92);
      t += d;
      if (t > end) break;
    }
    env.gain.linearRampToValueAtTime(0.0001, t + 0.06);
    for (const o of [osc, breath]) {
      o.start(s.t);
      o.stop(t + 0.1);
    }
  }

  /** Closing countdown: `n` beeps. */
  warn(n: number, hz: number): void {
    const s = this.start('ui', 0.3 * n + 0.3);
    if (!s) return;
    for (let i = 0; i < n; i++) {
      this.tone(s.o, s.t + i * 0.22, hz, 0.15, 0.16, 'square');
      this.tone(s.o, s.t + i * 0.22, hz * 2, 0.1, 0.04, 'sine');
    }
  }

  tick(last: boolean): void {
    const s = this.start('ui', 0.15);
    if (!s) return;
    this.tone(s.o, s.t, last ? 1320 : 1000, 0.06, 0.12, 'square');
  }

  /** Closing time: the factory horn. */
  horn(): void {
    const s = this.start('ui', 2);
    if (!s) return;
    const ctx = this.e.ctx!;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1100;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, s.t);
    g.gain.linearRampToValueAtTime(0.18, s.t + 0.15);
    g.gain.setValueAtTime(0.18, s.t + 1.1);
    g.gain.exponentialRampToValueAtTime(0.0001, s.t + 1.6);
    lp.connect(g).connect(s.o);
    for (const f of [196, 247, 294]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.connect(lp);
      o.start(s.t);
      o.stop(s.t + 1.7);
    }
  }

  /** Day's goal reached: a short rising arpeggio and a bell. */
  fanfare(): void {
    const s = this.start('ui', 2);
    if (!s) return;
    [523, 659, 784, 1047].forEach((f, i) => {
      this.tone(s.o, s.t + i * 0.11, f, 0.45, 0.14, 'triangle');
      this.tone(s.o, s.t + i * 0.11, f * 2, 0.25, 0.04, 'sine');
    });
    this.ring(s.o, s.t + 0.44, 1047, [1, 2.0, 3.0], 1.2, 0.12, 'sine');
  }

  /** A bird somewhere around the yard. */
  bird(pos: Vec3): void {
    const s = this.start('ambience', 1, pos);
    if (!s) return;
    const n = 1 + Math.floor(Math.random() * 3), base = rnd(2600, 3600);
    for (let i = 0; i < n; i++) this.tone(s.o, s.t + i * rnd(0.09, 0.16), base * rnd(0.9, 1.1), 0.08, 0.12, 'sine', base * rnd(1.2, 1.5));
  }

  // --- Loops -------------------------------------------------------------------------------------------------

  /** Conveyor drive: a low motor drone and a light rattle. */
  conveyorLoop(pos: Vec3): Loop | null {
    return this.loop('sfx', pos, (ctx, out, params) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 49;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 160;
      const og = ctx.createGain();
      og.gain.value = 0.1;
      o.connect(lp).connect(og).connect(out);
      const n = this.e.noise(false, true);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1100;
      bp.Q.value = 1.2;
      const ng = ctx.createGain();
      ng.gain.value = 0.05;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 6.5;
      const lg = ctx.createGain();
      lg.gain.value = 0.03;
      lfo.connect(lg).connect(ng.gain);
      n.connect(bp).connect(ng).connect(out);
      // Faster belts whine higher.
      params.speed = (v, t) => {
        o.frequency.setTargetAtTime(49 * (0.45 + 0.55 * v), t, 0.2);
        lp.frequency.setTargetAtTime(160 * v, t, 0.2);
        bp.frequency.setTargetAtTime(1100 * (0.6 + 0.4 * v), t, 0.2);
        lfo.frequency.setTargetAtTime(6.5 * v, t, 0.2);
      };
      return [o, n, lfo];
    });
  }

  /** Crusher at work: a low growl, throbbing as the teeth pass. */
  crusherLoop(pos: Vec3): Loop | null {
    return this.loop('sfx', pos, (ctx, out) => {
      const o = ctx.createOscillator(), o2 = ctx.createOscillator();
      o.type = o2.type = 'sawtooth';
      o.frequency.value = 37;
      o2.frequency.value = 55.6;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 260;
      const g = ctx.createGain();
      g.gain.value = 0.2;
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = 7.3;
      lg.gain.value = 0.09;
      lfo.connect(lg).connect(g.gain);
      const n = this.e.noise(true, true), ng = ctx.createGain();
      ng.gain.value = 0.35;
      o.connect(lp);
      o2.connect(lp);
      n.connect(ng).connect(lp);
      lp.connect(g).connect(out);
      return [o, o2, lfo, n];
    });
  }

  /** Receiving floor: the slats knocking as they pass. */
  clatterLoop(pos: Vec3): Loop | null {
    return this.loop('sfx', pos, (ctx, out) => {
      const n = this.e.noise(false, true);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 700;
      bp.Q.value = 2;
      const g = ctx.createGain();
      g.gain.value = 0;
      const lfo = ctx.createOscillator();
      lfo.type = 'square';
      lfo.frequency.value = 2.9;
      const lg = ctx.createGain();
      lg.gain.value = 0.045;
      lfo.connect(lg).connect(g.gain);
      n.connect(bp).connect(g).connect(out);
      return [n, lfo];
    });
  }

  /** Vehicle engine: `hz` sets the firing rate, `load` brightens it. */
  engineLoop(pos: Vec3): Loop | null {
    return this.loop('sfx', pos, (ctx, out, params) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 32;
      const sub = ctx.createOscillator();
      sub.type = 'square';
      sub.frequency.value = 16;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 300;
      lp.Q.value = 3;
      const g = ctx.createGain();
      g.gain.value = 0.22;
      const sg = ctx.createGain();
      sg.gain.value = 0.12;
      o.connect(lp);
      sub.connect(sg).connect(lp);
      lp.connect(g).connect(out);
      const n = this.e.noise(true, true);
      const ng = ctx.createGain();
      ng.gain.value = 0.25;
      n.connect(ng).connect(out);
      params.hz = (v, t) => {
        o.frequency.setTargetAtTime(v, t, 0.15);
        sub.frequency.setTargetAtTime(v / 2, t, 0.15);
      };
      params.load = (v, t) => lp.frequency.setTargetAtTime(220 + 600 * v, t, 0.2);
      return [o, sub, n];
    });
  }

  /** Bed or hook-arm hydraulics. */
  hydraulicLoop(pos: Vec3): Loop | null {
    return this.loop('sfx', pos, (ctx, out) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 95;
      const lp = ctx.createBiquadFilter();
      lp.type = 'bandpass';
      lp.frequency.value = 500;
      lp.Q.value = 1.5;
      const g = ctx.createGain();
      g.gain.value = 0.25;
      o.connect(lp).connect(g).connect(out);
      const n = this.e.noise(false, true);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3000;
      const ng = ctx.createGain();
      ng.gain.value = 0.04;
      n.connect(hp).connect(ng).connect(out);
      return [o, n];
    });
  }

  /** The broom's bristles on concrete. */
  scrapeLoop(): Loop | null {
    return this.loop('sfx', undefined, (ctx, out) => {
      const n = this.e.noise(false, true);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1900;
      bp.Q.value = 0.7;
      const g = ctx.createGain();
      g.gain.value = 0.35;
      n.connect(bp).connect(g).connect(out);
      return [n];
    });
  }

  /** A sorting robot driving: electric whine rising with speed, soft tyre hiss. Param `speed` 0..1. */
  robotLoop(pos: Vec3): Loop | null {
    return this.loop('sfx', pos, (ctx, out, params) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = 220;
      const g = ctx.createGain();
      g.gain.value = 0.05;
      o.connect(g).connect(out);
      const n = this.e.noise(false, true);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 700;
      bp.Q.value = 0.8;
      const ng = ctx.createGain();
      ng.gain.value = 0.04;
      n.connect(bp).connect(ng).connect(out);
      params.speed = (v, t) => {
        o.frequency.setTargetAtTime(150 + 130 * v, t, 0.08);
        g.gain.setTargetAtTime(0.004 + 0.02 * v, t, 0.08);
        ng.gain.setTargetAtTime(0.006 + 0.035 * v, t, 0.08);
      };
      return [o, n];
    });
  }

  /** A robot's arm moving (up: lifting a load), with a click of its gripper at the end. */
  servo(pos: Vec3, up: boolean): void {
    const s = this.start('sfx', 0.7, pos);
    if (!s) return;
    this.tone(s.o, s.t, up ? 220 : 320, 0.4, 0.03, 'triangle', up ? 320 : 220, 0.05);
    this.burst(s.o, s.t + 0.38, 0.03, 0.08, { type: 'bandpass', freq: 2600, q: 2 });
  }

  /** A robot's little voice: two or three beeps, by mood. */
  chirp(pos: Vec3, mood: Chirp): void {
    const s = this.start('sfx', 0.55, pos);
    if (!s) return;
    CHIRPS[mood].forEach(([from, to, len], i) => {
      const t = s.t + CHIRPS[mood].slice(0, i).reduce((a, c) => a + c[2] + 0.03, 0);
      this.tone(s.o, t, from, len, 0.045, 'square', to, 0.01);
      this.tone(s.o, t, from * 2, len, 0.018, 'triangle', to * 2, 0.01);
    });
  }

  /** Throw charge: a servo winding up. */
  chargeLoop(): Loop | null {
    return this.loop('sfx', undefined, (ctx, out, params) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 180;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      const g = ctx.createGain();
      g.gain.value = 0.035;
      o.connect(lp).connect(g).connect(out);
      params.pitch = (v, t) => o.frequency.setTargetAtTime(110 + 210 * v, t, 0.03);
      return [o];
    });
  }

  /** Wind over the yard, slowly swelling. */
  windLoop(): Loop | null {
    return this.loop('ambience', undefined, (ctx, out) => {
      const n = this.e.noise(true, true);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 450;
      const g = ctx.createGain();
      g.gain.value = 0.35;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.07;
      const lg = ctx.createGain();
      lg.gain.value = 0.18;
      lfo.connect(lg).connect(g.gain);
      const lfo2 = ctx.createOscillator();
      lfo2.frequency.value = 0.11;
      const lg2 = ctx.createGain();
      lg2.gain.value = 180;
      lfo2.connect(lg2).connect(lp.frequency);
      n.connect(lp).connect(g).connect(out);
      return [n, lfo, lfo2];
    });
  }

  private loop(
    bus: Bus, pos: Vec3 | undefined,
    build: (ctx: AudioContext, out: AudioNode, params: Record<string, (v: number, t: number) => void>) => AudioScheduledSourceNode[],
  ): Loop | null {
    const ctx = this.e.ctx;
    const dest = this.e.bus(bus);
    if (!ctx || !dest || ctx.state !== 'running') return null;
    const level = ctx.createGain();
    level.gain.value = 0;
    const panner = pos ? this.e.panner(pos) : null;
    if (panner) level.connect(panner).connect(dest);
    else level.connect(dest);
    const params: Record<string, (v: number, t: number) => void> = {};
    const sources = build(ctx, level, params);
    for (const s of sources) {
      if (s instanceof AudioBufferSourceNode) s.start(0, Math.random() * 1.5);
      else s.start();
    }
    return new Loop(ctx, level, panner, sources, params);
  }
}

/** A sound that keeps playing: level, position and its own controls change smoothly. */
export class Loop {
  private stopped = false;

  constructor(
    private readonly ctx: AudioContext,
    private readonly levelNode: GainNode,
    private readonly pannerNode: PannerNode | null,
    private readonly sources: AudioScheduledSourceNode[],
    private readonly params: Record<string, (v: number, t: number) => void>,
  ) {}

  level(v: number, smooth = 0.08): void {
    if (!this.stopped) this.levelNode.gain.setTargetAtTime(v, this.ctx.currentTime, smooth);
  }

  at(pos: Vec3): void {
    if (this.pannerNode && !this.stopped) setPannerPos(this.pannerNode, pos, this.ctx.currentTime);
  }

  set(name: string, v: number): void {
    if (!this.stopped) this.params[name]?.(v, this.ctx.currentTime);
  }

  /** Fades out and frees the graph. */
  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    const t = this.ctx.currentTime;
    this.levelNode.gain.setTargetAtTime(0, t, 0.08);
    for (const s of this.sources) s.stop(t + 0.5);
    setTimeout(() => {
      this.levelNode.disconnect();
      this.pannerNode?.disconnect();
    }, 700);
  }
}
