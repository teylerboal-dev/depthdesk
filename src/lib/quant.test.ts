import { describe, expect, it } from 'vitest';
import {
  computeOptimalSplitRoute,
  computePoolExecution,
  computePositionPlan,
  computeVolatilityMetrics,
  gradePoolExecution,
} from './quant';
import type { DexPoolInfo } from './types';

const poolA: DexPoolInfo = {
  poolAddress: 'poolA',
  name: 'JUP / SOL',
  dex: 'Meteora',
  priceUsd: 0.25,
  reserveUsd: 2_000_000,
  volume24hUsd: 1_800_000,
  change24h: 2.1,
  buys24h: 1200,
  sells24h: 1100,
  feeBps: 25,
};

const poolB: DexPoolInfo = {
  poolAddress: 'poolB',
  name: 'JUP / USDC',
  dex: 'Raydium CLMM',
  priceUsd: 0.25,
  reserveUsd: 1_500_000,
  volume24hUsd: 1_200_000,
  change24h: 2.0,
  buys24h: 900,
  sells24h: 850,
  feeBps: 20,
};

describe('DEX slippage & optimal multi-pool split math', () => {
  it('computes exact constant-product price impact and round-trip cost', () => {
    const q = computePoolExecution(10_000, poolA);
    // R = 1,000,000 -> impact = 10,000 / 1,010,000 = 0.990099%
    expect(q.priceImpactPct).toBeCloseTo(0.9901, 3);
    expect(q.feeCostUsd).toBeCloseTo(25, 2);
    expect(q.roundTripCostUsd).toBeCloseTo(q.totalOneWayCostUsd * 2, 4);
  });

  it('proves multi-pool split strictly reduces slippage vs best single pool', () => {
    const split = computeOptimalSplitRoute(25_000, [poolA, poolB]);
    expect(split).not.toBeNull();
    expect(split!.allocations).toHaveLength(2);
    expect(split!.combinedImpactPct).toBeLessThan(split!.bestSinglePool.priceImpactPct);
    expect(split!.slippageSavedUsd).toBeGreaterThan(0);
    const weightSum = split!.allocations.reduce((s, a) => s + a.weightPct, 0);
    expect(weightSum).toBeCloseTo(100, 4);
  });
});

describe('Realized volatility, Max Drawdown & 95% VaR', () => {
  it('calculates exact max drawdown and positive annualized vol from daily closes', () => {
    const series = [
      { timestamp: 1, price: 100 },
      { timestamp: 2, price: 120 },
      { timestamp: 3, price: 90 }, // 25% drawdown from 120 peak
      { timestamp: 4, price: 105 },
      { timestamp: 5, price: 110 },
    ];
    const v = computeVolatilityMetrics(series);
    expect(v).not.toBeNull();
    expect(v!.maxDrawdownPct).toBeCloseTo(25, 4);
    expect(v!.annualizedVolPct).toBeGreaterThan(50);
    expect(v!.var95DailyPct).toBeGreaterThan(0);
    expect(v!.periodReturnPct).toBeCloseTo(10, 4);
  });
});

describe('Slippage-aware position sizing & liquidity exit stress test', () => {
  it('caps oversized positions at 2% of pool liquidity and flags LIQUIDITY_CAPPED', () => {
    const plan = computePositionPlan({
      accountUsd: 100_000,
      riskPct: 2, // $2,000 risk -> raw position $20,000 at 10% stop
      stopLossPct: 10,
      entryPriceUsd: 0.5,
      topPoolLiquidityUsd: 200_000, // 2% ceiling = $4,000
      topPoolFeeBps: 25,
      networkFeeUsd: 0.002,
      mintAuthorityActive: false,
      freezeAuthorityActive: false,
    });
    expect(plan.liquidityCapped).toBe(true);
    expect(plan.recommendedPositionUsd).toBeLessThanOrEqual(4_000);
    expect(plan.riskFlags).toContain('LIQUIDITY_CAPPED');
    expect(plan.stopPriceUsd).toBeCloseTo(0.45, 4);
    expect(plan.target2RPriceUsd).toBeCloseTo(0.6, 4);
  });

  it('downgrades execution grade to D when active mint or freeze authority is detected', () => {
    const plan = computePositionPlan({
      accountUsd: 10_000,
      riskPct: 1,
      stopLossPct: 8,
      entryPriceUsd: 1,
      topPoolLiquidityUsd: 5_000_000,
      topPoolFeeBps: 25,
      networkFeeUsd: 0.001,
      mintAuthorityActive: true,
      freezeAuthorityActive: false,
    });
    expect(plan.grade).toBe('D');
    expect(plan.riskFlags).toContain('MINT_ACTIVE');
    expect(gradePoolExecution(2_000_000, 1_000_000)).toBe('A');
    expect(gradePoolExecution(20_000, 5_000)).toBe('D');
  });
});
