import type {
  PortfolioAsset,
  PortfolioBasket,
  PortfolioMetrics,
  QuoteMap,
} from "@/ai-agent/types";

export function getEffectivePrice(asset: PortfolioAsset) {
  return asset.currentPrice > 0 ? asset.currentPrice : asset.avgCost;
}

export function computePortfolioMetrics(
  assets: PortfolioAsset[],
  quotes: QuoteMap = {},
  baskets: PortfolioBasket[] = []
): PortfolioMetrics {
  const assetsWithLivePrices = assets.map((asset) => {
    const live = quotes[asset.symbol.trim().toUpperCase()];
    return live ? { ...asset, currentPrice: live.price } : asset;
  });

  const totalAssets = assetsWithLivePrices.reduce(
    (sum, asset) => sum + getEffectivePrice(asset) * asset.quantity,
    0
  );
  const totalCostBasis = assetsWithLivePrices.reduce(
    (sum, asset) => sum + asset.avgCost * asset.quantity,
    0
  );
  const unrealizedPnL = totalAssets - totalCostBasis;
  const unrealizedReturnPct =
    totalCostBasis === 0 ? 0 : (unrealizedPnL / totalCostBasis) * 100;

  const stockValue = assetsWithLivePrices
    .filter((asset) => asset.type === "Stock")
    .reduce((sum, asset) => sum + getEffectivePrice(asset) * asset.quantity, 0);
  const etfValue = assetsWithLivePrices
    .filter((asset) => asset.type === "ETF")
    .reduce((sum, asset) => sum + getEffectivePrice(asset) * asset.quantity, 0);

  const basketsValue = baskets.reduce((sum, basket) => sum + basket.marketValue, 0);

  const pct = (value: number) =>
    totalAssets === 0 ? 0 : (value / totalAssets) * 100;

  const symbolToBasket = new Map<string, string>();
  for (const basket of baskets) {
    for (const symbol of basket.memberSymbols) {
      symbolToBasket.set(symbol.toUpperCase(), basket.name);
    }
  }

  const assetMetrics = assetsWithLivePrices.map((asset) => {
    const price = getEffectivePrice(asset);
    const marketValue = price * asset.quantity;
    const costBasis = asset.avgCost * asset.quantity;
    const assetUnrealizedPnL = marketValue - costBasis;
    const assetUnrealizedReturnPct =
      costBasis === 0 ? 0 : (assetUnrealizedPnL / costBasis) * 100;
    const quote = quotes[asset.symbol.trim().toUpperCase()];

    return {
      symbol: asset.symbol,
      name: asset.name,
      type: asset.type,
      quantity: asset.quantity,
      avgCost: asset.avgCost,
      currentPrice: price,
      marketValue,
      costBasis,
      unrealizedPnL: assetUnrealizedPnL,
      unrealizedReturnPct: assetUnrealizedReturnPct,
      allocationPct: pct(marketValue),
      dailyChangePct: quote?.changePct ?? null,
      basketName: symbolToBasket.get(asset.symbol.trim().toUpperCase()) ?? null,
    };
  });

  return {
    totalCostBasis,
    totalAssets,
    unrealizedPnL,
    unrealizedReturnPct,
    stockValue,
    etfValue,
    basketsValue,
    stockAllocationPct: pct(stockValue),
    etfAllocationPct: pct(etfValue),
    baskets,
    assets: assetMetrics.sort((a, b) => b.marketValue - a.marketValue),
  };
}
