import json
import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from tandem.auth import AuthenticatedIdentity, resolve_identity
from tandem.db import Database
from tandem.domain.currency import validate_currency
from tandem.domain.invites import (
    default_invite_expiry,
    generate_invite_code,
    is_invite_expired,
    normalize_invite_code,
)


class CreateSpaceRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    currency: str = Field(default="NGN")
    monthly_pool_target_cents: int = Field(ge=0, le=10_000_000_000_00)
    pool_role: Literal["contributor", "dependent"] = "contributor"
    monthly_contribution_target_cents: int = Field(default=0, ge=0, le=10_000_000_000_00)
    monthly_allowance_cents: int = Field(default=0, ge=0, le=10_000_000_000_00)


class JoinSpaceRequest(BaseModel):
    invite_code: str = Field(min_length=4, max_length=20)
    pool_role: Literal["contributor", "dependent"] = "dependent"
    monthly_contribution_target_cents: int = Field(default=0, ge=0, le=10_000_000_000_00)
    monthly_allowance_cents: int = Field(default=0, ge=0, le=10_000_000_000_00)


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


async def _get_or_create_user(db: Database, identity: AuthenticatedIdentity) -> dict:
    user = await db.fetch_one("SELECT * FROM users WHERE email = ?", (identity.email,))
    if user is not None:
        return user
    user_id = str(uuid.uuid4())
    now = _now_iso()
    await db.execute(
        "INSERT INTO users (id, email, display_name, active_space_id, created_at) "
        "VALUES (?, ?, ?, NULL, ?)",
        (user_id, identity.email, identity.display_name, now),
    )
    created = await db.fetch_one("SELECT * FROM users WHERE id = ?", (user_id,))
    assert created is not None
    return created


async def _space_bundle(db: Database, space_id: str) -> dict:
    space = await db.fetch_one("SELECT * FROM spaces WHERE id = ?", (space_id,))
    if space is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Space not found")
    members = await db.fetch_all(
        "SELECT * FROM members WHERE space_id = ? ORDER BY joined_at ASC",
        (space_id,),
    )
    return {"space": space, "members": members}


def create_app(
    *,
    db: Database,
    environment: str = "production",
    access_aud: str = "",
    access_team_domain: str = "",
) -> FastAPI:
    app = FastAPI(title="TanDem Mission Control API", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    async def current_user(request: Request) -> dict:
        identity = resolve_identity(
            request,
            environment=environment,
            access_aud=access_aud,
            access_team_domain=access_team_domain,
        )
        return await _get_or_create_user(db, identity)

    CurrentUser = Annotated[dict, Depends(current_user)]

    @app.get("/api/health")
    async def health() -> dict[str, str]:
        return {"status": "ok", "service": "tandem-mission-control"}

    @app.get("/api/me")
    async def get_me(user: CurrentUser) -> dict:
        return user

    @app.post("/api/spaces", status_code=status.HTTP_201_CREATED)
    async def create_space(
        payload: CreateSpaceRequest,
        user: CurrentUser,
    ) -> dict:
        try:
            currency = validate_currency(payload.currency)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        now = _now_iso()
        space_id = str(uuid.uuid4())
        invite_code = generate_invite_code()
        expires_at = default_invite_expiry()

        await db.execute(
            """
            INSERT INTO spaces (
                id, name, currency, fx_rates_json, monthly_pool_target_cents,
                invite_code, member_count, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (
                space_id,
                payload.name.strip(),
                currency,
                json.dumps({}),
                payload.monthly_pool_target_cents,
                invite_code,
                now,
                now,
            ),
        )
        await db.execute(
            """
            INSERT INTO invites (code, space_id, space_name, created_by, expires_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (invite_code, space_id, payload.name.strip(), user["id"], expires_at),
        )
        await db.execute(
            """
            INSERT INTO members (
                space_id, user_id, email, display_name, pool_role,
                monthly_contribution_target_cents, monthly_allowance_cents,
                xp_contributed, joined_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (
                space_id,
                user["id"],
                user["email"],
                user["display_name"],
                payload.pool_role,
                payload.monthly_contribution_target_cents,
                payload.monthly_allowance_cents,
                now,
            ),
        )
        await db.execute(
            "UPDATE users SET active_space_id = ? WHERE id = ?",
            (space_id, user["id"]),
        )
        return await _space_bundle(db, space_id)

    @app.post("/api/spaces/join")
    async def join_space(
        payload: JoinSpaceRequest,
        user: CurrentUser,
    ) -> dict:
        try:
            code = normalize_invite_code(payload.invite_code)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        invite = await db.fetch_one("SELECT * FROM invites WHERE code = ?", (code,))
        if invite is None:
            raise HTTPException(status_code=404, detail="Invite code not found")
        if is_invite_expired(invite["expires_at"]):
            raise HTTPException(status_code=410, detail="Invite code has expired")

        space_id = invite["space_id"]
        existing = await db.fetch_one(
            "SELECT * FROM members WHERE space_id = ? AND user_id = ?",
            (space_id, user["id"]),
        )
        if existing is not None:
            return await _space_bundle(db, space_id)

        space = await db.fetch_one("SELECT * FROM spaces WHERE id = ?", (space_id,))
        if space is None:
            raise HTTPException(status_code=404, detail="Space not found")
        if space["member_count"] >= 2:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This TanDem space already has 2 partners",
            )

        now = _now_iso()
        await db.execute(
            """
            INSERT INTO members (
                space_id, user_id, email, display_name, pool_role,
                monthly_contribution_target_cents, monthly_allowance_cents,
                xp_contributed, joined_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (
                space_id,
                user["id"],
                user["email"],
                user["display_name"],
                payload.pool_role,
                payload.monthly_contribution_target_cents,
                payload.monthly_allowance_cents,
                now,
            ),
        )
        await db.execute(
            "UPDATE spaces SET member_count = member_count + 1, updated_at = ? WHERE id = ?",
            (now, space_id),
        )
        await db.execute(
            "UPDATE users SET active_space_id = ? WHERE id = ?",
            (space_id, user["id"]),
        )
        return await _space_bundle(db, space_id)

    @app.get("/api/spaces/current")
    async def get_current_space(user: CurrentUser) -> dict:
        space_id = user.get("active_space_id")
        if not space_id:
            raise HTTPException(status_code=404, detail="No active space")
        return await _space_bundle(db, space_id)

    @app.get("/api/spaces/{space_id}")
    async def get_space(space_id: str, user: CurrentUser) -> dict:
        member = await db.fetch_one(
            "SELECT * FROM members WHERE space_id = ? AND user_id = ?",
            (space_id, user["id"]),
        )
        if member is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not a member of this TanDem space",
            )
        return await _space_bundle(db, space_id)

    return app
