import * as THREE from 'three';

const W = 384, H = 112;

/** A robot's speech bubble: a few words over its head, that pop up and fade out. */
export class RobotBubble {
  readonly sprite: THREE.Sprite;
  private readonly canvas = document.createElement('canvas');
  private readonly texture: THREE.CanvasTexture;
  private t = 0;
  private secs = 0;

  constructor() {
    this.canvas.width = W;
    this.canvas.height = H;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture, transparent: true, depthWrite: false, toneMapped: false }));
    this.sprite.center.set(0.5, 0);
    this.sprite.visible = false;
  }

  show(text: string, secs: number, color: string): void {
    this.t = 0;
    this.secs = secs;
    const c = this.canvas.getContext('2d')!;
    c.clearRect(0, 0, W, H);
    c.font = '700 40px Bahnschrift, "DIN Alternate", "Arial Narrow", sans-serif';
    const w = Math.min(W - 8, c.measureText(text).width + 48), x = (W - w) / 2;
    c.fillStyle = 'rgba(18, 24, 30, 0.92)';
    c.strokeStyle = color;
    c.lineWidth = 5;
    c.beginPath();
    c.roundRect(x, 6, w, 74, 22);
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(W / 2 - 14, 80);
    c.lineTo(W / 2, 104);
    c.lineTo(W / 2 + 14, 80);
    c.fill();
    c.stroke();
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, W / 2, 45, W - 40);
    this.texture.needsUpdate = true;
  }

  /** `dist`: to the player (m). Up close, the bubble shrinks instead of filling the view. */
  update(x: number, y: number, z: number, dt: number, dist: number): void {
    this.t += dt;
    const left = this.secs - this.t;
    this.sprite.visible = left > 0;
    if (left <= 0) return;
    const pop = Math.min(1, this.t / 0.18), near = Math.min(1, Math.max(0.25, dist / 4));
    const k = near * (0.6 + 0.4 * pop + 0.12 * Math.sin(pop * Math.PI));
    this.sprite.position.set(x, y, z);
    this.sprite.scale.set(1.05 * k, (1.05 * k * H) / W, 1);
    this.sprite.material.opacity = Math.min(1, left / 0.35);
  }

  dispose(): void {
    this.texture.dispose();
    this.sprite.material.dispose();
  }
}
