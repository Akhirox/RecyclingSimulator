import { SAVE } from '../data/economy';
import { serializeState, deserializeState, type GameState } from './gameState';

/** localStorage save (GDD § 11). Saved at the end of each day. */
export function saveGame(state: GameState): void {
  try {
    localStorage.setItem(SAVE.key, serializeState(state));
  } catch (e) {
    console.warn('Save failed', e);
  }
}

export function loadGame(): GameState | null {
  try {
    const raw = localStorage.getItem(SAVE.key);
    return raw ? deserializeState(raw) : null;
  } catch (e) {
    console.warn('Load failed', e);
    return null;
  }
}

export function clearSave(): void {
  localStorage.removeItem(SAVE.key);
}
