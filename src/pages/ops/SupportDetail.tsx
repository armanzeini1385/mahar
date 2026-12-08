/**
 * Operations console — ticket workspace (route: /ops/support/:id).
 * Thread, assignment, status, SLA and customer context for one support case.
 * Reads the Mahar store only; writes go through ticket actions and need ticket.reply.
 */
import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Link } from '@/components/ops-link';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  CheckCheck,
  CircleAlert,
  Clock,
  FileWarning,
  LifeBuoy,
  Lock,
  RotateCcw,
  Send,
  ShieldCheck,
  Star,
  Truck,
  UserRound,
  Wrench,
  XOctagon
} from 'lucide-react';
import type { Ticket } from '@/types/mahar';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  Select,
  Textarea
} from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { useBi, useLocale } from '@/lib/bi';
import { STAFF_ROLES, can, companyById, currentUser, ordersOfCompany, rfqsOfCompany, userById } from '@/lib/mahar';
import { formatCurrency, formatDate, formatDateTime, toPersianDigits } from '@/lib/format';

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
const STATUSES: Ticket['status'][] = ['open', 'pending', 'answered', 'closed'];
const TIER_FA: Record<string, string> = { bronze: 'برنز', silver: 'نقره', gold: 'طلا', strategic: 'راهبردی' };
const TIER_EN: Record<string, string> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', strategic: 'Strategic' };

/** Knowledge tags that map to each ticket category. */
const CATEGORY_TAGS: Record<Ticket['category'], string[]> = {
  technical: ['جک', 'بار مجاز'],
  delivery: ['حمل'],
  invoice: ['مالی', 'اعتبار', 'تخفیف'],
  credit: ['اعتبار', 'مالی'],
  other: ['فروش']
};

const CANNED: { fa: string; en: string; body: string }[] = [
  {
    fa: 'پیش‌فاکتور',
    en: 'Proforma',
    body: 'پیش‌فاکتور بر اساس قیمت روز و تخفیف حجمی صادر و در پنل شما قرار گرفت؛ پس از تأیید، رزرو انبار انجام می‌شود.'
  },
  {
    fa: 'زمان بارگیری',
    en: 'Loading window',
    body: 'بارگیری در نوبت صبح شنبه تا چهارشنبه (۷ تا ۱۱) انجام می‌شود. لطفاً زمان حضور ناوگان و مسئول تحویل کارگاه را اعلام کنید.'
  },
  {
    fa: 'راهنمای نصب جک',
    en: 'Jack set-up guide',
    body: 'جک را روی پایهٔ محکم و تراز قرار دهید، پیچ تنظیم را داخل بازهٔ مجاز ببندید و از مهاربندی جانبی در ارتفاع زیاد غافل نشوید. راهنمای کامل در بخش آموزش‌ها هست.'
  },
  {
    fa: 'فاصلهٔ چیدمان',
    en: 'Grid spacing',
    body: 'برای ضخامت معمول سقف، فاصلهٔ ۸۰ سانتی‌متر در دو جهت پیشنهاد می‌شود؛ در بار سنگین‌تر به ۶۰ سانتی‌متر کاهش یابد. عدد نهایی را مهندس پروژه تأیید کند.'
  },
  {
    fa: 'وضعیت ارسال',
    en: 'Shipment status',
    body: 'بار شما تحویل باربری شد و کد رهگیری در پروندهٔ سفارش ثبت گردیده است. زمان تقریبی رسیدن را همان روز اعلام می‌کنیم.'
  },
  {
    fa: 'بازگشت وجه',
    en: 'Refund status',
    body: 'دستور بازگشت وجه صادر شده و بسته به بانک مشتری، بین یک تا سه روز کاری به حساب بازمی‌گردد.'
  }
];

const HOURS = 36e5;

function lastCustomerAt(t: Ticket): string {
  const last = [...t.messages].reverse().find((m) => m.from === 'customer');
  return last ? last.at : t.createdAt;
}

export default function OpsSupportDetail() {
  const { id } = useParams<{ id: string }>();
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const toast = useUi((s) => s.toast);
  const role = currentUser(db)?.role;
  const canView = can(role, 'ticket.view');
  const canReply = can(role, 'ticket.reply');

  const [body, setBody] = useState('');
  const [assignOpen, setAssignOpen] = useState(false);
  const [referralTo, setReferralTo] = useState('');

  const ticket = db.tickets.find((t) => t.id === id);
  const company = companyById(db, ticket?.companyId);
  const order = ticket?.orderId ? db.orders.find((o) => o.id === ticket.orderId) : undefined;
  const assignee = userById(db, ticket?.assignedTo);
  const slaHours = db.settings.responseSlaHours || 8;
  const staff = useMemo(() => db.users.filter((u) => STAFF_ROLES.includes(u.role)), [db.users]);

  const recentOrders = useMemo(() => ordersOfCompany(db, company?.id).slice(0, 4), [db, company?.id]);
  const openRfqs = useMemo(
    () => rfqsOfCompany(db, company?.id).filter((r) => !['ordered', 'closed', 'rejected'].includes(r.status)).slice(0, 3),
    [db, company?.id]
  );
  const knowledge = useMemo(() => {
    if (!ticket) return [];
    const tags = CATEGORY_TAGS[ticket.category];
    return db.knowledge
      .map((k) => ({ k, score: k.tags.filter((t) => tags.includes(t)).length }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score || b.k.hits - a.k.hits)
      .slice(0, 4);
  }, [db.knowledge, ticket]);

  const sla = useMemo(() => {
    if (!ticket) return { remaining: 0, breached: false, waited: 0 };
    const from = new Date(lastCustomerAt(ticket)).getTime();
    const waited = Number.isFinite(from) ? (Date.now() - from) / HOURS : 0;
    return { remaining: slaHours - waited, breached: ticket.status !== 'closed' && waited > slaHours, waited };
  }, [ticket, slaHours]);

  if (!canView) {
    return (
      <EmptyState
        icon={<Lock size={22} />}
        title={bi('این تیکت برای نقش شما نمایش داده نمی‌شود', 'This ticket is not visible to your role')}
        description={bi('نمایش تیکت‌ها به نقش‌های پشتیبانی و عملیات محدود است.', 'Ticket access is limited to support and operations roles.')}
        action={
          <Link to="/ops/support">
            <Button variant="outline" size="sm">
              {bi('بازگشت به صف', 'Back to queue')}
            </Button>
          </Link>
        }
      />
    );
  }

  if (!ticket) {
    return (
      <EmptyState
        icon={<FileWarning size={22} />}
        title={bi('تیکت پیدا نشد', 'Ticket not found')}
        description={bi(
          'ممکن است بسته و بایگانی شده باشد یا نشانهٔ آدرس درست نباشد.',
          'It may be archived, or the link is out of date.'
        )}
        action={
          <Link to="/ops/support">
            <Button size="sm">{bi('بازگشت به صف پشتیبانی', 'Back to the queue')}</Button>
          </Link>
        }
      />
    );
  }

  const closed = ticket.status === 'closed';
  const lastMessage = ticket.messages[ticket.messages.length - 1];
  const canClose = !!lastMessage && lastMessage.from === 'staff';

  const send = (closeAfter: boolean) => {
    const text = body.trim();
    if (text.length < 4) {
      toast(bi('متن پاسخ کوتاه است', 'Reply is too short'), 'error');
      return;
    }
    db.replyTicket(ticket.id, text);
    if (closeAfter) db.setTicketStatus(ticket.id, 'closed');
    setBody('');
    toast(
      closeAfter
        ? bi('پاسخ ارسال و تیکت بسته شد', 'Reply sent and ticket closed')
        : bi('پاسخ ثبت شد و برای مشتری اعلان رفت', 'Reply posted and customer notified'),
      'success'
    );
  };

  const creditPct = company && company.creditLimit > 0 ? (company.creditUsed / company.creditLimit) * 100 : 0;

  return (
    <>
      <Link
        to="/ops/support"
        className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-white/45 transition hover:text-primary"
      >
        <ArrowRight size={14} />
        {bi('صف پشتیبانی', 'Support queue')}
      </Link>

      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="eyebrow">{ticket.id}</span>
            <Badge tone={STATUS_TONE[ticket.status]}>
              {bi(STATUS_FA[ticket.status], STATUS_EN[ticket.status])}
            </Badge>
            <Badge tone={PRIORITY_TONE[ticket.priority]}>{bi(PRIORITY_FA[ticket.priority], PRIORITY_EN[ticket.priority])}</Badge>
            <Badge tone="neutral">{bi(CATEGORY_FA[ticket.category], CATEGORY_EN[ticket.category])}</Badge>
          </div>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">{ticket.subject}</h1>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-white/45">
            <span className="inline-flex items-center gap-1.5">
              <Building2 size={13} className="text-steel" />
              {company ? company.name : bi('بدون شرکت', 'No company')}
            </span>
            {order ? (
              <Link to={`/ops/orders/${order.id}`} className="inline-flex items-center gap-1.5 hover:text-primary" dir="ltr">
                <Truck size={13} className="text-steel" />
                {order.id}
              </Link>
            ) : null}
            <span className="inline-flex items-center gap-1.5">
              <Clock size={13} className="text-steel" />
              {bi('ثبت', 'opened')} <span dir="ltr">{formatDateTime(ticket.createdAt, locale)}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCheck size={13} className="text-steel" />
              {bi('آخرین فعالیت', 'last activity')} <span dir="ltr">{formatDateTime(ticket.updatedAt, locale)}</span>
            </span>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-stretch gap-3 sm:flex-row sm:items-start">
          <div className="surface-soft flex items-center gap-2.5 px-3 py-2">
            {assignee ? (
              <>
                <Avatar name={locale === 'fa' ? assignee.nameFa : assignee.nameEn} size={32} />
                <div className="text-[11px]">
                  <p className="font-semibold text-white/75">{locale === 'fa' ? assignee.nameFa : assignee.nameEn}</p>
                  <p className="text-white/35">{bi('کارشناس مسئول', 'assigned agent')}</p>
                </div>
              </>
            ) : (
              <span className="text-[11px] text-white/40">{bi('بدون مسئول', 'Unassigned')}</span>
            )}
          </div>
          {canReply ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setAssignOpen(true)}>
                <UserRound size={14} className="me-1.5" />
                {bi('ارجاع', 'Reassign')}
              </Button>
              <Select
                value={ticket.status}
                onChange={(e) => {
                  const next = e.target.value as Ticket['status'];
                  if (next === 'closed' && !canClose) {
                    toast(bi('اول باید آخرین پیام پاسخ مشتری باشد', 'Answer the customer before closing'), 'error');
                    return;
                  }
                  db.setTicketStatus(ticket.id, next);
                  toast(bi(`وضعیت به ${STATUS_FA[next]} تغییر کرد`, `Status set to ${STATUS_EN[next]}`), 'success');
                }}
                className="h-9 w-[10.5rem] py-0 text-[11px]"
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {bi(STATUS_FA[s], STATUS_EN[s])}
                  </option>
                ))}
              </Select>
            </div>
          ) : (
            <Badge tone="muted">{bi('فقط خواندنی', 'Read-only')}</Badge>
          )}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20.5rem]">
        <div className="space-y-4">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold">{bi('گفت‌وگو', 'Conversation')}</h3>
              <p className="text-[11px] text-white/35">
                {toPersianDigits(ticket.messages.length, locale)} {bi('پیام', 'messages')}
              </p>
            </div>

            <ol className="mt-4 space-y-3">
              {ticket.messages.map((m, i) => {
                const author = userById(db, m.authorId);
                const isStaff = m.from === 'staff';
                return (
                  <li key={`${m.at}-${i}`} className={isStaff ? 'ps-0 sm:ps-10' : 'sm:pe-10'}>
                    <div
                      className={
                        isStaff
                          ? 'rounded-2xl border border-primary/20 bg-primary/[0.06] p-4'
                          : 'surface-soft rounded-2xl p-4'
                      }
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          {author ? (
                            <Avatar name={locale === 'fa' ? author.nameFa : author.nameEn} size={28} />
                          ) : (
                            <span className="inline-flex size-7 items-center justify-center rounded-full bg-white/10 text-white/45">
                              <LifeBuoy size={13} />
                            </span>
                          )}
                          <div className="text-[11px]">
                            <p className="font-semibold text-white/75">
                              {author ? (locale === 'fa' ? author.nameFa : author.nameEn) : bi('نامشخص', 'Unknown')}
                            </p>
                            <p className="text-white/35">
                              {isStaff ? bi('پشتیبانی مهار', 'MAHAR support') : bi('مشتری', 'Customer')}
                            </p>
                          </div>
                        </div>
                        <span className="text-[10px] text-white/30" dir="ltr">
                          {formatDateTime(m.at, locale)}
                        </span>
                      </div>
                      <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-white/75">{m.body}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>

          {canReply ? (
            <Card>
              {closed ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-white/50">
                    <Lock size={14} className="text-white/35" />
                    {bi('تیکت بسته شده است؛ برای پاسخ جدید آن را باز کنید.', 'This ticket is closed. Reopen it to reply.')}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      db.setTicketStatus(ticket.id, 'open');
                      toast(bi('تیکت دوباره باز شد', 'Ticket reopened'), 'success');
                    }}
                  >
                    <RotateCcw size={14} className="me-1.5" />
                    {bi('بازکردن تیکت', 'Reopen ticket')}
                  </Button>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-bold">{bi('پاسخ کارشناس', 'Agent reply')}</h3>
                    <p className="text-[11px] text-white/35">
                      {bi('با ارسال پاسخ، وضعیت به «پاسخ‌داده‌شده» می‌رود و برای مشتری اعلان می‌شود.', 'Sending sets “Answered” and notifies the customer.')}
                    </p>
                  </div>

                  <div className="rail mt-3 flex gap-2 overflow-x-auto pb-1">
                    {CANNED.map((c) => (
                      <button
                        key={c.fa}
                        onClick={() => setBody((prev) => (prev.trim() ? `${prev.trim()}\n\n${c.body}` : c.body))}
                        className="chip shrink-0 whitespace-nowrap"
                      >
                        {bi(c.fa, c.en)}
                      </button>
                    ))}
                  </div>

                  <Textarea
                    className="mt-3"
                    rows={6}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder={bi('پاسخ را بنویسید…', 'Write the reply…')}
                  />

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-white/35" dir="ltr">
                        {toPersianDigits(body.length, locale)} {bi('نویسه', 'chars')}
                      </span>
                      {body.trim().length > 0 && body.trim().length < 12 ? (
                        <span className="text-[11px] text-warning">{bi('خیلی کوتاه است', 'Still too short')}</span>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          db.notify('staff', {
                            kind: 'ticket',
                            titleFa: `درخواست بررسی فنی ${ticket.id}`,
                            bodyFa: `${ticket.subject} — نیاز به نظر کارشناس فنی`,
                            link: `/ops/support/${ticket.id}`,
                            tone: 'warning'
                          });
                          toast(bi('درخواست بررسی فنی برای تیم ثبت شد', 'Technical review requested'), 'success');
                        }}
                      >
                        <Wrench size={14} className="me-1.5" />
                        {bi('درخواست بررسی فنی', 'Request technical review')}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => send(false)} disabled={body.trim().length < 4}>
                        <Send size={14} className="me-1.5" />
                        {bi('ارسال پاسخ', 'Send reply')}
                      </Button>
                      <Button size="sm" onClick={() => send(true)} disabled={body.trim().length < 4}>
                        <CheckCheck size={14} className="me-1.5" />
                        {bi('پاسخ و بستن', 'Reply & close')}
                      </Button>
                    </div>
                  </div>

                  {!canClose ? (
                    <p className="mt-3 flex items-start gap-2 rounded-2xl border border-warning/25 bg-warning/[0.07] p-3 text-[11px] leading-relaxed text-white/60">
                      <CircleAlert size={14} className="mt-0.5 shrink-0 text-warning" />
                      {bi(
                        'آخرین پیام از مشتری است؛ بستن تیکت بدون پاسخ ثبت نمی‌شود. نخست پاسخ را ارسال کنید.',
                        'The customer has the last word — closing is blocked until you reply.'
                      )}
                    </p>
                  ) : null}
                </>
              )}
            </Card>
          ) : null}
        </div>

        {/* side rails */}
        <div className="space-y-4">
          <Card>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold">{bi('وضعیت SLA', 'SLA status')}</h3>
              <Badge tone={sla.breached ? 'danger' : 'primary'}>
                {sla.breached ? bi('عبور کرده', 'Breached') : bi('در مهلت', 'Within target')}
              </Badge>
            </div>
            <p className="display-num mt-3 text-2xl font-extrabold">
              {sla.breached
                ? `+${toPersianDigits(Math.round(sla.waited - slaHours), locale)}`
                : toPersianDigits(Math.max(0, Math.round(sla.remaining)), locale)}
              <span className="ms-1 text-xs font-medium text-white/40">{bi('ساعت', 'hours')}</span>
            </p>
            <p className="mt-1 text-[11px] text-white/40">
              {sla.breached
                ? bi('بیش از حد مجاز در انتظار پاسخ', 'Waiting longer than the target')
                : bi('تا پایان مهلت پاسخ باقی‌مانده', 'until the response deadline')}
            </p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className={sla.breached ? 'h-full rounded-full bg-danger' : 'h-full rounded-full bg-primary'}
                style={{ width: `${Math.min(100, (sla.waited / slaHours) * 100)}%` }}
              />
            </div>
            <p className="mt-2 text-[10px] text-white/30">
              {bi('محدودهٔ هدف', 'Target')}: {toPersianDigits(slaHours, locale)} {bi('ساعت', 'hours')}
            </p>
          </Card>

          <Card>
            <h3 className="text-sm font-bold">{bi('زمینهٔ مشتری', 'Customer context')}</h3>
            {company ? (
              <div className="mt-3 space-y-3">
                <Link to={`/ops/customers/${company.id}`} className="flex items-center justify-between gap-2 hover:text-primary">
                  <span className="min-w-0 truncate text-xs font-semibold text-white/75">{company.name}</span>
                  <Badge tone="muted">{bi(TIER_FA[company.tier] ?? '—', TIER_EN[company.tier] ?? '—')}</Badge>
                </Link>
                <div>
                  <div className="flex items-center justify-between text-[11px] text-white/45">
                    <span>{bi('مصرف اعتبار', 'Credit used')}</span>
                    <span className="display-num">{toPersianDigits(Math.round(creditPct), locale)}٪</span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                      className={creditPct > 85 ? 'h-full bg-danger' : creditPct > 60 ? 'h-full bg-warning' : 'h-full bg-primary'}
                      style={{ width: `${Math.min(100, creditPct)}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[10px] text-white/35" dir="ltr">
                    {formatCurrency(company.creditUsed, locale)} / {formatCurrency(company.creditLimit, locale)}
                  </p>
                </div>
                <p className="flex items-center gap-1.5 text-[11px] text-white/40">
                  <ShieldCheck size={13} className="text-steel" />
                  {bi('مهلت پرداخت', 'terms')} {toPersianDigits(company.paymentTermsDays, locale)} {bi('روز', 'days')} ·{' '}
                  <span dir="ltr">{formatDate(company.creditExpiresAt, locale)}</span>
                </p>

                <div>
                  <p className="label">{bi('سفارش‌های اخیر', 'Recent orders')}</p>
                  {recentOrders.length ? (
                    <ul className="mt-1.5 space-y-1.5">
                      {recentOrders.map((o) => (
                        <li key={o.id}>
                          <Link
                            to={`/ops/orders/${o.id}`}
                            className="surface-soft flex items-center justify-between gap-2 px-3 py-2 text-[11px] hover:border-primary/30"
                          >
                            <span dir="ltr" className="font-semibold text-white/70">
                              {o.id}
                            </span>
                            <span className="truncate text-white/40">{formatDate(o.createdAt, locale)}</span>
                            <span className="display-num shrink-0 text-white/60">{formatCurrency(o.total, locale)}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-[11px] text-white/30">{bi('سفارشی ثبت نشده', 'No orders')}</p>
                  )}
                </div>

                {openRfqs.length ? (
                  <div>
                    <p className="label">{bi('استعلام‌های باز', 'Open RFQs')}</p>
                    <ul className="mt-1.5 space-y-1.5">
                      {openRfqs.map((r) => (
                        <li key={r.id}>
                          <Link
                            to={`/ops/rfq/${r.id}`}
                            className="surface-soft flex items-center justify-between gap-2 px-3 py-2 text-[11px] hover:border-primary/30"
                          >
                            <span dir="ltr" className="font-semibold text-white/70">
                              {r.id}
                            </span>
                            <span className="truncate text-white/40">{r.projectName}</span>
                            <span className="chip shrink-0 py-0 text-[10px]">{r.status}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="mt-3 text-[11px] leading-relaxed text-white/40">
                {bi(
                  'این تیکت به شرکت مشخصی وصل نیست؛ شناسهٔ شرکت در دادهٔ تیکت خالی ثبت شده است.',
                  'This ticket carries no company id — the stored record has it empty.'
                )}
              </p>
            )}
          </Card>

          <Card>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold">{bi('دانش داخلی', 'Internal knowledge')}</h3>
              <Badge tone="muted">{bi(CATEGORY_FA[ticket.category], CATEGORY_EN[ticket.category])}</Badge>
            </div>
            {knowledge.length ? (
              <ul className="mt-3 space-y-2.5">
                {knowledge.map(({ k, score }) => (
                  <li key={k.id} className="surface-soft p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold leading-snug text-white/80">{k.title}</p>
                      <span className="shrink-0 text-[10px] text-white/30">{score > 1 ? '★★' : '★'}</span>
                    </div>
                    <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-white/45">{k.body}</p>
                    <p className="mt-1.5 flex items-center gap-1.5 text-[10px] text-white/30">
                      <BookOpen size={11} />
                      {bi('به‌روزرسانی', 'updated')} <span dir="ltr">{formatDate(k.updatedAt, locale)}</span> · {k.source}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-[11px] text-white/40">
                {bi('مقالهٔ مرتبطی با برچسب این دسته پیدا نشد.', 'No internal article matches this category.')}
              </p>
            )}
          </Card>

          <Card>
            <h3 className="text-sm font-bold">{bi('یادداشت داخلی', 'Internal note')}</h3>
            <div className="mt-3 rounded-2xl border border-dashed border-white/12 bg-white/[0.02] p-3">
              <p className="text-[11px] leading-relaxed text-white/50">
                {bi(
                  'این کادر برای جمع‌بندی داخلی است. فروشگاه هنوز «یادداشت خصوصی» ندارد و هر پاسخی که ثبت شود برای مشتری اعلان می‌شود؛ برای ثبت نکتهٔ داخلی از دکمهٔ درخواست بررسی فنی استفاده کنید تا فقط برای تیم ارسال شود.',
                  'This block summarises the case for the team. The store has no private-note action yet — every reply is notified to the customer. For internal handoff use the technical-review button, which notifies staff only.'
                )}
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                <div className="surface-soft p-2">
                  <dt className="text-white/35">{bi('ثبت‌کننده', 'raised by')}</dt>
                  <dd className="mt-0.5 font-semibold text-white/70">
                    {(() => {
                      const owner = userById(db, ticket.ownerId);
                      return owner ? (locale === 'fa' ? owner.nameFa : owner.nameEn) : '—';
                    })()}
                  </dd>
                </div>
                <div className="surface-soft p-2">
                  <dt className="text-white/35">{bi('مسئول', 'agent')}</dt>
                  <dd className="mt-0.5 font-semibold text-white/70">
                    {assignee ? (locale === 'fa' ? assignee.nameFa : assignee.nameEn) : bi('بی‌مسئول', 'Unassigned')}
                  </dd>
                </div>
                <div className="surface-soft p-2">
                  <dt className="text-white/35">{bi('پیام‌ها', 'messages')}</dt>
                  <dd className="display-num mt-0.5 font-semibold text-white/70">
                    {toPersianDigits(ticket.messages.length, locale)}
                  </dd>
                </div>
                <div className="surface-soft p-2">
                  <dt className="text-white/35">{bi('انتظار', 'waiting')}</dt>
                  <dd className="display-num mt-0.5 font-semibold text-white/70">
                    {toPersianDigits(Math.round(sla.waited), locale)} {bi('ساعت', 'h')}
                  </dd>
                </div>
              </dl>
            </div>
          </Card>

          {ticket.status === 'answered' ? (
            <Card>
              <h3 className="text-sm font-bold">{bi('رضایت مشتری', 'Customer satisfaction')}</h3>
              <div className="mt-3 flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    size={17}
                    className={typeof ticket.satisfaction === 'number' && n <= ticket.satisfaction ? 'text-warning' : 'text-white/15'}
                    fill="currentColor"
                  />
                ))}
                <span className="ms-2 text-xs text-white/50">
                  {typeof ticket.satisfaction === 'number'
                    ? `${toPersianDigits(ticket.satisfaction, locale)} / ۵`
                    : bi('هنوز امتیازی ثبت نشده', 'not rated')}
                </span>
              </div>
              {typeof ticket.satisfaction !== 'number' && canReply ? (
                <>
                  <p className="mt-2 text-[11px] leading-relaxed text-white/40">
                    {bi(
                      'اگر مشتری تلفنی امتیاز داد، همین‌جا ثبت کنید؛ ثبت امتیاز تیکت را می‌بندد.',
                      'If the customer scored the case by phone, record it here; scoring closes the ticket.'
                    )}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Button
                        key={n}
                        variant="outline"
                        size="sm"
                        className="h-8 w-9 px-0"
                        onClick={() => {
                          db.rateTicket(ticket.id, n);
                          toast(bi(`امتیاز ${n} ثبت و تیکت بسته شد`, `Score ${n} recorded, ticket closed`), 'success');
                        }}
                      >
                        {toPersianDigits(n, locale)}
                      </Button>
                    ))}
                  </div>
                </>
              ) : null}
            </Card>
          ) : null}

          {ticket.orderId ? (
            <Card>
              <h3 className="text-sm font-bold">{bi('سفارش مرتبط', 'Linked order')}</h3>
              {order ? (
                <div className="mt-3 space-y-2 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="text-white/40">{bi('شناسه', 'Order')}</span>
                    <span className="font-semibold text-white/75" dir="ltr">
                      {order.id}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-white/40">{bi('وضعیت', 'Status')}</span>
                    <span className="font-semibold text-white/75">{order.status}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-white/40">{bi('مبلغ', 'Total')}</span>
                    <span className="display-num font-semibold text-white/75">{formatCurrency(order.total, locale)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-white/40">{bi('تحویل', 'delivery')}</span>
                    <span dir="ltr">{formatDate(order.deliveryDate, locale)}</span>
                  </div>
                  <Link to={`/ops/orders/${order.id}`} className="btn-base mt-1 flex items-center justify-center gap-1.5 bg-white/[0.06] py-2 text-[11px] font-semibold text-white/70 hover:bg-white/10">
                    {bi('پروندهٔ سفارش', 'Open order file')}
                    <ArrowLeft size={13} />
                  </Link>
                </div>
              ) : (
                <p className="mt-3 text-[11px] text-white/40">
                  {bi(`نشانهٔ ${ticket.orderId} در فهرست سفارش‌ها نیست.`, `${ticket.orderId} is not in the order list.`)}
                </p>
              )}
            </Card>
          ) : null}

          <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.07] px-4 py-3">
            <span className="text-[11px] text-white/35">{bi('بایگانی', 'Archive')}</span>
            <Link to="/ops/support" className="inline-flex items-center gap-1 text-[11px] font-semibold text-white/55 hover:text-primary">
              {bi('بازگشت به صف', 'Back to queue')}
              <XOctagon size={13} />
            </Link>
          </div>
        </div>
      </div>

      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title={bi('ارجاع تیکت به کارشناس', 'Reassign the ticket')}
        description={bi(`${ticket.id} — ${ticket.subject}`, `${ticket.id} — ${ticket.subject}`)}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setAssignOpen(false)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Button
              size="sm"
              disabled={!referralTo}
              onClick={() => {
                if (!referralTo) return;
                db.assignTicket(ticket.id, referralTo);
                const target = userById(db, referralTo);
                db.notify('staff', {
                  kind: 'ticket',
                  titleFa: `ارجاع ${ticket.id}`,
                  bodyFa: `${ticket.subject} — به ${target?.nameFa ?? ''}`.trim(),
                  link: `/ops/support/${ticket.id}`,
                  tone: 'info'
                });
                setAssignOpen(false);
                setReferralTo('');
                toast(bi('تیکت واگذار و برای کارشناس اعلان شد', 'Ticket assigned and the agent was notified'), 'success');
              }}
            >
              {bi('ارجاع', 'Assign')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label={bi('کارشناس مسئول', 'Agent')}>
            <Select data-autofocus value={referralTo} onChange={(e) => setReferralTo(e.target.value)}>
              <option value="">{bi('انتخاب کنید…', 'Choose…')}</option>
              {staff.map((u) => (
                <option key={u.id} value={u.id}>
                  {locale === 'fa' ? u.nameFa : u.nameEn} — {bi(u.titleFa, u.titleEn)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={bi('یادداشت ارجاع', 'Handoff note')} hint={bi('اختیاری؛ در متن ارجاع ثبت نمی‌شود چون فروشگاه یادداشت داخلی ندارد.', 'Optional; not stored — the store has no internal-note field.')}>
            <Input placeholder={bi('مثلاً نیاز به تأیید بار مجاز توسط مهندس', 'e.g. needs load confirmation')} />
          </Field>
        </div>
      </Modal>
    </>
  );
}
