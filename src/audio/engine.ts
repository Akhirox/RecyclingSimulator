import { AUDIO } from '../data/audio';

export type Bus = 'sfx' | 'ambience' | 'ui';
export interface Vec3 { x: number; y: number; z: number }

/**
 * WebAudio engine: master and buses, listener, shared noise buffers, spatial panners, voice limit.
 * The context is created on the first user gesture (browser autoplay policy); until then every call is a no-op.
 */
export class AudioEngine {
  ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private readonly buses = new Map<Bus, GainNode>();
  /** White noise (2 s) and a darker noise, looped or cut as needed. */
  white!: AudioBuffer;
  brown!: AudioBuffer;
  private voices = 0;
  private volume: number = AUDIO.defaultVolume;
  private muted = false;

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(AUDIO.settingsKey) ?? 'null') as { volume?: number; muted?: boolean } | null;
      if (saved && typeof saved.volume === 'number') this.volume = Math.min(1, Math.max(0, saved.volume));
      if (saved?.muted) this.muted = true;
    } catch {
      // Unreadable settings: defaults.
    }
  }

  /** Call from a user gesture. */
  unlock(): void {
    if (!this.ctx) {
      const ctx = new AudioContext();
      this.ctx = ctx;
      // A gentle limiter on the master: many hits at once don't clip.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.15;
      this.master = ctx.createGain();
      this.master.connect(comp).connect(ctx.destination);
      this.applyVolume();
      for (const b of ['sfx', 'ambience', 'ui'] as Bus[]) {
        const g = ctx.createGain();
        g.gain.value = AUDIO.bus[b];
        g.connect(this.master);
        this.buses.set(b, g);
      }
      const len = ctx.sampleRate * 2;
      this.white = ctx.createBuffer(1, len, ctx.sampleRate);
      this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
      const w = this.white.getChannelData(0), br = this.brown.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        w[i] = Math.random() * 2 - 1;
        last = (last + 0.02 * w[i]) / 1.02;
        br[i] = last * 3.5;
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  get ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  get now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  get activeVoices(): number {
    return this.voices;
  }

  get settings(): { volume: number; muted: boolean } {
    return { volume: this.volume, muted: this.muted };
  }

  setVolume(v: number): void {
    this.volume = Math.min(1, Math.max(0, v));
    this.applyVolume();
    this.save();
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.applyVolume();
    this.save();
    return this.muted;
  }

  private applyVolume(): void {
    if (!this.master || !this.ctx) return;
    // Perceived loudness: squared slider.
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume * this.volume, this.ctx.currentTime, 0.05);
  }

  private save(): void {
    try {
      localStorage.setItem(AUDIO.settingsKey, JSON.stringify({ volume: this.volume, muted: this.muted }));
    } catch {
      // Storage full or blocked: not saved.
    }
  }

  /** Where the ears are: the camera position and its forward and up directions. */
  setListener(pos: Vec3, fwd: Vec3, up: Vec3): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const l = ctx.listener;
    const t = ctx.currentTime;
    if (l.positionX) {
      l.positionX.setTargetAtTime(pos.x, t, 0.02);
      l.positionY.setTargetAtTime(pos.y, t, 0.02);
      l.positionZ.setTargetAtTime(pos.z, t, 0.02);
      l.forwardX.setTargetAtTime(fwd.x, t, 0.02);
      l.forwardY.setTargetAtTime(fwd.y, t, 0.02);
      l.forwardZ.setTargetAtTime(fwd.z, t, 0.02);
      l.upX.setTargetAtTime(up.x, t, 0.02);
      l.upY.setTargetAtTime(up.y, t, 0.02);
      l.upZ.setTargetAtTime(up.z, t, 0.02);
    } else {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
    }
  }

  /**
   * Output node for a sound: through a panner at `pos` when given, to the bus. Returns null when the sound must be
   * dropped (not started yet, too many voices). `life`: seconds the voice is counted for.
   */
  out(bus: Bus, life: number, pos?: Vec3): AudioNode | null {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return null;
    if (bus !== 'ui' && this.voices >= AUDIO.maxVoices) return null;
    this.voices++;
    setTimeout(() => { this.voices--; }, life * 1000 + 50);
    const dest = this.buses.get(bus)!;
    if (!pos) return dest;
    const p = this.panner(pos);
    p.connect(dest);
    return p;
  }

  /** A panner at `pos` (for loops, kept by the caller). */
  panner(pos: Vec3): PannerNode {
    const p = this.ctx!.createPanner();
    p.panningModel = 'equalpower';
    p.distanceModel = 'inverse';
    p.refDistance = AUDIO.refM;
    p.maxDistance = AUDIO.maxM;
    p.rolloffFactor = AUDIO.rolloff;
    setPannerPos(p, pos, this.ctx!.currentTime);
    return p;
  }

  bus(b: Bus): GainNode | null {
    return this.buses.get(b) ?? null;
  }

  noise(dark = false, loop = false): AudioBufferSourceNode {
    const s = this.ctx!.createBufferSource();
    s.buffer = dark ? this.brown : this.white;
    s.loop = loop;
    if (!loop) s.playbackRate.value = 1;
    return s;
  }
}

export function setPannerPos(p: PannerNode, pos: Vec3, at: number): void {
  if (p.positionX) {
    p.positionX.setTargetAtTime(pos.x, at, 0.03);
    p.positionY.setTargetAtTime(pos.y, at, 0.03);
    p.positionZ.setTargetAtTime(pos.z, at, 0.03);
  } else p.setPosition(pos.x, pos.y, pos.z);
}
