# CohortScope

**Solana Market-Mechanics, Launch Cohort Autopsy & Agent Intelligence Terminal**

Built for **Superteam Earn × CoinGecko: Long Tail (Analytics with CoinGecko Data)**.

- **Live App (Vercel):** `https://<your-cohortscope-app>.vercel.app`
- **3-Minute Demo Video:** `https://<your-demo-video-link>`
- **Solana Action / Blink:** `https://<your-cohortscope-app>.vercel.app/api/actions/autopsy`
- **Streamable HTTP MCP Server:** `https://<your-cohortscope-app>.vercel.app/api/mcp`

---

## Why CohortScope? (Usable Today by 3 Audiences)

Surface DEX dashboards rank tokens by raw 24h USD volume, which routinely masks automated wash churn, single-sided sell pressure, and exit-liquidity traps. CohortScope dissects **"Who is winning vs. who is providing exit liquidity?"** using deterministic, zero-LLM-math TypeScript analytics (`src/lib/analytics/`) backed by canonical sorted-key JSON **SHA-256 `DataReceipts`** (`GET /api/receipts/[id]`):

1. **Solana Traders & Researchers (`/terminal`):** CoinGlass-style boxy terminal scanning Raydium, Meteora, Orca, PumpSwap, and Tokenized RWAs/Stocks across `0–24h`, `1–7d`, and `7–30d` launch cohorts. Click any row to open the 4-Cohort visual autopsy drawer (`Early Accumulators`, `Net LP Flow`, `Wash Churn`, `Late Exit Liquidity`), inspect 60fps Canvas OHLCV charts, verify live RPC Mint/Freeze authorities, or scan any address in **Wallet PnL X-Ray**.
2. **Newsletter Writers & X Analysts (`/embed/overview`, `/embed/autopsy/[pool]`, Exports):** Zero-dashboard publishing with frameless self-updating `<iframe>` cards, 1-click **Daily Market Brief (`.md`)** downloads, pool **Markdown Brief** exports, and 280-char **4-Post X Threads** pre-stamped with verifiable SHA-256 receipt hashes.
3. **Autonomous AI Agents (`/api/mcp`):** Stateless Streamable HTTP MCP server exposing 6 read-only forensic tools (`autopsy_solana_target`, `autopsy_token`, `autopsy_wallet`, `scan_solana_launches`, `get_daily_digest`, and `verify_data_receipt`) supporting `json`, `markdown`, and `telegram` digest formats.

---

## Screenshots

| View | Path | Preview |
| :--- | :--- | :--- |
| Editorial Landing Page & Live Telemetry | `/` | `docs/screenshots/01-landing-hero.png` |
| CoinGlass-Style Boxy Terminal & Leaderboards | `/terminal` | `docs/screenshots/02-terminal-coinglass.png` |
| 4-Cohort Autopsy Drawer, Canvas OHLCV & X Thread | `/terminal?autopsy=top` | `docs/screenshots/03-cohort-autopsy-drawer.png` |
| Wallet PnL X-Ray, Frameless Embed & `/api/mcp` | `/embed/overview` & `/api/mcp` | `docs/screenshots/04-wallet-and-mcp.png` |

---

## How CoinGecko API is Used

All upstream market requests run strictly on the server via [`src/lib/coingecko/client.ts`](src/lib/coingecko/client.ts) (`@coingecko/coingecko-typescript` Pro/Demo client + typed Pro wrappers) with TTL caching (`60s` pools/global, `180s` trades/OHLCV/security/wallets, `300s` categories/RWAs) and in-flight promise coalescing (`src/lib/cache.ts`). Every response is hashed into a canonical sorted-key JSON **SHA-256 `DataReceipt`** (`src/lib/receipts.ts`), and missing credentials fail loudly with `API_KEY_MISSING` banners rather than fabricated numbers. Visible `"Powered by CoinGecko API"` attribution linking to `https://www.coingecko.com/en/api` appears across `/`, `/terminal`, `/embed/*`, `/api/mcp`, `/api/actions/autopsy`, and exported X/Markdown briefs.

| CohortScope Feature | CoinGecko Endpoint | Purpose & Cache TTL |
| :--- | :--- | :--- |
| Cohort Scanner & RWA Filter | `GET /onchain/pools/megafilter` | Sweeps Solana `0–24h`, `1–7d`, `7–30d` pools and `quote_token_preset=rwa_stock` (`60s` / `300s`) |
| Pool Spot, Reserves & Orderflow | `GET /onchain/networks/solana/pools/{pool}?include_volume_breakdown=true` | Reads price, reserve USD, 24h buy/sell/net orderflow USD, and locked LP % (`60s`) |
| 4-Cohort Trade Segmentation | `GET /onchain/networks/solana/pools/{pool}/trades` | Classifies wallets into Early Accumulators, Wash Churn, and Late Exit Liquidity (`180s`) |
| LP Event Check | `GET /onchain/networks/solana/pools/{pool}/liquidity_events` | Parses LP add/remove events when tracked or surfaces honest `Untracked` Solana state (`180s`) |
| 60fps Canvas OHLCV Chart | `GET /onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` | Streams ascending deduplicated `1H` and `1D` candles to `lightweight-charts` v5 (`180s`) |
| Holder Concentration & Safety | `GET /onchain/networks/solana/tokens/{token}/info` | Extracts holder count, top-10 holder %, GT score, and metadata (`180s`) |
| Narrative Rotation Leaderboard | `GET /coins/categories` | Ranks Solana-ecosystem and rotational categories by 24h % delta and volume (`300s`) |
| Macro & SOL Reference | `GET /global` & `GET /simple/price` | Powers Hero Strip metrics, Market Pulse leader box, and 32px ticker bar (`60s`) |
| Wallet PnL & Anomalous Flow | `GET /onchain/wallets/{address}/pnl` & `/onchain/networks/solana/wallets/{address}/trades` | Powers Wallet PnL X-Ray and deterministic archetype classification (`180s`) |
| Smart Mint / Ticker Resolver | `GET /onchain/networks/solana/tokens/{token}/pools` & `/onchain/search/pools` | Resolves any mint, pool, or ticker symbol to its deepest Solana pool (`60s`) |

---

## How Solana is Used

Implemented in [`src/lib/solana/rpc.ts`](src/lib/solana/rpc.ts), [`src/lib/solana/actions.ts`](src/lib/solana/actions.ts), and [`src/components/WalletXRayModal.tsx`](src/components/WalletXRayModal.tsx):

1. **Live Mainnet RPC Telemetry (`getEpochInfo` & `getSupply`):** Streams current Solana Mainnet epoch, slot progress %, and circulating SOL supply to `/`, `/terminal`, and `/embed/overview`.
2. **Onchain Mint & Freeze Authority Verification (`getParsedAccountInfo` & `getAccountInfo`):** Inspects SPL Token and Token-2022 mint accounts directly on Mainnet to verify Mint/Freeze authority revocation and auto-detect Solana target types (`mint`, `wallet`, or `pool_or_program`) for `/api/mcp`.
3. **Wallet PnL X-Ray (`getBalance` + Phantom/Solflare Connect):** Connects browser wallets (`window.solana.connect()`) or inspects any pasted Base58 wallet via `/api/wallet/[address]` alongside live native SOL balance.
4. **Solana Action / Blink Receipt Stamper (`/actions.json` & `/api/actions/autopsy`):** Exposes CORS-enabled Solana Actions v2.1.3 endpoints and builds unsigned Solana Memo (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`) transactions stamping `COHORTSCOPE|<pool_short>|RECEIPT:<sha256_16>` onchain.

---

## Quick Start (Run Locally in 60 Seconds)

**Prerequisites:** `Node.js >= 20` and a CoinGecko Analyst/Pro (or Demo) API key.

```bash
cp .env.example .env
# Add COINGECKO_PRO_API_KEY in .env (COINGECKO_ENV=pro; SOLANA_RPC_URL is optional)
npm install
npm run doctor
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) for the landing page or [http://localhost:3000/terminal](http://localhost:3000/terminal) for the terminal.

### Verify It Works in 60 Seconds

1. **Landing Telemetry (`/`):** Confirm the 4 live telemetry cards populate Tracked Solana Launches, 7d Liquidity Survival %, Avg Extraction Index, Live Mainnet Epoch, and a `rcpt_*` SHA-256 receipt badge.
2. **Market Terminal & Pool Autopsy (`/terminal`):** Switch between `Fresh (0–24h)`, `Mid (1–7d)`, `Survivors (7–30d)`, and `RWA / Stocks`, then click **Inspect Top Autopsy** (or any pool row) to inspect the 4-Cohort breakdown, 60fps `1H | 1D` OHLCV canvas, Mint/Freeze status, and 1-click X thread / Markdown exports.
3. **Wallet PnL X-Ray & Receipts (`/terminal`):** Open **Wallet PnL X-Ray** (`FHpcNSe6tb2n15bAdq4BkeYWGyZKFD7yLYrH92ng7wCT` or your Phantom/Solflare wallet) to inspect Archetype classification, anomalous trades, and live SOL balance, and click any `rcpt_*` badge to inspect its canonical SHA-256 payload (`/api/receipts/[id]`).
4. **MCP Server & Solana Blink (`/api/mcp`, `/api/actions/autopsy`):** Open `/api/mcp` for the 6-tool discovery manifest or call `POST /api/mcp` with `tools/list`, and open `/api/actions/autopsy` for live Solana Blink metadata.

---

## Agent / MCP Endpoint (`/api/mcp`)

Stateless Streamable HTTP MCP endpoint (`@modelcontextprotocol/sdk`) exposing 6 read-only tools:

| Tool | Inputs | Description |
| :--- | :--- | :--- |
| `autopsy_solana_target` | `{ target, timeframe? }` | Auto-detects wallet, mint, pool, or ticker via Solana RPC + CoinGecko and runs full autopsy |
| `autopsy_token` | `{ query, timeframe? }` | Resolves mint, pool, or ticker to primary pool and returns 4-cohort flow, Extraction Index, Wash Ratio, Mint/Freeze check, X thread, and DataReceipts |
| `autopsy_wallet` | `{ walletAddress }` | Computes realized/unrealized/total PnL, win rate, anomalous trades, live SOL balance, and archetype |
| `scan_solana_launches` | `{ cohort?, dex?, organicOnly? }` | Scans Solana launch cohorts and returns Organic Survivors, Wash/Drain Traps, Narrative Rotation, and summaries |
| `get_daily_digest` | `{ format? }` | Returns the synthesized Solana Market Mechanics Brief in `json`, `markdown`, or `telegram` format |
| `verify_data_receipt` | `{ receiptId }` | Returns canonical sorted JSON and SHA-256 hash from `getReceiptById` |

```json
{
  "mcpServers": {
    "cohortscope": {
      "type": "http",
      "url": "http://localhost:3000/api/mcp"
    }
  }
}
```

---

## Deploy in 2 Minutes (Vercel)

1. Push this repository to GitHub (`.env` is gitignored; `.env.example` contains only blank placeholders).
2. Import the project in **Vercel** (`Next.js` framework preset auto-detected).
3. Add Environment Variables:
   - `COINGECKO_PRO_API_KEY`: your CoinGecko Pro/Analyst API key
   - `COINGECKO_ENV`: `pro` (or `demo`)
   - `SOLANA_RPC_URL`: optional custom Mainnet RPC endpoint (defaults to `https://api.mainnet-beta.solana.com` if omitted)
4. Click **Deploy** (`npm run build` compiles all 14 app and API routes cleanly).

---

## Verification & Quality Gates

```bash
npm run check:secrets
npx tsc --noEmit
npm run lint
npm test
npm run build
```

Market and onchain DEX data powered by [CoinGecko API](https://www.coingecko.com/en/api).
