/**
 * Buyer panel — RFQ tracker (route /app/rfq).
 * Lists only the signed-in buyer's own company requests for quotation.
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  ArrowLeft,
  ClipboardList,
  Clock,
  FileCheck2,
  Hourglass,
  Plus,
  Repeat,
  Search,
  Target,
  TrendingUp
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, Input, PageHeader, Select, StatCard, Tabs } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { companyOfUser, rfqsOfCompany } from '@/lib/mahar';
import { RFQ_STATUS_LABEL } from '@/data/mahar/catalog';
import type { Rfq, RfqStatus } from '@/types/mahar';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { cn, relativeTime } from '@/lib/utils';
import { useBi, useLocale } from '@/lib/bi';

const norm = (s: string) => s.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ').trim().toLowerCase();

const OPEN_STATES: RfqStatus[] = ['new', 'review', 'quoted', 'accepted'];

/** Proforma value of an RFQ: line totals + shipping + VAT (no shared helper exists for quotes). */
function quoteValue(r: Rfq, vatRate: number): number | null {
  if (!r.quote) return null;
  const net = r.quote.lines.reduce((s, l) => s + l.qty * l.unitPrice * (1 - l.discountPct / 100), 0);
  return Math.round(net + r.quote.shipping + net * vatRate);
}

/** Hours between submission and the first «پیش‌فاکتور» timeline entry, else last update. */
function responseHours(r: Rfq): number | null {
  if (r.status === 'new') return null;
  const hit = r.timeline.find((t) => norm(t.label).includes('پیش‌فاکتور')) ?? r.timeline[r.timeline.length - 1];
  const at = hit?.at ?? r.updatedAt;
  const ms = new Date(at).getTime() - new Date(r.createdAt).getTime();
  return ms > 0 ? ms / 36e5 : null;
}

const STATUS_KEYS: RfqStatus[] = ['new', 'review', 'quoted', 'accepted', 'ordered', 'closed', 'rejected'];

const statusTone = (s: RfqStatus): 'primary' | 'steel' | 'deep' | 'warning' | 'danger' | 'muted' =>
  s === 'quoted' ? 'primary' : s === 'accepted' ? 'steel' : s === 'ordered' ? 'deep' : s === 'new' ? 'warning' : s === 'rejected' ? 'danger' : 'muted';

export default function BuyerRfqs() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();

  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('updated');

  const companyId = companyOfUser(db, db.currentUserId)?.id;
  const vatRate = db.settings.vatRate;
  const rfqs = useMemo(() => (companyId ? rfqsOfCompany(db, companyId) : []), [db, companyId]);

  const open = rfqs.filter((r) => OPEN_STATES.includes(r.status));
  const quoted = rfqs.filter((r) => r.status === 'quoted');
  const ordered = rfqs.filter((r) => r.status === 'ordered');
  const waitingValue = quoted.reduce((s, r) => s + (quoteValue(r, vatRate) ?? 0), 0);
  const responses = rfqs.map(responseHours).filter((h): h is number => h !== null);
  const avgResponse = responses.length ? responses.reduce((a, b) => a + b, 0) / responses.length : null;

  const pipeline = useMemo(
    () =>
      STATUS_KEYS.map((s) => ({ state: RFQ_STATUS_LABEL[s] ?? s, count: rfqs.filter((r) => r.status === s).length })).filter(
        (d) => d.count > 0
      ),
    [rfqs]
  );

  const matches = (r: Rfq): boolean => {
    if (tab !== 'all' && r.status !== tab) return false;
    const nq = norm(q);
    if (!nq) return true;
    return (
      norm(r.id).includes(nq) ||
      norm(r.projectName).includes(nq) ||
      norm(r.city).includes(nq) ||
      norm(r.projectType).includes(nq) ||
      r.items.some((i) => norm(i.code).includes(nq) || norm(i.note).includes(nq))
    );
  };

  const shown = useMemo(() => {
    const list = rfqs.filter(matches);
    switch (sort) {
      case 'created':
        return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      case 'value':
        return [...list].sort((a, b) => (quoteValue(b, vatRate) ?? 0) - (quoteValue(a, vatRate) ?? 0));
      case 'area':
        return [...list].sort((a, b) => b.areaM2 - a.areaM2);
      default:
        return [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    /* eslint-disable react-hooks/exhaustive-deps */
  }, [rfqs, tab, q, sort, vatRate]);

  return (
    <div>
      <PageHeader
        eyebrow={bi('پنل خریدار', 'Buyer panel')}
        title={bi('استعلام‌های قیمت', 'Requests for quotation')}
        subtitle={bi(
          'پیگیری پرونده‌های فنی و پیش‌فاکتورهای شرکت شما — پاسخ کارشناسی معمولاً در همان روز کاری صادر می‌شود.',
          'Track your company’s technical files and proforma offers — the desk usually answers the same working day.'
        )}
        actions={
          <>
            <Link to="/guides">
              <Button variant="outline" size="sm">
                <FileCheck2 size={15} /> {bi('راهنمای انتخاب', 'Selection guides')}
              </Button>
            </Link>
            <Link to="/rfq">
              <Button size="sm">
                <Plus size={15} /> {bi('استعلام جدید', 'New RFQ')}
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={bi('استعلام‌های باز', 'Open RFQs')}
          value={formatNumber(open.length, locale)}
          hint={bi('در بررسی یا در انتظار تصمیم شما', 'In review or awaiting your decision')}
          icon={<ClipboardList size={17} />}
          tone="primary"
        />
        <StatCard
          label={bi('پیش‌فاکتور آماده', 'Proforma ready')}
          value={formatNumber(quoted.length, locale)}
          hint={bi('منتظر تأیید شماست', 'Waiting for your acceptance')}
          icon={<Target size={17} />}
          tone={quoted.length ? 'warning' : 'steel'}
        />
        <StatCard
          label={bi('تبدیل‌شده به سفارش', 'Converted to orders')}
          value={formatNumber(ordered.length, locale)}
          hint={bi('پیش‌فاکتور پذیرفته و سفارش شد', 'Accepted and turned into orders')}
          icon={<TrendingUp size={17} />}
          tone="deep"
        />
        <StatCard
          label={bi('میانگین زمان پاسخ', 'Average response time')}
          value={avgResponse === null ? '—' : bi(`${formatNumber(Math.round(avgResponse), locale)} ساعت`, `${Math.round(avgResponse)} h`)}
          hint={bi(`SLA پلتفرم ${db.settings.responseSlaHours} ساعت`, `${db.settings.responseSlaHours} h platform SLA`)}
          icon={<Hourglass size={17} />}
          tone="steel"
        />
      </div>

      <Card className="mt-3.5 p-4 sm:p-5">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[{ key: 'all', label: bi('همه', 'All'), count: rfqs.length }, ...STATUS_KEYS.map((s) => ({
            key: s,
            label: RFQ_STATUS_LABEL[s] ?? s,
            count: rfqs.filter((r) => r.status === s).length
          }))]}
        />

        <div className="mt-3.5 grid gap-2.5 sm:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/30" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={bi('شناسه استعلام، نام پروژه، شهر یا کد کالا…', 'RFQ id, project, city or product code…')}
              className="ps-9"
              aria-label={bi('جستجو در استعلام‌ها', 'Search RFQs')}
            />
          </div>
          <Select value={sort} onChange={(e) => setSort(e.target.value)} aria-label={bi('ترتیب', 'Sort')}>
            <option value="updated">{bi('آخرین به‌روزرسانی', 'Last updated')}</option>
            <option value="created">{bi('تاریخ ثبت', 'Submitted')}</option>
            <option value="value">{bi('ارزش پیش‌فاکتور', 'Proforma value')}</option>
            <option value="area">{bi('متراژ پروژه', 'Project area')}</option>
          </Select>
        </div>

        {!rfqs.length ? (
          <div className="mt-3">
            <EmptyState
              icon={<ClipboardList size={22} />}
              title={bi('استعلامی ثبت نشده است', 'No RFQs yet')}
              description={bi('برای پروژه‌هایی که تعداد یا مشخصات فنی‌شان قطعی نیست، استعلام بفرستید تا کارشناس MAHAR پیش‌فاکتور صادر کند.', 'Send an RFQ for projects with open quantities or specs and the technical desk will issue a proforma.')}
              action={
                <Link to="/rfq">
                  <Button size="sm">{bi('شروع استعلام', 'Start an RFQ')}</Button>
                </Link>
              }
            />
          </div>
        ) : !shown.length ? (
          <div className="mt-3">
            <EmptyState
              icon={<Search size={22} />}
              title={bi('موردی با این فیلترها نیست', 'Nothing matches these filters')}
              action={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setTab('all');
                    setQ('');
                  }}
                >
                  {bi('پاک کردن فیلترها', 'Clear filters')}
                </Button>
              }
            />
          </div>
        ) : (
          <>
            <div className="mt-3.5 hidden overflow-x-auto rounded-2xl border border-white/[0.07] lg:block">
              <table className="w-full min-w-[960px] text-[12.5px]">
                <thead>
                  <tr className="border-b border-white/10 bg-white/[0.03] text-[11px] text-white/45">
                    <th className="px-3 py-2.5 text-start font-semibold">{bi('شناسه', 'RFQ')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{bi('پروژه', 'Project')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{bi('شهر', 'City')}</th>
                    <th className="px-3 py-2.5 text-end font-semibold">{bi('متراژ', 'Area')}</th>
                    <th className="px-3 py-2.5 text-end font-semibold">{bi('اقلام', 'Lines')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{bi('وضعیت', 'Status')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{bi('به‌روزرسانی', 'Updated')}</th>
                    <th className="px-3 py-2.5 text-end font-semibold">{bi('پیش‌فاکتور', 'Proforma')}</th>
                    <th className="px-3 py-2.5 text-end font-semibold">{bi('عملیات', 'Action')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => {
                    const value = quoteValue(r, vatRate);
                    return (
                      <tr
                        key={r.id}
                        className={cn(
                          'border-b border-white/[0.05] transition last:border-0 hover:bg-white/[0.03]',
                          r.status === 'quoted' && 'bg-primary/[0.05] hover:bg-primary/[0.08]'
                        )}
                      >
                        <td className="px-3 py-3">
                          <Link to={`/app/rfq/${r.id}`} className="font-mono text-[12px] font-bold text-primary hover:underline">
                            {r.id}
                          </Link>
                          <p className="mt-0.5 text-[10.5px] text-white/35">{formatDate(r.createdAt, locale)}</p>
                        </td>
                        <td className="px-3 py-3">
                          <p className="max-w-[16rem] truncate font-semibold">{r.projectName}</p>
                          <p className="mt-0.5 text-[10.5px] text-white/35">
                            {r.projectType} · {r.stage}
                            {r.priority === 'urgent' ? <span className="ms-1 text-warning">{bi('فوری', 'urgent')}</span> : null}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-white/60">{r.city}</td>
                        <td className="display-num px-3 py-3 text-end">{formatNumber(r.areaM2, locale)} m²</td>
                        <td className="display-num px-3 py-3 text-end">{formatNumber(r.items.length, locale)}</td>
                        <td className="px-3 py-3">
                          <Badge tone={statusTone(r.status)}>{RFQ_STATUS_LABEL[r.status] ?? r.status}</Badge>
                        </td>
                        <td className="px-3 py-3 text-[11px] text-white/40">{relativeTime(r.updatedAt, locale)}</td>
                        <td className="display-num px-3 py-3 text-end font-bold">
                          {value !== null ? formatCurrency(value, locale) : <span className="text-[11px] font-normal text-white/30">{bi('در انتظار', 'pending')}</span>}
                        </td>
                        <td className="px-3 py-3 text-end">
                          <Link to={`/app/rfq/${r.id}`}>
                            <Button size="sm" variant={r.status === 'quoted' ? 'primary' : 'outline'} className="px-3">
                              {r.status === 'quoted' ? bi('بررسی پیش‌فاکتور', 'Review offer') : bi('مشاهده', 'Open')} <ArrowLeft size={13} />
                            </Button>
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="mt-3.5 space-y-3 lg:hidden">
              {shown.map((r) => {
                const value = quoteValue(r, vatRate);
                return (
                  <li key={r.id} className={cn('p-3.5', r.status === 'quoted' ? 'border-primary/30 bg-primary/[0.06]' : 'surface-soft')}>
                    <Link to={`/app/rfq/${r.id}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-mono text-[12px] font-bold text-primary">{r.id}</p>
                          <p className="mt-0.5 truncate text-[13px] font-bold">{r.projectName}</p>
                        </div>
                        <Badge tone={statusTone(r.status)}>{RFQ_STATUS_LABEL[r.status] ?? r.status}</Badge>
                      </div>
                      <p className="mt-1.5 text-[11px] text-white/40">
                        {r.city} · {formatNumber(r.areaM2, locale)} m² · {formatNumber(r.items.length, locale)} {bi('قلم', 'lines')} · {r.projectType}
                      </p>
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <p className="display-num text-[12.5px] font-bold text-primary">
                          {value !== null ? formatCurrency(value, locale) : bi('پیش‌فاکتور صادر نشده', 'no proforma yet')}
                        </p>
                        <span className="text-[10.5px] text-white/35">{relativeTime(r.updatedAt, locale)}</span>
                      </div>
                    </Link>
                    <Link to={`/app/rfq/${r.id}`} className="mt-2.5 block">
                      <Button size="sm" variant={r.status === 'quoted' ? 'primary' : 'outline'} className="w-full">
                        {r.status === 'quoted' ? bi('بررسی پیش‌فاکتور', 'Review offer') : bi('مشاهدهٔ پرونده', 'Open file')}
                      </Button>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Card>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold">{bi('قیف استعلام‌ها', 'RFQ pipeline')}</h2>
          <p className="mt-1 text-[11.5px] text-white/40">{bi('تعداد پرونده‌ها در هر وضعیت', 'Files per status')}</p>
          {pipeline.length ? (
            <div className="mt-2 h-[220px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pipeline} margin={{ top: 8, right: 8, left: -22, bottom: 0 }} layout="vertical">
                  <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.3)" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 10.5 }} axisLine={false} tickLine={false} />
                  <YAxis
                    type="category"
                    dataKey="state"
                    width={104}
                    tick={{ fill: 'rgb(var(--text-secondary) / 0.8)', fontSize: 10.5 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgb(var(--primary) / 0.08)' }}
                    contentStyle={{
                      background: 'rgb(var(--surface-deep))',
                      border: '1px solid rgb(var(--border) / 0.6)',
                      borderRadius: 14,
                      fontSize: 12,
                      color: 'rgb(var(--text-primary))'
                    }}
                    formatter={(v) => [`${v}`, bi('پرونده', 'files')]}
                  />
                  <Bar dataKey="count" radius={[0, 8, 8, 0]} fill="rgb(var(--primary))" maxBarSize={22} name={bi('پرونده', 'files')} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="mt-3">
              <EmptyState icon={<ClipboardList size={20} />} title={bi('نموداری وجود ندارد', 'Nothing to plot')} />
            </div>
          )}
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[15px] font-extrabold">{bi('اقدام در انتظار شما', 'Action needed from you')}</h2>
            <Badge tone={quoted.length ? 'warning' : 'muted'}>{formatNumber(quoted.length, locale)}</Badge>
          </div>
          {quoted.length ? (
            <>
              <ul className="mt-3 space-y-2.5">
                {quoted.slice(0, 4).map((r) => (
                  <li key={r.id}>
                    <Link to={`/app/rfq/${r.id}`} className="surface-soft flex items-center gap-3 p-3 transition hover:border-primary/35">
                      <span className="icon-tile text-primary">
                        <Target size={17} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-bold">{r.projectName}</p>
                        <p className="mt-0.5 text-[11px] text-white/40">
                          <span className="font-mono">{r.id}</span> · {bi('اعتبار تا', 'valid until')} {r.quote ? formatDate(r.quote.validUntil, locale) : '—'}
                        </p>
                      </div>
                      <p className="display-num shrink-0 text-[12px] font-bold text-primary">{formatCurrency(quoteValue(r, vatRate) ?? 0, locale)}</p>
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="mt-3 flex items-start gap-2 text-[11.5px] leading-6 text-white/45">
                <Clock size={14} className="mt-0.5 shrink-0 text-warning" />
                {bi(`پیش‌فاکتورها ${db.settings.quoteValidDays} روز معتبرند؛ پس از انقضا باید استعلام بازنگری شود.`, `Proforma offers stay valid ${db.settings.quoteValidDays} days, then the request must be re-quoted.`)}
              </p>
            </>
          ) : (
            <p className="mt-3 text-[12px] leading-6 text-white/45">
              {bi('پیش‌فاکتور بازی ندارید. به‌محض صدور، از طریق اعلان‌ها و همین‌جا به شما نمایش داده می‌شود.', 'No open proforma. New offers appear here and in your notifications.')}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to="/rfq">
              <Button size="sm" variant="outline">
                <Plus size={14} /> {bi('استعلام جدید', 'New RFQ')}
              </Button>
            </Link>
            <Link to="/app/orders">
              <Button size="sm" variant="ghost">
                <Repeat size={14} /> {bi('سفارش‌ها', 'Orders')}
              </Button>
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
