#!/usr/bin/env python3
"""Sync the sector of every held stock into SymbolProfile.

Only stocks with no stored sector, or one older than 90 days, are requested, so most
runs make no request at all. ETFs are skipped: they have no single sector.

Example:
  python scripts/sync_profiles.py
"""

from __future__ import annotations
import argparse
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import psycopg

sys.path.insert(0, str(Path(__file__).resolve().parent))

from price_db import fetch_sector, require_database_url  # noqa: E402

# Companies rarely change sector.
MAX_AGE = timedelta(days=90)


def load_targets(conn: psycopg.Connection, now: datetime) -> list[str]:
    """Held stocks whose sector is missing or old.

    Deciding from what is stored means a failed request is retried on the next run.
    """
    rows = conn.execute(
        """
        SELECT DISTINCT a."symbol"
        FROM "Asset" a
        LEFT JOIN "SymbolProfile" p ON p."symbol" = a."symbol"
        WHERE a."type" = 'Stock'
          AND (p."symbol" IS NULL OR p."updatedAt" < %s)
        ORDER BY a."symbol"
        """,
        (as_timestamp(now - MAX_AGE),),
    ).fetchall()
    return [symbol for (symbol,) in rows]


def upsert_sector(
    conn: psycopg.Connection, symbol: str, sector: str, now: datetime
) -> None:
    conn.execute(
        """
        INSERT INTO "SymbolProfile" ("symbol", "sector", "createdAt", "updatedAt")
        VALUES (%(symbol)s, %(sector)s, %(now)s, %(now)s)
        ON CONFLICT ("symbol") DO UPDATE SET
            "sector" = EXCLUDED."sector",
            "updatedAt" = EXCLUDED."updatedAt"
        """,
        {"symbol": symbol, "sector": sector, "now": as_timestamp(now)},
    )


def as_timestamp(moment: datetime) -> datetime:
    """Prisma stores UTC in columns without a time zone."""
    return moment.astimezone(timezone.utc).replace(tzinfo=None)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Fetch Yahoo sectors for held stocks and upsert SymbolProfile."
    )
    parser.add_argument(
        "--sleep",
        type=float,
        default=0.4,
        help="Seconds to sleep between symbols (default: 0.4).",
    )
    args = parser.parse_args()

    now = datetime.now(timezone.utc)
    ok = missing = failed = 0
    # Autocommit: each sector is saved on its own, so a later failure doesn't undo it.
    with psycopg.connect(require_database_url(), autocommit=True) as conn:
        targets = load_targets(conn, now)
        print(f"Syncing sectors for {len(targets)} stock(s)")
        for symbol in targets:
            try:
                sector = fetch_sector(symbol)
                if sector:
                    upsert_sector(conn, symbol, sector, now)
                    print(f"  OK   {symbol}: {sector}")
                    ok += 1
                else:
                    # A stored sector is kept: an empty answer doesn't prove it changed.
                    print(f"  SKIP {symbol}: no sector")
                    missing += 1
            except Exception as exc:  # noqa: BLE001 — keep going per symbol
                print(f"  FAIL {symbol}: {exc}", file=sys.stderr)
                failed += 1
            if args.sleep > 0:
                time.sleep(args.sleep)

    print(f"\nDone. ok={ok} no_sector={missing} failed={failed}")
    if failed and not ok:
        sys.exit(1)


if __name__ == "__main__":
    main()
