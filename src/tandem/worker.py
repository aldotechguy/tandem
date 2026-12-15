from __future__ import annotations

from typing import Any

from tandem.app import create_app
from tandem.db import D1Database


async def on_fetch(request: Any, env: Any) -> Any:
    """Cloudflare Python Worker fetch entrypoint."""
    url = str(request.url)
    path = "/" + url.split("://", 1)[1].split("/", 1)[1] if "://" in url else url
    if not path.startswith("/api/"):
        return await env.ASSETS.fetch(request)

    import asgi  # Provided by Cloudflare Python Workers runtime

    app = create_app(
        db=D1Database(env.DB),
        environment=getattr(env, "ENVIRONMENT", "production"),
        access_aud=getattr(env, "ACCESS_AUD", ""),
        access_team_domain=getattr(env, "ACCESS_TEAM_DOMAIN", ""),
    )
    return await asgi.fetch(app, request, env)
