import { describe, expect, it } from 'vitest';
import {
  formatLocalDate,
  formatLocalDateTime,
  getLocalDateInputValue,
  getLocalMonthKey,
  localDateToUtcIso,
  parseUtcTimestamp,
  toLocalDateInputValue,
} from './datetime';

describe('datetime local timezone helpers', () => {
  it('treats timezone-less ISO timestamps as UTC', () => {
    const withZ = parseUtcTimestamp('2026-12-17T08:15:00Z').getTime();
    const withoutZ = parseUtcTimestamp('2026-12-17T08:15:00').getTime();
    expect(withoutZ).toBe(withZ);
  });

  it('formats local date input and month key from local calendar fields', () => {
    const localDate = new Date(2026, 11, 17, 0, 15, 0); // Dec 17 00:15 local
    expect(getLocalDateInputValue(localDate)).toBe('2026-12-17');
    expect(getLocalMonthKey(localDate)).toBe('2026-12');
  });

  it('converts UTC timestamp to local date input and formats date/time', () => {
    const sample = '2026-12-17T12:00:00+00:00';
    expect(toLocalDateInputValue(sample)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(localDateToUtcIso('2026-12-17')).toMatch(/Z$/);
    expect(formatLocalDate(sample).length).toBeGreaterThan(4);
    expect(formatLocalDateTime(sample).length).toBeGreaterThan(8);
  });
});
