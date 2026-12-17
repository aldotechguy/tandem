const TZ_SUFFIX_RE = /(Z|[+-]\d{2}:\d{2})$/i;

/**
 * Parse an ISO timestamp string from the backend (UTC) into a Date object.
 * If no timezone suffix is present, treat it as UTC rather than local time.
 */
export function parseUtcTimestamp(iso: string): Date {
  const trimmed = iso.trim();
  if (!trimmed) return new Date(NaN);
  // Date-only strings (YYYY-MM-DD) should stay on that calendar day in local time
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(`${trimmed}T12:00:00`);
  }
  const normalized = TZ_SUFFIX_RE.test(trimmed) ? trimmed : `${trimmed}Z`;
  return new Date(normalized);
}

/** Return YYYY-MM-DD in the user's local timezone. */
export function getLocalDateInputValue(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Return YYYY-MM in the user's local timezone. */
export function getLocalMonthKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/** Convert a UTC ISO timestamp to local YYYY-MM-DD for <input type="date">. */
export function toLocalDateInputValue(iso: string): string {
  const parsed = parseUtcTimestamp(iso);
  if (Number.isNaN(parsed.getTime())) return iso.slice(0, 10);
  return getLocalDateInputValue(parsed);
}

/** Convert a local YYYY-MM-DD picker value to a UTC ISO string at local noon. */
export function localDateToUtcIso(dateStr: string): string {
  const localNoon = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(localNoon.getTime())) return `${dateStr}T12:00:00+00:00`;
  return localNoon.toISOString();
}

/** Format a UTC ISO timestamp as a localized date in the user's local timezone. */
export function formatLocalDate(iso: string): string {
  const parsed = parseUtcTimestamp(iso);
  if (Number.isNaN(parsed.getTime())) return iso.slice(0, 10);
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(parsed);
}

/** Format a UTC ISO timestamp as a localized date + time in the user's local timezone. */
export function formatLocalDateTime(iso: string): string {
  const parsed = parseUtcTimestamp(iso);
  if (Number.isNaN(parsed.getTime())) return iso.slice(0, 16).replace('T', ' ');
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed);
}
