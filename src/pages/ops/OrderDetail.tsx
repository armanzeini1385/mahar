import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Link } from '@/components/ops-link';
import {
  ArrowRight,
  Banknote,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileText,
  MapPin,
  Package,
  PackageX,
  Phone,
  Printer,
  Receipt,
  ShieldCheck,
  Truck,
  Undo2,
  Wallet,
  Wrench,
  XCircle
} from 'lucide-react';
import { Avatar, Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Textarea } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { ROLE_LABEL_FA, can, companyById, currentUser, orderProgressFor, productByCode, stockState, userById } from '@/lib/mahar';
import { DELIVERY_METHODS, ORDER_FLOW, ORDER_STATUS_LABEL, RFQ_STATUS_LABEL, STATUS_LABEL, STATUS_TONE } from '@/data/mahar/catalog';
import { formatCurrency, formatDate, formatDateTime, formatNumber } from '@/lib/format';
import { relativeTime } from '@/lib/utils';
import { useBi, useLocale } from '@/lib/bi';
import type { OrderLine } from '@/types/mahar';

const TONE: Record<string, 'primary' | 'steel' | 'warning' | 'danger' | 'neutral' | 'muted' | 'deep'> = {
  draft: 'muted',
  pending: 'warning',
  confirmed: 'steel',
  picking: 'steel',
  loading: 'deep',
  shipped: 'primary',
  delivered: 'primary',
  cancelled: 'danger'
};

const SOURCE_FA: Record<string, string> = { catalog: 'سبد کاتالوگ', rfq: 'استعلام فنی', sales: 'سفارش فروش' };
const INVOICE_FA: Record<string, string> = { proforma: 'پیش‌نویس', issued: 'صادر شده', paid: 'تسویه شده', overdue: 'معوق', cancelled: 'لغوشده' };
const TIER_FA: Record<string, string> = { bronze: 'برنزی', silver: 'نقره‌ای', gold: 'طلایی', strategic: 'استراتژیک' };

const lineGross = (l: OrderLine) => l.qty * l.unitPrice;
const lineNet = (l: OrderLine) => Math.round(l.qty * l.unitPrice * (1 - l.discountPct / 100));

/** Reservation state derived from the stage the order actually reached. */
function reservationState(status: string): { fa: string; en: string; tone: 'ok' | 'warn' | 'danger' } {
  if (status === 'pending' || status === 'draft') return { fa: 'هنوز رزرو نشده', en: 'not reserved yet', tone: 'warn' };
  if (status === 'delivered') return { fa: 'از موجودی کسر شد', en: 'consumed from stock', tone: 'ok' };
  if (status === 'cancelled') return { fa: 'رزرو آزاد شد', en: 'reservation released', tone: 'danger' };
  return { fa: 'رزرو فعال در انبار', en: 'reserved for this order', tone: 'ok' };
}

export default function OpsOrderDetail() {
  const { id } = useParams<{ id: string }>();
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const toast = useUi((s) => s.toast);
  const { advanceOrder, setOrderStatus, cancelOrder, issueInvoice, payInvoice, adjustStock } = useMahar();

  const role = currentUser(db)?.role;
  const canAdvance = can(role, 'order.advance');
  const canCancel = can(role, 'order.cancel');
  const canInvoice = can(role, 'invoice.issue');
  const canCredit = can(role, 'credit.manage');
  const canStock = can(role, 'stock.adjust');
  const canCustomer = can(role, 'customer.view');
  const canInvoiceView = can(role, 'invoice.view');

  const order = db.orders.find((o) => o.id === id);
  const [advanceOpen, setAdvanceOpen] = useState(false);
  const [advanceNote, setAdvanceNote] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [payOpen, setPayOpen] = useState(false);
  const [payRef, setPayRef] = useState('');
  const [stockLine, setStockLine] = useState<{ code: string; delta: string; note: string } | null>(null);

  const invoice = useMemo(() => (order?.invoiceId ? db.invoices.find((i) => i.id === order.invoiceId) : undefined), [db.invoices, order]);
  const rfq = useMemo(() => (order?.rfqId ? db.rfqs.find((r) => r.id === order.rfqId) : undefined), [db.rfqs, order]);
  const audit = useMemo(() => db.auditLogs.filter((a) => a.entityId === order?.id), [db.auditLogs, order]);

  if (!order) {
    return (
      <div>
        <PageHeader eyebrow={bi('میز اجرا', 'Fulfilment desk')} title={bi('سفارش یافت نشد', 'Order not found')} />
        <EmptyState
          icon={<PackageX size={22} />}
          title={bi(`شناسهٔ ${id ?? '—'} در فهرست سفارش‌ها نیست`, `${id ?? '—'} is not in the order list`)}
          description={bi('ممکن است بازنویسی نمونهٔ نمایشی یا حذف شده باشد.', 'It may have been reset with the demo dataset.')}
          action={
            <Link to="/ops/orders">
              <Button size="sm">{bi('بازگشت به سفارش‌ها', 'Back to orders')}</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const company = companyById(db, order.companyId);
  const owner = userById(db, order.ownerId);
  const address = db.addresses.find((a) => a.id === order.addressId);
  const manager = company ? userById(db, company.managerId) : undefined;
  const flowIndex = ORDER_FLOW.indexOf(order.status);
  const closed = order.status === 'delivered' || order.status === 'cancelled';
  const nextStage = flowIndex >= 0 && flowIndex < ORDER_FLOW.length - 1 ? ORDER_FLOW[flowIndex + 1] : null;
  const { step, total } = orderProgressFor(order.status);
  const pct = order.status === 'cancelled' ? 100 : Math.round((step / total) * 100);
  const overdue = !closed && order.deliveryDate < new Date().toISOString();
  const daysToDelivery = Math.round((new Date(order.deliveryDate).getTime() - Date.now()) / 864e5);
  const reserved = reservationState(order.status);
  const creditFree = company ? Math.max(0, company.creditLimit - company.creditUsed) : 0;

  /* ── mutations ── */
  const runAdvance = () => {
    if (!canAdvance || !nextStage) return;
    const updated = advanceOrder(order.id, advanceNote.trim() || undefined);
    toast(
      updated ? bi(`${order.id} به «${ORDER_STATUS_LABEL[updated.status]}» منتقل شد`, `${order.id} moved to ${updated.status}`) : bi('مرحلهٔ بعدی وجود ندارد', 'No further stage'),
      updated ? 'success' : 'info'
    );
    setAdvanceNote('');
    setAdvanceOpen(false);
  };

  const runStatus = (next: string) => {
    if (next === order.status) return;
    if (next === 'cancelled') {
      setCancelReason('');
      setCancelOpen(true);
      return;
    }
    if (!canAdvance) return;
    setOrderStatus(order.id, next as typeof order.status);
    toast(bi(`وضعیت به «${ORDER_STATUS_LABEL[next]}» ثبت شد`, `status recorded as ${next}`), 'info');
  };

  const runCancel = () => {
    if (!canCancel || !cancelReason.trim()) return;
    cancelOrder(order.id, cancelReason.trim());
    toast(bi(`${order.id} با ثبت دلیل لغو شد`, `${order.id} cancelled with a reason`), 'info');
    setCancelReason('');
    setCancelOpen(false);
  };

  const runInvoice = () => {
    if (!canInvoice || order.invoiceId) return;
    const inv = issueInvoice(order.id);
    toast(inv ? bi(`فاکتور ${inv.id} صادر و به میز مالی فرستاده شد`, `Invoice ${inv.id} issued`) : bi('صدور فاکتور ممکن نشد', 'Invoice could not be issued'), inv ? 'success' : 'info');
  };

  const runPay = () => {
    if (!invoice || !payRef.trim()) return;
    payInvoice(invoice.id, payRef.trim());
    toast(bi(`تسویهٔ ${invoice.id} با شمارهٔ مرجع ثبت شد`, `Payment recorded for ${invoice.id}`), 'success');
    setPayRef('');
    setPayOpen(false);
  };

  const runStock = () => {
    if (!stockLine) return;
    const delta = Number(stockLine.delta);
    if (!delta) {
      toast(bi('مقدار تغییر موجودی لازم است', 'A stock delta is required'), 'info');
      return;
    }
    adjustStock(stockLine.code, delta, stockLine.note.trim() || bi('اصلاح دستی از پروندهٔ سفارش', 'manual correction from the order file'));
    toast(bi(`موجودی ${stockLine.code} به اندازهٔ ${delta > 0 ? '+' : ''}${delta} اصلاح شد`, `Stock ${stockLine.code} adjusted by ${delta}`), 'success');
    setStockLine(null);
  };

  const linesTotal = order.lines.reduce((s, l) => s + lineNet(l), 0);

  return (
    <div>
      <PageHeader
        eyebrow={
          <span className="flex flex-wrap items-center gap-2">
            <Link to="/ops/orders" className="inline-flex items-center gap-1 text-primary/80 hover:underline">
              <ArrowRight size={12} /> {bi('سفارش‌ها', 'Orders')}
            </Link>
            <span className="font-mono text-white/40">{order.id}</span>
            <Badge tone="muted">{SOURCE_FA[order.source] ?? order.source}</Badge>
            <Badge tone={TONE[order.status] ?? 'neutral'}>{ORDER_STATUS_LABEL[order.status]}</Badge>
          </span>
        }
        title={<span className="break-words">{company?.name ?? order.companyId}</span>}
        subtitle={bi(
          `ثبت ${formatDateTime(order.createdAt, locale)} · ${formatNumber(order.lines.length, locale)} قلم و ${formatNumber(order.lines.reduce((s, l) => s + l.qty, 0), locale)} واحد · مرحلهٔ ${formatNumber(Math.max(1, step), locale)} از ${formatNumber(total, locale)} · ${bi('مسئول', 'owner')}: ${owner?.nameFa ?? '—'}`,
          `placed ${formatDateTime(order.createdAt, locale)} · ${order.lines.length} lines / ${order.lines.reduce((s, l) => s + l.qty, 0)} units · stage ${Math.max(1, step)} of ${total} · owner ${owner?.nameFa ?? '—'}`
        )}
        actions={
          <>
            <span className="display-num text-[15px] font-extrabold text-primary">{formatCurrency(order.total, locale)}</span>
            <Button
              size="sm"
              onClick={() => setAdvanceOpen(true)}
              disabled={!canAdvance || !nextStage}
              title={!canAdvance ? bi('نقش شما مجوز جابه‌جایی مرحله ندارد', 'Your role cannot advance orders') : !nextStage ? bi('سفارش به مرحلهٔ پایانی رسیده است', 'order already reached its final stage') : undefined}
            >
              <Truck size={15} /> {bi('انتقال به مرحلهٔ بعد', 'Advance stage')}
            </Button>
            <Select
              value={order.status}
              onChange={(e) => runStatus(e.target.value)}
              disabled={!canAdvance && !canCancel}
              title={!canAdvance ? bi('مجوز تغییر وضعیت ندارید', 'No status rights') : undefined}
              className="!w-40 !py-2 text-[12px]"
              aria-label={bi('تغییر مستقیم وضعیت', 'Direct status')}
            >
              {[...ORDER_FLOW, ...(canCancel || order.status === 'cancelled' ? ['cancelled'] : [])].map((s) => (
                <option key={s} value={s}>
                  {ORDER_STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
            <Button variant="outline" size="sm" onClick={runInvoice} disabled={!canInvoice || !!order.invoiceId} title={order.invoiceId ? bi('فاکتور صادر شده است', 'invoice already issued') : !canInvoice ? bi('صدور فاکتور با واحد مالی است', 'invoicing belongs to finance') : undefined}>
              <Receipt size={15} /> {bi('صدور فاکتور', 'Issue invoice')}
            </Button>
            <Button variant="danger" size="sm" onClick={() => { setCancelReason(''); setCancelOpen(true); }} disabled={!canCancel || closed} title={!canCancel ? bi('لغو فقط برای مدیر عملیات و مدیر ارشد', 'only operations and the director may cancel') : closed ? bi('سفارش بسته شده است', 'order already closed') : undefined}>
              <XCircle size={15} /> {bi('لغو', 'Cancel')}
            </Button>
            <Button variant="outline" size="sm" className="no-print" onClick={() => window.print()}>
              <Printer size={15} /> {bi('چاپ حواله', 'Print')}
            </Button>
          </>
        }
      />

      {/* gate summary */}
      {!canAdvance || !canInvoice || !canStock ? (
        <div className="mb-3.5 flex flex-wrap items-center gap-2 rounded-2xl border border-warning/25 bg-warning/[0.06] px-3.5 py-2.5 text-[11.5px] text-white/60">
          <ShieldCheck size={14} className="text-warning" />
          <span className="font-bold">{bi('دسترسی نقش شما', 'Your role scope')}:</span>
          <span>{bi('جابه‌جایی مرحله', 'advance')} — {canAdvance ? bi('مجاز', 'allowed') : bi('مسدود', 'blocked')}</span>
          <span>·</span>
          <span>{bi('صدور فاکتور', 'invoice')} — {canInvoice ? bi('مجاز', 'allowed') : bi('مسدود', 'blocked')}</span>
          <span>·</span>
          <span>{bi('اصلاح موجودی', 'stock')} — {canStock ? bi('مجاز', 'allowed') : bi('مسدود', 'blocked')}</span>
          <span className="text-white/35">{bi('کنترل‌های غیرمجاز در همین صفحه غیرفعال‌اند.', 'unauthorised controls stay disabled here.')}</span>
        </div>
      ) : null}

      {/* printable packing slip */}
      <div className="print-only">
        <h1 className="text-[18px] font-extrabold">{bi(`حوالهٔ انبار — سفارش ${order.id}`, `Warehouse delivery note — order ${order.id}`)}</h1>
        <p className="mt-1 text-[11px]">
          {company?.name ?? order.companyId} · {formatDateTime(new Date().toISOString(), locale)} · {bi('تحویل', 'delivery')} {formatDate(order.deliveryDate, locale)}
        </p>
        <table className="mt-3 w-full border-collapse text-[10.5px]">
          <thead>
            <tr>
              {[bi('کد', 'code'), bi('کالا', 'item'), bi('تعداد', 'qty'), bi('واحد', 'unit'), bi('جمع', 'line total')].map((h) => (
                <th key={h} className="border border-black/25 px-2 py-1 text-start">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {order.lines.map((l) => (
              <tr key={l.code}>
                <td className="border border-black/25 px-2 py-1">{l.code}</td>
                <td className="border border-black/25 px-2 py-1">{l.nameFa}</td>
                <td className="border border-black/25 px-2 py-1">{l.qty}</td>
                <td className="border border-black/25 px-2 py-1">{l.unit}</td>
                <td className="border border-black/25 px-2 py-1">{lineNet(l).toLocaleString('en-US')}</td>
              </tr>
            ))}
            <tr>
              <td className="border border-black/25 px-2 py-1" colSpan={4}>
                {bi('جمع کل', 'grand total')}
              </td>
              <td className="border border-black/25 px-2 py-1 font-bold">{order.total.toLocaleString('en-US')}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1.55fr)_20rem]">
        <div className="min-w-0 space-y-3.5">
          {/* ── stepper + events ── */}
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h2 className="text-[15px] font-extrabold">{bi('مسیر اجرای سفارش', 'Fulfilment path')}</h2>
              <p className="text-[11.5px] text-white/40">
                {bi('مرحلهٔ ', 'stage ')}
                <span className="display-num font-bold text-white/75">{formatNumber(Math.max(1, step), locale)}</span> / {formatNumber(total, locale)}
              </p>
            </div>
            <ol className="mt-3.5 flex flex-wrap gap-2">
              {ORDER_FLOW.map((s, i) => {
                const done = flowIndex >= 0 ? i < flowIndex : false;
                const current = order.status === s;
                return (
                  <li
                    key={s}
                    className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11.5px] font-semibold ${
                      current
                        ? 'border-primary/45 bg-primary/15 text-primary'
                        : done
                          ? 'border-white/10 bg-white/[0.05] text-white/60'
                          : 'border-white/10 bg-transparent text-white/30'
                    }`}
                  >
                    <span className={`inline-flex size-4 items-center justify-center rounded-full text-[9px] ${done || current ? 'bg-primary/25 text-primary' : 'bg-white/[0.06]'}`}>{i + 1}</span>
                    {ORDER_STATUS_LABEL[s]}
                    {done ? <CheckCircle2 size={12} /> : null}
                  </li>
                );
              })}
            </ol>
            {order.status === 'cancelled' ? (
              <p className="mt-3 flex items-center gap-1.5 rounded-2xl border border-danger/25 bg-danger/[0.06] px-3 py-2 text-[11.5px] text-danger">
                <PackageX size={14} /> {bi('سفارش لغو شده است؛ رزرو موجودی آزاد شد و در صورت پرداخت اعتباری، اعتبار برگشت داده می‌شود.', 'cancelled — reservations released and any credit spend returned.')}
              </p>
            ) : null}

            <div className="divider my-4" />
            <h3 className="text-[12.5px] font-extrabold">{bi('رویدادهای ثبت‌شده', 'Recorded events')}</h3>
            {order.events.length ? (
              <ol className="mt-3 space-y-3.5">
                {[...order.events].reverse().map((e, i, arr) => {
                  const actor = userById(db, e.actor);
                  return (
                    <li key={`${e.at}-${i}`} className="relative ps-7">
                      {i < arr.length - 1 ? <span className="absolute inset-y-0 start-[6px] w-px bg-white/10" /> : null}
                      <span className={`absolute start-0 top-1 size-3 rounded-full border-2 ${i === 0 ? 'border-primary bg-primary/30' : 'border-white/20 bg-white/[0.06]'}`} />
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[12.5px] font-bold">{ORDER_STATUS_LABEL[e.status] ?? e.status}</p>
                        <span className="text-[10.5px] text-white/35">{formatDateTime(e.at, locale)}</span>
                        <span className="chip text-[10px]">
                          {actor ? `${actor.nameFa} · ${ROLE_LABEL_FA[actor.role] ?? ''}` : bi('سامانه', 'system')}
                        </span>
                      </div>
                      {e.note ? <p className="mt-1 text-[11.5px] leading-6 text-white/50">{e.note}</p> : null}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="mt-2 text-[11.5px] text-white/40">{bi('رویدادی ثبت نشده است.', 'No events recorded.')}</p>
            )}
          </Card>

          {/* ── lines ── */}
          <Card className="p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
                  <Package size={16} className="text-primary" /> {bi('اقلام سفارش', 'Order lines')}
                </h2>
                <p className="mt-1 text-[11.5px] text-white/40">{bi('قیمت واحد همان ثبت‌شده در زمان خرید است، نه قیمت امروز کاتالوگ', 'Unit prices are frozen at purchase time, not today’s catalog price')}</p>
              </div>
              <Badge tone="neutral">{formatNumber(order.lines.length, locale)} {bi('قلم', 'lines')}</Badge>
            </div>
            <div className="rail">
              <table className="w-full min-w-[820px] text-[12px]">
                <thead>
                  <tr className="text-[10.5px] uppercase tracking-wider text-white/35">
                    <th className="py-1 pe-3 text-start font-medium">{bi('نام کالا', 'Item')}</th>
                    <th className="py-1 pe-3 text-start font-medium">{bi('کد', 'Code')}</th>
                    <th className="py-1 pe-3 text-start font-medium">{bi('تعداد', 'Qty')}</th>
                    <th className="py-1 pe-3 text-start font-medium">{bi('واحد', 'Unit')}</th>
                    <th className="py-1 pe-3 text-start font-medium">{bi('قیمت واحد', 'Unit price')}</th>
                    <th className="py-1 pe-3 text-start font-medium">{bi('تخفیف ٪', 'Disc %')}</th>
                    <th className="py-1 text-start font-medium">{bi('جمع خط', 'Line total')}</th>
                  </tr>
                </thead>
                <tbody>
                  {order.lines.map((l) => {
                    const p = productByCode(db, l.code);
                    const drift = p && p.price > 0 && l.unitPrice !== p.price;
                    return (
                      <tr key={l.code} className="border-t border-white/[0.06] align-top">
                        <td className="py-2.5 pe-3">
                          <span className="block font-semibold">{l.nameFa}</span>
                          {p ? <span className="text-[10px] text-white/35">{STATUS_LABEL[p.status]}</span> : <span className="text-[10px] text-danger">{bi('کد از کاتالوگ حذف شده', 'code no longer in catalog')}</span>}
                        </td>
                        <td className="py-2.5 pe-3 font-mono text-[11px] text-primary">{l.code}</td>
                        <td className="display-num py-2.5 pe-3 font-bold">{formatNumber(l.qty, locale)}</td>
                        <td className="py-2.5 pe-3 text-white/50">{l.unit}</td>
                        <td className="display-num py-2.5 pe-3 whitespace-nowrap">{formatCurrency(l.unitPrice, locale)}</td>
                        <td className="display-num py-2.5 pe-3">{l.discountPct ? `${formatNumber(l.discountPct, locale)}٪` : '—'}</td>
                        <td className="py-2.5">
                          <span className="display-num block font-bold">{formatCurrency(lineNet(l), locale)}</span>
                          {l.discountPct ? <span className="text-[10px] text-danger">−{formatCurrency(lineGross(l) - lineNet(l), locale)}</span> : null}
                          {drift && p ? (
                            <span className="mt-0.5 block text-[10px] text-white/30">
                              {bi('قیمت امروز', 'today')}: {formatCurrency(p.price, locale)}
                            </span>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-white/10">
                    <td colSpan={6} className="py-2.5 pe-3 text-[11.5px] text-white/45">
                      {bi('جمع خالص خطوط', 'sum of line nets')}
                    </td>
                    <td className="display-num py-2.5 font-extrabold">{formatCurrency(linesTotal, locale)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            {/* no store action exists to edit order lines — surfaced honestly instead of faked */}
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
              <ClipboardList size={14} className="text-white/40" />
              <p className="min-w-0 flex-1 text-[11.5px] leading-6 text-white/50">
                {bi(
                  'فروشگاه ویرایش خطوط سفارش را پشتیبانی نمی‌کند؛ پس از تأیید، اقلام ثابت است. برای تغییر تعداد یا افزودن قلم، پیش‌فاکتور استعلام را بازنویسی و دوباره تبدیل کنید.',
                  'The store exposes no order-line editing: lines are fixed after confirmation. To change quantities, revise the RFQ quote and convert again.'
                )}
              </p>
              {rfq ? (
                <Link to={`/ops/rfq/${rfq.id}`}>
                  <Button size="sm" variant="outline">
                    {bi('ویرایش پیش‌فاکتور استعلام', 'Edit the RFQ quote')}
                  </Button>
                </Link>
              ) : (
                <Button size="sm" variant="outline" disabled title={bi('این سفارش از استعلام نیامده؛ مسیر اصلاح از طریق ثبت استعلام جدید است', 'this order has no RFQ — raise a new request instead')}>
                  {bi('ویرایش پیش‌فاکتور', 'Edit quote')}
                </Button>
              )}
            </div>
          </Card>

          {/* ── money + delivery ── */}
          <div className="grid gap-3.5 md:grid-cols-2">
            <Card className="p-4 sm:p-5">
              <h2 className="text-[15px] font-extrabold">{bi('جمع‌بندی مالی', 'Money recap')}</h2>
              <dl className="mt-3 space-y-2 text-[12px]">
                {[
                  { k: bi('جمع ناخالص', 'Subtotal'), v: order.subtotal, cls: '' },
                  { k: bi('تخفیف‌ها', 'Discount'), v: -order.discount, cls: 'text-danger' },
                  { k: bi('حمل', 'Shipping'), v: order.shipping, cls: '' },
                  { k: `${bi('مالیات', 'VAT')} ${formatNumber(Math.round((invoice?.vatRate ?? db.settings.vatRate) * 100), locale)}٪`, v: order.vat, cls: '' },
                  { k: bi('جمع کل', 'Total'), v: order.total, cls: 'text-primary font-extrabold' }
                ].map((r) => (
                  <div key={r.k} className={`flex items-center justify-between gap-3 border-b border-white/[0.05] pb-2 last:border-0 ${r.cls}`}>
                    <dt className="text-white/50">{r.k}</dt>
                    <dd className="display-num font-semibold">{r.v < 0 ? '−' : ''}{formatCurrency(Math.abs(r.v), locale)}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 text-[10.5px] text-white/35">
                {bi(`نرخ مالیات پلتفرم ${formatNumber(Math.round(db.settings.vatRate * 100), locale)}٪ و آستانهٔ ارسال رایگان ${formatCurrency(db.settings.freeShippingFrom, locale)} است.`, `platform VAT is ${Math.round(db.settings.vatRate * 100)}% and free shipping starts at ${db.settings.freeShippingFrom.toLocaleString('en-US')} toman.`)}
              </p>
              {order.paidWithCredit ? (
                <p className="mt-2 flex items-center gap-1.5 rounded-2xl border border-steel/30 bg-steel/10 px-3 py-2 text-[11.5px] text-steel">
                  <Wallet size={14} /> {bi('این سفارش با اعتبار شرکت پرداخت شده است.', 'settled against the company credit line.')}
                </p>
              ) : null}
            </Card>

            <Card className="p-4 sm:p-5">
              <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
                <MapPin size={16} className="text-primary" /> {bi('تحویل و حمل', 'Delivery')}
              </h2>
              {address ? (
                <div className="mt-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3 text-[11.5px] leading-6">
                  <p className="font-bold">{address.label}</p>
                  <p className="text-white/55">
                    {address.street}، {address.city}
                  </p>
                  <p className="mt-1 text-white/55">
                    {bi('تحویل‌گیرنده', 'receiver')}: {address.receiver} · <span dir="ltr">{address.receiverPhone}</span>
                  </p>
                  <p className="text-white/35" dir="ltr">
                    {bi('کدپستی', 'postal')}: {address.postalCode}
                  </p>
                  {address.notes ? <p className="mt-1 text-[10.5px] text-warning">{address.notes}</p> : null}
                </div>
              ) : (
                <p className="mt-3 rounded-2xl border border-warning/25 bg-warning/[0.06] p-3 text-[11.5px] text-warning">
                  {bi('نشانی این سفارش در دفترچهٔ نشانی‌ها نیست؛ با مشتری هماهنگ کنید.', 'the order address is missing from the address book — confirm with the client.')}
                </p>
              )}
              <ul className="mt-3 space-y-2 text-[11.5px]">
                {[
                  { k: bi('موعد تحویل', 'Promised date'), v: `${formatDate(order.deliveryDate, locale)} (${daysToDelivery >= 0 ? bi(`${formatNumber(daysToDelivery, locale)} روز مانده`, `${daysToDelivery}d left`) : bi(`${formatNumber(Math.abs(daysToDelivery), locale)} روز گذشته`, `${Math.abs(daysToDelivery)}d late`)})`, danger: overdue },
                  { k: bi('روش حمل', 'Carrier'), v: order.carrier || bi('هماهنگ نشده', 'not arranged') },
                  { k: bi('کد رهگیری', 'Tracking'), v: order.trackingCode || bi('صادر نشده', 'not issued') },
                  { k: bi('یادداشت سفارش', 'Order note'), v: order.note || '—' }
                ].map((r) => (
                  <li key={r.k} className="flex items-start justify-between gap-3 border-b border-white/[0.05] pb-2 last:border-0">
                    <span className="shrink-0 text-white/45">{r.k}</span>
                    <span className={`min-w-0 text-end font-semibold ${r.danger ? 'text-danger' : 'text-white/75'}`} dir={r.k === bi('کد رهگیری', 'Tracking') ? 'ltr' : undefined}>
                      {r.v}
                    </span>
                  </li>
                ))}
              </ul>
              {order.status !== 'shipped' && order.status !== 'delivered' ? (
                <p className="mt-2 text-[10.5px] text-white/35">
                  {bi('کد رهگیری و نام باربری هنگام ورود به مرحلهٔ «ارسال شد» به‌صورت خودکار ساخته می‌شود؛ ویرایش دستی ندارد.', 'tracking code and carrier are generated when the order enters "shipped"; the store offers no manual override.')}
                </p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                {DELIVERY_METHODS.slice(0, 2).map((m) => (
                  <span key={m} className="chip text-[10.5px]">
                    <Truck size={11} /> {m}
                  </span>
                ))}
              </div>
            </Card>
          </div>

          {/* ── payment / invoice ── */}
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
                <Banknote size={16} className="text-primary" /> {bi('پرداخت، فاکتور و اعتبار', 'Payment, invoice & credit')}
              </h2>
              <Link to="/ops/finance" className="text-[11.5px] font-semibold text-primary hover:underline">
                {bi('میز مالی', 'Finance desk')}
              </Link>
            </div>
            {invoice ? (
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { k: bi('فاکتور', 'Invoice'), v: invoice.id, mono: true },
                  { k: bi('وضعیت', 'Status'), v: INVOICE_FA[invoice.status] ?? invoice.status },
                  { k: bi('سررسید پرداخت', 'Due'), v: formatDate(invoice.dueAt, locale) },
                  { k: bi('مرجع پرداخت', 'Payment ref'), v: invoice.paymentRef || bi('—', 'none') }
                ].map((r) => (
                  <div key={r.k} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2.5">
                    <p className="text-[10.5px] text-white/40">{r.k}</p>
                    <p className={`mt-0.5 text-[12px] font-bold ${r.mono ? 'font-mono text-primary' : ''}`} dir={r.mono ? 'ltr' : undefined}>
                      {r.v}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 rounded-2xl border border-warning/25 bg-warning/[0.06] p-3 text-[11.5px] text-warning">
                {bi('برای این سفارش فاکتوری صادر نشده است.', 'no invoice has been issued for this order.')}
              </p>
            )}
            {!canInvoiceView ? (
              <p className="mt-2 text-[11px] text-danger">{bi('نقش شما مجوز مشاهدهٔ جزئیات مالی را ندارد؛ جمع‌ها فقط برای هماهنگی اجرایی است.', 'your role cannot view finance detail; the figures above are operational only.')}</p>
            ) : null}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={runInvoice} disabled={!canInvoice || !!order.invoiceId} title={order.invoiceId ? bi('فاکتور صادر شده', 'already invoiced') : !canInvoice ? bi('صدور فاکتور با واحد مالی است', 'only finance can issue invoices') : undefined}>
                <Receipt size={13} /> {bi('صدور فاکتور', 'Issue invoice')}
              </Button>
              <Button
                size="sm"
                variant="steel"
                onClick={() => {
                  setPayRef('');
                  setPayOpen(true);
                }}
                disabled={!canCredit || !invoice || invoice.status === 'paid'}
                title={!invoice ? bi('ابتدا فاکتور را صادر کنید', 'issue the invoice first') : invoice.status === 'paid' ? bi('فاکتور تسویه شده است', 'invoice already settled') : !canCredit ? bi('تأیید پرداخت با واحد مالی است', 'settlement belongs to finance') : undefined}
              >
                <CheckCircle2 size={13} /> {bi('ثبت تسویه', 'Record payment')}
              </Button>
              {company ? (
                <span className="chip">
                  <Wallet size={12} /> {bi('اعتبار آزاد', 'free credit')}: {formatCurrency(creditFree, locale)}
                </span>
              ) : null}
              {company?.taxId ? (
                <span className="chip" dir="ltr">
                  {bi('کد ملیاتی', 'tax id')}: {company.taxId}
                </span>
              ) : null}
            </div>
            {order.status === 'delivered' && invoice && invoice.status !== 'paid' ? (
              <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-danger">
                <CalendarClock size={13} /> {bi('بار تحویل شده ولی فاکتور هنوز تسویه نشده — پیگیری مالی لازم است.', 'goods delivered but the invoice is unsettled — chase payment.')}
              </p>
            ) : null}
          </Card>

          {/* ── stock impact ── */}
          <Card className="p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-extrabold">{bi('اثر بر موجودی انبار', 'Stock impact')}</h2>
                <p className="mt-1 text-[11.5px] text-white/40">
                  {reserved.fa} · {bi('موجودی آزاد، پس از کسر رزرو همهٔ سفارش‌ها', 'free stock after all reservations')}
                </p>
              </div>
              <Link to="/ops/stock" className="text-[11.5px] font-semibold text-primary hover:underline">
                {bi('میز موجودی', 'Stock desk')}
              </Link>
            </div>
            <div className="rail">
              <table className="w-full min-w-[760px] text-[12px]">
                <thead>
                  <tr className="text-[10.5px] uppercase tracking-wider text-white/35">
                    <th className="py-1 pe-3 text-start font-medium">{bi('کالا', 'Item')}</th>
                    <th className="py-1 pe-3 text-start font-medium">{bi('مورد این سفارش', 'This order')}</th>
                    <th className="py-1 pe-3 text-start font-medium">{bi('موجودی', 'On hand')}</th>
                    <th className="py-1 pe-3 text-start font-medium">{bi('رزرو کل', 'Reserved')}</th>
                    <th className="py-1 pe-3 text-start font-medium">{bi('آزاد', 'Free')}</th>
                    <th className="py-1 pe-3 text-start font-medium">{bi('وضعیت', 'State')}</th>
                    <th className="py-1 text-start font-medium">{bi('تنظیم موجودی', 'Adjust')}</th>
                  </tr>
                </thead>
                <tbody>
                  {order.lines.map((l) => {
                    const p = productByCode(db, l.code);
                    const st = p ? stockState(p) : null;
                    const free = p ? p.stockQty - p.reservedQty : 0;
                    return (
                      <tr key={l.code} className="border-t border-white/[0.06]">
                        <td className="py-2.5 pe-3">
                          <span className="font-mono text-[11px] font-bold text-primary">{l.code}</span>
                          <span className="ms-2 text-white/70">{p?.nameFa ?? l.nameFa}</span>
                        </td>
                        <td className="display-num py-2.5 pe-3 font-bold">
                          {formatNumber(l.qty, locale)} <span className="text-[10px] font-normal text-white/35">{l.unit}</span>
                        </td>
                        <td className="display-num py-2.5 pe-3">{p ? formatNumber(p.stockQty, locale) : '—'}</td>
                        <td className="display-num py-2.5 pe-3 text-warning">{p ? formatNumber(p.reservedQty, locale) : '—'}</td>
                        <td className={`display-num py-2.5 pe-3 font-bold ${free < l.qty ? 'text-danger' : 'text-success'}`}>{p ? formatNumber(free, locale) : '—'}</td>
                        <td className="py-2.5 pe-3">
                          {p && st ? <Badge tone={STATUS_TONE[p.status] ?? (st.tone === 'danger' ? 'danger' : st.tone === 'warn' ? 'warning' : 'primary')}>{st.label}</Badge> : <Badge tone="muted">—</Badge>}
                          {p && p.leadDays > 7 ? <p className="mt-1 text-[10px] text-white/35">{bi(`زمان ساخت ${formatNumber(p.leadDays, locale)} روز`, `${p.leadDays}d build lead`)}</p> : null}
                        </td>
                        <td className="py-2.5">
                          <Button size="sm" variant="ghost" onClick={() => setStockLine({ code: l.code, delta: '', note: '' })} disabled={!canStock} title={!canStock ? bi('اصلاح موجودی با انبار و مدیر عملیات است', 'stock edits belong to warehouse and operations') : undefined}>
                            <Wrench size={13} /> {bi('تنظیم', 'adjust')}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!canStock ? <p className="mt-3 text-[11.5px] text-danger">{bi('نقش شما می‌تواند موجودی را ببیند اما اصلاح نکند؛ درخواست را به انبار ارجاع دهید.', 'your role can read stock but not correct it — route the request to the warehouse.')}</p> : null}
          </Card>
        </div>

        {/* ── right rail ── */}
        <div className="space-y-3.5">
          {rfq ? (
            <Card className="p-4 sm:p-5">
              <h2 className="text-[15px] font-extrabold">{bi('استعلام مبدأ', 'Originating RFQ')}</h2>
              <Link to={`/ops/rfq/${rfq.id}`} className="mt-2.5 block rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3 transition hover:border-primary/35">
                <span className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11.5px] font-bold text-primary">{rfq.id}</span>
                  <Badge tone={rfq.status === 'ordered' ? 'primary' : 'steel'}>{RFQ_STATUS_LABEL[rfq.status]}</Badge>
                </span>
                <span className="mt-1.5 block truncate text-[12.5px] font-bold">{rfq.projectName}</span>
                <span className="mt-1 block text-[10.5px] text-white/40">
                  {formatNumber(rfq.areaM2, locale)} m² · {rfq.city} · {bi('آخرین به‌روزرسانی', 'updated')} {relativeTime(rfq.updatedAt, locale)}
                </span>
              </Link>
              {rfq.quote ? (
                <p className="mt-2 text-[10.5px] text-white/35">
                  {bi('پیش‌فاکتور ', 'quote lines ')}
                  {formatNumber(rfq.quote.lines.length, locale)} {bi('خط، ', ' · ')}
                  {bi('اعتبار تا ', 'valid until ')}
                  {formatDate(rfq.quote.validUntil, locale)}
                </p>
              ) : null}
            </Card>
          ) : (
            <Card className="p-4 sm:p-5">
              <h2 className="text-[15px] font-extrabold">{bi('منبع سفارش', 'Order origin')}</h2>
              <p className="mt-2 text-[11.5px] leading-6 text-white/50">
                {bi('این سفارش مستقیماً از سبد کاتالوگ ثبت شده و استعلام فنی ندارد؛ برای تغییر تعداد با مشتری استعلام جدید باز کنید.', 'this order came straight from the cart — no RFQ. Raise a request with the client to change quantities.')}
              </p>
              <Link to="/ops/rfq" className="mt-2.5 inline-block text-[11.5px] font-semibold text-primary hover:underline">
                {bi('میز استعلام', 'RFQ desk')}
              </Link>
            </Card>
          )}

          <Card className="p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
              <Building2 size={15} className="text-primary" /> {bi('شرکت', 'Account')}
            </h2>
            {company ? (
              <>
                <p className="mt-2.5 truncate text-[13px] font-extrabold">{company.name}</p>
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px] text-white/40">
                  <Badge tone="deep">{TIER_FA[company.tier] ?? company.tier}</Badge>
                  <span>{company.city}</span>
                  <span className="font-mono" dir="ltr">{company.taxId}</span>
                </p>
                <ul className="mt-2.5 space-y-2 text-[11.5px]">
                  {[
                    { k: bi('ارزش طول عمر', 'lifetime value'), v: formatCurrency(company.lifetimeValue, locale) },
                    { k: bi('سفارش فعال', 'active orders'), v: formatNumber(company.activeOrders, locale) },
                    { k: bi('مهلت پرداخت', 'terms'), v: `${formatNumber(company.paymentTermsDays, locale)} ${bi('روز', 'days')}` },
                    { k: bi('مسئول حساب', 'manager'), v: manager?.nameFa ?? '—' }
                  ].map((r) => (
                    <li key={r.k} className="flex items-center justify-between gap-3 border-b border-white/[0.05] pb-1.5 last:border-0">
                      <span className="text-white/45">{r.k}</span>
                      <span className="display-num font-semibold text-white/75">{r.v}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="mt-2.5 text-[11.5px] text-white/45">{bi('شرکتی به این سفارش متصل نیست.', 'no company record is linked.')}</p>
            )}
            {company && canCustomer ? (
              <Link to={`/ops/customers/${company.id}`}>
                <Button size="sm" variant="outline" className="mt-3 w-full">
                  {bi('پروندهٔ مشتری', 'Customer file')} <ArrowRight size={13} />
                </Button>
              </Link>
            ) : (
              <Button size="sm" variant="outline" className="mt-3 w-full" disabled title={bi('نقش شما مجوز مشاهدهٔ پروندهٔ مشتری را ندارد', 'your role cannot open customer files')}>
                {bi('پروندهٔ مشتری', 'Customer file')}
              </Button>
            )}
            {owner ? (
              <div className="mt-3 flex items-center gap-2.5 border-t border-white/[0.06] pt-3">
                <Avatar name={owner.nameFa} size={38} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-bold">{owner.nameFa}</p>
                  <p className="truncate text-[10.5px] text-white/40">{owner.titleFa || owner.email}</p>
                </div>
                <a href={`tel:${owner.phone}`} className="icon-btn size-9" aria-label={bi('تماس با ثبت‌کنندهٔ سفارش', 'call the order owner')} title={owner.phone}>
                  <Phone size={15} />
                </a>
              </div>
            ) : null}
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-extrabold">{bi('ردپای کنش‌ها', 'Audit trail')}</h2>
              <Link to="/ops/audit" className="text-[11px] font-semibold text-primary hover:underline">
                {bi('همه', 'all')}
              </Link>
            </div>
            {audit.length ? (
              <ul className="mt-3 space-y-2.5">
                {audit.slice(0, 6).map((a) => {
                  const actor = userById(db, a.actorId);
                  return (
                    <li key={a.id} className="flex items-start gap-2.5">
                      {actor ? <Avatar name={actor.nameFa} size={28} /> : <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-white/45"><FileText size={13} /></span>}
                      <div className="min-w-0 flex-1">
                        <p className="text-[11.5px] font-bold">
                          {a.action} <span className="font-mono text-[10px] font-normal text-white/35" dir="ltr">{a.entityId}</span>
                        </p>
                        {a.detail ? <p className="mt-0.5 break-words text-[10.5px] leading-5 text-white/45">{a.detail}</p> : null}
                        <p className="mt-0.5 text-[10px] text-white/30">
                          {actor?.nameFa ?? bi('سامانه', 'system')} · {formatDateTime(a.at, locale)}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-3 text-[11.5px] text-white/40">{bi('کنشی برای این سفارش ثبت نشده است.', 'no audit entries for this order yet.')}</p>
            )}
          </Card>
        </div>
      </div>

      {/* ── advance with stage note ── */}
      <Modal
        open={advanceOpen}
        onClose={() => setAdvanceOpen(false)}
        title={bi(`انتقال ${order.id} به «${nextStage ? ORDER_STATUS_LABEL[nextStage] : ''}»`, `Advance ${order.id} to ${nextStage ?? ''}`)}
        description={bi('یادداشت اختیاری در خط زمانی سفارش ثبت می‌شود؛ برای تحویل، موجودی قطعی می‌شود.', 'An optional note is filed on the order timeline; delivering consumes stock.')}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setAdvanceOpen(false)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Button size="sm" onClick={runAdvance} disabled={!canAdvance || !nextStage}>
              <Truck size={14} /> {bi('ثبت مرحلهٔ بعد', 'Record next stage')}
            </Button>
          </>
        }
      >
        {nextStage === 'shipped' ? (
          <p className="mb-3 rounded-2xl border border-primary/20 bg-primary/[0.06] p-3 text-[11.5px] leading-6 text-white/60">
            {bi('با این مرحله، کد رهگیری و باربری به‌صورت خودکار صادر می‌شود. برای باربری مشخص، نام را در یادداشت بیاورید.', 'this stage auto-generates a tracking code and carrier; name the actual carrier in the note.')}
          </p>
        ) : null}
        {nextStage === 'delivered' ? (
          <p className="mb-3 rounded-2xl border border-warning/25 bg-warning/[0.06] p-3 text-[11.5px] leading-6 text-warning">
            {bi('مرحلهٔ تحویل، رزرو را برداشته و از موجودی قطعی کم می‌کند؛ پیش از ثبت، تحویل‌گیرنده را تأیید کنید.', 'delivery releases reservations and decrements stock — confirm the receiver first.')}
          </p>
        ) : null}
        <Field label={bi('یادداشت مرحله', 'Stage note')}>
          <Textarea value={advanceNote} onChange={(e) => setAdvanceNote(e.target.value)} placeholder={bi('مثلاً: ۲۰۰ جک روی پالت، بار مسطحه ساعت ۸ صبح', 'e.g. 200 jacks palletised, flatbed at 08:00')} />
        </Field>
        {!canAdvance ? <p className="mt-2 text-[11.5px] text-danger">{bi('نقش شما مجوز جابه‌جایی مرحلهٔ سفارش را ندارد.', 'your role cannot advance orders.')}</p> : null}
      </Modal>

      {/* ── cancel ── */}
      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title={bi(`لغو سفارش ${order.id}`, `Cancel ${order.id}`)}
        description={bi('دلیل لغو الزامی است؛ رزرو آزاد می‌شود و به خریدار اطلاع داده می‌گردد.', 'a reason is required; reservations are released and the buyer is notified.')}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setCancelOpen(false)}>
              {bi('بازگشت', 'Back')}
            </Button>
            <Button variant="danger" size="sm" onClick={runCancel} disabled={!canCancel || !cancelReason.trim()}>
              <Undo2 size={14} /> {bi('ثبت لغو', 'Confirm cancellation')}
            </Button>
          </>
        }
      >
        <Field label={bi('دلیل لغو', 'Cancellation reason')}>
          <Textarea value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder={bi('مثلاً: عدم تأمین بار در موعد درخواستی کارفرما', 'e.g. stock unavailable within the client’s window')} />
        </Field>
        <div className="mt-3 space-y-1.5 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3 text-[11px] text-white/45">
          <p>
            {bi('اثر ثبت‌شده:', 'recorded effects:')} {bi('آزادسازی رزرو', 'reservations released')}
            {order.paidWithCredit ? ` · ${bi('بازگشت اعتبار', 'credit returned')}` : ''}
            {order.invoiceId ? ` · ${bi('فاکتور باز می‌ماند', 'the invoice stays open')}` : ''}
          </p>
          {order.invoiceId ? <p className="text-warning">{bi('فاکتور را هم در میز مالی لغو یا تعیین تکلیف کنید.', 'settle or cancel the invoice on the finance desk as well.')}</p> : null}
          {!canCancel ? <p className="text-danger">{bi('نقش شما مجوز لغو ندارد.', 'your role cannot cancel orders.')}</p> : null}
        </div>
      </Modal>

      {/* ── record payment ── */}
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title={bi(`ثبت تسویهٔ ${invoice?.id ?? ''}`, `Settle ${invoice?.id ?? ''}`)}
        description={bi('شمارهٔ مرجع پرداخت را وارد کنید؛ فاکتور «تسویه شده» می‌شود و در گردش اعتبار ثبت می‌گردد.', 'enter the payment reference; the invoice is marked paid and a credit entry is logged.')}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setPayOpen(false)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Button size="sm" onClick={runPay} disabled={!canCredit || !invoice || !payRef.trim()}>
              <CheckCircle2 size={14} /> {bi('ثبت تسویه', 'Record payment')}
            </Button>
          </>
        }
      >
        <Field label={bi('مرجع پرداخت', 'Payment reference')}>
          <Input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder={bi('شمارهٔ فیش واریزی', 'deposit slip number')} dir="ltr" />
        </Field>
        {invoice ? (
          <p className="mt-2 text-[11.5px] text-white/45">
            {bi('مبلغ', 'amount')}: <span className="display-num font-bold text-white/75">{formatCurrency(invoice.total, locale)}</span> · {bi('سررسید', 'due')} {formatDate(invoice.dueAt, locale)}
          </p>
        ) : null}
        {!canCredit ? <p className="mt-2 text-[11.5px] text-danger">{bi('تأیید پرداخت در اختیار واحد مالی است.', 'settlement is a finance action.')}</p> : null}
      </Modal>

      {/* ── stock adjust ── */}
      <Modal
        open={!!stockLine}
        onClose={() => setStockLine(null)}
        title={bi(`تنظیم موجودی ${stockLine?.code ?? ''}`, `Adjust stock ${stockLine?.code ?? ''}`)}
        description={bi('مقدار مثبت ورود و منفی خروج انبار است؛ در صورت افت زیر حداقل، برای کارکنان هشدار می‌رود.', 'positive adds stock, negative removes it; dropping under the minimum raises a staff alert.')}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setStockLine(null)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Button size="sm" onClick={runStock} disabled={!canStock}>
              <Wrench size={14} /> {bi('ثبت اصلاح', 'Apply adjustment')}
            </Button>
          </>
        }
      >
        {stockLine ? (
          <>
            <div className="mb-3 grid grid-cols-3 gap-2 text-[11.5px]">
              {(() => {
                const p = productByCode(db, stockLine.code);
                return [
                  { k: bi('موجودی', 'on hand'), v: p ? formatNumber(p.stockQty, locale) : '—' },
                  { k: bi('رزرو', 'reserved'), v: p ? formatNumber(p.reservedQty, locale) : '—' },
                  { k: bi('حداقل', 'minimum'), v: p ? formatNumber(p.minStock, locale) : '—' }
                ].map((r) => (
                  <div key={r.k} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2.5">
                    <p className="text-[10px] text-white/40">{r.k}</p>
                    <p className="display-num mt-0.5 font-bold">{r.v}</p>
                  </div>
                ));
              })()}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={bi('مقدار تغییر (عدد)', 'Delta (units)')}>
                <Input type="number" value={stockLine.delta} onChange={(e) => setStockLine({ ...stockLine, delta: e.target.value })} placeholder="مثلاً ۵۰- برای خروج" dir="ltr" />
              </Field>
              <Field label={bi('علت', 'Reason')}>
                <Input value={stockLine.note} onChange={(e) => setStockLine({ ...stockLine, note: e.target.value })} placeholder={bi('شکستگی، انبارگردانی، ورود بار', 'damage, stock count, inbound')} />
              </Field>
            </div>
            <p className="mt-2 text-[10.5px] text-white/35">
              {bi('این اصلاح فقط موجودی کالا را تغییر می‌دهد و مبلغ سفارش را دست نمی‌زند.', 'this only corrects stock; the order value is untouched.')}
            </p>
            {!canStock ? <p className="mt-2 text-[11.5px] text-danger">{bi('مجوز اصلاح موجودی ندارید.', 'no stock adjustment rights.')}</p> : null}
          </>
        ) : null}
      </Modal>
    </div>
  );
}
