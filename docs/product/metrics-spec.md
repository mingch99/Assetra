# Portfolio metrics

How Assetra calculates each portfolio metric. The dashboard, the AI agent and the tests must all follow this page. If the code and this page disagree, one of them is a bug.

Status: the definitions are agreed, the code is not written yet.

These metrics describe a portfolio. They are not a forecast or advice.

---

## Shared inputs

### Holding value and weight

| Term | Definition |
|------|------------|
| Holding value | quantity × current price. If there is no live quote, the average cost is used instead |
| Total value | Sum of all holding values. There is no cash in the product, so none in the denominator |
| Weight | Holding value ÷ total value |

The same symbol held in several groups counts as **one** holding here. Groups are how the user organizes the list; they don't spread risk.

### Portfolio series

Volatility, maximum drawdown, Beta and Sharpe all come from one series: the line on the 1-year backtest chart ([ADR 0005](../decisions/0005-backtest-current-holdings.md)).

- Today's quantities × each day's adjusted close, over the latest 251 trading days. That gives 250 daily returns.
- Daily return: `r[t] = V[t] ÷ V[t-1] − 1`, where `V` is the portfolio value on that day.
- Holdings without prices for the full period are left out of the series.
- Benchmark: SPY over the same days.

**Why this series.** The drawdown a user reads is the drop they can see on the chart, and it can be checked in a spreadsheet.

**What it gets wrong.** A holding that rose a lot had a smaller weight a year ago than it has now, so its risk can be understated. Using today's weights for the whole year would fix that, but the numbers would no longer match the chart.

### Missing data

| Situation | Result |
|-----------|--------|
| No holdings | Every metric is empty |
| Some holdings have no full year of prices | Calculate from the rest. Show the share of total value covered and name the holdings left out |
| Holdings with a full year of prices cover less than 80% of total value | Volatility, drawdown, Beta and Sharpe are empty |
| No full year of SPY prices | Volatility, drawdown, Beta and Sharpe are empty, because SPY supplies the trading days |
| Some holdings have no industry | Grouped as "Unknown" and shown |

Empty means `null` in code and "not enough data" on screen. It is never `0`, because 0 is a real result.

---

## Metrics

### Concentration

**Question it answers:** is the money in a few single stocks?

| Metric | Formula |
|--------|---------|
| Largest stock | Highest weight among stocks |
| Top 5 stocks | Sum of the five highest weights among stocks |
| HHI | Sum of (weight²) over all stocks, from 0 to 1 |

HHI (Herfindahl-Hirschman Index) goes up when money is in fewer stocks. A portfolio of one stock scores 1; ten equal stocks score 0.1.

- **Only stocks count. ETFs don't.** A broad ETF such as VOO holds about 500 companies, so calling it "100% concentrated" would mislead. ETFs stay in the total value, so a stock's weight is still its share of the whole portfolio.
- **All ETFs:** all three metrics are 0. This is a real result, not missing data.
- **When it misleads:** a single-industry ETF is not flagged, and neither is a stock held both directly and inside an ETF.

### Industry exposure

**Question it answers:** is the money in one industry?

- **Formula:** sum of weights per industry.
- **Source:** Yahoo's sector, one of 11 such as Technology or Healthcare, stored per symbol in `SymbolProfile` ([ADR 0006](../decisions/0006-sectors-from-yahoo.md)).
- **ETFs** are one separate group called "ETF". Assetra doesn't look inside them.
- **When it misleads:** a portfolio of technology ETFs shows as "ETF", not as technology.

### Volatility

**Question it answers:** how much does the portfolio usually move?

- **Formula:** sample standard deviation of the 250 daily returns × √252. Same method as `volatility1y` in `mle/`.
- **When it misleads:** it treats gains and losses the same, and says nothing about the worst case.

This differs from the volatility on the current risk card, which averages the volatility of each holding by weight. An average ignores that holdings can offset each other, so it is usually too high.

### Maximum drawdown

**Question it answers:** what was the biggest drop from a high point in the past year?

- **Formula:** lowest value of `V[t] ÷ (highest V up to day t) − 1`. Zero or negative; −0.18 means an 18% drop.
- **When it misleads:** one year may not include a bad market. A small drawdown doesn't mean a large one can't happen.

### Beta

**Question it answers:** when the market moves 1%, how much does the portfolio tend to move?

- **Formula:** covariance(portfolio returns, SPY returns) ÷ variance(SPY returns), on daily returns.
- **Reading it:** 1 moves with the market, 1.3 moves about 30% more, below 1 moves less.
- **When it misleads:** a low Beta is not the same as low risk. A single stock can swing a lot for reasons that have nothing to do with the market.

### Sharpe ratio

**Question it answers:** how much return came with each unit of risk?

- **Formula:** (average daily return × 252 − risk-free rate) ÷ volatility.
- **Risk-free rate:** 4.45% a year, the 3-month US Treasury yield ([FRED DGS3MO](https://fred.stlouisfed.org/series/DGS3MO), 2026-12-22). It is a constant in the code, reviewed every quarter.
- **Empty** when volatility is 0.
- **When it misleads:** it looks at the past only. Today's holdings include past winners, so it tends to look better than what the user really earned.

---

## Health score

One number from 0 to 100 that sums up how risky the portfolio is. Higher means less risk by the four measures below. It says nothing about future returns, and it is not a recommendation to buy or sell.

### Parts

| Part | Share of the score | 100 points | 0 points |
|------|--------------------|------------|----------|
| Largest stock | 35% | 10% or less | 50% or more |
| Volatility | 25% | 15% or less | 45% or more |
| Largest industry | 20% | 25% or less | 75% or more |
| Maximum drawdown | 20% | a drop of 10% or less | a drop of 50% or more |

"Largest industry" is the highest industry exposure, not counting the "ETF" and "Unknown" groups.

### Formula

1. Points for a part = `(zero − value) ÷ (zero − full) × 100`, limited to 0–100. `full` and `zero` are the limits in the table. For drawdown, use the size of the drop (18%, not −18%).
2. Score = sum of (share × points). Only the final score is rounded, to a whole number (42.5 becomes 43).
3. **Biggest risk source** = the part that costs the most points: share × (100 − points). If two are equal, the one higher in the table wins. A score with no points lost has no risk source.

### Missing data

There is no score unless all four parts have a value. The parts that do have one are still shown. A score from three parts would look complete when it isn't.

- Volatility and drawdown follow the 80% rule under [Missing data](#missing-data).
- The industry part is empty when "Unknown" is more than 20% of total value.
- A portfolio of only ETFs has a largest stock and a largest industry of 0%, so both parts get 100 points.

### Why it is built this way

- **Largest stock counts most.** It describes the portfolio as it is today, and the user can understand and change it. Volatility and drawdown only describe the past year.
- **Sharpe is left out.** It rewards past gains, so a portfolio would look healthier just because it went up.
- **Beta is shown but not scored.** It often rises together with volatility, and scoring both would count one risk twice.
- **Fixed limits, not a comparison with other users.** The same portfolio always gets the same score, and it can be checked by hand.

### Limits

- The shares and limits are a product judgment, not an industry standard.
- When the whole market is volatile, every score drops, even if the user changed nothing.
- A single-industry ETF gets full points for the largest stock and the largest industry. Only volatility and drawdown reflect its risk.

---

## Worked example

The unit tests use these numbers. Four returns are far too few for real use, so the yearly figures look extreme.

| Day | Portfolio | Return | SPY | Return |
|-----|-----------|--------|-----|--------|
| 0 | 1,000 | | 500 | |
| 1 | 1,020 | +2% | 505 | +1% |
| 2 | 969 | −5% | 494.9 | −2% |
| 3 | 1,017.45 | +5% | 504.798 | +2% |
| 4 | 1,037.799 | +2% | 509.84598 | +1% |

| Metric | Calculation | Result |
|--------|-------------|--------|
| Average return | (2 − 5 + 5 + 2) ÷ 4 | 1% |
| Volatility | √((1² + 6² + 4² + 1²) ÷ 3) = 4.243% a day, × √252 | 67.35% |
| Maximum drawdown | 969 ÷ 1,020 − 1 | −5% |
| Beta | covariance 22 ÷ 3, variance 9 ÷ 3 | 2.444 |
| Sharpe | (1% × 252 − 4.45%) ÷ 67.35% | 3.676 |

Concentration, for 10,000 in total: 3,000 in stock A, 2,000 in stock B, 1,000 in stock C and 4,000 in an ETF.

| Metric | Calculation | Result |
|--------|-------------|--------|
| Largest stock | 3,000 ÷ 10,000 | 30% |
| Top 5 stocks | 30% + 20% + 10% | 60% |
| HHI | 0.3² + 0.2² + 0.1² | 0.14 |

Health score, for three made-up portfolios:

| Portfolio | Largest stock | Volatility | Largest industry | Drawdown | Points, in the order of the parts table | Score | Biggest risk source |
|-----------|---------------|------------|------------------|----------|------------------------------------------|-------|---------------------|
| Broad ETFs only | 0% | 17% | 0% | 10% | 100, 93.3, 100, 100 | 98 | Volatility |
| Mostly technology stocks | 30% | 30% | 80% | 25% | 50, 50, 0, 62.5 | 43 | Largest industry |
| One stock | 100% | 45% | 100% | 35% | 0, 0, 0, 37.5 | 8 | Largest stock |
