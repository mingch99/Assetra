# 0003. Make the Python job the only writer of market data

- Status: Accepted
- Date: 2026-12-28

## Context

`DailyMarketPrice` and `MarketFeature` had two writers:

- **Python (`mle/`)**, on a weekday schedule: Yahoo prices for the last 5 days, then features.
- **TypeScript (`lib/market/`)**, when a holding was added: about 1 year of closes from Finnhub, then features, using a second copy of the formulas.

Two problems:

- **Duplicated formulas.** Moving average, return and volatility logic existed in both languages and had to be changed together. Only the Python copy had tests.
- **The TypeScript backfill did not work.** It used Finnhub's daily candle endpoint, which the free plan does not include. The code treated a refused request as "no data", so nothing reported the failure. In production, newly added holdings had 0 price rows.

Together with the 5-day window of the daily job, a new holding started with only 5 days of prices and needed about a year of daily runs before its 1-year return appeared.

## Decision

Python is the only writer of prices and features.

- `sync_prices.py` counts stored bars per symbol. Below 251 it fetches `2y` instead of the requested period. 251 is what `return1y` needs (250 bars back), and `1y` from Yahoo can fall one bar short.
- The app no longer fetches or computes anything when a holding is added. `lib/market/features.ts` is deleted.
- The app keeps one write: deleting market rows when nobody holds a symbol any more.

The rule looks at stored data, not at an "is new" flag. A failed backfill is retried on the next run, and a symbol that was purged and added again is handled the same way.

## Alternatives considered

- **TypeScript writes prices, Python computes features** (the original plan). Rejected: needs a paid Finnhub plan or another source, and prices would still have two writers with different columns.
- **Trigger the workflow when a holding is added.** Features would be ready in minutes. Not now: it needs a GitHub token in Vercel and protection against repeated triggers. It can be added later without changing this decision.
- **Keep both and test that they match.** Rejected: the test would protect a duplicate nobody needs.

## Consequences

Positive:

- One implementation of each formula, covered by `pytest`.
- New holdings get full history without a manual step.
- Adding a holding no longer depends on background work in a serverless function, which may stop once the response is sent.

Negative:

- A new holding has no return or volatility until the next daily run. The dashboard card shows how much of the portfolio is covered.
- A symbol listed for less than a year stays under 251 bars, so its full history is fetched every day. That is still one request per symbol.
- If the daily job stops, nothing else fills the gap, so its failures need to be visible.
