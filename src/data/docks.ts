import { WORLD, type Rect } from './world';

/**
 * Unloading docks (GDD § 8.8): the yellow zones vehicles reverse up to and dump on. The first one is there from the
 * start; the second is an expansion (shop: 'dock2'), in the east of the yard. All the docks' vehicles share the
 * one-way site road (entities/siteRoads.ts keeps them apart).
 */

/** World rectangle, x0 < x1, z0 < z1. */
interface Area { x0: number; z0: number; x1: number; z1: number }

export interface DockDef {
  zone: Rect;
  /** Nothing can be placed here once the dock is open: the zone and its vehicle bay. */
  noBuild: Area;
  /** Robots never drive here: the vehicle bay. */
  noGo: Area;
}

const Z1 = WORLD.unloadingZone;

export const DOCKS: DockDef[] = [
  // The first dock's areas are part of WORLD.layout.noBuild and ROBOT.noGo.
  { zone: Z1, noBuild: { x0: -5.5, z0: -7, x1: 5.5, z1: 12.5 }, noGo: { x0: -5.5, z0: 2.3, x1: 5.5, z1: 12.5 } },
  // Its bay starts reversing right where the entry bend ends; the zone ends far enough from the entry road.
  {
    zone: { x: 23, z: 0, w: Z1.w, d: Z1.d },
    noBuild: { x0: 17.5, z0: -5, x1: 28.5, z1: 12.5 }, noGo: { x0: 17.5, z0: 4.3, x1: 28.5, z1: 12.5 },
  },
];

/** The skip for non-recyclable waste delivered with the second dock (the landfill is at the other end of the yard). */
export const WASTE_SKIP = {
  capacityKg: 1000,
  /** Hauled away by an outside firm: €/kg, dearer than the landfill, but it neither fills it nor adds impact. */
  haulPerKg: 0.12,
  /** Where it goes when the dock opens (or the nearest free spot). */
  near: { x: 15, z: -0.5 },
};

/** Collection contract (GDD § 8.8): a truck comes by and sells the full bins. */
export const COLLECTION = {
  /** The truck is called when a bin is at least this full... */
  callAt: 0.85,
  /** ...and takes every bin at least this full. */
  takeAt: 0.5,
  /** The firm's share of the sales. */
  discount: 0.1,
  /** Time stopped on the weighbridge (s). */
  stopS: 3,
  /** No truck called later than this before closing (game minutes). */
  lastBeforeCloseMin: 25,
};

/** Keeping the vehicles apart on the site (entities/siteRoads.ts). */
export const ROADS = {
  /** Reservation grid: cell size, bounds (world x / z) and the margin kept around a vehicle (m). */
  cell: 0.5, x0: -34, x1: 80, z0: -2, z1: 44, margin: 0.4,
  /** Time step (s) used to foresee a route. */
  planDt: 1 / 30,
  /** How often waiting vehicles look at the road again (s). */
  checkS: 0.2,
  /** Gap kept between vehicles rolling up in the queue (m). */
  queueGap: 1.5,
  /** Car with a trailer: the car's rear bumper, the hitch (m from the middle) and the trailer's axle behind the hitch. */
  trailer: { carRear: -0.2, hitch: -0.25, axle: 2.45, width: 1.96 },
};
