/**
 * A single technical guide. Blocks come from db.guides and are rendered by kind;
 * product codes inside the prose link back to the real catalog.
 * TOC, active-section tracking and the reading-progress bar share one
 * rAF-throttled scroll handler that is removed on unmount.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Circle,
  ClipboardList,
  Clock,
  Eye,
  FileText,
  Layers,
  Newspaper,
  Package,
  Phone,
  Sparkles,
  User as UserIcon
} from 'lucide-react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { PublicFooter, PublicHeader } from '@/components/public-header';
import { ProductCard } from '@/components/product-card';
import { Avatar, Badge, Button, EmptyState } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { companyById, productByCode, ROLE_LABEL_FA, userById } from '@/lib/mahar';
import { formatDate, formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';
import type { GuideArticle as Guide } from '@/types/mahar';

gsap.registerPlugin(ScrollTrigger);

type CatKey = Guide['category'];

const CAT_LABEL: Record<CatKey, { fa: string; en: string }> = {
  select: { fa: 'انتخاب تجهیز', en: 'Equipment selection' },
  calc: { fa: 'محاسبه', en: 'Load & layout calculation' },
  safety: { fa: 'ایمنی و اجرا', en: 'Safety & site practice' },
  logistics: { fa: 'حمل و تحویل', en: 'Delivery & loading' },
  news: { fa: 'اخبار بازار', en: 'Market notes' }
};

export default function GuideArticle() {
  const { slug } = useParams<{ slug: string }>();
  const bi = useBi();
  const lang = useLocale();
  const db = useMahar();
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const guide = db.guides.find((g) => g.slug === slug && g.status === 'published');

  const headings = useMemo(
    () =>
      (guide?.blocks ?? [])
        .map((b, i) => ({ b, i }))
        .filter((x) => x.b.kind === 'h' && x.b.text)
        .map((x) => ({ id: `sec-${x.i}`, text: x.b.text as string })),
    [guide]
  );

  const relatedProducts = useMemo(() => {
    if (!guide) return [];
    const haystack = [
      guide.title,
      guide.excerpt,
      ...guide.tags,
      ...guide.blocks.flatMap((b) => [
        b.text ?? '',
        ...(b.items ?? []),
        ...(b.head ?? []),
        ...(b.rows ?? []).flat()
      ])
    ].join(' ');
    return [...new Set(haystack.match(/[A-Z]{1,2}-\d{2,3}/g) ?? [])]
      .map((code) => productByCode(db, code))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
  }, [guide, db]);

  const siblings = useMemo(
    () =>
      guide
        ? db.guides
            .filter((g) => g.status === 'published' && g.category === guide.category)
            .sort((a, b) => a.publishedAt.localeCompare(b.publishedAt))
        : [],
    [guide, db.guides]
  );
  const pos = guide ? siblings.findIndex((g) => g.slug === guide.slug) : -1;
  const prev = pos > 0 ? siblings[pos - 1] : undefined;
  const next = pos >= 0 && pos < siblings.length - 1 ? siblings[pos + 1] : undefined;

  const author = guide ? userById(db, guide.authorId) : undefined;
  const authorCompany = author ? companyById(db, author.companyId) : undefined;

  /* reading progress + active section — one throttled listener */
  useEffect(() => {
    if (!guide) return;
    let frame = 0;
    const run = () => {
      frame = 0;
      const doc = document.documentElement;
      const max = doc.scrollHeight - doc.clientHeight;
      const ratio = max > 0 ? Math.min(1, Math.max(0, doc.scrollTop / max)) : 0;
      if (barRef.current) barRef.current.style.transform = `scaleX(${ratio})`;
      let current = headings.length ? headings[0].id : '';
      headings.forEach((h) => {
        const el = document.getElementById(h.id);
        if (el && el.getBoundingClientRect().top <= 160) current = h.id;
      });
      setActiveId((old) => (old === current ? old : current));
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(run);
    };
    run();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [guide, headings]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ctx = gsap.context(() => {
      if (reduce) return;
      gsap.from('[data-hero-copy] > *', { y: 24, opacity: 0, duration: 0.8, stagger: 0.07, ease: 'power3.out' });
      gsap.utils.toArray<HTMLElement>('.reveal').forEach((node) => {
        gsap.from(node, {
          y: 22,
          opacity: 0,
          duration: 0.7,
          ease: 'power3.out',
          scrollTrigger: { trigger: node, start: 'top 90%', once: true }
        });
      });
    }, root);
    return () => {
      ctx.revert();
      ScrollTrigger.getAll().forEach((st) => st.kill());
    };
  }, [slug]);

  const jump = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({
      top: el.getBoundingClientRect().top + window.scrollY - 112,
      behavior: reduce ? 'auto' : 'smooth'
    });
  };

  /** Turns a product code mentioned in prose into a catalog link. */
  const rich = (text: string | undefined) => {
    if (!text) return null;
    return text.split(/([A-Z]{1,2}-\d{2,3})/g).map((part, i) => {
      const match = productByCode(db, part);
      if (!match) return <span key={i}>{part}</span>;
      return (
        <Link
          key={i}
          to={`/product/${match.code}`}
          title={match.nameFa}
          className="font-mono text-[0.92em] font-bold text-primary underline decoration-primary/30 decoration-dotted underline-offset-4 hover:decoration-primary"
        >
          {part}
        </Link>
      );
    });
  };

  if (!guide) {
    return (
      <div className="min-h-screen bg-ink-900 text-white">
        <PublicHeader />
        <div className="mx-auto max-w-[860px] px-4 py-20 sm:px-6">
          <EmptyState
            icon={<Newspaper size={22} />}
            title={bi('این راهنما پیدا نشد', 'This guide was not found')}
            description={bi(
              `نشانی «${slug ?? ''}» در کتابخانهٔ فنی مهار ثبت نشده یا از حالت انتشار خارج شده است. از کتابخانه ادامه دهید.`,
              `"/guide/${slug ?? ''}" is not in the MAHAR library or has been unpublished. Continue from the library.`
            )}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link to="/guides">
                  <Button size="sm">
                    {bi('کتابخانهٔ راهنما', 'Guide library')} <ArrowLeft size={14} />
                  </Button>
                </Link>
                <Link to="/contact">
                  <Button size="sm" variant="outline">
                    {bi('درخواست راهنما', 'Request a guide')}
                  </Button>
                </Link>
              </div>
            }
          />
          <div className="mt-8 grid gap-3.5 sm:grid-cols-3">
            {db.guides
              .filter((g) => g.status === 'published')
              .sort((a, b) => b.views - a.views)
              .slice(0, 3)
              .map((g) => (
                <Link key={g.slug} to={`/guide/${g.slug}`} className="surface surface-lift p-4">
                  <span className="font-mono text-[10px] tracking-widest text-primary/60">
                    {CAT_LABEL[g.category][lang === 'fa' ? 'fa' : 'en']}
                  </span>
                  <p className="mt-1.5 text-[13px] font-extrabold leading-6">{g.title}</p>
                  <p className="mt-1.5 text-[10.5px] text-white/35">
                    {formatNumber(g.readMinutes, lang)} {bi('دقیقه', 'min')}
                  </p>
                </Link>
              ))}
          </div>
        </div>
        <PublicFooter />
      </div>
    );
  }

  const catLabel = CAT_LABEL[guide.category][lang === 'fa' ? 'fa' : 'en'];

  return (
    <div ref={rootRef} className="min-h-screen bg-ink-900 text-white">
      <PublicHeader />

      {/* reading progress — fixed so the sticky header never hides it */}
      <div className="fixed inset-x-0 top-0 z-50 h-[3px] w-full bg-white/[0.06]" aria-hidden>
        <div
          ref={barRef}
          className="h-full w-full origin-left bg-gradient-to-l from-primary via-primary to-brand-bright"
          style={{ transform: 'scaleX(0)' }}
        />
      </div>

      <article>
        {/* masthead */}
        <header className="relative overflow-hidden border-b border-white/[0.07]">
          <div className="mesh pointer-events-none absolute inset-0 opacity-55" />
          <div className="grid-bg pointer-events-none absolute inset-0 opacity-20 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
          <div className="relative mx-auto max-w-[1400px] px-4 py-9 sm:px-6 lg:py-12">
            <nav className="flex flex-wrap items-center gap-1.5 text-[11px] text-white/35" aria-label={bi('مسیر', 'Breadcrumb')}>
              <Link to="/" className="hover:text-primary">
                {bi('خانه', 'Home')}
              </Link>
              <span>/</span>
              <Link to="/guides" className="hover:text-primary">
                {bi('راهنمای فنی', 'Guides')}
              </Link>
              <span>/</span>
              <Link to="/guides" className="hover:text-primary">
                {catLabel}
              </Link>
            </nav>

            <div data-hero-copy className="mt-5 max-w-3xl space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="primary">
                  <FileText size={11} /> {catLabel}
                </Badge>
                <Badge tone="muted">
                  <Clock size={11} /> {formatNumber(guide.readMinutes, lang)} {bi('دقیقه مطالعه', 'min read')}
                </Badge>
                <span className="font-mono text-[10px] tracking-widest text-white/25">/guide/{guide.slug}</span>
              </div>

              <h1 className="text-[26px] font-extrabold leading-10 tracking-tight sm:text-[32px] sm:leading-[2.6rem]">
                {guide.title}
              </h1>
              <p className="text-[13.5px] leading-8 text-white/45">{guide.excerpt}</p>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 pt-1 text-[11.5px] text-white/40">
                {author ? (
                  <span className="flex items-center gap-2">
                    <Avatar name={author.nameFa} size={26} />
                    <span>
                      <span className="block font-bold text-white/75">
                        {lang === 'fa' ? author.nameFa : author.nameEn}
                      </span>
                      <span className="block text-[10.5px] text-white/35">
                        {lang === 'fa' ? author.titleFa || ROLE_LABEL_FA[author.role] : author.titleEn || author.role}
                      </span>
                    </span>
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5">
                    <UserIcon size={12} /> {bi('تیم فنی مهار', 'MAHAR engineering team')}
                  </span>
                )}
                <span>{formatDate(guide.publishedAt, lang)}</span>
                <span className="flex items-center gap-1.5">
                  <Eye size={12} /> {formatNumber(guide.views, lang)} {bi('مطالعه', 'reads')}
                </span>
              </div>

              {guide.tags.length ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {guide.tags.map((t) => (
                    <span key={t} className="chip">
                      {t}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <div className="mx-auto grid max-w-[1400px] gap-7 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_286px]">
          {/* body */}
          <div className="min-w-0">
            <div className="space-y-6">
              {guide.blocks.map((block, i) => {
                const id = `sec-${i}`;
                if (block.kind === 'h') {
                  return (
                    <h2
                      key={i}
                      id={id}
                      className="scroll-mt-28 pt-3 text-[19px] font-extrabold leading-8 tracking-tight text-white sm:text-[21px]"
                    >
                      <span className="me-2 font-mono text-[12px] font-bold text-primary/50">
                        {String(headings.findIndex((h) => h.id === id) + 1).padStart(2, '0')}
                      </span>
                      {rich(block.text)}
                    </h2>
                  );
                }
                if (block.kind === 'list') {
                  return (
                    <ul key={i} className="space-y-2.5">
                      {(block.items ?? []).map((item, n) => (
                        <li key={n} className="flex gap-3 text-[13.5px] leading-8 text-white/60">
                          <Check size={15} className="mt-2 shrink-0 text-primary" />
                          <span>{rich(item)}</span>
                        </li>
                      ))}
                    </ul>
                  );
                }
                if (block.kind === 'note') {
                  return (
                    <aside key={i} className="rounded-2xl border border-warning/25 bg-warning/[0.07] p-4 sm:p-5">
                      <p className="flex items-center gap-2 text-[11.5px] font-extrabold tracking-wide text-warning">
                        <AlertTriangle size={14} /> {bi('نکتهٔ اجرایی', 'Field note')}
                      </p>
                      <p className="mt-2 text-[13px] leading-8 text-white/65">{rich(block.text)}</p>
                    </aside>
                  );
                }
                if (block.kind === 'table') {
                  const head = block.head ?? [];
                  const rows = block.rows ?? [];
                  return (
                    <figure key={i} className="surface overflow-hidden p-0">
                      <div className="rail">
                        <table className="w-full min-w-[540px] border-collapse text-start">
                          <thead>
                            <tr className="bg-ink-950/45">
                              {head.map((h, n) => (
                                <th
                                  key={n}
                                  scope="col"
                                  className="whitespace-nowrap border-b border-white/[0.07] px-4 py-3 text-[11px] font-extrabold text-white/60"
                                >
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map((row, r) => (
                              <tr key={r} className={r % 2 ? 'bg-white/[0.015]' : undefined}>
                                {row.map((cell, c) => (
                                  <td
                                    key={c}
                                    className={
                                      c === 0
                                        ? 'border-b border-white/[0.05] px-4 py-3 text-[12.5px] font-bold text-white/80'
                                        : 'display-num border-b border-white/[0.05] px-4 py-3 text-[12.5px] text-white/55'
                                    }
                                  >
                                    {rich(cell)}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </figure>
                  );
                }
                return (
                  <p key={i} className="text-[13.5px] leading-8 text-white/60">
                    {rich(block.text)}
                  </p>
                );
              })}
            </div>

            {/* related equipment */}
            {relatedProducts.length ? (
              <section className="reveal mt-10 border-t border-white/[0.07] pt-8">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <span className="eyebrow text-primary/70">{bi('کدهای این راهنما', 'Codes in this guide')}</span>
                    <h2 className="mt-1.5 flex items-center gap-2 text-lg font-extrabold tracking-tight">
                      <Layers size={16} className="text-primary" />
                      {bi('تجهیزات این راهنما', 'Equipment covered')}
                    </h2>
                  </div>
                  <Link to="/catalog" className="text-[11.5px] font-semibold text-primary hover:underline">
                    {bi('همهٔ کاتالوگ', 'Full catalog')} ←
                  </Link>
                </div>
                <div className="rail md:grid md:grid-cols-2 md:gap-3.5">
                  {relatedProducts.map((p) => (
                    <div key={p.code} className="min-w-[268px] max-w-[320px] md:max-w-none">
                      <ProductCard product={p} compact />
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {/* faq */}
            {guide.faq?.length ? (
              <section className="reveal mt-10 border-t border-white/[0.07] pt-8">
                <span className="eyebrow text-primary/70">{bi('پرسش پرتکرار', 'Common questions')}</span>
                <h2 className="mt-1.5 text-lg font-extrabold tracking-tight">{bi('سؤال‌های همین صفحه', 'Questions about this guide')}</h2>
                <div className="mt-4 space-y-2.5">
                  {guide.faq.map((f, i) => {
                    const open = openFaq === i;
                    return (
                      <div key={f.q} className="surface-soft overflow-hidden">
                        <button
                          onClick={() => setOpenFaq(open ? null : i)}
                          aria-expanded={open}
                          className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-start"
                        >
                          <span className="flex items-start gap-2.5">
                            <Circle
                              size={8}
                              className={open ? 'mt-2 shrink-0 fill-primary text-primary' : 'mt-2 shrink-0 text-white/25'}
                            />
                            <span className="text-[13px] font-bold">{f.q}</span>
                          </span>
                          <ChevronDown size={16} className={open ? 'shrink-0 rotate-180 text-primary' : 'shrink-0 text-white/35'} />
                        </button>
                        {open ? (
                          <p className="animate-rise border-t border-white/[0.06] px-4 py-3.5 text-[12.5px] leading-8 text-white/55">
                            {f.a}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* use-it CTA */}
            <section className="reveal surface mt-10 relative overflow-hidden p-5 sm:p-6">
              <div className="absolute -end-14 -top-14 size-56 rounded-full bg-[radial-gradient(circle,rgb(var(--primary)/0.16),transparent_70%)]" />
              <div className="relative flex flex-wrap items-center justify-between gap-4">
                <div className="max-w-xl">
                  <span className="flex items-center gap-2 text-[11.5px] font-extrabold text-primary">
                    <Sparkles size={13} /> {bi('این راهنما را به‌کاربردم', 'Put this guide to work')}
                  </span>
                  <p className="mt-2 text-[13.5px] leading-8 text-white/55">
                    {bi(
                      'ابعاد دال و تعداد قلم را برایمان بفرستید؛ همان چیدمان را به پیش‌فاکتور تبدیل می‌کنیم و وضعیت موجودی را روز استعلام می‌گیریم.',
                      'Send us the slab dimensions and line count — we turn the same layout into a proforma with stock confirmed on the quote date.'
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link to="/estimator">
                    <Button variant="outline" size="sm">
                      {bi('ماشین‌حساب', 'Estimator')}
                    </Button>
                  </Link>
                  <Button size="sm" onClick={() => navigate('/rfq')}>
                    {bi('ثبت استعلام قیمت', 'Raise an RFQ')} <ArrowLeft size={14} />
                  </Button>
                </div>
              </div>
            </section>

            {/* prev / next */}
            <nav className="mt-8 grid gap-3 sm:grid-cols-2" aria-label={bi('راهنمای قبلی و بعدی', 'Previous and next guide')}>
              {prev ? (
                <Link to={`/guide/${prev.slug}`} className="surface surface-lift p-4">
                  <span className="flex items-center gap-1.5 text-[10.5px] text-white/35">
                    <ArrowRight size={12} /> {bi('راهنمای قبلی', 'Previous')}
                  </span>
                  <p className="mt-1.5 text-[13px] font-extrabold leading-6">{prev.title}</p>
                  <p className="mt-1 text-[10.5px] text-white/30">{CAT_LABEL[prev.category][lang === 'fa' ? 'fa' : 'en']}</p>
                </Link>
              ) : (
                <div className="surface-soft p-4 text-[11.5px] text-white/30">
                  {bi('این نخستین راهنمای این دسته است.', 'This is the first guide in this topic.')}
                </div>
              )}
              {next ? (
                <Link to={`/guide/${next.slug}`} className="surface surface-lift p-4 sm:text-end">
                  <span className="flex items-center gap-1.5 text-[10.5px] text-white/35 sm:justify-end">
                    {bi('راهنمای بعدی', 'Next')} <ArrowLeft size={12} />
                  </span>
                  <p className="mt-1.5 text-[13px] font-extrabold leading-6">{next.title}</p>
                  <p className="mt-1 text-[10.5px] text-white/30">{CAT_LABEL[next.category][lang === 'fa' ? 'fa' : 'en']}</p>
                </Link>
              ) : (
                <div className="surface-soft p-4 text-[11.5px] text-white/30 sm:text-end">
                  {bi('آخرین راهنمای این دسته همین است.', 'This is the latest guide in this topic.')}
                </div>
              )}
            </nav>

            {/* author card */}
            <section className="reveal surface mt-8 flex flex-wrap items-center gap-4 p-5">
              <Avatar name={author?.nameFa ?? guide.slug} size={52} />
              <div className="min-w-[220px] flex-1">
                <p className="text-[10.5px] text-white/35">{bi('نویسنده', 'Written by')}</p>
                <p className="mt-0.5 text-[14px] font-extrabold">
                  {author ? (lang === 'fa' ? author.nameFa : author.nameEn) : bi('تیم فنی مهار', 'MAHAR engineering team')}
                </p>
                <p className="mt-1 text-[11.5px] leading-6 text-white/40">
                  {author
                    ? lang === 'fa'
                      ? author.titleFa || ROLE_LABEL_FA[author.role]
                      : author.titleEn || author.role
                    : bi('واحد مهندسی مهار', 'MAHAR engineering desk')}
                  {authorCompany ? ` — ${authorCompany.name}, ${authorCompany.city}` : ''}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link to="/about">
                  <Button variant="outline" size="sm">
                    {bi('دربارهٔ مهار', 'About MAHAR')}
                  </Button>
                </Link>
                <Link to="/contact">
                  <Button size="sm" variant="steel">
                    <Phone size={14} /> {bi('گفت‌وگو با کارشناس', 'Talk to a specialist')}
                  </Button>
                </Link>
              </div>
            </section>
          </div>

          {/* sidebar */}
          <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
            {headings.length ? (
              <nav className="surface reveal p-5" aria-label={bi('فهرست مطالب', 'Contents')}>
                <span className="label">{bi('فهرست مطالب', 'Contents')}</span>
                <ol className="mt-2 space-y-1">
                  {headings.map((h, i) => {
                    const on = activeId === h.id;
                    return (
                      <li key={h.id}>
                        <button
                          onClick={() => jump(h.id)}
                          className={
                            on
                              ? 'flex w-full items-start gap-2.5 rounded-xl border-s-2 border-primary bg-primary/[0.08] px-2.5 py-2 text-start text-[11.5px] font-bold leading-6 text-primary transition'
                              : 'flex w-full items-start gap-2.5 rounded-xl border-s-2 border-white/10 px-2.5 py-2 text-start text-[11.5px] leading-6 text-white/45 transition hover:border-white/25 hover:text-white/75'
                          }
                        >
                          <span className="font-mono text-[10px] opacity-70">{String(i + 1).padStart(2, '0')}</span>
                          <span className="min-w-0">{h.text}</span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </nav>
            ) : null}

            <div className="surface reveal p-5">
              <span className="label">{bi('میانبرهای فنی', 'Engineering shortcuts')}</span>
              <div className="mt-2.5 space-y-2">
                {[
                  { to: '/estimator', icon: ClipboardList, t: bi('ماشین‌حساب چیدمان', 'Layout estimator') },
                  { to: '/compare', icon: Layers, t: bi('مقایسهٔ مدل‌ها', 'Compare models') },
                  { to: '/catalog', icon: Package, t: bi('کاتالوگ تجهیز', 'Equipment catalog') },
                  { to: '/guides', icon: FileText, t: bi('همهٔ راهنماها', 'All guides') }
                ].map((l) => (
                  <Link
                    key={l.to}
                    to={l.to}
                    className="flex items-center gap-2.5 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-[12px] font-semibold transition hover:border-primary/25 hover:bg-primary/[0.06] hover:text-primary"
                  >
                    <l.icon size={14} className="text-primary/70" /> {l.t}
                  </Link>
                ))}
              </div>
            </div>

            <div className="surface reveal p-5">
              <span className="label">{bi('راهنماهای همین دسته', 'More in this topic')}</span>
              <div className="mt-2.5 space-y-2">
                {siblings
                  .filter((g) => g.slug !== guide.slug)
                  .slice(0, 3)
                  .map((g) => (
                    <Link key={g.slug} to={`/guide/${g.slug}`} className="group block">
                      <p className="text-[12px] font-bold leading-6 group-hover:text-primary">{g.title}</p>
                      <p className="mt-0.5 text-[10.5px] text-white/30">
                        {formatNumber(g.readMinutes, lang)} {bi('دقیقه · ', 'min · ')}
                        {formatDate(g.publishedAt, lang)}
                      </p>
                    </Link>
                  ))}
                {siblings.length <= 1 ? (
                  <p className="text-[11px] leading-6 text-white/30">
                    {bi('راهنمای دیگری در این دسته منتشر نشده است.', 'No other guide is published in this topic.')}
                  </p>
                ) : null}
              </div>
            </div>
          </aside>
        </div>
      </article>

      <PublicFooter />
    </div>
  );
}
