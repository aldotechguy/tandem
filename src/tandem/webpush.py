from __future__ import annotations

import base64
import json
import struct
import time
from collections.abc import Awaitable, Callable
from urllib.parse import urlparse

from tandem.db import Database


def b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def b64url_decode(value: str) -> bytes:
    cleaned = value.strip()
    padding = "=" * ((4 - len(cleaned) % 4) % 4)
    return base64.urlsafe_b64decode(cleaned + padding)


def endpoint_audience(endpoint: str) -> str:
    parsed = urlparse(endpoint)
    if not parsed.scheme or not parsed.netloc:
        raise ValueError("Invalid push endpoint URL")
    return f"{parsed.scheme}://{parsed.netloc}"


def build_vapid_claims(endpoint: str, subject: str, *, now_ts: int | None = None) -> dict:
    ts = int(time.time()) if now_ts is None else now_ts
    return {
        "aud": endpoint_audience(endpoint),
        "exp": ts + 12 * 3600,
        "sub": subject,
    }


def build_vapid_jwk(vapid_public_key: str, vapid_private_key: str) -> dict[str, str | bool]:
    """Build a P-256 ECDSA private JWK from raw base64url VAPID keys."""
    pub = b64url_decode(vapid_public_key)
    if len(pub) != 65 or pub[0] != 0x04:
        raise ValueError("VAPID_PUBLIC_KEY must be a 65-byte uncompressed P-256 point")
    x = b64url_encode(pub[1:33])
    y = b64url_encode(pub[33:65])
    d = vapid_private_key.strip()
    if len(b64url_decode(d)) != 32:
        raise ValueError("VAPID_PRIVATE_KEY must be a 32-byte P-256 scalar")
    return {
        "kty": "EC",
        "crv": "P-256",
        "x": x,
        "y": y,
        "d": d,
        "ext": True,
    }


def build_aes128gcm_header(salt: bytes, server_public_key: bytes, rs: int = 4096) -> bytes:
    """Build the RFC 8188 / RFC 8291 content coding header."""
    if len(salt) != 16:
        raise ValueError("salt must be 16 bytes")
    if len(server_public_key) != 65:
        raise ValueError("server_public_key must be 65 bytes uncompressed")
    return salt + struct.pack(">IB", rs, len(server_public_key)) + server_public_key


def _to_js_bytes(raw: bytes):
    from js import Uint8Array  # type: ignore[import-not-found]

    arr = Uint8Array.new(len(raw))
    arr.assign(raw)
    return arr


def _from_js_buffer(buf) -> bytes:
    from js import Uint8Array  # type: ignore[import-not-found]

    return bytes(Uint8Array.new(buf).to_py())


async def _hkdf_derive(salt: bytes, ikm: bytes, info: bytes, length_bytes: int) -> bytes:
    from js import Object, crypto  # type: ignore[import-not-found]
    from pyodide.ffi import to_js  # type: ignore[import-not-found]

    base_key = await crypto.subtle.importKey(
        "raw",
        _to_js_bytes(ikm),
        "HKDF",
        False,
        to_js(["deriveBits"]),
    )
    params = to_js(
        {
            "name": "HKDF",
            "hash": "SHA-256",
            "salt": _to_js_bytes(salt),
            "info": _to_js_bytes(info),
        },
        dict_converter=Object.fromEntries,
    )
    derived = await crypto.subtle.deriveBits(params, base_key, length_bytes * 8)
    return _from_js_buffer(derived)


async def send_web_push_worker(
    *,
    subscription: dict,
    payload: dict,
    vapid_public_key: str,
    vapid_private_key: str,
    vapid_subject: str = "mailto:notifications@tandem.app",
) -> int:
    """Send an RFC 8291 encrypted Web Push notification using Cloudflare Workers Web Crypto."""
    from js import Headers, Object, Uint8Array, crypto, fetch  # type: ignore[import-not-found]
    from pyodide.ffi import to_js  # type: ignore[import-not-found]

    endpoint = str(subscription["endpoint"])
    ua_public = b64url_decode(str(subscription["p256dh"]))
    auth_secret = b64url_decode(str(subscription["auth"]))

    # 1. VAPID ES256 JWT
    header_b64 = b64url_encode(json.dumps({"typ": "JWT", "alg": "ES256"}).encode("utf-8"))
    claims_b64 = b64url_encode(
        json.dumps(build_vapid_claims(endpoint, vapid_subject)).encode("utf-8")
    )
    signing_input = f"{header_b64}.{claims_b64}".encode("ascii")

    jwk = build_vapid_jwk(vapid_public_key, vapid_private_key)
    vapid_key = await crypto.subtle.importKey(
        "jwk",
        to_js(jwk, dict_converter=Object.fromEntries),
        to_js({"name": "ECDSA", "namedCurve": "P-256"}, dict_converter=Object.fromEntries),
        False,
        to_js(["sign"]),
    )
    sig_buf = await crypto.subtle.sign(
        to_js({"name": "ECDSA", "hash": "SHA-256"}, dict_converter=Object.fromEntries),
        vapid_key,
        _to_js_bytes(signing_input),
    )
    jwt_token = f"{header_b64}.{claims_b64}.{b64url_encode(_from_js_buffer(sig_buf))}"

    # 2. RFC 8291 aes128gcm payload encryption
    as_pair = await crypto.subtle.generateKey(
        to_js({"name": "ECDH", "namedCurve": "P-256"}, dict_converter=Object.fromEntries),
        True,
        to_js(["deriveBits"]),
    )
    as_public = _from_js_buffer(await crypto.subtle.exportKey("raw", as_pair.publicKey))
    ua_key = await crypto.subtle.importKey(
        "raw",
        _to_js_bytes(ua_public),
        to_js({"name": "ECDH", "namedCurve": "P-256"}, dict_converter=Object.fromEntries),
        False,
        to_js([]),
    )
    ecdh_secret = _from_js_buffer(
        await crypto.subtle.deriveBits(
            to_js({"name": "ECDH", "public": ua_key}, dict_converter=Object.fromEntries),
            as_pair.privateKey,
            256,
        )
    )

    salt_arr = Uint8Array.new(16)
    crypto.getRandomValues(salt_arr)
    salt = bytes(salt_arr.to_py())

    ikm_info = b"WebPush: info\x00" + ua_public + as_public
    ikm = await _hkdf_derive(auth_secret, ecdh_secret, ikm_info, 32)
    cek = await _hkdf_derive(salt, ikm, b"Content-Encoding: aes128gcm\x00", 16)
    nonce = await _hkdf_derive(salt, ikm, b"Content-Encoding: nonce\x00", 12)

    aes_key = await crypto.subtle.importKey(
        "raw",
        _to_js_bytes(cek),
        to_js({"name": "AES-GCM"}, dict_converter=Object.fromEntries),
        False,
        to_js(["encrypt"]),
    )
    padded_plaintext = json.dumps(payload).encode("utf-8") + b"\x02"
    ciphertext = _from_js_buffer(
        await crypto.subtle.encrypt(
            to_js(
                {"name": "AES-GCM", "iv": _to_js_bytes(nonce)},
                dict_converter=Object.fromEntries,
            ),
            aes_key,
            _to_js_bytes(padded_plaintext),
        )
    )
    body = build_aes128gcm_header(salt, as_public) + ciphertext

    headers = Headers.new()
    headers.set("Authorization", f"vapid t={jwt_token}, k={vapid_public_key.strip()}")
    headers.set("Content-Encoding", "aes128gcm")
    headers.set("Content-Type", "application/octet-stream")
    headers.set("TTL", "86400")

    init = to_js(
        {"method": "POST", "headers": headers, "body": _to_js_bytes(body)},
        dict_converter=Object.fromEntries,
    )
    resp = await fetch(endpoint, init)
    return int(resp.status)


PushSender = Callable[..., Awaitable[int]]


async def dispatch_push_to_user(
    db: Database,
    *,
    user_id: str,
    title: str,
    body: str,
    url: str = "/",
    vapid_public_key: str = "",
    vapid_private_key: str = "",
    vapid_subject: str = "mailto:notifications@tandem.app",
    sender: PushSender | None = None,
) -> dict[str, int]:
    """Send push payloads to all active subscriptions for a user, pruning 404/410 rows."""
    stats = {"sent": 0, "pruned": 0, "failed": 0}
    if not vapid_public_key or not vapid_private_key:
        return stats
    subs = await db.fetch_all(
        "SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?",
        (user_id,),
    )
    if not subs:
        return stats

    send_fn = sender or send_web_push_worker
    payload = {"title": title, "body": body, "url": url}
    for sub in subs:
        try:
            status = await send_fn(
                subscription=sub,
                payload=payload,
                vapid_public_key=vapid_public_key,
                vapid_private_key=vapid_private_key,
                vapid_subject=vapid_subject,
            )
            if status in (404, 410):
                await db.execute("DELETE FROM push_subscriptions WHERE id = ?", (sub["id"],))
                stats["pruned"] += 1
            elif 200 <= status < 300:
                stats["sent"] += 1
            else:
                stats["failed"] += 1
        except Exception:
            stats["failed"] += 1
    return stats
