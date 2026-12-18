import { describe, it, expect } from 'vitest';
import { createInitialState, type GameState } from '../src/state/gameState';
import { beginDay } from '../src/systems/day';
import { makeRequest, acceptRequest, canAccept, nextToUnload, startUnloading } from '../src/systems/requests';
import {
  freePad, dropoffFor, containerDropped, checkPickup, payoutFactor, driverLeaves, completePickup, dropoffDelayMin } from '../src/systems/dropoffs';
import { DROPOFF, ARRIVALS, DAY } from '../src/data/economy';

const setup = () => {
  const s = createInitialState(3);
  beginDay(s);
  s.clockMin = 9 * 60;
  return s;
};
let seq = 0;
const dropReq = (s: GameState) => {
  const r = makeRequest(s, 'hookTruck', 'toutVenant', `r${++seq}`, s.clockMin);
  s.requests.push(r);
  return r;
};

describe('dropped containers (GDD § 4.3)', () => {
  it('hook-lift trucks make drop-off requests with a higher fee, paid at pickup', () => {
    const s = setup();
    const r = dropReq(s);
    expect(r.kind).toBe('dropoff');
    expect(r.price / r.nominalKg).toBeGreaterThan(0.2);
    const m = s.money;
    expect(acceptRequest(s, r.id)).toBe(true);
    expect(s.money).toBe(m); // nothing paid yet
    expect(dropoffFor(s, r.id)?.padIndex).toBe(0);
  });

  it('pads are limited: no free pad, no acceptance', () => {
    const s = setup();
    acceptRequest(s, dropReq(s).id);
    acceptRequest(s, dropReq(s).id);
    expect(freePad(s)).toBe(-1);
    const third = dropReq(s);
    expect(canAccept(s, third)).toBe(false);
    expect(acceptRequest(s, third.id)).toBe(false);
  });

  it('drop-offs are let in even when the unloading zone is saturated', () => {
    const s = setup();
    const r = dropReq(s);
    acceptRequest(s, r.id);
    expect(nextToUnload(s, ARRIVALS.zoneSaturationKg + 500, false)?.id).toBe(r.id);
  });

  it('emptied in time: full payment', () => {
    const s = setup();
    const r = dropReq(s);
    acceptRequest(s, r.id);
    startUnloading(s, r.id);
    const d = containerDropped(s, r.id)!;
    expect(d.deadlineMin).toBe(s.clockMin + dropoffDelayMin(s, r.nominalKg));
    s.clockMin += 30;
    expect(checkPickup(s, d, false)).toBe(false);
    expect(checkPickup(s, d, true)).toBe(true);
    s.clockMin += 200; // the driver's trip does not count against the player
    expect(driverLeaves(s, d, true)).toBe(true);
    const m = s.money;
    expect(completePickup(s, d, true)).toBe(r.price);
    expect(s.money).toBe(m + r.price);
    expect(s.ledger.dropoffs).toMatchObject({ returned: 1, late: 0, lost: 0 });
  });

  it('late: the payment falls linearly to 0 when the lateness equals the delay', () => {
    const s = setup();
    const r = dropReq(s);
    acceptRequest(s, r.id);
    const d = containerDropped(s, r.id)!;
    const delay = d.deadlineMin - d.droppedAtMin;
    expect(payoutFactor(d, d.deadlineMin)).toBe(1);
    expect(payoutFactor(d, d.deadlineMin + delay / 2)).toBeCloseTo(0.5);
    expect(payoutFactor(d, d.deadlineMin + delay)).toBe(0);
    // Deadline: the driver comes and waits.
    s.clockMin = d.deadlineMin;
    expect(checkPickup(s, d, false)).toBe(true);
    s.clockMin = d.deadlineMin + 30;
    expect(driverLeaves(s, d, false)).toBe(false);
    checkPickup(s, d, true); // the player finishes while he waits
    expect(driverLeaves(s, d, true)).toBe(true);
    const pay = completePickup(s, d, true);
    expect(pay).toBeCloseTo(r.price * (1 - 30 / delay));
    expect(s.ledger.dropoffs.late).toBe(1);
  });

  it('far too slow: the driver takes it back full, nothing paid', () => {
    const s = setup();
    const r = dropReq(s);
    acceptRequest(s, r.id);
    const d = containerDropped(s, r.id)!;
    const delay = d.deadlineMin - d.droppedAtMin;
    s.clockMin = d.deadlineMin;
    checkPickup(s, d, false);
    s.clockMin = d.deadlineMin + delay;
    expect(driverLeaves(s, d, false)).toBe(true);
    expect(completePickup(s, d, false)).toBe(0);
    expect(s.ledger.dropoffs.lost).toBe(1);
    expect(freePad(s)).toBe(0);
  });

  it('the deadline never goes past closing time', () => {
    const s = setup();
    s.clockMin = DAY.endMin - 40;
    const r = dropReq(s);
    acceptRequest(s, r.id);
    const d = containerDropped(s, r.id)!;
    expect(d.deadlineMin).toBe(DAY.endMin - DROPOFF.closingMarginMin);
  });
});
