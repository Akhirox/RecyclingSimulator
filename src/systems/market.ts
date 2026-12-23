import { MATERIALS, MATERIAL_IDS, type MaterialId } from '../data/materials';
import { MARKET } from '../data/economy';
import type { GameState, MarketState, MaterialMass, BinState, SaleRecord } from '../state/gameState';
import { emptyMass } from '../state/gameState';
import { binSale } from './containers';
import { WASTE_SKIP } from '../data/docks';
import { nextRandom, type RngState } from './rng';

/**
 * Market (GDD § 5.4): price = base × drift × exp(−pressure / sensitivity).
 * Selling a lot of one material lowers its price; the pressure fades every night.
 */

/** Today's factor on a price (event of the day, dealer module). */
const boost = (market: MarketState, m: MaterialId): number => market.boost?.[m] ?? 1;

export function currentPrice(market: MarketState, m: MaterialId): number {
  const base = MATERIALS[m].basePricePerKg;
  if (base === 0) return 0;
  return base * boost(market, m) * market.drift[m] * Math.exp(-market.pressure[m] / MARKET.sensitivityKg[m]);
}

export function currentPrices(market: MarketState): MaterialMass {
  const out = emptyMass();
  for (const m of MATERIAL_IDS) out[m] = currentPrice(market, m);
  return out;
}

/** Saturation level 0..1 (0 = fresh market). */
export function saturation(market: MarketState, m: MaterialId): number {
  return 1 - Math.exp(-market.pressure[m] / MARKET.sensitivityKg[m]);
}

/** Exact revenue (€) of selling `kg` now: integral of the falling price over the batch. */
export function batchRevenue(market: MarketState, m: MaterialId, kg: number): number {
  const base = MATERIALS[m].basePricePerKg;
  if (base === 0 || kg <= 0) return 0;
  const S = MARKET.sensitivityKg[m];
  const p0 = market.pressure[m];
  return base * boost(market, m) * market.drift[m] * S * (Math.exp(-p0 / S) - Math.exp(-(p0 + kg) / S));
}

export interface SalePreview {
  totalKg: number;
  correctKg: number;
  purity: number;
  /** Purity multiplier: max(0, 1 − 2 × incorrect share) (GDD § 5.3). */
  multiplier: number;
  revenue: number;
  /** Price per kg right now, before this sale. */
  pricePerKg: number;
}

/** What selling this bin now would pay. */
export function previewSale(market: MarketState, bin: BinState): SalePreview {
  const { totalKg, correctKg, purity, multiplier } = binSale(bin, currentPrices(market));
  // A waste skip is hauled away, for a price.
  if (bin.accepts === 'waste') return { totalKg, correctKg, purity, multiplier, revenue: totalKg > 0 ? -totalKg * WASTE_SKIP.haulPerKg : 0, pricePerKg: -WASTE_SKIP.haulPerKg };
  return {
    totalKg,
    correctKg,
    purity,
    multiplier,
    revenue: batchRevenue(market, bin.accepts, correctKg) * multiplier,
    pricePerKg: currentPrice(market, bin.accepts),
  };
}

/**
 * Sells a bin: pays the player, empties the bin, raises the sales pressure. Returns null if empty. `share`: what the
 * player gets of the price (a collection truck keeps a part).
 */
export function sellBin(state: GameState, binId: string, share = 1): SaleRecord | null {
  const bin = state.bins.find((b) => b.id === binId);
  if (!bin || state.phase !== 'work') return null;
  const p = previewSale(state.market, bin);
  if (p.totalKg <= 0) return null;
  state.market.pressure[bin.accepts] += p.correctKg;
  const revenue = p.revenue > 0 ? p.revenue * share : p.revenue;
  state.money += revenue;
  state.soldKg[bin.accepts] += p.correctKg;
  bin.contents = emptyMass();
  const rec: SaleRecord = {
    binId, material: bin.accepts, totalKg: p.totalKg, correctKg: p.correctKg,
    purity: p.purity, revenue, atMin: state.clockMin,
  };
  state.ledger.sales.push(rec);
  return rec;
}

/** Night: the drift does a bounded random walk, the sales pressure fades. */
export function nightlyMarket(market: MarketState, rng: RngState): void {
  market.prevDrift = { ...market.drift };
  for (const m of MATERIAL_IDS) {
    const step = (nextRandom(rng) * 2 - 1) * MARKET.dailyStep;
    market.drift[m] = Math.min(1 + MARKET.maxDeviation, Math.max(1 - MARKET.maxDeviation, market.drift[m] + step));
    market.pressure[m] *= MARKET.nightlyPressureDecay;
  }
}
