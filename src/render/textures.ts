import * as THREE from 'three';

/**
 * Procedural surface textures, painted on canvases at startup (no external asset). Each kind has a color map and a
 * normal map derived from a height map, both tiling seamlessly. UVs are in meters (see boxGeo / planeGeo), so a
 * texture covers `tile` meters whatever the size of the mesh.
 */
export type SurfaceKind =
  | 'grass' | 'concrete' | 'asphalt' | 'brick' | 'planks' | 'wood' | 'paint' | 'blocks' | 'dirt'
  | 'corrugated' | 'hazard' | 'shingles' | 'grain' | 'rubber' | 'cardboard' | 'fabric' | 'plastic' | 'slab' | 'tarmac' | 'turf' | 'boards';

interface Painter {
  /** Canvas size (px) and meters covered by one repeat. */
  size: number;
  tile: number;
  normal: number;
  roughness: number;
  metalness?: number;
  draw(p: Paint): void;
}

type Rnd = () => number;

/** Color and height canvases drawn together, with wrap-around helpers so the result tiles. */
class Paint {
  readonly c: CanvasRenderingContext2D;
  readonly h: CanvasRenderingContext2D;
  constructor(readonly size: number, readonly rnd: Rnd) {
    this.c = canvas(size);
    this.h = canvas(size);
    this.h.fillStyle = '#808080';
    this.h.fillRect(0, 0, size, size);
  }
  fill(color: string, height?: number): void {
    this.c.fillStyle = color;
    this.c.fillRect(0, 0, this.size, this.size);
    if (height !== undefined) {
      this.h.fillStyle = gray(height);
      this.h.fillRect(0, 0, this.size, this.size);
    }
  }
  /** Runs fn at (x, y) and at its wrapped copies when near an edge (margin m). */
  wrap(x: number, y: number, m: number, fn: (x: number, y: number) => void): void {
    const s = this.size;
    for (const ox of [0, -s, s]) {
      if (ox === -s && x < s - m) continue;
      if (ox === s && x > m) continue;
      for (const oy of [0, -s, s]) {
        if (oy === -s && y < s - m) continue;
        if (oy === s && y > m) continue;
        fn(x + ox, y + oy);
      }
    }
  }
  /** Soft round blotch on the color (and optionally the height) map. */
  blotch(x: number, y: number, r: number, color: string, alpha: number, dh = 0): void {
    this.wrap(x, y, r, (px, py) => {
      for (const [ctx, col, a] of [[this.c, color, alpha], [this.h, dh > 0 ? '#ffffff' : '#000000', Math.abs(dh)]] as const) {
        if (a <= 0) continue;
        const g = ctx.createRadialGradient(px, py, 0, px, py, r);
        g.addColorStop(0, rgba(col, a));
        g.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = g;
        ctx.fillRect(px - r, py - r, 2 * r, 2 * r);
      }
    });
  }
  /** Per-pixel noise on the color map (±amp in 0..255) and the height map. */
  noise(amp: number, hAmp = 0): void {
    jitter(this.c, this.size, amp, this.rnd, false);
    if (hAmp) jitter(this.h, this.size, hAmp, this.rnd, true);
  }
  rect(x: number, y: number, w: number, h: number, color: string | null, height: number | null): void {
    this.wrap(x, y, Math.max(w, h), (px, py) => {
      if (color) { this.c.fillStyle = color; this.c.fillRect(px, py, w, h); }
      if (height !== null) { this.h.fillStyle = gray(height); this.h.fillRect(px, py, w, h); }
    });
  }
}

function canvas(size: number): CanvasRenderingContext2D {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c.getContext('2d', { willReadFrequently: true })!;
}

function gray(v: number): string {
  const g = Math.round(Math.max(0, Math.min(1, v)) * 255);
  return `rgb(${g},${g},${g})`;
}

function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function jitter(ctx: CanvasRenderingContext2D, size: number, amp: number, rnd: Rnd, mono: boolean): void {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * 2 * amp;
    const tint = mono ? 0 : (rnd() - 0.5) * amp * 0.3;
    d[i] += n + tint;
    d[i + 1] += n;
    d[i + 2] += n - tint;
  }
  ctx.putImageData(img, 0, 0);
}

function mulberry(seed: number): Rnd {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(rnd: Rnd, a: readonly T[]): T => a[Math.floor(rnd() * a.length)];

const PAINTERS: Record<SurfaceKind, Painter> = {
  grass: {
    size: 512, tile: 3, normal: 1.2, roughness: 0.95,
    draw(p) {
      p.fill('#93ad3a', 0.5);
      const r = p.rnd, s = p.size;
      for (let i = 0; i < 40; i++) p.blotch(r() * s, r() * s, 30 + r() * 70, pick(r, ['#a9c04a', '#7f9c33', '#b6c24c', '#6f8f2e']), 0.35);
      const cols = ['#a7c247', '#86a535', '#c3cf55', '#6f9030', '#b4c94e', '#93b33c', '#d1d35e'];
      for (let i = 0; i < 9000; i++) {
        const x = r() * s, y = r() * s, len = 4 + r() * 9, a = -Math.PI / 2 + (r() - 0.5) * 1.2;
        const col = pick(r, cols);
        p.wrap(x, y, 14, (px, py) => {
          for (const [ctx, c] of [[p.c, col], [p.h, '#ffffff']] as const) {
            ctx.strokeStyle = ctx === p.h ? 'rgba(255,255,255,0.25)' : c;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len);
            ctx.stroke();
          }
        });
      }
      p.noise(8, 10);
    },
  },
  concrete: {
    size: 512, tile: 4, normal: 0.8, roughness: 0.92,
    draw(p) {
      p.fill('#bcb5a9', 0.6);
      const r = p.rnd, s = p.size;
      for (let i = 0; i < 60; i++) p.blotch(r() * s, r() * s, 20 + r() * 90, pick(r, ['#c8c1b4', '#aaa397', '#b3ab9c', '#cfc8ba']), 0.3);
      // Oil / water stains.
      for (let i = 0; i < 6; i++) p.blotch(r() * s, r() * s, 15 + r() * 45, '#6b655c', 0.22);
      p.noise(10, 18);
      // Pebbles in the surface.
      for (let i = 0; i < 700; i++) p.rect(r() * s, r() * s, 1 + r() * 2, 1 + r() * 2, pick(r, ['#9c958a', '#d6d0c4']), 0.5 + r() * 0.3);
      // Hairline cracks.
      for (let i = 0; i < 5; i++) {
        let x = r() * s, y = r() * s;
        p.c.strokeStyle = 'rgba(80,74,66,0.45)';
        p.h.strokeStyle = gray(0.3);
        for (const ctx of [p.c, p.h]) { ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y); }
        for (let k = 0; k < 8; k++) {
          x += (r() - 0.5) * 40; y += (r() - 0.5) * 40;
          for (const ctx of [p.c, p.h]) ctx.lineTo(x, y);
        }
        for (const ctx of [p.c, p.h]) ctx.stroke();
      }
      // Slab joints on the tile edges.
      for (const [x, y, w, h] of [[0, 0, s, 3], [0, 0, 3, s]]) p.rect(x, y, w, h, '#7d766c', 0.15);
    },
  },
  asphalt: {
    size: 512, tile: 4, normal: 0.6, roughness: 0.9,
    draw(p) {
      p.fill('#55575a', 0.5);
      const r = p.rnd, s = p.size;
      for (let i = 0; i < 40; i++) p.blotch(r() * s, r() * s, 30 + r() * 80, pick(r, ['#4a4c4f', '#606266', '#5a5a58']), 0.35);
      p.noise(16, 30);
      for (let i = 0; i < 2500; i++) p.rect(r() * s, r() * s, 1 + r(), 1 + r(), pick(r, ['#7a7b7c', '#3c3d40', '#8a8780']), 0.5 + r() * 0.4);
    },
  },
  brick: {
    size: 512, tile: 2, normal: 2.2, roughness: 0.9,
    draw(p) {
      const s = p.size, rows = 12, cols = 4, bh = s / rows, bw = s / cols, m = 5;
      p.fill('#a89b88', 0.25);
      const cols8 = ['#dcc9a8', '#d1b991', '#e4d4b6', '#c9ae86', '#d8c09a', '#e0cdb0', '#c4a77f'];
      for (let row = 0; row < rows; row++) {
        const off = row % 2 ? bw / 2 : 0;
        for (let col = -1; col < cols; col++) {
          const x = col * bw + off + m / 2, y = row * bh + m / 2;
          p.rect(x, y, bw - m, bh - m, pick(p.rnd, cols8), 0.75 + p.rnd() * 0.1);
          p.blotch(x + p.rnd() * bw, y + bh / 2, bw * 0.4, pick(p.rnd, ['#b89f7a', '#efe2c8']), 0.25);
        }
      }
      p.noise(10, 14);
    },
  },
  planks: {
    size: 512, tile: 2, normal: 1.6, roughness: 0.85,
    draw(p) {
      const s = p.size, n = 8, w = s / n, r = p.rnd;
      p.fill('#4a2f1d', 0.1);
      for (let i = 0; i < n; i++) {
        const x = i * w + 2;
        p.rect(x, 0, w - 4, s, pick(r, ['#b97a48', '#c88a55', '#a96b3f', '#c27f4b', '#b3743f']), 0.7);
        // Grain lines.
        for (let k = 0; k < 14; k++) {
          const gx = x + 3 + r() * (w - 10);
          p.c.strokeStyle = rgba(pick(r, ['#7d4b28', '#d79a63']), 0.35);
          p.c.lineWidth = 1 + r();
          p.c.beginPath();
          p.c.moveTo(gx, 0);
          for (let y = 0; y <= s; y += 32) p.c.lineTo(gx + Math.sin(y * 0.02 + k) * 2, y);
          p.c.stroke();
        }
        // Knots and nails.
        if (r() < 0.6) p.blotch(x + r() * w, r() * s, 6 + r() * 6, '#6b3e20', 0.6, -0.2);
        for (const y of [s * 0.12, s * 0.62]) p.rect(x + w / 2 - 2, y, 4, 4, '#3a3632', 0.9);
      }
      p.noise(9, 12);
    },
  },
  wood: {
    size: 256, tile: 1, normal: 0.8, roughness: 0.75,
    draw(p) {
      p.fill('#b98250', 0.5);
      const r = p.rnd, s = p.size;
      for (let k = 0; k < 40; k++) {
        const y = r() * s;
        p.c.strokeStyle = rgba(pick(r, ['#8a5530', '#d49d68']), 0.4);
        p.c.lineWidth = 1 + r() * 1.5;
        p.c.beginPath();
        p.c.moveTo(0, y);
        for (let x = 0; x <= s; x += 16) p.c.lineTo(x, y + Math.sin(x * 0.03 + k) * 2);
        p.c.stroke();
      }
      p.noise(8, 8);
    },
  },
  paint: {
    size: 512, tile: 2, normal: 0.7, roughness: 0.6, metalness: 0.15,
    draw(p) {
      // Near white: the material color tints it.
      p.fill('#e6e6e6', 0.6);
      const r = p.rnd, s = p.size;
      for (let i = 0; i < 30; i++) p.blotch(r() * s, r() * s, 20 + r() * 60, pick(r, ['#d4d4d4', '#f2f2f2']), 0.4);
      p.noise(7, 6);
      // Grime rising from the bottom of the tile.
      const g = p.c.createLinearGradient(0, s, 0, s * 0.55);
      g.addColorStop(0, 'rgba(90,70,50,0.55)');
      g.addColorStop(1, 'rgba(90,70,50,0)');
      p.c.fillStyle = g;
      p.c.fillRect(0, 0, s, s);
      // Rust spots and scratches.
      for (let i = 0; i < 18; i++) p.blotch(r() * s, s * (0.5 + r() * 0.5), 4 + r() * 14, pick(r, ['#8a4f2a', '#6e3d22']), 0.7, -0.15);
      for (let i = 0; i < 50; i++) {
        const x = r() * s, y = r() * s, l = 5 + r() * 25, a = r() * Math.PI;
        p.c.strokeStyle = rgba(pick(r, ['#ffffff', '#5a5a5a']), 0.5);
        p.c.lineWidth = 1;
        p.c.beginPath();
        p.c.moveTo(x, y);
        p.c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
        p.c.stroke();
      }
    },
  },
  blocks: {
    size: 512, tile: 2, normal: 2, roughness: 0.95,
    draw(p) {
      const s = p.size, rows = 10, cols = 5, bh = s / rows, bw = s / cols, m = 6;
      p.fill('#8c877d', 0.2);
      for (let row = 0; row < rows; row++) {
        const off = row % 2 ? bw / 2 : 0;
        for (let col = -1; col < cols; col++) {
          const x = col * bw + off + m / 2, y = row * bh + m / 2;
          p.rect(x, y, bw - m, bh - m, pick(p.rnd, ['#b4afa4', '#a8a397', '#bdb8ad', '#a19c90']), 0.75);
        }
      }
      p.noise(14, 22);
    },
  },
  dirt: {
    size: 512, tile: 3, normal: 1.6, roughness: 1,
    draw(p) {
      p.fill('#9a6844', 0.5);
      const r = p.rnd, s = p.size;
      for (let i = 0; i < 70; i++) p.blotch(r() * s, r() * s, 15 + r() * 70, pick(r, ['#a87451', '#7f5536', '#b58460', '#6e4a30']), 0.4, (r() - 0.5) * 0.3);
      p.noise(10, 20);
      for (let i = 0; i < 260; i++) {
        const x = r() * s, y = r() * s, rad = 2 + r() * 6;
        p.wrap(x, y, rad, (px, py) => {
          p.c.fillStyle = pick(r, ['#b8b2a6', '#9e978a', '#cfc9bc']);
          p.c.beginPath(); p.c.ellipse(px, py, rad, rad * 0.75, r() * 3, 0, Math.PI * 2); p.c.fill();
          p.h.fillStyle = gray(0.85);
          p.h.beginPath(); p.h.ellipse(px, py, rad, rad * 0.75, 0, 0, Math.PI * 2); p.h.fill();
        });
      }
    },
  },
  corrugated: {
    size: 256, tile: 1, normal: 3, roughness: 0.55, metalness: 0.35,
    draw(p) {
      const s = p.size, waves = 8;
      for (let x = 0; x < s; x++) {
        const v = 0.5 + 0.5 * Math.sin((x / s) * waves * Math.PI * 2);
        p.c.fillStyle = gray(0.78 + v * 0.18);
        p.c.fillRect(x, 0, 1, s);
        p.h.fillStyle = gray(v);
        p.h.fillRect(x, 0, 1, s);
      }
      const r = p.rnd;
      for (let i = 0; i < 12; i++) p.blotch(r() * s, r() * s, 10 + r() * 30, '#8a6a4a', 0.25);
      p.noise(5);
    },
  },
  hazard: {
    size: 256, tile: 1, normal: 0.3, roughness: 0.6,
    draw(p) {
      const s = p.size;
      p.fill('#e2b21c');
      p.c.fillStyle = '#26262a';
      for (let k = -2; k < 4; k++) {
        p.c.beginPath();
        p.c.moveTo(k * s / 2, 0); p.c.lineTo(k * s / 2 + s / 4, 0);
        p.c.lineTo(k * s / 2 + s / 4 + s, s); p.c.lineTo(k * s / 2 + s, s);
        p.c.fill();
      }
      const r = p.rnd;
      for (let i = 0; i < 20; i++) p.blotch(r() * s, r() * s, 4 + r() * 12, '#8a8070', 0.5);
      p.noise(8);
    },
  },
  shingles: {
    size: 512, tile: 2, normal: 2, roughness: 0.8,
    draw(p) {
      const s = p.size, rows = 10, cols = 6, bh = s / rows, bw = s / cols;
      p.fill('#7a3a1e', 0.2);
      for (let row = 0; row < rows; row++) {
        const off = row % 2 ? bw / 2 : 0;
        for (let col = -1; col < cols; col++) {
          const x = col * bw + off + 2, y = row * bh;
          const c = pick(p.rnd, ['#d4743a', '#c9672f', '#dd8146', '#bf5f2b', '#e08a50']);
          p.rect(x, y, bw - 4, bh - 3, c, 0.6);
          // Each tile thicker at its lower edge.
          const g = p.h.createLinearGradient(0, y, 0, y + bh);
          g.addColorStop(0, gray(0.45)); g.addColorStop(1, gray(0.85));
          p.wrap(x, y, bw, (px, py) => { p.h.fillStyle = g; p.h.fillRect(px, py, bw - 4, bh - 3); });
          p.blotch(x + bw / 2, y + bh - 4, bw / 2, '#5a2a14', 0.25);
        }
      }
      p.noise(8, 8);
    },
  },
  grain: {
    size: 256, tile: 1, normal: 0.25, roughness: 0.8,
    draw(p) {
      p.fill('#f0f0f0', 0.5);
      const r = p.rnd, s = p.size;
      for (let i = 0; i < 25; i++) p.blotch(r() * s, r() * s, 15 + r() * 40, pick(r, ['#dcdcdc', '#ffffff']), 0.5);
      p.noise(9, 14);
    },
  },
  rubber: {
    size: 256, tile: 0.5, normal: 1.2, roughness: 0.95,
    draw(p) {
      p.fill('#2a2a2c', 0.5);
      const s = p.size;
      for (let x = 0; x < s; x += 16) p.rect(x, 0, 6, s, '#1d1d1f', 0.2);
      p.noise(6, 10);
    },
  },
  cardboard: {
    size: 256, tile: 0.6, normal: 0.4, roughness: 0.9,
    draw(p) {
      p.fill('#c49a63', 0.5);
      const r = p.rnd, s = p.size;
      for (let i = 0; i < 15; i++) p.blotch(r() * s, r() * s, 10 + r() * 40, pick(r, ['#b08550', '#d4ab74']), 0.4);
      p.rect(0, s * 0.45, s, 18, '#d8c19a', 0.55);
      p.noise(6, 6);
    },
  },
  fabric: {
    size: 256, tile: 0.25, normal: 0.8, roughness: 0.95,
    draw(p) {
      p.fill('#f2f2f2', 0.5);
      const r = p.rnd, s = p.size;
      // Woven threads, then a few stains.
      for (let x = 0; x < s; x += 4) p.rect(x, 0, 2, s, '#e4e4e4', 0.62);
      for (let y = 0; y < s; y += 4) p.rect(0, y, s, 2, '#e8e8e8', 0.6);
      for (let i = 0; i < 6; i++) p.blotch(r() * s, r() * s, 10 + r() * 30, '#cfc6b0', 0.35);
      p.noise(8, 6);
    },
  },
  plastic: {
    size: 128, tile: 1, normal: 0.15, roughness: 0.45,
    draw(p) {
      p.fill('#f4f4f4', 0.5);
      const r = p.rnd, s = p.size;
      for (let i = 0; i < 8; i++) p.blotch(r() * s, r() * s, 8 + r() * 25, '#dedede', 0.4);
      p.noise(4, 4);
    },
  },
  // The yard's ground (see groundMaterial): plain textures, the joints, stains and markings are added by the shader.
  slab: {
    size: 512, tile: 3, normal: 0.5, roughness: 0.9,
    draw(p) {
      p.fill('#bfbeb8', 0.6);
      const r = p.rnd, s = p.size;
      for (let i = 0; i < 50; i++) p.blotch(r() * s, r() * s, 25 + r() * 80, pick(r, ['#c9c8c2', '#b4b3ad', '#c4c1b8', '#b9bab7']), 0.3);
      p.noise(6, 9);
      // Broom finish: faint parallel lines.
      for (let y = 0; y < s; y += 4) p.rect(0, y, s, 1, null, 0.5 + r() * 0.12);
      for (let i = 0; i < 500; i++) p.rect(r() * s, r() * s, 1 + r() * 2, 1 + r() * 2, pick(r, ['#a5a39c', '#d2d1cb']), 0.45 + r() * 0.3);
    },
  },
  tarmac: {
    size: 512, tile: 3, normal: 0.8, roughness: 0.92,
    draw(p) {
      p.fill('#66696f', 0.5);
      const r = p.rnd, s = p.size;
      for (let i = 0; i < 40; i++) p.blotch(r() * s, r() * s, 30 + r() * 80, pick(r, ['#5e6167', '#6f7277', '#686a6d']), 0.35);
      p.noise(10, 26);
      for (let i = 0; i < 5000; i++) p.rect(r() * s, r() * s, 1 + r() * 1.6, 1 + r() * 1.6, pick(r, ['#83868a', '#54565c', '#8f8d87']), 0.4 + r() * 0.5);
    },
  },
  /** Weathered fence boards: greyish tan, one tone per board. */
  boards: {
    size: 512, tile: 2, normal: 1.4, roughness: 0.9,
    draw(p) {
      const s = p.size, n = 10, w = s / n, r = p.rnd;
      p.fill('#4d4238', 0.1);
      for (let i = 0; i < n; i++) {
        const x = i * w + 1.5;
        p.rect(x, 0, w - 3, s, pick(r, ['#b59d80', '#c0a98c', '#a8917a', '#b8a288', '#ad9472', '#c4b094']), 0.7);
        for (let k = 0; k < 10; k++) {
          const gx = x + 3 + r() * (w - 9);
          p.c.strokeStyle = rgba(pick(r, ['#7c6650', '#d8c6aa']), 0.32);
          p.c.lineWidth = 0.8 + r();
          p.c.beginPath();
          p.c.moveTo(gx, 0);
          for (let y = 0; y <= s; y += 32) p.c.lineTo(gx + Math.sin((y / s) * Math.PI * 2 + k) * 2, y);
          p.c.stroke();
        }
        if (r() < 0.5) p.blotch(x + r() * w, r() * s, 4 + r() * 6, '#6e543c', 0.6, -0.2);
        for (const y of [s * 0.14, s * 0.64]) p.rect(x + w / 2 - 2, y, 3, 3, '#45403a', 0.9);
      }
      p.noise(8, 10);
    },
  },
  turf: {
    size: 512, tile: 4, normal: 1, roughness: 0.96,
    draw(p) {
      p.fill('#7f9c3e', 0.5);
      const r = p.rnd, s = p.size;
      for (let i = 0; i < 50; i++) p.blotch(r() * s, r() * s, 25 + r() * 80, pick(r, ['#8dab48', '#6f8d35', '#93a94a', '#668434']), 0.3);
      const cols = ['#90ad49', '#75933a', '#a3b855', '#678634', '#86a243', '#9ab04f'];
      for (let i = 0; i < 9000; i++) {
        const x = r() * s, y = r() * s, len = 3 + r() * 8, a = -Math.PI / 2 + (r() - 0.5) * 1.6;
        const col = pick(r, cols);
        p.wrap(x, y, 14, (px, py) => {
          for (const [ctx, c] of [[p.c, col], [p.h, 'rgba(255,255,255,0.22)']] as const) {
            ctx.strokeStyle = c;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len);
            ctx.stroke();
          }
        });
      }
      p.noise(6, 8);
    },
  },
};

interface Maps { map: THREE.CanvasTexture; normalMap: THREE.CanvasTexture; painter: Painter }
const maps = new Map<SurfaceKind, Maps>();

function getMaps(kind: SurfaceKind): Maps {
  let m = maps.get(kind);
  if (m) return m;
  const painter = PAINTERS[kind];
  const p = new Paint(painter.size, mulberry(hash(kind)));
  painter.draw(p);
  const map = new THREE.CanvasTexture(p.c.canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = new THREE.CanvasTexture(heightToNormal(p.h, painter.size, painter.normal));
  for (const t of [map, normalMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / painter.tile, 1 / painter.tile);
    t.anisotropy = 8;
  }
  m = { map, normalMap, painter };
  maps.set(kind, m);
  return m;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function heightToNormal(h: CanvasRenderingContext2D, size: number, strength: number): HTMLCanvasElement {
  const src = h.getImageData(0, 0, size, size).data;
  const out = canvas(size);
  const img = out.createImageData(size, size);
  const d = img.data;
  const at = (x: number, y: number) => src[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      d[i] = (-dx / len * 0.5 + 0.5) * 255;
      d[i + 1] = (dy / len * 0.5 + 0.5) * 255;
      d[i + 2] = (1 / len * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  out.putImageData(img, 0, 0);
  return out.canvas;
}

const surfaces = new Map<string, THREE.MeshStandardMaterial>();

/**
 * Shared textured material. `color` tints the map (white = the texture's own colors). Meshes need UVs in meters
 * (boxGeo, planeGeo, or worldUV).
 */
export function surface(
  kind: SurfaceKind,
  opts: { color?: number; roughness?: number; metalness?: number; doubleSide?: boolean } = {},
): THREE.MeshStandardMaterial {
  const key = `${kind}|${opts.color ?? 0xffffff}|${opts.roughness ?? ''}|${opts.metalness ?? ''}|${opts.doubleSide ?? false}`;
  let m = surfaces.get(key);
  if (!m) {
    const { map, normalMap, painter } = getMaps(kind);
    m = new THREE.MeshStandardMaterial({
      color: opts.color ?? 0xffffff,
      map,
      normalMap,
      roughness: opts.roughness ?? painter.roughness,
      metalness: opts.metalness ?? painter.metalness ?? 0,
      side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
    surfaces.set(key, m);
  }
  return m;
}

/** BoxGeometry whose UVs are in meters on every face. */
export function boxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // Faces in order +x, −x, +y, −y, +z, −z; 4 vertices each.
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]);
    }
  }
  uv.needsUpdate = true;
  return g;
}

/** PlaneGeometry with UVs in meters. */
export function planeGeo(w: number, h: number): THREE.PlaneGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  scaleUV(g, w, h);
  return g;
}

/** Multiplies a geometry's UVs (for cylinders, circles: u by the circumference, v by the height...). */
export function scaleUV<G extends THREE.BufferGeometry>(g: G, su: number, sv: number): G {
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  uv.needsUpdate = true;
  return g;
}

/** UVs from the world-ish XZ position (for flat discs, rings and terrain). */
export function planarUV<G extends THREE.BufferGeometry>(g: G): G {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i), pos.getY(i));
  uv.needsUpdate = true;
  return g;
}

/** The textures of a surface, for custom shaders. `tile` = meters covered by one repeat. */
export function surfaceMaps(kind: SurfaceKind): { map: THREE.Texture; normalMap: THREE.Texture; tile: number } {
  const { map, normalMap, painter } = getMaps(kind);
  return { map, normalMap, tile: painter.tile };
}

/** Shared subtle detail map for the plain colored materials. */
export function grainMaps(): { map: THREE.Texture; normalMap: THREE.Texture } {
  const { map, normalMap } = getMaps('grain');
  return { map, normalMap };
}

export type DecalKind = 'tracks' | 'stain' | 'arrow' | 'line';
const decals = new Map<DecalKind, THREE.MeshStandardMaterial>();

/** Transparent ground decals: tire tracks (2 wheel lines along V, 2.2 m wide) and oil/water stains. */
export function decalMaterial(kind: DecalKind): THREE.MeshStandardMaterial {
  let m = decals.get(kind);
  if (m) return m;
  const rnd = mulberry(hash(kind));
  const s = 256;
  const ctx = canvas(s);
  if (kind === 'tracks') {
    for (const cx of [s * 0.18, s * 0.82]) {
      for (let y = 0; y < s; y += 2) {
        const w = s * 0.12 * (0.8 + rnd() * 0.4);
        ctx.fillStyle = `rgba(40,36,32,${0.18 + rnd() * 0.22})`;
        ctx.fillRect(cx - w / 2 + (rnd() - 0.5) * 4, y, w, 2);
        // Tread marks.
        if (y % 8 === 0) { ctx.fillStyle = 'rgba(30,28,25,0.25)'; ctx.fillRect(cx - w / 2, y, w, 2); }
      }
    }
  } else if (kind === 'arrow') {
    // White painted arrow pointing to +V (canvas top), slightly worn.
    ctx.fillStyle = 'rgba(240,238,230,0.92)';
    ctx.beginPath();
    ctx.moveTo(s * 0.5, s * 0.04); ctx.lineTo(s * 0.84, s * 0.42); ctx.lineTo(s * 0.62, s * 0.42);
    ctx.lineTo(s * 0.62, s * 0.96); ctx.lineTo(s * 0.38, s * 0.96); ctx.lineTo(s * 0.38, s * 0.42);
    ctx.lineTo(s * 0.16, s * 0.42); ctx.closePath(); ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 300; i++) { ctx.fillStyle = `rgba(0,0,0,${rnd() * 0.5})`; ctx.fillRect(rnd() * s, rnd() * s, 2 + rnd() * 5, 2 + rnd() * 5); }
    ctx.globalCompositeOperation = 'source-over';
  } else if (kind === 'line') {
    ctx.fillStyle = 'rgba(240,238,230,0.9)';
    ctx.fillRect(0, 0, s, s);
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 400; i++) { ctx.fillStyle = `rgba(0,0,0,${rnd() * 0.45})`; ctx.fillRect(rnd() * s, rnd() * s, 2 + rnd() * 6, 2 + rnd() * 6); }
    ctx.globalCompositeOperation = 'source-over';
  } else {
    for (let i = 0; i < 26; i++) {
      const x = s / 2 + (rnd() - 0.5) * s * 0.55, y = s / 2 + (rnd() - 0.5) * s * 0.55, r = s * (0.04 + rnd() * 0.12);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(55,50,44,0.16)');
      g.addColorStop(1, 'rgba(45,40,35,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }
  }
  const map = new THREE.CanvasTexture(ctx.canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  m = new THREE.MeshStandardMaterial({
    map, transparent: true, depthWrite: false, roughness: 0.6,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  decals.set(kind, m);
  return m;
}
