from __future__ import annotations

import json
import traceback
from typing import Any

from workers import Response, WorkerEntrypoint


class Default(WorkerEntrypoint):
    """Cloudflare Python Worker entrypoint."""

    async def fetch(self, request: Any) -> Any:
        url = str(request.url)
        path = "/" + url.split("://", 1)[1].split("/", 1)[1] if "://" in url else url
        if not path.startswith("/api/"):
            return await self.env.ASSETS.fetch(request)

        try:
            # Lazy-import inside fetch() because FastAPI/OpenTelemetry calls uuid4()
            # at import time, which Cloudflare Workers forbids during top-level startup.
            from workers import asgi

            from tandem.app import create_app
            from tandem.db import D1Database

            d1 = getattr(self.env, "tandem_db", None) or getattr(self.env, "DB", None)
            app = create_app(
                db=D1Database(d1),
                environment=getattr(self.env, "ENVIRONMENT", "production"),
                access_aud=getattr(self.env, "ACCESS_AUD", ""),
                access_team_domain=getattr(self.env, "ACCESS_TEAM_DOMAIN", ""),
            )
            return await asgi.fetch(app, request, self.env)
        except Exception as exc:
            body = json.dumps({
                "error": str(exc),
                "type": type(exc).__name__,
                "traceback": traceback.format_exc(),
            })
            return Response(
                body,
                status=500,
                headers={"content-type": "application/json"},
            )
