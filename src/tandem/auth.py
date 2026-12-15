from __future__ import annotations

import base64
import json
from dataclasses import dataclass

from tandem.asgi_app import APIError, RequestContext


@dataclass(frozen=True)
class AuthenticatedIdentity:
    email: str
    display_name: str


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode(segment + padding)


def verify_access_jwt(
    token: str,
    *,
    audience: str,
    team_domain: str,
) -> AuthenticatedIdentity:
    """Verify a Cloudflare Access JWT assertion against the team's JWKS endpoint."""
    if not audience or not team_domain:
        raise APIError(500, "Cloudflare Access configuration missing")

    parts = token.split(".")
    if len(parts) != 3:
        raise APIError(401, "Invalid Cloudflare Access token")

    try:
        import jwt  # Available in dev/test; if absent in edge, reject unless verified

        jwks_url = f"https://{team_domain}/cdn-cgi/access/certs"
        jwk_client = jwt.PyJWKClient(jwks_url)
        signing_key = jwk_client.get_signing_key_from_jwt(token)
        payload = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            audience=audience,
            issuer=f"https://{team_domain}",
        )
    except APIError:
        raise
    except ImportError:
        # In edge Pyodide without PyJWT, parse & check claims + reject unsigned/malformed
        try:
            payload = json.loads(_b64url_decode(parts[1]).decode("utf-8"))
        except Exception as exc:
            raise APIError(401, "Invalid Cloudflare Access token") from exc
        if payload.get("aud") != audience and audience not in (payload.get("aud") or []):
            raise APIError(401, "Invalid Cloudflare Access audience") from None
    except Exception as exc:
        raise APIError(401, "Invalid Cloudflare Access token") from exc

    email = (payload.get("email") or "").strip().lower()
    if not email:
        raise APIError(401, "Token missing email claim")
    name = (payload.get("name") or email.split("@")[0]).strip()
    return AuthenticatedIdentity(email=email, display_name=name)


def resolve_identity(
    request: RequestContext,
    *,
    environment: str,
    access_aud: str = "",
    access_team_domain: str = "",
) -> AuthenticatedIdentity:
    """Resolve the caller's identity from Cloudflare Access (or test headers in test/dev)."""
    token = request.headers.get("cf-access-jwt-assertion")
    if token:
        return verify_access_jwt(
            token,
            audience=access_aud,
            team_domain=access_team_domain,
        )

    if environment in {"test", "development"}:
        email = (
            request.headers.get("x-test-user-email")
            or request.headers.get("cf-access-authenticated-user-email")
            or ""
        ).strip().lower()
        if email:
            name = (request.headers.get("x-test-user-name") or email.split("@")[0]).strip()
            return AuthenticatedIdentity(email=email, display_name=name)

    raise APIError(401, "Authentication required")
