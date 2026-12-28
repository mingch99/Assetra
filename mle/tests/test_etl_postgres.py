"""Run both ETL scripts against a real Postgres, with Yahoo replaced by fixed prices.

ON CONFLICT and transactions live in the database, so mocks cannot prove a rerun is safe.
Set TEST_DATABASE_URL to run these. A temporary database is created and dropped, and
DATABASE_URL is never used, so real data cannot be touched.
"""

from __future__ import annotations
import os
import secrets
from collections.abc import Iterator
from datetime import date, timedelta
from pathlib import Path

import psycopg
import pytest
from psycopg.conninfo import make_conninfo

import compute_market_features
import price_db
import sync_prices

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")
MIGRATIONS = Path(__file__).resolve().parents[2] / "frontend/prisma/migrations"
BARS = {"5d": 5, "2y": 500}

pytestmark = pytest.mark.skipif(
    not TEST_DATABASE_URL, reason="TEST_DATABASE_URL is not set"
)


class FakeYahoo:
    """Weekday bars ending at `today`; prices rise 0.1 per day."""

    def __init__(self) -> None:
        self.today = date(2024, 6, 14)
        self.split = 1.0
        self.failing: set[str] = set()
        self.calls: list[tuple[str, str]] = []

    def fetch(self, symbol: str, period: str) -> list[dict]:
        self.calls.append((symbol, period))
        if symbol in self.failing:
            raise RuntimeError("Yahoo is down")
        days: list[date] = []
        day = self.today
        while len(days) < BARS[period]:
            if day.weekday() < 5:
                days.append(day)
            day -= timedelta(days=1)
        return [self.bar(d) for d in reversed(days)]

    def bar(self, day: date) -> dict:
        price = (100 + (day - date(2020, 1, 1)).days * 0.1) / self.split
        return {
            "date": day.isoformat(),
            "open": price,
            "high": price,
            "low": price,
            "close": price,
            "adjClose": price,
            "volume": 100,
        }


@pytest.fixture(scope="module")
def database_url() -> Iterator[str]:
    name = f"etl_test_{secrets.token_hex(6)}"
    with psycopg.connect(TEST_DATABASE_URL, autocommit=True) as admin:
        admin.execute(f"CREATE DATABASE {name}")
        try:
            url = make_conninfo(TEST_DATABASE_URL, dbname=name)
            with psycopg.connect(url, autocommit=True) as conn:
                for path in sorted(MIGRATIONS.glob("*/migration.sql")):
                    conn.execute(path.read_text(encoding="utf-8"))
            yield url
        finally:
            admin.execute(f"DROP DATABASE {name} WITH (FORCE)")


@pytest.fixture
def yahoo(database_url: str, monkeypatch: pytest.MonkeyPatch) -> FakeYahoo:
    with psycopg.connect(database_url) as conn:
        conn.execute('TRUNCATE "DailyMarketPrice", "MarketFeature"')
    fake = FakeYahoo()
    monkeypatch.setenv("DATABASE_URL", database_url)
    monkeypatch.setattr(price_db, "load_dotenv_files", lambda: None)
    monkeypatch.setattr(sync_prices, "fetch_daily_rows", fake.fetch)
    return fake


def run_etl(monkeypatch: pytest.MonkeyPatch) -> None:
    args = ["--symbols", "AAPL,MSFT", "--period", "5d", "--sleep", "0"]
    monkeypatch.setattr("sys.argv", ["sync_prices.py", *args])
    sync_prices.main()
    monkeypatch.setattr("sys.argv", ["compute_market_features.py"])
    compute_market_features.main()


def snapshot(url: str) -> tuple[list, list]:
    """All rows without ids and timestamps, so reruns can be compared."""
    with psycopg.connect(url) as conn:
        prices = conn.execute(
            'SELECT "symbol", "date", "close", "adjClose" FROM "DailyMarketPrice" '
            'ORDER BY "symbol", "date"'
        ).fetchall()
        features = conn.execute(
            'SELECT "symbol", "date", "ma20", "return7d", "return1y", "volatility1y" '
            'FROM "MarketFeature" ORDER BY "symbol", "date"'
        ).fetchall()
    return prices, features


def test_rerun_changes_nothing(
    yahoo: FakeYahoo, database_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    run_etl(monkeypatch)
    first = snapshot(database_url)
    run_etl(monkeypatch)

    assert len(first[0]) == len(first[1]) == 1000
    assert snapshot(database_url) == first
    assert yahoo.calls == [
        ("AAPL", "2y"),
        ("MSFT", "2y"),
        ("AAPL", "5d"),
        ("MSFT", "5d"),
    ]


def test_rerun_after_partial_failure_matches_clean_run(
    yahoo: FakeYahoo, database_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    yahoo.failing = {"MSFT"}
    run_etl(monkeypatch)
    assert {row[0] for row in snapshot(database_url)[0]} == {"AAPL"}

    yahoo.failing = set()
    run_etl(monkeypatch)
    prices, features = snapshot(database_url)
    assert len(prices) == len(features) == 1000


def test_split_rewrites_history(
    yahoo: FakeYahoo, database_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    run_etl(monkeypatch)
    yahoo.today += timedelta(days=3)  # next trading day, a Monday
    yahoo.split = 10.0
    yahoo.calls.clear()
    run_etl(monkeypatch)

    assert yahoo.calls[:2] == [("AAPL", "5d"), ("AAPL", "2y")]
    _, features = snapshot(database_url)
    latest = features[-1]
    assert latest[1] == yahoo.today
    # Prices only drift upwards, so any trace of the old scale would show about -90%.
    assert 0 < latest[3] < 0.02
    assert 0 < latest[4] < 0.2


def test_failed_split_refetch_is_retried(
    yahoo: FakeYahoo, database_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    run_etl(monkeypatch)
    before = snapshot(database_url)[0]
    yahoo.split = 10.0

    def fail_on_backfill(symbol: str, period: str) -> list[dict]:
        return [] if period == "2y" else yahoo.fetch(symbol, period)

    monkeypatch.setattr(sync_prices, "fetch_daily_rows", fail_on_backfill)
    with pytest.raises(SystemExit):  # every symbol failed
        run_etl(monkeypatch)
    assert snapshot(database_url)[0] == before

    monkeypatch.setattr(sync_prices, "fetch_daily_rows", yahoo.fetch)
    run_etl(monkeypatch)
    assert max(row[3] for row in snapshot(database_url)[0]) < before[0][3]


def test_gap_after_long_outage_is_filled(
    yahoo: FakeYahoo, database_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    run_etl(monkeypatch)
    yahoo.today += timedelta(days=14)
    run_etl(monkeypatch)

    prices, _ = snapshot(database_url)
    days = [row[1] for row in prices if row[0] == "AAPL"]
    assert len(days) == 510
    assert max(b - a for a, b in zip(days, days[1:])) == timedelta(days=3)  # weekends only
