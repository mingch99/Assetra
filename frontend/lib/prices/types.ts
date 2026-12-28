import type { AssetType } from "@/types/asset";

export type QuoteAsset = {
  symbol: string;
  type: AssetType;
};

export type Quote = {
  price: number;
  // 當日漲跌幅（%）。來源無法提供時為 null。
  changePct: number | null;
};

// symbol(大寫) -> 報價
export type QuoteMap = Record<string, Quote>;
