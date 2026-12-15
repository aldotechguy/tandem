from __future__ import annotations

import json
import re
from collections.abc import Awaitable, Callable
from typing import Any
from urllib.parse import parse_qs

MONTH_RE = re.compile(r"^\d{4}-\d{2}$")


class APIError(Exception):
    """Structured HTTP error raised by route handlers."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


class RequestContext:
    """Minimal pure-Python ASGI request wrapper."""

    def __init__(
        self,
        *,
        method: str,
        path: str,
        headers: dict[str, str],
        query: dict[str, str],
        params: dict[str, str],
        body_bytes: bytes,
    ) -> None:
        self.method = method
        self.path = path
        self.headers = headers
        self.query = query
        self.params = params
        self._body_bytes = body_bytes
        self._json_cache: dict[str, Any] | None = None

    def json(self) -> dict[str, Any]:
        if self._json_cache is None:
            if not self._body_bytes:
                self._json_cache = {}
            else:
                try:
                    parsed = json.loads(self._body_bytes.decode("utf-8"))
                except Exception as exc:
                    raise APIError(422, "Invalid JSON payload") from exc
                if not isinstance(parsed, dict):
                    raise APIError(422, "JSON body must be an object")
                self._json_cache = parsed
        return self._json_cache


class ResponsePayload:
    """Pure-Python HTTP response container."""

    def __init__(
        self,
        body: bytes,
        *,
        status_code: int = 200,
        content_type: str = "application/json; charset=utf-8",
        extra_headers: dict[str, str] | None = None,
    ) -> None:
        self.body = body
        self.status_code = status_code
        self.headers: dict[str, str] = {
            "content-type": content_type,
            "access-control-allow-origin": "*",
            "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
            "access-control-allow-headers": "*",
            **(extra_headers or {}),
        }


def json_response(data: Any, status_code: int = 200) -> ResponsePayload:
    return ResponsePayload(
        json.dumps(data).encode("utf-8"),
        status_code=status_code,
    )


def csv_response(text: str, filename: str) -> ResponsePayload:
    return ResponsePayload(
        text.encode("utf-8"),
        status_code=200,
        content_type="text/csv; charset=utf-8",
        extra_headers={"content-disposition": f'attachment; filename="{filename}"'},
    )


# --- Pure-Python Validation Helpers ---

def require_str(
    data: dict[str, Any],
    key: str,
    *,
    default: str | None = None,
    min_len: int = 0,
    max_len: int = 500,
) -> str:
    val = data.get(key, default)
    if val is None or not isinstance(val, str):
        raise APIError(422, f"{key} must be a string")
    if len(val) < min_len or len(val) > max_len:
        raise APIError(422, f"{key} length must be between {min_len} and {max_len}")
    return val


def optional_str(
    data: dict[str, Any],
    key: str,
    *,
    max_len: int = 500,
) -> str | None:
    val = data.get(key)
    if val is None:
        return None
    if not isinstance(val, str) or len(val) > max_len:
        raise APIError(422, f"{key} must be a string <= {max_len} chars")
    return val


def require_int(
    data: dict[str, Any],
    key: str,
    *,
    default: int | None = None,
    min_val: int | None = None,
    gt_val: int | None = None,
    max_val: int | None = None,
) -> int:
    val = data.get(key, default)
    if val is None or isinstance(val, bool) or not isinstance(val, int):
        raise APIError(422, f"{key} must be an integer")
    if min_val is not None and val < min_val:
        raise APIError(422, f"{key} must be >= {min_val}")
    if gt_val is not None and val <= gt_val:
        raise APIError(422, f"{key} must be > {gt_val}")
    if max_val is not None and val > max_val:
        raise APIError(422, f"{key} must be <= {max_val}")
    return val


def require_float(
    data: dict[str, Any],
    key: str,
    *,
    default: float | None = None,
    min_val: float | None = None,
    max_val: float | None = None,
) -> float:
    val = data.get(key, default)
    if val is None or isinstance(val, bool) or not isinstance(val, (int, float)):
        raise APIError(422, f"{key} must be a number")
    fval = float(val)
    if min_val is not None and fval < min_val:
        raise APIError(422, f"{key} must be >= {min_val}")
    if max_val is not None and fval > max_val:
        raise APIError(422, f"{key} must be <= {max_val}")
    return fval


def require_bool(data: dict[str, Any], key: str, *, default: bool = False) -> bool:
    val = data.get(key, default)
    if not isinstance(val, bool):
        raise APIError(422, f"{key} must be a boolean")
    return val


def require_enum(
    data: dict[str, Any],
    key: str,
    allowed: set[str],
    *,
    default: str | None = None,
) -> str:
    val = data.get(key, default)
    if not isinstance(val, str) or val not in allowed:
        raise APIError(422, f"{key} must be one of {sorted(allowed)}")
    return val


def require_month_key(data: dict[str, Any], key: str = "month_key") -> str:
    val = require_str(data, key, min_len=7, max_len=7)
    if not MONTH_RE.match(val):
        raise APIError(422, f"{key} must match YYYY-MM")
    return val


def require_str_list(data: dict[str, Any], key: str) -> list[str]:
    val = data.get(key)
    if not isinstance(val, list) or not all(isinstance(item, str) for item in val):
        raise APIError(422, f"{key} must be a list of strings")
    return val


Handler = Callable[[RequestContext], Awaitable[ResponsePayload]]


class ASGIApp:
    """Zero-dependency pure-Python ASGI 3.0 router."""

    def __init__(self) -> None:
        self._routes: list[tuple[str, re.Pattern[str], Handler]] = []

    def add_route(self, method: str, path_pattern: str, handler: Handler) -> None:
        regex_str = "^" + re.sub(r"\{([a-zA-Z_][a-zA-Z0-9_]*)\}", r"(?P<\1>[^/]+)", path_pattern)
        self._routes.append((method.upper(), re.compile(regex_str + "$"), handler))

    async def __call__(self, scope: dict[str, Any], receive: Any, send: Any) -> None:
        if scope["type"] != "http":
            return

        method = scope.get("method", "GET").upper()
        path = scope.get("path", "/")

        if method == "OPTIONS":
            resp = ResponsePayload(b"", status_code=204)
            await self._send_response(send, resp)
            return

        raw_headers = scope.get("headers") or []
        headers = {
            k.decode("latin-1").lower(): v.decode("latin-1") for k, v in raw_headers
        }
        qs_bytes = scope.get("query_string") or b""
        parsed_qs = parse_qs(qs_bytes.decode("utf-8"), keep_blank_values=True)
        query = {k: v[0] for k, v in parsed_qs.items() if v}

        body_chunks: list[bytes] = []
        while True:
            event = await receive()
            if event["type"] == "http.request":
                body_chunks.append(event.get("body", b""))
                if not event.get("more_body", False):
                    break
            elif event["type"] == "http.disconnect":
                break
        body_bytes = b"".join(body_chunks)

        try:
            resp = await self._dispatch(method, path, headers, query, body_bytes)
        except APIError as exc:
            resp = json_response({"detail": exc.detail}, status_code=exc.status_code)
        except Exception as exc:
            resp = json_response({"detail": f"Internal error: {exc}"}, status_code=500)

        await self._send_response(send, resp)

    async def _dispatch(
        self,
        method: str,
        path: str,
        headers: dict[str, str],
        query: dict[str, str],
        body_bytes: bytes,
    ) -> ResponsePayload:
        for route_method, pattern, handler in self._routes:
            if route_method != method:
                continue
            match = pattern.match(path)
            if match:
                ctx = RequestContext(
                    method=method,
                    path=path,
                    headers=headers,
                    query=query,
                    params=match.groupdict(),
                    body_bytes=body_bytes,
                )
                return await handler(ctx)
        return json_response({"detail": "Not found"}, status_code=404)

    async def _send_response(self, send: Any, resp: ResponsePayload) -> None:
        raw_headers = [
            (k.encode("latin-1"), v.encode("latin-1")) for k, v in resp.headers.items()
        ]
        await send({
            "type": "http.response.start",
            "status": resp.status_code,
            "headers": raw_headers,
        })
        await send({
            "type": "http.response.body",
            "body": resp.body,
        })
