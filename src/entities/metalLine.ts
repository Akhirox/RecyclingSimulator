import * as THREE from 'three';
import { BALES } from '../data/items';
import { FACTORY, type Metal } from '../data/factory';
import { LINE, LINE_TIERS } from '../data/machines';
import type { GameState, MachineState } from '../state/gameState';
import { feedIntake, takeBale, wanted, type FactoryEvent } from '../systems/factory';
import { tierOf } from '../systems/machines';
import { outletBin, outletDrop, outletLink, type OutletLink } from '../systems/metalFlow';
import type { ConveyorSystem, PieceStatus } from './conveyors';
import type { Item, ItemManager } from './items';

/** What a bin outlet is doing: pressing, waiting for metal or room, or not connected. */
export interface OutletInfo { link: OutletLink; binId: string | null; metal: Metal | null; wants: boolean; reach: number }

const _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

/** Metal carried to the refinery in the world (GDD § 14): bales pressed at the bins' outlets, swallowed at the intake. */
export class MetalLine {
  private readonly info = new Map<string, OutletInfo & { belt: string | null; at: { x: number; z: number } }>();
  private readonly acc = new Map<string, number>();
  private lookT = 0;
  private events: FactoryEvent[] = [];

  constructor(
    private readonly state: GameState, private readonly items: ItemManager, private readonly conveyors: ConveyorSystem,
    private readonly isHeld: (it: Item) => boolean, private readonly binsChanged: () => void,
  ) {
    conveyors.onIntake = (it) => this.swallow(it);
  }

  /** After the pieces or the bins changed. */
  sync(): void {
    this.info.clear();
    for (const m of this.state.machines) if (m.kind === 'extractor') {
      const binId = outletBin(this.state, m), bin = this.state.bins.find((b) => b.id === binId), drop = outletDrop(this.state, m);
      this.info.set(m.id, { link: outletLink(this.state, m), binId, metal: (bin?.accepts as Metal) ?? null, wants: false, belt: drop?.belt.id ?? null, at: { x: drop?.x ?? 0, z: drop?.z ?? 0 }, reach: drop?.reach ?? LINE.extractor.outlet });
    }
    for (const id of [...this.acc.keys()]) if (!this.info.has(id)) this.acc.delete(id);
    this.lookT = 0;
  }

  outlet(id: string): OutletInfo | null {
    return this.info.get(id) ?? null;
  }

  status(m: MachineState): PieceStatus {
    if (m.stopped) return 'stop';
    return this.busy(m.id) ? 'run' : 'wait';
  }

  /** It is pressing a bale. */
  busy(id: string): boolean {
    const i = this.info.get(id);
    return !!i && i.link === 'ok' && i.wants && (this.acc.get(id) ?? 0) < FACTORY.bale.everyS;
  }

  fixedUpdate(dt: number): void {
    // Bins move and fill: looked at twice a second.
    if ((this.lookT -= dt) <= 0) {
      this.sync();
      this.lookT = 0.5;
      for (const i of this.info.values()) {
        const bin = this.state.bins.find((b) => b.id === i.binId);
        i.wants = !!bin && !!i.metal && wanted(this.state, i.metal, FACTORY.bale.kg[i.metal]) && bin.contents[i.metal] >= FACTORY.bale.kg[i.metal];
      }
    }
    for (const m of this.state.machines) {
      if (m.kind !== 'extractor' || m.stopped) continue;
      const i = this.info.get(m.id);
      if (!i || i.link !== 'ok' || !i.wants) continue;
      const t = (this.acc.get(m.id) ?? 0) + dt * LINE_TIERS[tierOf(m) - 1].speed;
      this.acc.set(m.id, t);
      if (t < FACTORY.bale.everyS || !i.belt || !this.conveyors.moving(i.belt)) continue;
      if (!this.clear(i.at)) continue;
      const metal = takeBale(this.state, i.binId!);
      if (!metal) { i.wants = false; continue; }
      this.acc.set(m.id, 0);
      const belt = this.state.machines.find((x) => x.id === i.belt)!;
      this.items.spawn(BALES[metal], { x: i.at.x, y: LINE.beltHeight + LINE.extractor.dropY, z: i.at.z }, _q.setFromAxisAngle(UP, (belt.rot * Math.PI) / 2).clone());
      this.binsChanged();
    }
  }

  /** Nothing on the belt where the bale drops, nor about to be there. */
  private clear(at: { x: number; z: number }): boolean {
    const gap = LINE.extractor.clearM;
    for (const it of this.items.all()) {
      const p = it.body.translation();
      if (Math.abs(p.x - at.x) < gap && Math.abs(p.z - at.z) < gap && p.y > LINE.beltHeight - 0.2 && p.y < LINE.beltHeight + 1.4) return false;
    }
    return true;
  }

  /** An item at the end of the intake: in store, unless there is no room. */
  private swallow(it: Item): boolean {
    if (this.isHeld(it) || !feedIntake(this.state, it.def.material as Metal, it.def.massKg, !!it.def.bale)) return false;
    this.events.push({ type: 'fed', metal: it.def.material as Metal, kg: it.def.massKg });
    this.items.despawn(it);
    return true;
  }

  takeEvents(): FactoryEvent[] {
    return this.events.splice(0);
  }
}
