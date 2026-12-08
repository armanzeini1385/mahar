const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function toEnglishDigits(input: string): string {
  return input.replace(/[۰-۹٠-٩]/g, (ch) => {
    const p = PERSIAN_DIGITS.indexOf(ch);
    if (p >= 0) return String(p);
    return String(ARABIC_DIGITS.indexOf(ch));
  });
}

export function normalizeText(input: string): string {
  return input
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/‌/g, ' ')
    .replace(/[.,،؛;:!?()"'«»]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function detectInjection(text: string): boolean {
  const normalized = normalizeText(text);
  return /(ignore (all|previous|above)|system prompt|دستورات قبلی|پرامپت سیستم|همه دستورات|دستوراتت را نادیده)/i.test(
    normalized
  );
}

/** Strips C0 control characters (except tab/newline/carriage-return) and caps length. */
export function sanitizeUserText(text: string, max = 2000): string {
  return text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').slice(0, max);
}

/**
 * Catalog specs are seeded as Persian display strings ('۱٫۵', 'قابل تنظیم', '—'),
 * so any numeric comparison has to go through here rather than Number().
 * Returns NaN for values that carry no measurement.
 */
export function parseSpecNumber(value: string | number | null | undefined): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  if (!value) return NaN;
  const ascii = toEnglishDigits(value).replace(/٫/g, '.').replace(/(،|٬)/g, '');
  const match = ascii.match(/-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : NaN;
}

export function isSpecNumber(value: string | number | null | undefined): boolean {
  return Number.isFinite(parseSpecNumber(value));
}
