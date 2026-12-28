# Assetra — Product Requirements (MVP)

Summary lives in the [root README](../../README.md).

---

## Goal

Give an individual investor **one place to see their full financial position** and an **AI agent that answers questions using that real data**.

---

## Problem

- Holdings are spread across brokers, exchanges and bank accounts; there is no single view of net worth.
- Generic AI chatbots don't know what the user owns, so their answers about "my portfolio" are guesses.
- Answering "how risky has my portfolio been lately?" needs price history, which most personal trackers don't keep.

---

## Target user

Individual investors in the US and Taiwan who hold US stocks and ETFs and want a consolidated view and plain-language analysis.

**Not targeting:** day traders, professional portfolio managers, users looking for buy/sell signals.

---

## MVP scope

### 1. Financial position

| Requirement | Status |
|-------------|--------|
| Account registration, login, password reset by email | Done |
| Add / edit / delete holdings (Stock, ETF) with symbol search | Done |
| Import holdings from a CSV file; one invalid row rejects the whole file | Done |
| Group holdings into custom groups | Done |

### 2. Visualization

| Requirement | Status |
|-------------|--------|
| Summary: total assets, unrealized P&L | Done |
| Allocation chart (by type, group) | Done |
| 1-year backtest of current holdings against the S&P 500 ([ADR 0005](../decisions/0005-backtest-current-holdings.md)) | Done |
| Return and volatility card (7d / 30d / YTD / 1Y) | Done |
| English / 中文 UI | Done |

### 3. Daily market data

| Requirement | Status |
|-------------|--------|
| Store daily OHLCV for every symbol any user holds (`DailyMarketPrice`) | Done |
| Derive per-symbol features: MA20, returns, annualized volatility (`MarketFeature`) | Done |
| Store the sector of every held stock (`SymbolProfile`) | Done |
| Run automatically every weekday after US close | Done |
| Backfill history for a new symbol on the next daily run | Done |
| Purge market data for symbols no user holds any more | Done |

### 4. AI agent

| Requirement | Status |
|-------------|--------|
| Streaming chat panel on the dashboard | Done |
| Context: holdings, allocation, groups, live quotes | Done |
| Context: stored market history and features | **Not yet** — see [roadmap](roadmap.md) |
| Answers in the user's UI language | Done |

---

## Non-goals (MVP)

- Buy/sell recommendations or trade execution
- Licensed financial advice
- Transaction-level history (cost basis comes from user input or the broker)
- Budgeting and expense tracking
- Non-US equities or non-USD currencies
- Crypto and other holdings without a reliable cost basis ([ADR 0004](../decisions/0004-stocks-and-etfs-only.md))
- Native mobile apps
- Payments / subscriptions

---

## Principles

1. **Your data, not generic data** — every number and AI answer is grounded in the user's own holdings.
2. **Explain, don't prescribe** — the advisor analyzes and explains; it does not tell users what to buy or sell.
3. **Don't invent numbers** — if data is missing, say so.
4. **Store once, reuse** — market data is shared across users and computed offline, not fetched per request.

---

## Glossary

| Term | Meaning |
|------|---------|
| **Holding / Asset** | A position the user owns (Stock or ETF) |
| **Group** | User-defined bundle of holdings |
| **DailyMarketPrice** | One stored daily bar (OHLCV) per symbol per date |
| **MarketFeature** | Features derived from daily bars (MA20, returns, volatility) per symbol per date |
| **Risk snapshot** | Value-weighted portfolio return / volatility from the latest `MarketFeature` rows |
| **AI advisor** | Chat assistant that receives the user's portfolio as context |
