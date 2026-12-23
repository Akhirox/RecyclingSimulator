import * as THREE from 'three';

const COLORS = ['#8ea4c0', '#e4eaf0', '#f5822f', '#8d7a68'];

/** Screen of the arcade machines: little loads fall into their bins. Lively while someone plays. */
export class DecorScreen {
  readonly material: THREE.MeshBasicMaterial;
  private readonly g: CanvasRenderingContext2D;
  private readonly map: THREE.CanvasTexture;
  private left = 0;
  private wait = 0;
  private t = 0;
  score = 0;
  best = 0;

  constructor() {
    const c = document.createElement('canvas');
    c.width = 160; c.height = 128;
    this.g = c.getContext('2d')!;
    this.map = new THREE.CanvasTexture(c);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.magFilter = THREE.NearestFilter;
    this.material = new THREE.MeshBasicMaterial({ map: this.map });
    this.draw();
  }

  get busy(): boolean { return this.left > 0; }
  /** Starts a game of `s` seconds. */
  play(s: number): void { this.left = s; this.score = 0; }

  update(dt: number): void {
    this.t += dt * (this.busy ? 1 : 0.35);
    this.left = Math.max(0, this.left - dt);
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = this.busy ? 0.05 : 0.14;
    if (this.busy) this.score += Math.round(Math.random() * 35) * 10;
    this.draw();
  }

  private draw(): void {
    const g = this.g, t = this.t;
    g.fillStyle = '#101a30'; g.fillRect(0, 0, 160, 128);
    g.fillStyle = '#1a2a4c'; for (let y = 0; y < 128; y += 4) g.fillRect(0, y, 160, 1);
    COLORS.forEach((c, i) => { g.fillStyle = c; g.fillRect(6 + i * 39, 104, 31, 18); g.fillStyle = '#101a30'; g.fillRect(10 + i * 39, 104, 23, 5); });
    for (let i = 0; i < 5; i++) {
      const k = (t * (0.5 + i * 0.07) + i * 0.37) % 1, col = (i * 3 + Math.floor(t * (0.5 + i * 0.07) + i * 0.37)) % 4;
      const x = 80 + (22 + col * 39 - 80) * Math.min(1, k * 1.3);
      g.fillStyle = COLORS[col]; g.fillRect(Math.round(x - 6), Math.round(16 + k * 84), 12, 10);
      g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(Math.round(x - 6), Math.round(16 + k * 84), 12, 2);
    }
    g.font = '700 11px monospace'; g.textBaseline = 'top'; g.fillStyle = '#ffd23c'; g.textAlign = 'left';
    g.fillText(this.busy ? String(this.score).padStart(5, '0') : `HI ${String(this.best).padStart(5, '0')}`, 5, 4);
    if (!this.busy && Math.floor(t * 4) % 2) { g.textAlign = 'center'; g.fillStyle = '#ffffff'; g.fillText('APPUYEZ SUR E', 80, 58); }
    this.map.needsUpdate = true;
  }
}
