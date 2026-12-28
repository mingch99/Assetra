import { getUsStockQuotes } from "./finnhub";
import type { QuoteAsset, QuoteMap } from "./types";

export type { Quote, QuoteAsset, QuoteMap } from "./types";

/**
 * 查詢美股／ETF 的即時報價（USD）。
 * 報價來源失敗時回傳空物件，不讓整個請求失敗；呼叫端會改用成本價估值。
 */
export async function getQuotesForAssets(
  assets: QuoteAsset[]
): Promise<QuoteMap> {
  const symbols = assets
    .map((asset) => asset.symbol.trim().toUpperCase())
    .filter(Boolean);

  try {
    return await getUsStockQuotes(symbols);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    console.warn(`[prices] Finnhub 報價取得失敗：${message}`);
    return {};
  }
}
