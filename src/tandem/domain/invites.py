from __future__ import annotations

import secrets
from datetime import UTC, datetime, timedelta

# Unambiguous uppercase alphabet (excludes 0, O, 1, I, L)
INVITE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
INVITE_CODE_LENGTH = 8
DEFAULT_INVITE_TTL_DAYS = 7


def generate_invite_code() -> str:
    """Generate a cryptographically random 8-character invite code."""
    return "".join(secrets.choice(INVITE_ALPHABET) for _ in range(INVITE_CODE_LENGTH))


def normalize_invite_code(raw_code: str) -> str:
    """Normalize whitespace/hyphens and validate an 8-character invite code."""
    cleaned = raw_code.strip().replace("-", "").replace(" ", "").upper()
    if len(cleaned) != INVITE_CODE_LENGTH or any(ch not in INVITE_ALPHABET for ch in cleaned):
        raise ValueError("Invalid invite code format")
    return cleaned


def default_invite_expiry(now: datetime | None = None) -> str:
    """Return an ISO-8601 UTC timestamp for default invite expiration."""
    base = now or datetime.now(UTC)
    return (base + timedelta(days=DEFAULT_INVITE_TTL_DAYS)).isoformat()


def is_invite_expired(expires_at_iso: str, now: datetime | None = None) -> bool:
    """Check whether an ISO-8601 expiration timestamp has passed."""
    current = now or datetime.now(UTC)
    expires_at = datetime.fromisoformat(expires_at_iso)
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    return current >= expires_at
