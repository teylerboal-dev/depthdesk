export type Lang = 'en' | 'zh';

const LANG_KEY = 'depthdesk.lang.v1';

export function detectInitialLang(): Lang {
  try {
    const param = new URLSearchParams(window.location.search).get('lang');
    if (param === 'zh' || param === 'en') return param;
    const saved = window.localStorage.getItem(LANG_KEY);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {
    // ignore
  }
  return 'en';
}

export function persistLang(lang: Lang): void {
  try {
    window.localStorage.setItem(LANG_KEY, lang);
  } catch {
    // ignore
  }
}

export const COPY = {
  en: {
    brandSub: 'Solana Execution & Risk Desk',
    connectWallet: 'Sync Wallet Equity',
    apiBtn: 'API',
    settingsTitle: 'Optional Pro API & RPC',
    settingsDesc:
      'Runs live out of the box with zero keys. Optionally add a CoinGecko Pro Analyst key or custom Solana RPC (browser memory only).',
    cgKeyLabel: 'CoinGecko Pro Key',
    rpcLabel: 'Custom Solana RPC',
    reset: 'Reset',
    done: 'Done',
    heroTitle: 'Know your real slippage & safe position size before you trade.',
    heroLead:
      'Compare live liquidity across Solana DEX pools, compute mathematically optimal split-order savings, and size positions using 30-day realized volatility, 95% VaR, and on-chain exit limits.',
    searchPlaceholder: 'Search any Solana token (e.g. JUP, BONK, WIF, RAY) or paste mint address…',
    analyzeBtn: 'Analyze',
    quickLabel: 'Desk presets:',
    priorityFeeLabel: 'Solana Priority Fee',
    loadingToken: 'Fetching live Solana DEX pools, 30D candles & Mainnet contract rules…',
    // Section 1: Execution & Multi-Pool Split
    routerTitle: 'Multi-Pool Execution & Optimal Split Router',
    routerSub:
      'Compares constant-product price impact + LP fees across active Solana pools and calculates optimal reserve-weighted split savings.',
    orderSizeLabel: 'Planned Order Size (USD)',
    singleBest: 'Best Single Pool',
    optimalSplit: 'Optimal Multi-Pool Split',
    slippageSaved: 'One-Way Savings',
    estImpact: 'Est. Impact',
    oneWayCost: 'One-Way Cost',
    roundTrip: 'Round-Trip Cost',
    netFeeNote: 'Includes live Solana Mainnet tx + priority fee:',
    colVenue: 'DEX / Pool',
    colReserve: 'Pool Reserve',
    colVol24h: '24h Volume',
    colFee: 'LP Fee',
    colImpact: 'Price Impact',
    colOneWay: '1-Way Cost',
    colSplitWeight: 'Optimal Split',
    // Section 2: Volatility & Risk Engine
    riskTitle: 'Volatility Regime & Slippage-Adjusted Position Sizer',
    riskSub:
      'Adjusts your position size for real exit slippage and enforces a 2% top-pool liquidity ceiling so a stop-loss never crashes a thin pool.',
    accountEquity: 'Account Capital ($)',
    riskPerTrade: 'Max Risk / Trade (%)',
    stopLossPct: 'Stop-Loss Distance (%)',
    useAtrStop: (pct: number) => `Auto 1.5× ATR (${pct}%)`,
    recPosition: 'Safe Position Size',
    maxLossBudget: 'Max Loss Budget',
    effStop: 'Slippage-Adj. Stop',
    stopPrice: 'Stop-Loss Price',
    target2R: '2R Take-Profit',
    target3R: '3R Take-Profit',
    liqCeiling: '2% Pool Exit Ceiling',
    estExitFriction: 'Est. Round-Trip Friction',
    annVol: '30D Annualized Vol',
    maxDd: '30D Max Drawdown',
    var95: '95% 1-Day VaR',
    avgMove: 'Avg Daily Move',
    onchainGuards: 'Solana Mainnet Execution Guards',
    tokenProg: 'Token Program',
    mintAuth: 'Mint Authority',
    freezeAuth: 'Freeze Authority',
    revoked: 'Revoked',
    activeRisk: 'ACTIVE (Risk)',
    regulated: 'Regulated',
    flagMap: {
      LIQUIDITY_CAPPED:
        'Position capped at 2% of top pool depth — your risk budget exceeded safe exit liquidity.',
      HIGH_EXIT_SLIPPAGE:
        'Estimated exit slippage exceeds 1.5% — use limit orders or split exits across pools.',
      MINT_ACTIVE:
        'Active mint authority on Solana Mainnet — issuer can inflate supply at any time (Grade D).',
      FREEZE_ACTIVE:
        'Active freeze authority on Solana Mainnet — issuer can halt transfers (Grade D).',
      HIGH_ACCOUNT_RISK: 'Risk per trade exceeds 3% of capital — consider tighter sizing.',
    } as Record<string, string>,
    // Section 3: Live Market Regime Scanner
    scannerTitle: 'Live Solana Long-Tail Liquidity & Order-Flow Scanner',
    scannerSub:
      'Ranked by live CoinGecko Onchain depth, 24h volume/liquidity turnover, and buy/sell order-flow balance. Click any row to load into the desk.',
    colToken: 'Token',
    colPrice: 'Price (24h)',
    colTurnover: 'Vol / Liq',
    colBuyFlow: '24h Buy Flow',
    colGrade: 'Exec Grade',
    loadDesk: 'Load',
    footerLeft: 'DepthDesk — Quantitative Solana Execution & Position Risk Terminal.',
    footerRightPre: 'Market & DEX pool data powered by',
    footerRightPost: '· Live Solana Mainnet RPC · Analytics only, not financial advice.',
  },
  zh: {
    brandSub: 'Solana 交易滑点与仓位风控台',
    connectWallet: '同步钱包资金',
    apiBtn: '接口',
    settingsTitle: '可选 CoinGecko Pro 与节点设置',
    settingsDesc:
      '零密钥开箱即用。也可填入 CoinGecko Pro Analyst 密钥或自定义 Solana RPC（仅存浏览器内存）。',
    cgKeyLabel: 'CoinGecko Pro 密钥',
    rpcLabel: '自定义 Solana RPC',
    reset: '恢复默认',
    done: '完成',
    heroTitle: '下单前，先算清真实滑点与安全仓位。',
    heroLead:
      '直连 CoinGecko 链上多池深度与 Solana 主网实时 Gas：对比各 DEX 滑点、算出最优拆单省多少钱，并结合 30 天真实波动率、95% 日 VaR 与流动性退出上限反推安全仓位。',
    searchPlaceholder: '搜索任意 Solana 代币（如 JUP、BONK、WIF、RAY）或粘贴合约地址…',
    analyzeBtn: '测算',
    quickLabel: '一键测算热门标的：',
    priorityFeeLabel: 'Solana 主网优先费',
    loadingToken: '正在拉取多池 DEX 深度、30 日行情与 Solana 主网合约风控…',
    routerTitle: '多池 DEX 滑点对比 & 最优拆单路由',
    routerSub:
      '基于各池实时美元储备与 LP 费率计算单池冲击成本，并按储备权重给出数学最优拆单方案。',
    orderSizeLabel: '计划下单金额（美元）',
    singleBest: '最优单池执行',
    optimalSplit: '多池最优拆单',
    slippageSaved: '单边拆单省下',
    estImpact: '预估价格冲击',
    oneWayCost: '单边总摩擦',
    roundTrip: '一买一卖成本',
    netFeeNote: '已计入 Solana 主网实时基础费 + 优先费：',
    colVenue: 'DEX / 交易池',
    colReserve: '池子深度',
    colVol24h: '24h 成交额',
    colFee: 'LP 费率',
    colImpact: '价格冲击',
    colOneWay: '单边损耗',
    colSplitWeight: '最优拆单比例',
    riskTitle: '真实波动率统计 & 含滑点安全仓位计算器',
    riskSub:
      '把“止损出场滑点”算进风险预算，并强制限制单笔仓位不超过主池深度的 2%，避免止损时把浅池砸穿。',
    accountEquity: '账户总资金（美元）',
    riskPerTrade: '单笔最大亏损（%）',
    stopLossPct: '止损幅度（%）',
    useAtrStop: (pct: number) => `按 1.5× 日均波幅 (${pct}%)`,
    recPosition: '建议安全仓位',
    maxLossBudget: '单笔风险预算',
    effStop: '含滑点实际止损',
    stopPrice: '止损参考价',
    target2R: '2 倍盈亏比目标',
    target3R: '3 倍盈亏比目标',
    liqCeiling: '2% 池子退出上限',
    estExitFriction: '预估双边交易损耗',
    annVol: '30日年化波动率',
    maxDd: '30日最大回撤',
    var95: '95% 单日风险值 (VaR)',
    avgMove: '日均振幅',
    onchainGuards: 'Solana 主网底层合约风控',
    tokenProg: '代币标准',
    mintAuth: '增发权限',
    freezeAuth: '冻结权限',
    revoked: '已销毁（安全）',
    activeRisk: '未关闭（高风险）',
    regulated: '合规发行方',
    flagMap: {
      LIQUIDITY_CAPPED: '仓位已自动按主池深度 2% 封顶：你的资金预算超过了安全退出流动性。',
      HIGH_EXIT_SLIPPAGE: '预估出场滑点超过 1.5%：建议改用限价单或分多池拆单出场。',
      MINT_ACTIVE: 'Solana 主网增发权限未关闭：发行方随时可能增发砸盘（执行评级降至 D）。',
      FREEZE_ACTIVE: 'Solana 主网冻结权限未关闭：发行方可能冻结账户（执行评级降至 D）。',
      HIGH_ACCOUNT_RISK: '单笔风险超过总资金 3%，建议收紧仓位控制回撤。',
    } as Record<string, string>,
    scannerTitle: 'Solana 长尾资金池深度与买卖盘扫描表',
    scannerSub:
      '实时按 CoinGecko 链上池深、成交/池深换手率与 24h 买盘占比排序，点任意一行直接载入风控台。',
    colToken: '标的',
    colPrice: '现价 (24h)',
    colTurnover: '换手率 (量/池)',
    colBuyFlow: '24h 买盘占比',
    colGrade: '执行评级',
    loadDesk: '载入',
    footerLeft: 'DepthDesk — Solana 量化滑点路由与仓位风控终端。',
    footerRightPre: '行情与 DEX 池深由',
    footerRightPost: '提供 · 直连 Solana 主网 RPC · 仅供量化分析，不构成投资建议。',
  },
} as const;
