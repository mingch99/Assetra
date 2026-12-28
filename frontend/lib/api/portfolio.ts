import type { Backtest } from "@/lib/market/backtest";

type ApiSuccess<T> = {
  data: T;
};

type ApiError = {
  error?: string;
};

export type PortfolioRiskMetrics = {
  asOf: string | null;
  return7d: number | null;
  return30d: number | null;
  returnYtd: number | null;
  return1y: number | null;
  volatility7d: number | null;
  volatility30d: number | null;
  volatilityYtd: number | null;
  volatility1y: number | null;
  coveredWeight: number;
  missingSymbols: string[];
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    try {
      const errorBody = (await response.json()) as ApiError;
      if (errorBody.error) message = errorBody.error;
    } catch {
      // Ignore parse errors and use fallback message.
    }
    throw new Error(message);
  }

  const json = (await response.json()) as ApiSuccess<T>;
  return json.data;
}

export function fetchPortfolioBacktest() {
  return request<Backtest>("/api/portfolio/backtest", {
    method: "GET",
    cache: "no-store",
  });
}

export function fetchPortfolioRisk() {
  return request<PortfolioRiskMetrics>("/api/portfolio/risk", {
    method: "GET",
    cache: "no-store",
  });
}
