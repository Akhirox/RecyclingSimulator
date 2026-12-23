import type { GameState } from '../state/gameState';
import type { EventBus, GameEvents } from './events';
import { LOCAL_PLAYER_ID, type CommandBus } from './commands';
import type { CarrySystem } from '../player/carry';
import type { FpsController } from '../player/fpsController';
import type { HandRun } from '../player/handRun';
import type { Soundscape } from '../audio/soundscape';
import type { HudBar } from '../ui/hudBar';
import type { Popups } from '../ui/popups';
import type { Reticle } from '../ui/reticle';
import type { ItemManager } from '../entities/items';
import { TUTORIAL, XP, type TutorialStep } from '../data/progress';
import { CARRY } from '../data/carry';
import { RARITIES } from '../data/finds';
import { WORLD } from '../data/world';
import { waitingClient } from '../systems/reception';
import { LANDFILL_ID } from '../systems/containers';
import { currentPrice } from '../systems/market';
import {
  addXp, bumpStat, canInstallAny, collectMilestones, comboWindowS, completeTutorial, installSkill, levelInfo, playerPerks, rewardHandSort, tutorialStep,
} from '../systems/progress';
import { acceptContract, countSale, payContracts } from '../systems/contracts';
import { collectFind, damagedFind, isFind } from '../systems/finds';
import { carryMinSpeedFactor } from '../systems/shop';
import { refreshBoost } from '../systems/dayEvents';
import { fr } from '../i18n/fr';

export interface ProgressionDeps {
  state: GameState;
  events: EventBus<GameEvents>;
  commands: CommandBus;
  carry: CarrySystem;
  player: FpsController;
  items: ItemManager;
  run: HandRun;
  sound: Soundscape;
  hudBar: HudBar;
  popups: Popups;
  reticle: Reticle;
  /** A deposit was counted in this bin (it bounces). */
  pulseBin(id: string): void;
  /** The find collection changed (display case). */
  onCollection(): void;
  /** Redraws the open window after an action done in it. */
  refreshScreen(): void;
}

/**
 * Ties the player's progression (GDD § 9.1) to what happens in the game: rewards for hand sorting, rare finds,
 * contracts, challenges, levels and the guided first steps, with their feedback.
 */
export class Progression {
  private level = 1;
  private day = 0;
  private checkIn = 0;

  constructor(private readonly d: ProgressionDeps) {
    const { state, events, commands, carry, player, run } = d;
    carry.onLetGo = (item, thrown) => run.onLetGo(item, thrown, player.position);
    events.on('itemDeposited', (e) => this.onDeposit(e));
    events.on('findDamaged', (e) => {
      const eur = damagedFind(state, e.id);
      d.popups.spawn(e.position, `+${fr.eur0(eur)}`, 'neutral');
      d.hudBar.toast(fr.finds.damaged(fr.items[e.id as keyof typeof fr.items], fr.eur0(eur)));
    });
    commands.register('installSkill', (c) => {
      if (!installSkill(state, c.skill)) return;
      this.sync();
      this.tutorial('module');
      d.sound.fanfare('small');
      d.refreshScreen();
    });
    commands.register('acceptContract', (c) => {
      const k = acceptContract(state, c.contractId);
      if (k) d.hudBar.toast(fr.contracts.accepted(fr.contracts.clients[k.client]));
      d.refreshScreen();
    });
    commands.register('keepFind', () => this.keepFind());
  }

  /** After a new game, a load, or a module: applies the modules to the player's body and the day's prices. */
  sync(): void {
    const { state, carry, player, run } = this.d;
    const p = playerPerks(state);
    carry.force = p.force;
    carry.reach = p.reach;
    carry.cluster = p.cluster;
    const slow = carryMinSpeedFactor(state);
    carry.minSpeedFactor = slow + (1 - slow) * p.lighten;
    player.perkSpeed = p.speed;
    run.windowS = comboWindowS(state);
    refreshBoost(state);
    this.d.onCollection();
  }

  /** A game starts (new or loaded): forget the previous one's combo and level. */
  begin(): void {
    this.level = levelInfo(this.d.state.player.xp).level;
    this.d.run.reset();
  }

  /** Fixed rate, while playing. */
  fixedUpdate(dt: number): void {
    const { run, carry, state, hudBar } = this.d;
    // The combo does not carry over to the next day.
    if (state.day !== this.day) {
      this.day = state.day;
      run.reset();
    }
    run.fixedUpdate(dt);
    if (carry.heldItem) this.tutorial('grab');
    if (state.ledger.clearedAtMin !== null) this.tutorial('clear');
    this.checkIn -= dt;
    if (this.checkIn > 0) return;
    this.checkIn = 0.5;
    for (const m of collectMilestones(state)) {
      hudBar.toast(fr.challenges.toast(fr.challenges.stats[m.stat](m.target), m.xp, m.eur ? fr.eur0(m.eur) : ''));
      this.d.sound.fanfare('small');
    }
    for (const o of payContracts(state)) {
      hudBar.toast(fr.contracts.done(fr.contracts.clients[o.contract.client], fr.eur0(o.contract.rewardEur)));
      this.d.sound.fanfare('small');
    }
    const level = levelInfo(state.player.xp).level;
    if (level > this.level) {
      this.level = level;
      hudBar.banner(fr.robot.levelUpTitle(level), canInstallAny(state) ? fr.robot.levelUpSub : '', 'level');
      this.d.sound.fanfare('level');
    }
  }

  /** A bin was sold: counters and contracts. */
  onSale(rec: { material: 'steel' | 'aluminium' | 'copper' | 'waste'; revenue: number } & Parameters<typeof countSale>[1]): void {
    const { state } = this.d;
    // The mixed-waste skip is hauled away at a cost: nothing sold.
    if (rec.revenue <= 0) return;
    bumpStat(state, 'soldEur', rec.revenue);
    addXp(state, rec.revenue * XP.perEuroSold);
    countSale(state, rec);
    this.tutorial('sell');
  }

  onClientServed(): void {
    bumpStat(this.d.state, 'clients', 1);
    addXp(this.d.state, XP.clientServed);
  }

  /** Validates a guided step if it is the current one (and those after it already met by the state). */
  private tutorial(step: TutorialStep): void {
    const { state, hudBar, sound } = this.d;
    const r = completeTutorial(state, step);
    if (!r) return;
    sound.fanfare('small');
    if (r.finished) hudBar.toast(fr.tutorial.done(fr.eur0(TUTORIAL.giftEur)));
    else if (tutorialStep(state) === 'module' && Object.keys(state.player.skills).length > 0) this.tutorial('module');
    else if (tutorialStep(state) === 'sell' && state.player.stats.soldEur > 0) this.tutorial('sell');
  }

  private onDeposit(e: GameEvents['itemDeposited']): void {
    const { state, run, sound, popups, reticle } = this.d;
    const hand = run.deposit(e);
    sound.deposit(e, hand);
    let text = fr.popup.deposit(fr.kg(e.kg), fr.materialsLower[e.material]);
    if (e.mixed) text = fr.composite.binned(fr.kg(e.kg));
    else if (!e.correct) text += ` — ${e.containerId === LANDFILL_ID ? fr.popup.lost : fr.popup.wrongBin}`;
    else if (hand.own && e.material !== 'waste') text += fr.popup.value(fr.eur(e.kg * currentPrice(state.market, e.material)));
    if (hand.own && e.correct) {
      const r = rewardHandSort(state, { material: e.material, kg: e.kg, combo: hand.combo, throwM: hand.throwM, sheltered: this.sheltered() });
      if (r.longThrow) text += fr.sort.longThrow(hand.throwM);
      this.d.hudBar.xpGain(r.xp);
      if (r.comboEur > 0) {
        this.d.hudBar.toast(fr.sort.comboBonus(hand.combo, fr.eur0(r.comboEur)));
        sound.cash();
      }
      this.tutorial(e.material === 'waste' ? 'waste' : 'metal');
      if (hand.throwM >= TUTORIAL.throwM) this.tutorial('throw');
      if (hand.combo >= TUTORIAL.combo) this.tutorial('combo');
    }
    const kind = !e.correct ? 'bad' : e.containerId === LANDFILL_ID ? 'neutral' : 'good';
    popups.spawn(e.position, text, kind, hand.own);
    if (hand.own) reticle.hit(e.correct, hand.combo);
    if (e.containerId !== LANDFILL_ID) this.d.pulseBin(e.containerId);
  }

  private sheltered(): boolean {
    const s = this.d.state.shelter, p = this.d.player.position;
    if (!s) return false;
    const turned = s.rot % 2 === 1, w = WORLD.shelter.w / 2, d = WORLD.shelter.d / 2;
    return Math.abs(p.x - s.x) <= (turned ? d : w) && Math.abs(p.z - s.z) <= (turned ? w : d);
  }

  /** The find held or aimed at, if any. */
  get findInHand(): boolean {
    const it = this.d.carry.heldItem ?? this.d.carry.aimed;
    return !!it && isFind(it.def.id);
  }

  private keepFind(): void {
    const { state, carry, items, hudBar, sound, commands } = this.d;
    const it = carry.heldItem ?? carry.aimed;
    if (!it || !isFind(it.def.id) || items.get(it.id) !== it) return;
    if (carry.isHeld(it)) commands.dispatch({ type: 'release', playerId: LOCAL_PLAYER_ID });
    const r = collectFind(state, it.def.id);
    items.despawn(it);
    carry.aimed = null;
    const name = fr.items[r.id as keyof typeof fr.items];
    hudBar.xpGain(r.xp);
    if (r.isNew) {
      hudBar.banner(fr.finds.newTitle, fr.finds.newSub(name, fr.finds.rarity[r.rarity]), 'find', `#${RARITIES[r.rarity].color.toString(16).padStart(6, '0')}`);
      sound.fanfare('find');
      this.d.onCollection();
    } else {
      hudBar.toast(fr.finds.sold(name, fr.eur0(r.eur)));
      sound.cash();
    }
  }

  /** Where the current guided step takes place, for the marker (null: nowhere in particular). */
  tutorialTarget(): { x: number; y: number; z: number } | null {
    const { state, items, carry } = this.d;
    const step = tutorialStep(state);
    const bin = state.bins[0];
    switch (step) {
      case 'grab': {
        for (const it of items.all()) if (it.def.massKg <= CARRY.maxCarryMassKg) { const p = it.body.translation(); return { x: p.x, y: p.y + 0.6, z: p.z }; }
        // Nothing to sort yet: the client at the barrier comes first (GDD § 4.6).
        const D = WORLD.weighbridge;
        return waitingClient(state) ? { x: D.x - 1.9, y: 1.9, z: D.z } : null;
      }
      case 'metal': {
        const m = carry.heldItem?.def.material;
        if (!m || m === 'waste') return null;
        const b = state.bins.find((x) => x.accepts === m) ?? bin;
        return { x: b.x, y: 2.1, z: b.z };
      }
      case 'waste':
        return { x: WORLD.landfill.x, y: 1.6, z: WORLD.landfill.z };
      case 'sell':
        return { x: WORLD.office.x + WORLD.office.door.offsetX, y: 3.1, z: WORLD.office.z - WORLD.office.d / 2 - 0.4 };
      default:
        return null;
    }
  }
}
