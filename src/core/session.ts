import type { FactoryHandlers } from '../ui/factoryView';
import type { GameState, Request, SaleRecord } from '../state/gameState';
import type { SkillId } from '../data/progress';
import { createInitialState } from '../state/gameState';
import { saveGame, loadGame, clearSave } from '../state/storage';
import type { ItemManager } from '../entities/items';
import type { ContainerSystem } from '../entities/containers';
import type { Traffic } from '../entities/traffic';
import type { BinField } from '../entities/bins';
import type { DropContainers } from '../entities/dropContainers';
import type { Item } from '../entities/items';
import { formatClock } from '../systems/day';
import { dropoffFor, containerDropped, checkPickup, driverLeaves, completePickup, payoutFactor } from '../systems/dropoffs';
import { dropPile } from '../entities/spawn';
import { ITEMS, type ItemId } from '../data/items';
import { DOCKS } from '../data/docks';
import type { TeamHandlers, RobotLive } from '../ui/teamView';
import { collectBins, collectionDue } from '../systems/collection';
import { applyToAll, buyRobot, cleanName, robotById, robotResale, sellRobot, setJob, upgradeRobot } from '../systems/team';
import type { DecorHandlers } from '../ui/decorView';
import type { Screens } from '../ui/screens';
import type { HudBar } from '../ui/hudBar';
import type { CommandBus } from './commands';
import { LOCAL_PLAYER_ID } from './commands';
import { sellBin } from '../systems/market';
import { beginDay, advanceClock, canEndDay, closeDay, startNextDay, isCleared } from '../systems/day';
import { spawnArrivals, nextToGate, nextToUnload, queuedCount, startUnloading, finishUnloading, placeOrder, makeClient, arrivalWeights } from '../systems/requests';
import { fr, loadName } from '../i18n/fr';
import { ON_SHOW } from '../data/themes';
import { buyUpgrade } from '../systems/shop';
import { buyMachine, canBuyMachine, sellStock } from '../systems/machines';
import { MACHINE_ORDER } from '../data/machines';
import { upgradeLine } from '../systems/line';
import { pickWeighted } from '../systems/rng';
import { ENVIRONMENT, SAVE, VEHICLES, type CategoryId } from '../data/economy';
import { makeWeighing } from '../systems/weighing';
import { answerClient, askQuestion, comeToGate, docksFull, gateRequest, greet, tickGate, waitingClient, type GateResult } from '../systems/reception';

export interface SessionDeps {
  items: ItemManager;
  containers: ContainerSystem;
  traffic: Traffic;
  bins: BinField;
  drops: DropContainers;
  /** Whether the player holds this item (not counted as "inside" a container). */
  isHeld(item: Item): boolean;
  /** Mass (kg) of the items lying in each open unloading zone. */
  zoneKg(): number[];
  /** What a robot is doing, for the crew's panel. */
  robotLive(robotId: string): RobotLive | null;
  /** The crew changed: a robot bought (it comes out of the garage) or sold. */
  syncCrew(bought?: string): void;
  /** A robot got new orders. */
  robotOrdered(robotId: string): void;
  /** Mass (kg) of all the waste still on the site (lying around, carried, or in a pad container). */
  wasteKg(): number;
  screens: Screens;
  hudBar: HudBar;
  commands: CommandBus;
  /** Player progression hooks (GDD § 9.1). */
  onSale(rec: SaleRecord): void;
  /** A game starts: new, or loaded. */
  onBegin(): void;
  onClientServed(): void;
  /** Reception (GDD § 4.6): a client stopped at the barrier, was greeted, answered the question, or was settled. */
  onGate(r: Request, what: 'here' | 'greeted' | 'asked' | GateResult): void;
  /** The decoration tab of the shop (GDD § 8.9). */
  decor: DecorHandlers;
  /** The refinery (GDD § 14): orders from the windows, and the night shift's work. */
  factory(): FactoryHandlers;
  onMorning(made: ReturnType<typeof startNextDay>): void;
  installSkill(id: SkillId): void;
  acceptContract(id: string): void;
  /** Requests pointer lock (must be called from a user gesture). */
  play(): void;
  /** Drops whatever the player carries. */
  dropHeld(): void;
  /** Rebuilds what the state's bins and upgrades show in the world (bins, pads, billboard...). */
  syncWorld(): void;
}

/**
 * Orchestrates the day (GDD § 3): the center opens directly, vehicles deliver, the player sorts and sells
 * when they want, then the evening report and the save. The GameState object is mutated in place.
 */
export class Session {
  /** Drop-offs whose waiting driver was announced (one toast each). */
  private readonly announced = new Set<string>();
  /** Window shown last, to redraw it after an order. */
  private window: 'office' | 'shop' = 'office';
  private collects = 0;
  /** Dev mode: the clock runs this many times faster (0: stopped). */
  clockRate = 1;

  constructor(readonly state: GameState, private readonly d: SessionDeps) {
    d.commands.register('greetClient', (cmd) => {
      if (greet(this.state, cmd.requestId)) this.d.onGate(gateRequest(this.state)!, 'greeted');
    });
    d.commands.register('askClient', (cmd) => {
      if (askQuestion(this.state, cmd.requestId)) this.d.onGate(gateRequest(this.state)!, 'asked');
    });
    d.commands.register('answerClient', (cmd) => {
      const r = gateRequest(this.state);
      if (r && r.id === cmd.requestId) this.settleGate(r, answerClient(this.state, r.id, cmd.answer, docksFull(this.state, this.d.zoneKg())));
    });
    d.commands.register('sellBin', (cmd) => {
      const rec = sellBin(this.state, cmd.binId);
      if (rec) {
        this.d.onSale(rec);
        this.d.containers.markDirty();
      }
      if (this.d.screens.isOpen) this.openOffice();
    });
    d.commands.register('placeOrder', (cmd) => {
      const r = placeOrder(this.state, cmd.offerId);
      if (r) this.d.hudBar.toast(fr.orders.toast(fr.categories[r.category], fr.offers.approxKg(r.nominalKg), formatClock(r.arrivalMin)));
      if (this.d.screens.isOpen) this.openOffice();
    });
    d.commands.register('endDay', () => this.endDay(false));
    d.commands.register('buyUpgrade', (cmd) => {
      if (!buyUpgrade(this.state, cmd.upgrade, cmd.material)) return;
      this.d.syncWorld();
      this.d.containers.markDirty();
      this.saveEvening();
      this.d.hudBar.toast(fr.shop.boughtToast(fr.shop.names[cmd.upgrade]));
      if (this.d.screens.isOpen) this.openShop();
    });
    d.commands.register('buyMachine', (cmd) => {
      if (!canBuyMachine(this.state, cmd.kind)) return;
      if (!buyMachine(this.state, cmd.kind)) return;
      this.saveEvening();
      this.d.hudBar.toast(fr.machines.delivered(fr.machines.names[cmd.kind], (MACHINE_ORDER.indexOf(cmd.kind) + 1) % 10));
      if (this.d.screens.isOpen) this.openShop();
    });
    d.commands.register('upgradeLine', (cmd) => {
      const tier = upgradeLine(this.state, cmd.machineId);
      if (tier === null) return;
      this.d.syncWorld();
      this.saveEvening();
      this.d.hudBar.toast(fr.line.lineUpgraded(fr.line.tier(tier)));
      if (this.d.screens.isOpen) this.openShop();
    });
    d.commands.register('sellStock', (cmd) => {
      const refund = sellStock(this.state, cmd.kind);
      if (refund <= 0) return;
      this.saveEvening();
      this.d.hudBar.toast(fr.machines.sold(fr.eur0(refund)));
      if (this.d.screens.isOpen) this.openShop();
    });
    d.commands.register('buyRobot', () => {
      const p = buyRobot(this.state);
      if (!p) return;
      this.d.syncCrew(p.id);
      this.saveEvening();
      this.d.hudBar.toast(fr.robots.arrived(p.name));
      this.redraw();
    });
    d.commands.register('sellRobot', (cmd) => {
      const p = robotById(this.state, cmd.robotId), refund = p ? robotResale(p) : 0;
      if (!p || sellRobot(this.state, p.id) <= 0) return;
      this.d.syncCrew();
      this.saveEvening();
      this.d.hudBar.toast(fr.robots.sold(p.name, fr.eur0(refund)));
      this.redraw();
    });
    d.commands.register('robotOrder', (cmd) => {
      const p = robotById(this.state, cmd.robotId);
      if (!p) return;
      const name = cmd.name !== undefined ? cleanName(cmd.name) : '';
      if (name) p.name = name;
      if (cmd.focus) p.focus = cmd.focus;
      if (cmd.job && setJob(this.state, p, cmd.job)) this.d.robotOrdered(p.id);
      // The name field already shows a new name (redrawing would swallow the click that left it).
      if (cmd.job || cmd.focus) this.redraw();
    });
    d.commands.register('robotOrderAll', (cmd) => {
      const p = robotById(this.state, cmd.robotId);
      if (!p) return;
      applyToAll(this.state, p);
      for (const r of this.state.team.robots) this.d.robotOrdered(r.id);
      this.d.hudBar.toast(fr.team.applied);
      this.redraw();
    });
    d.commands.register('robotUpgrade', (cmd) => {
      if (!upgradeRobot(this.state, cmd.robotId, cmd.upgrade)) return;
      this.d.hudBar.toast(fr.team.fitted(robotById(this.state, cmd.robotId)!.name, fr.team.upgrades[cmd.upgrade]));
      this.saveEvening();
      this.redraw();
    });
    d.commands.register('teamOrder', (cmd) => {
      if (cmd.mode) this.state.team.mode = cmd.mode;
      if (cmd.priority) this.state.team.priority = cmd.priority;
      this.redraw();
    });
    d.commands.register('pauseCollection', (cmd) => {
      this.state.collectionPaused = cmd.paused;
      this.redraw();
    });
  }

  /** After a purchase made elsewhere (decorations): saved in the evening, the window redrawn. */
  bought(): void {
    this.saveEvening();
    this.redraw();
  }

  /** Redraws the open window after an order. */
  redraw(): void {
    if (!this.d.screens.isOpen) return;
    if (this.window === 'shop') this.openShop();
    else this.openOffice();
  }

  private teamHandlers(): TeamHandlers {
    const cmd = this.d.commands, playerId = LOCAL_PLAYER_ID;
    return {
      live: (id) => this.state.phase === 'work' ? this.d.robotLive(id) : null,
      buy: () => cmd.dispatch({ type: 'buyRobot', playerId }),
      sell: (robotId) => cmd.dispatch({ type: 'sellRobot', playerId, robotId }),
      order: (robotId, o) => cmd.dispatch({ type: 'robotOrder', playerId, robotId, ...o }),
      orderAll: (robotId) => cmd.dispatch({ type: 'robotOrderAll', playerId, robotId }),
      upgrade: (robotId, upgrade) => cmd.dispatch({ type: 'robotUpgrade', playerId, robotId, upgrade }),
      team: (o) => cmd.dispatch({ type: 'teamOrder', playerId, ...o }),
    };
  }

  /**
   * Purchases are saved in the evening only. The save holds the yard as it was at closing: written during the day, it
   * would bring back that yard with the day's gains, to be earned again.
   */
  private saveEvening(): void {
    if (this.state.phase === 'evening') saveGame(this.state);
  }

  /** Title screen. */
  boot(): void {
    const day = (save: GameState | null) => (save && save.phase !== 'over' ? save.day + (save.phase === 'evening' ? 1 : 0) : null);
    this.d.screens.showTitle(day(loadGame()), day(loadGame(true)), {
      newGame: () => this.newGame(),
      resume: () => this.continueGame(),
      dev: () => this.continueGame(true),
    });
  }

  newGame(sandbox = false): void {
    clearSave(sandbox);
    this.replaceState(createInitialState());
    this.state.sandbox = sandbox;
    this.clockRate = 1;
    this.keepRich();
    beginDay(this.state);
    this.d.onBegin();
    this.d.traffic.clear();
    this.d.drops.clear();
    this.d.items.clear();
    this.d.syncWorld();
    this.d.containers.resync();
    this.startPlaying();
  }

  /** Dev mode: the money never runs out, the centre never closes. */
  private keepRich(): void {
    if (!this.state.sandbox) return;
    this.state.money = Math.max(this.state.money, SAVE.devMoney);
    this.state.impact = Math.min(this.state.impact, ENVIRONMENT.closureAt - 40);
  }

  continueGame(sandbox = false): void {
    const save = loadGame(sandbox);
    if (!save) return this.newGame(sandbox);
    this.replaceState(save);
    this.d.onBegin();
    this.d.traffic.clear();
    this.d.drops.clear();
    this.d.items.clear();
    this.d.syncWorld();
    this.d.items.restore(this.state.looseItems);
    this.d.containers.resync();
    // Saves are written in the evening (report, shop): we come back to the shop. Anything else restarts the same day.
    if (this.state.phase === 'evening') {
      this.openShop();
      return;
    }
    beginDay(this.state);
    this.startPlaying();
  }

  /** Fixed rate, only while playing. */
  fixedUpdate(dt: number): void {
    const s = this.state;
    if (s.phase !== 'work') return;
    this.keepRich();
    for (const r of spawnArrivals(s)) {
      this.d.traffic.arrive(r.id, r.vehicle, r.weighing?.aboard, r.onShow?.slice(0, ON_SHOW[r.vehicle]?.items));
      const what = `${loadName(r)} ${fr.offers.approxKg(r.nominalKg)}`;
      this.d.hudBar.toast(r.kind === 'order' ? fr.toast.orderArrived(what)
        : r.kind === 'dropoff' ? fr.toast.dropoffArrived(what, fr.eur0(r.price))
          : fr.toast.clientArrived(fr.vehicles[r.vehicle], what, fr.eur0(r.price)));
    }
    const go = nextToUnload(s, this.d.zoneKg(), (r, dock, pad) => this.d.traffic.canEnter(r.id, dock, pad));
    if (go) {
      const next = go.request, dock = go.dock ?? 0;
      const items = startUnloading(s, next.id, dock);
      const id = next.id;
      if (next.kind === 'dropoff') {
        const pad = dropoffFor(s, id)!.padIndex;
        this.d.traffic.enterDropoff(id, pad, () => {
          const d = containerDropped(s, id);
          if (!d) return;
          this.d.drops.place(d.padIndex, items);
          this.d.hudBar.toast(fr.toast.dropped(d.padIndex + 1, formatClock(d.deadlineMin)));
        }, () => this.served(id));
      } else {
        this.d.traffic.enter(id, dock, items, () => this.served(id));
      }
    }
    this.updateGate(dt);
    this.updateDropoffs();
    this.updateCollection();
    this.updateGoal();
    this.d.traffic.update(dt);
    if (advanceClock(s, dt * this.clockRate)) {
      this.d.hudBar.toast(fr.toast.endOfDay);
      this.endDay(true);
    }
  }

  /** Reception (GDD § 4.6): the next vehicle rolls onto the weighbridge; the one stopped there waits for an answer. */
  private updateGate(dt: number): void {
    const s = this.state, traffic = this.d.traffic, zoneKg = this.d.zoneKg();
    const next = nextToGate(s, zoneKg, (r) => traffic.canCome(r.id));
    if (next && comeToGate(s, next.id)) traffic.come(next.id);
    const r = gateRequest(s);
    if (!r?.gate || !traffic.isAtGate(r.id)) return;
    const first = r.gate.onS === 0;
    this.settleGate(r, tickGate(s, r, dt, queuedCount(s), docksFull(s, zoneKg)));
    if (first && waitingClient(s)) this.d.onGate(r, 'here');
  }

  private settleGate(r: Request, out: GateResult | null): void {
    if (!out) return;
    if (r.gate?.stage === 'refused') this.d.traffic.turnAway(r.id);
    this.d.onGate(r, out);
  }

  private served(id: string): void {
    const kind = this.state.requests.find((r) => r.id === id)?.kind;
    finishUnloading(this.state, id);
    if (kind && kind !== 'order') this.d.onClientServed();
  }

  /** Drop-off containers: send the driver when emptied or due, let him wait, pay when he leaves. */
  private updateDropoffs(): void {
    const s = this.state;
    const held = this.d.isHeld;
    for (const d of s.dropoffs) {
      if (d.status !== 'onPad' && d.status !== 'pickup') continue;
      const empty = this.d.drops.itemsInside(d.padIndex, held).length === 0;
      const pid = `${d.requestId}-pickup`;
      if (checkPickup(s, d, empty)) this.d.traffic.pickup(pid, d.padIndex);
      if (d.status !== 'pickup' || !this.d.traffic.isWaitingAtPad(pid)) continue;
      if (!empty && !this.announced.has(pid)) {
        this.announced.add(pid);
        this.d.hudBar.toast(fr.toast.driverWaiting(d.padIndex + 1));
      }
      if (!driverLeaves(s, d, empty)) continue;
      const factor = empty ? payoutFactor(d, d.emptiedAtMin ?? s.clockMin) : 0;
      const pay = completePickup(s, d, empty);
      this.d.drops.remove(d.padIndex, held);
      this.d.traffic.load(pid);
      const n = d.padIndex + 1;
      this.d.hudBar.toast(pay <= 0 ? fr.toast.returnedFull(n)
        : factor < 1 ? fr.toast.returnedLate(n, fr.eur(pay), Math.round((1 - factor) * 100))
          : fr.toast.returned(n, fr.eur(pay)));
    }
  }

  /** Collection contract: calls the truck when a bin is nearly full; it sells when it reaches the weighbridge. */
  private updateCollection(): void {
    const s = this.state;
    if (this.d.traffic.collecting || !collectionDue(s)) return;
    this.d.traffic.collect(`collect-${++this.collects}`, () => {
      const sold = collectBins(s);
      if (sold.length === 0) return;
      for (const rec of sold) this.d.onSale(rec);
      this.d.containers.markDirty();
      this.d.hudBar.toast(fr.collection.toast(sold.length, fr.eur(sold.reduce((a, r) => a + r.revenue, 0))));
    });
  }

  /** The day's goal: announce once when everything has been dealt with. */
  private updateGoal(): void {
    const s = this.state;
    if (s.ledger.clearedAtMin !== null || !isCleared(s, this.d.wasteKg())) return;
    s.ledger.clearedAtMin = s.clockMin;
    this.d.hudBar.toast(fr.goal.clearedToast);
  }

  /** Closing: every container still here is settled (paid if empty, by its lateness; nothing if not). */
  private settleDropoffs(): void {
    const s = this.state;
    const held = this.d.isHeld;
    for (const d of s.dropoffs) {
      if (d.status === 'done') continue;
      const empty = this.d.drops.has(d.padIndex) && this.d.drops.itemsInside(d.padIndex, held).length === 0;
      checkPickup(s, d, empty);
      completePickup(s, d, empty);
    }
    this.d.drops.clear();
    this.announced.clear();
  }

  /** Dev: a client whose weight does not match arrives now. */
  debugSuspect(): void {
    const s = this.state;
    if (s.phase !== 'work') return;
    const r = makeClient(s, 'carTrailer', 'toutVenant', `d${s.day}-c${++s.requestSeq}`, s.clockMin);
    r.weighing = makeWeighing(s, r);
    s.requests.push(r);
    s.ledger.clients.total++;
  }

  /** Dev: a queue of clients on the road. */
  debugQueue(n: number): void {
    for (let i = 0; i < n; i++) this.debugClient();
  }

  /** Debug: the next scheduled vehicle arrives now, or an extra client if none is left. */
  debugClient(): void {
    const s = this.state;
    if (s.phase !== 'work') return;
    const next = s.requests.find((r) => r.status === 'scheduled' && r.arrivalMin > s.clockMin);
    if (next) {
      next.arrivalMin = s.clockMin;
      return;
    }
    const vehicle = pickWeighted(s, arrivalWeights(s, s.clockMin));
    const category = pickWeighted(s, VEHICLES[vehicle].categories as Record<CategoryId, number>);
    s.requests.push(makeClient(s, vehicle, category, `d${s.day}-c${++s.requestSeq}`, s.clockMin));
    s.ledger.clients.total++;
  }

  /** Office computer: clients, sales and closing. The day goes on behind it. */
  openOffice(): void {
    if (this.state.phase !== 'work') return;
    const cmd = this.d.commands;
    this.window = 'office';
    this.d.screens.showOffice(this.state, this.d.zoneKg(), this.d.wasteKg(), {
      order: (offerId) => cmd.dispatch({ type: 'placeOrder', playerId: LOCAL_PLAYER_ID, offerId }),
      sell: (binId) => cmd.dispatch({ type: 'sellBin', playerId: LOCAL_PLAYER_ID, binId }),
      endDay: () => cmd.dispatch({ type: 'endDay', playerId: LOCAL_PLAYER_ID }),
      resume: () => { this.d.screens.hide(); this.d.play(); },
      shop: () => this.openShop(),
      contract: (id) => this.d.acceptContract(id),
      pauseCollection: (paused) => cmd.dispatch({ type: 'pauseCollection', playerId: LOCAL_PLAYER_ID, paused }),
      team: this.teamHandlers(),
      factory: this.d.factory(),
    });
  }

  /** The player's robot: modules, challenges, finds. Opens anywhere during the day, and from the shop in the evening. */
  openRobot(): void {
    const s = this.state;
    this.d.screens.showRobot(s, {
      install: (id) => this.d.installSkill(id),
      close: () => {
        if (s.phase === 'evening') return this.openShop();
        this.d.screens.hide();
        this.d.play();
      },
    });
  }

  /** Redraws the office or robot window after an action done in it. */
  refreshScreen(): void {
    const open = this.d.screens.current;
    if (open === 'robot') this.openRobot();
    else if (open === 'office') this.openOffice();
    else if (open === 'shop' && this.state.phase === 'work') this.openShop();
  }

  /**
   * Ends the day. `force` (closing time, debug): vehicles in the yard drop their load at once, those still queued (or an
   * order not delivered yet) unload instantly. Otherwise only once every vehicle has come. Then the goal is judged
   * on the waste still on the site.
   */
  endDay(force: boolean): void {
    const s = this.state;
    if (s.phase !== 'work') return;
    if (force) {
      this.d.traffic.flush();
      for (const r of s.requests) {
        if (r.status === 'scheduled' && r.kind !== 'order') r.status = 'done';
        if (r.status !== 'scheduled' && r.status !== 'queued' && r.status !== 'gate') continue;
        // A drop-off with no pad left is dumped like the others.
        if (r.kind === 'dropoff') r.kind = 'fee';
        r.status = 'queued';
        // On the emptiest dock.
        const kg = this.d.zoneKg(), dock = kg.indexOf(Math.min(...kg));
        dropPile(this.d.items, startUnloading(s, r.id, dock), DOCKS[dock].zone);
        finishUnloading(s, r.id);
      }
    } else if (!canEndDay(s)) {
      return;
    }
    this.d.dropHeld();
    const leftoverKg = this.d.wasteKg();
    this.settleDropoffs();
    this.d.traffic.clear();
    this.d.dropHeld();
    s.looseItems = this.d.items.snapshot();
    const report = closeDay(s, leftoverKg);
    this.d.containers.markDirty();
    this.keepRich();
    if (report.gameOver) clearSave(s.sandbox);
    else saveGame(s);
    this.d.screens.showReport(s, report, s.looseItems.filter((l) => !ITEMS[l.def as ItemId]?.find && !ITEMS[l.def as ItemId]?.bale).length, () => {
      if (report.gameOver) {
        this.d.screens.showGameOver(report.gameOver, report.day, () => this.newGame(s.sandbox));
        return;
      }
      this.openShop();
    });
  }

  /** Shop: in the evening, then the next day; during the day, from the office (back to the office). */
  private openShop(): void {
    const s = this.state;
    const cmd = this.d.commands;
    this.keepRich();
    this.window = 'shop';
    this.d.screens.showShop(s, {
      team: this.teamHandlers(),
      decor: this.d.decor,
      factory: this.d.factory(),
      buy: (upgrade, material) => cmd.dispatch({ type: 'buyUpgrade', playerId: LOCAL_PLAYER_ID, upgrade, material }),
      buyMachine: (kind) => cmd.dispatch({ type: 'buyMachine', playerId: LOCAL_PLAYER_ID, kind }),
      upgradeLine: (machineId) => cmd.dispatch({ type: 'upgradeLine', playerId: LOCAL_PLAYER_ID, machineId }),
      robot: () => this.openRobot(),
      sellStock: (kind) => cmd.dispatch({ type: 'sellStock', playerId: LOCAL_PLAYER_ID, kind }),
      next: () => {
        if (s.phase === 'work') return this.openOffice();
        const made = startNextDay(s);
        saveGame(s);
        this.d.containers.markDirty();
        this.startPlaying();
        this.d.onMorning(made);
      },
    });
  }

  private startPlaying(): void {
    this.d.screens.hide();
    this.d.play();
  }

  private replaceState(next: GameState): void {
    for (const k of Object.keys(this.state)) delete (this.state as unknown as Record<string, unknown>)[k];
    Object.assign(this.state, next);
  }
}
