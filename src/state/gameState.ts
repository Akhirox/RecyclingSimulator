import type { DecorKind, LandmarkId, ThemeGroup } from '../data/decor';
import { START } from '../data/balance';
import { MATERIAL_IDS, type MaterialId } from '../data/materials';
import { BIN_DEFS } from '../data/bins';
import { WORLD } from '../data/world';
import type { CategoryId, VehicleKind } from '../data/economy';
import type { ThemeId } from '../data/themes';
import type { ItemId } from '../data/items';
import { SHOP, type UpgradeId } from '../data/shop';
import type { MachineKind, SplitMode } from '../data/machines';
import type { RobotFocus, RobotJob } from '../data/robots';
import type { WeatherId } from '../data/look';
import type { DayEventId } from '../data/dayEvents';
import type { FindId } from '../data/finds';
import { CONTRACTS, type ContractKind } from '../data/contracts';
import { TUTORIAL, type SkillId, type StatId } from '../data/progress';
import { convertOldXp } from '../systems/progress';
import { FACTORY_ITEMS, type FactoryItem, type Metal, type PlantId, type Product, type Stage } from '../data/factory';
import { REPUTATION, type ExcuseId } from '../data/weighing';
import type { RobotUpgradeId, TeamMode, TeamPriority } from '../data/team';
import { adoptOldRobots } from '../systems/crewMigration';
import { openIntake } from '../systems/metalFlow';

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
  /** On the road, waiting for its turn to come in. */
  | 'queued'
  /** On the weighbridge (or rolling onto it), waiting to be let in (GDD § 4.6). */
  | 'gate'
  | 'unloading'
  | 'done';

/** A vehicle coming today (GDD § 4.2): a client (scheduled each morning) or an ordered delivery. */
export interface Request {
  id: string;
  vehicle: VehicleKind;
  category: CategoryId;
  /** Where the load comes from (data/themes.ts), if it tells a story. */
  theme?: ThemeId;
  /** Open vehicle: the part of its load already drawn, the things seen on it first. */
  onShow?: ItemId[];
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
  /** Unloading dock it was sent to (0 = the first one). */
  dock?: number;
  weighing?: Weighing;
  gate?: Gate;
}

/** A client's stop on the weighbridge (GDD § 4.6). */
export interface Gate {
  /** 'accepted': let in, on their way as soon as a dock and the road are free; 'refused': turned away. */
  stage: 'waiting' | 'accepted' | 'refused';
  /** Patience (s): what they had, what is left, and the time spent there. */
  totalS: number;
  leftS: number;
  onS: number;
  /** The player talked to them, and asked about the weight. */
  greeted: boolean;
  asked: boolean;
  /** Supplement paid (€), given back if they are turned away after all. */
  paid: number;
  /** Turned away for no good reason. */
  unfair?: boolean;
}

/** An odd weight on the weighbridge (GDD § 4.6). */
export interface Weighing {
  /** Shown on the bridge on top of what was declared (kg). */
  excessKg: number;
  excuse: ExcuseId;
  /** People seen in the cab: 1 or 2. */
  aboard: number;
  /** The difference is waste the client hides. */
  cheat: boolean;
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
  /** Today's factor on each price (day's event, dealer module). Missing: 1. */
  boost?: Partial<MaterialMass>;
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
  /** XP earned today, best combo, rare finds, cash bonuses (combos, contracts, challenges). */
  xp: number;
  combo: number;
  finds: number;
  bonuses: number;
  /** Items the player sorted by hand today. */
  handSorted: number;
  /** Refinery: goods sold (€), electricity used (€), mass shipped (kg). */
  factory: { sales: number; energy: number; kg: number };
  /** When everything was dealt with (every vehicle came and the site was clear), or null. */
  clearedAtMin: number | null;
}

export function emptyLedger(money: number): Ledger {
  return {
    startMoney: money, purchases: 0, fees: 0, sales: [],
    clients: { served: 0, total: 0 },
    dropoffs: { returned: 0, late: 0, paid: 0, lost: 0 },
    recycling: emptyTally(),
    xp: 0, combo: 0, finds: 0, bonuses: 0, handSorted: 0,
    factory: { sales: 0, energy: 0, kg: 0 },
    clearedAtMin: null,
  };
}

/** The player's robot (GDD § 9.1): experience, modules, lifetime counters, challenges done. */
export interface PlayerProgress {
  xp: number;
  skills: Partial<Record<SkillId, number>>;
  stats: Record<StatId, number>;
  milestones: string[];
  /** One-time tips already shown (data/tips.ts). */
  tips: string[];
  /** Version of the level curve `xp` counts on. */
  curve: number;
  /** Guided first steps: index of the current one (the number of steps once done). */
  tutorial: number;
}

export function newProgress(): PlayerProgress {
  return {
    xp: 0, skills: {}, milestones: [], tips: [], curve: 2, tutorial: 0,
    stats: {
      sorted: 0, sortedKg: 0, wasteSorted: 0, bestCombo: 0, bestThrow: 0, soldEur: 0, cleanDays: 0, bestStreak: 0,
      clients: 0, finds: 0, contracts: 0, perfectDays: 0, broken: 0, refinedKg: 0, pours: 0, orders: 0,
    },
  };
}

/** A contract over several days (GDD § 4.4). */
export interface Contract {
  id: string;
  kind: ContractKind;
  /** Which customer (index of its name). */
  client: number;
  material?: MaterialId;
  minPurity?: number;
  target: number;
  done: number;
  /** Days given; last day included (set when accepted). */
  days: number;
  deadlineDay: number | null;
  rewardEur: number;
  rewardXp: number;
}

export interface ContractBook {
  offers: Contract[];
  active: Contract[];
  seq: number;
}

/** What is special about a day (GDD § 3.6). */
export interface DayMood {
  event: DayEventId | null;
  weather: WeatherId;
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
  /** Receiving floor: overflow gates open (a full funnel sends items out sideways instead of stopping the floor). */
  overflow?: boolean;
  /** Line piece: speed tier, 1 (or missing) to LINE_TIERS.length; stopped by the player. */
  tier?: number;
  stopped?: boolean;
  /** Splitter: where it sends items. */
  split?: SplitMode;
  /** Crusher: what is inside. */
  hopper?: HopperState;
}

/** What a crusher holds (GDD § 8.5): items waiting (the first one is being crushed) and pieces about to come out. */
export interface HopperState {
  queue: ItemId[];
  /** Time left on the first one (s). */
  left: number;
  out: ItemId[];
}

/** A robot of the crew (GDD § 8.7, 8.8): bought, at work, nothing to place. */
export interface RobotProfile {
  id: string;
  /** R-01, R-02...: given once. */
  num: number;
  name: string;
  /** Items and mass sorted since it was bought: the items are its experience. */
  items: number;
  kg: number;
  today: { day: number; items: number; kg: number };
  /** Upgrade tiers fitted, and what they cost (€). */
  ups: Partial<Record<RobotUpgradeId, number>>;
  spent: number;
  job: RobotJob;
  focus: RobotFocus;
}

/** The robots' crew as a whole. */
export interface TeamState {
  mode: TeamMode;
  /** Material picked up first. */
  priority: TeamPriority;
  /** Bay i of the garage is robot i's. */
  robots: RobotProfile[];
  /** Counter for robot numbers. */
  seq: number;
}

const newTeam = (): TeamState => ({ mode: 'balanced', priority: 'none', robots: [], seq: 0 });

/** A decoration standing in the yard (GDD § 8.9): `rot` in eighths of a turn, `on`: its switch, if it has one. */
export interface DecorPlaced { id: string; kind: DecorKind; x: number; z: number; rot: number; on: boolean }

/** Everything the player bought to embellish the centre. */
export interface DecorState {
  placed: DecorPlaced[];
  stock: Partial<Record<DecorKind, number>>;
  seq: number;
  /** Themes bought ("group:option"), and the one in use in each group. */
  themes: string[];
  theme: Partial<Record<ThemeGroup, string>>;
  landmarks: LandmarkId[];
  /** Own sign over the gate: bought, and the name on it ('' = the original). */
  ownSign: boolean;
  /** Best score on the arcade machine. */
  best: number;
  name: string;
}
const newDecor = (): DecorState => ({ placed: [], stock: {}, seq: 0, themes: [], theme: {}, landmarks: [], best: 0, ownSign: false, name: '' });

/** What a workshop of the refinery is doing (GDD § 14). */
export interface PlantState {
  on: boolean;
  /** Metals it takes. */
  takes: Record<Metal, boolean>;
  /** Time left before it is built (s); 0 once it stands. */
  buildLeft: number;
  /** Batch in the machine, its total time and what is left (s). */
  batch: { metal: Metal; kg: number; totalS: number; left: number } | null;
}

/** Goods sold, waiting for a truck: paid when it leaves. */
export interface FactoryLoad { stage: Product; metal: Metal; kg: number; eur: number; order?: { client: number; xp: number } }

export interface FactoryOrder { id: string; client: number; stage: Product; metal: Metal; kg: number; eur: number; xp: number; deadlineDay: number }

/** The refinery (GDD § 14). */
export interface FactoryState {
  /** 2: the drone is bought, metal comes by conveyor or cart. */
  rev: number;
  owned: Record<FactoryItem, number>;
  /** Metal in store, per stage (kg). */
  stock: Record<Stage, Record<Metal, number>>;
  plants: Record<PlantId, PlantState>;
  /** Metals meant for the refinery: bin outlets and drone take them, the collection truck does not. */
  feed: Record<Metal, boolean>;
  /** The drone goes for a metal once its bin is filled to this share. */
  droneAt: Record<Metal, number>;
  /** The hand cart, where it stands and what it holds (kg). */
  cart: { x: number; z: number; yaw: number; load: Record<Metal, number> } | null;
  drone: { binId: string; metal: Metal; kg: number; left: number; picked: boolean } | null;
  loads: FactoryLoad[];
  truck: { phase: 'come' | 'load' | 'leave'; left: number } | null;
  autoShip: boolean;
  orders: FactoryOrder[];
  /** Sales pressure of each product (kg), fading each night. */
  pressure: Record<Product, Record<Metal, number>>;
  seq: number;
}

const perMetal = (v: number): Record<Metal, number> => ({ copper: v, aluminium: v, steel: v });
const newPlant = (): PlantState => ({ on: true, takes: { copper: true, aluminium: true, steel: true }, buildLeft: 0, batch: null });
export const newFactory = (): FactoryState => ({
  rev: 2,
  owned: Object.fromEntries(FACTORY_ITEMS.map((i) => [i.id, 0])) as Record<FactoryItem, number>,
  stock: { raw: perMetal(0), powder: perMetal(0), cast: perMetal(0), ingot: perMetal(0), coil: perMetal(0) },
  plants: { mill: newPlant(), foundry: newPlant(), press: newPlant(), coiler: newPlant() },
  feed: { copper: true, aluminium: true, steel: true },
  droneAt: perMetal(0.25), cart: null,
  drone: null, loads: [], truck: null, autoShip: false, orders: [],
  pressure: { powder: perMetal(0), cast: perMetal(0), ingot: perMetal(0), coil: perMetal(0) },
  seq: 0,
});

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
  /** Sorting line pieces bought and placed (GDD § 8.5). */
  machines: MachineState[];
  /** Bought pieces not placed (or put away): how many of each kind. */
  inventory: Partial<Record<MachineKind, number>>;
  /** Speed tiers (over 1) of the line pieces in the inventory. */
  stockTiers: Partial<Record<MachineKind, number[]>>;
  /** Counter for machine ids. */
  machineSeq: number;
  team: TeamState;
  decor: DecorState;
  factory: FactoryState;
  /** Collection contract suspended by the player. */
  collectionPaused: boolean;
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
  player: PlayerProgress;
  /** What clients think of the centre, 0..100 (GDD § 4.7). */
  reputation: number;
  /** Test game (dev mode): endless money, own save. */
  sandbox: boolean;
  /** Rare finds collected, how many of each; loads since the last one (GDD § 5.5). */
  finds: { owned: Partial<Record<FindId, number>>; loadsSince: number; loads: number };
  contracts: ContractBook;
  /** Metals sold since the start, to size the contracts (kg). */
  soldKg: MaterialMass;
  today: DayMood;
  /** Drawn at closing time, announced for the next day. */
  tomorrow: DayMood;
  gameOver: null | 'bankrupt' | 'closed';
  /** PRNG state (see systems/rng.ts). */
  rng: number;
}

export const STATE_VERSION = 9;

export function noUpgrades(): Record<UpgradeId, number> {
  return {
    ads: 0, pros: 0, dropoffs: 0, demolition: 0, cables: 0,
    tablet: 0, binSize: 0, extraBin: 0, zone: 0, trolley: 0, pad: 0, intercom: 0, agent: 0,
    dock2: 0, collect: 0, heavySledge: 0, hydroSledge: 0,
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
    machines: [],
    inventory: {},
    stockTiers: {},
    machineSeq: 0,
    team: newTeam(),
    decor: newDecor(),
    factory: newFactory(),
    collectionPaused: false,
    phase: 'work',
    clockMin: 0,
    requests: [],
    orders: [],
    dropoffs: [],
    requestSeq: 0,
    ledger: emptyLedger(START.money),
    looseItems: [],
    player: newProgress(),
    reputation: REPUTATION.start,
    sandbox: false,
    finds: { owned: {}, loadsSince: 0, loads: 0 },
    contracts: { offers: [], active: [], seq: 0 },
    soldKg: emptyMass(),
    today: { event: null, weather: 'clear' },
    tomorrow: { event: null, weather: 'clear' },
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
  const base = createInitialState();
  const state = {
    ...base, ...data,
    upgrades: { ...base.upgrades, ...data.upgrades },
    team: { ...base.team, ...data.team },
    decor: { ...base.decor, ...data.decor },
    factory: { ...base.factory, ...data.factory, owned: { ...base.factory.owned, ...data.factory?.owned } },
    player: { ...base.player, ...data.player, stats: { ...base.player.stats, ...data.player?.stats } },
  } as GameState;
  state.ledger.factory ??= { sales: 0, energy: 0, kg: 0 };
  // The checking gantry became the reception robot, which comes after the interphone.
  const ups = state.upgrades as Record<string, number>;
  if (ups.gantry > 0) state.upgrades.intercom = state.upgrades.agent = 1;
  delete ups.gantry;
  // A save from before the guided first steps: that player already knows how to play.
  if (!data.player) state.player.tutorial = TUTORIAL.steps.length;
  // The level curve got steeper: the player keeps the level they reached.
  if (data.player && data.player.curve !== 2) {
    state.player.xp = convertOldXp(data.player.xp);
    state.player.curve = 2;
  }
  // No sales history in that save: a starter's figures, so that the first contracts are not trivial.
  if (!data.soldKg) for (const m of MATERIAL_IDS) state.soldKg[m] = CONTRACTS.deliver.startKgPerDay[m] * Math.max(0, state.day - 1);
  // The shelter is gone from the game: its price is given back.
  const old = data as { shelter?: unknown; upgrades?: Record<string, number> };
  if (old.upgrades?.shelter) state.money += SHOP.shelterRefund;
  delete (state as { shelter?: unknown }).shelter;
  delete (state.upgrades as Record<string, number>).shelter;
  adoptOldRobots(state);
  // The drone came with the first workshop: whoever had it keeps it.
  if (data.factory && (data.factory.rev ?? 1) < 2) {
    if (state.factory.owned.mill > 0) state.factory.owned.drone++;
    state.factory.rev = 2;
  }
  openIntake(state);
  return state;
}
