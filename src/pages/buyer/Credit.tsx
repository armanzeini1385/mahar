import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { AlertTriangle, ArrowLeft, BadgePercent, CalendarClock, FileText, Lock, Search, ShieldCheck, Wallet, X } from 'lucide-react';
import type { CreditEntry, CreditKind } from '@/types/mahar';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, ProgressRing, Select, StatCard, Tabs, Textarea } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { can, companyOfUser, currentUser, userById } from '@/lib/mahar';
import { ORDER_STATUS_LABEL } from '@/data/mahar/catalog';
import { formatCurrency, formatDate, formatNumber, formatShortDate } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';

const KIND_FA: Record<CreditKind, string> = {
  limit: 'تغییر سقف',
  usage: 'درگیری اعتبار',
  release: 'آزادسازی',
  expiry: 'انقضای دوره',
  adjust: 'تنظیم دستی'
};

const KIND_TONE: Record<CreditKind, 'primary' | 'steel' | 'warning' | 'danger' | 'neutral'> = {
  limit: 'primary',
  usage: 'danger',
  release: 'steel',
  expiry: 'warning',
  adjust: 'neutral'
};

/** The ledger stores unsigned amounts; the sign is implied by the movement kind. */
const signedAmount = (e: CreditEntry): number =>
  e.kind === 'usage' || e.kind === 'expiry' ? -Math.abs(e.amount) : e.amount;

const MILLION = 1_000_000;

export default function BuyerCredit() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const createTicket = db.createTicket;
  const toast = useUi((s) => s.toast);
  const navigate = useNavigate();

  const me = currentUser(db);
  const company = companyOfUser(db, db.currentUserId);
  const canManageCredit = can(me?.role ?? 'buyer', 'credit.manage');

  const [kind, setKind] = useState<string>('all');
  const [q, setQ] = useState('');
  const [askOpen, setAskOpen] = useState(false);
  const [askAmount, setAskAmount] = useState('');
  const [askReason, setAskReason] = useState('');

  const entries = useMemo(
    () =>
      db.creditEntries
        .filter((e) => company && e.companyId === company.id)
        .slice()
        .sort((a, b) => a.at.localeCompare(b.at)),
    [db, company]
  );
  const newestFirst = useMemo(() => entries.slice().reverse(), [entries]);

  const limit = company?.creditLimit ?? 0;
  const used = company?.creditUsed ?? 0;
  const available = Math.max(0, limit - used);
  const utilization = limit ? Math.round((used / limit) * 100) : 0;

  const invoices = useMemo(
    () => db.invoices.filter((i) => company && i.companyId === company.id),
    [db, company]
  );
  const openInvoices = invoices.filter((i) => i.status === 'issued' || i.status === 'overdue');
  const overdue = openInvoices.filter((i) => i.status === 'overdue');

  const series = useMemo(() => {
    const buckets = new Map<string, { delta: number; balance: number }>();
    entries.forEach((e) => {
      const key = e.at.slice(0, 7);
      const prev = buckets.get(key) ?? { delta: 0, balance: 0 };
      buckets.set(key, { delta: prev.delta + signedAmount(e), balance: e.balanceAfter });
    });
    return [...buckets.entries()].map(([key, v]) => ({
      month: formatShortDate(`${key}-15`, locale),
      delta: Math.round(v.delta / MILLION),
      balance: Math.round(v.balance / MILLION)
    }));
  }, [entries, locale]);

  const filtered = useMemo(() => {
    const norm = (s: string) => s.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ').trim().toLowerCase();
    const needle = norm(q);
    return newestFirst.filter((e) => {
      if (kind !== 'all' && e.kind !== kind) return false;
      if (!needle) return true;
      const actor = userById(db, e.actorId);
      return norm(`${e.note} ${KIND_FA[e.kind]} ${e.id} ${actor?.nameFa ?? ''}`).includes(needle);
    });
  }, [newestFirst, kind, q, db]);

  const totals = useMemo(() => {
    let inSum = 0;
    let outSum = 0;
    entries.forEach((e) => {
      const v = signedAmount(e);
      if (v >= 0) inSum += v;
      else outSum += Math.abs(v);
    });
    return { inSum, outSum };
  }, [entries]);

  const submitAsk = () => {
    if (!company) return;
    const ticket = createTicket({
      subject: askAmount.trim()
        ? `درخواست افزایش سقف اعتبار به ${askAmount.trim()}`
        : 'درخواست بررسی مجدد سقف اعتبار',
      category: 'credit',
      priority: utilization >= 85 ? 'high' : 'normal',
      body: [
        `شرکت: ${company.name}`,
        `سقف فعلی: ${formatCurrency(limit, locale)}`,
        `درگیر: ${formatCurrency(used, locale)} (${utilization}٪)`,
        askAmount.trim() ? `مبلغ درخواستی: ${askAmount.trim()}` : '',
        `سررسید اعتبار: ${company.creditExpiresAt}`,
        '',
        askReason.trim() || 'به دلیل افزایش حجم پروژه‌ها به اعتبار بیشتر نیاز داریم.'
      ]
        .filter(Boolean)
        .join('\n')
    });
    setAskOpen(false);
    if (ticket) {
      toast(bi(`تیکت ${ticket.id} برای واحد مالی ثبت شد`, `Ticket ${ticket.id} sent to finance`), 'success');
      navigate(`/app/support/${ticket.id}`);
    } else {
      toast(bi('ثبت درخواست ناموفق بود؛ دوباره تلاش کنید', 'Could not submit the request'), 'error');
    }
  };

  if (!company || !me) {
    return (
      <div>
        <PageHeader eyebrow={bi('اعتبار', 'Trade credit')} title={bi('اعتبار تجاری', 'Trade credit')} />
        <EmptyState
          icon={<Wallet size={22} />}
          title={bi('پروندهٔ شرکتی به این حساب متصل نیست', 'No company profile linked to this account')}
          description={bi('برای دیدن گردش اعتبار، حساب شما باید به پروندهٔ شرکت متصل باشد.', 'Link your account to a company profile to see the credit ledger.')}
          action={<Link to="/app/profile"><Button size="sm">{bi('تکمیل پروفایل', 'Complete profile')}</Button></Link>}
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={bi('اعتبار تجاری', 'Trade credit')}
        title={bi(`اعتبار ${company.name}`, `Credit desk — ${company.name}`)}
        subtitle={bi(
          `سقف مصوب ${formatCurrency(limit, locale)} با دورهٔ پرداخت ${formatNumber(company.paymentTermsDays, locale)} روزه. تمام حرکات زیر توسط واحد مالی مهار ثبت شده و قابل ممیزی است.`,
          `Approved ceiling ${formatCurrency(limit, locale)} on ${company.paymentTermsDays}-day terms. Every movement below is booked by MAHAR finance.`
        )}
        actions={
          <>
            <Link to="/app/invoices">
              <Button variant="outline" size="sm">
                <FileText size={15} /> {bi('فاکتورها', 'Invoices')}
              </Button>
            </Link>
            <Button size="sm" onClick={() => setAskOpen(true)}>
              <ArrowLeft size={15} /> {bi('درخواست افزایش اعتبار', 'Request more credit')}
            </Button>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={bi('سقف اعتبار', 'Credit limit')}
          value={formatCurrency(limit, locale)}
          hint={bi(`شرایط پرداخت ${formatNumber(company.paymentTermsDays, locale)} روزه`, `${company.paymentTermsDays}-day terms`)}
          icon={<Wallet size={17} />}
          tone="primary"
        />
        <StatCard
          label={bi('اعتبار درگیر', 'In use')}
          value={formatCurrency(used, locale)}
          hint={bi(`${formatNumber(utilization, locale)}٪ از سقف مصرف شده`, `${utilization}% of the ceiling consumed`)}
          icon={<BadgePercent size={17} />}
          tone="warning"
        />
        <StatCard
          label={bi('قابل استفاده', 'Available now')}
          value={formatCurrency(available, locale)}
          hint={bi('برای ثبت سفارش اعتباری', 'Usable on a credit order')}
          icon={<ShieldCheck size={17} />}
          tone={available > 0 ? 'steel' : 'danger'}
        />
        <StatCard
          label={bi('سررسید اعتبار', 'Credit validity')}
          value={<span dir="ltr" className="font-mono text-[1.4rem]">{company.creditExpiresAt}</span>}
          hint={bi('تمدید پس از تسویه فاکتورهای سررسیدشده', 'Renewed after settled invoices')}
          icon={<CalendarClock size={17} />}
          tone={overdue.length ? 'danger' : 'deep'}
        />
      </div>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-extrabold">{bi('گردش اعتبار در زمان', 'Credit movement over time')}</h2>
              <p className="mt-1 text-[11.5px] text-white/40">
                {bi('میله‌ها: مبلغ هر حرکت (میلیون تومان) — خط: ماندهٔ قابل استفاده', 'Bars: movement amount (M Toman) — line: available balance')}
              </p>
            </div>
            <Badge tone={utilization >= 85 ? 'danger' : utilization >= 60 ? 'warning' : 'primary'}>
              {bi(`ماندهٔ امروز ${formatNumber(Math.round(available / MILLION), locale)} م.ت`, `${Math.round(available / MILLION)}M left today`)}
            </Badge>
          </div>
          {series.length ? (
            <div className="h-[280px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={series} margin={{ top: 6, right: 10, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.3)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis
                    yAxisId="left"
                    tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={44}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fill: 'rgb(var(--text-secondary) / 0.55)', fontSize: 10.5 }}
                    axisLine={false}
                    tickLine={false}
                    width={44}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgb(var(--primary) / 0.07)' }}
                    contentStyle={{
                      background: 'rgb(var(--surface-deep))',
                      border: '1px solid rgb(var(--border) / 0.6)',
                      borderRadius: 14,
                      fontSize: 12,
                      color: 'rgb(var(--text-primary))'
                    }}
                    formatter={(v, name) => [`${v} ${bi('م.ت', 'M')}`, name]}
                  />
                  <Legend wrapperStyle={{ fontSize: 11, color: 'rgb(var(--text-secondary) / 0.85)' }} iconType="circle" />
                  <Bar yAxisId="left" dataKey="delta" name={bi('حرکت اعتبار', 'Movement')} radius={[6, 6, 4, 4]} maxBarSize={30}>
                    {series.map((d, i) => (
                      <Cell key={i} fill={d.delta >= 0 ? 'rgb(var(--steel))' : 'rgb(var(--danger))'} />
                    ))}
                  </Bar>
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="balance"
                    name={bi('ماندهٔ قابل استفاده', 'Available balance')}
                    stroke="rgb(var(--primary))"
                    strokeWidth={2.4}
                    dot={{ r: 3.4, fill: 'rgb(var(--primary))', strokeWidth: 0 }}
                    activeDot={{ r: 5 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState
              icon={<Wallet size={22} />}
              title={bi('هنوز حرکتی در اعتبار ثبت نشده', 'No credit movements yet')}
              description={bi('با اولین سفارش اعتباری یا تأیید سقف، گردش اینجا نمایش داده می‌شود.', 'The ledger appears once your ceiling is approved or a credit order is placed.')}
              action={<Link to="/catalog"><Button size="sm">{bi('رفتن به کاتالوگ', 'Browse catalog')}</Button></Link>}
            />
          )}
        </Card>

        <div className="space-y-3.5">
          <Card className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-[15px] font-extrabold">{bi('نرخ مصرف', 'Utilisation')}</h2>
                <p className="mt-1 text-[11.5px] text-white/40">
                  {bi('هرچه به سقف نزدیک‌تر، ثبت سفارش اعتباری نیازمند تأیید مالی دارد.', 'Near the ceiling, credit orders need finance approval.')}
                </p>
              </div>
              <ProgressRing
                value={utilization}
                size={92}
                stroke={9}
                tone={utilization >= 85 ? 'rgb(var(--danger))' : utilization >= 60 ? 'rgb(var(--warning))' : 'rgb(var(--primary))'}
              >
                <p className="display-num text-[17px] font-extrabold">{formatNumber(utilization, locale)}٪</p>
                <p className="text-[9.5px] text-white/40">{bi('مصرف', 'used')}</p>
              </ProgressRing>
            </div>

            <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.07]" dir="ltr">
              <div
                className={
                  utilization >= 85
                    ? 'h-full rounded-full bg-danger transition-[width] duration-500'
                    : utilization >= 60
                      ? 'h-full rounded-full bg-warning transition-[width] duration-500'
                      : 'h-full rounded-full bg-primary transition-[width] duration-500'
                }
                style={{ width: `${Math.min(100, utilization)}%` }}
              />
            </div>

            <dl className="mt-4 space-y-2 text-[11.5px]">
              <div className="flex items-center justify-between">
                <dt className="text-white/45">{bi('جمع آزادسازی‌ها', 'Total released')}</dt>
                <dd className="display-num font-bold text-success">{formatCurrency(totals.inSum, locale)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-white/45">{bi('جمع درگیری‌ها', 'Total consumed')}</dt>
                <dd className="display-num font-bold text-danger">{formatCurrency(totals.outSum, locale)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-white/45">{bi('آخرین حرکت', 'Last movement')}</dt>
                <dd className="text-white/70">{newestFirst[0] ? formatDate(newestFirst[0].at, locale) : bi('—', '—')}</dd>
              </div>
            </dl>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <Lock size={15} className="text-warning" />
              <h2 className="text-[13.5px] font-extrabold">{bi('تغییر سقف توسط خریدار ممکن نیست', 'Buyers cannot edit the ceiling')}</h2>
            </div>
            <p className="mt-2 text-[11.5px] leading-6 text-white/45">
              {bi(
                canManageCredit
                  ? 'این حساب دسترسی مالی کارکنان را دارد؛ ثبت مستقیم امکان‌پذیر است.'
                  : 'ثبت و تغییر سقف اعتبار عملیات واحد مالی مهار است (مجوز credit.manage). مسیر رسمی خریدار، ثبت تیکت اعتباری و بررسی مدارک پروژه و سابقهٔ پرداخت است.',
                canManageCredit
                  ? 'This account holds staff finance rights; direct booking is available.'
                  : 'Setting the ceiling is a MAHAR finance operation (credit.manage). The buyer path is a credit ticket reviewed against project documents and payment history.'
              )}
            </p>
            <ul className="mt-3 space-y-1.5 text-[11.5px] text-white/55">
              {[
                bi('ارائهٔ قرارداد یا دستور کار پروژهٔ جدید', 'A contract or work order for the new phase'),
                bi('تسویهٔ فاکتورهای سررسیدشده', 'Settled invoices past their due date'),
                bi('سابقهٔ پرداخت منظم در دورهٔ گذشته', 'On-time payment history in the last cycle')
              ].map((r) => (
                <li key={r} className="flex items-start gap-2">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
                  {r}
                </li>
              ))}
            </ul>
            <Button className="mt-3.5 w-full" size="sm" onClick={() => setAskOpen(true)}>
              {bi('ثبت درخواست افزایش اعتبار', 'Submit a credit increase request')}
            </Button>
            {overdue.length ? (
              <p className="mt-2.5 flex items-start gap-1.5 text-[11px] text-danger">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                {bi(`${formatNumber(overdue.length, locale)} فاکتور سررسیدشده دارید؛ تا تسویه، سقف افزایش نمی‌یابد.`, `${overdue.length} overdue invoice(s) block any ceiling increase.`)}
              </p>
            ) : null}
          </Card>
        </div>
      </div>

      <Card className="mt-3.5 p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-[15px] font-extrabold">{bi('دفتر گردش اعتبار', 'Credit ledger')}</h2>
            <p className="mt-1 text-[11.5px] text-white/40">
              {bi(`${formatNumber(filtered.length, locale)} از ${formatNumber(entries.length, locale)} حرکت نمایش داده می‌شود`, `${filtered.length} of ${entries.length} movements shown`)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/30" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={bi('جستجو در یادداشت یا ثبت‌کننده', 'Search note or author')}
                className="h-10 w-full ps-9 text-xs sm:w-64"
                aria-label={bi('جستجو', 'Search')}
              />
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setQ('');
                setKind('all');
              }}
              className={q || kind !== 'all' ? '' : 'invisible'}
            >
              <X size={14} /> {bi('پاک‌سازی', 'Clear')}
            </Button>
          </div>
        </div>

        <Tabs
          className="mt-4"
          value={kind}
          onChange={setKind}
          tabs={[
            { key: 'all', label: bi('همه', 'All') },
            ...(Object.keys(KIND_FA) as CreditKind[]).map((k) => ({
              key: k,
              label: KIND_FA[k],
              count: entries.filter((e) => e.kind === k).length
            }))
          ]}
        />

        {filtered.length ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-start text-[12px]">
              <thead>
                <tr className="text-[11px] text-white/40">
                  <th className="whitespace-nowrap px-3 py-2.5 text-start font-medium">{bi('تاریخ', 'Date')}</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-start font-medium">{bi('نوع', 'Kind')}</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-end font-medium">{bi('مبلغ', 'Amount')}</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-end font-medium">{bi('مانده', 'Balance')}</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-start font-medium">{bi('یادداشت', 'Note')}</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-start font-medium">{bi('ثبت‌کننده', 'Booked by')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {filtered.map((e) => {
                  const actor = userById(db, e.actorId);
                  const value = signedAmount(e);
                  return (
                    <tr key={e.id} className="transition hover:bg-white/[0.025]">
                      <td className="whitespace-nowrap px-3 py-3 text-white/60">{formatDate(e.at, locale)}</td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <Badge tone={KIND_TONE[e.kind]}>{KIND_FA[e.kind]}</Badge>
                      </td>
                      <td className={`display-num whitespace-nowrap px-3 py-3 text-end font-bold ${value >= 0 ? 'text-success' : 'text-danger'}`}>
                        {value >= 0 ? '+' : '−'}
                        {formatCurrency(Math.abs(value), locale)}
                      </td>
                      <td className="display-num whitespace-nowrap px-3 py-3 text-end font-semibold text-white/75">
                        {formatCurrency(e.balanceAfter, locale)}
                      </td>
                      <td className="px-3 py-3 text-white/55">{e.note}</td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <span className="text-white/65">{actor?.nameFa ?? bi('سامانه', 'system')}</span>
                        {actor ? <span className="ms-1.5 text-[10.5px] text-white/30">{actor.titleFa}</span> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="mt-4">
            <EmptyState
              icon={<Wallet size={22} />}
              title={entries.length ? bi('موردی با این فیلترها نیست', 'No rows match these filters') : bi('دفتر اعتبار خالی است', 'The credit ledger is empty')}
              description={
                entries.length
                  ? bi('فیلتر نوع یا عبارت جستجو را تغییر دهید.', 'Change the kind filter or search term.')
                  : bi('پس از تأیید پروندهٔ اعتباری، حرکات اینجا ثبت می‌شود.', 'Movements appear once your credit file is approved.')
              }
              action={
                entries.length ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setQ('');
                      setKind('all');
                    }}
                  >
                    {bi('حذف فیلترها', 'Reset filters')}
                  </Button>
                ) : (
                  <Link to="/app/support"><Button size="sm">{bi('پیگیری اعتبار از پشتیبانی', 'Ask support about credit')}</Button></Link>
                )
              }
            />
          </div>
        )}
      </Card>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold">{bi('خط مشی اعتبار و خرید', 'Credit & purchase policy')}</h2>
          <p className="mt-1 text-[11.5px] text-white/40">{bi('مقادیر رسمی پلتفرم — توسط مهار تنظیم می‌شود', 'Official platform values — set by MAHAR')}</p>
          <dl className="mt-3 grid grid-cols-2 gap-2.5 text-[11.5px]">
            {[
              { k: bi('حداقل مبلغ سفارش', 'Minimum order'), v: formatCurrency(db.settings.minOrderAmount, locale) },
              { k: bi('اعتبار پیش‌فاکتور', 'Quote validity'), v: bi(`${formatNumber(db.settings.quoteValidDays, locale)} روز`, `${db.settings.quoteValidDays} days`) },
              { k: bi('ارسال رایگان از', 'Free shipping from'), v: formatCurrency(db.settings.freeShippingFrom, locale) },
              { k: bi('هزینهٔ حمل ثابت', 'Flat shipping'), v: formatCurrency(db.settings.shippingFlat, locale) },
              { k: bi('مالیات بر ارزش افزوده', 'VAT'), v: `${formatNumber(Math.round(db.settings.vatRate * 100), locale)}٪` },
              { k: bi('اعتبار پیش‌فرض مشتریان جدید', 'Default credit for new accounts'), v: formatCurrency(db.settings.creditDefault, locale) }
            ].map((row) => (
              <div key={row.k} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                <dt className="text-white/40">{row.k}</dt>
                <dd className="display-num mt-1 font-bold">{row.v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-[11px] leading-6 text-white/40">
            {bi(
              'اعتبار در زمان ثبت سفارش درگیر و با تسویهٔ فاکتور آزاد می‌شود. در صورت انقضای دوره، ماندهٔ آزاد پس از بررسی مجدد واحد مالی بازیابی می‌گردد.',
              'Credit is reserved at order time and released on invoice settlement. After a lapsed period, the freed balance is restored once finance reviews the file.'
            )}
          </p>
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[15px] font-extrabold">{bi('فاکتورهای باز', 'Open invoices')}</h2>
            <Link to="/app/invoices" className="text-[11.5px] font-semibold text-primary hover:underline">
              {bi('همهٔ فاکتورها', 'All invoices')}
            </Link>
          </div>
          {openInvoices.length ? (
            <ul className="mt-3 space-y-2.5">
              {openInvoices.slice(0, 5).map((i) => {
                const order = db.orders.find((o) => o.id === i.orderId);
                return (
                  <li key={i.id} className="surface-soft flex items-center gap-3 p-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-bold">
                        <span className="font-mono text-[11px] text-white/40">{i.id}</span>
                        {order ? ` · ${ORDER_STATUS_LABEL[order.status]}` : ''}
                      </p>
                      <p className="mt-0.5 text-[11px] text-white/40">
                        {bi('سررسید', 'Due')} {formatDate(i.dueAt, locale)}
                      </p>
                    </div>
                    <div className="shrink-0 text-end">
                      <p className="display-num text-[12.5px] font-extrabold">{formatCurrency(i.total, locale)}</p>
                      <Badge tone={i.status === 'overdue' ? 'danger' : 'steel'} className="mt-1">
                        {i.status === 'overdue' ? bi('سررسید گذشته', 'Overdue') : bi('صادر شده', 'Issued')}
                      </Badge>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="mt-3">
              <EmptyState
                icon={<FileText size={20} />}
                title={bi('فاکتور بازی ندارید', 'No open invoices')}
                description={bi('همهٔ فاکتورها تسویه شده‌اند؛ سابقهٔ پرداخت منظم، سریع‌ترین مسیر افزایش سقف است.', 'Everything is settled — a clean payment history is the fastest route to a higher ceiling.')}
              />
            </div>
          )}
        </Card>
      </div>

      <Modal
        open={askOpen}
        onClose={() => setAskOpen(false)}
        title={bi('درخواست افزایش سقف اعتبار', 'Request a credit increase')}
        description={bi('درخواست شما به‌صورت تیکت مالی ثبت و توسط واحد مالی بررسی می‌شود.', 'This is filed as a finance ticket and reviewed by MAHAR finance.')}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setAskOpen(false)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Button size="sm" onClick={submitAsk}>
              {bi('ثبت درخواست', 'Submit request')}
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3 text-[11.5px]">
            <div>
              <p className="text-white/40">{bi('سقف فعلی', 'Current ceiling')}</p>
              <p className="display-num mt-1 font-bold">{formatCurrency(limit, locale)}</p>
            </div>
            <div>
              <p className="text-white/40">{bi('قابل استفاده', 'Available')}</p>
              <p className="display-num mt-1 font-bold text-warning">{formatCurrency(available, locale)}</p>
            </div>
          </div>
          <Field label={bi('مبلغ درخواستی (تومان)', 'Requested amount (Toman)')} hint={bi('اختیاری — اگر عدد مشخصی مدنظرتان است.', 'Optional — if you have a target figure.')}>
            <Input value={askAmount} onChange={(e) => setAskAmount(e.target.value)} placeholder="مثلاً ۲۰۰٬۰۰۰٬۰۰۰" inputMode="text" />
          </Field>
          <Field label={bi('دلیل و مستندات', 'Reason and supporting documents')} hint={bi('حداقل ۲۰ نویسه؛ نام پروژه و مبلغ تقریبی را بنویسید.', 'At least 20 characters; name the project and rough value.')}>
            <Textarea
              value={askReason}
              onChange={(e) => setAskReason(e.target.value)}
              placeholder={bi('مثلاً: فاز ۳ برج، ۱۴۰۰ متر مربع سقف، نیاز به ۳۵۰۰ جک…', 'e.g. Tower phase 3, 1,400 m² of slab, 3,500 jacks…')}
            />
          </Field>
          {askReason.trim().length > 0 && askReason.trim().length < 20 ? (
            <p className="text-[11px] text-danger">{bi('توضیح کوتاه است؛ حداقل ۲۰ نویسه لازم است.', 'The note is too short — 20 characters minimum.')}</p>
          ) : null}
          <p className="text-[11px] leading-6 text-white/40">
            {bi('پاسخ معمولاً ظرف یک روز کاری در بخش پشتیبانی اعلام می‌شود.', 'A reply usually lands within one working day in the support desk.')}
          </p>
        </div>
      </Modal>
    </div>
  );
}
