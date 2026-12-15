from __future__ import annotations

import uuid
from datetime import UTC, datetime

from tandem.db import Database

DEFAULT_BUDGET_TEMPLATES = [
    ("Groceries & Food", "needs", 18_000_000),
    ("Power & Fuel", "needs", 12_000_000),
    ("Data & Telecoms", "needs", 4_500_000),
    ("Dining & Dates", "wants", 8_000_000),
    ("Annual Rent Reserve", "future", 20_000_000),
    ("Ajo / Thrift Savings", "future", 10_000_000),
]


async def seed_space_defaults(db: Database, space_id: str, currency: str) -> None:
    """Seed Nigeria-ready default categories and Shared Pool account for a new space."""
    now = datetime.now(UTC).isoformat()
    await db.execute(
        """
        INSERT INTO accounts (
            id, space_id, name, type, currency, owner_uid, is_shared, balance_cents, updated_at
        ) VALUES (?, ?, ?, 'checking', ?, NULL, 1, 0, ?)
        """,
        (str(uuid.uuid4()), space_id, f"Shared Pool ({currency})", currency, now),
    )

    for idx, (name, bucket, cap_cents) in enumerate(DEFAULT_BUDGET_TEMPLATES):
        await db.execute(
            """
            INSERT INTO budgets (
                id, space_id, name, bucket, monthly_cap_cents,
                is_allowance, sort_order, is_archived
            ) VALUES (?, ?, ?, ?, ?, 0, ?, 0)
            """,
            (str(uuid.uuid4()), space_id, name, bucket, cap_cents, idx),
        )
