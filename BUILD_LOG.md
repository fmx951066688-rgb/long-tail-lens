# Long-Tail Lens — build log

Hackathon: Superteam × CoinGecko Long Tail (Analytics, Data & Media track).
Submission deadline: **Dec 16, 2026, 07:59 CST** (Dec 15, 23:59 UTC).
API-key form closes: **Dec 13, 2026, 07:59 CST** (Dec 12, 23:59 UTC) — claim the key Dec 9, don't leave it to the deadline.

## Milestones

| # | Milestone | Dates | Status |
|---|-----------|-------|--------|
| 1 | Verify listing + eligibility; claim free Analyst API key via access form; first live API call (token price + pools for one known token, e.g. SOL); repo + README skeleton | Dec 8–10 | In progress (skeleton done Dec 8; API key NOT yet claimed — Feng's step via the access form) |
| 2 | Build the five-section brief page (static front end + Pages Function calling CoinGecko; key never in repo) | Dec 11–13 | Done Dec 8 (ahead of schedule): `functions/api/brief.js` implemented, `index.html` renders all five sections, README endpoint map resolved, tested live — see log below |
| 3 | Deploy live demo link | Dec 11–13 | Not started |
| 4 | Polish, 2–4 screenshots/GIFs, test README setup from scratch, record ≤3-min demo video | Dec 14 | Not started |
| 5 | Submit on Superteam Earn (aim by Dec 15 noon UTC; hard deadline Dec 16 07:59 CST) | Dec 15 | Not started |

## Log

- **Dec 8, 2026** — Repo skeleton created at `~/workspace/long-tail-lens/`: README (all required sections), `.env.example` (empty key only), `.gitignore`, `package.json`, `index.html` (five-section shell, empty states only), `functions/api/brief.js` (validation + 501 stub), `ARCHITECTURE.md`. No API key claimed, no data fabricated, nothing deployed or published.
- **Dec 8, 2026 (Milestone 2)** — `functions/api/brief.js` fully implemented: real CoinGecko calls for all five sections (token `?include=top_pools`, pools, token info, pool OHLCV/day, market-chart sparkline fallback), Analyst-only `top_holders` attempted only with a Pro key, input validation (Base58 mint, 400 on bad input), 429 honoured via Retry-After, derived-only red flags, `keyTier: none|demo|pro` in every response. `index.html` renders all five sections from the response (price table + SVG sparkline, pools table, holder buckets, history table, red-flag cards) with "Data by CoinGecko API" attribution on every data display. Fixed `package.json` dev script (wrangler needs the static dir: `wrangler pages dev . --port 8788`). README endpoint table resolved (holder TBC → `/onchain/.../tokens/{address}/info`) + Demo-vs-Analyst fail-soft note added.

### Live API tests (Dec 8, 2026, ~10:44 CST, no key — Demo tier unauthenticated)

Test mints (all real, verified against CoinGecko before use):
- BONK — `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`
- JUP — `JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN`
- WIF (dogwifhat, CoinGecko id `dogwifcoin`) — `EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zc`
- Crodie (low-cap, FDV ~$30k, mint taken from `/coins/crodie` platforms) — `GvcNXdSehfNSNyhDVDj27kc459LzFqWozt9CSJywMy6r`

What worked (via Node harness calling the real `onRequest`, `/tmp/ltl-test.mjs`):
- `/ping` and `/simple/price` work unauthenticated (SOL $59.82, −3.7% 24h at test time).
- Contract `market_chart?days=7` works unauthenticated for BONK (169 points, price $0.00000194, derived 7d change −11.2%) and JUP (169 points, $0.1997) — price + sparkline render from this fallback.
- Invalid/missing mint → HTTP 400 `{"error":"Invalid Solana mint address."}`.

What failed / behaved differently from the docs:
- **All `/onchain/*` endpoints return 401 without a key** (`"Requests without API key are not allowed for this endpoint"`). The draft's assumption that basic unauthenticated calls cover onchain data is wrong — a Demo key (free signup, header `x-cg-demo-api-key`) is required for price/pools/holders/OHLCV. The app handles this as designed: those sections return an honest "needs an API key" state (`unavailableReason: "needs-api-key"`), nothing faked. Full onchain verification (pools, holders, OHLCV, red flags) is **blocked until a Demo key is claimed (Dec 9)**.
- **WIF contract `market_chart` returns `coin not found`** even though the mint is correct and the id-based chart (`/coins/dogwifcoin/market_chart`) works. Same for low-cap Crodie. The sparkline fallback therefore misses some tokens; handled as "unavailable", never invented.
- **`wrangler pages dev` cannot reach CoinGecko in this sandbox**: workerd's fetch ignores proxy env vars and fails TLS against the egress proxy (`WRONG_VERSION_NUMBER`), so the Function returns empty sections under local wrangler dev. The code detects this (all calls status 0) and now returns an explicit "Could not reach the CoinGecko API from this server (network error)" note per section instead of silent empties. This is a sandbox-only limitation — on real Cloudflare Pages the Function's fetch goes direct. Verified the real handler end-to-end with the Node harness instead (Node fetch honours the proxy).
- No CoinGecko credential exists in the Secure Vault (checked `credentials.list`, empty) — the Demo/Analyst key still has to be claimed via the hackathon access form (Feng's step, Dec 9).

## Data-bug fixes — Dec 8, 2026 (evening, after the Pro-key harness run)

Feng's Analyst key arrived and the harness (`/tmp/ltl-test.mjs`, recreated 21:15) ran clean for BONK (HTTP 200, keyTier pro, all five sections, `unavailable: []`) — but exposed 4 data-correctness issues. All four were confirmed against raw responses (public GeckoTerminal API, same JSON:API schema, keyless) and the official CoinGecko docs, then fixed and verified offline with a stubbed-fetch harness (`/tmp/ltl-verify.mjs`, 39/39 assertions pass; no real key used — scenario B uses the dummy string `stub-dummy-not-a-real-key` with fetch fully stubbed).

- **Issue 1 — mint/freeze flags inverted (real bug, fixed).** Raw `/info` for BONK returns `mint_authority: "no"`, `freeze_authority: "no"`, `is_honeypot: "unknown"` (docs example confirms these are `"yes"`/`"no"` strings, an authority address, or null). The old code tested the raw string with `if (tokenInfo.mintAuthority)` — `"no"` is truthy — so BONK (authorities renounced) got two false HIGH flags. Fix: `authorityActive()` / `honeypotVerdict()` normalize to `true | false | null` at parse time; flags now test `=== true`. The `"unknown"` honeypot string now normalizes to `null`, so the info flag ("Honeypot status is unknown") fires. Before: `tokenInfo {mintAuthority:"no", freezeAuthority:"no", isHoneypot:"unknown"}` + 2 false high flags. After: `{mintAuthority:false, freezeAuthority:false, isHoneypot:null}` + no mint/freeze flags + the honeypot-unknown info flag.
- **Issue 2 — topHolders null with a Pro key (shape bug, fixed).** The `top_holders` path was correct and the endpoint is Analyst+ per the docs, but the response is a SINGLE object (`data.attributes.holders` = the list), not an array — the old `Array.isArray(data?.data)` check failed even on a 200, so the list was always null. Fix: read `data.attributes.holders` (array-shape tolerated as fallback), map `{rank, address, percentage, amount, valueUsd}`. Verified against a docs-shaped stub (3 synthetic holders parsed, percentages numeric). **Not yet proven against the live free Analyst key** — the parent must re-run `/tmp/ltl-test.mjs` with the real key and confirm `holders.topHolders` is non-null; if the free key still returns non-200, the code stays fail-soft on the §3 buckets and the UI says so honestly. The public GeckoTerminal API returns 401 for this endpoint (Analyst-only, not public).
- **Issue 3 — OHLCV newest-first (real bug, fixed).** Raw `ohlcv/day` returns 180 candles strictly descending: first row 2026-12-08 (today), last 2026-06-12. The old code assumed ascending, so `firstCandleAt` was today, the sparkline was the OLDEST 7 closes in reverse order, `change7d` was −2.79% (the oldest week in June, not the latest), and `lastClose` was the June close. Fix: `candles.sort((a,b) => a.t - b.t)` right after mapping — correct under either API order. After: `firstCandleAt 2026-06-12T00:00:00.000Z`, sparkline 7 pts oldest→newest ending at today's close $0.0000019253, `change7d −7.93%`, drawdown 62.6% (from the 6-month high to the latest close). The quiet-gap / died-and-revived logic also now runs chronologically (it was inverted before).
- **Issue 4 — intraday changes null (mapping fixed).** The token endpoint publishes NO `price_change_percentage` (verified: token attributes carry price, volume, FDV, market cap only). The values live on the POOL attributes. Fix: pools now keep `priceChangePercentage`; `price.change` is filled from the top pool with `price.changeSource: "top_pool"`, and the UI labels it ("Intraday changes are from the top pool"). Before: `{m5:null,h1:null,h6:null,h24:null}`. After (BONK top pool): `{m5:-0.25, h1:-0.3, h6:-0.48, h24:-0.46}`. Nulls still render as "—" in the UI (`fmtPct`), never blank.
- **Live keyless re-check after the fix:** handler HTTP 200, keyTier none, price + 169-pt sparkline from the `market_chart` fallback, onchain sections honestly "needs-api-key", no flags with no data. Nothing regressed on the no-key path.
- **Cloudflare auth:** `wrangler whoami` → "You are not authenticated. Please run `wrangler login`." Deploy via CLI is NOT possible from this machine; repo creation + Cloudflare Pages deploy still need the parent's browser tasks. Nothing deployed by this fix round.
- **Notes for the parent's key re-run:** (a) confirm `holders.topHolders` non-null with the real key; (b) the `token.top_pools` fallback in §2 likely never fires against the real API (top pools arrive via `relationships` + `included`, not `token.top_pools`) — the dedicated `/pools` call is primary, so this is latent only; (c) `locked_liquidity_percentage` is null even on the live pools endpoint for BONK's top pool — handled as null, not a bug; (d) with no top pool, the history section shows "—" values with no unavailable note — pre-existing minor gap, not fixed here.

## Phase 2 — Dec 8, 2026 (evening, coordinator 3f7bfed3)

- **Feng's Superteam profile verified:** https://superteam.fun/earn/t/superior-tan-27 loads as "Feng mingxu", @superior-tan-27, Based in Hong Kong, skills Frontend Svelte/React. The old /t/null URL saved wrong and was replaced — use ONLY superior-tan-27.
- **Analytics-track prize split verified directly** on https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data/ — identical to the Trading track: 1st $3,000 USDC + 1-year Lite plan ($5,988), 2nd $2,000 + Lite, 3rd $1,250 + Lite, 4th/5th 1-year Analyst plan ($1,548, not cash). Draft caveat resolved.
- **Access form found:** https://tally.so/r/4arjxO (Tally). Fields: email, name, X (optional), Superteam profile link, GitHub (optional), country of residence (required). Key is emailed to fmx951066688@gmail.com. Full fill package in `API_KEY_FORM.md`.
- **Regional eligibility checked:** CoinGecko Excluded Countries list (Dec 8) does NOT include China or Hong Kong. Country answer = China (Feng resides in Foshan, Guangdong).
- **Local git repo initialized** in `~/workspace/long-tail-lens/` (branch main, commit `c22a471`): README, brief.js, index.html, package files, .env.example, .gitignore. No key anywhere in the repo. Push is NOT done — `gh` is not logged in on this machine and no GitHub credential is configured here.
- **Deploy auth:** wrangler 3.114.17 installed (local node_modules); Cloudflare login not confirmed on this machine. GitHub repo creation + Cloudflare Pages deploy need the parent agent's browser tasks.
- **Docs delegated:** README finishing, demo-video shot list, and Superteam submission package delegated to subagent 78fd8495 (deliverables: README.md updates, DEMO_VIDEO_SHOTLIST.md, SUBMISSION.md).
- **Status:** key claim is the critical path and is BLOCKED on the parent agent's browser task (fill the Tally form Dec 9 morning). Gmail is not connected, so Feng must forward the emailed key. Nothing deployed yet; deploy is held until the key exists and `/tmp/ltl-test.mjs` passes with real onchain data.
