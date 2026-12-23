import { MouseFilter } from './mouseFilter';

/** How long the pointer is asked for again by itself (ms). */
const CAPTURE_RETRY_MS = 2500;

const isField = (t: EventTarget | null) => t instanceof HTMLInputElement && t.type !== 'range';

/**
 * Keyboard + mouse input. Keys are tracked by `KeyboardEvent.code` (physical position),
 * so ZQSD on AZERTY and WASD on QWERTY both map to KeyW/KeyA/KeyS/KeyD.
 */
export class Input {
  private down = new Set<string>();
  private pressedThisFrame = new Set<string>();
  private buttons = new Set<number>();
  private buttonsPressed = new Set<number>();
  private buttonsReleased = new Set<number>();
  private wheel = 0;
  private mouseDx = 0;
  private mouseDy = 0;
  readonly mouse = new MouseFilter();
  private locked = false;
  /** The game wants the pointer, and has not got it yet. */
  private wanted = false;
  private lockListeners: ((locked: boolean) => void)[] = [];
  /** When the pointer was last freed (ms): the Échap that frees it must not also resume. */
  private unlockedAt = -1e9;

  constructor(private readonly element: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      // Typing in a field (a robot's name) is not playing.
      if (isField(e.target)) return;
      if (this.wanted && !this.locked && e.code !== 'Escape') this.tryLock();
      // F3 opens the browser search on some browsers; Space scrolls; Tab moves focus.
      if (e.code === 'F2' || e.code === 'F3' || e.code === 'Space' || e.code === 'Tab') e.preventDefault();
      if (!this.down.has(e.code)) this.pressedThisFrame.add(e.code);
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());

    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      const m = this.mouse.push(e.movementX, e.movementY, e.timeStamp);
      this.mouseDx += m.dx;
      this.mouseDy += m.dy;
    });

    document.addEventListener('mousedown', (e) => {
      if (this.wanted && !this.locked) this.tryLock();
      if (!this.locked) return;
      this.buttons.add(e.button);
      this.buttonsPressed.add(e.button);
    });
    document.addEventListener('mouseup', (e) => {
      if (this.buttons.delete(e.button)) this.buttonsReleased.add(e.button);
    });
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('wheel', (e) => {
      if (this.locked) this.wheel += Math.sign(e.deltaY);
    }, { passive: true });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.element;
      if (this.locked) this.wanted = false;
      this.mouse.reset();
      this.mouseDx = this.mouseDy = 0;
      if (!this.locked) {
        this.unlockedAt = performance.now();
        this.down.clear();
        for (const b of this.buttons) this.buttonsReleased.add(b);
        this.buttons.clear();
      }
      for (const fn of this.lockListeners) fn(this.locked);
    });
  }

  /**
   * Takes the pointer back. The browser may refuse for about a second (the Échap key does not count as a gesture, and
   * a lock just released can't be taken again at once): it is asked again a few times, then at the next key or click.
   */
  capture(): void {
    this.wanted = true;
    const until = performance.now() + CAPTURE_RETRY_MS;
    const again = () => {
      if (!this.wanted || this.locked) return;
      this.tryLock();
      if (performance.now() < until) setTimeout(again, 200);
    };
    again();
  }

  /** The pointer is needed elsewhere (a window, the pause). */
  stopCapture(): void {
    this.wanted = false;
  }

  private tryLock(): void {
    try {
      const res = this.element.requestPointerLock() as unknown;
      if (res instanceof Promise) res.catch(() => {});
    } catch { /* asked again later */ }
  }

  /** The pointer was freed long enough ago for a new Échap to mean "resume". */
  get escapeCanResume(): boolean {
    return !this.locked && performance.now() - this.unlockedAt > 250;
  }

  onLockChange(fn: (locked: boolean) => void): void {
    this.lockListeners.push(fn);
  }

  get isLocked(): boolean {
    return this.locked || this.forceActive;
  }

  /** Dev only: treat input as active without pointer lock (automated checks). */
  forceActive = false;

  /** Dev only: simulate a key state. */
  setKey(code: string, down: boolean): void {
    if (down) {
      if (!this.down.has(code)) this.pressedThisFrame.add(code);
      this.down.add(code);
    } else this.down.delete(code);
  }

  isDown(code: string): boolean {
    return this.down.has(code);
  }

  /** True only on the frame the key went down (consumed by `endFrame`). */
  wasPressed(code: string): boolean {
    return this.pressedThisFrame.has(code);
  }

  /** This key press is taken: whoever looks at it later this frame does not see it. */
  consume(code: string): void {
    this.pressedThisFrame.delete(code);
  }

  /** Mouse buttons: 0 = left, 2 = right. */
  isButtonDown(button: number): boolean {
    return this.buttons.has(button);
  }

  wasButtonPressed(button: number): boolean {
    return this.buttonsPressed.has(button);
  }

  wasButtonReleased(button: number): boolean {
    return this.buttonsReleased.has(button);
  }

  /** Wheel notches since the last call (positive = scroll down), and resets. */
  consumeWheel(): number {
    const w = this.wheel;
    this.wheel = 0;
    return w;
  }

  /** Dev only: simulate a mouse button. */
  setButton(button: number, down: boolean): void {
    if (down) { this.buttons.add(button); this.buttonsPressed.add(button); }
    else if (this.buttons.delete(button)) this.buttonsReleased.add(button);
  }

  /** Returns the accumulated mouse movement since the last call, and resets it. */
  consumeMouseDelta(): { dx: number; dy: number } {
    const d = { dx: this.mouseDx, dy: this.mouseDy };
    this.mouseDx = 0;
    this.mouseDy = 0;
    return d;
  }

  endFrame(): void {
    this.pressedThisFrame.clear();
    this.buttonsPressed.clear();
    this.buttonsReleased.clear();
  }
}
