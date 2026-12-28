export type AssetType = "Stock" | "ETF";

export type AgentMessage = {
  role: "user" | "assistant";
  content: string;
};

export type PortfolioAsset = {
  symbol: string;
  name: string;
  type: AssetType;
  quantity: number;
  avgCost: number;
  currentPrice: number;
  group?: { name: string } | null;
};

export type PortfolioBasket = {
  name: string;
  memberSymbols: string[];
  marketValue: number;
  costBasis: number;
};

export type QuoteMap = Record<
  string,
  { price: number; changePct?: number | null }
>;

export type AssetMetric = {
  symbol: string;
  name: string;
  type: AssetType;
  quantity: number;
  avgCost: number;
  currentPrice: number;
  marketValue: number;
  costBasis: number;
  unrealizedPnL: number;
  unrealizedReturnPct: number;
  allocationPct: number;
  dailyChangePct: number | null;
  basketName: string | null;
};

export type PortfolioMetrics = {
  totalCostBasis: number;
  totalAssets: number;
  unrealizedPnL: number;
  unrealizedReturnPct: number;
  stockValue: number;
  etfValue: number;
  basketsValue: number;
  stockAllocationPct: number;
  etfAllocationPct: number;
  baskets: PortfolioBasket[];
  assets: AssetMetric[];
};

export type AgentConfig = {
  apiKey: string;
  model: string;
};
