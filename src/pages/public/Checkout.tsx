/**
 * MAHAR — cart to order (تسویهٔ سفارش).
 * Reads the live cart through the pricing selectors, validates delivery + credit
 * conditions, then hands everything to `placeOrderFromCart`. Nothing here keeps
 * a copy of marketplace state beyond the checkout form itself.
 */
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Banknote,
  Boxes,
  Building2,
  Calculator,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardList,
  FileText,
  Info,
  Loader2,
  MapPin,
  Minus,
  PackageCheck,
  Percent,
  Plus,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  StickyNote,
  Trash2,
  Truck,
  Wallet,
  X,
  Zap
} from 'lucide-react';
import { PublicFooter, PublicHeader } from '@/components/public-header';
import { MaharArt } from '@/components/mahar-art';
import { Badge, Button, EmptyState, Input, Modal, Textarea } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { CITIES, ORDER_FLOW, ORDER_STATUS_LABEL, STATUS_LABEL } from '@/data/mahar/catalog';
import {
  VAT_RATE,
  addressesOf,
  cartLines,
  cartTotals,
  companyOfUser,
  isQuoteOnly,
  lineTotal,
  productByCode
} from '@/lib/mahar';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';
import { cn, dayKey, storage, uid } from '@/lib/utils';
import type { Address, Order } from '@/types/mahar';

const RECENT_KEY = 'mahar.checkout.last.v1';

interface Form {
  addressId: string;
  deliveryDate: string;
  note: string;
  useCredit: boolean;
}

const freeForm = (): Form => ({ addressId: '', deliveryDate: '', note: '', useCredit: false });

export default function Checkout() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const setCartQty = useMahar((s) => s.setCartQty);
  const removeFromCart = useMahar((s) => s.removeFromCart);
  const clearCart = useMahar((s) => s.clearCart);
  const saveAddress = useMahar((s) => s.saveAddress);
  const placeOrderFromCart = useMahar((s) => s.placeOrderFromCart);
  const toast = useUi((s) => s.toast);
  const navigate = useNavigate();

  const user = db.users.find((u) => u.id === db.currentUserId) ?? null;
  const company = companyOfUser(db, db.currentUserId);
  const addresses = useMemo(() => addressesOf(db, company?.id), [db, company]);

  const [form, setForm] = useState<Form>(freeForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [addressOpen, setAddressOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [placed, setPlaced] = useState<Order | null>(null);
  const [failure, setFailure] = useState('');

  const patch = (p: Partial<Form>) => setForm((f) => ({ ...f, ...p }));
  /** Catalog-free local label pairs are bilingual too. */
  const pair = (p?: [string, string]) => (p ? bi(p[0], p[1]) : '');

  /* ── cart + pricing ── */
  const lines = useMemo(() => cartLines(db, db.currentUserId), [db]);
  const totals = cartTotals(lines);
  const quoteLines = lines.filter((l) => l.unitPrice === 0);
  const pricedLines = lines.filter((l) => l.unitPrice > 0);
  const quoteCodes = quoteLines.map((l) => l.code).join(',');
  const blocked = quoteLines.length > 0;

  const creditAvailable = company ? company.creditLimit - company.creditUsed : 0;
  const creditEnough = !!company && creditAvailable >= totals.total;
  const creditBlockedReason = !company
    ? bi('برای این حساب پروندهٔ شرکتی ثبت نشده است.', 'This account has no company record.')
    : !creditEnough
      ? bi(
          `گردش حساب باز است؛ برای سفارش اعتباری با پشتیبانی مالی هماهنگ کنید (${formatCurrency(creditAvailable, locale)} آزاد از ${formatCurrency(company.creditLimit, locale)}).`,
          `Credit headroom is short — agree terms with finance first (${formatCurrency(creditAvailable, locale)} free of ${formatCurrency(company.creditLimit, locale)}).`
        )
      : '';

  const belowMinimum = totals.net > 0 && totals.net < db.settings.minOrderAmount;
  const maxLead = pricedLines.reduce((m, l) => {
    const p = productByCode(db, l.code);
    return Math.max(m, p?.leadDays ?? 0);
  }, 0);

  /* ── prefill: default address + earliest realistic delivery date ── */
  useEffect(() => {
    const remembered = storage.get<Partial<Form> | null>(RECENT_KEY, null);
    const fallbackAddress = addresses.find((a) => a.isDefault)?.id ?? addresses[0]?.id ?? '';
    const soon = new Date();
    soon.setDate(soon.getDate() + Math.max(3, maxLead));
    setForm((f) => ({
      ...f,
      addressId: f.addressId || (remembered?.addressId && addresses.some((a) => a.id === remembered.addressId) ? remembered.addressId : fallbackAddress),
      deliveryDate: f.deliveryDate || dayKey(soon),
      note: f.note || remembered?.note || ''
    }));
  }, [addresses.length, maxLead]);

  const chosenAddress = addresses.find((a) => a.id === form.addressId);

  const stockGap = pricedLines.flatMap((l) => {
    const p = productByCode(db, l.code);
    if (!p) return [];
    const free = p.stockQty - p.reservedQty;
    return l.qty > free ? [{ code: p.code, nameFa: p.nameFa, qty: l.qty, free, unit: p.unit, leadDays: p.leadDays }] : [];
  });

  /* ── validation ── */
  const moqShort = pricedLines.flatMap((l) => {
    const p = productByCode(db, l.code);
    return p && l.qty < p.moq ? [{ code: p.code, nameFa: p.nameFa, qty: l.qty, moq: p.moq, unit: p.unit }] : [];
  });

  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (blocked)
      e.quote = bi(
        'برخی اقلام سبد قیمت اعلامی ندارند و باید از مسیر استعلام تأمین شوند.',
        'Some cart lines are priced on request and must go through the quote desk.'
      );
    if (moqShort.length)
      e.moq = bi(
        `تعداد ${moqShort.map((x) => x.code).join('، ')} از حداقل سفارش کمتر است.`,
        `Quantities for ${moqShort.map((x) => x.code).join(', ')} are below the minimum order size.`
      );
    if (!form.addressId) e.address = bi('یک نشانی تحویل انتخاب کنید.', 'Choose a delivery address.');
    if (!form.deliveryDate) e.date = bi('تاریخ تحویل را مشخص کنید.', 'Set a delivery date.');
    else if (form.deliveryDate < dayKey(new Date()))
      e.date = bi('تاریخ تحویل نمی‌تواند گذشته باشد.', 'The delivery date cannot be in the past.');
    if (form.useCredit && !creditEnough)
      e.credit = bi('اعتبار کافی برای این مبلغ وجود ندارد.', 'Available credit does not cover this amount.');
    return e;
  };

  const confirm = () => {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      toast(bi('اطلاعات تسویه کامل نیست', 'Checkout details are incomplete'), 'error');
      return;
    }
    setPlacing(true);
    setFailure('');
    const order = placeOrderFromCart({
      addressId: form.addressId,
      deliveryDate: form.deliveryDate,
      note: form.note.trim(),
      paidWithCredit: form.useCredit
    });
    setPlacing(false);
    if (!order) {
      const msg = bi('سفارش ثبت نشد — سبد خالی است یا تنها اقلام استعلامی دارد.', 'Order was not created — the cart is empty or holds quote-only lines.');
      setFailure(msg);
      toast(msg, 'error');
      return;
    }
    storage.set(RECENT_KEY, { addressId: order.addressId, note: order.note });
    setPlaced(order);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const dropQuoteLines = () => {
    quoteLines.forEach((l) => removeFromCart(l.code));
    toast(bi('اقلام استعلامی از سبد حذف شد', 'Quote-only lines removed'), 'info');
  };

  /* ── signed-out guard ── */
  if (!db.currentUserId || !user) {
    return (
      <Shell>
        <div className="mx-auto max-w-2xl px-4 py-20 sm:px-6">
          <EmptyState
            icon={<ShoppingBag size={24} />}
            title={bi('برای ثبت سفارش وارد شوید', 'Sign in to place the order')}
            description={bi(
              'ثبت سفارش به پروندهٔ شرکت، نشانی‌ها و سقف اعتبار شما وصل است. پس از ورود، سبد شما دست‌نخورده می‌ماند.',
              'Orders are tied to your company record, saved addresses and credit limit. Your cart stays untouched until you sign in.'
            )}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link to="/login">
                  <Button>{bi('ورود به حساب', 'Sign in')} <ArrowLeft size={15} /></Button>
                </Link>
                <Link to="/cart">
                  <Button variant="outline">{bi('بازگشت به سبد', 'Back to cart')}</Button>
                </Link>
              </div>
            }
          />
        </div>
      </Shell>
    );
  }

  /* ── success ── */
  if (placed) {
    const stepIndex = Math.max(0, ORDER_FLOW.indexOf(placed.status));
    const pct = Math.round(((stepIndex + 1) / ORDER_FLOW.length) * 100);
    return (
      <Shell>
        <section className="mx-auto max-w-[1400px] px-4 py-10 sm:px-6 lg:py-14">
          <div className="surface animate-rise p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-5">
              <div>
                <span className="eyebrow text-primary/70">{bi('سفارش ثبت شد', 'Order placed')}</span>
                <h1 className="mt-2.5 flex flex-wrap items-center gap-3 text-2xl font-extrabold tracking-tight sm:text-[2rem]">
                  <span className="inline-flex size-11 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary">
                    <CheckCircle2 size={22} />
                  </span>
                  {bi('در انتظار تأیید کارشناس فروش', 'Waiting for sales confirmation')}
                </h1>
                <p className="mt-3 max-w-2xl text-[13px] leading-7 text-white/45">
                  {bi(
                    'سفارش به انبار اعلام شد. پس از تأیید فنی، چینش و بارگیری انجام می‌شود و کد رهگیری در همین پرونده ظاهر می‌گردد.',
                    'The warehouse has been notified. Once the technical sign-off lands, picking and loading follow and a tracking code appears in this record.'
                  )}
                </p>
              </div>
              <div className="rounded-3xl border border-white/[0.07] bg-ink-950/40 p-5">
                <p className="text-[10.5px] text-white/40">{bi('شمارهٔ سفارش', 'Order number')}</p>
                <p className="display-num mt-1 font-mono text-2xl font-black text-primary">{placed.id}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge tone="warning">{ORDER_STATUS_LABEL[placed.status]}</Badge>
                  {placed.paidWithCredit ? (
                    <Badge tone="steel">
                      <Wallet size={11} /> {bi('پرداخت اعتباری', 'On credit')}
                    </Badge>
                  ) : (
                    <Badge tone="primary">
                      <Banknote size={11} /> {bi('پرداخت در محل فاکتور', 'Against invoice')}
                    </Badge>
                  )}
                </div>
              </div>
            </div>

            {/* order flow stepper */}
            <div className="mt-7 rounded-3xl border border-white/[0.07] bg-ink-950/30 p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <p className="text-[12px] font-bold">{bi('مسیر اجرای سفارش', 'Fulfilment flow')}</p>
                <span className="display-num text-[11px] text-white/40">{pct}%</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                <div className="h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: `${pct}%` }} />
              </div>
              <ol className="mt-4 flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                {ORDER_FLOW.map((s, i) => (
                  <li
                    key={s}
                    className={cn(
                      'flex min-w-[7.5rem] flex-1 shrink-0 items-start gap-2 rounded-2xl border p-3 transition duration-500',
                      i <= stepIndex ? 'border-primary/30 bg-primary/[0.07]' : 'border-white/[0.07] bg-white/[0.02]'
                    )}
                  >
                    <span
                      className={cn(
                        'inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
                        i < stepIndex ? 'bg-primary text-on-primary' : i === stepIndex ? 'border border-primary/50 text-primary' : 'border border-white/15 text-white/35'
                      )}
                    >
                      {i < stepIndex ? <Check size={12} /> : formatNumber(i + 1, locale)}
                    </span>
                    <span className="min-w-0">
                      <span className={cn('block truncate text-[11.5px] font-bold', i <= stepIndex ? 'text-white' : 'text-white/40')}>
                        {ORDER_STATUS_LABEL[s]}
                      </span>
                      <span className="mt-0.5 block text-[10px] leading-5 text-white/30">{pair(FLOW_HINT[s])}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { k: bi('مبلغ کل', 'Order total'), v: formatCurrency(placed.total, locale), icon: Wallet },
                { k: bi('تحویل مورد انتظار', 'Expected delivery'), v: formatDate(placed.deliveryDate, locale), icon: CalendarDays },
                { k: bi('اقلام', 'Lines'), v: `${formatNumber(placed.lines.length, locale)} ${bi('قلم', 'lines')}`, icon: Boxes },
                { k: bi('مالیات بر ارزش افزوده', 'VAT'), v: formatCurrency(placed.vat, locale), icon: Percent }
              ].map((c) => (
                <div key={c.k} className="surface-soft p-3.5">
                  <p className="flex items-center gap-1.5 text-[10.5px] text-white/40">
                    <c.icon size={12} className="text-primary/70" /> {c.k}
                  </p>
                  <p className="display-num mt-1.5 text-[13.5px] font-extrabold">{c.v}</p>
                </div>
              ))}
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <Link to={`/app/orders/${placed.id}`}>
                <Button size="lg">
                  <PackageCheck size={16} /> {bi('جزئیات و پیگیری سفارش', 'Order details and tracking')} <ArrowLeft size={15} />
                </Button>
              </Link>
              <Link to="/app/orders">
                <Button size="lg" variant="outline">
                  {bi('همهٔ سفارش‌ها', 'All my orders')}
                </Button>
              </Link>
              <Link to="/catalog">
                <Button size="lg" variant="ghost">
                  {bi('ادامهٔ خرید', 'Keep shopping')}
                </Button>
              </Link>
            </div>

            <p className="mt-5 flex items-start gap-2 text-[11.5px] leading-6 text-white/40">
              <Info size={14} className="mt-0.5 shrink-0 text-primary/60" />
              {bi(
                `فاکتور پس از تأیید سفارش صادر می‌شود. در صورت نیاز به تغییر تاریخ یا سررسید پرداخت، تا پیش از بارگیری از طریق تیکت پشتیبانی اعلام کنید — پاسخ‌گویی تا ${db.settings.responseSlaHours} ساعت کاری.`,
                `The invoice is issued after confirmation. To move the date or terms, raise a support ticket before loading — we reply within ${db.settings.responseSlaHours} working hours.`
              )}
            </p>
          </div>
        </section>
      </Shell>
    );
  }

  /* ── empty cart ── */
  if (!lines.length) {
    return (
      <Shell>
        <section className="mx-auto max-w-[1400px] px-4 py-12 sm:px-6">
          <EmptyState
            icon={<ShoppingCart size={24} />}
            title={bi('سبد خرید خالی است', 'Your cart is empty')}
            description={bi(
              'برای ثبت سفارش، ابتدا اقلام را از کاتالوگ به سبد اضافه کنید. اگر تعداد و مدل را نمی‌دانید، با ماشین‌حساب برآورد بگیرید.',
              'Add lines from the catalog first. Unsure about model and count? Run the jack estimator.'
            )}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link to="/catalog">
                  <Button>
                    <Boxes size={15} /> {bi('رفتن به کاتالوگ', 'Browse catalog')}
                  </Button>
                </Link>
                <Link to="/estimator">
                  <Button variant="outline">
                    <Calculator size={15} /> {bi('ماشین‌حساب تعداد جک', 'Jack estimator')}
                  </Button>
                </Link>
                <Link to="/rfq">
                  <Button variant="ghost">
                    <ClipboardList size={15} /> {bi('ثبت استعلام پروژه', 'Send an RFQ')}
                  </Button>
                </Link>
              </div>
            }
          />
        </section>
      </Shell>
    );
  }

  return (
    <Shell>
      <section className="relative overflow-hidden border-b border-white/[0.07]">
        <div className="mesh pointer-events-none absolute inset-0 opacity-70" />
        <div className="grid-bg pointer-events-none absolute inset-0 opacity-20" />
        <div className="relative mx-auto flex max-w-[1400px] flex-wrap items-end justify-between gap-6 px-4 py-9 sm:px-6 lg:py-11">
          <div>
            <span className="eyebrow text-primary/70">{bi('تسویهٔ سفارش', 'Checkout')}</span>
            <h1 className="mt-2.5 text-[1.9rem] font-black leading-tight tracking-tight sm:text-[2.4rem]">
              {bi('تبدیل سبد به سفارش تأمین', 'Turning the cart into a supply order')}
            </h1>
            <p className="mt-2.5 max-w-2xl text-[13px] leading-7 text-white/45">
              {bi(
                'نشانی کارگاه، زمان تحویل و روش پرداخت را تأیید کنید. قیمت‌ها با تخفیف حجمی همان لحظه محاسبه می‌شود؛ مالیات و کرایه در ادامه اضافه می‌گردد.',
                'Confirm the site address, delivery window and payment route. Prices apply the live volume discount; VAT and freight are added below.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="primary">
              <Boxes size={12} /> {formatNumber(lines.length, locale)} {bi('قلم در سبد', 'cart lines')}
            </Badge>
            <Badge tone="steel">
              <Truck size={12} /> {bi('حداکثر زمان تأمین', 'longest lead')} {toFa(locale, maxLead)} {bi('روز', 'days')}
            </Badge>
            {lines.length > 1 ? (
              <Button variant="ghost" size="sm" onClick={() => setClearOpen(true)}>
                <Trash2 size={14} /> {bi('خالی کردن سبد', 'Empty cart')}
              </Button>
            ) : null}
          </div>
        </div>
      </section>

      <div className="mx-auto grid max-w-[1400px] items-start gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,0.95fr)] lg:py-12">
        {/* ══ left: sections ══ */}
        <div className="space-y-3.5">
          {/* identity */}
          <SectionCard icon={Building2} title={bi('طرف حساب', 'Contracting party')} note={bi('این اطلاعات از پروندهٔ شرکت شما خوانده می‌شود و در فاکتور می‌آید.', 'Read from your company record and printed on the invoice.')}>
            {company ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <InfoTile label={bi('نام شرکت', 'Company')} value={company.name} />
                <InfoTile label={bi('شناسهٔ ملی / مالیاتی', 'Tax ID')} value={company.taxId || bi('ثبت نشده', 'missing')} ltr tone={company.taxId ? undefined : 'warning'} />
                <InfoTile label={bi('کارشناس تماس', 'Contact')} value={`${company.contactName} — ${company.contactRole}`} />
                <InfoTile label={bi('شمارهٔ تماس', 'Phone')} value={company.phone} ltr />
                <InfoTile label={bi('سطح همکاری', 'Tier')} value={pair(TIER_LABEL[company.tier]) || company.tier} />
                <InfoTile label={bi('خرید گذشته', 'Lifetime spend')} value={formatCurrency(company.lifetimeValue, locale)} />
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/25 bg-warning/[0.06] px-4 py-3">
                <p className="flex items-start gap-2 text-[12px] leading-6 text-warning/90">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                  {bi('حساب شما به یک پروندهٔ شرکتی وصل نیست؛ پرداخت اعتباری غیرفعال است.', 'Your account is not linked to a company record, so credit payment is disabled.')}
                </p>
                <Link to="/app/profile">
                  <Button size="sm" variant="outline">{bi('تکمیل پرونده', 'Complete profile')}</Button>
                </Link>
              </div>
            )}
            <p className="mt-3 text-[11px] leading-6 text-white/35">
              {bi('خرید به نام ', 'Ordered by ')}
              <b className="text-white/60">{user.nameFa}</b> — {user.titleFa}
            </p>
          </SectionCard>

          {/* quote-only blocker */}
          {blocked ? (
            <section className="surface border-danger/30 bg-danger/[0.05] p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl border border-danger/30 bg-danger/10 text-danger">
                  <AlertTriangle size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-[15px] font-extrabold text-danger">
                    {bi('این سبد به‌صورت مستقیم قابل سفارش نیست', 'This cart cannot be ordered directly')}
                  </h2>
                  <p className="mt-1.5 text-[12px] leading-6 text-white/50">
                    {bi(
                      'اقلام زیر قیمت اعلامی ندارند (سفارشی یا نیازمند استعلام). برای این‌ها باید پیش‌فاکتور صادر شود؛ یا به مسیر استعلام ببرید یا از سبد حذفشان کنید تا بقیهٔ اقلام ثبت شوند.',
                      'The lines below carry no published price (made-to-order or quote-only). They need a proforma — either move them to the quote desk or drop them so the priced lines can be ordered.'
                    )}
                  </p>
                  <ul className="mt-3 space-y-1.5">
                    {quoteLines.map((l) => (
                      <li key={l.code} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-[12px]">
                        <span className="font-mono text-[10.5px] text-danger">{l.code}</span>
                        <span className="min-w-0 flex-1 truncate font-semibold">{l.nameFa}</span>
                        <span className="display-num text-white/45">
                          {formatNumber(l.qty, locale)} {l.unit}
                        </span>
                        <button onClick={() => removeFromCart(l.code)} className="text-white/35 transition hover:text-danger" aria-label={bi('حذف از سبد', 'remove from cart')}>
                          <X size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3.5 flex flex-wrap gap-2.5">
                    <Button onClick={() => navigate(`/rfq?codes=${encodeURIComponent(quoteCodes)}`)}>
                      <ClipboardList size={15} /> {bi('بردن این اقلام به استعلام', 'Send these lines as an RFQ')}
                    </Button>
                    <Button variant="outline" onClick={dropQuoteLines}>
                      <Trash2 size={15} /> {bi('حذف از سبد و ادامهٔ سفارش', 'Remove them and continue')}
                    </Button>
                  </div>
                </div>
              </div>
            </section>
          ) : null}

          {/* address */}
          <SectionCard
            icon={MapPin}
            title={bi('نشانی تحویل', 'Delivery address')}
            note={bi('نشانی مقصد باید با محل بارگیری خودرو هم‌خوان باشد؛ محدودیت تردد را در یادداشت بنویسید.', 'The destination must match the truck’s access route — note traffic limits below.')}
            error={errors.address}
            aside={<Button variant="outline" size="sm" onClick={() => setAddressOpen(true)}><Plus size={14} /> {bi('افزودن آدرس', 'Add address')}</Button>}
          >
            {addresses.length ? (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {addresses.map((a) => (
                  <div
                    key={a.id}
                    className={cn(
                      'surface-soft p-3.5 transition',
                      form.addressId === a.id ? 'border-primary/45 bg-primary/[0.07]' : 'hover:border-white/25'
                    )}
                  >
                    <button onClick={() => patch({ addressId: a.id })} className="w-full text-start">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[12.5px] font-bold">{a.label}</p>
                        {a.isDefault ? <Badge tone="primary">{bi('پیش‌فرض', 'default')}</Badge> : null}
                      </div>
                      <p className="mt-1 text-[11px] leading-6 text-white/45">{a.city} — {a.street}</p>
                      <p className="mt-1 text-[10.5px] text-white/35" dir="ltr">{a.receiver} · {a.receiverPhone}</p>
                      {a.notes ? <p className="mt-1 text-[10.5px] text-white/30">{bi('محدودیت: ', 'Limits: ')}{a.notes}</p> : null}
                    </button>
                    {!a.isDefault ? (
                      <button
                        onClick={() => {
                          saveAddress({ ...a, isDefault: true });
                          toast(bi('آدرس پیش‌فرض تغییر کرد', 'Default address updated'), 'success');
                        }}
                        className="mt-2 text-[10.5px] font-semibold text-primary hover:underline"
                      >
                        {bi('تنظیم به‌عنوان پیش‌فرض', 'Make this the default')}
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={<MapPin size={20} />}
                title={bi('نشانی ذخیره‌شده‌ای ندارید', 'No saved addresses')}
                description={bi('یک نشانی کارگاه بسازید تا فاکتور و بارنامه درست صادر شود.', 'Create a site address so the invoice and waybill come out right.')}
                action={<Button size="sm" onClick={() => setAddressOpen(true)}><Plus size={14} /> {bi('افزودن آدرس', 'Add address')}</Button>}
              />
            )}
            {chosenAddress ? (
              <p className="mt-3 flex items-start gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-2.5 text-[11.5px] leading-6 text-white/45">
                <Truck size={14} className="mt-0.5 shrink-0 text-primary/70" />
                {bi('بارنامه بر همین نشانی صادر می‌شود. تغییر آن پس از تأیید سفارش فقط با تیکت ممکن است.', 'The waybill is issued to this address. Changing it after confirmation requires a ticket.')}
              </p>
            ) : null}
          </SectionCard>

          {/* delivery date + credit */}
          <div className="grid gap-3.5 sm:grid-cols-2">
            <SectionCard icon={CalendarDays} title={bi('زمان تحویل', 'Delivery window')} note={bi('تاریخ هدف؛ قطعی شدن آن با موجودی انبار و صف بار تعیین می‌شود.', 'Target date — it is finalised against stock and the loading queue.')} error={errors.date}>
              <span className="label">{bi('تاریخ مورد نظر', 'Requested date')}</span>
              <Input type="date" dir="ltr" min={dayKey(new Date())} value={form.deliveryDate} onChange={(e) => patch({ deliveryDate: e.target.value })} className="display-num" />
              <div className="mt-3 flex flex-wrap gap-2">
                {[
                  { d: 3, l: bi('فوری ۳ روزه', 'Urgent 3d') },
                  { d: 7, l: bi('هفتهٔ آینده', 'Next week') },
                  { d: 15, l: bi('نیمه‌ماه', 'Fortnight') }
                ].map((q) => (
                  <button
                    key={q.d}
                    onClick={() => {
                      const dt = new Date();
                      dt.setDate(dt.getDate() + q.d);
                      patch({ deliveryDate: dayKey(dt) });
                    }}
                    className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[11px] font-semibold text-white/55 transition hover:border-primary/35 hover:text-primary"
                  >
                    {q.l}
                  </button>
                ))}
              </div>
              <p className="mt-2.5 text-[10.5px] leading-6 text-white/35">
                {bi(
                  `طولانی‌ترین زمان تأمین در سبد شما ${toFa(locale, maxLead)} روز کاری است، بدون احتساب صف بارگیری.`,
                  `The longest lead time in this cart is ${maxLead} working days, excluding the loading queue.`
                )}
              </p>
            </SectionCard>

            <SectionCard icon={Wallet} title={bi('روش پرداخت', 'Payment route')} note={bi('پرداخت نقدی بر مبنای فاکتور، یا استفاده از سقف اعتبار مصوب شرکت.', 'Cash against invoice, or draw on the company’s approved credit line.')} error={errors.credit}>
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-3">
                <div>
                  <p className="text-[11px] text-white/40">{bi('اعتبار آزاد', 'Free credit')}</p>
                  <p className={cn('display-num mt-0.5 text-[16px] font-extrabold', creditAvailable > 0 ? 'text-success' : 'text-danger')}>
                    {formatCurrency(creditAvailable, locale)}
                  </p>
                </div>
                <div className="text-end">
                  <p className="text-[10.5px] text-white/35">{bi('سقف مصوب', 'Approved limit')}</p>
                  <p className="display-num text-[12px] font-semibold text-white/60">{formatCurrency(company?.creditLimit ?? 0, locale)}</p>
                  <p className="text-[10px] text-white/30">
                    {bi('سررسید', 'expires')} {company ? formatDate(company.creditExpiresAt, locale) : '—'}
                  </p>
                </div>
              </div>
              <label className={cn('mt-3 flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 transition', form.useCredit ? 'border-primary/40 bg-primary/[0.07]' : 'border-white/10 bg-white/[0.02]', !creditEnough && 'opacity-60')}>
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-primary"
                  checked={form.useCredit}
                  disabled={!creditEnough}
                  onChange={(e) => patch({ useCredit: e.target.checked })}
                />
                <span className="min-w-0">
                  <span className="block text-[12.5px] font-bold">{bi('پرداخت اعتباری', 'Pay on credit')}</span>
                  <span className="mt-0.5 block text-[11px] leading-6 text-white/45">
                    {creditEnough
                      ? bi(`کل مبلغ سفارش از ${formatCurrency(creditAvailable, locale)} آزاد کسر می‌شود و تا ${company?.paymentTermsDays ?? 0} روز فرصت تسویه دارید.`, `The order total draws on ${formatCurrency(creditAvailable, locale)} of headroom, settled within ${company?.paymentTermsDays ?? 0} days.`)
                      : creditBlockedReason}
                  </span>
                </span>
              </label>
              {!creditEnough ? (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Link to="/app/credit">
                    <Button size="sm" variant="outline">
                      {bi('گردش اعتبار', 'Credit ledger')}
                    </Button>
                  </Link>
                  <Link to="/contact">
                    <Button size="sm" variant="ghost">
                      {bi('درخواست افزایش سقف', 'Ask for a higher limit')}
                    </Button>
                  </Link>
                </div>
              ) : null}
            </SectionCard>
          </div>

          {/* note */}
          <SectionCard icon={StickyNote} title={bi('یادداشت برای واحد فروش و انبار', 'Note for sales and the warehouse')} note={bi('مرحله‌بندی تحویل، نیاز به جرثقیل، ساعت ورود مجاز.', 'Staging, crane needs, permitted gate hours.')}>
            <Textarea
              value={form.note}
              onChange={(e) => patch({ note: e.target.value })}
              placeholder={bi('مثال: جک‌ها را یک نوبت زودتر برسانید؛ ورود کامیون فقط ۷ تا ۱۱ صبح مجاز است.', 'e.g. deliver the jacks one lot earlier; trucks may enter only 07:00–11:00.')}
              className="min-h-24"
            />
          </SectionCard>

          {/* cart review */}
          <SectionCard
            icon={ShoppingBag}
            title={bi('بازبینی اقلام سبد', 'Review the cart')}
            note={bi('تعداد را با احتساب حداقل سفارش تنظیم کنید؛ حذف قلم مبلغ را بلافاصله به‌روز می‌کند.', 'Adjust counts against the MOQ — removing a line updates the totals instantly.')}
            error={errors.moq}
          >
            <ul className="space-y-2.5">
              {lines.map((l) => {
                const p = productByCode(db, l.code);
                if (!p) return null;
                const free = p.stockQty - p.reservedQty;
                const short = l.qty > free;
                const underMoq = l.qty < p.moq;
                const quoteOnly = isQuoteOnly(p);
                return (
                  <li key={l.code} className={cn('surface-soft p-3', quoteOnly && 'border-warning/25')}>
                    <div className="flex items-start gap-3">
                      <MaharArt code={p.code} kind={p.art} showLabels={false} className="h-14 w-16 shrink-0 rounded-xl" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link to={`/product/${p.code}`} className="text-[13px] font-bold transition hover:text-primary">
                            {p.nameFa}
                          </Link>
                          <span className="font-mono text-[10.5px] text-white/40">{p.code}</span>
                          <Badge tone={quoteOnly ? 'warning' : 'muted'}>{STATUS_LABEL[p.status]}</Badge>
                          {l.discountPct > 0 ? (
                            <Badge tone="primary">
                              <Percent size={10} /> {bi(`٪${toFa(locale, l.discountPct)}`, `${l.discountPct}%`)}
                            </Badge>
                          ) : null}
                        </div>
                        <p className="display-num mt-1 text-[11px] text-white/40">
                          {quoteOnly ? bi('قیمت با استعلام', 'price on request') : formatCurrency(p.price, locale)} / {p.unit}
                          {' · '}
                          {bi('جمع قلم', 'line total')}{' '}
                          <b className="text-white/70">{quoteOnly ? '—' : formatCurrency(lineTotal(l), locale)}</b>
                        </p>
                        {short ? (
                          <p className="mt-1 flex items-center gap-1.5 text-[10.5px] font-semibold text-warning">
                            <AlertTriangle size={12} />
                            {bi(
                              `موجودی آزاد ${formatNumber(free, locale)} ${p.unit} است؛ مازاد در ${toFa(locale, p.leadDays)} روز کاری تأمین می‌شود.`,
                              `Free stock is ${free} ${p.unit}; the balance follows in ${p.leadDays} working days.`
                            )}
                          </p>
                        ) : null}
                        {underMoq ? (
                          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px] font-semibold text-danger">
                            <AlertTriangle size={12} />
                            {bi(
                              `حداقل سفارش این قلم ${formatNumber(p.moq, locale)} ${p.unit} است.`,
                              `The minimum order for this line is ${p.moq} ${p.unit}.`
                            )}
                            <button
                              onClick={() => setCartQty(l.code, p.moq)}
                              className="rounded-lg border border-danger/35 px-2 py-0.5 text-[10px] transition hover:bg-danger/10"
                            >
                              {bi('برسان به حداقل', 'Snap to minimum')}
                            </button>
                          </p>
                        ) : null}
                      </div>
                      <button onClick={() => removeFromCart(l.code)} className="icon-btn size-8 shrink-0 text-white/40 hover:text-danger" aria-label={bi('حذف', 'remove')}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div className="mt-2.5 flex items-center gap-2">
                      <Button variant="outline" size="icon" className="size-9" onClick={() => setCartQty(l.code, Math.max(p.moq, l.qty - p.moq))} aria-label={bi('کم کردن', 'decrease')}>
                        <Minus size={14} />
                      </Button>
                      <Input
                        type="number"
                        min={1}
                        value={l.qty}
                        onChange={(e) => {
                          const n = Math.floor(Number(e.target.value));
                          setCartQty(l.code, Number.isFinite(n) && n > 0 ? n : 1);
                        }}
                        className="display-num w-24 text-center"
                      />
                      <Button variant="outline" size="icon" className="size-9" onClick={() => setCartQty(l.code, l.qty + p.moq)} aria-label={bi('افزایش', 'increase')}>
                        <Plus size={14} />
                      </Button>
                      <span className="text-[11px] text-white/40">
                        {p.unit} · {bi('حداقل', 'min')} <span className="display-num">{formatNumber(p.moq, locale)}</span>
                      </span>
                      <span className="chip ms-auto text-[10.5px]">
                        {bi('تأمین', 'lead')} <span className="display-num text-white/70">{toFa(locale, p.leadDays)}</span> {bi('روز', 'd')}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="mt-3.5 flex flex-wrap gap-2.5">
              <Link to="/cart">
                <Button variant="outline" size="sm">
                  <ArrowRight size={14} /> {bi('ویرایش کامل سبد', 'Edit cart in full')}
                </Button>
              </Link>
              <Link to={`/rfq?codes=${encodeURIComponent(lines.map((l) => l.code).join(','))}`}>
                <Button variant="ghost" size="sm">
                  <ClipboardList size={14} /> {bi('همین اقلام را به استعلام ببر', 'Send these lines as an RFQ')}
                </Button>
              </Link>
            </div>
          </SectionCard>
        </div>

        {/* ══ sticky summary ══ */}
        <aside className="space-y-3.5 lg:sticky lg:top-24">
          <div className="surface p-4 sm:p-5">
            <h2 className="text-[14px] font-extrabold">{bi('ریخت قیمت', 'Price breakdown')}</h2>
            <dl className="mt-3 space-y-2.5 text-[12px]">
              <Row k={bi('جمع اقلام (بدون تخفیف)', 'Cart subtotal')} v={formatCurrency(totals.subtotal, locale)} />
              <Row
                k={bi('تخفیف حجمی', 'Volume discount')}
                v={totals.discount ? `${bi('کسر', '−')} ${formatCurrency(totals.discount, locale)}` : bi('—', '—')}
                tone={totals.discount ? 'success' : undefined}
              />
              <Row k={bi('خالص اقلام', 'Net lines')} v={formatCurrency(totals.net, locale)} strong />
              <Row
                k={bi('کرایهٔ حمل', 'Freight')}
                v={totals.shipping === 0 ? bi('رایگان', 'free') : formatCurrency(totals.shipping, locale)}
                tone={totals.shipping === 0 ? 'success' : undefined}
              />
              <Row k={bi(`مالیات بر ارزش افزوده ٪${toFa(locale, Math.round(VAT_RATE * 100))}`, `VAT ${Math.round(VAT_RATE * 100)}%`)} v={formatCurrency(totals.vat, locale)} />
            </dl>
            <div className="mt-3.5 flex items-center justify-between rounded-2xl border border-primary/25 bg-primary/[0.08] px-4 py-3.5">
              <span className="text-[11.5px] font-semibold text-white/60">{bi('مبلغ قابل پرداخت', 'Amount payable')}</span>
              <span className="display-num text-[17px] font-black text-primary">{formatCurrency(totals.total, locale)}</span>
            </div>
            <ul className="mt-3 space-y-1.5 text-[10.5px] leading-6 text-white/35">
              <li className="flex items-start gap-1.5">
                <Check size={12} className="mt-0.5 shrink-0 text-primary/70" />
                {bi(
                  `خالص سفارش از ${formatCurrency(db.settings.freeShippingFrom, locale)} که بشود، کرایه رایگان است.`,
                  `Freight is free once the net value reaches ${db.settings.freeShippingFrom}.`
                )}
              </li>
              <li className="flex items-start gap-1.5">
                <Check size={12} className="mt-0.5 shrink-0 text-primary/70" />
                {bi('تخفیف حجمی به‌صورت خودکار روی هر قلم اعمال شده است.', 'Volume discount is already applied line by line.')}
              </li>
            </ul>

            {stockGap.length ? (
              <p className="mt-3 flex items-start gap-2 rounded-2xl border border-warning/25 bg-warning/[0.06] px-3.5 py-2.5 text-[11px] leading-6 text-warning/85">
                <Zap size={13} className="mt-0.5 shrink-0" />
                {bi(
                  `${formatNumber(stockGap.length, locale)} قلم بیش از موجودی آزاد انتخاب شده؛ تأمین آن‌ها مرحله‌ای و پس از تأیید پیش‌فاکتور انجام می‌شود.`,
                  `${stockGap.length} line(s) exceed free stock; they are supplied in stages once the proforma is agreed.`
                )}
              </p>
            ) : null}
            {belowMinimum ? (
              <p className="mt-3 flex items-start gap-2 rounded-2xl border border-danger/30 bg-danger/[0.07] px-3.5 py-2.5 text-[11px] leading-6 text-danger">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                {bi(
                  `خالص سفارش از حداقل مبلغ ثبت (${formatCurrency(db.settings.minOrderAmount, locale)}) کمتر است. برای ثبت، تعداد را افزایش دهید یا به مسیر استعلام بروید.`,
                  `Net value is under the ${db.settings.minOrderAmount} minimum. Raise quantities or switch to the quote desk.`
                )}
              </p>
            ) : null}
            {failure ? (
              <p className="mt-3 flex items-start gap-2 rounded-2xl border border-danger/30 bg-danger/[0.07] px-3.5 py-2.5 text-[11px] leading-6 text-danger">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {failure}
              </p>
            ) : null}

            <Button className="mt-4 w-full" size="lg" onClick={confirm} disabled={blocked || placing}>
              {placing ? <Loader2 size={17} className="animate-spin" /> : <CheckCircle2 size={17} />}
              {placing ? bi('در حال ثبت…', 'Placing order…') : bi('ثبت قطعی سفارش', 'Place the order')}
            </Button>
            {blocked ? (
              <p className="mt-2 text-center text-[11px] leading-6 text-warning/80">
                {bi('تا وقتی اقلام استعلامی در سبد هستند، ثبت مستقیم فعال نمی‌شود.', 'Direct submission stays off while quote-only lines remain.')}
              </p>
            ) : (
              <p className="mt-2 flex items-start gap-1.5 text-[10.5px] leading-6 text-white/35">
                <ShieldCheck size={13} className="mt-0.5 shrink-0 text-primary/60" />
                {bi('با ثبت سفارش، شرایط فروش و نحوهٔ محاسبهٔ کرایه و مالیات را می‌پذیرید.', 'Placing the order accepts the sales terms, freight and VAT basis.')}
              </p>
            )}
            <Link to="/cart" className="mt-2 block text-center text-[11.5px] font-semibold text-white/45 transition hover:text-white">
              {bi('بازگشت به سبد خرید', 'Back to the cart')} <ArrowRight size={12} className="inline" />
            </Link>
          </div>

          <div className="surface p-4 sm:p-5">
            <p className="text-[12px] font-extrabold">{bi('خلاصهٔ تحویل', 'Delivery summary')}</p>
            <dl className="mt-2.5 space-y-2 text-[11.5px]">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-white/40">{bi('مقصد', 'Destination')}</dt>
                <dd className="min-w-0 flex-1 text-end font-semibold">
                  {chosenAddress ? `${chosenAddress.label} — ${chosenAddress.city}` : bi('انتخاب نشده', 'not chosen')}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-white/40">{bi('تاریخ هدف', 'Target date')}</dt>
                <dd className="display-num text-end font-semibold">{form.deliveryDate ? formatDate(form.deliveryDate, locale) : '—'}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-white/40">{bi('روش پرداخت', 'Payment')}</dt>
                <dd className="text-end font-semibold">
                  {form.useCredit ? bi('اعتبار شرکت', 'Company credit') : bi('علی‌الحساب / فاکتور', 'Against invoice')}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-white/40">{bi('پاسخگویی', 'SLA')}</dt>
                <dd className="display-num text-end font-semibold">{db.settings.responseSlaHours}h</dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>

      <AddressModal
        open={addressOpen}
        onClose={() => setAddressOpen(false)}
        companyId={company?.id ?? ''}
        cityFallback={chosenAddress?.city ?? CITIES[0]}
        receiverFallback={company?.contactName ?? user.nameFa}
        phoneFallback={company?.phone ?? user.phone}
        onSave={(a) => {
          saveAddress(a);
          patch({ addressId: a.id });
          setAddressOpen(false);
          toast(bi('آدرس ذخیره و انتخاب شد', 'Address saved and selected'), 'success');
        }}
      />

      <Modal
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        title={bi('خالی کردن سبد؟', 'Empty the cart?')}
        description={bi('این کار فقط سبد را پاک می‌کند؛ سفارش‌ها و استعلام‌های شما دست‌نخورده می‌مانند.', 'This clears the cart only — orders and RFQs are untouched.')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setClearOpen(false)}>{bi('انصراف', 'Cancel')}</Button>
            <Button
              variant="danger"
              onClick={() => {
                clearCart();
                setClearOpen(false);
                toast(bi('سبد خالی شد', 'Cart emptied'), 'info');
              }}
            >
              <Trash2 size={15} /> {bi('بله، خالی کن', 'Yes, empty it')}
            </Button>
          </>
        }
      >
        <ul className="max-h-64 space-y-1.5 overflow-y-auto text-[12px]">
          {lines.map((l) => (
            <li key={l.code} className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
              <span className="min-w-0 truncate">{l.nameFa}</span>
              <span className="display-num shrink-0 text-white/45">
                {formatNumber(l.qty, locale)} {l.unit}
              </span>
            </li>
          ))}
        </ul>
      </Modal>
    </Shell>
  );
}

/* ── local presentational helpers ───────────────────────────────────── */

const TIER_LABEL: Record<string, [string, string]> = {
  bronze: ['برنزی — خرید گاه‌به‌گاه', 'Bronze — occasional buyer'],
  silver: ['نقره‌ای — خرید منظم', 'Silver — regular buyer'],
  gold: ['طلایی — شریک تأمین', 'Gold — supply partner'],
  strategic: ['استراتژیک — قرارداد سالانه', 'Strategic — annual framework']
};

const FLOW_HINT: Record<string, [string, string]> = {
  pending: ['بررسی موجودی و قیمت', 'Stock and price check'],
  confirmed: ['تأیید فنی و رزرو انبار', 'Technical sign-off and reservation'],
  picking: ['چینش و بسته‌بندی', 'Picking and packing'],
  loading: ['تحویل به بارگیری', 'Handover to loading'],
  shipped: ['خروج از انبار', 'Out of warehouse'],
  delivered: ['تأیید تحویل در کارگاه', 'Site delivery confirmed']
};

const toFa = (locale: 'fa' | 'en', n: number | string) =>
  locale === 'fa' ? String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]) : String(n);

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-ink-900 text-white">
      <PublicHeader />
      {children}
      <PublicFooter />
    </div>
  );
}

function SectionCard({
  icon: Icon,
  title,
  note,
  children,
  aside,
  error
}: {
  icon: typeof Boxes;
  title: string;
  note?: string;
  children: ReactNode;
  aside?: ReactNode;
  error?: string;
}) {
  return (
    <section className="surface p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
            <Icon size={17} />
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-extrabold leading-6">{title}</h2>
            {note ? <p className="mt-1 max-w-2xl text-[11.5px] leading-6 text-white/40">{note}</p> : null}
          </div>
        </div>
        {aside}
      </div>
      {error ? (
        <p className="mb-3 flex items-center gap-1.5 rounded-2xl border border-danger/30 bg-danger/[0.08] px-3.5 py-2 text-[11.5px] font-semibold text-danger">
          <AlertTriangle size={13} /> {error}
        </p>
      ) : null}
      {children}
    </section>
  );
}

function InfoTile({ label, value, ltr, tone }: { label: string; value: string; ltr?: boolean; tone?: 'warning' }) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-3">
      <p className="text-[10.5px] text-white/40">{label}</p>
      <p className={cn('display-num mt-1 break-words text-[12.5px] font-bold', tone === 'warning' && 'text-warning')} dir={ltr ? 'ltr' : undefined}>
        {value}
      </p>
    </div>
  );
}

function Row({ k, v, strong, tone }: { k: string; v: string; strong?: boolean; tone?: 'success' }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="text-white/45">{k}</dt>
      <dd className={cn('display-num text-end font-semibold', strong && 'text-white', tone === 'success' && 'text-success')}>{v}</dd>
    </div>
  );
}

function AddressModal({
  open,
  onClose,
  companyId,
  onSave,
  cityFallback,
  receiverFallback,
  phoneFallback
}: {
  open: boolean;
  onClose: () => void;
  companyId: string;
  onSave: (a: Address) => void;
  cityFallback: string;
  receiverFallback: string;
  phoneFallback: string;
}) {
  const bi = useBi();
  const [form, setForm] = useState({
    label: '',
    city: cityFallback,
    street: '',
    receiver: receiverFallback,
    receiverPhone: phoneFallback,
    postalCode: '',
    notes: '',
    isDefault: false
  });
  const [touched, setTouched] = useState(false);
  const invalid = form.label.trim().length < 2 || form.street.trim().length < 8;

  if (!companyId) {
    return (
      <Modal open={open} onClose={onClose} title={bi('آدرس ذخیره نمی‌شود', 'Address cannot be saved')} description={bi('حساب شما به پروندهٔ شرکتی وصل نیست.', 'This account is not linked to a company record.')}>
        <p className="text-[12px] leading-7 text-white/50">
          {bi('برای ذخیرهٔ نشانی، ابتدا پروندهٔ شرکت را در پروفایل تکمیل کنید.', 'Complete the company profile first, then addresses can be stored.')}
        </p>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={bi('نشانی تحویل جدید', 'New delivery address')}
      description={bi('بارنامه و فاکتور بر همین نشانی صادر می‌شود.', 'The waybill and invoice follow this address.')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{bi('انصراف', 'Cancel')}</Button>
          <Button
            onClick={() => {
              setTouched(true);
              if (invalid) return;
              onSave({ id: uid('ad'), companyId, ...form, label: form.label.trim(), street: form.street.trim() });
            }}
          >
            <Check size={15} /> {bi('ذخیره و انتخاب', 'Save and use')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3.5 sm:grid-cols-2">
        <div>
          <span className="label">{bi('عنوان', 'Label')}</span>
          <Input
            data-autofocus
            value={form.label}
            onChange={(e) => setForm({ ...form, label: e.target.value })}
            placeholder={bi('کارگاه فاز ۷', 'Workshop phase 7')}
          />
          {touched && form.label.trim().length < 2 ? <p className="mt-1 text-[11px] font-semibold text-danger">{bi('عنوان را بنویسید.', 'Add a label.')}</p> : null}
        </div>
        <div>
          <span className="label">{bi('شهر', 'City')}</span>
          <select className="select" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })}>
            {CITIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <span className="label">{bi('نشانی کامل', 'Full address')}</span>
          <Input value={form.street} onChange={(e) => setForm({ ...form, street: e.target.value })} placeholder={bi('خیابان، کوچه، پلاک', 'Street, lane, plaque')} />
          {touched && form.street.trim().length < 8 ? <p className="mt-1 text-[11px] font-semibold text-danger">{bi('نشانی را کامل بنویسید.', 'Write the full street address.')}</p> : null}
        </div>
        <div>
          <span className="label">{bi('تحویل‌گیرنده', 'Receiver')}</span>
          <Input value={form.receiver} onChange={(e) => setForm({ ...form, receiver: e.target.value })} />
        </div>
        <div>
          <span className="label">{bi('تماس', 'Phone')}</span>
          <Input dir="ltr" value={form.receiverPhone} onChange={(e) => setForm({ ...form, receiverPhone: e.target.value })} />
        </div>
        <div>
          <span className="label">{bi('کد پستی', 'Postal code')}</span>
          <Input dir="ltr" className="display-num" value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} />
        </div>
        <div>
          <span className="label">{bi('محدودیت ورود و بارگیری', 'Access limits')}</span>
          <Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder={bi('ساعت ۷ تا ۱۱، محدودیت ۲۴ تن', '07:00–11:00, 24 t limit')} />
        </div>
        <label className="flex items-center gap-2.5 text-[12px] text-white/60 sm:col-span-2">
          <input type="checkbox" className="size-4 accent-primary" checked={form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} />
          {bi('این نشانی پیش‌فرض باشد', 'Use as the default address')}
        </label>
      </div>
    </Modal>
  );
}
