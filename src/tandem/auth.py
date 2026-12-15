from __future__ import annotations

from dataclasses import dataclass

import jwt
from fastapi import HTTPException, Request, status


@dataclass(frozen=True)
class AuthenticatedIdentity:
    email: str
    display_name: str


def verify_access_jwt(
    token: str,
    *,
    audience: str,
    team_domain: str,
) -> AuthenticatedIdentity:
    """Verify a Cloudflare Access JWT assertion against the team's JWKS endpoint."""
    if not audience or not team_domain:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Cloudflare Access configuration missing",
        )
    jwks_url = f"https://{team_domain}/cdn-cgi/access/certs"
    try:
        jwk_client = jwt.PyJWKClient(jwks_url)
        signing_key = jwk_client.get_signing_key_from_jwt(token)
        payload = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            audience=audience,
            issuer=f"https://{team_domain}",
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Cloudflare Access token",
        ) from exc

    email = (payload.get("email") or "").strip().lower()
    if not email:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token missing email claim",
        )
    name = (payload.get("name") or email.split("@")[0]).strip()
    return AuthenticatedIdentity(email=email, display_name=name)


def resolve_identity(
    request: Request,
    *,
    environment: str,
    access_aud: str = "",
    access_team_domain: str = "",
) -> AuthenticatedIdentity:
    """Resolve the caller's identity from Cloudflare Access (or test headers in test/dev)."""
    token = request.headers.get("Cf-Access-Jwt-Assertion")
    if token:
        return verify_access_jwt(
            token,
            audience=access_aud,
            team_domain=access_team_domain,
        )

    if environment in {"test", "development"}:
        email = (
            request.headers.get("X-Test-User-Email")
            or request.headers.get("Cf-Access-Authenticated-User-Email")
            or ""
        ).strip().lower()
        if email:
            name = (request.headers.get("X-Test-User-Name") or email.split("@")[0]).strip()
            return AuthenticatedIdentity(email=email, display_name=name)

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication required",
    )
