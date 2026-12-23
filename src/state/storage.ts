import { SAVE } from '../data/economy';
import { serializeState, deserializeState, type GameState } from './gameState';

/** The dev mode's game has its own save: it never touches the real one. */
const keyOf = (sandbox: boolean) => (sandbox ? SAVE.devKey : SAVE.key);

/** localStorage save (GDD § 11). Saved at the end of each day. */
export function saveGame(state: GameState): void {
  try {
    localStorage.setItem(keyOf(state.sandbox), serializeState(state));
  } catch (e) {
    console.warn('Save failed', e);
  }
}

export function loadGame(sandbox = false): GameState | null {
  try {
    const raw = localStorage.getItem(keyOf(sandbox));
    return raw ? deserializeState(raw) : null;
  } catch (e) {
    console.warn('Load failed', e);
    return null;
  }
}

export function clearSave(sandbox = false): void {
  localStorage.removeItem(keyOf(sandbox));
}
