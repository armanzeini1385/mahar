/**
 * Buyer panel — invoice desk (route /app/invoices).
 * Shows only the current buyer company's invoices; payment references go through payInvoice().
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Banknote,
  CalendarClock,
  CircleDollarSign,
  CreditCard,
  Download,
  FileText,
  Headset,
  Lock,
  Printer,
  Search,
  Wallet
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, StatCard, Tabs } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import {
  can,
  companyOfUser,
  currentUser,
  INVOICE_STATUS_LABEL,
  invoiceTone,
  isOpenInvoice,
  isLateInvoice,
  lineTotal,
  ordersOfCompany
} from '@/lib/mahar';
import type { Invoice, InvoiceStatus, OrderStatus } from '@/types/mahar';
import { formatCurrency, formatDate, formatMonthLabel, formatNumber } from '@/lib/format';
import { cn, downloadFile, toCsv } from '@/lib/utils';
import { useBi, useLocale } from '@/lib/bi';

const norm = (s: string) => s.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ').trim().toLowerCase();

const isLate = isLateInvoice;

/** Unsettled but still inside the payment window. */
const isOpen = isOpenInvoice;

const toneOf = invoiceTone;

const ORDER_HINT: Record<OrderStatus, [string, string]> = {
  draft: ['پیش‌نویس', 'draft'],
  pending: ['در انتظار تأیید', 'awaiting confirmation'],
  confirmed: ['تأیید فنی شد', 'technically confirmed'],
  picking: ['در حال چینش', 'being picked'],
  loading: ['بارگیری', 'loading'],
  shipped: ['در مسیر ارسال', 'in transit'],
  delivered: ['تحویل شد', 'delivered'],
  cancelled: ['لغو شد', 'cancelled']
};

const daysUntil = (iso: string): number => Math.ceil((new Date(iso).getTime() - Date.now()) / 864e5);

export default function BuyerInvoices() {
  const bi = useBi();
  const locale = useLocale();
  const [params] = useSearchParams();
  const db = useMahar();
  const payInvoice = useMahar((s) => s.payInvoice);
  const toast = useUi((s) => s.toast);

  const [tab, setTab] = useState(() => (params.get('tab') === 'overdue' ? 'overdue' : 'all'));
  const [q, setQ] = useState(params.get('q') ?? '');
  const [sort, setSort] = useState('due');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [payId, setPayId] = useState<string | null>(null);
  const [ref, setRef] = useState('');
  const [printFor, setPrintFor] = useState<Invoice | null>(null);
  const [printTick, setPrintTick] = useState(0);

  const companyId = companyOfUser(db, db.currentUserId)?.id;
  const company = companyOfUser(db, db.currentUserId);
  const role = currentUser(db)?.role ?? 'buyer';
  const mayViewLedger = can(role, 'invoice.view');
  const mayIssue = can(role, 'invoice.issue');
  const maySettle = can(role, 'credit.manage');

  const invoices = useMemo(() => (companyId ? db.invoices.filter((i) => i.companyId === companyId) : []), [db, companyId]);
  const orders = useMemo(() => (companyId ? ordersOfCompany(db, companyId) : []), [db, companyId]);

  const labelOf = (i: Invoice): string => {
    const pair = isLate(i) ? INVOICE_STATUS_LABEL.overdue : INVOICE_STATUS_LABEL[i.status];
    return bi(pair[0], pair[1]);
  };

  const issuedCount = invoices.filter((i) => i.status !== 'proforma' && i.status !== 'cancelled').length;
  const proformaCount = invoices.filter((i) => i.status === 'proforma').length;
  const openItems = invoices.filter((i) => isOpen(i) && !isLate(i));
  const late = invoices.filter((i) => isLate(i));
  const payable = invoices.filter((i) => isOpen(i) || isLate(i)).reduce((s, i) => s + i.total, 0);
  const paidSum = invoices.filter((i) => i.status === 'paid').reduce((s, i) => s + i.total, 0);
  const orderOf = (i: Invoice) => db.orders.find((o) => o.id === i.orderId);

  const detail = invoices.find((i) => i.id === detailId) ?? null;
  const payTarget = invoices.find((i) => i.id === payId) ?? null;

  const monthly = useMemo(() => {
    const map = new Map<string, { invoiced: number; paid: number }>();
    invoices
      .filter((i) => i.status !== 'cancelled')
      .forEach((i) => {
        const key = i.issuedAt.slice(0, 7);
        const hit = map.get(key) ?? { invoiced: 0, paid: 0 };
        hit.invoiced += i.total;
        if (i.status === 'paid') hit.paid += i.total;
        map.set(key, hit);
      });
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-6)
      .map(([key, v]) => ({
        month: formatMonthLabel(key, locale),
        issued: Math.round(v.invoiced / 1_000_000),
        paid: Math.round(v.paid / 1_000_000)
      }));
  }, [invoices, locale]);

  useEffect(() => {
    if (printTick && printFor) window.print();
    /* printing is intentionally triggered only by the button bumping printTick */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printTick]);

  const matches = (i: Invoice): boolean => {
    if (tab === 'proforma' && i.status !== 'proforma') return false;
    if (tab === 'issued' && !(i.status === 'issued' && !isLate(i))) return false;
    if (tab === 'overdue' && !isLate(i)) return false;
    if (tab === 'paid' && i.status !== 'paid') return false;
    if (tab === 'cancelled' && i.status !== 'cancelled') return false;
    const nq = norm(q);
    if (!nq) return true;
    return (
      norm(i.id).includes(nq) ||
      norm(i.orderId).includes(nq) ||
      norm(i.paymentRef).includes(nq) ||
      norm(i.note).includes(nq) ||
      i.lines.some((l) => norm(l.nameFa).includes(nq) || norm(l.code).includes(nq))
    );
  };

  const shown = useMemo(() => {
    const list = invoices.filter(matches);
    switch (sort) {
      case 'issued':
        return [...list].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
      case 'value-desc':
        return [...list].sort((a, b) => b.total - a.total);
      case 'status':
        return [...list].sort((a, b) => labelOf(a).localeCompare(labelOf(b), 'fa'));
      default:
        return [...list].sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoices, tab, q, sort]);

  const missingInvoice = orders.filter((o) => o.status !== 'cancelled' && !invoices.some((i) => i.orderId === o.id));

  const submitPay = () => {
    if (!payTarget) return;
    const text = ref.trim() || `REF-${payTarget.id.slice(-4)}`;
    payInvoice(payTarget.id, text);
    setPayId(null);
    setRef('');
    toast(
      bi(`سند پرداخت ${payTarget.id} ثبت شد — تأیید نهایی با واحد مالی`, `Payment record for ${payTarget.id} sent for finance verification`),
      'success'
    );
  };

  const printInvoice = (i: Invoice) => {
    setDetailId(null);
    setPrintFor(i);
    setPrintTick((t) => t + 1);
  };

  const exportCsv = () => {
    const rows: (string | number)[][] = [
      ['فاکتور', 'سفارش', 'صدور', 'سررسید', 'وضعیت', 'جمع کل', 'مالیات', 'سند پرداخت'],
      ...shown.map((i) => [i.id, i.orderId, i.issuedAt.slice(0, 10), i.dueAt.slice(0, 10), labelOf(i), i.total, i.vat, i.paymentRef || '—'])
    ];
    downloadFile('mahar-invoices.csv', toCsv(rows), 'text/csv');
    toast(bi('فایل فاکتورها دانلود شد', 'Invoices exported'), 'success');
  };

  const Lines = ({ i }: { i: Invoice }) => (
    <div className="mt-3 overflow-x-auto rounded-2xl border border-white/[0.07]">
      <table className="w-full min-w-[560px] text-[12.5px]">
        <thead>
          <tr className="border-b border-white/10 bg-white/[0.03] text-[11px] text-white/45">
            <th className="px-3 py-2.5 text-start font-semibold">{bi('نام کالا', 'Product')}</th>
            <th className="px-3 py-2.5 text-start font-semibold">{bi('کد', 'Code')}</th>
            <th className="px-3 py-2.5 text-end font-semibold">{bi('تعداد', 'Qty')}</th>
            <th className="px-3 py-2.5 text-start font-semibold">{bi('واحد', 'Unit')}</th>
            <th className="px-3 py-2.5 text-end font-semibold">{bi('قیمت واحد', 'Unit price')}</th>
            <th className="px-3 py-2.5 text-end font-semibold">{bi('تخفیف', 'Disc.')}</th>
            <th className="px-3 py-2.5 text-end font-semibold">{bi('جمع خط', 'Line total')}</th>
          </tr>
        </thead>
        <tbody>
          {i.lines.map((l) => (
            <tr key={l.code} className="border-b border-white/[0.05] last:border-0">
              <td className="px-3 py-3 font-semibold">{l.nameFa}</td>
              <td className="px-3 py-3 font-mono text-[11px] text-white/45">{l.code}</td>
              <td className="display-num px-3 py-3 text-end">{formatNumber(l.qty, locale)}</td>
              <td className="px-3 py-3 text-white/55">{l.unit}</td>
              <td className="display-num px-3 py-3 text-end">{formatCurrency(l.unitPrice, locale)}</td>
              <td className="display-num px-3 py-3 text-end">
                {l.discountPct ? <span className="text-success">{formatNumber(l.discountPct, locale)}٪</span> : <span className="text-white/30">—</span>}
              </td>
              <td className="display-num px-3 py-3 text-end font-bold">{formatCurrency(lineTotal(l), locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const Totals = ({ i }: { i: Invoice }) => (
    <dl className="mt-4 space-y-2 border-t border-white/10 pt-4 text-[12.5px]">
      <div className="flex items-center justify-between">
        <dt className="text-white/45">{bi('جمع مقدماتی', 'Subtotal')}</dt>
        <dd className="display-num">{formatCurrency(i.subtotal, locale)}</dd>
      </div>
      <div className="flex items-center justify-between">
        <dt className="text-white/45">{bi('تخفیف', 'Discount')}</dt>
        <dd className="display-num text-success">−{formatCurrency(i.discount, locale)}</dd>
      </div>
      <div className="flex items-center justify-between">
        <dt className="text-white/45">{bi('حمل', 'Shipping')}</dt>
        <dd className="display-num">{i.shipping ? formatCurrency(i.shipping, locale) : bi('رایگان', 'free')}</dd>
      </div>
      <div className="flex items-center justify-between">
        <dt className="text-white/45">
          {bi('مالیات ارزش افزوده', 'VAT')} <span className="text-white/25">({formatNumber(Math.round(i.vatRate * 100), locale)}٪)</span>
        </dt>
        <dd className="display-num">{formatCurrency(i.vat, locale)}</dd>
      </div>
      <div className="flex items-center justify-between rounded-2xl border border-primary/20 bg-primary/[0.06] px-3.5 py-3">
        <dt className="font-bold">{bi('مبلغ قابل پرداخت', 'Amount due')}</dt>
        <dd className="display-num text-[15px] font-extrabold text-primary">{formatCurrency(i.total, locale)}</dd>
      </div>
    </dl>
  );

  return (
    <>
      <div className="no-print">
        <PageHeader
          eyebrow={bi('پنل خریدار', 'Buyer panel')}
          title={bi('فاکتورها و تسویه', 'Invoices and settlement')}
          subtitle={bi(
            'پیش‌فاکتورها، فاکتورهای رسمی، سررسید چک‌ها و ماندهٔ قابل پرداخت شرکت شما.',
            'Your company’s proformas, formal invoices, cheque due dates and outstanding balance.'
          )}
          actions={
            <>
              <Button variant="outline" size="sm" onClick={exportCsv} disabled={!shown.length}>
                <Download size={15} /> {bi('خروجی', 'Export')}
              </Button>
              <Link to="/app/credit">
                <Button variant="outline" size="sm">
                  <Wallet size={15} /> {bi('اعتبار شرکت', 'Trade credit')}
                </Button>
              </Link>
              <Link to="/app/orders">
                <Button size="sm">
                  <FileText size={15} /> {bi('سفارش‌ها', 'Orders')}
                </Button>
              </Link>
            </>
          }
        />

        <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label={bi('فاکتورهای صادرشده', 'Invoices issued')}
            value={formatNumber(issuedCount, locale)}
            hint={bi(`${formatNumber(proformaCount, locale)} پیش‌فاکتور باز`, `${proformaCount} open proformas`)}
            icon={<BadgeCheck size={17} />}
            tone="primary"
          />
          <StatCard
            label={bi('پرداخت‌نشده', 'Outstanding')}
            value={formatNumber(openItems.length, locale)}
            hint={bi('هنوز داخل مهلت تسویه', 'still within terms')}
            icon={<Banknote size={17} />}
            tone="steel"
          />
          <StatCard
            label={bi('معوق', 'Overdue')}
            value={formatNumber(late.length, locale)}
            hint={late.length ? bi('سررسیدشان گذشته است', 'past the due date') : bi('مورد معوقی ندارید', 'nothing past due')}
            icon={<AlertTriangle size={17} />}
            tone={late.length ? 'danger' : 'warning'}
          />
          <StatCard
            label={bi('جمع قابل پرداخت', 'Total payable')}
            value={formatCurrency(payable, locale)}
            hint={bi(`${formatCurrency(paidSum, locale)} تسویه شده`, `${formatCurrency(paidSum, locale)} already settled`)}
            icon={<CircleDollarSign size={17} />}
            tone={payable ? 'danger' : 'primary'}
          />
        </div>

        <Card className="mt-3.5 p-4 sm:p-5">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { key: 'all', label: bi('همه', 'All'), count: invoices.length },
              { key: 'proforma', label: bi('پیش‌فاکتور', 'Proforma'), count: proformaCount },
              { key: 'issued', label: bi('صادر شده', 'Issued'), count: openItems.length },
              { key: 'overdue', label: bi('معوق', 'Overdue'), count: late.length },
              { key: 'paid', label: bi('تسویه شده', 'Settled'), count: invoices.filter((i) => i.status === 'paid').length },
              { key: 'cancelled', label: bi('لغوشده', 'Cancelled'), count: invoices.filter((i) => i.status === 'cancelled').length }
            ]}
          />

          <div className="mt-3.5 grid gap-2.5 sm:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
            <div className="relative">
              <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/30" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={bi('شناسه فاکتور یا سفارش، کالا، شمارهٔ چک…', 'Invoice or order id, product, cheque number…')}
                className="ps-9"
                aria-label={bi('جستجو در فاکتورها', 'Search invoices')}
              />
            </div>
            <Select value={sort} onChange={(e) => setSort(e.target.value)} aria-label={bi('ترتیب', 'Sort')}>
              <option value="due">{bi('نزدیک‌ترین سررسید', 'Soonest due')}</option>
              <option value="issued">{bi('تاریخ صدور', 'Issue date')}</option>
              <option value="value-desc">{bi('بیشترین مبلغ', 'Highest value')}</option>
              <option value="status">{bi('وضعیت', 'Status')}</option>
            </Select>
          </div>

          {!invoices.length ? (
            <div className="mt-3">
              <EmptyState
                icon={<CreditCard size={22} />}
                title={bi('فاکتوری برای این شرکت صادر نشده است', 'No invoices for this company yet')}
                description={bi('با ثبت اولین سفارش، پیش‌فاکتور و سپس فاکتور رسمی در همین میز ظاهر می‌شود.', 'Your first order produces a proforma here, then the formal invoice.')}
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Link to="/catalog">
                      <Button size="sm">{bi('ثبت سفارش', 'Place an order')}</Button>
                    </Link>
                    <Link to="/rfq">
                      <Button size="sm" variant="outline">
                        {bi('استعلام قیمت', 'Request a quote')}
                      </Button>
                    </Link>
                  </div>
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
              {/* desktop ledger */}
              <div className="mt-3.5 hidden overflow-x-auto rounded-2xl border border-white/[0.07] lg:block">
                <table className="w-full min-w-[940px] text-[12.5px]">
                  <thead>
                    <tr className="border-b border-white/10 bg-white/[0.03] text-[11px] text-white/45">
                      <th className="px-3 py-2.5 text-start font-semibold">{bi('شناسه', 'Invoice')}</th>
                      <th className="px-3 py-2.5 text-start font-semibold">{bi('سفارش', 'Order')}</th>
                      <th className="px-3 py-2.5 text-start font-semibold">{bi('تاریخ صدور', 'Issued')}</th>
                      <th className="px-3 py-2.5 text-start font-semibold">{bi('سررسید', 'Due')}</th>
                      <th className="px-3 py-2.5 text-end font-semibold">{bi('مبلغ', 'Amount')}</th>
                      <th className="px-3 py-2.5 text-end font-semibold">{bi('مالیات', 'VAT')}</th>
                      <th className="px-3 py-2.5 text-start font-semibold">{bi('وضعیت', 'Status')}</th>
                      <th className="px-3 py-2.5 text-end font-semibold">{bi('عملیات', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((i) => {
                      const linked = orderOf(i);
                      return (
                        <tr
                          key={i.id}
                          className={cn('border-b border-white/[0.05] transition last:border-0 hover:bg-white/[0.03]', isLate(i) && 'bg-danger/[0.05] hover:bg-danger/[0.08]')}
                        >
                          <td className="px-3 py-3">
                            <button onClick={() => setDetailId(i.id)} className="font-mono text-[12px] font-bold text-primary hover:underline">
                              {i.id}
                            </button>
                            <p className="mt-0.5 text-[10.5px] text-white/35">
                              {formatNumber(i.lines.length, locale)} {bi('قلم کالا', 'lines')}
                            </p>
                          </td>
                          <td className="px-3 py-3">
                            <Link to={`/app/orders/${i.orderId}`} className="font-mono text-[11.5px] hover:text-primary hover:underline">
                              {i.orderId}
                            </Link>
                            <p className="mt-0.5 text-[10.5px] text-white/35">
                              {linked ? bi(ORDER_HINT[linked.status][0], ORDER_HINT[linked.status][1]) : bi('سفارش بایگانی شده', 'order archived')}
                            </p>
                          </td>
                          <td className="px-3 py-3 text-white/60">{formatDate(i.issuedAt, locale)}</td>
                          <td className={cn('px-3 py-3', isLate(i) ? 'font-bold text-danger' : 'text-white/60')}>
                            {formatDate(i.dueAt, locale)}
                            {isOpen(i) && !isLate(i) ? (
                              <p className="mt-0.5 text-[10.5px] text-white/35">
                                {bi(`${formatNumber(Math.max(0, daysUntil(i.dueAt)), locale)} روز مانده`, `${Math.max(0, daysUntil(i.dueAt))} days left`)}
                              </p>
                            ) : null}
                          </td>
                          <td className="display-num px-3 py-3 text-end font-extrabold">{formatCurrency(i.total, locale)}</td>
                          <td className="display-num px-3 py-3 text-end text-white/55">{formatCurrency(i.vat, locale)}</td>
                          <td className="px-3 py-3">
                            <Badge tone={toneOf(i)}>
                              {isLate(i) ? <AlertTriangle size={11} /> : null}
                              {labelOf(i)}
                            </Badge>
                            {i.paymentRef ? (
                              <p className="mt-1 text-[10.5px] text-white/35" dir="ltr">
                                {i.paymentRef}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                              <Button variant="ghost" size="sm" className="px-2.5" onClick={() => setDetailId(i.id)}>
                                {bi('جزئیات', 'Open')} <ArrowLeft size={13} />
                              </Button>
                              {isOpen(i) || isLate(i) ? (
                                <Button size="sm" onClick={() => setPayId(i.id)}>
                                  <Banknote size={13} /> {bi('ثبت پرداخت', 'Record payment')}
                                </Button>
                              ) : (
                                <Button variant="outline" size="sm" className="px-2.5" onClick={() => printInvoice(i)} title={bi('چاپ فاکتور', 'Print invoice')}>
                                  <Printer size={13} />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* mobile stacked cards */}
              <ul className="mt-3.5 space-y-3 lg:hidden">
                {shown.map((i) => (
                  <li key={i.id} className={cn('rounded-2xl border p-3.5', isLate(i) ? 'border-danger/30 bg-danger/[0.06]' : 'border-white/[0.07] bg-white/[0.02]')}>
                    <div className="flex items-start justify-between gap-3">
                      <button onClick={() => setDetailId(i.id)} className="min-w-0 text-start">
                        <p className="font-mono text-[12.5px] font-bold text-primary">{i.id}</p>
                        <p className="mt-0.5 text-[11px] text-white/40">
                          {bi('سفارش', 'order')} <span className="font-mono">{i.orderId}</span>
                        </p>
                      </button>
                      <Badge tone={toneOf(i)}>{labelOf(i)}</Badge>
                    </div>
                    <div className="mt-2.5 flex items-end justify-between gap-2">
                      <div className="text-[11px] text-white/40">
                        <p>
                          {bi('صدور', 'issued')} {formatDate(i.issuedAt, locale)}
                        </p>
                        <p className={isLate(i) ? 'font-bold text-danger' : undefined}>
                          {bi('سررسید', 'due')} {formatDate(i.dueAt, locale)}
                        </p>
                      </div>
                      <p className="display-num text-[13px] font-extrabold text-primary">{formatCurrency(i.total, locale)}</p>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" className="px-2.5" onClick={() => setDetailId(i.id)}>
                        {bi('جزئیات فاکتور', 'Invoice details')}
                      </Button>
                      {isOpen(i) || isLate(i) ? (
                        <Button size="sm" className="px-2.5" onClick={() => setPayId(i.id)}>
                          <Banknote size={13} /> {bi('ثبت پرداخت', 'Record payment')}
                        </Button>
                      ) : (
                        <Button variant="outline" size="sm" className="px-2.5" onClick={() => printInvoice(i)}>
                          <Printer size={13} /> {bi('چاپ', 'Print')}
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>

        <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <Card className="p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-extrabold">{bi('صادر شده در برابر تسویه شده', 'Invoiced vs settled')}</h2>
                <p className="mt-1 text-[11.5px] text-white/40">{bi('میلیون تومان، به تفکیک ماه', 'Million Toman by month')}</p>
              </div>
              <Badge tone="muted">
                <CalendarClock size={11} /> {bi('۶ ماه اخیر', 'last 6 months')}
              </Badge>
            </div>
            {monthly.length ? (
              <div className="h-[240px] w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthly} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.3)" vertical={false} />
                    <XAxis dataKey="month" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 10.5 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 10.5 }} axisLine={false} tickLine={false} width={44} />
                    <Tooltip
                      cursor={{ fill: 'rgb(var(--primary) / 0.08)' }}
                      contentStyle={{
                        background: 'rgb(var(--surface-deep))',
                        border: '1px solid rgb(var(--border) / 0.6)',
                        borderRadius: 14,
                        fontSize: 12,
                        color: 'rgb(var(--text-primary))'
                      }}
                      formatter={(v) => [`${v} م.ت`, '']}
                    />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: 11, color: 'rgb(var(--text-secondary) / 0.9)' }} />
                    <Bar dataKey="issued" name={bi('صادر شده', 'Invoiced')} fill="rgb(var(--steel))" radius={[8, 8, 0, 0]} maxBarSize={26} />
                    <Bar dataKey="paid" name={bi('تسویه شده', 'Settled')} fill="rgb(var(--primary))" radius={[8, 8, 0, 0]} maxBarSize={26} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState icon={<FileText size={20} />} title={bi('داده‌ای برای نمودار نیست', 'No chart data yet')} />
            )}
          </Card>

          <div className="space-y-3.5">
            <Card className="p-4 sm:p-5">
              <h2 className="text-[15px] font-extrabold">{bi('سفارش‌های بی‌فاکتور', 'Orders without an invoice')}</h2>
              <p className="mt-1 text-[11.5px] leading-6 text-white/45">
                {bi('این سفارش‌ها هنوز فاکتور رسمی ندارند؛ صدور فاکتور در اختیار واحد مالی است.', 'These orders have no formal invoice yet — issuing belongs to finance.')}
              </p>
              {missingInvoice.length ? (
                <ul className="mt-3 space-y-2">
                  {missingInvoice.slice(0, 3).map((o) => (
                    <li key={o.id} className="surface-soft flex items-center justify-between gap-3 p-3">
                      <div className="min-w-0">
                        <Link to={`/app/orders/${o.id}`} className="font-mono text-[12px] font-bold text-primary hover:underline">
                          {o.id}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-white/40">{formatDate(o.createdAt, locale)}</p>
                      </div>
                      <div className="shrink-0 text-end">
                        <p className="display-num text-[12px] font-bold">{formatCurrency(o.total, locale)}</p>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="mt-1 px-2"
                          disabled={!mayIssue}
                          title={
                            mayIssue
                              ? bi('صدور فاکتور', 'Issue invoice')
                              : bi('صدور فاکتور تنها توسط واحد مالی ممکن است؛ برای پیگیری تیکت بزنید.', 'Only finance can issue invoices — open a ticket to follow up.')
                          }
                        >
                          <Lock size={12} /> {bi('صدور فاکتور', 'Issue')}
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-[11.5px] text-white/40">{bi('همهٔ سفارش‌های فعال فاکتور دارند.', 'Every active order is invoiced.')}</p>
              )}
              {!mayIssue ? (
                <Link to="/app/support" className="mt-2.5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-primary hover:underline">
                  <Headset size={13} /> {bi('درخواست صدور از پشتیبانی', 'Ask support to issue it')}
                </Link>
              ) : null}
            </Card>

            <Card className="p-4 sm:p-5">
              <h2 className="text-[15px] font-extrabold">{bi('شرایط مالی شرکت', 'Company payment terms')}</h2>
              <div className="mt-3 grid grid-cols-2 gap-2.5 text-[11.5px]">
                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                  <p className="text-white/40">{bi('نرخ مالیات', 'VAT rate')}</p>
                  <p className="display-num mt-0.5 font-bold">{formatNumber(Math.round(db.settings.vatRate * 100), locale)}٪</p>
                </div>
                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                  <p className="text-white/40">{bi('مهلت پرداخت', 'Payment terms')}</p>
                  <p className="display-num mt-0.5 font-bold">
                    {formatNumber(company?.paymentTermsDays ?? 0, locale)} {bi('روز', 'days')}
                  </p>
                </div>
                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                  <p className="text-white/40">{bi('سقف اعتبار', 'Credit limit')}</p>
                  <p className="display-num mt-0.5 font-bold">{formatCurrency(company?.creditLimit ?? 0, locale)}</p>
                </div>
                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                  <p className="text-white/40">{bi('اعتبار درگیر', 'Credit in use')}</p>
                  <p className="display-num mt-0.5 font-bold text-warning">{formatCurrency(company?.creditUsed ?? 0, locale)}</p>
                </div>
              </div>
              <p className="mt-3 text-[11px] leading-5 text-white/35">
                {mayViewLedger
                  ? bi('دفتر مالی کامل برای نقش شما باز است.', 'The full finance ledger is available to your role.')
                  : bi('سند پرداختی که ثبت می‌کنید پس از بررسی بانک قطعی می‌شود و سپس اعتبار آزاد می‌گردد.', 'A payment record you submit is confirmed after bank verification, which then releases your credit.')}
              </p>
              {!maySettle ? (
                <Link to="/app/support" className="mt-2 inline-block text-[11.5px] font-semibold text-primary hover:underline">
                  {bi('پیگیری تأیید تسویه', 'Follow up on settlement')}
                </Link>
              ) : null}
            </Card>
          </div>
        </div>

        {/* invoice detail */}
        <Modal
          open={!!detail}
          onClose={() => setDetailId(null)}
          wide
          title={detail ? bi(`فاکتور ${detail.id}`, `Invoice ${detail.id}`) : ''}
          description={
            detail
              ? bi(`به استناد سفارش ${detail.orderId} — صدور ${formatDate(detail.issuedAt, locale)}`, `Against order ${detail.orderId} — issued ${formatDate(detail.issuedAt, locale)}`)
              : ''
          }
          footer={
            detail ? (
              <>
                <Button variant="ghost" size="sm" onClick={() => setDetailId(null)}>
                  {bi('بستن', 'Close')}
                </Button>
                <Button variant="outline" size="sm" onClick={() => printInvoice(detail)}>
                  <Printer size={14} /> {bi('چاپ فاکتور', 'Print')}
                </Button>
                <Link to={`/app/orders/${detail.orderId}`}>
                  <Button variant="outline" size="sm">
                    {bi('سفارش مرتبط', 'Linked order')}
                  </Button>
                </Link>
                {isOpen(detail) || isLate(detail) ? (
                  <Button size="sm" onClick={() => setPayId(detail.id)}>
                    <Banknote size={14} /> {bi('ثبت پرداخت', 'Record payment')}
                  </Button>
                ) : null}
              </>
            ) : null
          }
        >
          {detail ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={toneOf(detail)}>{labelOf(detail)}</Badge>
                <Badge tone="muted">
                  <CalendarClock size={11} /> {bi('سررسید', 'due')} {formatDate(detail.dueAt, locale)}
                </Badge>
                {detail.paymentRef ? (
                  <Badge tone="primary">
                    <BadgeCheck size={11} /> {bi('سند', 'ref')}: <span dir="ltr">{detail.paymentRef}</span>
                  </Badge>
                ) : null}
              </div>
              {isLate(detail) ? (
                <p className="mt-3 flex items-start gap-2 rounded-2xl border border-danger/25 bg-danger/[0.05] p-3 text-[11.5px] leading-6 text-danger">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                  {bi('سررسید این فاکتور گذشته است؛ تسویهٔ آن اعتبار درگیر شرکت را آزاد می‌کند.', 'This invoice is past due — settling it releases the credit held against your company.')}
                </p>
              ) : null}
              <Lines i={detail} />
              <Totals i={detail} />
              {detail.note ? (
                <p className="mt-3 text-[11.5px] leading-6 text-white/45">
                  {bi('یادداشت فاکتور', 'Invoice note')}: {detail.note}
                </p>
              ) : null}
            </>
          ) : null}
        </Modal>

        {/* payment record */}
        <Modal
          open={!!payTarget}
          onClose={() => setPayId(null)}
          title={payTarget ? bi(`ثبت سند پرداخت ${payTarget.id}`, `Record payment for ${payTarget.id}`) : ''}
          description={bi(
            'شمارهٔ چک یا رهگیری واریز را وارد کنید. واحد مالی پس از بررسی بانک تسویه را قطعی و اعتبار را آزاد می‌کند.',
            'Enter the cheque or transfer reference. Finance confirms it after bank verification and then releases your credit.'
          )}
          footer={
            <>
              <Button variant="ghost" size="sm" onClick={() => setPayId(null)}>
                {bi('انصراف', 'Cancel')}
              </Button>
              <Button size="sm" disabled={!payTarget || !ref.trim()} onClick={submitPay}>
                <Banknote size={14} /> {bi('ثبت سند', 'Submit record')}
              </Button>
            </>
          }
        >
          {payTarget ? (
            <>
              <div className="rounded-2xl border border-primary/20 bg-primary/[0.06] px-3.5 py-3">
                <p className="text-[11px] text-white/45">{bi('مبلغ قابل پرداخت', 'Amount due')}</p>
                <p className="display-num mt-0.5 text-[17px] font-extrabold text-primary">{formatCurrency(payTarget.total, locale)}</p>
                <p className="mt-1 text-[11px] text-white/40">
                  {bi('سررسید', 'due')} {formatDate(payTarget.dueAt, locale)}
                  {isLate(payTarget) ? <span className="ms-1 font-bold text-danger">— {bi('گذشته از مهلت', 'past due')}</span> : null}
                </p>
              </div>
              <Field
                className="mt-3"
                label={bi('شمارهٔ چک / رهگیری واریز', 'Cheque number or transfer reference')}
                hint={bi('مثال: چک صیادی ۱۲۳۴۵۶۷۸۹ یا کد رهگیری ۴۰۲۹۱۲۳۴۵۶۷۸', 'e.g. a safedi cheque number or a bank tracking id')}
              >
                <Input autoFocus value={ref} onChange={(e) => setRef(e.target.value)} placeholder="0040123450" dir="ltr" className="text-start font-mono" />
              </Field>
              {payTarget.paymentRef ? (
                <p className="mt-2 text-[11.5px] text-white/40">
                  {bi('سند ثبت‌شدهٔ قبلی:', 'previously recorded:')} <span className="font-mono" dir="ltr">{payTarget.paymentRef}</span>
                </p>
              ) : null}
            </>
          ) : null}
        </Modal>
      </div>

      {/* print sheet — the only thing that reaches the printer */}
      {printFor ? (
        <div className="print-only text-brand-charcoal">
          <div className="flex items-center justify-between border-b-2 border-brand pb-2">
            <span className="mahar-wordmark text-[14px]">MAHAR</span>
            <span className="text-[10px]">
              {db.settings.brandNameFa} · {bi('فاکتور رسمی', 'Formal invoice')}
            </span>
          </div>
          <table className="mt-3 w-full text-[11px]">
            <tbody>
              <tr>
                <td className="py-1">{bi('شماره فاکتور', 'Invoice no')}</td>
                <td className="py-1 font-bold">{printFor.id}</td>
                <td className="py-1">{bi('سفارش', 'Order')}</td>
                <td className="py-1 font-bold">{printFor.orderId}</td>
              </tr>
              <tr>
                <td className="py-1">{bi('تاریخ صدور', 'Issued')}</td>
                <td className="py-1">{formatDate(printFor.issuedAt, locale)}</td>
                <td className="py-1">{bi('سررسید', 'Due')}</td>
                <td className="py-1">{formatDate(printFor.dueAt, locale)}</td>
              </tr>
              <tr>
                <td className="py-1">{bi('وضعیت', 'Status')}</td>
                <td className="py-1">{labelOf(printFor)}</td>
                <td className="py-1">{bi('سند پرداخت', 'Payment ref')}</td>
                <td className="py-1">{printFor.paymentRef || '—'}</td>
              </tr>
            </tbody>
          </table>
          <table className="mt-3 w-full border-collapse text-[11px]">
            <thead>
              <tr className="border-b border-brand/30">
                <th className="py-1 text-start">{bi('کالا', 'Product')}</th>
                <th className="py-1 text-start">{bi('کد', 'Code')}</th>
                <th className="py-1 text-end">{bi('تعداد', 'Qty')}</th>
                <th className="py-1 text-end">{bi('قیمت واحد', 'Unit price')}</th>
                <th className="py-1 text-end">{bi('جمع خط', 'Line total')}</th>
              </tr>
            </thead>
            <tbody>
              {printFor.lines.map((l) => (
                <tr key={l.code} className="border-b border-brand/15">
                  <td className="py-1">{l.nameFa}</td>
                  <td className="py-1">{l.code}</td>
                  <td className="py-1 text-end">{`${l.qty} ${l.unit}`}</td>
                  <td className="py-1 text-end">{formatCurrency(l.unitPrice, locale)}</td>
                  <td className="py-1 text-end">{formatCurrency(lineTotal(l), locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table className="mt-3 w-full text-[11px]">
            <tbody>
              <tr>
                <td className="py-0.5">{bi('جمع مقدماتی', 'Subtotal')}</td>
                <td className="py-0.5 text-end">{formatCurrency(printFor.subtotal, locale)}</td>
              </tr>
              <tr>
                <td className="py-0.5">{bi('تخفیف', 'Discount')}</td>
                <td className="py-0.5 text-end">−{formatCurrency(printFor.discount, locale)}</td>
              </tr>
              <tr>
                <td className="py-0.5">{bi('حمل', 'Shipping')}</td>
                <td className="py-0.5 text-end">{formatCurrency(printFor.shipping, locale)}</td>
              </tr>
              <tr>
                <td className="py-0.5">{bi('مالیات ارزش افزوده', 'VAT')}</td>
                <td className="py-0.5 text-end">{formatCurrency(printFor.vat, locale)}</td>
              </tr>
              <tr>
                <td className="py-1 font-bold">{bi('مبلغ قابل پرداخت', 'Amount due')}</td>
                <td className="py-1 text-end font-bold">{formatCurrency(printFor.total, locale)}</td>
              </tr>
            </tbody>
          </table>
          <p className="mt-3 text-[10px] leading-5">
            {db.settings.address} · {bi('تلفن', 'tel')} {db.settings.phone} · {bi('کد اقتصادی', 'tax id')} {db.settings.taxId}
          </p>
          {printFor.note ? <p className="mt-1 text-[10px]">{printFor.note}</p> : null}
        </div>
      ) : null}
    </>
  );
}
