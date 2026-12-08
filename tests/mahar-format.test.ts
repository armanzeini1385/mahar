import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, formatMonthLabel, formatNumber, formatShortDate } from '@/lib/format';
import { relativeTime } from '@/lib/utils';

/**
 * A blank page is the failure mode this guards: seed rows legitimately carry unset
 * dates (a `todo` timeline step has no `at`, an unquoted RFQ no `validUntil`), and
 * Intl throws RangeError on Invalid Date, which took down /app/rfq/RFQ-109 entirely.
 */
describe('date formatters tolerate unset dates', () => {
  const unset = ['', '—', 'not-a-date', undefined as unknown as string];

  it.each(unset)('formatDate(%o) returns a placeholder instead of throwing', (value) => {
    expect(() => formatDate(value, 'fa')).not.toThrow();
    expect(formatDate(value, 'fa')).toBe('—');
  });

  it.each(unset)('formatDateTime(%o) returns a placeholder instead of throwing', (value) => {
    expect(() => formatDateTime(value, 'fa')).not.toThrow();
    expect(formatDateTime(value, 'fa')).toBe('—');
  });

  it.each(unset)('formatShortDate(%o) returns a placeholder instead of throwing', (value) => {
    expect(() => formatShortDate(value, 'fa')).not.toThrow();
    expect(formatShortDate(value, 'fa')).toBe('—');
  });

  it('keeps rendering a real timestamp in Jalali year form', () => {
    const fa = formatDateTime('2026-12-05T10:20:00.000Z', 'fa');
    expect(fa).not.toBe('—');
    expect(fa).toMatch(/[۰-۹]/);
    expect(formatDate('2026-12-05T10:20:00.000Z', 'en')).toMatch(/Dec/);
  });
});

/** Chart axes are built from `YYYY-MM` keys derived from order dates. */
describe('formatMonthLabel', () => {
  it('labels a well-formed period key', () => {
    expect(formatMonthLabel('2026-12', 'fa')).not.toBe('—');
    expect(formatMonthLabel('2026-12', 'en')).toMatch(/Dec/);
  });

  it('survives a malformed key rather than blanking the chart', () => {
    expect(() => formatMonthLabel('', 'fa')).not.toThrow();
    expect(formatMonthLabel('', 'fa')).toBe('—');
    expect(formatMonthLabel('۱۴۰۴', 'fa')).toBe('—');
  });
});

describe('relativeTime', () => {
  it('returns a placeholder for an unset timestamp instead of NaN units', () => {
    expect(relativeTime('', 'fa')).toBe('—');
  });

  it('describes a recent moment without a number of months', () => {
    expect(relativeTime(new Date(Date.now() - 5 * 60_000).toISOString(), 'fa')).toContain('دقیقه');
    expect(relativeTime(new Date(Date.now() - 40 * 864e5).toISOString(), 'fa')).toContain('ماه');
  });
});

describe('formatNumber locale rendering', () => {
  it('groups thousands per locale', () => {
    expect(formatNumber(1250000, 'fa')).toMatch(/^۱[٬,]۲۵۰[٬,]۰۰۰$/);
    expect(formatNumber(1250000, 'en')).toBe('1,250,000');
  });
});
