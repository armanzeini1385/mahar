/**
 * Guide library — the published technical notes from db.guides.
 * Filtering, sorting and search are derived state; nothing here is hard-coded.
 */
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Calculator,
  Check,
  ClipboardList,
  Clock,
  Columns2,
  Eye,
  FileText,
  GitCompare,
  HardHat,
  Newspaper,
  Package,
  Phone,
  Search,
  SlidersHorizontal,
  Tags,
  Truck
} from 'lucide-react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { PublicFooter, PublicHeader } from '@/components/public-header';
import { Badge, Button, EmptyState, Input, Select } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { productByCode, ROLE_LABEL_FA, userById } from '@/lib/mahar';
import { formatDate, formatNumber, toPersianDigits } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';
import type { GuideArticle } from '@/types/mahar';

gsap.registerPlugin(ScrollTrigger);

type CatKey = GuideArticle['category'];
type SortKey = 'new' | 'read' | 'time';

export default function Guides() {
  const bi = useBi();
  const lang = useLocale();
  const db = useMahar();
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);

  const [cat, setCat] = useState<CatKey | 'all'>('all');
  const [sort, setSort] = useState<SortKey>('new');
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState<string | null>(null);

  const CATS: { key: CatKey; label: string; icon: typeof Package }[] = [
    { key: 'select', label: bi('انتخاب تجهیز', 'Equipment selection'), icon: Package },
    { key: 'calc', label: bi('محاسبه', 'Load & layout calculation'), icon: Calculator },
    { key: 'safety', label: bi('ایمنی و اجرا', 'Safety & site practice'), icon: HardHat },
    { key: 'logistics', label: bi('حمل و تحویل', 'Delivery & loading'), icon: Truck },
    { key: 'news', label: bi('اخبار بازار', 'Market notes'), icon: Newspaper }
  ];
  const catMeta = (key: CatKey) => CATS.find((c) => c.key === key) ?? CATS[0];

  const published = useMemo(() => db.guides.filter((g) => g.status === 'published'), [db.guides]);

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    published.forEach((g) => {
      map[g.category] = (map[g.category] ?? 0) + 1;
    });
    return map;
  }, [published]);

  const tagCloud = useMemo(() => {
    const map = new Map<string, number>();
    published.forEach((g) => g.tags.forEach((t) => map.set(t, (map.get(t) ?? 0) + 1)));
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  }, [published]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = published.filter((g) => {
      if (cat !== 'all' && g.category !== cat) return false;
      if (tag && !g.tags.includes(tag)) return false;
      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.excerpt.toLowerCase().includes(q) ||
        g.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
    return rows.sort((a, b) => {
      if (sort === 'read') return b.views - a.views;
      if (sort === 'time') return a.readMinutes - b.readMinutes || b.publishedAt.localeCompare(a.publishedAt);
      return b.publishedAt.localeCompare(a.publishedAt);
    });
  }, [published, cat, tag, query, sort]);

  const featured = useMemo(
    () => [...published].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))[0],
    [published]
  );
  const rest = filtered.filter((g) => !featured || g.slug !== featured.slug);
  const totalMinutes = published.reduce((s, g) => s + g.readMinutes, 0);
  const totalViews = published.reduce((s, g) => s + g.views, 0);
  const activeFilters = cat !== 'all' || tag !== null || query.trim() !== '';
  const featuredAuthor = featured ? userById(db, featured.authorId) : undefined;

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cleanups: (() => void)[] = [];
    const ctx = gsap.context(() => {
      if (reduce) return;
      gsap.from('[data-hero-copy] > *', { y: 26, opacity: 0, duration: 0.85, stagger: 0.075, ease: 'power3.out' });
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
    }, root);
    return () => {
      ctx.revert();
      cleanups.forEach((fn) => fn());
      ScrollTrigger.getAll().forEach((st) => st.kill());
    };
  }, [lang]);

  /** Product codes mentioned inside a guide, resolved against the real catalog. */
  const codesOf = (g: GuideArticle) => {
    const haystack = `${g.title} ${g.excerpt} ${g.tags.join(' ')} ${g.blocks
      .map((b) => `${b.text ?? ''} ${(b.items ?? []).join(' ')} ${(b.head ?? []).join(' ')} ${(b.rows ?? []).flat().join(' ')}`)
      .join(' ')}`;
    return [...new Set(haystack.match(/[A-Z]{1,2}-\d{2,3}/g) ?? [])]
      .filter((code) => Boolean(productByCode(db, code)))
      .slice(0, 4);
  };

  return (
    <div ref={rootRef} className="min-h-screen bg-ink-900 text-white">
      <PublicHeader />

      {/* hero strip */}
      <section className="relative overflow-hidden border-b border-white/[0.07]">
        <div className="mesh pointer-events-none absolute inset-0 opacity-60" />
        <div className="grid-bg pointer-events-none absolute inset-0 opacity-25 [mask-image:radial-gradient(ellipse_at_top,black,transparent_75%)]" />
        <div className="relative mx-auto max-w-[1400px] px-4 py-12 sm:px-6 lg:py-14">
          <div data-hero-copy className="max-w-3xl space-y-4">
            <span className="eyebrow">{bi('کتابخانهٔ فنی مهار', 'MAHAR technical library')}</span>
            <h1 className="text-2xl font-extrabold leading-9 tracking-tight sm:text-[2.1rem] sm:leading-[2.9rem]">
              {bi('راهنمای انتخاب، چیدمان و تحویل تجهیز', 'Selection, layout and delivery guides')}
            </h1>
            <p className="text-[13px] leading-7 text-white/45">
              {bi(
                'هر یادداشت توسط کارشناس فنی مهار نوشته شده و با اعداد واقعی همان برگهٔ فنی محصولات هم‌خوان است. پیش از خرید یا چیدمان در پروژه، این صفحات را بخوانید.',
                'Every note is written by a MAHAR engineer and matches the figures on the product datasheets. Read them before you buy or lay out a slab.'
              )}
            </p>
          </div>

          <dl className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { n: published.length, label: bi('راهنمای منتشرشده', 'Published guides'), suffix: '' },
              { n: CATS.length, label: bi('دستهٔ موضوعی', 'Subject areas'), suffix: '' },
              { n: totalMinutes, label: bi('مجموع زمان مطالعه', 'Total reading time'), suffix: bi(' دقیقه', ' min') },
              { n: totalViews, label: bi('مطالعه تا امروز', 'Reads to date'), suffix: '' }
            ].map((s) => (
              <div key={s.label} className="surface p-4">
                <dt className="display-num text-2xl font-black tracking-tight text-primary">
                  <span data-count={s.n}>0</span>
                  {s.suffix}
                </dt>
                <dd className="mt-1 text-[10.5px] leading-5 text-white/40">{s.label}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {published.length === 0 ? (
        <div className="mx-auto max-w-[900px] px-4 py-20 sm:px-6">
          <EmptyState
            icon={<Newspaper size={22} />}
            title={bi('هنوز راهنمای منتشرشده‌ای نیست', 'No published guides yet')}
            description={bi(
              'به‌زودی یادداشت‌های انتخاب تجهیز و ایمنی اجرا منتشر می‌شود. در همین حال می‌توانید استعلام قیمت ثبت کنید.',
              'Selection and site-safety notes are on the way. Meanwhile you can raise an RFQ.'
            )}
            action={
              <Link to="/rfq">
                <Button size="sm">
                  {bi('ثبت استعلام', 'Raise an RFQ')} <ArrowLeft size={14} />
                </Button>
              </Link>
            }
          />
        </div>
      ) : (
        <div className="mx-auto grid max-w-[1400px] gap-6 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          {/* main column */}
          <div className="min-w-0 space-y-6">
            {/* toolbar */}
            <div className="surface reveal p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="label flex items-center gap-1.5 me-1">
                  <SlidersHorizontal size={12} /> {bi('دسته', 'Topic')}
                </span>
                <button
                  onClick={() => setCat('all')}
                  className={
                    cat === 'all'
                      ? 'chip !border-primary/40 !bg-primary/[0.12] !text-primary'
                      : 'chip transition hover:border-white/25'
                  }
                >
                  {bi('همه', 'All')}
                  <span className="display-num ms-1.5 text-[10px] opacity-70">{toPersianDigits(published.length, lang)}</span>
                </button>
                {CATS.map((c) => (
                  <button
                    key={c.key}
                    onClick={() => setCat(c.key)}
                    className={
                      cat === c.key
                        ? 'chip !border-primary/40 !bg-primary/[0.12] !text-primary'
                        : 'chip transition hover:border-white/25'
                    }
                  >
                    <c.icon size={11} className="me-1" />
                    {c.label}
                    <span className="display-num ms-1.5 text-[10px] opacity-70">
                      {toPersianDigits(counts[c.key] ?? 0, lang)}
                    </span>
                  </button>
                ))}
              </div>

              <div className="mt-3.5 flex flex-wrap items-center gap-2.5">
                <div className="relative min-w-[200px] flex-1">
                  <Search size={15} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-white/30" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={bi('جستجو در عنوان، خلاصه و برچسب‌ها', 'Search titles, summaries and tags')}
                    className="ps-10"
                    aria-label={bi('جستجوی راهنما', 'Search guides')}
                  />
                </div>
                <Select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as SortKey)}
                  aria-label={bi('ترتیب نمایش', 'Sort order')}
                  className="w-auto min-w-[168px]"
                >
                  <option value="new">{bi('جدیدترین', 'Newest first')}</option>
                  <option value="read">{bi('پرخواننده‌ترین', 'Most read')}</option>
                  <option value="time">{bi('کوتاه‌ترین مطالعه', 'Shortest read')}</option>
                </Select>
                {activeFilters ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setCat('all');
                      setTag(null);
                      setQuery('');
                    }}
                  >
                    {bi('پاک کردن فیلتر', 'Clear filters')}
                  </Button>
                ) : null}
                <span className="ms-auto text-[11px] text-white/35">
                  {formatNumber(filtered.length, lang)} {bi('نتیجه', 'results')}
                </span>
              </div>
            </div>

            {/* featured = newest published */}
            {featured ? (
              <article className="surface reveal relative overflow-hidden p-0">
                <div className="absolute -end-16 -top-16 size-64 rounded-full bg-[radial-gradient(circle,rgb(var(--primary)/0.16),transparent_70%)]" />
                <div className="relative p-5 sm:p-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="primary">
                      <Check size={11} /> {bi('تازه‌ترین', 'Latest')}
                    </Badge>
                    <Badge tone="steel">
                      <FileText size={11} /> {catMeta(featured.category).label}
                    </Badge>
                    <span className="font-mono text-[10px] tracking-widest text-white/30">
                      /guide/{featured.slug}
                    </span>
                  </div>
                  <h2 className="mt-3.5 text-lg font-extrabold leading-8 tracking-tight sm:text-xl">
                    <Link to={`/guide/${featured.slug}`} className="hover:text-primary">
                      {featured.title}
                    </Link>
                  </h2>
                  <p className="mt-2 max-w-2xl text-[12.5px] leading-7 text-white/45">{featured.excerpt}</p>

                  <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-white/40">
                    <span className="flex items-center gap-1.5">
                      <Clock size={12} className="text-primary/70" />
                      {formatNumber(featured.readMinutes, lang)} {bi('دقیقه مطالعه', 'min read')}
                    </span>
                    <span>{formatDate(featured.publishedAt, lang)}</span>
                    <span className="flex items-center gap-1.5">
                      <Eye size={12} /> {formatNumber(featured.views, lang)} {bi('مطالعه', 'reads')}
                    </span>
                    {featuredAuthor ? (
                      <span>
                        {bi('نویسنده: ', 'Author: ')}
                        {lang === 'fa' ? featuredAuthor.nameFa : featuredAuthor.nameEn}
                        <span className="text-white/25">
                          {' · '}
                          {lang === 'fa'
                            ? featuredAuthor.titleFa || ROLE_LABEL_FA[featuredAuthor.role]
                            : featuredAuthor.titleEn || featuredAuthor.role}
                        </span>
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-5 flex flex-wrap items-center gap-2">
                    <Link to={`/guide/${featured.slug}`}>
                      <Button size="sm">
                        {bi('خواندن راهنما', 'Read the guide')} <ArrowLeft size={14} />
                      </Button>
                    </Link>
                    {codesOf(featured).map((code) => (
                      <button
                        key={code}
                        onClick={() => navigate(`/product/${code}`)}
                        className="chip transition hover:!border-primary/40 hover:!text-primary"
                      >
                        {code}
                      </button>
                    ))}
                  </div>
                </div>
              </article>
            ) : null}

            {/* grid */}
            {filtered.length === 0 ? (
              <div className="surface">
                <EmptyState
                  icon={<Search size={22} />}
                  title={bi('موردی با این فیلترها پیدا نشد', 'Nothing matches these filters')}
                  description={bi(
                    'عبارت جستجو را کوتاه‌تر کنید یا دستهٔ دیگری را انتخاب کنید.',
                    'Shorten the search text or pick another topic.'
                  )}
                  action={
                    activeFilters ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setCat('all');
                          setTag(null);
                          setQuery('');
                        }}
                      >
                        {bi('نمایش همه', 'Show all')}
                      </Button>
                    ) : null
                  }
                />
              </div>
            ) : (
              <div className="grid gap-3.5 sm:grid-cols-2">
                {rest.map((g) => {
                  const meta = catMeta(g.category);
                  const codes = codesOf(g);
                  return (
                    <article key={g.slug} className="surface surface-lift reveal flex flex-col p-5">
                      <div className="flex items-center justify-between gap-2">
                        <Badge tone="steel">
                          <meta.icon size={11} /> {meta.label}
                        </Badge>
                        <span className="display-num flex items-center gap-1 text-[10.5px] text-white/35">
                          <Clock size={11} /> {toPersianDigits(g.readMinutes, lang)}
                          {bi('د', 'm')}
                        </span>
                      </div>
                      <h3 className="mt-3 text-[14.5px] font-extrabold leading-7">
                        <Link to={`/guide/${g.slug}`} className="hover:text-primary">
                          {g.title}
                        </Link>
                      </h3>
                      <p className="mt-1.5 line-clamp-3 text-[11.5px] leading-6 text-white/40">{g.excerpt}</p>

                      {codes.length ? (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {codes.map((code) => (
                            <span key={code} className="font-mono text-[10px] text-primary/60">
                              {code}
                            </span>
                          ))}
                        </div>
                      ) : null}

                      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-4 text-[10.5px] text-white/35">
                        <span>{formatDate(g.publishedAt, lang)}</span>
                        <span className="display-num flex items-center gap-1">
                          <Eye size={11} /> {toPersianDigits(g.views, lang)}
                        </span>
                        <Link
                          to={`/guide/${g.slug}`}
                          className="ms-auto flex items-center gap-1 font-semibold text-primary hover:underline"
                        >
                          {bi('ادامه', 'Read')} ←
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          {/* sidebar */}
          <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
            <div className="surface reveal p-5">
              <span className="label">{bi('میانبرهای فنی', 'Engineering shortcuts')}</span>
              <div className="mt-3 space-y-2">
                {[
                  { to: '/estimator', icon: Calculator, t: bi('ماشین‌حساب تعداد جک', 'Jack estimator'), s: bi('از متراژ دال به تعداد و بار', 'Slab area to count and load') },
                  { to: '/compare', icon: GitCompare, t: bi('مقایسهٔ مدل‌ها', 'Compare models'), s: bi('بار، ارتفاع و وزن کنار هم', 'Load, height, weight side by side') },
                  { to: '/rfq', icon: ClipboardList, t: bi('ثبت استعلام قیمت', 'Raise an RFQ'), s: bi('چند قلم در یک درخواست', 'Several lines in one request') },
                  { to: '/catalog', icon: Package, t: bi('کاتالوگ تجهیز', 'Equipment catalog'), s: bi(`${formatNumber(db.products.filter((p) => p.active).length, lang)} قلم فعال`, `${formatNumber(db.products.filter((p) => p.active).length, lang)} active lines`) }
                ].map((l) => (
                  <Link key={l.to} to={l.to} className="group flex items-start gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3 transition hover:border-primary/25 hover:bg-primary/[0.05]">
                    <span className="mt-0.5 inline-flex size-8 items-center justify-center rounded-xl border border-primary/20 bg-primary/[0.08] text-primary">
                      <l.icon size={15} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[12.5px] font-bold">{l.t}</span>
                      <span className="mt-0.5 block text-[10.5px] leading-5 text-white/35">{l.s}</span>
                    </span>
                  </Link>
                ))}
              </div>
            </div>

            <div className="surface reveal p-5">
              <span className="label flex items-center gap-1.5">
                <Tags size={12} /> {bi('برچسب‌های پرتکرار', 'Frequent tags')}
              </span>
              {tagCloud.length ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {tagCloud.map(([name, n]) => (
                    <button
                      key={name}
                      onClick={() => setTag(tag === name ? null : name)}
                      className={
                        tag === name
                          ? 'chip !border-primary/40 !bg-primary/[0.12] !text-primary'
                          : 'chip transition hover:border-white/25'
                      }
                    >
                      {name}
                      <span className="display-num ms-1 text-[10px] opacity-60">{toPersianDigits(n, lang)}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-[11px] leading-6 text-white/35">{bi('برچسبی ثبت نشده است.', 'No tags recorded.')}</p>
              )}
            </div>

            <div className="surface reveal p-5">
              <span className="label">{bi('کمک فنی مستقیم', 'Direct engineering help')}</span>
              <p className="mt-2.5 text-[11.5px] leading-6 text-white/40">
                {bi(
                  'اگر راهنما سؤال پروژهٔ شما را پاسخ نداد، مشخصات دال را برای کارشناس بفرستید؛ برگهٔ چیدمان را همان‌جا تحویل می‌گیرید.',
                  'If a guide does not answer your project question, send the slab data to our engineer and get a layout sheet back.'
                )}
              </p>
              <div className="mt-3.5 space-y-2 text-[11.5px]">
                <div className="flex items-center gap-2">
                  <Phone size={13} className="text-primary/70" />
                  <a href={`tel:${db.settings.phone}`} dir="ltr" className="display-num font-bold hover:text-primary">
                    {db.settings.phone}
                  </a>
                </div>
                <p className="text-white/35">{db.settings.workingHours}</p>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link to="/contact">
                  <Button size="sm" variant="outline">
                    {bi('فرم تماس', 'Contact form')}
                  </Button>
                </Link>
                <Link to="/rfq">
                  <Button size="sm">
                    {bi('ثبت استعلام', 'Raise an RFQ')} <ArrowLeft size={14} />
                  </Button>
                </Link>
              </div>
            </div>

            <div className="surface reveal p-5">
              <span className="label flex items-center gap-1.5">
                <Columns2 size={12} /> {bi('ساختار کتابخانه', 'How the library is built')}
              </span>
              <ul className="mt-3 space-y-2 text-[11.5px] leading-6 text-white/40">
                <li className="flex gap-2">
                  <Check size={13} className="mt-1 shrink-0 text-success" />
                  {bi('هر عدد از برگهٔ فنی همان محصول گرفته می‌شود.', 'Every figure comes from the product datasheet.')}
                </li>
                <li className="flex gap-2">
                  <Check size={13} className="mt-1 shrink-0 text-success" />
                  {bi('راهنماها با وضعیت پیش‌نمایش نمایش داده نمی‌شوند.', 'Draft notes stay out of this library.')}
                </li>
                <li className="flex gap-2">
                  <Check size={13} className="mt-1 shrink-0 text-success" />
                  {bi('آخرین به‌روزرسانی: ', 'Last update: ')}
                  {featured ? formatDate(featured.publishedAt, lang) : '—'}
                </li>
              </ul>
            </div>
          </aside>
        </div>
      )}

      <PublicFooter />
    </div>
  );
}
