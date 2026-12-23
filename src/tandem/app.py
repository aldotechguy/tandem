import base64
import calendar
import csv
import io
import json
import uuid
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlencode

from tandem.asgi_app import (
    APIError,
    ASGIApp,
    RequestContext,
    ResponsePayload,
    csv_response,
    json_response,
    optional_str,
    require_bool,
    require_enum,
    require_float,
    require_int,
    require_month_key,
    require_str,
    require_str_list,
)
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
from tandem.domain.notifications import (
    is_bill_due_soon,
    is_money_date_window,
    local_now_for_tz,
    should_send_daily_reminder,
    validate_reminder_time,
)
from tandem.domain.ventures import (
    VentureSnapshot,
    compute_portfolio_summary,
    compute_venture_metrics,
)
from tandem.seed import ensure_partner_wallet, seed_space_defaults
from tandem.webpush import dispatch_push_to_user

MAX_CENTS = 10_000_000_000_00
MAX_RECEIPT_BYTES = 5 * 1024 * 1024
ALLOWED_RECEIPT_TYPES = {"image/jpeg", "image/png", "image/webp", "application/pdf"}


class _MemoryReceiptStore:
    def __init__(self) -> None:
        self._items: dict[str, tuple[str, str]] = {}

    async def put(self, key: str, content_type: str, data_base64: str) -> None:
        self._items[key] = (content_type, data_base64)

    async def get(self, key: str) -> tuple[str, str] | None:
        return self._items.get(key)

    async def delete(self, key: str) -> None:
        self._items.pop(key, None)


class _R2ReceiptStore:
    def __init__(self, bucket: Any) -> None:
        self._bucket = bucket

    async def put(self, key: str, content_type: str, data_base64: str) -> None:
        raw = base64.b64decode(data_base64)
        await self._bucket.put(
            key,
            raw,
            httpMetadata={"contentType": content_type},
        )

    async def get(self, key: str) -> tuple[str, str] | None:
        obj = await self._bucket.get(key)
        if obj is None:
            return None
        buf = await obj.arrayBuffer()
        from js import Uint8Array  # type: ignore[import-not-found]

        raw = bytes(Uint8Array.new(buf).to_py())
        meta = getattr(obj, "httpMetadata", None)
        ct = getattr(meta, "contentType", None) if meta is not None else None
        return (str(ct or "application/octet-stream"), base64.b64encode(raw).decode("ascii"))

    async def delete(self, key: str) -> None:
        await self._bucket.delete(key)


def _prev_month_keys(end_month: str, count: int) -> list[str]:
    year_str, month_str = end_month.split("-", 1)
    y, m = int(year_str), int(month_str)
    keys: list[str] = []
    for _ in range(count):
        keys.append(f"{y:04d}-{m:02d}")
        m -= 1
        if m == 0:
            m = 12
            y -= 1
    keys.reverse()
    return keys
TX_TYPES = {
    "expense",
    "pool_deposit",
    "transfer",
    "debt_payment",
    "goal_contribution",
    "venture_capital",
    "venture_return",
}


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
        raise APIError(404, "Space not found")
    members = await db.fetch_all(
        "SELECT * FROM members WHERE space_id = ? ORDER BY joined_at ASC",
        (space_id,),
    )
    return {"space": space, "members": members}


async def _get_or_create_notification_prefs(db: Database, user_id: str) -> dict:
    prefs = await db.fetch_one(
        "SELECT * FROM notification_preferences WHERE user_id = ?", (user_id,)
    )
    if prefs is not None:
        return prefs
    now = _now_iso()
    await db.execute(
        """
        INSERT INTO notification_preferences (
            user_id, daily_reminder_enabled, reminder_time, timezone,
            bill_reminders_enabled, partner_alerts_enabled, money_date_enabled, updated_at
        ) VALUES (?, 1, '20:00', 'UTC', 1, 1, 1, ?)
        """,
        (user_id, now),
    )
    created = await db.fetch_one(
        "SELECT * FROM notification_preferences WHERE user_id = ?", (user_id,)
    )
    assert created is not None
    return created


def _build_target_url(
    *,
    tab: str,
    space_id: str | None = None,
    month_key: str | None = None,
    tx_id: str | None = None,
    bill_id: str | None = None,
    kudos_id: str | None = None,
    action: str | None = None,
) -> str:
    params: dict[str, str] = {"tab": tab}
    if space_id:
        params["space"] = space_id
    if month_key:
        params["month"] = month_key
    if tx_id:
        params["tx"] = tx_id
    if bill_id:
        params["bill"] = bill_id
    if kudos_id:
        params["kudos"] = kudos_id
    if action:
        params["action"] = action
    return f"/?{urlencode(params)}"


async def _create_notification(
    db: Database,
    *,
    user_id: str,
    space_id: str | None,
    notif_type: str,
    title: str,
    body: str,
    entity_type: str | None = None,
    entity_id: str | None = None,
    month_key: str | None = None,
    target_url: str | None = None,
) -> dict:
    nid = str(uuid.uuid4())
    now = _now_iso()
    await db.execute(
        """
        INSERT INTO notifications (
            id, user_id, space_id, type, title, body, is_read,
            entity_type, entity_id, month_key, target_url, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)
        """,
        (
            nid,
            user_id,
            space_id,
            notif_type,
            title,
            body,
            entity_type,
            entity_id,
            month_key,
            target_url,
            now,
        ),
    )
    return {
        "id": nid,
        "user_id": user_id,
        "space_id": space_id,
        "type": notif_type,
        "title": title,
        "body": body,
        "is_read": 0,
        "entity_type": entity_type,
        "entity_id": entity_id,
        "month_key": month_key,
        "target_url": target_url,
        "created_at": now,
    }


async def _notify_space_partners(
    db: Database,
    *,
    space_id: str,
    actor_uid: str,
    title: str,
    body: str,
    target_uid: str | None = None,
    entity_type: str | None = None,
    entity_id: str | None = None,
    month_key: str | None = None,
    target_url: str | None = None,
) -> None:
    if target_uid and target_uid != actor_uid:
        recipients = [{"user_id": target_uid}]
    else:
        recipients = await db.fetch_all(
            "SELECT user_id FROM members WHERE space_id = ? AND user_id != ?",
            (space_id, actor_uid),
        )
    for row in recipients:
        uid = row["user_id"]
        prefs = await _get_or_create_notification_prefs(db, uid)
        if not prefs.get("partner_alerts_enabled", 1):
            continue
        await _create_notification(
            db,
            user_id=uid,
            space_id=space_id,
            notif_type="partner_activity",
            title=title,
            body=body,
            entity_type=entity_type,
            entity_id=entity_id,
            month_key=month_key,
            target_url=target_url,
        )


async def run_scheduled_notifications(
    db: Database,
    *,
    now_utc: datetime | None = None,
    vapid_public_key: str = "",
    vapid_private_key: str = "",
    vapid_subject: str = "mailto:notifications@tandem.app",
) -> dict[str, int]:
    """Hourly Cron evaluator for daily log reminders, bill alerts, and Money Date nudges."""
    now = now_utc or datetime.now(UTC)
    if now.tzinfo is None:
        now = now.replace(tzinfo=UTC)

    users = await db.fetch_all("SELECT id, display_name, active_space_id FROM users")
    stats = {
        "daily_sent": 0,
        "bill_alerts": 0,
        "money_date_alerts": 0,
        "push_sent": 0,
        "autopay_posted": 0,
    }

    for u in users:
        uid = u["id"]
        space_id = u.get("active_space_id")
        if not space_id:
            continue
        prefs = await _get_or_create_notification_prefs(db, uid)
        tz_name = prefs.get("timezone") or "UTC"
        local_dt = local_now_for_tz(now, tz_name)
        local_date = local_dt.date().isoformat()
        month_key = f"{local_dt.year:04d}-{local_dt.month:02d}"

        # Check if user logged a transaction today (by UTC prefix or local date)
        today_tx = await db.fetch_one(
            "SELECT id FROM transactions WHERE actor_uid = ? AND substr(created_at, 1, 10) = ? "
            "LIMIT 1",
            (uid, local_date),
        )
        should_daily, _ = should_send_daily_reminder(
            enabled=bool(prefs.get("daily_reminder_enabled", 1)),
            reminder_time=prefs.get("reminder_time") or "20:00",
            tz_name=tz_name,
            last_daily_sent_date=prefs.get("last_daily_sent_date"),
            logged_today=today_tx is not None,
            now_utc=now,
        )
        if should_daily:
            daily_url = _build_target_url(
                tab="ledger",
                space_id=space_id,
                month_key=month_key,
                action="quick-log",
            )
            await _create_notification(
                db,
                user_id=uid,
                space_id=space_id,
                notif_type="daily_reminder",
                title="Time for your daily Campfire Log",
                body="Keep your streak alive — log today's expenses or deposits in 10 seconds.",
                entity_type="daily_reminder",
                entity_id=local_date,
                month_key=month_key,
                target_url=daily_url,
            )
            push_res = await dispatch_push_to_user(
                db,
                user_id=uid,
                title="Time for your daily Campfire Log",
                body="Keep your streak alive — log today's expenses or deposits in 10 seconds.",
                url=daily_url,
                vapid_public_key=vapid_public_key,
                vapid_private_key=vapid_private_key,
                vapid_subject=vapid_subject,
            )
            stats["push_sent"] += push_res["sent"]
            await db.execute(
                "UPDATE notification_preferences SET last_daily_sent_date = ?, updated_at = ? "
                "WHERE user_id = ?",
                (local_date, now.isoformat(), uid),
            )
            stats["daily_sent"] += 1

        # Bill due-date reminders (once per bill per local day)
        if prefs.get("bill_reminders_enabled", 1) and local_dt.hour == int(
            (prefs.get("reminder_time") or "20:00").split(":", 1)[0]
        ):
            bills = await db.fetch_all(
                "SELECT id, title, due_day, last_paid_month_key FROM bills WHERE space_id = ?",
                (space_id,),
            )
            for b in bills:
                if is_bill_due_soon(b["due_day"], b.get("last_paid_month_key"), local_dt):
                    alert_title = f"Bill due soon: {b['title']}"
                    existing = await db.fetch_one(
                        "SELECT id FROM notifications WHERE user_id = ? AND type = 'bill_due' "
                        "AND title = ? AND substr(created_at, 1, 10) = ? LIMIT 1",
                        (uid, alert_title, now.date().isoformat()),
                    )
                    if existing is None:
                        bill_url = _build_target_url(
                            tab="bills",
                            space_id=space_id,
                            month_key=month_key,
                            bill_id=b["id"],
                        )
                        await _create_notification(
                            db,
                            user_id=uid,
                            space_id=space_id,
                            notif_type="bill_due",
                            title=alert_title,
                            body=f"Camp Upkeep bill due on day {b['due_day']} of {month_key}.",
                            entity_type="bill",
                            entity_id=b["id"],
                            month_key=month_key,
                            target_url=bill_url,
                        )
                        push_res = await dispatch_push_to_user(
                            db,
                            user_id=uid,
                            title=alert_title,
                            body=f"Camp Upkeep bill due on day {b['due_day']} of {month_key}.",
                            url=bill_url,
                            vapid_public_key=vapid_public_key,
                            vapid_private_key=vapid_private_key,
                            vapid_subject=vapid_subject,
                        )
                        stats["push_sent"] += push_res["sent"]
                        stats["bill_alerts"] += 1

        # Money Date closeout reminder (last 3 days of month)
        if (
            prefs.get("money_date_enabled", 1)
            and is_money_date_window(local_dt)
            and local_dt.hour == int((prefs.get("reminder_time") or "20:00").split(":", 1)[0])
        ):
            md_title = f"Money Date reminder ({month_key})"
            existing_md = await db.fetch_one(
                "SELECT id FROM notifications WHERE user_id = ? AND type = 'money_date' "
                "AND title = ? AND substr(created_at, 1, 10) = ? LIMIT 1",
                (uid, md_title, now.date().isoformat()),
            )
            if existing_md is None:
                md_url = _build_target_url(
                    tab="money-date",
                    space_id=space_id,
                    month_key=month_key,
                )
                await _create_notification(
                    db,
                    user_id=uid,
                    space_id=space_id,
                    notif_type="money_date",
                    title=md_title,
                    body="Month-end is close! Wrap up your Money Date closeout together.",
                    entity_type="money_date",
                    entity_id=month_key,
                    month_key=month_key,
                    target_url=md_url,
                )
                push_res = await dispatch_push_to_user(
                    db,
                    user_id=uid,
                    title=md_title,
                    body="Month-end is close! Wrap up your Money Date closeout together.",
                    url=md_url,
                    vapid_public_key=vapid_public_key,
                    vapid_private_key=vapid_private_key,
                    vapid_subject=vapid_subject,
                )
                stats["push_sent"] += push_res["sent"]
                stats["money_date_alerts"] += 1

        # Auto-pay recurring bills (once per bill per local month on/after due_day)
        space_row = await db.fetch_one(
            "SELECT id, currency, status FROM spaces WHERE id = ?", (space_id,)
        )
        if space_row and space_row.get("status") != "closed":
            _, last_day = calendar.monthrange(local_dt.year, local_dt.month)
            autopay_bills = await db.fetch_all(
                "SELECT * FROM bills WHERE space_id = ? AND autopay = 1", (space_id,)
            )
            for b in autopay_bills:
                if b.get("last_paid_month_key") == month_key:
                    continue
                if local_dt.day < min(b["due_day"], last_day):
                    continue
                tx_id = str(uuid.uuid4())
                now_iso = now.isoformat()
                acct_id = b.get("account_id")
                await db.execute(
                    """
                    INSERT INTO transactions (
                        id, space_id, type, amount_cents, currency, title, category_id,
                        actor_uid, account_id, paid_out_of_pocket, month_key, occurred_at,
                        notes, created_at
                    ) VALUES (?, ?, 'expense', ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
                    """,
                    (
                        tx_id,
                        space_id,
                        b["amount_cents"],
                        space_row["currency"],
                        f"Auto-Pay: {b['title']}",
                        b.get("category_id"),
                        b.get("created_by_uid") or uid,
                        acct_id,
                        month_key,
                        now_iso,
                        "autopay",
                        now_iso,
                    ),
                )
                if acct_id:
                    await db.execute(
                        "UPDATE accounts SET balance_cents = balance_cents - ?, updated_at = ? "
                        "WHERE id = ? AND space_id = ?",
                        (b["amount_cents"], now_iso, acct_id, space_id),
                    )
                await db.execute(
                    "UPDATE bills SET last_paid_month_key = ? WHERE id = ?",
                    (month_key, b["id"]),
                )
                autopay_url = _build_target_url(
                    tab="ledger",
                    space_id=space_id,
                    month_key=month_key,
                    tx_id=tx_id,
                )
                await _create_notification(
                    db,
                    user_id=uid,
                    space_id=space_id,
                    notif_type="bill_due",
                    title=f"Auto-paid: {b['title']}",
                    body=f"Recurring Camp Upkeep bill logged automatically for {month_key}.",
                    entity_type="transaction",
                    entity_id=tx_id,
                    month_key=month_key,
                    target_url=autopay_url,
                )
                push_res = await dispatch_push_to_user(
                    db,
                    user_id=uid,
                    title=f"Auto-paid: {b['title']}",
                    body=f"Recurring Camp Upkeep bill logged automatically for {month_key}.",
                    url=autopay_url,
                    vapid_public_key=vapid_public_key,
                    vapid_private_key=vapid_private_key,
                    vapid_subject=vapid_subject,
                )
                stats["push_sent"] += push_res["sent"]
                stats["autopay_posted"] += 1

    return stats


def create_app(
    *,
    db: Database,
    environment: str = "production",
    access_aud: str = "",
    access_team_domain: str = "",
    vapid_public_key: str = "",
    receipts_bucket: Any = None,
) -> ASGIApp:
    app = ASGIApp()
    app.db = db  # type: ignore[attr-defined]
    receipt_store = _R2ReceiptStore(receipts_bucket) if receipts_bucket else _MemoryReceiptStore()

    async def current_user(req: RequestContext) -> dict:
        identity = resolve_identity(
            req,
            environment=environment,
            access_aud=access_aud,
            access_team_domain=access_team_domain,
        )
        return await _get_or_create_user(db, identity)

    async def _require_active_space_id(user: dict, *, require_open: bool = False) -> str:
        space_id = user.get("active_space_id")
        if not space_id:
            raise APIError(404, "No active space")
        member = await db.fetch_one(
            "SELECT * FROM members WHERE space_id = ? AND user_id = ?",
            (space_id, user["id"]),
        )
        if member is None:
            raise APIError(403, "Not a member of this space")
        if require_open:
            space = await db.fetch_one("SELECT status FROM spaces WHERE id = ?", (space_id,))
            if space and space.get("status") == "closed":
                raise APIError(409, "Space is closed (read-only)")
        return space_id

    async def _fetch_user_spaces(user_id: str) -> list[dict]:
        return await db.fetch_all(
            """
            SELECT s.id, s.name, s.currency, s.status, s.member_count, s.invite_code,
                   s.monthly_pool_target_cents, s.closed_at, s.updated_at, m.pool_role
            FROM spaces s
            JOIN members m ON m.space_id = s.id
            WHERE m.user_id = ?
            ORDER BY s.updated_at DESC
            """,
            (user_id,),
        )

    async def _delete_space_records(space_id: str) -> None:
        # Delete in dependency-safe order before removing the space row
        for table in (
            "audit_logs",
            "transaction_comments",
            "transaction_reactions",
            "kudos",
            "closeouts",
            "challenges",
            "transactions",
            "bills",
            "goals",
            "debts",
            "ventures",
            "budgets",
            "accounts",
            "invites",
            "members",
        ):
            await db.execute(f"DELETE FROM {table} WHERE space_id = ?", (space_id,))
        await db.execute("DELETE FROM spaces WHERE id = ?", (space_id,))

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

    async def _record_audit(
        space_id: str,
        user: dict,
        entity_type: str,
        entity_id: str,
        action: str,
        summary: str,
        before: dict | None = None,
        after: dict | None = None,
    ) -> None:
        await db.execute(
            """
            INSERT INTO audit_logs (
                id, space_id, actor_uid, actor_name, entity_type, entity_id,
                action, summary, before_json, after_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                str(uuid.uuid4()),
                space_id,
                user["id"],
                user["display_name"],
                entity_type,
                entity_id,
                action,
                summary,
                json.dumps(before) if before is not None else None,
                json.dumps(after) if after is not None else None,
                _now_iso(),
            ),
        )

    def _require_creator(record: dict, user: dict, field: str = "created_by_uid") -> None:
        owner = record.get(field)
        if owner and owner != user["id"]:
            raise APIError(403, "Only the creator can edit or delete this record")

    # --- Health & Identity ---
    async def health(_req: RequestContext) -> ResponsePayload:
        return json_response({"status": "ok", "service": "tandem-mission-control"})

    async def get_me(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        spaces = await _fetch_user_spaces(user["id"])
        return json_response({**user, "spaces": spaces})

    async def update_profile(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        data = req.json()

        display_name = user["display_name"]
        if "display_name" in data and data["display_name"] is not None:
            display_name = require_str(data, "display_name", min_len=1, max_len=60).strip()
            if not display_name:
                raise APIError(422, "display_name cannot be empty")

        gender_theme = user.get("gender_theme", "neutral")
        if "gender_theme" in data and data["gender_theme"] is not None:
            gender_theme = require_enum(
                data, "gender_theme", {"masculine", "feminine", "neutral"}
            )

        await db.execute(
            "UPDATE users SET display_name = ?, gender_theme = ? WHERE id = ?",
            (display_name, gender_theme, user["id"]),
        )

        space_id = user.get("active_space_id")
        if space_id:
            member = await db.fetch_one(
                "SELECT * FROM members WHERE space_id = ? AND user_id = ?",
                (space_id, user["id"]),
            )
            if member is not None:
                pool_role = member["pool_role"]
                if "pool_role" in data and data["pool_role"] is not None:
                    pool_role = require_enum(data, "pool_role", {"contributor", "dependent"})
                target_cents = member["monthly_contribution_target_cents"]
                if (
                    "monthly_contribution_target_cents" in data
                    and data["monthly_contribution_target_cents"] is not None
                ):
                    target_cents = require_int(
                        data, "monthly_contribution_target_cents", min_val=0, max_val=MAX_CENTS
                    )
                allowance_cents = member["monthly_allowance_cents"]
                if (
                    "monthly_allowance_cents" in data
                    and data["monthly_allowance_cents"] is not None
                ):
                    allowance_cents = require_int(
                        data, "monthly_allowance_cents", min_val=0, max_val=MAX_CENTS
                    )
                await db.execute(
                    """
                    UPDATE members SET display_name = ?, pool_role = ?,
                    monthly_contribution_target_cents = ?, monthly_allowance_cents = ?
                    WHERE space_id = ? AND user_id = ?
                    """,
                    (
                        display_name,
                        pool_role,
                        target_cents,
                        allowance_cents,
                        space_id,
                        user["id"],
                    ),
                )
                row = await db.fetch_one(
                    "SELECT COALESCE(SUM(monthly_contribution_target_cents), 0) AS total "
                    "FROM members WHERE space_id = ? AND pool_role = 'contributor'",
                    (space_id,),
                )
                new_pool_target = row["total"] if row else 0
                await db.execute(
                    "UPDATE spaces SET monthly_pool_target_cents = ?, updated_at = ? "
                    "WHERE id = ?",
                    (new_pool_target, _now_iso(), space_id),
                )

        updated_user = await db.fetch_one("SELECT * FROM users WHERE id = ?", (user["id"],))
        return json_response({"user": updated_user})

    # --- Spaces & Pairing ---
    async def create_space(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        data = req.json()
        name = require_str(data, "name", min_len=1, max_len=80).strip()
        if not name:
            raise APIError(422, "name cannot be empty")
        raw_currency = require_str(data, "currency", default="NGN", min_len=3, max_len=5)
        try:
            currency = validate_currency(raw_currency)
        except ValueError as exc:
            raise APIError(422, str(exc)) from exc

        monthly_pool_target_cents = require_int(
            data, "monthly_pool_target_cents", min_val=0, max_val=MAX_CENTS
        )
        pool_role = require_enum(
            data, "pool_role", {"contributor", "dependent"}, default="contributor"
        )
        monthly_contribution_target_cents = require_int(
            data, "monthly_contribution_target_cents", default=0, min_val=0, max_val=MAX_CENTS
        )
        monthly_allowance_cents = require_int(
            data, "monthly_allowance_cents", default=0, min_val=0, max_val=MAX_CENTS
        )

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
                name,
                currency,
                json.dumps({}),
                monthly_pool_target_cents,
                invite_code,
                now,
                now,
            ),
        )
        await db.execute(
            "INSERT INTO invites (code, space_id, space_name, created_by, expires_at) "
            "VALUES (?, ?, ?, ?, ?)",
            (invite_code, space_id, name, user["id"], expires_at),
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
                pool_role,
                monthly_contribution_target_cents,
                monthly_allowance_cents,
                now,
            ),
        )
        await db.execute(
            "UPDATE users SET active_space_id = ? WHERE id = ?",
            (space_id, user["id"]),
        )
        await seed_space_defaults(db, space_id, currency, monthly_pool_target_cents)
        await ensure_partner_wallet(db, space_id, user["id"], user["display_name"], currency)
        return json_response(await _space_bundle(db, space_id), status_code=201)

    async def join_space(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        data = req.json()
        raw_code = require_str(data, "invite_code", min_len=4, max_len=20)
        pool_role = require_enum(
            data, "pool_role", {"contributor", "dependent"}, default="dependent"
        )
        monthly_contribution_target_cents = require_int(
            data, "monthly_contribution_target_cents", default=0, min_val=0, max_val=MAX_CENTS
        )
        monthly_allowance_cents = require_int(
            data, "monthly_allowance_cents", default=0, min_val=0, max_val=MAX_CENTS
        )

        try:
            code = normalize_invite_code(raw_code)
        except ValueError as exc:
            raise APIError(422, str(exc)) from exc

        invite = await db.fetch_one("SELECT * FROM invites WHERE code = ?", (code,))
        if invite is None:
            raise APIError(404, "Invite code not found")
        if is_invite_expired(invite["expires_at"]):
            raise APIError(410, "Invite code has expired")

        space_id = invite["space_id"]
        existing = await db.fetch_one(
            "SELECT * FROM members WHERE space_id = ? AND user_id = ?",
            (space_id, user["id"]),
        )
        if existing is not None:
            return json_response(await _space_bundle(db, space_id))

        space = await db.fetch_one("SELECT * FROM spaces WHERE id = ?", (space_id,))
        if space is None:
            raise APIError(404, "Space not found")
        if space["member_count"] >= 2:
            raise APIError(409, "This TanDem space already has 2 partners")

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
                pool_role,
                monthly_contribution_target_cents,
                monthly_allowance_cents,
                now,
            ),
        )
        row = await db.fetch_one(
            "SELECT COALESCE(SUM(monthly_contribution_target_cents), 0) AS total "
            "FROM members WHERE space_id = ? AND pool_role = 'contributor'",
            (space_id,),
        )
        total_contrib = row["total"] if row else 0
        new_pool_target = max(space["monthly_pool_target_cents"], total_contrib)
        await db.execute(
            "UPDATE spaces SET member_count = member_count + 1, "
            "monthly_pool_target_cents = ?, updated_at = ? WHERE id = ?",
            (new_pool_target, now, space_id),
        )
        await db.execute(
            "UPDATE users SET active_space_id = ? WHERE id = ?",
            (space_id, user["id"]),
        )
        await ensure_partner_wallet(
            db, space_id, user["id"], user["display_name"], space["currency"]
        )
        return json_response(await _space_bundle(db, space_id))

    async def get_current_space(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = user.get("active_space_id")
        if not space_id:
            raise APIError(404, "No active space")
        return json_response(await _space_bundle(db, space_id))

    async def list_user_spaces(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        return json_response({"spaces": await _fetch_user_spaces(user["id"])})

    async def activate_space(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = req.params["space_id"]
        space = await db.fetch_one("SELECT id FROM spaces WHERE id = ?", (space_id,))
        if space is None:
            raise APIError(404, "Space not found")
        member = await db.fetch_one(
            "SELECT * FROM members WHERE space_id = ? AND user_id = ?",
            (space_id, user["id"]),
        )
        if member is None:
            raise APIError(403, "Not a member of this TanDem space")
        await db.execute(
            "UPDATE users SET active_space_id = ? WHERE id = ?",
            (space_id, user["id"]),
        )
        return json_response(await _space_bundle(db, space_id))

    async def exit_space(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user)
        space = await db.fetch_one("SELECT * FROM spaces WHERE id = ?", (space_id,))
        await db.execute(
            "DELETE FROM members WHERE space_id = ? AND user_id = ?",
            (space_id, user["id"]),
        )
        remaining = await db.fetch_all(
            "SELECT user_id FROM members WHERE space_id = ?", (space_id,)
        )
        if not remaining:
            await _delete_space_records(space_id)
        else:
            await db.execute(
                "UPDATE spaces SET member_count = ?, updated_at = ? WHERE id = ?",
                (len(remaining), _now_iso(), space_id),
            )
            await _record_audit(
                space_id,
                user,
                "space",
                space_id,
                "update",
                f"{user['display_name']} exited Basecamp ({space['name'] if space else ''})",
            )

        next_row = await db.fetch_one(
            "SELECT space_id FROM members WHERE user_id = ? ORDER BY joined_at DESC LIMIT 1",
            (user["id"],),
        )
        next_space_id = next_row["space_id"] if next_row else None
        await db.execute(
            "UPDATE users SET active_space_id = ? WHERE id = ?",
            (next_space_id, user["id"]),
        )
        return json_response({"exited_space_id": space_id, "active_space_id": next_space_id})

    async def update_space_settings(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        member = await db.fetch_one(
            "SELECT pool_role FROM members WHERE space_id = ? AND user_id = ?",
            (space_id, user["id"]),
        )
        if not member or member["pool_role"] != "contributor":
            raise APIError(403, "Only Contributors can update space settings")
        space = await db.fetch_one("SELECT * FROM spaces WHERE id = ?", (space_id,))
        if space is None:
            raise APIError(404, "Space not found")
        data = req.json()

        name = space["name"]
        if "name" in data and data["name"] is not None:
            name = require_str(data, "name", min_len=1, max_len=80).strip()
            if not name:
                raise APIError(422, "name cannot be empty")

        monthly_pool_target_cents = space["monthly_pool_target_cents"]
        if "monthly_pool_target_cents" in data and data["monthly_pool_target_cents"] is not None:
            monthly_pool_target_cents = require_int(
                data, "monthly_pool_target_cents", min_val=0, max_val=MAX_CENTS
            )

        needs_pct = (
            require_int(data, "needs_target_pct", min_val=0, max_val=100)
            if "needs_target_pct" in data and data["needs_target_pct"] is not None
            else space["needs_target_pct"]
        )
        wants_pct = (
            require_int(data, "wants_target_pct", min_val=0, max_val=100)
            if "wants_target_pct" in data and data["wants_target_pct"] is not None
            else space["wants_target_pct"]
        )
        future_pct = (
            require_int(data, "future_target_pct", min_val=0, max_val=100)
            if "future_target_pct" in data and data["future_target_pct"] is not None
            else space["future_target_pct"]
        )
        if needs_pct + wants_pct + future_pct != 100:
            raise APIError(422, "Target split percentages must sum to 100")

        fx_rates_json = space["fx_rates_json"]
        if "fx_rates" in data and data["fx_rates"] is not None:
            raw_fx = data["fx_rates"]
            if not isinstance(raw_fx, dict):
                raise APIError(422, "fx_rates must be an object mapping currency codes to rates")
            cleaned_fx: dict[str, float] = {}
            for code, rate in raw_fx.items():
                try:
                    c = validate_currency(str(code))
                    r = float(rate)
                except (TypeError, ValueError) as exc:
                    raise APIError(422, f"Invalid FX rate for {code}") from exc
                if r <= 0:
                    raise APIError(422, f"FX rate for {c} must be greater than 0")
                cleaned_fx[c] = r
            fx_rates_json = json.dumps(cleaned_fx)

        await db.execute(
            """
            UPDATE spaces
            SET name = ?, monthly_pool_target_cents = ?, needs_target_pct = ?,
                wants_target_pct = ?, future_target_pct = ?, fx_rates_json = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                name,
                monthly_pool_target_cents,
                needs_pct,
                wants_pct,
                future_pct,
                fx_rates_json,
                _now_iso(),
                space_id,
            ),
        )
        updated = await _space_bundle(db, space_id)
        await _record_audit(
            space_id,
            user,
            "space",
            space_id,
            "update",
            f"Updated Basecamp settings ({name})",
            before={
                "name": space["name"],
                "monthly_pool_target_cents": space["monthly_pool_target_cents"],
            },
            after={
                "name": name,
                "monthly_pool_target_cents": monthly_pool_target_cents,
                "needs_target_pct": needs_pct,
                "wants_target_pct": wants_pct,
                "future_target_pct": future_pct,
            },
        )
        return json_response(updated)

    async def close_space(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user)
        member = await db.fetch_one(
            "SELECT pool_role FROM members WHERE space_id = ? AND user_id = ?",
            (space_id, user["id"]),
        )
        if not member or member["pool_role"] != "contributor":
            raise APIError(403, "Only Contributors can close down a space")
        space = await db.fetch_one("SELECT * FROM spaces WHERE id = ?", (space_id,))
        if space and space.get("status") != "closed":
            now = _now_iso()
            await db.execute(
                "UPDATE spaces SET status = 'closed', closed_at = ?, closed_by_uid = ?, "
                "updated_at = ? WHERE id = ?",
                (now, user["id"], now, space_id),
            )
            await db.execute("DELETE FROM invites WHERE space_id = ?", (space_id,))
            await _record_audit(
                space_id,
                user,
                "space",
                space_id,
                "update",
                f"Closed down Basecamp ({space['name']})",
            )
        return json_response(await _space_bundle(db, space_id))

    async def delete_space(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user)
        member = await db.fetch_one(
            "SELECT pool_role FROM members WHERE space_id = ? AND user_id = ?",
            (space_id, user["id"]),
        )
        if not member or member["pool_role"] != "contributor":
            raise APIError(403, "Only Contributors can delete a space")
        space = await db.fetch_one("SELECT * FROM spaces WHERE id = ?", (space_id,))
        if space is None:
            raise APIError(404, "Space not found")
        data = req.json()
        confirm_name = require_str(data, "confirm_name", min_len=1, max_len=80).strip()
        if confirm_name != space["name"]:
            raise APIError(422, "Confirmation name does not match space name")

        affected_users = await db.fetch_all(
            "SELECT id FROM users WHERE active_space_id = ?", (space_id,)
        )
        await _delete_space_records(space_id)

        caller_next_space_id = None
        for u_row in affected_users:
            uid = u_row["id"]
            next_row = await db.fetch_one(
                "SELECT space_id FROM members WHERE user_id = ? ORDER BY joined_at DESC LIMIT 1",
                (uid,),
            )
            next_id = next_row["space_id"] if next_row else None
            await db.execute(
                "UPDATE users SET active_space_id = ? WHERE id = ?",
                (next_id, uid),
            )
            if uid == user["id"]:
                caller_next_space_id = next_id

        return json_response(
            {"deleted_space_id": space_id, "active_space_id": caller_next_space_id}
        )

    async def get_space(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = req.params["space_id"]
        member = await db.fetch_one(
            "SELECT * FROM members WHERE space_id = ? AND user_id = ?",
            (space_id, user["id"]),
        )
        if member is None:
            raise APIError(403, "Not a member of this TanDem space")
        return json_response(await _space_bundle(db, space_id))

    # --- Accounts, Budgets, Transactions, Overview ---
    async def list_accounts(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user)
        space = await db.fetch_one("SELECT currency FROM spaces WHERE id = ?", (space_id,))
        members = await db.fetch_all("SELECT * FROM members WHERE space_id = ?", (space_id,))
        currency = space["currency"] if space else "NGN"
        for m in members:
            await ensure_partner_wallet(db, space_id, m["user_id"], m["display_name"], currency)
        accounts = await db.fetch_all(
            "SELECT * FROM accounts WHERE space_id = ? ORDER BY is_shared DESC, name ASC",
            (space_id,),
        )
        return json_response({"accounts": accounts})

    async def fund_partner_wallet(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        target_uid = req.params["user_id"]
        target_member = await db.fetch_one(
            "SELECT * FROM members WHERE space_id = ? AND user_id = ?",
            (space_id, target_uid),
        )
        if target_member is None:
            raise APIError(404, "Partner not found in this space")

        data = req.json()
        amount_cents = require_int(data, "amount_cents", gt_val=0, max_val=MAX_CENTS)
        source = require_enum(data, "source", {"pool", "external", "my_wallet"}, default="pool")
        month_key = require_month_key(data, "month_key")
        note = require_str(data, "note", default="", max_len=200).strip()

        space = await db.fetch_one("SELECT currency FROM spaces WHERE id = ?", (space_id,))
        currency = space["currency"] if space else "NGN"
        wallet = await ensure_partner_wallet(
            db, space_id, target_uid, target_member["display_name"], currency
        )

        now = _now_iso()
        notes_meta = f"source={source};target_uid={target_uid}"
        if source == "pool":
            pool_acct = await db.fetch_one(
                "SELECT * FROM accounts WHERE space_id = ? AND is_shared = 1 LIMIT 1",
                (space_id,),
            )
            if pool_acct is not None:
                await db.execute(
                    "UPDATE accounts SET balance_cents = balance_cents - ?, updated_at = ? "
                    "WHERE id = ?",
                    (amount_cents, now, pool_acct["id"]),
                )
        elif source == "my_wallet":
            if target_uid == user["id"]:
                raise APIError(422, "Cannot transfer from your wallet to the same wallet")
            sender_wallet = await ensure_partner_wallet(
                db, space_id, user["id"], user["display_name"], currency
            )
            await db.execute(
                "UPDATE accounts SET balance_cents = balance_cents - ?, updated_at = ? "
                "WHERE id = ?",
                (amount_cents, now, sender_wallet["id"]),
            )
            notes_meta = (
                f"source=my_wallet;from_uid={user['id']};"
                f"from_wallet_id={sender_wallet['id']};target_uid={target_uid}"
            )

        await db.execute(
            "UPDATE accounts SET balance_cents = balance_cents + ?, updated_at = ? WHERE id = ?",
            (amount_cents, now, wallet["id"]),
        )
        title = note or f"Wallet Fund ({source}) -> {target_member['display_name']}"
        fund_tx_id = str(uuid.uuid4())
        await db.execute(
            """
            INSERT INTO transactions (
                id, space_id, type, amount_cents, currency, title,
                actor_uid, account_id, paid_out_of_pocket, month_key, occurred_at, notes, created_at
            ) VALUES (?, ?, 'transfer', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                fund_tx_id,
                space_id,
                amount_cents,
                currency,
                title,
                user["id"],
                wallet["id"],
                1 if source == "external" else 0,
                month_key,
                now,
                notes_meta,
                now,
            ),
        )
        await _award_xp_and_streak(space_id, user["id"], "transfer")
        await _notify_space_partners(
            db,
            space_id=space_id,
            actor_uid=user["id"],
            target_uid=target_uid,
            title=f"{user['display_name']} funded your wallet",
            body=title,
            entity_type="transaction",
            entity_id=fund_tx_id,
            month_key=month_key,
            target_url=_build_target_url(
                tab="ledger",
                space_id=space_id,
                month_key=month_key,
                tx_id=fund_tx_id,
            ),
        )
        updated_wallet = await db.fetch_one("SELECT * FROM accounts WHERE id = ?", (wallet["id"],))
        return json_response({"wallet": updated_wallet})

    async def create_account(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        data = req.json()
        name = require_str(data, "name", min_len=1, max_len=60).strip()
        acct_type = require_str(data, "type", default="checking", max_len=30)
        currency = validate_currency(require_str(data, "currency", default="NGN"))
        is_shared = require_bool(data, "is_shared", default=True)
        balance_cents = require_int(data, "balance_cents", default=0, min_val=0, max_val=MAX_CENTS)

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
                name,
                acct_type,
                currency,
                None if is_shared else user["id"],
                1 if is_shared else 0,
                balance_cents,
                now,
            ),
        )
        acct = await db.fetch_one("SELECT * FROM accounts WHERE id = ?", (acct_id,))
        return json_response({"account": acct}, status_code=201)

    async def list_budgets(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user)
        budgets = await db.fetch_all(
            "SELECT * FROM budgets WHERE space_id = ? AND is_archived = 0 ORDER BY sort_order ASC",
            (space_id,),
        )
        return json_response({"budgets": budgets})

    async def create_budget(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        data = req.json()
        name = require_str(data, "name", min_len=1, max_len=60).strip()
        bucket = require_enum(data, "bucket", {"needs", "wants", "future"})
        monthly_cap_cents = require_int(data, "monthly_cap_cents", min_val=0, max_val=MAX_CENTS)
        is_allowance = require_bool(data, "is_allowance", default=False)

        budget_id = str(uuid.uuid4())
        await db.execute(
            """
            INSERT INTO budgets (
                id, space_id, name, bucket, monthly_cap_cents,
                is_allowance, sort_order, is_archived, created_by_uid
            ) VALUES (?, ?, ?, ?, ?, ?, 99, 0, ?)
            """,
            (
                budget_id, space_id, name, bucket, monthly_cap_cents,
                1 if is_allowance else 0, user["id"],
            ),
        )
        budget = await db.fetch_one("SELECT * FROM budgets WHERE id = ?", (budget_id,))
        await _record_audit(
            space_id, user, "budget", budget_id, "create",
            f"Created Supply Pack: {name}", after=budget,
        )
        return json_response({"budget": budget}, status_code=201)

    async def update_budget(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        budget_id = req.params["budget_id"]
        existing = await db.fetch_one(
            "SELECT * FROM budgets WHERE id = ? AND space_id = ? AND is_archived = 0",
            (budget_id, space_id),
        )
        if existing is None:
            raise APIError(404, "Supply Pack not found")
        _require_creator(existing, user)
        data = req.json()
        name = (
            require_str(data, "name", min_len=1, max_len=60).strip()
            if data.get("name") is not None
            else existing["name"]
        )
        bucket = (
            require_enum(data, "bucket", {"needs", "wants", "future"})
            if data.get("bucket") is not None
            else existing["bucket"]
        )
        cap = (
            require_int(data, "monthly_cap_cents", min_val=0, max_val=MAX_CENTS)
            if data.get("monthly_cap_cents") is not None
            else existing["monthly_cap_cents"]
        )
        await db.execute(
            "UPDATE budgets SET name = ?, bucket = ?, monthly_cap_cents = ? WHERE id = ?",
            (name, bucket, cap, budget_id),
        )
        updated = await db.fetch_one("SELECT * FROM budgets WHERE id = ?", (budget_id,))
        await _record_audit(
            space_id, user, "budget", budget_id, "update",
            f"Updated Supply Pack: {name}", before=existing, after=updated,
        )
        return json_response({"budget": updated})

    async def delete_budget(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        budget_id = req.params["budget_id"]
        existing = await db.fetch_one(
            "SELECT * FROM budgets WHERE id = ? AND space_id = ?",
            (budget_id, space_id),
        )
        if existing is None:
            raise APIError(404, "Supply Pack not found")
        _require_creator(existing, user)
        await db.execute("UPDATE budgets SET is_archived = 1 WHERE id = ?", (budget_id,))
        await _record_audit(
            space_id, user, "budget", budget_id, "delete",
            f"Archived Supply Pack: {existing['name']}", before=existing,
        )
        return json_response({"deleted": True, "id": budget_id})

    async def list_transactions(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user)
        month = req.query.get("month")
        tx_type = req.query.get("type")
        q = req.query.get("q")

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
        return json_response({"transactions": rows})

    async def create_transaction(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        data = req.json()
        tx_type = require_enum(data, "type", TX_TYPES)
        amount_cents = require_int(data, "amount_cents", gt_val=0, max_val=MAX_CENTS)
        currency = validate_currency(require_str(data, "currency", default="NGN"))
        title = require_str(data, "title", min_len=1, max_len=120).strip()
        category_id = optional_str(data, "category_id")
        account_id = optional_str(data, "account_id")
        source_account_id = optional_str(data, "source_account_id")
        paid_out_of_pocket = require_bool(data, "paid_out_of_pocket", default=False)
        month_key = require_month_key(data, "month_key")
        raw_occurred = optional_str(data, "occurred_at")
        occurred_at = raw_occurred or _now_iso()
        if raw_occurred and len(raw_occurred) >= 7 and raw_occurred[4] == "-":
            month_key = raw_occurred[:7]
        notes = require_str(data, "notes", default="", max_len=500)
        if tx_type == "pool_deposit" and source_account_id:
            if source_account_id == account_id:
                raise APIError(422, "Source and destination account must differ")
            tag = f"source_account_id={source_account_id}"
            notes = f"{notes};{tag}" if notes else tag

        tx_id = str(uuid.uuid4())
        now = _now_iso()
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
                tx_type,
                amount_cents,
                currency,
                title,
                category_id,
                user["id"],
                account_id,
                1 if paid_out_of_pocket else 0,
                month_key,
                occurred_at,
                notes,
                now,
            ),
        )
        if account_id and not paid_out_of_pocket:
            delta = amount_cents if tx_type in {"pool_deposit", "venture_return"} else -amount_cents
            await db.execute(
                "UPDATE accounts SET balance_cents = balance_cents + ?, updated_at = ? "
                "WHERE id = ? AND space_id = ?",
                (delta, now, account_id, space_id),
            )
        if tx_type == "pool_deposit" and source_account_id and not paid_out_of_pocket:
            await db.execute(
                "UPDATE accounts SET balance_cents = balance_cents - ?, updated_at = ? "
                "WHERE id = ? AND space_id = ?",
                (amount_cents, now, source_account_id, space_id),
            )
        await _award_xp_and_streak(space_id, user["id"], tx_type)
        tx = await db.fetch_one("SELECT * FROM transactions WHERE id = ?", (tx_id,))
        await _record_audit(
            space_id, user, "transaction", tx_id, "create",
            f"Logged {tx_type}: {title}", after=tx,
        )
        await _notify_space_partners(
            db,
            space_id=space_id,
            actor_uid=user["id"],
            title=f"{user['display_name']} logged {tx_type.replace('_', ' ')}",
            body=title,
            entity_type="transaction",
            entity_id=tx_id,
            month_key=month_key,
            target_url=_build_target_url(
                tab="ledger",
                space_id=space_id,
                month_key=month_key,
                tx_id=tx_id,
            ),
        )
        return json_response({"transaction": tx}, status_code=201)

    async def _tx_cascade(tx: dict, space_id: str, direction: int, now: str) -> None:
        """Apply (direction=+1) or reverse (direction=-1) a transaction's side effects."""
        amt = tx["amount_cents"] * direction
        tx_type = tx["type"]
        acct_id = tx.get("account_id")
        if acct_id and not tx.get("paid_out_of_pocket"):
            if tx_type in {"pool_deposit", "venture_return", "transfer"}:
                delta = amt
            else:
                delta = -amt
            await db.execute(
                "UPDATE accounts SET balance_cents = balance_cents + ?, updated_at = ? "
                "WHERE id = ? AND space_id = ?",
                (delta, now, acct_id, space_id),
            )
            if tx_type == "transfer" and "source=pool" in (tx.get("notes") or ""):
                pool_acct = await db.fetch_one(
                    "SELECT id FROM accounts WHERE space_id = ? AND is_shared = 1 LIMIT 1",
                    (space_id,),
                )
                if pool_acct is not None:
                    await db.execute(
                        "UPDATE accounts SET balance_cents = balance_cents - ?, updated_at = ? "
                        "WHERE id = ?",
                        (amt, now, pool_acct["id"]),
                    )
            notes_str = tx.get("notes") or ""
            for key_name in ("from_wallet_id", "source_account_id"):
                token = f"{key_name}="
                if token in notes_str:
                    src_id = notes_str.split(token, 1)[1].split(";", 1)[0].strip()
                    if src_id:
                        await db.execute(
                            "UPDATE accounts SET balance_cents = balance_cents - ?, updated_at = ? "
                            "WHERE id = ? AND space_id = ?",
                            (amt, now, src_id, space_id),
                        )

        goal_id = tx.get("linked_goal_id")
        if goal_id:
            goal = await db.fetch_one("SELECT * FROM goals WHERE id = ?", (goal_id,))
            if goal is not None:
                new_cur = max(0, goal["current_cents"] + amt)
                new_status = "completed" if new_cur >= goal["target_cents"] else "active"
                await db.execute(
                    "UPDATE goals SET current_cents = ?, status = ? WHERE id = ?",
                    (new_cur, new_status, goal_id),
                )

        debt_id = tx.get("linked_debt_id")
        if debt_id:
            debt = await db.fetch_one("SELECT * FROM debts WHERE id = ?", (debt_id,))
            if debt is not None:
                new_bal = max(0, debt["current_balance_cents"] - amt)
                await db.execute(
                    "UPDATE debts SET current_balance_cents = ?, updated_at = ? WHERE id = ?",
                    (new_bal, now, debt_id),
                )

        venture_id = tx.get("linked_venture_id")
        if venture_id:
            if tx_type == "venture_capital":
                await db.execute(
                    "UPDATE ventures SET invested_cents = MAX(0, invested_cents + ?), "
                    "updated_at = ? WHERE id = ?",
                    (amt, now, venture_id),
                )
            elif tx_type == "venture_return":
                await db.execute(
                    "UPDATE ventures SET "
                    "realized_return_cents = MAX(0, realized_return_cents + ?), "
                    "updated_at = ? WHERE id = ?",
                    (amt, now, venture_id),
                )

    async def update_transaction(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        tx_id = req.params["tx_id"]
        old_tx = await db.fetch_one(
            "SELECT * FROM transactions WHERE id = ? AND space_id = ?",
            (tx_id, space_id),
        )
        if old_tx is None:
            raise APIError(404, "Transaction not found")
        _require_creator(old_tx, user, field="actor_uid")

        data = req.json()
        new_amount = (
            require_int(data, "amount_cents", gt_val=0, max_val=MAX_CENTS)
            if data.get("amount_cents") is not None
            else old_tx["amount_cents"]
        )
        new_title = (
            require_str(data, "title", min_len=1, max_len=120).strip()
            if data.get("title") is not None
            else old_tx["title"]
        )
        new_cat = (
            optional_str(data, "category_id")
            if "category_id" in data
            else old_tx.get("category_id")
        )
        new_acct = (
            optional_str(data, "account_id")
            if "account_id" in data
            else old_tx.get("account_id")
        )
        new_occurred = (
            optional_str(data, "occurred_at") or old_tx["occurred_at"]
            if "occurred_at" in data
            else old_tx["occurred_at"]
        )
        new_month = (
            require_month_key(data, "month_key")
            if data.get("month_key") is not None
            else old_tx["month_key"]
        )
        if "occurred_at" in data and len(new_occurred) >= 7 and new_occurred[4] == "-":
            new_month = new_occurred[:7]
        new_notes = (
            require_str(data, "notes", default="", max_len=500)
            if "notes" in data
            else old_tx.get("notes", "")
        )

        now = _now_iso()
        await _tx_cascade(old_tx, space_id, -1, now)

        await db.execute(
            """
            UPDATE transactions SET amount_cents = ?, title = ?, category_id = ?,
            account_id = ?, occurred_at = ?, month_key = ?, notes = ? WHERE id = ?
            """,
            (new_amount, new_title, new_cat, new_acct, new_occurred, new_month, new_notes, tx_id),
        )
        new_tx = await db.fetch_one("SELECT * FROM transactions WHERE id = ?", (tx_id,))
        assert new_tx is not None
        await _tx_cascade(new_tx, space_id, 1, now)
        await _record_audit(
            space_id, user, "transaction", tx_id, "update",
            f"Edited entry: {new_title}", before=old_tx, after=new_tx,
        )
        return json_response({"transaction": new_tx})

    async def delete_transaction(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        tx_id = req.params["tx_id"]
        old_tx = await db.fetch_one(
            "SELECT * FROM transactions WHERE id = ? AND space_id = ?",
            (tx_id, space_id),
        )
        if old_tx is None:
            raise APIError(404, "Transaction not found")
        _require_creator(old_tx, user, field="actor_uid")
        await _tx_cascade(old_tx, space_id, -1, _now_iso())
        await db.execute("DELETE FROM transactions WHERE id = ?", (tx_id,))
        await _record_audit(
            space_id, user, "transaction", tx_id, "delete",
            f"Deleted entry: {old_tx['title']}", before=old_tx,
        )
        return json_response({"deleted": True, "id": tx_id})

    async def export_transactions_csv(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user)
        month = req.query.get("month")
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
                r["id"], r["month_key"], r["occurred_at"], r["type"],
                r["title"], r["amount_cents"], r["currency"],
            ])
        return csv_response(buf.getvalue(), f'tandem-{month or "all"}.csv')

    async def get_overview(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        month = req.query.get("month") or datetime.now(UTC).strftime("%Y-%m")
        space_id = await _require_active_space_id(user)
        bundle = await _space_bundle(db, space_id)
        space = bundle["space"]
        members = bundle["members"]

        for m in members:
            await ensure_partner_wallet(
                db, space_id, m["user_id"], m["display_name"], space["currency"]
            )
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
        goals = await db.fetch_all("SELECT * FROM goals WHERE space_id = ?", (space_id,))

        pool_cash_cents = sum(a["balance_cents"] for a in accounts if a["is_shared"])
        unpaid_bills_cents = sum(
            b["amount_cents"] for b in bills if b.get("last_paid_month_key") != month
        )
        debt_minimums_cents = sum(
            d["minimum_payment_cents"] for d in debts if d["current_balance_cents"] > 0
        )
        sinking_funds_cents = sum(
            g["monthly_target_cents"] for g in goals if g.get("status") == "active"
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
            reserved_sinking_cents=sinking_funds_cents,
        )
        effective_pool_target = space["monthly_pool_target_cents"] or pool_funded_cents
        burn_rate = compute_burn_rate(
            spent_cents=spent_cents,
            total_budget_cents=total_budget_cents,
            planned_pool_cents=effective_pool_target,
            day_of_month=day_of_month,
            days_in_month=days_in_month,
        )
        bucket_ratio = compute_bucket_ratio(
            needs_cents=bucket_totals["needs"],
            wants_cents=bucket_totals["wants"],
            future_cents=bucket_totals["future"],
        )
        unallocated_cents = compute_zero_based_unallocated(
            planned_pool_cents=effective_pool_target,
            allocated_caps_cents=total_budget_cents,
            bills_cents=unpaid_bills_cents,
            sinking_funds_cents=sinking_funds_cents,
            debt_minimums_cents=debt_minimums_cents,
            venture_allocations_cents=0,
        )

        wallet_by_uid = {
            a["owner_uid"]: a["balance_cents"]
            for a in accounts
            if not a["is_shared"] and a.get("owner_uid")
        }
        partner_funding = []
        for m in members:
            contributed = funded_by_uid.get(m["user_id"], 0)
            target = m["monthly_contribution_target_cents"]
            shortfall = 0 if m["pool_role"] == "dependent" else max(0, target - contributed)
            partner_funding.append({
                "user_id": m["user_id"],
                "display_name": m["display_name"],
                "pool_role": m["pool_role"],
                "target_cents": target,
                "contributed_cents": contributed,
                "shortfall_cents": shortfall,
                "monthly_allowance_cents": m["monthly_allowance_cents"],
                "wallet_balance_cents": wallet_by_uid.get(m["user_id"], 0),
            })

        return json_response({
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
        })

    # --- Bills ---
    async def list_bills(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user)
        bills = await db.fetch_all(
            "SELECT * FROM bills WHERE space_id = ? ORDER BY due_day ASC",
            (space_id,),
        )
        return json_response({"bills": bills})

    async def create_bill(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        data = req.json()
        title = require_str(data, "title", min_len=1, max_len=80).strip()
        amount_cents = require_int(data, "amount_cents", gt_val=0, max_val=MAX_CENTS)
        due_day = require_int(data, "due_day", min_val=1, max_val=31)
        category_id = optional_str(data, "category_id")
        autopay = require_bool(data, "autopay", default=False)
        account_id = optional_str(data, "account_id")

        bill_id = str(uuid.uuid4())
        await db.execute(
            """
            INSERT INTO bills (
                id, space_id, title, amount_cents, due_day, category_id,
                autopay, account_id, created_by_uid
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                bill_id, space_id, title, amount_cents, due_day,
                category_id, 1 if autopay else 0, account_id, user["id"],
            ),
        )
        bill = await db.fetch_one("SELECT * FROM bills WHERE id = ?", (bill_id,))
        await _record_audit(
            space_id, user, "bill", bill_id, "create", f"Created Bill: {title}", after=bill
        )
        return json_response({"bill": bill}, status_code=201)

    async def pay_bill(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        bill_id = req.params["bill_id"]
        data = req.json()
        month_key = require_month_key(data, "month_key")
        override_acct_id = optional_str(data, "account_id")
        bill = await db.fetch_one(
            "SELECT * FROM bills WHERE id = ? AND space_id = ?",
            (bill_id, space_id),
        )
        if bill is None:
            raise APIError(404, "Bill not found")

        pay_acct_id = override_acct_id or bill.get("account_id")
        now = _now_iso()
        await db.execute(
            "UPDATE bills SET last_paid_month_key = ? WHERE id = ?",
            (month_key, bill_id),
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
                str(uuid.uuid4()), space_id, bill["amount_cents"], currency, bill["title"],
                bill.get("category_id"), user["id"], pay_acct_id, month_key, now, now,
            ),
        )
        if pay_acct_id:
            await db.execute(
                "UPDATE accounts SET balance_cents = balance_cents - ?, updated_at = ? "
                "WHERE id = ? AND space_id = ?",
                (bill["amount_cents"], now, pay_acct_id, space_id),
            )
        await _award_xp_and_streak(space_id, user["id"], "bill_paid")
        updated = await db.fetch_one("SELECT * FROM bills WHERE id = ?", (bill_id,))
        return json_response({"bill": updated})

    async def update_bill(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        bill_id = req.params["bill_id"]
        existing = await db.fetch_one(
            "SELECT * FROM bills WHERE id = ? AND space_id = ?",
            (bill_id, space_id),
        )
        if existing is None:
            raise APIError(404, "Bill not found")
        _require_creator(existing, user)
        data = req.json()
        title = (
            require_str(data, "title", min_len=1, max_len=80).strip()
            if data.get("title") is not None
            else existing["title"]
        )
        amount_cents = (
            require_int(data, "amount_cents", gt_val=0, max_val=MAX_CENTS)
            if data.get("amount_cents") is not None
            else existing["amount_cents"]
        )
        due_day = (
            require_int(data, "due_day", min_val=1, max_val=31)
            if data.get("due_day") is not None
            else existing["due_day"]
        )
        acct_id = (
            optional_str(data, "account_id")
            if "account_id" in data
            else existing.get("account_id")
        )
        await db.execute(
            "UPDATE bills SET title = ?, amount_cents = ?, due_day = ?, account_id = ? "
            "WHERE id = ?",
            (title, amount_cents, due_day, acct_id, bill_id),
        )
        updated = await db.fetch_one("SELECT * FROM bills WHERE id = ?", (bill_id,))
        await _record_audit(
            space_id, user, "bill", bill_id, "update",
            f"Updated Bill: {title}", before=existing, after=updated,
        )
        return json_response({"bill": updated})

    async def delete_bill(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        bill_id = req.params["bill_id"]
        existing = await db.fetch_one(
            "SELECT * FROM bills WHERE id = ? AND space_id = ?",
            (bill_id, space_id),
        )
        if existing is None:
            raise APIError(404, "Bill not found")
        _require_creator(existing, user)
        await db.execute("DELETE FROM bills WHERE id = ?", (bill_id,))
        await _record_audit(
            space_id, user, "bill", bill_id, "delete",
            f"Deleted Bill: {existing['title']}", before=existing,
        )
        return json_response({"deleted": True, "id": bill_id})

    # --- Goals ---
    async def list_goals(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user)
        goals = await db.fetch_all(
            "SELECT * FROM goals WHERE space_id = ? ORDER BY title ASC",
            (space_id,),
        )
        return json_response({"goals": goals})

    async def create_goal(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        data = req.json()
        title = require_str(data, "title", min_len=1, max_len=80).strip()
        target_cents = require_int(data, "target_cents", gt_val=0, max_val=MAX_CENTS)
        monthly_target_cents = require_int(
            data, "monthly_target_cents", default=0, min_val=0, max_val=MAX_CENTS
        )
        target_date = optional_str(data, "target_date")

        goal_id = str(uuid.uuid4())
        await db.execute(
            """
            INSERT INTO goals (
                id, space_id, title, target_cents, current_cents,
                target_date, monthly_target_cents, status, created_by_uid
            ) VALUES (?, ?, ?, ?, 0, ?, ?, 'active', ?)
            """,
            (goal_id, space_id, title, target_cents, target_date, monthly_target_cents, user["id"]),
        )
        goal = await db.fetch_one("SELECT * FROM goals WHERE id = ?", (goal_id,))
        await _record_audit(
            space_id, user, "goal", goal_id, "create", f"Created Chest: {title}", after=goal
        )
        return json_response({"goal": goal}, status_code=201)

    async def contribute_goal(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        goal_id = req.params["goal_id"]
        data = req.json()
        amount_cents = require_int(data, "amount_cents", gt_val=0, max_val=MAX_CENTS)
        account_id = optional_str(data, "account_id")
        month_key = require_month_key(data, "month_key")

        goal = await db.fetch_one(
            "SELECT * FROM goals WHERE id = ? AND space_id = ?",
            (goal_id, space_id),
        )
        if goal is None:
            raise APIError(404, "Goal not found")

        now = _now_iso()
        new_amount = goal["current_cents"] + amount_cents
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
                str(uuid.uuid4()), space_id, amount_cents,
                space["currency"] if space else "NGN",
                f"Goal: {goal['title']}", user["id"], account_id, goal_id, month_key, now, now,
            ),
        )
        if account_id:
            await db.execute(
                "UPDATE accounts SET balance_cents = balance_cents - ?, updated_at = ? "
                "WHERE id = ? AND space_id = ?",
                (amount_cents, now, account_id, space_id),
            )
        await _award_xp_and_streak(space_id, user["id"], "goal_contribution")
        updated = await db.fetch_one("SELECT * FROM goals WHERE id = ?", (goal_id,))
        return json_response({"goal": updated})

    async def update_goal(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        goal_id = req.params["goal_id"]
        existing = await db.fetch_one(
            "SELECT * FROM goals WHERE id = ? AND space_id = ?",
            (goal_id, space_id),
        )
        if existing is None:
            raise APIError(404, "Goal not found")
        _require_creator(existing, user)
        data = req.json()
        title = (
            require_str(data, "title", min_len=1, max_len=80).strip()
            if data.get("title") is not None
            else existing["title"]
        )
        target_cents = (
            require_int(data, "target_cents", gt_val=0, max_val=MAX_CENTS)
            if data.get("target_cents") is not None
            else existing["target_cents"]
        )
        monthly_target_cents = (
            require_int(data, "monthly_target_cents", min_val=0, max_val=MAX_CENTS)
            if data.get("monthly_target_cents") is not None
            else existing["monthly_target_cents"]
        )
        new_status = "completed" if existing["current_cents"] >= target_cents else "active"
        await db.execute(
            "UPDATE goals SET title = ?, target_cents = ?, monthly_target_cents = ?, "
            "status = ? WHERE id = ?",
            (title, target_cents, monthly_target_cents, new_status, goal_id),
        )
        updated = await db.fetch_one("SELECT * FROM goals WHERE id = ?", (goal_id,))
        await _record_audit(
            space_id, user, "goal", goal_id, "update",
            f"Updated Chest: {title}", before=existing, after=updated,
        )
        return json_response({"goal": updated})

    async def delete_goal(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        goal_id = req.params["goal_id"]
        existing = await db.fetch_one(
            "SELECT * FROM goals WHERE id = ? AND space_id = ?",
            (goal_id, space_id),
        )
        if existing is None:
            raise APIError(404, "Goal not found")
        _require_creator(existing, user)
        await db.execute(
            "UPDATE transactions SET linked_goal_id = NULL WHERE linked_goal_id = ?",
            (goal_id,),
        )
        await db.execute("DELETE FROM goals WHERE id = ?", (goal_id,))
        await _record_audit(
            space_id, user, "goal", goal_id, "delete",
            f"Deleted Chest: {existing['title']}", before=existing,
        )
        return json_response({"deleted": True, "id": goal_id})

    # --- Debts & Payoff Simulator ---
    async def list_debts(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user)
        debts = await db.fetch_all(
            "SELECT * FROM debts WHERE space_id = ? ORDER BY apr_percent DESC",
            (space_id,),
        )
        return json_response({"debts": debts})

    async def create_debt(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        data = req.json()
        name = require_str(data, "name", min_len=1, max_len=80).strip()
        lender = require_str(data, "lender", default="", max_len=80).strip()
        debt_type = require_str(data, "debt_type", default="personal", max_len=30)
        starting_balance_cents = require_int(
            data, "starting_balance_cents", gt_val=0, max_val=MAX_CENTS
        )
        current_balance_cents = require_int(
            data, "current_balance_cents", min_val=0, max_val=MAX_CENTS
        )
        apr_percent = require_float(data, "apr_percent", default=0.0, min_val=0.0, max_val=200.0)
        minimum_payment_cents = require_int(
            data, "minimum_payment_cents", min_val=0, max_val=MAX_CENTS
        )
        due_day = require_int(data, "due_day", default=1, min_val=1, max_val=31)
        owner_type = require_enum(
            data, "owner_type", {"shared", "partner_a", "partner_b"}, default="shared"
        )

        debt_id = str(uuid.uuid4())
        now = _now_iso()
        await db.execute(
            """
            INSERT INTO debts (
                id, space_id, name, lender, debt_type, starting_balance_cents,
                current_balance_cents, apr_percent, minimum_payment_cents,
                due_day, owner_type, updated_at, created_by_uid
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                debt_id, space_id, name, lender, debt_type, starting_balance_cents,
                current_balance_cents, apr_percent, minimum_payment_cents,
                due_day, owner_type, now, user["id"],
            ),
        )
        debt = await db.fetch_one("SELECT * FROM debts WHERE id = ?", (debt_id,))
        await _record_audit(
            space_id, user, "debt", debt_id, "create", f"Created Debt Boss: {name}", after=debt
        )
        return json_response({"debt": debt}, status_code=201)

    async def pay_debt(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        debt_id = req.params["debt_id"]
        data = req.json()
        amount_cents = require_int(data, "amount_cents", gt_val=0, max_val=MAX_CENTS)
        account_id = optional_str(data, "account_id")
        month_key = require_month_key(data, "month_key")

        debt = await db.fetch_one(
            "SELECT * FROM debts WHERE id = ? AND space_id = ?",
            (debt_id, space_id),
        )
        if debt is None:
            raise APIError(404, "Debt not found")

        now = _now_iso()
        new_bal = max(0, debt["current_balance_cents"] - amount_cents)
        await db.execute(
            "UPDATE debts SET current_balance_cents = ?, last_paid_month_key = ?, "
            "updated_at = ? WHERE id = ?",
            (new_bal, month_key, now, debt_id),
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
                str(uuid.uuid4()), space_id, amount_cents,
                space["currency"] if space else "NGN",
                f"Debt Payment: {debt['name']}", user["id"], account_id, debt_id,
                month_key, now, now,
            ),
        )
        if account_id:
            await db.execute(
                "UPDATE accounts SET balance_cents = balance_cents - ?, updated_at = ? "
                "WHERE id = ? AND space_id = ?",
                (amount_cents, now, account_id, space_id),
            )
        await _award_xp_and_streak(space_id, user["id"], "debt_payment")
        updated = await db.fetch_one("SELECT * FROM debts WHERE id = ?", (debt_id,))
        return json_response({"debt": updated})

    async def update_debt(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        debt_id = req.params["debt_id"]
        existing = await db.fetch_one(
            "SELECT * FROM debts WHERE id = ? AND space_id = ?",
            (debt_id, space_id),
        )
        if existing is None:
            raise APIError(404, "Debt not found")
        _require_creator(existing, user)
        data = req.json()
        name = (
            require_str(data, "name", min_len=1, max_len=80).strip()
            if data.get("name") is not None
            else existing["name"]
        )
        cur_bal = (
            require_int(data, "current_balance_cents", min_val=0, max_val=MAX_CENTS)
            if data.get("current_balance_cents") is not None
            else existing["current_balance_cents"]
        )
        apr = (
            require_float(data, "apr_percent", min_val=0.0, max_val=200.0)
            if data.get("apr_percent") is not None
            else existing["apr_percent"]
        )
        min_pay = (
            require_int(data, "minimum_payment_cents", min_val=0, max_val=MAX_CENTS)
            if data.get("minimum_payment_cents") is not None
            else existing["minimum_payment_cents"]
        )
        await db.execute(
            "UPDATE debts SET name = ?, current_balance_cents = ?, apr_percent = ?, "
            "minimum_payment_cents = ?, updated_at = ? WHERE id = ?",
            (name, cur_bal, apr, min_pay, _now_iso(), debt_id),
        )
        updated = await db.fetch_one("SELECT * FROM debts WHERE id = ?", (debt_id,))
        await _record_audit(
            space_id, user, "debt", debt_id, "update",
            f"Updated Debt Boss: {name}", before=existing, after=updated,
        )
        return json_response({"debt": updated})

    async def delete_debt(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        debt_id = req.params["debt_id"]
        existing = await db.fetch_one(
            "SELECT * FROM debts WHERE id = ? AND space_id = ?",
            (debt_id, space_id),
        )
        if existing is None:
            raise APIError(404, "Debt not found")
        _require_creator(existing, user)
        await db.execute(
            "UPDATE transactions SET linked_debt_id = NULL WHERE linked_debt_id = ?",
            (debt_id,),
        )
        await db.execute("DELETE FROM debts WHERE id = ?", (debt_id,))
        await _record_audit(
            space_id, user, "debt", debt_id, "delete",
            f"Deleted Debt Boss: {existing['name']}", before=existing,
        )
        return json_response({"deleted": True, "id": debt_id})

    async def simulate_debts(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user)
        strategy = req.query.get("strategy", "avalanche")
        if strategy not in {"avalanche", "snowball"}:
            raise APIError(422, "strategy must be avalanche or snowball")
        extra_cents = int(req.query.get("extra_cents", "0") or 0)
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
        strat = "snowball" if strategy == "snowball" else "avalanche"
        return json_response(
            simulate_payoff(inputs, extra_monthly_cents=extra_cents, strategy=strat)
        )

    # --- Ventures ---
    def _enrich_venture(v: dict) -> dict:
        metrics = compute_venture_metrics(
            v["invested_cents"], v["realized_return_cents"], v["current_valuation_cents"]
        )
        return {**v, "metrics": metrics}

    async def list_ventures(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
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
            snapshots, base_currency=space["currency"], fx_rates_to_base=fx
        )
        return json_response({"ventures": enriched, "portfolio": portfolio})

    async def create_venture(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        data = req.json()
        name = require_str(data, "name", min_len=1, max_len=80).strip()
        venture_type = require_str(data, "venture_type", min_len=1, max_len=50).strip()
        currency = validate_currency(require_str(data, "currency", default="NGN"))
        start_date = require_str(data, "start_date", min_len=4, max_len=20)
        target_exit_date = optional_str(data, "target_exit_date")
        notes = require_str(data, "notes", default="", max_len=500)

        v_id = str(uuid.uuid4())
        now = _now_iso()
        await db.execute(
            """
            INSERT INTO ventures (
                id, space_id, name, venture_type, currency, status,
                invested_cents, realized_return_cents, current_valuation_cents,
                start_date, target_exit_date, notes, updated_at, created_by_uid
            ) VALUES (?, ?, ?, ?, ?, 'active', 0, 0, 0, ?, ?, ?, ?, ?)
            """,
            (
                v_id, space_id, name, venture_type, currency,
                start_date, target_exit_date, notes, now, user["id"],
            ),
        )
        v = await db.fetch_one("SELECT * FROM ventures WHERE id = ?", (v_id,))
        assert v is not None
        await _record_audit(
            space_id, user, "venture", v_id, "create", f"Created Expedition: {name}", after=v
        )
        return json_response({"venture": _enrich_venture(v)}, status_code=201)

    async def deploy_venture_capital(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        venture_id = req.params["venture_id"]
        data = req.json()
        amount_cents = require_int(data, "amount_cents", gt_val=0, max_val=MAX_CENTS)
        account_id = optional_str(data, "account_id")
        month_key = require_month_key(data, "month_key")

        v = await db.fetch_one(
            "SELECT * FROM ventures WHERE id = ? AND space_id = ?",
            (venture_id, space_id),
        )
        if v is None:
            raise APIError(404, "Venture not found")

        now = _now_iso()
        await db.execute(
            "UPDATE ventures SET invested_cents = invested_cents + ?, "
            "current_valuation_cents = current_valuation_cents + ?, updated_at = ? WHERE id = ?",
            (amount_cents, amount_cents, now, venture_id),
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
                str(uuid.uuid4()), space_id, amount_cents, v["currency"],
                f"Capital: {v['name']}", user["id"], account_id, venture_id, month_key, now, now,
            ),
        )
        if account_id:
            await db.execute(
                "UPDATE accounts SET balance_cents = balance_cents - ?, updated_at = ? "
                "WHERE id = ? AND space_id = ?",
                (amount_cents, now, account_id, space_id),
            )
        await _award_xp_and_streak(space_id, user["id"], "venture_capital")
        updated = await db.fetch_one("SELECT * FROM ventures WHERE id = ?", (venture_id,))
        assert updated is not None
        return json_response({"venture": _enrich_venture(updated)})

    async def log_venture_return(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        venture_id = req.params["venture_id"]
        data = req.json()
        amount_cents = require_int(data, "amount_cents", gt_val=0, max_val=MAX_CENTS)
        account_id = optional_str(data, "account_id")
        month_key = require_month_key(data, "month_key")
        sweep_target = require_enum(
            data, "sweep_target", {"pool", "savings", "reinvest"}, default="pool"
        )

        v = await db.fetch_one(
            "SELECT * FROM ventures WHERE id = ? AND space_id = ?",
            (venture_id, space_id),
        )
        if v is None:
            raise APIError(404, "Venture not found")

        now = _now_iso()
        await db.execute(
            "UPDATE ventures SET realized_return_cents = realized_return_cents + ?, "
            "updated_at = ? WHERE id = ?",
            (amount_cents, now, venture_id),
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
                str(uuid.uuid4()), space_id, amount_cents, v["currency"],
                f"Return ({sweep_target}): {v['name']}", user["id"], account_id,
                venture_id, month_key, now, f"sweep={sweep_target}", now,
            ),
        )
        if account_id and sweep_target in {"pool", "savings"}:
            await db.execute(
                "UPDATE accounts SET balance_cents = balance_cents + ?, updated_at = ? "
                "WHERE id = ? AND space_id = ?",
                (amount_cents, now, account_id, space_id),
            )
        await _award_xp_and_streak(space_id, user["id"], "venture_return")
        updated = await db.fetch_one("SELECT * FROM ventures WHERE id = ?", (venture_id,))
        assert updated is not None
        return json_response({"venture": _enrich_venture(updated)})

    async def update_venture_valuation(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        venture_id = req.params["venture_id"]
        val_cents = require_int(req.json(), "current_valuation_cents", min_val=0, max_val=MAX_CENTS)
        v = await db.fetch_one(
            "SELECT * FROM ventures WHERE id = ? AND space_id = ?",
            (venture_id, space_id),
        )
        if v is None:
            raise APIError(404, "Venture not found")
        await db.execute(
            "UPDATE ventures SET current_valuation_cents = ?, updated_at = ? WHERE id = ?",
            (val_cents, _now_iso(), venture_id),
        )
        updated = await db.fetch_one("SELECT * FROM ventures WHERE id = ?", (venture_id,))
        assert updated is not None
        return json_response({"venture": _enrich_venture(updated)})

    async def update_venture(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        venture_id = req.params["venture_id"]
        existing = await db.fetch_one(
            "SELECT * FROM ventures WHERE id = ? AND space_id = ?",
            (venture_id, space_id),
        )
        if existing is None:
            raise APIError(404, "Venture not found")
        _require_creator(existing, user)
        data = req.json()
        name = (
            require_str(data, "name", min_len=1, max_len=80).strip()
            if data.get("name") is not None
            else existing["name"]
        )
        v_status = (
            require_enum(data, "status", {"active", "exited", "paused"})
            if data.get("status") is not None
            else existing["status"]
        )
        val_cents = (
            require_int(data, "current_valuation_cents", min_val=0, max_val=MAX_CENTS)
            if data.get("current_valuation_cents") is not None
            else existing["current_valuation_cents"]
        )
        await db.execute(
            "UPDATE ventures SET name = ?, status = ?, current_valuation_cents = ?, "
            "updated_at = ? WHERE id = ?",
            (name, v_status, val_cents, _now_iso(), venture_id),
        )
        updated = await db.fetch_one("SELECT * FROM ventures WHERE id = ?", (venture_id,))
        assert updated is not None
        await _record_audit(
            space_id, user, "venture", venture_id, "update",
            f"Updated Expedition: {name}", before=existing, after=updated,
        )
        return json_response({"venture": _enrich_venture(updated)})

    async def delete_venture(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        venture_id = req.params["venture_id"]
        existing = await db.fetch_one(
            "SELECT * FROM ventures WHERE id = ? AND space_id = ?",
            (venture_id, space_id),
        )
        if existing is None:
            raise APIError(404, "Venture not found")
        _require_creator(existing, user)
        await db.execute(
            "UPDATE transactions SET linked_venture_id = NULL WHERE linked_venture_id = ?",
            (venture_id,),
        )
        await db.execute("DELETE FROM ventures WHERE id = ?", (venture_id,))
        await _record_audit(
            space_id, user, "venture", venture_id, "delete",
            f"Deleted Expedition: {existing['name']}", before=existing,
        )
        return json_response({"deleted": True, "id": venture_id})

    # --- Gamification, Kudos & Money Date ---
    async def get_gamification(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        month = req.query.get("month") or datetime.now(UTC).strftime("%Y-%m")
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
            {**c, "completed": evaluate_challenge(c["rule_type"], c["target_value"], stats)}
            for c in challenges
        ]
        return json_response({
            **rank_info,
            "active_streak_days": space["active_streak_days"],
            "challenges": evaluated,
            "stats": stats,
        })

    async def create_challenge(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        data = req.json()
        title = require_str(data, "title", min_len=1, max_len=100).strip()
        description = require_str(data, "description", default="", max_len=300).strip()
        rule_type = require_str(data, "rule_type", min_len=1, max_len=40)
        target_value = require_float(data, "target_value", min_val=0.0)
        xp_reward = require_int(data, "xp_reward", default=50, min_val=10, max_val=500)
        month_key = require_month_key(data, "month_key")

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
                ch_id, space_id, title, description, rule_type,
                target_value, xp_reward, month_key, user["id"], now,
            ),
        )
        ch = await db.fetch_one("SELECT * FROM challenges WHERE id = ?", (ch_id,))
        return json_response({"challenge": ch}, status_code=201)

    async def list_kudos(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user)
        rows = await db.fetch_all(
            "SELECT * FROM kudos WHERE space_id = ? ORDER BY created_at DESC LIMIT 30",
            (space_id,),
        )
        return json_response({"kudos": rows})

    async def send_kudos(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        data = req.json()
        message = require_str(data, "message", min_len=1, max_len=240).strip()
        context_label = require_str(data, "context_label", default="", max_len=80)
        to_uid = optional_str(data, "to_uid")
        if not to_uid:
            other = await db.fetch_one(
                "SELECT user_id FROM members WHERE space_id = ? AND user_id != ?",
                (space_id, user["id"]),
            )
            to_uid = other["user_id"] if other else user["id"]

        k_id = str(uuid.uuid4())
        now = _now_iso()
        await db.execute(
            "INSERT INTO kudos (id, space_id, from_uid, to_uid, message, "
            "context_label, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (k_id, space_id, user["id"], to_uid, message, context_label, now),
        )
        k = await db.fetch_one("SELECT * FROM kudos WHERE id = ?", (k_id,))
        await _notify_space_partners(
            db,
            space_id=space_id,
            actor_uid=user["id"],
            target_uid=to_uid,
            title=f"High-Five from {user['display_name']}!",
            body=message,
            entity_type="kudos",
            entity_id=k_id,
            target_url=_build_target_url(
                tab="quests",
                space_id=space_id,
                kudos_id=k_id,
            ),
        )
        return json_response({"kudos": k}, status_code=201)

    async def get_closeout(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        month = req.query.get("month") or datetime.now(UTC).strftime("%Y-%m")
        space_id = await _require_active_space_id(user)
        row = await db.fetch_one(
            "SELECT * FROM closeouts WHERE space_id = ? AND month_key = ?",
            (space_id, month),
        )
        if row is None:
            return json_response({
                "closeout": {
                    "space_id": space_id,
                    "month_key": month,
                    "completed_steps": [],
                    "surplus_cents": 0,
                    "surplus_allocation_note": "",
                }
            })
        return json_response({
            "closeout": {
                **row,
                "completed_steps": json.loads(row.get("completed_steps_json") or "[]"),
            }
        })

    async def save_closeout(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        data = req.json()
        month_key = require_month_key(data, "month_key")
        completed_steps = require_str_list(data, "completed_steps")
        surplus_cents = require_int(data, "surplus_cents", default=0)
        note = require_str(data, "surplus_allocation_note", default="", max_len=300)

        existing = await db.fetch_one(
            "SELECT * FROM closeouts WHERE space_id = ? AND month_key = ?",
            (space_id, month_key),
        )
        now = _now_iso()
        steps_json = json.dumps(completed_steps)
        if existing is None:
            await db.execute(
                """
                INSERT INTO closeouts (
                    space_id, month_key, completed_steps_json, surplus_cents,
                    surplus_allocation_note, closed_by_uid, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (space_id, month_key, steps_json, surplus_cents, note, user["id"], now),
            )
            await _award_xp_and_streak(space_id, user["id"], "money_date_closeout")
        else:
            await db.execute(
                """
                UPDATE closeouts SET completed_steps_json = ?, surplus_cents = ?,
                surplus_allocation_note = ?, closed_by_uid = ?, updated_at = ?
                WHERE space_id = ? AND month_key = ?
                """,
                (steps_json, surplus_cents, note, user["id"], now, space_id, month_key),
            )
        return json_response({
            "closeout": {
                "space_id": space_id,
                "month_key": month_key,
                "completed_steps": completed_steps,
                "surplus_cents": surplus_cents,
                "surplus_allocation_note": note,
            }
        })

    async def list_audit_logs(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user)
        limit = min(100, max(1, int(req.query.get("limit", "50") or 50)))
        rows = await db.fetch_all(
            "SELECT * FROM audit_logs WHERE space_id = ? ORDER BY created_at DESC LIMIT ?",
            (space_id, limit),
        )
        return json_response({"audit_logs": rows})

    # Register all routes (order static routes before parameterized routes)
    app.add_route("GET", "/api/health", health)
    app.add_route("GET", "/api/me", get_me)
    app.add_route("PATCH", "/api/profile", update_profile)
    app.add_route("GET", "/api/spaces", list_user_spaces)
    app.add_route("POST", "/api/spaces", create_space)
    app.add_route("POST", "/api/spaces/join", join_space)
    app.add_route("GET", "/api/spaces/current", get_current_space)
    app.add_route("PATCH", "/api/spaces/current", update_space_settings)
    app.add_route("POST", "/api/spaces/current/exit", exit_space)
    app.add_route("POST", "/api/spaces/current/close", close_space)
    app.add_route("DELETE", "/api/spaces/current", delete_space)
    app.add_route("POST", "/api/spaces/{space_id}/activate", activate_space)
    app.add_route("GET", "/api/spaces/{space_id}", get_space)
    app.add_route("GET", "/api/accounts", list_accounts)
    app.add_route("POST", "/api/accounts", create_account)
    app.add_route("POST", "/api/partners/{user_id}/fund", fund_partner_wallet)
    app.add_route("GET", "/api/budgets", list_budgets)
    app.add_route("POST", "/api/budgets", create_budget)
    app.add_route("PATCH", "/api/budgets/{budget_id}", update_budget)
    app.add_route("DELETE", "/api/budgets/{budget_id}", delete_budget)
    app.add_route("GET", "/api/transactions/export.csv", export_transactions_csv)
    app.add_route("GET", "/api/transactions", list_transactions)
    app.add_route("POST", "/api/transactions", create_transaction)
    async def get_overview_trends(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user)
        end_month = req.query.get("month") or datetime.now(UTC).strftime("%Y-%m")
        try:
            count = min(12, max(1, int(req.query.get("months", "6") or 6)))
        except ValueError:
            count = 6
        month_keys = _prev_month_keys(end_month, count)
        placeholders = ",".join("?" for _ in month_keys)
        tx_rows = await db.fetch_all(
            f"SELECT month_key, type, amount_cents FROM transactions "
            f"WHERE space_id = ? AND month_key IN ({placeholders})",
            (space_id, *month_keys),
        )
        totals: dict[str, dict[str, int]] = {
            mk: {"inflows_cents": 0, "expenses_cents": 0} for mk in month_keys
        }
        for row in tx_rows:
            mk = row["month_key"]
            amt = int(row["amount_cents"])
            if row["type"] in {"pool_deposit", "venture_return"}:
                totals[mk]["inflows_cents"] += amt
            elif row["type"] in {"expense", "debt_payment", "goal_contribution", "venture_capital"}:
                totals[mk]["expenses_cents"] += amt

        series = [
            {
                "month_key": mk,
                "inflows_cents": totals[mk]["inflows_cents"],
                "expenses_cents": totals[mk]["expenses_cents"],
                "net_cents": totals[mk]["inflows_cents"] - totals[mk]["expenses_cents"],
            }
            for mk in month_keys
        ]

        cat_rows = await db.fetch_all(
            """
            SELECT COALESCE(b.name, 'Uncategorized') AS name,
                   COALESCE(b.bucket, 'needs') AS bucket,
                   SUM(t.amount_cents) AS total_cents
            FROM transactions t
            LEFT JOIN budgets b ON b.id = t.category_id
            WHERE t.space_id = ? AND t.month_key = ? AND t.type = 'expense'
            GROUP BY COALESCE(b.name, 'Uncategorized'), COALESCE(b.bucket, 'needs')
            ORDER BY total_cents DESC
            LIMIT 8
            """,
            (space_id, end_month),
        )
        return json_response({"month_key": end_month, "series": series, "categories": cat_rows})

    async def upload_transaction_receipt(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        tx_id = req.params["tx_id"]
        tx = await db.fetch_one(
            "SELECT * FROM transactions WHERE id = ? AND space_id = ?",
            (tx_id, space_id),
        )
        if tx is None:
            raise APIError(404, "Transaction not found")
        _require_creator(tx, user, field="actor_uid")

        data = req.json()
        content_type = require_str(data, "content_type", min_len=3, max_len=64).strip().lower()
        if content_type not in ALLOWED_RECEIPT_TYPES:
            raise APIError(422, "Unsupported receipt file type")
        data_b64 = require_str(data, "data_base64", min_len=4, max_len=8_000_000).strip()
        try:
            raw = base64.b64decode(data_b64, validate=True)
        except Exception as exc:
            raise APIError(422, "Invalid base64 receipt payload") from exc
        if len(raw) > MAX_RECEIPT_BYTES:
            raise APIError(422, "Receipt must be 5 MB or smaller")

        key = f"{space_id}/{tx_id}/{uuid.uuid4()}"
        old_key = tx.get("receipt_key")
        await receipt_store.put(key, content_type, data_b64)
        if old_key:
            await receipt_store.delete(old_key)
        await db.execute(
            "UPDATE transactions SET receipt_key = ?, receipt_content_type = ? WHERE id = ?",
            (key, content_type, tx_id),
        )
        updated = await db.fetch_one("SELECT * FROM transactions WHERE id = ?", (tx_id,))
        await _record_audit(
            space_id, user, "transaction", tx_id, "update",
            f"Attached receipt to {tx['title']}",
        )
        return json_response({"transaction": updated})

    async def get_transaction_receipt(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user)
        tx_id = req.params["tx_id"]
        tx = await db.fetch_one(
            "SELECT * FROM transactions WHERE id = ? AND space_id = ?",
            (tx_id, space_id),
        )
        if tx is None:
            raise APIError(404, "Transaction not found")
        key = tx.get("receipt_key")
        if not key:
            raise APIError(404, "No receipt attached")
        item = await receipt_store.get(key)
        if item is None:
            raise APIError(404, "Receipt object not found")
        content_type, data_b64 = item
        return json_response({"content_type": content_type, "data_base64": data_b64})

    async def delete_transaction_receipt(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        tx_id = req.params["tx_id"]
        tx = await db.fetch_one(
            "SELECT * FROM transactions WHERE id = ? AND space_id = ?",
            (tx_id, space_id),
        )
        if tx is None:
            raise APIError(404, "Transaction not found")
        _require_creator(tx, user, field="actor_uid")
        key = tx.get("receipt_key")
        if key:
            await receipt_store.delete(key)
        await db.execute(
            "UPDATE transactions SET receipt_key = NULL, receipt_content_type = NULL WHERE id = ?",
            (tx_id,),
        )
        updated = await db.fetch_one("SELECT * FROM transactions WHERE id = ?", (tx_id,))
        return json_response({"transaction": updated})

    allowed_reactions = {"👍", "❤️", "👏", "🤔"}

    async def get_transaction_engagement(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user)
        tx_id = req.params["tx_id"]
        tx = await db.fetch_one(
            "SELECT id FROM transactions WHERE id = ? AND space_id = ?",
            (tx_id, space_id),
        )
        if tx is None:
            raise APIError(404, "Transaction not found")
        reactions = await db.fetch_all(
            "SELECT tx_id, user_id, emoji, created_at FROM transaction_reactions "
            "WHERE tx_id = ? AND space_id = ?",
            (tx_id, space_id),
        )
        comments = await db.fetch_all(
            "SELECT id, tx_id, user_id, author_name, body, created_at "
            "FROM transaction_comments WHERE tx_id = ? AND space_id = ? "
            "ORDER BY created_at ASC",
            (tx_id, space_id),
        )
        return json_response({"reactions": reactions, "comments": comments})

    async def toggle_transaction_reaction(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        tx_id = req.params["tx_id"]
        tx = await db.fetch_one(
            "SELECT id, title, actor_uid, month_key FROM transactions "
            "WHERE id = ? AND space_id = ?",
            (tx_id, space_id),
        )
        if tx is None:
            raise APIError(404, "Transaction not found")
        data = req.json()
        emoji = require_str(data, "emoji", min_len=1, max_len=16).strip()
        if emoji not in allowed_reactions:
            raise APIError(422, "Unsupported reaction emoji")

        existing = await db.fetch_one(
            "SELECT emoji FROM transaction_reactions "
            "WHERE tx_id = ? AND user_id = ? AND emoji = ?",
            (tx_id, user["id"], emoji),
        )
        if existing:
            await db.execute(
                "DELETE FROM transaction_reactions WHERE tx_id = ? AND user_id = ? AND emoji = ?",
                (tx_id, user["id"], emoji),
            )
            toggled = "removed"
        else:
            await db.execute(
                "INSERT INTO transaction_reactions (tx_id, space_id, user_id, emoji, created_at) "
                "VALUES (?, ?, ?, ?, ?)",
                (tx_id, space_id, user["id"], emoji, _now_iso()),
            )
            toggled = "added"
            # In-app notification only to the log creator (no Web Push)
            if tx.get("actor_uid") and tx["actor_uid"] != user["id"]:
                await _notify_space_partners(
                    db,
                    space_id=space_id,
                    actor_uid=user["id"],
                    target_uid=tx["actor_uid"],
                    title=f"{user['display_name']} reacted {emoji}",
                    body=f"On your Campfire Log: {tx['title']}",
                    entity_type="transaction",
                    entity_id=tx_id,
                    month_key=tx.get("month_key"),
                    target_url=_build_target_url(
                        tab="ledger",
                        space_id=space_id,
                        month_key=tx.get("month_key"),
                        tx_id=tx_id,
                    ),
                )

        reactions = await db.fetch_all(
            "SELECT tx_id, user_id, emoji, created_at FROM transaction_reactions "
            "WHERE tx_id = ? AND space_id = ?",
            (tx_id, space_id),
        )
        return json_response({"toggled": toggled, "reactions": reactions})

    async def add_transaction_comment(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        space_id = await _require_active_space_id(user, require_open=True)
        tx_id = req.params["tx_id"]
        tx = await db.fetch_one(
            "SELECT id, title, actor_uid, month_key FROM transactions "
            "WHERE id = ? AND space_id = ?",
            (tx_id, space_id),
        )
        if tx is None:
            raise APIError(404, "Transaction not found")
        data = req.json()
        body = require_str(data, "body", min_len=1, max_len=300).strip()
        if not body:
            raise APIError(422, "Comment cannot be empty")
        cid = str(uuid.uuid4())
        now = _now_iso()
        await db.execute(
            """
            INSERT INTO transaction_comments (
                id, tx_id, space_id, user_id, author_name, body, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (cid, tx_id, space_id, user["id"], user["display_name"], body, now),
        )
        comment = await db.fetch_one(
            "SELECT id, tx_id, user_id, author_name, body, created_at "
            "FROM transaction_comments WHERE id = ?",
            (cid,),
        )
        # In-app notification only to the log creator (no Web Push)
        if tx.get("actor_uid") and tx["actor_uid"] != user["id"]:
            await _notify_space_partners(
                db,
                space_id=space_id,
                actor_uid=user["id"],
                target_uid=tx["actor_uid"],
                title=f"{user['display_name']} commented on {tx['title']}",
                body=body,
                entity_type="transaction",
                entity_id=tx_id,
                month_key=tx.get("month_key"),
                target_url=_build_target_url(
                    tab="ledger",
                    space_id=space_id,
                    month_key=tx.get("month_key"),
                    tx_id=tx_id,
                ),
            )
        return json_response({"comment": comment}, status_code=201)

    app.add_route("PATCH", "/api/transactions/{tx_id}", update_transaction)
    app.add_route("DELETE", "/api/transactions/{tx_id}", delete_transaction)
    app.add_route("POST", "/api/transactions/{tx_id}/receipt", upload_transaction_receipt)
    app.add_route("GET", "/api/transactions/{tx_id}/receipt", get_transaction_receipt)
    app.add_route("DELETE", "/api/transactions/{tx_id}/receipt", delete_transaction_receipt)
    app.add_route("GET", "/api/transactions/{tx_id}/engagement", get_transaction_engagement)
    app.add_route("POST", "/api/transactions/{tx_id}/reactions", toggle_transaction_reaction)
    app.add_route("POST", "/api/transactions/{tx_id}/comments", add_transaction_comment)
    app.add_route("GET", "/api/overview/trends", get_overview_trends)
    app.add_route("GET", "/api/overview", get_overview)
    app.add_route("GET", "/api/bills", list_bills)
    app.add_route("POST", "/api/bills", create_bill)
    app.add_route("PATCH", "/api/bills/{bill_id}", update_bill)
    app.add_route("DELETE", "/api/bills/{bill_id}", delete_bill)
    app.add_route("POST", "/api/bills/{bill_id}/pay", pay_bill)
    app.add_route("GET", "/api/goals", list_goals)
    app.add_route("POST", "/api/goals", create_goal)
    app.add_route("PATCH", "/api/goals/{goal_id}", update_goal)
    app.add_route("DELETE", "/api/goals/{goal_id}", delete_goal)
    app.add_route("POST", "/api/goals/{goal_id}/contribute", contribute_goal)
    app.add_route("GET", "/api/debts/simulate", simulate_debts)
    app.add_route("GET", "/api/debts", list_debts)
    app.add_route("POST", "/api/debts", create_debt)
    app.add_route("PATCH", "/api/debts/{debt_id}", update_debt)
    app.add_route("DELETE", "/api/debts/{debt_id}", delete_debt)
    app.add_route("POST", "/api/debts/{debt_id}/pay", pay_debt)
    app.add_route("GET", "/api/ventures", list_ventures)
    app.add_route("POST", "/api/ventures", create_venture)
    app.add_route("PATCH", "/api/ventures/{venture_id}", update_venture)
    app.add_route("DELETE", "/api/ventures/{venture_id}", delete_venture)
    app.add_route("POST", "/api/ventures/{venture_id}/capital", deploy_venture_capital)
    app.add_route("POST", "/api/ventures/{venture_id}/return", log_venture_return)
    app.add_route("POST", "/api/ventures/{venture_id}/valuation", update_venture_valuation)
    app.add_route("GET", "/api/gamification", get_gamification)
    app.add_route("POST", "/api/challenges", create_challenge)
    app.add_route("GET", "/api/kudos", list_kudos)
    app.add_route("POST", "/api/kudos", send_kudos)
    app.add_route("GET", "/api/closeouts", get_closeout)
    app.add_route("POST", "/api/closeouts", save_closeout)
    async def list_notifications(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        rows = await db.fetch_all(
            "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
            (user["id"],),
        )
        unread = sum(1 for r in rows if not r.get("is_read"))
        return json_response({"notifications": rows, "unread_count": unread})

    async def mark_notifications_read(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        data = req.json()
        if data.get("all"):
            await db.execute(
                "UPDATE notifications SET is_read = 1 WHERE user_id = ?",
                (user["id"],),
            )
        else:
            notif_id = optional_str(data, "id")
            if notif_id:
                await db.execute(
                    "UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?",
                    (notif_id, user["id"]),
                )
        return json_response({"ok": True})

    async def get_notification_preferences(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        prefs = await _get_or_create_notification_prefs(db, user["id"])
        return json_response({"preferences": prefs})

    async def update_notification_preferences(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        prefs = await _get_or_create_notification_prefs(db, user["id"])
        data = req.json()
        reminder_time = prefs["reminder_time"]
        if "reminder_time" in data and data["reminder_time"] is not None:
            try:
                reminder_time = validate_reminder_time(str(data["reminder_time"]))
            except ValueError as exc:
                raise APIError(422, str(exc)) from exc
        timezone = prefs["timezone"]
        if "timezone" in data and data["timezone"] is not None:
            timezone = require_str(data, "timezone", min_len=1, max_len=64).strip()
        daily_enabled = int(
            require_bool(
                data, "daily_reminder_enabled", default=bool(prefs["daily_reminder_enabled"])
            )
        )
        bill_enabled = int(
            require_bool(
                data, "bill_reminders_enabled", default=bool(prefs["bill_reminders_enabled"])
            )
        )
        partner_enabled = int(
            require_bool(
                data, "partner_alerts_enabled", default=bool(prefs["partner_alerts_enabled"])
            )
        )
        money_date_enabled = int(
            require_bool(data, "money_date_enabled", default=bool(prefs["money_date_enabled"]))
        )
        await db.execute(
            """
            UPDATE notification_preferences
            SET daily_reminder_enabled = ?, reminder_time = ?, timezone = ?,
                bill_reminders_enabled = ?, partner_alerts_enabled = ?,
                money_date_enabled = ?, updated_at = ?
            WHERE user_id = ?
            """,
            (
                daily_enabled,
                reminder_time,
                timezone,
                bill_enabled,
                partner_enabled,
                money_date_enabled,
                _now_iso(),
                user["id"],
            ),
        )
        updated = await _get_or_create_notification_prefs(db, user["id"])
        return json_response({"preferences": updated})

    async def get_vapid_public_key(req: RequestContext) -> ResponsePayload:
        await current_user(req)
        return json_response({"public_key": vapid_public_key, "configured": bool(vapid_public_key)})

    async def subscribe_push(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        data = req.json()
        endpoint = require_str(data, "endpoint", min_len=1, max_len=1024).strip()
        keys = data.get("keys") if isinstance(data.get("keys"), dict) else {}
        p256dh = str(keys.get("p256dh") or "").strip()
        auth = str(keys.get("auth") or "").strip()
        if not p256dh or not auth:
            raise APIError(422, "keys.p256dh and keys.auth are required")
        existing = await db.fetch_one(
            "SELECT id FROM push_subscriptions WHERE endpoint = ?", (endpoint,)
        )
        if existing:
            await db.execute(
                "UPDATE push_subscriptions SET user_id = ?, p256dh = ?, auth = ? "
                "WHERE endpoint = ?",
                (user["id"], p256dh, auth, endpoint),
            )
            sub_id = existing["id"]
        else:
            sub_id = str(uuid.uuid4())
            await db.execute(
                "INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (sub_id, user["id"], endpoint, p256dh, auth, _now_iso()),
            )
        return json_response({"subscribed": True, "id": sub_id}, status_code=201)

    async def unsubscribe_push(req: RequestContext) -> ResponsePayload:
        user = await current_user(req)
        data = req.json()
        endpoint = require_str(data, "endpoint", min_len=1, max_len=1024).strip()
        await db.execute(
            "DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?",
            (user["id"], endpoint),
        )
        return json_response({"unsubscribed": True})

    app.add_route("GET", "/api/audit-logs", list_audit_logs)
    app.add_route("GET", "/api/notifications", list_notifications)
    app.add_route("POST", "/api/notifications/read", mark_notifications_read)
    app.add_route("GET", "/api/notifications/preferences", get_notification_preferences)
    app.add_route("PATCH", "/api/notifications/preferences", update_notification_preferences)
    app.add_route("GET", "/api/push/vapid-public-key", get_vapid_public_key)
    app.add_route("POST", "/api/push/subscribe", subscribe_push)
    app.add_route("DELETE", "/api/push/unsubscribe", unsubscribe_push)

    return app
