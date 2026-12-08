# Architecture

Static front end (`index.html`, no build step, no framework) + one Cloudflare
Pages Function (`functions/api/brief.js`) that calls the CoinGecko API
server-side, so the API key never ships to the browser. Deployable free on
Cloudflare Pages; local dev via `npx wrangler pages dev`. Chosen because it is
the smallest shape that keeps the key secret, needs no server to maintain, and
matches the one-page, five-section scope — a full Node/Express backend would
add hosting cost and complexity for no benefit here.
