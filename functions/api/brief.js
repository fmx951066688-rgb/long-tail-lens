// Cloudflare Pages Function: GET /api/brief?mint=<solana mint address>
//
// Builds a one-page, five-section research brief for a Solana long-tail token
// from the CoinGecko API, server-side so the key never ships to the browser.
//
// Endpoints used (all under /api/v3):
//   §1 Price & momentum — GET /onchain/networks/solana/tokens/{address}?include=top_pools
//   §2 Pools             — GET /onchain/networks/solana/tokens/{address}/pools
//                          (top pools also come from §1's ?include=top_pools; the
//                          dedicated call adds pool_created_at for pool age)
//   §3 Holders           — GET /onchain/networks/solana/tokens/{address}/info
//                          (holders.count + distribution buckets). Exact top-10 list
//                          (GET .../top_holders) and holders_chart are Analyst+ ONLY:
//                          attempted only when a Pro/Analyst key is configured,
//                          skipped gracefully otherwise.
//   §4 History           — GET /onchain/networks/solana/pools/{pool}/ohlcv/day
//                          (pool OHLCV, Demo OK, past ~6 months). Token-level OHLCV
//                          (GET .../tokens/{address}/ohlcv/day) is Analyst+ ONLY:
//                          fail-soft. 7d sparkline: OHLCV closes first, falling back
//                          to GET /coins/solana/contract/{mint}/market_chart?days=7
//                          (works unauthenticated for many mints, but NOT all — e.g.
//                          WIF returns "coin not found" there; handled as missing,
//                          never faked).
//   §5 Red flags         — derived only, from §1–§4 inputs. No buy/sell advice,
//                          no profit promises.
//
// Key tiers (env vars, set in the Cloudflare Pages dashboard, never in repo):
//   COINGECKO_API_KEY      — Demo key, header x-cg-demo-api-key,
//                            base https://api.coingecko.com/api/v3
//   COINGECKO_PRO_API_KEY  — Analyst/Pro key, header x-cg-pro-api-key,
//                            base https://pro-api.coingecko.com/api/v3
// With neither key set, unauthenticated calls are still attempted: /ping,
// /simple/price and /coins/.../market_chart work without a key, while every
// /onchain/* endpoint answers 401 — those sections degrade to an honest
// "needs an API key" state instead of fake data.
//
// Rate limits: one brief is ~5–6 CoinGecko calls. A 429 from CoinGecko is
// honoured (Retry-After) and surfaced to the client as HTTP 429 with
// retry_after_seconds — never retried blindly in a loop.
//
// Response shape:
// {
//   "mint": string, "generatedAt": ISO string, "keyTier": "none"|"demo"|"pro",
//   "price": { "usd", "change": { "m5","h1","h6","h24" }, "change7d",
//              "volume24hUsd", "marketCapUsd", "fdvUsd", "name", "symbol", "source" },
//   "sparkline": [ number, ... ] | null, "sparklineSource": "ohlcv"|"market_chart"|null,
//   "pools": [ { "address","dex","pair","reserveUsd","volume24hUsd","createdAt","priceUsd" } ],
//   "holders": { "count", "top10SharePct", "distribution": { "top10","top11_20","top21_40","rest" },
//                "topHolders": [ { "address","percentage" } ] | null,
//                "unavailableReason": null | "needs-api-key" | "not-found" | "rate-limited" | "error" },
//   "tokenInfo": { "mintAuthority", "freezeAuthority", "isHoneypot", "gtScore",
//                  "developerHoldingPct", "lockedLiquidityPct" },
//     mintAuthority / freezeAuthority are normalized to true (active) |
//     false (renounced) | null (unknown) — the API returns "yes"/"no"
//     strings, an authority address, or null, and a raw "no" is truthy in JS.
//     isHoneypot is normalized the same way: true | false | null (unknown).
//     price.change comes from the TOP POOL (the token endpoint publishes no
//     price_change_percentage — verified 2026-12-08); price.changeSource is
//     "top_pool" when that is the case, else null.
//   "history": { "poolCreatedAt", "poolAgeDays", "candles", "firstCandleAt",
//                "drawdownFromHighPct", "quietGapDays", "diedAndReturned",
//                "diedAndReturnedEvidence", "lastTradedDaysAgo" },
//   "redFlags": [ { "level": "high"|"medium"|"info", "text": string } ],
//   "unavailable": [ { "section": string, "reason": string } ],
//   "attribution": "Data by CoinGecko API"
// }

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const DEMO_BASE = 'https://api.coingecko.com/api/v3';
const PRO_BASE = 'https://pro-api.coingecko.com/api/v3';
const OHLCV_LIMIT = 180; // ~6 months of daily candles
const SPARKLINE_DAYS = 7;

function isValidMint(mint) {
  return typeof mint === 'string' && BASE58_RE.test(mint);
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// CoinGecko returns mint/freeze authority as "yes"/"no" strings, an authority
// address, a boolean, or null. A raw "no" string is truthy in JS, so the raw
// value must never be tested directly — normalize first.
// Returns true (authority active) | false (renounced) | null (unknown/n/a).
function authorityActive(v) {
  if (v === true) return true;
  if (v === false) return false;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (s === 'yes' || s === 'true') return true;
    if (s === 'no' || s === 'false' || s === 'none') return false;
    if (s === '' || s === 'null' || s === 'unknown') return null;
    return true; // any other non-empty string is an authority address
  }
  return null;
}

// is_honeypot is a boolean or the string "unknown" (schema: boolean|string).
// Returns true | false | null (unknown).
function honeypotVerdict(v) {
  if (v === true) return true;
  if (v === false) return false;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (s === 'true' || s === 'yes') return true;
    if (s === 'false' || s === 'no') return false;
  }
  return null;
}

function daysBetween(fromIso, toDate) {
  const t = Date.parse(fromIso);
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((toDate.getTime() - t) / 86_400_000));
}

/**
 * One CoinGecko call. Returns { ok, status, retryAfter, data }.
 * Non-2xx is data, not an exception: callers decide how to degrade.
 */
async function cgFetch(base, keyHeader, path, searchParams) {
  const url = base + path + (searchParams ? '?' + searchParams.toString() : '');
  const headers = { Accept: 'application/json' };
  if (keyHeader) headers[keyHeader.name] = keyHeader.value;
  let res;
  try {
    res = await fetch(url, { headers });
  } catch (err) {
    return { ok: false, status: 0, retryAfter: null, data: null, networkError: String(err) };
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  const retryAfter = res.headers.get('Retry-After');
  return {
    ok: res.ok,
    status: res.status,
    retryAfter: retryAfter ? Number(retryAfter) : null,
    data,
  };
}

function attr(obj) {
  return (obj && typeof obj === 'object' && obj.attributes) || {};
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const mint = url.searchParams.get('mint');

  if (!isValidMint(mint)) {
    return Response.json({ error: 'Invalid Solana mint address.' }, { status: 400 });
  }

  // Key tier: Pro wins when present; Demo otherwise; none → unauthenticated.
  const proKey = (env.COINGECKO_PRO_API_KEY || '').trim();
  const demoKey = (env.COINGECKO_API_KEY || '').trim();
  const base = proKey ? PRO_BASE : DEMO_BASE;
  const keyHeader = proKey
    ? { name: 'x-cg-pro-api-key', value: proKey }
    : demoKey
      ? { name: 'x-cg-demo-api-key', value: demoKey }
      : null;
  const keyTier = proKey ? 'pro' : demoKey ? 'demo' : 'none';
  const now = new Date();

  const unavailable = [];
  const redFlags = [];
  const flag = (level, text) => redFlags.push({ level, text });

  // --- §1 + §2 + §3 core calls (independent → parallel) -------------------
  const [tokenRes, poolsRes, infoRes] = await Promise.all([
    cgFetch(base, keyHeader, `/onchain/networks/solana/tokens/${mint}`,
      new URLSearchParams({ include: 'top_pools' })),
    cgFetch(base, keyHeader, `/onchain/networks/solana/tokens/${mint}/pools`,
      new URLSearchParams({ sort: 'h24_volume_usd_liquidity_desc' })),
    cgFetch(base, keyHeader, `/onchain/networks/solana/tokens/${mint}/info`),
  ]);

  // A 429 anywhere is a hard stop: honour Retry-After, tell the client when
  // to retry instead of hammering the API.
  for (const r of [tokenRes, poolsRes, infoRes]) {
    if (r.status === 429) {
      return Response.json(
        {
          error: 'CoinGecko rate limit reached. Please wait and try again.',
          retry_after_seconds: Number.isFinite(r.retryAfter) ? r.retryAfter : 60,
        },
        { status: 429, headers: { 'Retry-After': String(Number.isFinite(r.retryAfter) ? r.retryAfter : 60) } },
      );
    }
  }

  const token = tokenRes.ok ? attr(tokenRes.data?.data) : null;
  const tokenMissing = tokenRes.status === 404;
  const onchainNeedsKey = !tokenRes.ok && tokenRes.status === 401;
  // Local-dev note: workerd's fetch does not honour proxy env vars, so in a
  // proxied sandbox the calls can fail at the network layer (status 0).
  // That is an environment limit, not a CoinGecko error — surface it honestly.
  const networkDown = tokenRes.status === 0 && poolsRes.status === 0 && infoRes.status === 0;
  if (networkDown) {
    const reason = 'Could not reach the CoinGecko API from this server (network error). Check connectivity and try again.';
    unavailable.push({ section: 'price', reason });
    unavailable.push({ section: 'pools', reason });
    unavailable.push({ section: 'holders', reason });
    unavailable.push({ section: 'history', reason });
  }

  // --- §1 Price & momentum -------------------------------------------------
  const price = {
    usd: null,
    change: { m5: null, h1: null, h6: null, h24: null },
    changeSource: null, // "top_pool" when intraday changes come from the top pool
    change7d: null, // derived from the sparkline window when onchain % changes are unavailable
    volume24hUsd: null,
    marketCapUsd: null,
    fdvUsd: null,
    name: null,
    symbol: null,
    source: null,
  };
  if (token) {
    price.usd = num(token.price_usd);
    price.name = token.name ?? null;
    price.symbol = token.symbol ?? null;
    price.volume24hUsd = num(token.volume_usd?.h24);
    price.marketCapUsd = num(token.market_cap_usd);
    price.fdvUsd = num(token.fdv_usd);
    const chg = token.price_change_percentage || {};
    // The token endpoint publishes NO price_change_percentage (verified
    // 2026-12-08 against the raw response: token attributes carry price,
    // volume, FDV and market cap only). Keep this read as a defensive
    // fallback; the real values come from the top pool below.
    price.change = { m5: num(chg.m5), h1: num(chg.h1), h6: num(chg.h6), h24: num(chg.h24) };
    price.source = 'onchain';
  }

  // --- §2 Pools --------------------------------------------------------------
  let pools = [];
  if (poolsRes.ok && Array.isArray(poolsRes.data?.data)) {
    pools = poolsRes.data.data.slice(0, 5).map((p) => {
      const a = attr(p);
      return {
        address: a.address ?? null,
        dex: a.dex_id ?? null,
        pair: a.name ?? null,
        reserveUsd: num(a.reserve_in_usd),
        volume24hUsd: num(a.volume_usd?.h24),
        createdAt: a.pool_created_at ?? null,
        priceUsd: num(a.base_token_price_usd),
        lockedLiquidityPct: num(a.locked_liquidity_percentage),
        priceChangePercentage: a.price_change_percentage ?? null,
      };
    });
  } else if (token && Array.isArray(token.top_pools)) {
    // Fallback: §1's ?include=top_pools already carries the top pools.
    pools = token.top_pools.slice(0, 5).map((p) => {
      const a = attr(p);
      return {
        address: a.address ?? null,
        dex: a.dex_id ?? null,
        pair: a.name ?? null,
        reserveUsd: num(a.reserve_in_usd),
        volume24hUsd: num(a.volume_usd?.h24),
        createdAt: a.pool_created_at ?? null,
        priceUsd: num(a.base_token_price_usd),
        lockedLiquidityPct: num(a.locked_liquidity_percentage),
        priceChangePercentage: a.price_change_percentage ?? null,
      };
    });
  }
  if (!tokenRes.ok && !poolsRes.ok && onchainNeedsKey) {
    unavailable.push({
      section: 'price',
      reason: 'CoinGecko onchain endpoints need an API key — set COINGECKO_API_KEY (Demo) or COINGECKO_PRO_API_KEY (Analyst).',
    });
    unavailable.push({
      section: 'pools',
      reason: 'CoinGecko onchain endpoints need an API key — set COINGECKO_API_KEY (Demo) or COINGECKO_PRO_API_KEY (Analyst).',
    });
  } else if (tokenMissing) {
    unavailable.push({ section: 'price', reason: 'Token not found on CoinGecko onchain data.' });
    unavailable.push({ section: 'pools', reason: 'Token not found on CoinGecko onchain data.' });
  }

  // --- §3 Holders + token info ----------------------------------------------
  const holders = {
    count: null,
    top10SharePct: null,
    distribution: null,
    topHolders: null,
    unavailableReason: null,
  };
  const tokenInfo = {
    mintAuthority: null,
    freezeAuthority: null,
    isHoneypot: null,
    gtScore: null,
    developerHoldingPct: null,
    lockedLiquidityPct: null,
  };
  if (infoRes.ok) {
    const info = attr(infoRes.data?.data);
    const h = info.holders || {};
    holders.count = num(h.count);
    const dist = h.distribution_percentage || {};
    if (dist.top_10 != null || dist['11_20'] != null || dist['21_40'] != null || dist.rest != null) {
      holders.distribution = {
        top10: num(dist.top_10),
        top11_20: num(dist['11_20']),
        top21_40: num(dist['21_40']),
        rest: num(dist.rest),
      };
      holders.top10SharePct = num(dist.top_10);
    }
    tokenInfo.mintAuthority = authorityActive(info.mint_authority);
    tokenInfo.freezeAuthority = authorityActive(info.freeze_authority);
    tokenInfo.isHoneypot = honeypotVerdict(info.is_honeypot);
    tokenInfo.gtScore = num(info.gt_score);
    tokenInfo.developerHoldingPct = num(info.developer_holding_percentage);
  } else if (infoRes.status === 401) {
    holders.unavailableReason = 'needs-api-key';
    unavailable.push({
      section: 'holders',
      reason: 'CoinGecko onchain endpoints need an API key — set COINGECKO_API_KEY (Demo) or COINGECKO_PRO_API_KEY (Analyst).',
    });
  } else if (infoRes.status === 404) {
    holders.unavailableReason = 'not-found';
  } else if (infoRes.status === 0) {
    holders.unavailableReason = 'error';
  } else if (infoRes.status) {
    holders.unavailableReason = 'error';
  }
  // Locked-liquidity % lives on the pool, not the token info.
  const topPool = pools[0] || null;
  if (topPool) tokenInfo.lockedLiquidityPct = topPool.lockedLiquidityPct;

  // Intraday changes live on the pool attributes (see §1 note). Fill any
  // still-null change fields from the top pool and record the source.
  if (topPool?.priceChangePercentage) {
    const pc = topPool.priceChangePercentage;
    let fromPool = false;
    for (const k of ['m5', 'h1', 'h6', 'h24']) {
      if (price.change[k] == null && pc[k] != null) {
        price.change[k] = num(pc[k]);
        fromPool = true;
      }
    }
    if (fromPool) price.changeSource = 'top_pool';
  }

  // Analyst+ ONLY: exact top-10 holder list + holders chart. Attempted only
  // with a Pro key; on Demo/no key the section stays on the Token Info
  // buckets above — nothing is faked.
  // Response shape (docs: Top Token Holders by Token Address): a SINGLE
  // object, not an array — data.attributes.holders is the list, each row
  // {rank, address, label, amount, percentage, value, ...}. An earlier
  // version of this code required data to be an array, so it always got
  // null even on a 200 response. The endpoint is Analyst+ and in Beta, so
  // it may still return nothing for some tokens — that stays fail-soft.
  if (proKey) {
    const topHoldersRes = await cgFetch(base, keyHeader,
      `/onchain/networks/solana/tokens/${mint}/top_holders`);
    if (topHoldersRes.ok) {
      const d = topHoldersRes.data?.data;
      let list = null;
      if (Array.isArray(d)) list = d; // tolerate an array shape if the API ever returns one
      else if (Array.isArray(d?.attributes?.holders)) list = d.attributes.holders;
      if (list) {
        holders.topHolders = list.slice(0, 10).map((h) => {
          const a = h?.attributes ?? h; // array-shape rows nest under attributes
          return {
            rank: num(a.rank),
            address: a.address ?? null,
            percentage: num(a.percentage),
            amount: num(a.amount),
            valueUsd: num(a.value),
          };
        });
      }
    }
    // holders_chart intentionally not fetched: it returns a time series the
    // brief does not display; the count + buckets above cover §3.
  }

  // --- §4 History: pool OHLCV (Demo OK) --------------------------------------
  const history = {
    poolCreatedAt: topPool?.createdAt ?? null,
    poolAgeDays: topPool?.createdAt ? daysBetween(topPool.createdAt, now) : null,
    candles: 0,
    firstCandleAt: null,
    drawdownFromHighPct: null,
    quietGapDays: null,
    diedAndReturned: null,
    diedAndReturnedEvidence: null,
    lastTradedDaysAgo: null,
  };
  let sparkline = null;
  let sparklineSource = null;

  let ohlcv = null;
  if (topPool?.address) {
    const ohlcvRes = await cgFetch(
      base, keyHeader,
      `/onchain/networks/solana/pools/${topPool.address}/ohlcv/day`,
      new URLSearchParams({
        aggregate: '1',
        limit: String(OHLCV_LIMIT),
        currency: 'usd',
        include_empty_intervals: 'true',
      }),
    );
    if (ohlcvRes.status === 429) {
      return Response.json(
        {
          error: 'CoinGecko rate limit reached. Please wait and try again.',
          retry_after_seconds: Number.isFinite(ohlcvRes.retryAfter) ? ohlcvRes.retryAfter : 60,
        },
        { status: 429, headers: { 'Retry-After': String(Number.isFinite(ohlcvRes.retryAfter) ? ohlcvRes.retryAfter : 60) } },
      );
    }
    if (ohlcvRes.ok) {
      ohlcv = attr(ohlcvRes.data?.data).ohlcv_list || null;
    } else if (ohlcvRes.status === 401) {
      unavailable.push({
        section: 'history',
        reason: 'Price history needs a CoinGecko API key — set COINGECKO_API_KEY (Demo) or COINGECKO_PRO_API_KEY (Analyst).',
      });
    }
  }

  if (Array.isArray(ohlcv) && ohlcv.length > 0) {
    // ohlcv_list rows: [timestamp, open, high, low, close, volume_usd]
    const candles = ohlcv.map((c) => ({
      t: Number(c[0]) * 1000,
      open: num(c[1]),
      high: num(c[2]),
      low: num(c[3]),
      close: num(c[4]),
      volume: num(c[5]),
    })).filter((c) => Number.isFinite(c.t));
    // CoinGecko returns ohlcv_list NEWEST-FIRST (verified 2026-12-08: 180
    // candles, first row = today). Sort oldest→newest so firstCandleAt,
    // the sparkline, lastClose and the quiet-gap runs are chronological.
    // Sorting is correct under either API order.
    candles.sort((a, b) => a.t - b.t);
    history.candles = candles.length;
    if (candles.length > 0) {
      history.firstCandleAt = new Date(candles[0].t).toISOString();
      const closes = candles.map((c) => c.close).filter((v) => v != null);
      const highs = candles.map((c) => c.high).filter((v) => v != null);
      if (closes.length > 0 && highs.length > 0) {
        const lastClose = closes[closes.length - 1];
        const maxHigh = Math.max(...highs);
        if (maxHigh > 0 && lastClose != null) {
          history.drawdownFromHighPct = ((maxHigh - lastClose) / maxHigh) * 100;
        }
      }
      // Sparkline from the last 7 daily closes.
      const recent = closes.slice(-SPARKLINE_DAYS);
      if (recent.length >= 2) {
        sparkline = recent;
        sparklineSource = 'ohlcv';
      }
      // "Died and revived" — derived, never a native flag: look for a run of
      // >= 14 consecutive zero-volume days that is followed by trading again
      // (a trailing dead run is "may be dead", handled by red flags below).
      let longestQuiet = 0;
      let run = 0;
      let quietRunEndIdx = -1;
      for (let i = 0; i < candles.length; i++) {
        if (!candles[i].volume || candles[i].volume === 0) {
          run++;
          if (run > longestQuiet) {
            longestQuiet = run;
            quietRunEndIdx = i;
          }
        } else {
          run = 0;
        }
      }
      const trailingDead = run; // zero-volume run still open at the last candle
      const revivedAfterQuiet = quietRunEndIdx >= 0
        && quietRunEndIdx < candles.length - 1
        && longestQuiet >= 14;
      history.quietGapDays = longestQuiet > 0 ? longestQuiet : null;
      if (revivedAfterQuiet) {
        history.diedAndReturned = true;
        history.diedAndReturnedEvidence =
          `Trading went quiet for ${longestQuiet} straight days, then volume returned.`;
      } else if (longestQuiet >= 14 || trailingDead >= 30) {
        history.diedAndReturned = false;
      }
      if (trailingDead >= 1) {
        const lastTradedIdx = candles.length - 1 - trailingDead;
        if (lastTradedIdx >= 0) {
          history.lastTradedDaysAgo = Math.floor((now.getTime() - candles[lastTradedIdx].t) / 86_400_000);
        }
      }
    }
  }

  // Sparkline fallback: /coins/solana/contract/{mint}/market_chart?days=7.
  // Works unauthenticated for many mints, but CoinGecko does not resolve
  // every mint here (WIF returns "coin not found") — a miss just means no
  // sparkline, never invented points.
  if (!sparkline) {
    const chartRes = await cgFetch(base, keyHeader,
      `/coins/solana/contract/${mint}/market_chart`,
      new URLSearchParams({ vs_currency: 'usd', days: String(SPARKLINE_DAYS) }));
    if (chartRes.ok && Array.isArray(chartRes.data?.prices) && chartRes.data.prices.length >= 2) {
      sparkline = chartRes.data.prices.map((p) => num(p[1])).filter((v) => v != null);
      sparklineSource = 'market_chart';
      // The chart also gives a price when the onchain call failed.
      if (price.usd == null && sparkline.length > 0) {
        price.usd = sparkline[sparkline.length - 1];
        price.source = 'market_chart';
      }
    }
  }

  // 7d change derived from the sparkline window (first vs last point) when
  // the onchain % changes are unavailable. Labelled by sparklineSource, so
  // the reader knows it comes from the chart, not the token endpoint.
  if (sparkline && sparkline.length >= 2 && sparkline[0] > 0) {
    price.change7d = ((sparkline[sparkline.length - 1] - sparkline[0]) / sparkline[0]) * 100;
  }

  // --- §5 Red flags (derived only) -------------------------------------------
  // tokenInfo values are normalized booleans/null (see authorityActive /
  // honeypotVerdict): only === true means the risk is present. A raw "no"
  // string used to be truthy here and fired false high-severity flags.
  if (tokenInfo.mintAuthority === true) {
    flag('high', 'Mint authority is still active — new tokens can be created at any time.');
  }
  if (tokenInfo.freezeAuthority === true) {
    flag('high', 'Freeze authority is still active — token balances can be frozen by the authority holder.');
  }
  if (tokenInfo.isHoneypot === true) {
    flag('high', 'CoinGecko flags this token as a honeypot — selling may be blocked.');
  } else if (tokenInfo.isHoneypot === null && infoRes.ok) {
    flag('info', 'Honeypot status is unknown — CoinGecko has no verdict for this token, so this check cannot clear it.');
  }
  if (tokenInfo.gtScore != null && tokenInfo.gtScore < 30) {
    flag('medium', `Low CoinGecko trust score (${tokenInfo.gtScore}/100).`);
  }
  if (tokenInfo.developerHoldingPct != null && tokenInfo.developerHoldingPct > 20) {
    flag('medium', `Developers hold ${tokenInfo.developerHoldingPct.toFixed(1)}% of supply — a large insider share.`);
  }
  if (holders.top10SharePct != null) {
    if (holders.top10SharePct > 50) {
      flag('high', `Top 10 holders own ${holders.top10SharePct.toFixed(1)}% of supply — very high concentration.`);
    } else if (holders.top10SharePct > 30) {
      flag('medium', `Top 10 holders own ${holders.top10SharePct.toFixed(1)}% of supply — moderately concentrated.`);
    }
  }
  if (holders.count != null && holders.count < 100) {
    flag('medium', `Only ${holders.count} holders — a very small holder base.`);
  }
  if (topPool) {
    if (topPool.reserveUsd != null && topPool.reserveUsd < 10_000) {
      flag('high', `Top pool liquidity is only $${Math.round(topPool.reserveUsd).toLocaleString('en-US')} — a thin market, expect big price swings.`);
    } else if (topPool.reserveUsd != null && topPool.reserveUsd < 50_000) {
      flag('medium', `Top pool liquidity is $${Math.round(topPool.reserveUsd).toLocaleString('en-US')} — low for its size.`);
    }
    if (tokenInfo.lockedLiquidityPct != null && tokenInfo.lockedLiquidityPct < 50) {
      flag('medium', `Only ${tokenInfo.lockedLiquidityPct.toFixed(0)}% of top-pool liquidity is locked.`);
    }
  }
  if (history.poolAgeDays != null && history.poolAgeDays < 7) {
    flag('medium', `Top pool is only ${history.poolAgeDays} day(s) old — very new, little track record.`);
  }
  if (history.diedAndReturned === true && history.diedAndReturnedEvidence) {
    flag('medium', `Pool went quiet and came back: ${history.diedAndReturnedEvidence}`);
  }
  if (history.lastTradedDaysAgo != null && history.lastTradedDaysAgo >= 30) {
    flag('high', `No trading in the top pool for ${history.lastTradedDaysAgo} days — this pool may be dead.`);
  }
  if (history.drawdownFromHighPct != null && history.drawdownFromHighPct >= 80) {
    flag('medium', `Price is down ${history.drawdownFromHighPct.toFixed(0)}% from its 6-month high.`);
  }
  if (price.change.h24 != null && price.change.h24 <= -20) {
    flag('medium', `Down ${Math.abs(price.change.h24).toFixed(1)}% in the last 24h.`);
  }

  return Response.json({
    mint,
    generatedAt: now.toISOString(),
    keyTier,
    price,
    sparkline,
    sparklineSource,
    pools,
    holders,
    tokenInfo,
    history,
    redFlags,
    unavailable,
    attribution: 'Data by CoinGecko API',
  });
}
