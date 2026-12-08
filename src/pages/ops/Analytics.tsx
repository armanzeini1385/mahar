import { useMemo, useState } from 'react';
import { Link } from '@/components/ops-link';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  AlertTriangle,
  ArrowUpDown,
  Banknote,
  Building2,
  ClipboardList,
  MapPin,
  PackageCheck,
  ShieldAlert,
  TrendingUp
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, PageHeader, StatCard, Tabs } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import type { MaharDatabase, Order } from '@/types/mahar';
import { can, currentUser, lowStock, opsKpis } from '@/lib/mahar';
import { CATEGORIES, ORDER_STATUS_LABEL, RFQ_STATUS_LABEL } from '@/data/mahar/catalog';
import { FAMILY_SHARE, KPI_SERIES } from '@/data/mahar/seed';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';

const PIE_TONES = ['rgb(var(--primary))', 'rgb(var(--secondary))', 'rgb(var(--steel))', 'rgb(var(--warning))', 'rgb(var(--success))', 'rgb(var(--danger))'];
const STATUS_TONE: Record<string, 'primary' | 'steel' | 'warning' | 'danger' | 'muted'> = {
  pending: 'warning',
  confirmed: 'primary',
  picking: 'primary',
  loading: 'steel',
  shipped: 'steel',
  delivered: 'primary',
  cancelled: 'danger',
  draft: 'muted'
};

type RangeKey = '7' | '30' | '90' | '6m';

const RANGE_LABEL: Record<RangeKey, [string, string]> = {
  '7': ['۷ روز', '7 days'],
  '30': ['۳۰ روز', '30 days'],
  '90': ['۹۰ روز', '90 days'],
  '6m': ['۶ ماه', '6 months']
};

/** The seed snapshot is anchored to 2026-12-05; windows are computed against it. */
const SNAPSHOT_END = Date.parse('2026-12-06T00:00:00.000Z');
const DAY_MS = 86_400_000;

const inWindow = (iso: string, days: number | null): boolean => {
  if (days === null) return true;
  const t = Date.parse(iso);
  return Number.isFinite(t) && t >= SNAPSHOT_END - days * DAY_MS && t <= SNAPSHOT_END + DAY_MS;
};

const ordersIn = (db: MaharDatabase, days: number | null): Order[] =>
  db.orders.filter((o) => inWindow(o.createdAt, days));

const monthM = (v: number) => Math.round(v / 100_000) / 10;

export default function OpsAnalytics() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const role = currentUser(db)?.role ?? null;
  const allowed = can(role, 'analytics.view');
  const [range, setRange] = useState<RangeKey>('6m');
  const [tab, setTab] = useState<'best' | 'weak'>('best');

  const days: number | null = range === '7' ? 7 : range === '30' ? 30 : range === '90' ? 90 : null;

  const kpi = useMemo(() => opsKpis(db), [db]);
  const windowOrders = useMemo(() => ordersIn(db, days), [db, days]);
  const windowRfqs = useMemo(() => db.rfqs.filter((r) => inWindow(r.createdAt, days)), [db, days]);

  const revenue = windowOrders.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.total, 0);
  const delivered = windowOrders.filter((o) => o.status === 'delivered');
  const closed = windowOrders.filter((o) => ['delivered', 'cancelled'].includes(o.status));
  const onTimePct = closed.length ? Math.round((delivered.length / closed.length) * 100) : 0;
  const wonRfqs = windowRfqs.filter((r) => r.status === 'accepted' || r.status === 'ordered');
  const conversion = windowRfqs.length ? Math.round((wonRfqs.length / windowRfqs.length) * 100) : 0;
  const avgOrder = windowOrders.length ? Math.round(revenue / Math.max(1, windowOrders.filter((o) => o.status !== 'cancelled').length)) : 0;
  const sourceMix = useMemo(() => {
    const by = { catalog: 0, rfq: 0, sales: 0 };
    windowOrders.filter((o) => o.status !== 'cancelled').forEach((o) => (by[o.source] += o.total));
    return [
      { key: bi('استعلام (RFQ)', 'RFQ'), value: by.rfq },
      { key: bi('سبد خرید', 'Catalog'), value: by.catalog },
      { key: bi('ثبت کارشناس فروش', 'Sales desk'), value: by.sales }
    ].filter((d) => d.value > 0);
  }, [windowOrders, bi]);
  const channelTop = sourceMix.reduce((a, b) => (b.value > a.value ? b : a), { key: bi('—', '—'), value: 0 });

  /* trend series — only the seeded six-month aggregate supports ۶ ماه */
  const trend = useMemo(
    () =>
      KPI_SERIES.map((m) => ({
        month: m.month.slice(5),
        revenue: monthM(m.revenue),
        orders: m.orders,
        rfqs: m.rfqs,
        onTime: m.orders ? Math.round((m.delivered / m.orders) * 100) : 0
      })),
    []
  );

  /* funnel from live rfq statuses */
  const funnel = useMemo(() => {
    const stages: { key: string; label: string; count: number }[] = [
      { key: 'new', label: RFQ_STATUS_LABEL.new, count: db.rfqs.filter((r) => r.status === 'new').length },
      { key: 'review', label: RFQ_STATUS_LABEL.review, count: db.rfqs.filter((r) => r.status === 'review').length },
      { key: 'quoted', label: RFQ_STATUS_LABEL.quoted, count: db.rfqs.filter((r) => r.status === 'quoted').length },
      { key: 'accepted', label: RFQ_STATUS_LABEL.accepted, count: db.rfqs.filter((r) => r.status === 'accepted').length },
      { key: 'ordered', label: RFQ_STATUS_LABEL.ordered, count: db.rfqs.filter((r) => r.status === 'ordered').length }
    ];
    // cumulative reach: an RFQ that reached a later stage passed every earlier one
    const passed = (idx: number): number =>
      db.rfqs.filter((r) => {
        const at = stages.findIndex((s) => s.key === r.status);
        return at >= idx || r.status === 'closed' || r.status === 'rejected';
      }).length;
    const max = Math.max(1, passed(0));
    return stages.map((s, i) => {
      const reach = passed(i);
      const prev = i === 0 ? reach : passed(i - 1);
      return {
        ...s,
        reach,
        width: Math.round((reach / max) * 100),
        stepPct: prev ? Math.round((reach / prev) * 100) : 0
      };
    });
  }, [db]);

  const categoryRevenue = useMemo(() => {
    const agg = new Map<number, number>();
    windowOrders
      .filter((o) => o.status !== 'cancelled')
      .forEach((o) =>
        o.lines.forEach((l) => {
          const p = db.products.find((x) => x.code === l.code);
          if (!p) return;
          agg.set(p.catId, (agg.get(p.catId) ?? 0) + l.qty * l.unitPrice);
        })
      );
    return CATEGORIES.map((c) => ({ name: c.nameFa, amount: monthM(agg.get(c.id) ?? 0) }));
  }, [windowOrders, db]);

  const statusDist = useMemo(() => {
    const agg = new Map<string, number>();
    windowOrders.forEach((o) => agg.set(o.status, (agg.get(o.status) ?? 0) + 1));
    return [...agg.entries()].map(([status, count]) => ({ status, count }));
  }, [windowOrders]);

  const geoRows = useMemo(() => {
    const agg = new Map<string, { total: number; orders: number }>();
    windowOrders
      .filter((o) => o.status !== 'cancelled')
      .forEach((o) => {
        const city = db.companies.find((c) => c.id === o.companyId)?.city ?? bi('نامشخص', 'unknown');
        const cur = agg.get(city) ?? { total: 0, orders: 0 };
        agg.set(city, { total: cur.total + o.total, orders: cur.orders + 1 });
      });
    const rows = [...agg.entries()].map(([city, v]) => ({ city, ...v })).sort((a, b) => b.total - a.total);
    const max = rows[0]?.total ?? 1;
    return rows.map((r) => ({ ...r, width: Math.max(4, Math.round((r.total / max) * 100)) }));
  }, [windowOrders, db, bi]);

  const productRows = useMemo(() => {
    const agg = new Map<string, { units: number; revenue: number }>();
    windowOrders
      .filter((o) => o.status !== 'cancelled')
      .forEach((o) =>
        o.lines.forEach((l) => {
          const cur = agg.get(l.code) ?? { units: 0, revenue: 0 };
          agg.set(l.code, { units: cur.units + l.qty, revenue: cur.revenue + l.qty * l.unitPrice });
        })
      );
    const rows = [...agg.entries()]
      .map(([code, v]) => {
        const p = db.products.find((x) => x.code === code);
        const marginPct = p && p.price > 0 && p.unitCost > 0 ? Math.round(((p.price - p.unitCost) / p.price) * 100) : null;
        return {
          code,
          nameFa: p?.nameFa ?? code,
          unit: p?.unit ?? bi('عدد', 'pcs'),
          family: p?.family ?? '—',
          units: v.units,
          revenue: v.revenue,
          marginPct
        };
      })
      .filter((r) => r.marginPct !== null);
    const sorted = [...rows].sort((a, b) => b.revenue - a.revenue);
    const weakest = [...rows].sort((a, b) => (a.marginPct ?? 0) - (b.marginPct ?? 0)).slice(0, 6);
    return { best: sorted.slice(0, 6), weak: weakest };
  }, [windowOrders, db, bi]);

  const companyRows = useMemo(() => {
    const agg = new Map<string, { total: number; orders: number }>();
    windowOrders
      .filter((o) => o.status !== 'cancelled')
      .forEach((o) => {
        const cur = agg.get(o.companyId) ?? { total: 0, orders: 0 };
        agg.set(o.companyId, { total: cur.total + o.total, orders: cur.orders + 1 });
      });
    return [...agg.entries()]
      .map(([id, v]) => {
        const c = db.companies.find((x) => x.id === id);
        return { id, name: c?.name ?? id, tier: c?.tier ?? 'bronze', city: c?.city ?? '—', ...v };
      })
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
  }, [windowOrders, db]);

  const alerts = useMemo(() => lowStock(db), [db]);
  const rangeNote =
    range === '6m'
      ? bi(
          'روندها از سری ماهانهٔ شش‌ماه محاسبه می‌شوند؛ جزئیات سفارش و استعلام از رکوردهای همین نسخه.',
          'Trends come from the six-month series; order and RFQ detail comes from this build’s records.'
        )
      : bi(
          `در بازهٔ ${RANGE_LABEL[range][0]}، آمار از رکوردهای واقعی سفارش و استعلام گرفته می‌شود. نمودار روند ماهانه همیشه شش‌ماه است چون دادهٔ روزانه کم است.`,
          `For ${RANGE_LABEL[range][1]}, stats derive from real order and RFQ records. The monthly trend stays six-month because daily data is thin.`
        );

  if (!allowed) {
    return (
      <div>
        <PageHeader eyebrow={bi('تحلیل بازار', 'Market analytics')} title={bi('میز تحلیل', 'BI desk')} />
        <EmptyState
          icon={<ShieldAlert size={22} />}
          title={bi('دسترسی به تحلیل ندارید', 'No analytics access')}
          description={bi('نقش شما مجوز «analytics.view» ندارد؛ اعداد برای مدیر عملیات و فروش فعال است.', 'Your role lacks the analytics.view capability.')}
          action={
            <Link to="/ops">
              <Button size="sm" variant="outline">{bi('بازگشت به فرمان', 'Back to command')}</Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={bi('تحلیل بازار', 'Market analytics')}
        title={bi('میز تحلیل عملیات', 'Operations BI desk')}
        subtitle={bi(
          'گردش، تبدیل استعلام و سهم خانواده‌ها — همه از رکوردهای داخلی همین نسخه محاسبه می‌شود.',
          'Turnover, RFQ conversion and family share — all computed from this build’s local records.'
        )}
        actions={
          <>
            <div className="flex gap-1 rounded-2xl border border-white/10 bg-white/[0.03] p-1">
              {(Object.keys(RANGE_LABEL) as RangeKey[]).map((k) => (
                <button
                  key={k}
                  onClick={() => setRange(k)}
                  className={`rounded-xl px-3 py-1.5 text-[11.5px] font-semibold transition ${
                    range === k ? 'bg-primary text-on-primary shadow-brand' : 'text-white/55 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  {bi(RANGE_LABEL[k][0], RANGE_LABEL[k][1])}
                </button>
              ))}
            </div>
            <Badge tone="muted">
              <ArrowUpDown size={11} /> {formatNumber(windowOrders.length, locale)} {bi('سفارش در بازه', 'orders in range')}
            </Badge>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={bi('گردش در بازه', 'Turnover in range')}
          value={formatCurrency(revenue, locale)}
          hint={bi(`کل ثبت‌شده پلتفرم: ${formatCurrency(kpi.revenue, locale)}`, `platform-wide: ${formatCurrency(kpi.revenue, locale)}`)}
          icon={<Banknote size={17} />}
          tone="primary"
        />
        <StatCard
          label={bi('تعداد سفارش', 'Order count')}
          value={formatNumber(windowOrders.length, locale)}
          hint={bi(`${formatNumber(kpi.openOrders, locale)} سفارش باز در کل`, `${formatNumber(kpi.openOrders, locale)} open platform-wide`)}
          icon={<PackageCheck size={17} />}
          tone="steel"
        />
        <StatCard
          label={bi('تحویل به‌موقع', 'On-time delivery')}
          value={`${formatNumber(onTimePct, locale)}٪`}
          hint={bi(`${formatNumber(delivered.length, locale)} تحویل‌شده از ${formatNumber(closed.length, locale)} پرونده بسته`, `${formatNumber(delivered.length, locale)} delivered of ${formatNumber(closed.length, locale)} closed`)}
          icon={<TrendingUp size={17} />}
          tone={onTimePct >= 70 ? 'primary' : 'warning'}
        />
        <StatCard
          label={bi('نرخ تبدیل استعلام', 'RFQ → order rate')}
          value={`${formatNumber(conversion, locale)}٪`}
          hint={bi(`${formatNumber(wonRfqs.length, locale)} پیروز از ${formatNumber(windowRfqs.length, locale)} استعلام`, `${formatNumber(wonRfqs.length, locale)} won of ${formatNumber(windowRfqs.length, locale)} RFQs`)}
          icon={<ClipboardList size={17} />}
          tone="deep"
        />
        <StatCard
          label={bi('میانگین مبلغ سفارش', 'Average order value')}
          value={formatCurrency(avgOrder, locale)}
          hint={bi('پس از کسر لغو‌شده‌ها', 'excluding cancelled orders')}
          icon={<Banknote size={17} />}
          tone="warning"
        />
        <StatCard
          label={bi('سهم فروش از کانال‌ها', 'Revenue by channel')}
          value={channelTop.key}
          hint={bi(`بیشترین مبلغ در بازه: ${formatCurrency(channelTop.value, locale)}`, `top channel value: ${formatCurrency(channelTop.value, locale)}`)}
          icon={<Building2 size={17} />}
          tone="steel"
        />
        <StatCard
          label={bi('مشتریان فعال', 'Active companies')}
          value={formatNumber(kpi.companies, locale)}
          hint={bi(`${formatNumber(kpi.products, locale)} محصول فعال در کاتالوگ`, `${formatNumber(kpi.products, locale)} active SKUs`)}
          icon={<Building2 size={17} />}
          tone="primary"
        />
        <StatCard
          label={bi('هشدار موجودی', 'Stock alerts')}
          value={formatNumber(kpi.stockAlerts, locale)}
          hint={bi('زیر نقطهٔ سفارش', 'below reorder point')}
          icon={<AlertTriangle size={17} />}
          tone={kpi.stockAlerts ? 'danger' : 'primary'}
        />
      </div>

      <p className="mt-3 text-[11px] leading-5 text-white/35">{rangeNote}</p>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-extrabold">{bi('گردش در برابر حجم کار', 'Revenue against workload')}</h2>
              <p className="mt-1 text-[11.5px] text-white/40">{bi('ستون: گردش (میلیارد تومان) · خط: تعداد سفارش و استعلام', 'bars: turnover (bn Toman) · lines: orders and RFQs')}</p>
            </div>
            <Badge tone="primary">{bi('سری شش‌ماه', 'six-month series')}</Badge>
          </div>
          <div className="h-[290px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={trend} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="opsRev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="rgb(var(--primary))" stopOpacity={0.45} />
                    <stop offset="100%" stopColor="rgb(var(--primary))" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.3)" vertical={false} />
                <XAxis dataKey="month" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="left" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} width={42} />
                <YAxis yAxisId="right" orientation="right" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} width={34} />
                <Tooltip
                  contentStyle={{
                    background: 'rgb(var(--surface-deep))',
                    border: '1px solid rgb(var(--border) / 0.6)',
                    borderRadius: 14,
                    fontSize: 12,
                    color: 'rgb(var(--text-primary))'
                  }}
                />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 11, color: 'rgb(var(--text-secondary) / 0.9)' }} />
                <Area yAxisId="left" type="monotone" dataKey="revenue" name={bi('گردش', 'Turnover')} stroke="rgb(var(--primary))" strokeWidth={2.2} fill="url(#opsRev)" />
                <Line yAxisId="right" type="monotone" dataKey="orders" name={bi('سفارش', 'Orders')} stroke="rgb(var(--steel))" strokeWidth={2} dot={{ r: 2.6 }} />
                <Line yAxisId="right" type="monotone" dataKey="rfqs" name={bi('استعلام', 'RFQs')} stroke="rgb(var(--warning))" strokeWidth={2} strokeDasharray="4 3" dot={{ r: 2.6 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold">{bi('قیف استعلام', 'RFQ funnel')}</h2>
          <p className="mt-1 text-[11.5px] text-white/40">{bi('رسش‌های امروزِ پایگاه، مرحله به مرحله', 'current RFQ backlog, stage by stage')}</p>
          <div className="mt-4 space-y-3">
            {funnel.map((s, i) => (
              <div key={s.key}>
                <div className="flex items-baseline justify-between text-[11.5px]">
                  <span className="font-semibold text-white/70">{s.label}</span>
                  <span className="display-num text-white/45">
                    {formatNumber(s.reach, locale)} {bi('پرونده', 'cases')}
                  </span>
                </div>
                <div className="mt-1.5 h-7 overflow-hidden rounded-xl bg-white/[0.05]">
                  <div
                    className="flex h-full items-center rounded-xl px-2 text-[10.5px] font-bold text-on-primary transition-[width] duration-500"
                    style={{ width: `${s.width}%`, background: PIE_TONES[i % PIE_TONES.length] }}
                  >
                    {s.width > 18 ? `${formatNumber(s.reach, locale)}` : ''}
                  </div>
                </div>
                {i > 0 ? (
                  <p className="mt-1 text-[10.5px] text-white/35">
                    {bi('گذار از مرحلهٔ قبل', 'step-through rate')}: <span className="display-num font-bold text-primary/80">{formatNumber(s.stepPct, locale)}٪</span>
                  </p>
                ) : null}
              </div>
            ))}
          </div>
          <p className="mt-3 text-[10.5px] leading-5 text-white/30">
            {bi('«رسش» یعنی استعلامی که حداقل تا آن مرحله پیش رفته؛ رد شده‌ها و بسته‌شده‌ها در مراحل اولیه شمرده می‌شوند.', 'Reach counts RFQs that progressed at least to that stage; rejected and closed stay in earlier stages.')}
          </p>
        </Card>
      </div>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <Card className="p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold">{bi('سهم خانواده‌ها', 'Family share')}</h2>
          <p className="mt-1 text-[11.5px] text-white/40">{bi('سرجُفت برنامهٔ فروش، درصد', 'planned sales mix, percent')}</p>
          <div className="mt-2 h-[210px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={FAMILY_SHARE.map((f) => ({ name: f.label, value: f.value }))} dataKey="value" nameKey="name" innerRadius={50} outerRadius={76} paddingAngle={3} stroke="none">
                  {FAMILY_SHARE.map((_, i) => (
                    <Cell key={i} fill={PIE_TONES[i % PIE_TONES.length]} />
                  ))}
                </Pie>
                <Legend iconType="circle" wrapperStyle={{ fontSize: 10.5, color: 'rgb(var(--text-secondary) / 0.9)' }} />
                <Tooltip
                  contentStyle={{ background: 'rgb(var(--surface-deep))', border: '1px solid rgb(var(--border) / 0.6)', borderRadius: 14, fontSize: 12, color: 'rgb(var(--text-primary))' }}
                  formatter={(v) => [`${v}٪`, '']}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-extrabold">{bi('گردش به تفکیک خانواده', 'Turnover by family')}</h2>
              <p className="mt-1 text-[11.5px] text-white/40">{bi('خطوط سفارش × قیمت کاتالوگ، میلیون تومان', 'order lines × catalog price, M Toman')}</p>
            </div>
            <Badge tone="muted">{bi(RANGE_LABEL[range][0], RANGE_LABEL[range][1])}</Badge>
          </div>
          {!categoryRevenue.some((c) => c.amount > 0) ? (
            <div className="mt-4">
              <EmptyState icon={<TrendingUp size={20} />} title={bi('در این بازه فروشی ثبت نشده', 'No sales in this window')} description={bi('بازه را روی ۶ ماه بگذارید تا داده نمایش داده شود.', 'Switch to 6 months to see data.')} />
            </div>
          ) : (
            <div className="mt-2 h-[210px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={categoryRevenue} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.3)" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 10 }} axisLine={false} tickLine={false} interval={0} />
                  <YAxis tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 10.5 }} axisLine={false} tickLine={false} width={44} />
                  <Tooltip
                    cursor={{ fill: 'rgb(var(--primary) / 0.08)' }}
                    contentStyle={{ background: 'rgb(var(--surface-deep))', border: '1px solid rgb(var(--border) / 0.6)', borderRadius: 14, fontSize: 12, color: 'rgb(var(--text-primary))' }}
                    formatter={(v) => [`${v} م.ت`, bi('گردش', 'Turnover')]}
                  />
                  <Bar dataKey="amount" radius={[8, 8, 0, 0]} fill="rgb(var(--primary))" maxBarSize={38} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Card className="p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold">{bi('وضعیت سفارش‌ها', 'Order status mix')}</h2>
          <p className="mt-1 text-[11.5px] text-white/40">{bi('تعداد پرونده در هر وضعیت', 'cases per status')}</p>
          {statusDist.length ? (
            <ul className="mt-3 space-y-2.5">
              {statusDist.map((s) => {
                const pctOf = Math.round((s.count / Math.max(1, windowOrders.length)) * 100);
                return (
                  <li key={s.status}>
                    <div className="flex items-center justify-between text-[11.5px]">
                      <Badge tone={STATUS_TONE[s.status] ?? 'muted'}>{ORDER_STATUS_LABEL[s.status] ?? s.status}</Badge>
                      <span className="display-num text-white/50">
                        {formatNumber(s.count, locale)} · {formatNumber(pctOf, locale)}٪
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                      <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${pctOf}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="mt-4">
              <EmptyState icon={<PackageCheck size={20} />} title={bi('بی‌داده در این بازه', 'No orders in range')} />
            </div>
          )}
          <div className="mt-4 h-[150px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trend} margin={{ top: 4, right: 8, left: -26, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.25)" vertical={false} />
                <XAxis dataKey="month" tick={{ fill: 'rgb(var(--text-secondary) / 0.6)', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fill: 'rgb(var(--text-secondary) / 0.6)', fontSize: 10 }} axisLine={false} tickLine={false} width={40} />
                <Tooltip
                  cursor={{ fill: 'rgb(var(--primary) / 0.07)' }}
                  contentStyle={{ background: 'rgb(var(--surface-deep))', border: '1px solid rgb(var(--border) / 0.6)', borderRadius: 14, fontSize: 12, color: 'rgb(var(--text-primary))' }}
                  formatter={(v) => [`${v}٪`, bi('تحویل به‌موقع', 'on time')]}
                />
                <Bar dataKey="onTime" name={bi('تحویل به‌موقع', 'on time')} radius={[6, 6, 0, 0]} fill="rgb(var(--steel))" maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <MapPin size={15} className="text-primary" />
            <h2 className="text-[15px] font-extrabold">{bi('جغرافیای فروش', 'Sales geography')}</h2>
          </div>
          <p className="mt-1 text-[11.5px] text-white/40">{bi('بر پایهٔ شهر شرکت خریدار — نقشه نداریم، جدول نواردار کافی است', 'by buyer city — no map library, so a bar table')}</p>
          {geoRows.length ? (
            <div className="rail mt-3">
              <table className="w-full min-w-[520px] text-start text-[12px]">
                <thead>
                  <tr className="border-b border-white/10 text-[10.5px] uppercase tracking-wide text-white/35">
                    <th className="pb-2 text-start font-semibold">{bi('شهر', 'City')}</th>
                    <th className="pb-2 text-start font-semibold">{bi('سهم', 'Share')}</th>
                    <th className="pb-2 text-end font-semibold">{bi('سفارش', 'Orders')}</th>
                    <th className="pb-2 text-end font-semibold">{bi('گردش', 'Turnover')}</th>
                  </tr>
                </thead>
                <tbody>
                  {geoRows.map((r) => (
                    <tr key={r.city} className="border-b border-white/[0.05] last:border-0">
                      <td className="py-2.5 font-semibold text-white/75">{r.city}</td>
                      <td className="py-2.5">
                        <div className="h-2 w-full max-w-[160px] overflow-hidden rounded-full bg-white/[0.07]">
                          <div className="h-full rounded-full bg-gradient-to-l from-primary to-secondary" style={{ width: `${r.width}%` }} />
                        </div>
                      </td>
                      <td className="display-num py-2.5 text-end text-white/55">{formatNumber(r.orders, locale)}</td>
                      <td className="display-num py-2.5 text-end font-bold text-primary">{formatCurrency(r.total, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="mt-4">
              <EmptyState icon={<MapPin size={20} />} title={bi('فروشی در این بازه نیست', 'No sales in this window')} />
            </div>
          )}

          <div className="mt-5 flex items-center gap-2">
            <Building2 size={15} className="text-steel" />
            <h3 className="text-[13.5px] font-extrabold">{bi('شرکت‌های برتر', 'Top companies')}</h3>
          </div>
          {companyRows.length ? (
            <ol className="mt-2.5 space-y-2">
              {companyRows.map((c, i) => (
                <li key={c.id} className="surface-soft flex items-center gap-3 p-3">
                  <span className="display-num inline-flex size-7 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-[11px] font-bold text-primary">
                    {formatNumber(i + 1, locale)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link to={`/ops/customers/${c.id}`} className="block truncate text-[12.5px] font-bold hover:text-primary">
                      {c.name}
                    </Link>
                    <p className="mt-0.5 text-[10.5px] text-white/40">
                      {c.city} · {bi('سطح', 'tier')} {c.tier} · {formatNumber(c.orders, locale)} {bi('سفارش', 'orders')}
                    </p>
                  </div>
                  <span className="display-num shrink-0 text-[12px] font-extrabold">{formatCurrency(c.total, locale)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-2 text-[11.5px] text-white/40">{bi('داده‌ای در این بازه نیست.', 'No data in this window.')}</p>
          )}
        </Card>
      </div>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <Tabs
            className="mb-4"
            value={tab}
            onChange={(k) => setTab(k as 'best' | 'weak')}
            tabs={[
              { key: 'best', label: bi('پرفروش‌ترین‌ها', 'Best sellers'), count: productRows.best.length },
              { key: 'weak', label: bi('کم‌حاشیه‌ترین‌ها', 'Thinnest margin'), count: productRows.weak.length }
            ]}
          />
          {(() => {
            const rows = tab === 'best' ? productRows.best : productRows.weak;
            if (!rows.length) return <EmptyState icon={<TrendingUp size={20} />} title={bi('محصولی در این بازه فروخته نشده', 'Nothing sold in this window')} />;
            return (
              <>
                <div className="rail hidden sm:block">
                  <table className="w-full min-w-[560px] text-[12px]">
                    <thead>
                      <tr className="border-b border-white/10 text-[10.5px] uppercase tracking-wide text-white/35">
                        <th className="pb-2 text-start font-semibold">{bi('محصول', 'Product')}</th>
                        <th className="pb-2 text-end font-semibold">{bi('تعداد', 'Units')}</th>
                        <th className="pb-2 text-end font-semibold">{bi('گردش', 'Revenue')}</th>
                        <th className="pb-2 text-end font-semibold">{bi('حاشیه', 'Margin')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.code} className="border-b border-white/[0.05] last:border-0">
                          <td className="py-2.5">
                            <Link to={`/ops/products/${r.code}`} className="font-semibold hover:text-primary">{r.nameFa}</Link>
                            <p className="mt-0.5 font-mono text-[10px] text-white/35">{r.code} · {r.family}</p>
                          </td>
                          <td className="display-num py-2.5 text-end text-white/65">
                            {formatNumber(r.units, locale)} <span className="text-[10px] text-white/35">{r.unit}</span>
                          </td>
                          <td className="display-num py-2.5 text-end font-bold">{formatCurrency(r.revenue, locale)}</td>
                          <td className={`display-num py-2.5 text-end font-bold ${(r.marginPct ?? 0) < 30 ? 'text-warning' : 'text-success'}`}>
                            {r.marginPct === null ? '—' : `${formatNumber(r.marginPct, locale)}٪`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="space-y-2.5 sm:hidden">
                  {rows.map((r) => (
                    <li key={r.code} className="surface-soft p-3">
                      <p className="text-[12.5px] font-bold">{r.nameFa}</p>
                      <p className="mt-0.5 font-mono text-[10px] text-white/35">{r.code}</p>
                      <div className="mt-2 flex items-center justify-between text-[11.5px]">
                        <span className="text-white/50">{formatNumber(r.units, locale)} {r.unit}</span>
                        <span className="display-num font-bold text-primary">{formatCurrency(r.revenue, locale)}</span>
                        <span className="display-num font-bold text-success">{r.marginPct === null ? '—' : `${formatNumber(r.marginPct, locale)}٪`}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            );
          })()}
          <p className="mt-3 text-[10.5px] leading-5 text-white/30">
            {bi('حاشیه از اختلاف قیمت فروش و نرخ تمام‌شدهٔ واحد در کاتالوگ محاسبه می‌شود؛ خطوط بدون قیمت (استعلامی) حذف می‌شوند.', 'Margin uses catalog price minus unit cost; quote-only lines are excluded.')}
          </p>
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <AlertTriangle size={15} className="text-warning" />
            <h2 className="text-[15px] font-extrabold">{bi('موجودی در معرض کسری', 'Stock at risk')}</h2>
          </div>
          <p className="mt-1 text-[11.5px] text-white/40">{bi('آزاد = موجودی − رزرو، کمتر از حداقل', 'free = stock − reserved, below minimum')}</p>
          {alerts.length ? (
            <ul className="mt-3 space-y-2">
              {alerts.map((p) => {
                const free = p.stockQty - p.reservedQty;
                const ratio = p.minStock ? Math.min(100, Math.round((free / p.minStock) * 100)) : 0;
                return (
                  <li key={p.code} className="surface-soft p-3">
                    <div className="flex items-center justify-between gap-2">
                      <Link to={`/ops/stock`} className="truncate text-[12.5px] font-bold hover:text-primary">{p.nameFa}</Link>
                      <Badge tone={ratio < 50 ? 'danger' : 'warning'}>{formatNumber(free, locale)} / {formatNumber(p.minStock, locale)}</Badge>
                    </div>
                    <p className="mt-0.5 font-mono text-[10px] text-white/35">{p.code} · {p.warehouse}</p>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                      <div className={`h-full rounded-full ${ratio < 50 ? 'bg-danger' : 'bg-warning'}`} style={{ width: `${Math.max(4, ratio)}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="mt-4">
              <EmptyState icon={<PackageCheck size={20} />} title={bi('همه موجودی بالای حداقل است', 'All stock above minimum')} />
            </div>
          )}
          <Link to="/ops/stock" className="mt-3 inline-block text-[11.5px] font-semibold text-primary hover:underline">
            {bi('رفتن به انبار', 'Open warehouse desk')}
          </Link>
        </Card>
      </div>

      <p className="mt-4 text-[10.5px] leading-5 text-white/30">
        {bi(
          'منبع داده: رکوردهای داخلی همین نسخه (سفارش‌ها، استعلام‌ها، محصولات، شرکت‌ها) به‌علاوهٔ سری ماهانهٔ شش‌ماه. هیچ اتصال انبارداری یا سامانهٔ BI برقرار نیست و اعداد پس از بازنشانی نمونه به حالت اول برمی‌گردند. آخرین رویداد داده: ',
          'Data source: this build’s local records (orders, RFQs, products, companies) plus the six-month monthly series. No warehouse or BI connection exists; resetting the demo restores these numbers. Latest data event: '
        )}
        {formatDate(new Date(SNAPSHOT_END).toISOString(), locale)}
      </p>
    </div>
  );
}
