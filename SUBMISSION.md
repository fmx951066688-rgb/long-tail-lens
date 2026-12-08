# Long-Tail Lens — Superteam Earn submission package

**Track:** Analytics, Data & Media (Superteam × CoinGecko Long Tail hackathon)
**Submission deadline:** Dec 15, 2026, 23:59 UTC = **Dec 16, 2026, 07:59 CST**. Aim to submit by Dec 15 noon UTC.
**Status of this file:** PREPARATION ONLY. Nothing here has been submitted. Submission itself is Feng's step, on Superteam Earn, from his profile: https://superteam.fun/earn/t/superior-tan-27

## Title

**Long-Tail Lens — a one-page research brief for Solana long-tail tokens**

## Project description (paste into the submission form)

Paste a Solana token mint address and get a one-page, plain-English research brief: live price and momentum, top DEX pools, holder concentration, pool history, and red flags — built on CoinGecko API and readable by a non-technical user. All token, pool, and holder data is Solana onchain data via CoinGecko's Solana network ID (`solana`); the API key lives server-side only (Cloudflare Pages Function) and is never in the repo or the browser. Without a key the onchain sections degrade to an honest "needs an API key" state — nothing is faked. The brief generator, pool-history check, and red-flag engine were built Dec 8, 2026 for this hackathon; the token-launch-radar repo is separate prior work and is not part of this entry. No buy/sell advice, no profit promises.

## Links

| Field | Value |
|---|---|
| GitHub repo | TODO — repo not yet created. Planned: `https://github.com/fmx951066688-rgb/long-tail-lens` (create the repo, push `~/workspace/long-tail-lens/`, then replace this line) |
| Live demo | `[LIVE DEMO URL — to be added after deploy]` (planned: Cloudflare Pages, Dec 11–13, 2026) |
| Demo video (≤ 3 min) | TODO — not yet recorded. Shotlist: `DEMO_VIDEO_SHOTLIST.md` in this repo. Upload to YouTube/Loom/X (public link) and paste the URL here. |

## Pre-flight checklist

| # | Item | Status | What unblocks it |
|---|---|---|---|
| 1 | Analytics-track listing page re-read; prize split confirmed | **Done (Dec 8 evening)** | Verified directly on https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data/: 1st $3,000 USDC + 1-year Lite plan ($5,988), 2nd $2,000 + Lite, 3rd $1,250 + Lite, 4th/5th 1-year Analyst plan ($1,548, not cash). Identical to the Trading track. |
| 2 | CoinGecko regional eligibility checked | **Done (Dec 8 evening)** | CoinGecko Excluded Countries list checked: China and Hong Kong are NOT excluded. Feng resides in Foshan, China — eligible. |
| 3 | API key claimed by Dec 12, 23:59 UTC; key NOT in the repo (`.env.example` only) | **Pending — Feng's step** | Claim the free Analyst key via the hackathon access form (do it Dec 9, not at the deadline). Repo check: `.env.example` has empty keys only, `.env` is gitignored — verified Dec 8. |
| 4 | App works end-to-end from the README steps; judge can run it | **Pending** | Blocked on (a) API key claimed (item 3) and (b) live deploy. Code itself verified live Dec 8 via a Node harness calling the real handler (BONK/JUP price + sparkline work; onchain sections return honest "needs-api-key" without a key). Still to do after key + deploy: test the README setup steps from scratch on the deployed demo. |
| 5 | CoinGecko attribution on every data display | **Done** | "Data by CoinGecko API" in the page footer and on every section in `index.html`; `attribution` field in every API response. |
| 6 | Demo video ≤ 3 min, shows the real working app, public link | **Pending** | Blocked on live deploy (item 4). Shotlist written (`DEMO_VIDEO_SHOTLIST.md`, ~2:50, BONK demo token); record after deploy, upload, paste link above. |
| 7 | README has: setup, "How CoinGecko API is used", "How Solana is used", 2–4 screenshots, "built from 1 Dec" note | **Partially done** | Setup, CoinGecko-use, Solana-use, and "built from 1 Dec" sections are done (Dec 8). Screenshots pending — capture after deploy (Dec 14), exact filenames listed in the README Screenshots section. |
| 8 | Submitted on Superteam Earn before Dec 15, 23:59 UTC (Dec 16, 07:59 CST) | **Pending — Feng's step** | Blocked on items 4, 6, 7 (live demo + video + screenshots; repo link also TODO). Submit from Feng's Superteam Earn profile once all are green. |

## Submission-day order (Dec 15)

1. Items 1–2 (listing re-read, eligibility) are already done — verified directly Dec 8 evening; no re-check needed.
2. Confirm the live demo renders a full BONK brief with the key set.
3. Confirm the 2–4 screenshots are in `docs/screenshots/` and the README Screenshots section is updated (remove the TODO).
4. Record/upload the demo video; paste the link above and in the README.
5. Create the GitHub repo `long-tail-lens` under `fmx951066688-rgb`, push, update the repo link above.
6. Submit on Superteam Earn with the title, description, and three links above.
