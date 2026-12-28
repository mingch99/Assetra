# 0004. Track US stocks and ETFs only

- Status: Accepted
- Date: 2026-12-28

## Context

Assetra supported three asset types: Stock, ETF and Crypto. The product is now focused on an agent that explains portfolio health using numbers computed by code, so every holding needs a trustworthy cost basis.

Crypto did not meet that bar:

- **Cost basis is hard to obtain.** Users often cannot find a clear average purchase price at their exchange, so the form did not ask for one and stored `avgCost = 0`.
- **The numbers disagreed.** The dashboard excluded crypto from unrealized P&L. The agent did not, so it treated the full market value of a crypto holding as profit.
- **Symbols collide.** `DailyMarketPrice` and `MarketFeature` are keyed by `(symbol, date)` with no asset type. `LTC` is both Litecoin and a US-listed REIT, so the two would share one price history.
- **Extra code.** A second quote and history provider (CoinGecko), a hand-maintained coin list, and crypto branches in the form, table, charts, agent context and ETL.

Before the change, a query on the production database found no crypto holdings and no market data for symbols nobody holds.

## Decision

Support US stocks and ETFs only. Remove `Crypto` from the `AssetType` enum and delete every crypto code path.

The migration recreates the enum type, because Postgres cannot drop an enum value. It contains no `DELETE`: if a crypto row exists when it runs, the cast fails and the transaction rolls back.

## Alternatives considered

- **Keep crypto and require a cost.** Rejected: it asks for a number many users cannot provide, and a guessed cost gives a wrong P&L that looks right.
- **Keep crypto and leave it out of P&L everywhere.** Rejected: fixes the disagreement, but every new metric would need the same exception.
- **Hide crypto in the UI and keep the enum value.** Rejected: no migration needed, but unused branches and an unused value stay in the code.
- **Delete crypto rows in the migration.** Rejected: it would always succeed, but would silently delete a holding added after the check.

## Consequences

Positive:

- Every holding goes through the same cost and P&L rules, so the dashboard and the agent agree.
- One quote provider and one symbol namespace.

Negative:

- Users who also hold crypto do not see their whole portfolio.
- If a crypto holding is added to production before the migration runs, the deploy fails and the failed migration has to be resolved by hand before the next one.
- Bringing crypto back would need an asset type in the market data key, not only a new enum value.

Taiwan stocks are a separate decision, planned for after May 2027.
