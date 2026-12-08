# Long-Tail Lens — a one-page research brief for Solana long-tail tokens

## What it is

Paste a Solana token mint address and get a one-page, plain-English research brief: live price and momentum, top DEX pools, holder concentration, pool history, and red flags — built on CoinGecko API and readable by a non-technical user. No buy/sell advice, no profit promises.

## Live demo

[LIVE DEMO URL — to be added after deploy]

(Planned: Cloudflare Pages, Dec 11–13, 2026. Not deployed yet.)

## Setup

1. Clone this repo and run `npm install` (installs `wrangler`, the only dev dependency).
2. Copy `.env.example` to `.env` and add your CoinGecko API key — free via the Long Tail hackathon access form on Superteam Earn (see `.env.example`). Without a key the app still runs: price + 7d sparkline work for many tokens, while the onchain sections show an honest "needs an API key" state.
3. Run `npm run dev` — this starts Wrangler Pages dev on <http://localhost:8788> — then open that URL in a browser and paste a Solana mint address.

To deploy: push to a repo connected to Cloudflare Pages (`npm run deploy` also works from the CLI) and set the `COINGECKO_API_KEY` (and optionally `COINGECKO_PRO_API_KEY`) environment variable in the Pages dashboard. Never commit the key — `.env` is gitignored; only `.env.example` (empty keys) belongs in the repo.

## How CoinGecko API is used

All calls are made server-side from `functions/api/brief.js`, so the API key never ships to the browser. One brief is ~5–6 CoinGecko calls. A 429 from CoinGecko is honoured (Retry-After) and returned to the browser as HTTP 429 with `retry_after_seconds`.

| CoinGecko endpoint | Brief section |
|---|---|
| `GET /onchain/networks/solana/tokens/{address}?include=top_pools` | Price & momentum — live price, 24h volume, market cap, FDV; also covers top pools. Intraday m5/h1/h6/h24 changes come from the **top pool** (see below), not this endpoint |
| `GET /onchain/networks/solana/tokens/{address}/pools` | Pools — top DEX pools with liquidity, 24h volume, `pool_created_at`, and per-pool `price_change_percentage` (the source of the brief's intraday changes) |
| `GET /onchain/networks/solana/tokens/{address}/info` | Holders — holder count + concentration buckets (top 10 / 11–20 / 21–40 / rest); also mint/freeze authority, `is_honeypot`, `gt_score`, developer holding |
| `GET /onchain/networks/solana/pools/{pool_address}/ohlcv/day` | History check — daily candles (~6 months) for drawdown, quiet-volume gaps ("died and came back", derived), and the 7d sparkline |
| `GET /coins/solana/contract/{mint}/market_chart?days=7` | Sparkline fallback when pool OHLCV is unavailable |
| `GET /onchain/networks/solana/tokens/{address}/top_holders` | Holders — exact top-10 holder list (**Analyst/Pro only**, see below). Response is a single object: `data.attributes.holders` is the list (fixed Dec 8 — earlier code expected an array and always got null) |

### Demo vs Analyst key (fail-soft)

- **No key:** `/ping`, `/simple/price` and `/coins/.../market_chart` work unauthenticated, so the brief still shows a live price + 7d sparkline for many tokens. Every `/onchain/*` endpoint answers **401** without a key, so the price-change, pools, holders and history sections degrade to an honest "needs an API key" state — nothing is faked.
- **Demo key** (`COINGECKO_API_KEY`, header `x-cg-demo-api-key`, base `https://api.coingecko.com/api/v3`): unlocks all onchain endpoints above, including pool OHLCV. This is the tier the app is built and tested on first.
- **Analyst/Pro key** (`COINGECKO_PRO_API_KEY`, header `x-cg-pro-api-key`, base `https://pro-api.coingecko.com/api/v3`): additionally enables the exact top-10 holder list (`/top_holders`) and token-level OHLCV. When no Pro key is configured these are skipped gracefully — the Token Info holder buckets cover §3 on Demo.
- **Known quirk (verified 2026-12-08):** the contract `market_chart` endpoint does not resolve every mint — WIF (`EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zc`) returns `coin not found` there even though the token exists on CoinGecko (id `dogwifcoin`). The sparkline fallback therefore treats a miss as "unavailable", never as invented points.
- **Verified response shapes (2026-12-08, fixed same day):**
  - Token info: `mint_authority` / `freeze_authority` are `"yes"` / `"no"` strings (or an authority address, or `null`); `is_honeypot` is a boolean or the string `"unknown"`. A raw `"no"` is truthy in JS, so the code normalizes these to `true` / `false` / `null` before any red-flag test — an earlier version flagged BONK (authorities renounced) as high-risk on both.
  - Pool OHLCV: `ohlcv_list` is returned **newest-first**; the code sorts candles oldest→newest before deriving the first candle, sparkline, 7d change, drawdown and quiet gaps. Before the fix the 7d change was computed over the oldest week in the window, not the latest.
  - Token endpoint publishes **no** `price_change_percentage` (verified against the raw response). Intraday m5/h1/h6/h24 changes are read from the top pool's attributes and labelled as such in the UI.
  - `top_holders` returns one object (`data.attributes.holders`), not an array. It is Analyst+ and in Beta, so it may be absent for some tokens even with a Pro key — the §3 buckets still show and the UI says so honestly.
- **Red flags are derived only** (mint/freeze authority, honeypot verdict, trust score, top-10 %, holder count, liquidity, pool age, volume gaps, drawdown). No buy/sell advice, no profit promises.

## How Solana is used

- All token, pool, and holder data is Solana onchain data via CoinGecko's Solana network ID (`solana`).
- No wallet connect in v1 — there is no wallet connection, signing, or transaction in this version, and no saved watchlist. Onchain-data use alone satisfies the Solana requirement.

## What was built from 1 Dec onwards

- The brief generator, the pool-history check, and the red-flag engine are new, built Dec 8, 2026 for this hackathon (build window Dec 1–15, 2026). See `BUILD_LOG.md` for the dated log.
- The token-launch-radar repo is separate prior work and is NOT part of this entry.

## Screenshots

TODO: add the files below to `docs/screenshots/` (planned Dec 14). No screenshots exist yet — do not treat this section as complete until the files are in the repo.

- `docs/screenshots/01-brief-bonk.png` — full brief for BONK (all five sections visible)
- `docs/screenshots/02-red-flags.png` — red-flag cards close-up
- `docs/screenshots/03-history-check.png` — history check section (pool age, drawdown, quiet gaps)
- `docs/screenshots/04-no-key-state.png` — honest "needs an API key" state with no key configured

## Attribution

Market and onchain data by CoinGecko API.
