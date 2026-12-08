/**
 * 404 — the page that still works like the marketplace.
 * Quick links point at real destinations and the search box hands the query to
 * the catalog; the most-read published guides come from db.guides.
 */
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Calculator,
  ClipboardList,
  Compass,
  FileText,
  Newspaper,
  Phone,
  Search,
  Package
} from 'lucide-react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { PublicFooter, PublicHeader } from '@/components/public-header';
import { MaharArt } from '@/components/mahar-art';
import { Badge, Button } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';

gsap.registerPlugin(ScrollTrigger);

export default function NotFound() {
  const bi = useBi();
  const locale = useLocale();
  const navigate = useNavigate();
  const location = useLocation();
  const db = useMahar();
  const rootRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');

  const guides = useMemo(
    () =>
      db.guides
        .filter((g) => g.status === 'published')
        .slice()
        .sort((a, b) => b.views - a.views)
        .slice(0, 3),
    [db.guides]
  );
  const sample = db.products.find((p) => p.active) ?? db.products[0];

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ctx = gsap.context(() => {
      if (reduce) return;
      gsap.from('[data-404-copy] > *', { y: 24, opacity: 0, duration: 0.8, stagger: 0.07, ease: 'power3.out' });
      gsap.from('[data-404-figure]', { y: 30, opacity: 0, duration: 0.9, delay: 0.12, ease: 'power3.out' });
    }, root);
    return () => {
      ctx.revert();
      ScrollTrigger.getAll().forEach((st) => st.kill());
    };
  }, []);

  const links = [
    {
      to: '/catalog',
      icon: Package,
      title: bi('کاتالوگ تجهیزات', 'Equipment catalog'),
      body: bi(`${formatNumber(db.products.filter((p) => p.active).length, locale)} قلم با وضعیت موجودی روز`, `${formatNumber(db.products.filter((p) => p.active).length, locale)} lines with live stock status`),
      code: 'CATALOG'
    },
    {
      to: '/rfq',
      icon: ClipboardList,
      title: bi('استعلام قیمت پروژه', 'Project RFQ'),
      body: bi('همهٔ اقلام در یک درخواست، یک پیش‌فاکتور', 'All lines in one request, one proforma'),
      code: 'RFQ'
    },
    {
      to: '/estimator',
      icon: Calculator,
      title: bi('ماشین‌حساب تعداد جک', 'Jack estimator'),
      body: bi('برآورد از متراژ، فاصلهٔ چیدمان و تعداد طبقات', 'From slab area, grid spacing and floors'),
      code: 'CALC'
    },
    {
      to: '/guides',
      icon: Newspaper,
      title: bi('راهنمای فنی', 'Technical guides'),
      body: bi(`${formatNumber(guides.length ? db.guides.filter((g) => g.status === 'published').length : 0, locale)} یادداشت انتخاب، محاسبه و ایمنی`, `${formatNumber(db.guides.filter((g) => g.status === 'published').length, locale)} notes on selection, layout and safety`),
      code: 'GUIDE'
    },
    {
      to: '/contact',
      icon: Phone,
      title: bi('تماس با کارشناس', 'Talk to a specialist'),
      body: bi(`پاسخ معمولاً تا ${formatNumber(db.settings.responseSlaHours, locale)} ساعت کاری`, `Usually answered within ${formatNumber(db.settings.responseSlaHours, locale)} work hours`),
      code: 'DESK'
    },
    {
      to: '/compare',
      icon: FileText,
      title: bi('مقایسهٔ فنی مدل‌ها', 'Compare models'),
      body: bi('بار مجاز، ارتفاع و وزن را کنار هم ببینید', 'Load, height and weight side by side'),
      code: 'SPEC'
    }
  ];

  return (
    <div ref={rootRef} className="min-h-screen bg-ink-900 text-white">
      <PublicHeader />

      <section className="relative overflow-hidden border-b border-white/[0.07]">
        <div className="mesh pointer-events-none absolute inset-0 opacity-70" />
        <div className="grid-bg pointer-events-none absolute inset-0 opacity-30 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
        <div className="relative mx-auto grid max-w-[1400px] items-center gap-8 px-4 py-14 sm:px-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:py-16">
          <div data-404-copy className="space-y-5">
            <span className="inline-flex items-center gap-2 rounded-full border border-warning/25 bg-warning/[0.07] px-3 py-1 text-[11px] font-semibold text-warning">
              <Compass size={12} /> {bi('مسیر اشتباه', 'Route not found')}
            </span>
            <p className="display-num text-[4.5rem] font-black leading-[0.85] tracking-tighter text-primary/25 sm:text-[7rem]">404</p>
            <h1 className="text-2xl font-extrabold leading-9 tracking-tight sm:text-[2.1rem]">
              {bi('این صفحه در کاتالوگ مهار نیست.', 'This page is not on the MAHAR shelf.')}
            </h1>
            <p className="max-w-xl text-[13px] leading-7 text-white/45">
              {bi(
                'ممکن است نشانی را اشتباه وارد کرده باشید یا آدرس یک راهنما تغییر کرده باشد. از جستجو یا میانبرهای پایین ادامه دهید.',
                'The address may be mistyped or a guide link may have moved. Continue with the search box or the shortcuts below.'
              )}
            </p>
            <p className="font-mono text-[11px] text-white/30" dir="ltr">
              GET {location.pathname}
              {location.search || '—'}
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const q = query.trim();
                navigate(q ? `/catalog?q=${encodeURIComponent(q)}` : '/catalog');
              }}
              className="relative max-w-xl"
            >
              <Search size={16} className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-white/30" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={bi('جستجوی کد، نام تجهیز یا خانواده…  مثلاً J-02', 'Search a code, product or family — e.g. J-02')}
                className="input ps-11 pe-32"
                aria-label={bi('جستجو در کاتالوگ', 'Search the catalog')}
              />
              <Button type="submit" size="sm" className="absolute end-2 top-1/2 h-9 -translate-y-1/2">
                {bi('جستجو', 'Search')} <ArrowLeft size={14} />
              </Button>
            </form>

            <div className="flex flex-wrap gap-2">
              <Link to="/">
                <Button variant="outline" size="sm">
                  {bi('صفحهٔ نخست', 'Home')} ←
                </Button>
              </Link>
              <Link to="/login">
                <Button size="sm">
                  {bi('ورود به پنل', 'Sign in')} <ArrowLeft size={14} />
                </Button>
              </Link>
            </div>
          </div>

          {/* decorative technical figure */}
          <div data-404-figure className="relative">
            <div className="surface relative overflow-hidden p-0">
              <div className="flex items-center justify-between border-b border-white/[0.07] bg-ink-950/40 px-4 py-2.5">
                <span className="font-mono text-[10.5px] tracking-widest text-white/45">
                  {sample ? `FIG. ${sample.code} — MISSING REFERENCE` : 'FIG. — MISSING REFERENCE'}
                </span>
                <Badge tone="warning">
                  <Compass size={11} /> 404
                </Badge>
              </div>
              <div className="relative">
                {sample ? <MaharArt code={sample.code} kind={sample.art} angle={3} /> : <MaharArt code="MAHAR" />}
                <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(45deg,transparent,transparent_13px,rgb(var(--danger)/0.05)_13px,rgb(var(--danger)/0.05)_14px)]" />
              </div>
              <p className="border-t border-white/[0.07] px-4 py-3 text-[11px] leading-6 text-white/35">
                {bi(
                  'نقشهٔ فنی نمونه؛ صفحهٔ درخواست‌شده در این نسخه وجود ندارد.',
                  'A sample datasheet — the page you asked for does not exist in this build.'
                )}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* shortcuts */}
      <section className="mx-auto max-w-[1400px] px-4 py-12 sm:px-6">
        <div className="mb-6">
          <span className="eyebrow text-primary/70">{bi('میانبرها', 'Shortcuts')}</span>
          <h2 className="mt-2 text-xl font-extrabold tracking-tight sm:text-2xl">
            {bi('احتمالاً دنبال یکی از این‌ها بودید', 'You were probably looking for one of these')}
          </h2>
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {links.map((l) => (
            <Link key={l.to} to={l.to} className="surface surface-lift group flex items-start gap-3.5 p-5">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl border border-primary/20 bg-primary/[0.08] text-primary transition group-hover:scale-105">
                <l.icon size={17} />
              </span>
              <span className="min-w-0">
                <span className="block font-mono text-[10px] tracking-widest text-primary/55">{l.code}</span>
                <span className="mt-1 block text-[14px] font-extrabold">{l.title}</span>
                <span className="mt-1 block text-[11.5px] leading-6 text-white/40">{l.body}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* most read guides — real records */}
      {guides.length ? (
        <section className="border-y border-white/[0.07] bg-ink-950/30">
          <div className="mx-auto max-w-[1400px] px-4 py-12 sm:px-6">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
              <div>
                <span className="eyebrow text-primary/70">{bi('پرخواننده‌ترین راهنماها', 'Most-read guides')}</span>
                <h2 className="mt-2 text-xl font-extrabold tracking-tight sm:text-2xl">{bi('محتوای فنی موجود', 'Technical content on hand')}</h2>
              </div>
              <Link to="/guides">
                <Button variant="outline" size="sm">
                  {bi('کتابخانهٔ راهنما', 'Guide library')} ←
                </Button>
              </Link>
            </div>
            <div className="grid gap-3.5 md:grid-cols-3">
              {guides.map((g) => (
                <Link key={g.slug} to={`/guide/${g.slug}`} className="surface surface-lift flex flex-col p-5">
                  <span className="font-mono text-[10px] tracking-widest text-primary/60">/guide/{g.slug}</span>
                  <span className="mt-2 text-[14px] font-extrabold leading-7">{g.title}</span>
                  <span className="mt-1.5 line-clamp-2 text-[11.5px] leading-6 text-white/40">{g.excerpt}</span>
                  <span className="mt-auto pt-4 text-[10.5px] text-white/30">
                    {formatNumber(g.views, locale)} {bi('مطالعه · ', 'reads · ')}
                    {formatNumber(g.readMinutes, locale)} {bi('دقیقه', 'min')}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <PublicFooter />
    </div>
  );
}
