import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from tandem.app import create_app
from tandem.db import SQLiteDatabase


@pytest.fixture
def db_conn():
    conn = sqlite3.connect(":memory:", check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    migrations_dir = Path(__file__).resolve().parents[1] / "migrations"
    for sql_file in sorted(migrations_dir.glob("*.sql")):
        conn.executescript(sql_file.read_text(encoding="utf-8"))
    yield conn
    conn.close()


@pytest.fixture
def client(db_conn):
    app = create_app(db=SQLiteDatabase(db_conn), environment="test")
    return TestClient(app)


@pytest.fixture
def prod_client(db_conn):
    app = create_app(
        db=SQLiteDatabase(db_conn),
        environment="production",
        access_aud="test-aud-123",
        access_team_domain="tandem-test.cloudflareaccess.com",
    )
    return TestClient(app)


@pytest.fixture
def auth_headers():
    def _make(email: str, name: str = "Partner") -> dict[str, str]:
        return {
            "X-Test-User-Email": email,
            "X-Test-User-Name": name,
        }

    return _make
