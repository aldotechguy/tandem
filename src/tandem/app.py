import calendar
import csv
import io
import json
import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field

from tandem.auth import AuthenticatedIdentity, resolve_identity
from tandem.db import Database
from tandem.domain.cashflow import (
    budget_status,
    compute_bucket_ratio,
    compute_burn_rate,
    compute_safe_to_spend,
    compute_zero_based_unallocated,
)
from tandem.domain.currency import validate_currency
from tandem.domain.invites import (
    default_invite_expiry,
    generate_invite_code,
    is_invite_expired,
    normalize_invite_code,
)
from tandem.seed import seed_space_defaults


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


class CreateBudgetRequest(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    bucket: Literal["needs", "wants", "future"]
    monthly_cap_cents: int = Field(ge=0, le=10_000_000_000_00)
    is_allowance: bool = False


class CreateAccountRequest(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    type: str = Field(default="checking", max_length=30)
    currency: str = Field(default="NGN")
    is_shared: bool = True
    balance_cents: int = Field(default=0, ge=0, le=10_000_000_000_00)


class CreateTransactionRequest(BaseModel):
    type: Literal[
        "expense",
        "pool_deposit",
        "transfer",
        "debt_payment",
        "goal_contribution",
        "venture_capital",
        "venture_return",
    ]
    amount_cents: int = Field(gt=0, le=10_000_000_000_00)
    currency: str = Field(default="NGN")
    title: str = Field(min_length=1, max_length=120)
    category_id: str | None = None
    account_id: str | None = None
    paid_out_of_pocket: bool = False
    month_key: str = Field(pattern=r"^\d{4}-\d{2}$")
    occurred_at: str | None = None
    notes: str = Field(default="", max_length=500)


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
        await seed_space_defaults(db, space_id, currency)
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

    async def _require_active_space_id(user: dict) -> str:
        space_id = user.get("active_space_id")
        if not space_id:
            raise HTTPException(status_code=404, detail="No active space")
        member = await db.fetch_one(
            "SELECT * FROM members WHERE space_id = ? AND user_id = ?",
            (space_id, user["id"]),
        )
        if member is None:
            raise HTTPException(status_code=403, detail="Not a member of this space")
        return space_id

    @app.get("/api/accounts")
    async def list_accounts(user: CurrentUser) -> dict:
        space_id = await _require_active_space_id(user)
        accounts = await db.fetch_all(
            "SELECT * FROM accounts WHERE space_id = ? ORDER BY is_shared DESC, name ASC",
            (space_id,),
        )
        return {"accounts": accounts}

    @app.post("/api/accounts", status_code=status.HTTP_201_CREATED)
    async def create_account(payload: CreateAccountRequest, user: CurrentUser) -> dict:
        space_id = await _require_active_space_id(user)
        currency = validate_currency(payload.currency)
        acct_id = str(uuid.uuid4())
        now = _now_iso()
        await db.execute(
            """
            INSERT INTO accounts (
                id, space_id, name, type, currency, owner_uid, is_shared, balance_cents, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                acct_id,
                space_id,
                payload.name.strip(),
                payload.type,
                currency,
                None if payload.is_shared else user["id"],
                1 if payload.is_shared else 0,
                payload.balance_cents,
                now,
            ),
        )
        acct = await db.fetch_one("SELECT * FROM accounts WHERE id = ?", (acct_id,))
        return {"account": acct}

    @app.get("/api/budgets")
    async def list_budgets(user: CurrentUser) -> dict:
        space_id = await _require_active_space_id(user)
        budgets = await db.fetch_all(
            "SELECT * FROM budgets WHERE space_id = ? AND is_archived = 0 ORDER BY sort_order ASC",
            (space_id,),
        )
        return {"budgets": budgets}

    @app.post("/api/budgets", status_code=status.HTTP_201_CREATED)
    async def create_budget(payload: CreateBudgetRequest, user: CurrentUser) -> dict:
        space_id = await _require_active_space_id(user)
        budget_id = str(uuid.uuid4())
        await db.execute(
            """
            INSERT INTO budgets (
                id, space_id, name, bucket, monthly_cap_cents,
                is_allowance, sort_order, is_archived
            ) VALUES (?, ?, ?, ?, ?, ?, 99, 0)
            """,
            (
                budget_id,
                space_id,
                payload.name.strip(),
                payload.bucket,
                payload.monthly_cap_cents,
                1 if payload.is_allowance else 0,
            ),
        )
        budget = await db.fetch_one("SELECT * FROM budgets WHERE id = ?", (budget_id,))
        return {"budget": budget}

    @app.get("/api/transactions")
    async def list_transactions(
        user: CurrentUser,
        month: str | None = Query(default=None),
        tx_type: str | None = Query(default=None, alias="type"),
        q: str | None = Query(default=None),
    ) -> dict:
        space_id = await _require_active_space_id(user)
        clauses = ["space_id = ?"]
        params: list[object] = [space_id]
        if month:
            clauses.append("month_key = ?")
            params.append(month)
        if tx_type:
            clauses.append("type = ?")
            params.append(tx_type)
        if q:
            clauses.append("LOWER(title) LIKE ?")
            params.append(f"%{q.strip().lower()}%")
        sql = (
            f"SELECT * FROM transactions WHERE {' AND '.join(clauses)} "
            "ORDER BY occurred_at DESC, created_at DESC"
        )
        rows = await db.fetch_all(sql, tuple(params))
        return {"transactions": rows}

    @app.post("/api/transactions", status_code=status.HTTP_201_CREATED)
    async def create_transaction(payload: CreateTransactionRequest, user: CurrentUser) -> dict:
        space_id = await _require_active_space_id(user)
        currency = validate_currency(payload.currency)
        tx_id = str(uuid.uuid4())
        now = _now_iso()
        occurred_at = payload.occurred_at or now

        await db.execute(
            """
            INSERT INTO transactions (
                id, space_id, type, amount_cents, currency, title, category_id,
                actor_uid, account_id, paid_out_of_pocket, month_key, occurred_at, notes, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                tx_id,
                space_id,
                payload.type,
                payload.amount_cents,
                currency,
                payload.title.strip(),
                payload.category_id,
                user["id"],
                payload.account_id,
                1 if payload.paid_out_of_pocket else 0,
                payload.month_key,
                occurred_at,
                payload.notes,
                now,
            ),
        )

        if payload.account_id and not payload.paid_out_of_pocket:
            delta = (
                payload.amount_cents
                if payload.type in {"pool_deposit", "venture_return"}
                else -payload.amount_cents
            )
            await db.execute(
                "UPDATE accounts SET balance_cents = balance_cents + ?, updated_at = ? "
                "WHERE id = ? AND space_id = ?",
                (delta, now, payload.account_id, space_id),
            )

        tx = await db.fetch_one("SELECT * FROM transactions WHERE id = ?", (tx_id,))
        return {"transaction": tx}

    @app.get("/api/transactions/export.csv")
    async def export_transactions_csv(
        user: CurrentUser,
        month: str | None = Query(default=None),
    ) -> PlainTextResponse:
        space_id = await _require_active_space_id(user)
        if month:
            rows = await db.fetch_all(
                "SELECT * FROM transactions WHERE space_id = ? AND month_key = ? "
                "ORDER BY occurred_at DESC",
                (space_id, month),
            )
        else:
            rows = await db.fetch_all(
                "SELECT * FROM transactions WHERE space_id = ? ORDER BY occurred_at DESC",
                (space_id,),
            )

        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow([
            "id", "month_key", "occurred_at", "type", "title", "amount_cents", "currency"
        ])
        for r in rows:
            writer.writerow([
                r["id"],
                r["month_key"],
                r["occurred_at"],
                r["type"],
                r["title"],
                r["amount_cents"],
                r["currency"],
            ])
        return PlainTextResponse(
            buf.getvalue(),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="tandem-{month or "all"}.csv"'},
        )

    @app.get("/api/overview")
    async def get_overview(
        user: CurrentUser,
        month: str = Query(default_factory=lambda: datetime.now(UTC).strftime("%Y-%m")),
    ) -> dict:
        space_id = await _require_active_space_id(user)
        bundle = await _space_bundle(db, space_id)
        space = bundle["space"]
        members = bundle["members"]

        accounts = await db.fetch_all("SELECT * FROM accounts WHERE space_id = ?", (space_id,))
        budgets = await db.fetch_all(
            "SELECT * FROM budgets WHERE space_id = ? AND is_archived = 0 ORDER BY sort_order ASC",
            (space_id,),
        )
        txs = await db.fetch_all(
            "SELECT * FROM transactions WHERE space_id = ? AND month_key = ?",
            (space_id, month),
        )
        bills = await db.fetch_all("SELECT * FROM bills WHERE space_id = ?", (space_id,))
        debts = await db.fetch_all("SELECT * FROM debts WHERE space_id = ?", (space_id,))

        pool_cash_cents = sum(a["balance_cents"] for a in accounts if a["is_shared"])
        unpaid_bills_cents = sum(
            b["amount_cents"] for b in bills if b.get("last_paid_month_key") != month
        )
        debt_minimums_cents = sum(
            d["minimum_payment_cents"] for d in debts if d["current_balance_cents"] > 0
        )

        spent_by_cat: dict[str, int] = {}
        spent_cents = 0
        pool_funded_cents = 0
        funded_by_uid: dict[str, int] = {}
        for tx in txs:
            if tx["type"] == "expense":
                spent_cents += tx["amount_cents"]
                cid = tx.get("category_id")
                if cid:
                    spent_by_cat[cid] = spent_by_cat.get(cid, 0) + tx["amount_cents"]
            elif tx["type"] == "pool_deposit":
                pool_funded_cents += tx["amount_cents"]
                uid = tx["actor_uid"]
                funded_by_uid[uid] = funded_by_uid.get(uid, 0) + tx["amount_cents"]

        bucket_totals = {"needs": 0, "wants": 0, "future": 0}
        budget_items = []
        total_budget_cents = 0
        for b in budgets:
            cat_spent = spent_by_cat.get(b["id"], 0)
            total_budget_cents += b["monthly_cap_cents"]
            bucket_totals[b["bucket"]] += cat_spent
            budget_items.append({
                **b,
                "spent_cents": cat_spent,
                "status": budget_status(cat_spent, b["monthly_cap_cents"]),
            })

        year, mon = map(int, month.split("-"))
        days_in_month = calendar.monthrange(year, mon)[1]
        today = datetime.now(UTC)
        day_of_month = today.day if (today.year == year and today.month == mon) else days_in_month

        safe_to_spend_cents = compute_safe_to_spend(
            pool_cash_cents=pool_cash_cents,
            unpaid_bills_cents=unpaid_bills_cents,
            debt_minimums_cents=debt_minimums_cents,
            reserved_sinking_cents=0,
        )
        burn_rate = compute_burn_rate(
            spent_cents=spent_cents,
            total_budget_cents=total_budget_cents,
            planned_pool_cents=space["monthly_pool_target_cents"],
            day_of_month=day_of_month,
            days_in_month=days_in_month,
        )
        bucket_ratio = compute_bucket_ratio(
            needs_cents=bucket_totals["needs"],
            wants_cents=bucket_totals["wants"],
            future_cents=bucket_totals["future"],
        )
        unallocated_cents = compute_zero_based_unallocated(
            planned_pool_cents=space["monthly_pool_target_cents"],
            allocated_caps_cents=total_budget_cents,
            bills_cents=unpaid_bills_cents,
            sinking_funds_cents=0,
            debt_minimums_cents=debt_minimums_cents,
            venture_allocations_cents=0,
        )

        partner_funding = []
        for m in members:
            contributed = funded_by_uid.get(m["user_id"], 0)
            target = m["monthly_contribution_target_cents"]
            shortfall = (
                0 if m["pool_role"] == "dependent" else max(0, target - contributed)
            )
            partner_funding.append({
                "user_id": m["user_id"],
                "display_name": m["display_name"],
                "pool_role": m["pool_role"],
                "target_cents": target,
                "contributed_cents": contributed,
                "shortfall_cents": shortfall,
                "monthly_allowance_cents": m["monthly_allowance_cents"],
            })

        return {
            "month_key": month,
            "pool_cash_cents": pool_cash_cents,
            "safe_to_spend_cents": safe_to_spend_cents,
            "pool_funded_cents": pool_funded_cents,
            "pool_target_cents": space["monthly_pool_target_cents"],
            "spent_cents": spent_cents,
            "total_budget_cents": total_budget_cents,
            "unallocated_cents": unallocated_cents,
            "burn_rate": burn_rate,
            "bucket_ratio": bucket_ratio,
            "budgets": budget_items,
            "partner_funding": partner_funding,
        }

    return app
