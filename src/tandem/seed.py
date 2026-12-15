from __future__ import annotations

import uuid
from datetime import UTC, datetime

from tandem.db import Database

# Reference baseline: ₦850,000 monthly pool -> ₦725,000 seeded packs (~85.3%), ₦125,000 unassigned
BASELINE_POOL_CENTS = 85_000_000

DEFAULT_BUDGET_TEMPLATES = [
    ("Groceries & Food", "needs", 18_000_000),
    ("Power & Fuel", "needs", 12_000_000),
    ("Data & Telecoms", "needs", 4_500_000),
    ("Dining & Dates", "wants", 8_000_000),
    ("Annual Rent Reserve", "future", 20_000_000),
    ("Ajo / Thrift Savings", "future", 10_000_000),
]


async def seed_space_defaults(
    db: Database,
    space_id: str,
    currency: str,
    monthly_pool_target_cents: int = BASELINE_POOL_CENTS,
) -> None:
    """Seed Nigeria-ready categories scaled to the user's pool target and Shared Pool account."""
    now = datetime.now(UTC).isoformat()
    await db.execute(
        """
        INSERT INTO accounts (
            id, space_id, name, type, currency, owner_uid, is_shared, balance_cents, updated_at
        ) VALUES (?, ?, ?, 'checking', ?, NULL, 1, 0, ?)
        """,
        (str(uuid.uuid4()), space_id, f"Shared Pool ({currency})", currency, now),
    )

    scale = (
        monthly_pool_target_cents / BASELINE_POOL_CENTS
        if monthly_pool_target_cents > 0
        else 0.0
    )
    for idx, (name, bucket, base_cap_cents) in enumerate(DEFAULT_BUDGET_TEMPLATES):
        cap_cents = (
            base_cap_cents
            if monthly_pool_target_cents == BASELINE_POOL_CENTS
            else round(base_cap_cents * scale)
        )
        await db.execute(
            """
            INSERT INTO budgets (
                id, space_id, name, bucket, monthly_cap_cents,
                is_allowance, sort_order, is_archived
            ) VALUES (?, ?, ?, ?, ?, 0, ?, 0)
            """,
            (str(uuid.uuid4()), space_id, name, bucket, cap_cents, idx),
        )


async def ensure_partner_wallet(
    db: Database,
    space_id: str,
    user_id: str,
    display_name: str,
    currency: str,
) -> dict:
    """Ensure a partner has a personal wallet account in the space."""
    existing = await db.fetch_one(
        "SELECT * FROM accounts WHERE space_id = ? AND owner_uid = ? AND is_shared = 0",
        (space_id, user_id),
    )
    if existing is not None:
        return existing
    acct_id = str(uuid.uuid4())
    now = datetime.now(UTC).isoformat()
    await db.execute(
        """
        INSERT INTO accounts (
            id, space_id, name, type, currency, owner_uid, is_shared, balance_cents, updated_at
        ) VALUES (?, ?, ?, 'wallet', ?, ?, 0, 0, ?)
        """,
        (acct_id, space_id, f"{display_name}'s Wallet ({currency})", currency, user_id, now),
    )
    created = await db.fetch_one("SELECT * FROM accounts WHERE id = ?", (acct_id,))
    assert created is not None
    return created
