import type { Item } from '../entities/items';
import { PLAYER_SOUND } from '../data/audio';

/** What a deposit meant for the player. */
export interface HandDeposit {
  /** The player had this item in hand moments ago. */
  own: boolean;
  /** Right deposits in a row (1 = the first), 0 after a mistake. */
  combo: number;
  /** Distance (m) from which it was thrown, 0 if it was dropped. */
  throwM: number;
}

interface LetGo { t: number; x: number; z: number; thrown: boolean }

/**
 * Follows what the player sorts by hand: which deposits are theirs, the combo (right deposits close in time) and
 * the length of the throws. In game time: nothing runs out while the game is paused.
 */
export class HandRun {
  /** Time allowed between two right deposits (s). */
  windowS = 8;
  private time = 0;
  private combo = 0;
  private lastCorrect = -1e9;
  private readonly letGo = new Map<number, LetGo>();

  fixedUpdate(dt: number): void {
    this.time += dt;
    if (this.combo > 0 && this.comboLeft <= 0) this.combo = 0;
    if (this.letGo.size > 64) {
      for (const [id, l] of this.letGo) if (this.time - l.t > PLAYER_SOUND.handledS) this.letGo.delete(id);
    }
  }

  onLetGo(item: Item, thrown: boolean, from: { x: number; z: number }): void {
    this.letGo.set(item.id, { t: this.time, x: from.x, z: from.z, thrown });
  }

  /** A machine or a robot took over: what happens to it next is not the player's doing. */
  forget(id: number): void {
    this.letGo.delete(id);
  }

  deposit(e: { itemId: number; correct: boolean; position: { x: number; z: number } }): HandDeposit {
    const l = this.letGo.get(e.itemId);
    this.letGo.delete(e.itemId);
    if (!l || this.time - l.t > PLAYER_SOUND.handledS) return { own: false, combo: 0, throwM: 0 };
    if (!e.correct) {
      this.combo = 0;
      return { own: true, combo: 0, throwM: 0 };
    }
    this.combo++;
    this.lastCorrect = this.time;
    return { own: true, combo: this.combo, throwM: l.thrown ? Math.hypot(e.position.x - l.x, e.position.z - l.z) : 0 };
  }

  /** Breaking a composite item takes a moment: the combo's time does not run meanwhile. */
  hold(dt: number): void {
    if (this.combo > 0) this.lastCorrect = Math.min(this.time, this.lastCorrect + dt);
  }

  /** A break gives the whole time again, to sort the pieces. */
  refresh(): void {
    if (this.combo > 0) this.lastCorrect = this.time;
  }

  get current(): number {
    return this.combo;
  }

  /** Time left to keep the combo going, 0..1. */
  get comboLeft(): number {
    return Math.max(0, 1 - (this.time - this.lastCorrect) / this.windowS);
  }

  reset(): void {
    this.combo = 0;
    this.lastCorrect = -1e9;
    this.letGo.clear();
  }
}
