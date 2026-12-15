from __future__ import annotations

import sqlite3
from typing import Any, Protocol


class Database(Protocol):
    """Unified async database interface for Cloudflare D1 and local SQLite."""

    async def fetch_one(
        self, query: str, params: tuple[Any, ...] = ()
    ) -> dict[str, Any] | None: ...

    async def fetch_all(self, query: str, params: tuple[Any, ...] = ()) -> list[dict[str, Any]]: ...

    async def execute(self, query: str, params: tuple[Any, ...] = ()) -> None: ...


class SQLiteDatabase:
    """SQLite adapter used in local development, integration, and security tests."""

    def __init__(self, conn: sqlite3.Connection) -> None:
        self._conn = conn

    async def fetch_one(self, query: str, params: tuple[Any, ...] = ()) -> dict[str, Any] | None:
        cur = self._conn.execute(query, params)
        row = cur.fetchone()
        return dict(row) if row is not None else None

    async def fetch_all(self, query: str, params: tuple[Any, ...] = ()) -> list[dict[str, Any]]:
        cur = self._conn.execute(query, params)
        return [dict(r) for r in cur.fetchall()]

    async def execute(self, query: str, params: tuple[Any, ...] = ()) -> None:
        self._conn.execute(query, params)
        self._conn.commit()


class D1Database:
    """Cloudflare D1 binding adapter for Python Workers."""

    def __init__(self, d1_binding: Any) -> None:
        self._db = d1_binding

    async def fetch_one(self, query: str, params: tuple[Any, ...] = ()) -> dict[str, Any] | None:
        stmt = self._db.prepare(query).bind(*params)
        row = await stmt.first()
        if row is None:
            return None
        return row.to_py() if hasattr(row, "to_py") else dict(row)

    async def fetch_all(self, query: str, params: tuple[Any, ...] = ()) -> list[dict[str, Any]]:
        stmt = self._db.prepare(query).bind(*params)
        res = await stmt.all()
        results = res.results if hasattr(res, "results") else res.get("results", [])
        return [r.to_py() if hasattr(r, "to_py") else dict(r) for r in results]

    async def execute(self, query: str, params: tuple[Any, ...] = ()) -> None:
        stmt = self._db.prepare(query).bind(*params)
        await stmt.run()
