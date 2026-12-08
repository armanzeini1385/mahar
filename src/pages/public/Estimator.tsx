/**
 * MAHAR — technical jack estimator (ماشین‌حساب برآورد قالب و جک).
 * The counting maths comes from `estimateJacks` in the shared lib; model
 * selection is resolved here from the live store catalogue because the seeded
 * spec strings carry Persian digits (see the local `toNum` note).
 */
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Boxes,
  Calculator,
  ClipboardList,
  Copy,
  FileText,
  Gauge,
  GitCompare,
  Info,
  LayoutGrid,
  Layers,
  MoveVertical,
  Printer,
  RotateCcw,
  Ruler,
  Save,
  Scale,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Table2,
  TrendingUp,
  Truck,
  Weight,
  Wrench,
  Zap
} from 'lucide-react';
import { PublicFooter, PublicHeader } from '@/components/public-header';
import { MaharArt } from '@/components/mahar-art';
import { Badge, Button, EmptyState, Input } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { activeProducts, compareOf, estimateJacks, productByCode } from '@/lib/mahar';
import { formatDate, formatNumber } from '@/lib/format';
import { parseSpecNumber } from '@/lib/text';
import { useBi, useLocale } from '@/lib/bi';
import { cn, dayKey, storage } from '@/lib/utils';
import type { EstimateInput, Product } from '@/types/mahar';

/* ── constants ──────────────────────────────────────────────────────── */

const STORE_KEY = 'mahar.estimator.inputs.v1';

const DEFAULTS: EstimateInput & { ownedJacks: number } = {
  areaM2: 1200,
  spacingCm: 80,
  floors: 4,
  jackHeightCm: 300,
  slabLoadTons: 1.2,
  ownedJacks: 400
};

const SEGMENTS = [60, 70, 80, 100];
const CURVE_SPACINGS = [60, 70, 80, 90, 100, 110, 120];
const AREA_PRESETS = [
  { v: 450, l: ['ویلای دوبلکس', 'Twin villa'] },
  { v: 1200, l: ['بلوک مسکونی', 'Residential block'] },
  { v: 2600, l: ['پارکینگ طبقه‌ای', 'Multi-storey car park'] },
  { v: 5200, l: ['سالن اداری', 'Office floor plate'] }
];
const GUIDE_RANK: Record<string, number> = { calc: 0, select: 1, safety: 2, logistics: 3, news: 4 };
const GUIDE_CAT: Record<string, [string, string]> = {
  calc: ['محاسبات', 'Calculation'],
  select: ['انتخاب تجهیزات', 'Selection'],
  safety: ['ایمنی', 'Safety'],
  logistics: ['حمل و اجرا', 'Logistics'],
  news: ['اخبار', 'News']
};

type Draft = EstimateInput & { ownedJacks: number };

/* ── local helpers ──────────────────────────────────────────────────── */

/** Catalogue specs are stored with Persian digits — normalise before comparing. */
const toNum = (raw: string | number): number => {
  const n = parseSpecNumber(raw);
  return Number.isFinite(n) ? n : 0;
};

/** A spec written as prose ('قابل تنظیم') imposes no numeric ceiling. */
const reaches = (raw: string, heightCm: number) => {
  const n = parseSpecNumber(raw);
  return !Number.isFinite(n) || n >= heightCm;
};

const clampInt = (raw: string, min: number, max: number) => {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
};

const clampFloat = (raw: string, min: number, max: number) => {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
};

/**
 * Model selection mirroring the sales rulebook: cheapest jack that carries the
 * grid load and reaches the working height, plus two alternates.
 */
const pickModels = (pool: Product[], loadTons: number, heightCm: number) => {
  const jacks = pool.filter((p) => p.catId === 0 && p.active);
  const capable = jacks
    .filter((p) => toNum(p.loadTons) >= loadTons)
    .sort((a, b) => (a.price === 0 ? 1 : 0) - (b.price === 0 ? 1 : 0) || a.price - b.price);
  const model = capable.find((p) => reaches(p.maxHeightCm, heightCm)) ?? capable[0] ?? null;
  const alternatives = capable.filter((p) => p !== model).slice(0, 2);
  return {
    model,
    alternatives,
    loadOk: !!model && toNum(model.loadTons) >= loadTons,
    heightOk: !model || !heightCm || reaches(model.maxHeightCm, heightCm),
    shortest: !model || !heightCm ? true : reaches(model.maxHeightCm, heightCm)
  };
};

/* ── page ───────────────────────────────────────────────────────────── */

export default function Estimator() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const addToCart = useMahar((s) => s.addToCart);
  const toggleCompare = useMahar((s) => s.toggleCompare);
  const toast = useUi((s) => s.toast);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const hydrated = useRef(false);

  const [inputs, setInputs] = useState<Draft>(DEFAULTS);
  const [touched, setTouched] = useState(false);

  /* restore: localStorage first, then any inbound query params */
  useEffect(() => {
    const saved = storage.get<Partial<Draft> | null>(STORE_KEY, null);
    const fromQuery: Partial<Draft> = {};
    const ALIAS: Record<string, keyof Draft> = {
      area: 'areaM2',
      areaM2: 'areaM2',
      spacing: 'spacingCm',
      spacingCm: 'spacingCm',
      floors: 'floors',
      height: 'jackHeightCm',
      jackHeightCm: 'jackHeightCm',
      load: 'slabLoadTons',
      slabLoadTons: 'slabLoadTons'
    };
    params.forEach((value, key) => {
      const field = ALIAS[key];
      const parsed = Number(value);
      if (field && value !== '' && Number.isFinite(parsed)) fromQuery[field] = parsed;
    });
    setInputs({ ...DEFAULTS, ...(saved ?? {}), ...fromQuery });
    hydrated.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (hydrated.current) storage.set(STORE_KEY, inputs);
  }, [inputs]);

  const set = (p: Partial<Draft>) => {
    setTouched(true);
    setInputs((i) => ({ ...i, ...p }));
  };

  const reset = () => {
    setInputs(DEFAULTS);
    setTouched(false);
    toast(bi('ورودی‌ها به حالت پیش‌فرض برگشت', 'Inputs reset to defaults'), 'info');
  };

  /* ── maths ── */
  const estimate = useMemo(() => estimateJacks(inputs), [inputs]);
  const coverage = Number(((inputs.spacingCm / 100) ** 2).toFixed(3));
  const rawTotal = estimate.perFloor * inputs.floors;
  const padding = estimate.total - rawTotal;
  const pool = activeProducts(db);
  const pick = useMemo(() => pickModels(pool, estimate.loadPerJackTons, inputs.jackHeightCm), [pool, estimate.loadPerJackTons, inputs.jackHeightCm]);
  const model = pick.model ?? productByCode(db, estimate.recommendedCode) ?? null;
  const alternates = pick.alternatives.length
    ? pick.alternatives
    : estimate.alternatives.flatMap((c) => {
        const p = productByCode(db, c);
        return p ? [p] : [];
      });
  const verdict = !model ? 'none' : !pick.loadOk ? 'over' : !pick.heightOk ? 'height' : 'safe';
  const capacityMargin = model ? toNum(model.loadTons) - estimate.loadPerJackTons : 0;
  const coveredByOwned = Math.floor(inputs.ownedJacks * coverage);
  const recommendedQty = model ? Math.max(model.moq, estimate.total) : estimate.total;

  const curve = useMemo(
    () =>
      CURVE_SPACINGS.map((s) => {
        const r = estimateJacks({ ...inputs, spacingCm: s });
        return {
          spacing: s,
          total: r.total,
          perFloor: r.perFloor,
          load: r.loadPerJackTons
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [inputs, locale]
  );

  const guides = useMemo(() => {
    const pub = db.guides.filter((g) => g.status === 'published');
    return [...pub]
      .sort((a, b) => (GUIDE_RANK[a.category] ?? 9) - (GUIDE_RANK[b.category] ?? 9) || b.views - a.views)
      .slice(0, 4);
  }, [db.guides]);

  const rfqHref = `/rfq?codes=${encodeURIComponent(model ? [model.code, ...alternates.map((a) => a.code)].join(',') : '')}&area=${inputs.areaM2}&spacing=${inputs.spacingCm}&floors=${inputs.floors}`;
  const pair = (p?: readonly string[]) => (p ? bi(p[0], p[1]) : '');

  const addModel = (p: Product, qty: number) => {
    addToCart(p.code, qty);
    toast(bi(`${p.nameFa} — ${formatNumber(qty, locale)} ${p.unit} به سبد اضافه شد`, `${p.code} × ${qty} added to the cart`), 'success');
  };

  const compareHit = (p: Product) => compareOf(db, db.currentUserId).some((c) => c.code === p.code);

  const compareToggle = (p: Product) => {
    if (!db.currentUserId) {
      toast(bi('برای مقایسه وارد حساب شوید', 'Sign in to use the compare tray'), 'info');
      return;
    }
    const res = toggleCompare(p.code);
    toast(
      res === 'full'
        ? bi('حداکثر سه محصول قابل مقایسه است', 'The compare tray holds three products')
        : res === 'added'
          ? bi('به مقایسه اضافه شد', 'Added to compare')
          : bi('از مقایسه حذف شد', 'Removed from compare'),
      res === 'full' ? 'error' : 'success'
    );
  };

  const summaryText = [
    'MAHAR — ' + bi('خلاصهٔ برآورد قالب و جک', 'Formwork and jack estimate'),
    bi('تاریخ', 'Date') + ': ' + formatDate(dayKey(), locale),
    `${bi('سطح هر طبقه', 'Slab area')}: ${inputs.areaM2} m² | ${bi('گام چیدمان', 'Grid')}: ${inputs.spacingCm} cm | ${bi('طبقه هم‌زمان', 'Floors')}: ${inputs.floors}`,
    `${bi('ارتفاع کاری', 'Working height')}: ${inputs.jackHeightCm} cm | ${bi('بار ورق', 'Slab load')}: ${inputs.slabLoadTons} t/m²`,
    `${bi('جک در هر طبقه', 'Jacks per floor')}: ${estimate.perFloor} | ${bi('مجموع', 'Total')}: ${estimate.total}`,
    `${bi('بار روی هر جک', 'Load per jack')}: ${estimate.loadPerJackTons} t | ${bi('مدل', 'Model')}: ${model ? `${model.code} (${model.loadTons} t)` : '—'}`,
    `${bi('سطح قالب', 'Formwork area')}: ${estimate.formworkM2} m² | ${bi('سه‌پایه/سرستون', 'Soldiers')}: ${estimate.soldiers}`
  ].join('\n');

  const copySummary = () => {
    if (!navigator.clipboard) {
      toast(bi('مرورگر اجازهٔ کپی نمی‌دهد', 'This browser blocks clipboard access'), 'error');
      return;
    }
    navigator.clipboard
      .writeText(summaryText)
      .then(() => toast(bi('خلاصهٔ برآورد کپی شد', 'Estimate summary copied'), 'success'))
      .catch(() => toast(bi('کپی انجام نشد', 'Copy failed'), 'error'));
  };

  const cartSize = (db.carts[db.currentUserId ?? ''] ?? []).length;

  return (
    <div className="min-h-screen bg-ink-900 text-white">
      <div data-no-print>
        <PublicHeader />
      </div>

      {/* ── hero ── */}
      <section data-no-print className="relative overflow-hidden border-b border-white/[0.07]">
        <div className="mesh pointer-events-none absolute inset-0 opacity-70" />
        <div className="grid-bg pointer-events-none absolute inset-0 opacity-25" />
        <div className="relative mx-auto flex max-w-[1400px] flex-wrap items-end justify-between gap-6 px-4 py-10 sm:px-6 lg:py-14">
          <div className="max-w-3xl">
            <span className="eyebrow text-primary/70">
              <Calculator size={12} /> {bi('ماشین‌حساب فنی', 'Technical calculator')}
            </span>
            <h1 className="mt-3 text-[1.95rem] font-black leading-[1.15] tracking-tight sm:text-[2.6rem]">
              {bi('چند جک، چند قالب، چند سه‌پایه؟', 'How many jacks, panels and soldiers?')}
            </h1>
            <p className="mt-3.5 text-[13.5px] leading-8 text-white/50">
              {bi(
                'ابعاد طبقه، گام چیدمان و بار بتن را وارد کنید تا تعداد سرانگشتی هر طبقه و کل پروژه، بار وارد بر هر جک و مدل مناسب از کاتالوگ را ببینید. خروجی همین صفحه را می‌توانید چاپ کنید یا به تیم استعلام بفرستید.',
                'Enter the floor plate, grid spacing and concrete load to get a per-floor and whole-project count, the load each jack carries, and the right model from the catalogue. Print the result or hand it straight to the quote desk.'
              )}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Badge tone="primary">
                <Ruler size={12} /> {bi('گام ۴۰ تا ۱۵۰ سانتی‌متر', '40–150 cm grid')}
              </Badge>
              <Badge tone="steel">
                <Layers size={12} /> {bi('تا ۱۲ طبقهٔ هم‌زمان', 'Up to 12 live floors')}
              </Badge>
              <Badge tone="muted">
                <Save size={12} /> {bi('ورودی‌های آخر ذخیره می‌شود', 'Last inputs are remembered')}
              </Badge>
              {cartSize ? (
                <Link to="/cart">
                  <Badge tone="primary">
                    <ShoppingCart size={12} /> {formatNumber(cartSize, locale)} {bi('قلم در سبد', 'cart lines')}
                  </Badge>
                </Link>
              ) : null}
            </div>
          </div>
          <div className="w-full max-w-xs surface-lift p-4">
            <p className="text-[11px] text-white/40">{bi('نتیجهٔ همین حالا', 'Live result')}</p>
            <p className="display-num mt-1 text-[2.4rem] font-black leading-none text-primary">{formatNumber(estimate.total, locale)}</p>
            <p className="mt-1 text-[11px] text-white/40">{bi('عدد جک برای کل پروژه', 'jacks for the whole project')}</p>
            <div className="mt-3 space-y-1.5 text-[11.5px]">
              <Mini k={bi('هر طبقه', 'Per floor')} v={formatNumber(estimate.perFloor, locale)} />
              <Mini k={bi('بار هر جک', 'Load per jack')} v={`${toFa(locale, estimate.loadPerJackTons)} t`} />
              <Mini k={bi('سطح قالب', 'Formwork area')} v={`${formatNumber(estimate.formworkM2, locale)} m²`} />
              <Mini k={bi('مدل', 'Model')} v={model ? model.code : bi('استعلام', 'ask us')} />
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto grid max-w-[1400px] items-start gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.25fr)] lg:py-11">
        {/* ══ inputs ══ */}
        <div data-no-print className="space-y-3.5 lg:sticky lg:top-24">
          <Panel icon={Ruler} title={bi('ابعاد و گام چیدمان', 'Plate size and grid')} note={bi('هر جک یک مربع به ضلع گام چیدمان را نگه می‌دارد.', 'Each jack carries a square whose side is the grid spacing.')}>
            <label className="block">
              <span className="label">{bi('سطح هر طبقه (متر مربع)', 'Slab area per floor (m²)')}</span>
              <Input
                type="number"
                min={0}
                max={50000}
                value={inputs.areaM2}
                onChange={(e) => set({ areaM2: clampInt(e.target.value, 0, 50000) })}
                className="display-num"
              />
            </label>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {AREA_PRESETS.map((p) => (
                <button
                  key={p.v}
                  onClick={() => set({ areaM2: p.v })}
                  className={cn(
                    'rounded-xl border px-3 py-1.5 text-[11px] font-semibold transition',
                    inputs.areaM2 === p.v ? 'border-primary/45 bg-primary/10 text-primary' : 'border-white/10 bg-white/[0.03] text-white/55 hover:border-primary/35 hover:text-primary'
                  )}
                >
                  <span className="display-num">{formatNumber(p.v, locale)}</span> {bi('م²', 'm²')} · {pair(p.l)}
                </button>
              ))}
            </div>

            <div className="mt-4">
              <span className="label">{bi('گام چیدمان', 'Grid spacing')}</span>
              <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                {SEGMENTS.map((s) => (
                  <button
                    key={s}
                    onClick={() => set({ spacingCm: s })}
                    className={cn(
                      'shrink-0 rounded-xl border px-3.5 py-2 text-[12px] font-bold transition',
                      inputs.spacingCm === s ? 'border-primary/50 bg-primary/12 text-primary' : 'border-white/10 bg-white/[0.03] text-white/55 hover:border-primary/35'
                    )}
                  >
                    <span className="display-num">{toFa(locale, s)}</span> × <span className="display-num">{toFa(locale, s)}</span>
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={40}
                max={150}
                step={5}
                value={Math.min(150, Math.max(40, inputs.spacingCm))}
                onChange={(e) => set({ spacingCm: clampInt(e.target.value, 40, 150) })}
                className="mt-3 w-full accent-primary"
                aria-label={bi('گام چیدمان دلخواه', 'Custom grid spacing')}
              />
              <div className="mt-1 flex items-center justify-between text-[10.5px] text-white/35">
                <span className="display-num">{bi('۴۰', '40')} {bi('سانتی', 'cm')}</span>
                <span className="display-num font-bold text-primary">
                  {formatNumber(inputs.spacingCm, locale)} cm → {bi('هر جک', 'per jack')} {toFa(locale, coverage)} m²
                </span>
                <span className="display-num">{bi('۱۵۰', '150')} {bi('سانتی', 'cm')}</span>
              </div>
            </div>

            <div className="mt-4">
              <span className="label">{bi('طبقات هم‌زمان زیر بار', 'Floors under load at once')}</span>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="icon" className="size-9" onClick={() => set({ floors: Math.max(1, inputs.floors - 1) })} aria-label={bi('کم کردن طبقه', 'fewer floors')}>
                  <ArrowRight size={14} className="rtl:rotate-0 ltr:rotate-180" />
                </Button>
                <Input
                  type="number"
                  min={1}
                  max={12}
                  value={inputs.floors}
                  onChange={(e) => set({ floors: clampInt(e.target.value, 1, 12) })}
                  className="display-num w-20 text-center"
                />
                <Button variant="outline" size="icon" className="size-9" onClick={() => set({ floors: Math.min(12, inputs.floors + 1) })} aria-label={bi('افزودن طبقه', 'more floors')}>
                  <ArrowLeft size={14} />
                </Button>
                <div className="ms-auto flex gap-1.5">
                  {[1, 2, 4, 6].map((f) => (
                    <button
                      key={f}
                      onClick={() => set({ floors: f })}
                      className={cn('display-num rounded-lg border px-2.5 py-1 text-[11px] transition', inputs.floors === f ? 'border-primary/45 text-primary' : 'border-white/10 text-white/45 hover:border-primary/30')}
                    >
                      {toFa(locale, f)}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </Panel>

          <Panel icon={Weight} title={bi('ارتفاع و بار', 'Height and load')} note={bi('بار ورق، بتن تازه به‌همراه بار زندهٔ کارگاه است.', 'Slab load means fresh concrete plus live site load.')}>
            <div>
              <div className="flex items-center justify-between">
                <span className="label !mb-0">{bi('ارتفاع کاری جک (سانتی‌متر)', 'Jack working height (cm)')}</span>
                <span className="display-num text-[12px] font-bold text-primary">{formatNumber(inputs.jackHeightCm, locale)} cm</span>
              </div>
              <input
                type="range"
                min={150}
                max={500}
                step={5}
                value={Math.min(500, Math.max(150, inputs.jackHeightCm))}
                onChange={(e) => set({ jackHeightCm: clampInt(e.target.value, 150, 500) })}
                className="mt-2.5 w-full accent-primary"
                aria-label={bi('ارتفاع کاری جک', 'Jack working height')}
              />
              <p className="mt-1 text-[10.5px] leading-6 text-white/35">
                {bi('ارتفاع آزاد سقف تا زمین، منهای ضخامت قالب و سه‌پایه.', 'Clear height from slab soffit to ground, minus panel and soldier.' )}
              </p>
            </div>
            <div className="mt-4">
              <div className="flex items-center justify-between">
                <span className="label !mb-0">{bi('بار ورق بتن (تن بر متر مربع)', 'Slab load (tons per m²)')}</span>
                <span className="display-num text-[12px] font-bold text-primary">{toFa(locale, inputs.slabLoadTons)} t/m²</span>
              </div>
              <input
                type="range"
                min={0.4}
                max={3}
                step={0.1}
                value={Math.min(3, Math.max(0.4, inputs.slabLoadTons))}
                onChange={(e) => set({ slabLoadTons: clampFloat(e.target.value, 0.4, 3) })}
                className="mt-2.5 w-full accent-primary"
                aria-label={bi('بار ورق بتن', 'Slab load')}
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {[
                  { v: 0.8, l: ['بتن تازهٔ سقف معمولی', 'Plain fresh slab'] },
                  { v: 1.2, l: ['بتن + بار زندهٔ کارگاه', 'Concrete + site load'] },
                  { v: 1.8, l: ['دال ضخیم و تیرچه', 'Thick slab and beams'] },
                  { v: 2.4, l: ['منتقلی و سقف صنعتی', 'Transfer slab, industrial'] }
                ].map((p) => (
                  <button
                    key={p.v}
                    onClick={() => set({ slabLoadTons: p.v })}
                    className={cn('rounded-xl border px-2.5 py-1 text-[10.5px] transition', Math.abs(inputs.slabLoadTons - p.v) < 0.05 ? 'border-primary/45 bg-primary/10 text-primary' : 'border-white/10 text-white/45 hover:border-primary/30')}
                  >
                    <span className="display-num font-bold">{toFa(locale, p.v)}</span> {pair(p.l)}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[10.5px] leading-6 text-white/35">
                {bi('در این مدل، بار هر جک = بار ورق × مساحت تحت پوشش آن.', 'Here each jack carries the slab load times its coverage area.')}
              </p>
            </div>

            <div className="mt-4 flex flex-wrap gap-2.5">
              <Button variant="outline" size="sm" onClick={reset}>
                <RotateCcw size={14} /> {bi('بازنشانی', 'Reset')}
              </Button>
              <Button size="sm" onClick={() => document.getElementById('mahar-estimate-print')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
                <FileText size={14} /> {bi('برو به خلاصهٔ قابل چاپ', 'Go to printable summary')}
              </Button>
            </div>
            {touched ? (
              <p className="mt-3 flex items-center gap-1.5 text-[10.5px] text-primary/70">
                <Sparkles size={12} /> {bi('ورودی‌ها در همین مرورگر ذخیره می‌شود.', 'Your inputs are kept in this browser.')}
              </p>
            ) : null}
          </Panel>

          <Panel icon={Gauge} title={bi('بررسی معکوس', 'Reverse check')} note={bi('اگر جک از قبل در انبار دارید، با همین گام چند متر مربع باز می‌شود؟', 'If jacks are already on site, how much area does this grid open up?')}>
            <label className="block">
              <span className="label">{bi('جک موجود در کارگاه', 'Jacks already on site')}</span>
              <Input
                type="number"
                min={0}
                max={20000}
                value={inputs.ownedJacks}
                onChange={(e) => set({ ownedJacks: clampInt(e.target.value, 0, 20000) })}
                className="display-num"
              />
            </label>
            <div className="mt-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-3">
              <p className="text-[11px] text-white/40">{bi('سطح پوشش‌ داده‌شده در هر طبقه', 'Area covered per floor')}</p>
              <p className="display-num mt-1 text-[20px] font-black text-primary">
                {formatNumber(coveredByOwned, locale)} <span className="text-[12px] font-bold text-white/45">m²</span>
              </p>
              {coveredByOwned >= inputs.areaM2 ? (
                <p className="mt-1.5 text-[10.5px] leading-6 text-success/80">
                  {bi(
                    'موجودی فعلی یک طبقهٔ همین ابعاد را پوشش می‌دهد؛ فقط اختلاف طبقات هم‌زمان را بخرید.',
                    'Current stock covers one floor of this size — buy only the difference for the extra live floors.'
                  )}
                </p>
              ) : (
                <p className="mt-1.5 text-[10.5px] leading-6 text-white/35">
                  {bi('کمبود جک در هر طبقه:', 'Missing jacks per floor:')}{' '}
                  <b className="display-num text-warning/90">
                    {formatNumber(Math.max(0, estimate.perFloor - inputs.ownedJacks), locale)} {bi('عدد', 'pcs')}
                  </b>
                </p>
              )}
            </div>
          </Panel>
        </div>

        {/* ══ results ══ */}
        <div className="space-y-3.5">
          {/* verdict */}
          <div
            data-no-print
            className={cn(
              'animate-rise flex flex-wrap items-start gap-3 rounded-3xl border p-4 transition duration-500 sm:p-5',
              verdict === 'safe'
                ? 'border-primary/30 bg-primary/[0.07]'
                : verdict === 'height'
                  ? 'border-warning/30 bg-warning/[0.07]'
                  : 'border-danger/35 bg-danger/[0.07]'
            )}
          >
            <span
              className={cn(
                'inline-flex size-11 shrink-0 items-center justify-center rounded-2xl border',
                verdict === 'safe' ? 'border-primary/30 bg-primary/10 text-primary' : verdict === 'height' ? 'border-warning/30 bg-warning/10 text-warning' : 'border-danger/30 bg-danger/10 text-danger'
              )}
            >
              {verdict === 'safe' ? <ShieldCheck size={20} /> : <AlertTriangle size={20} />}
            </span>
            <div className="min-w-0 flex-1">
              <h2 className={cn('text-[15.5px] font-extrabold', verdict === 'safe' ? 'text-primary' : verdict === 'height' ? 'text-warning' : 'text-danger')}>
                {verdict === 'safe'
                  ? bi('چیدمان امن است', 'This layout is within capacity')
                  : verdict === 'height'
                    ? bi('ظرفیت بار کافی است، ارتفاع جک نه', 'Load capacity is fine — working height is not')
                    : bi('با این گام و بار، مدلی در کاتالوگ پاسخگو نیست', 'No catalogue jack covers this grid and load')}
              </h2>
              <p className="mt-1.5 text-[12.5px] leading-7 text-white/55">
                {verdict === 'safe' && model
                  ? bi(
                      `هر جک ${toFa(locale, estimate.loadPerJackTons)} تن دریافت می‌کند و ${model.nameFa} تا ${model.loadTons} تن مجاز است؛ حاشیهٔ امنیت ${toFa(locale, Math.round((capacityMargin / Math.max(0.01, estimate.loadPerJackTons)) * 100))}٪.`,
                      `Each jack takes ${estimate.loadPerJackTons} t against a ${model.loadTons} t rating for ${model.code} — a ${Math.round((capacityMargin / Math.max(0.01, estimate.loadPerJackTons)) * 100)}% margin.`
                    )
                  : verdict === 'height' && model
                    ? bi(
                        `${model.nameFa} بار را تحمل می‌کند اما سقف ارتفاع مجاز آن ${model.maxHeightCm} سانتی‌متر است. یا جک بلندتر انتخاب کنید یا گام را بازتر ببرید.`,
                        `${model.code} carries the load but tops out at ${model.maxHeightCm} cm. Choose a taller jack or open the grid.`
                      )
                    : bi(
                        'گام را تنگ‌تر یا بار را کمتر کنید، یا همین برآورد را برای تأمین ویژه به تیم استعلام بفرستید.',
                        'Tighten the grid or reduce the load, or send this estimate to the quote desk for special supply.'
                      )}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <span className="chip">
                  {bi('بار هر جک', 'Load per jack')} <b className="display-num text-white/75">{toFa(locale, estimate.loadPerJackTons)} t</b>
                </span>
                <span className="chip">
                  {bi('ظرفیت مدل', 'Model rating')} <b className="display-num text-white/75">{model ? model.loadTons : '—'} t</b>
                </span>
                <span className="chip">
                  {bi('پوشش هر جک', 'Coverage')} <b className="display-num text-white/75">{toFa(locale, coverage)} m²</b>
                </span>
              </div>
            </div>
            <div className="shrink-0">
              <Link to={rfqHref}>
                <Button variant={verdict === 'safe' ? 'outline' : 'ghost'} size="sm">
                  <ClipboardList size={14} /> {bi('برداشت فنی بخواهید', 'Ask our engineers')}
                </Button>
              </Link>
            </div>
          </div>

          {/* KPI grid */}
          <div data-no-print className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              { k: ['جک در هر طبقه', 'Jacks per floor'], v: formatNumber(estimate.perFloor, locale), u: bi('عدد', 'pcs'), i: Boxes, t: 'text-white' },
              { k: ['مجموع جک', 'Total jacks'], v: formatNumber(estimate.total, locale), u: bi('عدد', 'pcs'), i: Layers, t: 'text-primary' },
              { k: ['بار هر جک', 'Load per jack'], v: toFa(locale, estimate.loadPerJackTons), u: bi('تن', 'tons'), i: Scale, t: verdict === 'safe' ? 'text-success' : 'text-warning' },
              { k: ['سطح قالب', 'Formwork area'], v: formatNumber(estimate.formworkM2, locale), u: 'm²', i: LayoutGrid, t: 'text-white' },
              { k: ['سه‌پایه/سرستون', 'Soldiers'], v: formatNumber(estimate.soldiers, locale), u: bi('عدد', 'pcs'), i: Wrench, t: 'text-steel' }
            ].map((c) => (
              <div key={c.k[0]} className="surface-soft animate-pop p-3.5">
                <p className="flex items-center gap-1.5 text-[10.5px] text-white/40">
                  <c.i size={13} className="text-primary/70" /> {pair(c.k)}
                </p>
                <p className={cn('display-num mt-2 text-[22px] font-black leading-none', c.t)}>{c.v}</p>
                <p className="mt-1 text-[10.5px] text-white/35">{c.u}</p>
              </div>
            ))}
          </div>

          {/* derivation */}
          <Panel noPrint icon={TrendingUp} title={bi('چطور به این عدد رسیدیم', 'How the numbers are built')} note={bi('هر مرحله با فرمول و نتیجهٔ زنده نمایش داده می‌شود.', 'Every step is shown with its formula and live result.')}>
            <ol className="space-y-2.5">
              {[
                {
                  n: 1,
                  fa: `مساحت تحت پوشش هر جک = (گام ÷ ۱۰۰)² = (${toFa(locale, inputs.spacingCm)} ÷ ۱۰۰)² = ${toFa(locale, coverage)} m²`,
                  en: `Coverage per jack = (grid ÷ 100)² = (${inputs.spacingCm} ÷ 100)² = ${coverage} m²`
                },
                {
                  n: 2,
                  fa: `تعداد هر طبقه = سطح ÷ پوشش = ${formatNumber(inputs.areaM2, locale)} ÷ ${toFa(locale, coverage)} = ${formatNumber(estimate.perFloor, locale)} (سقف عدد بعدی)`,
                  en: `Jacks per floor = area ÷ coverage = ${inputs.areaM2} ÷ ${coverage} = ${estimate.perFloor} (rounded up)`
                },
                {
                  n: 3,
                  fa: `مجموع = تعداد طبقه × ${toFa(locale, inputs.floors)} طبقه = ${formatNumber(rawTotal, locale)}، گرد شده به ${formatNumber(estimate.total, locale)} (رقم ${toFa(locale, estimate.roundTo)})`,
                  en: `Total = per floor × ${inputs.floors} = ${rawTotal}, rounded up to ${estimate.total} in steps of ${estimate.roundTo}`
                },
                {
                  n: 4,
                  fa: `بار هر جک = بار ورق × پوشش = ${toFa(locale, inputs.slabLoadTons)} × ${toFa(locale, coverage)} = ${toFa(locale, estimate.loadPerJackTons)} تن`,
                  en: `Load per jack = slab load × coverage = ${inputs.slabLoadTons} × ${coverage} = ${estimate.loadPerJackTons} t`
                },
                {
                  n: 5,
                  fa: `سطح قالب = سطح × طبقات = ${formatNumber(estimate.formworkM2, locale)} m² · سه‌پایه = سطح قالب ÷ ۶ = ${formatNumber(estimate.soldiers, locale)}`,
                  en: `Formwork area = ${estimate.formworkM2} m² · soldiers = area ÷ 6 = ${estimate.soldiers}`
                }
              ].map((row) => (
                <li key={row.n} className="flex items-start gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-3">
                  <span className="display-num inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-primary/35 text-[11px] font-bold text-primary">{toFa(locale, row.n)}</span>
                  <p className="text-[11.5px] leading-7 text-white/55">{locale === 'fa' ? row.fa : row.en}</p>
                </li>
              ))}
            </ol>
            {padding > 0 ? (
              <p className="mt-3 flex items-start gap-2 text-[11px] leading-6 text-white/40">
                <Info size={13} className="mt-0.5 shrink-0 text-primary/60" />
                {bi(
                  `${formatNumber(padding, locale)} عدد تفاوت، حاشیهٔ گرد کردن انبار است: جک‌ها به بسته‌های ${toFa(locale, estimate.roundTo)} تایی چیده و ارسال می‌شوند.`,
                  `The ${padding} extra units are the warehouse rounding margin — jacks are picked and shipped in lots of ${estimate.roundTo}.`
                )}
              </p>
            ) : null}
          </Panel>

          {/* recommended model */}
          {model ? (
            <Panel noPrint icon={Sparkles} title={bi('مدل پیشنهادی', 'Recommended model')} note={bi('ارزان‌ترین جک پاسخگو در کاتالوگ، با احتساب ارتفاع کاری.', 'Cheapest catalogue jack that meets load and height.')}>
              <div className="flex flex-wrap gap-4">
                <MaharArt code={model.code} kind={model.art} className="h-40 w-full shrink-0 rounded-2xl sm:w-52" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[16px] font-extrabold">{locale === 'fa' ? model.nameFa : model.nameEn}</h3>
                    <span className="font-mono text-[11px] text-primary">{model.code}</span>
                    <Badge tone={model.price ? 'primary' : 'warning'}>{model.price ? bi('قیمت اعلامی', 'listed price') : bi('استعلامی', 'on request')}</Badge>
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-7 text-white/50">{model.blurb}</p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    <span className="chip">{bi('بار مجاز', 'rated load')} <b className="display-num text-white/75">{model.loadTons} t</b></span>
                    <span className="chip">{bi('بیشینهٔ ارتفاع', 'max height')} <b className="display-num text-white/75">{model.maxHeightCm}</b> cm</span>
                    <span className="chip">{bi('وزن', 'weight')} <b className="display-num text-white/75">{model.weightKg}</b> kg</span>
                    <span className="chip">{bi('حداقل سفارش', 'MOQ')} <b className="display-num text-white/75">{formatNumber(model.moq, locale)}</b></span>
                    <span className="chip">{bi('تأمین', 'lead')} <b className="display-num text-white/75">{toFa(locale, model.leadDays)}</b> {bi('روز', 'd')}</span>
                    <span className="chip">
                      {bi('موجودی آزاد', 'free stock')}{' '}
                      <b className={cn('display-num', model.stockQty - model.reservedQty > 0 ? 'text-success/85' : 'text-danger')}>
                        {formatNumber(Math.max(0, model.stockQty - model.reservedQty), locale)}
                      </b>
                    </span>
                  </div>
                  <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                    <Button onClick={() => addModel(model, recommendedQty)}>
                      <ShoppingCart size={15} /> {bi(`افزودن ${formatNumber(recommendedQty, locale)} عدد`, `Add ${recommendedQty} units`)}
                    </Button>
                    <Link to={rfqHref}>
                      <Button variant="outline">
                        <ClipboardList size={15} /> {bi('به استعلام پروژه', 'Add to RFQ')}
                      </Button>
                    </Link>
                    <button
                      onClick={() => compareToggle(model)}
                      className={cn('inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[11.5px] font-semibold transition', compareHit(model) ? 'border-primary/45 text-primary' : 'border-white/12 text-white/55 hover:border-primary/35 hover:text-primary')}
                    >
                      <GitCompare size={14} /> {compareHit(model) ? bi('در مقایسه هست', 'In compare') : bi('افزودن به مقایسه', 'Compare')}
                    </button>
                    <Link to={`/product/${model.code}`} className="text-[11.5px] font-semibold text-white/45 transition hover:text-white">
                      {bi('کاتالوگ فنی', 'Full datasheet')} <ArrowLeft size={12} className="inline" />
                    </Link>
                  </div>
                </div>
              </div>

              {alternates.length ? (
                <div className="mt-4">
                  <p className="text-[11px] text-white/40">{bi('جایگزین‌های قابل تأمل', 'Worth comparing')}</p>
                  <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
                    {alternates.map((a) => (
                      <div key={a.code} className="surface-soft flex items-center gap-3 p-3">
                        <MaharArt code={a.code} kind={a.art} showLabels={false} className="h-14 w-16 shrink-0 rounded-xl" />
                        <div className="min-w-0 flex-1">
                          <Link to={`/product/${a.code}`} className="block truncate text-[12.5px] font-bold transition hover:text-primary">
                            {locale === 'fa' ? a.nameFa : a.nameEn}
                          </Link>
                          <p className="display-num mt-0.5 text-[10.5px] text-white/40">
                            {a.code} · {bi('بار', 'load')} {a.loadTons} t · {bi('ارتفاع', 'h')} {a.maxHeightCm} cm
                          </p>
                          <p className="display-num mt-0.5 text-[10.5px] text-white/35">
                            {a.price ? `${formatNumber(Math.round(a.price / 1000), locale)} ${bi('هزارتومان/عدد', 'k toman each')}` : bi('قیمت با استعلام', 'price on request')}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => addModel(a, Math.max(a.moq, estimate.total))}>
                            <ShoppingCart size={13} />
                          </Button>
                          <button onClick={() => compareToggle(a)} className="icon-btn size-8 text-white/40 hover:text-primary" aria-label={bi('مقایسه', 'compare')}>
                            <GitCompare size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </Panel>
          ) : (
            <Panel noPrint icon={AlertTriangle} title={bi('مدل آماده‌ای وجود ندارد', 'No off-the-shelf model')} note={bi('برای این ترکیب بار و ارتفاع، تأمین ویژه لازم است.', 'This load and height combination needs special supply.')}>
              <EmptyState
                icon={<Boxes size={22} />}
                title={bi('این برآورد به تأمین ویژه می‌رسد', 'This estimate ends at special supply')}
                description={bi(
                  'گام را تنگ‌تر کنید یا بار را پایین بیاورید تا مدل کاتالوگ جواب دهد؛ در غیر این صورت مشخصات را برای تیم فنی بفرستید تا جک سفارشی یا ترکیب قالب فلزی پیشنهاد شود.',
                  'Tighten the grid or lower the load until a catalogue model fits; otherwise send the specification to our engineers for a made-to-order jack or steel-panel solution.'
                )}
                action={
                  <div className="flex flex-wrap justify-center gap-2.5">
                    <Link to={`/rfq?area=${inputs.areaM2}&spacing=${inputs.spacingCm}&floors=${inputs.floors}`}>
                      <Button>
                        <ClipboardList size={15} /> {bi('ثبت استعلام با همین اعداد', 'Send these numbers as an RFQ')}
                      </Button>
                    </Link>
                    <Link to="/catalog">
                      <Button variant="outline">{bi('دیدن کاتالوگ', 'Open the catalogue')}</Button>
                    </Link>
                  </div>
                }
              />
            </Panel>
          )}

          {/* chart */}
          <Panel
            noPrint
            icon={Table2}
            title={bi('حساسیت تعداد به گام چیدمان', 'How sensitive the count is to grid spacing')}
            note={bi(`برای سطح ${formatNumber(inputs.areaM2, locale)} m² و ${toFa(locale, inputs.floors)} طبقه، مجموع جک در گام‌های رایج.`, `For ${inputs.areaM2} m² over ${inputs.floors} floors, total jacks across common grids.`)}
            aside={
              <Badge tone="steel">
                <MoveVertical size={12} /> {bi('خط عمودی = گام انتخابی شما', 'Line marks your grid')}
              </Badge>
            }
          >
            <div className="h-[260px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={curve} margin={{ top: 8, right: 10, left: -18, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.35)" vertical={false} />
                  <XAxis dataKey="spacing" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} width={48} />
                  <Tooltip
                    cursor={{ fill: 'rgb(var(--primary) / 0.08)' }}
                    contentStyle={{
                      background: 'rgb(var(--surface-deep))',
                      border: '1px solid rgb(var(--border) / 0.6)',
                      borderRadius: 14,
                      fontSize: 12,
                      color: 'rgb(var(--text-primary))'
                    }}
                    formatter={(v, name) => [formatNumber(Number(v), locale), name === 'total' ? bi('مجموع جک', 'Total jacks') : bi('هر طبقه', 'Per floor')]}
                    labelFormatter={(l) => `${bi('گام', 'Grid')} ${l} cm`}
                  />
                  <Bar dataKey="total" radius={[6, 6, 0, 0]} maxBarSize={38} name="total">
                    {curve.map((c) => (
                      <Cell key={c.spacing} fill={c.spacing === inputs.spacingCm ? 'rgb(var(--primary))' : 'rgb(var(--steel))'} fillOpacity={c.spacing === inputs.spacingCm ? 0.95 : 0.5} />
                    ))}
                  </Bar>
                  <Line type="monotone" dataKey="perFloor" stroke="rgb(var(--brand-bright))" strokeWidth={2} dot={{ r: 2.5 }} name="perFloor" />
                  <ReferenceLine x={inputs.spacingCm} stroke="rgb(var(--primary))" strokeDasharray="4 4" strokeOpacity={0.7} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-4 overflow-x-auto no-scrollbar">
              <table className="w-full min-w-[520px] text-[11.5px]">
                <thead>
                  <tr className="border-b border-white/[0.08] text-white/40">
                    <th className="py-2 pe-3 text-start font-semibold">{bi('گام', 'Grid')}</th>
                    <th className="py-2 pe-3 text-start font-semibold">{bi('پوشش هر جک', 'Coverage')}</th>
                    <th className="py-2 pe-3 text-start font-semibold">{bi('بار هر جک', 'Load/jack')}</th>
                    <th className="py-2 pe-3 text-start font-semibold">{bi('هر طبقه', 'Per floor')}</th>
                    <th className="py-2 pe-3 text-start font-semibold">{bi('مجموع', 'Total')}</th>
                    <th className="py-2 text-start font-semibold">{bi('اختلاف', 'Δ vs current')}</th>
                  </tr>
                </thead>
                <tbody>
                  {curve.map((c) => {
                    const delta = c.total - estimate.total;
                    return (
                      <tr key={c.spacing} className={cn('border-b border-white/[0.05] transition', c.spacing === inputs.spacingCm && 'bg-primary/[0.07]')}>
                        <td className="py-2 pe-3">
                          <button
                            onClick={() => set({ spacingCm: c.spacing })}
                            className={cn('display-num rounded-lg border px-2 py-0.5 transition', c.spacing === inputs.spacingCm ? 'border-primary/45 font-bold text-primary' : 'border-white/10 text-white/55 hover:border-primary/35')}
                          >
                            {formatNumber(c.spacing, locale)} cm
                          </button>
                        </td>
                        <td className="display-num py-2 pe-3 text-white/55">{toFa(locale, Number(((c.spacing / 100) ** 2).toFixed(2)))} m²</td>
                        <td className="display-num py-2 pe-3 text-white/55">{toFa(locale, Number((inputs.slabLoadTons * (c.spacing / 100) ** 2).toFixed(2)))} t</td>
                        <td className="display-num py-2 pe-3 text-white/75">{formatNumber(c.perFloor, locale)}</td>
                        <td className="display-num py-2 pe-3 font-bold text-white">{formatNumber(c.total, locale)}</td>
                        <td className={cn('display-num py-2 font-semibold', delta === 0 ? 'text-white/35' : delta < 0 ? 'text-success' : 'text-warning')}>
                          {delta === 0 ? bi('—', '—') : `${delta > 0 ? '+' : '−'}${formatNumber(Math.abs(delta), locale)}`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 flex items-start gap-2 text-[11px] leading-6 text-white/40">
              <Info size={13} className="mt-0.5 shrink-0 text-primary/60" />
              {bi(
                'گام بازتر، جک کمتر و قالب بیشتر؛ تنگ‌تر، جک بیشتر و بار کمتر روی هر جک. انتخاب نهایی باید با محاسبهٔ سازه و جزئیات اتصال هم‌خوان باشد.',
                'A wider grid means fewer jacks and more panels; a tighter grid means more jacks and less load each. The final choice must agree with the structural design and the connection detail.'
              )}
            </p>
          </Panel>

          {/* printable summary */}
          <section id="mahar-estimate-print" className="paper-card animate-rise p-5 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-brand/15 pb-4">
              <div>
                <p className="mahar-wordmark text-[15px] text-brand-charcoal">{db.settings.brandNameFa}</p>
                <p className="mt-0.5 text-[11px] text-brand-gray">{bi('برآورد اولیهٔ تجهیزات قالب و جک سقفی', 'Preliminary formwork and jack estimate')}</p>
              </div>
              <div className="text-end">
                <p className="text-[10.5px] text-brand-gray">{bi('تاریخ برآورد', 'Estimate date')}</p>
                <p className="display-num text-[12.5px] font-bold text-brand-charcoal">{formatDate(dayKey(), locale)}</p>
                <p className="mt-1 text-[10px] text-brand-gray">{bi('اعتبار: ۷ روز کاری', 'Valid: 7 working days')}</p>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <dl className="space-y-1.5 text-[12px]">
                <p className="mb-1 text-[10.5px] font-bold uppercase tracking-wide text-brand-gray">{bi('ورودی‌ها', 'Inputs')}</p>
                <PaperRow k={bi('سطح هر طبقه', 'Slab area per floor')} v={`${formatNumber(inputs.areaM2, locale)} m²`} />
                <PaperRow k={bi('گام چیدمان', 'Grid spacing')} v={`${formatNumber(inputs.spacingCm, locale)} × ${formatNumber(inputs.spacingCm, locale)} cm`} />
                <PaperRow k={bi('طبقات هم‌زمان', 'Floors under load')} v={formatNumber(inputs.floors, locale)} />
                <PaperRow k={bi('ارتفاع کاری جک', 'Jack working height')} v={`${formatNumber(inputs.jackHeightCm, locale)} cm`} />
                <PaperRow k={bi('بار ورق', 'Slab load')} v={`${toFa(locale, inputs.slabLoadTons)} t/m²`} />
              </dl>
              <dl className="space-y-1.5 text-[12px]">
                <p className="mb-1 text-[10.5px] font-bold uppercase tracking-wide text-brand-gray">{bi('خروجی', 'Output')}</p>
                <PaperRow k={bi('جک در هر طبقه', 'Jacks per floor')} v={formatNumber(estimate.perFloor, locale)} />
                <PaperRow k={bi('مجموع جک', 'Total jacks')} v={`${formatNumber(estimate.total, locale)} ${bi('عدد', 'pcs')}`} strong />
                <PaperRow k={bi('بار روی هر جک', 'Load per jack')} v={`${toFa(locale, estimate.loadPerJackTons)} t`} />
                <PaperRow k={bi('سطح قالب', 'Formwork area')} v={`${formatNumber(estimate.formworkM2, locale)} m²`} />
                <PaperRow k={bi('سه‌پایه / سرستون', 'Soldiers')} v={formatNumber(estimate.soldiers, locale)} />
              </dl>
            </div>

            <div className="mt-4 rounded-2xl border border-brand/15 bg-white/60 p-4">
              <p className="text-[10.5px] font-bold uppercase tracking-wide text-brand-gray">{bi('تجهیزات پیشنهادی', 'Proposed equipment')}</p>
              {model ? (
                <ul className="mt-2 space-y-1.5 text-[12px]">
                  <li className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-brand-charcoal">
                      <b className="font-mono">{model.code}</b> — {locale === 'fa' ? model.nameFa : model.nameEn}
                    </span>
                    <span className="display-num font-bold text-brand-charcoal">
                      {formatNumber(recommendedQty, locale)} {model.unit} · {bi('بار مجاز', 'rated')} {model.loadTons} t
                    </span>
                  </li>
                  {alternates.map((a) => (
                    <li key={a.code} className="flex flex-wrap items-center justify-between gap-2 text-brand-gray">
                      <span>
                        <b className="font-mono">{a.code}</b> — {locale === 'fa' ? a.nameFa : a.nameEn} {bi('جایگزین', 'alternative')}
                      </span>
                      <span className="display-num">
                        {formatNumber(Math.max(a.moq, estimate.total), locale)} {a.unit} · {a.loadTons} t
                      </span>
                    </li>
                  ))}
                  <li className="flex flex-wrap items-center justify-between gap-2 text-brand-gray">
                    <span>{bi('ترکیب جانبی: سه‌پایه و قالب فلزی متناسب با همین سطح', 'Support set: soldiers and steel panels sized to the same area')}</span>
                    <span className="display-num">
                      {formatNumber(estimate.soldiers, locale)} {bi('عدد', 'pcs')} · {formatNumber(estimate.formworkM2, locale)} m²
                    </span>
                  </li>
                </ul>
              ) : (
                <p className="mt-2 text-[12px] text-brand-charcoal">
                  {bi('تأمین ویژه — پس از بررسی کارشناس، مدل و زمان تولید اعلام می‌شود.', 'Special supply — model and production window are confirmed after engineering review.')}
                </p>
              )}
            </div>

            <p className="mt-4 text-[10.5px] leading-6 text-brand-gray">
              {bi(
                'این برگه برآورد سرانگشتی پیش از طراحی است؛ جایگزین محاسبهٔ سازه، نقشهٔ چینش و کنترل ایمنی نیست. قیمت‌ها و موجودی در مرحلهٔ استعلام تأیید می‌شود.',
                'This sheet is a pre-design estimate; it does not replace structural calculation, layout drawings or safety checks. Prices and stock are confirmed at the quoting stage.'
              )}
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-brand/15 pt-4 text-[10.5px] text-brand-gray">
              <span dir="ltr">{db.settings.phone} · {db.settings.email}</span>
              <span>{bi('واحد فروش MAHAR', 'MAHAR sales desk')}</span>
            </div>

            <div className="mt-4 flex flex-wrap gap-2.5">
              <Button onClick={() => window.print()}>
                <Printer size={15} /> {bi('چاپ این برگه', 'Print this sheet')}
              </Button>
              <Button variant="outline" onClick={copySummary}>
                <Copy size={15} /> {bi('کپی متن برآورد', 'Copy the summary')}
              </Button>
              <Link to={rfqHref}>
                <Button variant="ghost">
                  <ClipboardList size={15} /> {bi('ارسال به استعلام', 'Send to the quote desk')} <ArrowLeft size={14} />
                </Button>
              </Link>
              {model ? (
                <Button variant="ghost" onClick={() => addModel(model, recommendedQty)}>
                  <Boxes size={15} /> {bi('افزودن به سبد خرید', 'Add to cart')}
                </Button>
              ) : null}
            </div>
          </section>

          {/* assumptions + guides */}
          <div data-no-print className="grid gap-3.5 sm:grid-cols-2">
            <Panel icon={Info} title={bi('فرض‌های محاسبه', 'Assumptions and limits')} note={bi('خواندن این فهرست قبل از سفارش توصیه می‌شود.', 'Read this list before ordering.')}>
              <ul className="space-y-2 text-[11.5px] leading-7 text-white/45">
                {[
                  ['جک‌ها فقط بار عمود سقف را نگه می‌دارند؛ مهاربندی افقی با سه‌پایه و داربست انجام می‌شود.', 'Jacks take vertical load only; lateral bracing comes from soldiers and scaffolding.'],
                  ['ضخامت بتن، میلگرد، بار اپراتور و لرزش تجهیزات در یک عدد سرجمع لحاظ شده است.', 'Concrete depth, rebar, operator load and vibration are folded into one figure.'],
                  ['گرد کردن به رقم بعدیِ ده‌تایی برای چینش انبار است، نه ضریب اطمینان سازه.', 'Rounding to the next ten is a warehouse picking rule, not a structural factor.'],
                  ['طبقات هم‌زمان یعنی طبقه‌هایی که هم‌زمان بتن تازه دارند، نه کل طبقات ساختمان.', 'Floors means simultaneously wet slabs, not the whole building.'],
                  ['قیمت و موجودی در این صفحه راهنماست؛ عدد نهایی در پیش‌فاکتور نوشته می‌شود.', 'Prices and stock here are indicative; the proforma carries the final figures.']
                ].map((r) => (
                  <li key={r[0]} className="flex items-start gap-2">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary/70" />
                    {bi(r[0], r[1])}
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link to="/guide/jack-layout-estimate">
                  <Button size="sm" variant="outline">
                    <BookOpen size={14} /> {bi('راهنمای محاسبهٔ تعداد', 'Counting guide')}
                  </Button>
                </Link>
                <Link to="/contact">
                  <Button size="sm" variant="ghost">
                    <Truck size={14} /> {bi('گفتگو با کارشناس', 'Talk to an engineer')}
                  </Button>
                </Link>
              </div>
            </Panel>

            <Panel icon={BookOpen} title={bi('راهنمای مرتبط', 'Related guides')} note={bi('از دفتر فنی MAHAR، بر پایهٔ پروژه‌های اجراشده.', 'From the MAHAR technical desk, based on executed sites.')}>
              {guides.length ? (
                <ul className="space-y-2.5">
                  {guides.map((g) => (
                    <li key={g.slug}>
                      <Link to={`/guide/${g.slug}`} className="group surface-soft flex items-start gap-3 p-3 transition hover:border-primary/35">
                        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
                          <FileText size={15} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="text-[12.5px] font-bold transition group-hover:text-primary">{g.title}</span>
                            <Badge tone="muted">{pair(GUIDE_CAT[g.category])}</Badge>
                          </span>
                          <span className="mt-1 block text-[11px] leading-6 text-white/40">{g.excerpt}</span>
                          <span className="display-num mt-1 block text-[10px] text-white/30">
                            {formatNumber(g.readMinutes, locale)} {bi('دقیقه مطالعه', 'min read')} · {formatNumber(g.views, locale)} {bi('بازدید', 'views')}
                          </span>
                        </span>
                        <ArrowLeft size={14} className="mt-1 shrink-0 text-white/25 transition group-hover:text-primary" />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState icon={<BookOpen size={20} />} title={bi('راهنما منتشر نشده', 'No published guides')} description={bi('به‌زودی این بخش پر می‌شود.', 'This section fills in soon.')} />
              )}
            </Panel>
          </div>

          {/* CTA */}
          <div data-no-print className="surface-lift flex flex-wrap items-center justify-between gap-4 p-5">
            <div>
              <h2 className="text-[16px] font-extrabold">{bi('برآورد را به سفارش تبدیل کنید', 'Turn the estimate into an order')}</h2>
              <p className="mt-1.5 max-w-xl text-[12px] leading-7 text-white/45">
                {bi(
                  'اگر مدل و تعداد مشخص است، مستقیم به سبد بروید؛ اگر پروژه مرحله‌ای است یا تأمین ویژه لازم دارد، استعلام را با همین اعداد ثبت کنید تا کارشناس MAHAR چینش را بازبینی کند.',
                  'If the model and count are settled, go to the cart. If the project runs in stages or needs special supply, send the RFQ with these numbers and our engineer will review the layout.'
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {model ? (
                <Button size="lg" onClick={() => { addModel(model, recommendedQty); navigate('/cart'); }}>
                  <ShoppingCart size={16} /> {bi('افزودن و رفتن به سبد', 'Add and go to cart')} <ArrowLeft size={15} />
                </Button>
              ) : null}
              <Link to={rfqHref}>
                <Button size="lg" variant="outline">
                  <ClipboardList size={16} /> {bi('ثبت استعلام با این برآورد', 'Send this estimate as an RFQ')}
                </Button>
              </Link>
              <Link to="/checkout">
                <Button size="lg" variant="ghost">
                  <Zap size={16} /> {bi('تسویهٔ سبد', 'Go to checkout')} <ArrowRight size={15} />
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </div>

      <div data-no-print>
        <PublicFooter />
      </div>
    </div>
  );
}

/* ── local presentational helpers ───────────────────────────────────── */

const toFa = (loc: 'fa' | 'en', n: number | string) => (loc === 'fa' ? String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]) : String(n));

function Mini({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-white/40">{k}</span>
      <span className="display-num font-bold text-white/75">{v}</span>
    </div>
  );
}

function Panel({
  icon: Icon,
  title,
  note,
  children,
  aside,
  noPrint
}: {
  icon: typeof Boxes;
  title: string;
  note?: string;
  children: ReactNode;
  aside?: ReactNode;
  noPrint?: boolean;
}) {
  return (
    <section data-no-print={noPrint || undefined} className="surface p-4 sm:p-5">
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
      {children}
    </section>
  );
}

function PaperRow({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-dashed border-brand/15 pb-1.5">
      <dt className="text-brand-gray">{k}</dt>
      <dd className={cn('display-num text-end font-semibold text-brand-charcoal', strong && 'text-[14px] font-black')}>{v}</dd>
    </div>
  );
}
