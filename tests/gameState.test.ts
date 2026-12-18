import { describe, it, expect } from 'vitest';
import { createInitialState, serializeState, deserializeState } from '../src/state/gameState';
import { START } from '../src/data/balance';

describe('GameState', () => {
  it('starts with the GDD starting values', () => {
    const s = createInitialState();
    expect(s.money).toBe(START.money);
    expect(s.landfill.capacityKg).toBe(20_000);
    expect(s.impact).toBe(0);
    expect(s.day).toBe(1);
  });

  it('round-trips through JSON', () => {
    const s = createInitialState();
    s.money = 1234.5;
    s.landfill.usedKg = 300;
    expect(deserializeState(serializeState(s))).toEqual(s);
  });

  it('rejects unknown save versions', () => {
    expect(() => deserializeState('{"version":999}')).toThrow();
  });
});
