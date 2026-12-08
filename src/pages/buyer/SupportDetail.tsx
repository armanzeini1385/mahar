import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, ArrowRight, FileText, Headset, Lock, MessageSquare, Send, ShieldQuestion, Star, Truck } from 'lucide-react';
import type { Ticket } from '@/types/mahar';
import { Avatar, Badge, Button, Card, Drawer, EmptyState, Field, Modal, PageHeader, ProgressRing, Textarea } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { can, companyOfUser, currentUser, userById } from '@/lib/mahar';
import { ORDER_STATUS_LABEL } from '@/data/mahar/catalog';
import { formatCurrency, formatDateTime, formatNumber } from '@/lib/format';
import { useBi, useIsFa, useLocale } from '@/lib/bi';
import { cn, relativeTime } from '@/lib/utils';

const CATEGORY_FA: Record<Ticket['category'], string> = {
  technical: 'فنی و مهندسی',
  delivery: 'حمل و تحویل',
  invoice: 'فاکتور و پرداخت',
  credit: 'اعتبار تجاری',
  other: 'سایر موارد'
};
const CATEGORY_EN: Record<Ticket['category'], string> = {
  technical: 'Technical',
  delivery: 'Delivery',
  invoice: 'Invoice & payment',
  credit: 'Trade credit',
  other: 'Other'
};
const CATEGORY_TONE: Record<Ticket['category'], 'primary' | 'steel' | 'warning' | 'deep' | 'neutral'> = {
  technical: 'steel',
  delivery: 'primary',
  invoice: 'warning',
  credit: 'deep',
  other: 'neutral'
};
const PRIORITY_FA: Record<Ticket['priority'], string> = { low: 'کم', normal: 'عادی', high: 'فوری' };
const PRIORITY_TONE: Record<Ticket['priority'], 'muted' | 'steel' | 'danger'> = { low: 'muted', normal: 'steel', high: 'danger' };
const STATUS_FA: Record<Ticket['status'], string> = { open: 'باز', pending: 'در انتظار پاسخ', answered: 'پاسخ داده شده', closed: 'بسته شده' };
const STATUS_EN: Record<Ticket['status'], string> = { open: 'Open', pending: 'Awaiting reply', answered: 'Answered', closed: 'Closed' };
const STATUS_TONE: Record<Ticket['status'], 'primary' | 'warning' | 'steel' | 'muted'> = {
  open: 'warning',
  pending: 'primary',
  answered: 'steel',
  closed: 'muted'
};
const SCORE_LABEL_FA: Record<number, string> = { 1: 'راضی نبودم', 2: 'ضعیف', 3: 'متوسط', 4: 'خوب', 5: 'عالی' };

const GUIDE_PICKS: Record<Ticket['category'], string[]> = {
  technical: ['select', 'calc', 'safety'],
  delivery: ['logistics', 'safety'],
  invoice: ['logistics', 'news'],
  credit: ['news', 'logistics'],
  other: ['select', 'logistics']
};

export default function BuyerSupportDetail() {
  const bi = useBi();
  const fa = useIsFa();
  const locale = useLocale();
  const { id } = useParams<{ id: string }>();
  const db = useMahar();
  const customerReply = db.customerReply;
  const setTicketStatus = db.setTicketStatus;
  const rateTicket = db.rateTicket;
  const createTicket = db.createTicket;
  const toast = useUi((s) => s.toast);
  const navigate = useNavigate();

  const me = currentUser(db);
  const company = companyOfUser(db, db.currentUserId);
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [railOpen, setRailOpen] = useState(false);
  const [followUp, setFollowUp] = useState(false);
  const [score, setScore] = useState(0);

  const ticket = useMemo(() => db.tickets.find((t) => t.id === id), [db, id]);
  const owned = !!ticket && !!company && ticket.companyId === company.id;
  // buyers keep the conversation going; the status flag itself is a staff capability
  const canForceReopen = can(me?.role ?? 'buyer', 'ticket.reply');

  const messages = ticket ? ticket.messages.slice().sort((a, b) => a.at.localeCompare(b.at)) : [];
  const order = owned && ticket?.orderId ? db.orders.find((o) => o.id === ticket.orderId && o.companyId === company?.id) : undefined;
  const assignee = userById(db, ticket?.assignedTo);
  const owner = userById(db, ticket?.ownerId);
  const guides = useMemo(() => {
    const published = db.guides.filter((g) => g.status === 'published');
    const preferred = ticket ? GUIDE_PICKS[ticket.category] : [];
    const picked = published.filter((g) => preferred.includes(g.category));
    return (picked.length ? picked : published).slice(0, 3);
  }, [db, ticket]);

  if (!ticket || !me || !company) {
    return (
      <div>
        <PageHeader eyebrow={bi('پشتیبانی', 'Support')} title={bi('گفتگوی پشتیبانی', 'Support thread')} />
        <EmptyState
          icon={<ShieldQuestion size={22} />}
          title={bi('این تیکت پیدا نشد', 'Ticket not found')}
          description={bi('ممکن است شماره را اشتباه وارد کرده‌اید یا گفتگو حذف شده باشد.', 'The reference may be wrong, or the thread was removed.')}
          action={<Link to="/app/support"><Button size="sm">{bi('بازگشت به فهرست تیکت‌ها', 'Back to tickets')}</Button></Link>}
        />
      </div>
    );
  }

  if (!owned) {
    return (
      <div>
        <PageHeader eyebrow={bi('پشتیبانی', 'Support')} title={bi('دسترسی محدود', 'Limited access')} />
        <EmptyState
          icon={<Lock size={22} />}
          title={bi('این گفتگو به شرکت شما تعلق ندارد', 'This thread belongs to another company')}
          description={bi('برای حفظ محرمانگی، فقط تیکت‌های پروندهٔ خودتان قابل مشاهده است.', 'For confidentiality you can only open tickets filed under your own company.')}
          action={<Link to="/app/support"><Button size="sm">{bi('تیکت‌های من', 'My tickets')}</Button></Link>}
        />
      </div>
    );
  }

  const closed = ticket.status === 'closed';

  const send = () => {
    const text = body.trim();
    if (text.length < 5) {
      setError(bi('متن پاسخ حداقل ۵ نویسه باشد.', 'Your reply needs at least 5 characters.'));
      return;
    }
    if (text.length > 900) {
      setError(bi('پاسخ طولانی است؛ آن را به دو پیام تقسیم کنید.', 'Too long — split this into two messages.'));
      return;
    }
    setError('');
    customerReply(ticket.id, text);
    setBody('');
    toast(bi('پاسخ شما ثبت و تیکت دوباره باز شد', 'Reply sent — the ticket is open again'), 'success');
  };

  const submitScore = (value: number) => {
    setScore(value);
    rateTicket(ticket.id, value);
    toast(bi(`امتیاز ${SCORE_LABEL_FA[value]} ثبت شد؛ گفتگو بسته شد`, `Rating saved — thread closed`), 'success');
  };

  const openFollowUp = () => {
    const t = createTicket({
      subject: `ادامهٔ تیکت ${ticket.id}: ${ticket.subject}`,
      category: ticket.category,
      priority: ticket.priority,
      body: `گفتگوی ${ticket.id} بسته شده است. برای ادامهٔ همین موضوع این تیکت ثبت می‌شود.\n\nشرح جدید: `,
      orderId: ticket.orderId
    });
    setFollowUp(false);
    if (t) {
      toast(bi(`${t.id} به‌عنوان ادامهٔ ${ticket.id} باز شد`, `${t.id} opened as a continuation of ${ticket.id}`), 'success');
      navigate(`/app/support/${t.id}`);
    }
  };

  const rail = (
    <div className="space-y-3.5">
      <Card className="p-4">
        <h2 className="text-[13.5px] font-extrabold">{bi('اطلاعات گفتگو', 'Thread details')}</h2>
        <dl className="mt-3 space-y-2 text-[11.5px]">
          {[
            { k: bi('شمارهٔ تیکت', 'Ticket ref'), v: <span className="font-mono">{ticket.id}</span> },
            { k: bi('ثبت‌کننده', 'Filed by'), v: owner?.nameFa ?? me.nameFa },
            { k: bi('کارشناس مسئول', 'Assignee'), v: assignee ? assignee.nameFa : bi('در انتظار تخصیص', 'Unassigned') },
            { k: bi('تاریخ ثبت', 'Created'), v: formatDateTime(ticket.createdAt, locale) },
            { k: bi('آخرین به‌روزرسانی', 'Last update'), v: formatDateTime(ticket.updatedAt, locale) },
            { k: bi('تعداد پیام', 'Messages'), v: formatNumber(ticket.messages.length, locale) }
          ].map((row) => (
            <div key={row.k} className="flex items-start justify-between gap-3">
              <dt className="text-white/40">{row.k}</dt>
              <dd className="text-end font-semibold text-white/75">{row.v}</dd>
            </div>
          ))}
        </dl>
      </Card>

      {order ? (
        <Card className="p-4">
          <div className="flex items-center gap-2">
            <Truck size={15} className="text-primary" />
            <h2 className="text-[13.5px] font-extrabold">{bi('سفارش مرتبط', 'Linked order')}</h2>
          </div>
          <p className="mt-2 font-mono text-[11px] text-white/40">{order.id}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge tone={order.status === 'delivered' ? 'primary' : 'steel'}>{ORDER_STATUS_LABEL[order.status]}</Badge>
            <Badge tone="muted">{formatNumber(order.lines.length, locale)} {bi('قلم', 'lines')}</Badge>
            {order.paidWithCredit ? <Badge tone="warning">{bi('اعتباری', 'On credit')}</Badge> : null}
          </div>
          <p className="display-num mt-2.5 text-[15px] font-extrabold">{formatCurrency(order.total, locale)}</p>
          <p className="mt-1 text-[11px] text-white/40">
            {bi('تحویل مورد توافق', 'Agreed delivery')} {formatDateTime(order.deliveryDate, locale)}
            {order.trackingCode ? ` · ${order.trackingCode}` : ''}
          </p>
          <Link to={`/app/orders/${order.id}`} className="mt-3 inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-primary hover:underline">
            {bi('جزئیات سفارش', 'Open order')} <ArrowLeft size={12} />
          </Link>
        </Card>
      ) : (
        <Card className="p-4">
          <h2 className="text-[13.5px] font-extrabold">{bi('سفارش مرتبط', 'Linked order')}</h2>
          <p className="mt-2 text-[11.5px] leading-6 text-white/45">
            {bi('این گفتگو به سفارشی متصل نیست. اگر سؤال شما دربارهٔ یک محمولهٔ مشخص است، شمارهٔ سفارش را در پیام بعدی بنویسید تا کارشناس آن را متصل کند.', 'This thread has no order attached. If it concerns a specific shipment, mention the order code so the specialist can link it.')}
          </p>
        </Card>
      )}

      {ticket.status === 'answered' || closed ? (
        <Card className={cn('p-4', ticket.satisfaction === null && 'border-primary/25 bg-primary/[0.04]')}>
          <div className="flex items-center gap-2">
            <Star size={15} className="text-primary" />
            <h2 className="text-[13.5px] font-extrabold">{bi('ارزیابی کیفیت پاسخ', 'Rate the support')}</h2>
          </div>
          {ticket.satisfaction !== null ? (
            <p className="mt-2 text-[11.5px] leading-6 text-white/50">
              {bi('امتیاز شما', 'You rated this')} <span className="font-bold text-primary">{ticket.satisfaction} از ۵</span> — {SCORE_LABEL_FA[ticket.satisfaction] ?? ''}
            </p>
          ) : (
            <p className="mt-2 text-[11.5px] leading-6 text-white/50">
              {bi('با ثبت امتیاز، این گفتگو بسته می‌شود. اگر مشکل حل نشده، امتیاز ندهید و پاسخ بفرستید.', 'Rating closes the thread. If the issue is unresolved, reply instead of rating.')}
            </p>
          )}
          <div className="mt-3 flex items-center gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                onClick={() => submitScore(n)}
                aria-label={bi(`امتیاز ${n}`, `Rate ${n}`)}
                className={cn(
                  'inline-flex size-10 items-center justify-center rounded-2xl border text-[13px] font-bold transition active:scale-95',
                  n <= (ticket.satisfaction ?? score)
                    ? 'border-primary/40 bg-primary/15 text-primary'
                    : 'border-white/10 bg-white/[0.03] text-white/45 hover:border-primary/30 hover:text-white'
                )}
              >
                {n}
              </button>
            ))}
          </div>
          {score ? <p className="mt-2 text-[11px] text-primary">{bi(`ثبت شد: ${SCORE_LABEL_FA[score]}`, `Saved: ${SCORE_LABEL_FA[score]}`)}</p> : null}
        </Card>
      ) : null}

      <Card className="p-4">
        <div className="flex items-center gap-2">
          <FileText size={15} className="text-steel" />
          <h2 className="text-[13.5px] font-extrabold">{bi('راهنماهای مرتبط', 'Related guides')}</h2>
        </div>
        {guides.length ? (
          <ul className="mt-3 space-y-2">
            {guides.map((g) => (
              <li key={g.slug}>
                <Link to={`/guide/${g.slug}`} className="surface-soft flex items-start gap-2.5 p-3 transition hover:border-primary/35">
                  <MessageSquare size={14} className="mt-0.5 shrink-0 text-primary/70" />
                  <span className="min-w-0">
                    <span className="block truncate text-[12px] font-semibold">{g.title}</span>
                    <span className="mt-0.5 line-clamp-1 block text-[11px] text-white/40">{g.excerpt}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[11.5px] text-white/40">{bi('راهنمای منتشرشده‌ای یافت نشد.', 'No published guide matches yet.')}</p>
        )}
        <Link to="/guides" className="mt-3 inline-block text-[11.5px] font-semibold text-primary hover:underline">
          {bi('همهٔ راهنماهای فنی', 'All technical guides')}
        </Link>
      </Card>
    </div>
  );

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link to="/app/support">
          <Button variant="ghost" size="sm">
            <ArrowRight size={14} /> {bi('بازگشت به تیکت‌ها', 'Back to tickets')}
          </Button>
        </Link>
        <span className="text-[11px] text-white/30">/</span>
        <span className="font-mono text-[11px] text-white/40">{ticket.id}</span>
        <div className="ms-auto flex items-center gap-2 lg:hidden">
          <Button variant="outline" size="sm" onClick={() => setRailOpen(true)}>
            <Headset size={14} /> {bi('اطلاعات', 'Details')}
          </Button>
        </div>
      </div>

      <PageHeader
        eyebrow={bi(`گفتگو با تیم ${fa ? CATEGORY_FA[ticket.category] : CATEGORY_EN[ticket.category]}`, `${fa ? CATEGORY_FA[ticket.category] : CATEGORY_EN[ticket.category]} team`)}
        title={ticket.subject}
        subtitle={bi(
          `ثبت‌شده ${relativeTime(ticket.createdAt, locale)} — آخرین فعالیت ${relativeTime(ticket.updatedAt, locale)}${assignee ? ` — مسئول پاسخ: ${assignee.nameFa}` : ' — در انتظار تخصیص کارشناس'}`,
          `Filed ${relativeTime(ticket.createdAt, locale)} — last activity ${relativeTime(ticket.updatedAt, locale)}${assignee ? ` — owner: ${assignee.nameFa}` : ' — awaiting assignment'}`
        )}
        actions={
          <>
            <Badge tone={STATUS_TONE[ticket.status]}>{fa ? STATUS_FA[ticket.status] : STATUS_EN[ticket.status]}</Badge>
            <Badge tone={CATEGORY_TONE[ticket.category]}>{fa ? CATEGORY_FA[ticket.category] : CATEGORY_EN[ticket.category]}</Badge>
            <Badge tone={PRIORITY_TONE[ticket.priority]}>{PRIORITY_FA[ticket.priority]}</Badge>
          </>
        }
      />

      <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div>
          <Card className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[15px] font-extrabold">{bi('گفتگو', 'Conversation')}</h2>
              <span className="text-[11px] text-white/35">
                {formatNumber(messages.length, locale)} {bi('پیام', 'messages')}
              </span>
            </div>

            {assignee ? (
              <div className="mt-3 flex items-center gap-2.5 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                <Avatar name={assignee.nameFa} size={36} />
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-bold">{assignee.nameFa}</p>
                  <p className="truncate text-[11px] text-white/40">{assignee.titleFa} — {bi('پاسخ‌گوی مسئول این تیکت', 'assigned responder')}</p>
                </div>
                <a href={`mailto:${assignee.email}`} className="ms-auto shrink-0 text-[11px] font-semibold text-primary hover:underline">
                  {bi('رایانامه', 'Email')}
                </a>
              </div>
            ) : (
              <div className="mt-3 flex items-start gap-2.5 rounded-2xl border border-warning/25 bg-warning/[0.05] p-3">
                <AlertTriangle size={15} className="mt-0.5 shrink-0 text-warning" />
                <p className="text-[11.5px] leading-6 text-white/55">
                  {bi('کارشناسی هنوز به این گفتگو وارد نشده است؛ پاسخ نخست حداکثر تا', 'No specialist has joined yet — the first reply is due within')}{' '}
                  <span className="display-num font-bold text-warning">{db.settings.responseSlaHours}</span> {bi('ساعت کاری است.', 'working hours.')}
                </p>
              </div>
            )}

            <ul className="mt-4 space-y-3.5">
              {messages.map((m, i) => {
                const author = userById(db, m.authorId);
                const mine = m.from === 'customer';
                return (
                  <li key={`${m.at}-${i}`} className={cn('flex flex-col gap-1.5', mine ? 'items-end' : 'items-start')}>
                    <div className={cn('flex max-w-[min(100%,42rem)] items-start gap-2.5', mine ? 'flex-row-reverse' : 'flex-row')}>
                      <Avatar name={author?.nameFa ?? bi('مهار', 'MAHAR')} size={34} />
                      <div
                        className={cn(
                          'min-w-0 flex-1 rounded-3xl border px-3.5 py-3',
                          mine
                            ? 'rounded-ee-lg border-primary/25 bg-primary/[0.08]'
                            : 'rounded-es-lg border-white/10 bg-white/[0.04]'
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className={cn('text-[11.5px] font-bold', mine ? 'text-primary' : 'text-white/80')}>
                            {mine ? (author?.nameFa ?? me.nameFa) : (author?.nameFa ?? bi('تیم پشتیبانی مهار', 'MAHAR support'))}
                            {!mine ? <span className="ms-1.5 text-[10px] font-medium text-white/35">{author?.titleFa ?? bi('کارشناس', 'specialist')}</span> : null}
                          </p>
                          <p className="text-[10.5px] text-white/30" dir="ltr">{formatDateTime(m.at, locale)}</p>
                        </div>
                        <p className="mt-2 whitespace-pre-line text-[12.5px] leading-7 text-white/70">{m.body}</p>
                      </div>
                    </div>
                    <p className={cn('px-1 text-[10.5px] text-white/25', mine ? 'text-end' : 'text-start')}>
                      {mine ? bi('پاسخ شما', 'Your reply') : bi('پاسخ مهار', 'MAHAR reply')} · {relativeTime(m.at, locale)}
                    </p>
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card className="mt-3.5 p-4 sm:p-5">
            {closed ? (
              <div className="flex flex-col gap-3">
                <div className="flex items-start gap-2.5">
                  <Lock size={16} className="mt-0.5 shrink-0 text-white/40" />
                  <div>
                    <p className="text-[13px] font-bold">{bi('این گفتگو بسته شده است', 'This thread is closed')}</p>
                    <p className="mt-1 text-[11.5px] leading-6 text-white/50">
                      {canForceReopen
                        ? bi('به‌عنوان کارشناس می‌توانید گفتگو را دوباره باز کنید.', 'As a specialist you can reopen the thread.')
                        : bi('نقش خریدار اجازهٔ بازکردن مجدد تیکت بسته‌شده را ندارد؛ برای ادامهٔ همین موضوع یک تیکت پیوسته ثبت کنید تا سابقه حفظ شود.', 'Buyer accounts cannot reopen a closed ticket — file a continuation ticket so the history stays linked.')}
                    </p>
                  </div>
                </div>
                {canForceReopen ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="self-start"
                    onClick={() => {
                      setTicketStatus(ticket.id, 'open');
                      toast(bi('گفتگو باز شد', 'Thread reopened'), 'info');
                    }}
                  >
                    {bi('بازکردن گفتگو', 'Reopen thread')}
                  </Button>
                ) : (
                  <>
                    <Button size="sm" className="self-start" onClick={() => setFollowUp(true)}>
                      {bi('ثبت تیکت ادامه', 'Open a continuation ticket')}
                    </Button>
                    <Textarea value={body} onChange={(e) => setBody(e.target.value)} disabled className="opacity-60" placeholder={bi('ارسال پاسخ در تیکت بسته امکان‌پذیر نیست', 'Replies are disabled on a closed ticket')} />
                  </>
                )}
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-[13.5px] font-extrabold">{bi('پاسخ شما', 'Your reply')}</h2>
                  <span className="text-[10.5px] text-white/30">{body.trim().length ? formatNumber(body.trim().length, locale) : 0} / 900</span>
                </div>
                <Field className="mt-2.5" hint={bi('اطلاعات تکمیلی مثل شمارهٔ بخش، عکس کارگاه یا ساعت مراجعه را همین‌جا بنویسید.', 'Add bay numbers, site photos or access hours here.')}>
                  <Textarea
                    value={body}
                    onChange={(e) => {
                      setBody(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder={bi('مثلاً: بارگیری روز چهارشنبه برای ما ممکن نیست؛ سه‌شنبه صبح مناسب است.', 'e.g. Wednesday loading does not work for us — Tuesday morning is fine.')}
                  />
                </Field>
                {error ? <p className="mt-1 text-[11px] text-danger">{error}</p> : null}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button size="sm" onClick={send}>
                    <Send size={14} /> {bi('ارسال پاسخ', 'Send reply')}
                  </Button>
                  <span className="text-[11px] text-white/35">
                    {bi('ارسال پاسخ، وضعیت تیکت را به «باز» تغییر می‌دهد.', 'Replying moves the ticket back to “open”.')}
                  </span>
                </div>
              </div>
            )}
          </Card>
        </div>

        <div className="hidden lg:block">
          <div className="sticky top-[5.5rem]">{rail}</div>
        </div>
      </div>

      <div className="mt-3.5 lg:hidden">{rail}</div>

      <Drawer open={railOpen} onClose={() => setRailOpen(false)} title={bi('اطلاعات تیکت', 'Ticket details')} side="end">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ProgressRing value={Math.round((messages.length / 6) * 100)} size={54} stroke={6}>
              <p className="display-num text-[12px] font-extrabold">{formatNumber(messages.length, locale)}</p>
              <p className="text-[9px] text-white/40">{bi('پیام', 'msgs')}</p>
            </ProgressRing>
            <div>
              <Badge tone={STATUS_TONE[ticket.status]}>{fa ? STATUS_FA[ticket.status] : STATUS_EN[ticket.status]}</Badge>
              <p className="mt-1 text-[10.5px] text-white/35">{relativeTime(ticket.updatedAt, locale)}</p>
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setRailOpen(false)}>{bi('بستن', 'Close')}</Button>
        </div>
        {rail}
      </Drawer>

      <Modal
        open={followUp}
        onClose={() => setFollowUp(false)}
        title={bi('ادامهٔ گفتگوی بسته‌شده', 'Continue a closed thread')}
        description={bi(`ارجاع به ${ticket.id}`, `Linked to ${ticket.id}`)}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setFollowUp(false)}>{bi('انصراف', 'Cancel')}</Button>
            <Button size="sm" onClick={openFollowUp}>{bi('ثبت تیکت ادامه', 'File continuation')}</Button>
          </>
        }
      >
        <p className="text-[12px] leading-6 text-white/55">
          {bi(
            `تیکت جدیدی با موضوع «ادامهٔ ${ticket.id}: ${ticket.subject}» ثبت می‌شود و به همان سفارش متصل می‌گردد. متن پیام پیشین در آرشیو ${ticket.id} باقی می‌ماند.`,
            `A new ticket titled “Continue ${ticket.id}: ${ticket.subject}” will be created and linked to the same order. The original thread stays archived under ${ticket.id}.`
          )}
        </p>
      </Modal>
    </div>
  );
}
