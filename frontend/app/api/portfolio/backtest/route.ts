import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth-session";
import { listAssets } from "@/lib/assets-store";
import { loadPortfolioBacktest } from "@/lib/market/portfolio-backtest";

export const runtime = "nodejs";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const assets = await listAssets(user.id);
    const data = await loadPortfolioBacktest(assets);
    return NextResponse.json({ data });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load the backtest.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
