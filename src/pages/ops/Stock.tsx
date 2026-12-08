/**
 * Ops — warehouse desk.
 * Free stock against open order demand, receipt/damage adjustments through
 * `adjustStock`, and a replenishment proposal the operator can apply in bulk.
 */
import { useMemo, useState } from 'react';
import { Link } from '@/components/ops-link';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, ArrowRight, Boxes, CircleDollarSign, Download, Info, Layers, Minus, Package, PackagePlus, Plus, Search, ShieldAlert, Sparkles, TrendingDown, Truck, Wrench, X } from 'lucide-react';
import type { Order, Product } from '@/types/mahar';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, StatCard, Textarea } from '@/components/ui';
import { MaharArt } from '@/components/mahar-art';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { can, currentUser, isQuoteOnly, lowStock, ROLE_LABEL_FA, stockState, userById } from '@/lib/mahar';
import { formatCurrency, formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';
import { cn, relativeTime } from '@/lib/utils';

/** orders that still consume physical stock right now */
const LIVE: Order['status'][] = ['confirmed', 'picking', 'loading'];
const VALUE_TONES = ['rgb(var(--primary))', 'rgb(var(--secondary))', 'rgb(var(--steel))', 'rgb(var(--warning))', 'rgb(var(--success))', 'rgb(var(--danger))'];
const TOOLTIP = {
  background: 'rgb(var(--surface-deep))',
  border: '1px solid rgb(var(--border) / 0.6)',
  borderRadius: 14,
  fontSize: 12,
  color: 'rgb(var(--text-primary))'
};

interface Row {
  p: Product;
  free: number;
  need: number;
  orders: string[];
  shortfall: number;
  value: number;
  cover: number;
}

export default function Stock() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const toast = useUi((s) => s.toast);
  const adjustStock = useMahar((s) => s.adjustStock);
  const logAutomation = useMahar((s) => s.logAutomation);

  const role = currentUser(db)?.role;
  const mayView = can(role, 'stock.view');
  const mayAdjust = can(role, 'stock.adjust');
  const roleLabel = role ? ROLE_LABEL_FA[role] : bi('نقشی انتخاب نشده', 'no role selected');
  const lockReason = bi(`نقش «${roleLabel}» مجوز «تنظیم موجودی» را ندارد؛ فقط مشاهدهٔ انبار`, `${roleLabel} may read the warehouse but not adjust stock`);

  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [warehouse, setWarehouse] = useState('all');
  const [sort, setSort] = useState('cover');
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [target, setTarget] = useState<Product | null>(null);
  const [delta, setDelta] = useState('');
  const [note, setNote] = useState('');

  const warehouses = useMemo(() => Array.from(new Set(db.products.map((p) => p.warehouse).filter(Boolean))).sort(), [db.products]);
  const families = useMemo(() => [...db.categories].sort((a, b) => a.order - b.order), [db.categories]);

  const demand = useMemo(() => {
    const map = new Map<string, { qty: number; orders: string[] }>();
    db.orders.forEach((o) => {
      if (!LIVE.includes(o.status)) return;
      o.lines.forEach((l) => {
        const cur = map.get(l.code) ?? { qty: 0, orders: [] };
        cur.qty += l.qty;
        if (!cur.orders.includes(o.id)) cur.orders.push(o.id);
        map.set(l.code, cur);
      });
    });
    return map;
  }, [db.orders]);

  const all = useMemo<Row[]>(
    () =>
      db.products.map((p) => {
        const free = p.stockQty - p.reservedQty;
        const d = demand.get(p.code);
        const need = d?.qty ?? 0;
        const basis = Math.max(need, p.minStock, 1);
        return {
          p,
          free,
          need,
          orders: d?.orders ?? [],
          shortfall: Math.max(0, need - free),
          value: p.unitCost * p.stockQty,
          cover: Math.max(0, Math.min(100, Math.round((free / basis) * 100)))
        };
      }),
    [db.products, demand]
  );

  const stats = useMemo(() => {
    const live = all.filter((r) => r.p.active);
    return {
      below: lowStock(db).length,
      free: live.reduce((s, r) => s + Math.max(0, r.free), 0),
      reserved: live.reduce((s, r) => s + r.p.reservedQty, 0),
      shortUnits: live.reduce((s, r) => s + r.shortfall, 0),
      shortSkus: live.filter((r) => r.shortfall > 0).length,
      quoteOnly: db.products.filter(isQuoteOnly).length,
      value: live.reduce((s, r) => s + r.value, 0)
    };
  }, [all, db]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = all
      .filter((r) => (showArchived ? true : r.p.active))
      .filter((r) => (cat === 'all' ? true : r.p.catId === Number(cat)))
      .filter((r) => (warehouse === 'all' ? true : r.p.warehouse === warehouse))
      .filter((r) => (onlyAlerts ? stockState(r.p).tone !== 'ok' || r.shortfall > 0 : true))
      .filter((r) =>
        needle
          ? [r.p.code, r.p.nameFa, r.p.nameEn, r.p.family, r.p.warehouse, ...r.p.tags].join(' ').toLowerCase().includes(needle)
          : true
      );
    const by: Record<string, (a: Row, b: Row) => number> = {
      cover: (a, b) => a.cover - b.cover || b.shortfall - a.shortfall,
      shortfall: (a, b) => b.shortfall - a.shortfall || a.cover - b.cover,
      value: (a, b) => b.value - a.value,
      reserved: (a, b) => b.p.reservedQty - a.p.reservedQty,
      free: (a, b) => b.free - a.free,
      code: (a, b) => a.p.code.localeCompare(b.p.code)
    };
    return [...out].sort(by[sort] ?? by.cover);
  }, [all, q, cat, warehouse, onlyAlerts, showArchived, sort]);

  /** below reorder point, or not covering open demand; rounded up to the MOQ */
  const proposals = useMemo(
    () =>
      all
        .filter((r) => r.p.active && r.p.minStock > 0 && (r.free < r.p.minStock || r.shortfall > 0))
        .map((r) => {
          const gap = Math.max(r.p.minStock - r.free, r.shortfall);
          const moq = Math.max(1, r.p.moq);
          return { ...r, gap, suggested: Math.max(moq, Math.ceil(gap / moq) * moq) };
        })
        .sort((a, b) => b.gap - a.gap),
    [all]
  );

  const valueByCategory = useMemo(
    () =>
      families
        .map((c, i) => ({
          name: c.nameFa,
          full: c.nameFa,
          value: all.filter((r) => r.p.catId === c.id && r.p.active).reduce((s, r) => s + r.value, 0),
          tone: VALUE_TONES[i % VALUE_TONES.length]
        }))
        .filter((d) => d.value > 0),
    [families, all]
  );

  const topReserved = useMemo(
    () =>
      all
        .filter((r) => r.p.reservedQty > 0)
        .sort((a, b) => b.p.reservedQty - a.p.reservedQty)
        .slice(0, 6)
        .map((r) => ({ name: r.p.code, value: r.p.reservedQty, label: r.p.nameFa })),
    [all]
  );

  const movements = useMemo(() => db.auditLogs.filter((l) => l.action.startsWith('stock')).slice(0, 9), [db.auditLogs]);

  const targetRow = target ? all.find((r) => r.p.code === target.code) : undefined;
  const deltaNum = Number(delta.replace(/[^\d-]/g, ''));
  const deltaOk = Number.isFinite(deltaNum) && deltaNum !== 0;
  const after = target ? Math.max(0, target.stockQty + (deltaOk ? deltaNum : 0)) : 0;
  const afterFree = target ? after - target.reservedQty : 0;
  const willAlert = Boolean(target && deltaOk && deltaNum < 0 && afterFree < target.minStock);

  const presets = (p: Product): { fa: string; en: string; d: number; n: string }[] => [
    { fa: 'رسید انبار +', en: 'Goods receipt +', d: Math.max(10, p.moq), n: bi('رسید انبار — ورود کالای تولید/خرید', 'Warehouse receipt — inbound stock') },
    { fa: 'اصناف معیوب −', en: 'Damaged −', d: -Math.max(2, Math.round(p.moq / 4)), n: bi('اصناف معیوب — خروج از موجودی سالم', 'Damaged units written off') },
    { fa: 'رزرو سفارش −', en: 'Order allocation −', d: -Math.max(1, Math.min(p.stockQty, p.moq)), n: bi('اختصاص به سفارش باز — کالای کنارگذاشته‌شده', 'Allocated to an open order') }
  ];

  const openAdjust = (p: Product) => {
    setTarget(p);
    setDelta('');
    setNote('');
  };

  const applyAdjust = () => {
    if (!target || !mayAdjust) return;
    if (!deltaOk) {
      toast(bi('مقدار تغییر را وارد کنید (مثبت یا منفی).', 'Enter a non-zero delta.'), 'error');
      return;
    }
    if (!note.trim()) {
      toast(bi('علت تنظیم الزامی است؛ در گزارش تغییرات ثبت می‌شود.', 'A reason is required — it lands in the audit trail.'), 'error');
      return;
    }
    adjustStock(target.code, deltaNum, note.trim());
    toast(bi(`${target.code}: ${deltaNum > 0 ? '+' : ''}${deltaNum} ${target.unit} ثبت شد`, `${target.code}: ${deltaNum > 0 ? '+' : ''}${deltaNum} recorded`), 'success');
    setTarget(null);
  };

  const applyProposals = (codes: string[]) => {
    if (!mayAdjust) return;
    const picked = proposals.filter((x) => codes.includes(x.p.code));
    if (!picked.length) return;
    picked.forEach((x) => adjustStock(x.p.code, x.suggested, bi('تأمین موجودی از پیشنهاد انبار', 'Replenishment from stock proposal')));
    logAutomation({
      workflow: bi('تأمین موجودی', 'Stock replenishment'),
      slug: 'stock-replenishment',
      status: 'success',
      durationMs: picked.length * 18,
      items: picked.length,
      detail: `${picked.length} کد به مجموع ${formatNumber(picked.reduce((s, x) => s + x.suggested, 0), locale)} واحد رسید شد`
    });
    toast(bi(`${formatNumber(picked.length, locale)} رسید تأمین ثبت شد`, `${picked.length} receipts recorded`), 'success');
  };

  if (!mayView) {
    return (
      <div>
        <PageHeader eyebrow={bi('عملیات بازار', 'Market operations')} title={bi('انبار', 'Warehouse')} />
        <EmptyState
          icon={<ShieldAlert size={22} />}
          title={bi('دسترسی به صفحهٔ انبار ندارید', 'Warehouse access denied')}
          description={bi(`نقش «${roleLabel}» مجوز «مشاهدهٔ موجودی» را ندارد. برای موجودی به مدیر عملیات مراجعه کنید.`, 'This role has no stock.view capability. Ask the operations manager.')}
          action={
            <Link to="/ops">
              <Button size="sm">{bi('بازگشت به میز کار', 'Back to desk')}</Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={bi('عملیات بازار', 'Market operations')}
        title={bi('انبار و موجودی', 'Stock & warehouse')}
        subtitle={bi(
          'موجودی آزاد در برابر تقاضای سفارش‌های باز. هر تنظیم با علت، در گزارش تغییرات ثبت و در صورت نیاز اعلان می‌شود.',
          'Free stock measured against open-order demand. Every adjustment records a reason and can raise an alert.'
        )}
        actions={
          <>
            <Link to="/ops/products">
              <Button variant="outline" size="sm">
                <ArrowRight size={15} /> {bi('کاتالوگ', 'Catalog')}
              </Button>
            </Link>
            <Button size="sm" disabled={!mayAdjust || !proposals.length} title={proposals.length ? lockReason : bi('همهٔ کدها بالای نقطهٔ سفارش‌اند', 'nothing to replenish')} onClick={() => applyProposals(proposals.map((x) => x.p.code))}>
              <PackagePlus size={15} /> {bi('اعمال پیشنهادها', 'Apply proposals')}
            </Button>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label={bi('قلم زیر حداقل موجودی', 'Below reorder point')} value={formatNumber(stats.below, locale)} hint={bi('نیازمند رسید تأمین', 'needs a receipt')} icon={<TrendingDown size={17} />} tone="warning" />
        <StatCard label={bi('آزاد کل', 'Total free stock')} value={formatNumber(stats.free, locale)} hint={bi('واحد ترکیبی؛ بدون رزرو', 'mixed units, excluding reserved')} icon={<Boxes size={17} />} tone="primary" />
        <StatCard label={bi('رزروشده کل', 'Total reserved')} value={formatNumber(stats.reserved, locale)} hint={bi('کنار سفارش‌های باز', 'held for open orders')} icon={<Layers size={17} />} tone="steel" />
        <StatCard
          label={bi('کسری تخمینی', 'Estimated shortfall')}
          value={formatNumber(stats.shortUnits, locale)}
          hint={bi(`${stats.shortSkus} کد پوشش‌نیافته`, `${stats.shortSkus} SKUs uncovered`)}
          icon={<AlertTriangle size={17} />}
          tone="danger"
        />
        <StatCard label={bi('کالای فقط-استعلامی', 'Quote-only lines')} value={formatNumber(stats.quoteOnly, locale)} hint={bi('ساخت سفارشی؛ موجودی فیزیکی ندارد', 'built to order; no shelf stock')} icon={<Wrench size={17} />} tone="deep" />
      </div>

      {/* ── toolbar ── */}
      <Card className="mt-3.5 p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[12rem] flex-1">
            <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/25" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={bi('جستجوی کد، نام، خانواده، انبار…', 'Search code, name, family, warehouse…')} className="ps-8 text-xs" />
          </div>
          <Select value={cat} onChange={(e) => setCat(e.target.value)} className="h-9 w-auto py-0 text-xs" aria-label={bi('خانواده', 'Category')}>
            <option value="all">{bi('همهٔ خانواده‌ها', 'All families')}</option>
            {families.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nameFa}
              </option>
            ))}
          </Select>
          <Select value={warehouse} onChange={(e) => setWarehouse(e.target.value)} className="h-9 w-auto py-0 text-xs" aria-label={bi('انبار', 'Warehouse')}>
            <option value="all">{bi('همهٔ انبارها', 'All warehouses')}</option>
            {warehouses.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value)} className="h-9 w-auto py-0 text-xs" aria-label={bi('ترتیب', 'Sort')}>
            {[
              { v: 'cover', fa: 'ضعیف‌ترین پوشش', en: 'Weakest coverage' },
              { v: 'shortfall', fa: 'بیشترین کسری', en: 'Largest shortfall' },
              { v: 'value', fa: 'ارزش موجودی', en: 'Stock value' },
              { v: 'reserved', fa: 'رزروشده', en: 'Reserved' },
              { v: 'free', fa: 'موجودی آزاد', en: 'Free stock' },
              { v: 'code', fa: 'کد', en: 'Code' }
            ].map((s) => (
              <option key={s.v} value={s.v}>
                {bi(s.fa, s.en)}
              </option>
            ))}
          </Select>
          <button onClick={() => setOnlyAlerts((v) => !v)} className={cn('chip shrink-0 transition', onlyAlerts ? 'border-warning/50 bg-warning/12 text-warning' : 'hover:text-white')}>
            <AlertTriangle size={12} /> {bi('فقط هشداردار', 'Alerts only')}
          </button>
          <button onClick={() => setShowArchived((v) => !v)} className={cn('chip shrink-0 transition', showArchived ? 'border-primary/45 bg-primary/12 text-primary' : 'hover:text-white')}>
            <Boxes size={12} /> {bi('نمایش بایگانی', 'Include archived')}
          </button>
        </div>

        <div className="rail mt-3">
          {warehouses.map((w) => (
            <button key={w} onClick={() => setWarehouse(warehouse === w ? 'all' : w)} className={cn('chip shrink-0 transition', warehouse === w ? 'border-primary/45 bg-primary/12 text-primary' : 'hover:text-white')}>
              {w}
              <span className="display-num text-[10px] text-white/40">{formatNumber(all.filter((r) => r.p.warehouse === w).length, locale)}</span>
            </button>
          ))}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/40">
          <p>
            {bi('نمایش', 'Showing')} <span className="display-num font-bold text-white/70">{formatNumber(rows.length, locale)}</span> {bi('کد؛ ارزش موجودی فعال', 'codes; live stock value')}{' '}
            <span className="display-num font-bold text-white/70">{formatCurrency(stats.value, locale)}</span>
          </p>
          {q || cat !== 'all' || warehouse !== 'all' || onlyAlerts || sort !== 'cover' ? (
            <button
              onClick={() => {
                setQ('');
                setCat('all');
                setWarehouse('all');
                setOnlyAlerts(false);
                setSort('cover');
              }}
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              <X size={12} /> {bi('پاک کردن فیلترها', 'Clear filters')}
            </button>
          ) : null}
        </div>
      </Card>

      {!mayAdjust ? (
        <div className="surface-soft mt-3 flex items-start gap-2.5 p-3.5">
          <Info size={15} className="mt-0.5 shrink-0 text-steel" />
          <p className="text-[11.5px] leading-6 text-white/50">
            {bi('حالت فقط-خواندنی: ', 'Read-only mode: ')}
            <span className="font-semibold text-white/70">{lockReason}</span>
            {bi('؛ دکمهٔ تنظیم موجودی غیرفعال نمایش داده شده است.', ' — the adjust control stays visible but disabled.')}
          </p>
        </div>
      ) : null}

      {/* ── stock table ── */}
      <Card className="mt-3.5 p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-extrabold">{bi('موجودی به تفکیک کد', 'Stock by code')}</h2>
            <p className="mt-1 text-[11.5px] text-white/40">
              {bi('پوشش = آزاد ø بزرگ‌ترِ (تقاضای باز، نقطهٔ سفارش). تقاضا از سفارش‌های تأیید/چینش/بارگیری محاسبه می‌شود.', 'Coverage = free ÷ max(open demand, reorder point). Demand counts confirmed, picking and loading orders.')}
            </p>
          </div>
          <Badge tone={stats.shortSkus ? 'danger' : 'primary'}>
            {stats.shortSkus ? bi(`${formatNumber(stats.shortSkus, locale)} کد کسری دارد`, `${stats.shortSkus} SKUs short`) : bi('پوشش کامل سفارش‌های باز', 'open demand covered')}
          </Badge>
        </div>

        {rows.length ? (
          <>
            {/* desktop */}
            <div className="mt-3.5 hidden overflow-x-auto md:block">
              <table className="w-full min-w-[860px] text-start text-[12px]">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[10.5px] uppercase tracking-wide text-white/35">
                    {[bi('کد / کالا', 'Code / product'), bi('انبار', 'Warehouse'), bi('در انبار', 'On hand'), bi('رزرو', 'Reserved'), bi('آزاد', 'Free'), bi('پوشش', 'Coverage'), bi('تقاضای باز', 'Open demand'), bi('کسری', 'Short'), bi('ارزش', 'Value'), ''].map((h) => (
                      <th key={h} className="whitespace-nowrap px-2 py-2 text-start font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const st = stockState(r.p);
                    return (
                      <tr key={r.p.code} className={cn('border-b border-white/[0.05] transition hover:bg-white/[0.03]', !r.p.active && 'opacity-55')}>
                        <td className="px-2 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <div className="w-11 shrink-0 overflow-hidden rounded-lg border border-white/[0.07] bg-ink-950/40">
                              <MaharArt code={r.p.code} kind={r.p.art} showLabels={false} />
                            </div>
                            <div className="min-w-0">
                              <Link to={`/ops/products/${r.p.code}`} className="block truncate font-semibold text-white/85 hover:text-primary">
                                {r.p.nameFa}
                              </Link>
                              <p className="font-mono text-[10.5px] text-primary/70">
                                {r.p.code} <span className="text-white/30">· {r.p.unit}</span>
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5 text-[11px] text-white/45">{r.p.warehouse}</td>
                        <td className="display-num whitespace-nowrap px-2 py-2.5">{formatNumber(r.p.stockQty, locale)}</td>
                        <td className="display-num whitespace-nowrap px-2 py-2.5 text-steel">{formatNumber(r.p.reservedQty, locale)}</td>
                        <td className={cn('display-num whitespace-nowrap px-2 py-2.5 font-bold', r.free <= 0 ? 'text-danger' : 'text-white/85')}>{formatNumber(r.free, locale)}</td>
                        <td className="px-2 py-2.5">
                          <div className="flex items-center gap-2" title={`${r.p.nameFa} — ${st.label}`}>
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-white/[0.08]">
                              <div className={cn('h-full rounded-full', st.tone === 'ok' ? 'bg-success' : st.tone === 'warn' ? 'bg-warning' : 'bg-danger')} style={{ width: `${Math.max(3, r.cover)}%` }} />
                            </div>
                            <span className="display-num text-[10.5px] text-white/40">{formatNumber(r.cover, locale)}٪</span>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5 text-[11.5px]">
                          {r.need ? (
                            <span className="display-num text-white/70" title={r.orders.join('، ')}>
                              {formatNumber(r.need, locale)}
                              <span className="ms-1 font-mono text-[10px] text-white/30">{r.orders.length}o</span>
                            </span>
                          ) : (
                            <span className="text-white/25">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5">
                          {r.shortfall > 0 ? (
                            <Badge tone="danger">
                              <TrendingDown size={11} /> {formatNumber(r.shortfall, locale)}
                            </Badge>
                          ) : (
                            <span className="text-[11px] text-success/80">{bi('پوشش', 'ok')}</span>
                          )}
                        </td>
                        <td className="display-num whitespace-nowrap px-2 py-2.5 text-[11.5px] text-white/55">{r.value ? formatCurrency(r.value, locale) : '—'}</td>
                        <td className="whitespace-nowrap px-2 py-2.5 text-end">
                          <Button size="sm" variant="outline" disabled={!mayAdjust} title={lockReason} onClick={() => openAdjust(r.p)}>
                            {bi('تنظیم', 'Adjust')}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* mobile */}
            <ul className="mt-3.5 space-y-2.5 md:hidden">
              {rows.map((r) => {
                const st = stockState(r.p);
                return (
                  <li key={r.p.code} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link to={`/ops/products/${r.p.code}`} className="block truncate text-[12.5px] font-bold">
                          {r.p.nameFa}
                        </Link>
                        <p className="font-mono text-[10.5px] text-primary/70">{r.p.code}</p>
                      </div>
                      <Badge tone={st.tone === 'ok' ? 'primary' : st.tone === 'warn' ? 'warning' : 'danger'}>{st.label}</Badge>
                    </div>
                    <div className="mt-2 grid grid-cols-4 gap-1.5 text-center text-[11px]">
                      {[
                        { k: bi('انبار', 'hand'), v: r.p.stockQty },
                        { k: bi('رزرو', 'res.'), v: r.p.reservedQty },
                        { k: bi('آزاد', 'free'), v: r.free },
                        { k: bi('تقاضا', 'demand'), v: r.need }
                      ].map((c) => (
                        <div key={c.k} className="rounded-xl border border-white/[0.06] bg-ink-950/40 py-1.5">
                          <p className="text-[9.5px] text-white/35">{c.k}</p>
                          <p className="display-num font-bold">{formatNumber(c.v, locale)}</p>
                        </div>
                      ))}
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                      <div className={cn('h-full rounded-full', st.tone === 'ok' ? 'bg-success' : st.tone === 'warn' ? 'bg-warning' : 'bg-danger')} style={{ width: `${Math.max(3, r.cover)}%` }} />
                    </div>
                    <Button size="sm" variant="outline" className="mt-2.5 w-full" disabled={!mayAdjust} title={lockReason} onClick={() => openAdjust(r.p)}>
                      {bi('تنظیم موجودی', 'Adjust stock')}
                    </Button>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <EmptyState
            icon={<Search size={22} />}
            title={bi('کدی با این فیلترها پیدا نشد', 'No codes match these filters')}
            description={bi('جستجو یا فیلتر انبار را تغییر دهید؛ «فقط هشداردار» ممکن است همه را حذف کند.', 'Loosen the search or warehouse filter — "alerts only" can empty the list.')}
            action={
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setQ('');
                  setCat('all');
                  setWarehouse('all');
                  setOnlyAlerts(false);
                }}
              >
                {bi('بازنشانی', 'Reset')}
              </Button>
            }
          />
        )}
      </Card>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-3.5">
          {/* ── replenishment ── */}
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
                  <Sparkles size={16} className="text-primary" /> {bi('پیشنهاد تأمین', 'Replenishment proposal')}
                </h2>
                <p className="mt-1 text-[11.5px] text-white/40">
                  {bi('مقدار = (نقطهٔ سفارش − آزاد) یا کسری تقاضا، هرکدام بزرگ‌تر، گرد شده به مضرب MOQ.', 'Quantity = max(reorder point − free, open-demand shortfall) rounded up to a multiple of the MOQ.')}
                </p>
              </div>
              <Button size="sm" disabled={!mayAdjust || !proposals.length} title={proposals.length ? lockReason : bi('پیشنهادی وجود ندارد', 'nothing proposed')} onClick={() => applyProposals(proposals.map((x) => x.p.code))}>
                <Download size={14} /> {bi('اعمال همه', 'Apply all')}
              </Button>
            </div>
            {proposals.length ? (
              <ul className="mt-3 space-y-2">
                {proposals.map((x) => (
                  <li key={x.p.code} className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                    <div className="min-w-[9rem] flex-1">
                      <Link to={`/ops/products/${x.p.code}`} className="block truncate text-[12.5px] font-bold hover:text-primary">
                        {x.p.nameFa}
                      </Link>
                      <p className="font-mono text-[10.5px] text-primary/70">
                        {x.p.code} <span className="text-white/30">· {x.p.warehouse}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-white/45">
                      <span>
                        {bi('آزاد', 'free')} <span className="display-num font-bold text-white/80">{formatNumber(x.free, locale)}</span>
                      </span>
                      <span>
                        {bi('نقطه', 'point')} <span className="display-num font-bold text-white/80">{formatNumber(x.p.minStock, locale)}</span>
                      </span>
                      {x.shortfall > 0 ? (
                        <span className="text-danger">
                          {bi('کسری', 'short')} <span className="display-num font-bold">{formatNumber(x.shortfall, locale)}</span>
                        </span>
                      ) : null}
                    </div>
                    <Badge tone="primary">
                      +{formatNumber(x.suggested, locale)} {x.p.unit}
                    </Badge>
                    <Button size="sm" variant="outline" disabled={!mayAdjust} title={lockReason} onClick={() => applyProposals([x.p.code])}>
                      <Plus size={13} /> {bi('ثبت رسید', 'Record')}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={<Package size={22} />}
                title={bi('هیچ کدی زیر نقطهٔ سفارش نیست', 'No line is below its reorder point')}
                description={bi('هر زمان موجودی از نقطهٔ سفارش پایین بیفتد، پیشنهاد اینجا ساخته می‌شود.', 'Proposals appear the moment free stock drops under the reorder point.')}
              />
            )}
          </Card>

          {/* ── charts ── */}
          <div className="grid gap-3.5 xl:grid-cols-2">
            <Card className="p-4 sm:p-5">
              <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
                <CircleDollarSign size={16} className="text-steel" /> {bi('ارزش موجودی به تفکیک خانواده', 'Stock value by family')}
              </h2>
              <p className="mt-1 text-[11.5px] text-white/40">{bi('بهای تمام‌شده × تعداد در انبار (کدهای فعال).', 'Unit cost × units on hand (active lines).')}</p>
              {valueByCategory.length ? (
                <div className="mt-3 h-[210px] w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={valueByCategory} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.3)" vertical={false} />
                      <XAxis dataKey="name" tick={{ fill: 'rgb(var(--text-secondary) / 0.75)', fontSize: 10 }} axisLine={false} tickLine={false} interval={0} />
                      <YAxis tick={{ fill: 'rgb(var(--text-secondary) / 0.75)', fontSize: 10 }} axisLine={false} tickLine={false} width={44} tickFormatter={(v) => `${Math.round(Number(v) / 1_000_000)}M`} />
                      <Tooltip cursor={{ fill: 'rgb(var(--line) / 0.25)' }} contentStyle={TOOLTIP} formatter={(v) => [formatCurrency(Number(v), locale), bi('ارزش موجودی', 'Stock value')]} labelFormatter={(l) => valueByCategory.find((d) => d.name === l)?.full ?? String(l)} />
                      <Bar dataKey="value" radius={[8, 8, 0, 0]} maxBarSize={40}>
                        {valueByCategory.map((d, i) => (
                          <Cell key={i} fill={d.tone} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="mt-4 text-[11.5px] text-white/35">{bi('برای کدهای فعال، ارزش موجودی ثبت نشده است.', 'No costed stock on active lines yet.')}</p>
              )}
            </Card>

            <Card className="p-4 sm:p-5">
              <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
                <Truck size={16} className="text-primary" /> {bi('بیشترین رزرو', 'Most reserved')}
              </h2>
              <p className="mt-1 text-[11.5px] text-white/40">{bi('کالایی که فضای انبار را قفل کرده است.', 'Lines holding the most shelf space.')} </p>
              {topReserved.length ? (
                <div className="mt-3 h-[210px] w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={topReserved} layout="vertical" margin={{ top: 4, right: 12, left: 6, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.3)" horizontal={false} />
                      <XAxis type="number" tick={{ fill: 'rgb(var(--text-secondary) / 0.75)', fontSize: 10 }} axisLine={false} tickLine={false} />
                      <YAxis type="category" dataKey="name" tick={{ fill: 'rgb(var(--text-secondary) / 0.75)', fontSize: 10 }} axisLine={false} tickLine={false} width={56} />
                      <Tooltip cursor={{ fill: 'rgb(var(--line) / 0.25)' }} contentStyle={TOOLTIP} formatter={(v) => [formatNumber(Number(v), locale), bi('رزروشده', 'Reserved')]} labelFormatter={(l) => topReserved.find((d) => d.name === l)?.label ?? String(l)} />
                      <Bar dataKey="value" radius={[0, 8, 8, 0]} maxBarSize={22} fill="rgb(var(--primary))" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="mt-4 text-[11.5px] text-white/35">{bi('هیچ کالایی رزروشده ندارد.', 'Nothing is reserved right now.')}</p>
              )}
            </Card>
          </div>
        </div>

        {/* ── rail ── */}
        <div className="space-y-3.5">
          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('حرکت‌های اخیر موجودی', 'Recent stock moves')}</h2>
            <p className="mt-1 text-[11.5px] text-white/40">{bi('از گزارش تغییرات؛ هر ردیف یک فراخوانی adjustStock است.', 'From the audit trail; each row is one adjustStock call.')}</p>
            {movements.length ? (
              <ul className="mt-3 space-y-2.5">
                {movements.map((l) => {
                  const actor = userById(db, l.actorId);
                  return (
                    <li key={l.id} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <Link to={`/ops/products/${l.entityId}`} className="font-mono text-[11px] text-primary hover:underline">
                          {l.entityId}
                        </Link>
                        <span className="text-[10.5px] text-white/30">{relativeTime(l.at, locale)}</span>
                      </div>
                      <p className="mt-1 text-[12px] font-semibold text-white/80">{l.detail}</p>
                      <p className="mt-0.5 text-[10.5px] text-white/35">{actor ? `${actor.nameFa} — ${ROLE_LABEL_FA[actor.role]}` : bi('سامانه', 'system')}</p>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState
                icon={<Layers size={22} />}
                title={bi('هنوز حرکتی ثبت نشده', 'No movements yet')}
                description={bi('با اولین تنظیم موجودی، اینجا پر می‌شود.', 'The first adjustment writes a row here.')}
              />
            )}
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
              <Info size={15} className="text-steel" /> {bi('تنظیم موجودی چه می‌کند', 'What an adjustment does')}
            </h2>
            <ul className="mt-2.5 space-y-2 text-[11.5px] leading-6 text-white/50">
              {[
                bi('stockQty را می‌نویسد و از صفر کمتر نمی‌رود (clamp).', 'Writes stockQty and never drops below zero.'),
                bi('اگر تغییر منفی باشد و موجودی آزاد زیر نقطهٔ سفارش برود، به تیم «کارکنان» اعلان هشدار می‌رود.', 'A negative delta that pushes free stock under the reorder point notifies staff.'),
                bi('ردیف stock.adjust با علت و کد کالا در گزارش تغییرات ثبت می‌شود.', 'Records a stock.adjust audit row with the reason and code.'),
                bi('reservedQty را تغییر نمی‌دهد؛ رزرو از فرم کالا یا جریان سفارش نوشته می‌شود.', 'Does not touch reservedQty — reservations come from the order flow.')
              ].map((t) => (
                <li key={t} className="flex items-start gap-2">
                  <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary/70" /> {t}
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      {/* ── adjust modal ── */}
      <Modal
        open={Boolean(target)}
        onClose={() => setTarget(null)}
        title={bi(`تنظیم موجودی ${target?.code ?? ''}`, `Adjust stock ${target?.code ?? ''}`)}
        description={bi('مقدار و علت را بنویسید؛ علت در گزارش تغییرات و در اعلان نمایش داده می‌شود.', 'Set a signed amount and a reason — both land in the audit trail.')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setTarget(null)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Button disabled={!mayAdjust || !target} title={lockReason} onClick={applyAdjust}>
              <PackagePlus size={14} /> {bi('ثبت در انبار', 'Record in warehouse')}
            </Button>
          </>
        }
      >
        {target ? (
          <div className="space-y-3.5">
            <div className="surface-soft flex items-center gap-3 p-3">
              <div className="w-16 shrink-0 overflow-hidden rounded-xl border border-white/[0.06] bg-ink-950/40">
                <MaharArt code={target.code} kind={target.art} showLabels={false} />
              </div>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-bold">{target.nameFa}</p>
                <p className="font-mono text-[10.5px] text-primary/70">{target.code}</p>
                <p className="mt-0.5 text-[10.5px] text-white/40">{target.warehouse}</p>
              </div>
              <div className="text-end">
                <p className="text-[10.5px] text-white/40">{bi('آزاد الآن', 'free now')}</p>
                <p className="display-num text-[1.1rem] font-extrabold">{formatNumber(target.stockQty - target.reservedQty, locale)}</p>
              </div>
            </div>

            <div>
              <span className="label">{bi('اقدام سریع', 'Quick actions')}</span>
              <div className="flex flex-wrap gap-2">
                {presets(target).map((p) => (
                  <button
                    key={p.fa}
                    type="button"
                    onClick={() => {
                      setDelta(String(p.d));
                      setNote(p.n);
                    }}
                    className="chip transition hover:border-primary/45 hover:text-primary"
                  >
                    {p.d > 0 ? <Plus size={11} /> : <Minus size={11} />} {p.fa}
                    <span className="display-num text-[10px] text-white/40">{formatNumber(Math.abs(p.d), locale)}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={bi(`مقدار تغییر (${target.unit})`, `Delta (${target.unit})`)} hint={bi('منفی برای خروج، مثبت برای ورود', 'negative to write out, positive to receive')}>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDelta((d) => `-${String(d).replace('-', '')}`)}
                    className={cn('icon-btn size-9 shrink-0', deltaNum < 0 ? 'border-danger/50 text-danger' : 'text-white/45')}
                    aria-label={bi('کاهش', 'decrease')}
                  >
                    <Minus size={15} />
                  </button>
                  <Input inputMode="numeric" dir="ltr" value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="0" className="display-num text-center" />
                  <button
                    type="button"
                    onClick={() => setDelta((d) => String(d).replace('-', ''))}
                    className={cn('icon-btn size-9 shrink-0', deltaNum > 0 ? 'border-success/50 text-success' : 'text-white/45')}
                    aria-label={bi('افزایش', 'increase')}
                  >
                    <Plus size={15} />
                  </button>
                </div>
              </Field>
              <Field label={bi('نقطهٔ سفارش', 'Reorder point')} hint={bi('زیر این عدد، هشدار فعال می‌شود', 'below this, the alert fires')}>
                <div className="input flex items-center justify-between bg-ink-850/50">
                  <span className="display-num font-bold">{formatNumber(target.minStock, locale)} {target.unit}</span>
                  <span className={cn('text-[11px]', target.stockQty - target.reservedQty < target.minStock ? 'text-warning' : 'text-success')}>
                    {target.stockQty - target.reservedQty < target.minStock ? bi('هم‌اکنون هشداردار', 'currently alerting') : bi('سالم', 'healthy')}
                  </span>
                </div>
              </Field>
            </div>

            <Field label={bi('علت تنظیم', 'Reason')} hint={bi('در گزارش تغییرات و اعلان نوشته می‌شود', 'stored in the audit trail and any alert')}>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={bi('مثلاً: رسید بار تولیدی شماره ۱۴۰۴/۲۲۱', 'e.g. production receipt no. 1404/221')} className="min-h-20" />
            </Field>

            <div className="surface-soft grid grid-cols-3 gap-2 p-3 text-center text-[11px]">
              {[
                { k: bi('پیش', 'before'), v: formatNumber(target.stockQty, locale), c: 'text-white/60' },
                { k: bi('بعد', 'after'), v: formatNumber(after, locale), c: deltaOk ? (deltaNum > 0 ? 'text-success' : 'text-danger') : 'text-white/60' },
                { k: bi('آزاد پس از ثبت', 'free after'), v: formatNumber(afterFree, locale), c: afterFree <= 0 ? 'text-danger' : afterFree < target.minStock ? 'text-warning' : 'text-success' }
              ].map((c) => (
                <div key={c.k}>
                  <p className="text-white/40">{c.k}</p>
                  <p className={cn('display-num mt-0.5 text-[1.15rem] font-extrabold', c.c)}>{c.v}</p>
                </div>
              ))}
            </div>

            {willAlert ? (
              <p className="flex items-start gap-2 rounded-2xl border border-warning/30 bg-warning/[0.07] p-3 text-[11.5px] leading-6 text-warning">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                {bi('پس از این ثبت، موجودی آزاد زیر نقطهٔ سفارش می‌رود و اعلان هشدار برای تیم «کارکنان» ارسال می‌شود.', 'This write drops free stock under the reorder point, so a warning notification goes out to staff.')}
              </p>
            ) : null}
            {!mayAdjust ? (
              <p className="flex items-start gap-2 rounded-2xl border border-danger/25 bg-danger/[0.06] p-3 text-[11.5px] leading-6 text-danger">
                <ShieldAlert size={14} className="mt-0.5 shrink-0" /> {lockReason}
              </p>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
