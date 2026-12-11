import { useId } from 'react';
import { cn } from '@/lib/utils';

export const BRAND_NAME = 'MAHAR';
export const BRAND_NAME_FA = 'مهار';
export const BRAND_TAGLINE_FA = 'تجهیزات قالب‌بندی ساختمان';
export const MARK_RATIO = 1;

/* Locked mark geometry — identical to brand/logo/mahar-mark.svg.
   A formwork panel; the M is the row of props standing on the ground line, and
   the amber wedge is the pin that carries the vertical load. */
const MARK_PANEL = 'M2 4h44v40H2z';
const MARK_M = 'M9.5 44V17h7l7.5 9.5L31.5 17h7v27h-7V26L24 34.5 16.5 26v18z';
const MARK_WEDGE = 'M18.6 17h10.8L24 25.6z';

/**
 * The MAHAR mark, drawn inline so it stays crisp at any size and needs no network
 * fetch. On a tile it follows the surface tokens (kit rule: the M is knocked out of
 * the surface it sits on); without a tile it renders as a single-colour stencil.
 * Raster copies of the same artwork live in public/brand for canvas and previews.
 */
export function BrandMark({
  height = 40,
  className,
  alt = BRAND_NAME,
  glow = false,
  tile = true
}: {
  height?: number;
  className?: string;
  alt?: string;
  glow?: boolean;
  tile?: boolean;
}) {
  const size = Math.round(height * MARK_RATIO);
  return (
    <svg
      role="img"
      aria-label={alt}
      viewBox="0 0 48 48"
      width={size}
      height={size}
      className={cn('shrink-0 select-none', glow && 'drop-shadow-[0_0_14px_rgba(255,216,149,0.35)]', className)}
      style={{ width: size, height: size }}
    >
      {tile ? (
        <>
          <path d={MARK_PANEL} fill="rgb(var(--text-primary))" />
          <path d={MARK_M} fill="rgb(var(--background))" />
          <path d={MARK_WEDGE} fill="rgb(var(--brand))" />
        </>
      ) : (
        <>
          <path d={MARK_PANEL + MARK_M} fill="currentColor" fillRule="evenodd" />
          <path d={MARK_WEDGE} fill="currentColor" />
        </>
      )}
    </svg>
  );
}

export function BrandWordmark({
  className,
  subtitle = true,
  tone = 'theme'
}: {
  className?: string;
  subtitle?: boolean;
  tone?: 'theme' | 'paper';
}) {
  return (
    <span className={cn('flex flex-col leading-none', className)}>
      <span
        className={cn(
          'mahar-wordmark whitespace-nowrap text-[15px]',
          tone === 'paper' ? 'text-brand-charcoal' : 'text-white'
        )}
      >
        MAHAR
      </span>
      {subtitle ? (
        <span
          className={cn(
            'mt-1 whitespace-nowrap text-[9.5px] font-semibold',
            tone === 'paper' ? 'text-brand-darker/70' : 'text-white/45'
          )}
        >
          {BRAND_NAME_FA}
        </span>
      ) : null}
    </span>
  );
}

export function BrandLockup({
  height = 40,
  compact = false,
  subtitle = true,
  tone = 'theme',
  className
}: {
  height?: number;
  compact?: boolean;
  subtitle?: boolean;
  tone?: 'theme' | 'paper';
  className?: string;
}) {
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <BrandMark height={height} />
      {!compact ? <BrandWordmark subtitle={subtitle} tone={tone} /> : null}
    </span>
  );
}

/** Curved brand waves; purely decorative, drawn from the MAHAR orange ramp. */
export function BrandWaves({ className, height = 72 }: { className?: string; height?: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1200 140"
      preserveAspectRatio="none"
      className={cn('pointer-events-none block w-full', className)}
      style={{ height }}
    >
      <defs>
        <linearGradient id={`${id}-a`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#FFB347" />
          <stop offset="1" stopColor="#FFD895" />
        </linearGradient>
        <linearGradient id={`${id}-b`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#6B3F05" />
          <stop offset="0.55" stopColor="#C2760A" />
          <stop offset="1" stopColor="#FFB347" />
        </linearGradient>
      </defs>
      <path d="M0 52 C 260 -8 470 120 770 58 C 960 18 1090 8 1200 26 L1200 140 L0 140 Z" fill={`url(#${id}-a)`} opacity="0.5" />
      <path d="M0 88 C 300 30 520 150 830 92 C 1000 60 1110 50 1200 62 L1200 140 L0 140 Z" fill={`url(#${id}-b)`} />
    </svg>
  );
}

export function BrandSplash({ label }: { label?: string }) {
  return (
    <div
      role="status"
      aria-label={label ?? BRAND_NAME}
      className="mesh flex min-h-screen flex-col items-center justify-center gap-4 bg-ink-900"
    >
      <BrandMark height={96} glow className="animate-pulse" />
      <span className="mahar-wordmark text-sm text-white">{BRAND_NAME}</span>
      <span className="text-[11px] text-white/45">{label ?? BRAND_NAME_FA}</span>
    </div>
  );
}
