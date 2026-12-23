import { describe, it, expect } from 'vitest';
import { simulate, formatRows, PROFILES, lineCost } from './sim/economyModel';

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

  it('pacing: the first sorting line comes after a hand-sorting phase; a better sorter clears more days before it', () => {
    const day = (rs: ReturnType<typeof runs>) => median(rs.map((r) => r.firstBuy['line:magnet'] ?? 99));
    const avg = day(runs('average', SEEDS));
    expect(avg).toBeGreaterThanOrEqual(7);
    expect(avg).toBeLessThanOrEqual(15);
    // The model buys a line only when it can't keep up, so a good sorter may buy it later: compare the days cleared.
    const cleared = (p: keyof typeof PROFILES) => runs(p, SEEDS).reduce((a, r) => a + r.rows.slice(0, 7).filter((x) => x.cleared).length, 0);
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
    expect(first).toBeGreaterThanOrEqual(5);
    expect(first).toBeLessThanOrEqual(15);
    for (const r of rs) {
      expect(r.gameOver).toBeNull();
      expect(r.rows[r.rows.length - 1].impact).toBeLessThan(50);
    }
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
