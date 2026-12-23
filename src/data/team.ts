import type { MaterialId } from './materials';

/**
 * Managing the robots' crew (GDD § 8.8): each robot gains experience by sorting; each level gives it a slot for an
 * upgrade, bought by the player. The whole crew works in one mode.
 */

export type RobotUpgradeId = 'motor' | 'basket' | 'lift' | 'antenna' | 'crane';

export interface RobotUpgradeDef {
  id: RobotUpgradeId;
  /** Price of each tier (€). */
  prices: number[];
}

export const ROBOT_UPGRADES: RobotUpgradeDef[] = [
  { id: 'motor', prices: [250, 400, 600] },
  { id: 'basket', prices: [700, 1200] },
  { id: 'lift', prices: [300, 500] },
  { id: 'antenna', prices: [200, 350] },
  { id: 'crane', prices: [700] },
];

/** How the crew works: a trade between speed and upkeep. */
export type TeamMode = 'balanced' | 'turbo' | 'eco';
export const TEAM_MODES: TeamMode[] = ['balanced', 'turbo', 'eco'];

/** Where a robot works: around its dock, on an unloading dock, or emptying the containers on the pads. */
export type RobotPost = 'auto' | 'dock1' | 'dock2' | 'pads';
export const ROBOT_POSTS: RobotPost[] = ['auto', 'dock1', 'dock2', 'pads'];

/** Material the whole crew picks up first, or none. */
export type TeamPriority = MaterialId | 'none';

export const TEAM = {
  /** Items sorted (in total) to reach each level, from level 1. */
  levels: [0, 40, 110, 210, 340, 500, 700, 950],
  /** Driving speed, acceleration and turning: × (1 + this × tier). */
  motorStep: 0.25,
  /**
   * Basket on its back: one more item per trip and per tier. Only items of the same material, within `rangeM` (m) of
   * the one it just picked up, up to `maxKg` in all.
   */
  basket: { rangeM: 5, maxKg: 45, x: -0.3, y: 0.62, stackY: 0.26, moveS: 0.3 },
  /** Heaviest item (kg) and work radius (m) per tier (tier 0: ROBOT.maxMassKg, ROBOT.workRadius). */
  liftKg: [30, 40, 60],
  antennaM: [12, 17, 24],
  /** Upkeep added per upgrade tier fitted (€/day). */
  upkeepPerTier: 1,
  modes: {
    balanced: { speed: 1, upkeep: 1 },
    turbo: { speed: 1.25, upkeep: 2 },
    eco: { speed: 0.8, upkeep: 0.5 },
  } as Record<TeamMode, { speed: number; upkeep: number }>,
  /** Share of the upgrades' price paid back when a robot is sold. */
  upgradeResale: 0.5,
  nameMaxLength: 12,
  /** Telescopic arm (crane): highest item it takes out of a container (center height, m). */
  craneMaxY: 2.2,
  /** ...and how far it stretches from the shoulder (m). */
  craneReach: 5.4,
  /** Pad containers: the robot stands this far (m) from the container's yard-side end. */
  padStand: 1.0,
  /** Working on the pads: the middle of its work area. */
  padsCenter: { x: -11, z: 0 },
  /** Pennant on a mast at the robot's back (robot frame, m); its color changes every two levels. */
  badge: {
    x: -0.42, y: 0.55, z: -0.28, mast: 1.0, mastPerAntenna: 0.35, width: 0.5, height: 0.22,
    basket: { w: 0.36, d: 0.6, h: 0.24 },
    colors: [
      { back: '#e9ecef', ink: '#1c1d20' }, { back: '#3f8fd6', ink: '#ffffff' },
      { back: '#8a4fd0', ink: '#ffffff' }, { back: '#e0a21b', ink: '#1c1d20' },
    ],
  },
  /** Names given to new robots, in turn. */
  names: ['Boulon', 'Rivet', 'Pixel', 'Écrou', 'Turbo', 'Zinc', 'Bidule', 'Cosmo', 'Vis', 'Radar', 'Piston', 'Nougat', 'Ressort', 'Diode', 'Tôle', 'Gizmo'],
};
