from datetime import UTC, datetime, timedelta

import pytest

from tandem.domain.invites import (
    INVITE_ALPHABET,
    INVITE_CODE_LENGTH,
    generate_invite_code,
    is_invite_expired,
    normalize_invite_code,
)


@pytest.mark.unit
@pytest.mark.regression
class TestInviteCodes:
    def test_generates_8_char_unambiguous_code(self):
        code = generate_invite_code()
        assert len(code) == INVITE_CODE_LENGTH == 8
        assert all(ch in INVITE_ALPHABET for ch in code)
        # Ambiguous characters (0, O, 1, I, L) should not appear
        for ambiguous in "0O1IL":
            assert ambiguous not in INVITE_ALPHABET

    def test_normalizes_lowercase_and_whitespace(self):
        assert normalize_invite_code("  ab23-cd45  ") == "AB23CD45"

    def test_rejects_invalid_length_or_chars(self):
        with pytest.raises(ValueError, match="Invalid invite code"):
            normalize_invite_code("SHORT")
        with pytest.raises(ValueError, match="Invalid invite code"):
            normalize_invite_code("ABCD123!")

    def test_invite_expiration_check(self):
        now = datetime(2026, 12, 15, 12, 0, tzinfo=UTC)
        future = (now + timedelta(days=2)).isoformat()
        past = (now - timedelta(minutes=1)).isoformat()
        assert is_invite_expired(future, now=now) is False
        assert is_invite_expired(past, now=now) is True
