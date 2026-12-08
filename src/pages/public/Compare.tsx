/**
 * MAHAR comparison bench — up to three models side by side.
 * The winner of every numeric row is marked from the data itself, so the page
 * never needs a hand-written "best product" claim.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  BadgeCheck,
  Boxes,
  Check,
  ClipboardList,
  Clock,
  Gauge,
  Layers,
  Lock,
  MapPin,
  Plus,
  Ruler,
  Scale,
  Send,
  ShoppingCart,
  SlidersHorizontal,
  Tag,
  Trash2,
  Truck,
  Warehouse,
  Weight,
  X
} from 'lucide-react';
import { PublicFooter, PublicHeader } from '@/components/public-header';
import { MaharArt } from '@/components/mahar-art';
import { Badge, Button, EmptyState } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { CATEGORIES, STATUS_LABEL, STATUS_TONE } from '@/data/mahar/catalog';
import { activeProducts, compareOf, stockState } from '@/lib/mahar';
import type { Product } from '@/types/mahar';
import { formatCurrency, formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';
import { cn } from '@/lib/utils';

/** The catalog stores measures as display strings ("۸٫۴", "—", "قابل تنظیم"). */
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** Local helper: pull the first number out of a Persian/Arabic display string. */
function toNum(raw: string | number | null | undefined): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (!raw) return null;
  let normalized = '';
  for (const ch of raw) {
    const fi = FA_DIGITS.indexOf(ch);
    if (fi >= 0) {
      normalized += String(fi);
      continue;
    }
    const ai = AR_DIGITS.indexOf(ch);
    if (ai >= 0) {
      normalized += String(ai);
      continue;
    }
    if (ch === '٫' || ch === '.') {
      normalized += '.';
      continue;
    }
    if (ch === '٬' || ch === ',' || ch === '،') continue;
    if (ch >= '0' && ch <= '9') normalized += ch;
  }
  const hit = normalized.match(/\d+(?:\.\d+)?/);
  return hit ? Number(hit[0]) : null;
}

type Better = 'max' | 'min';

interface CompareRow {
  key: string;
  label: string;
  icon: ReactNode;
  render: (p: Product) => ReactNode;
  value?: (p: Product) => number | null;
  better?: Better;
  note?: string;
}

export default function Compare() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const toast = useUi((s) => s.toast);
  const toggleCompare = useMahar((s) => s.toggleCompare);
  const clearCompare = useMahar((s) => s.clearCompare);
  const addToCart = useMahar((s) => s.addToCart);
  const signedIn = db.currentUserId !== null;
  const items = compareOf(db, db.currentUserId);
  const [onlyDiff, setOnlyDiff] = useState(false);

  const rows: CompareRow[] = useMemo(
    () => [
      {
        key: 'figure',
        label: bi('نقشه', 'Figure'),
        icon: <Layers size={13} />,
        render: (p) => (
          <Link to={`/product/${p.code}`} className="group block overflow-hidden rounded-2xl border border-white/[0.07] bg-ink-950/40 p-1.5 transition hover:border-primary/40">
            <MaharArt code={p.code} kind={p.art} showLabels={false} className="transition group-hover:scale-[1.03]" />
          </Link>
        )
      },
      {
        key: 'name',
        label: bi('نام و خانواده', 'Name & family'),
        icon: <ClipboardList size={13} />,
        render: (p) => (
          <div className="min-w-0">
            <Link to={`/product/${p.code}`} className="block text-[13px] font-extrabold leading-6 transition hover:text-primary">
              {p.nameFa}
            </Link>
            <p className="mt-0.5 text-[10.5px] text-white/35" dir="ltr">
              {p.nameEn}
            </p>
            <p className="mt-1 truncate text-[10.5px] text-white/40">{p.family}</p>
          </div>
        )
      },
      {
        key: 'code',
        label: bi('کد فنی', 'Item code'),
        icon: <Tag size={13} />,
        render: (p) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-lg border border-primary/25 bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-bold text-primary">{p.code}</span>
            <span className="font-mono text-[10px] text-white/30">{CATEGORIES.find((c) => c.id === p.catId)?.code ?? '—'}</span>
          </div>
        )
      },
      {
        key: 'status',
        label: bi('وضعیت تأمین', 'Supply status'),
        icon: <BadgeCheck size={13} />,
        render: (p) => (
          <div className="flex flex-col items-start gap-1.5">
            <Badge tone={STATUS_TONE[p.status] ?? 'neutral'}>{STATUS_LABEL[p.status]}</Badge>
            <span className="text-[10.5px] text-white/35">{stockState(p).label}</span>
          </div>
        )
      },
      {
        key: 'price',
        label: bi('قیمت واحد', 'Unit price'),
        icon: <SlidersHorizontal size={13} />,
        note: bi('قیمت اعلامی، بدون مالیات و حمل', 'Published price, VAT and freight excluded'),
        render: (p) =>
          p.price === 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-steel/30 bg-steel/10 px-2 py-1 text-[11px] font-semibold text-steel">
              {bi('استعلامی', 'On request')}
            </span>
          ) : (
            <span className="display-num text-[14px] font-extrabold">{formatCurrency(p.price, locale)}</span>
          ),
        value: (p) => (p.price > 0 ? p.price : null),
        better: 'min'
      },
      {
        key: 'load',
        label: bi('بار مجاز', 'Allowable load'),
        icon: <Gauge size={13} />,
        render: (p) => <span className="display-num text-[13.5px] font-bold">{p.loadTons === '—' ? '—' : `${p.loadTons} ${bi('تن', 't')}`}</span>,
        value: (p) => toNum(p.loadTons),
        better: 'max'
      },
      {
        key: 'height',
        label: bi('حداکثر ارتفاع', 'Max height'),
        icon: <Ruler size={13} />,
        render: (p) => <span className="display-num text-[13.5px] font-bold">{p.maxHeightCm === '—' ? p.maxHeightCm : `${p.maxHeightCm} ${bi('سانتی‌متر', 'cm')}`}</span>,
        value: (p) => toNum(p.maxHeightCm),
        better: 'max'
      },
      {
        key: 'weight',
        label: bi('وزن واحد', 'Unit weight'),
        icon: <Weight size={13} />,
        render: (p) => <span className="display-num text-[13.5px] font-bold">{p.weightKg === '—' ? '—' : `${p.weightKg} ${bi('کیلوگرم', 'kg')}`}</span>,
        value: (p) => toNum(p.weightKg),
        better: 'min'
      },
      {
        key: 'unit',
        label: bi('واحد فروش', 'Sales unit'),
        icon: <Boxes size={13} />,
        render: (p) => <span className="text-[12.5px] font-semibold">{p.unit}</span>
      },
      {
        key: 'moq',
        label: bi('حداقل سفارش', 'MOQ'),
        icon: <Truck size={13} />,
        render: (p) => (
          <span className="display-num text-[13px] font-bold">
            {formatNumber(p.moq, locale)} <span className="text-[10.5px] font-medium text-white/35">{p.unit}</span>
          </span>
        ),
        value: (p) => p.moq,
        better: 'min'
      },
      {
        key: 'lead',
        label: bi('زمان آماده‌سازی', 'Lead time'),
        icon: <Clock size={13} />,
        render: (p) => (
          <span className="display-num text-[13px] font-bold">
            {formatNumber(p.leadDays, locale)} <span className="text-[10.5px] font-medium text-white/35">{bi('روز کاری', 'workdays')}</span>
          </span>
        ),
        value: (p) => p.leadDays,
        better: 'min'
      },
      {
        key: 'stock',
        label: bi('موجودی آزاد', 'Free stock'),
        icon: <Warehouse size={13} />,
        note: bi('موجودی منهای رزرو سفارش‌ها', 'Published stock minus reservations'),
        render: (p) => {
          const free = Math.max(0, p.stockQty - p.reservedQty);
          const tone = stockState(p).tone;
          return (
            <div className="min-w-[92px]">
              <span className="display-num text-[13px] font-bold">
                {formatNumber(free, locale)} <span className="text-[10.5px] font-medium text-white/35">{p.unit}</span>
              </span>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  className={cn('h-full rounded-full', tone === 'ok' ? 'bg-primary' : tone === 'warn' ? 'bg-warning' : 'bg-danger')}
                  style={{ width: `${p.stockQty > 0 ? Math.min(100, (free / p.stockQty) * 100) : 0}%` }}
                />
              </div>
            </div>
          );
        },
        value: (p) => Math.max(0, p.stockQty - p.reservedQty),
        better: 'max'
      },
      {
        key: 'warehouse',
        label: bi('محل تأمین', 'Depot'),
        icon: <MapPin size={13} />,
        render: (p) => <span className="text-[12px] leading-6 text-white/60">{p.warehouse}</span>
      },
      {
        key: 'tags',
        label: bi('برچسب‌ها', 'Tags'),
        icon: <Tag size={13} />,
        render: (p) => (
          <div className="flex flex-wrap gap-1.5">
            {p.tags.length ? (
              p.tags.map((t) => <span key={t} className="chip !text-[10px]">{t}</span>)
            ) : (
              <span className="text-[11px] text-white/25">—</span>
            )}
          </div>
        )
      }
    ],
    [bi, locale]
  );

  /** Winner per numeric row, plus whether every model ties (then we do not mark). */
  const winners = useMemo(() => {
    const out: Record<string, { idx: number[]; text: string } | null> = {};
    for (const row of rows) {
      const read = row.value;
      if (!read || !row.better) {
        out[row.key] = null;
        continue;
      }
      const vals = items.map((p) => read(p));
      const nums = vals.filter((v): v is number => v !== null);
      if (nums.length < 2) {
        out[row.key] = null;
        continue;
      }
      const best = row.better === 'max' ? Math.max(...nums) : Math.min(...nums);
      if (nums.every((n) => n === best)) {
        out[row.key] = null;
        continue;
      }
      const idx = vals.map((v, i) => (v !== null && v === best ? i : -1)).filter((i) => i >= 0);
      out[row.key] = { idx, text: row.better === 'max' ? bi('بیشینه', 'highest') : bi('کمینه', 'lowest') };
    }
    return out;
  }, [rows, items, bi]);

  const visibleRows = useMemo(() => {
    if (!onlyDiff || items.length < 2) return rows;
    return rows.filter((row) => (row.value ? new Set(items.map((p) => row.value?.(p))).size > 1 : true));
  }, [onlyDiff, rows, items]);

  const headline = useMemo(() => {
    const pick = (key: string, kind: Better): Product | null => {
      const row = rows.find((r) => r.key === key);
      const read = row?.value;
      if (!read) return null;
      const usable: { p: Product; v: number }[] = [];
      for (const p of items) {
        const v = read(p);
        if (v !== null) usable.push({ p, v });
      }
      if (!usable.length) return null;
      return kind === 'max' ? usable.reduce((a, b) => (b.v > a.v ? b : a)).p : usable.reduce((a, b) => (b.v < a.v ? b : a)).p;
    };
    return [
      { key: 'strong', icon: <Gauge size={15} />, title: bi('بیشترین بار مجاز', 'Highest load'), product: pick('load', 'max') },
      { key: 'light', icon: <Weight size={15} />, title: bi('سبک‌ترین در کلاس', 'Lightest in class'), product: pick('weight', 'min') },
      { key: 'cheap', icon: <SlidersHorizontal size={15} />, title: bi('کمترین قیمت اعلامی', 'Lowest published price'), product: pick('price', 'min') },
      { key: 'ready', icon: <Warehouse size={15} />, title: bi('بیشترین موجودی آزاد', 'Most free stock'), product: pick('stock', 'max') }
    ];
  }, [rows, items, bi]);

  const suggestions = useMemo(() => {
    const inList = new Set(items.map((p) => p.code));
    const sameFamilies = new Set(items.map((p) => p.family));
    const pool = activeProducts(db).filter((p) => !inList.has(p.code));
    return [...pool.filter((p) => sameFamilies.has(p.family)), ...pool.filter((p) => !sameFamilies.has(p.family))].slice(0, 4);
  }, [db, items]);

  const addLine = (p: Product) => {
    addToCart(p.code, p.moq);
    toast(bi(`${p.nameFa} با حداقل سفارش به سبد اضافه شد`, `${p.nameFa} added to the cart at MOQ`), 'success');
  };

  return (
    <div className="min-h-screen bg-ink-900 text-white">
      <PublicHeader />
      <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">
        {/* header */}
        <section className="surface relative overflow-hidden p-5 sm:p-7">
          <div className="mesh pointer-events-none absolute inset-0 opacity-70" />
          <div className="grid-bg pointer-events-none absolute inset-0 opacity-40" />
          <div className="relative flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <span className="eyebrow text-primary/70">{bi('میز مقایسهٔ مهار', 'MAHAR comparison bench')}</span>
              <h1 className="mt-2.5 text-2xl font-extrabold leading-10 tracking-tight sm:text-[1.9rem]">
                {bi('سه مدل، یک نگاه فنی', 'Three models, one technical read')}
              </h1>
              <p className="mt-2 max-w-2xl text-[13px] leading-7 text-white/50">
                {bi(
                  'هر ردیف از دیتابیس محصول خوانده می‌شود؛ در ستون‌های عددی، برندهٔ ردیف با نشان مهار مشخص می‌شود تا تصمیم خرید بر پایهٔ عدد باشد، نه تبلیغ.',
                  'Every row is read from the product record. In numeric rows the winner of that row carries the MAHAR marker, so the choice rests on figures rather than claims.'
                )}
              </p>
              <div className="mt-3.5 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1">
                  <Scale size={12} className="text-primary" />
                  {bi('مدل‌های انتخابی', 'Selected models')}
                  <span className="display-num font-bold text-white/70">
                    {formatNumber(items.length, locale)}/{formatNumber(3, locale)}
                  </span>
                </span>
                {items.length ? (
                  <>
                    <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1 font-mono text-[10.5px] text-white/45">
                      {items.map((p) => p.code).join(' · ')}
                    </span>
                    <button
                      onClick={() => {
                        clearCompare();
                        toast(bi('میز مقایسه خالی شد', 'Comparison bench cleared'), 'info');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1 text-white/45 transition hover:border-danger/40 hover:text-danger"
                    >
                      <Trash2 size={12} /> {bi('پاک کردن مقایسه', 'Clear comparison')}
                    </button>
                  </>
                ) : null}
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link to="/catalog">
                <Button variant="outline" size="sm">
                  <ArrowLeft size={14} /> {bi('افزودن مدل از کاتالوگ', 'Add models from catalog')}
                </Button>
              </Link>
              {items.length ? (
                <Link to={`/rfq?codes=${items.map((p) => p.code).join(',')}`}>
                  <Button size="sm">
                    <Send size={14} /> {bi('ارسال مقایسه به استعلام', 'Send comparison to RFQ')}
                  </Button>
                </Link>
              ) : null}
            </div>
          </div>
        </section>

        {/* states */}
        {!signedIn ? (
          <section className="surface mt-5 p-6 sm:p-8">
            <EmptyState
              icon={<Lock size={22} />}
              title={bi('برای مقایسه وارد حساب شوید', 'Sign in to use the comparison bench')}
              description={bi(
                'مقایسه در حساب خریدار ذخیره می‌شود تا مدل‌های انتخابی‌تان بین جلسات کاری از بین نرود. کاتالوگ و برگهٔ فنی بدون حساب قابل مشاهده است.',
                'The comparison list lives on the buyer account so your shortlist survives between sessions. The catalog and datasheets stay open without an account.'
              )}
              action={
                <div className="flex flex-wrap justify-center gap-2.5">
                  <Link to="/login">
                    <Button size="sm">
                      <Lock size={14} /> {bi('ورود به حساب خریدار', 'Sign in as buyer')}
                    </Button>
                  </Link>
                  <Link to="/catalog">
                    <Button size="sm" variant="outline">
                      {bi('مرور کاتالوگ', 'Browse catalog')}
                    </Button>
                  </Link>
                </div>
              }
            />
          </section>
        ) : !items.length ? (
          <section className="surface mt-5 p-6 sm:p-8">
            <EmptyState
              icon={<Scale size={22} />}
              title={bi('میز مقایسه خالی است', 'The comparison bench is empty')}
              description={bi(
                'در کاتالوگ، روی نشان مقایسهٔ هر کارت بزنید؛ تا سه مدل را می‌توانید کنار هم بگذارید و ردیف‌به‌ردیف مقایسه کنید.',
                'Tap the compare mark on any catalog card — up to three models can be laid side by side, row by row.'
              )}
              action={
                <Link to="/catalog">
                  <Button size="sm">
                    <Boxes size={14} /> {bi('رفتن به کاتالوگ', 'Go to catalog')}
                  </Button>
                </Link>
              }
            />
            {suggestions.length ? (
              <div className="mt-7 border-t border-white/[0.07] pt-5">
                <p className="eyebrow text-white/30">{bi('معمولاً این‌ها را مقایسه می‌کنند', 'Usually compared together')}</p>
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {suggestions.map((p) => (
                    <div key={p.code} className="surface-soft flex items-center gap-3 p-2.5">
                      <div className="w-16 shrink-0 overflow-hidden rounded-xl border border-white/[0.06] bg-ink-950/40">
                        <MaharArt code={p.code} kind={p.art} showLabels={false} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-bold">{p.nameFa}</p>
                        <p className="font-mono text-[10px] text-white/35">{p.code}</p>
                      </div>
                      <button
                        onClick={() => {
                          const r = toggleCompare(p.code);
                          if (r === 'full') toast(bi('حداکثر ۳ مدل قابل مقایسه است', 'The bench holds three models'), 'error');
                          else toast(bi('به مقایسه اضافه شد', 'Added to the bench'), 'info');
                        }}
                        className="icon-btn shrink-0"
                        aria-label={bi('افزودن به مقایسه', 'Add to comparison')}
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        ) : (
          <>
            {/* toolbar */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[12px] text-white/45">
                {bi('نشان ', 'The ')}
                <span className="mx-0.5 inline-flex size-4 items-center justify-center rounded-full bg-primary/20 align-middle text-primary">
                  <Check size={11} />
                </span>
                {bi('به معنای بهترین مقدار آن ردیف در بین مدل‌های انتخابی است.', 'mark means the best value of that row among the selected models.')}
              </p>
              {items.length > 1 ? (
                <button
                  onClick={() => setOnlyDiff((v) => !v)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-semibold transition',
                    onlyDiff ? 'border-primary/40 bg-primary/10 text-primary' : 'border-white/10 bg-white/[0.03] text-white/45 hover:text-white'
                  )}
                >
                  <SlidersHorizontal size={13} /> {bi('فقط ردیف‌های متفاوت', 'Only differing rows')}
                </button>
              ) : (
                <span className="text-[11px] text-white/30">{bi('برای مقایسهٔ ردیفی، مدل دوم را اضافه کنید', 'Add a second model for row comparison')}</span>
              )}
            </div>

            {/* wide table */}
            <div className="surface mt-3 hidden overflow-hidden p-0 md:block">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] border-separate border-spacing-0 text-start">
                  <thead>
                    <tr>
                      <th className="sticky start-0 z-20 w-[188px] min-w-[188px] border-b border-white/[0.08] bg-ink-850 px-4 py-3 text-start">
                        <span className="eyebrow text-white/35">{bi('ردیف فنی', 'Specification')}</span>
                      </th>
                      {items.map((p) => (
                        <th key={p.code} className="min-w-[190px] border-b border-s border-white/[0.08] bg-ink-850 px-4 py-3 text-start align-top">
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-mono text-[11px] font-bold text-primary">{p.code}</span>
                            <button
                              onClick={() => {
                                toggleCompare(p.code);
                                toast(bi('از مقایسه حذف شد', 'Removed from the bench'), 'info');
                              }}
                              className="icon-btn size-7 shrink-0 !border-0 !bg-transparent text-white/35 transition hover:text-danger"
                              aria-label={bi('حذف از مقایسه', 'Remove from comparison')}
                            >
                              <X size={14} />
                            </button>
                          </div>
                          <Link to={`/product/${p.code}`} className="mt-1 block text-[12.5px] font-extrabold leading-6 transition hover:text-primary">
                            {p.nameFa}
                          </Link>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((row) => {
                      const win = winners[row.key];
                      return (
                        <tr key={row.key} className="group">
                          <th
                            scope="row"
                            className="sticky start-0 z-10 border-b border-white/[0.06] bg-ink-900 px-4 py-3.5 text-start align-top group-hover:bg-ink-850"
                          >
                            <span className="flex items-center gap-2 text-[12px] font-bold text-white/70">
                              <span className="text-primary/70">{row.icon}</span>
                              {row.label}
                            </span>
                            {row.note ? <span className="mt-1 block text-[10px] leading-5 text-white/30">{row.note}</span> : null}
                          </th>
                          {items.map((p, i) => (
                            <td
                              key={p.code}
                              className="border-b border-s border-white/[0.06] px-4 py-3.5 align-top transition group-hover:bg-white/[0.015]"
                            >
                              <div className="flex items-start gap-2">
                                <div className="min-w-0 flex-1">{row.render(p)}</div>
                                {win && win.idx.includes(i) ? (
                                  <span
                                    className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/20 text-primary"
                                    title={`${row.label} — ${win.text}`}
                                  >
                                    <Check size={12} />
                                  </span>
                                ) : null}
                              </div>
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                    <tr>
                      <th scope="row" className="sticky start-0 z-10 bg-ink-900 px-4 py-4 text-start align-middle">
                        <span className="text-[12px] font-bold text-white/70">{bi('اقدام', 'Action')}</span>
                      </th>
                      {items.map((p) => (
                        <td key={p.code} className="border-s border-white/[0.06] px-4 py-4 align-middle">
                          <div className="flex flex-col gap-2">
                            <Button size="sm" onClick={() => addLine(p)}>
                              <Boxes size={14} /> {bi('افزودن به سبد', 'Add to cart')}
                            </Button>
                            <div className="flex gap-2">
                              <Link to={`/product/${p.code}`} className="flex-1">
                                <Button size="sm" variant="outline" className="w-full">
                                  {bi('برگهٔ فنی', 'Datasheet')}
                                </Button>
                              </Link>
                              <Link to={`/rfq?codes=${p.code}&qty=${p.moq}`} className="flex-1">
                                <Button size="sm" variant="steel">
                                  <ClipboardList size={14} /> {bi('استعلام', 'RFQ')}
                                </Button>
                              </Link>
                            </div>
                          </div>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
              {visibleRows.length === 0 ? (
                <p className="border-t border-white/[0.07] px-4 py-4 text-center text-[12px] text-white/40">
                  {bi('همهٔ ردیف‌ها در این مدل‌ها یکسان است.', 'Every row is identical across these models.')}
                </p>
              ) : null}
            </div>

            {/* narrow screens: one card per model */}
            <div className="mt-3 grid gap-3.5 md:hidden">
              {items.map((p) => {
                const free = Math.max(0, p.stockQty - p.reservedQty);
                return (
                  <article key={p.code} className="surface p-4">
                    <div className="flex items-start gap-3">
                      <div className="w-24 shrink-0 overflow-hidden rounded-2xl border border-white/[0.07] bg-ink-950/40">
                        <MaharArt code={p.code} kind={p.art} showLabels={false} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-mono text-[11px] font-bold text-primary">{p.code}</p>
                        <Link to={`/product/${p.code}`} className="mt-0.5 block text-[13.5px] font-extrabold leading-6">
                          {p.nameFa}
                        </Link>
                        <p className="mt-0.5 text-[10.5px] text-white/35">{p.family}</p>
                        <Badge tone={STATUS_TONE[p.status] ?? 'neutral'} className="mt-1.5">
                          {STATUS_LABEL[p.status]}
                        </Badge>
                      </div>
                      <button
                        onClick={() => {
                          toggleCompare(p.code);
                          toast(bi('از مقایسه حذف شد', 'Removed from the bench'), 'info');
                        }}
                        className="icon-btn size-8 shrink-0 text-white/35"
                        aria-label={bi('حذف از مقایسه', 'Remove from comparison')}
                      >
                        <X size={14} />
                      </button>
                    </div>

                    <dl className="mt-3.5 divide-y divide-white/[0.06]">
                      {visibleRows
                        .filter((r) => r.key !== 'figure' && r.key !== 'name' && r.key !== 'code')
                        .map((row) => {
                          const i = items.indexOf(p);
                          const win = winners[row.key];
                          return (
                            <div key={row.key} className="flex items-start justify-between gap-3 py-2.5">
                              <dt className="flex shrink-0 items-center gap-1.5 text-[11px] text-white/40">
                                <span className="text-primary/60">{row.icon}</span>
                                {row.label}
                              </dt>
                              <dd className="flex min-w-0 items-start justify-end gap-1.5 text-end">
                                {row.render(p)}
                                {win && win.idx.includes(i) ? (
                                  <span className="mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-primary/20 text-primary">
                                    <Check size={10} />
                                  </span>
                                ) : null}
                              </dd>
                            </div>
                          );
                        })}
                    </dl>

                    <div className="mt-3.5 flex gap-2">
                      <Button size="sm" className="flex-1" onClick={() => addLine(p)}>
                        <Boxes size={14} /> {bi('سبد', 'Cart')}
                      </Button>
                      <Link to={`/rfq?codes=${p.code}&qty=${p.moq}`} className="flex-1">
                        <Button size="sm" variant="outline" className="w-full">
                          <ClipboardList size={14} /> {bi('استعلام', 'RFQ')}
                        </Button>
                      </Link>
                    </div>
                    <p className="mt-2 text-[10.5px] text-white/30">
                      {bi('موجودی آزاد', 'Free stock')}: <span className="display-num font-bold text-white/50">{formatNumber(free, locale)}</span> {p.unit} ·{' '}
                      {p.warehouse}
                    </p>
                  </article>
                );
              })}
            </div>

            {/* verdict */}
            <section className="mt-6">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <span className="eyebrow text-primary/70">{bi('جمع‌بندی میز', 'Bench verdict')}</span>
                  <h2 className="mt-1.5 text-lg font-extrabold tracking-tight">{bi('هر ردیف، یک برنده', 'One winner per row')}</h2>
                </div>
                <p className="text-[11px] text-white/35">
                  {bi('مجموع امتیاز، رتبهٔ کلی نمی‌دهد؛ انتخاب به بار، ارتفاع و بودجهٔ پروژه بستگی دارد.', 'Row wins are not an overall rank — the choice follows load, height and budget.')}
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {headline.map((h) => (
                  <div key={h.key} className="surface surface-lift p-4">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex size-9 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary">{h.icon}</span>
                      <Award size={14} className="text-white/20" />
                    </div>
                    <p className="mt-2.5 text-[11px] text-white/40">{h.title}</p>
                    {h.product ? (
                      <>
                        <Link to={`/product/${h.product.code}`} className="mt-1 block text-[13px] font-extrabold leading-6 transition hover:text-primary">
                          {h.product.nameFa}
                        </Link>
                        <p className="mt-0.5 font-mono text-[10.5px] text-primary/70">{h.product.code}</p>
                      </>
                    ) : (
                      <>
                        <p className="mt-1 text-[13px] font-bold text-white/45">{bi('قابل استنتاج نیست', 'Not derivable')}</p>
                        <p className="mt-0.5 text-[10.5px] leading-5 text-white/30">
                          {bi('در این ردیف دادهٔ عددی یکسانی وجود ندارد؛ بقیهٔ ردیف‌ها را ببینید.', 'No shared numeric data in this row — read the other rows.')}
                        </p>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* add more */}
            {items.length > 0 && items.length < 3 && suggestions.length ? (
              <section className="mt-6">
                <div className="mb-3">
                  <span className="eyebrow text-primary/70">{bi('جای خالی میز', 'Free slots')}</span>
                  <h2 className="mt-1.5 text-lg font-extrabold tracking-tight">
                    {bi('یک مدل دیگر اضافه کنید', 'Add one more model')}{' '}
                    <span className="text-white/30">
                      ({formatNumber(3 - items.length, locale)} {bi('جای خالی', 'open')})
                    </span>
                  </h2>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {suggestions.map((p) => (
                    <div key={p.code} className="surface-soft flex items-center gap-3 p-2.5">
                      <div className="w-16 shrink-0 overflow-hidden rounded-xl border border-white/[0.06] bg-ink-950/40">
                        <MaharArt code={p.code} kind={p.art} showLabels={false} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-bold">{p.nameFa}</p>
                        <p className="font-mono text-[10px] text-white/35">{p.code}</p>
                        <p className="mt-0.5 truncate text-[10px] text-white/30">{p.family}</p>
                      </div>
                      <button
                        onClick={() => {
                          const r = toggleCompare(p.code);
                          if (r === 'full') toast(bi('میز مقایسه پر است', 'The bench is full'), 'error');
                          else toast(bi('به مقایسه اضافه شد', 'Added to the bench'), 'info');
                        }}
                        className="icon-btn shrink-0"
                        aria-label={bi('افزودن به مقایسه', 'Add to comparison')}
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {/* closing */}
            <section className="surface mt-6 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <h2 className="text-[15px] font-extrabold">{bi('مقایسه را به پیش‌فاکتور تبدیل کنید', 'Turn the comparison into a proforma')}</h2>
                  <p className="mt-1.5 max-w-2xl text-[12.5px] leading-7 text-white/45">
                    {bi(
                      'کدهای این میز به صفحهٔ استعلام منتقل می‌شود؛ تعداد، تاریخ تحویل و شرایط پرداخت را همان‌جا کامل کنید تا پاسخ فروش با جزئیات فنی بیاید.',
                      'The codes on this bench carry over to the RFQ page — finish quantity, delivery date and payment terms there so the sales answer arrives with the technical detail.'
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <Link to="/cart">
                    <Button size="sm" variant="outline">
                      <ShoppingCart size={14} /> {bi('دیدن سبد', 'Open cart')}
                    </Button>
                  </Link>
                  <Link to={`/rfq?codes=${items.map((p) => p.code).join(',')}`}>
                    <Button size="sm">
                      <Send size={14} /> {bi('ارسال به استعلام', 'Send to RFQ')}
                    </Button>
                  </Link>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  { k: bi('مدل روی میز', 'On the bench'), v: formatNumber(items.length, locale) },
                  { k: bi('ردیف‌های مقایسه', 'Compared rows'), v: formatNumber(rows.length, locale) },
                  {
                    k: bi('کمترین قیمت اعلامی', 'Lowest published price'),
                    v: (() => {
                      const cheap = headline.find((h) => h.key === 'cheap')?.product;
                      return cheap && cheap.price > 0 ? formatCurrency(cheap.price, locale) : bi('استعلامی', 'On request');
                    })()
                  },
                  { k: bi('بیشترین موجودی آزاد', 'Best free stock'), v: formatNumber(Math.max(...items.map((p) => Math.max(0, p.stockQty - p.reservedQty))), locale) }
                ].map((cell) => (
                  <div key={cell.k} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
                    <p className="text-[10px] text-white/35">{cell.k}</p>
                    <p className="display-num mt-0.5 truncate text-[12.5px] font-bold">{cell.v}</p>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}
