import { createInitialState, type GameState, type SaleRecord, type MachineState } from '../../src/state/gameState';
import { beginDay, closeDay, startNextDay, GAME_MIN_PER_S } from '../../src/systems/day';
import { deposit, depositMixed, LANDFILL_ID } from '../../src/systems/containers';
import { sellBin } from '../../src/systems/market';
import { buyUpgrade, nextPrice, isAvailable, padCount, zoneLimitKg } from '../../src/systems/shop';
import { drawLot } from '../../src/systems/lots';
import { compositesAllowed, compositeSplit, crushPremium, rewardBreak } from '../../src/systems/composites';
import { dailyClientCount } from '../../src/systems/requests';
import { addXp, canInstall, collectMilestones, levelInfo, comboWindowS, installSkill, rewardHandSort } from '../../src/systems/progress';
import { acceptContract, countSale, payContracts } from '../../src/systems/contracts';
import { collectFind, damagedFind, isFind, maybeHideFind } from '../../src/systems/finds';
import { XP, SKILLS } from '../../src/data/progress';
import { ITEMS, type ItemId } from '../../src/data/items';
import { LINE_TIERS, MACHINES, type MachineKind } from '../../src/data/machines';
import { nextTierPrice } from '../../src/systems/line';
import { DAY } from '../../src/data/economy';
import { ROBOT } from '../../src/data/robots';
import type { RobotUpgradeId } from '../../src/data/team';
import { collectBins, collectionDue } from '../../src/systems/collection';
import { dockCount } from '../../src/systems/docks';
import { buyFactory, canBuyFactory, deliverOrder, emptyCart, haul, loadCart, nextFactoryPrice, pour, pourHeat, readyGoods, shipProduct, tickFactory } from '../../src/systems/factory';
import { FACTORY, type FactoryItem } from '../../src/data/factory';
import { buyRobot, freeSlots, recordSorted, upgradePrice, upgradeRobot } from '../../src/systems/team';
import type { UpgradeId } from '../../src/data/shop';

/**
 * Economy model (balance tool, not game code): plays days with the real rules (clients, lots, market, evening
 * report, shop) and a modeled player, who sorts by hand at a given pace and buys like a sensible player.
 * The physical sorting is replaced by a time cost per item; the sorting line by a throughput measured in the
 * browser on the demo line.
 */

export interface PlayerProfile {
  name: string;
  /** Real seconds to pick a metal item and throw it into its bin. */
  secMetal: number;
  /** Real seconds per waste item pushed or thrown into the landfill (the broom moves several at once). */
  secWaste: number;
  /** Share of items that end up in the wrong container. */
  errorRate: number;
  /** Share of the real day actually spent sorting (the rest: walking, office, looking around). */
  usefulShare: number;
}

export const PROFILES: Record<'slow' | 'average' | 'good', PlayerProfile> = {
  slow: { name: 'lent', secMetal: 9, secWaste: 4, errorRate: 0.07, usefulShare: 0.75 },
  average: { name: 'moyen', secMetal: 7, secWaste: 3, errorRate: 0.04, usefulShare: 0.85 },
  good: { name: 'bon', secMetal: 5, secWaste: 2, errorRate: 0.02, usefulShare: 0.9 },
};

/** Assumed effects of the gear on the hand-sorting pace (the game has no such number: they save walking). */
const GEAR = {
  /** Trolley: heavy items (over this mass) cost this share of their time. */
  trolleyHeavyKg: 10,
  trolleyFactor: 0.8,
  /**
   * Breaking a composite item where it lies, as a share of the sorting of a metal one; its pieces are then sorted. About
   * 2.5 s for an average player: 0.4 to 1 s of blows (2.2 s for the washing machine), measured in the browser on 5 items,
   * plus the hammer in and out and a step or two. The heavier hammers save blows: `sledgeFactor` of it, each.
   */
  breakFactor: 0.36,
  sledgeFactor: 0.85,
  /** Each extra bin: closer bins, metal items cost this share. */
  extraBinFactor: 0.95,
  /** Walk to the office to sell, without the tablet (real seconds per day). */
  officeTripS: 30,
  /** A vehicle takes this long to come in, dump and leave (real seconds): one at a time in the yard. */
  unloadS: 25,
  /** Hand-sorting time per announced kg for an average player, to estimate the loads that could not come in. */
  secPerKgEstimate: 0.75,
};

/** Share of the rare finds the player notices before they reach a container. */
const FINDS_SEEN = 0.8;

/** Sorting line, as measured in the browser (demo line, items dumped on the receiving floor). Its pace: LINE_TIERS. */
const LINE_MODEL = {
  errorRate: 0.01,
  /** Real minutes the line works in a day (from the first arrival to closing). */
  minutesPerDay: 12.5,
};

/**
 * Sorting robots, as measured in the browser (one robot, the default bins 13 m from the unloading zone; see CHANGELOG):
 * items per minute, never wrong. Next to a receiving floor with its overflow gates open, they take the metals the
 * full line can't (two robots beside the gate: 3.6 a minute each).
 */
export const ROBOT_MODEL = {
  itemsPerMin: 4,
  overflowPerMin: 3.6,
  maxMassKg: 30,
  maxRobots: 4,
};

/**
 * Phase 4, as measured in the browser. Three robots on the same seeded pile of 160 items, 180 s: 36 items as delivered,
 * 110 with 3 motor tiers and two baskets.
 */
export const CREW_MODEL = {
  motorPerTier: 0.26,
  basket: [1, 1.85, 2.25],
  /** Motor and basket together give a little less than their product. */
  both: 0.77,
  /** Upgrades bought for each robot, in this order, as its levels allow. */
  order: ['motor', 'basket', 'motor', 'basket', 'motor'] as RobotUpgradeId[],
  maxRobots: 6,
};

/** Pieces of the second dock's line (demo line): it ends over the waste skip. */
export const LINE_2: MachineKind[] = ['receiver', 'magnet', 'sorter', 'sorter'];

export function crewFactor(ups: Partial<Record<RobotUpgradeId, number>>): number {
  const m = ups.motor ?? 0, b = ups.basket ?? 0;
  return (1 + CREW_MODEL.motorPerTier * m) * CREW_MODEL.basket[b] * (m > 0 && b > 0 ? CREW_MODEL.both : 1);
}

export type LineLevel = 'none' | 'magnet' | 'full';

/** Pieces of each automation step (the demo line's layout). */
export const LINE_KINDS: Record<Exclude<LineLevel, 'none'>, MachineKind[]> = {
  magnet: ['receiver', 'magnet', ...Array<MachineKind>(12).fill('belt'), 'corner', 'corner', 'corner'],
  full: ['receiver', 'magnet', 'sorter', 'sorter', ...Array<MachineKind>(10).fill('belt'), 'corner', 'corner', 'corner'],
};

export function lineCost(level: Exclude<LineLevel, 'none'>, from: LineLevel = 'none'): number {
  const have = from === 'none' ? [] : [...LINE_KINDS[from]];
  let cost = 0;
  for (const k of LINE_KINDS[level]) {
    const i = have.indexOf(k);
    if (i >= 0) have.splice(i, 1);
    else cost += MACHINES[k].price;
  }
  return cost;
}

export interface DayRow {
  day: number;
  clients: number;
  items: number;
  /** Time the day's work would take by hand / time available. Over 1: the player can't keep up. */
  load: number;
  cleared: boolean;
  leftoverKg: number;
  fees: number;
  sales: number;
  net: number;
  /** What the day brought in, purchases left out. */
  earned: number;
  money: number;
  line: LineLevel;
  bought: string[];
  /** Aluminium and copper items the magnet line sent to the landfill. */
  lost: number;
  /** Share of the day with nothing to do. */
  idle: number;
  /** Vehicles that could not unload (zone full). */
  turnedAway: number;
  impact: number;
  fine: number;
  penalty: number;
  /** Combos, challenges, contracts and duplicate finds. */
  bonuses: number;
  level: number;
  /** Refinery: goods sold (€). */
  refined: number;
}

export interface SimResult {
  rows: DayRow[];
  /** Day each purchase was made (key: upgrade id, or 'line:magnet' / 'line:full'). */
  firstBuy: Record<string, number>;
  gameOver: GameState['gameOver'];
}

/** Purchase order of a sensible player. Growth only while they keep up; gear when they don't. */
const GROWTH: UpgradeId[] = ['ads', 'pros', 'ads', 'dropoffs', 'cables', 'demolition', 'ads'];
/** Gear bought before saving for the line; the rest after it. */
const GEAR_FIRST: UpgradeId[] = ['trolley', 'tablet', 'heavySledge'];
const GEAR_LATER: UpgradeId[] = ['extraBin', 'zone', 'binSize', 'hydroSledge'];

export interface SimOptions {
  profile: PlayerProfile;
  days: number;
  seed: number;
  /** Cash kept aside when buying. */
  reserve?: number;
  /** The player grows (more clients) after a cleared day with at least this share of idle time. */
  growIdle?: number;
  /** Automation choice: robots instead of the sorting line ('robots'), or the line, then robots once it is full. */
  automation?: 'line' | 'robots';
  /** Phase 4 purchases, once the line is full or two robots work (default: all). */
  phase4?: Phase4[];
}

export type Phase4 = 'crew' | 'dock2' | 'collect' | 'crusher' | 'speed' | 'factory';

/** The refinery (GDD § 14): what a sensible player buys, in order; the share of the day it has metal; castings poured by hand. */
const REFINERY: FactoryItem[] = ['land', 'mill', 'foundry', 'press', 'store', 'coiler', 'solar', 'night', 'store', 'mill', 'foundry', 'press', 'coiler'];
/** Bringing the metal: an outlet on each metal bin and the belts to the intake; until then, a few trips with the cart. */
const FEED: Partial<Record<MachineKind, number>> = { extractor: 3, longBelt: 4, corner: 3 };
const CART_TRIPS = 5;
const REFINERY_DAY_SHARE = 0.75;
const POURED_BY_HAND = 0.3;


export function simulate(o: SimOptions): SimResult {
  const p = o.profile;
  errSeed = 12345 + o.seed;
  const reserve = o.reserve ?? 300;
  const growIdle = o.growIdle ?? 0.2;
  const state = createInitialState(o.seed);
  const rows: DayRow[] = [];
  const firstBuy: Record<string, number> = {};
  let line: LineLevel = 'none';
  let robots = 0;
  const phase4 = o.phase4 ?? ['crew', 'dock2', 'collect', 'crusher', 'speed', 'factory'];
  let line2 = false;
  let conveyors = false;
  /** Speed tier of the whole installation, and the crusher in front of its first line. */
  let tier = 1;
  let crusher = false;
  let wasteTurn = false;
  const robotUnits = () => state.team.robots;
  let carry: ItemId[] = [];
  /** Comfortable days in a row (cleared, with spare time). */
  let easy = 0;
  beginDay(state);

  for (let d = 0; d < o.days && !state.gameOver; d++) {
    const startMoney = state.money;
    /** A composite item: broken with the sledgehammer, on the spot. */
    const breakCost = p.secMetal * GEAR.breakFactor * GEAR.sledgeFactor ** ((state.upgrades.heavySledge ?? 0) + (state.upgrades.hydroSledge ?? 0));
    const handCost = (id: ItemId): number => {
      const it = ITEMS[id];
      if (it.composite) return breakCost + it.composite.pieces.reduce((a, x) => a + handCost(x), 0);
      if (it.material === 'waste') return p.secWaste;
      let s = p.secMetal * Math.pow(GEAR.extraBinFactor, state.upgrades.extraBin ?? 0);
      if (it.massKg > GEAR.trolleyHeavyKg && (state.upgrades.trolley ?? 0) > 0) s *= GEAR.trolleyFactor;
      return s;
    };
    const binOf = (id: ItemId) => {
      const m = ITEMS[id].material;
      // The second dock's waste goes to its skip (one item out of two).
      if (m === 'waste' && state.upgrades.dock2 > 0 && (wasteTurn = !wasteTurn)) return 'bin-waste-1';
      return m === 'waste' ? LANDFILL_ID : state.bins.find((b) => b.accepts === m)!.id;
    };
    /** A mistake: a metal lost in the landfill, or a waste item spoiling the steel bin. */
    const put = (id: ItemId, errorRate: number) => {
      const it = ITEMS[id];
      const wrong = pseudo() < errorRate;
      const target = !wrong ? binOf(id) : it.material === 'waste' ? 'bin-steel' : LANDFILL_ID;
      deposit(state, target, it.material, it.massKg);
      return !wrong;
    };
    const value = (id: ItemId): number => (ITEMS[id].composite ? ITEMS[id].composite.pieces.reduce((a, x) => a + value(x), 0) : ITEMS[id].material === 'waste' ? 0 : ITEMS[id].massKg * MATERIAL_VALUE[ITEMS[id].material]);
    const lineTakesAll = line !== 'none';
    const linePace = (line2 ? 2 : 1) * LINE_TIERS[tier - 1].itemsPerMin;
    /** With the magnet line only, aluminium and copper ride to the landfill unless the player picks them first. */
    const lineSorts = (id: ItemId) => (crusher || !ITEMS[id].composite) && (line === 'full' || (line === 'magnet' && ITEMS[id].material !== 'aluminium' && ITEMS[id].material !== 'copper'));

    /** The player's own time for an item next to the line: once a composite is broken, the line sorts its pieces. */
    const playerCost = (id: ItemId): number => (ITEMS[id].composite ? breakCost + ITEMS[id].composite.pieces.reduce((a, x) => a + (lineSorts(x) ? 0 : handCost(x)), 0) : handCost(id));

    // The day, second by second (real time).
    const zone: ItemId[] = [...carry];
    const pads: { items: ItemId[]; price: number }[] = [];
    const queue = [...state.requests].sort((a, b) => a.arrivalMin - b.arrivalMin);
    let fees = 0, dropPaid = 0, demandS = 0, idleS = 0, lineAcc = 0, robotAcc = 0, lost = 0, itemCount = carry.length;
    /** When each dock is free again. */
    const docks = Array<number>(dockCount(state)).fill(0);
    const pace = robotUnits().map((m) => crewFactor(m.ups));
    const crewPace = pace.reduce((a, b) => a + b, 0);
    let turn = 0;
    let work = (state.upgrades.tablet ?? 0) > 0 ? 0 : -GEAR.officeTripS;
    let combo = 0, idleAt = 0;
    for (const c of [...state.contracts.offers]) acceptContract(state, c.id);
    for (const id of zone) demandS += handCost(id);
    const zoneKg = () => zone.reduce((a, id) => a + ITEMS[id].massKg, 0);
    for (let t = 0; t < DAY.realDurationS; t++) {
      const min = DAY.startMin + t * GAME_MIN_PER_S;
      for (const r of queue) {
        if (r.status === 'scheduled' && r.arrivalMin <= min) r.status = 'queued';
      }
      const dock = docks.findIndex((until) => t >= until);
      if (dock >= 0) {
        const r = queue.find((x) => x.status === 'queued' &&
          (x.kind === 'dropoff' ? pads.length < padCount(state) : zoneKg() <= zoneLimitKg(state) * docks.length));
        if (r) {
          const items = maybeHideFind(state, drawLot(r.category, r.nominalKg, state, compositesAllowed(state), r.theme, r.onShow)).filter((id) => {
            if (!isFind(id)) return true;
            if (pseudo() < FINDS_SEEN) collectFind(state, id);
            else damagedFind(state, id);
            return false;
          });
          addXp(state, XP.clientServed);
          if (r.kind === 'fee') {
            state.money += r.price;
            state.ledger.fees += r.price;
            fees += r.price;
          }
          items.forEach((id) => (demandS += handCost(id)));
          itemCount += items.length;
          if (r.kind === 'dropoff') pads.push({ items, price: r.price });
          else zone.push(...items);
          r.status = 'done';
          docks[dock] = t + GEAR.unloadS;
        }
      }
      // The line takes the floor in arrival order.
      if (lineTakesAll) {
        lineAcc += linePace / 60;
        while (lineAcc >= 1 && zone.length > 0) {
          lineAcc--;
          const id = zone.shift()!;
          if (lineSorts(id)) {
            if (ITEMS[id].composite) crushPremium(state, ITEMS[id]);
            for (const x of ITEMS[id].composite?.pieces ?? [id]) put(x, LINE_MODEL.errorRate);
          } else {
            if (ITEMS[id].composite) depositMixed(state, LANDFILL_ID, compositeSplit(ITEMS[id]));
            else deposit(state, LANDFILL_ID, ITEMS[id].material, ITEMS[id].massKg);
            lost++;
          }
        }
        if (zone.length === 0) lineAcc = Math.min(lineAcc, 1);
      }
      // Robots: what lies on the floor, light enough; with a receiving floor, the metals its overflow gates let out
      // (only once the line is full: the zone still holds a backlog), what the line won't sort first.
      if (robots > 0 && (!lineTakesAll || zone.length > 0)) {
        robotAcc += (crewPace * (lineTakesAll ? ROBOT_MODEL.overflowPerMin : ROBOT_MODEL.itemsPerMin)) / 60;
        while (robotAcc >= 1) {
          const ok = zone.map((id, i) => ({ id, i }))
            .filter((x) => !ITEMS[x.id].composite && ITEMS[x.id].massKg <= ROBOT_MODEL.maxMassKg && (!lineTakesAll || ITEMS[x.id].material !== 'waste'));
          if (ok.length === 0) { robotAcc = Math.min(robotAcc, 1); break; }
          const first = ok.find((x) => lineTakesAll && !lineSorts(x.id)) ?? ok[ok.length - 1];
          robotAcc--;
          const [id] = zone.splice(first.i, 1);
          put(id, 0);
          // Experience, shared out by pace.
          const units = robotUnits();
          recordSorted(state, units[turn % units.length], ITEMS[id].massKg);
          turn++;
        }
      }
      // The player.
      work += p.usefulShare;
      while (work > 0) {
        // What the line won't sort comes first, then the drop-offs, then the best value for the time.
        let pick: { from: ItemId[]; i: number } | null = null;
        const manual = zone.map((id, i) => ({ id, i })).filter((x) => !lineSorts(x.id) || !lineTakesAll);
        if (lineTakesAll && manual.length > 0) {
          const best = manual.reduce((a, b) => (value(b.id) / playerCost(b.id) > value(a.id) / playerCost(a.id) ? b : a));
          pick = { from: zone, i: best.i };
        } else if (robots > 0 && zone.some((id) => ITEMS[id].composite)) {
          // The robots sort the rest: the player breaks what they leave, before it fills the zone.
          pick = { from: zone, i: zone.findIndex((id) => ITEMS[id].composite) };
        } else if (pads.length > 0) pick = { from: pads[0].items, i: 0 };
        else if (zone.length > (lineTakesAll ? linePace : 0)) {
          // Without a line, or when the floor holds more than a minute of the line's work: sort by hand too.
          let bi = 0;
          zone.forEach((id, i) => { if (value(id) / handCost(id) > value(zone[bi]) / handCost(zone[bi])) bi = i; });
          pick = { from: zone, i: bi };
        }
        if (!pick) {
          idleS += Math.min(1, work / p.usefulShare);
          if (idleS - idleAt > comboWindowS(state)) combo = 0;
          work = 0;
          break;
        }
        idleAt = idleS;
        const [id] = pick.from.splice(pick.i, 1);
        const mixed = ITEMS[id].composite;
        if (mixed) {
          // Broken first; its pieces are then sorted like the rest.
          work -= breakCost;
          rewardBreak(state, ITEMS[id], false);
          pick.from.unshift(...mixed.pieces);
          continue;
        }
        work -= handCost(id);
        const right = put(id, p.errorRate);
        combo = right ? (handCost(id) / p.usefulShare <= comboWindowS(state) ? combo + 1 : 1) : 0;
        if (right) rewardHandSort(state, { material: ITEMS[id].material, kg: ITEMS[id].massKg, combo, throwM: 0 });
        if (pads.length > 0 && pads[0].items.length === 0) {
          dropPaid += pads[0].price;
          state.money += pads.shift()!.price;
        }
      }
    }
    // (The collection truck is checked once, when the day's work is in the bins.)
    carry = [...zone, ...pads.flatMap((x) => x.items)];
    const notUnloaded = queue.filter((r) => r.status !== 'done');
    const leftoverKg = carry.reduce((a, id) => a + ITEMS[id].massKg, 0);
    // Hand-sorting time the day asked for (the vehicles that could not come in: estimated from their mass).
    const load = (demandS + notUnloaded.reduce((a, r) => a + r.nominalKg * GEAR.secPerKgEstimate * (p.secMetal / 7), 0)) /
      (DAY.realDurationS * p.usefulShare);
    for (const r of notUnloaded) r.status = 'done';

    // Sell everything before closing.
    let sales = 0;
    state.clockMin = DAY.startMin;
    const sold = (rec: SaleRecord) => {
      sales += rec.revenue;
      if (rec.revenue <= 0) return;
      addXp(state, rec.revenue * XP.perEuroSold);
      countSale(state, rec);
    };
    if (state.factory.owned.mill > 0) {
      const links = state.bins.filter((b) => b.accepts !== 'waste').slice(0, 3).map((b) => ({ id: b.id, binId: b.id, speed: 1 })), acc = new Map<string, number>();
      let trips = 0;
      for (let t = 0; t < DAY.realDurationS * REFINERY_DAY_SHARE; t += 0.5) {
        if (conveyors) haul(state, links, 0.5, acc);
        else if (t >= (trips * DAY.realDurationS * REFINERY_DAY_SHARE) / CART_TRIPS) {
          trips++;
          for (const l of links) loadCart(state, l.binId);
          emptyCart(state);
        }
        tickFactory(state, 0.5);
        const heat = pourHeat(state);
        if (heat !== null && heat >= FACTORY.pour.from && heat <= FACTORY.pour.to && pseudo() < POURED_BY_HAND * 0.3) pour(state);
        for (const order of [...state.factory.orders]) deliverOrder(state, order.id);
      }
      const asked = (g: { stage: string; metal: string }) => state.factory.orders.some((x) => x.stage === g.stage && x.metal === g.metal);
      for (const g of readyGoods(state)) if (!asked(g)) shipProduct(state, g.stage, g.metal);
    }
    if (collectionDue(state)) collectBins(state).forEach(sold);
    for (const b of state.bins) {
      const rec = sellBin(state, b.id);
      if (rec) sold(rec);
    }
    payContracts(state);
    collectMilestones(state);
    // Cleared: every vehicle came in and nothing is left (a vehicle turned away fails the day too).
    const report = closeDay(state, leftoverKg + (notUnloaded.length > 0 ? 1e-6 : 0));
    const idle = idleS / DAY.realDurationS;
    const earned = state.money - startMoney;
    if (state.gameOver) {
      rows.push({ day: report.day, clients: state.requests.length, items: itemCount, lost, idle, turnedAway: notUnloaded.length, impact: report.impactAfter, fine: report.fine, penalty: report.leftoverPenalty, bonuses: state.ledger.bonuses, level: levelInfo(state.player.xp).level, refined: report.factory.sales, load, cleared: report.cleared, leftoverKg, fees: fees + dropPaid, sales, net: state.money - startMoney, earned, money: state.money, line, bought: [] });
      break;
    }

    // Modules in the shop window's order, one level each in turn (their speed gains are not modeled).
    for (const k of [...SKILLS].sort((a, b) => (state.player.skills[a.id] ?? 0) - (state.player.skills[b.id] ?? 0))) if (canInstall(state, k.id)) installSkill(state, k.id);

    // Evening shopping.
    const bought: string[] = [];
    const buy = (id: UpgradeId) => {
      const price = nextPrice(state, id);
      if (price === null || !isAvailable(state, id) || state.money - price < reserve) return false;
      if (!buyUpgrade(state, id, id === 'extraBin' ? 'steel' : undefined)) return false;
      bought.push(id);
      firstBuy[id] ??= report.day;
      return true;
    };
    // Phase 4: once the center runs on its machines.
    if (line === 'full' || robots >= 2) {
      const spend = (key: string, price: number, doIt: () => boolean) => {
        if (state.money - price < reserve || !doIt()) return false;
        bought.push(key);
        firstBuy[key] ??= report.day;
        return true;
      };
      // Upgrades when the day was too much for the crew.
      if (phase4.includes('crew') && !report.cleared) {
        for (const m of robotUnits()) {
          while (freeSlots(m) > 0) {
            const ups = m.ups, spent = (ups.motor ?? 0) + (ups.basket ?? 0);
            const id = CREW_MODEL.order[spent];
            if (!id || !spend(`up:${id}`, upgradePrice(m, id) ?? Infinity, () => upgradeRobot(state, m.id, id))) break;
          }
        }
      }
      if (phase4.includes('dock2') && state.upgrades.dock2 === 0) buy('dock2');
      const cost2 = LINE_2.reduce((a, k) => a + MACHINES[k].price, 0);
      if (state.upgrades.dock2 > 0 && line === 'full' && !line2 && !report.cleared) {
        spend('line2', cost2, () => {
          state.money -= cost2;
          state.machines.push(...LINE_2.map((kind, i): MachineState => ({ id: `sim2-${i}`, kind, x: 0, z: 0, rot: 0, mirror: false, tier })));
          return (line2 = true);
        });
      }
      if (phase4.includes('crusher') && line === 'full' && !crusher) {
        spend('crusher', MACHINES.crusher.price, () => {
          state.money -= MACHINES.crusher.price;
          state.machines.push({ id: 'sim-crusher', kind: 'crusher', x: 0, z: 0, rot: 0, mirror: false, tier });
          return (crusher = true);
        });
      }
      // Faster lines when the day was too much for them.
      if (phase4.includes('speed') && line === 'full' && !report.cleared && tier < LINE_TIERS.length) {
        const pieces = [...state.machines];
        const price = pieces.reduce((a, m) => a + nextTierPrice(m.kind, tier)!, 0);
        spend(`line:mk${tier + 1}`, price, () => {
          state.money -= price;
          tier++;
          for (const m of pieces) m.tier = tier;
          return true;
        });
      }
      // The refinery, once the yard is at its best (or money piles up).
      if (phase4.includes('factory') && state.upgrades.dock2 > 0) {
        const have: Partial<Record<FactoryItem, number>> = {};
        for (const id of REFINERY) {
          const want = (have[id] = (have[id] ?? 0) + 1);
          if (state.factory.owned[id] >= want) continue;
          if (!canBuyFactory(state, id) || state.money - nextFactoryPrice(state, id)! < reserve + 700) break;
          buyFactory(state, id);
          bought.push(`usine:${id}${want}`);
          firstBuy[`usine:${id}${want}`] ??= report.day;
        }
      }
      const feedCost = Object.entries(FEED).reduce((a, [k, n]) => a + MACHINES[k as MachineKind].price * n, 0);
      if (state.factory.owned.mill > 0 && !conveyors) spend('usine:tapis', feedCost, () => { state.money -= feedCost; return (conveyors = true); });
      if (phase4.includes('collect') && state.upgrades.dock2 > 0 && state.upgrades.collect === 0) buy('collect');
    }
    easy = report.cleared && idle >= growIdle ? easy + 1 : 0;
    if (easy >= 2) {
      easy = 0;
      // Keeping up: more clients.
      for (const id of GROWTH) if (buy(id)) break;
    } else {
      // Not keeping up: gear first, then save for the line.
      let got = false;
      const gear = line === 'none' ? GEAR_FIRST : [...GEAR_FIRST, ...GEAR_LATER];
      for (const id of gear) if ((state.upgrades[id] ?? 0) === 0 && buy(id)) { got = true; break; }
      const robotPrice = ROBOT.price;
      // Robots: instead of the line, or after the full line (beside its overflow gates).
      const wantRobot = !got && !report.cleared && robots < (state.upgrades.dock2 > 0 ? CREW_MODEL.maxRobots : ROBOT_MODEL.maxRobots) && (o.automation === 'robots' || line === 'full');
      if (wantRobot && state.money - robotPrice >= reserve) {
        buyRobot(state);
        robots++;
        bought.push('robot');
        firstBuy[`robot${robots}`] ??= report.day;
        got = true;
      }
      if (!got && o.automation !== 'robots' && line !== 'full' && !report.cleared) {
        const next: Exclude<LineLevel, 'none'> = line === 'none' ? 'magnet' : 'full';
        const cost = lineCost(next, line);
        if (state.money - cost >= reserve) {
          state.money -= cost;
          line = next;
          state.machines = LINE_KINDS[line].map((kind, i): MachineState => ({ id: `sim-${i}`, kind, x: 0, z: 0, rot: 0, mirror: false }));
          bought.push(`line:${next}`);
          firstBuy[`line:${next}`] ??= report.day;
        }
      }
    }
    rows.push({
      day: report.day, clients: state.requests.length, items: itemCount, lost, idle, turnedAway: notUnloaded.length, impact: report.impactAfter, fine: report.fine, penalty: report.leftoverPenalty, bonuses: state.ledger.bonuses, level: levelInfo(state.player.xp).level, refined: report.factory.sales, load, cleared: report.cleared, leftoverKg,
      fees: fees + dropPaid, sales, net: state.money - startMoney, earned, money: state.money, line, bought,
    });
    startNextDay(state);
  }
  return { rows, firstBuy, gameOver: state.gameOver };
}

/** Rough value per kg used only to pick what to sort first (base prices). */
const MATERIAL_VALUE = { steel: 0.25, aluminium: 1, copper: 6, waste: 0 };

/** Separate stream for the player's mistakes, so they don't shift the game's draws. */
let errSeed = 12345;
function pseudo(): number {
  errSeed = (errSeed * 1664525 + 1013904223) >>> 0;
  return errSeed / 2 ** 32;
}

export function formatRows(r: SimResult): string {
  const pad = (v: string | number, n: number) => String(v).padStart(n);
  const lines = ['jour clients objets charge inactif vidé refusés reste(kg) entrées ventes    net   caisse ligne  perdus impact amende stock. primes niv. achats'];
  for (const x of r.rows) {
    lines.push(`${pad(x.day, 4)} ${pad(x.clients, 7)} ${pad(x.items, 6)} ${pad(x.load.toFixed(2), 6)} ${pad(Math.round(x.idle * 100) + '%', 7)} ${x.cleared ? ' oui' : ' non'} ${pad(x.turnedAway, 7)} ${pad(Math.round(x.leftoverKg), 9)} ${pad(Math.round(x.fees), 7)} ${pad(Math.round(x.sales), 6)} ${pad(Math.round(x.net), 6)} ${pad(Math.round(x.money), 8)} ${x.line.padEnd(6)} ${pad(x.lost, 6)} ${pad(x.impact.toFixed(0), 6)} ${pad(Math.round(x.fine), 6)} ${pad(x.penalty, 6)} ${pad(Math.round(x.bonuses), 6)} ${pad(x.level, 4)} ${x.bought.join(', ')}`);
  }
  return lines.join('\n');
}

export { dailyClientCount };
