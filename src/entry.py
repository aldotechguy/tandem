from __future__ import annotations

import json
import traceback
from typing import Any

from workers import Response, WorkerEntrypoint, asgi

from tandem.app import create_app, run_scheduled_notifications
from tandem.db import D1Database


class Default(WorkerEntrypoint):
    """Cloudflare Python Worker entrypoint (zero-dependency pure Python ASGI)."""

    async def scheduled(self, controller: Any, env: Any, ctx: Any) -> None:
        del controller, ctx
        d1 = getattr(env, "tandem_db", None) or getattr(env, "DB", None)
        if d1 is not None:
            await run_scheduled_notifications(
                D1Database(d1),
                vapid_public_key=getattr(env, "VAPID_PUBLIC_KEY", ""),
                vapid_private_key=getattr(env, "VAPID_PRIVATE_KEY", ""),
                vapid_subject=getattr(env, "VAPID_SUBJECT", "mailto:notifications@tandem.app"),
            )

    async def fetch(self, request: Any) -> Any:
        url = str(request.url)
        path = "/" + url.split("://", 1)[1].split("/", 1)[1] if "://" in url else url
        if not path.startswith("/api/"):
            return await self.env.ASSETS.fetch(request)

        try:
            d1 = getattr(self.env, "tandem_db", None) or getattr(self.env, "DB", None)
            r2 = getattr(self.env, "RECEIPTS_BUCKET", None)
            app = create_app(
                db=D1Database(d1),
                environment=getattr(self.env, "ENVIRONMENT", "production"),
                access_aud=getattr(self.env, "ACCESS_AUD", ""),
                access_team_domain=getattr(self.env, "ACCESS_TEAM_DOMAIN", ""),
                vapid_public_key=getattr(self.env, "VAPID_PUBLIC_KEY", ""),
                receipts_bucket=r2,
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
