import { PHYSICS } from '../data/physics';

export interface LoopCallbacks {
  /** Called at a fixed rate (PHYSICS.fixedDt). */
  fixedUpdate(dt: number): void;
  /** Called once per rendered frame. `alpha` ∈ [0,1] interpolates between the last two fixed steps. */
  render(frameDt: number, alpha: number): void;
}

/** Fixed-timestep loop with an accumulator, decoupled from the render rate. */
export class GameLoop {
  private accumulator = 0;
  private last = 0;
  private running = false;

  constructor(private readonly cb: LoopCallbacks) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  private frame = (now: number): void => {
    if (!this.running) return;
    const dt = PHYSICS.fixedDt;
    // Clamp to avoid a huge catch-up after a tab switch.
    const frameDt = Math.min((now - this.last) / 1000, dt * PHYSICS.maxSubSteps);
    this.last = now;
    this.accumulator += frameDt;
    while (this.accumulator >= dt) {
      this.cb.fixedUpdate(dt);
      this.accumulator -= dt;
    }
    this.cb.render(frameDt, this.accumulator / dt);
    requestAnimationFrame(this.frame);
  };
}
