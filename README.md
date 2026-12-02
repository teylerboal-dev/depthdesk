# DepthDesk — Solana Execution Slippage & Position Risk Terminal

**Know your real DEX slippage, optimal multi-pool split savings, realized volatility, 95% VaR, and safe exit-capped position size before placing a Solana trade.**

- **Live Terminal:** [https://teylerboal-dev.github.io/depthdesk/](https://teylerboal-dev.github.io/depthdesk/)
- **Track:** CoinGecko × Superteam Earn — *Long Tail Solana: Trading & Financial Markets*
- **Zero Setup:** Works live out of the box with zero API keys (plus built-in optional CoinGecko Pro Analyst API key and custom Solana RPC support). Includes instant **EN / 中文** language toggle.

---

## Core Financial & Risk Capabilities ("Are the numbers right, and is the risk handled?")

1. **Multi-Pool DEX Slippage & Optimal Split Router**
   - Pulls active Solana pools (`Meteora`, `Raydium`, `Orca`, etc.) live from CoinGecko Onchain API.
   - Models constant-product quote-side price impact ($\Delta p = \frac{x}{R + x}$) + venue LP fee bps across every active pool.
   - Solves reserve-weighted split-order allocation ($w_i = R_i / \sum R_j$) to equalize marginal price impact across venues and display exact **one-way USD & bps savings** versus best single-pool execution.
2. **Realized Volatility, Max Drawdown & 95% Daily VaR Engine**
   - Computes real **30-day annualized realized volatility** ($\sigma_{\text{daily}} \cdot \sqrt{365}$), **peak-to-trough Max Drawdown**, **Average Daily Move (ATR proxy)**, and **95% 1-Day Parametric VaR** ($1.645 \cdot \sigma_{\text{daily}}$) directly from live CoinGecko 30D daily closes.
3. **Slippage-Adjusted Position Sizer & 2% Pool Exit Ceiling**
   - Factors estimated exit slippage directly into the effective stop-loss distance so realized stop-out loss never silently breaches the trader's max risk budget.
   - Enforces a **2% top-pool liquidity ceiling** (`LIQUIDITY_CAPPED` flag) so traders never size into a long-tail Solana token they cannot exit cleanly, plus **Auto 1.5× ATR** stop calibration and **2R / 3R** take-profit targets.
4. **Live Solana Mainnet Priority Fees & On-Chain Execution Guards**
   - Queries live Solana Mainnet `getRecentPrioritizationFees` (median + p90 µLamports/CU) priced into USD via CoinGecko SOL spot price.
   - Inspects SPL Mint accounts via `getAccountInfo` (`jsonParsed`) to detect `SPL Token` vs `Token-2022` and active `mintAuthority` / `freezeAuthority` (automatically downgrading execution grade to **D** if active).
5. **Live Solana Long-Tail Liquidity & Order-Flow Scanner**
   - Ranks active Solana pools by pool depth, 24h volume/liquidity turnover (`Vol / Liq`), 24h buy-side order flow (`buys / (buys + sells)`), and Execution Grade (`A`–`D`).

---

## Screenshots

| Multi-Pool Slippage & Optimal Split Router | 30D Volatility, 95% VaR & Position Sizer |
| :---: | :---: |
| ![DepthDesk Router](docs/screenshots/01-router-overview.png) | ![Volatility & Position Sizer](docs/screenshots/02-volatility-position-sizer.png) |

| Live Long-Tail Liquidity & Order-Flow Scanner | Multi-Asset Execution Check (BONK) |
| :---: | :---: |
| ![Live Market Scanner](docs/screenshots/03-market-scanner.png) | ![BONK Multi-Pool Execution](docs/screenshots/04-bonk-execution.png) |

---

## How CoinGecko API is Used

- **Spot Price & Gas Valuation** (`/simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true`): Live SOL price for topbar telemetry, Solana priority-fee USD pricing, and optional connected-wallet equity sync.
- **Multi-Pool DEX Reserves & Order Flow** (`/onchain/networks/solana/tokens/{mint}?include=top_pools`, `/onchain/networks/solana/trending_pools?include=base_token`, `/onchain/search/pools?network=solana`, plus `/coins/solana/contract/{mint}` fallback): Real-time pool reserves, 24h volumes, and 24h buy/sell counts powering slippage routing and the order-flow scanner.
- **30-Day Historical Daily Series** (`/coins/{id}/market_chart?vs_currency=usd&days=30&interval=daily` + `/onchain/networks/solana/pools/{pool}/ohlcv/day`): Drives annualized volatility, max drawdown, 95% VaR, and 1.5× ATR stop calibration.
- Supports **CoinGecko Pro Analyst API key** (`VITE_COINGECKO_PRO_API_KEY` via `.env` or in-app `API` settings bar) with seamless public fallback and 60s caching.

---

## How Solana is Used

- **`getRecentPrioritizationFees` (Mainnet RPC)**: Samples 150 recent Solana Mainnet slots to compute live median and p90 priority fees + base signature fee in SOL & USD.
- **`getAccountInfo` (`jsonParsed`)**: Verifies SPL Token vs Token-2022 program ownership plus live `mintAuthority` and `freezeAuthority` execution risk.
- **`getBalance` + Phantom/Solflare Wallet Sync**: Optional 1-click wallet connect to sync live SOL equity directly into the Position Sizer's Account Capital field.

---

## Quick Start & Tests

```bash
git clone https://github.com/teylerboal-dev/depthdesk.git
cd depthdesk
cp .env.example .env   # optional: works out of the box with empty .env
npm install
npm run dev
```

```bash
npm run typecheck   # Strict TypeScript check
npm test            # Vitest financial math suite (slippage, split optimality, max drawdown, VaR, liquidity ceiling)
npm run build       # Production bundle in dist/
```

*Market & DEX pool data powered by [CoinGecko API](https://www.coingecko.com/en/api). Analytics only — not financial advice.*
