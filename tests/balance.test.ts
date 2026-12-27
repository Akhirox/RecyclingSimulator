import { describe, it, expect } from 'vitest';
import { simulate, formatRows, PROFILES, lineCost, type Phase4 } from './sim/economyModel';

/**
 * Balance (GDD § 12, pacing): the economy model plays 30 days with the real rules. Print the tables with
 * ECON_SIM=1 npx vitest run tests/balance.test.ts
 */

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

describe('balance model', () => {
  const runs = (profile: keyof typeof PROFILES, seeds: number[]) => seeds.map((seed) => simulate({ profile: PROFILES[profile], days: 30, seed }));

  it('pacing: the first sorting line comes after a hand-sorting phase; a better sorter clears more days before it', { timeout: 60000 }, () => {
    const day = (rs: ReturnType<typeof runs>) => median(rs.map((r) => r.firstBuy['line:magnet'] ?? 99));
    const avg = day(runs('average', SEEDS));
    expect(avg).toBeGreaterThanOrEqual(7);
    expect(avg).toBeLessThanOrEqual(15);
    // The model buys a line only when it can't keep up, so a good sorter may buy it later: compare the days cleared.
    const cleared = (p: keyof typeof PROFILES) => SEEDS.map((seed) => simulate({ profile: PROFILES[p], days: 7, seed })).reduce((a, r) => a + r.rows.filter((x) => x.cleared).length, 0);
    expect(cleared('good')).toBeGreaterThan(cleared('average'));
    expect(cleared('average')).toBeGreaterThan(cleared('slow'));
    expect(day(runs('slow', [1, 2, 3]))).toBeLessThanOrEqual(25);
  });

  it('no dead end: nobody goes bankrupt or closed in 30 days, and the impact stays under the fines', () => {
    for (const p of ['slow', 'average', 'good'] as const) {
      for (const r of runs(p, [1, 2, 3])) {
        expect(r.gameOver).toBeNull();
        expect(r.rows).toHaveLength(30);
        expect(r.rows[r.rows.length - 1].impact).toBeLessThan(50);
      }
    }
  });

  it('robots are another way to automate: the first comes about when the first line would, and nobody goes under', () => {
    const rs = [1, 2, 3, 4, 5].map((seed) => simulate({ profile: PROFILES.average, days: 30, seed, automation: 'robots' }));
    const first = median(rs.map((r) => r.firstBuy.robot1 ?? 99));
    // Day 4 or 5: over 20 seeds the average is 5.3 without composite items, 4.9 with them and the sledgehammer.
    expect(first).toBeGreaterThanOrEqual(4);
    expect(first).toBeLessThanOrEqual(15);
    for (const r of rs) {
      expect(r.gameOver).toBeNull();
      expect(r.rows[r.rows.length - 1].impact).toBeLessThan(50);
    }
  });

  /** Phase 4 (second dock, crew upgrades): 60 days; what a day brings in over the last 20, purchases left out. */
  const late = (automation: 'line' | 'robots', phase4?: Phase4[]) => {
    const rs = SEEDS.map((seed) => simulate({ profile: PROFILES.average, days: 60, seed, automation, phase4 }));
    const last = rs.flatMap((r) => r.rows.slice(-20));
    return {
      rs,
      earned: last.reduce((a, r) => a + r.earned, 0) / last.length,
      impact: median(rs.map((r) => r.rows[r.rows.length - 1].impact)),
      day: (key: string) => median(rs.map((r) => r.firstBuy[key] ?? 99)),
    };
  };

  it('phase 4: the second dock comes after the automation, around day 20 to 40, and ruins nobody', { timeout: 60000 }, () => {
    for (const automation of ['line', 'robots'] as const) {
      const all = late(automation);
      expect(all.day('dock2')).toBeGreaterThanOrEqual(20);
      expect(all.day('dock2')).toBeLessThanOrEqual(40);
      expect(all.day('dock2')).toBeGreaterThan(all.day(automation === 'line' ? 'line:full' : 'robot2'));
      expect(all.day('collect')).toBeLessThanOrEqual(45);
      for (const r of all.rs) expect(r.gameOver).toBeNull();
      expect(all.impact).toBeLessThan(50);
    }
  });

  it('phase 4 is worth it: the dock and a trained crew each bring in more every day', { timeout: 60000 }, () => {
    expect(late('line', ['dock2']).earned).toBeGreaterThan(late('line', []).earned + 60);
    expect(late('robots', ['crew']).earned).toBeGreaterThan(late('robots', []).earned + 300);
  });

  it('the refinery opens a late game: bought over some twenty days, it then brings in more than the yard alone', { timeout: 60000 }, () => {
    const seeds = [1, 2, 3], P: Phase4[] = ['crew', 'dock2', 'collect', 'crusher', 'speed'];
    const go = (phase4: Phase4[]) => seeds.map((seed) => simulate({ profile: PROFILES.average, days: 85, seed, phase4 }));
    const rs = go([...P, 'factory']), without = go(P);
    const day = (k: string) => median(rs.map((r) => r.firstBuy[k] ?? 999));
    expect(day('usine:land1')).toBeGreaterThanOrEqual(30);
    expect(day('usine:land1')).toBeLessThanOrEqual(55);
    expect(day('usine:coiler1') - day('usine:land1')).toBeGreaterThanOrEqual(10);
    expect(day('usine:coiler1')).toBeLessThanOrEqual(80);
    const end = (r: typeof rs) => r.flatMap((x) => x.rows.slice(-10)).reduce((a, x) => a + x.earned, 0) / (10 * seeds.length);
    expect(end(rs)).toBeGreaterThan(end(without) + 1500);
    expect(end(rs)).toBeLessThan(end(without) * 4);
    for (const r of rs) expect(r.gameOver).toBeNull();
  });

  it.runIf(!!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.ECON_SIM)('prints the curves', { timeout: 60000 }, () => {
    console.log(`Ligne aimant : ${lineCost('magnet')} €, ligne complète : ${lineCost('full')} € (+${lineCost('full', 'magnet')} € depuis l'aimant)`);
    for (const p of Object.values(PROFILES)) {
      const r = simulate({ profile: p, days: 30, seed: 1 });
      console.log(`\n=== Joueur ${p.name} (graine 1) ===\n${formatRows(r)}`);
      const firsts = SEEDS.map((seed) => simulate({ profile: p, days: 30, seed }).firstBuy);
      const keys = [...new Set(firsts.flatMap((f) => Object.keys(f)))];
      console.log(`Jour médian du premier achat (${SEEDS.length} graines) : ` +
        keys.map((k) => `${k} ${median(firsts.map((f) => f[k] ?? 99))}`).join(' · '));
    }
    for (const automation of ['line', 'robots'] as const) {
      for (const [name, phase4] of [['sans', []], ['équipe', ['crew']], ['quai 2', ['dock2']], ['tout', undefined]] as [string, Phase4[] | undefined][]) {
        const l = late(automation, phase4);
        console.log(`Phase 4, joueur moyen, ${automation}, ${name} : ${Math.round(l.earned)} €/jour (jours 41-60), impact ${Math.round(l.impact)}, ` +
          ['dock2', 'collect', 'up:motor', 'up:basket', 'line2', 'robot6'].map((k) => `${k} ${l.day(k)}`).join(' · '));
      }
    }
    // Robots instead of the line: money and clients on day 30, against the line.
    for (const p of Object.values(PROFILES)) {
      const end = (automation: 'line' | 'robots') => {
        const rs = SEEDS.map((seed) => simulate({ profile: p, days: 30, seed, automation }));
        return `${Math.round(median(rs.map((r) => r.rows[r.rows.length - 1].money)))} €, ${median(rs.map((r) => r.rows[r.rows.length - 1].clients))} clients`;
      };
      console.log(`Joueur ${p.name}, jour 30 (médiane) : ligne ${end('line')} · robots ${end('robots')}`);
      const rf = SEEDS.map((seed) => simulate({ profile: p, days: 30, seed, automation: 'robots' }).firstBuy);
      console.log(`  achats côté robots : ${['robot1', 'robot2', 'robot3', 'robot4'].map((k) => `${k} ${median(rf.map((f) => f[k] ?? 99))}`).join(' · ')}`);
    }
  });
});
