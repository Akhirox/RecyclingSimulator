/**
 * Explanations in a bubble, on hover or keyboard focus: any element with `data-tip` ("Title|text", or just the text).
 * Windows are redrawn while the game runs: `refresh` looks again under the pointer.
 */
export class Tooltip {
  private readonly el: HTMLDivElement;
  private readonly at = { x: -1, y: -1 };
  private over: Element | null = null;

  constructor(root: HTMLElement, private readonly within: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'tip-bubble hidden';
    this.el.setAttribute('role', 'tooltip');
    root.appendChild(this.el);
    within.addEventListener('pointermove', (e) => {
      this.at.x = e.clientX;
      this.at.y = e.clientY;
      this.show(this.find(e.target));
    });
    within.addEventListener('pointerleave', () => { this.at.x = -1; this.show(null); });
    within.addEventListener('focusin', (e) => this.show((e.target as Element).matches(':focus-visible') ? this.find(e.target) : null));
    within.addEventListener('scroll', () => this.refresh(), true);
  }

  refresh(): void {
    this.over = null;
    this.show(this.at.x < 0 ? null : this.find(document.elementFromPoint(this.at.x, this.at.y)));
  }

  private find(t: EventTarget | null): Element | null {
    const o = t instanceof Element ? t.closest('[data-tip]') : null;
    return o && this.within.contains(o) ? o : null;
  }

  private show(o: Element | null): void {
    if (o === this.over && o) return;
    this.over = o;
    const text = o?.getAttribute('data-tip');
    this.el.classList.toggle('hidden', !text);
    if (!o || !text) return;
    const cut = text.indexOf('|');
    this.el.replaceChildren();
    if (cut >= 0) this.el.appendChild(document.createElement('b')).textContent = text.slice(0, cut);
    this.el.appendChild(document.createElement('span')).textContent = text.slice(cut + 1);
    // Under it, or above when there is no room.
    const r = o.getBoundingClientRect(), w = this.el.offsetWidth, h = this.el.offsetHeight, gap = 8;
    const y = r.bottom + gap + h < innerHeight ? r.bottom + gap : Math.max(gap, r.top - gap - h);
    this.el.style.left = `${Math.round(Math.max(gap, Math.min(innerWidth - w - gap, r.left + r.width / 2 - w / 2)))}px`;
    this.el.style.top = `${Math.round(y)}px`;
  }
}
