/**
 * MAHAR cart — the buyer's bill of materials before it becomes an order or a quote.
 * Priced lines and made-to-order lines are kept apart on purpose: only priced lines
 * can be totalled, quoted lines go to the RFQ desk.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Boxes,
  Check,
  ClipboardList,
  Clock,
  FileText,
  Heart,
  Lock,
  MapPin,
  Minus,
  PackageCheck,
  Percent,
  Plus,
  Send,
  ShieldCheck,
  ShoppingCart,
  Tag,
  Trash2,
  Truck,
  Warehouse,
  X
} from 'lucide-react';
import { PublicFooter, PublicHeader } from '@/components/public-header';
import { MaharArt } from '@/components/mahar-art';
import { Badge, Button, EmptyState, Input, Modal } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { STATUS_LABEL, STATUS_TONE } from '@/data/mahar/catalog';
import {
  FREE_SHIPPING_FROM,
  SHIPPING_FLAT,
  VAT_RATE,
  activeProducts,
  cartLines,
  cartOf,
  cartTotals,
  lineTotal,
  productByCode,
  volumeDiscountPct
} from '@/lib/mahar';
import type { CartItem, OrderLine, Product } from '@/types/mahar';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';
import { cn } from '@/lib/utils';

const STEPS = [
  { fa: 'انتخاب اقلام', en: 'Pick lines' },
  { fa: 'بررسی سبد', en: 'Review cart' },
  { fa: 'استعلام یا پرداخت', en: 'Quote or pay' },
  { fa: 'تحویل کارگاه', en: 'Site delivery' }
];

/** Step size for the quantity stepper, derived from the line's MOQ. */
function stepFor(moq: number): number {
  if (moq >= 500) return 100;
  if (moq >= 200) return 50;
  if (moq >= 100) return 25;
  if (moq >= 20) return 5;
  return 1;
}

/** The next volume tier above the current quantity, or null at the top tier. */
function nextTier(qty: number): number | null {
  const now = volumeDiscountPct(qty);
  for (let n = qty + 1; n <= 2000; n += 1) {
    if (volumeDiscountPct(n) > now) return n;
  }
  return null;
}

export default function Cart() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const toast = useUi((s) => s.toast);
  const setCartQty = useMahar((s) => s.setCartQty);
  const setCartNote = useMahar((s) => s.setCartNote);
  const removeFromCart = useMahar((s) => s.removeFromCart);
  const clearCart = useMahar((s) => s.clearCart);
  const addToCart = useMahar((s) => s.addToCart);
  const toggleFavourite = useMahar((s) => s.toggleFavourite);

  const [confirmClear, setConfirmClear] = useState(false);

  const userId = db.currentUserId;
  const signedIn = userId !== null;
  const items = cartOf(db, userId);
  const lines = cartLines(db, userId);

  const rows: { item: CartItem; product: Product; line: OrderLine | undefined }[] = [];
  for (const item of items) {
    const product = productByCode(db, item.code);
    if (!product) continue;
    rows.push({ item, product, line: lines.find((l) => l.code === item.code) });
  }

  const priced = rows.filter((r) => r.product.price > 0);
  const quoted = rows.filter((r) => r.product.price === 0);

  const pricedLines = lines.filter((l) => l.unitPrice > 0);
  const totals = cartTotals(pricedLines);

  const codes = rows.map((r) => r.product.code);
  const rfqHref = codes.length ? `/rfq?codes=${codes.join(',')}` : '/rfq';
  const maxLead = priced.length ? Math.max(...priced.map((r) => r.product.leadDays)) : 0;
  const totalUnits = priced.reduce((s, r) => s + r.item.qty, 0);
  const savedAmount = priced.reduce((s, r) => s + (r.line ? r.line.qty * r.line.unitPrice - lineTotal(r.line) : 0), 0);

  const defaultAddress = useMemo(() => {
    const company = db.users.find((u) => u.id === userId)?.companyId;
    if (!company) return null;
    const list = db.addresses.filter((a) => a.companyId === company);
    return list.find((a) => a.isDefault) ?? list[0] ?? null;
  }, [db, userId]);

  const suggestions = activeProducts(db)
    .filter((p) => p.featured && !codes.includes(p.code))
    .slice(0, 3);

  const changeQty = (product: Product, qty: number) => {
    const clamped = Math.max(product.moq, Math.round(qty));
    if (clamped !== qty) toast(bi(`حداقل سفارش این قلم ${product.moq} ${product.unit} است`, `MOQ for this line is ${product.moq} ${product.unit}`), 'error');
    setCartQty(product.code, clamped);
  };

  return (
    <div className="min-h-screen bg-ink-900 text-white">
      <PublicHeader />
      <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">
        {/* header band */}
        <section className="surface relative overflow-hidden p-5 sm:p-7">
          <div className="mesh pointer-events-none absolute inset-0 opacity-70" />
          <div className="grid-bg pointer-events-none absolute inset-0 opacity-35" />
          <div className="relative flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <span className="eyebrow text-primary/70">{bi('سبد خرید پروژه', 'Project cart')}</span>
              <h1 className="mt-2.5 text-2xl font-extrabold leading-10 tracking-tight sm:text-[1.9rem]">
                {bi('فهرست اقلام، پیش از تبدیل شدن به سفارش', 'The bill of materials, before it becomes an order')}
              </h1>
              <p className="mt-2 max-w-2xl text-[13px] leading-7 text-white/50">
                {bi(
                  'تعداد، یادداشت کارگاهی و تخفیف حجمی هر قلم همین‌جا تنظیم می‌شود. اقلام استعلامی جمع کل را تغییر نمی‌دهند؛ آن‌ها در پیش‌فاکتور قیمت می‌گیرند.',
                  'Quantity, site note and volume discount are set here. Quote-only lines do not move the total — they get priced in the proforma.'
                )}
              </p>
              <div className="mt-3.5 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1">
                  <ShoppingCart size={12} className="text-primary" />
                  {bi('قلم در سبد', 'Lines')}
                  <span className="display-num font-bold text-white/70">{formatNumber(rows.length, locale)}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1">
                  <Boxes size={12} className="text-steel" />
                  {bi('واحد قابل محاسبه', 'Priced units')}
                  <span className="display-num font-bold text-white/70">{formatNumber(totalUnits, locale)}</span>
                </span>
                {quoted.length ? (
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-warning/25 bg-warning/[0.06] px-2.5 py-1 text-warning/85">
                    <ClipboardList size={12} />
                    {formatNumber(quoted.length, locale)} {bi('قلم استعلامی', 'quote-only lines')}
                  </span>
                ) : null}
                {rows.length ? (
                  <button
                    onClick={() => setConfirmClear(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1 text-white/45 transition hover:border-danger/40 hover:text-danger"
                  >
                    <Trash2 size={12} /> {bi('خالی کردن سبد', 'Empty cart')}
                  </button>
                ) : null}
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link to="/catalog">
                <Button variant="outline" size="sm">
                  <ArrowLeft size={14} /> {bi('ادامهٔ خرید از کاتالوگ', 'Keep shopping')}
                </Button>
              </Link>
              <Link to="/estimator">
                <Button variant="ghost" size="sm">
                  <PackageCheck size={14} /> {bi('محاسبهٔ تعداد جک', 'Estimate jack count')}
                </Button>
              </Link>
            </div>
          </div>

          {/* process rail */}
          <ol className="relative mt-5 grid gap-2 border-t border-white/[0.07] pt-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => {
              const active = i === 1 && rows.length > 0;
              const done = i === 0;
              return (
                <li key={s.fa} className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      'inline-flex size-7 shrink-0 items-center justify-center rounded-xl border font-mono text-[11px] font-bold',
                      active
                        ? 'border-primary/40 bg-primary/15 text-primary'
                        : done
                          ? 'border-white/10 bg-white/[0.05] text-white/50'
                          : 'border-white/[0.07] bg-white/[0.02] text-white/25'
                    )}
                  >
                    {done ? <Check size={13} /> : i + 1}
                  </span>
                  <span className={cn('text-[11.5px] font-semibold', active ? 'text-white' : 'text-white/35')}>{bi(s.fa, s.en)}</span>
                </li>
              );
            })}
          </ol>
        </section>

        {/* states */}
        {!signedIn ? (
          <section className="surface mt-5 p-6 sm:p-8">
            <EmptyState
              icon={<Lock size={22} />}
              title={bi('سبد خرید در حساب خریدار ذخیره می‌شود', 'The cart lives on the buyer account')}
              description={bi(
                'وارد حساب شوید تا اقلام انتخابی بین جلسات کاری باقی بماند و بتوانید پیش‌فاکتور بگیرید. مشاهدهٔ کاتالوگ و برگهٔ فنی بدون حساب آزاد است.',
                'Sign in so the selected lines survive between sessions and a proforma can be requested. Catalog and datasheets stay open without an account.'
              )}
              action={
                <div className="flex flex-wrap justify-center gap-2.5">
                  <Link to="/login">
                    <Button size="sm">
                      <Lock size={14} /> {bi('ورود به حساب خریدار', 'Sign in as buyer')}
                    </Button>
                  </Link>
                  <Link to="/catalog">
                    <Button size="sm" variant="outline">
                      {bi('مرور کاتالوگ', 'Browse catalog')}
                    </Button>
                  </Link>
                </div>
              }
            />
          </section>
        ) : !rows.length ? (
          <section className="surface mt-5 p-6 sm:p-8">
            <EmptyState
              icon={<ShoppingCart size={22} />}
              title={bi('سبد خالی است', 'The cart is empty')}
              description={bi(
                'از کاتالوگ، تعداد مورد نظر را تعیین و به سبد اضافه کنید؛ یا مشخصات پروژه را در ماشین‌حساب وارد کنید تا فهرست اقلام آماده شود.',
                'Set a quantity on a catalog card and add it to the cart — or enter the project figures in the estimator to build the list.'
              )}
              action={
                <div className="flex flex-wrap justify-center gap-2.5">
                  <Link to="/catalog">
                    <Button size="sm">
                      <Boxes size={14} /> {bi('رفتن به کاتالوگ', 'Go to catalog')}
                    </Button>
                  </Link>
                  <Link to="/estimator">
                    <Button size="sm" variant="outline">
                      <PackageCheck size={14} /> {bi('ماشین‌حساب جک', 'Jack estimator')}
                    </Button>
                  </Link>
                </div>
              }
            />
            {suggestions.length ? (
              <div className="mt-7 border-t border-white/[0.07] pt-5">
                <p className="eyebrow text-white/30">{bi('پرمصرف‌ترین اقلام مهار', 'MAHAR fast movers')}</p>
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {suggestions.map((p) => (
                    <SuggestionCard key={p.code} product={p} onAdd={() => { addToCart(p.code, p.moq); toast(bi('به سبد اضافه شد', 'Added to the cart'), 'success'); }} />
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        ) : (
          <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_368px] lg:gap-6">
            {/* ── lines ── */}
            <div className="min-w-0">
              {priced.length ? (
                <section>
                  <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                    <div>
                      <span className="eyebrow text-primary/70">{bi('اقلام قیمت‌دار', 'Priced lines')}</span>
                      <h2 className="mt-1.5 text-lg font-extrabold tracking-tight">
                        {formatNumber(priced.length, locale)} {bi('قلم آمادهٔ سفارش', 'lines ready to order')}
                      </h2>
                    </div>
                    {savedAmount > 0 ? (
                      <span className="inline-flex items-center gap-1.5 rounded-xl border border-primary/25 bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">
                        <Percent size={12} /> {bi('صرفه‌جویی از تخفیف حجمی', 'Saved by volume tiers')}{' '}
                        <span className="display-num">{formatCurrency(savedAmount, locale)}</span>
                      </span>
                    ) : null}
                  </div>

                  <ul className="space-y-3">
                    {priced.map(({ item, product, line }) => {
                      const free = Math.max(0, product.stockQty - product.reservedQty);
                      const overStock = item.qty > free && free > 0;
                      const discount = volumeDiscountPct(item.qty);
                      const unitNet = Math.round(product.price * (1 - discount / 100));
                      const tier = nextTier(item.qty);
                      const isFav = userId ? (db.favourites[userId] ?? []).includes(product.code) : false;
                      return (
                        <li key={item.code} className="animate-rise surface p-4 sm:p-5">
                          <div className="flex items-start gap-2.5 sm:gap-3">
                            <Link
                              to={`/product/${product.code}`}
                              className="w-[64px] shrink-0 overflow-hidden rounded-2xl border border-white/[0.07] bg-ink-950/40 transition hover:border-primary/40 sm:w-28"
                            >
                              <MaharArt code={product.code} kind={product.art} showLabels={false} />
                            </Link>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded-lg border border-primary/25 bg-primary/10 px-2 py-0.5 font-mono text-[10.5px] font-bold text-primary">
                                  {product.code}
                                </span>
                                <Badge tone={STATUS_TONE[product.status] ?? 'neutral'}>{STATUS_LABEL[product.status]}</Badge>
                                {discount > 0 ? (
                                  <span className="inline-flex items-center gap-1 rounded-lg border border-primary/25 bg-primary/[0.08] px-2 py-0.5 text-[10.5px] font-semibold text-primary">
                                    <Percent size={11} /> {formatNumber(discount, locale)}٪ {bi('تخفیف حجمی', 'volume tier')}
                                  </span>
                                ) : null}
                              </div>

                              <Link to={`/product/${product.code}`} className="mt-1.5 block text-[14px] font-extrabold leading-6 transition hover:text-primary">
                                {product.nameFa}
                              </Link>
                              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-white/35">
                                <span>{product.family}</span>
                                <span className="text-white/15">·</span>
                                <span>
                                  {bi('افزوده‌شده', 'added')} {formatDate(item.addedAt, locale)}
                                </span>
                                <span className="text-white/15">·</span>
                                <span>{product.warehouse}</span>
                              </p>

                              {/* quantity */}
                              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                                <div className="flex items-center overflow-hidden rounded-2xl border border-white/10 bg-ink-850/80">
                                  <button
                                    onClick={() => changeQty(product, item.qty - stepFor(product.moq))}
                                    disabled={item.qty <= product.moq}
                                    className="inline-flex size-9 shrink-0 items-center justify-center text-white/55 transition hover:text-white disabled:opacity-30"
                                    aria-label={bi('کاهش تعداد', 'Decrease quantity')}
                                  >
                                    <Minus size={14} />
                                  </button>
                                  <input
                                    type="number"
                                    value={item.qty}
                                    min={product.moq}
                                    onChange={(e) => {
                                      const n = Number(e.target.value);
                                      setCartQty(product.code, Number.isFinite(n) && n > 0 ? Math.max(product.moq, Math.round(n)) : product.moq);
                                    }}
                                    className="display-num w-14 border-0 bg-transparent text-center text-[13.5px] font-extrabold text-white outline-none sm:w-16"
                                    aria-label={bi('تعداد', 'Quantity')}
                                  />
                                  <button
                                    onClick={() => changeQty(product, item.qty + stepFor(product.moq))}
                                    className="inline-flex size-9 shrink-0 items-center justify-center text-white/55 transition hover:text-white"
                                    aria-label={bi('افزایش تعداد', 'Increase quantity')}
                                  >
                                    <Plus size={14} />
                                  </button>
                                </div>
                                <span className="text-[10.5px] text-white/35">
                                  {bi('حداقل', 'MOQ')} <span className="display-num font-bold text-white/55">{formatNumber(product.moq, locale)}</span> {product.unit}
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  {[1, 2, 5].map((m) => (
                                    <button
                                      key={m}
                                      onClick={() => setCartQty(product.code, product.moq * m)}
                                      className={cn(
                                        'rounded-xl border px-2 py-0.5 text-[10.5px] font-semibold transition',
                                        item.qty === product.moq * m
                                          ? 'border-primary/40 bg-primary/10 text-primary'
                                          : 'border-white/10 bg-white/[0.03] text-white/40 hover:text-white'
                                      )}
                                    >
                                      {formatNumber(product.moq * m, locale)}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {tier ? (
                                <p className="mt-2 text-[11px] leading-6 text-white/40">
                                  <Percent size={11} className="me-1 inline-block align-[-1px] text-primary/70" />
                                  {bi(
                                    `با ${formatNumber(tier, locale)} ${product.unit} این ردیف، پلهٔ بالاتر تخفیف فعال می‌شود.`,
                                    `At ${tier} ${product.unit} this line moves up a discount tier.`
                                  )}
                                </p>
                              ) : discount > 0 ? (
                                <p className="mt-2 text-[11px] text-white/40">{bi('این قلم در بالاترین پلهٔ تخفیف حجمی است.', 'This line already sits at the top volume tier.')}</p>
                              ) : null}

                              {overStock ? (
                                <p className="mt-2 flex items-start gap-1.5 rounded-2xl border border-warning/20 bg-warning/[0.06] px-3 py-2 text-[11px] leading-6 text-warning/85">
                                  <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                                  {bi(
                                    `موجودی آزاد این انبار ${formatNumber(free, locale)} ${product.unit} است؛ برای تعداد بیشتر، زمان ساخت دوم در استعلام پرسیده می‌شود.`,
                                    `Only ${free} ${product.unit} are free at this depot — ask about a second build in the RFQ for larger quantities.`
                                  )}
                                </p>
                              ) : null}

                              {/* site note */}
                              <div className="mt-3">
                                <label className="label" htmlFor={`note-${product.code}`}>
                                  {bi('یادداشت کارگاهی این قلم', 'Site note for this line')}
                                </label>
                                <Input
                                  id={`note-${product.code}`}
                                  value={item.note}
                                  onChange={(e) => setCartNote(product.code, e.target.value)}
                                  placeholder={bi('مثلاً: تحویل مرحله‌ای، فاز ۲ — بارگیری صبح', 'e.g. staged delivery, phase 2 — morning loading')}
                                  className="!text-[12px]"
                                />
                              </div>
                            </div>

                            {/* money + actions */}
                            <div className="w-[86px] shrink-0 text-end sm:w-[136px]">
                              <p className="display-num text-[12.5px] font-extrabold leading-6 text-primary sm:text-[15px]">
                                {formatCurrency(line ? lineTotal(line) : unitNet * item.qty, locale)}
                              </p>
                              <p className="mt-0.5 text-[10px] leading-5 text-white/35 sm:text-[10.5px]">
                                <span className="display-num">{formatCurrency(unitNet, locale)}</span> × {formatNumber(item.qty, locale)}
                              </p>
                              {discount > 0 ? (
                                <p className="display-num mt-0.5 text-[10px] leading-5 text-white/25 line-through">{formatCurrency(product.price * item.qty, locale)}</p>
                              ) : null}
                              <div className="mt-2.5 flex flex-col items-end gap-1.5">
                                <Link to={`/product/${product.code}`} aria-label={bi('برگهٔ فنی این قلم', 'Open the datasheet for this line')}>
                                  <Button size="sm" variant="ghost" className="!h-8 !px-2 !text-[11px] sm:!px-2.5">
                                    <FileText size={13} /> <span className="hidden sm:inline">{bi('برگهٔ فنی', 'Datasheet')}</span>
                                  </Button>
                                </Link>
                                <div className="flex gap-1.5">
                                  <button
                                    onClick={() => {
                                      toggleFavourite(product.code);
                                      toast(isFav ? bi('از علاقه‌مندی‌ها حذف شد', 'Removed from saved') : bi('به علاقه‌مندی‌ها اضافه شد', 'Saved for later'), 'info');
                                    }}
                                    className={cn('icon-btn size-8', isFav && 'border-primary/40 text-primary')}
                                    aria-label={bi('ذخیره برای بعد', 'Save for later')}
                                    title={bi('ذخیره برای بعد', 'Save for later')}
                                  >
                                    <Heart size={14} className={isFav ? 'fill-current' : undefined} />
                                  </button>
                                  <button
                                    onClick={() => {
                                      removeFromCart(product.code);
                                      toast(bi('قلم از سبد حذف شد', 'Line removed from the cart'), 'info');
                                    }}
                                    className="icon-btn size-8 text-white/40 transition hover:border-danger/40 hover:text-danger"
                                    aria-label={bi('حذف از سبد', 'Remove from cart')}
                                    title={bi('حذف از سبد', 'Remove from cart')}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : (
                <section className="surface p-5">
                  <EmptyState
                    icon={<ClipboardList size={20} />}
                    title={bi('قلم قیمت‌داری در سبد نیست', 'No priced line in the cart')}
                    description={bi(
                      'اقلام استعلامی در سبد جمع نمی‌شوند؛ برای آن‌ها پیش‌فاکتور بگیرید تا قیمت و زمان ساخت اعلام شود.',
                      'Quote-only lines are not totalled — request a proforma so price and build time come back.'
                    )}
                    action={
                      <Link to="/catalog">
                        <Button size="sm">{bi('دیدن اقلام قیمت‌دار', 'Browse priced lines')}</Button>
                      </Link>
                    }
                  />
                </section>
              )}

              {/* quote-only block */}
              {quoted.length ? (
                <section className="mt-6 border-t border-white/[0.07] pt-6">
                  <div className="rounded-3xl border border-steel/25 bg-steel/[0.06] p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="flex items-center gap-2 text-[14px] font-extrabold">
                          <ClipboardList size={16} className="text-steel" />
                          {bi('اقلام استعلامی همین سبد', 'Quote-only lines in this cart')}
                        </h2>
                        <p className="mt-1.5 max-w-2xl text-[11.5px] leading-6 text-white/45">
                          {bi(
                            'این ردیف‌ها در جمع کل حساب نمی‌شوند. با یک دکمه، همان تعداد و یادداشت‌ها به صفحهٔ استعلام منتقل می‌شود تا پیش‌فاکتور کامل بیاید.',
                            'These rows are excluded from the total. One tap carries the same quantities and notes to the RFQ page so the proforma arrives complete.'
                          )}
                        </p>
                      </div>
                      <Link to={rfqHref}>
                        <Button size="sm" variant="steel">
                          <Send size={14} /> {bi('تبدیل به استعلام', 'Turn into an RFQ')}
                        </Button>
                      </Link>
                    </div>

                    <ul className="mt-4 space-y-2.5">
                      {quoted.map(({ item, product }) => (
                        <li key={item.code} className="surface-soft flex flex-wrap items-center gap-3 p-2.5">
                          <div className="w-20 shrink-0 overflow-hidden rounded-xl border border-white/[0.06] bg-ink-950/40">
                            <MaharArt code={product.code} kind={product.art} showLabels={false} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-mono text-[10.5px] text-primary/70">{product.code}</p>
                            <Link to={`/product/${product.code}`} className="block truncate text-[12.5px] font-bold transition hover:text-primary">
                              {product.nameFa}
                            </Link>
                            <p className="mt-0.5 truncate text-[10.5px] text-white/35">
                              {product.warehouse} · {bi('آماده‌سازی', 'lead')}{' '}
                              <span className="display-num">{formatNumber(product.leadDays, locale)}</span> {bi('روز کاری', 'workdays')}
                            </p>
                            {item.note ? <p className="mt-0.5 truncate text-[10.5px] text-white/30">{bi('یادداشت', 'note')}: {item.note}</p> : null}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="chip display-num">
                              {formatNumber(item.qty, locale)} {product.unit}
                            </span>
                            <Badge tone="muted">{bi('استعلامی', 'On request')}</Badge>
                            <button
                              onClick={() => {
                                removeFromCart(product.code);
                                toast(bi('قلم استعلامی از سبد حذف شد', 'Quote line removed'), 'info');
                              }}
                              className="icon-btn size-8 text-white/40 transition hover:border-danger/40 hover:text-danger"
                              aria-label={bi('حذف از سبد', 'Remove from cart')}
                            >
                              <X size={14} />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>

                    <div className="mt-3 flex flex-wrap gap-2 border-t border-white/[0.07] pt-3 text-[11px] text-white/40">
                      {quoted.map((r) => (
                        <button
                          key={r.product.code}
                          onClick={() => {
                            removeFromCart(r.product.code);
                            toast(bi('به فهرست علاقه‌مندی منتقل شد', 'Moved to saved items'), 'info');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1 transition hover:border-primary/35 hover:text-primary"
                        >
                          <Heart size={12} /> {bi(`نگه‌داشتن ${r.product.code}`, `Keep ${r.product.code} for later`)}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>
              ) : null}

              {/* suggestions */}
              {suggestions.length ? (
                <section className="mt-6 border-t border-white/[0.07] pt-6">
                  <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                    <div>
                      <span className="eyebrow text-primary/70">{bi('متعلقات پیشنهادی', 'Suggested add-ons')}</span>
                      <h2 className="mt-1.5 text-lg font-extrabold tracking-tight">{bi('پرمصرف‌ترین‌های انبار', 'The depot’s fastest movers')}</h2>
                    </div>
                    <Link to="/catalog?sort=stock" className="text-[11.5px] font-semibold text-primary hover:underline">
                      {bi('دیدن همه', 'See all')} ←
                    </Link>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {suggestions.map((p) => (
                      <SuggestionCard
                        key={p.code}
                        product={p}
                        onAdd={() => {
                          addToCart(p.code, p.moq);
                          toast(bi(`${p.nameFa} با حداقل سفارش به سبد اضافه شد`, `${p.nameFa} added at MOQ`), 'success');
                        }}
                      />
                    ))}
                  </div>
                </section>
              ) : null}

              {/* handling note */}
              <section className="surface mt-6 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h2 className="flex items-center gap-2 text-[13.5px] font-extrabold">
                      <Truck size={15} className="text-primary" /> {bi('قبل از ثبت سفارش', 'Before you place the order')}
                    </h2>
                    <ul className="mt-2.5 grid gap-2 sm:grid-cols-2">
                      {[
                        bi('بارگیری با کامیون ۱۰ تن انجام می‌شود؛ برای محل پروژه، کرین محلی را هماهنگ کنید.', 'Loading runs on a 10-tonne truck; arrange a local crane for the site.'),
                        bi('تخلیه با ماشین کمرشکن یا تریلی ۳۰ تن، بسته به حجم سفارش.', 'Unloading by articulated truck or 30-tonne trailer, depending on volume.'),
                        bi('تحویل مرحله‌ای برای پروژه‌های چندفازی در استعلام قابل درخواست است.', 'Staged delivery for multi-phase projects can be requested in the RFQ.'),
                        bi('تغییر تعداد پس از تأیید سفارش، به تأیید انبار نیاز دارد.', 'Quantity changes after confirmation need warehouse approval.')
                      ].map((line) => (
                        <li key={line} className="flex items-start gap-2 text-[11.5px] leading-6 text-white/45">
                          <Check size={13} className="mt-1 shrink-0 text-primary/70" /> {line}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <Link to="/guide/delivery-and-loading">
                    <Button size="sm" variant="outline">
                      <FileText size={14} /> {bi('راهنمای بارگیری', 'Loading guide')}
                    </Button>
                  </Link>
                </div>
              </section>
            </div>

            {/* ── summary ── */}
            <aside className="lg:sticky lg:top-20">
              <div className="surface p-4 sm:p-5">
                <h2 className="flex items-center gap-2 text-[14px] font-extrabold">
                  <ShoppingCart size={16} className="text-primary" /> {bi('خلاصهٔ سفارش', 'Order summary')}
                </h2>

                {pricedLines.length ? (
                  <>
                    <dl className="mt-3.5 space-y-2.5 text-[12.5px]">
                      <SumRow label={bi('جمع اقلام', 'Subtotal')} value={formatCurrency(totals.subtotal, locale)} />
                      {totals.discount > 0 ? (
                        <SumRow
                          label={bi('تخفیف حجمی', 'Volume discount')}
                          value={`− ${formatCurrency(totals.discount, locale)}`}
                          tone="text-primary"
                        />
                      ) : null}
                      <SumRow label={bi('خالص اقلام', 'Net items')} value={formatCurrency(totals.net, locale)} strong />
                      <SumRow
                        label={bi('حمل', 'Shipping')}
                        value={totals.shipping === 0 ? bi('رایگان', 'Free') : formatCurrency(totals.shipping, locale)}
                        tone={totals.shipping === 0 ? 'text-primary' : undefined}
                      />
                      <SumRow
                        label={bi('مالیات بر ارزش افزوده', 'VAT')}
                        value={formatCurrency(totals.vat, locale)}
                        hint={`${formatNumber(Math.round(VAT_RATE * 100), locale)}٪`}
                      />
                    </dl>

                    <div className="mt-3.5 flex items-end justify-between gap-3 border-t border-white/[0.08] pt-3.5">
                      <div>
                        <p className="text-[11px] text-white/40">{bi('مبلغ قابل پرداخت', 'Amount due')}</p>
                        <p className="text-[10.5px] text-white/30">{bi('پیش از صدور پیش‌فاکتور', 'before the proforma is issued')}</p>
                      </div>
                      <p className="display-num text-[1.35rem] font-black leading-none text-primary">{formatCurrency(totals.total, locale)}</p>
                    </div>

                    {/* free shipping */}
                    <div className="mt-4 rounded-2xl border border-white/[0.07] bg-ink-950/40 p-3.5">
                      <div className="flex items-center justify-between gap-2 text-[11.5px]">
                        <span className="flex items-center gap-1.5 font-semibold text-white/60">
                          <Truck size={13} className="text-primary" /> {bi('حمل رایگان', 'Free shipping')}
                        </span>
                        <span className="display-num text-white/45">
                          {formatCurrency(totals.net, locale)} / {formatCurrency(FREE_SHIPPING_FROM, locale)}
                        </span>
                      </div>
                      <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
                        <div
                          className={cn('h-full rounded-full transition-[width] duration-500', totals.shipping === 0 ? 'bg-primary' : 'bg-steel/70')}
                          style={{ width: `${Math.min(100, (totals.net / FREE_SHIPPING_FROM) * 100)}%` }}
                        />
                      </div>
                      <p className="mt-2 text-[11px] leading-6 text-white/45">
                        {totals.shipping === 0
                          ? bi('این سفارش از آستانهٔ حمل رایگان گذشته است.', 'This order is past the free-shipping threshold.')
                          : bi(
                              `با ${formatCurrency(FREE_SHIPPING_FROM - totals.net, locale)} دیگر، هزینهٔ ${formatCurrency(SHIPPING_FLAT, locale)} حمل حذف می‌شود.`,
                              `Add ${FREE_SHIPPING_FROM - totals.net} more and the ${SHIPPING_FLAT} freight is removed.`
                            )}
                      </p>
                    </div>
                  </>
                ) : (
                  <div className="mt-3.5 rounded-2xl border border-steel/25 bg-steel/[0.06] px-3.5 py-3 text-[11.5px] leading-6 text-white/50">
                    {bi('سبد فقط شامل اقلام استعلامی است؛ جمع قابل محاسبه‌ای وجود ندارد. پیش‌فاکتور بگیرید.', 'The cart holds quote-only lines, so there is nothing to total. Request a proforma.')}
                  </div>
                )}

                {/* facts */}
                <ul className="mt-4 space-y-2 text-[11.5px]">
                  {maxLead > 0 ? (
                    <Fact icon={<Clock size={13} />} text={bi(`آماده‌سازی تا ${formatNumber(maxLead, locale)} روز کاری از تأیید سفارش`, `Up to ${maxLead} workdays of preparation after confirmation`)} />
                  ) : null}
                  {defaultAddress ? (
                    <Fact
                      icon={<MapPin size={13} />}
                      text={bi(`تحویل به ${defaultAddress.label} — ${defaultAddress.city}، ${defaultAddress.street}`, `Delivering to ${defaultAddress.label} — ${defaultAddress.city}, ${defaultAddress.street}`)}
                    />
                  ) : (
                    <li className="flex items-start gap-2">
                      <MapPin size={13} className="mt-0.5 shrink-0 text-white/30" />
                      <span className="leading-6 text-white/45">{bi('برای این شرکت آدرسی ثبت نشده است.', 'No address is registered for this company yet.')}</span>
                      <Link to="/app/addresses" className="shrink-0 font-semibold text-primary hover:underline">
                        {bi('ثبت آدرس', 'Add one')}
                      </Link>
                    </li>
                  )}
                  <Fact icon={<BadgeCheck size={13} />} text={bi('قیمت‌ها بدون مالیات و حمل است؛ در همین خلاصه افزوده می‌شود.', 'Prices exclude VAT and freight — both are added in this summary.')} />
                  <Fact
                    icon={<Warehouse size={13} />}
                    text={bi('موجودی در لحظهٔ ثبت سفارش از انبار تأیید می‌شود.', 'Stock is confirmed at the depot when the order is placed.')}
                  />
                </ul>

                {/* actions */}
                <div className="mt-4 space-y-2.5">
                  {pricedLines.length ? (
                    <Link to="/checkout" className="block">
                      <Button className="w-full">
                        <ShoppingCart size={16} /> {bi('ادامهٔ فرآیند — ثبت سفارش', 'Continue — place the order')}
                      </Button>
                    </Link>
                  ) : null}
                  <Link to={rfqHref} className="block">
                    <Button variant={pricedLines.length ? 'outline' : 'primary'} className="w-full">
                      <Send size={15} /> {bi('ادامهٔ فرآیند — درخواست استعلام', 'Continue — request a quote')}
                    </Button>
                  </Link>
                  <div className="flex items-center justify-between gap-2 pt-1 text-[10.5px] text-white/30">
                    <span className="flex items-center gap-1.5">
                      <ShieldCheck size={12} className="text-primary/60" /> {bi('پیش از کسر از حساب، پیش‌فاکتور تأیید می‌شود', 'A proforma is confirmed before any debit')}
                    </span>
                    <Link to="/rfq" className="font-semibold text-primary/70 hover:underline">
                      {bi('پیگیری استعلام‌ها', 'Track RFQs')}
                    </Link>
                  </div>
                </div>
              </div>

              {/* codes recap */}
              <div className="surface mt-3.5 p-4">
                <p className="flex items-center gap-2 text-[12px] font-bold">
                  <Tag size={13} className="text-primary" /> {bi('کدهای این سبد', 'Codes in this cart')}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {rows.map((r) => (
                    <Link
                      key={r.product.code}
                      to={`/product/${r.product.code}`}
                      className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-0.5 font-mono text-[10.5px] text-white/50 transition hover:border-primary/40 hover:text-primary"
                    >
                      {r.product.code}
                      <span className="display-num ms-1 text-white/30">×{formatNumber(r.item.qty, locale)}</span>
                    </Link>
                  ))}
                </div>
                <p className="mt-2.5 text-[10.5px] leading-6 text-white/30">
                  {bi('این فهرست را می‌توانید در گفت‌وگو با کارشناس فروش یا در مناقصه ضمیمه کنید.', 'Attach this list to the conversation with the sales desk or to a tender file.')}
                </p>
              </div>
            </aside>
          </div>
        )}
      </main>

      <Modal open={confirmClear} onClose={() => setConfirmClear(false)} title={bi('خالی کردن سبد خرید', 'Empty the cart')}>
        <div className="space-y-4">
          <p className="text-[12.5px] leading-7 text-white/55">
            {bi(
              `همهٔ ${formatNumber(rows.length, locale)} قلم به‌همراه تعداد و یادداشت‌های کارگاهی آن‌ها حذف می‌شود. این اقدام قابل بازگشت نیست؛ اگر فقط یک قلم را می‌خواهید حذف کنید، از همان ردیف استفاده کنید.`,
              `All ${rows.length} lines are removed together with their quantities and site notes. This cannot be undone — to drop a single line, use the remove control on that row.`
            )}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setConfirmClear(false)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                clearCart();
                setConfirmClear(false);
                toast(bi('سبد خرید خالی شد', 'The cart is empty now'), 'info');
              }}
            >
              <Trash2 size={14} /> {bi('بله، خالی کن', 'Yes, empty it')}
            </Button>
          </div>
        </div>
      </Modal>

      <PublicFooter />
    </div>
  );
}

function SumRow({ label, value, hint, tone, strong }: { label: string; value: string; hint?: string; tone?: string; strong?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="flex items-center gap-1.5 text-white/45">
        {label}
        {hint ? <span className="font-mono text-[10px] text-white/25">{hint}</span> : null}
      </dt>
      <dd className={cn('display-num text-end font-semibold', strong ? 'text-[13.5px] text-white' : tone ?? 'text-white/75')}>{value}</dd>
    </div>
  );
}

function Fact({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <li className="flex items-start gap-2 text-white/45">
      <span className="mt-0.5 shrink-0 text-primary/60">{icon}</span>
      <span className="leading-6">{text}</span>
    </li>
  );
}

function SuggestionCard({ product, onAdd }: { product: Product; onAdd: () => void }) {
  const bi = useBi();
  const locale = useLocale();
  const quoteOnly = product.price === 0;
  return (
    <div className="surface surface-lift flex items-center gap-3 p-2.5">
      <Link to={`/product/${product.code}`} className="w-20 shrink-0 overflow-hidden rounded-xl border border-white/[0.06] bg-ink-950/40">
        <MaharArt code={product.code} kind={product.art} showLabels={false} />
      </Link>
      <div className="min-w-0 flex-1">
        <p className="font-mono text-[10px] text-primary/70">{product.code}</p>
        <Link to={`/product/${product.code}`} className="block truncate text-[12.5px] font-bold transition hover:text-primary">
          {product.nameFa}
        </Link>
        <p className="mt-0.5 truncate text-[10.5px] text-white/35">
          {product.family} · {bi('حداقل سفارش', 'MOQ')} <span className="display-num">{formatNumber(product.moq, locale)}</span> {product.unit}
        </p>
        <p className="display-num mt-1 text-[12px] font-bold text-white/70">
          {quoteOnly ? bi('استعلامی', 'On request') : formatCurrency(product.price, locale)}
        </p>
      </div>
      <button
        onClick={onAdd}
        className="icon-btn shrink-0"
        aria-label={bi('افزودن به سبد', 'Add to cart')}
        title={bi('افزودن به سبد', 'Add to cart')}
      >
        <Plus size={15} />
      </button>
    </div>
  );
}
