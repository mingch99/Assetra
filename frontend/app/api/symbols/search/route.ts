import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth-session";
import type { AssetType } from "@/types/asset";

type SymbolSearchResult = {
  symbol: string;
  name: string;
  type: AssetType;
};

type FinnhubSearchResponse = {
  result?: Array<{
    symbol?: string;
    description?: string;
    type?: string;
  }>;
};

const FINNHUB_SEARCH_URL = "https://finnhub.io/api/v1/search";
const MAX_RESULTS = 25;

// Allowlist on purpose: Finnhub also returns warrants, rights, preferred shares and
// other instruments, and a type we do not know should be missing rather than mislabeled.
const FINNHUB_TYPE_TO_ASSET_TYPE: Partial<Record<string, AssetType>> = {
  "Common Stock": "Stock",
  // US-listed foreign companies: depositary receipts (TSM) and New York registry shares (ASML).
  ADR: "Stock",
  "NY Reg Shrs": "Stock",
  REIT: "Stock",
  ETP: "ETF",
  ETF: "ETF",
};

// A dot usually marks a foreign exchange (ASML.AS, SHEL.L). The exception is US share
// classes, such as BRK.B. No other US class suffix is allowed until we need one.
const US_SYMBOL = /^[A-Z]+(\.[AB])?$/;

function mapFinnhubType(type: string | undefined): AssetType | null {
  return FINNHUB_TYPE_TO_ASSET_TYPE[type ?? ""] ?? null;
}

async function searchUsInstruments(query: string): Promise<SymbolSearchResult[]> {
  const apiKey = process.env.FINNHUB_API_KEY;
  if (!apiKey) return [];

  const url = `${FINNHUB_SEARCH_URL}?q=${encodeURIComponent(
    query
  )}&token=${apiKey}`;
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) return [];

  const data = (await response.json()) as FinnhubSearchResponse;
  const results = data.result ?? [];

  return results
    .map((item) => {
      const mappedType = mapFinnhubType(item.type);
      const symbol = (item.symbol ?? "").toUpperCase();
      if (!mappedType || !US_SYMBOL.test(symbol)) return null;
      return {
        symbol,
        name: item.description ?? item.symbol ?? "",
        type: mappedType,
      };
    })
    .filter((item): item is SymbolSearchResult => item !== null);
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const query = (new URL(request.url).searchParams.get("q") ?? "").trim();
  if (!query) {
    return NextResponse.json({ data: [] });
  }

  const usResults = await searchUsInstruments(query).catch(
    () => [] as SymbolSearchResult[]
  );
  const results = usResults.slice(0, MAX_RESULTS);
  return NextResponse.json({ data: results });
}
