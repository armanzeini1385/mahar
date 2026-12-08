import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  ClipboardList,
  Clock,
  Boxes,
  FileText,
  Headset,
  MapPin,
  PackageCheck,
  Plus,
  Star,
  Truck,
  Wallet
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, PageHeader, ProgressRing, StatCard, Tabs } from '@/components/ui';
import { MaharArt } from '@/components/mahar-art';
import { useMahar } from '@/stores/mahar';
import { buyerKpis, cartLines, cartTotals, can, companyOfUser, lineTotal, ordersOfCompany, rfqsOfCompany } from '@/lib/mahar';
import { CATEGORIES, ORDER_FLOW, ORDER_STATUS_LABEL, RFQ_STATUS_LABEL } from '@/data/mahar/catalog';
import { KPI_SERIES } from '@/data/mahar/seed';
import { formatCurrency, formatDate, formatNumber, formatShortDate } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';

const PIE_TONES = ['rgb(var(--primary))', 'rgb(var(--secondary))', 'rgb(var(--steel))', 'rgb(var(--warning))', 'rgb(var(--success))', 'rgb(var(--danger))'];

export default function BuyerDashboard() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const [tab, setTab] = useState('orders');

  const kpi = useMemo(() => buyerKpis(db, db.currentUserId), [db]);
  const company = kpi.company;
  const orders = useMemo(() => (company ? ordersOfCompany(db, company.id) : []), [db, company]);
  const rfqs = useMemo(() => (company ? rfqsOfCompany(db, company.id) : []), [db, company]);
  const lines = useMemo(() => cartLines(db, db.currentUserId), [db]);
  const invoices = useMemo(() => db.invoices.filter((i) => company && i.companyId === company.id), [db, company]);
  const tickets = useMemo(() => db.tickets.filter((t) => company && t.companyId === company.id), [db, company]);
  const creditEntries = useMemo(() => db.creditEntries.filter((c) => company && c.companyId === company.id), [db, company]);

  const active = orders.filter((o) => !['delivered', 'cancelled'].includes(o.status));
  const lastOrder = orders[0];
  const spendSeries = useMemo(() => {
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
      .map(([month, amount]) => ({ month: formatShortDate(`${month}-01T00:00:00`, locale), amount: Math.round(amount / 1_000_000) }));
  }, [orders, locale]);

  const familySplit = useMemo(() => {
    const agg = new Map<number, number>();
    orders.forEach((o) =>
      o.lines.forEach((l) => {
        const p = db.products.find((x) => x.code === l.code);
        if (!p) return;
        agg.set(p.catId, (agg.get(p.catId) ?? 0) + l.qty * l.unitPrice);
      })
    );
    return CATEGORIES.map((c) => ({ name: c.nameFa, value: Math.round((agg.get(c.id) ?? 0) / 1_000_000) })).filter((d) => d.value > 0);
  }, [orders, db]);

  const creditRatio = kpi.creditLimit ? kpi.creditUsed / kpi.creditLimit : 0;
  const defaultAddress = db.addresses.find((a) => company && a.companyId === company.id && a.isDefault);

  return (
    <div>
      <PageHeader
        eyebrow={bi('پنل خریدار', 'Buyer panel')}
        title={bi(`سلام، ${company?.contactName ?? 'همکار'}`, `Hello, ${company?.contactName ?? 'partner'}`)}
        subtitle={bi(
          `وضعیت پروژه‌های شما برای ${company?.name ?? 'شرکت'} — سفارش‌ها، استعلام‌ها و اعتبار در یک نگاه.`,
          `Your project status for ${company?.name ?? 'your company'} — orders, quotes and credit at a glance.`
        )}
        actions={
          <>
            <Link to="/rfq">
              <Button variant="outline" size="sm">
                <ClipboardList size={15} /> {bi('استعلام جدید', 'New RFQ')}
              </Button>
            </Link>
            <Link to="/checkout">
              <Button size="sm">
                <Plus size={15} /> {bi('ثبت سفارش', 'Place order')}
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={bi('سفارش‌های در جریان', 'Orders in progress')}
          value={formatNumber(active.length, locale)}
          hint={bi(`${kpi.inTransit} محموله در راه`, `${kpi.inTransit} in transit`)}
          icon={<Truck size={17} />}
          tone="primary"
        />
        <StatCard
          label={bi('استعلام‌های باز', 'Open RFQs')}
          value={formatNumber(kpi.openRfqs, locale)}
          hint={bi('پاسخ معمول تا ۲۴ ساعت', 'Usually answered within 24h')}
          icon={<ClipboardList size={17} />}
          tone="steel"
        />
        <StatCard
          label={bi('مجموع خرید', 'Total spend')}
          value={formatCurrency(kpi.spend, locale)}
          hint={bi(`${formatNumber(orders.length, locale)} سفارش ثبت‌شده`, `${formatNumber(orders.length, locale)} orders placed`)}
          icon={<Banknote size={17} />}
          tone="deep"
        />
        <StatCard
          label={bi('اعتبار باقی‌مانده', 'Remaining credit')}
          value={formatCurrency(kpi.creditAvailable, locale)}
          hint={bi(`از سقف ${formatCurrency(kpi.creditLimit, locale)}`, `of a ${formatCurrency(kpi.creditLimit, locale)} limit`)}
          icon={<Wallet size={17} />}
          tone={creditRatio > 0.8 ? 'danger' : 'warning'}
        />
      </div>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-extrabold">{bi('روند خرید شما', 'Your purchasing trend')}</h2>
              <p className="mt-1 text-[11.5px] text-white/40">{bi('مبلغ سفارش‌ها، میلیون تومان', 'Order value, million Toman')}</p>
            </div>
            <Badge tone="primary">
              <Clock size={11} /> {bi('۶ ماه اخیر', 'Last 6 months')}
            </Badge>
          </div>
          <div className="h-[260px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={spendSeries} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="buyerSpend" x1="0" y1="0" x2="0" y2="1">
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
                  formatter={(v) => [`${v} م.ت`, bi('مبلغ', 'Amount')]}
                />
                <Area type="monotone" dataKey="amount" stroke="rgb(var(--primary))" strokeWidth={2.2} fill="url(#buyerSpend)" name={bi('مبلغ', 'Amount')} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold">{bi('سهم خانواده‌ها از خرید', 'Spend by equipment family')}</h2>
          <p className="mt-1 text-[11.5px] text-white/40">{bi('بر پایهٔ مبلغ قطعی سفارش‌ها', 'Based on confirmed order value')}</p>
          {familySplit.length ? (
            <>
              <div className="mt-2 h-[190px] w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={familySplit} dataKey="value" nameKey="name" innerRadius={52} outerRadius={78} paddingAngle={3} stroke="none">
                      {familySplit.map((_, i) => (
                        <Cell key={i} fill={PIE_TONES[i % PIE_TONES.length]} />
                      ))}
                    </Pie>
                    <Legend
                      iconType="circle"
                      wrapperStyle={{ fontSize: 11, color: 'rgb(var(--text-secondary) / 0.9)' }}
                    />
                    <Tooltip
                      contentStyle={{
                        background: 'rgb(var(--surface-deep))',
                        border: '1px solid rgb(var(--border) / 0.6)',
                        borderRadius: 14,
                        fontSize: 12,
                        color: 'rgb(var(--text-primary))'
                      }}
                      formatter={(v) => [`${v} م.ت`, '']}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-1 space-y-1.5">
                {familySplit.slice(0, 3).map((f, i) => (
                  <div key={f.name} className="flex items-center justify-between text-[11.5px]">
                    <span className="flex items-center gap-2 text-white/55">
                      <span className="size-2 rounded-full" style={{ background: PIE_TONES[i % PIE_TONES.length] }} />
                      {f.name}
                    </span>
                    <span className="display-num font-semibold">{formatNumber(f.value, locale)} م.ت</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="mt-4">
              <EmptyState icon={<Boxes size={20} />} title={bi('هنوز سفارشی ثبت نشده', 'No orders yet')} description={bi('با اولین سفارش، نمودار فعال می‌شود.', 'The chart appears after your first order.')} />
            </div>
          )}
        </Card>
      </div>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <Tabs
            className="mb-4"
            value={tab}
            onChange={setTab}
            tabs={[
              { key: 'orders', label: bi('سفارش‌ها', 'Orders'), count: orders.length },
              { key: 'rfq', label: bi('استعلام‌ها', 'RFQs'), count: rfqs.length },
              { key: 'cart', label: bi('سبد', 'Cart'), count: lines.length }
            ]}
          />

          {tab === 'orders' ? (
            orders.length ? (
              <ul className="space-y-2.5">
                {orders.slice(0, 5).map((o) => {
                  const pct = Math.round((ORDER_FLOW.indexOf(o.status) / (ORDER_FLOW.length - 1)) * 100);
                  return (
                    <li key={o.id}>
                      <Link to={`/app/orders/${o.id}`} className="surface-soft flex items-center gap-3 p-3 transition hover:border-primary/30">
                        <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-primary">
                          <PackageCheck size={18} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-bold">
                            <span className="font-mono text-[11px] text-white/40">{o.id}</span> · {formatNumber(o.lines.length, locale)} {bi('قلم', 'lines')}
                          </p>
                          <p className="mt-1 text-[11px] text-white/40">
                            {bi('تحویل', 'Delivery')} {formatDate(o.deliveryDate, locale)} · {ORDER_STATUS_LABEL[o.status]}
                          </p>
                          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                            <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                        <p className="display-num shrink-0 text-[12.5px] font-extrabold text-primary">{formatCurrency(o.total, locale)}</p>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState
                icon={<Boxes size={22} />}
                title={bi('سفارشی ثبت نشده است', 'No orders yet')}
                description={bi('سبد خود را از کاتالوگ پر کنید یا استعلام بفرستید.', 'Fill your cart from the catalog or send an RFQ.')}
                action={<Link to="/catalog"><Button size="sm">{bi('رفتن به کاتالوگ', 'Browse catalog')}</Button></Link>}
              />
            )
          ) : null}

          {tab === 'rfq' ? (
            rfqs.length ? (
              <ul className="space-y-2.5">
                {rfqs.slice(0, 5).map((r) => (
                  <li key={r.id}>
                    <Link to={`/app/rfq/${r.id}`} className="surface-soft flex items-center gap-3 p-3 transition hover:border-primary/30">
                      <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-steel">
                        <ClipboardList size={18} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-bold">{r.projectName}</p>
                        <p className="mt-0.5 truncate text-[11px] text-white/40">
                          {r.city} · {formatNumber(r.areaM2, locale)} m² · {formatNumber(r.items.length, locale)} {bi('قلم', 'lines')}
                        </p>
                      </div>
                      <div className="shrink-0 text-end">
                        <Badge tone={r.status === 'quoted' ? 'primary' : r.status === 'ordered' ? 'steel' : 'muted'}>{RFQ_STATUS_LABEL[r.status]}</Badge>
                        <p className="display-num mt-1.5 text-[11px] text-white/45">{r.progress}%</p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={<ClipboardList size={22} />} title={bi('استعلامی ثبت نشده', 'No RFQs yet')} action={<Link to="/rfq"><Button size="sm">{bi('شروع استعلام', 'Start an RFQ')}</Button></Link>} />
            )
          ) : null}

          {tab === 'cart' ? (
            lines.length ? (
              <div>
                <ul className="space-y-2.5">
                  {lines.slice(0, 4).map((l) => {
                    const product = db.products.find((p) => p.code === l.code);
                    if (!product) return null;
                    return (
                      <li key={l.code} className="surface-soft flex items-center gap-3 p-3">
                        <MaharArt code={product.code} kind={product.art} showLabels={false} className="h-12 w-16 shrink-0 rounded-xl" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-bold">{product.nameFa}</p>
                          <p className="display-num mt-0.5 text-[11px] text-white/40">
                            {formatNumber(l.qty, locale)} {product.unit} · {formatCurrency(l.unitPrice, locale)}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-3 flex items-center justify-between rounded-2xl border border-primary/20 bg-primary/[0.06] px-4 py-3">
                  <p className="text-[12px] text-white/60">{bi('جمع تقریبی سبد', 'Approximate cart total')}</p>
                  <p className="display-num text-[15px] font-extrabold text-primary">{formatCurrency(cartTotals(lines).net, locale)}</p>
                </div>
                <div className="mt-3 flex gap-2">
                  <Link to="/cart" className="flex-1">
                    <Button variant="outline" className="w-full" size="sm">{bi('ویرایش سبد', 'Review cart')}</Button>
                  </Link>
                  <Link to="/checkout" className="flex-1">
                    <Button className="w-full" size="sm">{bi('ادامه و ثبت', 'Checkout')}</Button>
                  </Link>
                </div>
              </div>
            ) : (
              <EmptyState icon={<Boxes size={22} />} title={bi('سبد خالی است', 'Cart is empty')} action={<Link to="/catalog"><Button size="sm">{bi('دیدن محصولات', 'See products')}</Button></Link>} />
            )
          ) : null}
        </Card>

        <div className="space-y-3.5">
          <Card className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-[15px] font-extrabold">{bi('اعتبار شرکت', 'Company credit')}</h2>
                <p className="mt-1 text-[11.5px] text-white/40">
                  {bi('پرداخت اعتباری تا سقف مصوب', 'Credit payment up to the approved limit')}
                </p>
              </div>
              <ProgressRing value={Math.round(creditRatio * 100)} size={82} stroke={8}>
                <p className="display-num text-[15px] font-extrabold">{Math.round(creditRatio * 100)}%</p>
                <p className="text-[9.5px] text-white/40">{bi('مصرف', 'used')}</p>
              </ProgressRing>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                <p className="text-[10.5px] text-white/40">{bi('سقف اعتبار', 'Limit')}</p>
                <p className="display-num mt-1 text-[13.5px] font-bold">{formatCurrency(kpi.creditLimit, locale)}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                <p className="text-[10.5px] text-white/40">{bi('درگیر', 'In use')}</p>
                <p className="display-num mt-1 text-[13.5px] font-bold text-warning">{formatCurrency(kpi.creditUsed, locale)}</p>
              </div>
            </div>
            <p className="mt-2.5 text-[11px] text-white/35">
              {bi('اعتبار تا', 'Credit valid until')} {formatDate(company?.creditExpiresAt ?? '', locale)}
            </p>
            <Link to="/app/credit" className="mt-3 inline-flex items-center gap-1.5 text-[12px] font-semibold text-primary hover:underline">
              {bi('گردش اعتبار و فاکتورها', 'Credit ledger and invoices')} <ArrowLeft size={13} />
            </Link>
          </Card>

          {creditEntries.length ? (
            <Card className="p-4 sm:p-5">
              <h2 className="text-[15px] font-extrabold">{bi('آخرین گردش اعتبار', 'Latest credit movements')}</h2>
              <ul className="mt-3 divide-y divide-white/[0.06]">
                {creditEntries.slice(0, 4).map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-semibold">{e.note}</p>
                      <p className="mt-0.5 text-[10.5px] text-white/35">{formatDate(e.at, locale)} · {e.kind}</p>
                    </div>
                    <span className={`display-num shrink-0 text-[12.5px] font-bold ${e.amount >= 0 ? 'text-success' : 'text-danger'}`}>
                      {e.amount >= 0 ? '+' : '−'}
                      {formatCurrency(Math.abs(e.amount), locale)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <div className="grid gap-3.5 sm:grid-cols-2">
            <Card className="p-4">
              <div className="flex items-center gap-2">
                <MapPin size={15} className="text-primary" />
                <h3 className="text-[13px] font-extrabold">{bi('آدرس پیش‌فرض', 'Default address')}</h3>
              </div>
              {defaultAddress ? (
                <>
                  <p className="mt-2 text-[12px] font-semibold">{defaultAddress.label}</p>
                  <p className="mt-1 text-[11.5px] leading-6 text-white/45">{defaultAddress.city} — {defaultAddress.street}</p>
                  <p className="mt-1 text-[11px] text-white/35" dir="ltr">{defaultAddress.postalCode}</p>
                </>
              ) : (
                <p className="mt-2 text-[11.5px] text-white/40">{bi('آدرسی ثبت نکرده‌اید.', 'No address saved.')}</p>
              )}
              <Link to="/app/addresses" className="mt-2.5 inline-block text-[11.5px] font-semibold text-primary hover:underline">
                {bi('مدیریت آدرس‌ها', 'Manage addresses')}
              </Link>
            </Card>

            <Card className="p-4">
              <div className="flex items-center gap-2">
                <Headset size={15} className="text-primary" />
                <h3 className="text-[13px] font-extrabold">{bi('پشتیبانی', 'Support')}</h3>
              </div>
              <p className="mt-2 text-[11.5px] leading-6 text-white/45">
                {bi('تیکت باز', 'Open tickets')}: <span className="display-num font-bold text-white/80">{formatNumber(tickets.filter((t) => t.status !== 'closed').length, locale)}</span>
              </p>
              <p className="mt-1 text-[11.5px] text-white/40">
                {bi('SLA پاسخ', 'Response SLA')}: <span className="display-num font-bold">{db.settings.responseSlaHours}h</span>
              </p>
              <Link to="/app/support" className="mt-2.5 inline-block text-[11.5px] font-semibold text-primary hover:underline">
                {bi('ثبت تیکت فنی', 'Open a ticket')}
              </Link>
            </Card>
          </div>

          {lastOrder ? (
            <Card className="p-4 sm:p-5">
              <h2 className="text-[15px] font-extrabold">{bi('آخرین سفارش', 'Last order')}</h2>
              <p className="mt-1.5 font-mono text-[11px] text-white/40">{lastOrder.id}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Badge tone={lastOrder.status === 'delivered' ? 'primary' : 'steel'}>{ORDER_STATUS_LABEL[lastOrder.status]}</Badge>
                {lastOrder.trackingCode ? (
                  <Badge tone="deep">
                    <Truck size={11} /> {lastOrder.carrier} · {lastOrder.trackingCode}
                  </Badge>
                ) : null}
                {lastOrder.paidWithCredit ? (
                  <Badge tone="warning">
                    <Wallet size={11} /> {bi('پرداخت اعتباری', 'Paid on credit')}
                  </Badge>
                ) : null}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-[11.5px]">
                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2.5">
                  <p className="text-white/40">{bi('جمع کل', 'Total')}</p>
                  <p className="display-num mt-0.5 font-bold">{formatCurrency(lastOrder.total, locale)}</p>
                </div>
                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2.5">
                  <p className="text-white/40">{bi('فاکتور', 'Invoice')}</p>
                  <p className="display-num mt-0.5 font-bold">
                    {invoices.find((i) => i.orderId === lastOrder.id)?.id ?? bi('در انتظار', 'pending')}
                  </p>
                </div>
              </div>
              <Link to={`/app/orders/${lastOrder.id}`} className="mt-3 inline-flex items-center gap-1.5 text-[12px] font-semibold text-primary hover:underline">
                {bi('جزئیات سفارش', 'Order details')} <ArrowLeft size={13} />
              </Link>
            </Card>
          ) : null}

          <Card className="p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[15px] font-extrabold">{bi('پیشنهاد فنی', 'Technical picks')}</h2>
              <Link to="/guides" className="text-[11.5px] font-semibold text-primary hover:underline">{bi('همه', 'all')}</Link>
            </div>
            <ul className="space-y-2">
              {db.guides.filter((g) => g.status === 'published').slice(0, 3).map((g) => (
                <li key={g.slug}>
                  <Link to={`/guide/${g.slug}`} className="surface-soft flex items-start gap-2.5 p-3 transition hover:border-primary/30">
                    <FileText size={15} className="mt-0.5 shrink-0 text-primary/70" />
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-semibold">{g.title}</p>
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-white/40">{g.excerpt}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>

          {!company || !can(db.users.find((u) => u.id === db.currentUserId)?.role ?? 'buyer', 'order.advance') ? (
            <Card className="border-warning/25 bg-warning/[0.04] p-4 sm:p-5">
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" />
                <div>
                  <p className="text-[13px] font-bold text-warning">{bi('پروندهٔ شرکت کامل نیست', 'Company profile incomplete')}</p>
                  <p className="mt-1 text-[11.5px] leading-6 text-white/50">
                    {bi('برای فعال شدن پرداخت اعتباری، شناسهٔ مالیاتی و شمارهٔ تماس را در پروفایل تکمیل کنید.', 'Add your tax ID and phone in the profile to unlock credit payment.')}
                  </p>
                  <Link to="/app/profile"><Button size="sm" variant="outline" className="mt-2.5">{bi('تکمیل پروفایل', 'Complete profile')}</Button></Link>
                </div>
              </div>
            </Card>
          ) : null}

          <Card className="p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[15px] font-extrabold">{bi('مقایسهٔ خرید ماهانه', 'Monthly purchase mix')}</h2>
              <Badge tone="muted">{bi('م.ت', 'M Toman')}</Badge>
            </div>
            <div className="h-[180px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={spendSeries} margin={{ top: 4, right: 8, left: -22, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.3)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 10.5 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 10.5 }} axisLine={false} tickLine={false} width={44} />
                  <Tooltip
                    cursor={{ fill: 'rgb(var(--primary) / 0.08)' }}
                    contentStyle={{ background: 'rgb(var(--surface-deep))', border: '1px solid rgb(var(--border) / 0.6)', borderRadius: 14, fontSize: 12, color: 'rgb(var(--text-primary))' }}
                  />
                  <Bar dataKey="amount" radius={[8, 8, 0, 0]} fill="rgb(var(--steel))" maxBarSize={34} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <Star size={15} className="text-primary" />
              <h2 className="text-[15px] font-extrabold">{bi('دسترسی سریع', 'Quick actions')}</h2>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {[
                { to: '/catalog', label: bi('کاتالوگ', 'Catalog'), icon: Boxes },
                { to: '/estimator', label: bi('ماشین‌حساب', 'Estimator'), icon: ClipboardList },
                { to: '/app/invoices', label: bi('فاکتورها', 'Invoices'), icon: FileText },
                { to: '/app/favourites', label: bi('علاقه‌مندی', 'Saved'), icon: Star }
              ].map((q) => (
                <Link key={q.to} to={q.to} className="surface-soft flex items-center gap-2 p-3 text-[12px] font-semibold transition hover:border-primary/35 hover:text-primary">
                  <q.icon size={15} className="text-primary/70" /> {q.label}
                </Link>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
