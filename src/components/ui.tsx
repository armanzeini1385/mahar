import {
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useEffect,
  useRef
} from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUi } from '@/stores/ui';

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'outline' | 'ghost' | 'danger' | 'steel';
  size?: 'sm' | 'md' | 'lg' | 'icon';
}) {
  const variants = {
    primary:
      'bg-primary text-on-primary hover:bg-primary-hover shadow-brand active:scale-[0.985]',
    steel: 'bg-steel text-on-primary hover:bg-steel/90 active:scale-[0.985]',
    outline:
      'border border-white/15 bg-white/[0.04] text-white hover:border-white/30 hover:bg-white/[0.08] active:scale-[0.985]',
    ghost: 'text-white/70 hover:bg-white/[0.06] hover:text-white',
    danger: 'bg-danger/15 text-danger border border-danger/30 hover:bg-danger/25'
  };
  const sizes = {
    sm: 'h-9 px-3.5 text-xs',
    md: 'h-11 px-5',
    lg: 'h-12 px-6 text-base',
    icon: 'h-10 w-10'
  };
  return (
    <button className={cn('btn-base', variants[variant], sizes[size], className)} {...props}>
      {children}
    </button>
  );
}

export function Card({
  className,
  children,
  hover = false
}: {
  className?: string;
  children: ReactNode;
  hover?: boolean;
}) {
  return <div className={cn('surface min-w-0 p-5', hover && 'surface-lift', className)}>{children}</div>;
}

const badgeTones: Record<string, string> = {
  primary: 'border-primary/25 bg-primary/10 text-primary',
  steel: 'border-steel/25 bg-steel/10 text-steel',
  danger: 'border-danger/30 bg-danger/10 text-danger',
  neutral: 'border-white/15 bg-white/5 text-white/65',
  muted: 'border-white/10 bg-white/5 text-white/45',
  warning: 'border-warning/25 bg-warning/10 text-warning',
  deep: 'border-steel-deep/60 bg-steel-deep/45 text-steel light:border-steel-deep/25 light:bg-steel-deep/10'
};

export function Badge({
  children,
  tone = 'neutral',
  className
}: {
  children: ReactNode;
  tone?: keyof typeof badgeTones;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium',
        badgeTones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function Field({
  label,
  hint,
  children,
  className
}: {
  label?: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      {label ? <span className="label">{label}</span> : null}
      {children}
      {hint ? <p className="mt-1 text-[11px] text-white/40">{hint}</p> : null}
    </div>
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn('input', className)} {...props} />;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn('input min-h-24 resize-y', className)} {...props} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn('select', className)} {...props}>
      {children}
    </select>
  );
}

function useOverlay(open: boolean, onClose: () => void, panelRef: React.RefObject<HTMLElement>) {
  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const focusables = () =>
      Array.from(
        panel?.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])'
        ) ?? []
      ).filter((node) => node.offsetParent !== null);

    const raf = requestAnimationFrame(() => {
      const preferred = panel?.querySelector<HTMLElement>('[data-autofocus]');
      (preferred ?? focusables()[0])?.focus({ preventScroll: true });
    });

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const list = focusables();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [open, onClose, panelRef]);
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  wide,
  footer
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: ReactNode;
  wide?: boolean;
  footer?: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useOverlay(open, onClose, panelRef);

  if (!open) return null;
  return createPortal(
    <div className="overlay-root">
      <div className="overlay-backdrop" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          'modal-panel glass w-full rounded-t-[2rem] p-5 sm:rounded-[1.75rem] sm:p-6',
          wide ? 'max-w-4xl' : 'max-w-lg'
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            {title ? <h3 className="text-lg font-extrabold tracking-tight">{title}</h3> : null}
            {description ? <p className="mt-1 text-xs text-white/45">{description}</p> : null}
          </div>
          <button onClick={onClose} className="icon-btn size-9" aria-label="close">
            <X size={17} />
          </button>
        </div>
        {children}
        {footer ? <div className="mt-5 flex flex-wrap justify-end gap-2">{footer}</div> : null}
      </div>
    </div>,
    document.body
  );
}

export function Drawer({
  open,
  onClose,
  title,
  children,
  side = 'end'
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  side?: 'start' | 'end' | 'bottom';
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useOverlay(open, onClose, panelRef);

  if (!open) return null;
  return createPortal(
    <div className="overlay-root">
      <div className="overlay-backdrop" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-side={side === 'bottom' ? undefined : side}
        className={cn(
          'glass p-5',
          side === 'bottom'
            ? 'sheet-panel rounded-t-[2rem]'
            : 'drawer-panel rounded-none border-y-0 shadow-card sm:rounded-[1.75rem]'
        )}
      >
        <div className="mb-4 flex items-center justify-between gap-4">
          <h3 className="text-lg font-extrabold tracking-tight">{title}</h3>
          <button onClick={onClose} className="icon-btn size-9" aria-label="close">
            <X size={17} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

export function Tabs({
  tabs,
  value,
  onChange,
  className
}: {
  tabs: { key: string; label: string; count?: number }[];
  value: string;
  onChange: (key: string) => void;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'no-scrollbar flex gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.03] p-1',
        className
      )}
    >
      {tabs.map((tab) => (
        <button
          key={tab.key}
          onClick={() => onChange(tab.key)}
          className={cn(
            'flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition active:scale-[0.98]',
            value === tab.key
              ? 'bg-primary text-on-primary shadow-brand'
              : 'text-white/55 hover:bg-white/[0.06] hover:text-white'
          )}
        >
          {tab.label}
          {tab.count !== undefined ? (
            <span
              className={cn(
                'rounded-full px-1.5 text-[10px]',
                value === tab.key ? 'bg-on-primary/15' : 'bg-white/10'
              )}
            >
              {tab.count}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export function ProgressRing({
  value,
  size = 96,
  stroke = 8,
  tone = 'rgb(var(--primary))',
  track = 'rgb(var(--line) / 0.1)',
  children
}: {
  value: number;
  size?: number;
  stroke?: number;
  tone?: string;
  track?: string;
  children?: ReactNode;
}) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={tone}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference - (clamped / 100) * circumference}
          className="transition-all duration-700"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'primary',
  className
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: 'primary' | 'steel' | 'danger' | 'deep' | 'warning';
  className?: string;
}) {
  const tones = {
    primary: 'bg-primary/10 text-primary border-primary/20',
    steel: 'bg-steel/10 text-steel border-steel/20',
    danger: 'bg-danger/10 text-danger border-danger/20',
    deep: 'border-steel-deep/60 bg-steel-deep/45 text-steel light:border-steel-deep/25 light:bg-steel-deep/10',
    warning: 'bg-warning/10 text-warning border-warning/20'
  };
  return (
    <div className={cn('surface surface-lift p-4 sm:p-5', className)}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-medium text-white/45">{label}</p>
        {icon ? <div className={cn('inline-flex size-9 shrink-0 items-center justify-center rounded-xl border', tones[tone])}>{icon}</div> : null}
      </div>
      <p className="display-num mt-3 break-words text-[1.75rem] font-extrabold sm:text-[2rem]">{value}</p>
      {hint ? <p className="mt-1.5 text-[11px] text-white/40">{hint}</p> : null}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
  action,
  eyebrow
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  action?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow ? <div className="mb-1.5 text-[11px] font-semibold tracking-wide text-primary/80">{eyebrow}</div> : null}
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
        {subtitle ? <p className="mt-1.5 max-w-2xl text-sm text-white/45">{subtitle}</p> : null}
      </div>
      {actions || action ? <div className="flex flex-wrap items-center gap-2">{actions ?? action}</div> : null}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-12 text-center">
      <div className="rounded-2xl bg-white/5 p-3 text-white/40">{icon}</div>
      <p className="font-semibold text-white/80">{title}</p>
      {description ? <p className="max-w-sm text-xs text-white/40">{description}</p> : null}
      {action}
    </div>
  );
}

const BRAND_TINTS = ['#FFB347', '#FFD895', '#C2760A', '#FFC76B', '#FFE4B3', '#E39A1F'];

/** Deterministic brand-green tint for people and spaces; text on it uses brand ink. */
export function brandTint(seed: string): string {
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return BRAND_TINTS[hash % BRAND_TINTS.length];
}

export function Avatar({ name, size = 38 }: { name: string; size?: number }) {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('');
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full border-2 border-black/10 text-xs font-bold text-brand-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]"
      style={{ width: size, height: size, background: brandTint(name) }}
    >
      {initials}
    </span>
  );
}

export function Toasts() {
  const toasts = useUi((s) => s.toasts);
  const dismiss = useUi((s) => s.dismiss);
  return (
    <div className="pointer-events-none fixed bottom-24 left-1/2 z-[120] flex w-[92vw] max-w-md -translate-x-1/2 flex-col gap-2 sm:bottom-6">
      {toasts.map((toast) => (
        <button
          key={toast.id}
          onClick={() => dismiss(toast.id)}
          className={cn(
            'pointer-events-auto flex items-center gap-3 rounded-2xl border px-4 py-3 text-start text-sm shadow-card backdrop-blur-xl animate-rise',
            toast.tone === 'success' && 'border-primary/35 bg-ink-850/95 text-primary',
            toast.tone === 'error' && 'border-danger/30 bg-ink-850/95 text-danger',
            toast.tone === 'info' && 'border-white/15 bg-ink-850/95 text-white/80'
          )}
        >
          {toast.tone === 'success' ? <CheckCircle2 size={18} /> : toast.tone === 'error' ? <XCircle size={18} /> : <Info size={18} />}
          <span className="min-w-0 flex-1">{toast.message}</span>
        </button>
      ))}
    </div>
  );
}

export function StatusDot({ tone = 'primary' }: { tone?: 'primary' | 'danger' | 'warning' | 'neutral' }) {
  const tones = { primary: 'bg-primary', danger: 'bg-danger', warning: 'bg-warning', neutral: 'bg-white/30' };
  return (
    <span className="relative inline-flex h-2 w-2">
      <span className={cn('absolute inline-flex h-full w-full animate-ping rounded-full opacity-40', tones[tone])} />
      <span className={cn('relative inline-flex h-2 w-2 rounded-full', tones[tone])} />
    </span>
  );
}
