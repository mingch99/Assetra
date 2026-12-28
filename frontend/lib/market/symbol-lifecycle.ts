import { BENCHMARK_SYMBOL } from "@/lib/market/backtest";
import { prisma } from "@/lib/prisma";

/**
 * Delete shared market rows only when no Asset still references the symbol.
 * The benchmark is kept: every user's backtest needs it, held or not.
 */
export async function maybePurgeSymbolMarketData(
  symbol: string
): Promise<boolean> {
  const normalized = symbol.trim().toUpperCase();
  if (!normalized || normalized === BENCHMARK_SYMBOL) return false;

  const remaining = await prisma.asset.count({
    where: { symbol: normalized },
  });
  if (remaining > 0) return false;

  await prisma.$transaction([
    prisma.marketFeature.deleteMany({ where: { symbol: normalized } }),
    prisma.dailyMarketPrice.deleteMany({ where: { symbol: normalized } }),
    prisma.symbolProfile.deleteMany({ where: { symbol: normalized } }),
  ]);
  console.info(`[market] purged unused symbol ${normalized}`);
  return true;
}
