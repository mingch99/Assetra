/** Stands in for "the market". Its prices are loaded by mle/scripts/sync_prices.py, which names it too. */
export const BENCHMARK_SYMBOL = "SPY";

/** 250 trading days back, the same window as return1y in mle/. */
export const BACKTEST_BARS = 251;

/** A holding whose prices stop earlier than this before the end is left out, not drawn as flat. */
const MAX_STALE_BARS = 5;

export type PriceBar = { date: string; price: number };

export type BacktestPoint = {
  date: string;
  /** Return since the first day, as a fraction. */
  portfolio: number;
  benchmark: number;
};

export type Backtest = {
  status: "ok" | "no_holdings" | "no_benchmark" | "no_history";
  benchmarkSymbol: string;
  points: BacktestPoint[];
  /** Held symbols without prices for the whole period. They are not part of the portfolio line. */
  excludedSymbols: string[];
};

/**
 * Compare today's holdings, held unchanged for a year, with the benchmark.
 *
 * Prices must be adjusted for splits and dividends and sorted by date. Each symbol's value is
 * today's quantity times the price of the day, so the portfolio is not rebalanced.
 */
export function computeBacktest(
  holdings: { symbol: string; quantity: number }[],
  pricesBySymbol: Map<string, PriceBar[]>
): Backtest {
  const quantities = new Map<string, number>();
  for (const { symbol, quantity } of holdings) {
    if (!(quantity > 0)) continue;
    const key = symbol.trim().toUpperCase();
    quantities.set(key, (quantities.get(key) ?? 0) + quantity);
  }

  const empty = (
    status: Backtest["status"],
    excludedSymbols: string[] = []
  ): Backtest => ({
    status,
    benchmarkSymbol: BENCHMARK_SYMBOL,
    points: [],
    excludedSymbols,
  });

  if (quantities.size === 0) return empty("no_holdings");

  const benchmark = (pricesBySymbol.get(BENCHMARK_SYMBOL) ?? []).slice(
    -BACKTEST_BARS
  );
  if (benchmark.length < BACKTEST_BARS) return empty("no_benchmark");

  const values = new Array<number>(BACKTEST_BARS).fill(0);
  const excludedSymbols: string[] = [];
  for (const [symbol, quantity] of quantities) {
    const prices = alignPrices(benchmark, pricesBySymbol.get(symbol) ?? []);
    if (!prices) {
      excludedSymbols.push(symbol);
      continue;
    }
    prices.forEach((price, index) => {
      values[index] += quantity * price;
    });
  }
  excludedSymbols.sort();
  if (excludedSymbols.length === quantities.size) {
    return empty("no_history", excludedSymbols);
  }

  return {
    status: "ok",
    benchmarkSymbol: BENCHMARK_SYMBOL,
    points: benchmark.map(({ date, price }, index) => ({
      date,
      portfolio: values[index] / values[0] - 1,
      benchmark: price / benchmark[0].price - 1,
    })),
    excludedSymbols,
  };
}

/** One price per benchmark day, repeating the last known price over gaps. Null if the period isn't covered. */
function alignPrices(axis: PriceBar[], bars: PriceBar[]): number[] | null {
  const byDate = new Map(bars.map((bar) => [bar.date, bar.price]));
  const aligned: number[] = [];
  let staleBars = 0;
  for (const { date } of axis) {
    const price = byDate.get(date);
    if (price === undefined && aligned.length === 0) return null;
    staleBars = price === undefined ? staleBars + 1 : 0;
    aligned.push(price ?? aligned[aligned.length - 1]);
  }
  return staleBars > MAX_STALE_BARS ? null : aligned;
}
