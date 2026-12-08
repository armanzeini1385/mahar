/**
 * Contact — channels come from db.settings, the form writes a real Lead record
 * through addLead (source: 'contact' | 'callback'). City list and SLA wording
 * are read from catalog constants and platform settings.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  Instagram,
  Linkedin,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  PhoneCall,
  Search,
  Send,
  ShieldCheck,
  Truck
} from 'lucide-react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { PublicFooter, PublicHeader } from '@/components/public-header';
import { Badge, Button, Field, Input, Select, Textarea } from '@/components/ui';
import { CITIES } from '@/data/mahar/catalog';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { companyById, currentUser } from '@/lib/mahar';
import { formatCurrency, formatNumber, toPersianDigits } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';

gsap.registerPlugin(ScrollTrigger);

type Mode = 'contact' | 'callback';

interface FormState {
  name: string;
  company: string;
  phone: string;
  city: string;
  topic: string;
  message: string;
}

type FormErrors = Partial<Record<keyof FormState, string>>;

/** Persian and Arabic-Indic digits → Latin, so the mobile pattern can be checked. */
const toLatinDigits = (value: string) =>
  value.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06f0 ? 0x06f0 : 0x0660)));

/** Field-level error row using the danger token only. */
function ErrorLine({ msg }: { msg?: string }) {
  if (!msg) return null;
  return (
    <p className="mt-1 flex items-start gap-1.5 text-[11px] font-semibold leading-5 text-danger">
      <AlertCircle size={12} className="mt-0.5 shrink-0" />
      <span>{msg}</span>
    </p>
  );
}

export default function Contact() {
  const bi = useBi();
  const lang = useLocale();
  const db = useMahar();
  const addLead = useMahar((s) => s.addLead);
  const toast = useUi((s) => s.toast);
  const rootRef = useRef<HTMLDivElement>(null);

  const [mode, setMode] = useState<Mode>('contact');
  const [form, setForm] = useState<FormState>({ name: '', company: '', phone: '', city: '', topic: '', message: '' });
  const [errors, setErrors] = useState<FormErrors>({});
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [done, setDone] = useState<{ id: string; name: string; mode: Mode } | null>(null);
  const prefilled = useRef(false);

  const topics = useMemo(
    () => [
      bi('استعلام قیمت پروژه', 'Project price enquiry'),
      bi('مشاورهٔ فنی چیدمان جک', 'Jack layout consultation'),
      bi('حمل، بارگیری و تحویل', 'Loading and delivery'),
      bi('پشتیبانی پس از تحویل', 'After-delivery support'),
      bi('اعتبار شرکتی و قرارداد', 'Company credit and contract'),
      bi('همکاری تأمین‌کنندگی', 'Supplier partnership')
    ],
    [bi]
  );

  const activeLines = useMemo(() => db.products.filter((p) => p.active).length, [db.products]);
  const leadsHere = db.leads.length;

  /* prefill from the signed-in account so the lead is not typed twice */
  useEffect(() => {
    if (prefilled.current || done) return;
    const user = currentUser(db);
    if (!user) return;
    const company = companyById(db, user.companyId);
    prefilled.current = true;
    setForm((f) => ({
      ...f,
      name: user.nameFa,
      company: company?.name ?? '',
      phone: toLatinDigits(user.phone ?? ''),
      city: company?.city ?? db.settings.city
    }));
  }, [db, done]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ctx = gsap.context(() => {
      if (reduce) return;
      gsap.from('[data-hero-copy] > *', { y: 26, opacity: 0, duration: 0.85, stagger: 0.075, ease: 'power3.out' });
      gsap.utils.toArray<HTMLElement>('.reveal').forEach((node) => {
        gsap.from(node, {
          y: 24,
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
  }, [lang]);

  const set = (key: keyof FormState) => (value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  const validate = (): FormErrors => {
    const next: FormErrors = {};
    const digits = toLatinDigits(form.phone).replace(/[\s-]/g, '');
    if (form.name.trim().length < 3) {
      next.name = bi('نام و نام خانوادگی را کامل بنویسید.', 'Enter your full name.');
    }
    if (!digits) {
      next.phone = bi('شمارهٔ موبایل لازم است تا کارشناس بتواند تماس بگیرد.', 'A mobile number is required for the call-back.');
    } else if (!/^09\d{9}$/.test(digits)) {
      next.phone = bi('شماره باید ۱۱ رقم و با پیش‌شمارهٔ ۰۹ شروع شود.', 'Use 11 digits starting with 09.');
    }
    if (!form.city) {
      next.city = bi('شهر محل پروژه یا تحویل را انتخاب کنید.', 'Select the delivery or project city.');
    }
    if (mode === 'contact' && form.message.trim().length < 10) {
      next.message = bi('شرح کوتاه درخواست را بنویسید (حداقل ۱۰ نویسه).', 'Describe the request briefly (at least 10 characters).');
    }
    return next;
  };

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) {
      toast(bi('لطفاً خطاهای مشخص‌شده در فرم را برطرف کنید', 'Please fix the highlighted fields'), 'error');
      return;
    }
    const digits = toLatinDigits(form.phone).replace(/[\s-]/g, '');
    addLead({
      name: form.name.trim(),
      company: form.company.trim(),
      phone: toPersianDigits(digits, 'fa'),
      city: form.city,
      topic: form.topic || topics[0],
      message:
        mode === 'callback'
          ? `${bi('درخواست تماس مجدد', 'Call-back request')}${form.message.trim() ? ` — ${form.message.trim()}` : ''}`
          : form.message.trim(),
      source: mode
    });
    const stored = useMahar.getState().leads[0];
    setDone({ id: stored?.id ?? '—', name: form.name.trim(), mode });
    toast(bi('درخواست شما ثبت شد', 'Your request was recorded'), 'success');
  };

  const channels = [
    {
      icon: Phone,
      label: bi('تلفن فروش و پشتیبانی', 'Sales & support line'),
      value: db.settings.phone,
      href: `tel:${toLatinDigits(db.settings.phone)}`,
      ltr: true,
      note: bi('سریع‌ترین مسیر برای استعلام فوری', 'Fastest route for an immediate quote')
    },
    {
      icon: Mail,
      label: bi('رایانامهٔ کاری', 'Business e-mail'),
      value: db.settings.email,
      href: `mailto:${db.settings.email}`,
      ltr: true,
      note: bi('برای نقشه، مشخصات و فهرست اقلام', 'For drawings, specs and bill of materials')
    },
    {
      icon: MapPin,
      label: bi('نشانی انبار و دفتر', 'Warehouse and office'),
      value: db.settings.address,
      href: undefined,
      ltr: false,
      note: bi(`${db.settings.city} — بازدید با هماهنگی قبلی`, `${db.settings.city} — visits by appointment`)
    },
    {
      icon: Clock,
      label: bi('ساعات کاری', 'Working hours'),
      value: db.settings.workingHours,
      href: undefined,
      ltr: false,
      note: bi('پاسخ معمولاً تا ', 'Usually answered within ') + `${formatNumber(db.settings.responseSlaHours, lang)} ${bi('ساعت کاری', 'work hours')}`
    },
    {
      icon: Instagram,
      label: bi('اینستاگرام', 'Instagram'),
      value: `@${db.settings.instagram}`,
      href: `https://instagram.com/${db.settings.instagram}`,
      ltr: true,
      note: bi('پیشرفت تولید و بارهای تازهٔ انبار', 'Production progress and new stock')
    },
    {
      icon: Linkedin,
      label: bi('لینکدین', 'LinkedIn'),
      value: db.settings.linkedin,
      href: `https://linkedin.com/company/${db.settings.linkedin}`,
      ltr: true,
      note: bi('همکاری‌های سازمانی و استخدام', 'Corporate partnerships and hiring')
    }
  ];

  const faqs = [
    {
      q: bi('چقدر طول می‌کشد تا پاسخ بگیرم؟', 'How fast will I get an answer?'),
      a: bi(
        `در ساعات کاری، پاسخ تا ${formatNumber(db.settings.responseSlaHours, lang)} ساعت کاری داده می‌شود. درخواست‌های خارج از ساعات کاری، اولین ساعتِ روز بعد در صف هستند.`,
        `Inside working hours we answer within ${formatNumber(db.settings.responseSlaHours, lang)} work hours. Requests sent after hours are first in queue the next morning.`
      )
    },
    {
      q: bi('برای قیمت قطعی چه اطلاعاتی لازم است؟', 'What information do you need for a firm price?'),
      a: bi(
        'متراژ دال، فاصلهٔ چیدمان جک‌ها، تعداد طبقات در حال اجرا، فهرست اقلام به‌همراه واحد و شهر تحویل. اگر نقشه دارید، ضمیمه کردن آن زمان پاسخ را کوتاه می‌کند.',
        'Slab area, jack spacing, floors under execution, and the line list with units and delivery city. Attaching a drawing shortens the answer.'
      )
    },
    {
      q: bi('امکان بازدید از انبار هست؟', 'Can I inspect the warehouse?'),
      a: bi(
        `بله، در ${db.settings.city} و با هماهنگی قبلی. برای بازدید از اقلام سفارشی، زمان آماده‌سازی همان قلم را در برگهٔ فنی ببینید.`,
        `Yes, at the ${db.settings.city} base with prior arrangement. For made-to-order lines, check the lead time on the datasheet.`
      )
    },
    {
      q: bi('هزینهٔ ارسال چگونه محاسبه می‌شود؟', 'How is delivery cost calculated?'),
      a: bi(
        `سفارش‌های بالای ${formatCurrency(db.settings.freeShippingFrom, lang)} رایگان ارسال می‌شوند؛ پایین‌تر از آن، کرایهٔ پایه ${formatCurrency(db.settings.shippingFlat, lang)} است و مسیرهای دورتر جدا محاسبه می‌شود.`,
        `Orders above ${formatCurrency(db.settings.freeShippingFrom, lang)} ship free; below that the flat rate is ${formatCurrency(db.settings.shippingFlat, lang)}, and longer routes are quoted separately.`
      )
    },
    {
      q: bi('پیش‌فاکتور چند روز معتبر است؟', 'How long is a proforma valid?'),
      a: bi(
        `${formatNumber(db.settings.quoteValidDays, lang)} روز. قیمت به موجودی روزِ استعلام وابسته است، بنابراین در پایان دوره دوباره تأیید می‌شود.`,
        `${formatNumber(db.settings.quoteValidDays, lang)} days. Prices depend on stock on the enquiry date, so they are reconfirmed at the end of the window.`
      )
    },
    {
      q: bi('شرکت‌ها می‌توانند اعتباری خرید کنند؟', 'Can companies buy on credit?'),
      a: bi(
        `اعتبار اولیهٔ شرکت‌های تأییدشده تا ${formatCurrency(db.settings.creditDefault, lang)} و تسویهٔ آن در مهلت قرارداد انجام می‌شود. مدارک شرکت برای تخصیص اعتبار لازم است.`,
        `Approved companies get an initial credit line up to ${formatCurrency(db.settings.creditDefault, lang)}, settled on the agreed terms. Company documents are required to open it.`
      )
    }
  ];

  return (
    <div ref={rootRef} className="min-h-screen bg-ink-900 text-white">
      <PublicHeader />

      {/* header strip */}
      <section className="relative overflow-hidden border-b border-white/[0.07]">
        <div className="mesh pointer-events-none absolute inset-0 opacity-55" />
        <div className="grid-bg pointer-events-none absolute inset-0 opacity-25 [mask-image:radial-gradient(ellipse_at_top,black,transparent_72%)]" />
        <div className="relative mx-auto max-w-[1400px] px-4 py-12 sm:px-6 lg:py-14">
          <div data-hero-copy className="max-w-3xl space-y-4">
            <span className="eyebrow">{bi('تماس با مهار', 'Contact MAHAR')}</span>
            <h1 className="text-2xl font-extrabold leading-9 tracking-tight sm:text-[2.1rem] sm:leading-[2.9rem]">
              {bi('درجهٔ پروژه را بگویید، عدد را با هم قطعی می‌کنیم', 'Tell us the slab — we will fix the number together')}
            </h1>
            <p className="text-[13px] leading-8 text-white/45">
              {bi(
                'تلفن، رایانامه و فرم زیر همه به همان واحد فنی می‌رسد که برگهٔ چیدمان را می‌نویسد. اگر عجله دارید، تلفن کوتاه‌ترین مسیر است؛ اگر نقشه یا فهرست اقلام دارید، رایانامه یا فرم را استفاده کنید.',
                'Phone, e-mail and the form below all reach the same technical desk that writes the layout sheet. For a hurry, call; if you have a drawing or a bill of materials, use e-mail or the form.'
              )}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <span className="chip">
                <ShieldCheck size={11} /> {bi('پاسخ تا ', 'Answer within ')}
                {formatNumber(db.settings.responseSlaHours, lang)} {bi('ساعت کاری', 'work hours')}
              </span>
              <span className="chip">
                <Truck size={11} /> {bi('ارسال به ', 'Delivering to ')}
                {formatNumber(CITIES.length, lang)} {bi('شهر', 'cities')}
              </span>
              <span className="chip">
                <ClipboardList size={11} /> {formatNumber(activeLines, lang)} {bi('قلم فعال در کاتالوگ', 'active catalog lines')}
              </span>
              {leadsHere ? (
                <span className="chip">
                  <Send size={11} /> {formatNumber(leadsHere, lang)} {bi('درخواست ثبت‌شده در این محیط', 'requests recorded in this workspace')}
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto grid max-w-[1400px] items-start gap-6 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
        {/* channels + map + faq */}
        <div className="min-w-0 space-y-6">
          <div className="grid gap-3.5 sm:grid-cols-2">
            {channels.map((c) => (
              <div key={c.label} className="surface surface-lift reveal flex items-start gap-3.5 p-5">
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl border border-primary/20 bg-primary/[0.08] text-primary">
                  <c.icon size={17} />
                </span>
                <div className="min-w-0">
                  <p className="text-[10.5px] text-white/35">{c.label}</p>
                  {c.href ? (
                    <a
                      href={c.href}
                      dir={c.ltr ? 'ltr' : undefined}
                      className="mt-0.5 block break-words text-[13px] font-extrabold hover:text-primary"
                    >
                      {c.value}
                    </a>
                  ) : (
                    <p className="mt-0.5 text-[12.5px] font-bold leading-6">{c.value}</p>
                  )}
                  <p className="mt-1.5 text-[10.5px] leading-5 text-white/35">{c.note}</p>
                </div>
              </div>
            ))}
          </div>

          {/* map placeholder, drawn from design tokens only */}
          <div className="reveal surface overflow-hidden p-0">
            <div className="relative h-56 overflow-hidden">
              <div className="grid-bg absolute inset-0 opacity-70" />
              <div className="mesh absolute inset-0 opacity-40" />
              <div className="absolute inset-x-0 top-[42%] h-6 -translate-y-1/2 bg-white/[0.05]" />
              <div className="absolute inset-y-0 start-[38%] w-5 bg-white/[0.04]" />
              <div className="absolute inset-x-0 top-[76%] h-px bg-primary/25" />
              <div className="absolute start-[38%] top-[42%] -translate-x-1/2 -translate-y-full">
                <span className="flex flex-col items-center gap-1">
                  <span className="inline-flex size-9 animate-pop items-center justify-center rounded-full border border-primary/40 bg-ink-950/80 text-primary shadow-glow">
                    <MapPin size={16} />
                  </span>
                  <span className="size-2 rounded-full bg-primary/70" />
                </span>
              </div>
              <div className="absolute bottom-3 start-3 end-3 flex flex-wrap items-center gap-2">
                <span className="chip !bg-ink-950/75">
                  <Building2 size={11} /> {db.settings.city}
                </span>
                <span className="chip !bg-ink-950/75">
                  <Search size={11} /> {bi('کیلومتر ۲۲ جاده ساوجبلاغ', 'Km 22, Savojbolagh road')}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] px-4 py-3.5">
              <p className="max-w-xl text-[11.5px] leading-6 text-white/40">{db.settings.address}</p>
              <Badge tone="muted">
                <MapPin size={11} /> {bi('نقشهٔ سادهٔ داخلی', 'Simplified internal map')}
              </Badge>
            </div>
          </div>

          {/* faq */}
          <section className="reveal">
            <div className="mb-4">
              <span className="eyebrow text-primary/70">{bi('پرسش‌های پرتکرار', 'Frequent questions')}</span>
              <h2 className="mt-2 text-lg font-extrabold tracking-tight sm:text-xl">{bi('قبل از تماس، این‌ها را بدانید', 'Worth knowing before you call')}</h2>
            </div>
            <div className="space-y-2.5">
              {faqs.map((f, i) => {
                const open = openFaq === i;
                return (
                  <div key={f.q} className="surface-soft overflow-hidden">
                    <button
                      onClick={() => setOpenFaq(open ? null : i)}
                      aria-expanded={open}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-start"
                    >
                      <span className="flex items-start gap-2.5">
                        <MessageSquare size={13} className={open ? 'mt-1 shrink-0 text-primary' : 'mt-1 shrink-0 text-white/30'} />
                        <span className="text-[13px] font-bold leading-6">{f.q}</span>
                      </span>
                      <ChevronDown size={16} className={open ? 'shrink-0 rotate-180 text-primary' : 'shrink-0 text-white/35'} />
                    </button>
                    {open ? (
                      <p className="animate-rise border-t border-white/[0.06] px-4 py-3.5 ps-11 text-[12px] leading-8 text-white/50">
                        {f.a}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* form */}
        <div className="lg:sticky lg:top-24">
          {done ? (
            <section className="surface reveal p-6">
              <span className="inline-flex size-12 items-center justify-center rounded-2xl border border-success/30 bg-success/10 text-success">
                <Check size={22} />
              </span>
              <h2 className="mt-4 text-lg font-extrabold tracking-tight">
                {done.mode === 'callback'
                  ? bi('درخواست تماس ثبت شد', 'Call-back request recorded')
                  : bi('درخواست شما ثبت شد', 'Your request was recorded')}
              </h2>
              <p className="mt-2 text-[12.5px] leading-7 text-white/45">
                {bi(
                  `${done.name} عزیز، درخواست شما با کد پیگیری ثبت و به صف کارشناس فروش فرستاد. در ساعات کاری، پاسخ تا `,
                  `${done.name}, your request is in the sales queue with the reference below. Inside working hours we answer within `
                )}
                {formatNumber(db.settings.responseSlaHours, lang)} {bi('ساعت کاری می‌رسد.', ' work hours.')}
              </p>
              <div className="surface-soft mt-4 flex items-center justify-between gap-3 px-4 py-3">
                <span className="text-[11px] text-white/40">{bi('کد پیگیری', 'Reference')}</span>
                <span className="font-mono text-[13px] font-extrabold text-primary" dir="ltr">
                  {done.id}
                </span>
              </div>
              <ol className="mt-4 space-y-2.5">
                {[
                  bi('کارشناس فروش درخواست را بررسی و تماس می‌گیرد', 'A sales specialist reviews the request and calls you'),
                  bi('در صورت نیاز به چیدمان، واحد فنی تعداد و بار مجاز را محاسبه می‌کند', 'If layout is needed, the technical desk computes count and allowable load'),
                  bi('پیش‌فاکتور با اعتبار مشخص و وضعیت موجودی روز صادر می‌شود', 'A proforma is issued with stated validity and same-day stock')
                ].map((s, i) => (
                  <li key={s} className="flex gap-3 text-[11.5px] leading-6 text-white/45">
                    <span className="display-num inline-flex size-6 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/[0.08] text-[11px] font-bold text-primary">
                      {toPersianDigits(i + 1, lang)}
                    </span>
                    <span>{s}</span>
                  </li>
                ))}
              </ol>
              <div className="mt-5 flex flex-wrap gap-2">
                <Link to="/rfq">
                  <Button size="sm">
                    <ClipboardList size={14} /> {bi('ثبت استعلام قیمت', 'Raise an RFQ')}
                  </Button>
                </Link>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setDone(null);
                    setForm({ name: '', company: '', phone: '', city: '', topic: '', message: '' });
                    prefilled.current = false;
                  }}
                >
                  {bi('ثبت درخواست دیگر', 'Send another request')}
                </Button>
                <Link to="/catalog">
                  <Button size="sm" variant="ghost">
                    {bi('بازگشت به کاتالوگ', 'Back to catalog')} <ArrowLeft size={14} />
                  </Button>
                </Link>
              </div>
              <p className="mt-4 text-[10.5px] leading-6 text-white/25">
                {bi(
                  'این محیط نمایشی است: درخواست در همین مرورگر ذخیره می‌شود و به سرور واقعی فرستاده نمی‌شود. برای تماس واقعی از تلفن یا رایانامهٔ بالا استفاده کنید.',
                  'This is a demo workspace: the request is stored in this browser and not sent to a live server. Use the phone or e-mail above for real contact.'
                )}
              </p>
            </section>
          ) : (
            <form onSubmit={submit} className="surface reveal p-5 sm:p-6" noValidate>
              {/* mode switch */}
              <div className="pill w-full !gap-1 bg-ink-950/50 p-1">
                {(
                  [
                    { key: 'contact' as Mode, icon: Send, label: bi('ثبت درخواست', 'Send a request') },
                    { key: 'callback' as Mode, icon: PhoneCall, label: bi('درخواست تماس ما', 'Ask us to call') }
                  ] satisfies { key: Mode; icon: typeof Send; label: string }[]
                ).map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setMode(m.key)}
                    className={
                      mode === m.key
                        ? 'pill flex-1 justify-center !bg-primary/15 !text-primary'
                        : 'pill flex-1 justify-center !text-white/45 hover:!text-white/75'
                    }
                    aria-pressed={mode === m.key}
                  >
                    <m.icon size={13} /> {m.label}
                  </button>
                ))}
              </div>

              <h2 className="mt-4 text-[16px] font-extrabold tracking-tight">
                {mode === 'callback'
                  ? bi('کارشناس با شما تماس می‌گیرد', 'Our specialist will call you')
                  : bi('فرم درخواست', 'Request form')}
              </h2>
              <p className="mt-1.5 text-[11.5px] leading-6 text-white/40">
                {mode === 'callback'
                  ? bi(
                      'شماره را بگذارید؛ در ساعات کاری با شما تماس می‌گیریم. توضیح اختیاری کمک می‌کند تماس کوتاه‌تر شود.',
                      'Leave your number and we call inside working hours. An optional note makes the call shorter.'
                    )
                  : bi(
                      'هرچه اطلاعات دقیق‌تر باشد، پاسخ کوتاه‌تر است: متراژ دال، فاصلهٔ چیدمان و فهرست اقلام.',
                      'The more precise the detail, the shorter the answer: slab area, jack spacing and the line list.'
                    )}
              </p>

              <div className="mt-4 space-y-3.5">
                <Field label={bi('نام و نام خانوادگی', 'Full name')}>
                  <>
                    <Input
                      value={form.name}
                      onChange={(e) => set('name')(e.target.value)}
                      placeholder={bi('مثلاً مهندس رضایی', 'e.g. Eng. Rezaei')}
                      className={errors.name ? '!border-danger/50' : undefined}
                      autoComplete="name"
                    />
                    <ErrorLine msg={errors.name} />
                  </>
                </Field>

                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field label={bi('شرکت (اختیاری)', 'Company (optional)')}>
                    <Input
                      value={form.company}
                      onChange={(e) => set('company')(e.target.value)}
                      placeholder={bi('نام شرکت یا پیمانکار', 'Company or contractor name')}
                      autoComplete="organization"
                    />
                  </Field>
                  <Field label={bi('موبایل', 'Mobile')}>
                    <>
                      <Input
                        value={form.phone}
                        onChange={(e) => set('phone')(e.target.value)}
                        placeholder="09xxxxxxxxx"
                        dir="ltr"
                        inputMode="tel"
                        className={errors.phone ? '!border-danger/50 text-start' : 'text-start'}
                        autoComplete="tel"
                      />
                      <ErrorLine msg={errors.phone} />
                    </>
                  </Field>
                </div>

                <div className="grid gap-3.5 sm:grid-cols-2">
                  <Field label={bi('شهر تحویل', 'Delivery city')}>
                    <>
                      <Select
                        value={form.city}
                        onChange={(e) => set('city')(e.target.value)}
                        className={errors.city ? '!border-danger/50' : undefined}
                      >
                        <option value="">{bi('انتخاب کنید…', 'Choose…')}</option>
                        {CITIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </Select>
                      <ErrorLine msg={errors.city} />
                    </>
                  </Field>
                  <Field label={bi('موضوع', 'Topic')}>
                    <Select value={form.topic || topics[0]} onChange={(e) => set('topic')(e.target.value)}>
                      {topics.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <Field label={mode === 'callback' ? bi('توضیح کوتاه (اختیاری)', 'Short note (optional)') : bi('شرح درخواست', 'Your request')}>
                  <>
                    <Textarea
                      value={form.message}
                      onChange={(e) => set('message')(e.target.value)}
                      placeholder={
                        mode === 'callback'
                          ? bi('مثلاً: برای تعداد جک سقفی پروژه پرند نیاز به همفکری دارم.', 'e.g. I need advice on jack counts for the Parand slab.')
                          : bi('متراژ دال، فاصلهٔ چیدمان، تعداد طبقات و فهرست اقلام…', 'Slab area, jack spacing, floors and the line list…')
                      }
                      className={errors.message ? '!border-danger/50' : undefined}
                    />
                    <ErrorLine msg={errors.message} />
                  </>
                </Field>

                <p className="text-[10.5px] leading-6 text-white/30">
                  {bi(
                    'با ثبت این فرم، درخواست شما در صف کارشناس فروش قرار می‌گیرد. شماره و متن درخواست فقط برای پیگیری همان پروژه استفاده می‌شود.',
                    'Submitting puts your request in the sales queue. The number and text are used only to follow up on this project.'
                  )}
                </p>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <Button type="submit" className="min-w-[190px]">
                    {mode === 'callback' ? <PhoneCall size={15} /> : <Send size={15} />}
                    {mode === 'callback' ? bi('ثبت درخواست تماس', 'Request the call') : bi('ارسال درخواست', 'Send request')}
                  </Button>
                  <Link to="/rfq" className="text-[11.5px] font-semibold text-primary hover:underline">
                    {bi('می‌خواهم استعلام قیمت ثبت کنم', 'I want to raise a price RFQ')} ←
                  </Link>
                </div>
              </div>
            </form>
          )}

          <div className="surface reveal mt-4 p-5">
            <span className="label">{bi('راه‌های سریع‌تر گرفتن پاسخ', 'Ways to get a faster answer')}</span>
            <ul className="mt-2.5 space-y-2">
              {[
                bi('متراژ دال و فاصلهٔ چیدمان را دقیق بنویسید', 'Give the exact slab area and jack spacing'),
                bi('تعداد هر قلم را با واحد (عدد/ست/مترمربع) بفرستید', 'State each count with its unit (piece/set/m²)'),
                bi('شهر و آدرس تحویل را مشخص کنید تا کرایه درست محاسبه شود', 'Name the delivery city so freight is calculated right'),
                bi('اگر تاریخ بتن‌ریزی نزدیک است، ذکر کنید تا اولویت بگیرد', 'Mention a near pour date so we can prioritise')
              ].map((t) => (
                <li key={t} className="flex gap-2.5 text-[11.5px] leading-6 text-white/45">
                  <Check size={13} className="mt-0.5 shrink-0 text-primary" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link to="/estimator">
                <Button size="sm" variant="outline">
                  {bi('ماشین‌حساب تعداد جک', 'Jack estimator')}
                </Button>
              </Link>
              <Link to="/guides">
                <Button size="sm" variant="steel">
                  {bi('راهنمای فنی', 'Technical guides')} <ArrowLeft size={14} />
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </div>

      <PublicFooter />
    </div>
  );
}
