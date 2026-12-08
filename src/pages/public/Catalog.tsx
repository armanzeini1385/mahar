/**
 * MAHAR catalog — the public product browser.
 * Filters live in the URL (q, cat, status, sort) so a refined view stays shareable;
 * the price ceiling is a local working value because it is a scratch filter.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  Boxes,
  Calculator,
  Check,
  ClipboardList,
  Filter,
  Gauge,
  Layers,
  LayoutGrid,
  List,
  Percent,
  RotateCcw,
  Scale,
  Search,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Truck,
  Warehouse,
  X
} from 'lucide-react';
import { PublicFooter, PublicHeader } from '@/components/public-header';
import { ProductCard, ProductRow } from '@/components/product-card';
import { Badge, Button, Drawer, EmptyState, Input, Select } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { CATEGORIES, STATUS_LABEL } from '@/data/mahar/catalog';
import { activeProducts, compareOf, filterProducts, stockState } from '@/lib/mahar';
import { formatCurrency, formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';
import { cn } from '@/lib/utils';

const STATUS_KEYS = ['ok', 'info', 'warn', 'custom'] as const;

const STATUS_ICON: Record<(typeof STATUS_KEYS)[number], typeof Check> = {
  ok: Check,
  info: Gauge,
  warn: Percent,
  custom: Sparkles
};

const PRICE_STEP = 250_000;

interface FilterPanelProps {
  draft: string;
  onDraft: (value: string) => void;
  onSubmit: () => void;
  catId: number | null;
  onCat: (value: number | null) => void;
  status: string;
  onStatus: (value: string) => void;
  sort: string;
  onSort: (value: string) => void;
  maxPrice: number;
  priceCeiling: number;
  onMaxPrice: (value: number) => void;
  counts: Map<number, number>;
  scopedTotal: number;
  sortOptions: { value: string; label: string }[];
  onReset: () => void;
}

function FilterPanel({
  draft,
  onDraft,
  onSubmit,
  catId,
  onCat,
  status,
  onStatus,
  sort,
  onSort,
  maxPrice,
  priceCeiling,
  onMaxPrice,
  counts,
  scopedTotal,
  sortOptions,
  onReset
}: FilterPanelProps) {
  const bi = useBi();
  const locale = useLocale();

  return (
    <div className="space-y-5">
      <div>
        <span className="label">{bi('جستجوی فنی', 'Technical search')}</span>
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/35" />
          <Input
            value={draft}
            onChange={(e) => onDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onSubmit();
            }}
            placeholder={bi('کد، نام، خانواده… مثلاً J-02', 'Code, name, family… e.g. J-02')}
            className="ps-9"
            aria-label={bi('جستجو در کاتالوگ', 'Search the catalog')}
          />
          {draft ? (
            <button
              onClick={() => onDraft('')}
              className="absolute end-2.5 top-1/2 -translate-y-1/2 text-white/35 transition hover:text-white"
              aria-label={bi('پاک کردن جستجو', 'Clear search')}
            >
              <X size={15} />
            </button>
          ) : null}
        </div>
        <p className="mt-1.5 text-[10.5px] leading-5 text-white/35">
          {bi('جستجو در کد فنی، نام، خانواده، توضیح و برچسب‌ها اجرا می‌شود.', 'Matches code, name, family, description and tags.')}
        </p>
      </div>

      <div>
        <span className="label">{bi('خانوادهٔ تجهیز', 'Equipment family')}</span>
        <div role="radiogroup" aria-label={bi('خانوادهٔ تجهیز', 'Equipment family')} className="space-y-1.5">
          <button
            role="radio"
            aria-checked={catId === null}
            onClick={() => onCat(null)}
            className={cn(
              'flex w-full items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-start text-[12.5px] font-semibold transition',
              catId === null
                ? 'border-primary/40 bg-primary/10 text-primary'
                : 'border-white/[0.07] bg-white/[0.02] text-white/55 hover:border-white/20 hover:text-white'
            )}
          >
            <span className="flex items-center gap-2">
              <Layers size={14} className={catId === null ? 'text-primary' : 'text-white/35'} />
              {bi('همهٔ خانواده‌ها', 'All families')}
            </span>
            <span className="display-num text-[11px] text-white/45">{formatNumber(scopedTotal, locale)}</span>
          </button>

          {CATEGORIES.map((cat) => {
            const active = catId === cat.id;
            const count = counts.get(cat.id) ?? 0;
            return (
              <button
                key={cat.id}
                role="radio"
                aria-checked={active}
                onClick={() => onCat(cat.id)}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-start transition',
                  active
                    ? 'border-primary/40 bg-primary/10'
                    : 'border-white/[0.07] bg-white/[0.02] hover:border-white/20'
                )}
              >
                <span className="min-w-0">
                  <span className={cn('block truncate text-[12.5px] font-bold', active ? 'text-primary' : 'text-white/70')}>
                    {cat.nameFa}
                  </span>
                  <span className="mt-0.5 block font-mono text-[9.5px] tracking-widest text-white/30">{cat.code}</span>
                </span>
                <span
                  className={cn(
                    'display-num shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold',
                    active ? 'bg-primary/15 text-primary' : 'bg-white/[0.06] text-white/45'
                  )}
                >
                  {formatNumber(count, locale)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <span className="label">{bi('وضعیت تأمین', 'Supply status')}</span>
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => onStatus('all')}
            className={cn(
              'pill border',
              status === 'all'
                ? 'border-primary/40 bg-primary/10 text-primary'
                : 'border-white/10 bg-white/[0.03] text-white/50 hover:text-white'
            )}
          >
            {bi('همه', 'All')}
          </button>
          {STATUS_KEYS.map((key) => {
            const Icon = STATUS_ICON[key];
            const active = status === key;
            return (
              <button
                key={key}
                onClick={() => onStatus(active ? 'all' : key)}
                aria-pressed={active}
                className={cn(
                  'pill border',
                  active ? 'border-primary/40 bg-primary/10 text-primary' : 'border-white/10 bg-white/[0.03] text-white/50 hover:text-white'
                )}
              >
                <Icon size={12} /> {STATUS_LABEL[key]}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="label !mb-0">{bi('سقف قیمت واحد', 'Max unit price')}</span>
          <span className="display-num text-[11.5px] font-bold text-primary">
            {maxPrice >= priceCeiling ? bi('بدون سقف', 'No cap') : formatCurrency(maxPrice, locale)}
          </span>
        </div>
        <input
          type="range"
          min={PRICE_STEP}
          max={priceCeiling}
          step={PRICE_STEP}
          value={maxPrice}
          onChange={(e) => onMaxPrice(Number(e.target.value))}
          className="mt-2.5 w-full accent-primary"
          aria-label={bi('سقف قیمت واحد', 'Maximum unit price')}
        />
        <div className="mt-1 flex justify-between text-[10px] text-white/30">
          <span className="display-num">{formatCurrency(PRICE_STEP, locale)}</span>
          <span className="display-num">{formatCurrency(priceCeiling, locale)}</span>
        </div>
        <p className="mt-1.5 text-[10.5px] leading-5 text-white/35">
          {bi('اقلام استعلامی (بدون قیمت) همیشه نمایش داده می‌شوند.', 'Quote-only lines always stay visible.')}
        </p>
      </div>

      <div>
        <span className="label">{bi('ترتیب نمایش', 'Sort by')}</span>
        <Select value={sort} onChange={(e) => onSort(e.target.value)} aria-label={bi('ترتیب نمایش', 'Sort by')}>
          {sortOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </div>

      <Button variant="outline" size="sm" className="w-full" onClick={onReset}>
        <RotateCcw size={14} /> {bi('پاک کردن فیلترها', 'Clear filters')}
      </Button>
    </div>
  );
}

export default function Catalog() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const clearCompare = useMahar((s) => s.clearCompare);

  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const q = params.get('q') ?? '';
  const rawCat = params.get('cat');
  const catId = rawCat !== null && rawCat !== '' && Number.isFinite(Number(rawCat)) ? Number(rawCat) : null;
  const status = params.get('status') ?? 'all';
  const sort = params.get('sort') ?? 'featured';

  const priceCeiling = useMemo(() => {
    const max = activeProducts(db).reduce((m, p) => Math.max(m, p.price), 0);
    return Math.max(PRICE_STEP * 4, Math.ceil(max / PRICE_STEP) * PRICE_STEP);
  }, [db]);

  const [maxPrice, setMaxPrice] = useState<number>(priceCeiling);
  const capped = maxPrice < priceCeiling;

  const [draft, setDraft] = useState(q);
  const timer = useRef<number | null>(null);

  const patchParams = (next: { q?: string; cat?: number | null; status?: string; sort?: string }) => {
    const out = new URLSearchParams(params);
    if (next.q !== undefined) {
      if (next.q.trim()) out.set('q', next.q);
      else out.delete('q');
    }
    if (next.cat !== undefined) {
      if (next.cat === null) out.delete('cat');
      else out.set('cat', String(next.cat));
    }
    if (next.status !== undefined) {
      if (next.status === 'all') out.delete('status');
      else out.set('status', next.status);
    }
    if (next.sort !== undefined) {
      if (next.sort === 'featured') out.delete('sort');
      else out.set('sort', next.sort);
    }
    setParams(out, { replace: true });
  };

  /** Typing is committed to the URL after a short pause so the address stays readable. */
  const onDraft = (value: string) => {
    setDraft(value);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => patchParams({ q: value }), 340);
  };

  useEffect(() => {
    setDraft(q);
  }, [q]);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    []
  );

  const sortOptions = useMemo(
    () => [
      { value: 'featured', label: bi('پرمصرف‌ها اول', 'Fast movers first') },
      { value: 'price-asc', label: bi('قیمت: کم به زیاد', 'Price: low to high') },
      { value: 'price-desc', label: bi('قیمت: زیاد به کم', 'Price: high to low') },
      { value: 'name', label: bi('نام (الفبا)', 'Name (A–Z)') },
      { value: 'stock', label: bi('موجودی آزاد', 'Free stock') }
    ],
    [bi]
  );

  const catalogSize = useMemo(() => activeProducts(db).length, [db]);
  const scoped = useMemo(
    () => filterProducts(activeProducts(db), { q, status, sort, maxPrice: capped ? maxPrice : null }),
    [db, q, status, sort, capped, maxPrice]
  );
  const results = catId === null ? scoped : scoped.filter((p) => p.catId === catId);

  const counts = useMemo(() => {
    const map = new Map<number, number>();
    scoped.forEach((p) => map.set(p.catId, (map.get(p.catId) ?? 0) + 1));
    return map;
  }, [scoped]);

  const activeCat = catId === null ? null : CATEGORIES.find((c) => c.id === catId) ?? null;
  const compareList = compareOf(db, db.currentUserId);
  const inStockCount = useMemo(() => results.filter((p) => stockState(p).tone === 'ok').length, [results]);
  const quoteCount = useMemo(() => results.filter((p) => p.price === 0).length, [results]);

  const resetFilters = () => {
    if (timer.current) window.clearTimeout(timer.current);
    setParams(new URLSearchParams(), { replace: true });
    setMaxPrice(priceCeiling);
    setDraft('');
  };

  const chips: { key: string; label: string; onClear: () => void }[] = [];
  if (q) chips.push({ key: 'q', label: bi(`جستجو: ${q}`, `Search: ${q}`), onClear: () => patchParams({ q: '' }) });
  if (activeCat)
    chips.push({ key: 'cat', label: activeCat.nameFa, onClear: () => patchParams({ cat: null }) });
  if (status !== 'all')
    chips.push({ key: 'status', label: STATUS_LABEL[status] ?? status, onClear: () => patchParams({ status: 'all' }) });
  if (capped)
    chips.push({
      key: 'price',
      label: bi(`سقف قیمت ${formatCurrency(maxPrice, locale)}`, `Under ${formatCurrency(maxPrice, locale)}`),
      onClear: () => setMaxPrice(priceCeiling)
    });

  return (
    <div className="min-h-screen bg-ink-900 text-white">
      <PublicHeader />

      {/* ── hero strip ── */}
      <section className="relative overflow-hidden border-b border-white/[0.07]">
        <div className="mesh pointer-events-none absolute inset-0 opacity-70" />
        <div className="grid-bg pointer-events-none absolute inset-0 opacity-30 [mask-image:radial-gradient(ellipse_at_top,black,transparent_72%)]" />
        <div className="relative mx-auto max-w-[1400px] px-4 py-9 sm:px-6 lg:py-11">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div className="min-w-0">
              <span className="eyebrow text-primary/70">{bi('کاتالوگ تجهیزات قالب‌بندی', 'Formwork equipment catalog')}</span>
              <h1 className="mt-2 text-[1.85rem] font-black leading-tight tracking-tight sm:text-4xl">
                {bi('اقلام را از عدد انتخاب کنید', 'Choose by numbers, not by pictures')}
              </h1>
              <p className="mt-2 max-w-xl text-[13px] leading-7 text-white/45">
                {bi(
                  'شش خانوادهٔ تجهیز، موجودی واقعی انبار و برگهٔ فنی برای هر مدل. فیلترها در نشانی صفحه ذخیره می‌شوند تا بتوانید همان دید را برای همکار بفرستید.',
                  'Six families, live warehouse stock and a datasheet per model. Filters stay in the page address so you can share the exact view with a colleague.'
                )}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/[0.08] px-3 py-1.5 text-[11.5px] font-bold text-primary">
                  <Boxes size={13} />
                  {formatNumber(results.length, locale)} {bi('قلم', 'items')}
                  {chips.length ? (
                    <span className="font-normal text-primary/70">
                      / {formatNumber(catalogSize, locale)} {bi('کل', 'total')}
                    </span>
                  ) : null}
                </span>
                {activeCat ? (
                  <Link to={`/catalog${q ? `?q=${encodeURIComponent(q)}` : ''}`} className="chip transition hover:border-white/25">
                    <Tag size={12} className="text-steel" /> {activeCat.nameFa}
                    <span className="font-mono text-[9.5px] text-white/35">{activeCat.code}</span>
                  </Link>
                ) : null}
                <span className="chip">
                  <BadgeCheck size={12} className="text-success" />
                  {formatNumber(inStockCount, locale)} {bi('موجود', 'in stock')}
                </span>
                <span className="chip">
                  <ClipboardList size={12} className="text-warning" />
                  {formatNumber(quoteCount, locale)} {bi('استعلامی', 'on request')}
                </span>
              </div>
            </div>

            <div className="grid w-full max-w-md grid-cols-3 gap-2.5 lg:w-auto">
              {[
                { k: bi('خانوادهٔ تجهیز', 'Families'), v: formatNumber(CATEGORIES.length, locale), icon: Layers },
                { k: bi('مدل فعال', 'Live models'), v: formatNumber(catalogSize, locale), icon: Boxes },
                { k: bi('ارسال به استان', 'Provinces'), v: formatNumber(31, locale), icon: Truck }
              ].map((s) => (
                <div key={s.k} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
                  <s.icon size={14} className="text-primary/70" />
                  <p className="display-num mt-1.5 text-lg font-extrabold">{s.v}</p>
                  <p className="text-[10px] leading-4 text-white/40">{s.k}</p>
                </div>
              ))}
            </div>
          </div>

          {/* family quick rail */}
          <div className="no-scrollbar -mx-4 mt-6 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
            <button
              onClick={() => patchParams({ cat: null })}
              className={cn(
                'pill shrink-0 border',
                catId === null
                  ? 'border-primary/40 bg-primary/10 text-primary'
                  : 'border-white/10 bg-white/[0.03] text-white/50 hover:text-white'
              )}
            >
              <SlidersHorizontal size={12} /> {bi('همه', 'All')}
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                onClick={() => patchParams({ cat: cat.id })}
                className={cn(
                  'pill shrink-0 border',
                  catId === cat.id
                    ? 'border-primary/40 bg-primary/10 text-primary'
                    : 'border-white/10 bg-white/[0.03] text-white/50 hover:text-white'
                )}
              >
                <span className="font-mono text-[9px] tracking-widest text-white/30">{cat.code}</span>
                {cat.nameFa}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* ── compare hint ── */}
      {compareList.length > 0 ? (
        <div className="border-b border-primary/15 bg-primary/[0.05]">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <p className="flex min-w-0 items-center gap-2 text-[12.5px] text-white/70">
              <Scale size={15} className="shrink-0 text-primary" />
              {bi('در فهرست مقایسه:', 'In the compare list:')}{' '}
              <span className="display-num font-mono text-[11.5px] font-bold text-primary">
                {compareList.map((p) => p.code).join(' · ')}
              </span>
            </p>
            <div className="flex items-center gap-2">
              <Link to="/compare">
                <Button size="sm" variant="outline">
                  {bi('دیدن مقایسه', 'Open comparison')} <ArrowLeft size={13} />
                </Button>
              </Link>
              <Button size="sm" variant="ghost" onClick={clearCompare}>
                <X size={13} /> {bi('خالی کردن', 'Clear')}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* ── body ── */}
      <main className="mx-auto max-w-[1400px] px-4 py-8 sm:px-6 lg:py-10">
        <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="hidden lg:block">
            <div className="sticky top-20 surface-soft p-4">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-[13px] font-extrabold">
                  <Filter size={14} className="text-primary" /> {bi('فیلترهای کاتالوگ', 'Catalog filters')}
                </h2>
                {chips.length ? <Badge tone="primary">{formatNumber(chips.length, locale)}</Badge> : null}
              </div>
              <FilterPanel
                draft={draft}
                onDraft={setDraft}
                onSubmit={() => patchParams({ q: draft })}
                catId={catId}
                onCat={(v) => patchParams({ cat: v })}
                status={status}
                onStatus={(v) => patchParams({ status: v })}
                sort={sort}
                onSort={(v) => patchParams({ sort: v })}
                maxPrice={maxPrice}
                priceCeiling={priceCeiling}
                onMaxPrice={setMaxPrice}
                counts={counts}
                scopedTotal={scoped.length}
                sortOptions={sortOptions}
                onReset={resetFilters}
              />
            </div>
          </aside>

          <div className="min-w-0">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-[17px] font-extrabold tracking-tight">
                  {activeCat ? activeCat.nameFa : bi('همهٔ محصولات', 'All products')}
                </h2>
                <p className="mt-0.5 text-[11.5px] text-white/40">
                  {activeCat?.note ?? bi('قیمت‌ها نمایشی است؛ قیمت روز در پیش‌فاکتور می‌آید.', 'Listed prices are indicative — today’s rate arrives in the proforma.')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" className="lg:hidden" onClick={() => setDrawerOpen(true)}>
                  <Filter size={14} /> {bi('فیلترها', 'Filters')}
                  {chips.length ? <span className="display-num text-[11px] text-primary">{formatNumber(chips.length, locale)}</span> : null}
                </Button>
                <Select
                  value={sort}
                  onChange={(e) => patchParams({ sort: e.target.value })}
                  className="!w-auto !py-2 text-[11.5px]"
                  aria-label={bi('ترتیب نمایش', 'Sort by')}
                >
                  {sortOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
                <div className="flex overflow-hidden rounded-2xl border border-white/10">
                  <button
                    onClick={() => setView('grid')}
                    aria-label={bi('نمایش شبکه‌ای', 'Grid view')}
                    aria-pressed={view === 'grid'}
                    className={cn('inline-flex size-9 items-center justify-center transition', view === 'grid' ? 'bg-primary text-on-primary' : 'bg-white/[0.03] text-white/45 hover:text-white')}
                  >
                    <LayoutGrid size={15} />
                  </button>
                  <button
                    onClick={() => setView('list')}
                    aria-label={bi('نمایش فهرستی', 'List view')}
                    aria-pressed={view === 'list'}
                    className={cn('inline-flex size-9 items-center justify-center border-s border-white/10 transition', view === 'list' ? 'bg-primary text-on-primary' : 'bg-white/[0.03] text-white/45 hover:text-white')}
                  >
                    <List size={15} />
                  </button>
                </div>
              </div>
            </div>

            {chips.length ? (
              <div className="mb-4 flex flex-wrap items-center gap-2">
                {chips.map((chip) => (
                  <button key={chip.key} onClick={chip.onClear} className="chip transition hover:border-danger/40 hover:text-white">
                    {chip.label}
                    <X size={12} className="text-white/40" />
                  </button>
                ))}
                <button onClick={resetFilters} className="text-[11.5px] font-semibold text-primary hover:underline">
                  {bi('حذف همه', 'Remove all')}
                </button>
              </div>
            ) : null}

            {results.length === 0 ? (
              <EmptyState
                icon={<Search size={22} />}
                title={bi('هیچ قلمی با این فیلترها پیدا نشد', 'No items match these filters')}
                description={bi(
                  'اگر تجهیز مورد نظر در کاتالوگ نیست، احتمالاً در دستهٔ ساخت سفارشی قرار می‌گیرد. مشخصات را در استعلام بنویسید تا کارشناس فنی پاسخ دهد.',
                  'If the item is not listed it is probably made to order. Send the specification in an RFQ and a technical specialist will answer.'
                )}
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button size="sm" variant="outline" onClick={resetFilters}>
                      <RotateCcw size={14} /> {bi('بازگشت به همهٔ محصولات', 'Reset filters')}
                    </Button>
                    <Link to={`/rfq${q ? `?brief=${encodeURIComponent(q)}` : ''}`}>
                      <Button size="sm">
                        <ClipboardList size={14} /> {bi('ثبت استعلام این قلم', 'Request this item')}
                      </Button>
                    </Link>
                  </div>
                }
              />
            ) : view === 'grid' ? (
              <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                {results.map((p, i) => (
                  <div key={p.code} className="animate-rise" style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}>
                    <ProductCard product={p} />
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2.5">
                {results.map((p, i) => (
                  <div key={p.code} className="animate-rise" style={{ animationDelay: `${Math.min(i, 8) * 35}ms` }}>
                    <ProductRow product={p} />
                  </div>
                ))}
                <p className="pt-2 text-[11px] text-white/30">
                  {bi('برای جزئیات فنی و افزودن به سبد، روی هر قلم بزنید.', 'Tap a line for the full datasheet and cart actions.')}
                </p>
              </div>
            )}

            {results.length > 0 ? (
              <div className="surface-soft mt-6 flex flex-wrap items-center justify-between gap-3 p-4">
                <p className="text-[12px] text-white/45">
                  {bi(
                    `نمایش ${formatNumber(results.length, locale)} قلم از ${formatNumber(catalogSize, locale)} مدل فعال.`,
                    `Showing ${formatNumber(results.length, locale)} of ${formatNumber(catalogSize, locale)} live models.`
                  )}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Link to="/compare">
                    <Button size="sm" variant="ghost">
                      <Scale size={14} /> {bi('مقایسهٔ فنی', 'Compare models')}
                    </Button>
                  </Link>
                  <Link to="/rfq">
                    <Button size="sm" variant="outline">
                      <ClipboardList size={14} /> {bi('استعلام چند قلم', 'Multi-line RFQ')}
                    </Button>
                  </Link>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </main>

      {/* ── estimator CTA band ── */}
      <section className="border-t border-white/[0.07] bg-ink-950/40">
        <div className="mx-auto grid max-w-[1400px] items-center gap-6 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
          <div>
            <span className="eyebrow text-primary/70">{bi('قبل از سفارش', 'Before you order')}</span>
            <h2 className="mt-2 text-2xl font-extrabold leading-9 tracking-tight">
              {bi('اول تعداد، بعد مدل', 'Count first, choose the model second')}
            </h2>
            <p className="mt-2.5 max-w-xl text-[13px] leading-7 text-white/45">
              {bi(
                'متراژ سقف، فاصلهٔ چیدمان و تعداد طبقات را وارد کنید تا برآورد اولیهٔ تعداد جک و متراژ قالب را بگیرید؛ سپس همان عدد را به استعلام بفرستید.',
                'Enter slab area, grid spacing and floor count for a first pass at jack count and formwork area, then send that number straight into an RFQ.'
              )}
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              <Link to="/estimator">
                <Button size="lg">
                  <Calculator size={17} /> {bi('ماشین‌حساب جک سقفی', 'Open the jack estimator')}
                </Button>
              </Link>
              <Link to="/guides">
                <Button size="lg" variant="outline">
                  <Gauge size={17} /> {bi('راهنمای انتخاب', 'Selection guides')}
                </Button>
              </Link>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { icon: Warehouse, k: bi('محل انبار', 'Warehouse'), v: 'Pernd / Tehran-North', en: true },
              { icon: Truck, k: bi('روش حمل', 'Freight'), v: 'مسطحه، چال، ترانزیت' },
              { icon: Percent, k: bi('تخفیف حجمی', 'Volume discount'), v: bi('از ۱۰۰ عدد به بالا', 'From 100 units') },
              { icon: Gauge, k: bi('زمان آماده‌سازی', 'Lead time'), v: bi('۲ تا ۱۵ روز کاری', '2–15 workdays') }
            ].map((cell) => (
              <div key={cell.k} className="surface surface-lift p-4">
                <span className="inline-flex size-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-primary">
                  <cell.icon size={16} />
                </span>
                <p className="mt-2.5 text-[11px] text-white/40">{cell.k}</p>
                <p className={cn('mt-0.5 text-[13px] font-bold', cell.en ? 'font-mono tracking-tight' : 'display-num')}>{cell.v}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <PublicFooter />

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title={bi('فیلترهای کاتالوگ', 'Catalog filters')} side="start">
        <div className="max-h-[62vh] overflow-y-auto pb-2">
          <FilterPanel
            draft={draft}
            onDraft={onDraft}
            onSubmit={() => {
              patchParams({ q: draft });
              setDrawerOpen(false);
            }}
            catId={catId}
            onCat={(v) => {
              patchParams({ cat: v });
              setDrawerOpen(false);
            }}
            status={status}
            onStatus={(v) => patchParams({ status: v })}
            sort={sort}
            onSort={(v) => patchParams({ sort: v })}
            maxPrice={maxPrice}
            priceCeiling={priceCeiling}
            onMaxPrice={setMaxPrice}
            counts={counts}
            scopedTotal={scoped.length}
            sortOptions={sortOptions}
            onReset={resetFilters}
          />
        </div>
        <div className="mt-5 flex gap-2 border-t border-white/10 pt-4">
          <Button className="flex-1" onClick={() => setDrawerOpen(false)}>
            <Check size={15} /> {bi('نمایش نتیجه', 'Show results')}
          </Button>
          <Button variant="outline" onClick={resetFilters}>
            {bi('پاک کردن', 'Reset')}
          </Button>
        </div>
      </Drawer>
    </div>
  );
}
