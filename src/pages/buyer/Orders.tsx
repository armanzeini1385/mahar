/**
 * Buyer panel — order tracker.
 * Only the signed-in buyer's own company records are listed; status changes are
 * written through the Mahar store actions (never local state).
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  ArrowLeft,
  Boxes,
  Check,
  ClipboardList,
  Download,
  FileText,
  PackageCheck,
  Repeat,
  Search,
  Truck,
  Wallet
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, Input, PageHeader, Select, StatCard, Tabs } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { companyOfUser, currentUser, orderProgressFor, ordersOfCompany } from '@/lib/mahar';
import { ORDER_STATUS_LABEL } from '@/data/mahar/catalog';
import type { Order, OrderStatus } from '@/types/mahar';
import { formatCurrency, formatDate, formatMonthLabel, formatNumber } from '@/lib/format';
import { downloadFile, toCsv } from '@/lib/utils';
import { useBi, useLocale } from '@/lib/bi';
import { cn } from '@/lib/utils';

const IN_PROGRESS: OrderStatus[] = ['pending', 'confirmed', 'picking', 'loading'];

/** Persian/Arabic orthography fold so a search query matches the seed copy. */
const norm = (s: string) => s.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ').trim().toLowerCase();

const progressPct = (o: Order): number => {
  const { step, total } = orderProgressFor(o.status);
  return o.status === 'cancelled' ? 0 : Math.round((step / total) * 100);
};

export default function BuyerOrders() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const addToCart = useMahar((s) => s.addToCart);
  const setOrderStatus = useMahar((s) => s.setOrderStatus);
  const toast = useUi((s) => s.toast);

  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('recent');
  const [period, setPeriod] = useState('all');

  const companyId = companyOfUser(db, db.currentUserId)?.id;
  const role = currentUser(db)?.role ?? 'buyer';
  const mayAdvance = role !== 'buyer';
  const orders = useMemo(() => (companyId ? ordersOfCompany(db, companyId) : []), [db, companyId]);

  const inProgress = orders.filter((o) => IN_PROGRESS.includes(o.status));
  const inTransit = orders.filter((o) => o.status === 'shipped');
  const delivered = orders.filter((o) => o.status === 'delivered');
  const cancelled = orders.filter((o) => o.status === 'cancelled');
  const spend = orders.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.total, 0);
  const avgValue = delivered.length
    ? Math.round(delivered.reduce((s, o) => s + o.total, 0) / delivered.length)
    : Math.round(spend / Math.max(1, orders.length - cancelled.length));
  const leadDays = delivered.length
    ? Math.round(
        delivered.reduce((s, o) => s + Math.max(0, (new Date(o.deliveryDate).getTime() - new Date(o.createdAt).getTime()) / 864e5), 0) /
          delivered.length
      )
    : null;

  const monthly = useMemo(() => {
    const map = new Map<string, number>();
    orders
      .filter((o) => o.status !== 'cancelled')
      .forEach((o) => {
        const key = o.createdAt.slice(0, 7);
        map.set(key, (map.get(key) ?? 0) + o.total);
      });
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-6)
      .map(([key, value]) => ({ month: formatMonthLabel(key, locale), amount: Math.round(value / 1_000_000) }));
  }, [orders, locale]);

  const inTab = (o: Order): boolean =>
    tab === 'all'
      ? true
      : tab === 'active'
        ? IN_PROGRESS.includes(o.status)
        : tab === 'transit'
          ? o.status === 'shipped'
          : tab === 'delivered'
            ? o.status === 'delivered'
            : o.status === 'cancelled';

  const matchesQuery = (o: Order): boolean => {
    const nq = norm(q);
    if (!nq) return true;
    return (
      norm(o.id).includes(nq) ||
      norm(o.trackingCode).includes(nq) ||
      norm(o.carrier).includes(nq) ||
      o.lines.some((l) => norm(l.nameFa).includes(nq) || norm(l.code).includes(nq))
    );
  };

  const inPeriod = (o: Order): boolean => {
    const days = period === '30' ? 30 : period === '90' ? 90 : period === '180' ? 180 : 0;
    if (!days) return true;
    return Date.now() - new Date(o.createdAt).getTime() <= days * 864e5;
  };

  const shown = useMemo(() => {
    const list = orders.filter((o) => inTab(o) && matchesQuery(o) && inPeriod(o));
    switch (sort) {
      case 'oldest':
        return [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      case 'value-desc':
        return [...list].sort((a, b) => b.total - a.total);
      case 'value-asc':
        return [...list].sort((a, b) => a.total - b.total);
      case 'delivery':
        return [...list].sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate));
      default:
        return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    /* eslint-disable react-hooks/exhaustive-deps */
  }, [orders, tab, q, sort, period]);

  const repeatOrder = (o: Order) => {
    o.lines.forEach((l) => addToCart(l.code, l.qty));
    toast(bi(`${o.id} — ${formatNumber(o.lines.length, locale)} قلم به سبد اضافه شد`, `${o.id} re-added to cart`), 'success');
  };

  const confirmReceipt = (o: Order) => {
    setOrderStatus(o.id, 'delivered', bi('رسید کارگاه توسط خریدار تأیید شد', 'Site receipt confirmed by the buyer'));
    toast(bi(`دریافت ${o.id} ثبت شد`, `Receipt for ${o.id} recorded`), 'success');
  };

  const exportCsv = () => {
    const rows: (string | number)[][] = [
      ['شناسه سفارش', 'تاریخ ثبت', 'وضعیت', 'تعداد اقلام', 'کد رهگیری', 'تحویل', 'جمع کل', 'فاکتور'],
      ...shown.map((o) => [
        o.id,
        o.createdAt.slice(0, 10),
        ORDER_STATUS_LABEL[o.status] ?? o.status,
        o.lines.length,
        o.trackingCode || '—',
        o.deliveryDate.slice(0, 10),
        o.total,
        o.invoiceId ?? '—'
      ])
    ];
    downloadFile(`mahar-orders.csv`, toCsv(rows), 'text/csv');
    toast(bi('فایل سفارش‌ها دانلود شد', 'Order list exported'), 'success');
  };

  const statusTone = (s: OrderStatus): 'primary' | 'steel' | 'warning' | 'danger' | 'muted' =>
    s === 'delivered' ? 'primary' : s === 'cancelled' ? 'danger' : s === 'shipped' ? 'steel' : s === 'pending' ? 'warning' : 'muted';

  const invoiceOf = (o: Order) => db.invoices.find((i) => i.orderId === o.id);

  return (
    <div>
      <PageHeader
        eyebrow={bi('پنل خریدار', 'Buyer panel')}
        title={bi('سفارش‌های شرکت', 'Company orders')}
        subtitle={bi(
          'پیگیری مرحله‌به‌مرحلهٔ سفارش‌ها، رسید کارگاه و محموله‌ها — فقط برای پروندهٔ شرکت شما نمایش داده می‌شود.',
          'Stage-by-stage tracking of your company’s orders, receipts and shipments.'
        )}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={!shown.length}>
              <Download size={15} /> {bi('خروجی', 'Export')}
            </Button>
            <Link to="/app/rfq">
              <Button variant="outline" size="sm">
                <ClipboardList size={15} /> {bi('استعلام‌های من', 'My RFQs')}
              </Button>
            </Link>
            <Link to="/catalog">
              <Button size="sm">
                <Boxes size={15} /> {bi('ثبت سفارش جدید', 'New order')}
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={bi('در جریان', 'In progress')}
          value={formatNumber(inProgress.length, locale)}
          hint={bi('تأیید، چینش یا بارگیری', 'Confirmed, picking or loading')}
          icon={<PackageCheck size={17} />}
          tone="primary"
        />
        <StatCard
          label={bi('در مسیر ارسال', 'In transit')}
          value={formatNumber(inTransit.length, locale)}
          hint={bi('محموله‌های دارای کد رهگیری', 'Shipments with a tracking code')}
          icon={<Truck size={17} />}
          tone="steel"
        />
        <StatCard
          label={bi('تحویل‌شده', 'Delivered')}
          value={formatNumber(delivered.length, locale)}
          hint={
            leadDays === null
              ? bi('رسید کارگاه ثبت‌شده', 'Signed site receipts')
              : bi(`میانگین ${formatNumber(leadDays, locale)} روز تا تحویل`, `avg ${leadDays} days to delivery`)
          }
          icon={<Check size={17} />}
          tone="deep"
        />
        <StatCard
          label={bi('ارزش کل سفارش‌ها', 'Total order value')}
          value={formatCurrency(spend, locale)}
          hint={bi(`${formatNumber(orders.length, locale)} سفارش ثبت‌شده`, `${orders.length} orders placed`)}
          icon={<Wallet size={17} />}
          tone={cancelled.length ? 'warning' : 'primary'}
        />
      </div>

      <Card className="mt-3.5 p-4 sm:p-5">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'all', label: bi('همه', 'All'), count: orders.length },
            { key: 'active', label: bi('در جریان', 'In progress'), count: inProgress.length },
            { key: 'transit', label: bi('در مسیر', 'In transit'), count: inTransit.length },
            { key: 'delivered', label: bi('تحویل‌شده', 'Delivered'), count: delivered.length },
            { key: 'cancelled', label: bi('لغوشده', 'Cancelled'), count: cancelled.length }
          ]}
        />

        <div className="mt-3.5 grid gap-2.5 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/30" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={bi('شناسه سفارش، کد رهگیری یا نام کالا…', 'Order id, tracking code or product…')}
              className="ps-9"
              aria-label={bi('جستجو در سفارش‌ها', 'Search orders')}
            />
          </div>
          <Select value={period} onChange={(e) => setPeriod(e.target.value)} aria-label={bi('بازهٔ زمانی', 'Date range')}>
            <option value="all">{bi(' همهٔ بازهٔ زمانی', 'All time')}</option>
            <option value="30">{bi('۳۰ روز اخیر', 'Last 30 days')}</option>
            <option value="90">{bi('۹۰ روز اخیر', 'Last 90 days')}</option>
            <option value="180">{bi('۶ ماه اخیر', 'Last 6 months')}</option>
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value)} aria-label={bi('ترتیب', 'Sort')}>
            <option value="recent">{bi('تازه‌ترین', 'Newest')}</option>
            <option value="oldest">{bi('قدیمی‌ترین', 'Oldest')}</option>
            <option value="value-desc">{bi('بیشترین مبلغ', 'Highest value')}</option>
            <option value="value-asc">{bi('کمترین مبلغ', 'Lowest value')}</option>
            <option value="delivery">{bi('نزدیک‌ترین تحویل', 'Soonest delivery')}</option>
          </Select>
        </div>

        <p className="mt-2.5 text-[11px] text-white/35">
          {bi(
            `${formatNumber(shown.length, locale)} سفارش نمایش داده می‌شود از ${formatNumber(orders.length, locale)} سفارش شرکت.`,
            `Showing ${shown.length} of ${orders.length} company orders.`
          )}
        </p>

        {!orders.length ? (
          <div className="mt-2">
            <EmptyState
              icon={<Boxes size={22} />}
              title={bi('هنوز سفارشی ثبت نشده است', 'No orders yet')}
              description={bi('از کاتالوگ خرید کنید یا استعلام قیمت بفرستید تا پیش‌فاکتور برایتان صادر شود.', 'Order from the catalog or send an RFQ to get a proforma.')}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Link to="/catalog">
                    <Button size="sm">{bi('رفتن به کاتالوگ', 'Browse catalog')}</Button>
                  </Link>
                  <Link to="/rfq">
                    <Button size="sm" variant="outline">
                      {bi('استعلام قیمت', 'Request a quote')}
                    </Button>
                  </Link>
                </div>
              }
            />
          </div>
        ) : !shown.length ? (
          <div className="mt-2">
            <EmptyState
              icon={<Search size={22} />}
              title={bi('موردی با این فیلترها پیدا نشد', 'Nothing matches these filters')}
              description={bi('وضعیت، بازهٔ زمانی یا عبارت جستجو را تغییر دهید.', 'Change the status tab, date range or search term.')}
              action={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setTab('all');
                    setQ('');
                    setPeriod('all');
                  }}
                >
                  {bi('پاک کردن فیلترها', 'Clear filters')}
                </Button>
              }
            />
          </div>
        ) : (
          <>
            {/* desktop table */}
            <div className="mt-3.5 hidden overflow-x-auto rounded-2xl border border-white/[0.07] lg:block">
              <table className="w-full min-w-[900px] text-start text-[12.5px]">
                <thead>
                  <tr className="border-b border-white/10 bg-white/[0.03] text-[11px] text-white/45">
                    <th className="px-3 py-2.5 text-start font-semibold">{bi('شناسه', 'Order')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{bi('تاریخ', 'Date')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{bi('اقلام', 'Lines')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{bi('وضعیت', 'Status')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{bi('پیشرفت', 'Progress')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{bi('محموله', 'Shipment')}</th>
                    <th className="px-3 py-2.5 text-end font-semibold">{bi('مبلغ', 'Amount')}</th>
                    <th className="px-3 py-2.5 text-end font-semibold">{bi('عملیات', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((o) => (
                    <tr key={o.id} className="border-b border-white/[0.05] transition last:border-0 hover:bg-white/[0.03]">
                      <td className="px-3 py-3">
                        <Link to={`/app/orders/${o.id}`} className="font-mono text-[12px] font-bold text-primary hover:underline">
                          {o.id}
                        </Link>
                        <p className="mt-0.5 text-[10.5px] text-white/35">
                          {o.source === 'rfq' ? bi('از استعلام', 'from RFQ') : o.source === 'sales' ? bi('کارشناس فروش', 'via sales') : bi('سبد خرید', 'from cart')}
                          {o.rfqId ? ` · ${o.rfqId}` : ''}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-white/60">
                        <p>{formatDate(o.createdAt, locale)}</p>
                        <p className="mt-0.5 text-[10.5px] text-white/35">
                          {bi('تحویل', 'delivery')} {formatDate(o.deliveryDate, locale)}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-semibold">{formatNumber(o.lines.length, locale)} {bi('قلم', 'lines')}</p>
                        <p className="mt-0.5 max-w-[13rem] truncate text-[10.5px] text-white/35">
                          {o.lines.map((l) => l.nameFa).join('، ')}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <Badge tone={statusTone(o.status)}>{ORDER_STATUS_LABEL[o.status] ?? o.status}</Badge>
                        {o.paidWithCredit ? (
                          <p className="mt-1 text-[10px] text-warning">{bi('پرداخت اعتباری', 'on credit')}</p>
                        ) : null}
                      </td>
                      <td className="px-3 py-3">
                        <div className="h-1.5 w-28 overflow-hidden rounded-full bg-white/[0.07]">
                          <div
                            className={cn('h-full rounded-full transition-[width] duration-500', o.status === 'cancelled' ? 'bg-danger/60' : 'bg-primary')}
                            style={{ width: `${progressPct(o)}%` }}
                          />
                        </div>
                        <p className="display-num mt-1 text-[10.5px] text-white/40">
                          {o.status === 'cancelled' ? '—' : `${progressPct(o)}%`}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        {o.trackingCode ? (
                          <>
                            <p className="font-mono text-[11px] text-white/70" dir="ltr">{o.trackingCode}</p>
                            <p className="mt-0.5 truncate text-[10.5px] text-white/35">{o.carrier}</p>
                          </>
                        ) : (
                          <span className="text-[11px] text-white/30">{bi('هنوز ارسال نشده', 'not shipped')}</span>
                        )}
                      </td>
                      <td className="display-num px-3 py-3 text-end font-extrabold">{formatCurrency(o.total, locale)}</td>
                      <td className="px-3 py-3">
                        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                          <Link to={`/app/orders/${o.id}`}>
                            <Button variant="ghost" size="sm" className="px-2.5">
                              {bi('جزئیات', 'Open')} <ArrowLeft size={13} />
                            </Button>
                          </Link>
                          {o.status === 'shipped' ? (
                            <Button size="sm" onClick={() => confirmReceipt(o)} title={bi('تأیید تحویل در کارگاه', 'Confirm site delivery')}>
                              <Check size={13} /> {bi('تأیید دریافت', 'Confirm receipt')}
                            </Button>
                          ) : null}
                          <Button variant="outline" size="sm" className="px-2.5" onClick={() => repeatOrder(o)} title={bi('تکرار اقلام این سفارش', 'Repeat these lines')}>
                            <Repeat size={13} />
                          </Button>
                          {o.invoiceId || invoiceOf(o) ? (
                            <Link to={`/app/invoices?q=${encodeURIComponent(o.invoiceId ?? invoiceOf(o)!.id)}`}>
                              <Button variant="ghost" size="sm" className="px-2.5">
                                <FileText size={13} />
                              </Button>
                            </Link>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* mobile stacked cards */}
            <ul className="mt-3.5 space-y-3 lg:hidden">
              {shown.map((o) => (
                <li key={o.id} className="surface-soft p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <Link to={`/app/orders/${o.id}`} className="min-w-0">
                      <p className="font-mono text-[12.5px] font-bold text-primary">{o.id}</p>
                      <p className="mt-0.5 text-[11px] text-white/40">
                        {formatDate(o.createdAt, locale)} · {bi('تحویل', 'ETA')} {formatDate(o.deliveryDate, locale)}
                      </p>
                    </Link>
                    <Badge tone={statusTone(o.status)}>{ORDER_STATUS_LABEL[o.status] ?? o.status}</Badge>
                  </div>
                  <p className="mt-2 line-clamp-2 text-[11.5px] leading-5 text-white/45">
                    {o.lines.map((l) => `${l.nameFa} (${formatNumber(l.qty, locale)})`).join('، ')}
                  </p>
                  <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                    <div
                      className={cn('h-full rounded-full', o.status === 'cancelled' ? 'bg-danger/60' : 'bg-primary')}
                      style={{ width: `${progressPct(o)}%` }}
                    />
                  </div>
                  {o.trackingCode ? (
                    <p className="mt-2 flex items-center gap-1.5 text-[11px] text-white/45">
                      <Truck size={12} className="text-steel" /> <span dir="ltr">{o.trackingCode}</span> · {o.carrier}
                    </p>
                  ) : null}
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <p className="display-num text-[13px] font-extrabold text-primary">{formatCurrency(o.total, locale)}</p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link to={`/app/orders/${o.id}`}>
                        <Button variant="ghost" size="sm" className="px-2.5">
                          {bi('جزئیات', 'Open')}
                        </Button>
                      </Link>
                      <Button variant="outline" size="sm" className="px-2.5" onClick={() => repeatOrder(o)}>
                        <Repeat size={13} />
                      </Button>
                    </div>
                  </div>
                  {o.status === 'shipped' ? (
                    <Button size="sm" className="mt-2.5 w-full" onClick={() => confirmReceipt(o)}>
                      <Check size={14} /> {bi('تأیید دریافت محموله', 'Confirm receipt')}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-extrabold">{bi('ارزش ماهانهٔ سفارش‌ها', 'Monthly order value')}</h2>
              <p className="mt-1 text-[11.5px] text-white/40">{bi('بدون احتساب سفارش‌های لغوشده — میلیون تومان', 'Excluding cancelled orders, million Toman')}</p>
            </div>
            <Badge tone="muted">
              <Truck size={11} /> {bi(`${formatNumber(monthly.length, locale)} ماه اخیر`, `last ${monthly.length} months`)}
            </Badge>
          </div>
          {monthly.length ? (
            <div className="h-[240px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={monthly} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="buyerOrderValue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="rgb(var(--primary))" stopOpacity={0.5} />
                      <stop offset="100%" stopColor="rgb(var(--primary))" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.35)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
                  <Tooltip
                    contentStyle={{
                      background: 'rgb(var(--surface-deep))',
                      border: '1px solid rgb(var(--border) / 0.6)',
                      borderRadius: 14,
                      fontSize: 12,
                      color: 'rgb(var(--text-primary))'
                    }}
                    formatter={(v) => [`${v} م.ت`, bi('مبلغ', 'Value')]}
                  />
                  <Area type="monotone" dataKey="amount" stroke="rgb(var(--primary))" strokeWidth={2.2} fill="url(#buyerOrderValue)" name={bi('مبلغ', 'Value')} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState icon={<Boxes size={20} />} title={bi('داده‌ای برای نمودار نیست', 'No chart data yet')} />
          )}
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold">{bi('خلاصهٔ خرید', 'Purchasing summary')}</h2>
          <dl className="mt-3 space-y-2.5">
            {[
              { k: bi('میانگین ارزش هر سفارش', 'Average order value'), v: formatCurrency(avgValue, locale) },
              { k: bi('سفارش‌های تحویل‌شده', 'Delivered'), v: `${formatNumber(delivered.length, locale)} / ${formatNumber(orders.length, locale)}` },
              {
                k: bi('میانگین زمان تحویل', 'Average lead time'),
                v: leadDays === null ? bi('—', '—') : bi(`${formatNumber(leadDays, locale)} روز`, `${leadDays} days`)
              },
              { k: bi('لغوشده', 'Cancelled'), v: formatNumber(cancelled.length, locale) },
              { k: bi('دارای فاکتور', 'With an invoice'), v: formatNumber(orders.filter((o) => o.invoiceId || invoiceOf(o)).length, locale) }
            ].map((r) => (
              <div key={r.k} className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5">
                <dt className="text-[11.5px] text-white/45">{r.k}</dt>
                <dd className="display-num text-[12.5px] font-bold">{r.v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-[11px] leading-5 text-white/35">
            {mayAdvance
              ? bi('نقش شما امکان تغییر وضعیت انباری سفارش را دارد.', 'Your role can advance order states.')
              : bi('تغییر وضعیت انباری و لغو سفارش از طریق کارشناس فروش انجام می‌شود؛ برای تغییر فوری به پشتیبانی تیکت بزنید.', 'Warehouse states and cancellations are handled by the sales desk — open a support ticket for urgent changes.')}
          </p>
          <Link to="/app/support" className="mt-2.5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-primary hover:underline">
            {bi('پشتیبانی سفارش‌ها', 'Order support')} <ArrowLeft size={13} />
          </Link>
        </Card>
      </div>
    </div>
  );
}
