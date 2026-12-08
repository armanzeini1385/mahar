/**
 * Buyer panel — single order dossier (route /app/orders/:id).
 * Ownership is validated against the signed-in buyer's company; the whole
 * record is read from the store and every mutation goes through a store action.
 */
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Boxes,
  Building2,
  Check,
  ClipboardList,
  Clock,
  FileText,
  Headset,
  MapPin,
  Package,
  Plus,
  Printer,
  Repeat,
  ShieldAlert,
  Truck,
  Wallet,
  X
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Textarea } from '@/components/ui';
import { MaharArt } from '@/components/mahar-art';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { can, companyOfUser, currentUser, lineTotal, ordersOfCompany, productByCode, userById } from '@/lib/mahar';
import { ORDER_FLOW, ORDER_STATUS_LABEL, STATUS_LABEL, STATUS_TONE } from '@/data/mahar/catalog';
import { formatCurrency, formatDate, formatDateTime, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useBi, useLocale } from '@/lib/bi';

type StageState = 'done' | 'current' | 'todo';

export default function BuyerOrderDetail() {
  const bi = useBi();
  const locale = useLocale();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const db = useMahar();
  const cancelOrder = useMahar((s) => s.cancelOrder);
  const setOrderStatus = useMahar((s) => s.setOrderStatus);
  const addToCart = useMahar((s) => s.addToCart);
  const toast = useUi((s) => s.toast);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');

  const companyId = companyOfUser(db, db.currentUserId)?.id;
  const role = currentUser(db)?.role ?? 'buyer';
  const mayCancel = can(role, 'order.cancel');
  const mayIssueInvoice = can(role, 'invoice.issue');

  const order = db.orders.find((o) => o.id === id);
  const owned = !!order && !!companyId && order.companyId === companyId;

  const company = companyOfUser(db, db.currentUserId);
  const invoice = order ? db.invoices.find((i) => i.orderId === order.id) : undefined;
  const address = order ? db.addresses.find((a) => a.id === order.addressId) : undefined;
  const vatRate = db.settings.vatRate;

  const stageIndex = order ? ORDER_FLOW.indexOf(order.status) : -1;
  const stageState = (i: number): StageState => {
    if (!order || order.status === 'cancelled') return 'todo';
    if (i < stageIndex) return 'done';
    if (i === stageIndex) return order.status === 'delivered' ? 'done' : 'current';
    return 'todo';
  };
  const eventFor = (status: string) => (order ? [...order.events].reverse().find((e) => e.status === status) : undefined);

  const similar = useMemo(() => {
    if (!order || !companyId) return [];
    const codes = new Set(order.lines.map((l) => l.code));
    return ordersOfCompany(db, companyId)
      .filter((o) => o.id !== order.id && o.lines.some((l) => codes.has(l.code)))
      .slice(0, 3);
  }, [db, order, companyId]);

  if (!order || !owned) {
    return (
      <div>
        <PageHeader eyebrow={bi('پنل خریدار', 'Buyer panel')} title={bi('سفارش', 'Order')} />
        <Card className="border-danger/25 p-6 text-center">
          <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-danger/10 text-danger">
            <ShieldAlert size={24} />
          </div>
          <h2 className="mt-3 text-[15px] font-extrabold">{bi('این سفارش به شرکت شما تعلق ندارد', 'This order is not part of your company')}</h2>
          <p className="mx-auto mt-1.5 max-w-md text-[12.5px] leading-6 text-white/45">
            {bi(
              'برای حفظ محرمانه بودن اسناد خرید، فقط سفارش‌های ثبت‌شده برای شرکت شما قابل مشاهده است. اگر فکر می‌کنید این شناسه متعلق به شماست، از طریق پشتیبانی پیگیری کنید.',
              'Only orders registered to your company are visible. Contact support if you believe this id belongs to you.'
            )}
          </p>
          <p className="mt-2 font-mono text-[11px] text-white/30">{id}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link to="/app/orders">
              <Button size="sm">{bi('بازگشت به سفارش‌ها', 'Back to orders')}</Button>
            </Link>
            <Link to="/app/support">
              <Button size="sm" variant="outline">
                {bi('ثبت تیکت', 'Open a ticket')}
              </Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  const cancellable = order.status !== 'cancelled' && order.status !== 'delivered';
  const cancelBlockReason = !mayCancel
    ? bi('لغو سفارش تنها با تأیید کارشناس فروش انجام می‌شود. برای لغو، تیکت پشتیبانی ثبت کنید.', 'Cancellations require the sales desk. Open a support ticket to request one.')
    : !cancellable
      ? order.status === 'delivered'
        ? bi('سفارش تحویل شده و رسید آن امضا شده است؛ لغو ممکن نیست.', 'The order is delivered and signed for — it can no longer be cancelled.')
        : bi('این سفارش قبلاً لغو شده است.', 'This order is already cancelled.')
      : '';

  const submitCancel = () => {
    const text = reason.trim() || bi('درخواست لغو از سوی خریدار', 'Cancellation requested by the buyer');
    cancelOrder(order.id, text);
    setCancelOpen(false);
    setReason('');
    toast(bi(`درخواست لغو ${order.id} ثبت شد`, `Cancellation recorded for ${order.id}`), 'info');
    navigate('/app/orders');
  };

  const confirmReceipt = () => {
    setOrderStatus(order.id, 'delivered', bi('رسید کارگاه توسط خریدار امضا شد', 'Site receipt signed by the buyer'));
    toast(bi('تحویل تأیید شد', 'Receipt confirmed'), 'success');
  };

  const repeatLine = (code: string, nameFa: string, qty: number) => {
    addToCart(code, qty);
    toast(bi(`${nameFa} به سبد اضافه شد`, `${nameFa} added to the cart`), 'success');
  };

  const totals = {
    subtotal: order.subtotal,
    discount: order.discount,
    shipping: order.shipping,
    vat: order.vat,
    total: order.total
  };

  return (
    <div>
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-2">
            <Link to="/app/orders" className="text-white/40 hover:text-white">
              {bi('سفارش‌ها', 'Orders')}
            </Link>
            <span className="text-white/20">/</span>
            <span className="font-mono">{order.id}</span>
          </span>
        }
        title={<span className="font-mono">{order.id}</span>}
        subtitle={bi(
          `${company?.name ?? order.companyId} — ثبت ${formatDate(order.createdAt, locale)} · ${formatNumber(order.lines.length, locale)} قلم کالا`,
          `${company?.name ?? order.companyId} — placed ${formatDate(order.createdAt, locale)} · ${order.lines.length} lines`
        )}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer size={15} /> {bi('چت رسید', 'Print')}
            </Button>
            {invoice ? (
              <Link to={`/app/invoices?q=${encodeURIComponent(invoice.id)}`}>
                <Button variant="outline" size="sm">
                  <FileText size={15} /> {bi('فاکتور', 'Invoice')}
                </Button>
              </Link>
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled={!mayIssueInvoice}
                title={mayIssueInvoice ? bi('صدور فاکتور رسمی', 'Issue the formal invoice') : bi('صدور فاکتور توسط واحد مالی انجام می‌شود', 'Invoices are issued by finance')}
                onClick={() => mayIssueInvoice && navigate('/app/invoices')}
              >
                <FileText size={15} /> {bi('فاکتور', 'Invoice')}
              </Button>
            )}
            <Button variant="danger" size="sm" disabled={!cancellable || !mayCancel} onClick={() => setCancelOpen(true)}>
              <X size={15} /> {bi('لغو سفارش', 'Cancel order')}
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={order.status === 'cancelled' ? 'danger' : order.status === 'delivered' ? 'primary' : 'steel'}>
          {ORDER_STATUS_LABEL[order.status] ?? order.status}
        </Badge>
        <Badge tone="muted">
          <Package size={11} /> {bi(`${formatNumber(order.lines.length, locale)} قلم`, `${order.lines.length} lines`)}
        </Badge>
        <Badge tone={order.paidWithCredit ? 'warning' : 'neutral'}>
          <Wallet size={11} /> {order.paidWithCredit ? bi('پرداخت اعتباری', 'Paid on credit') : bi('پرداخت نقدی/چک', 'Cash or cheque')}
        </Badge>
        {order.trackingCode ? (
          <Badge tone="deep">
            <Truck size={11} /> <span dir="ltr">{order.trackingCode}</span>
          </Badge>
        ) : null}
        <span className="display-num text-[13px] font-extrabold text-primary">{formatCurrency(order.total, locale)}</span>
      </div>

      {!mayCancel && cancellable ? (
        <Card className="mt-3 border-warning/25 bg-warning/[0.04] p-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" />
            <div>
              <p className="text-[13px] font-bold text-warning">{bi('لغو این سفارش نیازمند تأیید کارشناس فروش است', 'Cancelling needs sales approval')}</p>
              <p className="mt-1 text-[11.5px] leading-6 text-white/50">{cancelBlockReason}</p>
              <Link to="/app/support">
                <Button size="sm" variant="outline" className="mt-2.5">
                  <Headset size={14} /> {bi('ثبت تیکت لغو', 'Request cancellation')}
                </Button>
              </Link>
            </div>
          </div>
        </Card>
      ) : !cancellable ? (
        <p className="mt-3 text-[11.5px] text-white/40">{cancelBlockReason}</p>
      ) : null}

      {/* ── stepper ── */}
      <Card className="mt-3.5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-extrabold">{bi('مراحل اجرای سفارش', 'Order stages')}</h2>
          <p className="text-[11.5px] text-white/40">
            {order.status === 'cancelled'
              ? bi('این سفارش پیش از تکمیل لغو شد', 'Cancelled before completion')
              : `${stageIndex < 0 ? 0 : stageIndex + 1} / ${ORDER_FLOW.length}`}
          </p>
        </div>
        <div className="mt-4 overflow-x-auto pb-1">
          <div className="flex min-w-[620px] items-start">
            {ORDER_FLOW.map((stage, i) => {
              const state = stageState(i);
              const ev = eventFor(stage);
              return (
                <div key={stage} className="flex flex-1 items-start">
                  <div className="flex min-w-0 flex-1 flex-col items-center text-center">
                    <span
                      className={cn(
                        'flex size-9 items-center justify-center rounded-full border text-[12px] font-bold transition',
                        state === 'done'
                          ? 'border-primary/40 bg-primary/15 text-primary'
                          : state === 'current'
                            ? 'border-primary bg-primary text-on-primary shadow-brand'
                            : 'border-white/10 bg-white/[0.03] text-white/30'
                      )}
                    >
                      {state === 'done' ? <Check size={16} /> : <span className="display-num">{i + 1}</span>}
                    </span>
                    <p className={cn('mt-2 text-[11.5px] font-semibold', state === 'todo' ? 'text-white/35' : 'text-white/80')}>
                      {ORDER_STATUS_LABEL[stage] ?? stage}
                    </p>
                    <p className="mt-0.5 text-[10px] leading-4 text-white/35">{ev ? formatDateTime(ev.at, locale) : bi('—', '—')}</p>
                  </div>
                  {i < ORDER_FLOW.length - 1 ? (
                    <span className={cn('mt-[1.1rem] h-px flex-1', stageState(i + 1) === 'todo' ? 'bg-white/10' : 'bg-primary/40')} />
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        {/* ── left: lines + totals + logistics ── */}
        <div className="space-y-3.5">
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-extrabold">{bi('اقلام سفارش', 'Order lines')}</h2>
                <p className="mt-1 text-[11.5px] text-white/40">{bi('قیمت‌ها همان مبلغ قطعی سفارش است', 'Prices are the confirmed order values')}</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  order.lines.forEach((l) => addToCart(l.code, l.qty));
                  toast(bi('همهٔ اقلام به سبد اضافه شد', 'All lines added to the cart'), 'success');
                }}
              >
                <Repeat size={14} /> {bi('تکرار کل سفارش', 'Repeat order')}
              </Button>
            </div>

            <div className="mt-3 overflow-x-auto rounded-2xl border border-white/[0.07]">
              <table className="hidden w-full min-w-[720px] text-[12.5px] sm:table">
                <thead>
                  <tr className="border-b border-white/10 bg-white/[0.03] text-[11px] text-white/45">
                    <th className="px-3 py-2.5 text-start font-semibold">{bi('نام کالا', 'Product')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{bi('کد', 'Code')}</th>
                    <th className="px-3 py-2.5 text-end font-semibold">{bi('تعداد', 'Qty')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{bi('واحد', 'Unit')}</th>
                    <th className="px-3 py-2.5 text-end font-semibold">{bi('قیمت واحد', 'Unit price')}</th>
                    <th className="px-3 py-2.5 text-end font-semibold">{bi('تخفیف', 'Disc.')}</th>
                    <th className="px-3 py-2.5 text-end font-semibold">{bi('جمع خط', 'Line total')}</th>
                    <th className="px-3 py-2.5 text-end font-semibold">{bi('عملیات', '')}</th>
                  </tr>
                </thead>
                <tbody>
                  {order.lines.map((l) => (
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
                      <td className="px-3 py-3 text-end">
                        <Button variant="ghost" size="sm" className="px-2.5" onClick={() => repeatLine(l.code, l.nameFa, l.qty)}>
                          <Plus size={13} /> {bi('افزودن مجدد', 'Add again')}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* stacked fallback below sm */}
            <ul className="mt-3 space-y-2.5 sm:hidden">
              {order.lines.map((l) => (
                <li key={l.code} className="surface-soft p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-bold">{l.nameFa}</p>
                      <p className="mt-0.5 font-mono text-[10.5px] text-white/35">{l.code}</p>
                    </div>
                    <p className="display-num shrink-0 text-[12.5px] font-extrabold text-primary">{formatCurrency(lineTotal(l), locale)}</p>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[10.5px] text-white/45">
                    <span className="chip">
                      {formatNumber(l.qty, locale)} {l.unit}
                    </span>
                    <span className="chip">{formatCurrency(l.unitPrice, locale)}</span>
                    {l.discountPct ? <span className="chip text-success">−{formatNumber(l.discountPct, locale)}٪</span> : null}
                    <Button variant="outline" size="sm" className="ms-auto px-2.5" onClick={() => repeatLine(l.code, l.nameFa, l.qty)}>
                      <Plus size={12} /> {bi('افزودن مجدد', 'Add again')}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>

            <dl className="mt-4 space-y-2 border-t border-white/10 pt-4 text-[12.5px]">
              <div className="flex items-center justify-between">
                <dt className="text-white/45">{bi('جمع مقدماتی', 'Subtotal')}</dt>
                <dd className="display-num">{formatCurrency(totals.subtotal, locale)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-white/45">{bi('تخفیف حجمی', 'Volume discount')}</dt>
                <dd className="display-num text-success">−{formatCurrency(totals.discount, locale)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-white/45">{bi('هزینهٔ حمل', 'Shipping')}</dt>
                <dd className="display-num">{totals.shipping ? formatCurrency(totals.shipping, locale) : bi('رایگان', 'free')}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-white/45">
                  {bi('مالیات بر ارزش افزوده', 'VAT')} <span className="text-white/25">({formatNumber(Math.round(vatRate * 100), locale)}٪)</span>
                </dt>
                <dd className="display-num">{formatCurrency(totals.vat, locale)}</dd>
              </div>
              <div className="flex items-center justify-between rounded-2xl border border-primary/20 bg-primary/[0.06] px-3.5 py-3">
                <dt className="font-bold">{bi('مبلغ قطعی', 'Order total')}</dt>
                <dd className="display-num text-[15px] font-extrabold text-primary">{formatCurrency(totals.total, locale)}</dd>
              </div>
            </dl>
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('تحویل و لجستیک', 'Delivery and logistics')}</h2>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              <div className="surface-soft p-3.5">
                <p className="flex items-center gap-1.5 text-[11px] text-white/40">
                  <MapPin size={13} className="text-primary" /> {bi('محل تحویل', 'Delivery point')}
                </p>
                {address ? (
                  <>
                    <p className="mt-1.5 text-[12.5px] font-bold">{address.label}</p>
                    <p className="mt-1 text-[11.5px] leading-6 text-white/45">{address.city} — {address.street}</p>
                    <p className="mt-1 text-[11px] text-white/35">
                      {bi('گیرنده', 'receiver')}: {address.receiver} · <span dir="ltr">{address.receiverPhone}</span>
                    </p>
                    {address.notes ? <p className="mt-1 text-[11px] text-warning/80">{address.notes}</p> : null}
                  </>
                ) : (
                  <p className="mt-1.5 text-[12px] text-white/40">{bi('آدرس این سفارش در دسترس نیست.', 'No address stored for this order.')}</p>
                )}
                <Link to="/app/addresses" className="mt-2 inline-block text-[11.5px] font-semibold text-primary hover:underline">
                  {bi('مدیریت آدرس‌ها', 'Manage addresses')}
                </Link>
              </div>

              <div className="surface-soft p-3.5">
                <p className="flex items-center gap-1.5 text-[11px] text-white/40">
                  <Truck size={13} className="text-steel" /> {bi('محموله', 'Shipment')}
                </p>
                <p className="mt-1.5 text-[12.5px] font-bold">{order.carrier || bi('هنوز خودرو تخصیص نیافته', 'No carrier assigned yet')}</p>
                <p className="display-num mt-1 text-[11.5px] text-white/45" dir={order.trackingCode ? 'ltr' : 'rtl'}>
                  {order.trackingCode || bi('بدون کد رهگیری', 'no tracking code')}
                </p>
                <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-white/45">
                  <Clock size={12} /> {bi('تحویل مورد توافق', 'agreed delivery')} {formatDate(order.deliveryDate, locale)}
                </p>
                <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-white/45">
                  <Building2 size={12} /> {bi('مرکز ارسال', 'dispatch centre')} {db.settings.city}
                </p>
              </div>
            </div>

            {order.status === 'shipped' ? (
              <Button className="mt-3 w-full sm:w-auto" size="sm" onClick={confirmReceipt}>
                <Check size={14} /> {bi('تأیید دریافت محموله در کارگاه', 'Confirm receipt on site')}
              </Button>
            ) : null}

            {order.note ? (
              <div className="mt-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                <p className="text-[11px] text-white/40">{bi('یادداشت سفارش', 'Order note')}</p>
                <p className="mt-1 text-[12px] leading-6 text-white/65">{order.note}</p>
              </div>
            ) : null}
          </Card>
        </div>

        {/* ── right: timeline, payment, products ── */}
        <div className="space-y-3.5">
          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('تاریخچهٔ وضعیت', 'Status history')}</h2>
            <ol className="mt-3 space-y-3">
              {[...order.events].reverse().map((e, idx) => {
                const actor = userById(db, e.actor);
                return (
                  <li key={`${e.at}-${idx}`} className="flex gap-3">
                    <span className="mt-1 flex flex-col items-center">
                      <span className={cn('size-2.5 shrink-0 rounded-full', idx === 0 ? 'bg-primary' : 'bg-white/20')} />
                      {idx < order.events.length - 1 ? <span className="mt-1 w-px flex-1 bg-white/10" /> : null}
                    </span>
                    <div className="min-w-0 pb-1">
                      <p className="text-[12.5px] font-semibold">{ORDER_STATUS_LABEL[e.status] ?? e.status}</p>
                      <p className="mt-0.5 text-[11.5px] leading-5 text-white/45">{e.note}</p>
                      <p className="mt-1 text-[10.5px] text-white/30">
                        {formatDateTime(e.at, locale)} · {actor ? `${actor.nameFa} — ${actor.titleFa}` : bi('سامانه', 'system')}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('وضعیت مالی', 'Payment')}</h2>
            <div className="mt-3 grid grid-cols-2 gap-2.5 text-[11.5px]">
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                <p className="text-white/40">{bi('روش پرداخت', 'Method')}</p>
                <p className="mt-0.5 font-bold">{order.paidWithCredit ? bi('اعتبار تجاری', 'Trade credit') : bi('چک/واریز', 'Cheque or transfer')}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                <p className="text-white/40">{bi('مهلت تسویه', 'Terms')}</p>
                <p className="display-num mt-0.5 font-bold">{formatNumber(company?.paymentTermsDays ?? 0, locale)} {bi('روز', 'days')}</p>
              </div>
            </div>
            {invoice ? (
              <Link to={`/app/invoices?q=${encodeURIComponent(invoice.id)}`} className="mt-3">
                <div className="surface-soft flex items-center justify-between gap-3 p-3 transition hover:border-primary/30">
                  <div className="min-w-0">
                    <p className="font-mono text-[12px] font-bold text-primary">{invoice.id}</p>
                    <p className="mt-0.5 text-[11px] text-white/40">
                      {bi('سررسید', 'due')} {formatDate(invoice.dueAt, locale)}
                    </p>
                  </div>
                  <div className="shrink-0 text-end">
                    <Badge tone={invoice.status === 'paid' ? 'primary' : invoice.status === 'cancelled' ? 'danger' : 'warning'}>{invoice.status}</Badge>
                    <p className="display-num mt-1 text-[11.5px] font-bold">{formatCurrency(invoice.total, locale)}</p>
                  </div>
                </div>
              </Link>
            ) : (
              <p className="mt-3 text-[11.5px] leading-6 text-white/40">
                {bi('فاکتور این سفارش هنوز صادر نشده است. واحد مالی پس از تأیید فنی، فاکتور رسمی را صادر می‌کند.', 'No invoice issued yet — finance releases it after technical confirmation.')}
                {!mayIssueInvoice ? (
                  <Link to="/app/support" className="ms-1 font-semibold text-primary hover:underline">
                    {bi('درخواست پیگیری', 'Ask support to follow up')}
                  </Link>
                ) : null}
              </p>
            )}
            {order.paidWithCredit ? (
              <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-warning">
                <Wallet size={12} />
                {bi(`${formatCurrency(order.total, locale)} از سقف اعتبار شرکت کسر شده است.`, `${formatCurrency(order.total, locale)} is held against your credit limit.`)}
              </p>
            ) : null}
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[15px] font-extrabold">{bi('کالاهای این سفارش', 'Products in this order')}</h2>
              <Link to="/catalog" className="text-[11.5px] font-semibold text-primary hover:underline">
                {bi('کاتالوگ', 'catalog')}
              </Link>
            </div>
            <div className="rail">
              {order.lines.map((l) => {
                const p = productByCode(db, l.code);
                if (!p) {
                  return (
                    <div key={l.code} className="surface-soft w-40 shrink-0 p-3">
                      <p className="truncate text-[12px] font-bold">{l.nameFa}</p>
                      <p className="mt-1 font-mono text-[10.5px] text-white/35">{l.code}</p>
                      <Badge tone="warning" className="mt-2">{bi('خارج از کاتالوگ', 'off-catalog')}</Badge>
                    </div>
                  );
                }
                return (
                  <Link key={l.code} to={`/product/${p.code}`} className="surface-soft w-40 shrink-0 p-3 transition hover:border-primary/35">
                    <MaharArt code={p.code} kind={p.art} showLabels={false} className="h-16 w-full rounded-xl" />
                    <p className="mt-2 truncate text-[12px] font-bold">{p.nameFa}</p>
                    <p className="mt-0.5 font-mono text-[10.5px] text-white/35">{p.code}</p>
                    <Badge tone={STATUS_TONE[p.status] ?? 'neutral'} className="mt-2">
                      {STATUS_LABEL[p.status] ?? p.status}
                    </Badge>
                  </Link>
                );
              })}
            </div>
          </Card>

          {similar.length ? (
            <Card className="p-4 sm:p-5">
              <h2 className="text-[15px] font-extrabold">{bi('سفارش‌های مشابه', 'Similar orders')}</h2>
              <p className="mt-1 text-[11.5px] text-white/40">{bi('سفارش‌های دیگری که این کالاها را داشته‌اند', 'Other company orders sharing these codes')}</p>
              <ul className="mt-3 space-y-2.5">
                {similar.map((s) => (
                  <li key={s.id}>
                    <Link to={`/app/orders/${s.id}`} className="surface-soft flex items-center gap-3 p-3 transition hover:border-primary/30">
                      <span className="icon-tile text-steel">
                        <Boxes size={17} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-mono text-[12px] font-bold">{s.id}</p>
                        <p className="mt-0.5 truncate text-[11px] text-white/40">
                          {formatDate(s.createdAt, locale)} · {ORDER_STATUS_LABEL[s.status] ?? s.status}
                        </p>
                      </div>
                      <p className="display-num shrink-0 text-[12px] font-bold text-primary">{formatCurrency(s.total, locale)}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card className="p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <ClipboardList size={15} className="text-primary" />
              <h2 className="text-[13px] font-extrabold">{bi('نیاز به تغییر؟', 'Need a change?')}</h2>
            </div>
            <p className="mt-2 text-[11.5px] leading-6 text-white/45">
              {bi('تغییر تعداد، آدرس تحویل یا زمان بارگیری پس از تأیید فنی، تنها با هماهنگی کارشناس فروش ممکن است.', 'Changes to quantity, delivery point or loading time after technical confirmation require the sales desk.')}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Link to="/app/support">
                <Button size="sm" variant="outline">
                  <Headset size={14} /> {bi('تیکت پشتیبانی', 'Support ticket')}
                </Button>
              </Link>
              <Link to="/rfq">
                <Button size="sm" variant="ghost">
                  <ClipboardList size={14} /> {bi('استعلام جدید', 'New RFQ')}
                </Button>
              </Link>
            </div>
          </Card>
        </div>
      </div>

      {/* ── print sheet ── */}
      <div className="print-only mt-6 text-brand-charcoal">
        <div className="flex items-center justify-between border-b-2 border-brand pb-2">
          <span className="text-[13px] font-bold">MAHAR</span>
          <span className="text-[10px]">{bi('رسید سفارش', 'Order receipt')}</span>
        </div>
        <table className="mt-3 w-full text-[11px]">
          <tbody>
            <tr>
              <td className="py-1">{bi('شناسه سفارش', 'Order id')}</td>
              <td className="py-1 font-bold">{order.id}</td>
              <td className="py-1">{bi('شرکت', 'company')}</td>
              <td className="py-1 font-bold">{company?.name ?? order.companyId}</td>
            </tr>
            <tr>
              <td className="py-1">{bi('تاریخ ثبت', 'Placed')}</td>
              <td className="py-1">{formatDate(order.createdAt, locale)}</td>
              <td className="py-1">{bi('وضعیت', 'Status')}</td>
              <td className="py-1">{ORDER_STATUS_LABEL[order.status] ?? order.status}</td>
            </tr>
            <tr>
              <td className="py-1">{bi('کد رهگیری', 'Tracking')}</td>
              <td className="py-1">{order.trackingCode || '—'}</td>
              <td className="py-1">{bi('تحویل', 'Delivery')}</td>
              <td className="py-1">{formatDate(order.deliveryDate, locale)}</td>
            </tr>
          </tbody>
        </table>
        <table className="mt-3 w-full border-collapse text-[11px]">
          <thead>
            <tr className="border-b border-brand/30 text-start">
              <th className="py-1 text-start">{bi('کالا', 'Product')}</th>
              <th className="py-1 text-start">{bi('کد', 'Code')}</th>
              <th className="py-1 text-end">{bi('تعداد', 'Qty')}</th>
              <th className="py-1 text-end">{bi('جمع خط', 'Line total')}</th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((l) => (
              <tr key={l.code} className="border-b border-brand/15">
                <td className="py-1">{l.nameFa}</td>
                <td className="py-1">{l.code}</td>
                <td className="py-1 text-end">{`${l.qty} ${l.unit}`}</td>
                <td className="py-1 text-end">{formatCurrency(lineTotal(l), locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-[12px] font-bold">
          {bi('مبلغ قطعی', 'Total')}: {formatCurrency(order.total, locale)} · {bi('مالیات', 'VAT')}: {formatCurrency(order.vat, locale)}
        </p>
        <p className="mt-1 text-[10px]">{db.settings.address} · {db.settings.phone}</p>
      </div>

      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title={bi(`لغو سفارش ${order.id}`, `Cancel ${order.id}`)}
        description={bi('دلیل لغو در تاریخچهٔ سفارش و برای کارشناس فروش ثبت می‌شود.', 'The reason is written to the order history and shown to the sales desk.')}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setCancelOpen(false)}>
              {bi('بازگشت', 'Back')}
            </Button>
            <Button variant="danger" size="sm" onClick={submitCancel}>
              <X size={14} /> {bi('ثبت لغو', 'Cancel the order')}
            </Button>
          </>
        }
      >
        <Field label={bi('دلیل لغو', 'Reason')} hint={bi('هرچه دقیق‌تر، بازگشت اعتبار سریع‌تر انجام می‌شود.', 'More detail means a faster credit release.')}>
          <Textarea
            data-autofocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={bi('مثلاً: تغییر تناژ سقف / تعویق پروژه / انصراف از خرید', 'e.g. slab load changed, project delayed, purchase withdrawn')}
          />
        </Field>
        {order.paidWithCredit ? (
          <p className="mt-3 flex items-start gap-2 rounded-2xl border border-warning/25 bg-warning/[0.05] p-3 text-[11.5px] leading-6 text-warning">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            {bi(`${formatCurrency(order.total, locale)} مصرف‌شده از اعتبار شرکت، پس از لغو آزاد می‌شود.`, `${formatCurrency(order.total, locale)} of used credit will be released after cancellation.`)}
          </p>
        ) : (
          <p className="mt-3 text-[11.5px] leading-6 text-white/45">
            {bi('این سفارش نقدی/چکی است؛ لغو آن تعهد مالی جدیدی ایجاد نمی‌کند.', 'This order was paid by cheque or transfer — cancelling it creates no new financial commitment.')}
          </p>
        )}
      </Modal>
    </div>
  );
}
