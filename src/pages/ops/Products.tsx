/**
 * Ops — catalog control.
 * Search, filter and bulk-edit the MAHAR product book, with the technical art,
 * free stock and lead time of every line visible at once.
 */
import { useMemo, useState } from 'react';
import { Link } from '@/components/ops-link';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowDownUp,
  Boxes,
  Check,
  Eye,
  Package,
  Pencil,
  Plus,
  Printer,
  Search,
  Star,
  StarOff,
  Tag,
  X
} from 'lucide-react';
import type { Product, ProductStatus } from '@/types/mahar';
import { Badge, Button, Card, EmptyState, Input, PageHeader, Select, StatCard } from '@/components/ui';
import { ART_KINDS, MaharArt } from '@/components/mahar-art';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { activeProducts, can, currentUser, filterProducts, isQuoteOnly, lowStock, ROLE_LABEL_FA, volumeDiscountPct } from '@/lib/mahar';
import { STATUS_LABEL, STATUS_TONE } from '@/data/mahar/catalog';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';
import { cn } from '@/lib/utils';

const PIE_TONES = ['rgb(var(--primary))', 'rgb(var(--secondary))', 'rgb(var(--steel))', 'rgb(var(--warning))', 'rgb(var(--success))', 'rgb(var(--danger))'];
const ART_KEYS: readonly string[] = ART_KINDS;
const STATUSES: ProductStatus[] = ['ok', 'info', 'warn', 'custom'];

export default function Products() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const toast = useUi((s) => s.toast);
  const saveProduct = useMahar((s) => s.saveProduct);
  const toggleProductActive = useMahar((s) => s.toggleProductActive);
  const setProductStatus = useMahar((s) => s.setProductStatus);
  const logAutomation = useMahar((s) => s.logAutomation);

  const role = currentUser(db)?.role;
  const mayView = can(role, 'catalog.view');
  const mayEdit = can(role, 'catalog.edit');
  const roleLabel = role ? ROLE_LABEL_FA[role] : bi('نقشی انتخاب نشده', 'no role selected');
  const lockReason = bi(`نقش «${roleLabel}» مجاز به ویرایش کاتالوگ نیست`, `${roleLabel} may not edit the catalog`);
  const SORTS = [
    { value: 'featured', fa: 'پرمصرف اول', en: 'Fast movers first' },
    { value: 'recent', fa: 'آخرین تغییر', en: 'Recently changed' },
    { value: 'stock', fa: 'موجودی آزاد', en: 'Free stock' },
    { value: 'price-desc', fa: 'گران‌ترین', en: 'Highest price' },
    { value: 'price-asc', fa: 'ارزان‌ترین', en: 'Lowest price' },
    { value: 'name', fa: 'نام', en: 'Name' }
  ];

  const [q, setQ] = useState('');
  const [cat, setCat] = useState<number | null>(null);
  const [status, setStatus] = useState<string>('all');
  const [scope, setScope] = useState<'active' | 'archived' | 'all'>('active');
  const [sort, setSort] = useState('featured');
  const [picked, setPicked] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<ProductStatus>('info');

  const inScope = useMemo(
    () => db.products.filter((p) => (scope === 'active' ? p.active : scope === 'archived' ? !p.active : true)),
    [db.products, scope]
  );

  const stats = useMemo(
    () => ({
      total: db.products.length,
      active: activeProducts(db).length,
      quoteOnly: db.products.filter(isQuoteOnly).length,
      review: lowStock(db).length,
      thin: db.products.filter((p) => !ART_KEYS.includes(p.art) || p.tags.length === 0).length
    }),
    [db]
  );

  /** filterProducts drops archived lines and only sorts, so archived/all scopes are
   *  pre-flagged as active for the pass, then mapped back to the stored records. */
  const rows = useMemo(() => {
    const pass = inScope.map((p) => ({ ...p, active: true }));
    const out = filterProducts(pass, { q, catId: cat, status, sort: sort === 'recent' ? 'featured' : sort });
    const real = out.map((r) => db.products.find((p) => p.code === r.code) ?? r);
    return sort === 'recent' ? [...real].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) : real;
  }, [inScope, q, cat, status, sort, db.products]);

  const families = useMemo(() => [...db.categories].sort((a, b) => a.order - b.order), [db.categories]);

  const categoryShare = useMemo(
    () => families.map((c) => ({ name: c.nameFa, value: inScope.filter((p) => p.catId === c.id).length })).filter((d) => d.value > 0),
    [families, inScope]
  );

  const productFeed = useMemo(() => db.auditLogs.filter((l) => l.entity === 'product').slice(0, 7), [db.auditLogs]);

  const togglePick = (code: string) => setPicked((v) => (v.includes(code) ? v.filter((c) => c !== code) : [...v, code]));

  const flipFeatured = (p: Product) => {
    if (!mayEdit) return;
    saveProduct({ ...p, featured: !p.featured });
    toast(bi(p.featured ? `${p.code} از ویترین حذف شد` : `${p.code} به ویترین اضافه شد`, p.featured ? 'Removed from picks' : 'Added to picks'), 'success');
  };

  const flipActive = (p: Product) => {
    if (!mayEdit) return;
    toggleProductActive(p.code);
    toast(bi(p.active ? `${p.code} بایگانی شد` : `${p.code} به کاتالوگ برگشت`, p.active ? 'Archived' : 'Restored'), 'info');
  };

  const applyBulk = (kind: 'status' | 'archive' | 'restore') => {
    if (!mayEdit || !picked.length) return;
    picked.forEach((code) => {
      if (kind === 'status') setProductStatus(code, bulkStatus);
      else {
        const p = db.products.find((x) => x.code === code);
        if (p && p.active !== (kind === 'restore')) toggleProductActive(code);
      }
    });
    logAutomation({
      workflow: kind === 'status' ? 'Catalog bulk status' : 'Catalog bulk visibility',
      slug: 'catalog-bulk-edit',
      status: 'success',
      durationMs: picked.length * 12,
      items: picked.length,
      detail:
        kind === 'status'
          ? `${picked.length} کد → ${STATUS_LABEL[bulkStatus]}`
          : kind === 'archive'
            ? `${picked.length} کد بایگانی شد`
            : `${picked.length} کد فعال شد`
    });
    toast(bi(`${formatNumber(picked.length, locale)} ردیف به‌روزرسانی شد`, `${picked.length} rows updated`), 'success');
    setPicked([]);
  };

  if (!mayView) {
    return (
      <div>
        <PageHeader eyebrow={bi('عملیات بازار', 'Market operations')} title={bi('کاتالوگ', 'Catalog')} />
        <EmptyState
          icon={<Package size={22} />}
          title={bi('دسترسی به کاتالوگ ندارید', 'Catalog access denied')}
          description={bi(`نقش «${roleLabel}» مجوز «مشاهدهٔ کاتالوگ» را ندارد.`, `The ${roleLabel} role has no catalog.view capability.`)}
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={bi('عملیات بازار', 'Market operations')}
        title={bi('کنترل کاتالوگ', 'Catalog control')}
        subtitle={bi(
          'قیمت، موجودی آزاد، حداقل سفارش و برچسب فنی هر کالا در یک نگاه. ویرایش سریع روی ردیف یا باز کردن فرم کامل.',
          'Price, free stock, MOQ and technical tags in one view. Quick-edit inline or open the full form.'
        )}
        actions={
          <>
            <Button variant="outline" size="sm" className="no-print" onClick={() => window.print()}>
              <Printer size={15} /> {bi('فهرست قابل چاپ', 'Printable list')}
            </Button>
            <Link to="/ops/products/new">
              <Button size="sm" disabled={!mayEdit} title={mayEdit ? bi('افزودن کد جدید', 'Add a new code') : lockReason}>
                <Plus size={15} /> {bi('محصول جدید', 'New product')}
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label={bi('کل کدها', 'All codes')} value={formatNumber(stats.total, locale)} hint={bi('شامل بایگانی‌شده', 'including archived')} icon={<Boxes size={17} />} tone="deep" />
        <StatCard
          label={bi('فعال در بازار', 'Live in market')}
          value={formatNumber(stats.active, locale)}
          hint={bi(`${formatNumber(stats.total - stats.active, locale)} کد بایگانی`, `${stats.total - stats.active} archived`)}
          icon={<Check size={17} />}
          tone="primary"
        />
        <StatCard label={bi('فقط-استعلامی', 'Quote only')} value={formatNumber(stats.quoteOnly, locale)} hint={bi('قیمت صفر؛ نیازمند پیش‌فاکتور', 'zero price; needs a quote')} icon={<Tag size={17} />} tone="steel" />
        <StatCard label={bi('نیازمند بازبینی موجودی', 'Stock review')} value={formatNumber(stats.review, locale)} hint={bi('آزادِ زیر نقطهٔ سفارش', 'free stock under reorder point')} icon={<AlertTriangle size={17} />} tone="warning" />
        <StatCard
          label={bi('بدون تصویر یا برچسب', 'Missing art or tags')}
          value={formatNumber(stats.thin, locale)}
          hint={bi('نمایش ضعیف در کاتالوگ', 'weak storefront rendering')}
          icon={<Pencil size={17} />}
          tone="danger"
        />
      </div>

      {/* ── toolbar ── */}
      <Card className="no-print mt-3.5 p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[12rem] flex-1">
            <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/25" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={bi('جستجوی کد، نام، خانواده، برچسب…', 'Search code, name, family, tag…')}
              className="ps-8 text-xs"
            />
          </div>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="h-9 w-auto py-0 text-xs" aria-label={bi('وضعیت', 'Status')}>
            <option value="all">{bi('همهٔ وضعیت‌ها', 'All statuses')}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
          <div className="flex items-center gap-1 rounded-2xl border border-white/10 bg-white/[0.03] p-1">
            {([
              { k: 'active', fa: 'فعال', en: 'Active' },
              { k: 'archived', fa: 'بایگانی', en: 'Archived' },
              { k: 'all', fa: 'همه', en: 'All' }
            ] as const).map((s) => (
              <button
                key={s.k}
                onClick={() => setScope(s.k)}
                className={cn('rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition', scope === s.k ? 'bg-primary text-on-primary' : 'text-white/50 hover:text-white')}
              >
                {bi(s.fa, s.en)}
              </button>
            ))}
          </div>
          <Select value={sort} onChange={(e) => setSort(e.target.value)} className="h-9 w-auto py-0 text-xs" aria-label={bi('ترتیب', 'Sort')}>
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {bi(s.fa, s.en)}
              </option>
            ))}
          </Select>
        </div>

        <div className="rail mt-3">
          <button onClick={() => setCat(null)} className={cn('chip shrink-0 transition', cat === null ? 'border-primary/45 bg-primary/12 text-primary' : 'hover:text-white')}>
            {bi('همهٔ خانواده‌ها', 'All families')}
            <span className="display-num text-[10px] text-white/40">{formatNumber(inScope.length, locale)}</span>
          </button>
          {families.map((c) => (
            <button
              key={c.id}
              onClick={() => setCat(cat === c.id ? null : c.id)}
              className={cn('chip shrink-0 transition', cat === c.id ? 'border-primary/45 bg-primary/12 text-primary' : 'hover:text-white')}
            >
              {c.nameFa}
              <span className="display-num text-[10px] text-white/40">{formatNumber(inScope.filter((p) => p.catId === c.id).length, locale)}</span>
            </button>
          ))}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/40">
          <p>
            {bi('نمایش', 'Showing')} <span className="display-num font-bold text-white/70">{formatNumber(rows.length, locale)}</span> {bi('کد از', 'of')}{' '}
            <span className="display-num">{formatNumber(stats.total, locale)}</span>
          </p>
          {q || cat !== null || status !== 'all' || sort !== 'featured' ? (
            <button
              onClick={() => {
                setQ('');
                setCat(null);
                setStatus('all');
                setSort('featured');
              }}
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              <X size={12} /> {bi('پاک کردن فیلترها', 'Clear filters')}
            </button>
          ) : null}
        </div>
      </Card>

      {!mayEdit ? (
        <div className="surface-soft no-print mt-3 flex items-start gap-2.5 p-3.5">
          <Eye size={15} className="mt-0.5 shrink-0 text-steel" />
          <p className="text-[11.5px] leading-6 text-white/50">
            {bi('حالت فقط-خواندنی: ', 'Read-only mode: ')}
            <span className="font-semibold text-white/70">{lockReason}</span>
            {bi('؛ کنترل‌های ردیف غیرفعال نمایش داده شده‌اند.', ' — row controls are shown disabled.')}
          </p>
        </div>
      ) : null}

      {/* ── bulk bar ── */}
      {picked.length ? (
        <div className="no-print sticky top-[4.6rem] z-30 mt-3 flex flex-wrap items-center gap-2.5 rounded-2xl border border-primary/25 bg-ink-850/95 px-3.5 py-2.5 backdrop-blur-xl">
          <Badge tone="primary">
            <Check size={11} /> {formatNumber(picked.length, locale)} {bi('انتخاب', 'selected')}
          </Badge>
          <Select
            value={bulkStatus}
            onChange={(e) => setBulkStatus(e.target.value as ProductStatus)}
            className="h-9 w-auto py-0 text-xs"
            disabled={!mayEdit}
            title={lockReason}
            aria-label={bi('وضعیت دسته‌ای', 'Bulk status')}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
          <Button size="sm" variant="steel" disabled={!mayEdit} title={lockReason} onClick={() => applyBulk('status')}>
            <ArrowDownUp size={14} /> {bi('تغییر وضعیت', 'Set status')}
          </Button>
          <Button size="sm" variant="outline" disabled={!mayEdit} title={lockReason} onClick={() => applyBulk('archive')}>
            <Archive size={14} /> {bi('بایگانی', 'Archive')}
          </Button>
          <Button size="sm" variant="outline" disabled={!mayEdit} title={lockReason} onClick={() => applyBulk('restore')}>
            <ArchiveRestore size={14} /> {bi('بازگردانی', 'Restore')}
          </Button>
          <button onClick={() => setPicked([])} className="ms-auto text-[11px] text-white/40 hover:text-white">
            {bi('لغو انتخاب', 'Clear selection')}
          </button>
        </div>
      ) : null}

      {/* ── desktop table ── */}
      <div className="surface no-print mt-3.5 hidden overflow-hidden lg:block">
        <table className="w-full text-[12px]">
          <thead className="border-b border-white/[0.07] bg-white/[0.02] text-[10.5px] text-white/40">
            <tr>
              <th className="w-10 px-3 py-3 text-start">
                <input
                  type="checkbox"
                  aria-label={bi('انتخاب همه', 'Select all')}
                  checked={rows.length > 0 && picked.length === rows.length}
                  onChange={(e) => setPicked(e.target.checked ? rows.map((r) => r.code) : [])}
                  className="size-3.5 accent-[rgb(var(--primary))]"
                />
              </th>
              <th className="px-2 py-3 text-start font-medium">{bi('تصویر فنی', 'Art')}</th>
              <th className="px-2 py-3 text-start font-medium">{bi('کد', 'Code')}</th>
              <th className="px-2 py-3 text-start font-medium">{bi('نام و خانواده', 'Name & family')}</th>
              <th className="px-2 py-3 text-start font-medium">{bi('وضعیت', 'Status')}</th>
              <th className="px-2 py-3 text-end font-medium">{bi('قیمت', 'Price')}</th>
              <th className="px-2 py-3 text-end font-medium">{bi('آزاد', 'Free')}</th>
              <th className="px-2 py-3 text-end font-medium">MOQ</th>
              <th className="px-2 py-3 text-end font-medium">{bi('آماده‌سازی', 'Lead')}</th>
              <th className="px-3 py-3 text-end font-medium">{bi('اقدام', 'Actions')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const free = p.stockQty - p.reservedQty;
              return (
                <tr key={p.code} className={cn('border-b border-white/[0.05] transition last:border-0 hover:bg-white/[0.03]', !p.active && 'opacity-55')}>
                  <td className="px-3 py-2.5">
                    <input type="checkbox" aria-label={p.code} checked={picked.includes(p.code)} onChange={() => togglePick(p.code)} className="size-3.5 accent-[rgb(var(--primary))]" />
                  </td>
                  <td className="px-2 py-2.5">
                    <div className="w-16 shrink-0 overflow-hidden rounded-lg border border-white/[0.06] bg-ink-950/40">
                      <MaharArt code={p.code} kind={p.art} showLabels={false} />
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-2 py-2.5">
                    <Link to={`/ops/products/${p.code}`} className="font-mono text-[11px] text-primary/80 hover:underline">
                      {p.code}
                    </Link>
                    {!p.active ? <p className="text-[9.5px] text-white/30">{bi('بایگانی', 'archived')}</p> : null}
                  </td>
                  <td className="max-w-[16rem] px-2 py-2.5">
                    <p className="truncate text-[12.5px] font-bold">{p.nameFa}</p>
                    <p className="truncate text-[10.5px] text-white/35">{p.family}</p>
                  </td>
                  <td className="px-2 py-2.5">
                    <Select
                      value={p.status}
                      disabled={!mayEdit}
                      title={lockReason}
                      onChange={(e) => {
                        const next = e.target.value as ProductStatus;
                        setProductStatus(p.code, next);
                        toast(bi(`${p.code} → ${STATUS_LABEL[next]}`, `${p.code} → ${next}`), 'info');
                      }}
                      className="h-8 w-[8.5rem] py-0 text-[11px]"
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_LABEL[s]}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td className="px-2 py-2.5 text-end">
                    {isQuoteOnly(p) ? (
                      <span className="text-[11px] font-semibold text-warning">{bi('استعلامی', 'On request')}</span>
                    ) : (
                      <>
                        <p className="display-num text-[12px] font-bold">{formatCurrency(p.price, locale)}</p>
                        <p className="text-[9.5px] text-white/30">
                          {p.unit} · {bi('تخفیف حجمی', 'volume')} {formatNumber(volumeDiscountPct(p.moq), locale)}٪
                        </p>
                      </>
                    )}
                  </td>
                  <td className="px-2 py-2.5 text-end">
                    <p className={cn('display-num text-[12.5px] font-bold', free <= 0 ? 'text-danger' : p.minStock > 0 && free < p.minStock ? 'text-warning' : 'text-success')}>
                      {formatNumber(free, locale)}
                    </p>
                    <p className="text-[9.5px] text-white/30">
                      {bi('از', 'of')} {formatNumber(p.stockQty, locale)}
                    </p>
                  </td>
                  <td className="display-num px-2 py-2.5 text-end">{formatNumber(p.moq, locale)}</td>
                  <td className="display-num px-2 py-2.5 text-end">
                    {formatNumber(p.leadDays, locale)} {bi('روز', 'd')}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => flipFeatured(p)}
                        disabled={!mayEdit}
                        title={mayEdit ? bi('نمایش در ویترین', 'Show in storefront picks') : lockReason}
                        className={cn('icon-btn size-8', p.featured ? 'text-primary' : 'text-white/35')}
                      >
                        {p.featured ? <Star size={13} className="fill-current" /> : <StarOff size={13} />}
                      </button>
                      <button
                        onClick={() => flipActive(p)}
                        disabled={!mayEdit}
                        title={lockReason}
                        className={cn('icon-btn size-8', p.active ? 'text-white/45' : 'text-warning')}
                      >
                        {p.active ? <Archive size={13} /> : <ArchiveRestore size={13} />}
                      </button>
                      <Link to={`/ops/products/${p.code}`}>
                        <Button size="sm" variant="ghost" className="h-8 px-2.5" disabled={!mayEdit} title={lockReason}>
                          <Pencil size={13} /> {bi('ویرایش', 'Edit')}
                        </Button>
                      </Link>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length ? (
          <div className="p-5">
            <EmptyState
              icon={<Search size={22} />}
              title={bi('کدی با این فیلترها پیدا نشد', 'No codes match these filters')}
              description={bi('عبارت جستجو را کوتاه‌تر کنید یا خانواده و وضعیت را تغییر دهید.', 'Shorten the query, or change family and status.')}
            />
          </div>
        ) : null}
      </div>

      {/* ── mobile cards ── */}
      <div className="mt-3.5 grid gap-3 sm:grid-cols-2 lg:hidden">
        {rows.map((p) => {
          const free = p.stockQty - p.reservedQty;
          return (
            <div key={p.code} className={cn('surface-soft p-3.5', !p.active && 'opacity-60')}>
              <div className="flex items-start gap-3">
                <div className="w-20 shrink-0 overflow-hidden rounded-xl border border-white/[0.06] bg-ink-950/40">
                  <MaharArt code={p.code} kind={p.art} showLabels={false} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/ops/products/${p.code}`} className="font-mono text-[10.5px] text-primary/80 hover:underline">
                      {p.code}
                    </Link>
                    <Badge tone={STATUS_TONE[p.status]}>{STATUS_LABEL[p.status]}</Badge>
                  </div>
                  <p className="mt-1 truncate text-[12.5px] font-bold">{p.nameFa}</p>
                  <p className="truncate text-[10.5px] text-white/35">{p.family}</p>
                </div>
                <input type="checkbox" aria-label={p.code} checked={picked.includes(p.code)} onChange={() => togglePick(p.code)} className="mt-1 size-3.5 shrink-0 accent-[rgb(var(--primary))]" />
              </div>
              <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-center text-[10.5px]">
                {[
                  { k: bi('قیمت', 'Price'), v: isQuoteOnly(p) ? bi('استعلامی', 'On request') : formatCurrency(p.price, locale), tone: '' },
                  { k: bi('آزاد', 'Free'), v: formatNumber(free, locale), tone: free <= 0 ? 'text-danger' : 'text-success' },
                  { k: bi('آماده‌سازی', 'Lead'), v: `${formatNumber(p.leadDays, locale)} ${bi('روز', 'd')}`, tone: '' }
                ].map((cell) => (
                  <div key={cell.k} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-2">
                    <p className="text-white/35">{cell.k}</p>
                    <p className={cn('display-num mt-0.5 font-bold', cell.tone)}>{cell.v}</p>
                  </div>
                ))}
              </div>
              <div className="mt-2.5 flex items-center gap-1.5">
                <Link to={`/ops/products/${p.code}`} className="flex-1">
                  <Button size="sm" variant="outline" className="w-full" disabled={!mayEdit} title={lockReason}>
                    <Pencil size={13} /> {bi('ویرایش', 'Edit')}
                  </Button>
                </Link>
                <Button size="sm" variant="ghost" onClick={() => flipFeatured(p)} disabled={!mayEdit} title={lockReason} className={p.featured ? 'text-primary' : undefined}>
                  <Star size={14} />
                </Button>
                <Button size="sm" variant="ghost" onClick={() => flipActive(p)} disabled={!mayEdit} title={lockReason}>
                  {p.active ? <Archive size={14} /> : <ArchiveRestore size={14} />}
                </Button>
              </div>
            </div>
          );
        })}
        {!rows.length ? (
          <div className="sm:col-span-2">
            <EmptyState icon={<Search size={22} />} title={bi('نتیجه‌ای نبود', 'Nothing found')} description={bi('فیلترها را تغییر دهید.', 'Adjust the filters.')} />
          </div>
        ) : null}
      </div>

      {/* ── rail: family mix + change feed ── */}
      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-2">
        <Card className="p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold">{bi('سهم خانواده‌ها', 'Family mix')}</h2>
          <p className="mt-1 text-[11.5px] text-white/40">{bi('تعداد کد در هر خانواده', 'Codes per family')}</p>
          {categoryShare.length ? (
            <>
              <div className="mt-2 h-[220px] w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={categoryShare} dataKey="value" nameKey="name" innerRadius={54} outerRadius={82} paddingAngle={3} stroke="none">
                      {categoryShare.map((_, i) => (
                        <Cell key={i} fill={PIE_TONES[i % PIE_TONES.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        background: 'rgb(var(--surface-deep))',
                        border: '1px solid rgb(var(--border) / 0.6)',
                        borderRadius: 14,
                        fontSize: 12,
                        color: 'rgb(var(--text-primary))'
                      }}
                      formatter={(v) => [`${v} ${bi('کد', 'codes')}`, '']}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-1 space-y-1.5">
                {categoryShare.map((c, i) => (
                  <div key={c.name} className="flex items-center justify-between text-[11.5px]">
                    <span className="flex items-center gap-2 text-white/55">
                      <span className="size-2 rounded-full" style={{ background: PIE_TONES[i % PIE_TONES.length] }} />
                      {c.name}
                    </span>
                    <span className="display-num font-semibold">{formatNumber(c.value, locale)}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="mt-4">
              <EmptyState icon={<Boxes size={20} />} title={bi('کدی در این محدوده نیست', 'No codes in this scope')} />
            </div>
          )}
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-extrabold">{bi('آخرین تغییرات', 'Recent changes')}</h2>
              <p className="mt-1 text-[11.5px] text-white/40">{bi('رویدادهای کالا از گزارش فعالیت', 'Product events from the audit trail')}</p>
            </div>
            <Badge tone="muted">
              <Tag size={11} /> {formatNumber(productFeed.length, locale)}
            </Badge>
          </div>
          {productFeed.length ? (
            <ul className="mt-3 divide-y divide-white/[0.06]">
              {productFeed.map((l) => (
                <li key={l.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-semibold">
                      <span className="font-mono text-[10.5px] text-primary/70">{l.entityId}</span> · {l.action}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-white/40">{l.detail}</p>
                  </div>
                  <span className="shrink-0 text-[10.5px] text-white/30">{formatDate(l.at, locale)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-3">
              <EmptyState
                icon={<Tag size={20} />}
                title={bi('تغییری ثبت نشده', 'No changes recorded')}
                description={bi('با اولین ویرایش یا تنظیم موجودی پر می‌شود.', 'Fills after the first edit or stock move.')}
              />
            </div>
          )}
          <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-5 text-white/35">
            <AlertTriangle size={12} className="mt-0.5 shrink-0 text-warning/70" />
            {mayEdit ? bi('هر ویرایش، زمان «آخرین تغییر» کالا را به‌روز می‌کند.', 'Every edit refreshes the product updatedAt stamp.') : lockReason}
          </p>
        </Card>
      </div>

      {/* ── print sheet ── */}
      <div className="print-only mt-6">
        <h2 className="text-[15px] font-extrabold">{bi('فهرست کاتالوگ — MAHAR', 'MAHAR catalog list')}</h2>
        <p className="mb-2 text-[11px]">
          {bi('تاریخ چاپ', 'Printed')} {formatDate(new Date().toISOString(), locale)} · {formatNumber(rows.length, locale)} {bi('کد', 'codes')}
        </p>
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="border-b border-black/30">
              {[bi('کد', 'Code'), bi('نام', 'Name'), bi('خانواده', 'Family'), bi('قیمت', 'Price'), bi('آزاد', 'Free'), 'MOQ', bi('آماده‌سازی', 'Lead')].map((h) => (
                <th key={h} className="py-1.5 pe-3 text-start font-bold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.code} className="border-b border-black/10">
                <td className="py-1 pe-3 font-mono">{p.code}</td>
                <td className="py-1 pe-3">{p.nameFa}</td>
                <td className="py-1 pe-3">{p.family}</td>
                <td className="py-1 pe-3">{isQuoteOnly(p) ? bi('استعلامی', 'On request') : formatCurrency(p.price, locale)}</td>
                <td className="py-1 pe-3">{formatNumber(p.stockQty - p.reservedQty, locale)}</td>
                <td className="py-1 pe-3">{formatNumber(p.moq, locale)}</td>
                <td className="py-1 pe-3">{formatNumber(p.leadDays, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
