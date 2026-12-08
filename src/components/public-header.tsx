import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Calculator, ClipboardList, Instagram, Linkedin, Mail, MapPin, Menu, Phone, ShoppingCart, Truck, X } from 'lucide-react';
import gsap from 'gsap';
import { LanguageToggle, Logo } from '@/components/layout';
import { MaharArt } from '@/components/mahar-art';
import { cn } from '@/lib/utils';
import { useMahar } from '@/stores/mahar';
import { CATEGORIES } from '@/data/mahar/catalog';
import { toPersianDigits } from '@/lib/format';

export function PublicHeader() {
  const { i18n } = useTranslation();
  const fa = i18n.language === 'fa';
  const [open, setOpen] = useState(false);
  const [shrunk, setShrunk] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);
  const db = useMahar();
  const cartCount = db.currentUserId ? (db.carts[db.currentUserId] ?? []).reduce((a, i) => a + i.qty, 0) : 0;
  const compareCount = db.currentUserId ? (db.compare[db.currentUserId] ?? []).length : 0;

  const links = [
    { to: '/', label: fa ? 'خانه' : 'Home', end: true },
    { to: '/catalog', label: fa ? 'کاتالوگ' : 'Catalog' },
    { to: '/estimator', label: fa ? 'ماشین‌حساب' : 'Estimator' },
    { to: '/guides', label: fa ? 'راهنمای فنی' : 'Guides' },
    { to: '/about', label: fa ? 'درباره مهار' : 'About' }
  ];
  const menuLinks = [
    ...links,
    { to: '/rfq', label: fa ? 'استعلام قیمت' : 'Request a quote' },
    { to: '/compare', label: fa ? 'مقایسه فنی' : 'Compare' },
    { to: '/contact', label: fa ? 'تماس با ما' : 'Contact' }
  ];

  useEffect(() => {
    const onScroll = () => setShrunk(window.scrollY > 16);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !overlayRef.current) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ctx = gsap.context(() => {
      if (reduce) return;
      gsap.fromTo(overlayRef.current, { opacity: 0 }, { opacity: 1, duration: 0.25, ease: 'power2.out' });
      gsap.fromTo(
        '[data-menu-item]',
        { y: 28, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.5, stagger: 0.055, ease: 'power3.out', delay: 0.05 }
      );
      gsap.fromTo('[data-menu-aside]', { x: 24, opacity: 0 }, { x: 0, opacity: 1, duration: 0.55, delay: 0.2, ease: 'power3.out' });
    }, overlayRef);
    return () => ctx.revert();
  }, [open]);

  return (
    <>
      <header
        className={cn(
          'sticky top-0 z-40 border-b backdrop-blur-xl transition-[height,background-color,border-color] duration-300',
          shrunk ? 'border-white/10 bg-ink-950/90 shadow-lift' : 'border-white/5 bg-ink-900/60'
        )}
      >
        <div
          className={cn(
            'mx-auto flex max-w-[1400px] items-center justify-between gap-3 px-4 transition-[height] duration-300 sm:px-6',
            shrunk ? 'h-14' : 'h-16'
          )}
        >
          <Logo compact={shrunk} />
          <nav className="no-scrollbar hidden min-w-0 items-center gap-1 overflow-x-auto md:flex">
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) =>
                  cn(
                    'shrink-0 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-medium transition',
                    isActive ? 'bg-white/10 text-primary' : 'text-white/55 hover:bg-white/5 hover:text-white'
                  )
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              to="/cart"
              className="relative inline-flex size-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/65 transition hover:border-white/25 hover:text-white"
              aria-label={fa ? 'سبد خرید' : 'Cart'}
            >
              <ShoppingCart size={16} />
              {cartCount > 0 ? (
                <span className="absolute -end-1 -top-1 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-ink-950">
                  {toPersianDigits(cartCount, fa)}
                </span>
              ) : null}
            </Link>
            <Link
              to="/compare"
              className="relative hidden size-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/65 transition hover:border-white/25 hover:text-white sm:inline-flex"
              aria-label={fa ? 'مقایسه' : 'Compare'}
            >
              <Calculator size={16} />
              {compareCount > 0 ? (
                <span className="absolute -end-1 -top-1 flex min-w-4 items-center justify-center rounded-full bg-steel px-1 text-[9px] font-bold text-ink-950">
                  {toPersianDigits(compareCount, fa)}
                </span>
              ) : null}
            </Link>
            <LanguageToggle />
            <Link to="/login" className="btn-base hidden h-9 bg-primary px-3.5 text-xs text-ink-950 hover:bg-primary-hover sm:inline-flex">
              {fa ? 'ورود / ثبت‌نام' : 'Sign in'}
              <ArrowLeft size={14} />
            </Link>
            <button
              onClick={() => setOpen(true)}
              className="inline-flex size-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/60 transition hover:border-white/25 hover:text-white"
              aria-label={fa ? 'منوی اصلی' : 'Main menu'}
              aria-expanded={open}
            >
              <Menu size={18} />
            </button>
          </div>
        </div>
      </header>

      {open ? (
        <div ref={overlayRef} className="fixed inset-0 z-[70] overflow-y-auto bg-ink-950/95 backdrop-blur-2xl" role="dialog" aria-modal="true">
          <div className="mesh pointer-events-none absolute inset-0 opacity-60" />
          <div className="relative mx-auto flex min-h-full max-w-6xl flex-col px-5 py-5 sm:px-8">
            <div className="flex items-center justify-between">
              <Logo />
              <button
                onClick={() => setOpen(false)}
                className="inline-flex size-11 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-white/70 transition hover:text-white"
                aria-label={fa ? 'بستن منو' : 'Close menu'}
              >
                <X size={20} />
              </button>
            </div>

            <div className="mt-10 grid flex-1 gap-10 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.6fr)]">
              <nav className="flex flex-col">
                {menuLinks.map((link, index) => (
                  <Link
                    key={link.to}
                    data-menu-item
                    to={link.to}
                    onClick={() => setOpen(false)}
                    className="group flex items-center gap-4 border-b border-white/5 py-4 text-3xl font-extrabold tracking-tight text-white/75 transition hover:text-primary sm:py-5 sm:text-4xl"
                  >
                    <span className="text-xs font-mono text-white/25">{String(index + 1).padStart(2, '0')}</span>
                    {link.label}
                  </Link>
                ))}
              </nav>

              <aside data-menu-aside className="flex flex-col gap-4 self-start rounded-3xl border border-white/10 bg-white/[0.03] p-5">
                <p className="text-xs font-semibold text-white/40">
                  {fa ? 'دسته‌های تجهیزات' : 'Equipment families'}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {CATEGORIES.map((c) => (
                    <Link
                      key={c.id}
                      to={`/catalog?cat=${c.id}`}
                      onClick={() => setOpen(false)}
                      className="surface-soft flex flex-col gap-1 p-2 transition hover:border-primary/40"
                    >
                      <MaharArt code={c.code} kind="jack" showLabels={false} className="h-12 w-full opacity-80" />
                      <span className="text-[11px] font-semibold text-white/75">{c.nameFa}</span>
                    </Link>
                  ))}
                </div>
                <Link
                  to="/rfq"
                  onClick={() => setOpen(false)}
                  className="btn-base h-12 justify-center bg-primary text-sm text-ink-950 hover:bg-primary-hover"
                >
                  <ClipboardList size={17} /> {fa ? 'ثبت استعلام قیمت' : 'Request a quote'}
                </Link>
                <div className="space-y-1.5 text-[11px] leading-6 text-white/40">
                  <p className="flex items-center gap-1.5">
                    <MapPin size={13} /> {fa ? 'پرند، شهرک صنعتی — فاز ۷' : 'Parand Industrial City, phase 7'}
                  </p>
                  <p className="flex items-center gap-1.5" dir="ltr">
                    <Phone size={13} /> 021-9100 2244
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Truck size={13} /> {fa ? 'شنبه تا پنجشنبه، ۷ تا ۱۷' : 'Sat–Thu, 7:00–17:00'}
                  </p>
                </div>
              </aside>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

export function PublicFooter() {
  const { i18n } = useTranslation();
  const fa = i18n.language === 'fa';
  const db = useMahar((s) => s.settings);
  return (
    <footer className="relative overflow-hidden border-t border-white/10 bg-ink-950/70">
      <div className="mx-auto grid max-w-[1400px] gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="space-y-4">
          <Logo />
          <p className="max-w-sm text-[12px] leading-7 text-white/45">
            {fa
              ? 'مهار بازار تخصصی تجهیزات قالب‌بندی سقف، شمع فلزی، داربست، سرجک و اتصالات است. استعلام قیمت، مقایسهٔ فنی و سفارش مستقیم برای پیمانکاران ساختمانی.'
              : 'MAHAR is the specialist marketplace for slab formwork, props, scaffolding, levelers and fittings — quoting, technical comparison and ordering for contractors.'}
          </p>
          <div className="flex items-center gap-2">
            <a
              href={db.instagram}
              target="_blank"
              rel="noreferrer"
              className="inline-flex size-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/55 transition hover:border-primary/40 hover:text-primary"
              aria-label="Instagram"
            >
              <Instagram size={16} />
            </a>
            <a
              href={db.linkedin}
              target="_blank"
              rel="noreferrer"
              className="inline-flex size-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/55 transition hover:border-primary/40 hover:text-primary"
              aria-label="LinkedIn"
            >
              <Linkedin size={16} />
            </a>
          </div>
        </div>

        <div>
          <p className="eyebrow mb-3 text-white/30">{fa ? 'تجهیزات' : 'Equipment'}</p>
          <ul className="space-y-2 text-[12px] text-white/50">
            {CATEGORIES.map((c) => (
              <li key={c.id}>
                <Link to={`/catalog?cat=${c.id}`} className="transition hover:text-primary">
                  {c.nameFa}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className="eyebrow mb-3 text-white/30">{fa ? 'خدمات مهار' : 'Services'}</p>
          <ul className="space-y-2 text-[12px] text-white/50">
            <li>
              <Link to="/rfq" className="transition hover:text-primary">
                {fa ? 'استعلام قیمت پروژه' : 'Project RFQ'}
              </Link>
            </li>
            <li>
              <Link to="/estimator" className="transition hover:text-primary">
                {fa ? 'ماشین‌حساب تعداد جک' : 'Jack estimator'}
              </Link>
            </li>
            <li>
              <Link to="/compare" className="transition hover:text-primary">
                {fa ? 'مقایسهٔ فنی مدل‌ها' : 'Technical comparison'}
              </Link>
            </li>
            <li>
              <Link to="/guides" className="transition hover:text-primary">
                {fa ? 'راهنمای انتخاب و اجرا' : 'Selection guides'}
              </Link>
            </li>
            <li>
              <Link to="/contact" className="transition hover:text-primary">
                {fa ? 'مشاورهٔ فنی رایگان' : 'Free technical advice'}
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <p className="eyebrow mb-3 text-white/30">{fa ? 'تماس' : 'Contact'}</p>
          <ul className="space-y-2.5 text-[12px] text-white/50">
            <li className="flex items-start gap-2">
              <MapPin size={14} className="mt-0.5 shrink-0 text-primary/70" />
              {db.address}
            </li>
            <li className="flex items-center gap-2" dir="ltr">
              <Phone size={14} className="shrink-0 text-primary/70" />
              {db.phone}
            </li>
            <li className="flex items-center gap-2" dir="ltr">
              <Mail size={14} className="shrink-0 text-primary/70" />
              {db.email}
            </li>
            <li className="flex items-center gap-2">
              <Truck size={14} className="shrink-0 text-primary/70" />
              {db.workingHours}
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-white/5">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-2 px-4 py-5 text-[10.5px] text-white/30 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>© {toPersianDigits(1404, fa)} MAHAR — {fa ? 'تمامی حقوق محفوظ است.' : 'All rights reserved.'}</p>
          <p>
            {fa ? `ثبت سفارش از طریق پنل خریدار · پشتیبانی فنی ${db.responseSlaHours} ساعت` : `Buyer panel ordering · ${db.responseSlaHours}h technical SLA`}
          </p>
        </div>
      </div>
    </footer>
  );
}
