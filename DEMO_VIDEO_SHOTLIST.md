# Long-Tail Lens — demo video shotlist (≤ 3 min)

Target length: **2:50** (hard cap 3:00). Format: screen recording + voiceover, no facecam required.
Demo token for every live shot: **BONK** — mint `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`
(verified working in phase-1 tests, Dec 8, 2026: price + 7d sparkline render from the
`market_chart` fallback even without a key; full onchain sections need the Demo key).

**Recording status key:** `[LIVE]` = needs the deployed demo (not live yet — deploy planned
Dec 11–13) · `[LOCAL]` = can be recorded now, locally, no deploy needed.
**Numbers rule:** never read a price, % change, or holder figure from this document — say
whatever the app shows live at recording time. Figures from the Dec 8 tests are stale.

## 0:00–0:20 — The problem [LOCAL] · 20s

| Shot | On screen | Narration (exact line) | Dur. |
|---|---|---|---|
| 1 | Plain title card: "Long-Tail Lens" + subtitle "One page. The truth about a Solana token." | "Every long-tail Solana token looks the same on a chart." | 6s |
| 2 | Quick montage (3 cuts, ~3s each): a Dexscreener chart, a Solscan holders page, a CoinGecko token page — browser tabs switching | "I wanted one page that tells me the truth before I waste an hour — so I built it." | 14s |

## 0:20–1:30 — Live demo [LIVE] · 70s

Record against the deployed demo with the Demo API key configured, so all five sections
render with real data. Paste the BONK mint; do not pre-fill anything off-camera.

| Shot | On screen | Narration (exact line) | Dur. |
|---|---|---|---|
| 3 | Live demo homepage; cursor pastes the BONK mint into the input and clicks "Generate brief" | "Paste a Solana token address — here, BONK — and hit Generate brief." | 10s |
| 4 | Brief loading, then §1 Price & momentum renders: price, 24h/7d change, sparkline | "Live price, momentum, and a 7-day sparkline — straight from CoinGecko." | 15s |
| 5 | Scroll to §2 Pools: top DEX pools table (liquidity, 24h volume) | "Top pools, with real liquidity and volume — not a screenshot, this is live." | 12s |
| 6 | Scroll to §3 Holders: holder count + concentration buckets | "Holder count and how concentrated the top ten are." | 10s |
| 7 | Scroll to §4 History check, then §5 Red flags; pause on one real flag the tool caught for BONK | "Pool history — age, drawdown, quiet stretches — and the red flags, in plain English. This one is the one I'd actually act on." | 23s |

## 1:30–2:20 — How it works [LOCAL] · 50s

| Shot | On screen | Narration (exact line) | Dur. |
|---|---|---|---|
| 8 | Code editor open on `functions/api/brief.js`, header comment listing the endpoints; highlight the endpoint table | "Under the hood it's one serverless function calling six CoinGecko endpoints — onchain token, pools, token info, pool OHLCV, and a market-chart fallback for the sparkline." | 22s |
| 9 | Same file, scroll to the key-tier block (`COINGECKO_API_KEY` / `COINGECKO_PRO_API_KEY`); then `.env.example` open, keys empty | "The key lives server-side only — it's never in the repo, never in the browser. Without a key the onchain sections say so honestly instead of faking data." | 16s |
| 10 | `index.html` footer + a brief section showing "Data by CoinGecko API" | "All of it is Solana onchain data, via CoinGecko's solana network, attributed on every display." | 12s |

## 2:20–2:50 — Who it's for + links [LOCAL] · 30s

| Shot | On screen | Narration (exact line) | Dur. |
|---|---|---|---|
| 11 | Back to the live brief (or a still of it), slow scroll through all five sections | "It's for anyone who checks a new Solana token before touching it — five minutes of reading, in one page." | 14s |
| 12 | End card: repo URL + live demo URL (fill in at edit time), "Built for the Superteam × CoinGecko Long Tail hackathon — Analytics track" | "Long-Tail Lens — repo and live demo in the description. Built for the Superteam × CoinGecko Long Tail hackathon." | 12s |
| 13 | End card holds 4s, no narration | — | 4s |

Total: 20 + 70 + 50 + 30 = **170s = 2:50** (10s buffer under the 3:00 cap for transitions).

## Recording checklist

- [ ] Deploy live demo + set `COINGECKO_API_KEY` in the Pages dashboard (unblocks all `[LIVE]` shots)
- [ ] Rehearse the BONK brief once off-camera; confirm all five sections render (if a section shows "needs an API key", the key is not set — fix before recording)
- [ ] Record `[LOCAL]` shots first (shots 1–2, 8–13); record `[LIVE]` shots 3–7 after deploy
- [ ] Upload as Unlisted/Public to YouTube (or Loom/X) and paste the public link into `SUBMISSION.md` — the video must be viewable by anyone with the link
- [ ] Final length check: ≤ 3:00, real working app on screen (slides/mock-ups alone are not accepted)
