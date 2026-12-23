import { MOUSE_FILTER } from '../data/player';

/**
 * While the pointer is locked, Chrome on Windows now and then reports one huge movement that no hand made (it puts the
 * hidden cursor back in the middle of the window), and the view jumps. Such a lone spike is dropped; a real flick
 * ramps up, or goes on in the next events.
 */
export class MouseFilter {
  /** Spikes dropped so far (debug panel). */
  dropped = 0;
  private last = 0;
  private lastT = -1e9;
  private pending: { dx: number; dy: number; t: number } | null = null;

  /** One mouse event at `t` (ms): the movement to apply. */
  push(dx: number, dy: number, t: number): { dx: number; dy: number } {
    const F = MOUSE_FILTER, size = Math.hypot(dx, dy);
    const p = this.pending;
    if (p) {
      this.pending = null;
      // The same way again right after: it was a real flick, applied now.
      const same = dx * p.dx + dy * p.dy > 0 && size > Math.hypot(p.dx, p.dy) * F.confirmShare && t - p.t < F.confirmMs;
      if (same) {
        this.last = size;
        this.lastT = t;
        return { dx: dx + p.dx, dy: dy + p.dy };
      }
      this.dropped++;
      // The spike often comes back the other way: both are dropped.
      if (dx * p.dx + dy * p.dy < 0 && size > F.minPx) {
        this.dropped++;
        return { dx: 0, dy: 0 };
      }
    }
    // Movement piles up between two events: what matters is the speed.
    const gap = Math.min(Math.max(t - this.lastT, F.minGapMs), F.maxGapMs);
    if (size > F.minPx && size / gap > F.maxPxPerMs && size > this.last * F.jumpFactor) {
      this.pending = { dx, dy, t };
      return { dx: 0, dy: 0 };
    }
    this.last = size;
    this.lastT = t;
    return { dx, dy };
  }

  reset(): void {
    this.pending = null;
    this.last = 0;
    this.lastT = -1e9;
  }
}
