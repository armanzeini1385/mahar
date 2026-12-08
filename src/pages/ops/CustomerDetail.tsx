/**
 * Ops — customer 360.
 * Everything the account manager sees about one company: orders, RFQs, invoices,
 * the credit ledger, delivery addresses, the buyer team and the audit trail.
 * Company records are read-only here because the store exposes no saveCompany.
 */
import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Link } from '@/components/ops-link';
import { AlertTriangle, Archive, ArrowRight, BadgeCheck, Banknote, Building2, CircleDollarSign, Copy, CreditCard, FileText, FileWarning, Gauge, Info, Link2, Lock, Mail, MapPin, MessageSquare, Printer, ShieldAlert, ShieldCheck, Star, Ticket as TicketIcon, Truck, UserCog, Users, Wallet, X } from 'lucide-react';
import type { CompanyTier, CreditKind, InvoiceStatus, OrderStatus, Rfq, RfqStatus, Ticket, User } from '@/types/mahar';
import { Avatar, Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, ProgressRing, Select, StatCard, Tabs, Textarea } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { can, companyById, currentUser, ordersOfCompany, ROLE_LABEL_FA, rfqsOfCompany, addressesOf, userById } from '@/lib/mahar';
import { ORDER_STATUS_LABEL, RFQ_STATUS_LABEL } from '@/data/mahar/catalog';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';
import { cn, relativeTime } from '@/lib/utils';

type Tone = 'primary' | 'steel' | 'danger' | 'neutral' | 'muted' | 'warning' | 'deep';
const TIER_LABEL_FA: Record<CompanyTier, string> = { strategic: 'استراتژیک', gold: 'طلایی', silver: 'نقره‌ای', bronze: 'برنزی' };
const TIER_TONE: Record<CompanyTier, Tone> = { strategic: 'primary', gold: 'warning', silver: 'steel', bronze: 'muted' };
const ORDER_TONE: Record<OrderStatus, Tone> = { draft: 'muted', pending: 'warning', confirmed: 'steel', picking: 'steel', loading: 'steel', shipped: 'primary', delivered: 'primary', cancelled: 'danger' };
const RFQ_TONE: Record<RfqStatus, Tone> = { new: 'warning', review: 'steel', quoted: 'primary', accepted: 'primary', ordered: 'primary', closed: 'muted', rejected: 'danger' };
const INVOICE_TONE: Record<InvoiceStatus, Tone> = { proforma: 'muted', issued: 'steel', paid: 'primary', overdue: 'danger', cancelled: 'danger' };
const INVOICE_LABEL: Record<InvoiceStatus, { fa: string; en: string }> = {
  proforma: { fa: 'پیش‌فاکتور', en: 'Proforma' },
  issued: { fa: 'صادر شده', en: 'Issued' },
  paid: { fa: 'پرداخت شد', en: 'Paid' },
  overdue: { fa: 'معوق', en: 'Overdue' },
  cancelled: { fa: 'لغو شده', en: 'Cancelled' }
};
const CREDIT_KIND: Record<CreditKind, { fa: string; en: string; sign: 1 | -1 | 0 }> = {
  limit: { fa: 'تعیین سقف', en: 'Ceiling set', sign: 0 },
  adjust: { fa: 'تنظیم سقف', en: 'Ceiling adjust', sign: 1 },
  usage: { fa: 'ثبت مصرف', en: 'Usage', sign: -1 },
  release: { fa: 'آزادسازی', en: 'Release', sign: 1 },
  expiry: { fa: 'انقضا', en: 'Expiry', sign: -1 }
};
const USER_STATUS: Record<User['status'], { fa: string; en: string; tone: Tone }> = {
  active: { fa: 'فعال', en: 'Active', tone: 'primary' },
  invited: { fa: 'دعوت‌شده', en: 'Invited', tone: 'steel' },
  suspended: { fa: 'معلق', en: 'Suspended', tone: 'danger' }
};
const TICKET_STATUS: Record<Ticket['status'], { fa: string; en: string; tone: Tone }> = {
  open: { fa: 'باز', en: 'Open', tone: 'warning' },
  pending: { fa: 'در انتظار مشتری', en: 'Pending', tone: 'steel' },
  answered: { fa: 'پاسخ داده شد', en: 'Answered', tone: 'primary' },
  closed: { fa: 'بسته', en: 'Closed', tone: 'muted' }
};
const TICKET_CAT: Record<Ticket['category'], { fa: string; en: string }> = { technical: { fa: 'فنی', en: 'Technical' }, delivery: { fa: 'ارسال', en: 'Delivery' }, invoice: { fa: 'فاکتور', en: 'Invoice' }, credit: { fa: 'اعتبار', en: 'Credit' }, other: { fa: 'سایر', en: 'Other' } };
const TICKET_PRIORITY: Record<Ticket['priority'], { fa: string; en: string; tone: Tone }> = { low: { fa: 'کم', en: 'Low', tone: 'muted' }, normal: { fa: 'عادی', en: 'Normal', tone: 'steel' }, high: { fa: 'فوری', en: 'High', tone: 'danger' } };
const LIVE_ORDERS: OrderStatus[] = ['pending', 'confirmed', 'picking', 'loading', 'shipped'];
const quoteTotal = (r: Rfq): number => (r.quote?.lines ?? []).reduce((s, l) => s + l.qty * l.unitPrice * (1 - l.discountPct / 100), 0) + (r.quote?.shipping ?? 0);

export default function CustomerDetail() {
  const bi = useBi();
  const locale = useLocale();
  const { id } = useParams<{ id: string }>();
  const db = useMahar();
  const toast = useUi((s) => s.toast);
  const adjustCredit = useMahar((s) => s.adjustCredit);
  const grantCreditApproval = useMahar((s) => s.grantCreditApproval);
  const setUserStatus = useMahar((s) => s.setUserStatus);
  const createTicket = useMahar((s) => s.createTicket);
  const setDefaultAddress = useMahar((s) => s.setDefaultAddress);
  const removeAddress = useMahar((s) => s.removeAddress);

  const me = currentUser(db);
  const role = me?.role;
  const mayView = can(role, 'customer.view');
  const mayEdit = can(role, 'customer.edit');
  const mayCredit = can(role, 'credit.manage');
  const mayTicket = can(role, 'ticket.reply');
  const roleLabel = role ? ROLE_LABEL_FA[role] : bi('نقشی انتخاب نشده', 'no role selected');
  const editReason = bi(`نقش «${roleLabel}» مجوز ویرایش پروندهٔ مشتری را ندارد`, `${roleLabel} may not edit customer files`);
  const creditReason = bi('تنظیم اعتبار فقط برای نقش‌های دارای «مدیریت اعتبار» ممکن است', 'only credit.manage roles can move credit');
  const ticketReason = bi('نقش شما مجوز ثبت تیکت پشتیبانی را ندارد', 'your role may not raise support tickets');

  const [tab, setTab] = useState('orders');
  const [creditForm, setCreditForm] = useState({ kind: 'adjust' as CreditKind, amount: '', note: '' });
  const [grantOpen, setGrantOpen] = useState(false);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [ticketForm, setTicketForm] = useState({ subject: '', category: 'other' as Ticket['category'], priority: 'normal' as Ticket['priority'], body: '' });
  const [ticketError, setTicketError] = useState('');
  const [addressToRemove, setAddressToRemove] = useState<string | null>(null);

  const company = companyById(db, id);
  const cid = company?.id ?? '';
  const today = new Date().toISOString().slice(0, 10);

  const orders = useMemo(() => (cid ? [...ordersOfCompany(db, cid)].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : []), [db, cid]);
  const rfqs = useMemo(() => (cid ? [...rfqsOfCompany(db, cid)].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : []), [db, cid]);
  const invoices = useMemo(() => (cid ? db.invoices.filter((i) => i.companyId === cid).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)) : []), [db.invoices, cid]);
  const ledger = useMemo(() => (cid ? db.creditEntries.filter((e) => e.companyId === cid).sort((a, b) => b.at.localeCompare(a.at)) : []), [db.creditEntries, cid]);
  const addresses = useMemo(() => (cid ? addressesOf(db, cid) : []), [db, cid]);
  const tickets = useMemo(() => (cid ? db.tickets.filter((t) => t.companyId === cid).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) : []), [db.tickets, cid]);
  const team = useMemo(() => (cid ? db.users.filter((u) => u.companyId === cid) : []), [db.users, cid]);
  const audit = useMemo(() => {
    if (!company) return [];
    const owned = new Set<string>([company.id, ...orders.map((o) => o.id), ...rfqs.map((r) => r.id), ...tickets.map((t) => t.id), ...invoices.map((i) => i.id)]);
    return db.auditLogs.filter((l) => owned.has(l.entityId) || l.detail.includes(company.name)).slice(0, 10);
  }, [db.auditLogs, company, orders, rfqs, tickets, invoices]);

  const derived = useMemo(() => {
    const paidOrders = orders.filter((o) => o.status !== 'cancelled');
    const overdueInvoices = invoices.filter((i) => i.status === 'overdue' || (i.status !== 'paid' && i.status !== 'cancelled' && i.dueAt < today));
    return {
      openOrders: orders.filter((o) => LIVE_ORDERS.includes(o.status)).length,
      avgOrder: paidOrders.length ? Math.round(paidOrders.reduce((s, o) => s + o.total, 0) / paidOrders.length) : 0,
      overdueAmount: overdueInvoices.reduce((s, i) => s + i.total, 0),
      overdueCount: overdueInvoices.length,
      wonRfqs: rfqs.filter((r) => r.status === 'accepted' || r.status === 'ordered').length,
      nextDelivery: [...orders].filter((o) => LIVE_ORDERS.includes(o.status)).sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate))[0]?.deliveryDate ?? '',
      volume: paidOrders.reduce((s, o) => s + o.lines.reduce((n, l) => n + l.qty, 0), 0)
    };
  }, [orders, invoices, rfqs, today]);

  if (!mayView) {
    return (
      <div>
        <PageHeader eyebrow={bi('رشد فروش', 'Revenue growth')} title={bi('پروندهٔ مشتری', 'Account')} />
        <EmptyState
          icon={<ShieldAlert size={22} />}
          title={bi('دسترسی به پروندهٔ مشتریان ندارید', 'Customer files are not available to you')}
          description={bi(`نقش «${roleLabel}» مجوز «مشاهدهٔ مشتری» را ندارد.`, 'This role has no customer.view capability.')}
          action={
            <Link to="/ops/customers">
              <Button size="sm">{bi('بازگشت به دفتر مشتریان', 'Back to the book')}</Button>
            </Link>
          }
        />
      </div>
    );
  }

  if (!company) {
    return (
      <div>
        <PageHeader eyebrow={bi('رشد فروش', 'Revenue growth')} title={bi('پرونده یافت نشد', 'Account not found')} />
        <EmptyState
          icon={<Building2 size={22} />}
          title={bi(`هیچ شرکتی با شناسهٔ ${id ?? '—'} ثبت نشده`, `No company with id ${id ?? '—'}`)}
          description={bi('ممکن است آدرس قدیمی باشد یا پرونده به نام دیگری منتقل شده باشد.', 'The link may be stale or the file renamed.')}
          action={
            <Link to="/ops/customers">
              <Button size="sm">{bi('دفتر مشتریان', 'Customer book')}</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const manager = userById(db, company.managerId);
  const creditPct = company.creditLimit > 0 ? Math.round((company.creditUsed / company.creditLimit) * 100) : 0;
  const available = company.creditLimit - company.creditUsed;
  const expired = company.creditExpiresAt < today;
  const creditTone = creditPct >= 90 || expired ? 'rgb(var(--danger))' : creditPct >= 70 ? 'rgb(var(--warning))' : 'rgb(var(--primary))';

  /* ── credit writer ── */
  const creditAmount = Math.round(Number(creditForm.amount.replace(/[^\d.-]/g, '')));
  const creditAmountOk = Number.isFinite(creditAmount);
  const creditPreviewLimit =
    creditForm.kind === 'limit' ? creditAmount : creditForm.kind === 'adjust' ? Math.max(0, company.creditLimit + creditAmount) : company.creditLimit;
  const creditPreviewUsed = creditForm.kind === 'usage' ? company.creditUsed + creditAmount : creditForm.kind === 'release' ? Math.max(0, company.creditUsed - creditAmount) : company.creditUsed;
  const creditError = !creditForm.note.trim()
    ? bi('علت ثبت الزامی است.', 'A reason is required.')
    : !creditAmountOk || creditAmount === 0
      ? bi('مقدار را وارد کنید.', 'Enter an amount.')
      : creditForm.kind === 'limit' && creditAmount <= 0
        ? bi('سقف جدید باید عددی بزرگ‌تر از صفر باشد.', 'The new ceiling must be above zero.')
        : (creditForm.kind === 'usage' || creditForm.kind === 'release') && creditAmount <= 0
          ? bi('برای مصرف یا آزادسازی، مقدار مثبت بنویسید.', 'Use a positive amount for usage or release.')
          : '';

  const applyCredit = () => {
    if (!mayCredit || creditError) {
      if (creditError) toast(creditError, 'error');
      return;
    }
    adjustCredit(company.id, creditForm.kind, creditAmount, creditForm.note.trim());
    toast(bi(`اعتبار ${company.name} به‌روزرسانی شد`, `Credit for ${company.name} updated`), 'success');
    setCreditForm({ kind: creditForm.kind, amount: '', note: '' });
  };

  const submitTicket = () => {
    if (!mayTicket) return;
    if (!ticketForm.subject.trim() || ticketForm.body.trim().length < 5) {
      setTicketError(bi('موضوع و متن تیکت را کامل بنویسید.', 'Fill in a subject and a message.'));
      return;
    }
    const created = createTicket({
      subject: `${company.name} — ${ticketForm.subject.trim()}`,
      category: ticketForm.category,
      priority: ticketForm.priority,
      body: ticketForm.body.trim()
    });
    if (!created) {
      setTicketError(bi('کاربر جاری شناخته نیست؛ تیکت ثبت نشد.', 'No current user — the ticket was not created.'));
      return;
    }
    setTicketOpen(false);
    setTicketError('');
    setTicketForm({ subject: '', category: 'other', priority: 'normal', body: '' });
    toast(bi(`${created.id} در میز پشتیبانی ثبت شد`, `${created.id} raised on the support desk`), 'success');
  };

  const TABS = [
    { key: 'orders', label: bi('سفارش‌ها', 'Orders'), count: orders.length },
    { key: 'rfqs', label: bi('استعلام‌ها', 'RFQs'), count: rfqs.length },
    { key: 'invoices', label: bi('فاکتورها', 'Invoices'), count: invoices.length },
    { key: 'credit', label: bi('اعتبار', 'Credit'), count: ledger.length },
    { key: 'addresses', label: bi('آدرس‌ها', 'Addresses'), count: addresses.length },
    { key: 'tickets', label: bi('تیکت‌ها', 'Tickets'), count: tickets.length }
  ];

  return (
    <div>
      <PageHeader
        eyebrow={
          <span className="inline-flex items-center gap-2">
            {bi('پروندهٔ مشتری', 'Account 360')} <span className="font-mono text-primary/70">{company.taxId}</span>
          </span>
        }
        title={
          <span className="inline-flex flex-wrap items-center gap-2.5">
            {company.name}
            <Badge tone={TIER_TONE[company.tier]}>
              <Star size={11} /> {TIER_LABEL_FA[company.tier]}
            </Badge>
          </span>
        }
        subtitle={bi(
          `${company.city} · از ${formatDate(company.since, locale)} · مدیر حساب: ${manager ? manager.nameFa : bi('بدون مدیر', 'unassigned')} · ${formatNumber(derived.openOrders, locale)} سفارش باز`,
          `${company.city} · since ${formatDate(company.since, locale)} · manager ${manager ? manager.nameFa : 'unassigned'} · ${derived.openOrders} open orders`
        )}
        actions={
          <>
            <Button variant="ghost" size="sm" className="no-print" onClick={() => window.print()}>
              <Printer size={15} /> {bi('چاپ پرونده', 'Print file')}
            </Button>
            <Link to="/catalog">
              <Button variant="ghost" size="sm">
                <Link2 size={15} /> {bi('مشاهده کاتالوگ', 'View catalog')}
              </Button>
            </Link>
            <Button variant="outline" size="sm" className="no-print" onClick={() => setTab('credit')}>
              <CreditCard size={15} /> {bi('مدیریت اعتبار', 'Manage credit')}
            </Button>
            <Button size="sm" className="no-print" disabled={!mayTicket} title={ticketReason} onClick={() => setTicketOpen(true)}>
              <TicketIcon size={15} /> {bi('ثبت تیکت برای مشتری', 'Raise a ticket')}
            </Button>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label={bi('ارزش عمر', 'Lifetime value')} value={formatCurrency(company.lifetimeValue, locale)} hint={bi(`${formatNumber(derived.volume, locale)} واحد خرید کل`, `${derived.volume} units purchased`)} icon={<CircleDollarSign size={17} />} tone="primary" />
        <StatCard label={bi('سفارش‌ها', 'Orders')} value={formatNumber(orders.length, locale)} hint={bi(`${formatNumber(derived.openOrders, locale)} باز`, `${derived.openOrders} still open`)} icon={<Truck size={17} />} tone="steel" />
        <StatCard label={bi('استعلام‌ها', 'RFQs')} value={formatNumber(rfqs.length, locale)} hint={bi(`${formatNumber(derived.wonRfqs, locale)} به سفارش رسید`, `${derived.wonRfqs} converted`)} icon={<FileText size={17} />} tone="deep" />
        <StatCard label={bi('میانگین سفارش', 'Average order')} value={formatCurrency(derived.avgOrder, locale)} hint={derived.nextDelivery ? bi(`تحویل بعدی ${formatDate(derived.nextDelivery, locale)}`, `next delivery ${derived.nextDelivery}`) : bi('تحویل باز نداریم', 'no scheduled delivery')} icon={<Gauge size={17} />} tone="primary" />
        <StatCard
          label={bi('مبلغ معوق', 'Overdue amount')}
          value={formatCurrency(derived.overdueAmount, locale)}
          hint={derived.overdueCount ? bi(`${formatNumber(derived.overdueCount, locale)} فاکتور سررسیدگذشته`, `${derived.overdueCount} past due`) : bi('معوقی ندارد', 'nothing past due')}
          icon={<AlertTriangle size={17} />}
          tone={derived.overdueAmount ? 'danger' : 'warning'}
        />
      </div>

      <div className="mt-3.5 grid gap-3.5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        {/* ── tabs ── */}
        <Card className="p-4 sm:p-5">
          <Tabs className="no-print" tabs={TABS} value={tab} onChange={setTab} />

          {tab === 'orders' ? (
            orders.length ? (
              <div className="mt-3.5 overflow-x-auto">
                <table className="w-full min-w-[720px] text-start text-[12px]">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[10.5px] uppercase tracking-wide text-white/35">
                      {[bi('سفارش', 'Order'), bi('تاریخ', 'Date'), bi('ردیف‌ها', 'Lines'), bi('وضعیت', 'Status'), bi('مبلغ', 'Total'), bi('تحویل', 'Delivery'), ''].map((h) => (
                        <th key={h} className="whitespace-nowrap px-2 py-2 text-start font-semibold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((o) => (
                      <tr key={o.id} className="border-b border-white/[0.05] transition hover:bg-white/[0.03]">
                        <td className="px-2 py-2.5">
                          <Link to={`/ops/orders/${o.id}`} className="font-mono text-[11.5px] font-bold text-primary hover:underline">
                            {o.id}
                          </Link>
                          <p className="text-[10.5px] text-white/35">{o.source === 'rfq' ? bi('از استعلام', 'from RFQ') : o.source === 'sales' ? bi('ثبت فروش', 'sales entry') : bi('سبد خرید', 'cart')}</p>
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5 text-white/55">{formatDate(o.createdAt, locale)}</td>
                        <td className="display-num whitespace-nowrap px-2 py-2.5">{formatNumber(o.lines.length, locale)}</td>
                        <td className="whitespace-nowrap px-2 py-2.5">
                          <Badge tone={ORDER_TONE[o.status]}>{ORDER_STATUS_LABEL[o.status] ?? o.status}</Badge>
                        </td>
                        <td className="display-num whitespace-nowrap px-2 py-2.5 font-bold">{formatCurrency(o.total, locale)}</td>
                        <td className="whitespace-nowrap px-2 py-2.5 text-[11px] text-white/50">{formatDate(o.deliveryDate, locale)}</td>
                        <td className="whitespace-nowrap px-2 py-2.5 text-end">
                          <Link to={`/ops/orders/${o.id}`}>
                            <Button size="sm" variant="outline">
                              {bi('بازبینی', 'Open')} <ArrowRight size={13} />
                            </Button>
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="mt-3.5">
                <EmptyState icon={<Truck size={22} />} title={bi('هنوز سفارشی ثبت نشده', 'No orders yet')} description={bi('اولین سفارش از سبد خرید یا پیش‌فاکتور استعلام ساخته می‌شود.', 'The first order comes from a cart or an accepted quote.')} />
              </div>
            )
          ) : null}

          {tab === 'rfqs' ? (
            rfqs.length ? (
              <ul className="mt-3.5 space-y-2.5">
                {rfqs.map((r) => (
                  <li key={r.id} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link to={`/ops/rfq/${r.id}`} className="block truncate text-[12.5px] font-bold hover:text-primary">
                          {r.projectName}
                        </Link>
                        <p className="mt-0.5 text-[10.5px] text-white/35">
                          <span className="font-mono text-primary/70">{r.id}</span> · {r.city} · {r.projectType} · {formatDate(r.createdAt, locale)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {r.priority === 'urgent' ? (
                          <Badge tone="danger">
                            <AlertTriangle size={11} /> {bi('فوری', 'urgent')}
                          </Badge>
                        ) : null}
                        <Badge tone={RFQ_TONE[r.status]}>{RFQ_STATUS_LABEL[r.status] ?? r.status}</Badge>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-white/45">
                      <span>
                        {bi('متراژ', 'area')} <span className="display-num text-white/75">{formatNumber(r.areaM2, locale)} m²</span>
                      </span>
                      <span>
                        {bi('طبقه', 'floors')} <span className="display-num text-white/75">{formatNumber(r.floors, locale)}</span>
                      </span>
                      <span>
                        {bi('ردیف کالا', 'items')} <span className="display-num text-white/75">{formatNumber(r.items.length, locale)}</span>
                      </span>
                      <span>
                        {r.quote ? (
                          <>
                            {bi('پیش‌فاکتور', 'quote')} <span className="display-num font-bold text-white/80">{formatCurrency(quoteTotal(r), locale)}</span>
                          </>
                        ) : (
                          <span className="text-warning/80">{bi('بدون پیش‌فاکتور', 'no quote')}</span>
                        )}
                      </span>
                      <Link to={`/ops/rfq/${r.id}`} className="ms-auto inline-flex items-center gap-1 text-primary hover:underline">
                        {bi('پروندهٔ استعلام', 'open RFQ')} <ArrowRight size={12} />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-3.5">
                <EmptyState icon={<FileText size={22} />} title={bi('استعلامی ثبت نشده', 'No RFQs on file')} description={bi('این مشتری مستقیم از کاتالوگ خرید کرده است.', 'This account buys straight from the catalog.')} />
              </div>
            )
          ) : null}

          {tab === 'invoices' ? (
            invoices.length ? (
              <div className="mt-3.5 overflow-x-auto">
                <table className="w-full min-w-[700px] text-start text-[12px]">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[10.5px] uppercase tracking-wide text-white/35">
                      {[bi('فاکتور', 'Invoice'), bi('سفارش', 'Order'), bi('صادر', 'Issued'), bi('سررسید', 'Due'), bi('مبلغ', 'Amount'), bi('وضعیت', 'Status')].map((h) => (
                        <th key={h} className="whitespace-nowrap px-2 py-2 text-start font-semibold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((inv) => {
                      const pastDue = inv.status !== 'paid' && inv.status !== 'cancelled' && inv.dueAt < today;
                      return (
                        <tr key={inv.id} className="border-b border-white/[0.05] transition hover:bg-white/[0.03]">
                          <td className="px-2 py-2.5">
                            <span className="font-mono text-[11.5px] font-bold text-white/80">{inv.id}</span>
                            {inv.paymentRef ? <p className="font-mono text-[10px] text-white/30">{inv.paymentRef}</p> : null}
                          </td>
                          <td className="px-2 py-2.5">
                            <Link to={`/ops/orders/${inv.orderId}`} className="font-mono text-[11px] text-primary hover:underline">
                              {inv.orderId}
                            </Link>
                          </td>
                          <td className="whitespace-nowrap px-2 py-2.5 text-white/55">{formatDate(inv.issuedAt, locale)}</td>
                          <td className={cn('whitespace-nowrap px-2 py-2.5', pastDue ? 'font-bold text-danger' : 'text-white/55')}>
                            {formatDate(inv.dueAt, locale)}
                            {pastDue ? <span className="ms-1 text-[10px]">({bi('گذشته', 'past')})</span> : null}
                          </td>
                          <td className="display-num whitespace-nowrap px-2 py-2.5 font-bold">{formatCurrency(inv.total, locale)}</td>
                          <td className="whitespace-nowrap px-2 py-2.5">
                            <Badge tone={INVOICE_TONE[inv.status]}>{INVOICE_LABEL[inv.status] ? bi(INVOICE_LABEL[inv.status].fa, INVOICE_LABEL[inv.status].en) : inv.status}</Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="mt-2.5 text-[10.5px] text-white/35">
                  {bi('صدور و تهاتر فاکتور در میز مالی انجام می‌شود؛ ', 'Issuing and clearing happens on the finance desk. ')}
                  <Link to="/ops/finance" className="text-primary hover:underline">
                    {bi('رفتن به مالی', 'Open finance')}
                  </Link>
                </p>
              </div>
            ) : (
              <div className="mt-3.5">
                <EmptyState icon={<FileWarning size={22} />} title={bi('فاکتوری صادر نشده', 'No invoices issued')} description={bi('با تأیید سفارش، فاکتور به نام همین شرکت صادر می‌شود.', 'Invoices are issued against confirmed orders.')} />
              </div>
            )
          ) : null}

          {tab === 'credit' ? (
            <div className="mt-3.5 space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-[auto_minmax(0,1fr)]">
                <div className="surface-soft flex flex-col items-center justify-center gap-1 p-4">
                  <ProgressRing value={Math.min(100, creditPct)} size={94} stroke={9} tone={creditTone}>
                    <span className="display-num text-[15px] font-extrabold">{formatNumber(creditPct, locale)}٪</span>
                  </ProgressRing>
                  <p className="mt-1 text-[10.5px] text-white/40">{bi('مصرف از سقف', 'used of ceiling')}</p>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11.5px] sm:grid-cols-3">
                  {[
                    { k: bi('سقف اعتبار', 'Ceiling'), v: formatCurrency(company.creditLimit, locale), c: '' },
                    { k: bi('درگیر', 'Used'), v: formatCurrency(company.creditUsed, locale), c: creditPct >= 90 ? 'text-danger' : '' },
                    { k: bi('آزاد', 'Available'), v: formatCurrency(available, locale), c: available <= 0 ? 'text-danger' : 'text-success' },
                    { k: bi('مهلت پرداخت', 'Payment terms'), v: `${formatNumber(company.paymentTermsDays, locale)} ${bi('روز', 'days')}`, c: '' },
                    { k: bi('انقضای اعتبار', 'Expires'), v: formatDate(company.creditExpiresAt, locale), c: expired ? 'text-danger' : '' },
                    { k: bi('وضعیت', 'State'), v: expired ? bi('منقضی', 'expired') : creditPct >= 90 ? bi('در آستانهٔ سقف', 'at ceiling') : bi('جاری', 'current'), c: expired || creditPct >= 90 ? 'text-warning' : 'text-success' }
                  ].map((cell) => (
                    <div key={cell.k} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2.5">
                      <p className="text-white/40">{cell.k}</p>
                      <p className={cn('display-num mt-0.5 font-bold', cell.c)}>{cell.v}</p>
                    </div>
                  ))}
                </div>
              </div>

              {expired ? (
                <p className="flex items-start gap-2 rounded-2xl border border-danger/25 bg-danger/[0.06] p-3 text-[11.5px] leading-6 text-danger">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                  {bi('اعتبار این شرکت از تاریخ سررسید گذشته است؛ تا تمدید، خرید اعتباری در سبد خرید قفل می‌شود.', 'This credit line is past its expiry date, so credit checkout stays blocked until it is renewed.')}
                </p>
              ) : null}

              {/* ledger */}
              <div>
                <h3 className="text-[13.5px] font-extrabold">{bi('دفتر اعتبار', 'Credit ledger')}</h3>
                {ledger.length ? (
                  <div className="mt-2 overflow-x-auto">
                    <table className="w-full min-w-[640px] text-start text-[12px]">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-[10.5px] uppercase tracking-wide text-white/35">
                          {[bi('تاریخ', 'Date'), bi('نوع', 'Type'), bi('مقدار', 'Amount'), bi('مانده پس از', 'Balance after'), bi('ثبت‌کننده', 'Actor'), bi('علت', 'Reason')].map((h) => (
                            <th key={h} className="whitespace-nowrap px-2 py-2 text-start font-semibold">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {ledger.map((e) => {
                          const actor = userById(db, e.actorId);
                          const meta = CREDIT_KIND[e.kind];
                          const shown = e.kind === 'limit' ? e.amount : e.amount * (meta?.sign ?? 1);
                          return (
                            <tr key={e.id} className="border-b border-white/[0.05]">
                              <td className="whitespace-nowrap px-2 py-2.5 text-white/55">{formatDate(e.at, locale)}</td>
                              <td className="whitespace-nowrap px-2 py-2.5">
                                <Badge tone={e.kind === 'usage' ? 'warning' : e.kind === 'release' ? 'primary' : e.kind === 'expiry' ? 'danger' : 'steel'}>
                                  {meta ? bi(meta.fa, meta.en) : e.kind}
                                </Badge>
                              </td>
                              <td className={cn('display-num whitespace-nowrap px-2 py-2.5 font-bold', shown < 0 ? 'text-danger' : shown > 0 ? 'text-success' : 'text-white/70')}>
                                {e.kind === 'limit' ? formatCurrency(e.amount, locale) : `${shown > 0 ? '+' : '−'}${formatCurrency(Math.abs(shown), locale)}`}
                              </td>
                              <td className="display-num whitespace-nowrap px-2 py-2.5 text-white/65">{formatCurrency(e.balanceAfter, locale)}</td>
                              <td className="whitespace-nowrap px-2 py-2.5 text-[11px] text-white/45">{actor ? actor.nameFa : bi('سامانه', 'system')}</td>
                              <td className="px-2 py-2.5 text-[11.5px] text-white/55">{e.note}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <EmptyState icon={<Wallet size={22} />} title={bi('حرکت اعتباری ثبت نشده', 'No credit movement')} description={bi('با اولین مصرف یا آزادسازی، دفتر پر می‌شود.', 'The ledger fills with the first usage or release.')} />
                )}
              </div>

              {/* writer */}
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <h3 className="text-[13.5px] font-extrabold">{bi('تنظیم اعتبار', 'Write credit')}</h3>
                  <Button size="sm" variant="outline" disabled={!mayCredit} title={creditReason} onClick={() => setGrantOpen(true)}>
                    <BadgeCheck size={14} /> {bi('اعطای سقف پس از بررسی', 'Grant after review')}
                  </Button>
                </div>
                {!mayCredit ? (
                  <p className="mt-2 flex items-start gap-2 text-[11.5px] leading-6 text-white/45">
                    <ShieldAlert size={13} className="mt-0.5 shrink-0 text-steel" /> {creditReason}
                  </p>
                ) : null}
                <div className="mt-2.5 grid gap-3 sm:grid-cols-3">
                  <Field label={bi('نوع حرکت', 'Movement')}>
                    <Select value={creditForm.kind} disabled={!mayCredit} onChange={(e) => setCreditForm((f) => ({ ...f, kind: e.target.value as CreditKind }))}>
                      {(Object.keys(CREDIT_KIND) as CreditKind[]).map((k) => (
                        <option key={k} value={k}>
                          {bi(CREDIT_KIND[k].fa, CREDIT_KIND[k].en)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={bi(creditForm.kind === 'limit' ? 'سقف جدید (ریال)' : 'مقدار (ریال)', creditForm.kind === 'limit' ? 'New ceiling (IRR)' : 'Amount (IRR)')}>
                    <Input dir="ltr" inputMode="numeric" disabled={!mayCredit} value={creditForm.amount} onChange={(e) => setCreditForm((f) => ({ ...f, amount: e.target.value }))} placeholder="0" className="display-num" />
                  </Field>
                  <Field label={bi('علت', 'Reason')}>
                    <Input disabled={!mayCredit} value={creditForm.note} onChange={(e) => setCreditForm((f) => ({ ...f, note: e.target.value }))} placeholder={bi('مثلاً چک پاس‌شده شماره ۱۲۳', 'e.g. cleared cheque no. 123')} />
                  </Field>
                </div>
                <p className="mt-2 text-[11px] leading-5 text-white/40">
                  {creditForm.kind === 'limit'
                    ? bi('«تعیین سقف» مقدار نهایی را می‌نویسد، نه اختلاف را. «تنظیم سقف» مقدار را جمع یا کم می‌کند.', '"Ceiling set" writes the final value, not a delta. "Ceiling adjust" adds or subtracts.')
                    : creditForm.kind === 'usage'
                      ? bi('«ثبت مصرف» از دسترس خارج می‌کند و مانده را پایین می‌آورد.', '"Usage" consumes the available balance.')
                      : creditForm.kind === 'release'
                        ? bi('«آزادسازی» مبلغ را به دسترس برمی‌گرداند و از صفر کمتر نمی‌رود.', '"Release" returns the amount and never goes below zero.')
                        : bi('«انقضا» در دفتر ثبت می‌شود؛ تاریخ سررسید اعتبار از این فرم تغییر نمی‌کند.', '"Expiry" is logged in the ledger; the expiry date itself is not edited from here.')}
                </p>
                {creditError ? (
                  <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-danger">
                    <AlertTriangle size={13} /> {creditError}
                  </p>
                ) : (
                  <p className="mt-2 text-[11.5px] text-white/45">
                    {bi('پیش‌نمایش: ', 'Preview: ')}
                    <span className="display-num text-white/75">{formatCurrency(creditPreviewLimit, locale)}</span> {bi('سقف،', 'ceiling,')}{' '}
                    <span className="display-num text-white/75">{formatCurrency(creditPreviewUsed, locale)}</span> {bi('درگیر،', 'used,')}{' '}
                    <span className={cn('display-num', creditPreviewLimit - creditPreviewUsed < 0 ? 'text-danger' : 'text-success')}>{formatCurrency(creditPreviewLimit - creditPreviewUsed, locale)}</span> {bi('آزاد', 'available')}
                  </p>
                )}
                <Button size="sm" className="mt-2.5" disabled={!mayCredit || Boolean(creditError)} title={creditError || creditReason} onClick={applyCredit}>
                  <Banknote size={14} /> {bi('ثبت در دفتر اعتبار', 'Write to the ledger')}
                </Button>
                <p className="mt-2 text-[10.5px] leading-5 text-white/30">
                  {bi('هر حرکت در دفتر اعتبار با نام ثبت‌کننده و ماندهٔ پس از آن نوشته می‌شود؛ «اعطای سقف» ۱٬۰۰۰٬۰۰۰٬۰۰۰ ریال به سقف اضافه می‌کند و برای خریدار اعلان می‌فرستد.', 'Every movement writes the actor and the resulting balance. "Grant after review" adds 1,000,000,000 IRR to the ceiling and notifies the buyer.')}
                </p>
              </div>
            </div>
          ) : null}

          {tab === 'addresses' ? (
            addresses.length ? (
              <ul className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
                {addresses.map((a) => (
                  <li key={a.id} className={cn('rounded-2xl border p-3.5', a.isDefault ? 'border-primary/35 bg-primary/[0.05]' : 'border-white/[0.07] bg-white/[0.02]')}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 text-[12.5px] font-bold">
                          <MapPin size={13} className="text-primary" /> {a.label}
                        </p>
                        <p className="mt-1 text-[11.5px] leading-6 text-white/50">{a.street}</p>
                        <p className="text-[11px] text-white/40">{a.city}</p>
                      </div>
                      {a.isDefault ? (
                        <Badge tone="primary">
                          <Star size={11} /> {bi('پیش‌فرض', 'default')}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-2 text-[11px] text-white/50">
                      {a.receiver} · <span dir="ltr" className="font-mono text-[10.5px] text-white/40">{a.receiverPhone}</span>
                    </p>
                    {a.postalCode ? (
                      <p className="mt-0.5 text-[10.5px] text-white/35">
                        {bi('کد پستی', 'postal')} <span dir="ltr" className="font-mono">{a.postalCode}</span>
                      </p>
                    ) : null}
                    {a.notes ? <p className="ms-2 mt-1.5 border-s border-white/10 ps-2 text-[11px] leading-5 text-white/40">{a.notes}</p> : null}
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!mayEdit || a.isDefault}
                        title={a.isDefault ? bi('همین آدرس پیش‌فرض است', 'already the default') : editReason}
                        onClick={() => {
                          setDefaultAddress(a.id);
                          toast(bi(`${a.label} پیش‌فرض شد`, `${a.label} is now default`), 'success');
                        }}
                      >
                        <Star size={13} /> {bi('پیش‌فرض', 'Make default')}
                      </Button>
                      <Button size="sm" variant="ghost" disabled={!mayEdit} title={editReason} onClick={() => setAddressToRemove(a.id)}>
                        <Archive size={13} /> {bi('حذف', 'Remove')}
                      </Button>
                    </div>
                  </li>
                ))}
                <li className="rounded-2xl border border-dashed border-white/12 p-3.5 text-[11.5px] leading-6 text-white/40">
                  {bi('آدرس جدید از پنل خریدار یا در جریان تسویه ساخته می‌شود؛ در این پنل فقط پیش‌فرض و حذف مدیریت می‌شود تا نشانی ساختگی وارد پرونده نشود.', 'New addresses come from the buyer panel or checkout. This desk only manages the default and removal so no invented address enters the file.')}
                </li>
              </ul>
            ) : (
              <div className="mt-3.5">
                <EmptyState icon={<MapPin size={22} />} title={bi('نشانی ثبت‌شده‌ای نداریم', 'No address on file')} description={bi('خریدار باید پیش از تسویه، محل تحویل کارگاه را اضافه کند.', 'The buyer must add a site address before checkout.')} />
              </div>
            )
          ) : null}

          {tab === 'tickets' ? (
            <div className="mt-3.5 space-y-2.5">
              {tickets.length ? (
                tickets.map((t) => {
                  const last = t.messages[t.messages.length - 1];
                  const owner = userById(db, t.ownerId);
                  return (
                    <div key={t.id} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-[12.5px] font-bold">{t.subject}</p>
                          <p className="mt-0.5 text-[10.5px] text-white/35">
                            <span className="font-mono text-primary/70">{t.id}</span> · {bi(TICKET_CAT[t.category].fa, TICKET_CAT[t.category].en)} · {owner ? owner.nameFa : bi('بدون ثبت‌کننده', 'unowned')} · {formatDate(t.createdAt, locale)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Badge tone={TICKET_PRIORITY[t.priority].tone}>{bi(TICKET_PRIORITY[t.priority].fa, TICKET_PRIORITY[t.priority].en)}</Badge>
                          <Badge tone={TICKET_STATUS[t.status].tone}>{bi(TICKET_STATUS[t.status].fa, TICKET_STATUS[t.status].en)}</Badge>
                        </div>
                      </div>
                      {last ? <p className="mt-2 line-clamp-2 text-[11.5px] leading-6 text-white/50">{last.body}</p> : null}
                      <div className="mt-2 flex items-center justify-between gap-2 text-[10.5px] text-white/35">
                        <span>
                          {formatNumber(t.messages.length, locale)} {bi('پیام', 'messages')} · {relativeTime(t.updatedAt, locale)}
                        </span>
                        {/* /ops/support/:id is not a registered route, so the desk list is the safe target */}
                        <Link to="/ops/support" className="inline-flex items-center gap-1 text-primary hover:underline">
                          <MessageSquare size={12} /> {bi('میز پشتیبانی', 'support desk')}
                        </Link>
                      </div>
                    </div>
                  );
                })
              ) : (
                <EmptyState
                  icon={<TicketIcon size={22} />}
                  title={bi('تیکتی از این شرکت ثبت نشده', 'No tickets from this account')}
                  description={bi('اگر مشکل فنی یا ارسال مطرح است، همین‌جا تیکت ثبت کنید تا در میز پشتیبانی دیده شود.', 'Raise one here and it lands on the support desk.')}
                  action={
                    <Button size="sm" disabled={!mayTicket} title={ticketReason} onClick={() => setTicketOpen(true)}>
                      {bi('ثبت تیکت', 'Raise a ticket')}
                    </Button>
                  }
                />
              )}
            </div>
          ) : null}
        </Card>

        {/* ── rail ── */}
        <div className="space-y-3.5">
          <Card className="p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
              <Building2 size={16} className="text-primary" /> {bi('سربرگ حساب', 'Account header')}
            </h2>
            <dl className="mt-2.5 space-y-2 text-[11.5px]">
              {[
                { k: bi('شناسهٔ مالیاتی', 'Tax ID'), v: <span dir="ltr" className="font-mono">{company.taxId}</span> },
                { k: bi('شهر', 'City'), v: company.city },
                { k: bi('در فهرست از', 'Customer since'), v: formatDate(company.since, locale) },
                { k: bi('مخاطب اصلی', 'Primary contact'), v: `${company.contactName} — ${company.contactRole}` },
                { k: bi('تلفن', 'Phone'), v: <span dir="ltr" className="font-mono">{company.phone}</span> },
                { k: bi('رایانامه', 'Email'), v: <span dir="ltr" className="font-mono">{company.email}</span> },
                { k: bi('مدیر حساب', 'Account manager'), v: manager ? `${manager.nameFa} · ${ROLE_LABEL_FA[manager.role]}` : bi('تخصیص نیافته', 'unassigned') }
              ].map((row) => (
                <div key={row.k} className="flex items-start justify-between gap-3">
                  <dt className="shrink-0 text-white/40">{row.k}</dt>
                  <dd className="min-w-0 text-end font-semibold text-white/80">{row.v}</dd>
                </div>
              ))}
            </dl>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
                <Users size={16} className="text-steel" /> {bi('کاربران حساب', 'Account users')}
              </h2>
              <Badge tone="muted">{formatNumber(team.length, locale)}</Badge>
            </div>
            {team.length ? (
              <ul className="mt-3 space-y-2.5">
                {team.map((u) => {
                  const isMe = u.id === me?.id;
                  return (
                    <li key={u.id} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                      <div className="flex items-start gap-2.5">
                        <Avatar name={u.nameFa} size={34} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[12.5px] font-bold">
                            {u.nameFa}
                            {isMe ? <span className="ms-1.5 text-[10px] font-normal text-primary">{bi('شما', 'you')}</span> : null}
                          </p>
                          <p className="truncate text-[10.5px] text-white/40">
                            {u.titleFa} · {ROLE_LABEL_FA[u.role]}
                          </p>
                          <p className="mt-0.5 text-[10.5px] text-white/30">
                            {bi('آخرین حضور', 'last seen')} {relativeTime(u.lastActiveAt, locale)} · {bi('وضعیت', 'status')} {bi(USER_STATUS[u.status].fa, USER_STATUS[u.status].en)}
                          </p>
                        </div>
                        <Badge tone={USER_STATUS[u.status].tone}>{bi(USER_STATUS[u.status].fa, USER_STATUS[u.status].en)}</Badge>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {(['active', 'invited', 'suspended'] as User['status'][]).map((s) => (
                          <button
                            key={s}
                            disabled={!mayEdit || u.status === s}
                            onClick={() => {
                              setUserStatus(u.id, s);
                              toast(bi(`${u.nameFa} → ${bi(USER_STATUS[s].fa, USER_STATUS[s].en)}`, `${u.nameFa} → ${USER_STATUS[s].en}`), s === 'suspended' ? 'error' : 'success');
                            }}
                            title={!mayEdit ? editReason : u.status === s ? bi('همین وضعیت فعال است', 'already in this state') : undefined}
                            className={cn('chip shrink-0 transition', u.status === s ? 'border-primary/45 bg-primary/12 text-primary' : 'hover:text-white', !mayEdit && 'cursor-not-allowed opacity-55')}
                          >
                            <UserCog size={11} /> {bi(USER_STATUS[s].fa, USER_STATUS[s].en)}
                          </button>
                        ))}
                        <a href={`mailto:${u.email}`} className="chip shrink-0 text-primary hover:text-white" dir="ltr">
                          <Mail size={11} /> {u.email}
                        </a>
                      </div>
                      {isMe && u.status !== 'suspended' ? (
                        <p className="mt-2 flex items-start gap-1.5 text-[10.5px] leading-5 text-warning/85">
                          <Info size={12} className="mt-0.5 shrink-0" />
                          {bi('تعلیق این حساب، حساب جاری شما را هم از پنل خارج می‌کند (کاربر جاری در store پاک می‌شود).', 'Suspending this account also logs you out — the store clears currentUserId.')}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-3 text-[11.5px] text-white/35">{bi('هیچ کاربری به این شرکت وصل نیست؛ از میز تیم دعوت بفرستید.', 'No user is tied to this company. Invite one from the team desk.')}</p>
            )}
            <Link to="/ops/team">
              <Button size="sm" variant="outline" className="mt-2.5 w-full" disabled={!mayEdit} title={editReason}>
                <Users size={14} /> {bi('میز تیم و کاربران', 'Team & users')}
              </Button>
            </Link>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-extrabold">{bi('یادداشت حساب', 'Account notes')}</h2>
              <Badge tone="muted">
                <Lock size={11} /> {bi('فقط-خواندنی', 'read-only')}
              </Badge>
            </div>
            <Textarea value={company.notes} readOnly rows={5} placeholder={bi('یادداشتی برای این حساب ثبت نشده است.', 'no notes recorded for this account')} className="mt-2.5 cursor-default text-[11.5px] leading-6" />
            <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-5 text-white/40">
              <Info size={12} className="mt-0.5 shrink-0 text-steel" />
              {bi('MaharStore فراخوانی نوشتن روی Company.notes ندارد (هیچ saveCompany‌ای وجود ندارد)، بنابراین یادداشت در همین پرونده قفل است. برای ثبت نکتهٔ تازه، سرنخ در میز CRM یا تیکت داخلی بسازید؛ هر دو واقعاً ذخیره می‌شوند.', 'MaharStore has no company-notes write path (no saveCompany), so this field stays locked. Record new observations as a CRM lead or an internal ticket — both are actually persisted.')}
            </p>
            <Button
              size="sm"
              variant="ghost"
              className="mt-2"
              disabled={!company.notes}
              onClick={() => {
                try {
                  navigator.clipboard?.writeText(company.notes);
                  toast(bi('یادداشت کپی شد', 'Notes copied'), 'success');
                } catch {
                  toast(bi('مرورگر اجازهٔ کپی نداد', 'the browser blocked the copy'), 'error');
                }
              }}
            >
              <Copy size={13} /> {bi('کپی یادداشت', 'Copy notes')}
            </Button>
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('گزارش تغییرات این حساب', 'Audit trail')}</h2>
            <p className="mt-1 text-[11.5px] text-white/40">{bi('سفارش‌ها، استعلام‌ها، تیکت‌ها و یادداشت‌های شرکتی.', 'Order, RFQ, ticket and company-level entries.')}</p>
            {audit.length ? (
              <ul className="mt-3 space-y-2.5">
                {audit.map((l) => {
                  const actor = userById(db, l.actorId);
                  return (
                    <li key={l.id} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10.5px] text-primary/70">{l.entityId}</span>
                        <span className="text-[10.5px] text-white/30">{relativeTime(l.at, locale)}</span>
                      </div>
                      <p className="mt-1 text-[11.5px] text-white/70">{l.detail}</p>
                      <p className="mt-0.5 text-[10.5px] text-white/35">
                        {l.action} · {actor ? `${actor.nameFa} (${ROLE_LABEL_FA[actor.role]})` : bi('سامانه', 'system')}
                      </p>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState icon={<ShieldCheck size={22} />} title={bi('ردی برای این حساب نیست', 'No trail for this account')} description={bi('با اولین تغییر وضعیت سفارش یا استعلام، اینجا پر می‌شود.', 'The first order or RFQ change writes a row.')} />
            )}
            <Link to="/ops/audit">
              <Button size="sm" variant="outline" className="mt-2.5 w-full">
                <ShieldCheck size={14} /> {bi('گزارش کامل تغییرات', 'Full audit log')}
              </Button>
            </Link>
          </Card>
        </div>
      </div>

      {/* ── grant credit confirm ── */}
      <Modal
        open={grantOpen}
        onClose={() => setGrantOpen(false)}
        title={bi('اعطای سقف اعتبار', 'Grant more credit')}
        description={bi('پس از بررسی مالی، سقف این شرکت افزایش می‌یابد.', 'Raises the approved ceiling after a finance review.')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setGrantOpen(false)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Button
              disabled={!mayCredit}
              title={creditReason}
              onClick={() => {
                grantCreditApproval(company.id);
                setGrantOpen(false);
                toast(bi(`سقف ${company.name} افزایش یافت و برای خریدار اعلان رفت`, 'Ceiling raised; buyer notified'), 'success');
              }}
            >
              <BadgeCheck size={14} /> {bi('اعطا کن', 'Grant it')}
            </Button>
          </>
        }
      >
        <ul className="space-y-2 text-[11.5px] leading-6 text-white/55">
          <li className="flex items-start gap-2">
            <Wallet size={13} className="mt-0.5 shrink-0 text-steel" />
            {bi('سقف از', 'Ceiling goes from')} <span className="display-num text-white/80">{formatCurrency(company.creditLimit, locale)}</span> {bi('به', 'to')}{' '}
            <span className="display-num font-bold text-success">{formatCurrency(company.creditLimit + 1_000_000_000, locale)}</span>.
          </li>
          <li className="flex items-start gap-2">
            <MessageSquare size={13} className="mt-0.5 shrink-0 text-steel" />
            {bi('یک ردیف «تعیین سقف» در دفتر اعتبار ثبت و برای خریدار اعلان «سقف شما افزایش یافت» فرستاده می‌شود.', 'Writes a ceiling row in the ledger and sends the buyer a credit notification.')}
          </li>
          <li className="flex items-start gap-2">
            <X size={13} className="mt-0.5 shrink-0 text-danger" />
            {bi('این فراخوانی تاریخ انقضا را تمدید نمی‌کند؛ اگر اعتبار منقضی شده، مبلغ را با «تنظیم سقف» و علت تمدید ثبت کنید و تاریخ را در پنل مالی پیگیری کنید.', 'It does not renew the expiry date; log a dated reason and follow up on the finance desk if the line is expired.')}
          </li>
        </ul>
      </Modal>

      {/* ── raise ticket ── */}
      <Modal
        open={ticketOpen}
        onClose={() => setTicketOpen(false)}
        title={bi('ثبت تیکت برای این مشتری', 'Raise a ticket for this account')}
        description={bi('تیکت در میز پشتیبانی باز می‌شود و برای تیم اعلان می‌رود.', 'Opens on the support desk and notifies the team.')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setTicketOpen(false)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Button disabled={!mayTicket} title={ticketReason} onClick={submitTicket}>
              <TicketIcon size={14} /> {bi('ثبت تیکت', 'Create ticket')}
            </Button>
          </>
        }
      >
        <div className="space-y-3.5">
          <p className="flex items-start gap-2 rounded-2xl border border-warning/25 bg-warning/[0.06] p-3 text-[11.5px] leading-6 text-warning/90">
            <Info size={14} className="mt-0.5 shrink-0" />
            {bi('createTicket مشتری را از کاربر جاری می‌گیرد، نه از این پرونده؛ حساب کارکنان رکورد شرکتی ندارد، پس تیکت بدون اتصال به شرکت ثبت می‌شود. نام شرکت در موضوع نوشته می‌شود تا میز پشتیبانی بتواند وصل کند.', 'createTicket derives the account from the current user, not from this file — staff accounts carry no Company record, so the ticket is created without a company link. The company name goes into the subject so the desk can attach it.')}
          </p>
          <Field label={bi('موضوع', 'Subject')}>
            <Input value={ticketForm.subject} onChange={(e) => setTicketForm((f) => ({ ...f, subject: e.target.value }))} placeholder={bi(`${company.name}: تأخیر در بار سفارش ۱۴۰۴/۸۸`, `${company.name}: late delivery on order 1404/88`)} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={bi('دسته', 'Category')}>
              <Select value={ticketForm.category} onChange={(e) => setTicketForm((f) => ({ ...f, category: e.target.value as Ticket['category'] }))}>
                {(Object.keys(TICKET_CAT) as Ticket['category'][]).map((k) => (
                  <option key={k} value={k}>
                    {bi(TICKET_CAT[k].fa, TICKET_CAT[k].en)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={bi('اولویت', 'Priority')}>
              <Select value={ticketForm.priority} onChange={(e) => setTicketForm((f) => ({ ...f, priority: e.target.value as Ticket['priority'] }))}>
                {(Object.keys(TICKET_PRIORITY) as Ticket['priority'][]).map((k) => (
                  <option key={k} value={k}>
                    {bi(TICKET_PRIORITY[k].fa, TICKET_PRIORITY[k].en)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label={bi('متن', 'Message')} hint={bi('به‌زبان مشتری و کوتاه بنویسید', 'short and written for the customer')}>
            <Textarea value={ticketForm.body} onChange={(e) => setTicketForm((f) => ({ ...f, body: e.target.value }))} className="min-h-24" placeholder={bi('جزئیات، شمارهٔ سفارش و آنچه مشتری انتظار دارد.', 'Details, order number and the expected action.')} />
          </Field>
          {ticketError ? (
            <p className="flex items-center gap-1.5 text-[11.5px] text-danger">
              <AlertTriangle size={13} /> {ticketError}
            </p>
          ) : null}
        </div>
      </Modal>

      {/* ── remove address ── */}
      <Modal
        open={Boolean(addressToRemove)}
        onClose={() => setAddressToRemove(null)}
        title={bi('حذف نشانی', 'Remove this address')}
        description={bi('نشانی از پرونده برداشته می‌شود؛ سفارش‌های قبلی آدرس خود را نگه می‌دارند.', 'The address leaves the file; past orders keep their own snapshot.')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddressToRemove(null)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (addressToRemove) removeAddress(addressToRemove);
                setAddressToRemove(null);
                toast(bi('نشانی حذف شد', 'Address removed'), 'info');
              }}
            >
              <Archive size={14} /> {bi('حذف کن', 'Remove it')}
            </Button>
          </>
        }
      >
        {(() => {
          const a = addresses.find((x) => x.id === addressToRemove);
          return a ? (
            <div className="surface-soft p-3 text-[11.5px] leading-6 text-white/55">
              <p className="font-bold text-white/80">{a.label}</p>
              <p>{a.street}، {a.city}</p>
              <p>
                {a.receiver} · <span dir="ltr" className="font-mono text-[10.5px]">{a.receiverPhone}</span>
              </p>
              {a.isDefault ? <p className="mt-1 text-warning">{bi('این نشانی پیش‌فرض است؛ پس از حذف، خریدار باید پیش‌فرض دیگری انتخاب کند.', 'This is the default address — the buyer must pick another one.')}</p> : null}
            </div>
          ) : null;
        })()}
      </Modal>
    </div>
  );
}
