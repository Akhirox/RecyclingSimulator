import type { MaterialId } from './materials';

/**
 * Sorting robots (GDD § 8.7): a robot is bought like a machine, as its charging dock. Placed in the yard, the dock
 * sends out a small wheeled robot that picks up loose items around it and carries each one to its container.
 */

/** What a robot picks up (E on its dock cycles through these). */
export type RobotFilter = 'all' | 'metals' | 'waste';
export const ROBOT_FILTERS: RobotFilter[] = ['all', 'metals', 'waste'];

export function robotTakes(filter: RobotFilter, material: MaterialId): boolean {
  if (filter === 'all') return true;
  return filter === 'waste' ? material === 'waste' : material !== 'waste';
}

export const ROBOT = {
  /** Body: a cylinder this wide (radius, m) and tall, for collisions with the player and items. */
  radius: 0.45,
  height: 1.25,
  /** Driving: top speed (m/s), acceleration (m/s²), turn rate (rad/s). Past `turnInPlaceRad` off course it stops to turn. */
  speed: 2.2,
  accel: 2.5,
  turnRate: 3.5,
  turnInPlaceRad: 1.0,
  /** The arm: horizontal reach from the robot's center (m) to pick up or drop an item. */
  reach: 1.45,
  /** It leaves heavier items to the player (who carries up to 40 kg). */
  maxMassKg: 30,
  /** Works within this distance (m) of its dock. */
  workRadius: 12,
  /** Arm moves (s): reach down and grip, then lift; reach over the container and let go. */
  pickS: 0.9,
  dropS: 0.7,
  /** Height of the gripper while carrying, and above a container when dropping (m). */
  carryHeight: 1.5,
  dropHeight: 1.55,
  /** An item is picked up only once it lies still (speed, m/s) on or near the ground (center height, m). */
  stillSpeed: 0.3,
  maxItemY: 1.0,
  /** Looks for work this often while idle (s). */
  scanS: 0.5,
  /** An item it could not reach is left alone this long (s). */
  ignoreS: 20,
  /** Route-finding grid step (m) and the margin kept around obstacles, on top of the robot's radius (m). */
  gridStep: 0.5,
  clearance: 0.1,
  /**
   * By a bin: its center stands this far (m) out from the bin's kerb, and the drop is this far inside its wall (within
   * the arm's reach).
   */
  standOff: 0.6,
  binInset: 0.5,
  /** Landfill: it stands this far (m) on the yard side of the rail and drops this far over the pit. */
  landfillStand: 0.65,
  landfillDrop: 0.7,
  /** Stand points along a bin's long sides (m from its middle, along its length). */
  binStandsAlong: [-1.2, 0, 1.2],
  /** Stand points along the landfill's opening (m from its middle). */
  landfillStandsAlong: [-2.2, -1.1, 0, 1.1, 2.2],
  /** It waits for the player standing in its way closer than this (m), and for a robot with a smaller number. */
  yieldM: 1.1,
  /** Stuck (no progress for this long, s): it plans its route again, and gives up the task after `maxReplans`. */
  stuckS: 3,
  maxReplans: 3,
  /**
   * Another robot in the way: after `detourS` of waiting it looks for a way around it (the one with the larger number
   * first), and after `maxYieldS` it goes through.
   */
  detourS: 0.6,
  maxYieldS: 4,
  /**
   * Where robots never drive: the vehicles' bays (they would be run over), the drop-off pads, the road and office,
   * the landfill, the decor corners. Rectangles in world space, x0 < x1, z0 < z1.
   */
  noGo: [
    { x0: -30, z0: 12.5, x1: 30, z1: 30 },
    { x0: -5.5, z0: 2.3, x1: 5.5, z1: 12.5 },
    { x0: -17, z0: 0.8, x1: -5.5, z1: 12.5 },
    // The landfill, up to its rail's yard face (robots drop waste over the opening from there).
    { x0: -21.8, z0: -15.2, x1: -12.85, z1: -4.8 },
    { x0: -30, z0: -30, x1: -18.5, z1: -17.5 },
    { x0: 22.5, z0: -30, x1: 30, z1: -22.5 },
  ],
  /** Dock: a charging pad the robot parks on, with a post at its back (local +X) holding its status screen. */
  dock: { size: 1.4, padHeight: 0.06, post: 0.3, postHeight: 1.5 },
  colors: { body: 0xf2b632, dark: 0x2a2d31, metal: 0x9aa3ab, eye: 0x6ff7ff, pad: 0x3d4247, stripe: 0xf2b632 },
};
