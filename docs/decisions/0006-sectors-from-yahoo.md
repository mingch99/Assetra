# 0006. Take stock sectors from Yahoo in the daily job

- Status: Accepted
- Date: 2026-12-28

## Context

Industry exposure and the health score ([metrics-spec.md](../product/metrics-spec.md)) need to know which industry each stock belongs to. Nothing stored that before.

How fine the groups are matters. If NVDA counts as semiconductors and AAPL as technology, a portfolio with 40% in each shows a largest industry of 40%. With both in technology it shows 80%, which is the risk the score should catch.

## Decision

Store Yahoo's `sector` in a new table, `SymbolProfile`, with one row per symbol.

- **Written only by Python**, in the daily job, following [ADR 0003](0003-single-feature-writer.md). `sync_profiles.py` runs after prices and features, so a failure there can't affect them.
- **One row per symbol, not a column on `Asset`.** A sector belongs to the company, not to the user who holds it.
- **Requested only when missing or older than 90 days.** Companies rarely change sector.
- **No guess when Yahoo has no sector.** The stock has no row and counts as "Unknown". A sector that is already stored is kept.
- **ETFs are not requested.** The metrics treat them as their own group.

## Alternatives considered

- **Finnhub `finnhubIndustry`** (the original plan). It is in the free plan, and the app could fetch it as soon as a holding is added. Rejected: Finnhub uses its own industry list and doesn't document the values, and the app would become a second writer of market data.
- **A list maintained by hand.** Exact, but every new symbol would need an edit.
- **Look inside ETFs.** More accurate exposure, but it needs holdings data for every ETF. Not needed for the first version.

## Consequences

Positive:

- Eleven broad sectors, easy to read on a chart.
- No new API key, and almost no extra requests.

Negative:

- A new stock is "Unknown" until the next daily run. Its price history arrives in the same run, so this doesn't delay the health score further.
- Yahoo is not an official API and can change or block requests. Stored sectors keep working if that happens.
- Broad sectors hide detail: a chip maker and a software company both count as technology.
