import asyncio
import struct

import pytest

from tandem.db import SQLiteDatabase
from tandem.webpush import (
    b64url_encode,
    build_aes128gcm_header,
    build_vapid_claims,
    build_vapid_jwk,
    dispatch_push_to_user,
    endpoint_audience,
)


class TestWebPushHelpers:
    def test_endpoint_audience_and_claims(self):
        endpoint = "https://fcm.googleapis.com/fcm/send/abc123"
        assert endpoint_audience(endpoint) == "https://fcm.googleapis.com"
        claims = build_vapid_claims(endpoint, "mailto:test@tandem.app", now_ts=1_700_000_000)
        assert claims == {
            "aud": "https://fcm.googleapis.com",
            "exp": 1_700_043_200,
            "sub": "mailto:test@tandem.app",
        }

    def test_build_vapid_jwk_validates_lengths(self):
        pub_raw = b"\x04" + (b"\x11" * 32) + (b"\x22" * 32)
        priv_raw = b"\x33" * 32
        jwk = build_vapid_jwk(b64url_encode(pub_raw), b64url_encode(priv_raw))
        assert jwk["kty"] == "EC"
        assert jwk["crv"] == "P-256"
        assert jwk["x"] == b64url_encode(b"\x11" * 32)
        assert jwk["y"] == b64url_encode(b"\x22" * 32)

        with pytest.raises(ValueError):
            build_vapid_jwk(b64url_encode(b"\x04" + b"\x00" * 10), b64url_encode(priv_raw))

    def test_build_aes128gcm_header_layout(self):
        salt = b"\xaa" * 16
        server_pub = b"\x04" + b"\xbb" * 64
        hdr = build_aes128gcm_header(salt, server_pub)
        assert len(hdr) == 16 + 4 + 1 + 65
        assert hdr[:16] == salt
        rs, idlen = struct.unpack(">IB", hdr[16:21])
        assert rs == 4096
        assert idlen == 65
        assert hdr[21:] == server_pub

    def test_dispatch_push_sends_and_prunes_expired_subscriptions(self, db_conn):
        db = SQLiteDatabase(db_conn)

        async def _run():
            await db.execute(
                "INSERT INTO users (id, email, display_name, created_at) "
                "VALUES ('u1', 'ada@tandem.app', 'Ada', '2026-12-22T00:00:00Z')"
            )
            await db.execute(
                "INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at) "
                "VALUES ('s1', 'u1', 'https://push.example/ok', 'p1', 'a1', '2026-12-22T00:00:00Z')"
            )
            await db.execute(
                "INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at) "
                "VALUES ('s2', 'u1', 'https://push.example/gone', 'p2', 'a2', "
                "'2026-12-22T00:00:00Z')"
            )

            async def fake_sender(**kwargs):
                return 410 if "gone" in kwargs["subscription"]["endpoint"] else 201

            stats = await dispatch_push_to_user(
                db,
                user_id="u1",
                title="Daily Reminder",
                body="Log today's spend!",
                vapid_public_key="pub",
                vapid_private_key="priv",
                sender=fake_sender,
            )
            assert stats == {"sent": 1, "pruned": 1, "failed": 0}
            remaining = await db.fetch_all("SELECT id FROM push_subscriptions WHERE user_id = 'u1'")
            assert [r["id"] for r in remaining] == ["s1"]

        asyncio.run(_run())
