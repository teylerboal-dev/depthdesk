import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Cpu,
  Globe,
  Loader2,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Split,
  Wallet,
} from 'lucide-react';
import { COPY, detectInitialLang, persistLang, type Lang } from './lib/i18n';
import {
  DESK_PRESETS,
  fetchMarketScanner,
  fetchSolNetworkStats,
  fetchTokenDeskContext,
  searchDeskToken,
  syncConnectedWalletEquity,
} from './lib/market';
import {
  computeOptimalSplitRoute,
  computePoolExecution,
  computePositionPlan,
  formatCompactUsd,
  formatUnits,
  formatUsd,
} from './lib/quant';
import type {
  AppSettings,
  MarketScannerRow,
  SolNetworkStats,
  TokenDeskContext,
} from './lib/types';
import { DrawdownSparkChart } from './components/DrawdownSparkChart';

const ORDER_PRESETS = [1000, 5000, 25000, 100000];
const DEFAULT_MINT = DESK_PRESETS[0].mint; // JUP

export default function App() {
  const [lang, setLang] = useState<Lang>(() => detectInitialLang());
  const t = COPY[lang];

  const [query, setQuery] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<AppSettings>({
    coingeckoProKey: '',
    solanaRpcUrl: '',
  });

  const [netStats, setNetStats] = useState<SolNetworkStats | null>(null);
  const [scanner, setScanner] = useState<MarketScannerRow[]>([]);
  const [desk, setDesk] = useState<TokenDeskContext | null>(null);
  const [loadingDesk, setLoadingDesk] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Execution & Position Sizer controls
  const [orderUsdInput, setOrderUsdInput] = useState('25000');
  const [accountUsdInput, setAccountUsdInput] = useState('25000');
  const [riskPctInput, setRiskPctInput] = useState('1.5');
  const [stopLossInput, setStopLossInput] = useState('8');
  const [walletMsg, setWalletMsg] = useState<string | null>(null);

  const toggleLang = () => {
    const next: Lang = lang === 'en' ? 'zh' : 'en';
    setLang(next);
    persistLang(next);
  };

  const loadToken = useCallback(
    async (mint: string) => {
      setLoadingDesk(true);
      setError(null);
      try {
        const ctx = await fetchTokenDeskContext(mint, settings);
        setDesk(ctx);
        if (ctx.volatility?.suggestedStopPct) {
          setStopLossInput(String(ctx.volatility.suggestedStopPct));
        }
        const url = new URL(window.location.href);
        url.searchParams.set('mint', mint);
        window.history.replaceState({}, '', url.toString());
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load Solana market data.');
      } finally {
        setLoadingDesk(false);
      }
    },
    [settings],
  );

  useEffect(() => {
    let active = true;
    fetchSolNetworkStats(settings)
      .then((s) => {
        if (active) setNetStats(s);
      })
      .catch(() => {});
    fetchMarketScanner(settings)
      .then((rows) => {
        if (active) setScanner(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [settings]);

  useEffect(() => {
    const initialMint = new URLSearchParams(window.location.search).get('mint') || DEFAULT_MINT;
    void loadToken(initialMint);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setLoadingDesk(true);
    setError(null);
    try {
      const mint = await searchDeskToken(trimmed, settings);
      if (!mint) {
        setLoadingDesk(false);
        setError(
          lang === 'zh'
            ? `未找到与“${trimmed}”匹配的 Solana 代币池。`
            : `No active Solana DEX pool found matching "${trimmed}".`,
        );
        return;
      }
      await loadToken(mint);
    } catch (err) {
      setLoadingDesk(false);
      setError(err instanceof Error ? err.message : 'Search failed.');
    }
  };

  const handleSyncWallet = async () => {
    setWalletMsg(null);
    try {
      const { equityUsd } = await syncConnectedWalletEquity(
        netStats?.solPriceUsd ?? 72,
        settings.solanaRpcUrl,
      );
      if (equityUsd > 0) {
        setAccountUsdInput(String(equityUsd));
      }
      setWalletMsg(
        lang === 'zh'
          ? `已同步钱包 SOL 资产：${formatUsd(equityUsd)}`
          : `Synced live SOL wallet equity: ${formatUsd(equityUsd)}`,
      );
    } catch (e) {
      setWalletMsg(e instanceof Error ? e.message : 'Wallet sync unavailable.');
    }
  };

  const orderUsd = Math.max(0, Number(orderUsdInput) || 0);
  const splitRoute = useMemo(() => {
    if (!desk) return null;
    return computeOptimalSplitRoute(orderUsd, desk.pools);
  }, [desk, orderUsd]);

  const poolQuotes = useMemo(() => {
    if (!desk) return [];
    return desk.pools.slice(0, 6).map((p) => computePoolExecution(orderUsd, p));
  }, [desk, orderUsd]);

  const weightByPool = useMemo(() => {
    const m = new Map<string, number>();
    splitRoute?.allocations.forEach((a) => m.set(a.pool.poolAddress, a.weightPct));
    return m;
  }, [splitRoute]);

  const positionPlan = useMemo(() => {
    if (!desk) return null;
    const topPool = desk.pools[0];
    return computePositionPlan({
      accountUsd: Number(accountUsdInput) || 0,
      riskPct: Number(riskPctInput) || 1,
      stopLossPct: Number(stopLossInput) || 8,
      entryPriceUsd: desk.priceUsd,
      topPoolLiquidityUsd: topPool?.reserveUsd ?? desk.totalLiquidityUsd,
      topPoolFeeBps: topPool?.feeBps ?? 25,
      networkFeeUsd: netStats?.estimatedSwapFeeUsd ?? 0.0005,
      mintAuthorityActive: desk.guards.mintAuthorityActive,
      freezeAuthorityActive: desk.guards.freezeAuthorityActive,
    });
  }, [desk, accountUsdInput, riskPctInput, stopLossInput, netStats]);

  return (
    <div className="shell">
      <header className="topbar">
        <div className="container topbar-inner">
          <div className="brand">
            <span className="brand-icon">
              <Activity size={17} />
            </span>
            <div>
              <span className="brand-name">DepthDesk</span>
              <span className="brand-sub">{t.brandSub}</span>
            </div>
          </div>

          <div className="topbar-right">
            {netStats && (
              <div className="telemetry-strip mono">
                <span>
                  SOL <strong>{formatUsd(netStats.solPriceUsd)}</strong>
                </span>
                <span className="sep">|</span>
                <span title="Live Solana Mainnet getRecentPrioritizationFees">
                  <Cpu size={13} /> {t.priorityFeeLabel}:{' '}
                  <strong>{formatUsd(netStats.estimatedSwapFeeUsd)}</strong>
                </span>
              </div>
            )}

            <button type="button" className="btn-ghost" onClick={toggleLang}>
              <Globe size={14} />
              <span>{lang === 'en' ? '中文' : 'EN'}</span>
            </button>

            <button
              type="button"
              className={settingsOpen ? 'btn-ghost active' : 'btn-ghost'}
              onClick={() => setSettingsOpen((v) => !v)}
            >
              <Settings2 size={14} />
              <span className="hide-xs">{t.apiBtn}</span>
            </button>

            <button type="button" className="btn-accent" onClick={handleSyncWallet}>
              <Wallet size={14} />
              <span className="hide-sm">{t.connectWallet}</span>
            </button>
          </div>
        </div>

        {settingsOpen && (
          <div className="settings-bar">
            <div className="container settings-inner">
              <div className="settings-meta">
                <strong>{t.settingsTitle}</strong>
                <span>{t.settingsDesc}</span>
              </div>
              <div className="settings-grid">
                <label className="field-sm">
                  <span>{t.cgKeyLabel}</span>
                  <input
                    type="password"
                    value={settings.coingeckoProKey}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, coingeckoProKey: e.target.value }))
                    }
                    placeholder="CG-xxxxxxxxxxxxxxxx"
                  />
                </label>
                <label className="field-sm">
                  <span>{t.rpcLabel}</span>
                  <input
                    type="url"
                    value={settings.solanaRpcUrl}
                    onChange={(e) => setSettings((s) => ({ ...s, solanaRpcUrl: e.target.value }))}
                    placeholder="https://mainnet.helius-rpc.com/?api-key=..."
                  />
                </label>
                <div className="settings-actions">
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => setSettings({ coingeckoProKey: '', solanaRpcUrl: '' })}
                  >
                    {t.reset}
                  </button>
                  <button
                    type="button"
                    className="btn-accent"
                    onClick={() => setSettingsOpen(false)}
                  >
                    {t.done}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="container main">
        <section className="hero">
          <div className="hero-text">
            <h1>{t.heroTitle}</h1>
            <p>{t.heroLead}</p>
          </div>

          <form className="search-row" onSubmit={handleSearch}>
            <Search size={17} className="search-ico" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              spellCheck={false}
            />
            <button type="submit" className="btn-accent" disabled={loadingDesk || !query.trim()}>
              {loadingDesk ? <Loader2 size={15} className="spin" /> : t.analyzeBtn}
            </button>
          </form>

          <div className="presets-row">
            <span className="muted-label">{t.quickLabel}</span>
            {DESK_PRESETS.map((p) => (
              <button
                key={p.mint}
                type="button"
                className={desk?.mint === p.mint ? 'chip active' : 'chip'}
                onClick={() => void loadToken(p.mint)}
              >
                <strong>{p.symbol}</strong>
                <span>{p.name}</span>
              </button>
            ))}
          </div>

          {walletMsg && <div className="notice-line">{walletMsg}</div>}
          {error && (
            <div className="err-line" role="alert">
              <AlertTriangle size={15} />
              <span>{error}</span>
            </div>
          )}
        </section>

        {loadingDesk && (
          <section className="panel loading-panel">
            <Loader2 size={22} className="spin" />
            <span>{t.loadingToken}</span>
          </section>
        )}

        {!loadingDesk && desk && (
          <div className="desk-grid">
            {/* Active Token Summary Header */}
            <section className="panel token-bar">
              <div className="token-bar-left">
                {desk.imageUrl ? (
                  <img src={desk.imageUrl} alt={desk.symbol} width={42} height={42} className="avatar" />
                ) : (
                  <div className="avatar fallback">{desk.symbol.slice(0, 2)}</div>
                )}
                <div>
                  <div className="token-bar-name">
                    <h2>{desk.name}</h2>
                    <span className="sym-badge mono">{desk.symbol}</span>
                    {positionPlan && (
                      <span className={`grade-pill grade-${positionPlan.grade}`}>
                        {t.colGrade} {positionPlan.grade}
                      </span>
                    )}
                  </div>
                  <div className="token-bar-meta mono">
                    <span>
                      {t.colReserve}: <strong>{formatCompactUsd(desk.totalLiquidityUsd)}</strong>
                    </span>
                    <span>
                      {t.colVol24h}: <strong>{formatCompactUsd(desk.volume24hUsd)}</strong>
                    </span>
                    <span>
                      Pools: <strong>{desk.pools.length}</strong>
                    </span>
                  </div>
                </div>
              </div>

              <div className="token-bar-price mono">
                <div className="price-big">{formatUsd(desk.priceUsd)}</div>
                {desk.change24h !== null && (
                  <span className={desk.change24h >= 0 ? 'pos' : 'neg'}>
                    {desk.change24h >= 0 ? '+' : ''}
                    {desk.change24h.toFixed(2)}% (24h)
                  </span>
                )}
              </div>
            </section>

            {/* Module 1: Multi-Pool Slippage Router */}
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h3>
                    <Split size={17} />
                    {t.routerTitle}
                  </h3>
                  <p>{t.routerSub}</p>
                </div>

                <div className="order-controls">
                  <div className="preset-mini">
                    {ORDER_PRESETS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        className={orderUsdInput === String(amt) ? 'mini-pill active' : 'mini-pill'}
                        onClick={() => setOrderUsdInput(String(amt))}
                      >
                        ${amt >= 1000 ? `${amt / 1000}K` : amt}
                      </button>
                    ))}
                  </div>
                  <label className="order-input-wrap">
                    <span>{t.orderSizeLabel}</span>
                    <input
                      type="number"
                      min="10"
                      step="any"
                      value={orderUsdInput}
                      onChange={(e) => setOrderUsdInput(e.target.value)}
                      className="mono"
                    />
                  </label>
                </div>
              </div>

              {splitRoute && (
                <div className="kpi-row-3 mono">
                  <div className="kpi-box">
                    <span className="kpi-label">{t.singleBest} ({splitRoute.bestSinglePool.pool.dex})</span>
                    <strong className="kpi-val">
                      {splitRoute.bestSinglePool.priceImpactPct.toFixed(2)}%
                    </strong>
                    <span className="kpi-sub">
                      {t.oneWayCost}: {formatUsd(splitRoute.bestSinglePool.totalOneWayCostUsd)} · {t.roundTrip}:{' '}
                      {formatUsd(splitRoute.bestSinglePool.roundTripCostUsd)}
                    </span>
                  </div>

                  <div className="kpi-box highlight">
                    <span className="kpi-label">
                      {t.optimalSplit} ({splitRoute.allocations.length} pools)
                    </span>
                    <strong className="kpi-val pos">{splitRoute.combinedImpactPct.toFixed(2)}%</strong>
                    <span className="kpi-sub">
                      {t.oneWayCost}: {formatUsd(splitRoute.combinedCostUsd)}
                    </span>
                  </div>

                  <div className="kpi-box">
                    <span className="kpi-label">{t.slippageSaved}</span>
                    <strong className="kpi-val pos">
                      {formatUsd(splitRoute.slippageSavedUsd)}
                    </strong>
                    <span className="kpi-sub">
                      -{splitRoute.bpsSaved.toFixed(1)} bps vs single pool
                    </span>
                  </div>
                </div>
              )}

              <div className="table-wrap">
                <table className="desk-table">
                  <thead>
                    <tr>
                      <th>{t.colVenue}</th>
                      <th className="num">{t.colReserve}</th>
                      <th className="num">{t.colVol24h}</th>
                      <th className="num">{t.colFee}</th>
                      <th className="num">{t.colImpact}</th>
                      <th className="num">{t.colOneWay}</th>
                      <th className="num">{t.colSplitWeight}</th>
                    </tr>
                  </thead>
                  <tbody className="mono">
                    {poolQuotes.map((q) => {
                      const weight = weightByPool.get(q.pool.poolAddress) ?? 0;
                      return (
                        <tr key={q.pool.poolAddress}>
                          <td>
                            <div className="venue-cell">
                              <strong>{q.pool.dex}</strong>
                              <span>{q.pool.name}</span>
                            </div>
                          </td>
                          <td className="num">{formatCompactUsd(q.pool.reserveUsd)}</td>
                          <td className="num">{formatCompactUsd(q.pool.volume24hUsd)}</td>
                          <td className="num">{(q.feeBps / 100).toFixed(2)}%</td>
                          <td className={`num ${q.priceImpactPct >= 2 ? 'neg' : q.priceImpactPct >= 0.75 ? 'warn' : 'pos'}`}>
                            {q.priceImpactPct.toFixed(2)}%
                          </td>
                          <td className="num">{formatUsd(q.totalOneWayCostUsd)}</td>
                          <td className="num">
                            {weight > 0 ? (
                              <span className="weight-badge">{weight.toFixed(0)}%</span>
                            ) : (
                              <span className="muted">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {netStats && (
                <div className="footnote mono">
                  {t.netFeeNote} ~{netStats.estimatedSwapFeeSol.toFixed(6)} SOL (
                  {formatUsd(netStats.estimatedSwapFeeUsd)}) · p90 priority{' '}
                  {netStats.p90PriorityMicroLamports.toLocaleString()} µLamports/CU
                </div>
              )}
            </section>

            {/* Module 2: Volatility Regime & Slippage-Adjusted Position Sizer */}
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h3>
                    <SlidersHorizontal size={17} />
                    {t.riskTitle}
                  </h3>
                  <p>{t.riskSub}</p>
                </div>
                {desk.volatility && (
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => setStopLossInput(String(desk.volatility!.suggestedStopPct))}
                  >
                    {t.useAtrStop(desk.volatility.suggestedStopPct)}
                  </button>
                )}
              </div>

              {desk.volatility && (
                <>
                  <DrawdownSparkChart volatility={desk.volatility} symbol={desk.symbol} />
                  <div className="vol-strip mono">
                    <div>
                      <span>{t.annVol}</span>
                      <strong>{desk.volatility.annualizedVolPct.toFixed(1)}%</strong>
                    </div>
                    <div>
                      <span>{t.maxDd}</span>
                      <strong className="neg">-{desk.volatility.maxDrawdownPct.toFixed(1)}%</strong>
                    </div>
                    <div>
                      <span>{t.var95}</span>
                      <strong className="warn">-{desk.volatility.var95DailyPct.toFixed(2)}%</strong>
                    </div>
                    <div>
                      <span>{t.avgMove}</span>
                      <strong>±{desk.volatility.avgDailyMovePct.toFixed(2)}%</strong>
                    </div>
                  </div>
                </>
              )}

              <div className="sizer-inputs">
                <label className="field-sm">
                  <span>{t.accountEquity}</span>
                  <input
                    type="number"
                    min="100"
                    step="any"
                    value={accountUsdInput}
                    onChange={(e) => setAccountUsdInput(e.target.value)}
                    className="mono"
                  />
                </label>
                <label className="field-sm">
                  <span>{t.riskPerTrade}</span>
                  <input
                    type="number"
                    min="0.1"
                    max="25"
                    step="0.25"
                    value={riskPctInput}
                    onChange={(e) => setRiskPctInput(e.target.value)}
                    className="mono"
                  />
                </label>
                <label className="field-sm">
                  <span>{t.stopLossPct}</span>
                  <input
                    type="number"
                    min="0.5"
                    max="50"
                    step="0.5"
                    value={stopLossInput}
                    onChange={(e) => setStopLossInput(e.target.value)}
                    className="mono"
                  />
                </label>
              </div>

              {positionPlan && (
                <>
                  <div className="plan-grid mono">
                    <div className="plan-cell primary-cell">
                      <span>{t.recPosition}</span>
                      <strong>{formatUsd(positionPlan.recommendedPositionUsd)}</strong>
                      <small>
                        {formatUnits(positionPlan.units)} {desk.symbol}
                      </small>
                    </div>
                    <div className="plan-cell">
                      <span>{t.maxLossBudget}</span>
                      <strong>{formatUsd(positionPlan.maxRiskUsd)}</strong>
                      <small>
                        {t.effStop}: {positionPlan.slippageAdjustedStopPct.toFixed(2)}%
                      </small>
                    </div>
                    <div className="plan-cell">
                      <span>{t.stopPrice}</span>
                      <strong className="neg">{formatUsd(positionPlan.stopPriceUsd)}</strong>
                      <small>
                        {t.liqCeiling}: {formatCompactUsd(positionPlan.liquidityCeilingUsd)}
                      </small>
                    </div>
                    <div className="plan-cell">
                      <span>
                        {t.target2R} / {t.target3R}
                      </span>
                      <strong className="pos">{formatUsd(positionPlan.target2RPriceUsd)}</strong>
                      <small>3R: {formatUsd(positionPlan.target3RPriceUsd)}</small>
                    </div>
                  </div>

                  {/* On-Chain Execution Guards */}
                  <div className="guards-bar">
                    <span className="guards-title">
                      {desk.guards.mintAuthorityActive || desk.guards.freezeAuthorityActive ? (
                        <ShieldAlert size={15} className="neg" />
                      ) : (
                        <ShieldCheck size={15} className="pos" />
                      )}
                      {t.onchainGuards}:
                    </span>
                    <span className="guard-chip mono">
                      {t.tokenProg}: <strong>{desk.guards.tokenProgram}</strong>
                    </span>
                    <span className="guard-chip mono">
                      {t.mintAuth}:{' '}
                      <strong className={desk.guards.mintAuthorityActive ? 'neg' : 'pos'}>
                        {desk.guards.mintAuthorityActive ? t.activeRisk : t.revoked}
                      </strong>
                    </span>
                    <span className="guard-chip mono">
                      {t.freezeAuth}:{' '}
                      <strong className={desk.guards.freezeAuthorityActive ? 'neg' : 'pos'}>
                        {desk.guards.freezeAuthorityActive ? t.activeRisk : t.revoked}
                      </strong>
                    </span>
                    <span className="guard-chip mono">
                      {t.estExitFriction}:{' '}
                      <strong>{formatUsd(positionPlan.totalRoundTripFrictionUsd)}</strong>
                    </span>
                  </div>

                  {positionPlan.riskFlags.length > 0 && (
                    <div className="flags-stack">
                      {positionPlan.riskFlags.map((flag) => (
                        <div key={flag} className="flag-alert">
                          <AlertTriangle size={15} />
                          <span>{t.flagMap[flag] ?? flag}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        )}

        {/* Module 3: Live Solana Long-Tail Liquidity & Order-Flow Scanner */}
        <section className="panel scanner-panel">
          <div className="panel-head">
            <div>
              <h3>{t.scannerTitle}</h3>
              <p>{t.scannerSub}</p>
            </div>
          </div>

          <div className="table-wrap">
            <table className="desk-table">
              <thead>
                <tr>
                  <th>{t.colToken}</th>
                  <th className="num">{t.colPrice}</th>
                  <th className="num">{t.colReserve}</th>
                  <th className="num hide-sm">{t.colVol24h}</th>
                  <th className="num hide-sm">{t.colTurnover}</th>
                  <th className="num">{t.colBuyFlow}</th>
                  <th className="num">{t.colGrade}</th>
                  <th />
                </tr>
              </thead>
              <tbody className="mono">
                {scanner.map((row) => (
                  <tr
                    key={row.mint}
                    className="click-row"
                    onClick={() => void loadToken(row.mint)}
                  >
                    <td>
                      <div className="scanner-tok">
                        {row.imageUrl ? (
                          <img src={row.imageUrl} alt={row.symbol} width={26} height={26} className="mini-av" />
                        ) : (
                          <div className="mini-av fallback">{row.symbol.slice(0, 2)}</div>
                        )}
                        <div>
                          <strong>{row.symbol}</strong>
                          <span>{row.dex}</span>
                        </div>
                      </div>
                    </td>
                    <td className="num">
                      <div>{formatUsd(row.priceUsd)}</div>
                      {row.change24h !== null && (
                        <small className={row.change24h >= 0 ? 'pos' : 'neg'}>
                          {row.change24h >= 0 ? '+' : ''}
                          {row.change24h.toFixed(1)}%
                        </small>
                      )}
                    </td>
                    <td className="num">{formatCompactUsd(row.reserveUsd)}</td>
                    <td className="num hide-sm">{formatCompactUsd(row.volume24hUsd)}</td>
                    <td className="num hide-sm">{row.turnoverRatio.toFixed(2)}×</td>
                    <td className="num">
                      <span className={row.buyFlowPct >= 52 ? 'pos' : row.buyFlowPct <= 48 ? 'neg' : ''}>
                        {row.buyFlowPct.toFixed(0)}%
                      </span>
                    </td>
                    <td className="num">
                      <span className={`grade-pill grade-${row.grade}`}>{row.grade}</span>
                    </td>
                    <td className="num">
                      <span className="load-link">
                        {t.loadDesk} <ArrowRight size={13} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <span>{t.footerLeft}</span>
          <span>
            {t.footerRightPre}{' '}
            <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
              CoinGecko API
            </a>{' '}
            {t.footerRightPost}
          </span>
        </div>
      </footer>
    </div>
  );
}
