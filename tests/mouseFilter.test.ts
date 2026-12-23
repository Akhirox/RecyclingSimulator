import { describe, expect, it } from 'vitest';
import { MouseFilter } from '../src/core/mouseFilter';

const run = (events: [number, number][]) => {
  const f = new MouseFilter();
  let x = 0;
  for (const [dx, t] of events) x += f.push(dx, 0, t).dx;
  return { x, dropped: f.dropped };
};

describe('mouse filter', () => {
  it('drops a lone spike in a calm movement', () => {
    expect(run([[4, 0], [5, 16], [640, 32], [5, 48], [4, 64]])).toEqual({ x: 18, dropped: 1 });
  });
  it('drops a spike and its way back', () => {
    expect(run([[4, 0], [-700, 16], [690, 32], [4, 48]])).toEqual({ x: 8, dropped: 2 });
  });
  it('keeps every pixel of a fast flick', () => {
    const flick: [number, number][] = [[5, 0], [40, 16], [120, 32], [260, 48], [300, 64], [180, 80], [30, 96]];
    expect(run(flick)).toEqual({ x: 935, dropped: 0 });
  });
  it('keeps a brutal flick that starts at once, with a small delay', () => {
    expect(run([[2, 0], [320, 16], [340, 32], [100, 48]])).toEqual({ x: 762, dropped: 0 });
  });
  it('keeps what piled up while the picture was stuck', () => {
    expect(run([[10, 0], [350, 200], [10, 216]])).toEqual({ x: 370, dropped: 0 });
  });
});
