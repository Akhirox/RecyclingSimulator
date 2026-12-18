import type { MaterialId } from '../data/materials';

/**
 * Procedural sound effects with the WebAudio API (no audio files in v0.1).
 * The AudioContext is created on the first user gesture (browser autoplay policy).
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;

  /** Call from a user gesture (click to play). */
  unlock(): void {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.5;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** Item landing in a bin: metallic clang for metals, dull thud for waste. Louder when heavier. */
  deposit(material: MaterialId, massKg: number): void {
    const ctx = this.ctx, out = this.master;
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const loud = Math.min(1, 0.35 + massKg / 20);

    // Impact noise.
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = material === 'waste' ? 'lowpass' : 'bandpass';
    f.frequency.value = material === 'waste' ? 400 : 2500;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.6 * loud, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + (material === 'waste' ? 0.25 : 0.12));
    n.connect(f).connect(ng).connect(out);
    n.start(now);
    n.stop(now + 0.3);

    if (material === 'waste') {
      // Low thump.
      this.tone(220 / (1 + massKg / 10), 0.18, 0.7 * loud, 'sine', now);
      return;
    }
    // Inharmonic partials: steel = deep clang, alu = light ting, copper = warm bell.
    const base = material === 'steel' ? 180 : material === 'aluminium' ? 520 : 340;
    const pitch = base * (1 + 0.15 * (Math.random() - 0.5)) / Math.sqrt(1 + massKg / 15);
    const decay = material === 'aluminium' ? 0.35 : 0.8;
    for (const [ratio, amp] of [[1, 0.35], [2.76, 0.18], [5.4, 0.1], [8.93, 0.05]] as const) {
      this.tone(pitch * ratio, decay / Math.sqrt(ratio), amp * loud, 'triangle', now);
    }
  }

  private tone(freq: number, decay: number, amp: number, type: OscillatorType, at: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(amp, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + decay);
    o.connect(g).connect(this.master!);
    o.start(at);
    o.stop(at + decay + 0.05);
  }
}
