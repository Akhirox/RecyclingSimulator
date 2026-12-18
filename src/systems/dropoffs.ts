import { DAY, DROPOFF } from '../data/economy';
import { padCount } from './shop';
import type { DropOff, GameState, Request } from '../state/gameState';
import { REPUTATION } from '../data/progression';
import { addReputation, lateDropoffPenalty, tierOf } from './reputation';

/**
 * Dropped containers (GDD § 4.3): a hook-lift truck leaves a full container on a pad; the player empties it
 * by hand; the driver comes back when it's empty (or at the deadline) and pays, less a progressive late penalty.
 */

/** First pad not taken by a container (on it or on its way), or −1. */
export function freePad(state: GameState): number {
  for (let i = 0; i < padCount(state); i++) {
    if (!state.dropoffs.some((d) => d.padIndex === i && d.status !== 'done')) return i;
  }
  return -1;
}

export function dropoffFor(state: GameState, requestId: string): DropOff | undefined {
  return state.dropoffs.find((d) => d.requestId === requestId);
}

/** Accepting a drop-off books a pad. Nothing is paid now. */
export function bookDropoff(state: GameState, req: Request): boolean {
  const pad = freePad(state);
  if (pad < 0) return false;
  state.dropoffs.push({
    requestId: req.id, padIndex: pad, fee: req.price, status: 'incoming',
    droppedAtMin: 0, deadlineMin: 0, emptiedAtMin: null, paid: 0,
  });
  return true;
}

/** Time given to empty a container of `kg` (game minutes), at the current reputation. */
export function dropoffDelayMin(state: GameState, kg: number): number {
  return Math.round((DROPOFF.delayBaseMin + DROPOFF.delayPerKgMin * kg) * tierOf(state.reputation).dropoffDelayFactor);
}

/** The container is on its pad: the clock starts. */
export function containerDropped(state: GameState, requestId: string): DropOff | null {
  const d = dropoffFor(state, requestId);
  if (!d || d.status !== 'incoming') return null;
  d.status = 'onPad';
  d.droppedAtMin = state.clockMin;
  const kg = state.requests.find((r) => r.id === requestId)?.nominalKg ?? 0;
  d.deadlineMin = Math.min(state.clockMin + dropoffDelayMin(state, kg), DAY.endMin - DROPOFF.closingMarginMin);
  return d;
}

/**
 * Called every tick with whether the container is empty. Returns true when the driver should be sent
 * (container emptied, or deadline reached).
 */
export function checkPickup(state: GameState, d: DropOff, empty: boolean): boolean {
  if (empty && d.emptiedAtMin === null && (d.status === 'onPad' || d.status === 'pickup')) d.emptiedAtMin = state.clockMin;
  if (d.status !== 'onPad') return false;
  if (empty || state.clockMin >= d.deadlineMin) {
    d.status = 'pickup';
    return true;
  }
  return false;
}

/** Share of the fee paid: 1 on time, falls linearly to 0 when the lateness equals the delay. */
export function payoutFactor(d: DropOff, atMin: number): number {
  const window = (d.deadlineMin - d.droppedAtMin) * DROPOFF.penaltyWindowFactor;
  const late = Math.max(0, atMin - d.deadlineMin);
  if (window <= 0) return late > 0 ? 0 : 1;
  return Math.max(0, Math.min(1, 1 - late / window));
}

/** Whether the waiting driver takes the container now: it's empty, or he has waited until the payment is 0. */
export function driverLeaves(state: GameState, d: DropOff, empty: boolean): boolean {
  return d.status === 'pickup' && (empty || payoutFactor(d, state.clockMin) <= 0);
}

/**
 * The driver takes the container back and pays: by the time it was emptied, or 0 € if it still holds waste.
 * Returns the amount paid.
 */
export function completePickup(state: GameState, d: DropOff, empty: boolean): number {
  if (d.status === 'done') return 0;
  const doneAt = empty ? (d.emptiedAtMin ?? state.clockMin) : null;
  const factor = d.status === 'incoming' || doneAt === null ? 0 : payoutFactor(d, doneAt);
  const pay = d.fee * factor;
  d.paid = pay;
  d.status = 'done';
  state.money += pay;
  const L = state.ledger.dropoffs;
  L.paid += pay;
  if (pay <= 0) L.lost++;
  else {
    L.returned++;
    if (factor < 1) L.late++;
  }
  // Reputation (GDD § 4.3): up when on time, down in proportion to the lateness, the most when taken back full.
  addReputation(state, pay <= 0 ? -REPUTATION.dropoffLateMax : factor >= 1 ? REPUTATION.dropoffOnTime : lateDropoffPenalty(factor));
  return pay;
}
