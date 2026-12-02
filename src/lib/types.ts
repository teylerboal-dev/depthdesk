export type ExecutionGrade = 'A' | 'B' | 'C' | 'D';

export interface AppSettings {
  coingeckoProKey: string;
  solanaRpcUrl: string;
}

export interface SolNetworkStats {
  solPriceUsd: number;
  solChange24h: number | null;
  medianPriorityMicroLamports: number;
  p90PriorityMicroLamports: number;
  estimatedSwapFeeSol: number;
  estimatedSwapFeeUsd: number;
}

export interface DexPoolInfo {
  poolAddress: string;
  name: string;
  dex: string;
  priceUsd: number;
  reserveUsd: number;
  volume24hUsd: number;
  change24h: number | null;
  buys24h: number;
  sells24h: number;
  feeBps: number;
}

export interface PoolExecutionQuote {
  pool: DexPoolInfo;
  tradeUsd: number;
  priceImpactPct: number;
  feeBps: number;
  feeCostUsd: number;
  slippageCostUsd: number;
  totalOneWayCostUsd: number;
  roundTripCostUsd: number;
  effectivePriceUsd: number;
  tokensOut: number;
}

export interface SplitAllocation {
  pool: DexPoolInfo;
  weightPct: number;
  allocatedUsd: number;
  priceImpactPct: number;
  costUsd: number;
}

export interface SplitRoutePlan {
  tradeUsd: number;
  bestSinglePool: PoolExecutionQuote;
  allocations: SplitAllocation[];
  combinedImpactPct: number;
  combinedCostUsd: number;
  slippageSavedUsd: number;
  bpsSaved: number;
}

export interface VolatilityMetrics {
  days: number;
  dailyVolPct: number;
  annualizedVolPct: number;
  maxDrawdownPct: number;
  avgDailyMovePct: number;
  var95DailyPct: number;
  periodReturnPct: number;
  suggestedStopPct: number;
  closes: Array<{ timestamp: number; price: number }>;
}

export interface PositionPlan {
  accountUsd: number;
  riskPct: number;
  maxRiskUsd: number;
  nominalStopPct: number;
  slippageAdjustedStopPct: number;
  rawPositionUsd: number;
  liquidityCeilingUsd: number;
  recommendedPositionUsd: number;
  liquidityCapped: boolean;
  units: number;
  entryPriceUsd: number;
  stopPriceUsd: number;
  target2RPriceUsd: number;
  target3RPriceUsd: number;
  expectedExitSlippagePct: number;
  totalRoundTripFrictionUsd: number;
  grade: ExecutionGrade;
  riskFlags: string[];
}

export interface OnchainTokenGuards {
  mint: string;
  decimals: number;
  tokenProgram: 'SPL Token' | 'Token-2022';
  mintAuthorityActive: boolean;
  freezeAuthorityActive: boolean;
}

export interface TokenDeskContext {
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  priceUsd: number;
  change24h: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number;
  totalLiquidityUsd: number;
  coingeckoCoinId: string | null;
  pools: DexPoolInfo[];
  guards: OnchainTokenGuards;
  volatility: VolatilityMetrics | null;
}

export interface MarketScannerRow {
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  priceUsd: number;
  change24h: number | null;
  reserveUsd: number;
  volume24hUsd: number;
  turnoverRatio: number; // volume24h / reserveUsd
  buyFlowPct: number; // buys / (buys + sells) * 100
  dex: string;
  grade: ExecutionGrade;
}
