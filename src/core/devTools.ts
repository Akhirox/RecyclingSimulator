import * as THREE from 'three';
import type { GameState } from '../state/gameState';
import type { Session } from './session';
import type { ItemManager } from '../entities/items';
import type { FpsController } from '../player/fpsController';
import type { Screens } from '../ui/screens';
import type { DevAction } from '../ui/devView';
import type { WeatherId } from '../data/look';
import { COMPOSITE_IDS } from '../data/composites';
import { DAY_EVENTS } from '../data/dayEvents';
import { FINDS, type FindId } from '../data/finds';
import { LINE_TIERS, MACHINE_ORDER } from '../data/machines';
import { SKILLS } from '../data/progress';
import { UPGRADES } from '../data/shop';
import { WORLD } from '../data/world';
import { dropPile } from '../entities/spawn';
import { buyMachine, tierOf } from '../systems/machines';
import { buyRobot } from '../systems/team';
import { buildDecorYard, giveAllDecor } from '../systems/decor';
import { buildDemoLine } from '../systems/demoLine';
import { buyUpgrade, EXTRA_BIN_MATERIALS } from '../systems/shop';
import { refreshBoost } from '../systems/dayEvents';
import { addXp, levelInfo } from '../systems/progress';
import { drawLot } from '../systems/lots';
import { pickWeighted } from '../systems/rng';
import { giveFactory } from './factoryDesk';
import { fr } from '../i18n/fr';

export interface DevDeps {
  state: GameState;
  session: Session;
  items: ItemManager;
  player: FpsController;
  screens: Screens;
  dropHeld(): void;
  /** Rebuilds the world from the state. */
  syncWorld(): void;
  /** Back to the game. */
  resume(): void;
}

const WEATHERS: WeatherId[] = ['clear', 'cloudy', 'rain', 'mist'];

/** The test tools: used by the dev mode's window (F2) and by the debug panel (F3). */
export class DevTools {
  constructor(private readonly d: DevDeps) {}

  /** The dev mode's window, during the day. */
  open(): void {
    const { state, session, screens } = this.d;
    if (!state.sandbox || state.phase !== 'work') return;
    const r = session.clockRate, ev = state.today.event;
    screens.showDev({
      clock: r === 0 ? fr.dev.clock.freeze : r === 1 ? fr.dev.clock.normal : fr.dev.clock.fast,
      weather: fr.dev.weather(fr.events.weather[state.today.weather]),
      event: fr.dev.event(ev ? fr.events.names[ev] : fr.events.nothing),
    }, (a) => this.run(a), () => { screens.hide(); this.d.resume(); });
  }

  run(a: DevAction): void {
    const { state, session, screens } = this.d;
    this.act(a);
    // These two change the screen themselves.
    if (a === 'endDay' || a === 'restart') return;
    if (screens.current === 'dev') this.open();
    session.refreshScreen();
    void state;
  }

  private act(a: DevAction): void {
    const { state, session, items, player } = this.d;
    switch (a) {
      case 'clock': session.clockRate = session.clockRate === 1 ? 4 : session.clockRate === 4 ? 0 : 1; break;
      case 'weather': state.today.weather = WEATHERS[(WEATHERS.indexOf(state.today.weather) + 1) % WEATHERS.length]; break;
      case 'event': {
        const all = [null, ...DAY_EVENTS.map((e) => e.id)];
        state.today.event = all[(all.indexOf(state.today.event) + 1) % all.length];
        refreshBoost(state);
        break;
      }
      case 'endDay': session.endDay(true); break;
      case 'client': session.debugClient(); break;
      case 'queue': session.debugQueue(4); break;
      case 'suspect': session.debugSuspect(); break;
      case 'lot': dropPile(items, drawLot('encombrants', 250, state), WORLD.unloadingZone); break;
      case 'find': {
        const p = player.position, id = pickWeighted(state, Object.fromEntries(FINDS.map((f) => [f.id, 1])) as Record<FindId, number>);
        items.spawn(id, { x: p.x - Math.sin(player.yaw) * 2, y: 1.2, z: p.z - Math.cos(player.yaw) * 2 }, new THREE.Quaternion());
        break;
      }
      case 'composites': {
        // Side by side in front of the player.
        const p = player.position, sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
        COMPOSITE_IDS.forEach((id, i) => {
          const side = (i - (COMPOSITE_IDS.length - 1) / 2) * 1.2;
          items.spawn(id, { x: p.x - sin * 2.5 + cos * side, y: 0.9, z: p.z - cos * 2.5 - sin * side }, new THREE.Quaternion());
        });
        break;
      }
      case 'clean': this.d.dropHeld(); items.clear(); break;
      case 'fillBins':
        for (const b of state.bins) b.contents[b.accepts] = Math.max(b.contents[b.accepts], Math.round(b.capacityKg * 0.95));
        this.d.syncWorld();
        break;
      case 'unlock':
        // Several passes: some need another one first.
        for (let pass = 0; pass < 3; pass++) for (const u of UPGRADES) {
          for (let n = 0; n < u.prices.length; n++) if (!buyUpgrade(state, u.id, u.id === 'extraBin' ? EXTRA_BIN_MATERIALS[n % EXTRA_BIN_MATERIALS.length] : undefined)) break;
        }
        this.d.syncWorld();
        break;
      case 'machines': for (const k of MACHINE_ORDER) buyMachine(state, k); break;
      case 'robots': for (let i = 0; i < 3; i++) buyRobot(state); this.d.syncWorld(); break;
      case 'demo': buildDemoLine(state); this.d.syncWorld(); break;
      case 'lineTier': {
        // Every piece to the next tier, then back to the first.
        const pieces = [...state.machines];
        const t = pieces.length > 0 ? (tierOf(pieces[0]) % LINE_TIERS.length) + 1 : 1;
        for (const m of pieces) m.tier = t;
        this.d.syncWorld();
        break;
      }
      case 'factory': giveFactory(state); this.d.syncWorld(); break;
      case 'decor': giveAllDecor(state); this.d.syncWorld(); break;
      case 'decorYard': buildDecorYard(state); this.d.syncWorld(); break;
      case 'level': { const l = levelInfo(state.player.xp); addXp(state, l.need - l.into); break; }
      case 'modules': for (const s of SKILLS) state.player.skills[s.id] = s.maxLevel; this.d.syncWorld(); break;
      case 'tutorial': state.player.tutorial = 0; break;
      case 'tips': state.player.tips = []; break;
      case 'restart': session.newGame(true); break;
    }
  }
}
