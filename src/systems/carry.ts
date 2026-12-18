import { CARRY } from '../data/carry';

/** Pure carry rules (no three.js / Rapier). */

export function canCarry(massKg: number): boolean {
  return massKg <= CARRY.maxCarryMassKg;
}

/** Player speed multiplier while carrying an item of this mass. */
export function carrySpeedFactor(massKg: number, minFactor = CARRY.minSpeedFactor): number {
  const t = Math.min(Math.max(massKg / CARRY.maxCarryMassKg, 0), 1);
  return 1 - t * (1 - minFactor);
}

/**
 * Launch speed (m/s) of a thrown item: fixed impulse, capped; heavy items fly less far.
 * `charge` ∈ [0,1] is the charge of the power gauge; a quick tap still gives `throwMinPower`.
 */
export function throwSpeed(massKg: number, charge = 1): number {
  const c = Math.min(Math.max(charge, 0), 1);
  const power = CARRY.throwMinPower + (1 - CARRY.throwMinPower) * c;
  return Math.min(CARRY.throwImpulse / massKg, CARRY.maxThrowSpeed) * power;
}

/** Charge of the throw gauge after holding the button for `heldS` seconds. */
export function throwCharge(heldS: number): number {
  return Math.min(Math.max(heldS / CARRY.throwChargeTimeS, 0), 1);
}

/** Max linear acceleration (m/s²) the player can give to a carried item. */
export function maxCarryAccel(massKg: number): number {
  return CARRY.maxForceN / massKg;
}

/** Max angular acceleration (rad/s²) on a carried item. */
export function maxCarryAngularAccel(massKg: number): number {
  return CARRY.maxAngularAccelPerKg / massKg;
}
