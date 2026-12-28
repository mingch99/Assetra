import {
  BACKTEST_BARS,
  BENCHMARK_SYMBOL,
  computeBacktest,
  type Backtest,
  type PriceBar,
} from "@/lib/market/backtest";
import { prisma } from "@/lib/prisma";

/** Load stored prices for the holdings and the benchmark, then run the backtest. */
export async function loadPortfolioBacktest(
  holdings: { symbol: string; quantity: number }[]
): Promise<Backtest> {
  const start = await prisma.dailyMarketPrice.findFirst({
    where: { symbol: BENCHMARK_SYMBOL },
    orderBy: { date: "desc" },
    skip: BACKTEST_BARS - 1,
    select: { date: true },
  });
  if (!start || holdings.length === 0) {
    return computeBacktest(holdings, new Map());
  }

  const symbols = new Set(holdings.map((h) => h.symbol.trim().toUpperCase()));
  symbols.add(BENCHMARK_SYMBOL);
  const rows = await prisma.dailyMarketPrice.findMany({
    where: { symbol: { in: [...symbols] }, date: { gte: start.date } },
    orderBy: { date: "asc" },
    select: { symbol: true, date: true, close: true, adjClose: true },
  });

  const pricesBySymbol = new Map<string, PriceBar[]>();
  for (const row of rows) {
    const bars = pricesBySymbol.get(row.symbol) ?? [];
    bars.push({
      date: row.date.toISOString().slice(0, 10),
      price: row.adjClose ?? row.close,
    });
    pricesBySymbol.set(row.symbol, bars);
  }
  return computeBacktest(holdings, pricesBySymbol);
}
