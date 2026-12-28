# Market data ETL (mle/)

Batch pipeline that stores **daily market data** for every symbol held in Assetra and derives features from it. The stored history is the data source for the portfolio risk card and, next, the AI advisor.

## Data flow

```text
Asset table (distinct Stock / ETF symbols) + SPY as the benchmark
        │
        ▼
sync_prices.py  ── Yahoo Finance (yfinance) ──▶  DailyMarketPrice   (OHLCV per symbol per day)
        │
        ▼
compute_market_features.py  ─────────────────▶  MarketFeature      (MA20, returns, volatility)
        │
        ▼
sync_profiles.py  ── Yahoo Finance (yfinance) ──▶  SymbolProfile      (sector per stock)
        │
        ▼
GET /api/portfolio/risk      →  dashboard return / volatility card
GET /api/portfolio/backtest  →  dashboard 1-year backtest (DailyMarketPrice only)
(next) AI advisor context
```

| Source | Used for |
|--------|----------|
| **Yahoo Finance** (this pipeline) | Full daily OHLCV history |
| **Finnhub** (app) | Live quotes and symbol search only; never writes market data ([ADR 0003](../docs/decisions/0003-single-feature-writer.md)) |

All three tables are shared across users. Prices and features are keyed by `(symbol, date)`, profiles by `symbol`. Re-runs upsert, so running every day is safe.

## Layout

```text
mle/
├── requirements.txt          # runtime: yfinance, pandas, psycopg
├── requirements-dev.txt      # + pytest
├── pytest.ini
├── scripts/
│   ├── price_db.py           # .env loading, Yahoo fetch, upsert, load portfolio symbols
│   ├── sync_prices.py        # CLI: symbols → Yahoo → DailyMarketPrice
│   ├── compute_market_features.py  # CLI: DailyMarketPrice → MarketFeature
│   └── sync_profiles.py      # CLI: held stocks → Yahoo sector → SymbolProfile
└── tests/                    # unit tests, no network or DB
```

## Setup

```bash
cd mle
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

`DATABASE_URL` is read from the environment, or from `frontend/.env`.

## Sync prices

```bash
# All symbols in Asset (what the cron runs); new symbols get full history automatically
python scripts/sync_prices.py --period 5d

# Explicit list
python scripts/sync_prices.py --symbols TSLA,AAPL,NVDA --period 1y
```

`--period` accepts any yfinance period (`5d`, `1mo`, `1y`, …). Symbols with fewer than 251 stored bars fetch `2y` instead, because `return1y` looks back 250 bars. This covers new holdings, and a failed backfill is retried on the next run.

`2y` is also fetched when stored `adjClose` values no longer match Yahoo. After a split or dividend Yahoo rewrites `adjClose` for all earlier days, so updating only the last 5 days would mix two price scales and produce false returns. The same check fills the gap if the job was down for more than a few days. Rows older than 2 years are not rewritten.

US share classes are stored with a dot (`BRK.B`, as Finnhub writes them) and requested from Yahoo with a dash (`BRK-B`).

Bad data from Yahoo: a day without a positive, finite close is dropped; other invalid fields are stored as `NULL`; for a repeated date the last row wins. Large price moves are kept, because they can be real.

## Compute market features

```bash
python scripts/compute_market_features.py
python scripts/compute_market_features.py --symbols TSLA,AAPL
```

Price `P` = `adjClose` when present, else `close`. Windows are in **trading days** (rows), not calendar days.

| Column | Definition |
|--------|------------|
| `ma20` | 20-day simple moving average of `P` |
| `return7d` | `P_t / P_{t-7} − 1` |
| `return30d` | `P_t / P_{t-30} − 1` |
| `return1y` | `P_t / P_{t-250} − 1` |
| `returnYtd` | `P_t / P_(first bar of the year) − 1` |
| `volatility7d` / `30d` / `1y` | Sample std of daily returns over 7 / 30 / 250 days × √252 |
| `volatilityYtd` | Same, over all daily returns since the first bar of the year |

Values stay `NULL` until the window is full. This script is the only place the formulas exist; the app reads `MarketFeature`.

## Sync sectors

```bash
python scripts/sync_profiles.py
```

Stores Yahoo's sector for every held stock. Only stocks with no stored sector, or one older than 90 days, are requested. ETFs are skipped. A stock Yahoo has no sector for gets no row and is retried on the next run. Why Yahoo: [ADR 0006](../docs/decisions/0006-sectors-from-yahoo.md).

## Tests & CI

```bash
pip install -r requirements-dev.txt
pytest
```

Tests cover backfill selection, Yahoo row parsing (mocked), feature math and sync target resolution. They never call Yahoo.

`tests/test_etl_postgres.py` and `tests/test_sync_profiles.py` run the scripts against a real Postgres: rerun, partial failure, split and outage. They are skipped unless `TEST_DATABASE_URL` is set, and they create and drop their own database, so any local server works:

```bash
docker run --rm -d -p 5433:5432 -e POSTGRES_PASSWORD=postgres postgres:17
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5433/postgres pytest
```

CI: [`.github/workflows/mle-ci.yml`](../.github/workflows/mle-ci.yml) runs `pytest` with a Postgres service on every PR and on pushes to `main`.

## Schedule

[`.github/workflows/sync-daily-prices.yml`](../.github/workflows/sync-daily-prices.yml) runs **weekdays 22:00 UTC** (after US close): `sync_prices.py --period 5d`, then `compute_market_features.py`, then `sync_profiles.py`. It can also be triggered manually from the Actions tab. Choose `2y` there to rewrite the stored history of every symbol.

Requires repository secret `DATABASE_URL` (Neon pooled URL, same as the app). Without it the job fails.

## Inspect data

```sql
SELECT symbol, COUNT(*), MIN(date), MAX(date)
FROM "DailyMarketPrice"
GROUP BY symbol
ORDER BY symbol;

SELECT symbol, date, ma20, "return30d", "volatility30d"
FROM "MarketFeature"
ORDER BY symbol, date DESC
LIMIT 50;
```

## Status

- [x] Yahoo fetch + upsert into `DailyMarketPrice`
- [x] Auto-discover symbols from `Asset` + weekday cron
- [x] `MarketFeature`: MA20, 7d / 30d / YTD / 1Y returns and volatility
- [x] `SymbolProfile`: sector per stock
- [x] Unit tests + CI
- [x] Portfolio risk API + dashboard card (`/api/portfolio/risk`)
- [ ] Feed features to the AI advisor
- [ ] Correlation, drawdown, VaR
