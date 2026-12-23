/** Display case of the rare finds (GDD § 5.5), against the west side of the office, under its own canopy. */
export const SHOWCASE = {
  x: 8.62, z: 23.05, yaw: -Math.PI / 2,
  cols: 4, rows: 4,
  /** Compartment size, depth, boards (m), height of the plinth. */
  cellW: 0.72, cellH: 0.52, depth: 0.6, board: 0.04, bottom: 0.26,
  /** Its corner: paved floor and canopy from the office's wall, height of the roof at the wall side and at the front. */
  corner: { wallX: 8.95, depth: 2.3, width: 3.7, back: 2.62, front: 2.86 },
};
