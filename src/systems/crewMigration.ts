import { noFocus, type RobotFocus, type RobotJob } from '../data/robots';
import { TEAM } from '../data/team';
import type { GameState, RobotProfile } from '../state/gameState';

/**
 * Saves from before the garage (GDD § 8.7): a robot was the charging dock the player placed, or kept in the inventory,
 * with a filter ('all', 'metals', 'waste') and a post ('auto', 'dock1', 'dock2', 'pads'). Pure.
 */

type OldProfile = Omit<RobotProfile, 'id' | 'job' | 'focus'> & { post?: string; filter?: string };
interface OldDock { kind: string; filter?: string; bot?: OldProfile }

/** A new robot's identity. */
export function newRobot(state: GameState): RobotProfile {
  const num = ++state.team.seq;
  return {
    id: `r${num}`, num, name: TEAM.names[(num - 1) % TEAM.names.length], items: 0, kg: 0, today: { day: state.day, items: 0, kg: 0 },
    ups: {}, spent: 0, job: 'all', focus: noFocus(),
  };
}

/** The old filter and post as a job, and a focus when both were set. */
function ordersOf(filter = 'all', post = 'auto'): { job: RobotJob; focus: RobotFocus } {
  if (post === 'auto') return { job: filter as RobotJob, focus: noFocus() };
  return { job: post as RobotJob, focus: { mats: filter === 'metals' ? ['steel', 'aluminium', 'copper'] : filter === 'waste' ? ['waste'] : [], items: [] } };
}

/** Every dock, placed or in stock, becomes a robot at work: same number, name, experience, upgrades and orders. */
export function adoptOldRobots(state: GameState): void {
  const machines = state.machines as unknown as OldDock[];
  const inventory = state.inventory as Record<string, number | undefined>;
  const team = state.team as GameState['team'] & { pool?: OldProfile[] };
  const adopt = (old: OldProfile | undefined, filter?: string) => {
    if (!old) return void team.robots.push(newRobot(state));
    const { post, filter: kept, ...p } = old;
    team.robots.push({ ...p, id: `r${p.num}`, ...ordersOf(filter ?? kept, post) });
  };
  for (const m of machines) if (m.kind === 'robot') adopt(m.bot, m.filter);
  const pool = team.pool ?? [];
  for (let i = 0; i < (inventory.robot ?? 0); i++) adopt(pool[i]);
  state.machines = state.machines.filter((m) => (m.kind as string) !== 'robot');
  delete inventory.robot;
  delete team.pool;
}
