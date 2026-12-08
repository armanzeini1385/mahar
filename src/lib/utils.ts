import { clsx, type ClassValue } from 'clsx';
import { toPersianDigits } from './format';

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

export const uid = (prefix = 'id') =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const nowIso = () => new Date().toISOString();

export const dayKey = (d: Date | string = new Date()) => {
  const date = typeof d === 'string' ? new Date(d) : d;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
};

export const monthKey = (d: Date | string = new Date()) => {
  const date = typeof d === 'string' ? new Date(d) : d;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};

export const weekIndex = (date: Date) => (date.getDay() + 1) % 7;

export const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
};

export const daysFromNow = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d;
};

export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export const round = (n: number, digits = 0) => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

export const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0);

export const avg = (arr: number[]) => (arr.length ? sum(arr) / arr.length : 0);

export const groupBy = <T, K extends string | number>(arr: T[], key: (item: T) => K) =>
  arr.reduce<Record<string, T[]>>((acc, item) => {
    const k = String(key(item));
    (acc[k] ||= []).push(item);
    return acc;
  }, {});

export const pct = (part: number, total: number) => (total === 0 ? 0 : Math.round((part / total) * 100));

export const downloadFile = (name: string, content: string, mime = 'text/plain') => {
  const blob = new Blob(['\ufeff' + content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
};

export const csvEscape = (value: string | number) => {
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const toCsv = (rows: (string | number)[][]) =>
  rows.map((r) => r.map(csvEscape).join(',')).join('\n');

export const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

export const relativeTime = (iso: string, locale: 'fa' | 'en') => {
  const at = new Date(iso).getTime();
  if (Number.isNaN(at)) return '—';
  const diff = Date.now() - at;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return locale === 'fa' ? 'همین حالا' : 'just now';
  if (mins < 60) return locale === 'fa' ? `${toPersianDigits(mins)} دقیقه پیش` : `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return locale === 'fa' ? `${toPersianDigits(hours)} ساعت پیش` : `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return locale === 'fa' ? `${toPersianDigits(days)} روز پیش` : `${days}d ago`;
  const months = Math.round(days / 30);
  return locale === 'fa' ? `${toPersianDigits(months)} ماه پیش` : `${months}mo ago`;
};

export const storage = {
  get<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* quota exceeded — ignore */
    }
  },
  remove(key: string) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }
};
