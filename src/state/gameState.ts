import { START } from '../data/balance';
import type { MaterialId } from '../data/materials';
import { BIN_DEFS } from '../data/bins';
import { WORLD } from '../data/world';
import type { CategoryId, VehicleKind } from '../data/economy';
import type { ObjectiveKind } from '../data/progression';
import { REPUTATION } from '../data/progression';
import type { UpgradeId } from '../data/shop';

/**
 * Pure, JSON-serializable game state. Never import three.js or Rapier here.
 * The physical world is a projection of this state.
 */

export type MaterialMass = Record<MaterialId, number>;

export interface BinState {
  id: string;
  accepts: MaterialId;
  capacityKg: number;
  /** Mass (kg) per material currently in the bin. Emptied only when sold. */
  contents: MaterialMass;
  /** Placement in the yard: center and rotation in quarter turns (the player can move bins). */
  x: number;
  z: number;
  rot: number;
}

export type RequestStatus =
  /** At the gate, waiting for an answer (patience running). */
  | 'waiting'
  /** Accepted and paid, waiting for its turn to unload. */
  | 'accepted'
  | 'unloading'
  | 'done'
  | 'refused'
  /** Left without an answer. */
  | 'left';

/** A client's request to unload here (GDD § 4.2). */
export interface Request {
  id: string;
  vehicle: VehicleKind;
  category: CategoryId;
  /**
   * 'buy' = the player buys the lot; 'fee' = the client pays an entry fee on acceptance;
   * 'dropoff' = a container left on a pad, paid when the driver takes it back (GDD § 4.3).
   */
  kind: 'buy' | 'fee' | 'dropoff';
  nominalKg: number;
  /** Lot price or entry fee (€, positive). */
  price: number;
  /** Arrival time at the gate (game minutes). */
  arrivalMin: number;
  /** The client leaves at this time if not answered. */
  deadlineMin: number;
  status: RequestStatus;
}

export interface SaleRecord {
  binId: string;
  material: MaterialId;
  totalKg: number;
  correctKg: number;
  purity: number;
  revenue: number;
  /** Game time of the sale. */
  atMin: number;
}

export interface MarketState {
  /** Daily drift multiplier per material (0.85..1.15). */
  drift: MaterialMass;
  /** Yesterday's drift, for the trend arrow. */
  prevDrift: MaterialMass;
  /** Sales pressure: kg sold recently, fading each night. */
  pressure: MaterialMass;
}

/** An item lying in the yard, saved at the end of the day (GDD § 3: unsorted items stay). */
export interface LooseItem {
  def: string;
  p: [number, number, number];
  q: [number, number, number, number];
}

export type Phase = 'work' | 'evening' | 'over';

/** A client's container on a drop-off pad (GDD § 4.3). */
export interface DropOff {
  requestId: string;
  padIndex: number;
  /** Full payment (€) if returned empty in time. */
  fee: number;
  /** incoming: accepted, truck on its way; onPad: to be emptied; pickup: the driver is coming / waiting; done. */
  status: 'incoming' | 'onPad' | 'pickup' | 'done';
  droppedAtMin: number;
  deadlineMin: number;
  /** When the container was found empty (null while it isn't). */
  emptiedAtMin: number | null;
  /** Paid at pickup. */
  paid: number;
}

/** Sorted mass (GDD § 8.3): `recycledKg` reached the right recycling bin, out of `totalKg` put in any container. */
export interface RecyclingTally {
  recycledKg: number;
  totalKg: number;
  /** Items put in the wrong container. */
  errors: number;
}

export const emptyTally = (): RecyclingTally => ({ recycledKg: 0, totalKg: 0, errors: 0 });

/** A daily objective (GDD § 8.2). */
export interface Objective {
  kind: ObjectiveKind;
  target: number;
  /** For `sell`. */
  material?: MaterialId;
  done: boolean;
  /** Cash reward (€). */
  reward: number;
}

export interface Ledger {
  startMoney: number;
  purchases: number;
  fees: number;
  sales: SaleRecord[];
  clients: { served: number; refused: number; left: number; missed: number };
  dropoffs: { returned: number; late: number; paid: number; lost: number };
  recycling: RecyclingTally;
  /** Reputation at the start of the day. */
  startReputation: number;
  /** Objective rewards cashed today (€). */
  bonuses: number;
}

export function emptyLedger(money: number, reputation = REPUTATION.start): Ledger {
  return {
    startMoney: money, purchases: 0, fees: 0, sales: [],
    clients: { served: 0, refused: 0, left: 0, missed: 0 },
    dropoffs: { returned: 0, late: 0, paid: 0, lost: 0 },
    recycling: emptyTally(),
    startReputation: reputation,
    bonuses: 0,
  };
}

/** A placed structure: center and rotation in quarter turns. */
export interface Placement {
  x: number;
  z: number;
  rot: number;
}

export interface GameState {
  version: number;
  day: number;
  money: number;
  landfill: {
    capacityKg: number;
    /** Total buried mass, all days (the landfill fills for good). */
    usedKg: number;
    /** Mass buried today, per material (for the cost and the impact at the evening report). */
    today: MaterialMass;
  };
  bins: BinState[];
  market: MarketState;
  /** Environmental impact, 0..100. */
  impact: number;
  /** Reputation, 0..100 (GDD § 8.1). */
  reputation: number;
  /** Sorted mass since the start (GDD § 8.3). */
  recycling: RecyclingTally;
  /** Today's objectives (GDD § 8.2). */
  objectives: Objective[];
  /** Upgrades bought at the evening shop (GDD § 8.4): level per upgrade, 0 = not bought. */
  upgrades: Record<UpgradeId, number>;
  /** The shelter, once bought. */
  shelter: Placement | null;
  phase: Phase;
  /** Game time, minutes since midnight. */
  clockMin: number;
  requests: Request[];
  dropoffs: DropOff[];
  /** Next client arrival (game minutes). */
  nextArrivalMin: number;
  /** Counter for request ids. */
  requestSeq: number;
  /** Today's money flows and clients, for the evening report. */
  ledger: Ledger;
  looseItems: LooseItem[];
  gameOver: null | 'bankrupt' | 'closed';
  /** PRNG state (see systems/rng.ts). */
  rng: number;
}

export const STATE_VERSION = 8;

export function noUpgrades(): Record<UpgradeId, number> {
  return { tablet: 0, binSize: 0, extraBin: 0, zone: 0, trolley: 0, billboard: 0, shelter: 0, pad: 0 };
}

export function emptyMass(): MaterialMass {
  return { steel: 0, aluminium: 0, copper: 0, waste: 0 };
}

const ones = (): MaterialMass => ({ steel: 1, aluminium: 1, copper: 1, waste: 1 });

/** A fresh game, before the first day is set up (see systems/day.ts beginDay). */
export function createInitialState(seed = Date.now() | 0): GameState {
  return {
    version: STATE_VERSION,
    day: START.day,
    money: START.money,
    landfill: { capacityKg: START.landfillCapacityKg, usedKg: 0, today: emptyMass() },
    bins: BIN_DEFS.map((b, i) => ({
      id: b.id, accepts: b.accepts, capacityKg: b.capacityKg, contents: emptyMass(),
      ...WORLD.bins.defaultLayout[i],
    })),
    market: { drift: ones(), prevDrift: ones(), pressure: emptyMass() },
    impact: START.impact,
    reputation: REPUTATION.start,
    recycling: emptyTally(),
    objectives: [],
    upgrades: noUpgrades(),
    shelter: null,
    phase: 'work',
    clockMin: 0,
    requests: [],
    dropoffs: [],
    nextArrivalMin: 0,
    requestSeq: 0,
    ledger: emptyLedger(START.money),
    looseItems: [],
    gameOver: null,
    rng: seed,
  };
}

export function serializeState(state: GameState): string {
  return JSON.stringify(state);
}

export function deserializeState(json: string): GameState {
  const data = JSON.parse(json) as Partial<GameState>;
  // Older versions: the new fields take their defaults (6: before reputation, 7: before the shop).
  if (data.version === 6) {
    data.version = 7;
    data.ledger = { ...emptyLedger(data.money ?? START.money), ...data.ledger };
  }
  if (data.version === 7) data.version = STATE_VERSION;
  if (data.version !== STATE_VERSION) throw new Error(`Unsupported save version: ${data.version}`);
  // Merge with defaults so that fields added later get a sane value.
  return { ...createInitialState(), ...data } as GameState;
}
