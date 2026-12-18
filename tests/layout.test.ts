import { describe, it, expect } from 'vitest';
import { createInitialState } from '../src/state/gameState';
import { binFootprint, canPlaceBin, moveBin, snap } from '../src/systems/layout';
import { WORLD } from '../src/data/world';

describe('yard layout (movable bins)', () => {
  it('the default layout is valid', () => {
    const s = createInitialState(1);
    for (const b of s.bins) expect(canPlaceBin(s, b.id, b.x, b.z, b.rot), b.id).toBe(true);
  });

  it('footprint includes the back panel and rotates by quarter turns', () => {
    const b = WORLD.bins;
    const f0 = binFootprint(0, 0, 0);
    expect(f0.x1 - f0.x0).toBeCloseTo(b.length + b.backPanel.thickness);
    expect(f0.z1 - f0.z0).toBeCloseTo(b.width);
    expect(f0.x1).toBeCloseTo(b.length / 2 + b.backPanel.thickness);
    const f1 = binFootprint(0, 0, 1);
    expect(f1.x1 - f1.x0).toBeCloseTo(b.width);
    expect(f1.z1 - f1.z0).toBeCloseTo(b.length + b.backPanel.thickness);
    // One quarter turn: local +X (the panel) goes to world −Z.
    expect(f1.z0).toBeCloseTo(-(b.length / 2 + b.backPanel.thickness));
  });

  it('refuses overlaps, reserved areas and out of bounds; accepts side by side', () => {
    const s = createInitialState(1);
    const [a, bb] = s.bins;
    expect(canPlaceBin(s, a.id, bb.x, bb.z, 0)).toBe(false); // on another bin
    expect(canPlaceBin(s, a.id, 0, -2, 0)).toBe(false); // unloading zone
    expect(canPlaceBin(s, a.id, -17, -10, 0)).toBe(false); // landfill
    expect(canPlaceBin(s, a.id, 12, 20, 0)).toBe(false); // office / site road
    expect(canPlaceBin(s, a.id, 29, 0, 0)).toBe(false); // outside
    expect(canPlaceBin(s, a.id, 15, -3.8 + WORLD.bins.width, 0)).toBe(true); // touching the last bin
    expect(canPlaceBin(s, a.id, 20, 5, 2)).toBe(true);
  });

  it('moveBin keeps the contents and normalizes the rotation', () => {
    const s = createInitialState(1);
    const b = s.bins[2];
    b.contents.copper = 42;
    expect(moveBin(s, b.id, 20, -5, -1)).toBe(true);
    expect(b).toMatchObject({ x: 20, z: -5, rot: 3 });
    expect(b.contents.copper).toBe(42);
    expect(moveBin(s, b.id, 0, 0, 0)).toBe(false);
    expect(b.x).toBe(20);
    expect(snap(1.26)).toBe(1.5);
  });
});
