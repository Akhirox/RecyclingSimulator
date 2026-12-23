import type { DepositResult } from '../systems/containers';
import type { FindId } from '../data/finds';

/** Minimal typed event bus. */
export type Listener<T> = (payload: T) => void;

export class EventBus<Events extends Record<string, unknown>> {
  private listeners = new Map<keyof Events, Set<Listener<never>>>();

  on<K extends keyof Events>(type: K, fn: Listener<Events[K]>): () => void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn as Listener<never>);
    return () => set.delete(fn as Listener<never>);
  }

  emit<K extends keyof Events>(type: K, payload: Events[K]): void {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const fn of set) (fn as Listener<Events[K]>)(payload);
  }
}

/** Game-wide events. Extended as features land. */
export type GameEvents = {
  pointerLockChanged: { locked: boolean };
  /** An item was counted in a bin or the landfill and removed from the world. */
  itemDeposited: DepositResult & { itemId: number; position: { x: number; y: number; z: number } };
  /** A rare find fell into a container: damaged, sold for a part of its value (GDD § 5.5). */
  findDamaged: { id: FindId; position: { x: number; y: number; z: number } };
  /** An item landed in a full bin (or a full landfill) and was refused. */
  containerFull: { containerId: string; position: { x: number; y: number; z: number } };
};
