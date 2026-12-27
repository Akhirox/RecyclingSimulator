import * as THREE from 'three';
import type { ItemManager } from './items';
import type { CarrySystem } from '../player/carry';
import type { GameState, BinState } from '../state/gameState';
import type { EventBus, GameEvents } from '../core/events';
import { ScaleDisplay } from './scaleDisplay';
import type { BinField } from './bins';
import { WORLD } from '../data/world';
import { MATERIALS, MATERIAL_IDS, type MaterialId } from '../data/materials';
import { debrisMaterial } from '../render/debrisTexture';
import { CONTAINERS } from '../data/bins';
import { depositBale, deposit, depositMixed, canDeposit, landfillCostToday, landfillRemainingKg, totalMass, LANDFILL_ID } from '../systems/containers';
import { previewSale } from '../systems/market';
import { compositeSplit } from '../systems/composites';
import { isFind } from '../systems/finds';
import { fr } from '../i18n/fr';

interface Zone {
  id: string;
  /** Center and yaw of the container. Bins move: their zone follows `follow` (the test is done in local space). */
  center: THREE.Vector3;
  yaw: number;
  half: THREE.Vector3;
  follow?: THREE.Object3D;
  /** Height of the zone's bottom relative to the followed object (semi-buried bins: below the ground). */
  bottom?: number;
}

interface BinView {
  zone: Zone;
  state: BinState;
  /** One textured layer per material, stacked in order of first arrival: sorting errors show as bands. */
  layers: Map<MaterialId, THREE.Mesh>;
  order: MaterialId[];
  display: ScaleDisplay;
}

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const _local = new THREE.Vector3();

/**
 * Bins and landfill in the world: detects items that land inside, counts them in the GameState,
 * removes them from physics, and keeps the scale displays and visual piles up to date.
 */
export class ContainerSystem {
  private readonly bins: BinView[] = [];
  private readonly landfillZone: Zone;
  private readonly landfillDisplay: ScaleDisplay;
  /** Time each item has spent inside a container (s). */
  private readonly inside = new Map<number, { zone: string; t: number }>();
  /** Items already told "bin full" (one warning per item and bin). */
  private readonly warnedFull = new Set<string>();
  private dirty = true;

  constructor(
    scene: THREE.Scene,
    private readonly items: ItemManager,
    private readonly carry: CarrySystem,
    private readonly state: GameState,
    private readonly events: EventBus<GameEvents>,
    private readonly binField: BinField,
  ) {
    for (const binState of state.bins) this.addBin(binState);

    const p = WORLD.landfill;
    this.landfillZone = {
      id: LANDFILL_ID,
      center: new THREE.Vector3(p.x, -p.depth / 2 - 0.05, p.z),
      yaw: 0,
      half: new THREE.Vector3(p.w / 2, p.depth / 2, p.d / 2),
    };
    this.landfillDisplay = new ScaleDisplay(1.5, 0.75, hex(MATERIALS.waste.color));
    this.landfillDisplay.mesh.position.set(p.x + p.w / 2 + 0.66, 1.0, p.z + p.d / 2 + 0.6);
    this.landfillDisplay.mesh.rotation.y = Math.PI / 2;
    scene.add(this.landfillDisplay.mesh);
  }

  private addBin(binState: BinState): void {
    const b = WORLD.bins;
    const t = b.wallThickness;
    const group = this.binField.get(binState.id).group;
    const zone: Zone = {
      id: binState.id,
      center: new THREE.Vector3(),
      yaw: 0,
      half: new THREE.Vector3(b.length / 2 - t, b.height / 2, b.width / 2 - t),
      follow: group,
      bottom: binBottom(),
    };

    const color = MATERIALS[binState.accepts].color;
    const layerGeo = new THREE.BoxGeometry(b.length - 2 * t - 0.02, 1, b.width - 2 * t - 0.02).translate(0, 0.5, 0);
    const layers = new Map<MaterialId, THREE.Mesh>();
    for (const m of MATERIAL_IDS) {
      const mesh = new THREE.Mesh(layerGeo, debrisMaterial(m));
      mesh.receiveShadow = true;
      mesh.visible = false;
      group.add(mesh);
      layers.set(m, mesh);
    }

    // Scale display on the front (local −X) wall of the bin.
    const display = new ScaleDisplay(1.4, 0.7, hex(color));
    display.mesh.position.set(-b.length / 2 - 0.02, b.rimHeight - 0.37, 0);
    display.mesh.rotation.y = -Math.PI / 2;
    group.add(display.mesh);

    this.bins.push({
      zone, state: binState, layers, display,
      // After a reload, the accepted material goes at the bottom.
      order: [binState.accepts, ...MATERIAL_IDS.filter((m) => m !== binState.accepts)].filter((m) => binState.contents[m] > 0),
    });
  }

  /** Fixed rate: count items that stayed long enough inside a container. */
  fixedUpdate(dt: number): void {
    const seen = new Set<number>();
    for (const item of [...this.items.all()]) {
      if (this.carry.isHeld(item)) continue;
      const t = item.body.translation();
      const zone = this.zoneAt(t.x, t.y, t.z);
      if (!zone) continue;
      seen.add(item.id);
      const entry = this.inside.get(item.id);
      const time = entry && entry.zone === zone.id ? entry.t + dt : dt;
      if (time < CONTAINERS.depositDelayS) {
        this.inside.set(item.id, { zone: zone.id, t: time });
        continue;
      }
      if (isFind(item.def.id)) {
        this.items.despawn(item);
        this.inside.delete(item.id);
        this.events.emit('findDamaged', { id: item.def.id, position: { x: t.x, y: t.y, z: t.z } });
        continue;
      }
      // Full bin or landfill: the item stays where it is (on top of the pile).
      if (!canDeposit(this.state, zone.id, item.def.massKg)) {
        const key = `${item.id}|${zone.id}`;
        if (!this.warnedFull.has(key)) {
          this.warnedFull.add(key);
          this.events.emit('containerFull', { containerId: zone.id, position: { x: t.x, y: t.y, z: t.z } });
        }
        continue;
      }
      const res = item.def.composite
        ? depositMixed(this.state, zone.id, compositeSplit(item.def))
        : (item.def.bale ? depositBale : deposit)(this.state, zone.id, item.def.material, item.def.massKg);
      const view = this.bins.find((v) => v.zone.id === zone.id);
      if (view) {
        for (const m of MATERIAL_IDS) {
          if ((m === res.material || (res.mixed?.[m] ?? 0) > 0) && !view.order.includes(m)) view.order.push(m);
        }
      }
      this.items.despawn(item);
      this.inside.delete(item.id);
      this.dirty = true;
      this.events.emit('itemDeposited', { ...res, itemId: item.id, position: { x: t.x, y: t.y, z: t.z } });
    }
    for (const id of this.inside.keys()) if (!seen.has(id)) this.inside.delete(id);
  }

  /** Per frame: refresh displays and piles when something changed. */
  frameUpdate(): void {
    if (!this.dirty) return;
    this.dirty = false;
    const b = WORLD.bins;
    for (const v of this.bins) {
      const sale = previewSale(this.state.market, v.state);
      // Total height grows with mass up to the capacity; each material gets its share, stacked in arrival order.
      const maxH = b.height - b.wallThickness - 0.05;
      const fill = Math.min(sale.totalKg / v.state.capacityKg, 1);
      const totalH = fill * maxH;
      let y = binBottom() + b.wallThickness;
      for (const m of MATERIAL_IDS) v.layers.get(m)!.visible = false;
      for (const m of v.order) {
        const h = sale.totalKg > 0 ? (totalH * v.state.contents[m]) / sale.totalKg : 0;
        if (h < 0.004) continue;
        const mesh = v.layers.get(m)!;
        mesh.visible = true;
        mesh.position.set(0, y, 0);
        mesh.scale.y = h;
        y += h;
      }
      const purityColor = sale.purity >= 0.95 ? '#7ddc7a' : sale.purity >= 0.8 ? '#f2c230' : '#ff6b5b';
      v.display.draw([
        { text: fr.binNames[v.state.accepts], size: 34, color: hex(MATERIALS[v.state.accepts].color), bold: true },
        { text: fr.kg(sale.totalKg), size: 58, bold: true },
        fill >= 0.999
          ? { text: fr.office.full, size: 38, color: '#ff6b5b', bold: true }
          : { text: `${Math.round(fill * 100)} % · ${fr.scale.value(fr.eur(sale.revenue))}`, size: 34 },
        { text: fr.scale.purity(sale.purity), size: 30, color: sale.totalKg > 0 ? purityColor : '#7a8590' },
      ]);
    }
    const today = totalMass(this.state.landfill.today);
    this.landfillDisplay.draw([
      { text: fr.binSigns.waste, size: 34, color: '#c9a27a', bold: true },
      { text: fr.scale.today(fr.kg(today)), size: 40, bold: true },
      { text: fr.scale.cost(fr.eur(landfillCostToday(this.state))), size: 34 },
      { text: fr.scale.remaining(fr.kg(landfillRemainingKg(this.state))), size: 30, color: '#9fb0bf' },
    ]);
  }

  /** Call after the bins' state objects were replaced (new game, load, new day). */
  resync(): void {
    this.warnedFull.clear();
    // Bins bought or gone (new game): views follow the state (BinField must be synced first).
    for (const v of [...this.bins]) if (!this.state.bins.some((b) => b.id === v.zone.id)) this.bins.splice(this.bins.indexOf(v), 1);
    for (const b of this.state.bins) if (!this.bins.some((v) => v.zone.id === b.id)) this.addBin(b);
    for (const v of this.bins) {
      v.state = this.state.bins.find((b) => b.id === v.zone.id)!;
      v.order = [v.state.accepts, ...MATERIAL_IDS.filter((m) => m !== v.state.accepts)].filter((m) => v.state.contents[m] > 0);
    }
    this.inside.clear();
    this.dirty = true;
  }

  /** Call after changing the state from outside (debug, new day, load). */
  markDirty(): void {
    for (const v of this.bins) v.order = v.order.filter((m) => v.state.contents[m] > 0);
    this.dirty = true;
  }

  /** Whether a point is inside a bin, or in the landfill's pit. */
  isInside(p: { x: number; y: number; z: number }): boolean {
    return this.zoneAt(p.x, p.y, p.z) !== null;
  }

  private zoneAt(x: number, y: number, z: number): Zone | null {
    for (const v of this.bins) if (inZone(v.zone, x, y, z)) return v.zone;
    return inZone(this.landfillZone, x, y, z) ? this.landfillZone : null;
  }
}

function inZone(zone: Zone, x: number, y: number, z: number): boolean {
  if (zone.follow) {
    zone.center.set(zone.follow.position.x, zone.follow.position.y + (zone.bottom ?? 0) + zone.half.y, zone.follow.position.z);
    zone.yaw = zone.follow.rotation.y;
  }
  _local.set(x, y, z).sub(zone.center);
  if (zone.yaw !== 0) _local.applyAxisAngle(THREE.Object3D.DEFAULT_UP, -zone.yaw);
  return Math.abs(_local.x) <= zone.half.x && Math.abs(_local.y) <= zone.half.y && Math.abs(_local.z) <= zone.half.z;
}

/** Floor of a semi-buried bin, relative to the ground. */
function binBottom(): number {
  return WORLD.bins.rimHeight - WORLD.bins.height;
}
