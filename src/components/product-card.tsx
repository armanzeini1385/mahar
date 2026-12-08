import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Heart, Plus, Scale, ShoppingCart, Zap } from 'lucide-react';
import type { Product } from '@/types/mahar';
import { MaharArt } from '@/components/mahar-art';
import { Badge, Button } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { stockState } from '@/lib/mahar';
import { STATUS_LABEL } from '@/data/mahar/catalog';
import { formatCurrency } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';
import { cn } from '@/lib/utils';

const TONE_CLASS = { ok: 'success', warn: 'warning', danger: 'danger' } as const;

export function ProductCard({ product, compact = false }: { product: Product; compact?: boolean }) {
  const bi = useBi();
  const locale = useLocale();
  const toast = useUi((s) => s.toast);
  const db = useMahar();
  const addToCart = useMahar((s) => s.addToCart);
  const toggleCompare = useMahar((s) => s.toggleCompare);
  const toggleFavourite = useMahar((s) => s.toggleFavourite);
  const [tilt, setTilt] = useState(0);

  const userId = db.currentUserId;
  const inCompare = userId ? (db.compare[userId] ?? []).includes(product.code) : false;
  const isFav = userId ? (db.favourites[userId] ?? []).includes(product.code) : false;
  const stock = stockState(product);
  const quoteOnly = product.price === 0;

  const requireAccount = () => {
    if (!userId) {
      toast(bi('ابتدا وارد حساب شوید', 'Sign in first'), 'error');
      return true;
    }
    return false;
  };

  return (
    <article
      onMouseEnter={() => setTilt(4)}
      onMouseLeave={() => setTilt(0)}
      className="surface surface-lift group relative flex flex-col overflow-hidden"
    >
      <div className="relative overflow-hidden border-b border-white/[0.06] bg-ink-950/40">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_60%_at_50%_0%,rgb(var(--primary)/0.10),transparent_70%)]" />
        <Link to={`/product/${product.code}`} aria-label={product.nameFa} className="block">
          <MaharArt code={product.code} kind={product.art} angle={tilt} className="transition-transform duration-500 group-hover:scale-[1.03]" />
        </Link>
        <div className="absolute start-3 top-3 flex flex-col items-start gap-1.5">
          <Badge tone={product.status === 'ok' ? 'primary' : product.status === 'custom' ? 'deep' : 'steel'}>
            {STATUS_LABEL[product.status]}
          </Badge>
          {product.featured ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-ink-950/70 px-2 py-0.5 text-[10px] font-semibold text-primary">
              <Zap size={11} /> {bi('پرمصرف', 'Fast mover')}
            </span>
          ) : null}
        </div>
        <div className="absolute end-2.5 top-2.5 flex flex-col gap-1.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
          <button
            onClick={() => {
              if (requireAccount()) return;
              toggleFavourite(product.code);
            }}
            className={cn(
              'inline-flex size-8 items-center justify-center rounded-xl border bg-ink-950/80 backdrop-blur transition',
              isFav ? 'border-primary/40 text-primary' : 'border-white/10 text-white/55 hover:text-white'
            )}
            aria-label={bi('علاقه‌مندی', 'Save')}
          >
            <Heart size={14} className={isFav ? 'fill-current' : undefined} />
          </button>
          <button
            onClick={() => {
              if (requireAccount()) return;
              const r = toggleCompare(product.code);
              if (r === 'full') toast(bi('حداکثر ۳ مدل قابل مقایسه است', 'Compare holds three models at most'), 'error');
            }}
            className={cn(
              'inline-flex size-8 items-center justify-center rounded-xl border bg-ink-950/80 backdrop-blur transition',
              inCompare ? 'border-primary/40 text-primary' : 'border-white/10 text-white/55 hover:text-white'
            )}
            aria-label={bi('مقایسه', 'Compare')}
          >
            <Scale size={14} />
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10.5px] tracking-wider text-primary/70">{product.code}</span>
          <span
            className={cn(
              'inline-flex items-center gap-1 text-[10.5px] font-medium',
              stock.tone === 'ok' ? 'text-success' : stock.tone === 'warn' ? 'text-warning' : 'text-danger'
            )}
          >
            <span className={cn('size-1.5 rounded-full', stock.tone === 'ok' ? 'bg-success' : stock.tone === 'warn' ? 'bg-warning' : 'bg-danger')} />
            {stock.label}
          </span>
        </div>

        <Link to={`/product/${product.code}`} className="mt-1.5 line-clamp-2 text-[13.5px] font-bold leading-6 transition hover:text-primary">
          {product.nameFa}
        </Link>

        {!compact ? (
          <p className="mt-1 line-clamp-2 text-[11.5px] leading-6 text-white/40">{product.blurb}</p>
        ) : null}

        <dl className="mt-3 grid grid-cols-3 gap-1.5 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2 text-center">
          {[
            { k: bi('بار مجاز', 'Load'), v: product.loadTons },
            { k: bi('ارتفاع', 'Height'), v: product.maxHeightCm },
            { k: bi('وزن', 'Weight'), v: product.weightKg }
          ].map((cell) => (
            <div key={cell.k}>
              <dt className="text-[9.5px] text-white/35">{cell.k}</dt>
              <dd className="display-num mt-0.5 text-[11.5px] font-bold">{cell.v}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-3.5 flex items-end justify-between gap-2 pt-1">
          <div>
            {quoteOnly ? (
              <Link to={`/rfq?code=${product.code}`} className="text-[11px] font-semibold text-primary hover:underline">
                {bi('قیمت استعلامی →', 'Request a price →')}
              </Link>
            ) : (
              <>
                <p className="display-num text-[15px] font-extrabold">{formatCurrency(product.price, locale)}</p>
                <p className="text-[10px] text-white/35">
                  {bi(`حداقل سفارش ${product.moq} ${product.unit}`, `MOQ ${product.moq} ${product.unit}`)}
                </p>
              </>
            )}
          </div>
          {quoteOnly ? (
            <Link to={`/rfq?code=${product.code}`}>
              <Button size="sm" variant="outline">
                <ClipboardIcon />
                {bi('استعلام', 'Quote')}
              </Button>
            </Link>
          ) : (
            <Button
              size="sm"
              onClick={() => {
                if (requireAccount()) return;
                addToCart(product.code, product.moq);
                toast(bi(`${product.nameFa} به سبد اضافه شد`, 'Added to cart'), 'success');
              }}
              className="shrink-0"
            >
              {product.stockQty - product.reservedQty > 0 ? <ShoppingCart size={14} /> : <Plus size={14} />}
              {bi('سبد', 'Add')}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

function ClipboardIcon() {
  return <Check size={14} />;
}

export function ProductRow({ product }: { product: Product }) {
  const bi = useBi();
  const locale = useLocale();
  const stock = stockState(product);
  return (
    <Link
      to={`/product/${product.code}`}
      className="surface-soft flex items-center gap-3 p-2.5 transition hover:border-primary/35"
    >
      <div className="w-20 shrink-0 overflow-hidden rounded-xl border border-white/[0.06] bg-ink-950/40">
        <MaharArt code={product.code} kind={product.art} showLabels={false} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-mono text-[10px] text-primary/70">{product.code}</p>
        <p className="truncate text-[12.5px] font-bold">{product.nameFa}</p>
        <p className="text-[10.5px] text-white/35">
          {bi('بار مجاز', 'Load')} {product.loadTons} · {bi('ارتفاع', 'H')} {product.maxHeightCm}
        </p>
      </div>
      <div className="text-end">
        <p className="display-num text-[12.5px] font-bold">
          {product.price ? formatCurrency(product.price, locale) : bi('استعلامی', 'On request')}
        </p>
        <p className={cn('text-[10px]', stock.tone === 'ok' ? 'text-success' : stock.tone === 'warn' ? 'text-warning' : 'text-danger')}>
          {stock.label}
        </p>
      </div>
    </Link>
  );
}
