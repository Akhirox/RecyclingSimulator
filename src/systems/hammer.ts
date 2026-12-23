import { HAMMER, HAMMERS, HAMMER_TIERS, type HammerTier } from '../data/hammer';
import type { GameState } from '../state/gameState';

/** Sledgehammer (GDD § 5.6): which one the player holds, how a swing unfolds, what a blow is worth. Pure. */

/** The best hammer owned. */
export function hammerTier(state: GameState): HammerTier {
  return [...HAMMER_TIERS].reverse().find((t) => { const u = HAMMERS[t].upgrade; return !u || (state.upgrades[u] ?? 0) > 0; })!;
}

/** Plain blows of this hammer left before the item bursts. */
export function blowsLeft(toughness: number, damage: number, tier: HammerTier): number {
  return Math.max(1, Math.ceil((toughness * 0.995 - damage) / HAMMERS[tier].power));
}

export type SwingPhase = 'idle' | 'windup' | 'charge' | 'strike' | 'stop' | 'recover';

/** What a blow is worth when it lands. */
export interface Blow {
  heavy: boolean;
  /** 0..1 */
  charge: number;
  perfect: boolean;
  /** Damage (in blows). */
  power: number;
}

/**
 * One swing after the other, driven by the two buttons. `update` says when the hammer starts down ('swing') and when
 * it lands ('impact'); the caller then says how long it stays stuck on what it hit (`land`).
 */
export class Swing {
  phase: SwingPhase = 'idle';
  /** Time in the phase, and its length (s; the charge has none). */
  t = 0;
  dur = 0;
  heavy = false;
  /** The heavy blow being raised is let go: it comes down once high enough. */
  private released = false;
  private chargeT = 0;
  tier: HammerTier = 'basic';

  /** Progress of the phase, 0..1. */
  get k(): number {
    return this.dur > 0 ? Math.min(1, this.t / this.dur) : 1;
  }

  get busy(): boolean {
    return this.phase !== 'idle';
  }

  /** Charge of the heavy blow 0..1, or null when it is not being raised. */
  get charge(): number | null {
    return this.phase === 'charge' ? Math.min(1, this.chargeT / HAMMER.chargeS) : null;
  }

  /** Letting go now would be perfect. */
  get perfect(): boolean {
    return this.heavy && this.chargeT >= HAMMER.chargeS && this.chargeT <= HAMMER.chargeS + HAMMER.perfectS;
  }

  get blow(): Blow {
    const charge = this.heavy ? Math.min(1, this.chargeT / HAMMER.chargeS) : 0, perfect = this.perfect;
    const k = this.heavy ? 1 + (HAMMER.heavyPower - 1) * charge : 1;
    return { heavy: this.heavy, charge, perfect, power: HAMMERS[this.tier].power * k * (perfect ? HAMMER.perfectPower : 1) };
  }

  reset(): void {
    this.go('idle', 0);
    this.heavy = false;
    this.chargeT = 0;
  }

  /** The hammer hit something: it stays there for a moment. */
  land(stopS: number): void {
    if (this.phase === 'recover' && this.t === 0) this.go('stop', stopS);
  }

  /** `left` / `right`: buttons held. */
  update(dt: number, left: boolean, right: boolean): 'swing' | 'impact' | null {
    const slow = HAMMERS[this.tier].slow;
    this.t += dt;
    switch (this.phase) {
      case 'idle':
        this.start(left, right, slow);
        return null;
      case 'windup':
        if (this.k < 1) return null;
        this.go('strike', HAMMER.strikeS);
        return 'swing';
      case 'charge':
        if (!right) this.released = true;
        if (!this.released) this.chargeT += dt;
        if (!this.released || this.t < HAMMER.raiseS * slow) return null;
        this.go('strike', HAMMER.heavyStrikeS);
        return 'swing';
      case 'strike':
        if (this.k < 1) return null;
        this.go('recover', (this.heavy ? HAMMER.heavyRecoverS : HAMMER.recoverS) * slow);
        return 'impact';
      case 'stop':
        if (this.k >= 1) this.go('recover', (this.heavy ? HAMMER.heavyRecoverS : HAMMER.recoverS) * slow);
        return null;
      case 'recover':
        if (this.k >= HAMMER.chainAt && (left || right)) this.start(left, right, slow);
        else if (this.k >= 1) this.go('idle', 0);
        return null;
    }
  }

  private start(left: boolean, right: boolean, slow: number): void {
    if (!left && !right) return;
    this.heavy = right;
    this.released = false;
    this.chargeT = 0;
    if (right) this.go('charge', HAMMER.raiseS * slow);
    else this.go('windup', HAMMER.windupS * slow);
  }

  private go(phase: SwingPhase, dur: number): void {
    this.phase = phase;
    this.t = 0;
    this.dur = dur;
  }
}

/** Speed (m/s) a blow gives to an ordinary item: an impulse, so light things fly and heavy ones barely budge. */
export function knockSpeed(massKg: number, blow: Blow): number {
  const k = 1 + 0.6 * blow.charge;
  return Math.min(HAMMER.knockMax, (HAMMER.knockNs * k) / massKg);
}
