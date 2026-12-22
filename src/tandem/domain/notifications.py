from __future__ import annotations

import calendar
import re
from datetime import UTC, datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

_TIME_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")

# Fallback fixed UTC offsets (in minutes) when system/Pyodide lacks tzdata
_COMMON_TZ_OFFSETS_MIN: dict[str, int] = {
    "UTC": 0,
    "Etc/UTC": 0,
    "GMT": 0,
    "Africa/Lagos": 60,
    "Africa/Accra": 0,
    "Africa/Nairobi": 180,
    "Africa/Johannesburg": 120,
    "Africa/Cairo": 120,
    "Europe/London": 0,
    "Europe/Paris": 60,
    "Europe/Berlin": 60,
    "America/New_York": -300,
    "America/Chicago": -360,
    "America/Denver": -420,
    "America/Los_Angeles": -480,
    "America/Toronto": -300,
    "Asia/Dubai": 240,
    "Asia/Kolkata": 330,
    "Asia/Singapore": 480,
    "Asia/Tokyo": 540,
    "Australia/Sydney": 600,
}


def validate_reminder_time(value: str) -> str:
    cleaned = value.strip()
    if not _TIME_RE.match(cleaned):
        raise ValueError("reminder_time must be in HH:MM 24-hour format")
    return cleaned


def resolve_timezone(tz_name: str | None):
    if not tz_name:
        return UTC
    cleaned = tz_name.strip()
    try:
        return ZoneInfo(cleaned)
    except (ZoneInfoNotFoundError, ValueError):
        offset_min = _COMMON_TZ_OFFSETS_MIN.get(cleaned)
        if offset_min is not None:
            return timezone(timedelta(minutes=offset_min))
        return UTC


def local_now_for_tz(now_utc: datetime, tz_name: str | None) -> datetime:
    if now_utc.tzinfo is None:
        now_utc = now_utc.replace(tzinfo=UTC)
    tz = resolve_timezone(tz_name)
    return now_utc.astimezone(tz)


def should_send_daily_reminder(
    *,
    enabled: bool,
    reminder_time: str,
    tz_name: str,
    last_daily_sent_date: str | None,
    logged_today: bool,
    now_utc: datetime,
) -> tuple[bool, str]:
    """Return (should_send, local_date_str) for the hourly cron evaluation."""
    local_dt = local_now_for_tz(now_utc, tz_name)
    local_date = local_dt.date().isoformat()
    if not enabled:
        return False, local_date
    if last_daily_sent_date == local_date:
        return False, local_date
    if logged_today:
        return False, local_date
    try:
        target_hour = int(reminder_time.split(":", 1)[0])
    except (ValueError, IndexError):
        target_hour = 20
    return local_dt.hour == target_hour, local_date


def is_bill_due_soon(due_day: int, last_paid_month_key: str | None, local_dt: datetime) -> bool:
    """True when an unpaid bill is due in 0, 1, or 2 days in the user's local month."""
    month_key = f"{local_dt.year:04d}-{local_dt.month:02d}"
    if last_paid_month_key == month_key:
        return False
    _, last_day = calendar.monthrange(local_dt.year, local_dt.month)
    effective_due = min(due_day, last_day)
    days_until = effective_due - local_dt.day
    return 0 <= days_until <= 2


def is_money_date_window(local_dt: datetime) -> bool:
    """True during the last 3 days of the user's local month."""
    _, last_day = calendar.monthrange(local_dt.year, local_dt.month)
    return local_dt.day >= last_day - 2
