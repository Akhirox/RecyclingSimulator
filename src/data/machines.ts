import type { MaterialId } from './materials';

/**
 * Sorting line (GDD § 8.5): modular conveyor pieces and separators, bought at the shop and placed like the bins.
 *
 * Every piece is laid out in its own frame: the flow goes along local +X, local +Z is the right-hand side of the flow
 * (seen from above), the center (x, z) is the middle of the belt. All belts run at the same height, so pieces placed
 * end to end hand items over without a drop. Items are moved by a velocity field over each belt (see
 * systems/machines.ts), not by friction: the belt surfaces themselves are frictionless.
 */

export type MachineKind = 'receiver' | 'feeder' | 'belt' | 'corner' | 'magnet' | 'sorter' | 'robot';

export interface MachineDef {
  kind: MachineKind;
  /** Price (€) of each unit; any number can be bought. */
  price: number;
  /** Electricity and upkeep (€ per day), billed at the evening report. */
  dailyCost: number;
  /** Length along the flow (m). */
  length: number;
  /**
   * Footprint across the flow, from the belt's center line (m): toward the left (−Z) and the right (+Z) when the
   * piece is not mirrored. Separators have their eject chute on the right.
   */
  left: number;
  right: number;
  /** Whether it can be mirrored (G while placing it): corners turn the other way, separators eject on the left. */
  mirrorable: boolean;
}

export const MACHINES: Record<MachineKind, MachineDef> = {
  // Receiving floor: covers the unloading zone (vehicles dump onto it), funnels into one belt's width and climbs to the
  // line's height. Only one spot: the unloading zone, flow toward the yard (−Z). See LINE.receiver.
  receiver: { kind: 'receiver', price: 1200, dailyCost: 10, length: 13.4, left: 4.5, right: 4.5, mirrorable: false },
  feeder: { kind: 'feeder', price: 350, dailyCost: 4, length: 6, left: 1.35, right: 1.35, mirrorable: false },
  belt: { kind: 'belt', price: 60, dailyCost: 1, length: 3, left: 0.8, right: 0.8, mirrorable: false },
  // A quarter circle of radius LINE.cornerRadius: from its input (middle of the back edge) to its output on the right.
  corner: { kind: 'corner', price: 90, dailyCost: 1, length: 2.4, left: 0.8, right: 1.6, mirrorable: true },
  // Separators: their housing stands on posts 1.25 m left of the center line, clear of items riding on the rails.
  magnet: { kind: 'magnet', price: 600, dailyCost: 5, length: 3, left: 1.35, right: 1.8, mirrorable: true },
  sorter: { kind: 'sorter', price: 1200, dailyCost: 8, length: 3, left: 1.35, right: 1.8, mirrorable: true },
  // Sorting robot (GDD § 8.7): its dock, a charging pad; the robot drives out from it (see data/robots.ts).
  robot: { kind: 'robot', price: 1500, dailyCost: 12, length: 1.4, left: 0.7, right: 0.7, mirrorable: false },
};

/** The sorting line's pieces, in the shop's order. */
export const LINE_ORDER: MachineKind[] = ['receiver', 'feeder', 'belt', 'corner', 'magnet', 'sorter'];
/** Robots, in the shop's order. */
export const ROBOT_ORDER: MachineKind[] = ['robot'];
/** Inventory order: hotbar slot i holds MACHINE_ORDER[i]. */
export const MACHINE_ORDER: MachineKind[] = [...LINE_ORDER, ...ROBOT_ORDER];

/** Pieces of the sorting line (belts and separators), as opposed to robots' docks. */
export function isLinePiece(kind: MachineKind): boolean {
  return kind !== 'robot';
}

/** What the optical sorter can be set to eject, in the order E cycles through. */
export const SORTER_TARGETS: MaterialId[] = ['steel', 'aluminium', 'copper', 'waste'];

export const LINE = {
  /** Height of every belt's surface (m), above the bins' rim (0.8 m) so the chutes can drop into a bin. */
  beltHeight: 1.1,
  /** Width of the moving belt (m); the frame is `MACHINES.belt.left + right` wide. */
  beltWidth: 1.2,
  /**
   * Radius of a corner's center line (m). Long items (a 1.8 m sofa) turn with the flow; a tighter curve swings their
   * ends into the rails.
   */
  cornerRadius: 1.6,
  /** Belt speed (m/s). */
  speed: 0.9,
  /**
   * Velocity field: each physics step, the item's velocity along the flow moves this fraction of the way to the belt
   * speed, and its sideways velocity this fraction of the way to the centering speed.
   */
  alongBlend: 0.5,
  lateralBlend: 0.2,
  /** Yaw: on a corner, the item's turn rate eases to the flow's this fast; elsewhere its spin fades this fast. */
  turnBlend: 0.3,
  spinBlend: 0.05,
  /**
   * Straight pieces: a long item (longest side over `alignMinLength`, clearly longer than wide) turns to lie along the
   * flow, like against a real belt's side guides, at `alignGain` × its angle (rad/s), at most `alignMaxRate`.
   */
  alignMinLength: 0.9,
  alignGain: 2,
  alignMaxRate: 1.2,
  /** Separators: a low lip along the chute side keeps jostled items on the belt; ejected ones jump over it. */
  lipHeight: 0.06,
  /** Posts of the separators' housing, from the center line (m, on the side opposite the chute). */
  postOffset: 1.25,
  /** Centering: sideways speed (m/s) per meter off the center line, capped. */
  centering: 1.6,
  maxCenteringSpeed: 0.5,
  /** An item is carried while its center is over the belt (± this margin, m) and this high above the surface (m). */
  margin: 0.15,
  minAbove: -0.25,
  maxAbove: 1.3,
  /** Low rails along the belts (m above the surface), not on a separator's eject side. */
  railHeight: 0.22,
  /** Feeder: flat mouth at ground level (m along the flow), then the incline up to the belt height. */
  feederMouth: 1.6,
  /** Width of the feeder's mouth, between its walls (m): wider than the longest item (2 m), which can't wedge across. */
  feederMouthWidth: 2.4,
  feederWallHeight: 0.6,
  /**
   * Leveling bar across the bottom of the incline, this high above the belt (m): what is piled higher waits in the
   * mouth, so the line carries one layer. Higher than any item's smallest side (a sofa: 0.8 m) so everything can pass.
   */
  levelerHeight: 0.95,
  levelerAt: 0.5,
  /**
   * Receiving floor (u from its back edge): a slow moving floor at `floorHeight` under the unloading zone, then a
   * funnel whose walls close in to the feeder's width while the floor speeds up to the belt speed (items spread out
   * along the flow as they squeeze together), then an incline up to the belt height with a leveling bar.
   */
  receiver: {
    floorLength: 7.6,
    funnelLength: 2.4,
    floorWidth: 8.6,
    floorHeight: 0.15,
    floorSpeed: 0.35,
    /** Sideways drift toward the middle on the floor, as a share of the floor speed at the edge. */
    floorDrift: 0.25,
    /** Items close in a bit faster than the funnel's walls (1 = exactly as fast). */
    funnelSqueeze: 1.3,
    sideWallHeight: 0.45,
    /**
     * Level sensor: with this many items or more in the funnel and on the incline, the floor stops; it starts again
     * once they are down to `resumeAt`. The line gets a steady trickle instead of a wave that spills off the belt.
     */
    throatCap: 4,
    resumeAt: 2,
    /**
     * Overflow gates (E on the floor): openings at the front end of both side walls. With them open, a full funnel no
     * longer stops the floor: the last `overflowLength` m of floor push their items sideways (`overflowPush` m/s, the
     * floor creeping forward at `overflowCreep`) and out through the gates, thrown clear of the floor
     * (`overflowThrow`, `overflowLift` m/s) onto the ground beside it, where robots pick them up.
     */
    overflowLength: 1.8,
    overflowPush: 1.4,
    overflowCreep: 0.03,
    /** With the gates open, what isn't metal goes on toward the funnel this fast (m/s), gathered in the middle. */
    overflowWasteSpeed: 0.15,
    overflowThrow: 2.0,
    overflowLift: 0.9,
    /** How long (s) a thrown item is left alone by the floor. */
    overflowFreeS: 1.2,
  },
  /**
   * Incline (feeder and receiver): items close in toward the middle as they climb, to at most this far off the
   * center line at the top, so they enter the next belt between its rails.
   */
  inclineTopHalf: 0.35,
  /** Separators: items are ejected when their center is within ± this (m) of the piece's middle. */
  ejectZone: 0.6,
  /** Eject velocity (m/s): sideways toward the chute and upwards. */
  ejectSide: 2.6,
  ejectUp: 1.2,
  /**
   * The push goes on each step (a magnet pulling, an air jet blowing) until the item's center is this far (m) past the
   * belt's edge, for at most `ejectMaxS`: neighbours on the belt can't hold it back.
   */
  ejectClear: 0.35,
  ejectMaxS: 0.7,
  /** After an eject, the belts leave the item alone this long (s). */
  ejectFreeS: 1.0,
  /**
   * Chute: from the belt's edge down to the footprint's edge, this high at its lip (m). High enough above a bin's rim
   * (0.8 m) for items to clear the wall of a bin placed against the machine.
   */
  chuteLipHeight: 1.0,
  /**
   * The chute's lip overhangs its footprint by this much (m), above a bin's kerb and wall: items drop well inside the
   * bin. Bins may stand under it; other machines and the shelter's posts may not.
   */
  chuteOverhang: 0.45,
  /** Height of the magnet / camera housing's underside above the belt (m). */
  hoodClearance: 1.2,
  /** Jam guard: an item carried but moving less than this (m) along the flow in `jamWindowS` gets a nudge. */
  jamWindowS: 1.6,
  jamMinMove: 0.12,
  jamHopSpeed: 1.6,
  /** Each failed nudge in a row hops harder, by this share, up to `jamHopMax` (m/s: clears the rails). */
  jamHopGrowth: 0.4,
  jamHopMax: 3.2,
  jamSpin: 3,
  /**
   * Still stuck after this many nudges in a row (a heap of furniture tangled at the feeder's mouth): the item passes
   * through the other items for `jamGhostS` and slides out of the heap. Overlaps left afterwards part gently.
   */
  jamGhostAfter: 2,
  jamGhostS: 1.5,
  /** Magnetic snap when placing: a piece's input is pulled onto another's output closer than this (m). */
  snapDistance: 1.2,
  /** Share of the price paid back when a machine in the inventory is sold. */
  resaleFactor: 0.5,
  /**
   * Machines may reach the landfill's rail (x of its yard-side face), so that a line can end over the pit:
   * the landfill's no-build area is cut back to it for them.
   */
  landfillEdgeX: -12.85,
  /**
   * Over the landfill's opening (and only there: elsewhere its rail stands in the way), a piece may overhang the pit
   * by up to this much (m), so that a line of 3 m belts can end over it without being aligned to the centimeter.
   */
  landfillOverhang: 1.5,
  colors: {
    frame: 0x3e6d8c,
    belt: 0x24272b,
    rail: 0xc9ced3,
    leg: 0x5a6168,
    magnet: 0x2f4a8a,
    hood: 0xd8d2c4,
    chute: 0xa7adb3,
    feeder: 0xe3b22b,
    roller: 0x8d949b,
  },
};
