/**
 * About MAHAR — the operating story behind the catalog.
 * Every figure on this page is read from the store: product lines, warehouses,
 * guides and platform settings. The team block lists real staff records.
 */
import { useLayoutEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  Building2,
  Calculator,
  Check,
  ClipboardList,
  Clock,
  FileText,
  HardHat,
  Layers,
  MapPin,
  PackageCheck,
  Phone,
  Ruler,
  ShieldCheck,
  Truck,
  Users
} from 'lucide-react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { PublicFooter, PublicHeader } from '@/components/public-header';
import { MaharArt } from '@/components/mahar-art';
import { Avatar, Badge, Button } from '@/components/ui';
import { CATEGORIES, CITIES } from '@/data/mahar/catalog';
import { useMahar } from '@/stores/mahar';
import { activeProducts, isStaff, ROLE_LABEL_FA } from '@/lib/mahar';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';

gsap.registerPlugin(ScrollTrigger);

export default function About() {
  const bi = useBi();
  const lang = useLocale();
  const db = useMahar();
  const rootRef = useRef<HTMLDivElement>(null);

  const products = useMemo(() => activeProducts(db), [db]);
  const warehouses = useMemo(() => [...new Set(products.map((p) => p.warehouse))], [products]);
  const published = useMemo(() => db.guides.filter((g) => g.status === 'published'), [db.guides]);
  const specRows = useMemo(() => products.reduce((s, p) => s + p.specs.length, 0), [products]);
  const staff = useMemo(() => db.users.filter((u) => isStaff(u.role)), [db.users]);
  const buyers = useMemo(() => db.users.filter((u) => !isStaff(u.role)), [db.users]);

  const capabilities = useMemo(
    () =>
      CATEGORIES.slice()
        .sort((a, b) => a.order - b.order)
        .map((c) => {
          const items = products.filter((p) => p.catId === c.id);
          return { cat: c, items, sample: items[0] };
        }),
    [products]
  );

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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
      ScrollTrigger.getAll().forEach((st) => st.kill());
    };
  }, [lang]);

  const pillars = [
    {
      icon: PackageCheck,
      title: bi('موجودی واقعی', 'Real stock'),
      body: bi(
        'هر قلم با تعداد موجود، رزرو و حداقل سفارش نمایش داده می‌شود؛ وضعیت موجودی همان روز است.',
        'Every line shows on-hand, reserved and MOQ — the stock state is taken from the same day.'
      ),
      anchor: `${formatNumber(warehouses.length, lang)} ${bi('محل موجودی', 'stock locations')}`
    },
    {
      icon: FileText,
      title: bi('برگهٔ فنی، پیش از قیمت', 'Datasheet before price'),
      body: bi(
        'بار مجاز، ارتفاع، وزن و فاصلهٔ چیدمان پیش از هر مذاکره منتشر می‌شود.',
        'Load, height, weight and panel spacing are published before any negotiation.'
      ),
      anchor: `${formatNumber(specRows, lang)} ${bi('پارامتر فنی ثبت‌شده', 'recorded spec fields')}`
    },
    {
      icon: Calculator,
      title: bi('مهندسی چیدمان', 'Layout engineering'),
      body: bi(
        'ماشین‌حساب تعداد جک و راهنماهای اجرا، عدد پروژه را قبل از خرید قابل بررسی می‌کند.',
        'The jack estimator and site guides make the project number reviewable before purchase.'
      ),
      anchor: `${formatNumber(published.length, lang)} ${bi('راهنمای منتشرشده', 'published guides')}`
    },
    {
      icon: Truck,
      title: bi('تحویل منظم', 'Predictable delivery'),
      body: bi(
        'زمان آماده‌سازی هر قلم و آستانهٔ ارسال رایگان از پیش مشخص است.',
        'Lead time per line and the free-shipping threshold are known in advance.'
      ),
      anchor: bi('پاسخ تا ', 'Answer within ') + `${formatNumber(db.settings.responseSlaHours, lang)} ${bi('ساعت کاری', 'work hours')}`
    }
  ];

  const steps = [
    {
      n: '۰۱',
      key: bi('موجودی', 'Stock'),
      title: bi('وضعیت واقعی، بدون وعدهٔ مبهم', 'Actual status, no vague promises'),
      body: bi(
        'تعداد موجود و رزوشده در کارت هر محصول نوشته می‌شود؛ اگر قلمی تمام باشد، جایگزین هم‌رده پیشنهاد می‌شود.',
        'On-hand and reserved quantities appear on the product card; when a line is out we propose the nearest equivalent.'
      )
    },
    {
      n: '۰۲',
      key: bi('فنی', 'Technical'),
      title: bi('برگهٔ فنی، پیش از قیمت', 'Datasheet before price'),
      body: bi(
        'جدول مشخصات، وزن و بار مجاز را می‌خوانید، بعد قیمت می‌گیرید. مقایسهٔ مدل‌ها در همان صفحه ممکن است.',
        'You read specs, weight and allowable load first, then ask for price; models compare side by side.'
      )
    },
    {
      n: '۰۳',
      key: bi('پروژه', 'Project'),
      title: bi('یک استعلام، چند قلم', 'One RFQ, several lines'),
      body: bi(
        'جک، قالب، سرجک و اتصالات را در یک درخواست می‌فرستید؛ پیش‌فاکتور یکپارچه و اعتبار مشخص دریافت می‌کنید.',
        'Jacks, formwork, levelers and fittings go in a single request and come back as one proforma with a stated validity.'
      )
    }
  ];

  const serviceTable = [
    { k: bi('مرکز عملیات', 'Operating base'), v: db.settings.city },
    { k: bi('ساعات پاسخ‌گویی', 'Working hours'), v: db.settings.workingHours },
    {
      k: bi('مهلت پاسخ به استعلام', 'Response SLA'),
      v: `${formatNumber(db.settings.responseSlaHours, lang)} ${bi('ساعت کاری', 'work hours')}`
    },
    {
      k: bi('اعتبار پیش‌فاکتور', 'Quote validity'),
      v: `${formatNumber(db.settings.quoteValidDays, lang)} ${bi('روز', 'days')}`
    },
    {
      k: bi('ارسال رایگان از', 'Free shipping from'),
      v: formatCurrency(db.settings.freeShippingFrom, lang)
    },
    {
      k: bi('کرایهٔ پایهٔ ارسال', 'Flat shipping fee'),
      v: formatCurrency(db.settings.shippingFlat, lang)
    },
    {
      k: bi('حداقل مبلغ سفارش', 'Minimum order'),
      v: formatCurrency(db.settings.minOrderAmount, lang)
    },
    { k: bi('مالیات بر ارزش افزوده', 'VAT'), v: `${formatNumber(db.settings.vatRate * 100, lang)}٪` },
    { k: bi('شناسهٔ مالیاتی', 'Tax ID'), v: db.settings.taxId }
  ];

  const checklist = [
    bi('تطبیق تعداد فیزیکی انبار با عدد اعلام‌شده در سایت', 'Physical count matched to the number shown online'),
    bi('کنترل پین، گوه و رزرو پیش از بارگیری', 'Pins, wedges and threads inspected before loading'),
    bi('وزن و تعداد هر بار در برگهٔ تحویل نوشته می‌شود', 'Weight and piece count recorded on the delivery note'),
    bi('استعلام روزِ صادر کردن پیش‌فاکتور انجام می‌شود', 'Stock is re-checked on the day the proforma is issued'),
    bi('قلم سفارشی‌سازی‌شده با زمان آماده‌سازی اعلام می‌شود', 'Custom lines are quoted with a stated production window'),
    bi('پس از تحویل، پشتیبانی فنی همان واحد مسئول را دارد', 'After delivery the same technical desk owns support')
  ];

  return (
    <div ref={rootRef} className="min-h-screen bg-ink-900 text-white">
      <PublicHeader />

      {/* manifesto hero */}
      <section className="relative overflow-hidden border-b border-white/[0.07]">
        <div className="mesh pointer-events-none absolute inset-0 opacity-60" />
        <div className="grid-bg pointer-events-none absolute inset-0 opacity-25 [mask-image:radial-gradient(ellipse_at_top,black,transparent_72%)]" />
        <div className="relative mx-auto grid max-w-[1400px] items-center gap-9 px-4 py-14 sm:px-6 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:py-16">
          <div data-hero-copy className="space-y-5">
            <span className="eyebrow">{bi('دربارهٔ مهار', 'About MAHAR')}</span>
            <h1 className="text-[26px] font-extrabold leading-10 tracking-tight sm:text-[34px] sm:leading-[2.9rem]">
              {bi('چهار پایهٔ انتخاب تجهیز', 'Four pillars behind every equipment choice')}
            </h1>
            <p className="max-w-2xl text-[13.5px] leading-8 text-white/45">
              {bi(
                'مهار از پرند شروع شد: از کارگاهی که می‌دانست خرید تجهیز داربست و جک سقفی در بازار ایران با یک سؤال ساده شروع می‌شود — «واقعاً موجود است؟». ما همان سؤال را به داده تبدیل کردیم: موجودی روز، برگهٔ فنی کامل، و یک مسیر استعلام که چند قلم را در یک درخواست جمع می‌کند.',
                'MAHAR started in Parand, from a workshop that knew the Iranian equipment market begins with one question — “is it actually in stock?”. We turned that question into data: same-day stock, complete datasheets, and one RFQ path that gathers several lines into a single request.'
              )}
            </p>
            <p className="max-w-2xl text-[13px] leading-8 text-white/35">
              {bi(
                'ما سازنده نیستیم؛ مهندسی تأمین هستیم. کار ما این است که عدد پروژهٔ شما به تعداد درست، بار مجاز درست و زمان تحویل درست تبدیل شود.',
                'We are not a foundry — we are a supply engineering desk. Our job is to turn your project number into the right count, the right allowable load and the right delivery date.'
              )}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Link to="/rfq">
                <Button size="sm">
                  {bi('ثبت استعلام قیمت', 'Raise an RFQ')} <ArrowLeft size={14} />
                </Button>
              </Link>
              <Link to="/contact">
                <Button size="sm" variant="outline">
                  {bi('گفت‌وگو با ما', 'Talk to us')}
                </Button>
              </Link>
            </div>
          </div>

          {/* capability plate */}
          <div className="reveal">
            <div className="surface overflow-hidden p-0">
              <div className="flex items-center justify-between border-b border-white/[0.07] bg-ink-950/40 px-4 py-2.5">
                <span className="font-mono text-[10.5px] tracking-widest text-white/45">
                  CAPABILITY / {formatNumber(products.length, lang)} LINES
                </span>
                <Badge tone="primary">
                  <Building2 size={11} /> {db.settings.city}
                </Badge>
              </div>
              {capabilities[0]?.sample ? (
                <MaharArt code={capabilities[0].cat.code} kind={capabilities[0].sample.art} angle={2} showLabels={false} />
              ) : (
                <MaharArt code="MAHAR" showLabels={false} />
              )}
              <dl className="grid grid-cols-2 gap-px border-t border-white/[0.07] bg-white/[0.05] sm:grid-cols-4">
                {[
                  { n: products.length, l: bi('قلم فعال', 'Active lines') },
                  { n: CATEGORIES.length, l: bi('خانواده تجهیز', 'Families') },
                  { n: warehouses.length, l: bi('محل موجودی', 'Locations') },
                  { n: published.length, l: bi('راهنمای فنی', 'Guides') }
                ].map((s) => (
                  <div key={s.l} className="bg-ink-900/80 px-3 py-4 text-center">
                    <dt className="display-num text-xl font-black text-primary">
                      <span data-count={s.n}>0</span>
                    </dt>
                    <dd className="mt-1 text-[10px] leading-4 text-white/40">{s.l}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>
      </section>

      {/* four pillars */}
      <section className="mx-auto max-w-[1400px] px-4 py-12 sm:px-6">
        <div className="mb-6">
          <span className="eyebrow text-primary/70">{bi('اصول کار', 'Operating principles')}</span>
          <h2 className="mt-2 text-xl font-extrabold tracking-tight sm:text-2xl">
            {bi('چهار چیزی که در مهار تغییر نکرده است', 'Four things we have not compromised on')}
          </h2>
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {pillars.map((p) => (
            <div key={p.title} className="surface surface-lift flex flex-col p-5">
              <span className="inline-flex size-10 items-center justify-center rounded-2xl border border-primary/20 bg-primary/[0.08] text-primary">
                <p.icon size={18} />
              </span>
              <p className="mt-3.5 text-[13.5px] font-extrabold">{p.title}</p>
              <p className="mt-1.5 text-[11.5px] leading-6 text-white/40">{p.body}</p>
              <p className="mt-auto pt-4 font-mono text-[10.5px] text-primary/60">{p.anchor}</p>
            </div>
          ))}
        </div>
      </section>

      {/* how we work — same three commitments as the landing page */}
      <section className="border-y border-white/[0.07] bg-ink-950/30">
        <div className="mx-auto max-w-[1400px] px-4 py-12 sm:px-6">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <span className="eyebrow text-primary/70">{bi('مسیر سفارش', 'Order path')}</span>
              <h2 className="mt-2 text-xl font-extrabold tracking-tight sm:text-2xl">
                {bi('از موجودی تا پروژه، سه گام', 'From stock to project, in three steps')}
              </h2>
            </div>
            <Link to="/guides">
              <Button variant="outline" size="sm">
                {bi('راهنمای فنی', 'Technical guides')} <ArrowLeft size={14} />
              </Button>
            </Link>
          </div>
          <ol className="grid gap-3.5 md:grid-cols-3">
            {steps.map((s) => (
              <li key={s.n} className="surface reveal relative overflow-hidden p-5">
                <span className="display-num absolute -end-2 -top-3 text-[52px] font-black text-primary/[0.10]">{s.n}</span>
                <span className="chip">{s.key}</span>
                <p className="mt-3 text-[14px] font-extrabold leading-7">{s.title}</p>
                <p className="mt-1.5 text-[11.5px] leading-7 text-white/40">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* capability grid — the six real families */}
      <section className="mx-auto max-w-[1400px] px-4 py-12 sm:px-6">
        <div className="mb-6">
          <span className="eyebrow text-primary/70">{bi('سبد تجهیز', 'What we supply')}</span>
          <h2 className="mt-2 text-xl font-extrabold tracking-tight sm:text-2xl">
            {bi('شش خانواده، یک استاندارد اطلاعاتی', 'Six families, one information standard')}
          </h2>
          <p className="mt-2 max-w-2xl text-[12.5px] leading-7 text-white/40">
            {bi(
              'هر خانواده با همان ساختار منتشر می‌شود: کد، بار مجاز یا ابعاد، وزن، حداقل سفارش، زمان آماده‌سازی و محل نگهداری.',
              'Every family is published with the same structure: code, load or dimensions, weight, MOQ, lead time and storage location.'
            )}
          </p>
        </div>

        <div className="grid gap-3.5 md:grid-cols-2 lg:grid-cols-3">
          {capabilities.map(({ cat, items, sample }, idx) => (
            <article key={cat.id} className="surface surface-lift reveal flex flex-col overflow-hidden p-0">
              <div className="relative border-b border-white/[0.07] bg-ink-950/35">
                {sample ? (
                  <MaharArt code={cat.code} kind={sample.art} angle={idx % 2 ? 2 : -2} showLabels={false} />
                ) : (
                  <MaharArt code={cat.code} showLabels={false} />
                )}
                <div className="absolute inset-x-3 top-3 flex items-center justify-between">
                  <span className="font-mono text-[10px] tracking-widest text-white/55">{cat.code}</span>
                  <span className="chip !bg-ink-950/70">
                    {formatNumber(items.length, lang)} {bi('قلم', 'lines')}
                  </span>
                </div>
              </div>
              <div className="flex flex-1 flex-col p-5">
                <h3 className="text-[14.5px] font-extrabold">
                  {lang === 'fa' ? cat.nameFa : cat.nameEn}
                </h3>
                <p className="mt-1 text-[11px] text-white/35">{cat.note}</p>
                <p className="mt-3 text-[11.5px] leading-7 text-white/45">
                  <Ruler size={12} className="me-1 inline-block text-primary/70" />
                  {cat.hero}
                </p>
                <Link to="/catalog" className="mt-auto pt-4 text-[11.5px] font-semibold text-primary hover:underline">
                  {bi('دیدن این خانواده', 'Browse this family')} ←
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* service spec table + coverage */}
      <section className="border-y border-white/[0.07] bg-ink-950/30">
        <div className="mx-auto grid max-w-[1400px] gap-6 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="reveal surface overflow-hidden p-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-ink-950/40 px-4 py-3">
              <div>
                <span className="eyebrow text-primary/70">{bi('پوشش و خدمات', 'Coverage & service')}</span>
                <h2 className="mt-1.5 text-[15px] font-extrabold">{bi('پیمان خدمات مهار', 'The MAHAR service agreement')}</h2>
              </div>
              <Badge tone="steel">
                <ShieldCheck size={11} /> {bi('اعداد پیکربندی سیستم', 'System configuration')}
              </Badge>
            </div>
            <div className="rail">
              <table className="w-full min-w-[520px] border-collapse text-start">
                <thead>
                  <tr>
                    <th scope="col" className="border-b border-white/[0.07] px-4 py-2.5 text-[10.5px] font-extrabold text-white/45">
                      {bi('پارامتر', 'Parameter')}
                    </th>
                    <th scope="col" className="border-b border-white/[0.07] px-4 py-2.5 text-[10.5px] font-extrabold text-white/45">
                      {bi('مقدار', 'Value')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {serviceTable.map((row) => (
                    <tr key={row.k}>
                      <td className="w-[46%] border-b border-white/[0.05] px-4 py-3 text-[12px] font-semibold text-white/60">
                        {row.k}
                      </td>
                      <td className="display-num border-b border-white/[0.05] px-4 py-3 text-[12.5px] text-primary/85">
                        {row.v}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-4">
            <div className="reveal surface p-5">
              <span className="label flex items-center gap-1.5">
                <MapPin size={12} /> {bi('محدودهٔ ارسال', 'Delivery range')}
              </span>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {CITIES.map((c) => (
                  <span key={c} className="chip">
                    {c}
                  </span>
                ))}
              </div>
              <p className="mt-3 text-[11px] leading-6 text-white/35">
                {bi(
                  `ارسال رایگان برای سفارش‌های بالای ${formatCurrency(db.settings.freeShippingFrom, lang)}؛ مسیرهای دورتر با کرایهٔ پایه محاسبه می‌شود.`,
                  `Free shipping above ${formatCurrency(db.settings.freeShippingFrom, lang)}; longer routes are billed at the flat rate.`
                )}
              </p>
            </div>

            <div className="reveal surface p-5">
              <span className="label flex items-center gap-1.5">
                <HardHat size={12} /> {bi('کنترل کیفیت و ایمنی', 'Quality & safety control')}
              </span>
              <ul className="mt-2.5 space-y-2">
                {checklist.map((c) => (
                  <li key={c} className="flex gap-2.5 text-[11.5px] leading-6 text-white/45">
                    <Check size={13} className="mt-0.5 shrink-0 text-success" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* team — real staff records */}
      <section className="mx-auto max-w-[1400px] px-4 py-12 sm:px-6">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="eyebrow text-primary/70">{bi('تیم ما', 'Our team')}</span>
            <h2 className="mt-2 text-xl font-extrabold tracking-tight sm:text-2xl">
              {bi('کسانی که پشت این اعداد هستند', 'The people behind these numbers')}
            </h2>
            <p className="mt-2 max-w-2xl text-[12px] leading-7 text-white/35">
              {bi(
                'این فهرست از حساب‌های کاربری همان محیط ساخته شده است؛ نام‌ها و نقش‌ها واقعیِ همان دسترسی‌اند، بدون عکس‌های تزئینی.',
                'This list is built from the real user records of this environment — names and roles describe actual access, with no decorative photos.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px] text-white/40">
            <span className="chip">
              <Users size={11} /> {formatNumber(staff.length, lang)} {bi('همکار داخلی', 'internal accounts')}
            </span>
            <span className="chip">
              <Building2 size={11} /> {formatNumber(db.companies.length, lang)} {bi('شرکت خریدار', 'buyer companies')}
            </span>
            <span className="chip">
              <PackageCheck size={11} /> {formatNumber(buyers.length, lang)} {bi('خریدار ثبت‌نام‌شده', 'registered buyers')}
            </span>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {staff.map((u) => (
            <article key={u.id} className="surface surface-lift reveal flex items-start gap-3.5 p-5">
              <Avatar name={u.nameFa} size={46} />
              <div className="min-w-0">
                <p className="text-[13.5px] font-extrabold">{lang === 'fa' ? u.nameFa : u.nameEn}</p>
                <p className="mt-0.5 text-[11.5px] leading-5 text-white/45">
                  {lang === 'fa' ? u.titleFa || ROLE_LABEL_FA[u.role] : u.titleEn || u.role}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <Badge tone="steel">{ROLE_LABEL_FA[u.role]}</Badge>
                  <span className="font-mono text-[10px] text-white/25" dir="ltr">
                    {u.email}
                  </span>
                </div>
                <p className="mt-2 text-[10px] text-white/25">
                  <Clock size={10} className="me-1 inline-block" />
                  {bi('همکار از ', 'On the team since ')}
                  {formatDate(u.joinedAt, lang)}
                </p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* closing CTA */}
      <section className="mx-auto max-w-[1400px] px-4 pb-16 sm:px-6">
        <div className="reveal surface relative overflow-hidden p-6 sm:p-8">
          <div className="mesh pointer-events-none absolute inset-0 opacity-70" />
          <div className="relative flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl">
              <span className="flex items-center gap-2 text-[11px] font-extrabold text-primary">
                <Award size={13} /> {bi('مرحلهٔ بعد', 'Next step')}
              </span>
              <h2 className="mt-2.5 text-xl font-extrabold leading-8 tracking-tight sm:text-2xl">
                {bi('عدد پروژه‌تان را بفرستید، برگهٔ چیدمان را بگیرید', 'Send your project number, get the layout sheet')}
              </h2>
              <p className="mt-2 text-[12.5px] leading-7 text-white/40">
                {bi(
                  'استعلام قیمت نیازی به ثبت‌بار سنگین ندارد؛ کارشناس فنی تعداد، بار مجاز و زمان تحویل را در پیش‌فاکتور می‌نویسد.',
                  'An RFQ needs no heavy paperwork; our engineer writes count, allowable load and delivery date into the proforma.'
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/rfq">
                <Button>
                  <ClipboardList size={15} /> {bi('ثبت استعلام قیمت', 'Raise an RFQ')}
                </Button>
              </Link>
              <Link to="/contact">
                <Button variant="outline">
                  <Phone size={15} /> {bi('تماس با کارشناس', 'Contact the desk')}
                </Button>
              </Link>
              <Link to="/estimator">
                <Button variant="steel">
                  <Layers size={15} /> {bi('ماشین‌حساب جک', 'Jack estimator')}
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
