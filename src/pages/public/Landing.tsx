import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  Boxes,
  Check,
  ClipboardList,
  FileText,
  Gauge,
  Layers,
  Phone,
  Ruler,
  ShieldCheck,
  Truck,
  Zap
} from 'lucide-react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { PublicFooter, PublicHeader } from '@/components/public-header';
import { BrandWaves } from '@/components/brand';
import { MaharArt } from '@/components/mahar-art';
import { ProductCard } from '@/components/product-card';
import { Badge, Button } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { CATEGORIES } from '@/data/mahar/catalog';
import { estimateJacks } from '@/lib/mahar';
import { formatNumber } from '@/lib/format';
import { useBi } from '@/lib/bi';
import { cn } from '@/lib/utils';

gsap.registerPlugin(ScrollTrigger);

const SPACING_OPTIONS = [
  { value: 60, label: '۶۰ × ۶۰' },
  { value: 80, label: '۸۰ × ۸۰' },
  { value: 100, label: '۱۰۰ × ۱۰۰' }
];

export default function Landing() {
  const { i18n } = useTranslation();
  const lang = i18n.language === 'en' ? 'en' : 'fa';
  const bi = useBi();
  const rootRef = useRef<HTMLDivElement>(null);
  const db = useMahar();

  const products = db.products;
  const featured = useMemo(() => products.filter((p) => p.active && p.featured).slice(0, 6), [products]);
  const guides = useMemo(() => db.guides.filter((g) => g.status === 'published').slice(0, 3), [db.guides]);
  const countByCat = useMemo(() => {
    const map = new Map<number, number>();
    products.forEach((p) => {
      if (!p.active) return;
      map.set(p.catId, (map.get(p.catId) ?? 0) + 1);
    });
    return map;
  }, [products]);
  const datasheet = products.find((p) => p.code === 'J-02') ?? products[0];

  /* live estimator widget */
  const [area, setArea] = useState(1200);
  const [spacing, setSpacing] = useState(80);
  const [floors, setFloors] = useState(4);
  const [result, setResult] = useState<{ total: number; perFloor: number } | null>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let lenis: Lenis | null = null;
    let tick: ((time: number) => void) | null = null;
    const cleanups: (() => void)[] = [];

    const ctx = gsap.context(() => {
      if (reduce) return;
      gsap.from('[data-hero-copy] > *', { y: 26, opacity: 0, duration: 0.85, stagger: 0.075, ease: 'power3.out' });
      gsap.from('[data-hero-media]', { y: 34, opacity: 0, duration: 1, delay: 0.15, ease: 'power3.out' });

      root.querySelectorAll<HTMLElement>('[data-count]').forEach((node) => {
        const target = Number(node.dataset.count ?? 0);
        const counter = { value: 0 };
        gsap.to(counter, {
          value: target,
          duration: 1.4,
          ease: 'power2.out',
          scrollTrigger: { trigger: node, start: 'top 92%', once: true },
          onUpdate: () => {
            node.textContent = formatNumber(Math.round(counter.value), lang);
          }
        });
      });

      gsap.utils.toArray<HTMLElement>('.reveal').forEach((node) => {
        gsap.from(node, {
          y: 24,
          opacity: 0,
          duration: 0.7,
          ease: 'power3.out',
          scrollTrigger: { trigger: node, start: 'top 88%', once: true }
        });
      });

      gsap.to('.parallax-layer', {
        yPercent: -8,
        ease: 'none',
        scrollTrigger: { trigger: '[data-hero]', start: 'top top', end: 'bottom top', scrub: true }
      });

      root.querySelectorAll<HTMLElement>('[data-marquee]').forEach((track) => {
        const tween = gsap.to(track, { xPercent: -50, duration: 42, ease: 'none', repeat: -1 });
        cleanups.push(() => tween.kill());
      });
    }, root);

    if (!reduce) {
      lenis = new Lenis({ lerp: 0.12, smoothWheel: true });
      tick = (time: number) => lenis?.raf(time * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
    }

    return () => {
      ctx.revert();
      cleanups.forEach((fn) => fn());
      if (tick) gsap.ticker.remove(tick);
      lenis?.destroy();
      ScrollTrigger.getAll().forEach((st) => st.kill());
    };
  }, [lang]);

  const commitments = [
    {
      tag: bi('۰۱ / موجودی', '01 / Stock'),
      icon: Boxes,
      title: bi('وضعیت واقعی، بدون وعدهٔ مبهم', 'Real stock status, no vague promises'),
      body: bi(
        'هر قلم یکی از چهار وضعیت مشخص دارد: موجود، قابل تأمین، نیازمند استعلام یا سفارشی. زمان تقریبی هم کنارش می‌آید.',
        'Every line carries one of four states: in stock, obtainable, quote-only or made to order — with an estimated lead time.'
      )
    },
    {
      tag: bi('۰۲ / فنی', '02 / Technical'),
      icon: FileText,
      title: bi('برگهٔ فنی، پیش از قیمت', 'Datasheet before price'),
      body: bi(
        'ابعاد، وزن، ظرفیت نامی و محدودیت‌ها روی صفحهٔ محصول می‌آید تا مقایسه بر پایهٔ عدد انجام شود.',
        'Dimensions, weight, nominal capacity and limits live on the product page so comparison is numeric.'
      )
    },
    {
      tag: bi('۰۳ / پروژه', '03 / Project'),
      icon: ClipboardList,
      title: bi('یک استعلام، چند قلم', 'One request, many lines'),
      body: bi(
        'فهرست اقلام را یک‌جا بفرستید؛ پیش‌فاکتور یکپارچه، شرایط تحویل و زمان‌بندی در یک سند برمی‌گردد.',
        'Send the whole bill of materials at once; a consolidated proforma, delivery terms and schedule come back as one document.'
      )
    }
  ];

  return (
    <div ref={rootRef} className="min-h-screen bg-ink-900 text-white">
      <PublicHeader />

      {/* ── hero ── */}
      <section data-hero className="relative overflow-hidden border-b border-white/[0.07]">
        <div className="mesh pointer-events-none absolute inset-0 opacity-80" />
        <div className="grid-bg parallax-layer pointer-events-none absolute inset-0 opacity-40 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
        <div className="relative mx-auto grid max-w-[1400px] items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:py-20">
          <div data-hero-copy className="space-y-6">
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/[0.07] px-3 py-1 text-[11px] font-semibold text-primary">
              <span className="size-1.5 animate-pulse rounded-full bg-primary" />
              {bi('تأمین تخصصی پروژه · نسخهٔ ۱۴۰۵', 'Specialist supply · 1405 release')}
            </span>
            <h1 className="max-w-3xl text-[2.1rem] font-black leading-[1.15] tracking-tight sm:text-5xl lg:text-[3.4rem]">
              {bi('سازه را با', 'Raise your slab with')}{' '}
              <span className="relative whitespace-nowrap text-primary">
                {bi('اطمینان', 'confidence')}
                <svg viewBox="0 0 220 12" className="absolute inset-x-0 -bottom-2 h-2.5 w-full text-primary/45" aria-hidden>
                  <path d="M2 9C40 3 84 2 122 6c30 3 60 2 96-4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                </svg>
              </span>{' '}
              {bi('بالا ببر.', 'and lift it safely.')}
            </h1>
            <p className="max-w-xl text-[14.5px] leading-8 text-white/55">
              {bi(
                'جک سقفی، قالب فلزی و داربست مدولار؛ با موجودی شفاف، برگهٔ فنی روشن و تأمین یکپارچه برای پروژه‌هایی که تأخیر در آن‌ها گران است.',
                'Ceiling jacks, steel formwork and modular scaffolding — transparent stock, clear datasheets and one-stop supply for projects where delay is expensive.'
              )}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link to="/catalog">
                <Button size="lg">
                  {bi('دیدن کاتالوگ محصولات', 'Browse the catalog')}
                  <ArrowLeft size={17} />
                </Button>
              </Link>
              <Link to="/rfq">
                <Button size="lg" variant="outline">
                  <ClipboardList size={17} /> {bi('استعلام پروژه', 'Request a project quote')}
                </Button>
              </Link>
            </div>
            <dl className="grid max-w-xl grid-cols-3 gap-3 pt-2">
              {[
                { n: CATEGORIES.length, key: '۰۶', label: bi('خانوادهٔ تجهیز تخصصی', 'Specialist families') },
                { n: 24, key: '۲۴h', label: bi('پاسخ استعلام در روز کاری', 'Quote reply in one workday'), suffix: 'h' },
                { n: 31, key: '۳۱', label: bi('استان تحت پوشش ارسال', 'Provinces delivered') }
              ].map((stat) => (
                <div key={stat.label} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-3">
                  <dt className="display-num text-xl font-extrabold text-primary">
                    <span data-count={stat.n}>{stat.key}</span>
                    {stat.suffix ?? ''}
                  </dt>
                  <dd className="mt-1 text-[10.5px] leading-5 text-white/40">{stat.label}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* datasheet card */}
          <div data-hero-media className="relative">
            <div className="absolute -inset-6 -z-10 rounded-[3rem] bg-[radial-gradient(60%_50%_at_50%_30%,rgb(var(--primary)/0.18),transparent_70%)]" />
            <div className="surface overflow-hidden p-0 shadow-card">
              <div className="flex items-center justify-between border-b border-white/[0.07] bg-ink-950/40 px-4 py-2.5">
                <span className="font-mono text-[10.5px] tracking-widest text-white/45">DATASHEET / {datasheet?.code}</span>
                <Badge tone="primary">
                  <Check size={11} /> {bi('موجود در انبار', 'In stock')}
                </Badge>
              </div>
              {datasheet ? <MaharArt code={datasheet.code} kind={datasheet.art} /> : null}
              <div className="grid grid-cols-3 divide-x divide-white/[0.07] border-t border-white/[0.07] text-center">
                {[
                  { k: bi('ارتفاع نامی', 'Nominal height'), v: datasheet?.maxHeightCm },
                  { k: bi('ظرفیت بار', 'Load capacity'), v: datasheet?.loadTons },
                  { k: bi('وزن واحد', 'Unit weight'), v: datasheet?.weightKg }
                ].map((cell) => (
                  <div key={cell.k} className="px-2 py-3.5">
                    <p className="text-[10px] text-white/35">{cell.k}</p>
                    <p className="display-num mt-1 text-[15px] font-extrabold">{cell.v}</p>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between border-t border-white/[0.07] px-4 py-3">
                <span className="font-mono text-[10px] text-white/30">FIG. {datasheet?.code} · ۱:۲۰</span>
                <Link to={`/product/${datasheet?.code}`} className="text-[11px] font-semibold text-primary hover:underline">
                  {bi('برگهٔ کامل', 'Full datasheet')} ←
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* family marquee */}
        <div className="relative overflow-hidden border-t border-white/[0.07] bg-ink-950/40 py-3">
          <div data-marquee className="flex w-max gap-8 whitespace-nowrap">
            {[0, 1].map((dup) => (
              <div key={dup} className="flex gap-8" aria-hidden={dup === 1}>
                {['جک سقفی', 'قالب فلزی بتن', 'اسکافلد مثلثی', 'داربست چکشی', 'سرجک', 'پین و گوه', 'سولجر', 'اتصالات'].map((t) => (
                  <span key={t} className="flex items-center gap-3 text-[12px] font-semibold text-white/35">
                    <span className="size-1.5 rounded-full bg-primary/60" />
                    {t}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── families ── */}
      <section className="mx-auto max-w-[1400px] px-4 py-14 sm:px-6">
        <div className="reveal mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="eyebrow text-primary/70">{bi('خانواده‌های تجهیز', 'Equipment families')}</span>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-[1.9rem]">
              {bi('از زیرسری تا مهار جانبی؛ یک زنجیرهٔ تأمین', 'From base plate to lateral bracing — one chain')}
            </h2>
            <p className="mt-2 max-w-2xl text-[13px] leading-7 text-white/45">
              {bi(
                'هر خانواده با کد فنی، بازهٔ بار و شرایط تأمین مشخص. انتخاب را از عدد شروع کنید، نه از عکس.',
                'Each family ships with a part code, load range and supply terms. Start from numbers, not pictures.'
              )}
            </p>
          </div>
          <Link to="/catalog">
            <Button variant="outline" size="sm">
              {bi('کاتالوگ کامل', 'Full catalog')} ←
            </Button>
          </Link>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {CATEGORIES.map((cat, i) => (
            <Link
              key={cat.id}
              to={`/catalog?cat=${cat.id}`}
              className="surface surface-lift reveal group relative flex min-h-[13.5rem] flex-col justify-between overflow-hidden p-5"
            >
              <div className="pointer-events-none absolute -end-10 -top-10 h-40 w-40 rounded-full bg-[radial-gradient(circle,rgb(var(--primary)/0.10),transparent_65%)] transition group-hover:scale-125" />
              <div className="relative">
                <span className="font-mono text-[10.5px] tracking-widest text-primary/60">
                  {cat.code} / {String(i + 1).padStart(2, '0')}
                </span>
                <h3 className="mt-2 text-lg font-extrabold">{cat.nameFa}</h3>
                <p className="mt-1.5 text-[12px] leading-6 text-white/45">{cat.note}</p>
              </div>
              <div className="relative flex items-end justify-between gap-3">
                <span className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-semibold text-white/60">
                  {formatNumber(countByCat.get(cat.id) ?? 0, lang)} {bi('مدل', 'models')}
                </span>
                <span className="text-[11.5px] font-semibold text-primary opacity-0 transition group-hover:opacity-100">
                  {bi('دیدن خانواده', 'View family')} ←
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* ── featured ── */}
      <section className="border-y border-white/[0.07] bg-ink-950/30">
        <div className="mx-auto max-w-[1400px] px-4 py-14 sm:px-6">
          <div className="reveal mb-7 flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="eyebrow text-primary/70">{bi('انتخاب سریع', 'Fast movers')}</span>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight">{bi('پرتقاضاترین اقلام این فصل', 'Highest-demand items this season')}</h2>
              <p className="mt-2 max-w-xl text-[13px] leading-7 text-white/45">
                {bi(
                  'قیمت نمایشی است؛ برای قیمت روز و تخفیف حجمی، همان قلم را به استعلام اضافه کنید.',
                  'Indicative pricing — add the same line to a quote for today’s rate and volume discounts.'
                )}
              </p>
            </div>
            <Link to="/catalog">
              <Button variant="outline" size="sm">
                {bi('همهٔ محصولات', 'All products')} ←
              </Button>
            </Link>
          </div>
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((p) => (
              <div key={p.code} className="reveal">
                <ProductCard product={p} />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── commitments ── */}
      <section className="mx-auto max-w-[1400px] px-4 py-14 sm:px-6">
        <div className="reveal mb-7">
          <span className="eyebrow text-primary/70">{bi('روش کار', 'How we work')}</span>
          <h2 className="mt-2 text-2xl font-extrabold tracking-tight">
            {bi('سه تعهدی که اجرا را قابل پیش‌بینی می‌کند', 'Three commitments that make execution predictable')}
          </h2>
        </div>
        <div className="grid gap-3.5 lg:grid-cols-3">
          {commitments.map((c) => (
            <div key={c.tag} className="surface surface-lift reveal p-5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10.5px] tracking-widest text-primary/60">{c.tag}</span>
                <span className="inline-flex size-10 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
                  <c.icon size={18} />
                </span>
              </div>
              <h3 className="mt-3.5 text-[15px] font-extrabold">{c.title}</h3>
              <p className="mt-2 text-[12.5px] leading-7 text-white/45">{c.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── case study ── */}
      <section className="border-y border-white/[0.07] bg-ink-950/30">
        <div className="mx-auto grid max-w-[1400px] items-center gap-8 px-4 py-14 sm:px-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <div className="reveal">
            <span className="font-mono text-[10.5px] tracking-widest text-primary/60">CASE / 1404-07</span>
            <h2 className="mt-3 text-2xl font-extrabold leading-9 tracking-tight">
              {bi('تأمین هم‌زمان سه خانواده برای یک سقف ۱۲٬۰۰۰ متری', 'Three families supplied at once for a 12,000 m² slab')}
            </h2>
            <p className="mt-3 text-[13px] leading-8 text-white/45">
              {bi(
                'ترکیب جک، قالب و مهار جانبی از یک تأمین‌کننده؛ فهرست اقلام یکپارچه، تحویل مرحله‌ای و کنترل موجودی پیش از هر ارسال.',
                'Jacks, formwork and lateral bracing from one supplier: consolidated bill of materials, staged delivery and stock checks before every dispatch.'
              )}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Badge tone="primary">
                <ShieldCheck size={12} /> {bi('کنترل موجودی', 'Stock verified')}
              </Badge>
              <Badge tone="steel">
                <Truck size={12} /> {bi('تحویل مرحله‌ای', 'Staged delivery')}
              </Badge>
              <Badge tone="deep">
                <Layers size={12} /> {bi('سه خانواده', 'Three families')}
              </Badge>
            </div>
          </div>
          <div className="reveal grid grid-cols-2 gap-3.5">
            {[
              { k: bi('متراژ سقف', 'Slab area'), v: '12,000 m²', icon: Ruler },
              { k: bi('اقلام استعلام', 'RFQ lines'), v: '14 items', icon: ClipboardList },
              { k: bi('زمان تأمین', 'Supply window'), v: '9 days', icon: Gauge },
              { k: bi('محل پروژه', 'Site'), v: 'TEHRAN', icon: Truck }
            ].map((cell) => (
              <div key={cell.k} className="surface p-5">
                <span className="inline-flex size-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-primary">
                  <cell.icon size={16} />
                </span>
                <p className="mt-3 text-[11px] text-white/40">{cell.k}</p>
                <p className="display-num mt-1 text-xl font-extrabold">{cell.v}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── estimator ── */}
      <section className="mx-auto max-w-[1400px] px-4 py-14 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
          <div className="reveal">
            <span className="eyebrow text-primary/70">{bi('ابزار برآورد', 'Estimating tool')}</span>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight">{bi('چند جک لازم دارید؟', 'How many jacks do you need?')}</h2>
            <p className="mt-2 text-[13px] leading-7 text-white/45">
              {bi(
                'یک برآورد اولیه بر اساس متراژ، فاصلهٔ چیدمان و تعداد طبقات. عدد نهایی باید توسط مهندس پروژه تأیید شود.',
                'A first estimate from slab area, grid spacing and number of floors. The final figure must be signed off by the site engineer.'
              )}
            </p>
            <Link to="/estimator" className="mt-4 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-primary hover:underline">
              {bi('راهنمای محاسبه کامل', 'Full calculation guide')} ←
            </Link>
            <div className="mt-6 space-y-2">
              {[bi('هر جک یک شبکهٔ مربعی از سقف را تحمل می‌کند.', 'Each jack carries a square grid of the slab.'),
                bi('جمع نهایی به نزدیک‌ترین ده‌تایی بالا گرد می‌شود.', 'The grand total rounds up to the next ten.'),
                bi('مدل پیشنهادی بر اساس بار مجاز انتخاب می‌شود.', 'The recommended model is picked by allowable load.')].map((line) => (
                <p key={line} className="flex items-start gap-2 text-[12px] leading-6 text-white/40">
                  <Check size={14} className="mt-0.5 shrink-0 text-primary/70" /> {line}
                </p>
              ))}
            </div>
          </div>

          <div className="reveal surface p-5 sm:p-6">
            <div className="grid gap-5 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
              <div className="space-y-4">
                <label className="block">
                  <span className="label">{bi('متراژ سقف (مترمربع)', 'Slab area (m²)')}</span>
                  <input
                    type="number"
                    min={20}
                    value={area}
                    onChange={(e) => setArea(Number(e.target.value))}
                    className="input display-num"
                  />
                  <span className="mt-1 block text-[10.5px] text-white/35">{bi('متراژ هر طبقه را وارد کنید.', 'Enter the area of a single floor.')}</span>
                </label>
                <div>
                  <span className="label">{bi('فاصلهٔ چیدمان جک', 'Jack grid spacing')}</span>
                  <div className="flex flex-wrap gap-2">
                    {SPACING_OPTIONS.map((o) => (
                      <button
                        key={o.value}
                        onClick={() => setSpacing(o.value)}
                        className={cn(
                          'rounded-xl border px-3.5 py-2 text-xs font-semibold transition active:scale-[0.97]',
                          spacing === o.value
                            ? 'border-primary/40 bg-primary/10 text-primary'
                            : 'border-white/10 bg-white/[0.03] text-white/50 hover:text-white'
                        )}
                      >
                        {o.label} {bi('سانتی‌متر', 'cm')}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="block">
                  <span className="label">{bi('تعداد طبقات', 'Floors')}</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={floors}
                    onChange={(e) => setFloors(Number(e.target.value))}
                    className="input display-num"
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button
                    onClick={() => {
                      const r = estimateJacks({ areaM2: area, spacingCm: spacing, floors, jackHeightCm: 300, slabLoadTons: 1.2 });
                      setResult({ total: r.total, perFloor: r.perFloor });
                    }}
                  >
                    <Zap size={16} /> {bi('محاسبهٔ تقریبی', 'Estimate')}
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setArea(1200);
                      setSpacing(80);
                      setFloors(4);
                      setResult(null);
                    }}
                  >
                    {bi('بازنشانی', 'Reset')}
                  </Button>
                </div>
                <p className="rounded-2xl border border-warning/20 bg-warning/[0.06] px-3.5 py-2.5 text-[11px] leading-6 text-warning/80">
                  {bi(
                    'برآورد نمایشی است و جایگزین محاسبات سازه‌ای نیست. فاصلهٔ چیدمان باید بر اساس بار ورق و ظرفیت جک تعیین شود.',
                    'This is indicative and does not replace structural calculations. Grid spacing must follow slab load and jack capacity.'
                  )}
                </p>
              </div>

              <div className="flex flex-col justify-between rounded-3xl border border-white/[0.07] bg-ink-950/40 p-5">
                <div>
                  <p className="text-[11px] text-white/40">{bi('برآورد تعداد جک سقفی', 'Estimated ceiling jacks')}</p>
                  <p className="display-num mt-2 text-[2.6rem] font-black leading-none text-primary">
                    {result ? formatNumber(result.total, lang) : '—'}
                  </p>
                  <p className="mt-1 text-[11px] text-white/35">{bi('عدد', 'units')}</p>
                  <p className="mt-4 text-[12px] text-white/45">
                    {bi('هر طبقه:', 'Per floor:')}{' '}
                    <span className="display-num font-bold text-white/80">{result ? formatNumber(result.perFloor, lang) : '—'}</span>
                  </p>
                  <p className="mt-1 text-[10.5px] text-white/30">{bi('با احتساب حاشیهٔ ۱۰٪', 'Including a 10% margin')}</p>
                </div>
                <div className="mt-5 space-y-2">
                  <p className="text-[11px] leading-6 text-white/35">
                    {bi('این عدد برای شروع گفت‌وگو با کارشناس است؛ فهرست اقلام را بفرستید تا بر اساس نقشه بازبینی شود.', 'Use this figure to start the conversation — send the bill of materials and we refine it against the drawings.')}
                  </p>
                  <Link to={`/rfq?area=${area}&spacing=${spacing}&floors=${floors}`}>
                    <Button className="w-full" size="sm">
                      {bi('ارسال برای استعلام', 'Send to RFQ')} <ArrowLeft size={14} />
                    </Button>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── guides ── */}
      <section className="border-y border-white/[0.07] bg-ink-950/30">
        <div className="mx-auto max-w-[1400px] px-4 py-14 sm:px-6">
          <div className="reveal mb-7 flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="eyebrow text-primary/70">{bi('محتوای فنی', 'Technical content')}</span>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight">{bi('قبل از خرید، یک بار بخوانید', 'Read once before you buy')}</h2>
              <p className="mt-2 max-w-xl text-[13px] leading-7 text-white/45">
                {bi('یادداشت‌های کوتاه و کاربردی برای انتخاب، چیدمان و ایمنی تجهیزات.', 'Short, practical notes on selection, layout and safety.')}
              </p>
            </div>
            <Link to="/guides">
              <Button variant="outline" size="sm">
                {bi('همهٔ راهنماها', 'All guides')} ←
              </Button>
            </Link>
          </div>
          <div className="grid gap-3.5 md:grid-cols-3">
            {guides.map((g, i) => (
              <Link key={g.slug} to={`/guide/${g.slug}`} className="surface surface-lift reveal flex flex-col p-5">
                <span className="font-mono text-[10.5px] tracking-widest text-primary/60">GUIDE / {String(i + 1).padStart(2, '0')}</span>
                <span className="mt-3 text-[11px] font-semibold text-steel">{g.category}</span>
                <h3 className="mt-1.5 text-[15px] font-extrabold leading-7">{g.title}</h3>
                <p className="mt-2 line-clamp-2 text-[12px] leading-6 text-white/40">{g.excerpt}</p>
                <p className="mt-auto pt-4 text-[10.5px] text-white/30">
                  {formatNumber(g.readMinutes, lang)} {bi('دقیقه مطالعه · بازبینی فنی', 'min read · reviewed')}
                </p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── cta ── */}
      <section className="relative overflow-hidden">
        <BrandWaves className="absolute inset-x-0 bottom-0 opacity-25" height={120} />
        <div className="relative mx-auto flex max-w-[1400px] flex-col items-start justify-between gap-6 px-4 py-16 sm:px-6 lg:flex-row lg:items-center">
          <div className="reveal">
            <span className="font-mono text-[10.5px] tracking-widest text-primary/60">PROJECT DESK</span>
            <h2 className="mt-3 max-w-2xl text-2xl font-extrabold leading-9 tracking-tight sm:text-[2rem]">
              {bi('فهرست اقلام پروژه را یک‌جا بفرستید.', 'Send the whole project bill of materials at once.')}
            </h2>
            <p className="mt-3 max-w-xl text-[13px] leading-7 text-white/45">
              {bi('یک درخواست، چند محصول، یک پیش‌فاکتور منظم. بدون تماس‌های پراکنده و بدون جا افتادن قلم.', 'One request, several products, one tidy proforma — no scattered calls, no missed lines.')}
            </p>
          </div>
          <div className="reveal flex flex-wrap gap-3">
            <Link to="/rfq">
              <Button size="lg">
                <ClipboardList size={18} /> {bi('ساخت استعلام پروژه', 'Build a project RFQ')}
              </Button>
            </Link>
            <Link to="/contact">
              <Button size="lg" variant="outline">
                <Phone size={17} /> {bi('گفت‌وگو با کارشناس', 'Talk to a specialist')}
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
