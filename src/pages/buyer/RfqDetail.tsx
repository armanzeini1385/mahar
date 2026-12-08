/**
 * Buyer panel — RFQ negotiation dossier (route /app/rfq/:id).
 * Ownership-checked: a request belonging to another company renders an access-denied card.
 */
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Check,
  ClipboardList,
  Clock,
  FileText,
  Flag,
  Headset,
  Info,
  Layers,
  MapPin,
  Repeat,
  Send,
  ShieldAlert,
  ShoppingCart,
  Target,
  Timer,
  UserRound,
  Wallet,
  X
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, ProgressRing, StatCard, Textarea } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { can, companyOfUser, currentUser, productByCode, rfqProgressFor, userById } from '@/lib/mahar';
import { RFQ_STATUS_LABEL, STATUS_LABEL, STATUS_TONE } from '@/data/mahar/catalog';
import type { Rfq, RfqStatus } from '@/types/mahar';
import { formatCurrency, formatDate, formatDateTime, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useBi, useLocale } from '@/lib/bi';

const norm = (s: string) => s.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ').trim().toLowerCase();

const toneOf = (s: RfqStatus): 'primary' | 'steel' | 'deep' | 'warning' | 'danger' | 'muted' =>
  s === 'quoted' ? 'primary' : s === 'accepted' ? 'steel' : s === 'ordered' ? 'deep' : s === 'new' ? 'warning' : s === 'rejected' ? 'danger' : 'muted';

/** Days left on a proforma — negative once it has expired. */
function daysLeft(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 864e5);
}

export default function BuyerRfqDetail() {
  const bi = useBi();
  const locale = useLocale();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const db = useMahar();
  const acceptQuote = useMahar((s) => s.acceptQuote);
  const orderFromRfq = useMahar((s) => s.orderFromRfq);
  const setRfqStatus = useMahar((s) => s.setRfqStatus);
  const toast = useUi((s) => s.toast);

  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectNote, setRejectNote] = useState('');
  const [revision, setRevision] = useState('');

  const companyId = companyOfUser(db, db.currentUserId)?.id;
  const role = currentUser(db)?.role ?? 'buyer';
  const mayPrice = can(role, 'rfq.quote');

  const rfq = db.rfqs.find((r) => r.id === id);
  const owned = !!rfq && !!companyId && rfq.companyId === companyId;
  const vatRate = db.settings.vatRate;

  const owner = userById(db, rfq?.ownerId);
  const specialist = userById(db, rfq?.assignedTo);
  const linkedOrders = useMemo(() => (rfq ? db.orders.filter((o) => o.rfqId === rfq.id) : []), [db, rfq]);
  const relatedGuides = useMemo(() => {
    if (!rfq) return [];
    const words = [rfq.projectType, rfq.stage, 'جک', 'قالب', 'داربست', 'سولجر'].map(norm);
    const published = db.guides.filter((g) => g.status === 'published');
    const hits = published.filter((g) => words.some((w) => norm(`${g.title} ${g.excerpt} ${g.tags.join(' ')}`).includes(w)));
    return (hits.length ? hits : published).slice(0, 3);
  }, [db, rfq]);

  if (!rfq || !owned) {
    return (
      <div>
        <PageHeader eyebrow={bi('پنل خریدار', 'Buyer panel')} title={bi('پروندهٔ استعلام', 'RFQ file')} />
        <Card className="border-danger/25 p-6 text-center">
          <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-danger/10 text-danger">
            <ShieldAlert size={24} />
          </div>
          <h2 className="mt-3 text-[15px] font-extrabold">{bi('این استعلام در پروندهٔ شرکت شما نیست', 'This RFQ is not part of your company')}</h2>
          <p className="mx-auto mt-1.5 max-w-md text-[12.5px] leading-6 text-white/45">
            {bi('پیش‌فاکتورها و مشخصات فنی پروژه‌ها محرمانه است و تنها برای شرکت ثبت‌کننده نمایش داده می‌شود.', 'Proforma offers and project specs are confidential to the requesting company.')}
          </p>
          <p className="mt-2 font-mono text-[11px] text-white/30">{id}</p>
          <Link to="/app/rfq" className="mt-4 inline-block">
            <Button size="sm">{bi('بازگشت به استعلام‌ها', 'Back to RFQs')}</Button>
          </Link>
        </Card>
      </div>
    );
  }

  const quote = rfq.quote;
  const quoteNet = quote ? quote.lines.reduce((s, l) => s + l.qty * l.unitPrice * (1 - l.discountPct / 100), 0) : 0;
  const quoteGross = quote ? Math.round(quoteNet + quote.shipping + quoteNet * vatRate) : 0;
  const left = quote ? daysLeft(quote.validUntil) : null;
  const expired = left !== null && left < 0;

  const accepted = rfq.status === 'accepted';
  const ordered = rfq.status === 'ordered';
  const closed = rfq.status === 'closed' || rfq.status === 'rejected';

  const acceptLabel = ordered
    ? bi('این پیش‌فاکتور به سفارش تبدیل شده است', 'This proforma is already converted into an order')
    : accepted
      ? bi('پیش‌فاکتور پذیرفته شده؛ اکنون آن را به سفارش تبدیل کنید', 'Proforma accepted — convert it into an order now')
      : expired
        ? bi('اعتبار پیش‌فاکتور پایان یافته؛ برای قیمت جدید درخواست بازنگری بفرستید', 'The offer has expired — send a revision request for new pricing')
        : quote
          ? bi('پس از تأیید، کارشناس فروش سفارش را قطعی و به انبار ارجاع می‌کند', 'Once confirmed, the sales desk finalises the order and releases it to the warehouse')
          : bi('هنوز پیش‌فاکتوری صادر نشده است', 'No proforma issued yet');

  const runAccept = () => {
    acceptQuote(rfq.id);
    toast(bi(`تأیید ${rfq.id} به میز فروش ارسال شد`, `Acceptance of ${rfq.id} sent to the desk`), 'success');
  };

  const runConvert = () => {
    const order = orderFromRfq(rfq.id);
    if (order) {
      toast(bi(`سفارش ${order.id} ساخته شد`, `Order ${order.id} created`), 'success');
      navigate(`/app/orders/${order.id}`);
    } else {
      toast(bi('امکان ساخت سفارش نیست؛ با پشتیبانی هماهنگ کنید', 'The order could not be created — contact support'), 'error');
    }
  };

  const runReject = () => {
    const text = rejectNote.trim() || bi('پیش‌فاکتور مورد پذیرش قرار نگرفت', 'The proforma was not accepted');
    setRfqStatus(rfq.id, 'closed', text);
    setRejectOpen(false);
    setRejectNote('');
    toast(bi(`پروندهٔ ${rfq.id} بسته شد`, `${rfq.id} closed`), 'info');
  };

  const runRevision = () => {
    const text = revision.trim() || bi('درخواست بازنگری قیمت یا تعداد از سوی خریدار', 'Buyer asked for a revision of price or quantities');
    setRfqStatus(rfq.id, 'review', text);
    setRevision('');
    toast(bi('پرونده برای بازنگری به میز کارشناسی برگشت', 'The file went back to the technical desk'), 'info');
  };

  const progress = rfqProgressFor(rfq.status);

  return (
    <div>
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-2">
            <Link to="/app/rfq" className="text-white/40 hover:text-white">
              {bi('استعلام‌ها', 'RFQs')}
            </Link>
            <span className="text-white/20">/</span>
            <span className="font-mono">{rfq.id}</span>
          </span>
        }
        title={rfq.projectName}
        subtitle={bi(
          `ثبت ${formatDate(rfq.createdAt, locale)} · آخرین به‌روزرسانی ${formatDate(rfq.updatedAt, locale)} · ${formatNumber(rfq.items.length, locale)} قلم درخواستی`,
          `Submitted ${formatDate(rfq.createdAt, locale)} · updated ${formatDate(rfq.updatedAt, locale)} · ${rfq.items.length} requested lines`
        )}
        actions={
          <>
            <Link to={`/rfq?codes=${encodeURIComponent(rfq.items.map((i) => i.code).join(','))}`}>
              <Button variant="outline" size="sm">
                <Repeat size={15} /> {bi('تکرار این استعلام', 'Repeat this RFQ')}
              </Button>
            </Link>
            {quote ? (
              <Button size="sm" disabled={!quote || ordered || closed || accepted} onClick={runAccept} title={acceptLabel}>
                <Check size={15} /> {bi('تأیید پیش‌فاکتور', 'Accept proforma')}
              </Button>
            ) : (
              <Link to="/rfq">
                <Button size="sm">
                  <ClipboardList size={15} /> {bi('استعلام جدید', 'New RFQ')}
                </Button>
              </Link>
            )}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={toneOf(rfq.status)}>{RFQ_STATUS_LABEL[rfq.status] ?? rfq.status}</Badge>
        <Badge tone={rfq.priority === 'urgent' ? 'danger' : 'muted'}>
          <Flag size={11} /> {rfq.priority === 'urgent' ? bi('اولویت فوری', 'Urgent') : bi('اولویت عادی', 'Normal')}
        </Badge>
        <Badge tone="neutral">
          <Building2 size={11} /> {rfq.projectType}
        </Badge>
        <Badge tone="neutral">
          <MapPin size={11} /> {rfq.city}
        </Badge>
        {specialist ? (
          <Badge tone="steel">
            <UserRound size={11} /> {bi('کارشناس', 'specialist')}: {specialist.nameFa}
          </Badge>
        ) : null}
      </div>

      {/* ── decision banner ── */}
      {quote ? (
        <Card className={cn('mt-3.5 p-4 sm:p-5', ordered ? 'border-primary/25' : expired ? 'border-danger/30 bg-danger/[0.04]' : 'border-warning/30 bg-warning/[0.05]')}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className={cn('text-[11px] font-semibold', expired ? 'text-danger' : ordered ? 'text-primary' : 'text-warning')}>
                {ordered ? bi('اقدام تکمیل شده', 'Action complete') : expired ? bi('اعتبار پیش‌فاکتور پایان یافته است', 'The offer has expired') : bi('اقدام مورد نیاز شما', 'Your action is required')}
              </p>
              <h2 className="mt-1 text-[15px] font-extrabold">
                {ordered
                  ? bi('پیش‌فاکتور به سفارش تبدیل شد', 'The proforma became an order')
                  : bi('تأیید پیش‌فاکتور و تبدیل به سفارش', 'Accept the proforma and convert it to an order')}
              </h2>
              <p className="mt-1.5 max-w-xl text-[12px] leading-6 text-white/50">
                {bi(`مبلغ کل ${formatCurrency(quoteGross, locale)} با حمل ${quote.shipping ? formatCurrency(quote.shipping, locale) : bi('رایگان', 'free')} — `, `Total ${formatCurrency(quoteGross, locale)} including ${quote.shipping ? formatCurrency(quote.shipping, locale) : 'free'} freight — `)}
                {acceptLabel}.
              </p>
              {quote.creditUsable ? (
                <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-steel">
                  <Wallet size={13} /> {bi('این پیش‌فاکتور با اعتبار تجاری شرکت قابل تسویه است.', 'This offer can be settled against your trade credit.')}
                </p>
              ) : (
                <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-white/40">
                  <Info size={13} /> {bi('تسویه این پیش‌فاکتور فقط به صورت نقدی/چک امکان‌پذیر است.', 'This offer is payable by cheque or transfer only.')}
                </p>
              )}
            </div>
            <div className="shrink-0 space-y-2 text-end">
              {expired ? (
                <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-danger">
                  <Timer size={13} /> {bi(`منقضی شده در ${formatDate(quote.validUntil, locale)}`, `expired on ${formatDate(quote.validUntil, locale)}`)}
                </p>
              ) : (
                <p className={cn('flex items-center justify-end gap-1.5 text-[11.5px] font-semibold', left !== null && left <= 3 ? 'text-warning' : 'text-white/55')}>
                  <Clock size={13} />
                  {bi(`${formatNumber(Math.max(0, left ?? 0), locale)} روز تا پایان اعتبار`, `${Math.max(0, left ?? 0)} days of validity left`)}
                </p>
              )}
              {ordered ? (
                linkedOrders.length ? (
                  <Link to={`/app/orders/${linkedOrders[0].id}`}>
                    <Button size="sm">
                      <ShoppingCart size={14} /> {bi(`مشاهدهٔ سفارش ${linkedOrders[0].id}`, `Open order ${linkedOrders[0].id}`)}
                    </Button>
                  </Link>
                ) : (
                  <Button size="sm" disabled>
                    <Check size={14} /> {bi('سفارش ساخته شد', 'Order created')}
                  </Button>
                )
              ) : accepted ? (
                <Button size="sm" onClick={runConvert}>
                  <ShoppingCart size={14} /> {bi('تبدیل به سفارش', 'Convert to order')}
                </Button>
              ) : (
                <Button size="sm" disabled={expired || closed} onClick={runAccept} title={acceptLabel}>
                  <Check size={14} /> {bi('تأیید پیش‌فاکتور و تبدیل به سفارش', 'Accept proforma & order')}
                </Button>
              )}
              {!ordered && !closed ? (
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => setRejectOpen(true)}>
                    <X size={14} /> {bi('رد پیشنهاد', 'Decline offer')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!mayPrice}
                    title={bi('قیمت‌گذاری تنها توسط میز فنی انجام می‌شود؛ برای تغییر قیمت درخواست بازنگری بفرستید.', 'Only the technical desk can price — send a revision request instead.')}
                  >
                    <FileText size={14} /> {bi('ویرایش قیمت‌ها', 'Edit prices')}
                  </Button>
                </div>
              ) : null}
              {(expired || closed) && !ordered ? (
                <p className="text-[11px] text-white/35">{acceptLabel}</p>
              ) : null}
            </div>
          </div>
        </Card>
      ) : (
        <Card className="mt-3.5 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-4">
            <ProgressRing value={progress} size={92} stroke={8}>
              <p className="display-num text-[16px] font-extrabold">{progress}%</p>
              <p className="text-[9.5px] text-white/40">{bi('پیشرفت', 'progress')}</p>
            </ProgressRing>
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] font-extrabold">{bi('پیش‌فاکتور هنوز صادر نشده است', 'No proforma issued yet')}</h2>
              <p className="mt-1.5 max-w-xl text-[12px] leading-6 text-white/50">
                {rfq.status === 'new'
                  ? bi('پرونده در صف بررسی فنی است. کارشناس MAHAR تطابق بار مجاز، ارتفاع جک و موجودی انبار را کنترل می‌کند.', 'The file is queued for technical review — load capacity, jack height and stock are being checked.')
                  : bi('کارشناس فنی روی تعداد و مشخصات شما کار می‌کند؛ نتیجه در همین پرونده ثبت می‌شود.', 'The specialist is working on your quantities and specs; the outcome lands in this file.')}
              </p>
              <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-white/40">
                <Clock size={13} /> {bi(`SLA پاسخ ${db.settings.responseSlaHours} ساعت کاری`, `${db.settings.responseSlaHours} working-hour response SLA`)}
              </p>
            </div>
            <Link to="/app/support">
              <Button variant="outline" size="sm">
                <Headset size={14} /> {bi('پیگیری از پشتیبانی', 'Follow up with support')}
              </Button>
            </Link>
          </div>
        </Card>
      )}

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="space-y-3.5">
          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('خلاصهٔ پروژه', 'Project summary')}</h2>
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {[
                { label: bi('نوع پروژه', 'Project type'), value: rfq.projectType, icon: <Building2 size={13} /> },
                { label: bi('مرحلهٔ اجرا', 'Stage'), value: rfq.stage, icon: <Layers size={13} /> },
                { label: bi('شهر', 'City'), value: rfq.city, icon: <MapPin size={13} /> },
                { label: bi('متراژ', 'Area'), value: `${formatNumber(rfq.areaM2, locale)} m²`, icon: <Target size={13} /> },
                { label: bi('تعداد طبقات', 'Floors'), value: formatNumber(rfq.floors, locale), icon: <Layers size={13} /> },
                { label: bi('تحویل مورد نیاز', 'Required by'), value: formatDate(rfq.when, locale), icon: <Clock size={13} /> }
              ].map((c) => (
                <div key={c.label} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                  <p className="flex items-center gap-1.5 text-[10.5px] text-white/40">
                    <span className="text-primary/70">{c.icon}</span>
                    {c.label}
                  </p>
                  <p className="display-num mt-1 text-[12.5px] font-bold">{c.value}</p>
                </div>
              ))}
            </div>
            {rfq.brief ? (
              <div className="mt-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                <p className="text-[10.5px] text-white/40">{bi('توضیح فنی خریدار', 'Buyer’s technical brief')}</p>
                <p className="mt-1 text-[12px] leading-6 text-white/65">{rfq.brief}</p>
              </div>
            ) : null}
            <div className="mt-3 grid gap-2 text-[11.5px] text-white/45 sm:grid-cols-2">
              <p className="flex items-center gap-1.5">
                <MapPin size={12} className="text-primary/70" /> {rfq.address || bi('آدرس ثبت نشده', 'no address given')}
              </p>
              <p className="flex items-center gap-1.5">
                <FileText size={12} className="text-primary/70" /> {rfq.attachment || bi('بدون فایل پیوست', 'no attachment')}
              </p>
              <p className="flex items-center gap-1.5">
                <Info size={12} className="text-primary/70" /> {bi('روش تحویل', 'delivery method')}: {rfq.delivery || '—'}
              </p>
              <p className="flex items-center gap-1.5">
                <Timer size={12} className="text-primary/70" /> {bi('شناسهٔ مرجع', 'reference')}: {rfq.ref || '—'}
              </p>
            </div>
            {rfq.itemNote ? (
              <p className="mt-3 text-[11.5px] leading-6 text-white/40">
                {bi('یادداشت روی اقلام', 'Note on the items')}: {rfq.itemNote}
              </p>
            ) : null}
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-extrabold">{bi('اقلام درخواستی', 'Requested items')}</h2>
                <p className="mt-1 text-[11.5px] text-white/40">{bi('وضعیت تأمین از موجودی و کاتالوگ لحظه‌ای خوانده می‌شود', 'Supply state is read live from the catalog and stock')}</p>
              </div>
              <Link to="/catalog">
                <Button variant="ghost" size="sm">
                  {bi('ویرایش در کاتالوگ', 'Edit in catalog')} <ArrowLeft size={13} />
                </Button>
              </Link>
            </div>

            <div className="mt-3 overflow-x-auto rounded-2xl border border-white/[0.07]">
              <table className="hidden w-full min-w-[680px] text-[12.5px] sm:table">
                <thead>
                  <tr className="border-b border-white/10 bg-white/[0.03] text-[11px] text-white/45">
                    <th className="px-3 py-2.5 text-start font-semibold">{bi('نام کالا', 'Product')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{bi('کد', 'Code')}</th>
                    <th className="px-3 py-2.5 text-end font-semibold">{bi('تعداد', 'Qty')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{bi('یادداشت', 'Note')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{bi('وضعیت تأمین', 'Supply')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rfq.items.map((item) => {
                    const p = productByCode(db, item.code);
                    return (
                      <tr key={item.code} className="border-b border-white/[0.05] last:border-0">
                        <td className="px-3 py-3 font-semibold">{p?.nameFa ?? item.code}</td>
                        <td className="px-3 py-3 font-mono text-[11px] text-white/45">
                          {p ? (
                            <Link to={`/product/${p.code}`} className="hover:text-primary hover:underline">
                              {p.code}
                            </Link>
                          ) : (
                            item.code
                          )}
                        </td>
                        <td className="display-num px-3 py-3 text-end">
                          {formatNumber(item.qty, locale)} <span className="text-[10.5px] text-white/35">{p?.unit ?? ''}</span>
                        </td>
                        <td className="px-3 py-3 text-[11.5px] text-white/45">{item.note || '—'}</td>
                        <td className="px-3 py-3">
                          {p ? (
                            <Badge tone={STATUS_TONE[p.status] ?? 'neutral'}>{STATUS_LABEL[p.status] ?? p.status}</Badge>
                          ) : (
                            <Badge tone="warning">{bi('خارج از کاتالوگ', 'off-catalog')}</Badge>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="mt-3 space-y-2.5 sm:hidden">
              {rfq.items.map((item) => {
                const p = productByCode(db, item.code);
                return (
                  <li key={item.code} className="surface-soft p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-bold">{p?.nameFa ?? item.code}</p>
                        <p className="mt-0.5 font-mono text-[10.5px] text-white/35">{item.code}</p>
                      </div>
                      <p className="display-num shrink-0 text-[12.5px] font-bold">
                        {formatNumber(item.qty, locale)} <span className="text-[10px] text-white/35">{p?.unit ?? ''}</span>
                      </p>
                    </div>
                    {item.note ? <p className="mt-1.5 text-[11px] leading-5 text-white/45">{item.note}</p> : null}
                    <div className="mt-2">
                      {p ? (
                        <Badge tone={STATUS_TONE[p.status] ?? 'neutral'}>{STATUS_LABEL[p.status] ?? p.status}</Badge>
                      ) : (
                        <Badge tone="warning">{bi('خارج از کاتالوگ', 'off-catalog')}</Badge>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>

          {quote ? (
            <Card className="p-4 sm:p-5">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-extrabold">{bi('پیش‌فاکتور صادرشده', 'Issued proforma')}</h2>
                  <p className="mt-1 text-[11.5px] text-white/40">
                    {bi('قیمت‌های کارشناسی، تخفیف حجمی و هزینهٔ حمل', 'Specialist pricing, volume discounts and freight')}
                  </p>
                </div>
                <Badge tone={expired ? 'danger' : 'warning'}>
                  <Timer size={11} /> {bi('معتبر تا', 'valid until')} {formatDate(quote.validUntil, locale)}
                </Badge>
              </div>

              <div className="mt-3 overflow-x-auto rounded-2xl border border-white/[0.07]">
                <table className="w-full min-w-[560px] text-[12.5px]">
                  <thead>
                    <tr className="border-b border-white/10 bg-white/[0.03] text-[11px] text-white/45">
                      <th className="px-3 py-2.5 text-start font-semibold">{bi('کالا', 'Product')}</th>
                      <th className="px-3 py-2.5 text-end font-semibold">{bi('تعداد', 'Qty')}</th>
                      <th className="px-3 py-2.5 text-end font-semibold">{bi('قیمت واحد', 'Unit price')}</th>
                      <th className="px-3 py-2.5 text-end font-semibold">{bi('تخفیف', 'Disc.')}</th>
                      <th className="px-3 py-2.5 text-end font-semibold">{bi('جمع خط', 'Line total')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {quote.lines.map((l) => {
                      const p = productByCode(db, l.code);
                      const total = Math.round(l.qty * l.unitPrice * (1 - l.discountPct / 100));
                      return (
                        <tr key={l.code} className="border-b border-white/[0.05] last:border-0">
                          <td className="px-3 py-3">
                            <p className="font-semibold">{p?.nameFa ?? l.code}</p>
                            <p className="mt-0.5 font-mono text-[10.5px] text-white/35">{l.code}</p>
                          </td>
                          <td className="display-num px-3 py-3 text-end">{formatNumber(l.qty, locale)}</td>
                          <td className="display-num px-3 py-3 text-end">{formatCurrency(l.unitPrice, locale)}</td>
                          <td className="display-num px-3 py-3 text-end">
                            {l.discountPct ? <span className="text-success">{formatNumber(l.discountPct, locale)}٪</span> : <span className="text-white/30">—</span>}
                          </td>
                          <td className="display-num px-3 py-3 text-end font-bold">{formatCurrency(total, locale)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <dl className="mt-4 space-y-2 border-t border-white/10 pt-4 text-[12.5px]">
                <div className="flex items-center justify-between">
                  <dt className="text-white/45">{bi('جمع اقلام پس از تخفیف', 'Net after discounts')}</dt>
                  <dd className="display-num">{formatCurrency(quoteNet, locale)}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-white/45">{bi('حمل', 'Freight')}</dt>
                  <dd className="display-num">{quote.shipping ? formatCurrency(quote.shipping, locale) : bi('رایگان', 'free')}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-white/45">
                    {bi('مالیات ارزش افزوده', 'VAT')} <span className="text-white/25">({formatNumber(Math.round(vatRate * 100), locale)}٪)</span>
                  </dt>
                  <dd className="display-num">{formatCurrency(Math.round(quoteNet * vatRate), locale)}</dd>
                </div>
                <div className="flex items-center justify-between rounded-2xl border border-primary/20 bg-primary/[0.06] px-3.5 py-3">
                  <dt className="font-bold">{bi('مبلغ کل پیش‌فاکتور', 'Proforma total')}</dt>
                  <dd className="display-num text-[15px] font-extrabold text-primary">{formatCurrency(quoteGross, locale)}</dd>
                </div>
              </dl>

              {quote.note ? (
                <div className="mt-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                  <p className="text-[10.5px] text-white/40">{bi('یادداشت کارشناس فروش', 'Sales specialist note')}</p>
                  <p className="mt-1 text-[12px] leading-6 text-white/65">{quote.note}</p>
                </div>
              ) : null}

              {expired ? (
                <p className="mt-3 flex items-start gap-2 rounded-2xl border border-danger/25 bg-danger/[0.05] p-3 text-[11.5px] leading-6 text-danger">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                  {bi('اعتبار این قیمت‌ها تمام شده است. با ثبت درخواست بازنگری، پرونده دوباره به میز فنی می‌رود.', 'These prices have lapsed. Send a revision request to reopen the technical file.')}
                </p>
              ) : null}

              {/* revision request */}
              <div className="mt-4 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                <p className="text-[12.5px] font-bold">{bi('درخواست بازنگری قیمت یا تعداد', 'Ask for a price or quantity revision')}</p>
                <p className="mt-1 text-[11.5px] leading-6 text-white/45">
                  {bi('با ثبت این درخواست، پرونده به وضعیت «در بررسی فنی» بازمی‌گردد و پیش‌فاکتور فعلی دیگر مبنای قیمت نیست. قیمت‌گذاری فقط توسط میز فنی انجام می‌شود.', 'Submitting this moves the file back to “technical review”; the current proforma is no longer binding. Only the desk can price.')}
                </p>
                <Field className="mt-2.5" label={bi('متن درخواست', 'Revision text')}>
                  <Textarea
                    value={revision}
                    onChange={(e) => setRevision(e.target.value)}
                    placeholder={bi('مثلاً: تعداد جک‌ها به ۲۴۰ عدد برسد و حمل به فاز ۷ محاسبه شود.', 'e.g. raise the jack count to 240 and re-price freight to phase 7.')}
                  />
                </Field>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <Button size="sm" onClick={runRevision} disabled={closed}>
                    <Send size={14} /> {bi('ارسال به میز کارشناسی', 'Send back to the desk')}
                  </Button>
                  <span className="text-[11px] text-white/35">{bi('پاسخ معمولاً تا پایان روز کاری', 'usually answered by end of business day')}</span>
                </div>
              </div>
            </Card>
          ) : null}

          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('گردش پرونده', 'File timeline')}</h2>
            <ol className="mt-3 space-y-3">
              {rfq.timeline.map((t, i) => {
                const actor = userById(db, t.actorId);
                return (
                  <li key={`${t.at}-${i}`} className="flex gap-3">
                    <span className="mt-1 flex flex-col items-center">
                      <span
                        className={cn(
                          'flex size-6 shrink-0 items-center justify-center rounded-full border text-[10px]',
                          t.state === 'done'
                            ? 'border-primary/40 bg-primary/15 text-primary'
                            : t.state === 'current'
                              ? 'border-primary bg-primary text-on-primary'
                              : 'border-white/10 bg-white/[0.03] text-white/25'
                        )}
                      >
                        {t.state === 'done' ? <Check size={13} /> : t.state === 'current' ? <Clock size={12} /> : <Timer size={12} />}
                      </span>
                      {i < rfq.timeline.length - 1 ? <span className="mt-1 w-px flex-1 bg-white/10" /> : null}
                    </span>
                    <div className="min-w-0 pb-1">
                      <p className="text-[12.5px] font-semibold">{t.label}</p>
                      <p className="mt-0.5 text-[11.5px] leading-5 text-white/45">{t.detail}</p>
                      <p className="mt-1 text-[10.5px] text-white/30">
                        {formatDateTime(t.at, locale)} · {actor ? `${actor.nameFa} — ${actor.titleFa}` : bi('سامانه', 'system')}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>
        </div>

        {/* ── side rail ── */}
        <div className="space-y-3.5">
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-1">
            <StatCard
              label={bi('ارزش پیش‌فاکتور', 'Proforma value')}
              value={quote ? formatCurrency(quoteGross, locale) : bi('صادر نشده', 'not issued')}
              hint={quote ? bi(`${formatNumber(quote.lines.length, locale)} ردیف قیمت‌گذاری‌شده`, `${quote.lines.length} priced lines`) : bi('پس از بررسی فنی', 'after technical review')}
              icon={<FileText size={17} />}
              tone="primary"
            />
            <StatCard
              label={bi('پیشرفت پرونده', 'File progress')}
              value={`${formatNumber(progress, locale)}٪`}
              hint={RFQ_STATUS_LABEL[rfq.status] ?? rfq.status}
              icon={<Target size={17} />}
              tone="steel"
            />
          </div>

          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('کارشناس پرونده', 'Assigned specialist')}</h2>
            {specialist ? (
              <>
                <p className="mt-2 text-[13px] font-bold">{specialist.nameFa}</p>
                <p className="mt-0.5 text-[11.5px] text-white/45">{specialist.titleFa}</p>
                <p className="mt-1 text-[11.5px] text-white/40" dir="ltr">{specialist.email}</p>
                <p className="mt-1 text-[11.5px] text-white/40" dir="ltr">{specialist.phone}</p>
              </>
            ) : (
              <p className="mt-2 text-[12px] leading-6 text-white/45">{bi('هنوز کارشناسی به این پرونده تخصیص نیافته است.', 'No specialist assigned to this file yet.')}</p>
            )}
            {owner ? (
              <p className="mt-3 text-[11.5px] text-white/40">
                {bi('ثبت‌کننده', 'submitted by')}: <span className="font-semibold text-white/70">{owner.nameFa}</span>
              </p>
            ) : null}
            <Link to="/app/support" className="mt-2.5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-primary hover:underline">
              {bi('هماهنگی جلسهٔ فنی', 'Book a technical call')} <ArrowLeft size={13} />
            </Link>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[15px] font-extrabold">{bi('راهنماهای مرتبط', 'Related guides')}</h2>
              <Link to="/guides" className="text-[11.5px] font-semibold text-primary hover:underline">
                {bi('همه', 'all')}
              </Link>
            </div>
            {relatedGuides.length ? (
              <ul className="space-y-2">
                {relatedGuides.map((g) => (
                  <li key={g.slug}>
                    <Link to={`/guide/${g.slug}`} className="surface-soft flex items-start gap-2.5 p-3 transition hover:border-primary/30">
                      <FileText size={15} className="mt-0.5 shrink-0 text-primary/70" />
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-semibold">{g.title}</p>
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-5 text-white/40">{g.excerpt}</p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[11.5px] text-white/40">{bi('راهنمای منتشرشده‌ای موجود نیست.', 'No published guide yet.')}</p>
            )}
          </Card>

          {linkedOrders.length ? (
            <Card className="p-4 sm:p-5">
              <h2 className="text-[15px] font-extrabold">{bi('سفارش‌های این استعلام', 'Orders from this RFQ')}</h2>
              <ul className="mt-3 space-y-2.5">
                {linkedOrders.map((o) => (
                  <li key={o.id}>
                    <Link to={`/app/orders/${o.id}`} className="surface-soft flex items-center justify-between gap-3 p-3 transition hover:border-primary/30">
                      <div className="min-w-0">
                        <p className="font-mono text-[12px] font-bold text-primary">{o.id}</p>
                        <p className="mt-0.5 text-[11px] text-white/40">{formatDate(o.createdAt, locale)}</p>
                      </div>
                      <p className="display-num shrink-0 text-[12px] font-bold">{formatCurrency(o.total, locale)}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card className="p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <Repeat size={15} className="text-primary" />
              <h2 className="text-[13px] font-extrabold">{bi('تکرار این استعلام', 'Repeat this RFQ')}</h2>
            </div>
            <p className="mt-2 text-[11.5px] leading-6 text-white/45">
              {bi('کدهای این پرونده به فرم استعلام جدید بارگذاری می‌شود؛ فقط تعداد و تاریخ تحویل را اصلاح کنید.', 'The same codes are pre-loaded into a fresh RFQ — adjust only quantities and delivery date.')}
            </p>
            <Link to={`/rfq?codes=${encodeURIComponent(rfq.items.map((i) => i.code).join(','))}`}>
              <Button size="sm" variant="outline" className="mt-2.5 w-full">
                {bi('شروع استعلام با این اقلام', 'Start RFQ with these items')}
              </Button>
            </Link>
          </Card>
        </div>
      </div>

      <Modal
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        title={bi(`رد پیش‌فاکتور ${rfq.id}`, `Decline the offer on ${rfq.id}`)}
        description={bi('پرونده بسته می‌شود و کارشناس فروش برای قیمت جایگزین با شما تماس می‌گیرد.', 'The file is closed and the sales desk may follow up with an alternative.')}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setRejectOpen(false)}>
              {bi('بازگشت', 'Back')}
            </Button>
            <Button variant="danger" size="sm" onClick={runReject}>
              <X size={14} /> {bi('ثبت رد پیشنهاد', 'Decline the offer')}
            </Button>
          </>
        }
      >
        <Field label={bi('دلیل رد (اختیاری)', 'Reason (optional)')} hint={bi('ذکر دلیل، به میز فنی برای پیشنهاد جایگزین کمک می‌کند.', 'A reason helps the desk propose an alternative.')}>
          <Textarea
            data-autofocus
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
            placeholder={bi('مثلاً: خارج از بودجهٔ مرحله / انتخاب تأمین‌کنندهٔ دیگر / تعویق پروژه', 'e.g. over budget for this phase, another supplier chosen, project postponed')}
          />
        </Field>
        <div className="mt-3">
          <Input value={rfq.id} readOnly aria-label={bi('شناسه پرونده', 'File id')} className="font-mono text-[12px]" />
        </div>
        <p className="mt-2 text-[11px] leading-5 text-white/35">
          {bi('اگر فقط قیمت را قبول ندارید، «درخواست بازنگری» گزینهٔ بهتری است؛ پرونده باز می‌ماند.', 'If only the price is the issue, a revision request keeps the file open.')}
        </p>
      </Modal>
    </div>
  );
}
