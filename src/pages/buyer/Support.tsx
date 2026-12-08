import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, Headset, Hourglass, Inbox, Mail, MessageSquare, Phone, Plus, Search, Star, XCircle } from 'lucide-react';
import type { Ticket } from '@/types/mahar';
import { Avatar, Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, StatCard, Tabs, Textarea } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { companyOfUser, currentUser, ordersOfCompany, userById } from '@/lib/mahar';
import { ORDER_STATUS_LABEL } from '@/data/mahar/catalog';
import { formatNumber } from '@/lib/format';
import { useBi, useIsFa, useLocale } from '@/lib/bi';
import { relativeTime } from '@/lib/utils';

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

const emptyDraft = { subject: '', category: 'technical' as Ticket['category'], priority: 'normal' as Ticket['priority'], orderId: '', body: '' };

export default function BuyerSupport() {
  const bi = useBi();
  const fa = useIsFa();
  const locale = useLocale();
  const db = useMahar();
  const createTicket = db.createTicket;
  const toast = useUi((s) => s.toast);
  const navigate = useNavigate();

  const company = companyOfUser(db, db.currentUserId);
  const me = currentUser(db);
  const [tab, setTab] = useState('all');
  const [category, setCategory] = useState('all');
  const [priority, setPriority] = useState('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(emptyDraft);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const tickets = useMemo(() => db.tickets.filter((t) => company && t.companyId === company.id), [db, company]);
  const orders = useMemo(() => (company ? ordersOfCompany(db, company.id) : []), [db, company]);

  const byStatus = (s: Ticket['status']) => tickets.filter((t) => t.status === s).length;
  const rated = tickets.filter((t) => t.satisfaction !== null);
  const avgScore = rated.length ? rated.reduce((s, t) => s + (t.satisfaction ?? 0), 0) / rated.length : 0;
  const answeredByStaff = tickets.filter((t) => t.messages.some((m) => m.from === 'staff'));

  const norm = (s: string) => s.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ').trim().toLowerCase();
  const visible = useMemo(() => {
    const needle = norm(q);
    return tickets
      .filter((t) => {
        if (tab !== 'all' && t.status !== tab) return false;
        if (category !== 'all' && t.category !== category) return false;
        if (priority !== 'all' && t.priority !== priority) return false;
        if (!needle) return true;
        const hay = norm(`${t.subject} ${t.id} ${t.orderId ?? ''} ${t.messages.map((m) => m.body).join(' ')}`);
        return hay.includes(needle);
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [tickets, tab, category, priority, q]);

  const lastPreview = (t: Ticket) => {
    const last = t.messages[t.messages.length - 1];
    if (!last) return bi('بدون پیام', 'No messages');
    const who = last.from === 'staff' ? bi('پشتیبانی: ', 'Support: ') : bi('شما: ', 'You: ');
    return who + last.body;
  };

  const submit = () => {
    const e: Record<string, string> = {};
    if (draft.subject.trim().length < 6) e.subject = bi('موضوع باید حداقل ۶ نویسه باشد.', 'Subject needs at least 6 characters.');
    if (draft.body.trim().length < 20) e.body = bi('شرح مشکل حداقل ۲۰ نویسه باشد؛ شمارهٔ سفارش یا مدل تجهیزات را بنویسید.', 'Describe the issue in 20+ characters; include the order code or model.');
    setErrors(e);
    if (Object.keys(e).length) return;
    const ticket = createTicket({
      subject: draft.subject.trim(),
      category: draft.category,
      priority: draft.priority,
      body: draft.body.trim(),
      orderId: draft.orderId || undefined
    });
    if (!ticket) {
      toast(bi('ثبت تیکت ناموفق بود؛ دوباره تلاش کنید', 'Could not create the ticket'), 'error');
      return;
    }
    setOpen(false);
    setDraft(emptyDraft);
    toast(bi(`${ticket.id} ثبت شد — پاسخ تا ${db.settings.responseSlaHours} ساعت کاری`, `${ticket.id} created — reply within ${db.settings.responseSlaHours}h`), 'success');
    navigate(`/app/support/${ticket.id}`);
  };

  if (!company) {
    return (
      <div>
        <PageHeader eyebrow={bi('پشتیبانی', 'Support')} title={bi('میز پشتیبانی', 'Support desk')} />
        <EmptyState icon={<Headset size={22} />} title={bi('پروندهٔ شرکت یافت نشد', 'Company profile not found')} description={bi('برای ثبت تیکت، حساب شما باید به یک شرکت متصل باشد.', 'Your account must be linked to a company.')} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={bi('خدمات پس از فروش', 'Service desk')}
        title={bi('میز پشتیبانی مهار', 'MAHAR support desk')}
        subtitle={bi(
          `گفتگوهای فنی، حمل و مالی مربوط به ${company.name}. تضمین پاسخ اولیه ${db.settings.responseSlaHours} ساعت کاری در روزهای فعال است.`,
          `Technical, logistics and finance threads for ${company.name}. First response is guaranteed within ${db.settings.responseSlaHours} working hours.`
        )}
        actions={
          <>
            <a href={`tel:${db.settings.phone}`}>
              <Button variant="outline" size="sm">
                <Phone size={15} /> {bi('تماس با پشتیبانی', 'Call support')}
              </Button>
            </a>
            <Button size="sm" onClick={() => setOpen(true)}>
              <Plus size={15} /> {bi('تیکت جدید', 'New ticket')}
            </Button>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={bi('تیکت باز', 'Open tickets')} value={formatNumber(byStatus('open'), locale)} hint={bi('در انتظار پاسخ کارشناس', 'Waiting on MAHAR')} icon={<Inbox size={17} />} tone="warning" />
        <StatCard label={bi('در انتظار پاسخ شما', 'Awaiting your reply')} value={formatNumber(byStatus('pending'), locale)} hint={bi('با پاسخ، تیکت دوباره باز می‌شود', 'Replying reopens the thread')} icon={<Hourglass size={17} />} tone="primary" />
        <StatCard label={bi('پاسخ داده شده', 'Answered')} value={formatNumber(byStatus('answered'), locale)} hint={bi('آمادهٔ ارزیابی کیفیت', 'Ready for rating')} icon={<MessageSquare size={17} />} tone="steel" />
        <StatCard
          label={bi('بسته شده', 'Closed')}
          value={formatNumber(byStatus('closed'), locale)}
          hint={
            rated.length
              ? bi(`میانگین امتیاز ${avgScore.toFixed(1)} از ۵ روی ${formatNumber(rated.length, locale)} تیکت`, `${avgScore.toFixed(1)} of 5 across ${rated.length} rated tickets`)
              : bi('هنوز امتیازی ثبت نشده', 'No ratings yet')
          }
          icon={<Check size={17} />}
          tone={byStatus('closed') ? 'deep' : 'danger'}
        />
      </div>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { key: 'all', label: bi('همه', 'All'), count: tickets.length },
              { key: 'open', label: STATUS_FA.open, count: byStatus('open') },
              { key: 'pending', label: STATUS_FA.pending, count: byStatus('pending') },
              { key: 'answered', label: STATUS_FA.answered, count: byStatus('answered') },
              { key: 'closed', label: STATUS_FA.closed, count: byStatus('closed') }
            ]}
          />

          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/30" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={bi('جستجو در موضوع، متن تیکت یا شمارهٔ سفارش', 'Search subject, messages or order code')}
                className="h-10 ps-9 text-xs"
                aria-label={bi('جستجو', 'Search')}
              />
            </div>
            <Select value={category} onChange={(e) => setCategory(e.target.value)} className="h-10 w-full text-xs sm:w-44" aria-label={bi('دسته', 'Category')}>
              <option value="all">{bi('همهٔ دسته‌ها', 'All categories')}</option>
              {(Object.keys(CATEGORY_FA) as Ticket['category'][]).map((c) => (
                <option key={c} value={c}>{fa ? CATEGORY_FA[c] : CATEGORY_EN[c]}</option>
              ))}
            </Select>
            <Select value={priority} onChange={(e) => setPriority(e.target.value)} className="h-10 w-full text-xs sm:w-36" aria-label={bi('اولویت', 'Priority')}>
              <option value="all">{bi('همهٔ اولویت‌ها', 'All priorities')}</option>
              {(Object.keys(PRIORITY_FA) as Ticket['priority'][]).map((p) => (
                <option key={p} value={p}>{PRIORITY_FA[p]}</option>
              ))}
            </Select>
          </div>

          {(q || category !== 'all' || priority !== 'all' || tab !== 'all') && !visible.length ? (
            <div className="mt-4">
              <EmptyState
                icon={<XCircle size={20} />}
                title={bi('تیکتی با این شرایط پیدا نشد', 'No tickets match these filters')}
                description={bi('فیلترها را پاک کنید یا تیکت جدید ثبت کنید.', 'Clear the filters or open a new ticket.')}
                action={
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setQ('');
                      setCategory('all');
                      setPriority('all');
                      setTab('all');
                    }}
                  >
                    {bi('حذف فیلترها', 'Reset filters')}
                  </Button>
                }
              />
            </div>
          ) : visible.length ? (
            <ul className="mt-4 space-y-2.5">
              {visible.map((t) => {
                const assignee = userById(db, t.assignedTo);
                const order = t.orderId ? db.orders.find((o) => o.id === t.orderId) : undefined;
                const unreadish = t.messages[t.messages.length - 1]?.from === 'staff' && t.status === 'answered';
                return (
                  <li key={t.id}>
                    <Link
                      to={`/app/support/${t.id}`}
                      className={
                        unreadish
                          ? 'surface-soft flex items-start gap-3 border-primary/25 bg-primary/[0.05] p-3 transition hover:border-primary/45'
                          : 'surface-soft flex items-start gap-3 p-3 transition hover:border-primary/35'
                      }
                    >
                      <span className="mt-0.5 shrink-0">
                        <Avatar name={assignee?.nameFa ?? bi('تیم مهار', 'MAHAR team')} size={38} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[13px] font-bold">{t.subject}</span>
                          <span className="font-mono text-[10.5px] text-white/35">{t.id}</span>
                        </span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <Badge tone={STATUS_TONE[t.status]}>{fa ? STATUS_FA[t.status] : STATUS_EN[t.status]}</Badge>
                          <Badge tone={CATEGORY_TONE[t.category]}>{fa ? CATEGORY_FA[t.category] : CATEGORY_EN[t.category]}</Badge>
                          <Badge tone={PRIORITY_TONE[t.priority]}>{PRIORITY_FA[t.priority]}</Badge>
                          {order ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10.5px] text-white/55">
                              <ArrowLeft size={10} /> {order.id} · {ORDER_STATUS_LABEL[order.status]}
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-1.5 block line-clamp-1 text-[11.5px] text-white/40">{lastPreview(t)}</span>
                      </span>
                      <span className="shrink-0 text-end">
                        <span className="block text-[10.5px] text-white/35">{relativeTime(t.updatedAt, locale)}</span>
                        <span className="mt-1 block text-[10.5px] text-white/30">
                          {formatNumber(t.messages.length, locale)} {bi('پیام', 'msgs')}
                        </span>
                        {t.satisfaction !== null ? (
                          <span className="mt-1 inline-flex items-center gap-1 text-[10.5px] text-primary">
                            <Star size={10} className="fill-current" /> {t.satisfaction}
                          </span>
                        ) : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="mt-4">
              <EmptyState
                icon={<Headset size={22} />}
                title={bi('هنوز تیکتی ثبت نکرده‌اید', 'No tickets yet')}
                description={bi('برای سؤال فنی دربارهٔ بار مجاز، زمان تحویل یا فاکتور، نخستین گفتگو را باز کنید.', 'Open a thread for load-capacity questions, delivery timing or invoices.')}
                action={<Button size="sm" onClick={() => setOpen(true)}><Plus size={14} /> {bi('ثبت تیکت', 'New ticket')}</Button>}
              />
            </div>
          )}
        </Card>

        <div className="space-y-3.5">
          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('خط مشی پشتیبانی', 'Support policy')}</h2>
            <ul className="mt-3 space-y-2.5 text-[11.5px] leading-6">
              <li className="flex items-start gap-2.5">
                <Hourglass size={14} className="mt-0.5 shrink-0 text-primary" />
                <span className="text-white/55">
                  {bi('پاسخ اولیه', 'First response')}: <span className="display-num font-bold text-white/85">{db.settings.responseSlaHours} ساعت کاری</span>
                  <span className="mt-0.5 block text-[11px] text-white/35">{bi('برای تیکت‌های فوری، اولویت را «فوری» انتخاب کنید.', 'Set the priority to “urgent” for time-critical issues.')}</span>
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Phone size={14} className="mt-0.5 shrink-0 text-primary" />
                <span className="text-white/55">
                  {bi('ساعات کاری', 'Working hours')}: <span className="font-bold text-white/85">{db.settings.workingHours}</span>
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Phone size={14} className="mt-0.5 shrink-0 text-primary" />
                <span className="text-white/55">
                  {bi('تلفن', 'Phone')}: <span className="display-num font-bold" dir="ltr">{db.settings.phone}</span>
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Mail size={14} className="mt-0.5 shrink-0 text-primary" />
                <span className="text-white/55">
                  {bi('رایانامه', 'Email')}: <span className="font-bold" dir="ltr">{db.settings.email}</span>
                </span>
              </li>
            </ul>
            <div className="divider my-3.5" />
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[12px] font-bold">{bi('کیفیت پاسخ‌ها', 'Answer quality')}</p>
                <p className="mt-0.5 text-[11px] text-white/40">
                  {answeredByStaff.length
                    ? bi(`${formatNumber(answeredByStaff.length, locale)} گفتگو با پاسخ کارشناس`, `${answeredByStaff.length} threads answered by staff`)
                    : bi('پاسخی ثبت نشده است', 'No staff replies yet')}
                </p>
              </div>
              <div className="flex items-center gap-0.5 text-primary">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star key={n} size={14} className={n <= Math.round(avgScore) ? 'fill-current' : 'text-white/15'} />
                ))}
                <span className="display-num ms-1.5 text-[12px] font-bold">{rated.length ? avgScore.toFixed(1) : '—'}</span>
              </div>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="text-[13.5px] font-extrabold">{bi('راهنمای انتخاب دسته', 'Choosing the right category')}</h2>
            <ul className="mt-3 space-y-2 text-[11.5px] leading-6 text-white/50">
              <li><span className="font-bold text-steel">{CATEGORY_FA.technical}</span> — {bi('بار مجاز، فاصلهٔ چیدمان، ارتفاع جک، تطابق قالب', 'load ratings, jack spacing, heights, formwork fit')}</li>
              <li><span className="font-bold text-primary">{CATEGORY_FA.delivery}</span> — {bi('زمان بارگیری، تغییر آدرس، رسید تحویل، بارنامه', 'loading time, address changes, receipts, waybills')}</li>
              <li><span className="font-bold text-warning">{CATEGORY_FA.invoice}</span> — {bi('صدور فاکتور رسمی، مالیات، مرجوعی وجه', 'official invoices, VAT, refunds')}</li>
              <li><span className="font-bold text-steel">{CATEGORY_FA.credit}</span> — {bi('افزایش سقف، سررسید، آزادسازی اعتبار', 'limit increases, expiry, credit release')}</li>
            </ul>
            <Link to="/guides" className="mt-3 inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-primary hover:underline">
              {bi('راهنمای فنی پیش از ثبت تیکت', 'Read the technical guides first')} <ArrowLeft size={12} />
            </Link>
          </Card>

          {me ? (
            <Card className="p-4">
              <p className="text-[11.5px] leading-6 text-white/45">
                {bi('شما به‌عنوان', 'You are filing as')} <span className="font-bold text-white/75">{me.nameFa}</span> {bi('از', 'from')} <span className="font-bold text-white/75">{company.name}</span> {bi('ثبت می‌کنید؛ فقط تیکت‌های همین شرکت نمایش داده می‌شود.', '— only this company’s tickets are listed here.')}
              </p>
            </Card>
          ) : null}
        </div>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        wide
        title={bi('ثبت تیکت جدید', 'Open a new ticket')}
        description={bi('تیکت به تیم مربوطه ارجاع می‌شود و پاسخ در همین گفتگو ثبت می‌گردد.', 'The ticket is routed to the right team and answered in this thread.')}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>{bi('انصراف', 'Cancel')}</Button>
            <Button size="sm" onClick={submit}>{bi('ثبت و ارسال', 'Submit ticket')}</Button>
          </>
        }
      >
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label={bi('موضوع', 'Subject')} className="sm:col-span-2" hint={errors.subject ? undefined : bi('کوتاه و دقیق؛ مثلاً «تغییر زمان بارگیری سفارش MK-042»', 'Short and precise, e.g. “Change loading time for MK-042”')}>
            <Input value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} data-autofocus />
            {errors.subject ? <p className="mt-1 text-[11px] text-danger">{errors.subject}</p> : null}
          </Field>
          <Field label={bi('دسته‌بندی', 'Category')}>
            <Select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as Ticket['category'] })}>
              {(Object.keys(CATEGORY_FA) as Ticket['category'][]).map((c) => (
                <option key={c} value={c}>{fa ? CATEGORY_FA[c] : CATEGORY_EN[c]}</option>
              ))}
            </Select>
          </Field>
          <Field label={bi('اولویت', 'Priority')} hint={bi('«فوری» فقط برای توقف کارگاه', 'Use “urgent” only when the site is stopped')}>
            <Select value={draft.priority} onChange={(e) => setDraft({ ...draft, priority: e.target.value as Ticket['priority'] })}>
              {(Object.keys(PRIORITY_FA) as Ticket['priority'][]).map((p) => (
                <option key={p} value={p}>{PRIORITY_FA[p]}</option>
              ))}
            </Select>
          </Field>
          <Field label={bi('سفارش مرتبط (اختیاری)', 'Linked order (optional)')} className="sm:col-span-2">
            <Select value={draft.orderId} onChange={(e) => setDraft({ ...draft, orderId: e.target.value })}>
              <option value="">{bi('بدون سفارش مرتبط', 'No linked order')}</option>
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.id} — {ORDER_STATUS_LABEL[o.status]} — {formatNumber(o.lines.length, locale)} {bi('قلم', 'lines')}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={bi('شرح مشکل', 'Description')} className="sm:col-span-2">
            <Textarea
              value={draft.body}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
              placeholder={bi('مدل تجهیزات، تعداد، مرحلهٔ اجرا و آنچه مشاهده کرده‌اید را بنویسید.', 'Model, quantity, construction stage and what you observed.')}
            />
            {errors.body ? <p className="mt-1 text-[11px] text-danger">{errors.body}</p> : null}
          </Field>
          <p className="text-[11px] text-white/35 sm:col-span-2">
            {bi('تصاویر کارگاه و شمارهٔ بخش را در پیام بعدی بفرستید؛ فایل پیوست در این نسخهٔ نمایشی پشتیبانی نمی‌شود.', 'Send site photos in a follow-up message — attachments are not part of this demo build.')}
          </p>
        </div>
      </Modal>
    </div>
  );
}
