"""Unit tests for sync_prices target resolution (no network / DB)."""

from __future__ import annotations
import pytest
from unittest.mock import patch
from sync_prices import (
    BACKFILL_PERIOD,
    MIN_HISTORY_BARS,
    history_is_stale,
    main,
    period_for,
    resolve_targets,
)


def test_resolve_targets_from_cli_list() -> None:
    assert resolve_targets("tsla, AAPL,,nvda") == [
        "TSLA",
        "AAPL",
        "NVDA",
    ]


@pytest.mark.parametrize(
    ("held", "expected"),
    [
        (["AAPL", "VOO"], ["AAPL", "VOO", "SPY"]),
        (["AAPL", "SPY", "VOO"], ["AAPL", "SPY", "VOO"]),
    ],
)
def test_resolve_targets_adds_benchmark_to_portfolio(
    held: list[str], expected: list[str]
) -> None:
    with patch("sync_prices.load_portfolio_symbols", return_value=held):
        assert resolve_targets(None) == expected


def test_resolve_targets_exits_when_portfolio_empty() -> None:
    with patch("sync_prices.load_portfolio_symbols", return_value=[]):
        with pytest.raises(SystemExit) as exc:
            resolve_targets(None)
    assert exc.value.code == 1


@pytest.mark.parametrize(
    ("bar_count", "expected"),
    [
        (0, BACKFILL_PERIOD),  # new holding
        (MIN_HISTORY_BARS - 1, BACKFILL_PERIOD),  # return1y still not computable
        (MIN_HISTORY_BARS, "5d"),
    ],
)
def test_period_for(bar_count: int, expected: str) -> None:
    assert period_for(bar_count, "5d") == expected


def test_main_backfills_only_symbols_without_enough_history(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr("sys.argv", ["sync_prices.py", "--period", "5d", "--sleep", "0"])
    with (
        patch("sync_prices.require_database_url", return_value="postgresql://test"),
        patch("sync_prices.load_portfolio_symbols", return_value=["AAPL", "TMUS"]),
        patch("sync_prices.load_bar_counts", return_value={"AAPL": 356, "SPY": 356}),
        patch("sync_prices.load_adj_closes", return_value={"2024-01-02": 10.0, "2024-01-03": 11.0}),
        patch(
            "sync_prices.fetch_daily_rows",
            return_value=[{"date": "2024-01-02", "adjClose": 10.0}],
        ) as fetch,
        patch("sync_prices.upsert_rows", return_value=1),
    ):
        main()

    assert [call.args for call in fetch.call_args_list] == [
        ("AAPL", "5d"),
        ("TMUS", BACKFILL_PERIOD),
        ("SPY", "5d"),
    ]


FETCHED = [
    {"date": "2024-01-02", "adjClose": 10.0},
    {"date": "2024-01-03", "adjClose": 11.0},
]


@pytest.mark.parametrize(
    ("stored", "expected"),
    [
        ({"2024-01-02": 10.0, "2024-01-03": 11.0}, False),
        ({"2024-01-02": 10.0000001, "2024-01-03": 11.0}, False),  # float noise
        ({"2024-01-02": 10.0, "2024-01-03": 9.0}, False),  # newest day was not final yet
        ({"2024-01-02": 100.0, "2024-01-03": 110.0}, True),  # 10-for-1 split
        ({"2024-01-02": 10.002, "2024-01-03": 11.0}, True),  # small dividend
        ({"2024-01-02": None, "2024-01-03": 11.0}, True),
        ({}, True),  # job was down longer than the fetched window
    ],
)
def test_history_is_stale(stored: dict, expected: bool) -> None:
    assert history_is_stale(FETCHED, stored) is expected
