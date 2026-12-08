/**
 * Operations console — sales desk.
 * Lead pipeline, quoted-RFQ follow-up and key accounts. All writes go through
 * the Mahar store; every mutation is capability-gated.
 */
import { useMemo, useState } from 'react';
import { Link } from '@/components/ops-link';
import {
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
  Building2,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  LayoutGrid,
  MapPin,
  Percent,
  PhoneCall,
  Search,
  Send,
  Sparkles,
  Table2,
  Target,
  TrendingUp,
  UserPlus,
  Users,
  Wallet
} from 'lucide-react';
import type { Company, Lead, Rfq } from '@/types/mahar';
import {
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
import { useBi, useLocale } from '@/lib/bi';
import { can, currentUser, opsKpis, STAFF_ROLES, userById } from '@/lib/mahar';
import { formatCurrency, formatDate, formatNumber, toPersianDigits } from '@/lib/format';
import { relativeTime } from '@/lib/utils';
import { KPI_SERIES } from '@/data/mahar/seed';
import { cn } from '@/lib/utils';

const PIE_TONES = ['rgb(var(--primary))', 'rgb(var(--secondary))', 'rgb(var(--steel))', 'rgb(var(--warning))', 'rgb(var(--danger))'];

const LANE_TONE: Record<Lead['status'], 'warning' | 'steel' | 'primary' | 'muted'> = {
  new: 'warning',
  called: 'steel',
  qualified: 'primary',
  lost: 'muted'
};

const TIER_TONE: Record<Company['tier'], 'warning' | 'steel' | 'primary' | 'muted'> = {
  bronze: 'muted',
  silver: 'steel',
  gold: 'warning',
  strategic: 'primary'
};

/** Quote value from the pre-invoice lines plus shipping — VAT excluded. */
function quoteValue(r: Rfq): number {
  if (!r.quote) return 0;
  return (
    r.quote.lines.reduce((s, l) => s + Math.round(l.qty * l.unitPrice * (1 - l.discountPct / 100)), 0) + r.quote.shipping
  );
}

function daysLeft(iso: string): number {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return 0;
  return Math.ceil((t - Date.now()) / 864e5);
}

export default function OpsCrm() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const toast = useUi((s) => s.toast);
  const role = currentUser(db)?.role;
  const canEdit = can(role, 'customer.edit');
  const canAnalytics = can(role, 'analytics.view');

  const [view, setView] = useState<'board' | 'table'>('board');
  const [q, setQ] = useState('');
  const [fSource, setFSource] = useState('all');
  const [fCity, setFCity] = useState('all');
  const [fStatus, setFStatus] = useState('all');
  const [fOwner, setFOwner] = useState('all');
  const [addOpen, setAddOpen] = useState(false);

  const STATUS_FA: Record<Lead['status'], string> = {
    new: bi('جدید', 'New'),
    called: bi('در تماس', 'Called'),
    qualified: bi('واجد شرایط', 'Qualified'),
    lost: bi('رد شده', 'Lost')
  };
  const SOURCE_FA: Record<Lead['source'], string> = {
    contact: bi('فرم تماس', 'Contact form'),
    rfq: bi('استعلام قیمت', 'RFQ'),
    landing: bi('صفحهٔ بازار', 'Marketplace'),
    callback: bi('درخواست تماس', 'Callback')
  };
  const TIER_FA: Record<Company['tier'], string> = {
    bronze: bi('برنزی', 'Bronze'),
    silver: bi('نقره‌ای', 'Silver'),
    gold: bi('طلایی', 'Gold'),
    strategic: bi('استراتژیک', 'Strategic')
  };

  const leads = db.leads;
  const staff = useMemo(() => db.users.filter((u) => STAFF_ROLES.includes(u.role)), [db.users]);
  const kpis = useMemo(() => opsKpis(db), [db]);

  const answered = db.tickets
    .map((t) => {
      const first = t.messages[0];
      const reply = t.messages.find((m) => m.from === 'staff');
      if (!first || !reply) return null;
      const hours = (new Date(reply.at).getTime() - new Date(first.at).getTime()) / 36e5;
      return Number.isFinite(hours) && hours >= 0 ? hours : null;
    })
    .filter((h): h is number => h !== null);
  const avgResponse = answered.length
    ? answered.reduce((a, b) => a + b, 0) / answered.length
    : kpis.avgResponseHours;

  const cities = useMemo(() => Array.from(new Set(leads.map((l) => l.city))).sort(), [leads]);
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return leads.filter((l) => {
      if (fSource !== 'all' && l.source !== fSource) return false;
      if (fCity !== 'all' && l.city !== fCity) return false;
      if (fStatus !== 'all' && l.status !== fStatus) return false;
      if (fOwner !== 'all' && (l.owner || '') !== fOwner) return false;
      if (needle && !`${l.name} ${l.company} ${l.topic} ${l.city} ${l.phone}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [leads, q, fSource, fCity, fStatus, fOwner]);

  const opportunities = useMemo(
    () => db.rfqs.filter((r) => r.status === 'quoted' && !db.orders.some((o) => o.rfqId === r.id)),
    [db]
  );
  const keyAccounts = useMemo(() => [...db.companies].sort((a, b) => b.lifetimeValue - a.lifetimeValue).slice(0, 6), [db]);

  const bySource = useMemo(() => {
    const keys: Lead['source'][] = ['contact', 'rfq', 'landing', 'callback'];
    return keys
      .map((k) => ({ key: k, value: leads.filter((l) => l.source === k).length }))
      .filter((d) => d.value > 0);
  }, [leads]);
  const sourceSlices = bySource.map((d) => ({ name: SOURCE_FA[d.key], value: d.value }));

  const conversionSeries = KPI_SERIES.map((m) => ({ month: m.month.slice(5), rfq: m.rfqs, order: m.orders }));

  const move = (lead: Lead, next: Lead['status']) => {
    if (!canEdit) return;
    db.setLeadStatus(lead.id, next, lead.owner || db.currentUserId || undefined);
    toast(bi('وضعیت سرنخ به‌روز شد', 'Lead stage updated'), 'success');
  };

  return (
    <div>
      <PageHeader
        eyebrow={bi('میز فروش', 'Sales desk')}
        title={bi('سرنخ‌ها و فرصت‌ها', 'Leads and opportunities')}
        subtitle={bi(
          'مسیر سرنخ از تماس تا قرارداد، پیش‌فاکتورهای بلاتکلیف و حساب‌های کلیدی در یک صفحه.',
          'Lead path from first call to contract, open quotes and key accounts in one place.'
        )}
        actions={
          <>
            <div className="flex rounded-2xl border border-white/10 bg-white/[0.03] p-1">
              {(
                [
                  ['board', LayoutGrid, bi('صف', 'Board')],
                  ['table', Table2, bi('جدول', 'Table')]
                ] as const
              ).map(([key, Icon, label]) => (
                <button
                  key={key}
                  onClick={() => setView(key)}
                  className={cn(
                    'flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11.5px] font-semibold transition',
                    view === key ? 'bg-primary text-on-primary' : 'text-white/50 hover:text-white'
                  )}
                >
                  <Icon size={14} /> {label}
                </button>
              ))}
            </div>
            {canEdit ? (
              <Button size="sm" onClick={() => setAddOpen(true)}>
                <UserPlus size={15} /> {bi('سرنخ دستی', 'Log a lead')}
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label={bi('سرنخ جدید', 'New leads')}
          value={formatNumber(leads.filter((l) => l.status === 'new').length, locale)}
          hint={bi('بدون پیگیری امروز', 'Unfollowed today')}
          icon={<Sparkles size={17} />}
          tone="warning"
        />
        <StatCard
          label={bi('در تماس', 'In contact')}
          value={formatNumber(leads.filter((l) => l.status === 'called').length, locale)}
          hint={bi('منتظر پیش‌فاکتور', 'Awaiting a quote')}
          icon={<PhoneCall size={17} />}
          tone="steel"
        />
        <StatCard
          label={bi('واجد شرایط', 'Qualified')}
          value={formatNumber(leads.filter((l) => l.status === 'qualified').length, locale)}
          hint={bi('آمادهٔ تبدیل به استعلام', 'Ready for an RFQ')}
          icon={<Target size={17} />}
          tone="primary"
        />
        <StatCard
          label={bi('نرخ تبدیل استعلام', 'RFQ → order rate')}
          value={`${toPersianDigits(kpis.conversion, locale)}٪`}
          hint={bi(`${formatNumber(kpis.quoted, locale)} پیش‌فاکتور باز`, `${formatNumber(kpis.quoted, locale)} open quotes`)}
          icon={<Percent size={17} />}
          tone="deep"
        />
        <StatCard
          label={bi('میانگین زمان پاسخ', 'Average response')}
          value={`${toPersianDigits(avgResponse.toFixed(1), locale)} ساعت`}
          hint={bi('بر پایهٔ اولین پاسخ کارشناس در تیکت‌ها', 'From the first staff reply per ticket')}
          icon={<Clock size={17} />}
          tone="primary"
        />
      </div>

      {/* ── Pipeline ── */}
      <Card className="mt-3.5 p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-extrabold">{bi('صف تبدیل سرنخ', 'Lead pipeline')}</h2>
            <p className="mt-1 text-[11.5px] text-white/40">
              {canEdit
                ? bi('با دکمه‌های هر کارت، سرنخ را به مرحلهٔ بعد ببرید.', 'Use the arrows on each card to advance a lead.')
                : bi('نمای خواندنی — تغییر وضعیت با دسترسی «ویرایش مشتری» ممکن است.', 'Read-only — status moves need the customer.edit grant.')}
            </p>
          </div>
          <Badge tone="muted">
            <Users size={11} /> {formatNumber(filtered.length, locale)} {bi('سرنخ', 'leads')}
          </Badge>
        </div>

        {view === 'board' ? (
          filtered.length ? (
            <div className="rail">
              {(['new', 'called', 'qualified', 'lost'] as const).map((lane) => {
                const items = filtered.filter((l) => l.status === lane);
                return (
                  <div key={lane} className="w-[17.5rem] shrink-0 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-[12px] font-bold">{STATUS_FA[lane]}</span>
                      <Badge tone={LANE_TONE[lane]}>{toPersianDigits(items.length)}</Badge>
                    </div>
                    <div className="space-y-2.5">
                      {items.length ? (
                        items.map((l) => {
                          const owner = userById(db, l.owner);
                          return (
                            <div key={l.id} className="surface-soft p-3">
                              <p className="truncate text-[12.5px] font-bold">{l.name}</p>
                              <p className="mt-0.5 truncate text-[11px] text-white/50">{l.company}</p>
                              <p className="mt-1.5 line-clamp-2 text-[11px] text-white/40">{l.topic}</p>
                              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                <Badge tone="neutral">{SOURCE_FA[l.source]}</Badge>
                                <span className="flex items-center gap-1 text-[10px] text-white/35">
                                  <MapPin size={10} /> {l.city}
                                </span>
                              </div>
                              <p className="mt-2 text-[10px] text-white/30" dir="ltr">
                                {l.phone}
                              </p>
                              <p className="mt-1.5 text-[10.5px] text-white/40">
                                {owner ? owner.nameFa : bi('بدون مسئول', 'unassigned')} · {relativeTime(l.createdAt, locale)}
                              </p>
                              {canEdit ? (
                                <div className="mt-2.5 flex items-center gap-1.5">
                                  {lane !== 'new' ? (
                                    <button
                                      onClick={() => move(l, lane === 'called' ? 'new' : lane === 'qualified' ? 'called' : 'qualified')}
                                      className="icon-btn size-8"
                                      title={bi('مرحلهٔ قبل', 'Previous stage')}
                                    >
                                      <ChevronRight size={14} />
                                    </button>
                                  ) : null}
                                  {lane !== 'lost' ? (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="flex-1"
                                      onClick={() => move(l, lane === 'new' ? 'called' : lane === 'called' ? 'qualified' : 'lost')}
                                    >
                                      {lane === 'new' ? bi('تماس گرفتم', 'Called') : lane === 'called' ? bi('واجد شرایط', 'Qualify') : bi('رد', 'Lost')}
                                      <ChevronLeft size={13} />
                                    </Button>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                          );
                        })
                      ) : (
                        <p className="py-8 text-center text-[11px] text-white/30">{bi('سرنخی در این مرحله نیست', 'No leads in this stage')}</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <EmptyState
              icon={<Sparkles size={22} />}
              title={bi('سرنخی با این فیلترها نیست', 'No leads match the filters')}
              description={bi('فرم تماس وب‌سایت و استعلام‌ها به این فهرست می‌ریزند.', 'The contact form and RFQ wizard feed this list.')}
            />
          )
        ) : (
          <div>
            <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative sm:col-span-2 lg:col-span-2">
                <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/30" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={bi('نام، شرکت، موضوع، شهر', 'Name, company, topic, city')} className="ps-9" />
              </div>
              <Select value={fSource} onChange={(e) => setFSource(e.target.value)}>
                <option value="all">{bi('همهٔ منابع', 'All sources')}</option>
                {(['contact', 'rfq', 'landing', 'callback'] as const).map((s) => (
                  <option key={s} value={s}>
                    {SOURCE_FA[s]}
                  </option>
                ))}
              </Select>
              <Select value={fCity} onChange={(e) => setFCity(e.target.value)}>
                <option value="all">{bi('همهٔ شهرها', 'All cities')}</option>
                {cities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
              <Select value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
                <option value="all">{bi('همهٔ مراحل', 'All stages')}</option>
                {(['new', 'called', 'qualified', 'lost'] as const).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_FA[s]}
                  </option>
                ))}
              </Select>
              <Select value={fOwner} onChange={(e) => setFOwner(e.target.value)}>
                <option value="all">{bi('همهٔ کارشناسان', 'All owners')}</option>
                <option value="">{bi('بدون مسئول', 'Unassigned')}</option>
                {staff.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nameFa}
                  </option>
                ))}
              </Select>
            </div>

            {filtered.length ? (
              <>
                <div className="hidden overflow-x-auto rounded-2xl border border-white/[0.07] md:block">
                  <table className="w-full min-w-[52rem] text-start text-[12px]">
                    <thead className="bg-white/[0.04] text-[11px] text-white/45">
                      <tr>
                        {[bi('سرنخ', 'Lead'), bi('شرکت', 'Company'), bi('شهر', 'City'), bi('موضوع', 'Topic'), bi('منبع', 'Source'), bi('مسئول', 'Owner'), bi('ثبت', 'Created'), bi('مرحله', 'Stage')].map((h) => (
                          <th key={h} className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {filtered.map((l) => {
                        const owner = userById(db, l.owner);
                        return (
                          <tr key={l.id} className="transition hover:bg-white/[0.03]">
                            <td className="px-3 py-2.5">
                              <p className="font-semibold">{l.name}</p>
                              <p className="text-[10.5px] text-white/35" dir="ltr">
                                {l.phone}
                              </p>
                            </td>
                            <td className="px-3 py-2.5 text-white/60">{l.company}</td>
                            <td className="px-3 py-2.5 text-white/60">{l.city}</td>
                            <td className="max-w-[16rem] truncate px-3 py-2.5 text-white/55">{l.topic}</td>
                            <td className="px-3 py-2.5">
                              <Badge tone="neutral">{SOURCE_FA[l.source]}</Badge>
                            </td>
                            <td className="px-3 py-2.5">
                              {canEdit ? (
                                <Select
                                  value={l.owner || ''}
                                  onChange={(e) => db.setLeadStatus(l.id, l.status, e.target.value || undefined)}
                                  className="h-9 py-1 text-[11.5px]"
                                >
                                  <option value="">{bi('بدون مسئول', 'Unassigned')}</option>
                                  {staff.map((u) => (
                                    <option key={u.id} value={u.id}>
                                      {u.nameFa}
                                    </option>
                                  ))}
                                </Select>
                              ) : (
                                <span className="text-white/55">{owner ? owner.nameFa : '—'}</span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-[11px] text-white/40">{relativeTime(l.createdAt, locale)}</td>
                            <td className="px-3 py-2.5">
                              {canEdit ? (
                                <Select value={l.status} onChange={(e) => db.setLeadStatus(l.id, e.target.value as Lead['status'], l.owner || undefined)} className="h-9 py-1 text-[11.5px]">
                                  {(['new', 'called', 'qualified', 'lost'] as const).map((s) => (
                                    <option key={s} value={s}>
                                      {STATUS_FA[s]}
                                    </option>
                                  ))}
                                </Select>
                              ) : (
                                <Badge tone={LANE_TONE[l.status]}>{STATUS_FA[l.status]}</Badge>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <ul className="space-y-2.5 md:hidden">
                  {filtered.map((l) => (
                    <li key={l.id} className="surface-soft p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-[12.5px] font-bold">{l.name}</p>
                          <p className="truncate text-[11px] text-white/50">{l.company} · {l.city}</p>
                        </div>
                        <Badge tone={LANE_TONE[l.status]}>{STATUS_FA[l.status]}</Badge>
                      </div>
                      <p className="mt-1.5 text-[11px] text-white/45">{l.topic}</p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-white/35">
                        <span>{SOURCE_FA[l.source]}</span>
                        <span>{userById(db, l.owner)?.nameFa ?? bi('بدون مسئول', 'unassigned')} · {relativeTime(l.createdAt, locale)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <EmptyState icon={<Search size={22} />} title={bi('نتیجه‌ای نیست', 'Nothing matches')} description={bi('فیلترها را پاک کنید.', 'Clear the filters to see all leads.')} action={<Button size="sm" variant="outline" onClick={() => { setQ(''); setFSource('all'); setFCity('all'); setFStatus('all'); setFOwner('all'); }}>{bi('حذف فیلترها', 'Reset filters')}</Button>} />
            )}
          </div>
        )}
      </Card>

      {/* ── Opportunities + key accounts ── */}
      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-extrabold">{bi('فرصت‌های استعلام', 'Quoted opportunities')}</h2>
              <p className="mt-1 text-[11.5px] text-white/40">{bi('پیش‌فاکتورهای صادرشده که هنوز سفارش نشده‌اند.', 'Quotes issued but not yet converted to an order.')}</p>
            </div>
            <Badge tone={opportunities.length ? 'warning' : 'muted'}>
              <ClipboardList size={11} /> {toPersianDigits(opportunities.length)}
            </Badge>
          </div>

          {opportunities.length ? (
            <ul className="space-y-2.5">
              {opportunities.map((r) => {
                const company = db.companies.find((c) => c.id === r.companyId);
                const left = r.quote ? daysLeft(r.quote.validUntil) : 0;
                const tone = left <= 0 ? 'danger' : left <= 3 ? 'warning' : 'steel';
                return (
                  <li key={r.id} className="surface-soft p-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-bold">{r.projectName}</p>
                        <p className="mt-0.5 truncate text-[11px] text-white/40">
                          <span className="font-mono text-[10.5px]">{r.id}</span> · {company?.name ?? '—'} · {r.city}
                        </p>
                      </div>
                      <div className="text-end">
                        <p className="display-num text-[13.5px] font-extrabold text-primary">{formatCurrency(quoteValue(r), locale)}</p>
                        <p className="text-[10.5px] text-white/35">{bi('بدون مالیات', 'excl. VAT')}</p>
                      </div>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <Badge tone={tone}>
                        <CalendarClock size={11} />
                        {left <= 0
                          ? bi('منقضی شده', 'Expired')
                          : bi(`${toPersianDigits(left)} روز تا انقضا`, `${left} days left`)}
                      </Badge>
                      <Badge tone="neutral">
                        {formatNumber(r.quote?.lines.length ?? 0, locale)} {bi('قلم', 'lines')}
                      </Badge>
                      {r.priority === 'urgent' ? <Badge tone="danger">{bi('فوری', 'Urgent')}</Badge> : null}
                      <span className="text-[10.5px] text-white/30">
                        {bi('مسئول', 'Owner')}: {userById(db, r.assignedTo)?.nameFa ?? bi('تعیین‌نشده', 'unassigned')}
                      </span>
                      <div className="ms-auto flex items-center gap-2">
                        {canEdit ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              db.notify('buyer', {
                                kind: 'rfq',
                                titleFa: bi(`یادآوری پیش‌فاکتور ${r.id}`, `Quote reminder ${r.id}`),
                                bodyFa: bi(
                                  `${company?.name ?? ''} — اعتبار پیش‌فاکتور تا ${r.quote ? formatDate(r.quote.validUntil, locale) : '—'} است.`,
                                  `${company?.name ?? ''} — the quote is valid until ${r.quote ? formatDate(r.quote.validUntil, locale) : '—'}.`
                                ),
                                link: `/app/rfq/${r.id}`,
                                tone: left <= 0 ? 'danger' : 'warning'
                              });
                              toast(bi(`یادآوری برای ${r.id} ارسال شد`, `Reminder queued for ${r.id}`));
                            }}
                          >
                            <Send size={13} /> {bi('یادآوری', 'Remind')}
                          </Button>
                        ) : null}
                        <Link to={`/ops/rfq/${r.id}`}>
                          <Button size="sm">{bi('ثبت سفارش', 'Convert to order')}</Button>
                        </Link>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              icon={<ClipboardList size={22} />}
              title={bi('پیش‌فاکتور بلاتکلیفی نیست', 'No open quotes')}
              description={bi('هر پیش‌فاکتوری که پذیرفته یا سفارش شده از این فهرست بیرون می‌رود.', 'Accepted or ordered quotes leave this list automatically.')}
            />
          )}
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold">{bi('حساب‌های کلیدی', 'Key accounts')}</h2>
          <p className="mt-1 text-[11.5px] text-white/40">{bi('بر پایهٔ ارزش مادام‌العمر خرید', 'Ranked by lifetime purchase value')}</p>
          <ul className="mt-3 space-y-2.5">
            {keyAccounts.map((c) => {
              const ratio = c.creditLimit ? c.creditUsed / c.creditLimit : 0;
              return (
                <li key={c.id}>
                  <Link to={`/ops/customers/${c.id}`} className="surface-soft block p-3 transition hover:border-primary/30">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-bold">{c.name}</p>
                        <p className="mt-0.5 text-[10.5px] text-white/40">
                          {c.city} · {bi('مسئول', 'manager')}: {userById(db, c.managerId)?.nameFa ?? '—'}
                        </p>
                      </div>
                      <Badge tone={TIER_TONE[c.tier]}>{TIER_FA[c.tier]}</Badge>
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[10.5px] text-white/45">
                      <span>{bi('اعتبار مصرف‌شده', 'Credit used')}</span>
                      <span className="display-num">{toPersianDigits(Math.round(ratio * 100))}٪</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                      <div
                        className={cn('h-full rounded-full', ratio > 0.8 ? 'bg-danger' : ratio > 0.5 ? 'bg-warning' : 'bg-primary')}
                        style={{ width: `${Math.min(100, Math.round(ratio * 100))}%` }}
                      />
                    </div>
                    <p className="display-num mt-2 text-[11.5px] font-bold text-primary">{formatCurrency(c.lifetimeValue, locale)}</p>
                  </Link>
                </li>
              );
            })}
          </ul>
          {can(role, 'customer.view') ? (
            <Link to="/ops/customers" className="mt-3 inline-block text-[11.5px] font-semibold text-primary hover:underline">
              {bi('همهٔ مشتری‌ها', 'All customers')}
            </Link>
          ) : null}
        </Card>
      </div>

      {/* ── Charts ── */}
      {canAnalytics ? (
        <div className="mt-3.5 grid gap-3.5 lg:grid-cols-2">
          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('سرنخ‌ها بر پایهٔ منبع', 'Leads by source')}</h2>
            <p className="mt-1 text-[11.5px] text-white/40">{bi('کدام کانال ما را به مشتری می‌رساند', 'Which channel actually brings buyers')}</p>
            {bySource.length ? (
              <div className="mt-2 h-[260px] w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={sourceSlices} dataKey="value" nameKey="name" innerRadius={54} outerRadius={84} paddingAngle={3} stroke="none">
                      {sourceSlices.map((_, i) => (
                        <Cell key={i} fill={PIE_TONES[i % PIE_TONES.length]} />
                      ))}
                    </Pie>
                    <Legend iconType="circle" wrapperStyle={{ fontSize: 11, color: 'rgb(var(--text-secondary) / 0.9)' }} />
                    <Tooltip
                      contentStyle={{
                        background: 'rgb(var(--surface-deep))',
                        border: '1px solid rgb(var(--border) / 0.6)',
                        borderRadius: 14,
                        fontSize: 12,
                        color: 'rgb(var(--text-primary))'
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="mt-4">
                <EmptyState icon={<Building2 size={20} />} title={bi('سرنخی ثبت نشده', 'No leads yet')} />
              </div>
            )}
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-extrabold">{bi('استعلام تا سفارش، ماهانه', 'RFQ to order by month')}</h2>
                <p className="mt-1 text-[11.5px] text-white/40">{bi('تعداد استعلام در برابر سفارش ثبت‌شده', 'RFQ volume against placed orders')}</p>
              </div>
              <Badge tone="deep">
                <TrendingUp size={11} /> {bi('۶ ماه', '6 months')}
              </Badge>
            </div>
            <div className="mt-2 h-[260px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={conversionSeries} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.3)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
                  <Tooltip
                    cursor={{ fill: 'rgb(var(--primary) / 0.08)' }}
                    contentStyle={{ background: 'rgb(var(--surface-deep))', border: '1px solid rgb(var(--border) / 0.6)', borderRadius: 14, fontSize: 12, color: 'rgb(var(--text-primary))' }}
                  />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="rfq" name={bi('استعلام', 'RFQs')} radius={[7, 7, 0, 0]} fill="rgb(var(--steel))" maxBarSize={26} />
                  <Bar dataKey="order" name={bi('سفارش', 'Orders')} radius={[7, 7, 0, 0]} fill="rgb(var(--primary))" maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-1 grid grid-cols-3 gap-2 text-center">
              {[
                [bi('استعلام باز', 'Open RFQs'), kpis.awaitingTriage + kpis.inReview],
                [bi('پیش‌فاکتور', 'Quoted'), kpis.quoted],
                [bi('اعتبار درگیر', 'Credit out'), null]
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2.5">
                  <p className="text-[10.5px] text-white/40">{label}</p>
                  <p className="display-num mt-0.5 text-[12.5px] font-bold">
                    {value === null ? <span className="text-warning">{formatCurrency(kpis.creditOut, locale)}</span> : formatNumber(Number(value), locale)}
                  </p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : (
        <p className="mt-3.5 flex items-center gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.02] px-4 py-3 text-[11.5px] text-white/40">
          <Wallet size={14} /> {bi('نمودارها با دسترسی «تحلیل و گزارش» فعال می‌شوند.', 'Charts require the analytics.view grant.')}
        </p>
      )}

      <AddLeadModal open={addOpen} onClose={() => setAddOpen(false)} onSaved={() => toast(bi('سرنخ ثبت شد', 'Lead logged'))} />
    </div>
  );
}

function AddLeadModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const bi = useBi();
  const db = useMahar();
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('تهران');
  const [topic, setTopic] = useState('');
  const [message, setMessage] = useState('');
  const [source, setSource] = useState<Lead['source']>('contact');

  const submit = () => {
    if (!name.trim() || !topic.trim()) return;
    db.addLead({
      name: name.trim(),
      company: company.trim() || name.trim(),
      phone: phone.trim(),
      city: city.trim(),
      topic: topic.trim(),
      message: message.trim(),
      source
    });
    setName('');
    setCompany('');
    setPhone('');
    setTopic('');
    setMessage('');
    onSaved();
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={bi('ثبت سرنخ دستی', 'Log a lead')}
      description={bi('سرنخ در ستون «جدید» قرار می‌گیرد و مسئول آن خودتان می‌شود.', 'The lead lands in the New lane and is assigned to you.')}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            {bi('انصراف', 'Cancel')}
          </Button>
          <Button size="sm" onClick={submit} disabled={!name.trim() || !topic.trim()}>
            {bi('ثبت سرنخ', 'Save lead')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={bi('نام تماس', 'Contact name')}>
          <Input data-autofocus value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={bi('شرکت', 'Company')}>
          <Input value={company} onChange={(e) => setCompany(e.target.value)} />
        </Field>
        <Field label={bi('تلفن', 'Phone')}>
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} dir="ltr" />
        </Field>
        <Field label={bi('شهر', 'City')}>
          <Input value={city} onChange={(e) => setCity(e.target.value)} />
        </Field>
        <Field label={bi('موضوع', 'Topic')} className="sm:col-span-2">
          <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={bi('مثلاً قیمت جک سنگین برای ۹ طبقه', 'e.g. heavy jacks for a 9-floor slab')} />
        </Field>
        <Field label={bi('منبع', 'Source')}>
          <Select value={source} onChange={(e) => setSource(e.target.value as Lead['source'])}>
            <option value="contact">{bi('فرم تماس', 'Contact form')}</option>
            <option value="rfq">{bi('استعلام قیمت', 'RFQ')}</option>
            <option value="landing">{bi('صفحهٔ بازار', 'Marketplace')}</option>
            <option value="callback">{bi('درخواست تماس', 'Callback')}</option>
          </Select>
        </Field>
        <Field label={bi('یادداشت', 'Note')} className="sm:col-span-2">
          <Textarea value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
