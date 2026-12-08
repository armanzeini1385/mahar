/**
 * Operations console — finance desk.
 * Invoicing, collections, credit exposure and margin. Reads the Mahar store only;
 * every write is gated by invoice.view / invoice.issue / credit.manage.
 */
import { useMemo, useState } from 'react';
import { Link } from '@/components/ops-link';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  BellRing,
  Building2,
  CalendarClock,
  CheckCircle2,
  Coins,
  FileText,
  Percent,
  Search,
  ShieldCheck,
  TrendingUp,
  Wallet
} from 'lucide-react';
import type { CreditKind, Invoice, InvoiceStatus } from '@/types/mahar';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, StatCard, Tabs } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { useBi, useLocale } from '@/lib/bi';
import { can, currentUser, INVOICE_STATUSES, INVOICE_STATUS_LABEL, isLateInvoice, lineTotal, opsKpis, openReceivables, productByCode, userById } from '@/lib/mahar';
import { formatCurrency, formatDate, formatNumber, toPersianDigits } from '@/lib/format';
import { KPI_SERIES } from '@/data/mahar/seed';
import { cn } from '@/lib/utils';

const KIND_FA: Record<CreditKind, string> = { limit: 'تعیین سقف', usage: 'مصرف', release: 'آزادسازی', expiry: 'انقضا', adjust: 'تنظیم' };
const KIND_EN: Record<CreditKind, string> = { limit: 'Limit', usage: 'Usage', release: 'Release', expiry: 'Expiry', adjust: 'Adjustment' };

function invoiceNet(i: Invoice): number {
  return i.subtotal - i.discount;
}

/** Days past the due date, bucketed the way collections teams chase them. */
function agingBuckets(list: Invoice[], label: (fa: string, en: string) => string): { key: string; label: string; amount: number; count: number }[] {
  const edges: { key: string; fa: string; en: string; from: number; to: number }[] = [
    { key: 'b0', fa: '۰ تا ۱۵ روز', en: '0–15 days', from: 0, to: 15 },
    { key: 'b1', fa: '۱۶ تا ۳۰ روز', en: '16–30 days', from: 16, to: 30 },
    { key: 'b2', fa: '۳۱ تا ۶۰ روز', en: '31–60 days', from: 31, to: 60 },
    { key: 'b3', fa: 'بیش از ۶۰ روز', en: 'Over 60 days', from: 61, to: Infinity }
  ];
  const overdue = openReceivables(list).filter(isLateInvoice);
  return edges.map((e) => {
    const hit = overdue.filter((i) => {
      const days = Math.floor((Date.now() - new Date(i.dueAt).getTime()) / 864e5);
      return days >= e.from && days <= e.to;
    });
    return { key: e.key, label: label(e.fa, e.en), amount: hit.reduce((s, i) => s + i.total, 0), count: hit.length };
  });
}


const TIP = {
  background: 'rgb(var(--surface-deep))',
  border: '1px solid rgb(var(--border) / 0.6)',
  borderRadius: 14,
  fontSize: 12,
  color: 'rgb(var(--text-primary))'
};

export default function OpsFinance() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const toast = useUi((s) => s.toast);
  const role = currentUser(db)?.role;
  const canView = can(role, 'invoice.view');
  const canIssue = can(role, 'invoice.issue');
  const canCredit = can(role, 'credit.manage');

  const [tab, setTab] = useState('invoices');
  const [q, setQ] = useState('');
  const [fStatus, setFStatus] = useState('all');
  const [fCompany, setFCompany] = useState('all');
  const [payFor, setPayFor] = useState<Invoice | null>(null);
  const [payRef, setPayRef] = useState('');
  const [detail, setDetail] = useState<Invoice | null>(null);
  const [adjustFor, setAdjustFor] = useState<string | null>(null);
  const [adjKind, setAdjKind] = useState<CreditKind>('limit');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjNote, setAdjNote] = useState('');
  const [ledgerQ, setLedgerQ] = useState('');

  const kpis = useMemo(() => opsKpis(db), [db]);
  const invoices = db.invoices;
  const companyName = (id: string) => db.companies.find((c) => c.id === id)?.name ?? '—';
  const statusLabel = (s: InvoiceStatus) => bi(...INVOICE_STATUS_LABEL[s]);
  const kindLabel = (k: CreditKind) => bi(KIND_FA[k], KIND_EN[k]);

  const totals = useMemo(() => {
    const issued = invoices.filter((i) => i.status === 'issued' || i.status === 'overdue' || i.status === 'paid');
    const paid = issued.filter((i) => i.status === 'paid');
    const open = openReceivables(invoices);
    const overdue = open.filter((i) => isLateInvoice(i));
    const settleDays: number[] = [];
    for (const inv of paid) {
      const entry = db.creditEntries.find((e) => e.kind === 'release' && e.note.includes(inv.id));
      const from = new Date(inv.issuedAt).getTime();
      const to = entry ? new Date(entry.at).getTime() : new Date(inv.dueAt).getTime();
      if (Number.isFinite(from) && Number.isFinite(to) && to >= from) settleDays.push((to - from) / 864e5);
    }
    return {
      issued: issued.reduce((s, i) => s + i.total, 0),
      paid: paid.reduce((s, i) => s + i.total, 0),
      outstanding: open.reduce((s, i) => s + i.total, 0),
      overdue: overdue.reduce((s, i) => s + i.total, 0),
      avgDays: settleDays.length ? settleDays.reduce((a, b) => a + b, 0) / settleDays.length : 0,
      settleFromLedger: settleDays.length > 0,
      paidCount: paid.length,
      openCount: open.length,
      overdueCount: overdue.length
    };
  }, [invoices, db.creditEntries]);

  const readyOrders = useMemo(
    () => db.orders.filter((o) => (o.status === 'shipped' || o.status === 'delivered') && !o.invoiceId),
    [db.orders]
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return invoices
      .filter((i) => {
        if (fStatus !== 'all' && i.status !== fStatus) return false;
        if (fCompany !== 'all' && i.companyId !== fCompany) return false;
        if (needle && !`${i.id} ${i.orderId} ${companyName(i.companyId)} ${i.paymentRef}`.toLowerCase().includes(needle)) return false;
        return true;
      })
      .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  }, [invoices, q, fStatus, fCompany, db.companies]);

  const buckets = useMemo(() => agingBuckets(invoices, bi), [invoices, bi]);
  const soonDue = useMemo(
    () => openReceivables(invoices).filter((i) => !isLateInvoice(i)).sort((a, b) => a.dueAt.localeCompare(b.dueAt)).slice(0, 6),
    [invoices]
  );

  const margins = useMemo(() => {
    const agg = new Map<string, { name: string; revenue: number; cost: number; qty: number }>();
    db.orders
      .filter((o) => o.status !== 'cancelled')
      .forEach((o) =>
        o.lines.forEach((l) => {
          const p = productByCode(db, l.code);
          if (!p || p.unitCost <= 0) return;
          const cur = agg.get(l.code) ?? { name: p.nameFa, revenue: 0, cost: 0, qty: 0 };
          agg.set(l.code, {
            name: cur.name,
            revenue: cur.revenue + lineTotal(l),
            cost: cur.cost + l.qty * p.unitCost,
            qty: cur.qty + l.qty
          });
        })
      );
    return [...agg.entries()]
      .map(([code, v]) => ({ code, ...v, margin: v.revenue - v.cost, pct: v.revenue ? ((v.revenue - v.cost) / v.revenue) * 100 : 0 }))
      .sort((a, b) => b.margin - a.margin);
  }, [db]);

  const ledger = useMemo(() => {
    const needle = ledgerQ.trim().toLowerCase();
    return db.creditEntries
      .filter((e) => !needle || `${e.note} ${companyName(e.companyId)} ${kindLabel(e.kind)}`.toLowerCase().includes(needle))
      .slice(0, 40);
  }, [db.creditEntries, db.companies, ledgerQ]);

  const revenueSeries = KPI_SERIES.map((m) => ({
    month: m.month.slice(5),
    revenue: Math.round(m.revenue / 1_000_000),
    delivered: Math.round((m.delivered / Math.max(1, m.orders)) * m.revenue / 1_000_000)
  }));

  const invoiceVsPaid = useMemo(() => {
    const map = new Map<string, { invoiced: number; paid: number }>();
    invoices
      .filter((i) => i.status !== 'proforma' && i.status !== 'cancelled')
      .forEach((i) => {
        const key = i.issuedAt.slice(0, 7);
        const cur = map.get(key) ?? { invoiced: 0, paid: 0 };
        cur.invoiced += i.total;
        if (i.status === 'paid') cur.paid += i.total;
        map.set(key, cur);
      });
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, v]) => ({
        month: month.slice(5),
        paid: Math.round(v.paid / 1_000_000),
        open: Math.round((v.invoiced - v.paid) / 1_000_000)
      }));
  }, [invoices]);

  if (!canView) {
    return (
      <div>
        <PageHeader eyebrow={bi('میز مالی', 'Finance desk')} title={bi('فاکتور و اعتبار', 'Invoices and credit')} />
        <EmptyState
          icon={<ShieldCheck size={22} />}
          title={bi('دسترسی مالی ندارید', 'No finance access')}
          description={bi('این صفحه با دسترسی «مشاهدهٔ فاکتور» باز می‌شود. برای درخواست، با مدیر عملیات تماس بگیرید.', 'This desk opens with the invoice.view grant. Ask the operations manager for access.')}
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={bi('میز مالی', 'Finance desk')}
        title={bi('فاکتورها، وصول و اعتبار', 'Invoicing, collections and credit')}
        subtitle={bi(
          'صدور فاکتور رسمی، پیگیری وصول، اعتبار درگیر هر شرکت و حاشیهٔ سود واقعی هر محصول.',
          'Official invoices, collection follow-up, per-company credit exposure and real product margin.'
        )}
        actions={
          <>
            <Badge tone={canCredit ? 'primary' : 'muted'}>
              <ShieldCheck size={11} /> {canCredit ? bi('مدیریت اعتبار فعال', 'Credit management active') : bi('فقط خواندنی', 'Read only')}
            </Badge>
            {canIssue && readyOrders.length ? (
              <Button size="sm" onClick={() => setTab('invoices')}>
                <FileText size={15} /> {bi(`${toPersianDigits(readyOrders.length)} سفارش آمادهٔ فاکتور`, `${readyOrders.length} orders to invoice`)}
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label={bi('فاکتورهای صادرشده', 'Invoices issued')} value={formatCurrency(totals.issued, locale)} hint={bi(`${formatNumber(filtered.length, locale)} سند در سامانه`, `${formatNumber(filtered.length, locale)} documents on file`)} icon={<FileText size={17} />} tone="primary" />
        <StatCard label={bi('وصول‌شده', 'Collected')} value={formatCurrency(totals.paid, locale)} hint={bi(`${formatNumber(totals.paidCount, locale)} فاکتور تسویه شد`, `${totals.paidCount} invoices settled`)} icon={<CheckCircle2 size={17} />} tone="steel" />
        <StatCard label={bi('وصول‌نیافته', 'Outstanding')} value={formatCurrency(totals.outstanding, locale)} hint={bi(`${formatNumber(totals.openCount, locale)} فاکتور باز`, `${totals.openCount} open invoices`)} icon={<Banknote size={17} />} tone="warning" />
        <StatCard label={bi('معوق', 'Overdue')} value={formatCurrency(totals.overdue, locale)} hint={bi(`${formatNumber(totals.overdueCount, locale)} سند گذشته از سررسید`, `${totals.overdueCount} past due`)} icon={<AlertTriangle size={17} />} tone={totals.overdue > 0 ? 'danger' : 'steel'} />
        <StatCard
          label={bi('میانگین روز تا پرداخت', 'Average days to payment')}
          value={totals.avgDays ? toPersianDigits(totals.avgDays.toFixed(1), locale) : '—'}
          hint={totals.settleFromLedger ? bi('بر پایهٔ ثبت تسویه در دفتر اعتبار', 'From credit-ledger settlements') : bi('دفتر تسویهٔ زمانی ندارد؛ فاصله تا سررسید ملاک است', 'No settlement dates stored; due-date span used')}
          icon={<CalendarClock size={17} />}
          tone="deep"
        />
        <StatCard label={bi('اعتبار درگیر', 'Credit exposed')} value={formatCurrency(kpis.creditOut, locale)} hint={bi(`از سقف ${formatCurrency(db.companies.reduce((s, c) => s + c.creditLimit, 0), locale)}`, `of a ${formatCurrency(db.companies.reduce((s, c) => s + c.creditLimit, 0), locale)} total limit`)} icon={<Wallet size={17} />} tone="warning" />
      </div>

      <Card className="mt-3.5 p-4 sm:p-5">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'invoices', label: bi('فاکتورها', 'Invoices'), count: invoices.length },
            { key: 'aging', label: bi('معوقات', 'Collections'), count: totals.overdueCount },
            { key: 'credit', label: bi('اعتبار', 'Credit'), count: db.companies.length },
            { key: 'margin', label: bi('حاشیهٔ سود', 'Margin'), count: margins.length }
          ]}
        />

        {/* ── Invoices ── */}
        {tab === 'invoices' ? (
          <div className="mt-4">
            {canIssue && readyOrders.length ? (
              <div className="mb-4 rounded-2xl border border-primary/20 bg-primary/[0.05] p-3.5">
                <p className="flex items-center gap-2 text-[12.5px] font-bold text-primary">
                  <FileText size={14} /> {bi('سفارش‌های آمادهٔ صدور فاکتور', 'Orders ready for an invoice')}
                </p>
                <ul className="mt-2.5 space-y-2">
                  {readyOrders.map((o) => (
                    <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/[0.04] px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-[12px] font-semibold">
                          <span className="font-mono text-[11px] text-white/45">{o.id}</span> · {companyName(o.companyId)}
                        </p>
                        <p className="mt-0.5 text-[10.5px] text-white/40">
                          {formatDate(o.createdAt, locale)} · {formatNumber(o.lines.length, locale)} {bi('قلم', 'lines')}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="display-num text-[12px] font-bold">{formatCurrency(o.total, locale)}</span>
                        <Button
                          size="sm"
                          onClick={() => {
                            const inv = db.issueInvoice(o.id);
                            toast(inv ? bi(`فاکتور ${inv.id} صادر شد`, `Invoice ${inv.id} issued`) : bi('صدور فاکتور ممکن نشد', 'Invoicing failed'), inv ? 'success' : 'error');
                          }}
                        >
                          {bi('صدور فاکتور', 'Issue')}
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <div className="relative">
                <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/30" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={bi('شناسه، سفارش، شرکت', 'Id, order, company')} className="ps-9" />
              </div>
              <Select value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
                <option value="all">{bi('همهٔ وضعیت‌ها', 'All statuses')}</option>
                {INVOICE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {statusLabel(s)}
                  </option>
                ))}
              </Select>
              <Select value={fCompany} onChange={(e) => setFCompany(e.target.value)}>
                <option value="all">{bi('همهٔ شرکت‌ها', 'All companies')}</option>
                {db.companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <p className="flex items-center text-[11px] text-white/35">
                {bi('مالیات بر ارزش افزوده در ستون جدا محاسبه می‌شود.', 'VAT is shown in its own column.')}
              </p>
            </div>

            {filtered.length ? (
              <>
                <div className="mt-3 hidden overflow-x-auto rounded-2xl border border-white/[0.07] lg:block">
                  <table className="w-full min-w-[64rem] text-[12px]">
                    <thead className="bg-white/[0.04] text-[11px] text-white/45">
                      <tr>
                        {[bi('شناسه', 'Id'), bi('سفارش', 'Order'), bi('شرکت', 'Company'), bi('صدور', 'Issued'), bi('سررسید', 'Due'), bi('خالص', 'Net'), bi('مالیات', 'VAT'), bi('کل', 'Total'), bi('وضعیت', 'Status'), bi('ارجاع پرداخت', 'Payment ref'), ''].map((h) => (
                          <th key={h || 'act'} className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {filtered.map((i) => {
                        const overdue = isLateInvoice(i);
                        return (
                          <tr key={i.id} className="transition hover:bg-white/[0.03]">
                            <td className="px-3 py-2.5 font-mono text-[11px] font-semibold">{i.id}</td>
                            <td className="px-3 py-2.5">
                              <Link to={`/ops/orders/${i.orderId}`} className="font-mono text-[11px] text-primary hover:underline">
                                {i.orderId}
                              </Link>
                            </td>
                            <td className="max-w-[12rem] truncate px-3 py-2.5 text-white/60">{companyName(i.companyId)}</td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-white/50">{formatDate(i.issuedAt, locale)}</td>
                            <td className={cn('whitespace-nowrap px-3 py-2.5', overdue ? 'font-semibold text-danger' : 'text-white/50')}>{formatDate(i.dueAt, locale)}</td>
                            <td className="display-num px-3 py-2.5 whitespace-nowrap">{formatCurrency(invoiceNet(i), locale)}</td>
                            <td className="display-num px-3 py-2.5 whitespace-nowrap text-white/50">
                              {formatCurrency(i.vat, locale)}
                              <span className="ms-1 text-[10px] text-white/30">{toPersianDigits(Math.round(i.vatRate * 100))}٪</span>
                            </td>
                            <td className="display-num px-3 py-2.5 font-bold whitespace-nowrap text-primary">{formatCurrency(i.total, locale)}</td>
                            <td className="px-3 py-2.5">
                              <Badge tone={i.status === 'paid' ? 'primary' : i.status === 'cancelled' ? 'muted' : overdue ? 'danger' : i.status === 'proforma' ? 'neutral' : 'warning'}>
                                {overdue && i.status !== 'paid' ? bi('معوق', 'Overdue') : statusLabel(i.status)}
                              </Badge>
                            </td>
                            <td className="max-w-[10rem] truncate px-3 py-2.5 text-[11px] text-white/45">{i.paymentRef || '—'}</td>
                            <td className="whitespace-nowrap px-3 py-2.5">
                              <div className="flex items-center gap-1.5">
                                <Button size="sm" variant="ghost" onClick={() => setDetail(i)}>
                                  {bi('جزئیات', 'Details')}
                                </Button>
                                {canIssue && (i.status === 'issued' || i.status === 'overdue') ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      setPayFor(i);
                                      setPayRef(`چک صیادی ${i.orderId.slice(-3)}۴۸`);
                                    }}
                                  >
                                    {bi('ثبت پرداخت', 'Record payment')}
                                  </Button>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <ul className="mt-3 space-y-2.5 lg:hidden">
                  {filtered.slice(0, 20).map((i) => (
                    <li key={i.id} className="surface-soft p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-mono text-[11.5px] font-bold">{i.id}</p>
                          <p className="truncate text-[11px] text-white/50">{companyName(i.companyId)}</p>
                        </div>
                        <Badge tone={i.status === 'paid' ? 'primary' : isLateInvoice(i) ? 'danger' : 'warning'}>{statusLabel(i.status)}</Badge>
                      </div>
                      <p className="display-num mt-2 text-[14px] font-extrabold text-primary">{formatCurrency(i.total, locale)}</p>
                      <p className="mt-1 text-[10.5px] text-white/40">
                        {bi('سررسید', 'Due')} {formatDate(i.dueAt, locale)} · {bi('مالیات', 'VAT')} {formatCurrency(i.vat, locale)}
                      </p>
                      <div className="mt-2 flex gap-2">
                        <Button size="sm" variant="outline" className="flex-1" onClick={() => setDetail(i)}>
                          {bi('جزئیات', 'Details')}
                        </Button>
                        {canIssue && (i.status === 'issued' || i.status === 'overdue') ? (
                          <Button size="sm" className="flex-1" onClick={() => { setPayFor(i); setPayRef(''); }}>
                            {bi('ثبت پرداخت', 'Pay')}
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <div className="mt-3">
                <EmptyState icon={<FileText size={22} />} title={bi('فاکتوری نیست', 'No invoices match')} description={bi('با تغییر فیلترها یا صدور فاکتور جدید این فهرست پر می‌شود.', 'Adjust the filters or issue an invoice to populate this list.')} />
              </div>
            )}
          </div>
        ) : null}

        {/* ── Collections ── */}
        {tab === 'aging' ? (
          <div className="mt-4 grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
            <div>
              <h3 className="text-[13.5px] font-extrabold">{bi('گروه‌های سنی مطالبات', 'Receivable aging')}</h3>
              <p className="mt-1 text-[11.5px] text-white/40">{bi('روزهای گذشته از سررسید، فقط فاکتورهای رسمی', 'Days past the due date, official invoices only')}</p>
              <ul className="mt-3 space-y-2">
                {buckets.map((b) => (
                  <li key={b.key} className="surface-soft p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-semibold">{b.label}</span>
                      <span className="display-num text-[12px] font-bold text-danger">{formatCurrency(b.amount, locale)}</span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                      <div className="h-full rounded-full bg-danger" style={{ width: `${totals.overdue ? Math.round((b.amount / totals.overdue) * 100) : 0}%` }} />
                    </div>
                    <p className="mt-1.5 text-[10.5px] text-white/35">
                      {formatNumber(b.count, locale)} {bi('سند', 'documents')}
                    </p>
                  </li>
                ))}
              </ul>

              {soonDue.length ? (
                <div className="mt-3.5 rounded-2xl border border-warning/25 bg-warning/[0.05] p-3.5">
                  <p className="flex items-center gap-2 text-[12.5px] font-bold text-warning">
                    <CalendarClock size={14} /> {bi('نزدیک سررسید', 'Approaching due date')}
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {soonDue.map((i) => (
                      <li key={i.id} className="flex items-center justify-between gap-2 text-[11.5px]">
                        <span className="truncate text-white/60">{companyName(i.companyId)}</span>
                        <span className="display-num shrink-0">{formatCurrency(i.total, locale)} · {formatDate(i.dueAt, locale)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>

            <div>
              <h3 className="text-[13.5px] font-extrabold">{bi('پیگیری وصول', 'Collection follow-up')}</h3>
              <p className="mt-1 text-[11.5px] text-white/40">{bi('هر شرکت با فاکتور گذشته از سررسید، یک‌بار', 'One row per company with a past-due document')}</p>
              {(() => {
                const overdue = openReceivables(invoices).filter(isLateInvoice);
                const byCompany = new Map<string, Invoice[]>();
                overdue.forEach((i) => byCompany.set(i.companyId, [...(byCompany.get(i.companyId) ?? []), i]));
                if (!byCompany.size) {
                  return (
                    <div className="mt-3">
                      <EmptyState
                        icon={<CheckCircle2 size={22} />}
                        title={bi('فاکتور معوقی وجود ندارد', 'Nothing is past due')}
                        description={bi('همهٔ فاکتورهای رسمی تا سررسید خود باقی‌اند. یادآوری را برای نزدیک‌ترین سررسیدها استفاده کنید.', 'Every official invoice is still within its term. Use reminders for upcoming due dates.')}
                      />
                    </div>
                  );
                }
                return (
                  <ul className="mt-3 space-y-2.5">
                    {[...byCompany.entries()].map(([cid, list]) => {
                      const amount = list.reduce((s, i) => s + i.total, 0);
                      const oldest = list.reduce((m, i) => (i.dueAt < m.dueAt ? i : m), list[0]);
                      const days = Math.max(0, Math.floor((Date.now() - new Date(oldest.dueAt).getTime()) / 864e5));
                      return (
                        <li key={cid} className="surface-soft p-3.5">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="truncate text-[12.5px] font-bold">{companyName(cid)}</p>
                              <p className="mt-0.5 text-[10.5px] text-white/40">
                                {formatNumber(list.length, locale)} {bi('فاکتور باز', 'open invoices')} · {bi('سررسید', 'due')} {formatDate(oldest.dueAt, locale)}
                              </p>
                            </div>
                            <div className="text-end">
                              <p className="display-num text-[13px] font-extrabold text-danger">{formatCurrency(amount, locale)}</p>
                              <Badge tone={days > 30 ? 'danger' : 'warning'}>{bi(`${toPersianDigits(days)} روز تأخیر`, `${days} days late`)}</Badge>
                            </div>
                          </div>
                          <div className="mt-2.5 flex flex-wrap items-center gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={!canIssue}
                              onClick={() => {
                                db.notify('buyer', {
                                  kind: 'invoice',
                                  titleFa: bi('یادآوری سررسید فاکتور', 'Invoice due reminder'),
                                  bodyFa: bi(
                                    `${amount.toLocaleString('fa-IR')} تومان برای ${formatNumber(list.length, locale)} فاکتور گذشته از سررسید.`,
                                    `${amount.toLocaleString('en-US')} Toman across ${list.length} past-due invoices.`
                                  ),
                                  link: '/app/invoices',
                                  tone: 'warning'
                                });
                                toast(bi(`یادآوری برای ${companyName(cid)} ارسال شد`, `Reminder queued for ${companyName(cid)}`), 'success');
                              }}
                            >
                              <BellRing size={13} /> {bi('یادآوری', 'Remind')}
                            </Button>
                            <Link to={`/ops/customers/${cid}`}>
                              <Button size="sm" variant="ghost">
                                {bi('پروندهٔ مشتری', 'Customer file')} <ArrowLeft size={13} />
                              </Button>
                            </Link>
                            <Link to="/ops/finance" onClick={() => setDetail(oldest)} className="text-[11px] font-semibold text-primary hover:underline">
                              {bi('مشاهدهٔ قدیمی‌ترین سند', 'Open oldest document')}
                            </Link>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                );
              })()}
            </div>
          </div>
        ) : null}

        {/* ── Credit ── */}
        {tab === 'credit' ? (
          <div className="mt-4 grid gap-3.5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <div>
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h3 className="text-[13.5px] font-extrabold">{bi('اعتبار شرکت‌ها', 'Company credit')}</h3>
                  <p className="mt-1 text-[11.5px] text-white/40">{bi('سقف، مصرف و باقی‌ماندهٔ هر حساب', 'Limit, usage and remaining balance')}</p>
                </div>
                {!canCredit ? (
                  <Badge tone="muted">
                    <ShieldCheck size={11} /> {bi('تغییرات با دسترسی مدیریت اعتبار', 'Changes need credit.manage')}
                  </Badge>
                ) : null}
              </div>
              <ul className="mt-3 space-y-2.5">
                {[...db.companies]
                  .sort((a, b) => b.creditUsed - a.creditUsed)
                  .map((c) => {
                    const ratio = c.creditLimit ? c.creditUsed / c.creditLimit : 0;
                    const available = c.creditLimit - c.creditUsed;
                    return (
                      <li key={c.id} className="surface-soft p-3.5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-[12.5px] font-bold">{c.name}</p>
                            <p className="mt-0.5 text-[10.5px] text-white/40">
                              <Building2 size={10} className="inline" /> {c.city} · {bi('مهلت پرداخت', 'terms')} {toPersianDigits(c.paymentTermsDays)} {bi('روز', 'days')}
                            </p>
                          </div>
                          <Badge tone={ratio > 0.85 ? 'danger' : ratio > 0.6 ? 'warning' : 'primary'}>
                            {bi(`${toPersianDigits(Math.round(ratio * 100))}٪ مصرف`, `${Math.round(ratio * 100)}% used`)}
                          </Badge>
                        </div>
                        <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-white/[0.07]">
                          <div className={cn('h-full rounded-full', ratio > 0.85 ? 'bg-danger' : ratio > 0.6 ? 'bg-warning' : 'bg-primary')} style={{ width: `${Math.min(100, Math.round(ratio * 100))}%` }} />
                        </div>
                        <div className="mt-2.5 grid grid-cols-3 gap-2 text-[11px]">
                          {[
                            [bi('سقف', 'Limit'), c.creditLimit, ''],
                            [bi('درگیر', 'In use'), c.creditUsed, 'text-warning'],
                            [bi('آزاد', 'Available'), available, available < 0 ? 'text-danger' : 'text-primary']
                          ].map(([label, amount, tone]) => (
                            <div key={String(label)} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-2">
                              <p className="text-[10px] text-white/40">{label}</p>
                              <p className={cn('display-num mt-0.5 font-bold', tone)}>{formatCurrency(Number(amount), locale)}</p>
                            </div>
                          ))}
                        </div>
                        <p className="mt-2 text-[10.5px] text-white/35">
                          {bi('اعتبار تا', 'Valid until')} {formatDate(c.creditExpiresAt, locale)}
                        </p>
                        {canCredit ? (
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            <Button size="sm" variant="outline" onClick={() => { setAdjustFor(c.id); setAdjKind('limit'); setAdjAmount(String(c.creditLimit)); setAdjNote(''); }}>
                              <Coins size={13} /> {bi('تنظیم اعتبار', 'Adjust credit')}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                db.grantCreditApproval(c.id);
                                toast(bi(`سقف ${c.name} افزایش یافت`, `${c.name} limit raised`), 'success');
                              }}
                            >
                              <ShieldCheck size={13} /> {bi('تأیید و افزایش سقف', 'Approve and raise')}
                            </Button>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
              </ul>
            </div>

            <div>
              <h3 className="text-[13.5px] font-extrabold">{bi('دفتر گردش اعتبار', 'Credit ledger')}</h3>
              <div className="relative mt-2">
                <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/30" />
                <Input value={ledgerQ} onChange={(e) => setLedgerQ(e.target.value)} placeholder={bi('جستجو در یادداشت، شرکت، نوع', 'Search note, company, kind')} className="ps-9" />
              </div>
              {ledger.length ? (
                <ul className="mt-3 space-y-2">
                  {ledger.map((e) => {
                    const actor = userById(db, e.actorId);
                    const positive = e.amount >= 0;
                    return (
                      <li key={e.id} className="surface-soft flex items-start justify-between gap-3 p-3">
                        <div className="min-w-0">
                          <p className="truncate text-[12px] font-semibold">{e.note}</p>
                          <p className="mt-0.5 text-[10.5px] text-white/40">
                            {companyName(e.companyId)} · {kindLabel(e.kind)} · {formatDate(e.at, locale)}
                          </p>
                          <p className="mt-0.5 text-[10px] text-white/30">
                            {bi('ثبت‌کننده', 'by')} {actor ? actor.nameFa : bi('سامانه', 'system')}
                          </p>
                        </div>
                        <div className="shrink-0 text-end">
                          <p className={cn('display-num text-[12.5px] font-bold', positive ? 'text-success' : 'text-danger')}>
                            {positive ? '+' : '−'}
                            {formatCurrency(Math.abs(e.amount), locale)}
                          </p>
                          <p className="display-num text-[10px] text-white/30">{bi('مانده', 'after')} {formatCurrency(e.balanceAfter, locale)}</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="mt-3">
                  <EmptyState icon={<Wallet size={22} />} title={bi('گردشی ثبت نشده', 'No movements')} description={bi('با ثبت پرداخت یا تنظیم سقف، دفتر پر می‌شود.', 'Payments and limit changes write to this ledger.')} />
                </div>
              )}
            </div>
          </div>
        ) : null}

        {/* ── Margin ── */}
        {tab === 'margin' ? (
          <div className="mt-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 className="text-[13.5px] font-extrabold">{bi('حاشیهٔ سود محصولات', 'Product margin')}</h3>
                <p className="mt-1 text-[11.5px] text-white/40">
                  {bi('مبلغ فروش واقعی هر قلم در برابر نرخ تمام‌شدهٔ آن', 'Realised line value against unit cost')}
                </p>
              </div>
              <Badge tone="muted">{bi('اقلام قیمت‌استعلامی بدون نرخ تمام‌شده محاسبه نمی‌شوند', 'Price-on-request items have no stored cost')}</Badge>
            </div>

            {margins.length ? (
              <div className="mt-3 grid gap-3.5 lg:grid-cols-2">
                {[
                  { title: bi('بیشترین سود', 'Top earners'), rows: margins.slice(0, 6) },
                  { title: bi('کمترین سود', 'Weakest earners'), rows: [...margins].reverse().slice(0, 6) }
                ].map((block) => (
                  <div key={block.title} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                    <p className="text-[12.5px] font-bold">{block.title}</p>
                    <ul className="mt-2.5 space-y-2">
                      {block.rows.map((m) => (
                        <li key={m.code} className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-[12px] font-semibold">{m.name}</p>
                            <p className="mt-0.5 text-[10px] text-white/35">
                              <span className="font-mono">{m.code}</span> · {formatNumber(m.qty, locale)} {bi('واحد', 'units')}
                            </p>
                          </div>
                          <div className="shrink-0 text-end">
                            <p className="display-num text-[12px] font-bold text-primary">{formatCurrency(m.margin, locale)}</p>
                            <p className="display-num text-[10px] text-white/40">{toPersianDigits(m.pct.toFixed(1))}٪ {bi('حاشیه', 'margin')}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                <div className="lg:col-span-2">
                  <div className="h-[240px] w-full" dir="ltr">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={margins.slice(0, 8).map((m) => ({ name: m.code, margin: Math.round(m.margin / 1_000_000), pct: Math.round(m.pct) }))} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.3)" vertical={false} />
                        <XAxis dataKey="name" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
                        <Tooltip cursor={{ fill: 'rgb(var(--primary) / 0.08)' }} contentStyle={TIP} formatter={(v) => [`${v} م.ت`, bi('سود', 'Margin')]} />
                        <Bar dataKey="margin" name={bi('سود', 'Margin')} radius={[8, 8, 0, 0]} fill="rgb(var(--primary))" maxBarSize={44} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-3">
                <EmptyState icon={<Percent size={22} />} title={bi('داده‌ای برای محاسبهٔ سود نیست', 'No costed sales lines yet')} />
              </div>
            )}
          </div>
        ) : null}
      </Card>

      {/* ── Trend charts ── */}
      {can(role, 'analytics.view') ? (
        <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-extrabold">{bi('درآمد و تحویل، ماهانه', 'Revenue and deliveries')}</h2>
                <p className="mt-1 text-[11.5px] text-white/40">{bi('میلیون تومان', 'Million Toman')}</p>
              </div>
              <Badge tone="deep">
                <TrendingUp size={11} /> {bi('۶ ماه', '6 months')}
              </Badge>
            </div>
            <div className="mt-2 h-[250px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenueSeries} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="finRevenue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="rgb(var(--primary))" stopOpacity={0.5} />
                      <stop offset="100%" stopColor="rgb(var(--primary))" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="finDelivered" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="rgb(var(--steel))" stopOpacity={0.4} />
                      <stop offset="100%" stopColor="rgb(var(--steel))" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.35)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} width={46} />
                  <Tooltip contentStyle={TIP} formatter={(v) => [`${v} م.ت`, '']} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                  <Area type="monotone" dataKey="revenue" name={bi('درآمد', 'Revenue')} stroke="rgb(var(--primary))" strokeWidth={2.2} fill="url(#finRevenue)" />
                  <Area type="monotone" dataKey="delivered" name={bi('تحویل‌شده', 'Delivered')} stroke="rgb(var(--steel))" strokeWidth={1.8} fill="url(#finDelivered)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('صادرشده در برابر وصول‌شده', 'Invoiced vs collected')}</h2>
            <p className="mt-1 text-[11.5px] text-white/40">{bi('هر ستون یک ماه؛ بخش روشن وصول‌شده است', 'One column per month; the lit part is collected')}</p>
            {invoiceVsPaid.length ? (
              <div className="mt-2 h-[250px] w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={invoiceVsPaid} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.3)" vertical={false} />
                    <XAxis dataKey="month" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
                    <Tooltip cursor={{ fill: 'rgb(var(--primary) / 0.08)' }} contentStyle={TIP} formatter={(v) => [`${v} م.ت`, '']} />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="paid" name={bi('وصول‌شده', 'Collected')} stackId="inv" fill="rgb(var(--primary))" maxBarSize={40} />
                    <Bar dataKey="open" name={bi('وصول‌نیافته', 'Outstanding')} stackId="inv" fill="rgb(var(--steel))" radius={[8, 8, 0, 0]} maxBarSize={40} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="mt-4">
                <EmptyState icon={<FileText size={20} />} title={bi('فاکتور رسمی صادر نشده', 'No official invoices yet')} />
              </div>
            )}
          </Card>
        </div>
      ) : null}

      {/* ── Pay modal ── */}
      <Modal
        open={!!payFor}
        onClose={() => setPayFor(null)}
        title={bi('ثبت پرداخت فاکتور', 'Record a payment')}
        description={payFor ? bi(`${payFor.id} — ${companyName(payFor.companyId)} · ${formatCurrency(payFor.total, locale)}`, `${payFor.id} — ${formatCurrency(payFor.total, locale)}`) : undefined}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setPayFor(null)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Button
              size="sm"
              disabled={!payRef.trim()}
              onClick={() => {
                if (!payFor) return;
                db.payInvoice(payFor.id, payRef.trim());
                toast(bi(`فاکتور ${payFor.id} تسویه شد`, `${payFor.id} marked paid`), 'success');
                setPayFor(null);
              }}
            >
              {bi('تأیید تسویه', 'Confirm settlement')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label={bi('شمارهٔ ارجاع / سند پرداخت', 'Payment reference')} hint={bi('چک صیادی، حواله یا شمارهٔ کارت به کارت', 'Cheque, transfer or card reference')}>
            <Input data-autofocus value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder={bi('چک صیادی ۰۴۸', 'Cheque no.')} />
          </Field>
          {payFor ? (
            <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3 text-[11.5px] text-white/50">
              {bi('با تسویه، معادل مبلغ فاکتور از اعتبار درگیر شرکت آزاد می‌شود و در دفتر اعتبار ثبت می‌گردد.', 'Settling releases the invoice amount from company credit and writes to the credit ledger.')}
            </div>
          ) : null}
        </div>
      </Modal>

      {/* ── Invoice detail ── */}
      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail ? bi(`فاکتور ${detail.id}`, `Invoice ${detail.id}`) : undefined} description={detail ? bi(`${companyName(detail.companyId)} — سفارش ${detail.orderId}`, `${companyName(detail.companyId)} — order ${detail.orderId}`) : undefined} wide>
        {detail ? (
          <div>
            <div className="grid gap-2 sm:grid-cols-4">
              {[
                [bi('صدور', 'Issued'), formatDate(detail.issuedAt, locale)],
                [bi('سررسید', 'Due'), formatDate(detail.dueAt, locale)],
                [bi('وضعیت', 'Status'), statusLabel(detail.status)],
                [bi('ارجاع', 'Reference'), detail.paymentRef || bi('—', '—')]
              ].map(([label, value]) => (
                <div key={label} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                  <p className="text-[10.5px] text-white/40">{label}</p>
                  <p className="mt-1 text-[12px] font-semibold">{value}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 overflow-x-auto rounded-2xl border border-white/[0.07]">
              <table className="w-full min-w-[34rem] text-[12px]">
                <thead className="bg-white/[0.04] text-[11px] text-white/45">
                  <tr>
                    {[bi('کالا', 'Item'), bi('تعداد', 'Qty'), bi('قیمت واحد', 'Unit price'), bi('تخفیف', 'Discount'), bi('مبلغ', 'Amount')].map((h) => (
                      <th key={h} className="whitespace-nowrap px-3 py-2.5 text-start font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {detail.lines.map((l) => (
                    <tr key={l.code}>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold">{l.nameFa}</p>
                        <p className="font-mono text-[10.5px] text-white/35">{l.code}</p>
                      </td>
                      <td className="display-num px-3 py-2.5 whitespace-nowrap">
                        {formatNumber(l.qty, locale)} {l.unit}
                      </td>
                      <td className="display-num px-3 py-2.5 whitespace-nowrap">{formatCurrency(l.unitPrice, locale)}</td>
                      <td className="display-num px-3 py-2.5 whitespace-nowrap">{toPersianDigits(l.discountPct)}٪</td>
                      <td className="display-num px-3 py-2.5 font-bold whitespace-nowrap">{formatCurrency(lineTotal(l), locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-end gap-x-6 gap-y-1 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5 text-[12px]">
              <span className="text-white/50">
                {bi('خالص', 'Net')}: <span className="display-num font-semibold text-white">{formatCurrency(invoiceNet(detail), locale)}</span>
              </span>
              <span className="text-white/50">
                {bi('حمل', 'Shipping')}: <span className="display-num font-semibold text-white">{formatCurrency(detail.shipping, locale)}</span>
              </span>
              <span className="text-white/50">
                {bi('مالیات', 'VAT')}: <span className="display-num font-semibold text-white">{formatCurrency(detail.vat, locale)}</span>
              </span>
              <span className="text-white/70">
                {bi('جمع کل', 'Total')}: <span className="display-num font-extrabold text-primary">{formatCurrency(detail.total, locale)}</span>
              </span>
            </div>
            {detail.note ? <p className="mt-3 text-[11.5px] leading-6 text-white/40">{detail.note}</p> : null}
          </div>
        ) : null}
      </Modal>

      {/* ── Credit adjust ── */}
      <Modal
        open={!!adjustFor}
        onClose={() => setAdjustFor(null)}
        title={bi('تنظیم اعتبار', 'Adjust credit')}
        description={adjustFor ? companyName(adjustFor) : undefined}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setAdjustFor(null)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Button
              size="sm"
              disabled={!adjAmount.trim() || !canCredit}
              onClick={() => {
                if (!adjustFor) return;
                const amount = Number(adjAmount.replace(/[^\d.-]/g, ''));
                if (!Number.isFinite(amount) || amount === 0) {
                  toast(bi('مبلغ معتبر وارد کنید', 'Enter a valid amount'), 'error');
                  return;
                }
                db.adjustCredit(adjustFor, adjKind, amount, adjNote.trim() || KIND_FA[adjKind]);
                toast(bi('اعتبار به‌روز شد', 'Credit updated'), 'success');
                setAdjustFor(null);
              }}
            >
              {bi('ثبت در دفتر', 'Write to ledger')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label={bi('نوع حرکت', 'Movement kind')}>
            <Select value={adjKind} onChange={(e) => setAdjKind(e.target.value as CreditKind)}>
              <option value="limit">{bi('تعیین سقف جدید', 'Set a new limit')}</option>
              <option value="usage">{bi('افزایش مصرف', 'Raise usage')}</option>
              <option value="release">{bi('آزادسازی از مصرف', 'Release from usage')}</option>
              <option value="adjust">{bi('تنظیم نسبی سقف', 'Relative limit change')}</option>
              <option value="expiry">{bi('ثبت انقضا', 'Record expiry')}</option>
            </Select>
          </Field>
          <Field
            label={bi('مبلغ (تومان)', 'Amount (Toman)')}
            hint={adjKind === 'adjust' ? bi('عدد مثبت سقف را بالا و منفی آن را پایین می‌برد.', 'Positive raises the limit, negative lowers it.') : bi('برای «تعیین سقف»، رقم نهایی را وارد کنید.', 'For a new limit, enter the final figure.')}
          >
            <Input data-autofocus value={adjAmount} onChange={(e) => setAdjAmount(e.target.value)} dir="ltr" inputMode="numeric" />
          </Field>
          <Field label={bi('یادداشت', 'Note')} hint={bi('یادداشت در دفتر اعتبار و گزارش فعالیت ثبت می‌شود.', 'The note is written to the credit ledger and audit trail.')}>
            <Input value={adjNote} onChange={(e) => setAdjNote(e.target.value)} placeholder={bi('مثلاً بررسی سابقهٔ پرداخت', 'e.g. payment history reviewed')} />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
