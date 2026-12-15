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
from tandem.domain.debts import DebtInput, simulate_payoff
from tandem.domain.gamification import (
    compute_mastery_rank,
    evaluate_challenge,
    update_streak,
    xp_for_action,
)
from tandem.domain.invites import (
    default_invite_expiry,
    generate_invite_code,
    is_invite_expired,
    normalize_invite_code,
)
from tandem.domain.ventures import (
    VentureSnapshot,
    compute_portfolio_summary,
    compute_venture_metrics,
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


class CreateBillRequest(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    amount_cents: int = Field(gt=0, le=10_000_000_000_00)
    due_day: int = Field(ge=1, le=31)
    category_id: str | None = None
    autopay: bool = False
    account_id: str | None = None


class PayBillRequest(BaseModel):
    month_key: str = Field(pattern=r"^\d{4}-\d{2}$")


class CreateGoalRequest(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    target_cents: int = Field(gt=0, le=10_000_000_000_00)
    monthly_target_cents: int = Field(default=0, ge=0, le=10_000_000_000_00)
    target_date: str | None = None


class ContributeGoalRequest(BaseModel):
    amount_cents: int = Field(gt=0, le=10_000_000_000_00)
    account_id: str | None = None
    month_key: str = Field(pattern=r"^\d{4}-\d{2}$")


class CreateDebtRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    lender: str = Field(default="", max_length=80)
    debt_type: str = Field(default="personal", max_length=30)
    starting_balance_cents: int = Field(gt=0, le=10_000_000_000_00)
    current_balance_cents: int = Field(ge=0, le=10_000_000_000_00)
    apr_percent: float = Field(default=0.0, ge=0.0, le=200.0)
    minimum_payment_cents: int = Field(ge=0, le=10_000_000_000_00)
    due_day: int = Field(default=1, ge=1, le=31)
    owner_type: Literal["shared", "partner_a", "partner_b"] = "shared"


class PayDebtRequest(BaseModel):
    amount_cents: int = Field(gt=0, le=10_000_000_000_00)
    account_id: str | None = None
    month_key: str = Field(pattern=r"^\d{4}-\d{2}$")


class CreateVentureRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    venture_type: str = Field(min_length=1, max_length=50)
    currency: str = Field(default="NGN")
    start_date: str = Field(min_length=4, max_length=20)
    target_exit_date: str | None = None
    notes: str = Field(default="", max_length=500)


class VentureCashRequest(BaseModel):
    amount_cents: int = Field(gt=0, le=10_000_000_000_00)
    account_id: str | None = None
    month_key: str = Field(pattern=r"^\d{4}-\d{2}$")
    sweep_target: Literal["pool", "savings", "reinvest"] = "pool"


class VentureValuationRequest(BaseModel):
    current_valuation_cents: int = Field(ge=0, le=10_000_000_000_00)


class CreateChallengeRequest(BaseModel):
    title: str = Field(min_length=1, max_length=100)
    description: str = Field(default="", max_length=300)
    rule_type: str = Field(min_length=1, max_length=40)
    target_value: float = Field(ge=0)
    xp_reward: int = Field(default=50, ge=10, le=500)
    month_key: str = Field(pattern=r"^\d{4}-\d{2}$")


class CreateKudosRequest(BaseModel):
    message: str = Field(min_length=1, max_length=240)
    context_label: str = Field(default="", max_length=80)
    to_uid: str | None = None


class SaveCloseoutRequest(BaseModel):
    month_key: str = Field(pattern=r"^\d{4}-\d{2}$")
    completed_steps: list[str]
    surplus_cents: int = Field(default=0)
    surplus_allocation_note: str = Field(default="", max_length=300)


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

    async def _award_xp_and_streak(space_id: str, user_id: str, action_type: str) -> int:
        xp = xp_for_action(action_type)
        space = await db.fetch_one(
            "SELECT xp_total, active_streak_days, last_activity_date FROM spaces WHERE id = ?",
            (space_id,),
        )
        if space is None:
            return 0
        today = datetime.now(UTC).date()
        new_streak, new_last_date = update_streak(
            space.get("last_activity_date"),
            space.get("active_streak_days", 0),
            today,
        )
        await db.execute(
            "UPDATE spaces SET xp_total = xp_total + ?, active_streak_days = ?, "
            "last_activity_date = ?, updated_at = ? WHERE id = ?",
            (xp, new_streak, new_last_date, _now_iso(), space_id),
        )
        await db.execute(
            "UPDATE members SET xp_contributed = xp_contributed + ? "
            "WHERE space_id = ? AND user_id = ?",
            (xp, space_id, user_id),
        )
        return xp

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

        await _award_xp_and_streak(space_id, user["id"], payload.type)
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

    # --- Sprint 3: Recurring Bills ---
    @app.get("/api/bills")
    async def list_bills(user: CurrentUser) -> dict:
        space_id = await _require_active_space_id(user)
        bills = await db.fetch_all(
            "SELECT * FROM bills WHERE space_id = ? ORDER BY due_day ASC",
            (space_id,),
        )
        return {"bills": bills}

    @app.post("/api/bills", status_code=status.HTTP_201_CREATED)
    async def create_bill(payload: CreateBillRequest, user: CurrentUser) -> dict:
        space_id = await _require_active_space_id(user)
        bill_id = str(uuid.uuid4())
        await db.execute(
            """
            INSERT INTO bills (
                id, space_id, title, amount_cents, due_day, category_id, autopay, account_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                bill_id,
                space_id,
                payload.title.strip(),
                payload.amount_cents,
                payload.due_day,
                payload.category_id,
                1 if payload.autopay else 0,
                payload.account_id,
            ),
        )
        bill = await db.fetch_one("SELECT * FROM bills WHERE id = ?", (bill_id,))
        return {"bill": bill}

    @app.post("/api/bills/{bill_id}/pay")
    async def pay_bill(bill_id: str, payload: PayBillRequest, user: CurrentUser) -> dict:
        space_id = await _require_active_space_id(user)
        bill = await db.fetch_one(
            "SELECT * FROM bills WHERE id = ? AND space_id = ?",
            (bill_id, space_id),
        )
        if bill is None:
            raise HTTPException(status_code=404, detail="Bill not found")

        now = _now_iso()
        await db.execute(
            "UPDATE bills SET last_paid_month_key = ? WHERE id = ?",
            (payload.month_key, bill_id),
        )
        space = await db.fetch_one("SELECT currency FROM spaces WHERE id = ?", (space_id,))
        currency = space["currency"] if space else "NGN"
        await db.execute(
            """
            INSERT INTO transactions (
                id, space_id, type, amount_cents, currency, title, category_id,
                actor_uid, account_id, paid_out_of_pocket, month_key, occurred_at, notes, created_at
            ) VALUES (?, ?, 'expense', ?, ?, ?, ?, ?, ?, 0, ?, ?, 'Recurring bill payment', ?)
            """,
            (
                str(uuid.uuid4()),
                space_id,
                bill["amount_cents"],
                currency,
                bill["title"],
                bill.get("category_id"),
                user["id"],
                bill.get("account_id"),
                payload.month_key,
                now,
                now,
            ),
        )
        if bill.get("account_id"):
            await db.execute(
                "UPDATE accounts SET balance_cents = balance_cents - ?, updated_at = ? "
                "WHERE id = ? AND space_id = ?",
                (bill["amount_cents"], now, bill["account_id"], space_id),
            )
        updated = await db.fetch_one("SELECT * FROM bills WHERE id = ?", (bill_id,))
        return {"bill": updated}

    # --- Sprint 3: Savings Goals & Annual Sinking Funds ---
    @app.get("/api/goals")
    async def list_goals(user: CurrentUser) -> dict:
        space_id = await _require_active_space_id(user)
        goals = await db.fetch_all(
            "SELECT * FROM goals WHERE space_id = ? ORDER BY title ASC",
            (space_id,),
        )
        return {"goals": goals}

    @app.post("/api/goals", status_code=status.HTTP_201_CREATED)
    async def create_goal(payload: CreateGoalRequest, user: CurrentUser) -> dict:
        space_id = await _require_active_space_id(user)
        goal_id = str(uuid.uuid4())
        await db.execute(
            """
            INSERT INTO goals (
                id, space_id, title, target_cents, current_cents,
                target_date, monthly_target_cents, status
            ) VALUES (?, ?, ?, ?, 0, ?, ?, 'active')
            """,
            (
                goal_id,
                space_id,
                payload.title.strip(),
                payload.target_cents,
                payload.target_date,
                payload.monthly_target_cents,
            ),
        )
        goal = await db.fetch_one("SELECT * FROM goals WHERE id = ?", (goal_id,))
        return {"goal": goal}

    @app.post("/api/goals/{goal_id}/contribute")
    async def contribute_goal(
        goal_id: str, payload: ContributeGoalRequest, user: CurrentUser
    ) -> dict:
        space_id = await _require_active_space_id(user)
        goal = await db.fetch_one(
            "SELECT * FROM goals WHERE id = ? AND space_id = ?",
            (goal_id, space_id),
        )
        if goal is None:
            raise HTTPException(status_code=404, detail="Goal not found")

        now = _now_iso()
        new_amount = goal["current_cents"] + payload.amount_cents
        new_status = "completed" if new_amount >= goal["target_cents"] else "active"
        await db.execute(
            "UPDATE goals SET current_cents = ?, status = ? WHERE id = ?",
            (new_amount, new_status, goal_id),
        )
        space = await db.fetch_one("SELECT currency FROM spaces WHERE id = ?", (space_id,))
        await db.execute(
            """
            INSERT INTO transactions (
                id, space_id, type, amount_cents, currency, title,
                actor_uid, account_id, linked_goal_id, paid_out_of_pocket,
                month_key, occurred_at, notes, created_at
            ) VALUES (?, ?, 'goal_contribution', ?, ?, ?, ?, ?, ?, 0, ?, ?, '', ?)
            """,
            (
                str(uuid.uuid4()),
                space_id,
                payload.amount_cents,
                space["currency"] if space else "NGN",
                f"Goal: {goal['title']}",
                user["id"],
                payload.account_id,
                goal_id,
                payload.month_key,
                now,
                now,
            ),
        )
        if payload.account_id:
            await db.execute(
                "UPDATE accounts SET balance_cents = balance_cents - ?, updated_at = ? "
                "WHERE id = ? AND space_id = ?",
                (payload.amount_cents, now, payload.account_id, space_id),
            )
        updated = await db.fetch_one("SELECT * FROM goals WHERE id = ?", (goal_id,))
        return {"goal": updated}

    # --- Sprint 3: Outstanding Debts & Payoff Strategist ---
    @app.get("/api/debts")
    async def list_debts(user: CurrentUser) -> dict:
        space_id = await _require_active_space_id(user)
        debts = await db.fetch_all(
            "SELECT * FROM debts WHERE space_id = ? ORDER BY apr_percent DESC",
            (space_id,),
        )
        return {"debts": debts}

    @app.post("/api/debts", status_code=status.HTTP_201_CREATED)
    async def create_debt(payload: CreateDebtRequest, user: CurrentUser) -> dict:
        space_id = await _require_active_space_id(user)
        debt_id = str(uuid.uuid4())
        now = _now_iso()
        await db.execute(
            """
            INSERT INTO debts (
                id, space_id, name, lender, debt_type, starting_balance_cents,
                current_balance_cents, apr_percent, minimum_payment_cents,
                due_day, owner_type, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                debt_id,
                space_id,
                payload.name.strip(),
                payload.lender.strip(),
                payload.debt_type,
                payload.starting_balance_cents,
                payload.current_balance_cents,
                payload.apr_percent,
                payload.minimum_payment_cents,
                payload.due_day,
                payload.owner_type,
                now,
            ),
        )
        debt = await db.fetch_one("SELECT * FROM debts WHERE id = ?", (debt_id,))
        return {"debt": debt}

    @app.post("/api/debts/{debt_id}/pay")
    async def pay_debt(debt_id: str, payload: PayDebtRequest, user: CurrentUser) -> dict:
        space_id = await _require_active_space_id(user)
        debt = await db.fetch_one(
            "SELECT * FROM debts WHERE id = ? AND space_id = ?",
            (debt_id, space_id),
        )
        if debt is None:
            raise HTTPException(status_code=404, detail="Debt not found")

        now = _now_iso()
        new_bal = max(0, debt["current_balance_cents"] - payload.amount_cents)
        await db.execute(
            "UPDATE debts SET current_balance_cents = ?, last_paid_month_key = ?, "
            "updated_at = ? WHERE id = ?",
            (new_bal, payload.month_key, now, debt_id),
        )
        space = await db.fetch_one("SELECT currency FROM spaces WHERE id = ?", (space_id,))
        await db.execute(
            """
            INSERT INTO transactions (
                id, space_id, type, amount_cents, currency, title,
                actor_uid, account_id, linked_debt_id, paid_out_of_pocket,
                month_key, occurred_at, notes, created_at
            ) VALUES (?, ?, 'debt_payment', ?, ?, ?, ?, ?, ?, 0, ?, ?, '', ?)
            """,
            (
                str(uuid.uuid4()),
                space_id,
                payload.amount_cents,
                space["currency"] if space else "NGN",
                f"Debt Payment: {debt['name']}",
                user["id"],
                payload.account_id,
                debt_id,
                payload.month_key,
                now,
                now,
            ),
        )
        if payload.account_id:
            await db.execute(
                "UPDATE accounts SET balance_cents = balance_cents - ?, updated_at = ? "
                "WHERE id = ? AND space_id = ?",
                (payload.amount_cents, now, payload.account_id, space_id),
            )
        updated = await db.fetch_one("SELECT * FROM debts WHERE id = ?", (debt_id,))
        return {"debt": updated}

    @app.get("/api/debts/simulate")
    async def simulate_debts(
        user: CurrentUser,
        strategy: Literal["avalanche", "snowball"] = Query(default="avalanche"),
        extra_cents: int = Query(default=0, ge=0),
    ) -> dict:
        space_id = await _require_active_space_id(user)
        rows = await db.fetch_all("SELECT * FROM debts WHERE space_id = ?", (space_id,))
        inputs = [
            DebtInput(
                id=r["id"],
                name=r["name"],
                current_balance_cents=r["current_balance_cents"],
                apr_percent=r["apr_percent"],
                minimum_payment_cents=r["minimum_payment_cents"],
            )
            for r in rows
        ]
        return simulate_payoff(inputs, extra_monthly_cents=extra_cents, strategy=strategy)

    # --- Sprint 3: Ventures & Investment Returns ---
    def _enrich_venture(v: dict) -> dict:
        metrics = compute_venture_metrics(
            v["invested_cents"],
            v["realized_return_cents"],
            v["current_valuation_cents"],
        )
        return {**v, "metrics": metrics}

    @app.get("/api/ventures")
    async def list_ventures(user: CurrentUser) -> dict:
        space_id = await _require_active_space_id(user)
        space = await db.fetch_one("SELECT * FROM spaces WHERE id = ?", (space_id,))
        assert space is not None
        fx = json.loads(space.get("fx_rates_json") or "{}")
        rows = await db.fetch_all(
            "SELECT * FROM ventures WHERE space_id = ? ORDER BY updated_at DESC",
            (space_id,),
        )
        enriched = [_enrich_venture(r) for r in rows]
        snapshots = [
            VentureSnapshot(
                currency=r["currency"],
                invested_cents=r["invested_cents"],
                realized_return_cents=r["realized_return_cents"],
                current_valuation_cents=r["current_valuation_cents"],
            )
            for r in rows
        ]
        portfolio = compute_portfolio_summary(
            snapshots,
            base_currency=space["currency"],
            fx_rates_to_base=fx,
        )
        return {"ventures": enriched, "portfolio": portfolio}

    @app.post("/api/ventures", status_code=status.HTTP_201_CREATED)
    async def create_venture(payload: CreateVentureRequest, user: CurrentUser) -> dict:
        space_id = await _require_active_space_id(user)
        currency = validate_currency(payload.currency)
        v_id = str(uuid.uuid4())
        now = _now_iso()
        await db.execute(
            """
            INSERT INTO ventures (
                id, space_id, name, venture_type, currency, status,
                invested_cents, realized_return_cents, current_valuation_cents,
                start_date, target_exit_date, notes, updated_at
            ) VALUES (?, ?, ?, ?, ?, 'active', 0, 0, 0, ?, ?, ?, ?)
            """,
            (
                v_id,
                space_id,
                payload.name.strip(),
                payload.venture_type.strip(),
                currency,
                payload.start_date,
                payload.target_exit_date,
                payload.notes,
                now,
            ),
        )
        v = await db.fetch_one("SELECT * FROM ventures WHERE id = ?", (v_id,))
        assert v is not None
        return {"venture": _enrich_venture(v)}

    @app.post("/api/ventures/{venture_id}/capital")
    async def deploy_venture_capital(
        venture_id: str, payload: VentureCashRequest, user: CurrentUser
    ) -> dict:
        space_id = await _require_active_space_id(user)
        v = await db.fetch_one(
            "SELECT * FROM ventures WHERE id = ? AND space_id = ?",
            (venture_id, space_id),
        )
        if v is None:
            raise HTTPException(status_code=404, detail="Venture not found")

        now = _now_iso()
        await db.execute(
            "UPDATE ventures SET invested_cents = invested_cents + ?, "
            "current_valuation_cents = current_valuation_cents + ?, updated_at = ? WHERE id = ?",
            (payload.amount_cents, payload.amount_cents, now, venture_id),
        )
        await db.execute(
            """
            INSERT INTO transactions (
                id, space_id, type, amount_cents, currency, title,
                actor_uid, account_id, linked_venture_id, paid_out_of_pocket,
                month_key, occurred_at, notes, created_at
            ) VALUES (?, ?, 'venture_capital', ?, ?, ?, ?, ?, ?, 0, ?, ?, '', ?)
            """,
            (
                str(uuid.uuid4()),
                space_id,
                payload.amount_cents,
                v["currency"],
                f"Capital: {v['name']}",
                user["id"],
                payload.account_id,
                venture_id,
                payload.month_key,
                now,
                now,
            ),
        )
        if payload.account_id:
            await db.execute(
                "UPDATE accounts SET balance_cents = balance_cents - ?, updated_at = ? "
                "WHERE id = ? AND space_id = ?",
                (payload.amount_cents, now, payload.account_id, space_id),
            )
        updated = await db.fetch_one("SELECT * FROM ventures WHERE id = ?", (venture_id,))
        assert updated is not None
        return {"venture": _enrich_venture(updated)}

    @app.post("/api/ventures/{venture_id}/return")
    async def log_venture_return(
        venture_id: str, payload: VentureCashRequest, user: CurrentUser
    ) -> dict:
        space_id = await _require_active_space_id(user)
        v = await db.fetch_one(
            "SELECT * FROM ventures WHERE id = ? AND space_id = ?",
            (venture_id, space_id),
        )
        if v is None:
            raise HTTPException(status_code=404, detail="Venture not found")

        now = _now_iso()
        await db.execute(
            "UPDATE ventures SET realized_return_cents = realized_return_cents + ?, "
            "updated_at = ? WHERE id = ?",
            (payload.amount_cents, now, venture_id),
        )
        await db.execute(
            """
            INSERT INTO transactions (
                id, space_id, type, amount_cents, currency, title,
                actor_uid, account_id, linked_venture_id, paid_out_of_pocket,
                month_key, occurred_at, notes, created_at
            ) VALUES (?, ?, 'venture_return', ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
            """,
            (
                str(uuid.uuid4()),
                space_id,
                payload.amount_cents,
                v["currency"],
                f"Return ({payload.sweep_target}): {v['name']}",
                user["id"],
                payload.account_id,
                venture_id,
                payload.month_key,
                now,
                f"sweep={payload.sweep_target}",
                now,
            ),
        )
        if payload.account_id and payload.sweep_target in {"pool", "savings"}:
            await db.execute(
                "UPDATE accounts SET balance_cents = balance_cents + ?, updated_at = ? "
                "WHERE id = ? AND space_id = ?",
                (payload.amount_cents, now, payload.account_id, space_id),
            )
        updated = await db.fetch_one("SELECT * FROM ventures WHERE id = ?", (venture_id,))
        assert updated is not None
        return {"venture": _enrich_venture(updated)}

    @app.post("/api/ventures/{venture_id}/valuation")
    async def update_venture_valuation(
        venture_id: str, payload: VentureValuationRequest, user: CurrentUser
    ) -> dict:
        space_id = await _require_active_space_id(user)
        v = await db.fetch_one(
            "SELECT * FROM ventures WHERE id = ? AND space_id = ?",
            (venture_id, space_id),
        )
        if v is None:
            raise HTTPException(status_code=404, detail="Venture not found")
        now = _now_iso()
        await db.execute(
            "UPDATE ventures SET current_valuation_cents = ?, updated_at = ? WHERE id = ?",
            (payload.current_valuation_cents, now, venture_id),
        )
        updated = await db.fetch_one("SELECT * FROM ventures WHERE id = ?", (venture_id,))
        assert updated is not None
        return {"venture": _enrich_venture(updated)}

    # --- Sprint 4: Co-Op Gamification, Kudos & Monthly Money Date ---
    @app.get("/api/gamification")
    async def get_gamification(
        user: CurrentUser,
        month: str = Query(default_factory=lambda: datetime.now(UTC).strftime("%Y-%m")),
    ) -> dict:
        space_id = await _require_active_space_id(user)
        space = await db.fetch_one("SELECT * FROM spaces WHERE id = ?", (space_id,))
        assert space is not None
        rank_info = compute_mastery_rank(space["xp_total"])

        txs = await db.fetch_all(
            "SELECT type FROM transactions WHERE space_id = ? AND month_key = ?",
            (space_id, month),
        )
        bills = await db.fetch_all(
            "SELECT last_paid_month_key FROM bills WHERE space_id = ?",
            (space_id,),
        )
        debts = await db.fetch_all(
            "SELECT current_balance_cents FROM debts WHERE space_id = ?",
            (space_id,),
        )
        stats = {
            "tx_count": len(txs),
            "bills_paid_count": sum(1 for b in bills if b.get("last_paid_month_key") == month),
            "venture_payouts": sum(1 for t in txs if t["type"] == "venture_return"),
            "debt_cleared": sum(1 for d in debts if d["current_balance_cents"] == 0),
        }

        challenges = await db.fetch_all(
            "SELECT * FROM challenges WHERE space_id = ? AND month_key = ? "
            "ORDER BY created_at DESC",
            (space_id, month),
        )
        evaluated = [
            {
                **c,
                "completed": evaluate_challenge(c["rule_type"], c["target_value"], stats),
            }
            for c in challenges
        ]

        return {
            **rank_info,
            "active_streak_days": space["active_streak_days"],
            "challenges": evaluated,
            "stats": stats,
        }

    @app.post("/api/challenges", status_code=status.HTTP_201_CREATED)
    async def create_challenge(payload: CreateChallengeRequest, user: CurrentUser) -> dict:
        space_id = await _require_active_space_id(user)
        ch_id = str(uuid.uuid4())
        now = _now_iso()
        await db.execute(
            """
            INSERT INTO challenges (
                id, space_id, title, description, rule_type, target_value,
                xp_reward, month_key, status, created_by_uid, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
            """,
            (
                ch_id,
                space_id,
                payload.title.strip(),
                payload.description.strip(),
                payload.rule_type,
                payload.target_value,
                payload.xp_reward,
                payload.month_key,
                user["id"],
                now,
            ),
        )
        ch = await db.fetch_one("SELECT * FROM challenges WHERE id = ?", (ch_id,))
        return {"challenge": ch}

    @app.get("/api/kudos")
    async def list_kudos(user: CurrentUser) -> dict:
        space_id = await _require_active_space_id(user)
        rows = await db.fetch_all(
            "SELECT * FROM kudos WHERE space_id = ? ORDER BY created_at DESC LIMIT 30",
            (space_id,),
        )
        return {"kudos": rows}

    @app.post("/api/kudos", status_code=status.HTTP_201_CREATED)
    async def send_kudos(payload: CreateKudosRequest, user: CurrentUser) -> dict:
        space_id = await _require_active_space_id(user)
        to_uid = payload.to_uid
        if not to_uid:
            other = await db.fetch_one(
                "SELECT user_id FROM members WHERE space_id = ? AND user_id != ?",
                (space_id, user["id"]),
            )
            to_uid = other["user_id"] if other else user["id"]

        k_id = str(uuid.uuid4())
        now = _now_iso()
        await db.execute(
            """
            INSERT INTO kudos (id, space_id, from_uid, to_uid, message, context_label, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                k_id,
                space_id,
                user["id"],
                to_uid,
                payload.message.strip(),
                payload.context_label,
                now,
            ),
        )
        k = await db.fetch_one("SELECT * FROM kudos WHERE id = ?", (k_id,))
        return {"kudos": k}

    @app.get("/api/closeouts")
    async def get_closeout(
        user: CurrentUser,
        month: str = Query(default_factory=lambda: datetime.now(UTC).strftime("%Y-%m")),
    ) -> dict:
        space_id = await _require_active_space_id(user)
        row = await db.fetch_one(
            "SELECT * FROM closeouts WHERE space_id = ? AND month_key = ?",
            (space_id, month),
        )
        if row is None:
            return {
                "closeout": {
                    "space_id": space_id,
                    "month_key": month,
                    "completed_steps": [],
                    "surplus_cents": 0,
                    "surplus_allocation_note": "",
                }
            }
        return {
            "closeout": {
                **row,
                "completed_steps": json.loads(row.get("completed_steps_json") or "[]"),
            }
        }

    @app.post("/api/closeouts")
    async def save_closeout(payload: SaveCloseoutRequest, user: CurrentUser) -> dict:
        space_id = await _require_active_space_id(user)
        existing = await db.fetch_one(
            "SELECT * FROM closeouts WHERE space_id = ? AND month_key = ?",
            (space_id, payload.month_key),
        )
        now = _now_iso()
        steps_json = json.dumps(payload.completed_steps)
        if existing is None:
            await db.execute(
                """
                INSERT INTO closeouts (
                    space_id, month_key, completed_steps_json, surplus_cents,
                    surplus_allocation_note, closed_by_uid, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    space_id,
                    payload.month_key,
                    steps_json,
                    payload.surplus_cents,
                    payload.surplus_allocation_note,
                    user["id"],
                    now,
                ),
            )
            await _award_xp_and_streak(space_id, user["id"], "money_date_closeout")
        else:
            await db.execute(
                """
                UPDATE closeouts SET completed_steps_json = ?, surplus_cents = ?,
                surplus_allocation_note = ?, closed_by_uid = ?, updated_at = ?
                WHERE space_id = ? AND month_key = ?
                """,
                (
                    steps_json,
                    payload.surplus_cents,
                    payload.surplus_allocation_note,
                    user["id"],
                    now,
                    space_id,
                    payload.month_key,
                ),
            )
        return {
            "closeout": {
                "space_id": space_id,
                "month_key": payload.month_key,
                "completed_steps": payload.completed_steps,
                "surplus_cents": payload.surplus_cents,
                "surplus_allocation_note": payload.surplus_allocation_note,
            }
        }

    return app
