import { ROBOT, ROBOT_JOBS, jobTakes, type RobotFocus, type RobotJob } from '../data/robots';
import { ROBOT_UPGRADES, TEAM, type RobotUpgradeId } from '../data/team';
import type { ItemId } from '../data/items';
import type { MaterialId } from '../data/materials';
import type { GameState, RobotProfile } from '../state/gameState';
import { newRobot } from './crewMigration';
import { dockCount } from './docks';

/** The robots' crew (GDD § 8.7, 8.8): purchase, identities, experience, upgrades, orders. Pure. */

const shopOpen = (state: GameState) => state.phase === 'work' || state.phase === 'evening';

export function robotById(state: GameState, id: string): RobotProfile | undefined {
  return state.team.robots.find((r) => r.id === id);
}

// --- Purchase ---

export const crewFull = (state: GameState): boolean => state.team.robots.length >= ROBOT.garage.bays;

export function canBuyRobot(state: GameState): boolean {
  return state.money >= ROBOT.price && !crewFull(state) && shopOpen(state);
}

/** Buys a robot: it is at work at once. Null if it can't be bought (money, garage full). */
export function buyRobot(state: GameState): RobotProfile | null {
  if (!canBuyRobot(state)) return null;
  state.money -= ROBOT.price;
  const p = newRobot(state);
  state.team.robots.push(p);
  return p;
}

/** What selling this robot pays back: part of its price and of its upgrades'. */
export function robotResale(p: RobotProfile): number {
  return Math.round(ROBOT.price * ROBOT.resale) + Math.round(p.spent * TEAM.upgradeResale);
}

/** Sells a robot. Returns the refund, 0 if there is no such robot. */
export function sellRobot(state: GameState, id: string): number {
  const p = robotById(state, id);
  if (!p || !shopOpen(state)) return 0;
  state.team.robots = state.team.robots.filter((r) => r !== p);
  const refund = robotResale(p);
  state.money += refund;
  return refund;
}

// --- Experience and upgrades ---

export function levelOf(p: RobotProfile): number {
  let lv = 1;
  while (lv < TEAM.levels.length && p.items >= TEAM.levels[lv]) lv++;
  return lv;
}

/** Progress to the next level (0..1) and the items still to sort, or null at the top. */
export function nextLevel(p: RobotProfile): { ratio: number; left: number } | null {
  const lv = levelOf(p);
  if (lv >= TEAM.levels.length) return null;
  const a = TEAM.levels[lv - 1], b = TEAM.levels[lv];
  return { ratio: (p.items - a) / (b - a), left: b - p.items };
}

export const tierOf = (p: RobotProfile, id: RobotUpgradeId): number => p.ups[id] ?? 0;

export function tiersFitted(p: RobotProfile): number {
  return ROBOT_UPGRADES.reduce((a, u) => a + tierOf(p, u.id), 0);
}

/** Upgrade slots earned and not used yet: one per level gained. */
export function freeSlots(p: RobotProfile): number {
  return Math.max(0, levelOf(p) - 1 - tiersFitted(p));
}

export function upgradePrice(p: RobotProfile, id: RobotUpgradeId): number | null {
  return ROBOT_UPGRADES.find((u) => u.id === id)!.prices[tierOf(p, id)] ?? null;
}

/** Fits an upgrade on a robot. False if it has no free slot, or there is no money. */
export function upgradeRobot(state: GameState, robotId: string, id: RobotUpgradeId): boolean {
  const p = robotById(state, robotId);
  if (!p || !shopOpen(state)) return false;
  const price = upgradePrice(p, id);
  if (price === null || freeSlots(p) <= 0 || state.money < price) return false;
  state.money -= price;
  p.spent += price;
  p.ups[id] = tierOf(p, id) + 1;
  return true;
}

/** Counts an item sorted by a robot. True if it just reached a new level. */
export function recordSorted(state: GameState, p: RobotProfile, kg: number): boolean {
  const before = levelOf(p);
  if (p.today.day !== state.day) p.today = { day: state.day, items: 0, kg: 0 };
  p.today.items++;
  p.today.kg += kg;
  p.items++;
  p.kg += kg;
  return levelOf(p) > before;
}

export function todayOf(state: GameState, p: RobotProfile): { items: number; kg: number } {
  return p.today.day === state.day ? p.today : { items: 0, kg: 0 };
}

/** A name fit to show: trimmed, plain spaces, not too long; empty if nothing is left. */
export function cleanName(name: string): string {
  return [...name.replace(/\s+/g, ' ').trim()].slice(0, TEAM.nameMaxLength).join('').trim();
}

// --- Orders ---

/** Jobs this robot can be given: the second dock once open, the clients' containers with a telescopic arm. */
export function jobsFor(state: GameState, p: RobotProfile): RobotJob[] {
  return ROBOT_JOBS.filter((j) => (j !== 'dock2' || dockCount(state) > 1) && (j !== 'pads' || tierOf(p, 'crane') > 0));
}

export function setJob(state: GameState, p: RobotProfile, job: RobotJob): boolean {
  if (!jobsFor(state, p).includes(job)) return false;
  p.job = job;
  return true;
}

/** The next job in the list (E on a robot). */
export function nextJob(state: GameState, p: RobotProfile): RobotJob {
  const all = jobsFor(state, p);
  return all[(all.indexOf(p.job) + 1) % all.length];
}

/** Same job and focus for everyone; a robot that can't do the job keeps its own. */
export function applyToAll(state: GameState, from: RobotProfile): void {
  for (const p of state.team.robots) {
    setJob(state, p, from.job);
    p.focus = { mats: [...from.focus.mats], items: [...from.focus.items] };
  }
}

/** Adds or removes something from a robot's focus. */
export function toggleFocus(focus: RobotFocus, what: { mat?: MaterialId; item?: ItemId }): RobotFocus {
  const flip = <T>(list: T[], v: T | undefined) => (v === undefined ? [...list] : list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  return { mats: flip(focus.mats, what.mat), items: flip(focus.items, what.item) };
}

/** Whether a robot's orders let it take this item. */
export function robotTakes(p: Pick<RobotProfile, 'job' | 'focus'>, material: MaterialId, item?: ItemId): boolean {
  if (!jobTakes(p.job, material)) return false;
  const f = p.focus;
  if (f.mats.length === 0 && f.items.length === 0) return true;
  return f.mats.includes(material) || (item !== undefined && f.items.includes(item));
}

// --- What a robot can do ---

export interface RobotStats {
  speed: number;
  accel: number;
  turnRate: number;
  pickS: number;
  dropS: number;
  maxMassKg: number;
  /** Items its basket holds, on top of the one in its gripper. */
  basket: number;
  /** Takes items out of the clients' containers. */
  crane: boolean;
}

export function robotStats(state: GameState, p: RobotProfile): RobotStats {
  const mode = TEAM.modes[state.team.mode].speed;
  const drive = (1 + TEAM.motorStep * tierOf(p, 'motor')) * mode, arm = (1 + TEAM.sightStep * tierOf(p, 'antenna')) * mode;
  return {
    speed: ROBOT.speed * drive, accel: ROBOT.accel * drive, turnRate: ROBOT.turnRate * drive,
    pickS: ROBOT.pickS / arm, dropS: ROBOT.dropS / arm,
    maxMassKg: TEAM.liftKg[tierOf(p, 'lift')],
    basket: tierOf(p, 'basket'),
    crane: tierOf(p, 'crane') > 0,
  };
}

/** Electricity and upkeep of a robot (€ per day). */
export function robotUpkeep(state: GameState, p: RobotProfile): number {
  return (ROBOT.dailyCost + TEAM.upkeepPerTier * tiersFitted(p)) * TEAM.modes[state.team.mode].upkeep;
}

export function crewUpkeep(state: GameState): number {
  return state.team.robots.reduce((a, p) => a + robotUpkeep(state, p), 0);
}
