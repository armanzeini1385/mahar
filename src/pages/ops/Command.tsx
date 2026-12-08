import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
  ArrowLeft,
  Banknote,
  Boxes,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  Gauge,
  Headset,
  Plus,
  RefreshCw,
  Settings2,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Truck,
  Users,
  XOctagon
} from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  StatCard,
  Textarea
} from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import {
  STAFF_ROLES,
  ROLE_LABEL_FA,
  activeProducts,
  can,
  currentUser,
  companyById,
  lowStock,
  opsKpis,
  openTickets,
  productByCode,
  staffHome,
  userById
} from '@/lib/mahar';
import { CITIES, DELIVERY_METHODS, ORDER_STATUS_LABEL, PROJECT_TYPES, RFQ_STAGES, RFQ_STATUS_LABEL } from '@/data/mahar/catalog';
import { FAMILY_SHARE, KPI_SERIES } from '@/data/mahar/seed';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { relativeTime } from '@/lib/utils';
import { useBi, useLocale } from '@/lib/bi';
import type { RfqItem, RfqStatus } from '@/types/mahar';

const PIE_TONES = ['rgb(var(--primary))', 'rgb(var(--steel))', 'rgb(var(--warning))', 'rgb(var(--success))', 'rgb(var(--secondary))'];
const TOOLTIP_STYLE = {
  background: 'rgb(var(--surface-deep))',
  border: '1px solid rgb(var(--border) / 0.6)',
  borderRadius: 14,
  fontSize: 12,
  color: 'rgb(var(--text-primary))'
};
const STALL_HOURS = 48;

const FUNNEL_STEPS: { key: RfqStatus; labelFa: string; labelEn: string }[] = [
  { key: 'new', labelFa: 'جدید', labelEn: 'New' },
  { key: 'review', labelFa: 'بررسی فنی', labelEn: 'In review' },
  { key: 'quoted', labelFa: 'پیش‌فاکتور', labelEn: 'Quoted' },
  { key: 'accepted', labelFa: 'تأیید خریدار', labelEn: 'Accepted' },
  { key: 'ordered', labelFa: 'سفارش‌شده', labelEn: 'Ordered' }
];

interface ActionRow {
  key: string;
  group: 'rfq' | 'order' | 'stock' | 'invoice' | 'ticket';
  title: string;
  meta: string;
  hint: string;
  href: string;
  tone: 'danger' | 'warning' | 'primary' | 'steel';
  urgent: boolean;
}

export default function OpsCommand() {
  const bi = useBi();
  const locale = useLocale();
  const navigate = useNavigate();
  const db = useMahar();
  const toast = useUi((s) => s.toast);

  const { assignRfq, submitRfq, setRfqStatus, logAutomation, notify, updateSettings } = useMahar();

  const me = currentUser(db);
  const role = me?.role;
  const canTriage = can(role, 'rfq.triage');
  const canAutomation = can(role, 'automation.run');
  const canSettings = can(role, 'settings.edit');

  const kpi = useMemo(() => opsKpis(db), [db]);
  const staff = useMemo(() => db.users.filter((u) => STAFF_ROLES.includes(u.role) && u.status === 'active'), [db]);
  const openRfqs = useMemo(() => db.rfqs.filter((r) => !['closed', 'rejected', 'ordered'].includes(r.status)), [db]);
  const unassigned = useMemo(() => openRfqs.filter((r) => !r.assignedTo), [db, openRfqs]);
  const awaitingQuote = useMemo(() => openRfqs.filter((r) => !r.quote), [openRfqs]);
  const low = useMemo(() => lowStock(db), [db]);
  const tickets = useMemo(() => openTickets(db), [db]);
  const stuckOrders = useMemo(
    () =>
      db.orders
        .filter((o) => ['confirmed', 'picking', 'loading'].includes(o.status))
        .map((o) => {
          const last = o.events[o.events.length - 1]?.at ?? o.createdAt;
          return { order: o, stalledH: Math.round((Date.now() - new Date(last).getTime()) / 36e5) };
        })
        .filter((x) => x.stalledH >= STALL_HOURS),
    [db]
  );
  const overdueInvoices = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return db.invoices.filter((i) => i.status === 'issued' && i.dueAt.slice(0, 10) < today);
  }, [db]);

  /* ── today's action queue ── */
  const queue = useMemo<ActionRow[]>(() => {
    const rows: ActionRow[] = [];
    unassigned.forEach((r) =>
      rows.push({
        key: `u-${r.id}`,
        group: 'rfq',
        title: bi(`استعلام بی‌کارشناس ${r.id}`, `Unassigned RFQ ${r.id}`),
        meta: `${r.projectName} — ${r.city}`,
        hint: bi(`ثبت‌شده ${relativeTime(r.createdAt, locale)}`, `opened ${relativeTime(r.createdAt, locale)}`),
        href: `/ops/rfq/${r.id}`,
        tone: r.priority === 'urgent' ? 'danger' : 'warning',
        urgent: r.priority === 'urgent'
      })
    );
    awaitingQuote.forEach((r) =>
      rows.push({
        key: `q-${r.id}`,
        group: 'rfq',
        title: bi(`${r.id} در انتظار پیش‌فاکتور`, `${r.id} awaiting a quote`),
        meta: `${r.projectName} — ${formatNumber(r.items.length, locale)} ${bi('قلم', 'lines')}`,
        hint: bi(`وضعیت: ${RFQ_STATUS_LABEL[r.status]} · ${rfqAge(r.updatedAt)} ساعت بی‌پاسخ`, `status ${RFQ_STATUS_LABEL[r.status]} · ${rfqAge(r.updatedAt)}h idle`),
        href: `/ops/rfq/${r.id}`,
        tone: r.priority === 'urgent' ? 'danger' : 'primary',
        urgent: r.priority === 'urgent'
      })
    );
    stuckOrders.forEach(({ order, stalledH }) =>
      rows.push({
        key: `s-${order.id}`,
        group: 'order',
        title: bi(`سفارش ${order.id} معطل در «${ORDER_STATUS_LABEL[order.status]}»`, `Order ${order.id} stuck at "${ORDER_STATUS_LABEL[order.status]}"`),
        meta: `${companyById(db, order.companyId)?.name ?? order.companyId} — ${formatNumber(order.lines.length, locale)} ${bi('قلم', 'lines')}`,
        hint: bi(`${formatNumber(stalledH, locale)} ساعت از آخرین رویداد`, `${formatNumber(stalledH, locale)}h since last event`),
        href: `/ops/orders/${order.id}`,
        tone: stalledH > STALL_HOURS * 2 ? 'danger' : 'warning',
        urgent: order.deliveryDate.slice(0, 10) <= new Date().toISOString().slice(0, 10)
      })
    );
    low.forEach((p) =>
      rows.push({
        key: `k-${p.code}`,
        group: 'stock',
        title: bi(`موجودی ${p.code} زیر نقطهٔ سفارش`, `${p.code} below reorder point`),
        meta: `${p.nameFa} — ${p.warehouse}`,
        hint: bi(`${formatNumber(p.stockQty - p.reservedQty, locale)} ${p.unit} آزاد / حداقل ${formatNumber(p.minStock, locale)}`, `${formatNumber(p.stockQty - p.reservedQty, locale)} ${p.unit} free / min ${formatNumber(p.minStock, locale)}`),
        href: '/ops/stock',
        tone: p.stockQty - p.reservedQty <= 0 ? 'danger' : 'warning',
        urgent: p.stockQty - p.reservedQty <= 0
      })
    );
    overdueInvoices.forEach((i) =>
      rows.push({
        key: `i-${i.id}`,
        group: 'invoice',
        title: bi(`فاکتور ${i.id} سررسید گذشته`, `Invoice ${i.id} overdue`),
        meta: `${companyById(db, i.companyId)?.name ?? i.companyId} — ${formatCurrency(i.total, locale)}`,
        hint: bi(`سررسید ${formatDate(i.dueAt, locale)}`, `due ${formatDate(i.dueAt, locale)}`),
        href: '/ops/finance',
        tone: 'danger',
        urgent: true
      })
    );
    tickets.forEach((t) =>
      rows.push({
        key: `t-${t.id}`,
        group: 'ticket',
        title: bi(`تیکت ${t.id} — ${t.subject}`, `Ticket ${t.id} — ${t.subject}`),
        meta: `${companyById(db, t.companyId)?.name ?? t.companyId}`,
        hint: bi(`${t.status === 'open' ? 'بی‌پاسخ' : 'در انتظار مشتری'} · ${relativeTime(t.updatedAt, locale)}`, `${t.status} · ${relativeTime(t.updatedAt, locale)}`),
        href: `/ops/support?ticket=${t.id}`,
        tone: t.priority === 'high' ? 'danger' : 'steel',
        urgent: t.priority === 'high'
      })
    );
    return rows.sort((a, b) => Number(b.urgent) - Number(a.urgent)).slice(0, 12);
  }, [unassigned, awaitingQuote, stuckOrders, low, overdueInvoices, tickets, db, bi, locale]);

  const queueGroups: { key: ActionRow['group']; label: string; icon: typeof ClipboardList }[] = [
    { key: 'rfq', label: bi('استعلام', 'RFQ'), icon: ClipboardList },
    { key: 'order', label: bi('سفارش', 'Order'), icon: Truck },
    { key: 'stock', label: bi('انبار', 'Stock'), icon: Boxes },
    { key: 'invoice', label: bi('مالی', 'Finance'), icon: FileText },
    { key: 'ticket', label: bi('پشتیبانی', 'Support'), icon: Headset }
  ];

  /* ── workload split ── */
  const load = useMemo(
    () =>
      staff
        .map((u) => {
          const rfqs = openRfqs.filter((r) => r.assignedTo === u.id);
          const own = tickets.filter((t) => t.assignedTo === u.id);
          const value = rfqs.reduce((s, r) => s + (r.quote?.lines.reduce((a, l) => a + l.qty * l.unitPrice, 0) ?? 0), 0);
          return { user: u, rfqs: rfqs.length, tickets: own.length, value, triage: can(u.role, 'rfq.triage') };
        })
        .sort((a, b) => b.rfqs + b.tickets - (a.rfqs + a.tickets)),
    [staff, openRfqs, tickets]
  );
  const maxLoad = Math.max(1, ...load.map((l) => l.rfqs + l.tickets));

  /* ── charts ── */
  const trend = useMemo(
    () => KPI_SERIES.map((m) => ({ month: m.month, revenue: Math.round(m.revenue / 1_000_000), orders: m.orders, rfqs: m.rfqs })),
    []
  );
  const funnel = useMemo(() => {
    const counts = FUNNEL_STEPS.map((s) => ({ ...s, count: db.rfqs.filter((r) => r.status === s.key).length }));
    const top = Math.max(1, ...counts.map((c) => c.count));
    return counts.map((c) => ({ ...c, width: Math.round((c.count / top) * 100) }));
  }, [db]);
  const sourceMix = useMemo(() => {
    const buckets: { key: 'catalog' | 'rfq' | 'sales'; label: string }[] = [
      { key: 'catalog', label: bi('سبد خرید', 'Cart') },
      { key: 'rfq', label: bi('استعلام', 'RFQ') },
      { key: 'sales', label: bi('فروش مستقیم', 'Sales') }
    ];
    return buckets
      .map((b) => ({ name: b.label, value: db.orders.filter((o) => o.source === b.key).length }))
      .filter((d) => d.value > 0);
  }, [db, bi]);
  const topCompanies = useMemo(() => [...db.companies].sort((a, b) => b.lifetimeValue - a.lifetimeValue).slice(0, 5), [db]);
  const topCompanyMax = Math.max(1, ...topCompanies.map((c) => c.lifetimeValue));

  /* ── manual RFQ intake ── */
  const catalog = useMemo(() => activeProducts(db), [db]);
  const [intake, setIntake] = useState(false);
  const [form, setForm] = useState({
    projectName: '',
    company: '',
    projectType: PROJECT_TYPES[0],
    city: CITIES[0],
    stage: RFQ_STAGES[2],
    delivery: DELIVERY_METHODS[0],
    areaM2: 500,
    floors: 1,
    when: new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10),
    ref: '',
    address: '',
    brief: '',
    priority: 'normal' as 'normal' | 'urgent'
  });
  const [rows, setRows] = useState<RfqItem[]>([{ code: 'J-02', qty: 100, note: '' }]);

  const submitIntake = () => {
    const items = rows.filter((r) => r.code && r.qty > 0);
    if (!form.projectName.trim() || !items.length) {
      toast(bi('نام پروژه و حداقل یک قلم لازم است', 'Project name and one line are required'), 'error');
      return;
    }
    const created = submitRfq({
      projectName: form.projectName.trim(),
      projectType: form.projectType,
      city: form.city,
      stage: form.stage,
      areaM2: Number(form.areaM2) || 0,
      floors: Number(form.floors) || 1,
      brief: [form.brief.trim(), form.company.trim() && bi(`کارفرما: ${form.company.trim()}`, `Client: ${form.company.trim()}`)].filter(Boolean).join(' — '),
      items,
      itemNote: '',
      delivery: form.delivery,
      when: form.when,
      ref: form.ref.trim(),
      address: form.address.trim(),
      attachment: '',
      priority: form.priority
    });
    if (!created) {
      toast(bi('ثبت استعلام ناموفق بود', 'Could not create the RFQ'), 'error');
      return;
    }
    setIntake(false);
    toast(bi(`استعلام ${created.id} ثبت شد`, `RFQ ${created.id} logged`), 'success');
    navigate(`/ops/rfq/${created.id}`);
  };

  const runAutoTriage = () => {
    if (!canAutomation) return;
    const pending = unassigned.length ? unassigned : openRfqs.filter((r) => r.status === 'new');
    if (!pending.length) {
      toast(bi('صف triage خالی است', 'Nothing to triage'), 'info');
      return;
    }
    const pool = load.filter((l) => l.triage);
    if (!pool.length) {
      toast(bi('کارشناس واجد ارجاع یافت نشد', 'No staff with triage rights'), 'error');
      return;
    }
    let assigned = 0;
    pending.slice(0, 6).forEach((r, idx) => {
      const pick = pool.reduce((best, cur) => (cur.rfqs + cur.tickets < best.rfqs + best.tickets ? cur : best), pool[idx % pool.length]);
      assignRfq(r.id, pick.user.id);
      assigned += 1;
    });
    logAutomation({
      workflow: 'RFQ triage',
      slug: 'rfq-triage',
      status: 'success',
      durationMs: 120 + assigned * 45,
      items: assigned,
      detail: bi(`ارجاع ${assigned} استعلام به کم‌بارترین کارشناسان`, `${assigned} RFQs routed to the least loaded specialists`)
    });
    notify('sales', {
      kind: 'rfq',
      titleFa: bi('ارجاع خودکار انجام شد', 'Auto-triage finished'),
      bodyFa: bi(`${assigned} استعلام به کارشناسان تخصیص یافت`, `${assigned} RFQs were assigned`),
      link: '/ops/rfq',
      tone: 'info'
    });
    toast(bi(`${assigned} استعلام ارجاع شد`, `${assigned} RFQs assigned`), 'success');
  };

  const quickReview = (id: string) => {
    if (!canTriage) return;
    setRfqStatus(id, 'review');
    toast(bi(`${id} به بررسی فنی رفت`, `${id} moved to technical review`), 'info');
  };

  return (
    <div>
      <PageHeader
        eyebrow={bi('کنسول عملیات — مهار', 'MAHAR operations console')}
        title={bi('فرمان عملیات', 'Command center')}
        subtitle={bi(
          `${me?.nameFa ?? '—'} · ${role ? ROLE_LABEL_FA[role] : ''} — ${db.settings.workingHours}`,
          `${me?.nameFa ?? '—'} · ${role ? ROLE_LABEL_FA[role] : ''} — ${db.settings.workingHours}`
        )}
        actions={
          <>
            <span className="chip">
              <Gauge size={12} /> {bi('نمای امروز', 'Today')}
            </span>
            <Link to="/ops/rfq">
              <Button variant="outline" size="sm">
                <ClipboardList size={15} /> {bi('صف استعلام', 'RFQ desk')}
              </Button>
            </Link>
            <Link to="/ops/orders">
              <Button variant="outline" size="sm">
                <Truck size={15} /> {bi('سفارش‌ها', 'Orders')}
              </Button>
            </Link>
            <Button
              size="sm"
              onClick={() => setIntake(true)}
              disabled={!canTriage}
              title={canTriage ? undefined : bi('نقش شما اجازهٔ ثبت استعلام دستی را ندارد', 'Your role cannot log RFQs')}
            >
              <Plus size={15} /> {bi('ثبت استعلام دستی', 'Log an RFQ')}
            </Button>
          </>
        }
      />

      {!canTriage ? (
        <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-warning/25 bg-warning/[0.05] px-4 py-3">
          <ShieldCheck size={16} className="mt-0.5 shrink-0 text-warning" />
          <p className="text-[11.5px] leading-6 text-white/60">
            {bi(
              `نقش «${role ? ROLE_LABEL_FA[role] : '—'}» مجوز triage و قیمت‌گذاری ندارد؛ اقدامات ارجاع و تغییر وضعیت غیرفعال نمایش داده می‌شوند.`,
              `The role "${role ?? '—'}" has no triage or quoting rights; assign and status actions are shown disabled.`
            )}
          </p>
        </div>
      ) : null}

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <StatCard
          label={bi('گردش مالی', 'Revenue')}
          value={formatCurrency(kpi.revenue, locale)}
          hint={bi(`${formatNumber(kpi.orderCount, locale)} سفارش — میانگین ${formatCurrency(Math.round(kpi.revenue / Math.max(1, kpi.orderCount)), locale)}`, `${formatNumber(kpi.orderCount, locale)} orders — avg ${formatCurrency(Math.round(kpi.revenue / Math.max(1, kpi.orderCount)), locale)}`)}
          icon={<Banknote size={17} />}
          tone="primary"
        />
        <StatCard
          label={bi('سفارش‌های باز', 'Open orders')}
          value={formatNumber(kpi.openOrders, locale)}
          hint={bi(`${stuckOrders.length} مورد معطل بیش از ${formatNumber(STALL_HOURS, locale)} ساعت`, `${stuckOrders.length} stalled over ${STALL_HOURS}h`)}
          icon={<Truck size={17} />}
          tone="steel"
        />
        <StatCard
          label={bi('در انتظار triage', 'Awaiting triage')}
          value={formatNumber(kpi.awaitingTriage, locale)}
          hint={bi(`${unassigned.length} استعلام بی‌کارشناس`, `${unassigned.length} without a specialist`)}
          icon={<ClipboardList size={17} />}
          tone="warning"
        />
        <StatCard
          label={bi('نرخ تبدیل RFQ→سفارش', 'RFQ → order rate')}
          value={`${formatNumber(kpi.conversion, locale)}٪`}
          hint={bi(`${formatNumber(kpi.quoted, locale)} پیش‌فاکتور باز`, `${formatNumber(kpi.quoted, locale)} quotes outstanding`)}
          icon={<RefreshCw size={17} />}
          tone="deep"
        />
        <StatCard
          label={bi('تیکت‌های باز', 'Open tickets')}
          value={formatNumber(kpi.tickets, locale)}
          hint={bi(`SLA پاسخ ${formatNumber(db.settings.responseSlaHours, locale)} ساعت`, `${db.settings.responseSlaHours}h response SLA`)}
          icon={<Headset size={17} />}
          tone="primary"
        />
        <StatCard
          label={bi('هشدار موجودی', 'Stock alerts')}
          value={formatNumber(kpi.stockAlerts, locale)}
          hint={bi(`از ${formatNumber(kpi.products, locale)} کالای فعال`, `of ${formatNumber(kpi.products, locale)} active SKUs`)}
          icon={<AlertTriangle size={17} />}
          tone={kpi.stockAlerts > 3 ? 'danger' : 'warning'}
        />
      </div>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-extrabold">{bi('روند فروش و تقاضا', 'Revenue and demand')}</h2>
              <p className="mt-1 text-[11.5px] text-white/40">{bi('میلیون تومان (محور راست) — تعداد (محور چپ)', 'Million Toman (right axis) — counts (left axis)')}</p>
            </div>
            <Badge tone="primary">
              <Clock size={11} /> {bi('۶ ماه اخیر', 'Last 6 months')}
            </Badge>
          </div>
          <div className="h-[286px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={trend} margin={{ top: 6, right: 6, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="opsRevenue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="rgb(var(--primary))" stopOpacity={0.48} />
                    <stop offset="100%" stopColor="rgb(var(--primary))" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.35)" vertical={false} />
                <XAxis dataKey="month" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="cnt" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} width={34} />
                <YAxis yAxisId="rev" orientation="right" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 11, color: 'rgb(var(--text-secondary) / 0.9)' }} />
                <Area yAxisId="rev" type="monotone" dataKey="revenue" stroke="rgb(var(--primary))" strokeWidth={2.2} fill="url(#opsRevenue)" name={bi('گردش مالی (م.ت)', 'Revenue (M)')} />
                <Line yAxisId="cnt" type="monotone" dataKey="rfqs" stroke="rgb(var(--warning))" strokeWidth={2} dot={{ r: 2.5 }} name={bi('استعلام', 'RFQs')} />
                <Line yAxisId="cnt" type="monotone" dataKey="orders" stroke="rgb(var(--steel))" strokeWidth={2} dot={{ r: 2.5 }} name={bi('سفارش', 'Orders')} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-extrabold">{bi('قیف استعلام‌ها', 'RFQ funnel')}</h2>
              <p className="mt-1 text-[11.5px] text-white/40">{bi('تعداد استعلام در هر وضعیت', 'Requests at each stage')}</p>
            </div>
            <Link to="/ops/rfq" className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-primary hover:underline">
              {bi('صف', 'Desk')} <ArrowLeft size={12} />
            </Link>
          </div>
          <ul className="mt-3.5 space-y-2">
            {funnel.map((f, i) => (
              <li key={f.key}>
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-white/55">{bi(f.labelFa, f.labelEn)}</span>
                  <span className="display-num font-bold">{formatNumber(f.count, locale)}</span>
                </div>
                <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className="h-full rounded-full transition-[width] duration-500"
                    style={{ width: `${Math.max(f.count ? 6 : 0, Math.round(f.width * 0.82))}%`, background: PIE_TONES[i % PIE_TONES.length] }}
                  />
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-3.5 h-[150px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={FAMILY_SHARE.map((f) => ({ name: f.label, value: f.value }))} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.3)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 9.5 }} axisLine={false} tickLine={false} interval={0} />
                <YAxis tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 10 }} axisLine={false} tickLine={false} width={40} />
                <Tooltip cursor={{ fill: 'rgb(var(--primary) / 0.08)' }} contentStyle={TOOLTIP_STYLE} formatter={(v) => [`${v}٪`, bi('سهم', 'Share')]} />
                <Bar dataKey="value" radius={[7, 7, 0, 0]} fill="rgb(var(--steel))" maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-[10.5px] text-white/35">{bi('سهم خانواده‌ها از تقاضای فروش (٪)', 'Demand share by equipment family (%)')}</p>
        </Card>
      </div>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-extrabold">{bi('امروز نیازمند اقدام', 'Needs action today')}</h2>
              <p className="mt-1 text-[11.5px] text-white/40">
                {bi(`${formatNumber(queue.length, locale)} مورد تجمیع‌شده از استعلام، سفارش، انبار، مالی و پشتیبانی`, `${queue.length} items across RFQ, orders, stock, finance and support`)}
              </p>
            </div>
            {canAutomation ? (
              <Button variant="steel" size="sm" onClick={runAutoTriage} disabled={!unassigned.length}>
                <Sparkles size={14} /> {bi('ارجاع خودکار', 'Auto-triage')}
              </Button>
            ) : (
              <Button variant="steel" size="sm" disabled title={bi('اجرای گردش کار برای نقش شما مسدود است', 'Automation is not available for your role')}>
                <Sparkles size={14} /> {bi('ارجاع خودکار', 'Auto-triage')}
              </Button>
            )}
          </div>

          {queue.length ? (
            <ul className="space-y-2">
              {queue.map((row) => {
                const meta = queueGroups.find((g) => g.key === row.group) ?? queueGroups[0];
                const pending = row.group === 'rfq' && row.key.startsWith('q-');
                return (
                  <li key={row.key} className="surface-soft flex flex-wrap items-center gap-3 p-3">
                    <span
                      className={`inline-flex size-10 shrink-0 items-center justify-center rounded-2xl border ${
                        row.tone === 'danger'
                          ? 'border-danger/25 bg-danger/10 text-danger'
                          : row.tone === 'warning'
                            ? 'border-warning/25 bg-warning/10 text-warning'
                            : row.tone === 'primary'
                              ? 'border-primary/25 bg-primary/10 text-primary'
                              : 'border-white/10 bg-white/[0.04] text-steel'
                      }`}
                    >
                      <meta.icon size={17} />
                    </span>
                    <div className="min-w-0 flex-1 basis-52">
                      <p className="truncate text-[12.5px] font-bold">{row.title}</p>
                      <p className="mt-0.5 truncate text-[11px] text-white/45">{row.meta}</p>
                      <p className="mt-0.5 text-[10.5px] text-white/30">{row.hint}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {pending ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => quickReview(row.href.split('/').pop() ?? '')}
                          disabled={!canTriage}
                          title={canTriage ? undefined : bi('مجوز triage ندارید', 'No triage capability')}
                        >
                          <CheckCircle2 size={13} /> {bi('بررسی', 'Review')}
                        </Button>
                      ) : null}
                      <Link to={row.href}>
                        <Button size="sm" variant="ghost">
                          {bi('بازکردن', 'Open')} <ArrowLeft size={13} />
                        </Button>
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              icon={<CheckCircle2 size={22} />}
              title={bi('صف اقدام خالی است', 'Nothing waiting')}
              description={bi('هیچ استعلام بی‌کارشناس، سفارش معطل یا فاکتور سررسیدشده‌ای نیست.', 'No unassigned RFQs, stalled orders or overdue invoices.')}
            />
          )}
        </Card>

        <div className="space-y-3.5">
          <Card className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-extrabold">{bi('تقسیم کار', 'Workload')}</h2>
                <p className="mt-1 text-[11.5px] text-white/40">
                  {bi(`${formatNumber(unassigned.length, locale)} استعلام در انتظار تخصیص`, `${unassigned.length} RFQs to allocate`)}
                </p>
              </div>
              <Users size={17} className="text-steel" />
            </div>
            <ul className="mt-3 space-y-2.5">
              {load.map((l) => (
                <li key={l.user.id} className="surface-soft p-2.5">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={l.user.nameFa} size={34} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-bold">{l.user.nameFa}</p>
                      <p className="truncate text-[10.5px] text-white/40">{l.user.titleFa}</p>
                    </div>
                    <div className="shrink-0 text-end">
                      <p className="display-num text-[12.5px] font-bold">
                        {formatNumber(l.rfqs, locale)}
                        <span className="text-white/30"> / {formatNumber(l.tickets, locale)}</span>
                      </p>
                      <p className="text-[9.5px] text-white/35">{bi('استعلام / تیکت', 'RFQ / ticket')}</p>
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                    <div className="h-full rounded-full bg-primary/80" style={{ width: `${Math.round(((l.rfqs + l.tickets) / maxLoad) * 100)}%` }} />
                  </div>
                  {canTriage ? (
                    <div className="mt-2">
                      <Select
                        value=""
                        disabled={!unassigned.length}
                        onChange={(e) => {
                          const rfqId = e.target.value;
                          if (!rfqId) return;
                          assignRfq(rfqId, l.user.id);
                          toast(bi(`${rfqId} به ${l.user.nameFa} ارجاع شد`, `${rfqId} assigned to ${l.user.nameFa}`), 'success');
                        }}
                        aria-label={bi('ارجاع سریع', 'Quick assign')}
                        className="!py-2 text-[11.5px]"
                      >
                        <option value="">
                          {unassigned.length ? bi('ارجاع استعلام بی‌کارشناس…', 'Assign an unassigned RFQ…') : bi('استعلام بی‌کارشناسی نیست', 'Nothing unassigned')}
                        </option>
                        {unassigned.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.id} — {r.city} · {r.projectName.slice(0, 24)}
                          </option>
                        ))}
                      </Select>
                    </div>
                  ) : (
                    <p className="mt-2 text-[10.5px] text-white/30">{bi('ارجاع برای نقش شما مسدود است', 'Assignment disabled for this role')}</p>
                  )}
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[15px] font-extrabold">{bi('وضعیت پلتفرم', 'Platform status')}</h2>
              <Settings2 size={17} className="text-steel" />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                <p className="text-[10.5px] text-white/40">{bi('اعتبار مالیات', 'VAT')}</p>
                <p className="display-num mt-1 text-[13.5px] font-bold">{formatNumber(Math.round(db.settings.vatRate * 100), locale)}٪</p>
              </div>
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                <p className="text-[10.5px] text-white/40">{bi('اعتبار پیش‌فاکتور', 'Quote validity')}</p>
                <p className="display-num mt-1 text-[13.5px] font-bold">{formatNumber(db.settings.quoteValidDays, locale)} {bi('روز', 'days')}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                <p className="text-[10.5px] text-white/40">{bi('حداقل سفارش', 'Min order')}</p>
                <p className="display-num mt-1 text-[13.5px] font-bold">{formatCurrency(db.settings.minOrderAmount, locale)}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                <p className="text-[10.5px] text-white/40">{bi('اعتبار درگیر', 'Credit in use')}</p>
                <p className="display-num mt-1 text-[13.5px] font-bold text-warning">{formatCurrency(kpi.creditOut, locale)}</p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
              <div>
                <p className="text-[11.5px] font-semibold">{bi('حالت نگهداری', 'Maintenance mode')}</p>
                <p className="text-[10.5px] text-white/35">{db.settings.maintenanceMode ? bi('فعال — پنل خریدار محدود است', 'On — buyer portal restricted') : bi('خاموش — بازار فعال است', 'Off — marketplace live')}</p>
              </div>
              <Button
                size="sm"
                variant={db.settings.maintenanceMode ? 'danger' : 'outline'}
                disabled={!canSettings}
                onClick={() => {
                  if (!canSettings) return;
                  const next = !db.settings.maintenanceMode;
                  updateSettings({ maintenanceMode: next });
                  toast(next ? bi('حالت نگهداری فعال شد', 'Maintenance mode enabled') : bi('حالت نگهداری خاموش شد', 'Maintenance mode off'), 'info');
                }}
                title={canSettings ? undefined : bi('تنظیمات پلتفرم فقط برای مدیر ارشد', 'Only the platform director can change settings')}
              >
                {db.settings.maintenanceMode ? bi('خاموش کردن', 'Turn off') : bi('فعال کردن', 'Turn on')}
              </Button>
            </div>
            {!canSettings ? (
              <p className="mt-2 flex items-center gap-1.5 text-[10.5px] text-white/30">
                <XOctagon size={12} /> {bi('برای تغییر، مجوز ویرایش تنظیمات لازم است', 'Editing needs the settings.write capability')}
              </p>
            ) : null}
            <p className="mt-2.5 text-[10.5px] text-white/35">
              {bi('مسیر پیشنهادی نقش شما: ', 'Suggested landing for your role: ')}
              <Link to={staffHome(role ?? 'buyer')} className="font-semibold text-primary hover:underline">
                {staffHome(role ?? 'buyer')}
              </Link>
            </p>
          </Card>
        </div>
      </div>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-extrabold">{bi('بازار — بالاترین ارزش lifetime', 'Market — top lifetime value')}</h2>
              <p className="mt-1 text-[11.5px] text-white/40">{bi('مجموع خرید هر شرکت', 'Total purchase value per company')}</p>
            </div>
            <Link to="/ops/customers" className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-primary hover:underline">
              {bi('مشتریان', 'Customers')} <ArrowLeft size={12} />
            </Link>
          </div>
          <ul className="space-y-2.5">
            {topCompanies.map((c) => (
              <li key={c.id}>
                <Link to={`/ops/customers/${c.id}`} className="block">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="truncate font-semibold">{c.name}</span>
                    <span className="display-num shrink-0 ps-2 text-[11.5px] text-primary">{formatCurrency(c.lifetimeValue, locale)}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                    <div className="h-full rounded-full bg-primary/70" style={{ width: `${Math.round((c.lifetimeValue / topCompanyMax) * 100)}%` }} />
                  </div>
                  <p className="mt-1 text-[10.5px] text-white/35">
                    {c.city} · {TIER_LABEL_FA[c.tier] ?? c.tier} · {bi('سفارش باز', 'open')} {formatNumber(c.activeOrders, locale)} ·{' '}
                    {bi('اعتبار مصرفی', 'credit used')} {formatNumber(Math.round((c.creditUsed / Math.max(1, c.creditLimit)) * 100), locale)}٪
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold">{bi('منبع سفارش‌ها', 'Order source mix')}</h2>
          <p className="mt-1 text-[11.5px] text-white/40">{bi('سبد خرید، استعلام، فروش مستقیم', 'Cart, RFQ, direct sales')}</p>
          {sourceMix.length ? (
            <div className="mt-2 h-[200px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={sourceMix} dataKey="value" nameKey="name" innerRadius={50} outerRadius={76} paddingAngle={3} stroke="none">
                    {sourceMix.map((_, i) => (
                      <Cell key={i} fill={PIE_TONES[i % PIE_TONES.length]} />
                    ))}
                  </Pie>
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 11, color: 'rgb(var(--text-secondary) / 0.9)' }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => [formatNumber(Number(v), locale), bi('سفارش', 'Orders')]} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="mt-4">
              <EmptyState icon={<ShoppingCart size={20} />} title={bi('سفارشی ثبت نشده', 'No orders yet')} />
            </div>
          )}
          <div className="mt-1 grid grid-cols-3 gap-2 text-center">
            {[
              { label: bi('کاتالوگ', 'Catalog'), value: db.orders.filter((o) => o.source === 'catalog').length },
              { label: bi('استعلام', 'RFQ'), value: db.orders.filter((o) => o.source === 'rfq').length },
              { label: bi('فروش', 'Sales'), value: db.orders.filter((o) => o.source === 'sales').length }
            ].map((s) => (
              <div key={s.label} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2.5">
                <p className="display-num text-[15px] font-extrabold">{formatNumber(s.value, locale)}</p>
                <p className="text-[10px] text-white/40">{s.label}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card className="mt-3.5 p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-extrabold">{bi('گزارش فعالیت اخیر', 'Recent audit trail')}</h2>
            <p className="mt-1 text-[11.5px] text-white/40">{bi('آخرین رویدادهای ثبت‌شده روی موجودی، استعلام و سفارش', 'Latest stock, RFQ and order mutations')}</p>
          </div>
          <Link to="/ops/audit" className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-primary hover:underline">
            {bi('همه', 'All')} <ArrowLeft size={12} />
          </Link>
        </div>
        {db.auditLogs.length ? (
          <ul className="divide-y divide-white/[0.06]">
            {db.auditLogs.slice(0, 8).map((a) => {
              const actor = userById(db, a.actorId);
              const target =
                a.entity === 'order'
                  ? `/ops/orders/${a.entityId}`
                  : a.entity === 'rfq'
                    ? `/ops/rfq/${a.entityId}`
                    : a.entity === 'product'
                      ? '/ops/stock'
                      : '/ops/audit';
              return (
                <li key={a.id} className="flex items-center gap-3 py-2.5">
                  {actor ? <Avatar name={actor.nameFa} size={32} /> : <span className="icon-tile size-8 text-white/40"><ShieldCheck size={14} /></span>}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-semibold">
                      <span className="font-mono text-[10.5px] text-white/40">{a.action}</span> · {a.detail || a.entityId}
                    </p>
                    <p className="mt-0.5 truncate text-[10.5px] text-white/35">
                      {actor?.nameFa ?? bi('سامانه', 'system')} — {a.entity} <span className="font-mono">{a.entityId}</span>
                      {a.entity === 'product' && productByCode(db, a.entityId) ? ` · ${productByCode(db, a.entityId)?.nameFa}` : ''}
                    </p>
                  </div>
                  <p className="shrink-0 text-[10.5px] text-white/30">{relativeTime(a.at, locale)}</p>
                  <Link to={target} className="shrink-0 text-[11px] font-semibold text-primary hover:underline">
                    {bi('برو', 'open')}
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={<ShieldCheck size={22} />} title={bi('رویدادی ثبت نشده', 'No audit rows yet')} />
        )}
      </Card>

      <Modal
        open={intake}
        onClose={() => setIntake(false)}
        wide
        title={bi('ثبت استعلام دستی', 'Log an RFQ by hand')}
        description={bi('برای مشتریانی که تلفنی یا در کارگاه درخواست می‌دهند. استعلام به نام حساب شما ثبت می‌شود؛ نام کارفرما را در یادداشت وارد کنید.', 'For phone and site requests. The record is owned by your account — enter the client name in the note field.')}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setIntake(false)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Button size="sm" onClick={submitIntake} disabled={!canTriage}>
              {bi('ثبت و ورود به کارت', 'Create and open')}
            </Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={bi('نام پروژه', 'Project name')} className="sm:col-span-2">
            <Input value={form.projectName} onChange={(e) => setForm({ ...form, projectName: e.target.value })} placeholder={bi('برج مسکونی — سقف طبقه هشتم', 'Residential tower — 8th floor slab')} />
          </Field>
          <Field label={bi('کارفرما / شرکت', 'Client company')}>
            <Input value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} placeholder={bi('مثلاً آجسا سازه', 'e.g. Ajsa Saze')} />
          </Field>
          <Field label={bi('شهر', 'City')}>
            <Select value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })}>
              {CITIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label={bi('نوع پروژه', 'Project type')}>
            <Select value={form.projectType} onChange={(e) => setForm({ ...form, projectType: e.target.value })}>
              {PROJECT_TYPES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label={bi('مرحلهٔ اجرا', 'Stage')}>
            <Select value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })}>
              {RFQ_STAGES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label={bi('متراژ سقف (m²)', 'Slab area (m²)')}>
            <Input type="number" min={0} value={form.areaM2} onChange={(e) => setForm({ ...form, areaM2: Number(e.target.value) })} />
          </Field>
          <Field label={bi('تعداد طبقات', 'Floors')}>
            <Input type="number" min={1} value={form.floors} onChange={(e) => setForm({ ...form, floors: Number(e.target.value) })} />
          </Field>
          <Field label={bi('روش حمل', 'Delivery')}>
            <Select value={form.delivery} onChange={(e) => setForm({ ...form, delivery: e.target.value })}>
              {DELIVERY_METHODS.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label={bi('تاریخ تحویل مورد انتظار', 'Requested delivery')}>
            <Input type="date" value={form.when} onChange={(e) => setForm({ ...form, when: e.target.value })} />
          </Field>
          <Field label={bi('ارجاع مشتری (شماره قرارداد/PO)', 'Customer reference')}>
            <Input value={form.ref} onChange={(e) => setForm({ ...form, ref: e.target.value })} placeholder="PO-۱۴۰۵-…" />
          </Field>
          <Field label={bi('آدرس کارگاه', 'Site address')}>
            <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </Field>
          <Field label={bi('اولویت', 'Priority')}>
            <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value === 'urgent' ? 'urgent' : 'normal' })}>
              <option value="normal">{bi('عادی', 'Normal')}</option>
              <option value="urgent">{bi('فوری', 'Urgent')}</option>
            </Select>
          </Field>
          <Field label={bi('توضیح فنی (کارفرما در یادداشت ثبت می‌شود)', 'Technical note')} className="sm:col-span-2">
            <Textarea value={form.brief} onChange={(e) => setForm({ ...form, brief: e.target.value })} className="min-h-20" />
          </Field>
        </div>

        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="label !mb-0">{bi('اقلام درخواستی', 'Requested lines')}</span>
            <Button size="sm" variant="outline" onClick={() => setRows([...rows, { code: catalog[0]?.code ?? 'J-01', qty: 50, note: '' }])}>
              <Plus size={13} /> {bi(' افزودن قلم', 'Add line')}
            </Button>
          </div>
          <ul className="space-y-2">
            {rows.map((r, i) => {
              const p = productByCode(db, r.code);
              return (
                <li key={i} className="surface-soft grid grid-cols-[minmax(0,1fr)_6rem_auto] items-center gap-2 p-2.5">
                  <Select
                    value={r.code}
                    onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, code: e.target.value } : x)))}
                    className="!py-2 text-[11.5px]"
                  >
                    {catalog.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} — {c.nameFa}
                      </option>
                    ))}
                  </Select>
                  <Input
                    type="number"
                    min={1}
                    value={r.qty}
                    onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) } : x)))}
                    className="!py-2 text-[11.5px]"
                  />
                  <button
                    onClick={() => setRows(rows.filter((_, j) => j !== i))}
                    className="icon-btn size-9"
                    aria-label={bi('حذف قلم', 'Remove line')}
                    disabled={rows.length === 1}
                  >
                    <XOctagon size={14} />
                  </button>
                  {p ? (
                    <p className="col-span-3 text-[10.5px] text-white/35">
                      {p.nameFa} · {p.unit} · {bi('موجودی آزاد', 'free stock')} {formatNumber(p.stockQty - p.reservedQty, locale)}
                      {p.price === 0 ? ` · ${bi('قیمت با استعلام', 'price on request')}` : ` · ${formatCurrency(p.price, locale)}`}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      </Modal>
    </div>
  );
}

const TIER_LABEL_FA: Record<string, string> = { bronze: 'برنزی', silver: 'نقره‌ای', gold: 'طلایی', strategic: 'استراتژیک' };

function rfqAge(iso: string): number {
  return Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 36e5));
}
