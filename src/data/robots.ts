import type { ItemId } from './items';
import type { MaterialId } from './materials';

/**
 * Sorting robots (GDD § 8.7): bought at the shop, they come out of the garage and work on the whole site, with nothing
 * to place. Each one has a job, and may be told to stick to some materials or items (its focus).
 */

/**
 * What a robot does. 'dock1' / 'dock2': clears that unloading dock first, then the rest; 'pads': empties the clients'
 * containers first (telescopic arm needed); 'follow': stays by the player and carries what they throw or point at.
 */
export type RobotJob = 'all' | 'metals' | 'waste' | 'dock1' | 'dock2' | 'pads' | 'follow';
export const ROBOT_JOBS: RobotJob[] = ['all', 'metals', 'waste', 'dock1', 'dock2', 'pads', 'follow'];

/** What a robot sticks to. Both lists empty: whatever its job allows. */
export interface RobotFocus {
  mats: MaterialId[];
  items: ItemId[];
}
export const noFocus = (): RobotFocus => ({ mats: [], items: [] });

export const ROBOT = {
  /** Price (€), electricity and upkeep (€ per day), share of the price paid back when sold. */
  price: 1500,
  dailyCost: 12,
  resale: 0.5,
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
  /** Arm moves (s): reach down and grip, then lift; reach over the container and let go. */
  pickS: 0.9,
  dropS: 0.7,
  /** Height of the gripper while carrying, and above a container when dropping (m). */
  carryHeight: 1.5,
  dropHeight: 1.55,
  /** At a crusher (GDD § 8.5): how far into its hopper it lets go, from where it stands, and how high above the rim (m). */
  crusherReach: 1.3,
  rimClear: 0.08,
  /** An item is picked up only once it lies still (speed, m/s) on or near the ground (center height, m). */
  stillSpeed: 0.3,
  maxItemY: 1.0,
  /** Looks for work this often while idle (s). */
  scanS: 0.5,
  /** An item it could not reach is left alone this long (s). */
  ignoreS: 20,
  /** Route-finding grid step (m; fine enough for the 1.4 m between two bins of a line) and the margin kept around obstacles, on top of the robot's radius (m). */
  gridStep: 0.25,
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
  /** A stand point another robot goes to counts as this much farther (m): they spread along the bin. */
  claimedM: 6,
  /**
   * Straight belts: robots lower their mast and drive under, through the middle; the legs at both ends stand in the
   * way over this length (m). They duck within `duckM` (m) of the belt, and go this much slower.
   */
  belt: { legs: 0.38, duckM: 0.7, slow: 0.7 },
  /** Sees another robot or the player in its way from this far (m, center to center), this wide (m, sideways). */
  seeM: 1.75,
  seeWide: 0.92,
  /** Goes round what stands in its way by veering this much (rad), if there is room `veerM` (m) to that side. */
  veerRad: 0.8,
  veerM: 0.95,
  /** The player in its way: it never passes closer than `touchM` (m); in the only way through, asked after `patienceS`;
   * asked `asks` times for nothing, it slips past, for `passS`. */
  player: { touchM: 0.88, patienceS: 4, asks: 3, passS: 3 },
  /** Waiting in line for a stand point (m), at most this long before it looks for another one (s). */
  queueM: 1.35,
  queueS: 3,
  /** No room to go round: after `detourS` (s) it looks for another way, and after `maxYieldS` goes through a robot. */
  detourS: 0.6,
  maxYieldS: 2.5,
  /** Stuck (no progress for this long, s): it plans its route again, and gives up the task after `maxReplans`. */
  stuckS: 3,
  maxReplans: 3,
  /** Watchdog: at work without moving for this long (s), it drops everything and starts afresh from a free spot. */
  watchdogS: 12,
  /** Nothing to do: it waits near its last work for this long (s), then goes back to the garage. */
  lingerS: 25,
  /** ...aside, at least this far (m) from the containers' stand points and from the other robots. */
  waitClearM: 1.4,
  /** Talking to a robot (E, G): the player looks at a cylinder this big (m), from this far (m). */
  talk: { reach: 4, radius: 0.55, height: 1.75 },
  /** Following the player: stays this close (m), and forgets what they threw or pointed at after this long (s). */
  follow: { nearM: 2.3, farM: 3.4, replanS: 0.6, markS: 90 },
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
    // North-west corner: the garage's building and what is behind it, the pallets north of its forecourt.
    { x0: -30, z0: -30, x1: -22.4, z1: -17.5 },
    { x0: -30, z0: -30, x1: -18.5, z1: -27.05 },
    { x0: 22.5, z0: -30, x1: 30, z1: -22.5 },
  ],
  /**
   * The garage (GDD § 8.7), in the decor's north-west corner, where nothing can be built: a shed open to the east, one
   * bay per robot. `x0`: its back wall, `depth` (along X), `z0`: its north end, `pitch`: width of a bay.
   */
  garage: {
    bays: 8, x0: -24.75, depth: 2.3, z0: -26.95, pitch: 1.17, height: 2.5,
    /** Where a robot parks (x), and where it lines up before backing in. */
    parkX: -23.55, frontX: -21.65,
    /** More robots than bays (saves from before the garage): they sleep in a row on the forecourt. */
    spareX: -19.3,
    /** Backing in (m/s). A new robot: the shutter rolls up for this long (s) before it drives out. */
    backSpeed: 0.9, shutterS: 1.6,
    /** It turns round once and says hello for this long (s). */
    helloS: 1.7,
  },
  colors: { body: 0xf2b632, dark: 0x2a2d31, metal: 0x9aa3ab, eye: 0x6ff7ff },
  /** Light on a robot's chest: its job. */
  jobColors: {
    all: 0x6ff7ff, metals: 0xffb03a, waste: 0xb9a07a, dock1: 0xf2e04a, dock2: 0xf2e04a, pads: 0x4be0a0, follow: 0xff7ad0,
  } as Record<RobotJob, number>,
};

/** What a job allows, by material. */
export function jobTakes(job: RobotJob, material: MaterialId): boolean {
  if (job === 'metals') return material !== 'waste';
  return job === 'waste' ? material === 'waste' : true;
}
