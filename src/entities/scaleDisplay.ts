import * as THREE from 'three';

export interface DisplayLine {
  text: string;
  size: number;
  color?: string;
  bold?: boolean;
}

/** A small screen drawn on a canvas (the bins' "scale"). Redrawn only when its content changes. */
export class ScaleDisplay {
  readonly mesh: THREE.Mesh;
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private lastKey = '';

  constructor(width: number, height: number, private readonly accent: string) {
    this.canvas.width = 512;
    this.canvas.height = Math.round((512 * height) / width);
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: this.texture }));
  }

  draw(lines: DisplayLine[]): void {
    const key = lines.map((l) => l.text + l.color).join('|');
    if (key === this.lastKey) return;
    this.lastKey = key;
    const { ctx, canvas } = this;
    ctx.fillStyle = '#10161c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = this.accent;
    ctx.fillRect(0, 0, canvas.width, 18);
    ctx.strokeStyle = '#3a4550';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

    const total = lines.reduce((s, l) => s + l.size * 1.2, 0);
    let y = 18 + (canvas.height - 18 - total) / 2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const l of lines) {
      ctx.font = `${l.bold ? 'bold ' : ''}${l.size}px ui-monospace, Consolas, monospace`;
      ctx.fillStyle = l.color ?? '#e8f0f5';
      ctx.fillText(l.text, canvas.width / 2, y, canvas.width - 30);
      y += l.size * 1.2;
    }
    this.texture.needsUpdate = true;
  }
}
