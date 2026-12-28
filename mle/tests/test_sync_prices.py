"""Unit tests for sync_prices target resolution (no network / DB)."""

from __future__ import annotations
import pytest
from unittest.mock import patch
from sync_prices import BACKFILL_PERIOD, MIN_HISTORY_BARS, main, period_for, resolve_targets


def test_resolve_targets_from_cli_list() -> None:
    assert resolve_targets("tsla, AAPL,,nvda") == [
        "TSLA",
        "AAPL",
        "NVDA",
    ]


def test_resolve_targets_from_portfolio() -> None:
    with patch(
        "sync_prices.load_portfolio_symbols",
        return_value=["AAPL", "VOO"],
    ):
        assert resolve_targets(None) == ["AAPL", "VOO"]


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
        patch("sync_prices.load_bar_counts", return_value={"AAPL": 356}),
        patch("sync_prices.fetch_daily_rows", return_value=[{}]) as fetch,
        patch("sync_prices.upsert_rows", return_value=1),
    ):
        main()

    assert [call.args for call in fetch.call_args_list] == [
        ("AAPL", "5d"),
        ("TMUS", BACKFILL_PERIOD),
    ]
