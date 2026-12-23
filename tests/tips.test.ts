import { describe, expect, it } from 'vitest';
import { createInitialState } from '../src/state/gameState';
import { beginDay } from '../src/systems/day';
import { takeTip, type TipContext } from '../src/systems/tips';
import { TIP_ORDER } from '../src/data/tips';
import { fr } from '../src/i18n/fr';

const calm: TipContext = { heldKg: 0, findNear: false, compositeNear: false, items: 0, wasteKg: 0, zoneKg: [0] };

describe('tips', () => {
  it('come once each, when their subject shows up', () => {
    const s = createInitialState(1);
    beginDay(s);
    s.contracts.offers = [];
    expect(takeTip(s, calm)).toBeNull();
    expect(takeTip(s, { ...calm, heldKg: 30 })).toBe('heavy');
    expect(takeTip(s, { ...calm, heldKg: 30 })).toBeNull();
    s.ledger.recycling.errors = 1;
    expect(takeTip(s, { ...calm, findNear: true })).toBe('find');
    expect(takeTip(s, { ...calm, compositeNear: true })).toBe('composite');
    expect(takeTip(s, calm)).toBe('wrongBin');
  });
  it('all have a title and a text', () => {
    for (const id of TIP_ORDER) {
      expect(fr.tips.names[id].length).toBeGreaterThan(3);
      expect(fr.tips.text[id].length).toBeGreaterThan(30);
    }
  });
});
