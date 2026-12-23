import * as THREE from 'three';
import { RECEPTION, PERSONAS } from '../data/reception';
import type { GameState, Request } from '../state/gameState';
import { docksFull, gateRequest, moodOf, personOf, type GateAnswer, type GateResult, type Person } from '../systems/reception';
import { dockCount } from '../systems/docks';
import { padCount, zoneLimitKg } from '../systems/shop';
import { supplement } from '../systems/weighing';
import type { Entrance } from '../entities/entrance';
import type { Traffic } from '../entities/traffic';
import type { WeighbridgeDisplay } from '../entities/weighbridge';
import type { Soundscape } from '../audio/soundscape';
import { ReceptionView, type CardData } from '../ui/receptionView';
import type { HudBar } from '../ui/hudBar';
import { fr } from '../i18n/fr';
import { LOCAL_PLAYER_ID, type CommandBus } from './commands';
import type { Input } from './input';

export interface ReceptionDeps {
  state: GameState;
  input: Input;
  commands: CommandBus;
  traffic: Traffic;
  hudBar: HudBar;
  bridge: WeighbridgeDisplay;
  entrance: Entrance;
  sound: () => Soundscape | null;
  /** The player's feet and eyes. */
  feet: () => { x: number; z: number };
  zoneKg: () => number[];
}

const _head = new THREE.Vector3();

const pick = <T>(list: readonly T[], seed: number): T => list[seed % list.length];

/**
 * The player at the reception (GDD § 4.6): who they talk to, the keys, the words, the voices. It only sends commands:
 * the rules are in systems/reception.ts.
 */
export class ReceptionDesk {
  private readonly view: ReceptionView;
  /** The client being talked to, and how. */
  private talk: { id: string; intercom: boolean; age: number } | null = null;
  private said: CardData['lines'] = [];
  private person: Person | null = null;
  private personId = '';
  private bubble: { id: string; text: string; leftS: number } | null = null;

  constructor(root: HTMLElement, private readonly d: ReceptionDeps) {
    this.view = new ReceptionView(root);
  }

  private who(r: Request): Person {
    if (this.personId !== r.id || !this.person) {
      this.personId = r.id;
      this.person = personOf(r);
    }
    return this.person;
  }

  private name(p: Person): string {
    return `${pick(fr.clients.first, p.first)} ${pick(fr.clients.last, p.last)}`;
  }

  /** The client on the bridge that the player can deal with: waiting, or let in and held by full docks. */
  private present(): Request | null {
    const r = gateRequest(this.d.state);
    return r?.gate && r.kind !== 'order' && this.d.traffic.isAtGate(r.id) ? r : null;
  }

  /** From main: a client's news. */
  onGate(r: Request, what: 'here' | 'greeted' | 'asked' | GateResult): void {
    const p = this.who(r), C = fr.clients, T = fr.reception, sound = this.d.sound();
    if (what === 'here') {
      if (this.d.state.upgrades.agent === 0) sound?.weighbridge('ask');
      return;
    }
    if (what === 'greeted') {
      this.said = [{ you: false, text: `${pick(C.hello[p.persona], p.seed)} ${pick(r.kind === 'dropoff' ? C.container : C.bring[r.category], p.seed >>> 5)}` }];
      if (r.weighing) this.said.push({ you: false, text: pick(C.excuses[r.weighing.excuse], p.seed >>> 9) });
      this.d.traffic.wave(r.id, RECEPTION.waveArmS);
      this.speak(r, this.said[0].text);
      return;
    }
    if (what === 'asked') {
      const q = C.questions[r.weighing!.excuse], text = r.weighing!.cheat ? q.cheat : q.honest;
      this.said = [{ you: true, text: q.ask }, { you: false, text }];
      this.speak(r, text);
      return;
    }
    if (what.kind === 'waved') return;
    const text = T.results[what.kind](fr.eur0(Math.abs(what.eur)));
    if (what.by === 'agent') {
      if (what.eur > 0) this.d.hudBar.toast(T.byAgent(text));
    } else {
      if (text) this.d.hudBar.toast(text);
      if (what.eur < 0) this.d.hudBar.toast(T.refund(fr.eur0(-what.eur)));
      if (what.right !== null) sound?.weighbridge(what.right ? 'right' : 'wrong');
      const line = this.lastWords(r, what.kind, p);
      this.bubble = { id: r.id, text: line, leftS: RECEPTION.bubbleS };
      this.speak(r, line);
      // Unhappy drivers keep their hands on the wheel.
      this.d.traffic.wave(r.id, what.rep < 0 ? 0 : RECEPTION.waveArmS);
    }
    if (Math.abs(what.rep) >= 1) this.d.hudBar.toast(fr.reputation.toast(what.rep));
    this.talk = null;
  }

  private lastWords(r: Request, kind: GateResult['kind'], p: Person): string {
    const C = fr.clients, s = p.seed >>> 3;
    switch (kind) {
      case 'billedCheat': return pick(C.caught, s);
      case 'billedHonest': return pick(C.angry, s);
      case 'trustedHonest': return pick(C.trusted, s);
      case 'fooled': return pick(C.fooled, s);
      case 'refused': return pick(C.refused, s);
      case 'refusedCheat': return pick(C.refusedCheat, s);
      case 'refusedFull': return pick(C.refusedFull, s);
      case 'selfIn': return pick(C.selfIn, s);
      default: return r.kind !== 'dropoff' && docksFull(this.d.state, this.d.zoneKg()) ? C.hold : pick(C.bye[p.persona], s);
    }
  }

  private speak(r: Request, text: string): void {
    const p = this.who(r), syllables = PERSONAS[p.persona].syllables;
    const near = !this.talk?.intercom && this.d.traffic.headAt(r.id, _head);
    this.d.sound()?.mumble(p.voiceHz, syllables, text.length, text.trimEnd().endsWith('?'), near ? _head : null);
  }

  private answer(r: Request, answer: GateAnswer): void {
    this.d.commands.dispatch({ type: 'answerClient', playerId: LOCAL_PLAYER_ID, requestId: r.id, answer });
  }

  private pressed(...codes: string[]): boolean {
    const code = codes.find((c) => this.d.input.wasPressed(c));
    if (code) this.d.input.consume(code);
    return !!code;
  }

  /**
   * Each frame, before anything else looks at the keys. `active`: the player is in the yard with free hands on the
   * keyboard. Returns the prompt to show, if any.
   */
  frameUpdate(dt: number, active: boolean, camera: THREE.Camera): string | null {
    const s = this.d.state, R = RECEPTION, r = this.present(), g = r?.gate;
    let dist = Infinity;
    if (r && this.d.traffic.headAt(r.id, _head)) {
      const f = this.d.feet();
      dist = Math.hypot(_head.x - f.x, _head.z - f.z);
    }
    const waiting = g?.stage === 'waiting', intercom = s.upgrades.intercom > 0;
    if (this.talk && (!r || this.talk.id !== r.id || !active || (!this.talk.intercom && dist > R.leaveM))) this.talk = null;
    let prompt: string | null = null;
    if (active && r && g) {
      if (this.talk) this.keys(r, dt);
      else {
        const near = dist < R.reachM, viaE = near && this.pressed('KeyE');
        if (viaE || (intercom && this.pressed('KeyI'))) this.open(r, !viaE);
        else if (near) prompt = (waiting ? fr.reception.prompt : fr.reception.promptHeld)(pick(fr.clients.first, this.who(r).first));
      }
    }
    this.draw(dt, active, r, dist, camera);
    const on = this.d.traffic.onBridge(), w = on ? s.requests.find((x) => x.id === on.id) : undefined, odd = w?.weighing;
    this.d.bridge.update(dt, w ? w.nominalKg + (odd?.excessKg ?? 0) : 0, odd && w ? w.nominalKg : null);
    const f = this.d.feet();
    this.d.entrance.update(s, dt, this.d.traffic.barrierOpen(), !!waiting, f.x, f.z);
    return prompt;
  }

  private open(r: Request, intercom: boolean): void {
    this.talk = { id: r.id, intercom, age: 0 };
    this.bubble = null;
    if (r.gate!.stage === 'waiting') this.d.commands.dispatch({ type: 'greetClient', playerId: LOCAL_PLAYER_ID, requestId: r.id });
    else this.said = [{ you: false, text: fr.clients.hold }];
  }

  private keys(r: Request, dt: number): void {
    const waiting = r.gate!.stage === 'waiting', odd = !!r.weighing, t = this.talk!;
    t.age += dt;
    // The hotbar must not see the digits while the card is open.
    const k1 = this.pressed('Digit1', 'Numpad1'), k2 = this.pressed('Digit2', 'Numpad2'), k3 = this.pressed('Digit3', 'Numpad3'), k4 = this.pressed('Digit4', 'Numpad4');
    const e = this.pressed('KeyE'), hang = this.pressed('KeyI');
    if (t.age < RECEPTION.keyGuardS) return;
    if (hang) this.talk = null;
    else if (k2) this.answer(r, 'refuse');
    else if (!waiting) { if (k1 || e) this.talk = null; }
    else if (k1 || (e && !odd)) this.answer(r, 'accept');
    else if (k3 && odd) this.answer(r, 'bill');
    else if (k4 && odd) this.d.commands.dispatch({ type: 'askClient', playerId: LOCAL_PLAYER_ID, requestId: r.id });
  }

  private draw(dt: number, active: boolean, r: Request | null, dist: number, camera: THREE.Camera): void {
    const s = this.d.state, v = this.view, g = r?.gate, waiting = g?.stage === 'waiting', T = fr.reception;
    v.showCard(this.talk && r && active ? this.cardOf(r) : null);
    if (g) v.patience(waiting ? g.leftS / g.totalS : 1, waiting ? moodOf(g) : 'calm');
    // The robot deals with the clients: no need to call the player.
    const call = active && r && waiting && !this.talk && dist > RECEPTION.reachM && s.upgrades.agent === 0;
    v.showPill(call ? (r.weighing ? T.waitingOdd : T.waiting) : null, s.upgrades.intercom > 0 ? T.call : T.go, !!r?.weighing);

    const b = this.bubble;
    if (b && ((b.leftS -= dt) <= 0 || !this.d.traffic.headAt(b.id, _head))) this.bubble = null;
    if (active && this.bubble && this.project(camera, 0.75)) v.showBubble(this.bubble.text, THREE.MathUtils.clamp(_head.x, 170, window.innerWidth - 170), Math.max(70, _head.y));
    else v.showBubble(null);
    if (active && r && waiting && !this.talk && !this.bubble && this.d.traffic.headAt(r.id, _head) && this.project(camera, 1.35)) v.showMood(true, _head.x, _head.y);
    else v.showMood(false);
  }

  /** _head (world), `up` m higher, to pixels. False when behind the camera or too far. */
  private project(camera: THREE.Camera, up: number): boolean {
    if (_head.distanceTo(camera.position) > 45) return false;
    _head.y += up;
    _head.project(camera);
    if (_head.z > 1) return false;
    _head.x = (_head.x * 0.5 + 0.5) * window.innerWidth;
    _head.y = (-_head.y * 0.5 + 0.5) * window.innerHeight;
    return true;
  }

  private cardOf(r: Request): CardData {
    const s = this.d.state, T = fr.reception, p = this.who(r), w = r.weighing, g = r.gate!, kg = (n: number) => fr.kg(n);
    const waiting = g.stage === 'waiting', drop = r.kind === 'dropoff';
    const facts: CardData['facts'] = [{ label: w ? T.declared : T.weighed, value: kg(r.nominalKg) }];
    if (w) facts.push({ label: T.weighed, value: kg(r.nominalKg + w.excessKg), odd: true }, { label: T.gap, value: `+${kg(w.excessKg)}`, odd: true });
    facts.push({ label: drop ? T.feeLater : T.fee, value: fr.eur0(r.price) });
    if (drop) facts.push({ label: T.pads, value: T.padsFree(Math.max(0, padCount(s) - s.dropoffs.filter((d) => d.status !== 'done').length)) });
    const limit = zoneLimitKg(s), n = dockCount(s);
    const docks = drop ? null : this.d.zoneKg().slice(0, n).map((k, i) => ({ label: n > 1 ? T.dock(i + 1) : T.dockOne, ratio: Math.round((k / limit) * 20) / 20 }));
    const A = T.answers;
    const answers: CardData['answers'] = !waiting
      ? [{ key: '1', label: A.wait, kind: 'good' }, { key: '2', label: A.refuseHeld, kind: 'bad' }]
      : [{ key: w ? '1' : 'E / 1', label: w ? A.acceptOdd : A.accept, kind: 'good' }, { key: '2', label: A.refuse, kind: 'bad' }];
    if (waiting && w) {
      answers.push({ key: '3', label: A.bill(fr.eur0(supplement(r))), kind: 'warn' });
      if (!g.asked) answers.push({ key: '4', label: A.ask, kind: '' });
    }
    return {
      name: this.name(p), sub: `${fr.vehicles[r.vehicle]} · ${fr.categories[r.category]} · ${fr.clients.personas[p.persona]}`,
      intercom: this.talk!.intercom, lines: this.said, facts, docks, answers,
    };
  }
}
