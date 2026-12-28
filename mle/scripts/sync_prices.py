#!/usr/bin/env python3
"""Sync daily prices for portfolio symbols (or an explicit list) into DailyMarketPrice. (Batch ETL Pipeline Implementation)

Examples:
  python scripts/sync_prices.py --period 1mo
  python scripts/sync_prices.py --symbols TSLA,AAPL,NVDA --period 1y
  python scripts/sync_prices.py --period 5d   # good for daily cron (recent bars only)
"""

from __future__ import annotations
import argparse
import math
import sys
import time
from pathlib import Path
# Allow `python scripts/sync_prices.py` without installing a package.
sys.path.insert(0, str(Path(__file__).resolve().parent))

from price_db import (  # noqa: E402
    require_database_url,
    fetch_daily_rows,
    upsert_rows,
    load_adj_closes,
    load_bar_counts,
    load_portfolio_symbols,
)

# The dashboard compares portfolios with this ETF, so it is synced even when nobody holds it.
# Same symbol as BENCHMARK_SYMBOL in frontend/lib/market/backtest.ts.
BENCHMARK_SYMBOL = "SPY"

# return1y compares today with 250 bars ago, so the oldest window needs 251 bars.
MIN_HISTORY_BARS = 251
# "1y" returns about 250 bars, which can be one short. "2y" always covers the 1-year window.
BACKFILL_PERIOD = "2y"
# Allows float noise. A small dividend can move adjClose by less than 0.01%.
ADJ_CLOSE_TOLERANCE = 1e-5


def period_for(bar_count: int, period: str) -> str:
    """Fetch full history when a symbol has too few bars, else the requested period.

    Deciding from what is stored (not from an "is new" flag) means a failed or skipped
    backfill is simply retried on the next run.
    """
    return BACKFILL_PERIOD if bar_count < MIN_HISTORY_BARS else period


def history_is_stale(rows: list[dict], stored: dict[str, float | None]) -> bool:
    """Tell whether stored history no longer lines up with freshly fetched rows.

    After a split or dividend Yahoo rewrites adjClose for all earlier days. Updating only
    the last few days would leave two price scales in one series and break the returns.

    The newest stored day is ignored: it may have been saved before the market closed.
    With no other day in common there may be a gap, so that counts as stale too.
    """
    newest = max(stored, default=None)
    overlap = [r for r in rows if r["date"] in stored and r["date"] != newest]
    if not overlap:
        return True
    return any(
        not same_price(r["adjClose"], stored[r["date"]]) for r in overlap
    )


def same_price(a: float | None, b: float | None) -> bool:
    if a is None or b is None:
        return a is b
    return math.isclose(a, b, rel_tol=ADJ_CLOSE_TOLERANCE)


# Resolve symbols from CLI or portfolio.
def resolve_targets(symbols_arg: str | None) -> list[str]:
    """Return the symbols to sync."""
    if symbols_arg:
        # split(",") 用於將字串分割成列表，if s.strip() 用於去除空格
        return [s.strip().upper() for s in symbols_arg.split(",") if s.strip()]

    symbols = load_portfolio_symbols()
    if not symbols:
        print(
            "No Stock/ETF symbols found in Asset. "
            "Add holdings in the dashboard, or pass --symbols TSLA,AAPL.",
            file=sys.stderr,  # file=sys.stderr 用於將錯誤訊息寫入 stderr
        )
        sys.exit(1)  # sys.exit(1) 用於退出程式，並返回 1 表示程式執行失敗
    if BENCHMARK_SYMBOL not in symbols:
        symbols = [*symbols, BENCHMARK_SYMBOL]
    return symbols


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Fetch Yahoo prices for portfolio symbols and upsert DailyMarketPrice."
    )

    # --symbols 用於指定要同步的 Symbols
    parser.add_argument(
        "--symbols",
        default=None,
        help="Comma-separated tickers. Default: distinct symbols from Asset table, plus the benchmark.",
    )
    # --period 用於指定要同步的 Period
    parser.add_argument(
        "--period",
        default="5d",
        help=(
            "yfinance period (default: 5d). Symbols with fewer than "
            f"{MIN_HISTORY_BARS} stored bars always fetch {BACKFILL_PERIOD}."
        ),
    )
    # --sleep 用於指定要睡眠的時間
    parser.add_argument(
        "--sleep",
        type=float,
        default=0.4,
        help="Seconds to sleep between symbols (default: 0.4).",
    )

    args = parser.parse_args()  # parser.parse_args() 用於解析命令行參數
    """
    input:
    python scripts/sync_prices.py \
        --symbols TSLA, AAPL, NVDA \
        --period 1y \
        --sleep 0.4

    output:
    args.symbols == "TSLA, AAPL, NVDA"
    args.period == "1y"
    args.sleep == 0.4
    """
    database_url = require_database_url()  # require_database_url() 用於獲取資料庫 URL
    targets = resolve_targets(args.symbols)  # resolve_targets() 用於解析命令行參數
    bar_counts = load_bar_counts(database_url)

    print(f"Syncing {len(targets)} symbol(s), period={args.period}")
    ok = 0
    failed = 0
    total_rows = 0

    # 遍歷所有Symbol，並取得Daily Market Price並存到DailyMarketPrice Table [ETL Pipeline]
    for symbol in targets:
        try:
            period = period_for(bar_counts.get(symbol, 0), args.period)
            rows = fetch_daily_rows(symbol, period)
            if rows and period != BACKFILL_PERIOD:
                since = min(row["date"] for row in rows)
                stored = load_adj_closes(symbol, since, database_url)
                if history_is_stale(rows, stored):
                    # Replace rows before writing anything: if this fetch fails, the
                    # mismatch is still in the database and the next run retries.
                    period = BACKFILL_PERIOD
                    rows = fetch_daily_rows(symbol, period)
            if not rows:
                print(f"  SKIP {symbol}: no data")
                failed += 1
                continue
            count = upsert_rows(symbol, rows, database_url=database_url)
            print(
                f"  OK   {symbol} (period={period}): upserted {count} row(s)"
            )
            ok += 1
            total_rows += count
        except Exception as exc:  # noqa: BLE001 — keep sync going per symbol
            print(
                f"  FAIL {symbol}: {exc}", file=sys.stderr)
            failed += 1
        if args.sleep > 0:
            time.sleep(args.sleep)

    print(f"\nDone. ok={ok} failed={failed} rows={total_rows}")
    if failed and not ok:
        sys.exit(1)


if __name__ == "__main__":
    main()
