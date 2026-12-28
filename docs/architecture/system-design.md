# System design

How Assetra's MVP is put together.

---

## Components

```text
┌──────────────────────────────────────────────────────────────┐
│ Browser                                                      │
│  /            login / register                               │
│  /dashboard   summary · charts · holdings table · AI chat    │
└───────────────────────────────┬──────────────────────────────┘
                                │ fetch (lib/api/*)
┌───────────────────────────────▼──────────────────────────────┐
│ Next.js route handlers (frontend/app/api/*)                  │
│  auth · assets · groups · portfolio · quotes · symbols       │
│  ai-agent/chat                                               │
│                 │                                            │
│                 ▼                                            │
│ Domain logic (frontend/lib/*)                                │
│  stores · prices · market                                    │
└──────┬─────────────────────┬─────────────────────┬───────────┘
       │ Prisma              │ HTTP                │ HTTP (stream)
       ▼                     ▼                     ▼
┌──────────────┐   ┌───────────────────────┐   ┌──────────┐
│ PostgreSQL   │   │ Finnhub               │   │ OpenAI   │
│ (Neon)       │   │ Resend                │   └──────────┘
└──────▲───────┘   └───────────────────────┘
       │ psycopg
┌──────┴────────────────────────────┐
│ mle/ (Python, GitHub Actions)     │◀── Yahoo Finance
│ sync_prices → compute_features    │
└───────────────────────────────────┘
```

There is no separate backend service: the Next.js route handlers are the API.

---

## Data flows

### 1. Recording a financial position

1. User adds a holding (`POST /api/assets`) or imports a CSV file (`POST /api/assets/import`).
2. `lib/assets-store` writes the `Asset` rows. A user holds a symbol once per group, so the same symbol in two groups is two holdings. For a duplicate, the form gets a 409 and the import skips the row and reports it. Adds and group changes for one user take a row lock on `User`, so parallel requests cannot create duplicates.
3. A new symbol has no history yet. The next daily ETL run backfills it, and the return / volatility card covers it from then on.

`lib/holdings-csv.ts` parses and validates the file. The browser uses it for the preview, and the server runs it again on the same text. The import is one transaction.

| CSV column | Rule |
|------------|------|
| `symbol` | US ticker, optionally with a share class (`BRK.B`); once per group in a file |
| `type` | `Stock` or `ETF` |
| `quantity` | Plain number above 0 |
| `avg_cost` | Plain number, 0 or more, USD |
| `name` *(optional)* | Defaults to the symbol |
| `group` *(optional)* | Matches an existing group by name, or creates one |

### 2. Rendering the dashboard

| Widget | Source |
|--------|--------|
| Summary card | `GET /api/assets` + `GET /api/quotes` (live) |
| Allocation chart | Same data, grouped client-side (`lib/asset-categories`) |
| 1-year backtest | `GET /api/portfolio/backtest` — **current** holdings × stored adjusted closes, against SPY ([ADR 0005](../decisions/0005-backtest-current-holdings.md)) |
| Return / volatility card | `GET /api/portfolio/risk` — value-weighted latest `MarketFeature` per holding |

### 3. Daily market data (ETL)

1. GitHub Actions runs weekdays at 22:00 UTC.
2. `sync_prices.py --period 5d` reads distinct symbols from `Asset` plus the benchmark (SPY), fetches Yahoo OHLCV (`2y` for symbols with fewer than 251 stored bars, or when a split / dividend changed past adjusted prices), upserts `DailyMarketPrice` on `(symbol, date)`.
3. `compute_market_features.py` recomputes `MarketFeature` from all stored bars.
4. `sync_profiles.py` stores the sector of held stocks in `SymbolProfile`, if it is missing or older than 90 days.
5. When a symbol is no longer held by anyone, the app deletes its rows (`maybePurgeSymbolMarketData`).

Market tables are **shared across users**: one row per symbol per day, or per symbol for `SymbolProfile`.

### 4. AI advisor

1. `POST /api/ai-agent/chat` authenticates the user.
2. `lib/integrations/ai-agent/portfolio-context-loader.ts` loads holdings, groups and live quotes, and `ai-agent/` turns them into a JSON summary (allocation, P&L, per-holding metrics).
3. The summary is placed in the system prompt; the reply streams back from OpenAI.

**Gap:** step 2 does not read `DailyMarketPrice` / `MarketFeature` yet. See [roadmap](../product/roadmap.md#next).

---

## Data model

Full schema: [`frontend/prisma/schema.prisma`](../../frontend/prisma/schema.prisma) · overview: [`frontend/prisma/README.md`](../../frontend/prisma/README.md)

```text
User ─┬─< Asset >── AssetGroup
      ├─< AssetGroup
      ├─< Session
      ├─< PasswordResetToken
      └─< UserActivity

DailyMarketPrice   (symbol, date)  shared
MarketFeature      (symbol, date)  shared
SymbolProfile      (symbol)        shared
```

---

## One writer for market data

Only `mle/` (Python) inserts or updates `DailyMarketPrice`, `MarketFeature` and `SymbolProfile`, and the feature formulas exist only in `mle/scripts/compute_market_features.py`. The app reads them; its only write is deleting rows for symbols nobody holds. Why: [ADR 0003](../decisions/0003-single-feature-writer.md).

---

## CI / ops

| Workflow | Trigger | Does |
|----------|---------|------|
| [`frontend-ci.yml`](../../.github/workflows/frontend-ci.yml) | Every PR, push to `main` | ESLint, type check, unit tests |
| [`mle-ci.yml`](../../.github/workflows/mle-ci.yml) | Every PR, push to `main` | `pytest` |
| [`sync-daily-prices.yml`](../../.github/workflows/sync-daily-prices.yml) | Weekdays 22:00 UTC, manual | Price sync + feature compute |

Hosting: Vercel (root directory `frontend`). Setup: [setup.md](../setup.md).
