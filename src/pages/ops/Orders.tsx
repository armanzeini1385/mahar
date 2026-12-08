import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Link } from '@/components/ops-link';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  ArrowRightLeft,
  Boxes,
  ChevronLeft,
  FilePlus2,
  Filter,
  Kanban,
  ListChecks,
  PackageCheck,
  RotateCcw,
  Search,
  Table2,
  Truck,
  Undo2,
  XCircle
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, Input, Modal, PageHeader, Select, Textarea } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { can, companyById, currentUser, orderProgressFor } from '@/lib/mahar';
import { DELIVERY_METHODS, ORDER_FLOW, ORDER_STATUS_LABEL } from '@/data/mahar/catalog';
import { formatCurrency, formatDate, formatMonthLabel, formatNumber, monthKey } from '@/lib/format';
import { relativeTime } from '@/lib/utils';
import { useBi, useLocale } from '@/lib/bi';
import type { Order, OrderStatus } from '@/types/mahar';

const TOOLTIP_STYLE = {
  background: 'rgb(var(--surface-deep))',
  border: '1px solid rgb(var(--border) / 0.6)',
  borderRadius: 14,
  fontSize: 12,
  color: 'rgb(var(--text-primary))'
};

const TONE: Record<string, 'primary' | 'steel' | 'warning' | 'danger' | 'neutral' | 'muted' | 'deep'> = {
  draft: 'muted',
  pending: 'warning',
  confirmed: 'steel',
  picking: 'steel',
  loading: 'deep',
  shipped: 'primary',
  delivered: 'primary',
  cancelled: 'danger'
};

const SOURCE_FA: Record<Order['source'], string> = { catalog: 'کاتالوگ', rfq: 'استعلام', sales: 'فروش مستقیم' };

const isLive = (o: Order) => o.status !== 'delivered' && o.status !== 'cancelled';

const progress = (o: Order) => {
  const { step, total } = orderProgressFor(o.status);
  return o.status === 'cancelled' ? 100 : Math.round((step / total) * 100);
};

export default function OpsOrders() {
  const bi = useBi();
  const locale = useLocale();
  const navigate = useNavigate();
  const db = useMahar();
  const toast = useUi((s) => s.toast);
  const { advanceOrder, setOrderStatus, cancelOrder, issueInvoice } = useMahar();

  const role = currentUser(db)?.role;
  const canAdvance = can(role, 'order.advance');
  const canCancel = can(role, 'order.cancel');
  const canInvoice = can(role, 'invoice.issue');
  const advanceReason = canAdvance ? undefined : bi('نقش شما مجوز جابه‌جایی مرحلهٔ سفارش را ندارد', 'Your role cannot advance orders');
  const cancelReason = canCancel ? undefined : bi('لغو سفارش فقط برای مدیر عملیات و مدیر ارشد مجاز است', 'Only operations and the director may cancel');
  const invoiceReason = canInvoice ? undefined : bi('صدور فاکتور در اختیار واحد مالی است', 'Invoicing belongs to finance');

  const [view, setView] = useState<'lanes' | 'table'>('lanes');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string>('all');
  const [source, setSource] = useState<string>('all');
  const [carrier, setCarrier] = useState<string>('all');
  const [sort, setSort] = useState<'newest' | 'oldest' | 'value' | 'delivery'>('newest');
  const [noInvoiceOnly, setNoInvoiceOnly] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [reason, setReason] = useState('');

  const all = db.orders;
  const norm = (s: string) => s.replace(/[أإآ]/g, 'ا').replace(/ي/g, 'ی').toLowerCase();

  const rows = useMemo(() => {
    const needle = norm(q.trim());
    const list = all.filter((o) => {
      if (status === 'live' ? !isLive(o) : status !== 'all' && o.status !== status) return false;
      if (source !== 'all' && o.source !== source) return false;
      if (carrier !== 'all' && !norm(o.carrier).includes(norm(carrier))) return false;
      if (noInvoiceOnly && o.invoiceId) return false;
      if (!needle) return true;
      const company = companyById(db, o.companyId)?.name ?? '';
      return norm(`${o.id} ${company} ${o.trackingCode} ${o.rfqId ?? ''}`).includes(needle);
    });
    return [...list].sort((a, b) => {
      if (sort === 'value') return b.total - a.total;
      if (sort === 'oldest') return a.createdAt.localeCompare(b.createdAt);
      if (sort === 'delivery') return a.deliveryDate.localeCompare(b.deliveryDate);
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [all, carrier, db, noInvoiceOnly, q, sort, source, status]);

  const lanes = useMemo(
    () =>
      ORDER_FLOW.map((s) => {
        const list = all.filter((o) => o.status === s);
        return {
          key: s as OrderStatus,
          count: list.length,
          value: list.reduce((sum, o) => sum + o.total, 0),
          late: list.filter((o) => o.deliveryDate < new Date().toISOString()).length,
          sample: list.slice(0, 4)
        };
      }),
    [all]
  );

  const stats = useMemo(() => {
    const bucket = (keys: string[]) => all.filter((o) => keys.includes(o.status));
    const live = bucket(['pending', 'confirmed', 'picking', 'loading', 'shipped']);
    return [
      { key: 'live', label: bi('در جریان', 'In progress'), list: live, tone: 'primary' as const, hint: bi('سفارش‌های تأیید نشده تا تحویل', 'pending through shipped') },
      { key: 'picking', label: bi('در حال چینش', 'Picking'), list: bucket(['picking']), tone: 'steel' as const, hint: bi('در صف انبار', 'in the warehouse queue') },
      { key: 'loading', label: bi('آمادهٔ بارگیری', 'Ready to load'), list: bucket(['loading']), tone: 'deep' as const, hint: bi('منتظر خودرو', 'waiting for a truck') },
      { key: 'shipped', label: bi('ارسال‌شده', 'Shipped'), list: bucket(['shipped']), tone: 'primary' as const, hint: bi('دارای کد رهگیری', 'has a tracking code') },
      { key: 'delivered', label: bi('تحویل‌شده', 'Delivered'), list: bucket(['delivered']), tone: 'primary' as const, hint: bi('خرد شده از موجودی', 'stock already decremented') },
      { key: 'cancelled', label: bi('لغوشده', 'Cancelled'), list: bucket(['cancelled']), tone: 'danger' as const, hint: bi('رزرو آزاد شده', 'reservations released') }
    ];
  }, [all, bi]);

  const missingInvoice = all.filter((o) => !o.invoiceId && o.status !== 'cancelled');
  const awaitingValue = all.filter(isLive).reduce((s, o) => s + o.total, 0);

  const picking = useMemo(() => {
    const map = new Map<string, { code: string; qty: number; orders: string[] }>();
    all
      .filter((o) => o.status === 'confirmed' || o.status === 'picking')
      .forEach((o) =>
        o.lines.forEach((l) => {
          const prev = map.get(l.code) ?? { code: l.code, qty: 0, orders: [] };
          map.set(l.code, { code: l.code, qty: prev.qty + l.qty, orders: [...prev.orders, o.id] });
        })
      );
    return [...map.values()]
      .map((x) => {
        const p = db.products.find((y) => y.code === x.code);
        return { ...x, nameFa: p?.nameFa ?? x.code, unit: p?.unit ?? '', free: p ? p.stockQty - p.reservedQty : 0 };
      })
      .sort((a, b) => b.qty - a.qty);
  }, [all, db]);

  const series = useMemo(() => {
    const now = new Date();
    const out: { label: string; revenue: number; count: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const list = db.orders.filter((o) => monthKey(o.createdAt) === key && o.status !== 'cancelled');
      out.push({
        label: formatMonthLabel(key, locale),
        revenue: Math.round(list.reduce((s, o) => s + o.total, 0) / 1e6),
        count: list.length
      });
    }
    return out;
  }, [db.orders, locale]);

  /* ── mutations ── */
  const doAdvance = (o: Order) => {
    if (!canAdvance) return;
    const next = advanceOrder(o.id);
    toast(next ? bi(`${o.id} به مرحلهٔ «${ORDER_STATUS_LABEL[next.status]}» رفت`, `${o.id} advanced to ${next.status}`) : bi('مرحلهٔ بعدی وجود ندارد', 'No further stage'), next ? 'info' : 'error');
  };

  const doStatus = (o: Order, next: string) => {
    if (next === o.status) return;
    if (next === 'cancelled') {
      setReason('');
      setCancelTarget(o);
      return;
    }
    if (!canAdvance) return;
    setOrderStatus(o.id, next as OrderStatus);
    toast(bi(`وضعیت ${o.id} به «${ORDER_STATUS_LABEL[next]}» تغییر کرد`, `${o.id} set to ${next}`), 'info');
  };

  const doCancel = () => {
    if (!cancelTarget || !reason.trim()) return;
    cancelOrder(cancelTarget.id, reason.trim());
    toast(bi(`${cancelTarget.id} با ثبت دلیل لغو شد`, `${cancelTarget.id} cancelled with a recorded reason`), 'info');
    setCancelTarget(null);
    setReason('');
  };

  const doInvoice = (o: Order) => {
    if (!canInvoice || o.invoiceId) return;
    const inv = issueInvoice(o.id);
    toast(inv ? bi(`فاکتور ${inv.id} صادر شد`, `Invoice ${inv.id} issued`) : bi('صدور فاکتور ممکن نشد', 'Invoice could not be issued'), inv ? 'success' : 'error');
  };

  const clearFilters = () => {
    setQ('');
    setStatus('all');
    setSource('all');
    setCarrier('all');
    setNoInvoiceOnly(false);
    setSort('newest');
  };

  const filtered = status !== 'all' || source !== 'all' || carrier !== 'all' || noInvoiceOnly || q.trim() !== '';

  return (
    <div>
      <PageHeader
        eyebrow={bi('میز اجرای سفارش‌ها', 'Fulfilment desk')}
        title={bi('سفارش‌ها و خطوط تحویل', 'Orders & delivery lines')}
        subtitle={bi(
          `${formatNumber(all.filter(isLive).length, locale)} سفارش باز به ارزش ${formatCurrency(awaitingValue, locale)} · ${formatNumber(missingInvoice.length, locale)} مورد بدون فاکتور`,
          `${all.filter(isLive).length} open orders worth ${formatCurrency(awaitingValue, locale)} · ${missingInvoice.length} without an invoice`
        )}
        actions={
          <>
            <div className="flex items-center gap-1 rounded-full border border-white/10 bg-white/5 p-1">
              <button onClick={() => setView('lanes')} className={`pill border-0 ${view === 'lanes' ? 'bg-primary/15 text-primary' : 'text-white/45'}`} aria-pressed={view === 'lanes'}>
                <Kanban size={13} /> {bi('مراحل', 'Lanes')}
              </button>
              <button onClick={() => setView('table')} className={`pill border-0 ${view === 'table' ? 'bg-primary/15 text-primary' : 'text-white/45'}`} aria-pressed={view === 'table'}>
                <Table2 size={13} /> {bi('جدول', 'Table')}
              </button>
            </div>
            <Link to="/ops/finance">
              <Button variant="outline" size="sm">
                <FilePlus2 size={15} /> {bi('میز فاکتورها', 'Invoice desk')}
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-6">
        {stats.map((s) => (
          <Card key={s.key} className="p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-medium text-white/45">{s.label}</p>
              <Badge tone={s.tone}>{formatNumber(s.list.length, locale)}</Badge>
            </div>
            <p className="display-num mt-2.5 text-[1.15rem] font-extrabold">{formatCurrency(s.list.reduce((a, o) => a + o.total, 0), locale)}</p>
            <p className="mt-1 text-[10.5px] leading-5 text-white/35">{s.hint}</p>
            <button
              onClick={() => {
                setStatus(s.key);
                setView('table');
              }}
              className="mt-2 text-[11px] font-semibold text-primary/80 hover:underline"
            >
              {bi('نمایش در جدول', 'show in table')}
            </button>
          </Card>
        ))}
      </div>

      {/* ── filters ── */}
      <Card className="mt-3.5 p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-white/45">
            <Filter size={14} /> {bi('پالایش', 'Filters')}
          </span>
          <div className="relative min-w-56 flex-1">
            <Search size={15} className="absolute inset-y-0 start-3 my-auto text-white/30" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={bi('شمارهٔ سفارش، شرکت، کد رهگیری، استعلام مبدأ…', 'order id, company, tracking code, source RFQ…')} className="ps-9" />
          </div>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="!w-auto" aria-label={bi('وضعیت', 'Status')}>
            <option value="all">{bi('همهٔ وضعیت‌ها', 'All statuses')}</option>
            <option value="live">{bi('در جریان (باز)', 'Open (in progress)')}</option>
            {[...ORDER_FLOW, 'cancelled'].map((s) => (
              <option key={s} value={s}>
                {ORDER_STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
          <Select value={source} onChange={(e) => setSource(e.target.value)} className="!w-auto" aria-label={bi('منبع', 'Source')}>
            <option value="all">{bi('همهٔ منابع', 'All sources')}</option>
            {(['catalog', 'rfq', 'sales'] as const).map((s) => (
              <option key={s} value={s}>
                {SOURCE_FA[s]}
              </option>
            ))}
          </Select>
          <Select value={carrier} onChange={(e) => setCarrier(e.target.value)} className="!w-auto" aria-label={bi('روش حمل', 'Carrier')}>
            <option value="all">{bi('هر روش حمل', 'Any carrier')}</option>
            {DELIVERY_METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="!w-auto" aria-label={bi('ترتیب', 'Sort')}>
            <option value="newest">{bi('تازه‌ترین', 'Newest')}</option>
            <option value="oldest">{bi('قدیمی‌ترین', 'Oldest')}</option>
            <option value="value">{bi('بزرگ‌ترین مبلغ', 'Highest value')}</option>
            <option value="delivery">{bi('نزدیک‌ترین تحویل', 'Soonest delivery')}</option>
          </Select>
          <button onClick={() => setNoInvoiceOnly((v) => !v)} aria-pressed={noInvoiceOnly} className={`pill border ${noInvoiceOnly ? 'border-warning/40 bg-warning/10 text-warning' : 'border-white/10 bg-white/5 text-white/50'}`}>
            <FilePlus2 size={13} /> {bi('فقط بدون فاکتور', 'No invoice only')}
          </button>
          {filtered ? (
            <Button size="sm" variant="ghost" onClick={clearFilters}>
              <RotateCcw size={13} /> {bi('پاک کردن', 'Reset')}
            </Button>
          ) : null}
          <span className="ms-auto text-[11.5px] text-white/40">
            {formatNumber(rows.length, locale)} / {formatNumber(all.length, locale)} {bi('سفارش', 'orders')}
          </span>
        </div>
      </Card>

      {/* ── lanes ── */}
      {view === 'lanes' ? (
        <div className="rail mt-3.5">
          <div className="flex gap-3.5 px-0.5 pb-1">
            {lanes.map((l) => {
              const active = status === l.key;
              return (
                <button
                  key={l.key}
                  onClick={() => setStatus(active ? 'all' : l.key)}
                  className={`w-64 shrink-0 rounded-3xl border p-3 text-start transition ${active ? 'border-primary/40 bg-primary/[0.07]' : 'border-white/[0.08] bg-white/[0.02] hover:border-white/20'}`}
                  aria-pressed={active}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-extrabold">{ORDER_STATUS_LABEL[l.key]}</span>
                    <Badge tone={TONE[l.key] ?? 'neutral'}>{formatNumber(l.count, locale)}</Badge>
                  </div>
                  <p className="display-num mt-1 text-[11.5px] text-white/45">{formatCurrency(l.value, locale)}</p>
                  {l.late ? <p className="mt-0.5 text-[10.5px] text-danger">{bi(`${formatNumber(l.late, locale)} مورد از موعد گذشته`, `${l.late} past the promised date`)}</p> : null}
                  <div className="mt-2.5 space-y-2">
                    {l.sample.length ? (
                      l.sample.map((o) => (
                        <span key={o.id} className="block rounded-2xl border border-white/[0.07] bg-white/[0.03] p-2.5">
                          <span className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-bold text-primary">{o.id}</span>
                            <span className="display-num text-[10.5px] text-white/40">{formatNumber(Math.round(o.total / 1e6), locale)}M</span>
                          </span>
                          <span className="mt-1 block truncate text-[11.5px] font-semibold">{companyById(db, o.companyId)?.name ?? o.companyId}</span>
                          <span className="mt-1 flex items-center justify-between gap-2 text-[10px] text-white/35">
                            <span>{formatDate(o.deliveryDate, locale)}</span>
                            <span>{relativeTime(o.createdAt, locale)}</span>
                          </span>
                        </span>
                      ))
                    ) : (
                      <span className="block rounded-2xl border border-dashed border-white/10 p-3 text-center text-[11px] text-white/30">{bi('خالی', 'empty')}</span>
                    )}
                    {l.count > l.sample.length ? (
                      <span className="block text-center text-[10.5px] text-white/35">{bi(`${formatNumber(l.count - l.sample.length, locale)} مورد دیگر`, `${l.count - l.sample.length} more`)}</span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* ── table ── */}
      {view === 'table' ? (
        rows.length ? (
          <Card className="mt-3.5 p-0">
            <div className="rail">
              <table className="w-full min-w-[1180px] text-[12px]">
                <thead>
                  <tr className="border-b border-white/[0.07] text-[10.5px] uppercase tracking-wider text-white/35">
                    <th className="py-2.5 ps-4 pe-3 text-start font-medium">{bi('شناسه', 'ID')}</th>
                    <th className="py-2.5 pe-3 text-start font-medium">{bi('شرکت', 'Company')}</th>
                    <th className="py-2.5 pe-3 text-start font-medium">{bi('تاریخ', 'Date')}</th>
                    <th className="py-2.5 pe-3 text-start font-medium">{bi('اقلام', 'Lines')}</th>
                    <th className="py-2.5 pe-3 text-start font-medium">{bi('مبدأ', 'Origin')}</th>
                    <th className="py-2.5 pe-3 text-start font-medium">{bi('مبلغ کل', 'Total')}</th>
                    <th className="py-2.5 pe-3 text-start font-medium">{bi('وضعیت', 'Status')}</th>
                    <th className="py-2.5 pe-3 text-start font-medium">{bi('تحویل مورد انتظار', 'Expected')}</th>
                    <th className="py-2.5 pe-3 text-start font-medium">{bi('کد رهگیری', 'Tracking')}</th>
                    <th className="py-2.5 pe-3 text-start font-medium">{bi('فاکتور', 'Invoice')}</th>
                    <th className="py-2.5 pe-4 text-start font-medium">{bi('اقدامات', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((o) => {
                    const company = companyById(db, o.companyId);
                    const late = isLive(o) && o.deliveryDate < new Date().toISOString();
                    return (
                      <tr
                        key={o.id}
                        onClick={() => navigate(`/ops/orders/${o.id}`)}
                        className="cursor-pointer border-b border-white/[0.05] transition last:border-0 hover:bg-white/[0.03]"
                      >
                        <td className="py-3 ps-4 pe-3">
                          <Link to={`/ops/orders/${o.id}`} onClick={(e) => e.stopPropagation()} className="font-mono text-[11.5px] font-bold text-primary hover:underline">
                            {o.id}
                          </Link>
                          <span className="mt-0.5 block text-[10px] text-white/30">{SOURCE_FA[o.source]}</span>
                        </td>
                        <td className="py-3 pe-3">
                          <span className="block max-w-44 truncate font-semibold">{company?.name ?? o.companyId}</span>
                          {company ? <span className="text-[10px] text-white/30">{company.city}</span> : null}
                        </td>
                        <td className="py-3 pe-3 whitespace-nowrap">
                          <span className="block text-white/70">{formatDate(o.createdAt, locale)}</span>
                          <span className="text-[10px] text-white/30">{relativeTime(o.createdAt, locale)}</span>
                        </td>
                        <td className="py-3 pe-3 whitespace-nowrap">
                          <span className="display-num font-bold">{formatNumber(o.lines.length, locale)}</span>
                          <span className="block text-[10px] text-white/30">{formatNumber(o.lines.reduce((s, l) => s + l.qty, 0), locale)} {bi('واحد', 'units')}</span>
                        </td>
                        <td className="py-3 pe-3">
                          {o.rfqId ? (
                            <Link to={`/ops/rfq/${o.rfqId}`} onClick={(e) => e.stopPropagation()} className="font-mono text-[11px] text-steel hover:underline">
                              {o.rfqId}
                            </Link>
                          ) : (
                            <span className="text-[11px] text-white/25">{bi('سبد آنلاین', 'cart')}</span>
                          )}
                        </td>
                        <td className="display-num py-3 pe-3 whitespace-nowrap font-bold">{formatCurrency(o.total, locale)}</td>
                        <td className="py-3 pe-3">
                          <Badge tone={TONE[o.status] ?? 'neutral'}>{ORDER_STATUS_LABEL[o.status]}</Badge>
                          <span className="mt-1.5 block h-1.5 w-24 overflow-hidden rounded-full bg-white/[0.08]">
                            <span
                              className={`block h-full rounded-full ${o.status === 'cancelled' ? 'bg-danger' : 'bg-primary'}`}
                              style={{ width: `${Math.max(6, progress(o))}%` }}
                            />
                          </span>
                        </td>
                        <td className={`py-3 pe-3 whitespace-nowrap ${late ? 'text-danger' : 'text-white/60'}`}>
                          {formatDate(o.deliveryDate, locale)}
                          {late ? <span className="mt-0.5 block text-[10px]">{bi('گذشته از موعد', 'overdue')}</span> : null}
                        </td>
                        <td className="py-3 pe-3 text-[11px]" dir="ltr">
                          {o.trackingCode || <span className="text-white/25">—</span>}
                          {o.carrier ? <span className="mt-0.5 block text-[10px] text-white/30" dir="rtl">{o.carrier}</span> : null}
                        </td>
                        <td className="py-3 pe-3">
                          {o.invoiceId ? (
                            <Link to="/ops/finance" onClick={(e) => e.stopPropagation()} className="font-mono text-[11px] text-primary hover:underline">
                              {o.invoiceId}
                            </Link>
                          ) : (
                            <Badge tone="warning">{bi('بدون فاکتور', 'missing')}</Badge>
                          )}
                        </td>
                        <td className="py-3 pe-4" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="steel"
                              onClick={() => doAdvance(o)}
                              disabled={!canAdvance || !isLive(o)}
                              title={!canAdvance ? advanceReason : !isLive(o) ? bi('این سفارش بسته شده است', 'this order is already closed') : undefined}
                            >
                              <ArrowRightLeft size={13} /> {bi('بعدی', 'Next')}
                            </Button>
                            <Select
                              value={o.status}
                              onChange={(e) => doStatus(o, e.target.value)}
                              disabled={!canAdvance}
                              title={!canAdvance ? advanceReason : undefined}
                              className="!w-36 !py-1.5 text-[11px]"
                              aria-label={bi('تغییر مستقیم وضعیت', 'Direct status')}
                            >
                              {[...ORDER_FLOW, ...(canCancel || o.status === 'cancelled' ? ['cancelled'] : [])].map((s) => (
                                <option key={s} value={s}>
                                  {ORDER_STATUS_LABEL[s]}
                                </option>
                              ))}
                            </Select>
                            <button
                              onClick={() => doInvoice(o)}
                              disabled={!canInvoice || !!o.invoiceId}
                              title={o.invoiceId ? bi('فاکتور صادر شده', 'invoice already issued') : invoiceReason}
                              className="icon-btn size-8 text-white/45 hover:text-primary"
                              aria-label={bi('صدور فاکتور', 'Issue invoice')}
                            >
                              <FilePlus2 size={14} />
                            </button>
                            <button
                              onClick={() => {
                                setReason('');
                                setCancelTarget(o);
                              }}
                              disabled={!canCancel || !isLive(o)}
                              title={!canCancel ? cancelReason : !isLive(o) ? bi('این سفارش بسته شده است', 'order already closed') : undefined}
                              className="icon-btn size-8 text-white/45 hover:text-danger"
                              aria-label={bi('لغو سفارش', 'Cancel order')}
                            >
                              <XCircle size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        ) : (
          <EmptyState
            icon={<Truck size={22} />}
            title={bi('سفارشی با این پالایش نیست', 'No orders match these filters')}
            description={bi('فیلترها را بردارید یا بازه را گسترش دهید.', 'Drop a filter or widen the range.')}
            action={<Button size="sm" onClick={clearFilters}>{bi('نمایش همه', 'Show all')}</Button>}
          />
        )
      ) : (
        rows.length ? (
          <ul className="mt-3.5 space-y-2.5">
            {rows.map((o) => (
              <li key={o.id}>
                <Link to={`/ops/orders/${o.id}`}>
                  <Card hover className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="flex items-center gap-2">
                          <span className="font-mono text-[11.5px] font-bold text-primary">{o.id}</span>
                          <Badge tone={TONE[o.status] ?? 'neutral'}>{ORDER_STATUS_LABEL[o.status]}</Badge>
                        </p>
                        <p className="mt-1 truncate text-[13px] font-bold">{companyById(db, o.companyId)?.name ?? o.companyId}</p>
                        <p className="mt-0.5 text-[11px] text-white/40">
                          {formatDate(o.createdAt, locale)} · {formatNumber(o.lines.length, locale)} {bi('قلم', 'lines')} · {bi('تحویل', 'delivery')} {formatDate(o.deliveryDate, locale)}
                        </p>
                      </div>
                      <p className="display-num text-[13px] font-extrabold">{formatCurrency(o.total, locale)}</p>
                    </div>
                    <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(6, progress(o))}%` }} />
                    </span>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<Truck size={22} />} title={bi('سفارشی با این پالایش نیست', 'No orders match these filters')} description={bi('فیلترها را بردارید.', 'Drop a filter.')} action={<Button size="sm" onClick={clearFilters}>{bi('نمایش همه', 'Show all')}</Button>} />
        )
      )}

      {/* ── warehouse picking + revenue ── */}
      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <Card className="p-4 sm:p-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
                <PackageCheck size={16} className="text-primary" /> {bi('برگهٔ چینش انبار', 'Picking sheet')}
              </h2>
              <p className="mt-1 text-[11.5px] text-white/40">
                {bi('تجمیع اقلام سفارش‌های تأییدشده و در حال چینش', 'Aggregated lines across confirmed and picking orders')}
              </p>
            </div>
            <Link to="/ops/stock" className="text-[11.5px] font-semibold text-primary hover:underline">
              {bi('میز موجودی', 'Stock desk')} <ChevronLeft size={12} className="inline" />
            </Link>
          </div>
          {picking.length ? (
            <div className="rail mt-3">
              <table className="w-full min-w-[560px] text-[12px]">
                <thead>
                  <tr className="text-[10.5px] uppercase tracking-wider text-white/35">
                    <th className="py-1 pe-3 text-start font-medium">{bi('کالای موردنیاز', 'Item')}</th>
                    <th className="py-1 pe-3 text-start font-medium">{bi('جمع چینش', 'To pick')}</th>
                    <th className="py-1 pe-3 text-start font-medium">{bi('موجودی آزاد', 'Free')}</th>
                    <th className="py-1 text-start font-medium">{bi('سفارش‌ها', 'Orders')}</th>
                  </tr>
                </thead>
                <tbody>
                  {picking.map((x) => (
                    <tr key={x.code} className="border-t border-white/[0.06]">
                      <td className="py-2.5 pe-3">
                        <span className="font-mono text-[11px] font-bold text-primary">{x.code}</span>
                        <span className="ms-2 text-white/70">{x.nameFa}</span>
                      </td>
                      <td className="display-num py-2.5 pe-3 font-bold">
                        {formatNumber(x.qty, locale)} <span className="text-[10px] font-normal text-white/35">{x.unit}</span>
                      </td>
                      <td className={`display-num py-2.5 pe-3 font-bold ${x.free < x.qty ? 'text-danger' : 'text-success'}`}>{formatNumber(x.free, locale)}</td>
                      <td className="py-2.5 text-[10.5px] text-white/40" dir="ltr">{x.orders.join(' · ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon={<Boxes size={20} />} title={bi('صف چینش خالی است', 'Nothing queued for picking')} description={bi('هیچ سفارشی در وضعیت تأیید یا چینش نیست.', 'No confirmed or picking orders right now.')} />
          )}
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold">{bi('گردش مالی شش ماه', 'Six-month revenue')}</h2>
          <p className="mt-1 text-[11.5px] text-white/40">{bi('بر پایهٔ سفارش‌های واقعی؛ لغوشده‌ها شمرده نمی‌شوند', 'Live orders only, cancellations excluded')}</p>
          <div className="mt-3 h-[220px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={series} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="opsOrderRev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="rgb(var(--primary))" stopOpacity={0.55} />
                    <stop offset="100%" stopColor="rgb(var(--primary))" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.45)' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="rev" tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.45)' }} axisLine={false} tickLine={false} width={52} />
                <YAxis yAxisId="cnt" orientation="right" tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.45)' }} axisLine={false} tickLine={false} width={30} allowDecimals={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgba(255,255,255,0.05)' }} />
                <Bar yAxisId="cnt" dataKey="count" name={bi('سفارش', 'Orders')} fill="rgb(var(--steel))" radius={[6, 6, 0, 0]} barSize={18} />
                <Area yAxisId="rev" type="monotone" dataKey="revenue" name={bi('گردش (میلیون)', 'Revenue (M)')} stroke="rgb(var(--primary))" strokeWidth={2} fill="url(#opsOrderRev)" />
                <Line yAxisId="cnt" type="monotone" dataKey="count" stroke="rgb(var(--warning))" strokeWidth={1.5} dot={false} legendType="none" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-[10.5px] text-white/35">
            <ListChecks size={12} /> {bi('محور چپ: میلیون تومان — محور راست: تعداد سفارش', 'left axis: million toman — right axis: order count')}
          </p>
        </Card>
      </div>

      {/* ── cancel modal ── */}
      <Modal
        open={!!cancelTarget}
        onClose={() => setCancelTarget(null)}
        title={bi(`لغو سفارش ${cancelTarget?.id ?? ''}`, `Cancel ${cancelTarget?.id ?? ''}`)}
        description={bi('رزرو موجودی آزاد می‌شود و دلیل لغو در پرونده ثبت می‌گردد.', 'Reservations are released and the reason is filed against the order.')}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setCancelTarget(null)}>
              {bi('بازگشت', 'Back')}
            </Button>
            <Button variant="danger" size="sm" onClick={doCancel} disabled={!canCancel || !reason.trim()}>
              <Undo2 size={14} /> {bi('ثبت لغو', 'Confirm cancellation')}
            </Button>
          </>
        }
      >
        <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3 text-[11.5px] text-white/50">
          {cancelTarget ? (
            <>
              {companyById(db, cancelTarget.companyId)?.name ?? cancelTarget.companyId} · <span className="display-num">{formatCurrency(cancelTarget.total, locale)}</span>
              {cancelTarget.invoiceId ? <span className="mt-1 block text-warning">{bi('این سفارش فاکتور دارد؛ فاکتور را هم در میز مالی تعیین تکلیف کنید.', 'an invoice exists — settle it on the finance desk too.')}</span> : null}
            </>
          ) : null}
        </div>
        <p className="label mt-3">{bi('دلیل لغو', 'Cancellation reason')}</p>
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder={bi('مثلاً: انصراف کارفرما به دلیل تغییر تاریخ بتن‌ریزی', 'e.g. client withdrew after the pour date changed')} />
        {!canCancel ? <p className="mt-2 text-[11.5px] text-danger">{cancelReason}</p> : null}
      </Modal>
    </div>
  );
}
