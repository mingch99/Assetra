"""
Shared helpers for Yahoo → DailyMarketPrice ingestion.
ETL pipeline: Extract, Transform, Load.

從資料庫找出使用者持有的資產代號，向 Yahoo Finance 抓取歷史價格，清理格式，最後寫回 PostgreSQL。
Asset Table
   ↓
load_portfolio_symbols()
   ↓
fetch_daily_rows()
   ↓
upsert_rows()
   ↓
DailyMarketPrice Table
"""
from __future__ import annotations
import math
import os
import secrets
import psycopg
import pandas as pd
import yfinance as yf
from pathlib import Path
from datetime import datetime, timezone


# Load environment variables from .env files
def load_dotenv_files() -> None:
    root = Path(__file__).resolve().parents[2]
    candidates = [
        Path(__file__).resolve().parents[1] / ".env",
        root / "frontend" / ".env",
    ]
    for path in candidates:
        if not path.is_file():
            continue
        for raw in path.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value


# Require DATABASE_URL environment variable
def require_database_url() -> str:
    load_dotenv_files()
    url = (os.environ.get("DATABASE_URL") or "").strip()
    if not url:
        raise RuntimeError(
            "Missing DATABASE_URL. Set it in frontend/.env or the environment."
        )
    return url


# Generate a new unique ID for DailyMarketPrice
def new_id() -> str:
    return f"dmp_{secrets.token_hex(12)}"  # dmp mean DailyMarketPrice


def valid_price(value: object) -> float | None:
    """Return a usable price, or None for missing, NaN, infinite, zero or negative values."""
    if pd.isna(value):
        return None
    price = float(value)
    return price if math.isfinite(price) and price > 0 else None


def yahoo_symbol(symbol: str) -> str:
    """Yahoo writes US share classes with a dash (BRK-B); the app stores BRK.B, as Finnhub does."""
    return symbol.replace(".", "-")


# Fetch daily rows from Yahoo Finance [Extract]
def fetch_daily_rows(symbol: str, period: str) -> list[dict]:
    history = yf.Ticker(yahoo_symbol(symbol)).history(period=period, auto_adjust=False)
    if history.empty:
        return []

    # Transform index to columns [Transform]
    # reset_index() 將 index 轉換為欄位 (Yahoo 的 index 欄位是 date)
    history = history.reset_index()
    date_col = "Date" if "Date" in history.columns else history.columns[0]
    # Keyed by date: if Yahoo repeats a date, the later row wins.
    rows: dict[str, dict] = {}

    # _ 是 index，row 是 row data
    # iterrows() 是 pandas 的函數，用於遍歷 DataFrame 的每一行
    for _, row in history.iterrows():
        date_value = row[date_col]
        date_str = (
            date_value.date().isoformat()  # isoformat() 將日期轉換為 ISO 格式 (YYYY-MM-DD)
            # hasattr() 檢查 date_value 是否有 date 屬性
            if hasattr(date_value, "date")
            # str(date_value)[:10] 將日期轉換為字串，並取前10個字符 (YYYY-MM-DD)
            else str(date_value)[:10]
        )
        # Features need the close, so a day without a valid one is dropped, not guessed.
        # Large moves are kept: they can be real, and splits are handled in sync_prices.
        close = valid_price(row["Close"])
        if close is None:
            continue
        volume = row["Volume"]
        rows[date_str] = {
            "date": date_str,
            "open": valid_price(row["Open"]),
            "high": valid_price(row["High"]),
            "low": valid_price(row["Low"]),
            "close": close,
            "adjClose": valid_price(row.get("Adj Close")),
            "volume": int(volume) if pd.notna(volume) else 0,
        }
    return list(rows.values())


def fetch_sector(symbol: str) -> str | None:
    """Yahoo's sector (one of 11, e.g. "Technology"), or None if Yahoo doesn't give one."""
    sector = yf.Ticker(yahoo_symbol(symbol)).info.get("sector")
    return sector.strip() or None if isinstance(sector, str) else None


# Upsert DailyMarketPrice [Load]
def upsert_rows(store_symbol: str, rows: list[dict], database_url: str | None = None) -> int:
    if not rows:
        return 0
    url = database_url or require_database_url()
    now = datetime.now(timezone.utc)
    sql = """
        INSERT INTO "DailyMarketPrice"
            ("id", "symbol", "date", "open", "high", "low", "close",
             "adjClose", "volume", "source", "createdAt", "updatedAt")
        VALUES
            (%(id)s, %(symbol)s, %(date)s::date, %(open)s, %(high)s, %(low)s,
             %(close)s, %(adjClose)s, %(volume)s, %(source)s, %(createdAt)s, %(updatedAt)s)
        ON CONFLICT ("symbol", "date") DO UPDATE SET
            "open" = EXCLUDED."open",
            "high" = EXCLUDED."high",
            "low" = EXCLUDED."low",
            "close" = EXCLUDED."close",
            "adjClose" = EXCLUDED."adjClose",
            "volume" = EXCLUDED."volume",
            "source" = EXCLUDED."source",
            "updatedAt" = EXCLUDED."updatedAt"
    """
    payloads = [
        {
            "id": new_id(),
            "symbol": store_symbol,
            "date": row["date"],
            "open": row["open"],
            "high": row["high"],
            "low": row["low"],
            "close": row["close"],
            "adjClose": row["adjClose"],
            "volume": row["volume"],
            "source": "yahoo",
            "createdAt": now,
            "updatedAt": now,
        }
        for row in rows
    ]
    # psycopg.connect() 連接 PostgreSQL 資料庫
    with psycopg.connect(url) as conn:  # with 語句用於確保結束後會自動關閉 connection)
        with conn.cursor() as cur:  # cursor 用於執行 SQL 語句
            # executemany() 用於執行多個 SQL 語句 (對每一個 payload 執行相同 SQL)
            cur.executemany(sql, payloads)
        conn.commit()
    return len(payloads)


# Count stored daily bars per symbol. Symbols without any rows are absent from the result.
def load_bar_counts(database_url: str | None = None) -> dict[str, int]:
    url = database_url or require_database_url()
    with psycopg.connect(url) as conn:
        rows = conn.execute(
            'SELECT "symbol", COUNT(*) FROM "DailyMarketPrice" GROUP BY "symbol"'
        ).fetchall()
    return {symbol: count for symbol, count in rows}


# Stored adjClose by date (YYYY-MM-DD) from `since` onwards.
def load_adj_closes(
    symbol: str, since: str, database_url: str | None = None
) -> dict[str, float | None]:
    url = database_url or require_database_url()
    with psycopg.connect(url) as conn:
        rows = conn.execute(
            """
            SELECT "date", "adjClose" FROM "DailyMarketPrice"
            WHERE "symbol" = %s AND "date" >= %s::date
            """,
            (symbol, since),
        ).fetchall()
    return {day.isoformat(): adj for day, adj in rows}


# 從Asset Table取得所有Symbol，目的是要把Symbol餵給Yahoo Finance取得所有Symbol的Daily Market Price [Extract]
def load_portfolio_symbols(database_url: str | None = None) -> list[str]:
    """Return distinct symbols from Asset (US stocks and ETFs)."""
    url = database_url or require_database_url()
    with psycopg.connect(url) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT DISTINCT "symbol"
                FROM "Asset"
                ORDER BY "symbol"
                """
            )
            # row: (symbol,)
            # fetchall() 用於獲取所有查詢結果
            return [row[0].upper().strip() for row in cur.fetchall()]
