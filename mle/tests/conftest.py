"""Fixtures shared by the tests that need a real Postgres."""

from __future__ import annotations
import os
import secrets
from collections.abc import Iterator
from pathlib import Path

import psycopg
import pytest
from psycopg.conninfo import make_conninfo

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")
MIGRATIONS = Path(__file__).resolve().parents[2] / "frontend/prisma/migrations"


@pytest.fixture(scope="module")
def database_url() -> Iterator[str]:
    """URL of an empty database with all Prisma migrations applied.

    Set TEST_DATABASE_URL to run the tests that use it. A temporary database is created
    and dropped, and DATABASE_URL is never used, so real data cannot be touched.
    """
    if not TEST_DATABASE_URL:
        pytest.skip("TEST_DATABASE_URL is not set")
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
