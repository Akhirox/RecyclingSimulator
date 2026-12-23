import type { VehicleKind } from './economy';

/** What a client says when the weighbridge shows more than they declared (GDD § 4.6). */
export type ExcuseId = 'rain' | 'people' | 'tools' | 'scale';

/** Weighbridge checks: some clients declare less than they bring. */
export const WEIGHING = {
  /** From this day on; the first one is certain that day. */
  fromDay: 2,
  /** Chance for each client who pays at the entrance, and most checks in a day. */
  chance: 0.2,
  maxPerDay: 2,
  /** Share of the odd weights that come from a cheat. */
  cheatShare: 0.55,
  /** A cheat really brings this much more than declared (share of it, and at least this many kg). */
  cheatExtra: [0.35, 0.85] as [number, number],
  cheatMinKg: 40,
  /** What an honest reason weighs (kg). */
  honestKg: { rain: [15, 50], people: [70, 160], tools: [60, 130] } as Record<Exclude<ExcuseId, 'scale'>, [number, number]>,
  /** What a person can check: people weigh at most this (kg); tools need a work vehicle and weigh at most this. */
  peopleMaxKg: 180,
  toolsMaxKg: 150,
  workVehicles: ['van', 'dumpTruck', 'flatbed', 'pickup'] as VehicleKind[],
  /** Too small to hide anything. */
  exempt: ['cargoTrike'] as VehicleKind[],
  roundKg: 5,
  /** Supplement: hidden kg × the entry fee per kg × this, at least `minEur`. */
  billFactor: 1.3,
  minEur: 10,
  /** The driver waits this long for an answer (s, real), then drives on. */
  waitS: 35,
  /** The player answers from this close to the bridge (m). */
  reachM: 9,
  /** Checking gantry (bought): it answers by itself after this long (s). */
  gantryS: 2.5,
  /** Reputation: billed rightly, let an honest client pass, billed an honest client. */
  rep: { billCheat: 1, trustHonest: 3, billHonest: -6 },
  /** Tip of an honest client you believed (€), and XP for a right answer. */
  tipEur: 10,
  xp: 15,
};

/** Reputation of the centre, 0..100 (GDD § 4.7). */
export const REPUTATION = {
  start: 50,
  /** Entry fees vary by up to this share, from the worst to the best reputation. */
  feeSpread: 0.1,
  /** From / under these: one more / one less client a day. */
  moreFrom: 75,
  lessUnder: 20,
  /** Each evening: site cleared, grade S, each client never served (down to `turnedAwayMin`), lots of waste left. */
  cleared: 2,
  gradeS: 1,
  turnedAway: -3,
  turnedAwayMin: -9,
  leftover: -2,
  leftoverKg: 300,
  /** Each night it drifts this much back towards the start. */
  drift: 0.5,
};
