# lib

Domain logic for the app. Server-side modules are imported by route handlers in `app/api/`; `api/` and `i18n/` are the only parts used by client components.

---

## Map

| Path | Side | Role |
|------|------|------|
| `prisma.ts` | Server | Shared Prisma client |
| `auth-session.ts` | Server | Create / read / clear session cookies (`getCurrentUser`) |
| `password-reset.ts`, `email.ts` | Server | Reset tokens (hashed, 1h TTL) and Resend email |
| `activity.ts` | Server | Writes `UserActivity` events |
| `holdings-csv.ts` | Both | Parses and validates the holdings CSV; no I/O |
| `assets-store.ts` | Server | Holding CRUD + payload validation; purges market data nobody holds |
| `groups-store.ts` | Server | Group CRUD |
| `asset-categories.ts` | Shared | Market value, allocation slices |
| `prices/` | Server | Quotes from external APIs |
| `market/` | Server | Stored market data (read-only except purge): portfolio risk, backtest |
| `integrations/ai-agent/` | Server | Loads portfolio context for the AI agent |
| `api/` | Client | Typed `fetch` wrappers for every API route |
| `i18n/` | Client | `LanguageProvider`, `en` / `zh` message tables |

---

## prices/

| File | Role |
|------|------|
| `index.ts` | `getQuotesForAssets` — splits symbols by market, calls each source, merges; a failing source returns `{}` |
| `finnhub.ts` | US equity quotes |
| `types.ts` | `Quote`, `QuoteMap`, `resolveMarket` |

## market/

| File | Role |
|------|------|
| `symbol-lifecycle.ts` | `maybePurgeSymbolMarketData`: delete market rows once no `Asset` references the symbol, except the benchmark. Writing prices and features belongs to `mle/` ([ADR 0003](../../docs/decisions/0003-single-feature-writer.md)) |
| `portfolio-risk.ts` | `computePortfolioRisk` — value-weighted average of each holding's latest `MarketFeature`; reports `coveredWeight` and `missingSymbols` |
| `backtest.ts` | `computeBacktest` — pure calculation: current holdings against the benchmark over 251 trading days; reports `excludedSymbols` |
| `portfolio-backtest.ts` | Loads stored prices for `computeBacktest` |
