/**
 * Rapier collision groups: (membership << 16) | filter.
 * The carried item must not collide with its carrier (no jitter, no "standing on what you hold").
 */
const ALL = 0xffff;
export const GROUP_PLAYER = 0x0002;
export const GROUP_HELD = 0x0004;

export const groups = (membership: number, filter: number): number => ((membership & ALL) << 16) | (filter & ALL);

export const DEFAULT_GROUPS = groups(ALL, ALL);
export const PLAYER_GROUPS = groups(GROUP_PLAYER, ALL & ~GROUP_HELD);
export const HELD_GROUPS = groups(GROUP_HELD, ALL & ~GROUP_PLAYER);
