import { MACHINES } from '../data/machines';
import { ROBOT } from '../data/robots';
import { DOCKS } from '../data/docks';
import { ROBOT_UPGRADES, ROBOT_POSTS, TEAM, type RobotPost, type RobotUpgradeId } from '../data/team';
import type { GameState, MachineState, RobotProfile } from '../state/gameState';
import { dockCount } from './docks';

/** The robots' crew (GDD § 8.8): identities, experience, upgrades, orders. Pure. */

export const robotDocks = (state: GameState): MachineState[] => state.machines.filter((m) => m.kind === 'robot');

/** A new robot's identity. */
export function newProfile(state: GameState): RobotProfile {
  const num = ++state.team.seq;
  return {
    num, name: TEAM.names[(num - 1) % TEAM.names.length], items: 0, kg: 0, today: { day: state.day, items: 0, kg: 0 },
    ups: {}, spent: 0, post: 'auto',
  };
}

/** Gives an identity to every robot that has none (saves from before the crew): placed ones, then those in stock. */
export function ensureTeam(state: GameState): void {
  for (const m of robotDocks(state)) m.bot ??= newProfile(state);
  const stock = state.inventory.robot ?? 0, pool = state.team.pool;
  while (pool.length < stock) pool.push(newProfile(state));
  if (pool.length > stock) pool.length = stock;
}

export function profileOf(state: GameState, m: MachineState): RobotProfile {
  return (m.bot ??= newProfile(state));
}

/** The robot taken out of stock: the most experienced one. */
export function takeFromPool(state: GameState): RobotProfile {
  const pool = state.team.pool;
  if (pool.length === 0) return newProfile(state);
  return pool.splice(pool.reduce((b, p, i) => (p.items > pool[b].items ? i : b), 0), 1)[0];
}

/** The robot in stock a sale would take: the one with the least paid for it, then the least experienced. */
export function robotToSell(state: GameState): RobotProfile | null {
  return state.team.pool.reduce<RobotProfile | null>(
    (b, p) => (!b || p.spent < b.spent || (p.spent === b.spent && p.items < b.items) ? p : b), null);
}

/** What the upgrades of the robot sold next pay back. */
export function upgradeRefund(state: GameState): number {
  return Math.round((robotToSell(state)?.spent ?? 0) * TEAM.upgradeResale);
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

export const tierOf = (p: RobotProfile | undefined, id: RobotUpgradeId): number => p?.ups[id] ?? 0;

export function tiersFitted(p: RobotProfile | undefined): number {
  return p ? ROBOT_UPGRADES.reduce((a, u) => a + tierOf(p, u.id), 0) : 0;
}

/** Upgrade slots earned and not used yet: one per level gained. */
export function freeSlots(p: RobotProfile): number {
  return Math.max(0, levelOf(p) - 1 - tiersFitted(p));
}

export function upgradePrice(p: RobotProfile, id: RobotUpgradeId): number | null {
  return ROBOT_UPGRADES.find((u) => u.id === id)!.prices[tierOf(p, id)] ?? null;
}

/** Fits an upgrade on a placed robot. False if it has no free slot, or there is no money. */
export function upgradeRobot(state: GameState, machineId: string, id: RobotUpgradeId): boolean {
  const m = robotDocks(state).find((x) => x.id === machineId);
  if (!m || (state.phase !== 'work' && state.phase !== 'evening')) return false;
  const p = profileOf(state, m), price = upgradePrice(p, id);
  if (price === null || freeSlots(p) <= 0 || state.money < price) return false;
  state.money -= price;
  p.spent += price;
  p.ups[id] = tierOf(p, id) + 1;
  return true;
}

/** Counts an item sorted by a robot. True if it just reached a new level. */
export function recordSorted(state: GameState, m: MachineState, kg: number): boolean {
  const p = profileOf(state, m), before = levelOf(p);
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

// --- What a robot can do ---

export interface RobotStats {
  speed: number;
  accel: number;
  turnRate: number;
  pickS: number;
  dropS: number;
  maxMassKg: number;
  workRadius: number;
  /** Items its basket holds, on top of the one in its gripper. */
  basket: number;
  /** Takes items out of the clients' containers. */
  crane: boolean;
}

export function robotStats(state: GameState, m: MachineState): RobotStats {
  const p = m.bot, mode = TEAM.modes[state.team.mode].speed;
  const drive = (1 + TEAM.motorStep * tierOf(p, 'motor')) * mode;
  return {
    speed: ROBOT.speed * drive, accel: ROBOT.accel * drive, turnRate: ROBOT.turnRate * drive,
    pickS: ROBOT.pickS / mode, dropS: ROBOT.dropS / mode,
    maxMassKg: TEAM.liftKg[tierOf(p, 'lift')], workRadius: TEAM.antennaM[tierOf(p, 'antenna')],
    basket: tierOf(p, 'basket'),
    crane: tierOf(p, 'crane') > 0,
  };
}

/** Posts this robot can be sent to. */
export function postsFor(state: GameState, m: MachineState): RobotPost[] {
  return ROBOT_POSTS.filter((p) => (p !== 'dock2' || dockCount(state) > 1) && (p !== 'pads' || tierOf(m.bot, 'crane') > 0));
}

/** Middle of the robot's work area: its post, or its own dock (`home`). */
export function workCenter(state: GameState, m: MachineState, home: { x: number; z: number }): { x: number; z: number } {
  const post = m.bot?.post ?? 'auto';
  if (!postsFor(state, m).includes(post)) return home;
  return post === 'dock1' ? DOCKS[0].zone : post === 'dock2' ? DOCKS[1].zone : post === 'pads' ? TEAM.padsCenter : home;
}

/** Electricity and upkeep of a placed robot (€ per day). */
export function robotUpkeep(state: GameState, m: MachineState): number {
  return (MACHINES.robot.dailyCost + TEAM.upkeepPerTier * tiersFitted(m.bot)) * TEAM.modes[state.team.mode].upkeep;
}
