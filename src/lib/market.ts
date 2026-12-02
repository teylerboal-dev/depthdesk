import { PublicKey } from '@solana/web3.js';
import { computeVolatilityMetrics, gradePoolExecution, inferDexFeeBps } from './quant';
import type {
  AppSettings,
  DexPoolInfo,
  MarketScannerRow,
  OnchainTokenGuards,
  SolNetworkStats,
  TokenDeskContext,
} from './types';

export const DEFAULT_SOLANA_RPC = 'https://solana.publicnode.com';
const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const CG_PUBLIC = 'https://api.coingecko.com/api/v3';
const CG_PRO = 'https://pro-api.coingecko.com/api/v3';
const GT_PUBLIC = 'https://api.geckoterminal.com/api/v2';

export interface DeskPreset {
  mint: string;
  symbol: string;
  name: string;
  coingeckoId: string;
  imageUrl?: string;
}

export const DESK_PRESETS: readonly DeskPreset[] = [
  {
    mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    symbol: 'JUP',
    name: 'Jupiter',
    coingeckoId: 'jupiter-exchange-solana',
    imageUrl: 'https://assets.coingecko.com/coins/images/34188/standard/jup.png',
  },
  {
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    symbol: 'BONK',
    name: 'Bonk',
    coingeckoId: 'bonk',
    imageUrl: 'https://assets.coingecko.com/coins/images/28600/standard/bonk.jpg',
  },
  {
    mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
    symbol: 'WIF',
    name: 'dogwifhat',
    coingeckoId: 'dogwifcoin',
  },
  {
    mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
    symbol: 'RAY',
    name: 'Raydium',
    coingeckoId: 'raydium',
  },
  {
    mint: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3',
    symbol: 'PYTH',
    name: 'Pyth Network',
    coingeckoId: 'pyth-network',
  },
];

const PRESET_BY_MINT = new Map(DESK_PRESETS.map((p) => [p.mint, p]));
const cache = new Map<string, { expires: number; data: unknown }>();
const CACHE_TTL_MS = 60_000;

async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.data as T;
  const data = await fn();
  cache.set(key, { expires: Date.now() + CACHE_TTL_MS, data });
  return data;
}

function getProKey(settings?: AppSettings): string {
  const runtime = settings?.coingeckoProKey?.trim();
  if (runtime) return runtime;
  const envKey = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_COINGECKO_PRO_API_KEY?.trim();
  return envKey || '';
}

function toNum(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function toNullableNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function fmtDex(id: string | undefined): string {
  if (!id) return 'Solana DEX';
  return id.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

async function fetchCg<T>(path: string, settings?: AppSettings): Promise<T> {
  const proKey = getProKey(settings);
  if (proKey) {
    const r = await fetch(`${CG_PRO}${path}`, {
      headers: { accept: 'application/json', 'x-cg-pro-api-key': proKey },
    });
    if (r.ok) return (await r.json()) as T;
  }
  const r = await fetch(`${CG_PUBLIC}${path}`, { headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`CoinGecko HTTP ${r.status}`);
  return (await r.json()) as T;
}

let lastGtAt = 0;
async function fetchOnchain<T>(path: string, settings?: AppSettings): Promise<T> {
  const proKey = getProKey(settings);
  if (proKey) {
    const r = await fetch(`${CG_PRO}/onchain${path}`, {
      headers: { accept: 'application/json', 'x-cg-pro-api-key': proKey },
    });
    if (r.ok) return (await r.json()) as T;
  }
  const now = Date.now();
  const wait = Math.max(0, lastGtAt + 420 - now);
  lastGtAt = now + wait;
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  const r = await fetch(`${GT_PUBLIC}${path}`, { headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`CoinGecko Onchain HTTP ${r.status}`);
  return (await r.json()) as T;
}

async function solanaRpc<T>(rpcUrl: string, method: string, params: unknown[]): Promise<T> {
  const url = rpcUrl.trim() || DEFAULT_SOLANA_RPC;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!r.ok) throw new Error(`Solana RPC HTTP ${r.status}`);
  const j = (await r.json()) as { result?: T; error?: { message?: string } };
  if (j.error) throw new Error(j.error.message || 'Solana RPC error');
  return j.result as T;
}

export function isValidSolanaMint(input: string): boolean {
  const s = input.trim();
  if (s.length < 32 || s.length > 44) return false;
  try {
    new PublicKey(s);
    return true;
  } catch {
    return false;
  }
}

export async function fetchSolNetworkStats(settings: AppSettings): Promise<SolNetworkStats> {
  const key = `net:${settings.solanaRpcUrl}:${getProKey(settings) ? 'pro' : 'pub'}`;
  return cached(key, async () => {
    const [cg, fees] = await Promise.all([
      fetchCg<{ solana?: { usd?: number; usd_24h_change?: number } }>(
        '/simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true',
        settings,
      ),
      solanaRpc<Array<{ prioritizationFee: number }>>(
        settings.solanaRpcUrl,
        'getRecentPrioritizationFees',
        [],
      ).catch(() => []),
    ]);

    const solPriceUsd = cg.solana?.usd ?? 0;
    const solChange24h = toNullableNum(cg.solana?.usd_24h_change);
    const sorted = fees.map((f) => f.prioritizationFee).sort((a, b) => a - b);
    const median = sorted.length > 0 ? sorted[Math.floor(sorted.length / 2)] : 1_000;
    const p90 = sorted.length > 0 ? sorted[Math.floor(sorted.length * 0.9)] : 25_000;

    // Typical Solana DEX swap uses ~200,000 CU + 5,000 base signature lamports
    const priorityLamports = (200_000 * Math.max(median, 1_000)) / 1_000_000;
    const estimatedSwapFeeSol = (5_000 + priorityLamports) / 1_000_000_000;
    const estimatedSwapFeeUsd = estimatedSwapFeeSol * solPriceUsd;

    return {
      solPriceUsd,
      solChange24h,
      medianPriorityMicroLamports: median,
      p90PriorityMicroLamports: p90,
      estimatedSwapFeeSol,
      estimatedSwapFeeUsd,
    };
  });
}

const SKIP_SCANNER = new Set([
  'So11111111111111111111111111111111111111112',
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
]);

export async function fetchMarketScanner(settings: AppSettings): Promise<MarketScannerRow[]> {
  const key = `scanner:${getProKey(settings) ? 'pro' : 'pub'}`;
  return cached(key, async () => {
    const resp = await fetchOnchain<{
      data?: Array<{
        attributes?: {
          name?: string;
          base_token_price_usd?: string | null;
          price_change_percentage?: { h24?: string | null };
          reserve_in_usd?: string | null;
          volume_usd?: { h24?: string | null };
          transactions?: { h24?: { buys?: number; sells?: number } };
        };
        relationships?: {
          base_token?: { data?: { id?: string } };
          dex?: { data?: { id?: string } };
        };
      }>;
      included?: Array<{
        id?: string;
        type?: string;
        attributes?: { address?: string; symbol?: string; name?: string; image_url?: string | null };
      }>;
    }>('/networks/solana/trending_pools?include=base_token&page=1', settings);

    const tokenMap = new Map<
      string,
      { address: string; symbol: string; name: string; imageUrl: string | null }
    >();
    for (const inc of resp.included ?? []) {
      if (inc.type === 'token' && inc.id && inc.attributes?.address) {
        tokenMap.set(inc.id, {
          address: inc.attributes.address,
          symbol: (inc.attributes.symbol || 'TOKEN').toUpperCase(),
          name: inc.attributes.name || inc.attributes.symbol || 'Solana Token',
          imageUrl: inc.attributes.image_url || null,
        });
      }
    }

    const seen = new Set<string>();
    const rows: MarketScannerRow[] = [];
    for (const pool of resp.data ?? []) {
      const baseId = pool.relationships?.base_token?.data?.id;
      if (!baseId) continue;
      const meta = tokenMap.get(baseId);
      const mint = meta?.address || baseId.replace(/^solana_/, '');
      if (!mint || SKIP_SCANNER.has(mint) || seen.has(mint)) continue;
      seen.add(mint);

      const reserveUsd = toNum(pool.attributes?.reserve_in_usd);
      const volume24hUsd = toNum(pool.attributes?.volume_usd?.h24);
      const buys = toNum(pool.attributes?.transactions?.h24?.buys);
      const sells = toNum(pool.attributes?.transactions?.h24?.sells);
      const totalTx = buys + sells;
      const buyFlowPct = totalTx > 0 ? (buys / totalTx) * 100 : 50;
      const turnoverRatio = reserveUsd > 0 ? volume24hUsd / reserveUsd : 0;

      rows.push({
        mint,
        symbol: meta?.symbol || (pool.attributes?.name?.split('/')[0]?.trim() || 'TOKEN').toUpperCase(),
        name: meta?.name || 'Solana Token',
        imageUrl: meta?.imageUrl ?? null,
        priceUsd: toNum(pool.attributes?.base_token_price_usd),
        change24h: toNullableNum(pool.attributes?.price_change_percentage?.h24),
        reserveUsd,
        volume24hUsd,
        turnoverRatio,
        buyFlowPct,
        dex: fmtDex(pool.relationships?.dex?.data?.id),
        grade: gradePoolExecution(reserveUsd, volume24hUsd),
      });
      if (rows.length >= 8) break;
    }
    return rows;
  });
}

async function fetchMintGuards(mint: string, rpcUrl: string): Promise<OnchainTokenGuards> {
  const res = await solanaRpc<{
    value: {
      owner?: string;
      data?: {
        parsed?: {
          info?: {
            decimals?: number;
            mintAuthority?: string | null;
            freezeAuthority?: string | null;
          };
        };
      };
    } | null;
  }>(rpcUrl, 'getAccountInfo', [mint, { encoding: 'jsonParsed' }]);

  const owner = res?.value?.owner ?? '';
  const info = res?.value?.data?.parsed?.info;
  return {
    mint,
    decimals: info?.decimals ?? 0,
    tokenProgram: owner === TOKEN_2022_PROGRAM ? 'Token-2022' : 'SPL Token',
    mintAuthorityActive: Boolean(info?.mintAuthority),
    freezeAuthorityActive: Boolean(info?.freezeAuthority),
  };
}

export async function fetchTokenDeskContext(
  mint: string,
  settings: AppSettings,
): Promise<TokenDeskContext> {
  const clean = mint.trim();
  const key = `desk:${clean}:${getProKey(settings) ? 'pro' : 'pub'}`;
  return cached(key, async () => {
    const preset = PRESET_BY_MINT.get(clean);

    const [guards, tokenRes] = await Promise.all([
      fetchMintGuards(clean, settings.solanaRpcUrl).catch(
        (): OnchainTokenGuards => ({
          mint: clean,
          decimals: 6,
          tokenProgram: 'SPL Token',
          mintAuthorityActive: false,
          freezeAuthorityActive: false,
        }),
      ),
      fetchOnchain<{
        data?: {
          attributes?: {
            name?: string;
            symbol?: string;
            image_url?: string | null;
            price_usd?: string | null;
            market_cap_usd?: string | null;
            fdv_usd?: string | null;
            total_reserve_in_usd?: string | null;
            volume_usd?: { h24?: string | null };
            coingecko_coin_id?: string | null;
          };
        };
        included?: Array<{
          id?: string;
          type?: string;
          attributes?: {
            address?: string;
            name?: string;
            base_token_price_usd?: string | null;
            reserve_in_usd?: string | null;
            volume_usd?: { h24?: string | null };
            price_change_percentage?: { h24?: string | null };
            transactions?: { h24?: { buys?: number; sells?: number } };
          };
          relationships?: {
            dex?: { data?: { id?: string } };
          };
        }>;
      }>(`/networks/solana/tokens/${clean}?include=top_pools`, settings).catch(() => null),
    ]);

    const attr = tokenRes?.data?.attributes;
    const rawPools = (tokenRes?.included ?? []).filter((x) => x.type === 'pool');

    // CoinGecko Core fallback if GeckoTerminal rate-limited
    const cgFallback = !attr
      ? await fetchCg<{
          id?: string;
          symbol?: string;
          name?: string;
          image?: { small?: string };
          market_data?: {
            current_price?: { usd?: number };
            price_change_percentage_24h?: number;
            market_cap?: { usd?: number };
            total_volume?: { usd?: number };
          };
        }>(
          `/coins/solana/contract/${clean}?localization=false&tickers=false&community_data=false&developer_data=false`,
          settings,
        ).catch(() => null)
      : null;

    const priceUsd =
      toNum(attr?.price_usd) || toNum(cgFallback?.market_data?.current_price?.usd);
    const volume24hUsd =
      toNum(attr?.volume_usd?.h24) || toNum(cgFallback?.market_data?.total_volume?.usd);
    const totalLiquidityUsd =
      toNum(attr?.total_reserve_in_usd) ||
      (volume24hUsd > 0 ? Math.max(volume24hUsd * 0.25, 300_000) : 0);

    const pools: DexPoolInfo[] = rawPools
      .map((p) => {
        const dex = fmtDex(p.relationships?.dex?.data?.id);
        return {
          poolAddress: p.attributes?.address || (p.id ? p.id.replace(/^solana_/, '') : ''),
          name: p.attributes?.name || `${attr?.symbol || 'TOKEN'} / SOL`,
          dex,
          priceUsd: toNum(p.attributes?.base_token_price_usd) || priceUsd,
          reserveUsd: toNum(p.attributes?.reserve_in_usd),
          volume24hUsd: toNum(p.attributes?.volume_usd?.h24),
          change24h: toNullableNum(p.attributes?.price_change_percentage?.h24),
          buys24h: toNum(p.attributes?.transactions?.h24?.buys),
          sells24h: toNum(p.attributes?.transactions?.h24?.sells),
          feeBps: inferDexFeeBps(dex),
        };
      })
      .filter((p) => p.reserveUsd > 0)
      .sort((a, b) => b.reserveUsd - a.reserveUsd);

    if (pools.length === 0 && priceUsd > 0 && totalLiquidityUsd > 0) {
      pools.push({
        poolAddress: clean,
        name: `${(attr?.symbol || cgFallback?.symbol || preset?.symbol || 'TOKEN').toUpperCase()} / SOL`,
        dex: 'Solana Aggregated',
        priceUsd,
        reserveUsd: totalLiquidityUsd,
        volume24hUsd,
        change24h: toNullableNum(cgFallback?.market_data?.price_change_percentage_24h),
        buys24h: 0,
        sells24h: 0,
        feeBps: 25,
      });
    }

    const coingeckoCoinId =
      attr?.coingecko_coin_id || cgFallback?.id || preset?.coingeckoId || null;

    // Fetch 30-day daily closes for realized volatility, Max Drawdown & 95% VaR
    let series: Array<{ timestamp: number; price: number }> = [];
    if (coingeckoCoinId) {
      const mc = await fetchCg<{ prices?: Array<[number, number]> }>(
        `/coins/${encodeURIComponent(coingeckoCoinId)}/market_chart?vs_currency=usd&days=30&interval=daily`,
        settings,
      ).catch(() => null);
      if (mc?.prices && mc.prices.length >= 3) {
        series = mc.prices.map(([tsMs, p]) => ({ timestamp: Math.floor(tsMs / 1000), price: p }));
      }
    }
    if (series.length < 3 && pools[0]?.poolAddress && pools[0].poolAddress !== clean) {
      const ohlcv = await fetchOnchain<{
        data?: { attributes?: { ohlcv_list?: Array<[number, number, number, number, number, number]> } };
      }>(`/networks/solana/pools/${pools[0].poolAddress}/ohlcv/day?aggregate=1&limit=30`, settings).catch(
        () => null,
      );
      const list = ohlcv?.data?.attributes?.ohlcv_list ?? [];
      series = list.map(([ts, , , , close]) => ({ timestamp: ts, price: close }));
    }

    const volatility = computeVolatilityMetrics(series);

    return {
      mint: clean,
      symbol: (attr?.symbol || cgFallback?.symbol || preset?.symbol || 'TOKEN').toUpperCase(),
      name: attr?.name || cgFallback?.name || preset?.name || 'Solana Token',
      imageUrl: attr?.image_url || cgFallback?.image?.small || preset?.imageUrl || null,
      priceUsd,
      change24h:
        pools[0]?.change24h ??
        toNullableNum(cgFallback?.market_data?.price_change_percentage_24h),
      marketCapUsd:
        toNullableNum(attr?.market_cap_usd) ??
        toNullableNum(attr?.fdv_usd) ??
        toNullableNum(cgFallback?.market_data?.market_cap?.usd),
      volume24hUsd,
      totalLiquidityUsd,
      coingeckoCoinId,
      pools,
      guards,
      volatility,
    };
  });
}

export async function searchDeskToken(query: string, settings: AppSettings): Promise<string | null> {
  const q = query.trim();
  if (isValidSolanaMint(q)) return q;
  const lower = q.toLowerCase();
  const preset = DESK_PRESETS.find(
    (p) => p.symbol.toLowerCase() === lower || p.name.toLowerCase() === lower,
  );
  if (preset) return preset.mint;

  const resp = await fetchOnchain<{
    data?: Array<{
      relationships?: { base_token?: { data?: { id?: string } } };
    }>;
    included?: Array<{ id?: string; type?: string; attributes?: { address?: string } }>;
  }>(`/search/pools?query=${encodeURIComponent(q)}&network=solana&include=base_token&page=1`, settings);

  const firstId = resp.data?.[0]?.relationships?.base_token?.data?.id;
  if (!firstId) return null;
  const tok = resp.included?.find((x) => x.id === firstId);
  return tok?.attributes?.address || firstId.replace(/^solana_/, '');
}

interface InjectedProvider {
  connect: () => Promise<{ publicKey?: { toString: () => string } }>;
  publicKey?: { toString: () => string };
}

export async function syncConnectedWalletEquity(
  solPriceUsd: number,
  rpcUrl: string,
): Promise<{ address: string; equityUsd: number }> {
  const win = window as unknown as {
    phantom?: { solana?: InjectedProvider };
    solflare?: InjectedProvider;
    solana?: InjectedProvider;
  };
  const provider = win.phantom?.solana ?? win.solflare ?? win.solana;
  if (!provider || typeof provider.connect !== 'function') {
    throw new Error('No Phantom or Solflare extension detected. Enter your account equity manually.');
  }
  const resp = await provider.connect();
  const address = resp?.publicKey?.toString() ?? provider.publicKey?.toString();
  if (!address) throw new Error('Wallet did not return an address.');
  const bal = await solanaRpc<{ value: number }>(rpcUrl, 'getBalance', [address]);
  const sol = (bal?.value ?? 0) / 1_000_000_000;
  return { address, equityUsd: Math.round(sol * solPriceUsd) };
}
