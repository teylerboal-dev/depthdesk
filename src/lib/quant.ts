import type {
  DexPoolInfo,
  ExecutionGrade,
  PoolExecutionQuote,
  PositionPlan,
  SplitAllocation,
  SplitRoutePlan,
  VolatilityMetrics,
} from './types';

export function inferDexFeeBps(dexName: string): number {
  const lower = dexName.toLowerCase();
  if (lower.includes('clmm') || lower.includes('whirlpool') || lower.includes('dlmm')) return 20;
  if (lower.includes('meteora')) return 25;
  if (lower.includes('orca')) return 30;
  if (lower.includes('raydium')) return 25;
  return 30;
}

/**
 * Exact constant-product single-sided reserve impact model:
 * Quote reserve R = poolReserveUsd / 2.
 * Impact = tradeUsd / (R + tradeUsd).
 */
export function computePoolExecution(tradeUsd: number, pool: DexPoolInfo): PoolExecutionQuote {
  const safeTrade = Math.max(0, Number.isFinite(tradeUsd) ? tradeUsd : 0);
  const reserveHalf = Math.max(1, pool.reserveUsd / 2);
  const impactFraction = safeTrade > 0 ? safeTrade / (reserveHalf + safeTrade) : 0;
  const priceImpactPct = impactFraction * 100;
  const feeCostUsd = safeTrade * (pool.feeBps / 10_000);
  const slippageCostUsd = safeTrade * impactFraction;
  const totalOneWayCostUsd = feeCostUsd + slippageCostUsd;
  const roundTripCostUsd = totalOneWayCostUsd * 2;
  const effectivePriceUsd = pool.priceUsd * (1 + impactFraction + pool.feeBps / 10_000);
  const tokensOut = effectivePriceUsd > 0 ? safeTrade / effectivePriceUsd : 0;

  return {
    pool,
    tradeUsd: safeTrade,
    priceImpactPct,
    feeBps: pool.feeBps,
    feeCostUsd,
    slippageCostUsd,
    totalOneWayCostUsd,
    roundTripCostUsd,
    effectivePriceUsd,
    tokensOut,
  };
}

/**
 * Optimal multi-pool order splitter across up to top 4 active pools.
 * For constant-product pools with quote reserves R_i, allocating x_i proportional to R_i
 * equalizes marginal price impact across venues and minimizes total slippage.
 */
export function computeOptimalSplitRoute(
  tradeUsd: number,
  pools: DexPoolInfo[],
): SplitRoutePlan | null {
  const valid = pools
    .filter((p) => p.reserveUsd > 0 && p.priceUsd > 0)
    .sort((a, b) => b.reserveUsd - a.reserveUsd)
    .slice(0, 4);
  if (valid.length === 0) return null;

  const singleQuotes = valid.map((p) => computePoolExecution(tradeUsd, p));
  const bestSinglePool = singleQuotes.reduce((best, cur) =>
    cur.totalOneWayCostUsd < best.totalOneWayCostUsd ? cur : best,
  );

  // Only split across pools with at least 10% of the top pool's depth so dust pools aren't used
  const topReserve = valid[0].reserveUsd;
  const eligible = valid.filter((p) => p.reserveUsd >= topReserve * 0.1);
  const sumReserve = eligible.reduce((s, p) => s + p.reserveUsd, 0);

  const allocations: SplitAllocation[] = eligible.map((pool) => {
    const weight = pool.reserveUsd / sumReserve;
    const allocatedUsd = tradeUsd * weight;
    const q = computePoolExecution(allocatedUsd, pool);
    return {
      pool,
      weightPct: weight * 100,
      allocatedUsd,
      priceImpactPct: q.priceImpactPct,
      costUsd: q.totalOneWayCostUsd,
    };
  });

  const combinedCostUsd = allocations.reduce((s, a) => s + a.costUsd, 0);
  const combinedImpactPct =
    tradeUsd > 0
      ? allocations.reduce((s, a) => s + (a.allocatedUsd / tradeUsd) * a.priceImpactPct, 0)
      : 0;
  const slippageSavedUsd = Math.max(0, bestSinglePool.totalOneWayCostUsd - combinedCostUsd);
  const bpsSaved = tradeUsd > 0 ? (slippageSavedUsd / tradeUsd) * 10_000 : 0;

  return {
    tradeUsd,
    bestSinglePool,
    allocations,
    combinedImpactPct,
    combinedCostUsd,
    slippageSavedUsd,
    bpsSaved,
  };
}

/**
 * Realized volatility, 30D max drawdown, average daily move, and 95% 1-day VaR
 * computed directly from CoinGecko daily price series.
 */
export function computeVolatilityMetrics(
  series: Array<{ timestamp: number; price: number }>,
): VolatilityMetrics | null {
  const clean = series
    .filter((p) => Number.isFinite(p.price) && p.price > 0)
    .sort((a, b) => a.timestamp - b.timestamp);
  if (clean.length < 3) return null;

  const logReturns: number[] = [];
  const absMoves: number[] = [];
  let peak = clean[0].price;
  let maxDd = 0;

  for (let i = 0; i < clean.length; i++) {
    const cur = clean[i].price;
    if (cur > peak) peak = cur;
    const dd = (peak - cur) / peak;
    if (dd > maxDd) maxDd = dd;

    if (i > 0) {
      const prev = clean[i - 1].price;
      logReturns.push(Math.log(cur / prev));
      absMoves.push(Math.abs((cur - prev) / prev));
    }
  }

  const mean = logReturns.reduce((s, r) => s + r, 0) / logReturns.length;
  const variance =
    logReturns.reduce((s, r) => s + Math.pow(r - mean, 2), 0) /
    Math.max(1, logReturns.length - 1);
  const dailyStd = Math.sqrt(variance);
  const dailyVolPct = dailyStd * 100;
  const annualizedVolPct = dailyStd * Math.sqrt(365) * 100;
  const avgDailyMovePct =
    (absMoves.reduce((s, m) => s + m, 0) / Math.max(1, absMoves.length)) * 100;
  const var95DailyPct = 1.64485 * dailyVolPct;
  const periodReturnPct =
    ((clean[clean.length - 1].price - clean[0].price) / clean[0].price) * 100;

  // Suggest stop-loss at ~1.5x average daily move, clamped cleanly to [2%, 25%]
  const suggestedStopPct = Math.min(25, Math.max(2, Number((avgDailyMovePct * 1.5).toFixed(1))));

  return {
    days: clean.length - 1,
    dailyVolPct,
    annualizedVolPct,
    maxDrawdownPct: maxDd * 100,
    avgDailyMovePct,
    var95DailyPct,
    periodReturnPct,
    suggestedStopPct,
    closes: clean,
  };
}

export function gradePoolExecution(reserveUsd: number, volume24hUsd: number): ExecutionGrade {
  if (reserveUsd >= 1_000_000 && volume24hUsd >= 500_000) return 'A';
  if (reserveUsd >= 250_000 && volume24hUsd >= 100_000) return 'B';
  if (reserveUsd >= 50_000 && volume24hUsd >= 15_000) return 'C';
  return 'D';
}

export interface PositionInput {
  accountUsd: number;
  riskPct: number;
  stopLossPct: number;
  entryPriceUsd: number;
  topPoolLiquidityUsd: number;
  topPoolFeeBps: number;
  networkFeeUsd: number;
  mintAuthorityActive: boolean;
  freezeAuthorityActive: boolean;
  isRegulatedStablecoin?: boolean;
}

/**
 * Slippage-aware Position Sizer & Liquidity Exit Stress Test:
 * 1. Sizes position by risk budget accounting for exit slippage so real realized loss stays within maxRiskUsd.
 * 2. Caps recommended size at 2% of top-pool liquidity so a stop-loss exit never crashes the pool.
 */
export function computePositionPlan(input: PositionInput): PositionPlan {
  const accountUsd = Math.max(0, input.accountUsd);
  const riskPct = Math.min(25, Math.max(0.1, input.riskPct));
  const nominalStopPct = Math.min(50, Math.max(0.5, input.stopLossPct));
  const maxRiskUsd = accountUsd * (riskPct / 100);

  // Initial unadjusted notional
  const rawPositionUsd = nominalStopPct > 0 ? maxRiskUsd / (nominalStopPct / 100) : 0;

  // Liquidity exit ceiling: keep single position <= 2% of top pool depth (<= ~4% quote-side impact)
  const liquidityCeilingUsd =
    input.topPoolLiquidityUsd > 0 ? input.topPoolLiquidityUsd * 0.02 : 0;

  const cappedBase =
    liquidityCeilingUsd > 0 ? Math.min(rawPositionUsd, liquidityCeilingUsd) : rawPositionUsd;
  const liquidityCapped = liquidityCeilingUsd > 0 && rawPositionUsd > liquidityCeilingUsd;

  // Estimate exit slippage at that position size
  const quoteHalf = Math.max(1, input.topPoolLiquidityUsd / 2);
  const exitImpactPct =
    input.topPoolLiquidityUsd > 0 ? (cappedBase / (quoteHalf + cappedBase)) * 100 : 5;
  const feePct = (input.topPoolFeeBps / 10_000) * 100;
  const expectedExitSlippagePct = exitImpactPct + feePct;

  // Re-size strictly so (stop + exit slippage) * position <= maxRiskUsd
  const slippageAdjustedStopPct = nominalStopPct + expectedExitSlippagePct;
  const riskAdjustedNotional =
    slippageAdjustedStopPct > 0 ? maxRiskUsd / (slippageAdjustedStopPct / 100) : 0;
  const recommendedPositionUsd =
    liquidityCeilingUsd > 0
      ? Math.min(riskAdjustedNotional, liquidityCeilingUsd)
      : riskAdjustedNotional;

  const units = input.entryPriceUsd > 0 ? recommendedPositionUsd / input.entryPriceUsd : 0;
  const stopPriceUsd = input.entryPriceUsd * (1 - nominalStopPct / 100);
  const target2RPriceUsd = input.entryPriceUsd * (1 + (nominalStopPct * 2) / 100);
  const target3RPriceUsd = input.entryPriceUsd * (1 + (nominalStopPct * 3) / 100);
  const totalRoundTripFrictionUsd =
    recommendedPositionUsd * ((expectedExitSlippagePct * 2) / 100) + input.networkFeeUsd * 2;

  const riskFlags: string[] = [];
  if (liquidityCapped) riskFlags.push('LIQUIDITY_CAPPED');
  if (expectedExitSlippagePct >= 1.5) riskFlags.push('HIGH_EXIT_SLIPPAGE');
  if (input.mintAuthorityActive && !input.isRegulatedStablecoin) riskFlags.push('MINT_ACTIVE');
  if (input.freezeAuthorityActive && !input.isRegulatedStablecoin) riskFlags.push('FREEZE_ACTIVE');
  if (riskPct > 3) riskFlags.push('HIGH_ACCOUNT_RISK');

  let grade: ExecutionGrade = gradePoolExecution(
    input.topPoolLiquidityUsd,
    input.topPoolLiquidityUsd * 0.5,
  );
  if (riskFlags.includes('MINT_ACTIVE') || riskFlags.includes('FREEZE_ACTIVE')) {
    grade = 'D';
  } else if (riskFlags.includes('HIGH_EXIT_SLIPPAGE') && grade === 'A') {
    grade = 'B';
  }

  return {
    accountUsd,
    riskPct,
    maxRiskUsd,
    nominalStopPct,
    slippageAdjustedStopPct,
    rawPositionUsd,
    liquidityCeilingUsd,
    recommendedPositionUsd,
    liquidityCapped,
    units,
    entryPriceUsd: input.entryPriceUsd,
    stopPriceUsd,
    target2RPriceUsd,
    target3RPriceUsd,
    expectedExitSlippagePct,
    totalRoundTripFrictionUsd,
    grade,
    riskFlags,
  };
}

export function formatUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs === 0) return '$0.00';
  if (abs >= 1) {
    return value.toLocaleString('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (abs >= 0.01) {
    return value.toLocaleString('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 4,
      maximumFractionDigits: 4,
    });
  }
  if (abs >= 0.0001) {
    return value.toLocaleString('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 6,
      maximumFractionDigits: 6,
    });
  }
  return `$${value.toFixed(8).replace(/0+$/, '')}`;
}

export function formatCompactUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return formatUsd(value);
}

export function formatUnits(value: number): string {
  if (!Number.isFinite(value) || value === 0) return '0';
  if (Math.abs(value) >= 1_000_000) return value.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (Math.abs(value) >= 1) return value.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return value.toLocaleString('en-US', { maximumFractionDigits: 6 });
}
