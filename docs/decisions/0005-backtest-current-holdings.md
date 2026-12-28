# 0005. Compare current holdings with SPY in a 1-year backtest

- Status: Accepted
- Date: 2026-12-28

## Context

Users want to know whether their portfolio beat the market over the past year. Assetra stores what a user holds now (quantity and average cost), but not when each position was bought or sold. The actual return over a year can't be calculated from that.

Daily adjusted prices are already stored for every held symbol ([ADR 0003](0003-single-feature-writer.md)).

## Decision

Show a backtest: the return of today's holdings, in today's quantities, as if they had been held for the past 250 trading days. The dashboard says this is not the user's actual return.

- **Benchmark: SPY.** It is stored like any other symbol, synced every day and never purged.
- **Prices: adjusted close** for both lines, so splits and dividends are included on both sides.
- **No rebalancing.** Weights come from the value at the start and drift with prices.
- **Incomplete history: left out and named.** A holding without prices for the full year is not part of the line, and the chart lists it.

## Alternatives considered

- **Actual performance (time-weighted return).** The right answer to "did I beat the market?", but it needs the full transaction history. Users would have to enter or import every trade.
- **Unrealized gain against average cost.** Already on the dashboard. It has no time period, so it can't be compared with a market return.
- **The S&P 500 index (`^GSPC`).** It leaves out dividends, which would favor the portfolio.
- **Start the line later when a holding is new.** One recent IPO would shorten the comparison for the whole portfolio.
- **Store a portfolio value every day from now on.** Useful later, but it shows nothing for the first year.

## Consequences

Positive:

- Works for every user immediately, with data that is already stored.
- The calculation is a pure function with unit tests.

Negative:

- **Hindsight bias.** Today's holdings include past winners and leave out positions already sold, so the result tends to look better than what the user really earned.
- The 1-year return on the return card can differ. That card weights holdings by their value now, the backtest by their value at the start.
- The chart is empty until the daily job has stored a year of SPY prices.
