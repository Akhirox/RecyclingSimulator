import { START } from '../data/balance';
import type { MaterialId } from '../data/materials';
import { BIN_DEFS } from '../data/bins';
import { WORLD } from '../data/world';
import type { CategoryId, VehicleKind } from '../data/economy';
import type { UpgradeId } from '../data/shop';
import type { MachineKind } from '../data/machines';
import type { RobotFilter } from '../data/robots';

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
  /** On today's schedule (or ordered), not here yet. */
  | 'scheduled'
  /** On the road at the gate, waiting for its turn to come in. */
  | 'queued'
  | 'unloading'
  | 'done';

/** A vehicle coming today (GDD § 4.2): a client (scheduled each morning) or an ordered delivery. */
export interface Request {
  id: string;
  vehicle: VehicleKind;
  category: CategoryId;
  /**
   * 'fee' = a client who pays an entry fee when they arrive; 'dropoff' = a container left on a pad, paid when the
   * driver takes it back (GDD § 4.3); 'order' = a lot the player ordered and paid on the computer.
   */
  kind: 'fee' | 'dropoff' | 'order';
  nominalKg: number;
  /** Entry fee, drop-off fee or order price (€, positive). */
  price: number;
  /** Arrival time on the road (game minutes). */
  arrivalMin: number;
  status: RequestStatus;
}

/** A delivery the player can order on the computer today (GDD § 4.2). */
export interface OrderOffer {
  id: string;
  vehicle: VehicleKind;
  category: CategoryId;
  nominalKg: number;
  /** Price paid when ordering (€). */
  price: number;
  /** Delivery delay after the order (game minutes). */
  delayMin: number;
  ordered: boolean;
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

export interface Ledger {
  startMoney: number;
  /** Ordered deliveries (€). */
  purchases: number;
  fees: number;
  sales: SaleRecord[];
  clients: { served: number; total: number };
  dropoffs: { returned: number; late: number; paid: number; lost: number };
  recycling: RecyclingTally;
  /** When everything was dealt with (every vehicle came and the site was clear), or null. */
  clearedAtMin: number | null;
}

export function emptyLedger(money: number): Ledger {
  return {
    startMoney: money, purchases: 0, fees: 0, sales: [],
    clients: { served: 0, total: 0 },
    dropoffs: { returned: 0, late: 0, paid: 0, lost: 0 },
    recycling: emptyTally(),
    clearedAtMin: null,
  };
}

/** A placed structure: center and rotation in quarter turns. */
export interface Placement {
  x: number;
  z: number;
  rot: number;
}

/** A piece of the sorting line (GDD § 8.5), placed in the yard like a bin. */
export interface MachineState {
  id: string;
  kind: MachineKind;
  /** Middle of its belt, rotation in quarter turns, mirrored (corner turning left, chute on the left). */
  x: number;
  z: number;
  rot: number;
  mirror: boolean;
  /** Optical sorter: the material it ejects. */
  target?: MaterialId;
  /** Robot's dock: what its robot picks up. */
  filter?: RobotFilter;
  /** Receiving floor: overflow gates open (a full funnel sends items out sideways instead of stopping the floor). */
  overflow?: boolean;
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
  /** Days cleared in a row (GDD § 3.2). */
  streak: number;
  /** Sorted mass since the start (GDD § 8.3). */
  recycling: RecyclingTally;
  /** Upgrades and expansions bought at the shop (GDD § 8.4): level per upgrade, 0 = not bought. */
  upgrades: Record<UpgradeId, number>;
  /** The shelter, once bought. */
  shelter: Placement | null;
  /** Sorting line pieces bought and placed (GDD § 8.5). */
  machines: MachineState[];
  /** Bought pieces not placed (or put away): how many of each kind. */
  inventory: Partial<Record<MachineKind, number>>;
  /** Counter for machine ids. */
  machineSeq: number;
  phase: Phase;
  /** Game time, minutes since midnight. */
  clockMin: number;
  /** Today's vehicles: the scheduled clients and the ordered deliveries. */
  requests: Request[];
  /** Deliveries on offer on the computer today. */
  orders: OrderOffer[];
  dropoffs: DropOff[];
  /** Counter for request ids. */
  requestSeq: number;
  /** Today's money flows and clients, for the evening report. */
  ledger: Ledger;
  looseItems: LooseItem[];
  gameOver: null | 'bankrupt' | 'closed';
  /** PRNG state (see systems/rng.ts). */
  rng: number;
}

export const STATE_VERSION = 9;

export function noUpgrades(): Record<UpgradeId, number> {
  return {
    ads: 0, pros: 0, dropoffs: 0, demolition: 0, cables: 0,
    tablet: 0, binSize: 0, extraBin: 0, zone: 0, trolley: 0, shelter: 0, pad: 0,
  };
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
    streak: 0,
    recycling: emptyTally(),
    upgrades: noUpgrades(),
    shelter: null,
    machines: [],
    inventory: {},
    machineSeq: 0,
    phase: 'work',
    clockMin: 0,
    requests: [],
    orders: [],
    dropoffs: [],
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
  // Version 9 changed the day loop (no more accepting clients): older saves can't be carried over.
  if (data.version !== STATE_VERSION) throw new Error(`Unsupported save version: ${data.version}`);
  // Merge with defaults so that fields added later get a sane value.
  return { ...createInitialState(), ...data } as GameState;
}
