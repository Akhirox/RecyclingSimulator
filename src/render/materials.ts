import * as THREE from 'three';
import { grainMaps } from './textures';

const cache = new Map<string, THREE.MeshStandardMaterial>();

/** Shared material per color, with a subtle painted grain (stylized look, GDD § 10). */
export function flatMaterial(
  color: number,
  opts: { emissive?: number; roughness?: number; metalness?: number; doubleSide?: boolean } = {},
): THREE.MeshStandardMaterial {
  const key = `${color}|${opts.emissive ?? 0}|${opts.roughness ?? 0.85}|${opts.metalness ?? 0}|${opts.doubleSide ?? false}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      ...grainMaps(),
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: opts.roughness ?? 0.85,
      metalness: opts.metalness ?? 0,
      emissive: opts.emissive ?? 0x000000,
      side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });
    cache.set(key, m);
  }
  return m;
}

/** A canvas-drawn sign: colored background with bold centered text. */
export function signMaterial(text: string, bg: number, fg = '#ffffff'): THREE.MeshBasicMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = `#${bg.toString(16).padStart(6, '0')}`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 16;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
  ctx.fillStyle = fg;
  ctx.font = 'bold 110px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 6, canvas.width - 60);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map: tex });
}

/** Picks black or white text for readability on a background color. */
export function contrastText(bg: number): string {
  const r = (bg >> 16) & 255, g = (bg >> 8) & 255, b = bg & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#1a1a1a' : '#ffffff';
}
