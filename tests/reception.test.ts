import { describe, expect, it } from 'vitest';
import { createInitialState, deserializeState, serializeState, type GameState, type Request, type Weighing } from '../src/state/gameState';
import { PERSONAS, RECEPTION } from '../src/data/reception';
import { REPUTATION } from '../src/data/weighing';
import { beginDay, closeDay } from '../src/systems/day';
import { nextToGate, nextToUnload, startUnloading } from '../src/systems/requests';
import { answerClient, askQuestion, comeToGate, fairShare, gateRequest, greet, personOf, tickGate, waitingClient } from '../src/systems/reception';
import { loadKg, supplement } from '../src/systems/weighing';
import { zoneLimitKg } from '../src/systems/shop';

const req = (over: Partial<Request> = {}): Request => ({
  id: 'c1', vehicle: 'car', category: 'toutVenant', kind: 'fee', nominalKg: 100, price: 40, arrivalMin: 500, status: 'queued', ...over,
});
const odd = (cheat: boolean): Weighing => ({ excessKg: 100, excuse: 'people', aboard: 1, cheat });
const game = (...requests: Request[]): GameState => {
  const s = createInitialState(1);
  beginDay(s);
  s.day = 5;
  s.requests = requests;
  return s;
};
/** The client on the bridge, talked to. */
const greeted = (over: Partial<Request> = {}) => {
  const s = game(req(over));
  comeToGate(s, 'c1');
  greet(s, 'c1');
  return { s, r: s.requests[0] };
};

describe('coming to the reception', () => {
  it('one at a time, in order of arrival, and only when a dock has room', () => {
    const s = game(req({ id: 'b', arrivalMin: 510 }), req({ id: 'a', arrivalMin: 500 }));
    expect(nextToGate(s, [zoneLimitKg(s) + 1, 0])).toBeNull();
    expect(nextToGate(s, [0, 0])?.id).toBe('a');
    expect(comeToGate(s, 'a')).not.toBeNull();
    expect(nextToGate(s, [0, 0])).toBeNull();
    expect(comeToGate(s, 'b')).toBeNull();
  });

  it('counts what is being unloaded, so that nobody is let in for nothing', () => {
    const s = game(req({ id: 'x', status: 'unloading', nominalKg: 5000, dock: 0 }), req());
    expect(nextToGate(s, [0, 0])).toBeNull();
  });

  it('a client goes to a dock only once let in', () => {
    const s = game(req());
    comeToGate(s, 'c1');
    expect(nextToUnload(s, [0, 0])).toBeNull();
    expect(startUnloading(s, 'c1', 0)).toHaveLength(0);
    expect(answerClient(s, 'c1', 'accept', false)).not.toBeNull();
    expect(nextToUnload(s, [0, 0])?.request.id).toBe('c1');
    expect(startUnloading(s, 'c1', 0).length).toBeGreaterThan(0);
    expect(gateRequest(s)).toBeNull();
  });
});

describe('answers', () => {
  const run = (cheat: boolean, a: 'accept' | 'bill' | 'refuse', full = false) => {
    const { s, r } = greeted({ weighing: odd(cheat) });
    const money = s.money, out = answerClient(s, 'c1', a, full)!;
    expect(s.money - money).toBe(out.eur);
    expect(answerClient(s, 'c1', 'accept', full)).toBeNull();
    return { ...out, moved: s.reputation - REPUTATION.start, r };
  };

  it('judges the odd weights', () => {
    const a = run(true, 'bill'), b = run(false, 'bill'), c = run(false, 'accept'), d = run(true, 'accept'), e = run(true, 'refuse'), f = run(false, 'refuse');
    expect([a, b, c, d, e, f].map((x) => x.right)).toEqual([true, false, true, false, true, false]);
    expect(a.eur).toBe(supplement(a.r));
    expect(loadKg(a.r)).toBe(200);
    expect(loadKg(b.r)).toBe(100);
    expect(b.moved).toBeLessThan(0);
    expect(c.moved).toBeGreaterThan(0);
    expect(e.moved).toBe(0);
    expect(f.moved).toBeLessThan(0);
  });

  it('refusing costs reputation, unless the site is full or the client lied', () => {
    const { s } = greeted();
    expect(answerClient(s, 'c1', 'refuse', false)).toMatchObject({ kind: 'refused', eur: 0, rep: RECEPTION.rep.refused });
    expect(s.requests[0].status).toBe('done');
    const t = greeted().s;
    expect(answerClient(t, 'c1', 'refuse', true)).toMatchObject({ kind: 'refusedFull', rep: 0 });
  });

  it('a normal weight cannot be billed; one let in can still be sent back, with the supplement', () => {
    const { s } = greeted();
    expect(answerClient(s, 'c1', 'bill', false)).toBeNull();
    const { s: t } = greeted({ weighing: odd(true) }), money = t.money;
    answerClient(t, 'c1', 'bill', false);
    expect(t.money).toBeGreaterThan(money);
    expect(answerClient(t, 'c1', 'refuse', true)?.kind).toBe('refusedFull');
    expect(t.money).toBe(money);
  });

  it('a question is asked once, after a hello, and lowers the lesson', () => {
    const xp = (ask: boolean) => {
      const s = game(req({ weighing: odd(true) }));
      comeToGate(s, 'c1');
      expect(askQuestion(s, 'c1')).toBe(false);
      greet(s, 'c1');
      if (ask) { expect(askQuestion(s, 'c1')).toBe(true); expect(askQuestion(s, 'c1')).toBe(false); }
      const before = s.player.xp;
      answerClient(s, 'c1', 'bill', false);
      return s.player.xp - before;
    };
    expect(xp(true)).toBeLessThan(xp(false));
    expect(xp(true)).toBeGreaterThan(0);
  });
});

describe('the road never blocks', () => {
  /** Seconds until the client is settled without the player. */
  const wait = (s: GameState, behind = 0): { t: number; kind: string } => {
    const r = s.requests[0];
    comeToGate(s, r.id);
    for (let t = 0; t < 600; t++) {
      const out = tickGate(s, r, 1, behind, false);
      if (out) return { t, kind: out.kind };
    }
    throw new Error('still waiting');
  };

  it('nobody answers: they let themselves in, sooner when others wait behind', () => {
    const worst = Math.max(...Object.values(PERSONAS).map((p) => p.patienceS));
    const alone = wait(game(req())), queue = wait(game(req()), 4);
    expect(alone.kind).toBe('selfIn');
    expect(alone.t).toBeLessThanOrEqual(worst + 1);
    expect(queue.t).toBeLessThan(alone.t / 2);
  });

  it('a client greeted and left there also ends up going in, on any day', () => {
    for (const day of [1, 2, 30]) {
      const s = game(req({ weighing: odd(false) }));
      s.day = day;
      comeToGate(s, 'c1');
      greet(s, 'c1');
      let t = 0;
      while (!tickGate(s, s.requests[0], 1, 0, false)) expect(++t).toBeLessThan(400);
      expect(s.requests[0].gate!.stage).toBe('accepted');
    }
  });

  it('deliveries are waved in; the robot bills cheats, believes the others, and leaves the player\'s clients alone', () => {
    expect(wait(game(req({ kind: 'order' })))).toMatchObject({ kind: 'waved' });
    for (const cheat of [true, false]) {
      const s = game(req({ weighing: odd(cheat) }));
      s.upgrades.agent = 1;
      const out = wait(s);
      expect(out.kind).toBe(cheat ? 'billedCheat' : 'trustedHonest');
      expect(out.t).toBeLessThan(5);
      expect(s.reputation).toBeGreaterThanOrEqual(REPUTATION.start);
    }
    const { s, r } = greeted();
    s.upgrades.agent = 1;
    expect(tickGate(s, r, RECEPTION.agentS + 1, 0, false)).toBeNull();
  });

  it('the bridge is free again after every ending', () => {
    for (const a of ['accept', 'refuse'] as const) {
      const { s } = greeted();
      s.requests.push(req({ id: 'c2' }));
      answerClient(s, 'c1', a, false);
      if (a === 'accept') startUnloading(s, 'c1', 0);
      expect(nextToGate(s, [0, 0])?.id).toBe('c2');
    }
  });
});

describe('the evening', () => {
  it('refused clients are not counted twice, and refusing everybody does not earn the bonus', () => {
    const { s } = greeted();
    answerClient(s, 'c1', 'refuse', false);
    expect(fairShare(s)).toBe(0);
    s.requests.push(req({ id: 'c2', status: 'done' }));
    expect(fairShare(s)).toBe(0.5);
    s.ledger.clients.served = 1;
    const rep = s.reputation;
    closeDay(s, 0);
    expect(s.reputation).toBeGreaterThanOrEqual(rep);
  });
});

describe('people and saves', () => {
  it('a client is always the same person, and all tempers exist', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const r = req({ id: `r${i}`, vehicle: i % 2 ? 'car' : 'van' }), p = personOf(r);
      expect(personOf(JSON.parse(JSON.stringify(r)))).toEqual(p);
      const [lo, hi] = PERSONAS[p.persona].voiceHz;
      expect(p.voiceHz >= lo && p.voiceHz <= hi).toBe(true);
      seen.add(p.persona);
    }
    expect(seen.size).toBe(Object.keys(PERSONAS).length);
  });

  it('an old checking gantry becomes the interphone and the reception robot', () => {
    const s = createInitialState(1), raw = JSON.parse(serializeState(s));
    const box = raw.state ?? raw;
    delete box.upgrades.intercom;
    delete box.upgrades.agent;
    box.upgrades.gantry = 1;
    const t = deserializeState(JSON.stringify(raw));
    expect(t.upgrades).toMatchObject({ intercom: 1, agent: 1 });
    expect('gantry' in t.upgrades).toBe(false);
    expect(waitingClient(t)).toBeNull();
  });
});
