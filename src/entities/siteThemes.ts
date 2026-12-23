import * as THREE from 'three';
import { SCENERY } from '../data/scenery';
import { THEMES, THEME_GROUPS, type ThemeGroup } from '../data/decor';
import { WORLD } from '../data/world';
import { themeOf } from '../systems/decor';
import type { GameState } from '../state/gameState';
import { surface } from '../render/textures';
import { groundPaint } from '../render/groundMaterial';
import { gateSign } from './yardDressing';
import { fr } from '../i18n/fr';

/** A textured material that can be painted over: the texture keeps its relief and shading, not its color. */
function paintable(m: THREE.MeshStandardMaterial, gain: number): (color: number | null) => void {
  const on = { value: 0 }, paint = { value: new THREE.Color() };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uPainted: on, uPaint: paint });
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uPainted; uniform vec3 uPaint;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, uPaint * min(1.25, dot(diffuseColor.rgb, vec3(0.4, 0.45, 0.15)) * ${gain.toFixed(2)}), uPainted);`);
  };
  m.customProgramCacheKey = () => `paintable-${gain}`;
  return (c) => { on.value = c === null ? 0 : 1; if (c !== null) paint.value.setHex(c); };
}

/** The site's own colors and name (GDD § 8.9), applied to the yard. */
export class SiteThemes {
  private readonly planks = paintable(surface('boards', { color: SCENERY.fence.tint }), 1.9);
  private readonly walls = paintable(surface('brick'), 1.9);
  private readonly roofs = [surface('shingles'), surface('shingles', { color: 0xbb9988 })].map((m) => paintable(m, 3.4));
  private readonly shown: Partial<Record<ThemeGroup | 'name', string>> = {};

  constructor(private readonly d: { arms(color: number): void; bins(finish: string): void }) {}

  sync(state: GameState): void {
    for (const g of THEME_GROUPS) {
      const o = themeOf(state, g);
      if (this.shown[g] === o.id) continue;
      this.shown[g] = o.id;
      const own = o === THEMES[g][0], c = o.colors;
      switch (g) {
        case 'fence':
          this.planks(own ? null : c[0]);
          surface('paint', { color: SCENERY.fence.postColor, metalness: 0.35 }).color.setHex(c[1]);
          break;
        case 'office':
          this.walls(own ? null : c[0]);
          for (const r of this.roofs) r(own ? null : c[1]);
          surface('fabric', { color: THEMES.office[0].colors[2] }).color.setHex(c[2]);
          break;
        case 'markings':
          groundPaint.white.value.setHex(c[0]);
          groundPaint.yellow.value.setHex(c[1]);
          surface('paint', { color: WORLD.unloadingZone.color, roughness: 0.7, metalness: 0 }).color.setHex(own ? WORLD.unloadingZone.color : c[1]);
          break;
        case 'arms': this.d.arms(c[0]); break;
        case 'bins': this.d.bins(o.id); break;
      }
    }
    const name = state.decor.name || fr.site.name;
    if (this.shown.name !== name) {
      this.shown.name = name;
      gateSign.draw(name.toLocaleUpperCase('fr-FR'));
    }
  }
}
