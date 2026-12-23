import { describe, expect, it } from 'vitest';
import { createInitialState, deserializeState, serializeState, type Contract, type GameState } from '../src/state/gameState';
import { beginDay, closeDay, startNextDay } from '../src/systems/day';
import {
  addXp, canInstall, collectMilestones, completeTutorial, dayGrade, installSkill, levelInfo, rewardHandSort, skillPoints, tutorialStep, xpForLevel,
} from '../src/systems/progress';
import { acceptContract, closeContracts, countSale, payContracts, usualKgPerDay } from '../src/systems/contracts';
import { collectFind, findChance, maybeHideFind } from '../src/systems/finds';
import { drawTomorrow, entryFeeFactor, refreshBoost } from '../src/systems/dayEvents';
import { currentPrice, sellBin } from '../src/systems/market';
import { deposit, landfillCostToday, LANDFILL_ID } from '../src/systems/containers';
import { MILESTONES, SKILLS, TUTORIAL, XP } from '../src/data/progress';
import { CONTRACTS } from '../src/data/contracts';
import { DAY_EVENTS } from '../src/data/dayEvents';
import { FINDS, FIND_RULES } from '../src/data/finds';

const game = (seed = 1): GameState => { const s = createInitialState(seed); beginDay(s); return s; };
const sort = { material: 'steel' as const, kg: 10, combo: 1, throwM: 0, sheltered: false };

describe('levels and modules', () => {
  it('turns XP into levels', () => {
    expect(levelInfo(0)).toEqual({ level: 1, into: 0, need: xpForLevel(1) });
    expect(levelInfo(xpForLevel(1)).level).toBe(2);
    expect(levelInfo(xpForLevel(1) + xpForLevel(2) - 1).level).toBe(2);
  });

  it('keeps the level of a save made on the first, faster curve', () => {
    const s = game();
    // Level 8 took 1291 XP then.
    s.player.xp = 1292;
    const raw = JSON.parse(serializeState(s));
    delete raw.player.curve;
    const back = deserializeState(JSON.stringify(raw));
    expect(levelInfo(back.player.xp).level).toBe(8);
    expect(deserializeState(serializeState(back)).player.xp).toBe(back.player.xp);
  });

  it('gives one module per level, within the limits of each module', () => {
    const s = game();
    expect(installSkill(s, 'arms')).toBe(false);
    addXp(s, xpForLevel(1));
    expect(skillPoints(s)).toBe(1);
    expect(canInstall(s, 'dealer')).toBe(false); // needs a higher level
    expect(installSkill(s, 'arms')).toBe(true);
    expect(skillPoints(s)).toBe(0);
    addXp(s, 1e7);
    for (const d of SKILLS) while (installSkill(s, d.id));
    expect(SKILLS.every((d) => s.player.skills[d.id] === d.maxLevel)).toBe(true);
    expect(skillPoints(s)).toBe(0);
  });

  it('pays more XP for a combo, a long throw and a sheltered sort', () => {
    const xp = (o: Partial<typeof sort>) => rewardHandSort(game(), { ...sort, ...o }).xp;
    expect(xp({ combo: 8 })).toBeGreaterThan(xp({}));
    expect(xp({ throwM: XP.longThrowM + 3 })).toBeGreaterThan(xp({}));
    expect(xp({ sheltered: true })).toBeGreaterThan(xp({}));
    expect(xp({ combo: 500 })).toBeLessThanOrEqual(Math.ceil(xp({}) * XP.comboMax) + 1);
  });

  it('pays the combo bonus on each tier only', () => {
    const s = game(), before = s.money;
    expect(rewardHandSort(s, { ...sort, combo: 9 }).comboEur).toBe(0);
    expect(rewardHandSort(s, { ...sort, combo: 10 }).comboEur).toBeGreaterThan(0);
    expect(s.money).toBeGreaterThan(before);
  });

  it('pays each challenge once', () => {
    const s = game();
    s.player.stats.sorted = MILESTONES.find((m) => m.stat === 'sorted')!.target;
    expect(collectMilestones(s)).toHaveLength(1);
    expect(collectMilestones(s)).toHaveLength(0);
  });

  it('walks through the first steps in order, then gives the gift', () => {
    const s = game();
    expect(completeTutorial(s, 'sell')).toBeNull();
    const before = s.money;
    for (const step of TUTORIAL.steps) expect(completeTutorial(s, step)).not.toBeNull();
    expect(tutorialStep(s)).toBeNull();
    expect(s.money).toBe(before + TUTORIAL.giftEur);
  });
});

describe('day grade', () => {
  it('needs a cleared site and few errors for the best grade', () => {
    const s = game();
    for (let i = 0; i < 50; i++) deposit(s, 'bin-steel', 'steel', 9);
    expect(dayGrade(true, s.ledger, 200)).toBe('S');
    expect(dayGrade(false, s.ledger, 0)).toBe('C');
    for (let i = 0; i < 8; i++) deposit(s, 'bin-steel', 'waste', 9);
    expect(dayGrade(true, s.ledger, 200)).not.toBe('S');
    expect(dayGrade(false, game().ledger, 0)).toBe('D');
  });
});

describe('contracts', () => {
  const contract = (o: Partial<Contract>): Contract => ({
    id: 'k', kind: 'deliver', client: 0, material: 'steel', minPurity: 0.9, target: 100, done: 0, days: 2, deadlineDay: 2, rewardEur: 100, rewardXp: 50, ...o,
  });

  it('offers contracts from day 2, and limits the running ones', () => {
    const s = game();
    expect(s.contracts.offers).toHaveLength(0);
    closeDay(s);
    startNextDay(s);
    expect(s.contracts.offers).toHaveLength(CONTRACTS.offers);
    for (const id of s.contracts.offers.map((c) => c.id)) acceptContract(s, id);
    expect(s.contracts.active).toHaveLength(CONTRACTS.maxActive);
    for (const c of s.contracts.active) {
      expect(c.deadlineDay).toBe(s.day + c.days - 1);
      expect(c.target).toBeGreaterThan(0);
      expect(c.rewardEur).toBeGreaterThan(0);
    }
  });

  it('counts pure sales, pays once, and never counts a sale twice', () => {
    const s = game();
    s.contracts.active = [contract({ target: 60 }), contract({ id: 'k2', target: 60 })];
    s.bins[0].contents.steel = 80;
    const rec = sellBin(s, s.bins[0].id)!;
    countSale(s, rec);
    expect(s.contracts.active.map((c) => c.done)).toEqual([60, 20]);
    const before = s.money;
    expect(payContracts(s)).toHaveLength(1);
    expect(s.money).toBe(before + 100);
    countSale(s, { ...rec, purity: 0.5 });
    expect(s.contracts.active[0].done).toBe(20);
  });

  it('drops late contracts, and resets a clean streak', () => {
    const s = game();
    s.contracts.active = [contract({ deadlineDay: 1 }), contract({ id: 'c', kind: 'clean', target: 2, done: 1, deadlineDay: 5 })];
    const out = closeContracts(s, false);
    expect(out).toEqual([expect.objectContaining({ ok: false })]);
    expect(s.contracts.active[0].done).toBe(0);
    s.day = 2;
    closeContracts(s, true);
    s.day = 3;
    expect(closeContracts(s, true)[0].ok).toBe(true);
  });
});

describe('events of the day', () => {
  it('moves the prices, the fees and the landfill cost', () => {
    const s = game();
    const copper = currentPrice(s.market, 'copper'), fee = entryFeeFactor(s);
    s.today.event = 'copperRush';
    refreshBoost(s);
    expect(currentPrice(s.market, 'copper')).toBeCloseTo(copper * 1.5);
    s.today.event = 'landfillTax';
    refreshBoost(s);
    expect(currentPrice(s.market, 'copper')).toBeCloseTo(copper);
    expect(entryFeeFactor(s)).toBeGreaterThan(fee);
    deposit(s, LANDFILL_ID, 'waste', 100);
    const taxed = landfillCostToday(s);
    s.today.event = null;
    expect(taxed).toBeCloseTo(landfillCostToday(s) * 1.5);
  });

  it('respects the first day of each event and never repeats one the next day', () => {
    const s = game(7);
    for (let d = 0; d < 200; d++) {
      const prev = s.today.event;
      drawTomorrow(s);
      const e = s.tomorrow.event;
      if (e) {
        expect(DAY_EVENTS.find((x) => x.id === e)!.fromDay).toBeLessThanOrEqual(s.day + 1);
        expect(e).not.toBe(prev);
      }
      s.day++;
      s.today = { ...s.tomorrow };
    }
  });

  it('pays the inspection only with few errors', () => {
    const run = (errors: number) => {
      const s = game();
      s.today.event = 'inspection';
      deposit(s, 'bin-steel', 'steel', 10);
      for (let i = 0; i < errors; i++) deposit(s, 'bin-steel', 'waste', 1);
      return closeDay(s, 0).inspection!;
    };
    expect(run(1).ok).toBe(true);
    expect(run(5)).toEqual({ ok: false, bonus: 0 });
  });
});

describe('rare finds', () => {
  it('shows the first one by the fifth load, then raises the chance until the next', () => {
    const s = game(3);
    let first = 0;
    for (let i = 1; i <= 5 && !first; i++) if (maybeHideFind(s, ['drum']).length > 1) first = i;
    expect(first).toBe(FIND_RULES.firstAtLoad);
    s.player.stats.finds = 1;
    const c = findChance(s);
    s.finds.loadsSince += 3;
    expect(findChance(s)).toBeGreaterThan(c);
  });

  it('keeps the first of a kind, sells the next ones', () => {
    const s = game(), before = s.money, fee = entryFeeFactor(s);
    expect(collectFind(s, 'globe').isNew).toBe(true);
    expect(s.money).toBe(before);
    expect(entryFeeFactor(s)).toBeGreaterThan(fee);
    expect(collectFind(s, 'globe').isNew).toBe(false);
    expect(s.money).toBeGreaterThan(before);
    expect(s.player.stats.finds).toBe(1);
  });

  it('has as many finds as the last challenge asks for', () => {
    expect(Math.max(...MILESTONES.filter((m) => m.stat === 'finds').map((m) => m.target))).toBe(FINDS.length);
  });
});

describe('save', () => {
  it('gives an old center a sales history, so that its first contracts match its size', () => {
    const old = JSON.parse(serializeState(game())) as Partial<GameState>;
    delete old.soldKg;
    old.day = 30;
    const s = deserializeState(JSON.stringify(old));
    expect(usualKgPerDay(s, 'steel')).toBeCloseTo(CONTRACTS.deliver.startKgPerDay.steel);
  });

  it('loads a save from before the progression, without the first steps', () => {
    const old = JSON.parse(serializeState(game())) as Partial<GameState>;
    delete old.player; delete old.finds; delete old.contracts; delete old.today; delete old.tomorrow; delete old.soldKg;
    const s = deserializeState(JSON.stringify(old));
    expect(tutorialStep(s)).toBeNull();
    beginDay(s);
    expect(() => startNextDay(s)).not.toThrow();
    closeDay(s, 0);
    startNextDay(s);
    expect(s.day).toBe(2);
  });
});
