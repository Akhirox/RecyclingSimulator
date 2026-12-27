import * as THREE from 'three';
import { FACTORY, METALS, PLANT_IDS, PRODUCTS, type PlantId, type Product } from '../data/factory';
import type { GameState } from '../state/gameState';
import type { Input } from './input';
import { LOCAL_PLAYER_ID, type CommandBus } from './commands';
import type { HudBar } from '../ui/hudBar';
import type { Popups } from '../ui/popups';
import type { Soundscape } from '../audio/soundscape';
import type { Refinery } from '../entities/refinery';
import { CONSOLE } from '../entities/refineryPlants';
import type { MetalCart } from '../player/metalCart';
import { openIntake } from '../systems/metalFlow';
import { FACTORY_SITE } from '../data/factory';
import { buyFactory, deliverOrder, emptyCart, factoryKg, loadCart, isBuilt, pour, pourHeat, readyGoods, shipProduct, storeCapacity, tickFactory, type FactoryEvent } from '../systems/factory';
import { plantStatus, type FactoryHandlers } from '../ui/factoryView';
import { fr } from '../i18n/fr';

export interface FactoryDeskDeps {
  state: GameState;
  commands: CommandBus;
  input: Input;
  refinery: Refinery;
  cart: MetalCart;
  /** What came in by belt since the last step. */
  fed(): FactoryEvent[];
  /** The first workshop brings the intake: the yard changed. */
  syncWorld(): void;
  hudBar: HudBar;
  popups: Popups;
  sound(): Soundscape | null;
  /** Bins' contents changed. */
  binsChanged(): void;
  /** Something was bought. */
  bought(): void;
  /** Redraws the open window. */
  redraw(): void;
  onXp(xp: number): void;
}

/** The refinery played (GDD § 14): its orders, its clock, what it tells the player, and the consoles. */
export class FactoryDesk {
  private events: FactoryEvent[] = [];
  private fullTold = false;
  private readonly at = new THREE.Vector3();
  /** Heat to show in the player's gauge, and whether it is right. */
  gauge: { heat: number; right: boolean } | null = null;

  constructor(private readonly d: FactoryDeskDeps) {
    const { state, commands, hudBar } = d;
    commands.register('buyFactory', (c) => {
      if (!buyFactory(state, c.item)) return;
      if (c.item === 'mill') d.syncWorld();
      else d.refinery.sync(state);
      const name = fr.factory.items[c.item];
      if (c.item === 'land') hudBar.banner(fr.factory.landTitle, fr.factory.landSub);
      else hudBar.toast(c.item in state.factory.plants && state.factory.plants[c.item as PlantId].buildLeft > 0 ? fr.factory.siteToast(name) : fr.factory.boughtToast(name));
      d.bought();
    });
    commands.register('shipProduct', (c) => {
      const l = shipProduct(state, c.stage, c.metal);
      if (l) hudBar.toast(fr.factory.soldToast(fr.factory.goods(l.kg, l.stage, l.metal), fr.eur0(l.eur)));
      d.redraw();
    });
    commands.register('shipReady', () => {
      const eur = readyGoods(state).reduce((a, g) => a + (shipProduct(state, g.stage, g.metal)?.eur ?? 0), 0);
      if (eur > 0) hudBar.toast(fr.factory.soldAllToast(fr.eur0(eur)));
      d.redraw();
    });
    commands.register('deliverOrder', (c) => {
      const o = deliverOrder(state, c.orderId);
      if (o) hudBar.toast(fr.factory.orderToast(fr.factory.clients[o.client]));
      d.redraw();
    });
    commands.register('setPlant', (c) => {
      const p = state.factory.plants[c.plant];
      if (c.metal) p.takes[c.metal] = !p.takes[c.metal];
      else p.on = !p.on;
      d.redraw();
    });
    commands.register('setFeed', (c) => { state.factory.feed[c.metal] = !state.factory.feed[c.metal]; d.redraw(); });
    commands.register('setDrone', (c) => { state.factory.droneAt[c.metal] = c.at; d.redraw(); });
    commands.register('loadCart', (c) => {
      const kg = loadCart(state, c.binId);
      if (kg <= 0) return;
      d.binsChanged();
      const p = state.factory.cart!;
      d.sound()?.cartLoad({ x: p.x, y: 0.7, z: p.z });
      d.popups.spawn(this.at.set(p.x, 1.2, p.z), `+${fr.factory.kg(kg)}`, 'neutral', true);
    });
    commands.register('emptyCart', () => {
      const out = emptyCart(state), kg = out.reduce((a, x) => a + x.kg, 0), p = state.factory.cart;
      if (!p) return;
      if (kg <= 0) return hudBar.toast(fr.factory.fullToast);
      for (const x of out) this.events.push({ type: 'fed', ...x });
      d.sound()?.cartLoad({ x: p.x, y: 0.7, z: p.z });
      d.popups.spawn(this.at.set(p.x, 1.4, p.z), fr.factory.cart.fed(fr.factory.kg(kg)), 'good', true);
    });
    commands.register('autoShip', (c) => { state.factory.autoShip = c.on; d.redraw(); });
    commands.register('pour', () => {
      const r = pour(state);
      if (!r) return;
      d.refinery.spot('foundry', CONSOLE.x, CONSOLE.y + 0.5, CONSOLE.z, this.at);
      if (r.result === 'perfect') {
        d.popups.spawn(this.at, fr.factory.pour.perfect(fr.eur0(r.eur)), 'good', true);
        d.onXp(r.xp);
        d.sound()?.fanfare('small');
      } else d.popups.spawn(this.at, fr.factory.pour[r.result], 'neutral', true);
    });
  }

  handlers(): FactoryHandlers {
    const c = this.d.commands, playerId = LOCAL_PLAYER_ID;
    return {
      buy: (item) => c.dispatch({ type: 'buyFactory', playerId, item }),
      sell: (stage, metal) => c.dispatch({ type: 'shipProduct', playerId, stage, metal }),
      sellAll: () => c.dispatch({ type: 'shipReady', playerId }),
      deliver: (orderId) => c.dispatch({ type: 'deliverOrder', playerId, orderId }),
      power: (plant) => c.dispatch({ type: 'setPlant', playerId, plant }),
      takes: (plant, metal) => c.dispatch({ type: 'setPlant', playerId, plant, metal }),
      feed: (metal) => c.dispatch({ type: 'setFeed', playerId, metal }),
      droneAt: (metal, at) => c.dispatch({ type: 'setDrone', playerId, metal, at }),
      autoShip: (on) => c.dispatch({ type: 'autoShip', playerId, on }),
    };
  }

  /** The working day. */
  fixedUpdate(dt: number): void {
    const { state, hudBar } = this.d;
    if (state.phase !== 'work' || state.factory.owned.land === 0) return;
    this.events.push(...this.d.fed());
    for (const e of tickFactory(state, dt)) {
      this.events.push(e);
      if (e.type === 'picked') this.d.binsChanged();
      else if (e.type === 'built') {
        hudBar.banner(fr.factory.items[e.plant], fr.factory.builtSub);
        this.d.sound()?.fanfare('small');
      } else if (e.type === 'shipped') {
        hudBar.toast(`${e.orders > 0 ? `${fr.factory.orderPaid(e.orders)}. ` : ''}${fr.factory.paidToast(fr.eur0(e.eur), e.kg)}`);
        this.d.sound()?.cash();
      }
    }
    const full = storeCapacity(state) - factoryKg(state) < FACTORY.drone.minKg.steel;
    if (full && !this.fullTold && state.factory.owned.mill > 0) hudBar.toast(fr.factory.fullToast);
    this.fullTold = full || (this.fullTold && factoryKg(state) > storeCapacity(state) * 0.85);
  }

  /** Each frame: the consoles. Returns the prompt, or null. */
  frameUpdate(free: boolean, eye: THREE.Vector3, look: THREE.Vector3): string | null {
    const { state, input, refinery, commands } = this.d;
    this.gauge = null;
    const id = free ? refinery.aimed(eye, look) : null;
    if (!id || !isBuilt(state, id)) return free ? this.intakePrompt(eye, look) : null;
    if (input.wasPressed('KeyN')) commands.dispatch({ type: 'setPlant', playerId: LOCAL_PLAYER_ID, plant: id });
    if (id === 'foundry') {
      const heat = pourHeat(state), P = FACTORY.pour;
      if (heat !== null && state.factory.plants.foundry.on) {
        this.gauge = { heat, right: heat >= P.from && heat <= P.to };
        if (input.wasPressed('KeyE')) commands.dispatch({ type: 'pour', playerId: LOCAL_PLAYER_ID });
        return fr.factory.prompt.pour;
      }
    }
    return fr.factory.prompt.plant(fr.factory.items[id], plantStatus(state, id), state.factory.plants[id].on);
  }

  /** The intake explains itself to whoever looks at it. */
  private intakePrompt(eye: THREE.Vector3, look: THREE.Vector3): string | null {
    const { state } = this.d, S = FACTORY_SITE.intake;
    if (state.factory.owned.mill === 0) return null;
    this.at.set(S.x, 1.5, S.z).sub(eye);
    const d = this.at.length();
    if (d > 4 || this.at.dot(look) / d < 0.9) return null;
    return storeCapacity(state) - factoryKg(state) < 1 ? fr.factory.fullToast : fr.factory.prompt.intake;
  }

  /** What happened since the last frame, for the models. */
  takeEvents(): FactoryEvent[] {
    return this.events.splice(0);
  }

  /** In the morning: what the night shift made. */
  onMorning(made: Partial<Record<Product, number>>): void {
    const list = PRODUCTS.filter((p) => (made[p] ?? 0) >= 1).map((p) => `${fr.factory.kg(made[p]!)} de ${fr.factory.stages[p].toLowerCase()}`);
    if (list.length > 0) this.d.hudBar.toast(fr.factory.nightToast(list.join(', ')));
  }

  /** Workshop at work nearest to a point, for the sound. */
  nearestRunning(p: { x: number; z: number }): THREE.Vector3 | null {
    let best = Infinity, out: THREE.Vector3 | null = null;
    for (const id of PLANT_IDS) {
      const s = this.d.state.factory.plants[id];
      if (!isBuilt(this.d.state, id) || !s.on || !s.batch) continue;
      const v = this.d.refinery.spot(id, 0, 1.5, 0), k = Math.hypot(v.x - p.x, v.z - p.z);
      if (k < best) { best = k; out = v; }
    }
    return out;
  }
}

/** Dev tools: the whole refinery, standing, with goods in store. */
export function giveFactory(state: GameState): void {
  const o = state.factory.owned;
  const top = o.land > 0 && o.coiler > 0;
  Object.assign(o, top ? { mill: 3, foundry: 3, press: 3, coiler: 3, store: 3, drone: 3 } : { land: 1, mill: 1, foundry: 1, press: 1, coiler: 1, store: 1, drone: 1, night: 1, solar: 1 });
  openIntake(state);
  for (const [k, n] of [['extractor', 3], ['longBelt', 4], ['belt', 6], ['corner', 3]] as const) state.inventory[k] = Math.max(state.inventory[k] ?? 0, n);
  for (const p of PLANT_IDS) state.factory.plants[p].buildLeft = 0;
  for (const m of METALS) for (const p of PRODUCTS) state.factory.stock[p][m] += m === 'copper' ? 15 : 60;
}
