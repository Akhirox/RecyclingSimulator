/**
 * Rapier collision groups: (membership << 16) | filter.
 * The carried item must not collide with its carrier (no jitter, no "standing on what you hold").
 */
const ALL = 0xffff;
export const GROUP_PLAYER = 0x0002;
export const GROUP_HELD = 0x0004;
export const GROUP_ITEM = 0x0001;
/** Walls only the player bumps into (e.g. around the semi-buried bins, so that nobody jumps in). */
export const GROUP_BARRIER = 0x0008;
/** The push broom's head: it touches items only. */
export const GROUP_TOOL = 0x0010;

export const groups = (membership: number, filter: number): number => ((membership & ALL) << 16) | (filter & ALL);

export const DEFAULT_GROUPS = groups(ALL, ALL);
export const PLAYER_GROUPS = groups(GROUP_PLAYER, ALL & ~GROUP_HELD);
export const HELD_GROUPS = groups(GROUP_HELD, ALL & ~GROUP_PLAYER);
export const ITEM_GROUPS = groups(GROUP_ITEM, ALL);
/** An item freed from a jam on a conveyor: it passes through the other items for a moment, not through the rest. */
export const GHOST_ITEM_GROUPS = groups(GROUP_ITEM, ALL & ~GROUP_ITEM);
export const BARRIER_GROUPS = groups(GROUP_BARRIER, GROUP_PLAYER);
export const TOOL_GROUPS = groups(GROUP_TOOL, GROUP_ITEM);
/** Aim rays: everything but the player-only barriers. */
export const AIM_GROUPS = groups(ALL & ~(GROUP_BARRIER | GROUP_TOOL), ALL & ~(GROUP_BARRIER | GROUP_TOOL));
