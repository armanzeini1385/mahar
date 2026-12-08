/**
 * Ops — the customer book.
 * Companies ranked by lifetime value, credit exposure and recency of activity.
 * The store has no company-creation action, so onboarding is routed to a lead
 * (addLead) instead of faking a Company record.
 */
import { useMemo, useState } from 'react';
import { Link } from '@/components/ops-link';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { AlertTriangle, ArrowRight, Building2, CalendarClock, CircleDollarSign, Filter, MoreHorizontal, Search, ShieldAlert, Sparkles, Star, UserPlus, Users, Wallet, X } from 'lucide-react';
import type { Company, CompanyTier } from '@/types/mahar';
import { Avatar, Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, StatCard, Textarea } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { can, currentUser, ordersOfCompany, rfqsOfCompany, ROLE_LABEL_FA, STAFF_ROLES, userById } from '@/lib/mahar';
import { CITIES } from '@/data/mahar/catalog';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';
import { cn, relativeTime } from '@/lib/utils';

const TIERS: CompanyTier[] = ['strategic', 'gold', 'silver', 'bronze'];
const TIER_LABEL_FA: Record<CompanyTier, string> = { strategic: 'استراتژیک', gold: 'طلایی', silver: 'نقره‌ای', bronze: 'برنزی' };
const TIER_TONE: Record<CompanyTier, 'primary' | 'warning' | 'steel' | 'muted'> = { strategic: 'primary', gold: 'warning', silver: 'steel', bronze: 'muted' };
const TIER_COLORS: Record<CompanyTier, string> = {
  strategic: 'rgb(var(--primary))',
  gold: 'rgb(var(--warning))',
  silver: 'rgb(var(--steel))',
  bronze: 'rgb(var(--secondary))'
};
const TOOLTIP = {
  background: 'rgb(var(--surface-deep))',
  border: '1px solid rgb(var(--border) / 0.6)',
  borderRadius: 14,
  fontSize: 12,
  color: 'rgb(var(--text-primary))'
};
const DAY = 86_400_000;

interface Row {
  c: Company;
  orders: number;
  rfqs: number;
  lastAt: string;
  creditPct: number;
  exposed: boolean;
}

export default function Customers() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const toast = useUi((s) => s.toast);
  const addLead = useMahar((s) => s.addLead);

  const role = currentUser(db)?.role;
  const mayView = can(role, 'customer.view');
  const mayEdit = can(role, 'customer.edit');
  const roleLabel = role ? ROLE_LABEL_FA[role] : bi('نقشی انتخاب نشده', 'no role selected');
  const lockReason = bi(`نقش «${roleLabel}» مجوز ویرایش پروندهٔ مشتری را ندارد`, `${roleLabel} may not edit customer records`);

  const [q, setQ] = useState('');
  const [tier, setTier] = useState<CompanyTier | 'all'>('all');
  const [city, setCity] = useState('all');
  const [manager, setManager] = useState('all');
  const [sort, setSort] = useState('value');
  const [onboardOpen, setOnboardOpen] = useState(false);
  const [lead, setLead] = useState({ company: '', name: '', phone: '', city: CITIES[0], topic: '', message: '' });
  const [leadError, setLeadError] = useState('');

  const managers = useMemo(() => db.users.filter((u) => STAFF_ROLES.includes(u.role)), [db.users]);
  const cities = useMemo(() => Array.from(new Set(db.companies.map((c) => c.city))).sort(), [db.companies]);
  const now = Date.now();

  const rows = useMemo<Row[]>(
    () =>
      db.companies.map((c) => {
        const orders = ordersOfCompany(db, c.id);
        const rfqs = rfqsOfCompany(db, c.id);
        const team = db.users.filter((u) => u.companyId === c.id);
        const stamps = [...orders.map((o) => o.createdAt), ...rfqs.map((r) => r.createdAt), ...team.map((u) => u.lastActiveAt), c.since];
        const lastAt = stamps.sort((a, b) => b.localeCompare(a))[0] ?? c.since;
        const creditPct = c.creditLimit > 0 ? Math.round((c.creditUsed / c.creditLimit) * 100) : 0;
        return { c, orders: orders.length, rfqs: rfqs.length, lastAt, creditPct, exposed: c.creditUsed > c.creditLimit };
      }),
    [db]
  );

  const stats = useMemo(() => {
    const quiet = rows.filter((r) => r.orders === 0 || now - new Date(r.lastAt).getTime() > 90 * DAY).length;
    return {
      total: rows.length,
      active90: rows.filter((r) => now - new Date(r.lastAt).getTime() <= 90 * DAY).length,
      premium: rows.filter((r) => r.c.tier === 'gold' || r.c.tier === 'strategic').length,
      creditUsed: db.companies.reduce((s, c) => s + c.creditUsed, 0),
      creditLimit: db.companies.reduce((s, c) => s + c.creditLimit, 0),
      quiet
    };
  }, [rows, db.companies, now]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = rows
      .filter((r) => (tier === 'all' ? true : r.c.tier === tier))
      .filter((r) => (city === 'all' ? true : r.c.city === city))
      .filter((r) => (manager === 'all' ? true : r.c.managerId === manager))
      .filter((r) =>
        needle ? [r.c.name, r.c.taxId, r.c.contactName, r.c.city, r.c.phone, r.c.email].join(' ').toLowerCase().includes(needle) : true
      );
    const by: Record<string, (a: Row, b: Row) => number> = {
      value: (a, b) => b.c.lifetimeValue - a.c.lifetimeValue,
      credit: (a, b) => b.creditPct - a.creditPct,
      activity: (a, b) => b.lastAt.localeCompare(a.lastAt),
      orders: (a, b) => b.c.activeOrders - a.c.activeOrders || b.orders - a.orders,
      name: (a, b) => a.c.name.localeCompare(b.c.name, 'fa')
    };
    return [...out].sort(by[sort] ?? by.value);
  }, [rows, q, tier, city, manager, sort]);

  const tierSplit = useMemo(
    () => TIERS.map((t) => ({ tier: t, name: TIER_LABEL_FA[t], value: rows.filter((r) => r.c.tier === t).length })).filter((d) => d.value > 0),
    [rows]
  );

  const topAccounts = useMemo(() => [...rows].sort((a, b) => b.c.lifetimeValue - a.c.lifetimeValue).slice(0, 5), [rows]);
  const watchlist = useMemo(() => rows.filter((r) => r.creditPct >= 80 || r.exposed).sort((a, b) => b.creditPct - a.creditPct).slice(0, 5), [rows]);

  const submitLead = () => {
    if (!mayEdit) return;
    if (!lead.company.trim() || !lead.name.trim()) {
      setLeadError(bi('نام شرکت و نام مخاطب الزامی است.', 'Company and contact name are required.'));
      return;
    }
    const digits = lead.phone.replace(/\D/g, '');
    if (digits.length < 8) {
      setLeadError(bi('شمارهٔ تماس معتبر نیست (حداقل ۸ رقم).', 'Phone number looks invalid (at least 8 digits).'));
      return;
    }
    addLead({
      company: lead.company.trim(),
      name: lead.name.trim(),
      phone: lead.phone.trim(),
      city: lead.city,
      topic: lead.topic.trim() || bi('ثبت شرکت جدید در بازار', 'New company onboarding'),
      message: lead.message.trim() || bi('درخواست ثبت حساب شرکتی؛ نیاز به ساخت رکورد در پنل تیم.', 'Corporate account request; needs a Company record from the team panel.'),
      source: 'landing'
    });
    setLeadError('');
    setOnboardOpen(false);
    setLead({ company: '', name: '', phone: '', city: CITIES[0], topic: '', message: '' });
    toast(bi('سرنخ ثبت شد؛ مدیر حساب باید رکورد شرکت را بسازد.', 'Lead captured — an account manager must create the company record.'), 'success');
  };

  if (!mayView) {
    return (
      <div>
        <PageHeader eyebrow={bi('رشد فروش', 'Revenue growth')} title={bi('مشتریان', 'Customers')} />
        <EmptyState
          icon={<ShieldAlert size={22} />}
          title={bi('دسترسی به پروندهٔ مشتریان ندارید', 'Customer book access denied')}
          description={bi(`نقش «${roleLabel}» مجوز «مشاهدهٔ مشتری» را ندارد.`, 'This role has no customer.view capability.')}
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
        eyebrow={bi('رشد فروش', 'Revenue growth')}
        title={bi('دفتر مشتریان', 'Customer book')}
        subtitle={bi(
          'پرونده‌های شرکتی، سطح همکاری، درگیری اعتباری و تازگی فعالیت. هر ردیف به پروندهٔ ۳۶۰ درجه وصل می‌شود.',
          'Company files, partnership tier, credit exposure and recency. Each row opens the 360 account.'
        )}
        actions={
          <>
            <Link to="/ops/crm">
              <Button variant="outline" size="sm">
                <Users size={15} /> {bi('میز CRM', 'CRM desk')}
              </Button>
            </Link>
            <Button size="sm" disabled={!mayEdit} title={lockReason} onClick={() => setOnboardOpen(true)}>
              <UserPlus size={15} /> {bi('شرکت جدید', 'New company')}
            </Button>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label={bi('شرکت‌ها', 'Companies')} value={formatNumber(stats.total, locale)} hint={bi('حساب‌های شرکتی بازار', 'corporate accounts')} icon={<Building2 size={17} />} tone="deep" />
        <StatCard label={bi('فعال در ۹۰ روز', 'Active in 90 days')} value={formatNumber(stats.active90, locale)} hint={bi('سفارش، استعلام یا حضور', 'order, RFQ or login')} icon={<CalendarClock size={17} />} tone="primary" />
        <StatCard label={bi('طلایی و استراتژیک', 'Gold & strategic')} value={formatNumber(stats.premium, locale)} hint={bi('شرط قیمت پلکانی', 'volume-pricing accounts')} icon={<Star size={17} />} tone="warning" />
        <StatCard
          label={bi('درگیر اعتباری', 'Credit exposure')}
          value={formatCurrency(stats.creditUsed, locale)}
          hint={bi(`از سقف ${formatCurrency(stats.creditLimit, locale)}`, `of ${formatCurrency(stats.creditLimit, locale)} granted`)}
          icon={<Wallet size={17} />}
          tone="steel"
        />
        <StatCard label={bi('بدون سفارش در ۹۰ روز', 'No order in 90 days')} value={formatNumber(stats.quiet, locale)} hint={bi('نیازمند پیگیری فروش', 'needs a sales follow-up')} icon={<AlertTriangle size={17} />} tone="danger" />
      </div>

      {/* ── filters ── */}
      <Card className="mt-3.5 p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[12rem] flex-1">
            <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/25" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={bi('جستجوی نام شرکت، کد اقتصادی، مخاطب، شهر…', 'Search company, tax ID, contact, city…')} className="ps-8 text-xs" />
          </div>
          <Select value={city} onChange={(e) => setCity(e.target.value)} className="h-9 w-auto py-0 text-xs" aria-label={bi('شهر', 'City')}>
            <option value="all">{bi('همهٔ شهرها', 'All cities')}</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <Select value={manager} onChange={(e) => setManager(e.target.value)} className="h-9 w-auto py-0 text-xs" aria-label={bi('مدیر حساب', 'Account manager')}>
            <option value="all">{bi('همهٔ مدیران', 'All managers')}</option>
            {managers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nameFa}
              </option>
            ))}
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value)} className="h-9 w-auto py-0 text-xs" aria-label={bi('ترتیب', 'Sort')}>
            {[
              { v: 'value', fa: 'ارزش عمر', en: 'Lifetime value' },
              { v: 'credit', fa: 'درگیری اعتباری', en: 'Credit usage' },
              { v: 'activity', fa: 'آخرین فعالیت', en: 'Last activity' },
              { v: 'orders', fa: 'سفارش فعال', en: 'Active orders' },
              { v: 'name', fa: 'نام', en: 'Name' }
            ].map((s) => (
              <option key={s.v} value={s.v}>
                {bi(s.fa, s.en)}
              </option>
            ))}
          </Select>
        </div>

        <div className="rail mt-3">
          <button onClick={() => setTier('all')} className={cn('chip shrink-0 transition', tier === 'all' ? 'border-primary/45 bg-primary/12 text-primary' : 'hover:text-white')}>
            <Filter size={11} /> {bi('همهٔ سطوح', 'All tiers')}
            <span className="display-num text-[10px] text-white/40">{formatNumber(rows.length, locale)}</span>
          </button>
          {TIERS.map((t) => (
            <button
              key={t}
              onClick={() => setTier(tier === t ? 'all' : t)}
              className={cn('chip shrink-0 transition', tier === t ? 'border-primary/45 bg-primary/12 text-primary' : 'hover:text-white')}
            >
              <span className="size-2 rounded-full" style={{ background: TIER_COLORS[t] }} />
              {TIER_LABEL_FA[t]}
              <span className="display-num text-[10px] text-white/40">{formatNumber(rows.filter((r) => r.c.tier === t).length, locale)}</span>
            </button>
          ))}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/40">
          <p>
            {bi('نمایش', 'Showing')} <span className="display-num font-bold text-white/70">{formatNumber(filtered.length, locale)}</span> {bi('شرکت از', 'of')}{' '}
            <span className="display-num">{formatNumber(stats.total, locale)}</span>
          </p>
          {q || tier !== 'all' || city !== 'all' || manager !== 'all' || sort !== 'value' ? (
            <button
              onClick={() => {
                setQ('');
                setTier('all');
                setCity('all');
                setManager('all');
                setSort('value');
              }}
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              <X size={12} /> {bi('پاک کردن فیلترها', 'Clear filters')}
            </button>
          ) : null}
        </div>
      </Card>

      {!mayEdit ? (
        <div className="surface-soft mt-3 flex items-start gap-2.5 p-3.5">
          <ShieldAlert size={15} className="mt-0.5 shrink-0 text-steel" />
          <p className="text-[11.5px] leading-6 text-white/50">
            {bi('حالت فقط-خواندنی: ', 'Read-only mode: ')}
            <span className="font-semibold text-white/70">{lockReason}</span>
            {bi('؛ پرونده‌ها قابل مشاهده‌اند اما سرنخ جدید ثبت نمی‌شود.', ' — files stay visible, no new lead can be logged.')}
          </p>
        </div>
      ) : null}

      <div className="mt-3.5 grid gap-3.5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        {/* ── table ── */}
        <Card className="p-4 sm:p-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-extrabold">{bi('حساب‌های شرکتی', 'Corporate accounts')}</h2>
              <p className="mt-1 text-[11.5px] text-white/40">{bi('ستون اعتبار، سهم استفاده از سقف اعتبار مصوّب است.', 'The credit column shows usage against the approved ceiling.')}</p>
            </div>
            <Badge tone={stats.quiet ? 'warning' : 'primary'}>
              {stats.quiet ? bi(`${formatNumber(stats.quiet, locale)} حساب راکد`, `${stats.quiet} dormant accounts`) : bi('همهٔ حساب‌ها زنده‌اند', 'all accounts live')}
            </Badge>
          </div>

          {filtered.length ? (
            <>
              <div className="mt-3.5 hidden overflow-x-auto lg:block">
                <table className="w-full min-w-[980px] text-start text-[12px]">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[10.5px] uppercase tracking-wide text-white/35">
                      {[bi('شرکت', 'Company'), bi('شهر', 'City'), bi('مخاطب', 'Contact'), bi('سطح', 'Tier'), bi('ارزش عمر', 'Lifetime'), bi('اعتبار', 'Credit'), bi('سفارش فعال', 'Open'), bi('مدیر حساب', 'Manager'), bi('آخرین فعالیت', 'Last activity'), ''].map((h) => (
                        <th key={h} className="whitespace-nowrap px-2 py-2 text-start font-semibold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((r) => {
                      const mgr = userById(db, r.c.managerId);
                      return (
                        <tr key={r.c.id} className="border-b border-white/[0.05] transition hover:bg-white/[0.03]">
                          <td className="px-2 py-2.5">
                            <Link to={`/ops/customers/${r.c.id}`} className="flex items-center gap-2.5">
                              <Avatar name={r.c.name} size={34} />
                              <span className="min-w-0">
                                <span className="block max-w-[13rem] truncate font-semibold text-white/85 hover:text-primary">{r.c.name}</span>
                                <span className="block font-mono text-[10.5px] text-white/35">{r.c.taxId}</span>
                              </span>
                            </Link>
                          </td>
                          <td className="whitespace-nowrap px-2 py-2.5 text-white/55">{r.c.city}</td>
                          <td className="px-2 py-2.5">
                            <span className="block whitespace-nowrap text-white/75">{r.c.contactName}</span>
                            <span className="block whitespace-nowrap text-[10.5px] text-white/35">{r.c.contactRole}</span>
                          </td>
                          <td className="whitespace-nowrap px-2 py-2.5">
                            <Badge tone={TIER_TONE[r.c.tier]}>{TIER_LABEL_FA[r.c.tier]}</Badge>
                          </td>
                          <td className="display-num whitespace-nowrap px-2 py-2.5 font-bold">{formatCurrency(r.c.lifetimeValue, locale)}</td>
                          <td className="px-2 py-2.5">
                            <div className="flex w-[8.5rem] items-center gap-2" title={`${formatCurrency(r.c.creditUsed, locale)} / ${formatCurrency(r.c.creditLimit, locale)}`}>
                              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
                                <div
                                  className={cn('h-full rounded-full', r.creditPct >= 90 ? 'bg-danger' : r.creditPct >= 70 ? 'bg-warning' : 'bg-primary')}
                                  style={{ width: `${Math.min(100, Math.max(3, r.creditPct))}%` }}
                                />
                              </div>
                              <span className={cn('display-num text-[10.5px]', r.exposed ? 'text-danger' : 'text-white/45')}>{formatNumber(r.creditPct, locale)}٪</span>
                            </div>
                          </td>
                          <td className="display-num whitespace-nowrap px-2 py-2.5">{r.c.activeOrders ? formatNumber(r.c.activeOrders, locale) : <span className="text-white/25">—</span>}</td>
                          <td className="whitespace-nowrap px-2 py-2.5">
                            {mgr ? (
                              <span className="inline-flex items-center gap-1.5 text-[11px] text-white/60">
                                <Avatar name={mgr.nameFa} size={20} /> {mgr.nameFa}
                              </span>
                            ) : (
                              <span className="text-[11px] text-warning/80">{bi('بدون مدیر', 'unassigned')}</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-2 py-2.5 text-[11px] text-white/45">{relativeTime(r.lastAt, locale)}</td>
                          <td className="whitespace-nowrap px-2 py-2.5 text-end">
                            <Link to={`/ops/customers/${r.c.id}`}>
                              <Button size="sm" variant="outline">
                                {bi('پرونده', 'File')} <ArrowRight size={13} />
                              </Button>
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* mobile / tablet cards */}
              <ul className="mt-3.5 space-y-2.5 lg:hidden">
                {filtered.map((r) => {
                  const mgr = userById(db, r.c.managerId);
                  return (
                    <li key={r.c.id} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                      <div className="flex items-start justify-between gap-2">
                        <Link to={`/ops/customers/${r.c.id}`} className="flex min-w-0 items-center gap-2.5">
                          <Avatar name={r.c.name} size={34} />
                          <span className="min-w-0">
                            <span className="block truncate text-[12.5px] font-bold hover:text-primary">{r.c.name}</span>
                            <span className="block font-mono text-[10.5px] text-white/35">{r.c.taxId}</span>
                          </span>
                        </Link>
                        <Badge tone={TIER_TONE[r.c.tier]}>{TIER_LABEL_FA[r.c.tier]}</Badge>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-white/45">
                        <span>{r.c.city}</span>
                        <span>{r.c.contactName}</span>
                        <span className="display-num text-white/70">{formatCurrency(r.c.lifetimeValue, locale)}</span>
                        <span>{relativeTime(r.lastAt, locale)}</span>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
                          <div className={cn('h-full rounded-full', r.creditPct >= 90 ? 'bg-danger' : r.creditPct >= 70 ? 'bg-warning' : 'bg-primary')} style={{ width: `${Math.min(100, Math.max(3, r.creditPct))}%` }} />
                        </div>
                        <span className="display-num text-[10.5px] text-white/45">{formatNumber(r.creditPct, locale)}٪</span>
                        <span className="text-[10.5px] text-white/35">{mgr ? mgr.nameFa : bi('بدون مدیر', 'unassigned')}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <EmptyState
              icon={<Search size={22} />}
              title={bi('شرکتی با این فیلترها نیست', 'No company matches these filters')}
              description={bi('نام، کد اقتصادی یا مخاطب را دقیق‌تر بنویسید؛ فیلتر سطح و شهر را هم بردارید.', 'Try a different name, tax ID or contact — and clear the tier/city filters.')}
              action={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setQ('');
                    setTier('all');
                    setCity('all');
                    setManager('all');
                  }}
                >
                  {bi('بازنشانی', 'Reset')}
                </Button>
              }
            />
          )}
        </Card>

        {/* ── rail ── */}
        <div className="space-y-3.5">
          <Card className="p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
              <Sparkles size={16} className="text-primary" /> {bi('توزیع سطوح همکاری', 'Tier distribution')}
            </h2>
            {tierSplit.length ? (
              <>
                <div className="mt-2 h-[190px] w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={tierSplit} dataKey="value" nameKey="name" innerRadius={52} outerRadius={78} paddingAngle={3} stroke="none">
                        {tierSplit.map((d) => (
                          <Cell key={d.tier} fill={TIER_COLORS[d.tier]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={TOOLTIP} formatter={(v, n) => [`${v} ${bi('شرکت', 'companies')}`, n]} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="mt-1 space-y-1.5">
                  {tierSplit.map((d) => (
                    <li key={d.tier} className="flex items-center justify-between text-[11.5px]">
                      <span className="inline-flex items-center gap-2 text-white/55">
                        <span className="size-2 rounded-full" style={{ background: TIER_COLORS[d.tier] }} /> {d.name}
                      </span>
                      <span className="display-num text-white/70">
                        {formatNumber(d.value, locale)} <span className="text-white/30">· {formatNumber(Math.round((d.value / stats.total) * 100), locale)}٪</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="mt-3 text-[11.5px] text-white/35">{bi('هیچ حساب شرکتی ثبت نشده است.', 'No corporate accounts yet.')}</p>
            )}
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
              <CircleDollarSign size={16} className="text-steel" /> {bi('بزرگ‌ترین حساب‌ها', 'Top accounts')}
            </h2>
            <ul className="mt-3 space-y-2">
              {topAccounts.map((r, i) => (
                <li key={r.c.id}>
                  <Link to={`/ops/customers/${r.c.id}`} className="flex items-center gap-2.5 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2.5 transition hover:border-primary/30">
                    <span className="display-num w-4 shrink-0 text-center text-[12px] font-extrabold text-primary/70">{formatNumber(i + 1, locale)}</span>
                    <Avatar name={r.c.name} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-bold">{r.c.name}</span>
                      <span className="block text-[10.5px] text-white/35">
                        {r.c.city} · {TIER_LABEL_FA[r.c.tier]} · {formatNumber(r.orders, locale)} {bi('سفارش', 'orders')}
                      </span>
                    </span>
                    <span className="display-num shrink-0 text-[11.5px] font-bold">{formatCurrency(r.c.lifetimeValue, locale)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
              <AlertTriangle size={16} className="text-warning" /> {bi('زیر نظر اعتبار', 'Credit watchlist')}
            </h2>
            <p className="mt-1 text-[11.5px] text-white/40">{bi('حساب‌هایی که ۸۰٪ یا بیشترِ سقف اعتبار را مصرف کرده‌اند.', 'Accounts at 80% or more of their approved ceiling.')}</p>
            {watchlist.length ? (
              <ul className="mt-3 space-y-2">
                {watchlist.map((r) => (
                  <li key={r.c.id} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <Link to={`/ops/customers/${r.c.id}`} className="truncate text-[12px] font-bold hover:text-primary">
                        {r.c.name}
                      </Link>
                      <span className={cn('display-num text-[11.5px] font-bold', r.exposed ? 'text-danger' : 'text-warning')}>{formatNumber(r.creditPct, locale)}٪</span>
                    </div>
                    <p className="mt-0.5 text-[10.5px] text-white/35">
                      {formatCurrency(r.c.creditUsed, locale)} {bi('از', 'of')} {formatCurrency(r.c.creditLimit, locale)} ·{' '}
                      {bi('انقضا', 'expires')} {formatDate(r.c.creditExpiresAt, locale)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-[11.5px] text-success/80">{bi('هیچ حسابی به سقف اعتبار نزدیک نشده است.', 'No account is close to its ceiling.')}</p>
            )}
          </Card>
        </div>
      </div>

      {/* ── onboarding modal ── */}
      <Modal
        open={onboardOpen}
        onClose={() => setOnboardOpen(false)}
        title={bi('ثبت شرکت جدید', 'Onboard a company')}
        description={bi('ساخت رکورد شرکت از این پنل ممکن نیست؛ سرنخ ثبت و به تیم فروش واگذار می‌شود.', 'Company records cannot be created from this desk; the request is logged as a lead for the sales team.')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOnboardOpen(false)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Link to="/ops/crm" onClick={() => setOnboardOpen(false)}>
              <Button variant="outline">
                <MoreHorizontal size={14} /> {bi('میز سرنخ‌ها', 'Leads desk')}
              </Button>
            </Link>
            <Button disabled={!mayEdit} title={lockReason} onClick={submitLead}>
              <UserPlus size={14} /> {bi('ثبت سرنخ', 'Log the lead')}
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div className="surface-soft flex items-start gap-2.5 p-3 text-[11.5px] leading-6 text-white/50">
            <InfoBlock bi={bi} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={bi('نام شرکت', 'Company name')}>
              <Input value={lead.company} onChange={(e) => setLead((l) => ({ ...l, company: e.target.value }))} placeholder={bi('مثلاً بتن‌سازان کوثر', 'e.g. Betonsazan Kosar')} />
            </Field>
            <Field label={bi('نام مخاطب', 'Contact person')}>
              <Input value={lead.name} onChange={(e) => setLead((l) => ({ ...l, name: e.target.value }))} placeholder={bi('مهندس رضایی', 'Eng. Rezaei')} />
            </Field>
            <Field label={bi('شمارهٔ تماس', 'Phone')}>
              <Input dir="ltr" inputMode="tel" value={lead.phone} onChange={(e) => setLead((l) => ({ ...l, phone: e.target.value }))} placeholder="0912 000 0000" />
            </Field>
            <Field label={bi('شهر', 'City')}>
              <Select value={lead.city} onChange={(e) => setLead((l) => ({ ...l, city: e.target.value }))}>
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={bi('موضوع', 'Topic')} className="sm:col-span-2">
              <Input value={lead.topic} onChange={(e) => setLead((l) => ({ ...l, topic: e.target.value }))} placeholder={bi('تأمین قالب دیواری پروژهٔ مسکونی', 'Wall formwork supply for a housing project')} />
            </Field>
            <Field label={bi('توضیح برای تیم', 'Note for the team')} className="sm:col-span-2">
              <Textarea value={lead.message} onChange={(e) => setLead((l) => ({ ...l, message: e.target.value }))} className="min-h-20" placeholder={bi('کد اقتصادی، حجم تخمینی، زمان شروع کارگاه…', 'Tax ID, estimated volume, site start date…')} />
            </Field>
          </div>

          {leadError ? (
            <p className="flex items-center gap-1.5 text-[11.5px] text-danger">
              <AlertTriangle size={13} /> {leadError}
            </p>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}

function InfoBlock({ bi }: { bi: (fa: string, en: string) => string }) {
  return (
    <>
      <Building2 size={14} className="mt-0.5 shrink-0 text-steel" />
      <p>
        {bi(
          'در MaharStore هیچ فراخوانی برای ساخت شرکت وجود ندارد (no saveCompany)، بنابراین رکورد شرکت از همین صفحه ساخته نمی‌شود تا دادهٔ ساختگی وارد بازار نشود. سرنخ با addLead ثبت می‌شود (وضعیت «new»، مالک «u-sales») و مدیر حساب در میز CRM پرونده را می‌سازد. ساخت کاربر خریدار با saveUser ممکن است، اما بدون رکورد شرکت به هیچ حسابی وصل نمی‌شود.',
          'MaharStore exposes no company-creation action (no saveCompany), so this page never fabricates a Company record. addLead stores the request (status "new", owner "u-sales") and an account manager creates the file from the CRM desk. saveUser could invite a buyer account, but without a Company record it would attach to nothing.'
        )}
      </p>
    </>
  );
}
