import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Check, Heart, ListX, Scale, ShoppingCart, Star, Trash2, Truck } from 'lucide-react';
import type { Product } from '@/types/mahar';
import { Badge, Button, Card, EmptyState, PageHeader, StatCard, Tabs } from '@/components/ui';
import { ProductCard } from '@/components/product-card';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { cartOf, compareOf, favouritesOf, isQuoteOnly, stockState } from '@/lib/mahar';
import { formatCurrency, formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';

type SortKey = 'recent' | 'price' | 'name' | 'stock';

export default function BuyerFavourites() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const addToCart = db.addToCart;
  const toggleCompare = db.toggleCompare;
  const toggleFavourite = db.toggleFavourite;
  const toast = useUi((s) => s.toast);

  const [sort, setSort] = useState<SortKey>('recent');
  const [note, setNote] = useState<{ tone: 'ok' | 'warn' | 'danger'; lines: string[] } | null>(null);

  const saved = useMemo(() => favouritesOf(db, db.currentUserId), [db]);
  const compareCodes = useMemo(() => compareOf(db, db.currentUserId).map((p) => p.code), [db]);
  const cartCodes = useMemo(() => new Set(cartOf(db, db.currentUserId).map((i) => i.code)), [db]);
  const addedAt = useMemo(() => {
    const codes = db.currentUserId ? db.favourites[db.currentUserId] ?? [] : [];
    const map = new Map<string, number>();
    codes.forEach((c, i) => map.set(c, i));
    return map;
  }, [db]);

  const free = (p: Product) => p.stockQty - p.reservedQty;
  const st = (p: Product) => stockState(p);

  const sorted = useMemo(() => {
    const list = saved.slice();
    switch (sort) {
      case 'price':
        return list.sort((a, b) => (a.price || Number.MAX_SAFE_INTEGER) - (b.price || Number.MAX_SAFE_INTEGER));
      case 'name':
        return list.sort((a, b) => a.nameFa.localeCompare(b.nameFa, 'fa'));
      case 'stock':
        return list.sort((a, b) => free(b) - free(a));
      case 'recent':
      default:
        return list.sort((a, b) => (addedAt.get(b.code) ?? 0) - (addedAt.get(a.code) ?? 0));
    }
  }, [saved, sort, addedAt]);

  const orderable = sorted.filter((p) => !isQuoteOnly(p) && free(p) > 0);
  const quoteOnly = sorted.filter((p) => isQuoteOnly(p));
  const unavailable = sorted.filter((p) => !isQuoteOnly(p) && free(p) <= 0);
  const limited = sorted.filter((p) => !isQuoteOnly(p) && free(p) > 0 && p.minStock > 0 && free(p) < p.minStock);
  const moqValue = orderable.reduce((s, p) => s + p.price * p.moq, 0);

  const addAllToCart = () => {
    orderable.forEach((p) => addToCart(p.code, p.moq));
    const lines: string[] = [];
    if (orderable.length)
      lines.push(
        bi(
          `${formatNumber(orderable.length, locale)} قلم با حداقل سفارش به سبد اضافه شد (برآورد ${formatCurrency(moqValue, locale)}).`,
          `${orderable.length} line(s) added at MOQ (roughly ${formatCurrency(moqValue, locale)}).`
        )
      );
    if (quoteOnly.length)
      lines.push(
        bi(
          `${quoteOnly.map((p) => p.code).join('، ')} قیمت استعلامی دارد و مستقیم به سبد نمی‌آید؛ از صفحهٔ محصول استعلام ثبت کنید.`,
          `${quoteOnly.map((p) => p.code).join(', ')} are priced on request — send an RFQ from the product page.`
        )
      );
    if (unavailable.length)
      lines.push(
        bi(`${unavailable.map((p) => p.code).join('، ')} فعلاً ناموجود است و اضافه نشد.`, `${unavailable.map((p) => p.code).join(', ')} are out of stock and were skipped.`)
      );
    setNote({ tone: unavailable.length || quoteOnly.length ? 'warn' : 'ok', lines });
    toast(
      orderable.length
        ? bi(`${formatNumber(orderable.length, locale)} قلم به سبد اضافه شد`, `${orderable.length} items added to cart`)
        : bi('قلم قابل سفارشی موجود نبود', 'Nothing available to add'),
      orderable.length ? 'success' : 'error'
    );
  };

  const addAllToCompare = () => {
    let added = 0;
    let skippedFull = 0;
    const already: string[] = [];
    const lines: string[] = [];
    sorted.forEach((p) => {
      if (compareCodes.includes(p.code)) {
        already.push(p.code);
        return;
      }
      const r = toggleCompare(p.code);
      if (r === 'added') added += 1;
      else skippedFull += 1;
    });
    if (added) lines.push(bi(`${formatNumber(added, locale)} مدل به مقایسهٔ فنی اضافه شد.`, `${added} model(s) added to compare.`));
    const nowIn = Math.min(3, compareCodes.length + added);
    lines.push(
      skippedFull
        ? bi(`${formatNumber(skippedFull, locale)} مدل اضافه نشد؛ سقف مقایسه ۳ مدل است. ابتدا یکی را از فهرست مقایسه حذف کنید.`, `${skippedFull} skipped — compare holds 3 models. Remove one first.`)
        : bi(`اکنون ${formatNumber(nowIn, locale)} از ۳ مدل در مقایسه است.`, `Compare now holds ${nowIn} of 3 models.`)
    );
    if (already.length) lines.push(bi(`${already.join('، ')} از قبل در مقایسه بود.`, `${already.join(', ')} was already in compare.`));
    setNote({ tone: skippedFull ? 'warn' : 'ok', lines });
    toast(
      skippedFull ? bi('سقف ۳ مدلی مقایسه پر است', 'Compare is full (3 models)') : bi('به مقایسه اضافه شد', 'Added to compare'),
      skippedFull ? 'error' : 'success'
    );
  };

  const removeUnavailable = () => {
    const doomed = [...quoteOnly, ...unavailable];
    doomed.forEach((p) => toggleFavourite(p.code));
    setNote({
      tone: 'ok',
      lines: [
        doomed.length
          ? bi(`${doomed.map((p) => p.code).join('، ')} از فهرست علاقه‌مندی حذف شد.`, `${doomed.map((p) => p.code).join(', ')} removed from your saved list.`)
          : bi('همهٔ موارد قابل سفارش هستند؛ چیزی برای حذف نبود.', 'Everything saved is orderable — nothing to clean.')
      ]
    });
    toast(doomed.length ? bi('فهرست پاک‌سازی شد', 'List cleaned') : bi('موردی حذف نشد', 'Nothing removed'), doomed.length ? 'info' : 'error');
  };

  const clearAll = () => {
    saved.forEach((p) => toggleFavourite(p.code));
    setNote({ tone: 'danger', lines: [bi('فهرست علاقه‌مندی خالی شد.', 'Your saved list is empty.')] });
    toast(bi('فهرست پاک شد', 'List cleared'), 'info');
  };

  return (
    <div>
      <PageHeader
        eyebrow={bi('فهرست خرید', 'Shortlist')}
        title={bi('محصولات علاقه‌مندی', 'Saved products')}
        subtitle={bi(
          'تجهیزاتی که برای مقایسهٔ فنی و قیمت ذخیره کرده‌اید؛ موجودی و حداقل سفارش هر مدل همین لحظه از انبار خوانده می‌شود.',
          'Models you shortlisted for technical comparison — live stock and MOQ are read from the warehouse right now.'
        )}
        actions={
          <>
            <Link to="/compare">
              <Button variant="outline" size="sm">
                <Scale size={15} /> {bi(`مقایسهٔ فنی (${formatNumber(compareCodes.length, locale)}/3)`, `Compare (${compareCodes.length}/3)`)}
              </Button>
            </Link>
            <Link to="/cart">
              <Button size="sm">
                <ShoppingCart size={15} /> {bi('سبد خرید', 'Cart')}
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={bi('مدل ذخیره‌شده', 'Saved models')} value={formatNumber(sorted.length, locale)} hint={bi('در فهرست خرید شما', 'In your shortlist')} icon={<Heart size={17} />} tone="primary" />
        <StatCard
          label={bi('قابل سفارش', 'Orderable now')}
          value={formatNumber(orderable.length, locale)}
          hint={bi(`برآورد ${formatCurrency(moqValue, locale)} با حداقل سفارش`, `${formatCurrency(moqValue, locale)} at MOQ`)}
          icon={<Check size={17} />}
          tone="steel"
        />
        <StatCard label={bi('قیمت استعلامی', 'Priced on request')} value={formatNumber(quoteOnly.length, locale)} hint={bi('نیازمند استعلام فنی', 'Needs an RFQ')} icon={<Star size={17} />} tone="deep" />
        <StatCard
          label={bi('ناموجود یا محدود', 'Out of stock / low')}
          value={formatNumber(unavailable.length + limited.length, locale)}
          hint={unavailable.length ? bi('برخی برای سفارش آماده نیستند', 'Some are not ready to order') : bi('موجودی همه تأیید شده', 'Stock confirmed for all')}
          icon={<AlertTriangle size={17} />}
          tone={unavailable.length ? 'danger' : 'warning'}
        />
      </div>

      {sorted.length ? (
        <Card className="mt-3.5 p-4 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-[15px] font-extrabold">{bi('عملیات گروهی', 'Bulk actions')}</h2>
              <p className="mt-1 text-[11.5px] text-white/40">
                {bi('حداقل سفارش (MOQ) برای هر مدل رعایت می‌شود؛ قلم‌های استعلامی و ناموجود افزوده نمی‌شوند.', 'MOQ is respected; quote-only and out-of-stock lines are never added.')}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={addAllToCart} disabled={!orderable.length}>
                <ShoppingCart size={14} /> {bi('افزودن موجودها به سبد', 'Add in-stock to cart')}
              </Button>
              <Button size="sm" variant="steel" onClick={addAllToCompare}>
                <Scale size={14} /> {bi('افزودن به مقایسه', 'Add to compare')}
              </Button>
              <Button size="sm" variant="outline" onClick={removeUnavailable} disabled={!quoteOnly.length && !unavailable.length}>
                <ListX size={14} /> {bi('حذف غیرقابل‌سفارش‌ها', 'Clean non-orderable')}
              </Button>
              <Button size="sm" variant="danger" onClick={clearAll}>
                <Trash2 size={14} /> {bi('پاک‌کردن فهرست', 'Clear list')}
              </Button>
            </div>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center gap-2 text-[11px]">
            {[
              { label: bi('آمادهٔ سفارش', 'Ready to order'), value: orderable.length, cls: 'text-success' },
              { label: bi('موجودی محدود', 'Low stock'), value: limited.length, cls: 'text-warning' },
              { label: bi('ناموجود', 'Out of stock'), value: unavailable.length, cls: 'text-danger' },
              { label: bi('استعلامی', 'Quote only'), value: quoteOnly.length, cls: 'text-white/50' },
              { label: bi('در سبد', 'In cart'), value: sorted.filter((p) => cartCodes.has(p.code)).length, cls: 'text-primary' }
            ].map((chip) => (
              <span key={chip.label} className="chip">
                <span className="text-white/45">{chip.label}</span>
                <span className={`display-num font-bold ${chip.cls}`}>{formatNumber(chip.value, locale)}</span>
              </span>
            ))}
          </div>

          {note ? (
            <div
              className={
                note.tone === 'ok'
                  ? 'mt-3.5 rounded-2xl border border-primary/25 bg-primary/[0.06] p-3.5'
                  : note.tone === 'warn'
                    ? 'mt-3.5 rounded-2xl border border-warning/25 bg-warning/[0.06] p-3.5'
                    : 'mt-3.5 rounded-2xl border border-danger/25 bg-danger/[0.06] p-3.5'
              }
            >
              <ul className="space-y-1.5 text-[11.5px] leading-6 text-white/65">
                {note.lines.map((l) => (
                  <li key={l} className="flex items-start gap-2">
                    <span className={note.tone === 'ok' ? 'mt-1.5 size-1.5 shrink-0 rounded-full bg-primary' : note.tone === 'warn' ? 'mt-1.5 size-1.5 shrink-0 rounded-full bg-warning' : 'mt-1.5 size-1.5 shrink-0 rounded-full bg-danger'} />
                    {l}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>
      ) : null}

      {sorted.length ? (
        <>
          <div className="mt-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Tabs
              value={sort}
              onChange={(k) => setSort(k as SortKey)}
              tabs={[
                { key: 'recent', label: bi('اخیرترین', 'Recent') },
                { key: 'price', label: bi('ارزان‌ترین', 'Price') },
                { key: 'name', label: bi('حروف الفبا', 'Name') },
                { key: 'stock', label: bi('بیشترین موجودی', 'Stock') }
              ]}
            />
            <p className="text-[11.5px] text-white/40">
              {bi('برای حذف یک مدل، قلب روی کارت را بزنید.', 'Tap the heart on a card to unsave a model.')}
            </p>
          </div>

          <div className="mt-3.5 grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {sorted.map((p) => (
              <div key={p.code} className="flex flex-col gap-2">
                <ProductCard product={p} />
                <div className="flex flex-wrap items-center gap-1.5">
                  {cartCodes.has(p.code) ? (
                    <Badge tone="primary">
                      <ShoppingCart size={11} /> {bi('در سبد', 'In cart')}
                    </Badge>
                  ) : null}
                  {compareCodes.includes(p.code) ? (
                    <Badge tone="steel">
                      <Scale size={11} /> {bi('در مقایسه', 'In compare')}
                    </Badge>
                  ) : null}
                  {st(p).tone === 'danger' ? (
                    <Badge tone="danger">
                      <AlertTriangle size={11} /> {bi('بدون موجودی آزاد', 'No free stock')}
                    </Badge>
                  ) : null}
                  {isQuoteOnly(p) ? (
                    <Link to={`/rfq?code=${p.code}`} className="ms-auto">
                      <Button variant="ghost" size="sm">
                        {bi('استعلام قیمت', 'Request price')}
                      </Button>
                    </Link>
                  ) : (
                    <button onClick={() => toggleFavourite(p.code)} className="ms-auto text-[11px] font-semibold text-white/40 transition hover:text-danger">
                      {bi('حذف از فهرست', 'Unsave')}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <Card className="mt-3.5 flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="flex items-start gap-2.5">
              <Truck size={16} className="mt-0.5 shrink-0 text-primary" />
              <p className="text-[11.5px] leading-6 text-white/50">
                {bi(
                  `ارسال رایگان برای سفارش‌های بالای ${formatCurrency(db.settings.freeShippingFrom, locale)} — حداقل مبلغ ثبت سفارش ${formatCurrency(db.settings.minOrderAmount, locale)}.`,
                  `Free shipping above ${formatCurrency(db.settings.freeShippingFrom, locale)} — minimum order ${formatCurrency(db.settings.minOrderAmount, locale)}.`
                )}
              </p>
            </div>
            <Link to="/checkout" className="shrink-0">
              <Button size="sm" variant="outline">{bi('بررسی سبد و پرداخت', 'Review cart & checkout')}</Button>
            </Link>
          </Card>
        </>
      ) : (
        <div className="mt-3.5">
          <EmptyState
            icon={<Heart size={22} />}
            title={bi('فهرست علاقه‌مندی خالی است', 'No saved products yet')}
            description={bi('در کاتالوگ، روی نشانِ قلب هر کارت بزنید تا مدل‌های مدنظر پروژه اینجا جمع شوند و قابل مقایسه شوند.', 'Tap the heart on any catalog card to build a shortlist you can compare side by side.')}
            action={
              <Link to="/catalog">
                <Button size="sm">{bi('رفتن به کاتالوگ', 'Browse the catalog')}</Button>
              </Link>
            }
          />
        </div>
      )}
    </div>
  );
}
