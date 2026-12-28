"""Sector sync: Yahoo parsing with mocks, and the whole script against a real Postgres."""

from __future__ import annotations
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

import psycopg
import pytest

import price_db
import sync_profiles


@pytest.mark.parametrize(
    ("info", "expected"),
    [
        ({"sector": "Technology"}, "Technology"),
        ({"sector": ""}, None),
        ({"sector": None}, None),
        ({}, None),
    ],
)
def test_fetch_sector(info: dict, expected: str | None) -> None:
    with patch("price_db.yf.Ticker", return_value=MagicMock(info=info)) as ticker:
        assert price_db.fetch_sector("BRK.B") == expected
    ticker.assert_called_once_with("BRK-B")


class FakeYahoo:
    def __init__(self) -> None:
        self.sectors: dict[str, str | None] = {
            "AAPL": "Technology",
            "JPM": "Financial Services",
        }
        self.failing: set[str] = set()
        self.calls: list[str] = []

    def fetch(self, symbol: str) -> str | None:
        self.calls.append(symbol)
        if symbol in self.failing:
            raise RuntimeError("Yahoo is down")
        return self.sectors[symbol]


@pytest.fixture
def yahoo(database_url: str, monkeypatch: pytest.MonkeyPatch) -> FakeYahoo:
    with psycopg.connect(database_url) as conn:
        conn.execute('TRUNCATE "User", "SymbolProfile" CASCADE')
        conn.execute(
            'INSERT INTO "User" ("id", "email", "passwordHash", "updatedAt") '
            "VALUES ('u', 'u@example.com', 'x', now())"
        )
        # AAPL is held twice: one request is enough.
        for i, (symbol, kind) in enumerate(
            [("AAPL", "Stock"), ("AAPL", "Stock"), ("JPM", "Stock"), ("VOO", "ETF")]
        ):
            conn.execute(
                'INSERT INTO "Asset" ("id", "userId", "name", "symbol", "type", '
                '"quantity", "avgCost", "currentPrice", "updatedAt") '
                "VALUES (%s, 'u', %s, %s, %s, 1, 1, 1, now())",
                (f"a{i}", symbol, symbol, kind),
            )
    fake = FakeYahoo()
    monkeypatch.setenv("DATABASE_URL", database_url)
    monkeypatch.setattr(price_db, "load_dotenv_files", lambda: None)
    monkeypatch.setattr(sync_profiles, "fetch_sector", fake.fetch)
    monkeypatch.setattr("sys.argv", ["sync_profiles.py", "--sleep", "0"])
    return fake


def stored(url: str) -> dict[str, str]:
    with psycopg.connect(url) as conn:
        return dict(
            conn.execute('SELECT "symbol", "sector" FROM "SymbolProfile"').fetchall()
        )


def set_age(url: str, days: int) -> None:
    moment = datetime.now(timezone.utc) - timedelta(days=days)
    with psycopg.connect(url) as conn:
        conn.execute(
            'UPDATE "SymbolProfile" SET "updatedAt" = %s',
            (sync_profiles.as_timestamp(moment),),
        )


def test_stores_each_stock_once_and_skips_etfs(
    yahoo: FakeYahoo, database_url: str
) -> None:
    sync_profiles.main()
    assert stored(database_url) == {"AAPL": "Technology", "JPM": "Financial Services"}
    assert yahoo.calls == ["AAPL", "JPM"]

    sync_profiles.main()  # nothing is missing or old, so no new request
    assert yahoo.calls == ["AAPL", "JPM"]


@pytest.mark.parametrize(("age", "refreshed"), [(89, False), (91, True)])
def test_refreshes_sectors_after_90_days(
    yahoo: FakeYahoo, database_url: str, age: int, refreshed: bool
) -> None:
    sync_profiles.main()
    set_age(database_url, age)
    yahoo.sectors["AAPL"] = "Healthcare"
    sync_profiles.main()
    assert stored(database_url)["AAPL"] == ("Healthcare" if refreshed else "Technology")


def test_one_failure_does_not_stop_the_rest_and_is_retried(
    yahoo: FakeYahoo, database_url: str
) -> None:
    yahoo.failing = {"AAPL"}
    sync_profiles.main()
    assert stored(database_url) == {"JPM": "Financial Services"}

    yahoo.failing = set()
    yahoo.calls.clear()
    sync_profiles.main()
    assert yahoo.calls == ["AAPL"]
    assert stored(database_url)["AAPL"] == "Technology"


def test_empty_answer_keeps_the_stored_sector(
    yahoo: FakeYahoo, database_url: str
) -> None:
    sync_profiles.main()
    set_age(database_url, 91)
    yahoo.sectors["AAPL"] = None
    sync_profiles.main()
    assert stored(database_url)["AAPL"] == "Technology"


def test_fails_when_every_request_failed(
    yahoo: FakeYahoo, database_url: str
) -> None:
    yahoo.failing = {"AAPL", "JPM"}
    with pytest.raises(SystemExit) as exc:
        sync_profiles.main()
    assert exc.value.code == 1
