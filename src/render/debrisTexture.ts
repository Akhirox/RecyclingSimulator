import * as THREE from 'three';
import type { MaterialId } from '../data/materials';
import { MATERIALS } from '../data/materials';

const cache = new Map<MaterialId, THREE.MeshStandardMaterial>();

/**
 * Procedural "pile of scrap" texture per material, drawn on a canvas (no external asset):
 * steel = beams and sheets, aluminium = cans and profiles, copper = coils and pipes, waste = bags, tyres, planks.
 */
export function debrisMaterial(material: MaterialId): THREE.MeshStandardMaterial {
  let m = cache.get(material);
  if (m) return m;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const base = new THREE.Color(MATERIALS[material].color);
  const shade = (k: number) => `#${base.clone().multiplyScalar(k).getHexString()}`;
  let seed = material.length * 9301 + 49297;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);

  ctx.fillStyle = shade(0.45);
  ctx.fillRect(0, 0, size, size);

  const draw = (n: number, fn: () => void) => { for (let i = 0; i < n; i++) fn(); };
  const at = (fn: () => void) => {
    ctx.save();
    ctx.translate(rnd() * size, rnd() * size);
    ctx.rotate(rnd() * Math.PI * 2);
    fn();
    ctx.restore();
  };

  switch (material) {
    case 'steel':
      draw(70, () => at(() => {
        ctx.fillStyle = shade(0.6 + rnd() * 0.7);
        if (rnd() < 0.5) ctx.fillRect(-30, -4, 60 + rnd() * 30, 8); // beams
        else ctx.fillRect(-18, -14, 36, 28); // sheets
      }));
      break;
    case 'aluminium':
      draw(110, () => at(() => {
        ctx.fillStyle = shade(0.6 + rnd() * 0.5);
        if (rnd() < 0.7) { ctx.beginPath(); ctx.ellipse(0, 0, 9, 6, 0, 0, Math.PI * 2); ctx.fill(); } // cans
        else ctx.fillRect(-35, -3, 70, 6); // profiles
      }));
      break;
    case 'copper':
      draw(60, () => at(() => {
        ctx.strokeStyle = shade(0.7 + rnd() * 0.7);
        ctx.lineWidth = 3 + rnd() * 3;
        ctx.beginPath();
        if (rnd() < 0.6) ctx.arc(0, 0, 8 + rnd() * 12, 0, Math.PI * (1 + rnd())); // coils
        else { ctx.moveTo(-30, 0); ctx.lineTo(30, 0); } // pipes
        ctx.stroke();
      }));
      break;
    case 'waste':
      draw(55, () => at(() => {
        const r = rnd();
        if (r < 0.45) { ctx.fillStyle = `hsl(0,0%,${8 + rnd() * 10}%)`; ctx.beginPath(); ctx.ellipse(0, 0, 16, 12, 0, 0, Math.PI * 2); ctx.fill(); } // bags
        else if (r < 0.7) { ctx.strokeStyle = '#1b1a19'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.stroke(); } // tyres
        else { ctx.fillStyle = `hsl(28,40%,${25 + rnd() * 15}%)`; ctx.fillRect(-28, -5, 56, 10); } // planks
      }));
      break;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.anisotropy = 4;
  m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, flatShading: true });
  cache.set(material, m);
  return m;
}
