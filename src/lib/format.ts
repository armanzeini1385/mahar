import type { Locale } from '@/types';

type LocaleInput = Locale | boolean;

const normalizeLocale = (locale: LocaleInput): Locale =>
  typeof locale === 'boolean' ? (locale ? 'fa' : 'en') : locale;

const persianDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export const toPersianDigits = (value: string | number, locale: LocaleInput = true) =>
  normalizeLocale(locale) === 'fa'
    ? String(value).replace(/\d/g, (d) => persianDigits[Number(d)])
    : String(value);

export const formatNumber = (
  n: number,
  locale: LocaleInput,
  options?: Intl.NumberFormatOptions
) => {
  const formatted = new Intl.NumberFormat(
    normalizeLocale(locale) === 'fa' ? 'fa-IR' : 'en-US',
    options
  ).format(n);
  return formatted;
};

export const formatCurrency = (n: number, locale: LocaleInput) => {
  if (normalizeLocale(locale) === 'fa') {
    return `${formatNumber(Math.round(n), 'fa')} تومان`;
  }
  return `${formatNumber(Math.round(n), 'en')} IRT`;
};

export const formatPriceToman = (n: number, locale: LocaleInput) => formatCurrency(n, locale);

/**
 * Seed rows carry unset dates on purpose — a `todo` timeline step has no `at`,
 * an unquoted RFQ has no `validUntil`. Intl throws RangeError on Invalid Date,
 * which used to blank the whole page, so every date formatter starts here.
 */
const NO_DATE = '—';
const parseDate = (iso: string): Date | null => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const formatDate = (iso: string, locale: LocaleInput) => {
  const date = parseDate(iso);
  if (!date) return NO_DATE;
  if (normalizeLocale(locale) === 'fa') {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }).format(date);
  }
  return new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric' }).format(
    date
  );
};

export const formatDateTime = (iso: string, locale: LocaleInput) => {
  const date = parseDate(iso);
  if (!date) return NO_DATE;
  if (normalizeLocale(locale) === 'fa') {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(date);
  }
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date);
};

/** Month-only axis label from a `YYYY-MM` key, on the Jalali calendar the panels display. */
export const formatMonthLabel = (key: string, locale: LocaleInput) => {
  const date = parseDate(`${key}-01T00:00:00.000Z`);
  if (!date) return NO_DATE;
  return new Intl.DateTimeFormat(normalizeLocale(locale) === 'fa' ? 'fa-IR-u-ca-persian' : 'en-US', {
    month: 'short'
  }).format(date);
};

export const formatShortDate = (iso: string, locale: LocaleInput) => {
  const date = parseDate(iso);
  if (!date) return NO_DATE;
  if (normalizeLocale(locale) === 'fa') {
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { month: 'short', day: 'numeric' }).format(
      date
    );
  }
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date);
};

export const formatTime = (date: Date, locale: LocaleInput) =>
  new Intl.DateTimeFormat(normalizeLocale(locale) === 'fa' ? 'fa-IR' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit'
  }).format(date);

export const formatSeconds = (sec: number, locale: LocaleInput) => {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  const str = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return normalizeLocale(locale) === 'fa' ? toPersianDigits(str) : str;
};

export const jalaliWeekday = (date: Date, locale: LocaleInput) =>
  new Intl.DateTimeFormat(normalizeLocale(locale) === 'fa' ? 'fa-IR' : 'en-US', {
    weekday: 'long'
  }).format(date);

/** Saturday-first weekday index used across the app (0 = Saturday) */
export const weekIndex = (date: Date) => (date.getDay() + 1) % 7;

export const monthKey = (iso: string) => iso.slice(0, 7);
