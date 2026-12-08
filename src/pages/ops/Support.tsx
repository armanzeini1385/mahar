/**
 * Operations console — support queue.
 * Triage, assignment, SLA and first reply for customer tickets.
 * Data comes from the Mahar store only; writes require ticket.view / ticket.reply.
 */
import { useMemo, useState } from 'react';
import { Link } from '@/components/ops-link';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  AlertOctagon,
  ArrowLeft,
  CalendarClock,
  CheckCheck,
  Inbox,
  LifeBuoy,
  MessageSquarePlus,
  Plus,
  Search,
  Send,
  Smile,
  Star,
  Timer,
  Users
} from 'lucide-react';
import type { Ticket } from '@/types/mahar';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Drawer,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  StatCard,
  Tabs,
  Textarea
} from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { useBi, useLocale } from '@/lib/bi';
import { STAFF_ROLES, can, companyById, currentUser, opsKpis, userById } from '@/lib/mahar';
import { formatDate, formatDateTime, formatNumber, toPersianDigits } from '@/lib/format';

const CATEGORY_FA: Record<Ticket['category'], string> = {
  technical: 'فنی',
  delivery: 'حمل و تحویل',
  invoice: 'مالی',
  credit: 'اعتبار',
  other: 'عمومی'
};
const CATEGORY_EN: Record<Ticket['category'], string> = {
  technical: 'Technical',
  delivery: 'Delivery',
  invoice: 'Billing',
  credit: 'Credit',
  other: 'General'
};
const PRIORITY_FA: Record<Ticket['priority'], string> = { low: 'کم', normal: 'عادی', high: 'فوری' };
const PRIORITY_EN: Record<Ticket['priority'], string> = { low: 'Low', normal: 'Normal', high: 'High' };
const PRIORITY_TONE: Record<Ticket['priority'], 'danger' | 'warning' | 'muted'> = {
  high: 'danger',
  normal: 'warning',
  low: 'muted'
};
const STATUS_FA: Record<Ticket['status'], string> = {
  open: 'باز',
  pending: 'در انتظار مشتری',
  answered: 'پاسخ‌داده‌شده',
  closed: 'بسته'
};
const STATUS_EN: Record<Ticket['status'], string> = {
  open: 'Open',
  pending: 'Pending customer',
  answered: 'Answered',
  closed: 'Closed'
};
const STATUS_TONE: Record<Ticket['status'], 'warning' | 'steel' | 'primary' | 'muted'> = {
  open: 'warning',
  pending: 'steel',
  answered: 'primary',
  closed: 'muted'
};

const CATEGORIES: Ticket['category'][] = ['technical', 'delivery', 'invoice', 'credit', 'other'];
const PRIORITIES: Ticket['priority'][] = ['high', 'normal', 'low'];
const STATUSES: Ticket['status'][] = ['open', 'pending', 'answered', 'closed'];

const HOURS = 36e5;
const DAY = 864e5;

/** Hours a ticket has been waiting on us — measured from the last customer message. */
function waitingHours(t: Ticket): number {
  const last = [...t.messages].reverse().find((m) => m.from === 'customer');
  const from = new Date(last ? last.at : t.createdAt).getTime();
  if (!Number.isFinite(from)) return 0;
  return (Date.now() - from) / HOURS;
}

function ageHours(t: Ticket): number {
  const from = new Date(t.createdAt).getTime();
  return Number.isFinite(from) ? (Date.now() - from) / HOURS : 0;
}

function humanSpan(hours: number, bi: (fa: string, en: string) => string): string {
  if (hours <= 0) return bi('هم‌اکنون', 'just now');
  if (hours < 24) return bi(`${toPersianDigits(Math.round(hours))} ساعت`, `${Math.round(hours)}h`);
  return bi(`${toPersianDigits(Math.round(hours / 24))} روز`, `${Math.round(hours / 24)}d`);
}

const TIP = {
  background: 'rgb(var(--surface-deep))',
  border: '1px solid rgb(var(--border) / 0.6)',
  borderRadius: 14,
  fontSize: 12,
  color: 'rgb(var(--text-primary))'
};

export default function OpsSupport() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const toast = useUi((s) => s.toast);
  const role = currentUser(db)?.role;
  const canView = can(role, 'ticket.view');
  const canReply = can(role, 'ticket.reply');

  const [tab, setTab] = useState<string>('all');
  const [fCategory, setFCategory] = useState('all');
  const [fPriority, setFPriority] = useState('all');
  const [fAssignee, setFAssignee] = useState('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('oldest');
  const [replyFor, setReplyFor] = useState<Ticket | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [creating, setCreating] = useState(false);

  const categoryLabel = (c: Ticket['category']) => bi(CATEGORY_FA[c], CATEGORY_EN[c]);
  const priorityLabel = (p: Ticket['priority']) => bi(PRIORITY_FA[p], PRIORITY_EN[p]);
  const statusLabel = (s: Ticket['status']) => bi(STATUS_FA[s], STATUS_EN[s]);
  const userName = (id: string) => {
    const u = userById(db, id);
    return u ? (locale === 'fa' ? u.nameFa : u.nameEn) : '';
  };

  const staff = useMemo(() => db.users.filter((u) => STAFF_ROLES.includes(u.role)), [db.users]);
  const slaHours = db.settings.responseSlaHours || 8;

  const stats = useMemo(() => {
    const all = db.tickets;
    const today = new Date().toISOString().slice(0, 10);
    const rated = all.filter((t) => typeof t.satisfaction === 'number');
    const breaches = all.filter((t) => t.status !== 'closed' && waitingHours(t) > slaHours);
    const answeredToday = all.filter((t) => t.messages.some((m) => m.from === 'staff' && m.at.slice(0, 10) === today));
    return {
      open: all.filter((t) => t.status === 'open').length,
      pending: all.filter((t) => t.status === 'pending').length,
      answeredToday: answeredToday.length,
      closed: all.filter((t) => t.status === 'closed').length,
      satisfaction: rated.length ? rated.reduce((s, t) => s + (t.satisfaction ?? 0), 0) / rated.length : 0,
      breaches: breaches.length,
      unassigned: all.filter((t) => !t.assignedTo && t.status !== 'closed').length
    };
  }, [db.tickets, slaHours]);

  const queue = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return db.tickets
      .filter((t) => {
        if (tab !== 'all' && t.status !== tab) return false;
        if (fCategory !== 'all' && t.category !== fCategory) return false;
        if (fPriority !== 'all' && t.priority !== fPriority) return false;
        if (fAssignee === 'none' && t.assignedTo) return false;
        if (fAssignee !== 'all' && fAssignee !== 'none' && t.assignedTo !== fAssignee) return false;
        if (needle) {
          const hay = `${t.id} ${t.subject} ${t.messages.map((m) => m.body).join(' ')}`.toLowerCase();
          if (!hay.includes(needle)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sort === 'newest') return b.createdAt.localeCompare(a.createdAt);
        if (sort === 'updated') return b.updatedAt.localeCompare(a.updatedAt);
        if (sort === 'priority') {
          const rank = { high: 0, normal: 1, low: 2 } as Record<Ticket['priority'], number>;
          return rank[a.priority] - rank[b.priority] || a.createdAt.localeCompare(b.createdAt);
        }
        return a.createdAt.localeCompare(b.createdAt);
      });
  }, [db.tickets, tab, fCategory, fPriority, fAssignee, q, sort]);

  const breaching = useMemo(
    () =>
      db.tickets
        .filter((t) => t.status !== 'closed' && waitingHours(t) > slaHours)
        .sort((a, b) => waitingHours(b) - waitingHours(a)),
    [db.tickets, slaHours]
  );

  const byCategory = useMemo(
    () =>
      CATEGORIES.map((c) => ({
        key: c,
        label: categoryLabel(c),
        open: db.tickets.filter((t) => t.category === c && t.status !== 'closed').length,
        closed: db.tickets.filter((t) => t.category === c && t.status === 'closed').length
      })),
    [db.tickets, bi]
  );

  /** Created vs closed per day over the last three weeks, from createdAt / updatedAt. */
  const flow = useMemo(() => {
    const days: { key: string; label: string; created: number; closed: number }[] = [];
    const end = Date.now();
    for (let i = 20; i >= 0; i -= 1) {
      const key = new Date(end - i * DAY).toISOString().slice(0, 10);
      days.push({ key, label: key.slice(8), created: 0, closed: 0 });
    }
    const index = new Map(days.map((d, i) => [d.key, i]));
    db.tickets.forEach((t) => {
      const ci = index.get(t.createdAt.slice(0, 10));
      if (ci !== undefined) days[ci].created += 1;
      if (t.status === 'closed') {
        const xi = index.get(t.updatedAt.slice(0, 10));
        if (xi !== undefined) days[xi].closed += 1;
      }
    });
    return days;
  }, [db.tickets]);

  const satisfactionSeries = useMemo(
    () =>
      db.tickets
        .filter((t) => typeof t.satisfaction === 'number')
        .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
        .map((t) => ({ key: t.id, label: t.id.replace('TK-', ''), score: t.satisfaction ?? 0 })),
    [db.tickets]
  );

  const counts = useMemo(
    () => ({
      all: db.tickets.length,
      open: stats.open,
      pending: stats.pending,
      answered: db.tickets.filter((t) => t.status === 'answered').length,
      closed: stats.closed
    }),
    [db.tickets, stats]
  );

  const sendReply = () => {
    if (!replyFor || replyBody.trim().length < 4) return;
    db.replyTicket(replyFor.id, replyBody.trim());
    toast(bi(`پاسخ ${replyFor.id} ثبت شد`, `Reply posted on ${replyFor.id}`), 'success');
    setReplyFor(null);
    setReplyBody('');
  };

  if (!canView) {
    return (
      <>
        <PageHeader title={bi('پشتیبانی', 'Support')} eyebrow={bi('کنسول عملیات', 'Operations console')} />
        <EmptyState
          icon={<LifeBuoy size={22} />}
          title={bi('دسترسی به صف پشتیبانی ندارید', 'No access to the support queue')}
          description={bi(
            'نمایش تیکت‌ها به نقش‌های پشتیبانی، فروش، مالی و مدیریت عملیات محدود شده است.',
            'Ticket visibility is limited to support, sales, finance and operations roles.'
          )}
          action={
            <Link to="/ops">
              <Button variant="outline" size="sm">
                {bi('بازگشت به میز کار', 'Back to desk')}
              </Button>
            </Link>
          }
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={bi('صف پشتیبانی', 'Support queue')}
        eyebrow={bi('کنسول عملیات', 'Operations console')}
        subtitle={bi(
          'تیکت‌ها را دسته‌بندی، واگذار و پاسخ دهید؛ معیار اصلی، زمان نخستین پاسخ است.',
          'Triage, assign and answer tickets; first response time is the headline metric.'
        )}
        actions={
          canReply ? (
            <>
              <Button variant="outline" size="sm" onClick={() => setFAssignee('none')}>
                <Users size={14} className="me-1.5" />
                {bi('واگذارنشده', 'Unassigned')}
                {stats.unassigned ? (
                  <span className="ms-1.5 text-warning">{toPersianDigits(stats.unassigned, locale)}</span>
                ) : null}
              </Button>
              <Button size="sm" onClick={() => setCreating(true)}>
                <Plus size={14} className="me-1.5" />
                {bi('تیکت از طرف مشتری', 'Ticket on behalf of customer')}
              </Button>
            </>
          ) : (
            <Badge tone="muted">{bi('فقط خواندنی', 'Read-only')}</Badge>
          )
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label={bi('باز', 'Open')}
          value={toPersianDigits(stats.open, locale)}
          hint={bi('نیازمند پاسخ', 'Awaiting first reply')}
          icon={<Inbox size={16} />}
          tone="warning"
        />
        <StatCard
          label={bi('در انتظار مشتری', 'Pending customer')}
          value={toPersianDigits(stats.pending, locale)}
          hint={bi('پاسخ ما ارسال شده', 'Waiting on their side')}
          icon={<Timer size={16} />}
          tone="steel"
        />
        <StatCard
          label={bi('پاسخ‌داده‌شده امروز', 'Answered today')}
          value={toPersianDigits(stats.answeredToday, locale)}
          hint={bi('پاسخ کارشناس در ۲۴ ساعت', 'Staff replies today')}
          icon={<CheckCheck size={16} />}
        />
        <StatCard
          label={bi('بسته', 'Closed')}
          value={toPersianDigits(stats.closed, locale)}
          hint={bi('نرخ پاسخ‌گویی از کل تیکت‌ها', 'Share of all tickets')}
          icon={<CheckCheck size={16} />}
          tone="deep"
        />
        <StatCard
          label={bi('رضایت میانگین', 'Average CSAT')}
          value={stats.satisfaction ? `${toPersianDigits(stats.satisfaction.toFixed(1), locale)} / ۵` : '—'}
          hint={bi('از تیکت‌های امتیازگرفته', 'Across rated tickets')}
          icon={<Smile size={16} />}
        />
        <StatCard
          label={bi('تخلف SLA', 'SLA breaches')}
          value={toPersianDigits(stats.breaches, locale)}
          hint={bi(`سهم ساعت پاسخ: ${toPersianDigits(slaHours, locale)} ساعت`, `Response target: ${slaHours}h`)}
          icon={<AlertOctagon size={16} />}
          tone={stats.breaches ? 'danger' : 'primary'}
        />
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { key: 'all', label: bi('همه', 'All'), count: counts.all },
              { key: 'open', label: bi('باز', 'Open'), count: counts.open },
              { key: 'pending', label: bi('در انتظار مشتری', 'Pending'), count: counts.pending },
              { key: 'answered', label: bi('پاسخ‌داده‌شده', 'Answered'), count: counts.answered },
              { key: 'closed', label: bi('بسته', 'Closed'), count: counts.closed }
            ]}
          />

          <Card>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative lg:col-span-2">
                <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/30" />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={bi('جست‌وجو در موضوع و متن پیام‌ها', 'Search subject and message bodies')}
                  className="ps-9"
                />
              </div>
              <Select value={fCategory} onChange={(e) => setFCategory(e.target.value)}>
                <option value="all">{bi('همهٔ دسته‌ها', 'All categories')}</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {categoryLabel(c)}
                  </option>
                ))}
              </Select>
              <Select value={fPriority} onChange={(e) => setFPriority(e.target.value)}>
                <option value="all">{bi('همهٔ اولویت‌ها', 'All priorities')}</option>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {priorityLabel(p)}
                  </option>
                ))}
              </Select>
              <Select value={fAssignee} onChange={(e) => setFAssignee(e.target.value)}>
                <option value="all">{bi('همهٔ کارشناسان', 'All agents')}</option>
                <option value="none">{bi('واگذارنشده', 'Unassigned')}</option>
                {staff.map((u) => (
                  <option key={u.id} value={u.id}>
                    {locale === 'fa' ? u.nameFa : u.nameEn}
                  </option>
                ))}
              </Select>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-white/35">
                {bi(`${formatNumber(queue.length, locale)} تیکت در این نمای`, `${queue.length} tickets in this view`)}
              </p>
              <label className="flex items-center gap-2 text-[11px] text-white/45">
                {bi('مرتب‌سازی', 'Sort')}
                <Select value={sort} onChange={(e) => setSort(e.target.value)} className="h-9 w-auto py-0 text-[11px]">
                  <option value="oldest">{bi('قدیمی‌تر اول', 'Oldest first')}</option>
                  <option value="newest">{bi('جدیدترین اول', 'Newest first')}</option>
                  <option value="updated">{bi('آخرین فعالیت', 'Last activity')}</option>
                  <option value="priority">{bi('اولویت', 'Priority')}</option>
                </Select>
              </label>
            </div>

            {queue.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  icon={<Inbox size={22} />}
                  title={bi('تیکتی با این فیلترها نیست', 'No tickets match these filters')}
                  description={bi('فیلترها را پاک کنید یا بازهٔ وضعیت را عوض کنید.', 'Clear the filters or switch status.')}
                  action={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setTab('all');
                        setFCategory('all');
                        setFPriority('all');
                        setFAssignee('all');
                        setQ('');
                      }}
                    >
                      {bi('پاک‌سازی فیلترها', 'Clear filters')}
                    </Button>
                  }
                />
              </div>
            ) : (
              <>
                {/* desktop queue */}
                <div className="rail mt-4 hidden overflow-x-auto rounded-2xl border border-white/[0.07] md:block">
                  <table className="w-full min-w-[68rem] text-start text-xs">
                    <thead className="bg-white/[0.03] text-[11px] text-white/40">
                      <tr>
                        <th className="px-3 py-2.5 text-start font-medium">{bi('شناسه', 'Ticket')}</th>
                        <th className="px-3 py-2.5 text-start font-medium">{bi('موضوع', 'Subject')}</th>
                        <th className="px-3 py-2.5 text-start font-medium">{bi('شرکت', 'Company')}</th>
                        <th className="px-3 py-2.5 text-start font-medium">{bi('دسته', 'Category')}</th>
                        <th className="px-3 py-2.5 text-start font-medium">{bi('اولویت', 'Priority')}</th>
                        <th className="px-3 py-2.5 text-start font-medium">{bi('مسئول', 'Agent')}</th>
                        <th className="px-3 py-2.5 text-start font-medium">{bi('آخرین پیام', 'Last message')}</th>
                        <th className="px-3 py-2.5 text-start font-medium">{bi('عمر', 'Age')}</th>
                        <th className="px-3 py-2.5 text-start font-medium">{bi('وضعیت', 'Status')}</th>
                        <th className="px-3 py-2.5 text-end font-medium">{bi('اقدام', 'Actions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {queue.map((t) => {
                        const waited = waitingHours(t);
                        const breach = t.status !== 'closed' && waited > slaHours;
                        const last = t.messages[t.messages.length - 1];
                        const company = companyById(db, t.companyId);
                        return (
                          <tr key={t.id} className="border-t border-white/[0.05] align-top hover:bg-white/[0.02]">
                            <td className="whitespace-nowrap px-3 py-3 font-semibold text-white/70">{t.id}</td>
                            <td className="max-w-[22rem] px-3 py-3">
                              <Link to={`/ops/support/${t.id}`} className="font-semibold text-white/85 hover:text-primary">
                                {t.subject}
                              </Link>
                              {t.orderId ? (
                                <span className="chip ms-2 py-0 text-[10px]" dir="ltr">
                                  {t.orderId}
                                </span>
                              ) : null}
                            </td>
                            <td className="max-w-[13rem] truncate px-3 py-3 text-white/55">{company?.name ?? '—'}</td>
                            <td className="whitespace-nowrap px-3 py-3">
                              <Badge tone="neutral">{categoryLabel(t.category)}</Badge>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3">
                              <Badge tone={PRIORITY_TONE[t.priority]}>{priorityLabel(t.priority)}</Badge>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3">
                              {canReply ? (
                                <Select
                                  value={t.assignedTo}
                                  onChange={(e) => {
                                    db.assignTicket(t.id, e.target.value);
                                    toast(
                                      e.target.value
                                        ? bi(`${t.id} واگذار شد به ${userName(e.target.value)}`, `${t.id} assigned to ${userName(e.target.value)}`)
                                        : bi(`واگذاری ${t.id} لغو شد`, `Assignment cleared on ${t.id}`),
                                      'success'
                                    );
                                  }}
                                  className="h-8 w-[9.5rem] py-0 text-[11px]"
                                >
                                  <option value="">{bi('بی‌مسئول', 'Unassigned')}</option>
                                  {staff.map((u) => (
                                    <option key={u.id} value={u.id}>
                                      {locale === 'fa' ? u.nameFa : u.nameEn}
                                    </option>
                                  ))}
                                </Select>
                              ) : t.assignedTo ? (
                                <span className="text-white/60">{userName(t.assignedTo)}</span>
                              ) : (
                                <span className="text-white/30">{bi('—', '—')}</span>
                              )}
                            </td>
                            <td className="max-w-[18rem] px-3 py-3">
                              <p className="line-clamp-2 text-white/55">{last?.body}</p>
                              <p className="mt-1 text-[10px] text-white/30" dir="ltr">
                                {last ? formatDateTime(last.at, locale) : '—'}
                              </p>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3">
                              <span className={breach ? 'font-semibold text-danger' : 'text-white/55'}>
                                {humanSpan(ageHours(t), bi)}
                              </span>
                              {breach ? (
                                <p className="mt-0.5 text-[10px] text-danger">
                                  {bi('عبور از SLA', 'Past SLA')}
                                </p>
                              ) : null}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3">
                              <Badge tone={STATUS_TONE[t.status]}>{statusLabel(t.status)}</Badge>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-end">
                              <div className="inline-flex items-center gap-1">
                                {canReply && t.status !== 'closed' ? (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => {
                                      setReplyFor(t);
                                      setReplyBody('');
                                    }}
                                  >
                                    <Send size={13} className="me-1" />
                                    {bi('پاسخ', 'Reply')}
                                  </Button>
                                ) : null}
                                <Link to={`/ops/support/${t.id}`}>
                                  <Button variant="outline" size="sm">
                                    {bi('باز کردن', 'Open')}
                                    <ArrowLeft size={13} className="ms-1" />
                                  </Button>
                                </Link>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* mobile queue */}
                <ul className="mt-4 space-y-3 md:hidden">
                  {queue.map((t) => {
                    const waited = waitingHours(t);
                    const breach = t.status !== 'closed' && waited > slaHours;
                    const last = t.messages[t.messages.length - 1];
                    return (
                      <li key={t.id} className="surface p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-[11px] text-white/40">{t.id}</p>
                            <Link to={`/ops/support/${t.id}`} className="font-semibold leading-snug text-white/85">
                              {t.subject}
                            </Link>
                          </div>
                          <Badge tone={PRIORITY_TONE[t.priority]}>{priorityLabel(t.priority)}</Badge>
                        </div>
                        <p className="mt-2 line-clamp-2 text-xs text-white/50">{last?.body}</p>
                        <div className="mt-3 flex flex-wrap items-center gap-1.5">
                          <Badge tone="neutral">{categoryLabel(t.category)}</Badge>
                          <Badge tone={STATUS_TONE[t.status]}>{statusLabel(t.status)}</Badge>
                          <span className={breach ? 'text-[11px] font-semibold text-danger' : 'text-[11px] text-white/40'}>
                            {bi('عمر', 'age')} {humanSpan(ageHours(t), bi)}
                          </span>
                        </div>
                        {canReply ? (
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <Select
                              value={t.assignedTo}
                              onChange={(e) => db.assignTicket(t.id, e.target.value)}
                              className="h-9 flex-1 py-0 text-[11px]"
                            >
                              <option value="">{bi('بی‌مسئول', 'Unassigned')}</option>
                              {staff.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {locale === 'fa' ? u.nameFa : u.nameEn}
                                </option>
                              ))}
                            </Select>
                            {t.status !== 'closed' ? (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setReplyFor(t);
                                  setReplyBody('');
                                }}
                              >
                                {bi('پاسخ', 'Reply')}
                              </Button>
                            ) : null}
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold">{bi('تیکت باز بر حسب دسته', 'Open tickets by category')}</h3>
                <Badge tone="muted">{bi('بسته‌ها شمرده نمی‌شوند', 'Closed excluded')}</Badge>
              </div>
              <div className="mt-4 h-[240px] w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={byCategory} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="opsCatOpen" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="rgb(var(--primary))" stopOpacity={0.95} />
                        <stop offset="100%" stopColor="rgb(var(--primary))" stopOpacity={0.35} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="rgb(var(--line) / 0.35)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'rgb(var(--text-secondary) / 0.7)' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: 'rgb(var(--text-secondary) / 0.7)' }} axisLine={false} tickLine={false} allowDecimals={false} />
                    <Tooltip contentStyle={TIP} cursor={{ fill: 'rgb(var(--line) / 0.12)' }} />
                    <Bar dataKey="open" name={bi('باز', 'Open')} fill="url(#opsCatOpen)" radius={[6, 6, 0, 0]} maxBarSize={38} />
                    <Bar dataKey="closed" name={bi('بسته', 'Closed')} fill="rgb(var(--steel))" opacity={0.6} radius={[6, 6, 0, 0]} maxBarSize={38} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card>
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold">{bi('جریان روزانهٔ تیکت', 'Daily ticket flow')}</h3>
                <Badge tone="muted">{bi('۲۱ روز گذشته', 'Last 21 days')}</Badge>
              </div>
              <div className="mt-4 h-[240px] w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={flow} margin={{ top: 6, right: 8, left: -22, bottom: 0 }}>
                    <CartesianGrid stroke="rgb(var(--line) / 0.35)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      interval={2}
                      tick={{ fontSize: 10, fill: 'rgb(var(--text-secondary) / 0.7)' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: 'rgb(var(--text-secondary) / 0.7)' }}
                      axisLine={false}
                      tickLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip contentStyle={TIP} cursor={{ fill: 'rgb(var(--line) / 0.12)' }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="created" name={bi('ایجاد', 'Created')} fill="rgb(var(--warning))" radius={[4, 4, 0, 0]} maxBarSize={16} />
                    <Bar dataKey="closed" name={bi('بسته', 'Closed')} fill="rgb(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={16} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold">{bi('رضایت ثبت‌شده', 'Recorded satisfaction')}</h3>
              <p className="text-[11px] text-white/35">
                {bi('امتیاز مشتری پس از بستن تیکت؛ تیکت‌های بی‌امتیاز شمرده نمی‌شوند.', 'Customer score at close; unrated tickets excluded.')}
              </p>
            </div>
            {satisfactionSeries.length ? (
              <div className="mt-4 h-[180px] w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={satisfactionSeries} margin={{ top: 6, right: 8, left: -22, bottom: 0 }}>
                    <defs>
                      <linearGradient id="opsCsat" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="rgb(var(--primary))" stopOpacity={0.5} />
                        <stop offset="100%" stopColor="rgb(var(--primary))" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="rgb(var(--line) / 0.35)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'rgb(var(--text-secondary) / 0.7)' }} axisLine={false} tickLine={false} />
                    <YAxis
                      domain={[0, 5]}
                      ticks={[0, 1, 2, 3, 4, 5]}
                      tick={{ fontSize: 10, fill: 'rgb(var(--text-secondary) / 0.7)' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip contentStyle={TIP} />
                    <Area
                      type="monotone"
                      dataKey="score"
                      name={bi('امتیاز', 'Score')}
                      stroke="rgb(var(--primary))"
                      strokeWidth={2}
                      fill="url(#opsCsat)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="mt-4 text-xs text-white/40">{bi('هنوز امتیازی ثبت نشده است.', 'No scores recorded yet.')}</p>
            )}
          </Card>
        </div>

        {/* side rails */}
        <div className="space-y-4">
          <Card>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold">{bi('SLA پاسخ', 'Response SLA')}</h3>
              <Badge tone={breaching.length ? 'danger' : 'primary'}>
                {toPersianDigits(slaHours, locale)} {bi('ساعت', 'h')}
              </Badge>
            </div>
            <p className="mt-1.5 text-[11px] text-white/40">
              {bi('از زمان آخرین پیام مشتری شمارش می‌شود.', 'Counted from the customer’s last message.')}
            </p>
            {breaching.length ? (
              <ul className="rail mt-3 space-y-2 overflow-y-auto">
                {breaching.slice(0, 6).map((t) => (
                  <li key={t.id} className="surface-soft border-s-2 border-s-danger/60 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-white/40">{t.id}</span>
                      <span className="text-[11px] font-semibold text-danger">
                        +{humanSpan(waitingHours(t) - slaHours, bi)}
                      </span>
                    </div>
                    <Link to={`/ops/support/${t.id}`} className="mt-0.5 block text-xs font-semibold leading-snug hover:text-primary">
                      {t.subject}
                    </Link>
                    <p className="mt-1 text-[10px] text-white/35">
                      {userName(t.assignedTo) || bi('بی‌مسئول', 'Unassigned')} · {categoryLabel(t.category)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-xs text-white/40">{bi('هیچ تیکتی از حد عبور نکرده است.', 'No ticket is past the limit.')}</p>
            )}
          </Card>

          <Card>
            <h3 className="text-sm font-bold">{bi('بار کارشناسان', 'Agent load')}</h3>
            <ul className="mt-3 space-y-2.5">
              {staff
                .map((u) => ({
                  id: u.id,
                  name: locale === 'fa' ? u.nameFa : u.nameEn,
                  count: db.tickets.filter((t) => t.assignedTo === u.id && t.status !== 'closed').length
                }))
                .sort((a, b) => b.count - a.count)
                .slice(0, 6)
                .map((row) => (
                  <li key={row.id} className="flex items-center gap-2.5">
                    <Avatar name={row.name} size={30} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-white/75">{row.name}</p>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-primary transition-all duration-500"
                          style={{ width: `${Math.min(100, row.count * 33)}%` }}
                        />
                      </div>
                    </div>
                    <span className="display-num text-xs text-white/50">{toPersianDigits(row.count, locale)}</span>
                  </li>
                ))}
            </ul>
          </Card>

          <Card>
            <h3 className="text-sm font-bold">{bi('میانگین پاسخ عملیات', 'Ops response benchmark')}</h3>
            <p className="display-num mt-2 text-2xl font-extrabold text-primary">
              {toPersianDigits(opsKpis(db).avgResponseHours.toFixed(1), locale)}
              <span className="ms-1 text-xs font-medium text-white/40">{bi('ساعت', 'hours')}</span>
            </p>
            <p className="mt-1.5 text-[11px] text-white/40">
              {bi('شاخص ثبت‌شدهٔ سامانه برای مقایسه با حد SLA.', 'Recorded platform benchmark against the SLA target.')}
            </p>
            <div className="mt-3 flex items-center gap-2 text-[11px] text-white/45">
              <CalendarClock size={14} className="text-steel" />
              {bi('بهترین زمان پاسخ دیروز: ', 'Best reply yesterday: ')}
              <span dir="ltr">{formatDate(new Date(Date.now() - DAY).toISOString(), locale)}</span>
            </div>
          </Card>
        </div>
      </div>

      <ReplyDrawer
        open={!!replyFor}
        ticket={replyFor}
        value={replyBody}
        onChange={setReplyBody}
        onClose={() => setReplyFor(null)}
        onSend={sendReply}
        onStatus={(s) => {
          if (!replyFor) return;
          db.setTicketStatus(replyFor.id, s);
          toast(bi(`وضعیت ${replyFor.id} به ${STATUS_FA[s]} تغییر کرد`, `${replyFor.id} set to ${STATUS_EN[s]}`), 'success');
        }}
      />

      <CreateTicketModal open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

function ReplyDrawer({
  open,
  ticket,
  value,
  onChange,
  onClose,
  onSend,
  onStatus
}: {
  open: boolean;
  ticket: Ticket | null;
  value: string;
  onChange: (v: string) => void;
  onClose: () => void;
  onSend: () => void;
  onStatus: (s: Ticket['status']) => void;
}) {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const lastCustomer = ticket ? [...ticket.messages].reverse().find((m) => m.from === 'customer') : undefined;
  const author = userById(db, lastCustomer?.authorId);

  return (
    <Drawer open={open} onClose={onClose} title={ticket ? bi(`پاسخ به ${ticket.id}`, `Reply to ${ticket.id}`) : bi('پاسخ', 'Reply')}>
      {ticket ? (
        <div className="space-y-4">
          <div>
            <p className="text-sm font-bold">{ticket.subject}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <Badge tone={PRIORITY_TONE[ticket.priority]}>
                {bi(PRIORITY_FA[ticket.priority], PRIORITY_EN[ticket.priority])}
              </Badge>
              <Badge tone="neutral">{bi(CATEGORY_FA[ticket.category], CATEGORY_EN[ticket.category])}</Badge>
              <Badge tone={STATUS_TONE[ticket.status]}>
                {bi(STATUS_FA[ticket.status], STATUS_EN[ticket.status])}
              </Badge>
            </div>
          </div>

          {lastCustomer ? (
            <div className="surface-soft p-3">
              <p className="label">{bi('آخرین پیام مشتری', 'Last customer message')}</p>
              <p className="mt-1 text-xs leading-relaxed text-white/65">{lastCustomer.body}</p>
              <p className="mt-1.5 text-[10px] text-white/35">
                {author ? (locale === 'fa' ? author.nameFa : author.nameEn) : '—'} ·{' '}
                <span dir="ltr">{formatDateTime(lastCustomer.at, locale)}</span>
              </p>
            </div>
          ) : null}

          <Field label={bi('متن پاسخ', 'Reply body')} hint={bi('پاسخ برای مشتری اعلان می‌شود.', 'The customer is notified on reply.')}>
            <Textarea
              value={value}
              onChange={(e) => onChange(e.target.value)}
              rows={7}
              placeholder={bi('پاسخ کوتاه، دقیق و قابل اقدام بنویسید…', 'Write a short, precise, actionable reply…')}
            />
            <p className="mt-1 text-end text-[10px] text-white/30">{toPersianDigits(value.length, locale)}</p>
          </Field>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-white/40">{bi('تغییر وضعیت', 'Set status')}</span>
              <Select
                value={ticket.status}
                onChange={(e) => onStatus(e.target.value as Ticket['status'])}
                className="h-9 w-auto py-0 text-[11px]"
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {bi(STATUS_FA[s], STATUS_EN[s])}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={onClose}>
                {bi('انصراف', 'Cancel')}
              </Button>
              <Button size="sm" onClick={onSend} disabled={value.trim().length < 4}>
                <Send size={13} className="me-1.5" />
                {bi('ارسال پاسخ', 'Send reply')}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </Drawer>
  );
}

function CreateTicketModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const bi = useBi();
  const db = useMahar();
  const toast = useUi((s) => s.toast);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<Ticket['category']>('technical');
  const [priority, setPriority] = useState<Ticket['priority']>('normal');
  const [orderId, setOrderId] = useState('');
  const [body, setBody] = useState('');

  const submit = () => {
    const created = db.createTicket({
      subject: subject.trim(),
      category,
      priority,
      body: body.trim(),
      orderId: orderId || undefined
    });
    if (!created) {
      toast(bi('برای ثبت تیکت وارد حساب شوید', 'Sign in to file a ticket'), 'error');
      return;
    }
    toast(bi(`تیکت ${created.id} ثبت شد`, `Ticket ${created.id} created`), 'success');
    setSubject('');
    setBody('');
    setOrderId('');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={bi('ثبت تیکت از طرف مشتری', 'File a ticket for a customer')}
      description={bi(
        'وقتی مشتری تلفنی تماس می‌گیرد، تیکت را در سامانه باز کنید تا سابقه بماند.',
        'When a customer calls, open a ticket so the case is on record.'
      )}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            {bi('انصراف', 'Cancel')}
          </Button>
          <Button size="sm" onClick={submit} disabled={subject.trim().length < 4 || body.trim().length < 6}>
            {bi('ثبت تیکت', 'Create ticket')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label={bi('موضوع', 'Subject')}>
          <Input
            data-autofocus
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder={bi('مثلاً درخواست فاکتور رسمی با کد اقتصادی', 'e.g. formal invoice with tax code')}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={bi('دسته', 'Category')}>
            <Select value={category} onChange={(e) => setCategory(e.target.value as Ticket['category'])}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {bi(CATEGORY_FA[c], CATEGORY_EN[c])}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={bi('اولویت', 'Priority')}>
            <Select value={priority} onChange={(e) => setPriority(e.target.value as Ticket['priority'])}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {bi(PRIORITY_FA[p], PRIORITY_EN[p])}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label={bi('سفارش مرتبط', 'Linked order')} hint={bi('اختیاری — برای پیگیری وضعیت ارسال یا فاکتور.', 'Optional — to track delivery or billing.')}>
          <Select value={orderId} onChange={(e) => setOrderId(e.target.value)}>
            <option value="">{bi('بدون سفارش', 'No order')}</option>
            {db.orders.slice(0, 40).map((o) => (
              <option key={o.id} value={o.id}>
                {o.id} — {o.status}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={bi('شرح مشکل', 'Issue description')}>
          <Textarea
            rows={5}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={bi('آنچه مشتری گزارش داده، با کلمات خودتان بنویسید…', 'Note what the customer reported…')}
          />
        </Field>
        <div className="flex items-start gap-2 rounded-2xl border border-warning/25 bg-warning/[0.07] p-3">
          <MessageSquarePlus size={15} className="mt-0.5 shrink-0 text-warning" />
          <p className="text-[11px] leading-relaxed text-white/60">
            {bi(
              'فروشگاه هنوز ثبت تیکت با شرکت مشتری را پشتیبانی نمی‌کند؛ تیکت به نام حساب فعلی و بدون شناسهٔ شرکت ثبت می‌شود و پیام نخست به‌عنوان پیام مشتری ثبت می‌گردد.',
              'The store cannot attach a company to a staff-filed ticket yet: it saves under the signed-in account with no company id, and the first message is marked as the customer’s.'
            )}
          </p>
        </div>
        <p className="flex items-center gap-1.5 text-[11px] text-white/35">
          <Star size={13} className="text-steel" />
          {bi('پس از ثبت، اعلان برای کارشناسان پشتیبانی ارسال می‌شود.', 'On save, support agents get a notification.')}
        </p>
      </div>
    </Modal>
  );
}
