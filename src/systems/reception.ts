import { PERSONA_WEIGHTS, PERSONAS, RECEPTION, type PersonaId } from '../data/reception';
import { WEIGHING } from '../data/weighing';
import type { Gate, GameState, Request } from '../state/gameState';
import { dockCount } from './docks';
import { addXp } from './progress';
import { addReputation } from './reputation';
import { zoneLimitKg } from './shop';
import { supplement } from './weighing';

/**
 * Reception at the entrance (GDD § 4.6): the client stops on the weighbridge, the player greets them and lets them in,
 * bills an odd weight, or turns them away. Whatever the player does, the bridge always ends up free. Pure rules.
 */

// ---------- who they are ----------

export interface Person {
  persona: PersonaId;
  /** Index into the lists of first and family names (any index: taken modulo the list). */
  first: number;
  last: number;
  voiceHz: number;
  /** Another number of their own, to pick their lines. */
  seed: number;
}

/** 32-bit hash of the client, so that who they are costs no random draw and needs no saving. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  return (h ^ (h >>> 13)) >>> 0;
}

/** The driver of this vehicle: always the same for the same client. */
export function personOf(r: Pick<Request, 'id' | 'vehicle' | 'nominalKg' | 'price'>): Person {
  const key = `${r.id}/${r.nominalKg}/${r.price}`;
  const weights = Object.entries(PERSONA_WEIGHTS[r.vehicle]) as [PersonaId, number][];
  let pick = (hash(`${key}p`) / 2 ** 32) * weights.reduce((a, [, w]) => a + w, 0);
  const persona = (weights.find(([, w]) => (pick -= w) < 0) ?? weights[0])[0];
  const [lo, hi] = PERSONAS[persona].voiceHz, seed = hash(`${key}s`);
  return { persona, first: hash(`${key}f`), last: hash(`${key}l`), voiceHz: lo + ((seed % 997) / 997) * (hi - lo), seed };
}

export type Mood = 'happy' | 'calm' | 'cross';

export function moodOf(g: Gate): Mood {
  const k = g.leftS / g.totalS;
  return k >= RECEPTION.happyFrom ? 'happy' : k < RECEPTION.crossUnder ? 'cross' : 'calm';
}

// ---------- coming onto the bridge ----------

/** The vehicle on the weighbridge (or rolling onto it), not let in yet. */
export function gateRequest(state: GameState): Request | null {
  return state.requests.find((r) => r.status === 'gate') ?? null;
}

/** The client who waits for an answer. */
export function waitingClient(state: GameState): Request | null {
  const r = gateRequest(state);
  return r?.gate?.stage === 'waiting' && r.kind !== 'order' ? r : null;
}

/** Every open dock holds too much waste to take another load. */
export function docksFull(state: GameState, zoneKg: number[]): boolean {
  return zoneKg.slice(0, dockCount(state)).every((kg) => kg > zoneLimitKg(state));
}

/** The vehicle rolls onto the weighbridge. */
export function comeToGate(state: GameState, id: string): Gate | null {
  const r = state.requests.find((x) => x.id === id);
  if (!r || r.status !== 'queued' || gateRequest(state)) return null;
  const totalS = PERSONAS[personOf(r).persona].patienceS * (state.day <= 1 ? RECEPTION.firstDayPatience : 1);
  r.status = 'gate';
  r.gate = { stage: 'waiting', totalS, leftS: totalS, onS: 0, greeted: false, asked: false, paid: 0 };
  return r.gate;
}

// ---------- talking ----------

/** The player greets the client: they wait more patiently. False if there is nobody to greet. */
export function greet(state: GameState, id: string): boolean {
  const r = gateRequest(state), g = r?.gate;
  if (!r || !g || r.id !== id || g.stage !== 'waiting' || r.kind === 'order') return false;
  if (!g.greeted) g.leftS = Math.max(g.leftS, RECEPTION.greetMinS);
  g.greeted = true;
  return true;
}

/** One question about the odd weight: the answer gives it away, but judging then teaches less. */
export function askQuestion(state: GameState, id: string): boolean {
  const r = gateRequest(state), g = r?.gate;
  if (!r?.weighing || !g || r.id !== id || g.stage !== 'waiting' || !g.greeted || g.asked) return false;
  g.asked = true;
  g.leftS = Math.max(1, g.leftS - RECEPTION.askCostS);
  return true;
}

export type GateAnswer = 'accept' | 'bill' | 'refuse';
/** Who decided: the player, the reception robot, or nobody (the client let themselves in). */
export type GateBy = 'player' | 'agent' | 'self';

export interface GateResult {
  kind: 'welcome' | 'tip' | 'billedCheat' | 'billedHonest' | 'trustedHonest' | 'fooled' | 'refused' | 'refusedCheat' | 'refusedFull' | 'selfIn' | 'waved';
  by: GateBy;
  eur: number;
  rep: number;
  /** The odd weight was judged rightly (null: nothing to judge). */
  right: boolean | null;
}

/** Whether this answer makes sense now. A client already let in, held by full docks, can still be turned away. */
export function canAnswer(r: Request, a: GateAnswer): boolean {
  const g = r.gate;
  if (r.status !== 'gate' || !g || r.kind === 'order') return false;
  if (g.stage === 'accepted') return a === 'refuse';
  return g.stage === 'waiting' && (a !== 'bill' || !!r.weighing);
}

/** The answer to the client on the bridge. `full`: no dock can take a load right now. */
export function answerClient(state: GameState, id: string, a: GateAnswer, full: boolean, by: GateBy = 'player'): GateResult | null {
  const r = state.requests.find((x) => x.id === id), g = r?.gate, w = r?.weighing, R = RECEPTION;
  if (!r || !g || !canAnswer(r, a)) return null;
  const mood = moodOf(g), wasIn = g.stage === 'accepted';
  const out = (kind: GateResult['kind'], eur: number, rep: number, right: boolean | null): GateResult => {
    state.money += eur;
    state.ledger.fees += eur;
    if (right && by === 'player') addXp(state, WEIGHING.xp * (g.asked ? R.askedXp : 1));
    return { kind, by, eur, rep: addReputation(state, rep), right };
  };
  if (a === 'refuse') {
    g.stage = 'refused';
    r.status = 'done';
    const back = 0 - g.paid;
    g.paid = 0;
    if (full && r.kind !== 'dropoff') return out('refusedFull', back, 0, null);
    if (w?.cheat && !wasIn) return out('refusedCheat', back, 0, true);
    g.unfair = true;
    return out('refused', back, R.rep.refused, w && !wasIn ? false : null);
  }
  g.stage = 'accepted';
  // The robot gets the money right, but it does not make friends.
  const kindness = by === 'player' ? 1 : 0;
  if (a === 'bill' && w) {
    g.paid = supplement(r);
    return w.cheat ? out('billedCheat', g.paid, WEIGHING.rep.billCheat, true) : out('billedHonest', g.paid, WEIGHING.rep.billHonest, false);
  }
  if (by === 'self') return out('selfIn', 0, R.rep.selfIn, null);
  if (w) return w.cheat ? out('fooled', 0, 0, false) : out('trustedHonest', WEIGHING.tipEur * kindness, WEIGHING.rep.trustHonest * kindness, true);
  if (mood !== 'happy' || !kindness) return out('welcome', 0, 0, null);
  const tip = personOf(r).seed % R.tipOneIn === 0;
  return out(tip ? 'tip' : 'welcome', tip ? R.tipEur : 0, R.rep.welcome, null);
}

/**
 * Time passes for the vehicle stopped on the bridge. `behind`: vehicles queuing on the road. Returns what settled it
 * without the player, if anything: a delivery is waved in, the robot answers, or the client loses patience and goes in.
 */
export function tickGate(state: GameState, r: Request, dt: number, behind: number, full: boolean): GateResult | null {
  const g = r.gate, R = RECEPTION;
  if (r.status !== 'gate' || !g || g.stage !== 'waiting') return null;
  g.onS += dt;
  if (r.kind === 'order') {
    if (g.onS < R.waveS) return null;
    g.stage = 'accepted';
    return { kind: 'waved', by: 'agent', eur: 0, rep: 0, right: null };
  }
  g.leftS -= dt * (1 + R.hurryPerQueued * behind) * (g.greeted ? R.greetedRate : 1);
  const agent = (state.upgrades.agent ?? 0) > 0;
  const byAgent = () => answerClient(state, r.id, r.weighing?.cheat ? 'bill' : 'accept', full, 'agent');
  // The player who greets the client first keeps them.
  if (agent && !g.greeted && g.onS >= R.agentS) return byAgent();
  if (g.leftS > 0) return null;
  g.leftS = 0;
  return agent ? byAgent() : answerClient(state, r.id, 'accept', full, 'self');
}

/** Share of the day's clients who were not turned away for no good reason: the bonus of a cleared day follows it. */
export function fairShare(state: GameState): number {
  const clients = state.requests.filter((r) => r.kind !== 'order' && (r.gate?.stage !== 'refused' || r.gate.unfair));
  if (clients.length === 0) return 1;
  return 1 - clients.filter((r) => r.gate?.unfair).length / clients.length;
}

/** Clients turned away at the gate today. */
export function refusedCount(state: GameState): number {
  return state.requests.filter((r) => r.gate?.stage === 'refused').length;
}
