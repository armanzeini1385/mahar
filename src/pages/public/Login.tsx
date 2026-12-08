/**
 * MAHAR sign-in.
 * The demo store resolves an account by e-mail only, so the form says exactly
 * that instead of pretending a password check happens. Every account shown here
 * comes from db.users; entering one is always a store action.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Boxes,
  Check,
  ClipboardList,
  FileText,
  LogIn,
  Mail,
  Moon,
  Lock,
  Sparkles,
  Sun,
  Truck,
  UserRound,
  Users
} from 'lucide-react';
import { LanguageToggle } from '@/components/layout';
import { BRAND_TAGLINE_FA, BrandLockup } from '@/components/brand';
import { Avatar, Badge, Button, Drawer, EmptyState } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { activeProducts, currentUser, isStaff, ROLE_LABEL_FA, roleHome } from '@/lib/mahar';
import { formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';
import type { User } from '@/types/mahar';

const safeNext = (raw: string | null): string | null =>
  raw && raw.startsWith('/') && !raw.startsWith('//') && !raw.includes('://') ? raw : null;

export default function Login() {
  const bi = useBi();
  const locale = useLocale();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const db = useMahar();
  const login = useMahar((s) => s.login);
  const loginAs = useMahar((s) => s.loginAs);
  const logout = useMahar((s) => s.logout);
  const toggleTheme = useMahar((s) => s.toggleTheme);
  const mode = useMahar((s) => s.theme.mode);
  const toast = useUi((s) => s.toast);

  const me = currentUser(db);
  const staff = useMemo(() => db.users.filter((u) => isStaff(u.role)), [db.users]);
  const buyers = useMemo(() => db.users.filter((u) => u.role === 'buyer'), [db.users]);
  const quickPicks = useMemo(() => {
    const picks: User[] = [];
    const buyer = buyers[0];
    const tech = staff.find((u) => u.role === 'technical') ?? staff[0];
    const sales = staff.find((u) => u.role === 'sales');
    if (buyer) picks.push(buyer);
    if (sales) picks.push(sales);
    if (tech) picks.push(tech);
    return picks.slice(0, 3);
  }, [buyers, staff]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [accountsOpen, setAccountsOpen] = useState(false);
  const timer = useRef<number | null>(null);

  /* AuthLayout paints the theme class from the legacy provider; keep this page's
     own toggle honest by applying the persisted mode directly. */
  useEffect(() => {
    document.documentElement.classList.toggle('light', mode === 'light');
  }, [mode]);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    []
  );

  const go = (user: User) => {
    const next = safeNext(params.get('next'));
    navigate(next ?? roleHome(user.role), { replace: true });
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const value = email.trim();
    if (!value) {
      setError(bi('نشانی ایمیل را وارد کنید.', 'Enter your e-mail address.'));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError(bi('قالب ایمیل معتبر نیست؛ نمونه: n.ahmadi@mahar.example', 'That is not a valid address — e.g. n.ahmadi@mahar.example'));
      return;
    }
    const known = db.users.find((u) => u.email.toLowerCase() === value.toLowerCase());
    if (!known) {
      setError(
        bi(
          `حسابی با «${value}» در این محیط ثبت نشده است. یکی از حساب‌های نمونه را انتخاب کنید یا ایمیل را دقیق وارد کنید.`,
          `No account matches “${value}” in this environment. Pick a sample account or retype the address exactly.`
        )
      );
      return;
    }
    if (known.status === 'suspended') {
      setError(
        bi(
          `حساب «${known.nameFa}» موقتاً غیرفعال شده است؛ برای آزادسازی با پشتیبانی تماس بگیرید.`,
          `The account “${known.nameEn}” is suspended — contact support to restore it.`
        )
      );
      return;
    }
    setError(null);
    setPending(true);
    timer.current = window.setTimeout(() => {
      const user = login(value);
      setPending(false);
      if (!user) {
        setError(bi('ورود انجام نشد؛ حساب در دسترس نیست.', 'Sign-in failed — the account is not available.'));
        return;
      }
      toast(bi(`خوش آمدید، ${user.nameFa}`, `Welcome back, ${user.nameEn}`), 'success');
      go(user);
    }, 320);
  };

  const enterAs = (user: User) => {
    loginAs(user.id);
    setAccountsOpen(false);
    toast(bi(`وارد شدید به‌عنوان ${ROLE_LABEL_FA[user.role]}`, `Signed in as ${ROLE_LABEL_FA[user.role]}`), 'success');
    go(user);
  };

  const valueProps = [
    {
      icon: Boxes,
      title: bi('موجودی واقعی انبار', 'Live warehouse stock'),
      body: bi(
        'وضعیت هر قلم — موجود، قابل تأمین، استعلامی یا سفارشی — با زمان تقریبی تأمین.',
        'Each line is in stock, obtainable, quote-only or made to order, with an estimated lead time.'
      )
    },
    {
      icon: FileText,
      title: bi('برگهٔ فنی پیش از قیمت', 'Datasheet before price'),
      body: bi(
        'بار مجاز، بازهٔ ارتفاع، وزن و محدودیت‌ها ثبت شده تا مقایسه عددی باشد.',
        'Allowable load, height range, weight and limits are recorded so comparison is numeric.'
      )
    },
    {
      icon: ClipboardList,
      title: bi('یک استعلام برای کل پروژه', 'One request per project'),
      body: bi(
        'فهرست اقلام را یک‌جا بفرستید؛ پیش‌فاکتور، شرایط حمل و زمان‌بندی در یک سند.',
        'Send the whole bill of materials; the proforma, delivery terms and schedule return as one document.'
      )
    }
  ];

  const stats = [
    { k: bi('قلم فعال در کاتالوگ', 'Active catalog lines'), v: formatNumber(activeProducts(db).length, locale) },
    { k: bi('راهنمای فنی منتشرشده', 'Published guides'), v: formatNumber(db.guides.filter((g) => g.status === 'published').length, locale) },
    { k: bi('ساعت، پاسخ استعلام', 'Hours to answer an RFQ'), v: formatNumber(db.settings.responseSlaHours, locale) }
  ];

  return (
    <div className="grid w-full gap-4 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
      {/* ── brand panel ── */}
      <section className="surface relative hidden flex-col justify-between overflow-hidden p-6 lg:flex">
        <div className="mesh pointer-events-none absolute inset-0 opacity-70" />
        <div className="grid-bg pointer-events-none absolute inset-0 opacity-40 [mask-image:radial-gradient(ellipse_at_30%_0%,black,transparent_75%)]" />
        <div className="pointer-events-none absolute -end-14 -bottom-16 h-52 w-52 rounded-full bg-[radial-gradient(circle,rgb(var(--primary)/0.13),transparent_65%)]" />

        <div className="relative">
          <BrandLockup height={42} />
          <span className="eyebrow mt-6 block text-primary/70">MAHAR · B2B FORMWORK SUPPLY</span>
          <h2 className="mt-3 text-[1.6rem] font-extrabold leading-9 tracking-tight">
            {bi('تأمین تجهیزات قالب‌بندی،', 'Formwork supply,')}
            <br />
            {bi('بر پایهٔ عدد و موجودی.', 'built on numbers.')}
          </h2>
          <p className="mt-3 text-[12.5px] leading-7 text-white/45">
            {bi(BRAND_TAGLINE_FA, 'Specialist supply for contractors and site engineers.')} · {db.settings.city}
          </p>
        </div>

        <ul className="relative mt-7 space-y-3.5">
          {valueProps.map((item) => (
            <li key={item.title} className="flex gap-3">
              <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/[0.08] text-primary">
                <item.icon size={16} />
              </span>
              <span>
                <p className="text-[13px] font-bold">{item.title}</p>
                <p className="mt-0.5 text-[11.5px] leading-6 text-white/40">{item.body}</p>
              </span>
            </li>
          ))}
        </ul>

        <dl className="relative mt-7 grid grid-cols-3 gap-2 border-t border-white/[0.07] pt-5">
          {stats.map((s) => (
            <div key={s.k}>
              <dt className="display-num text-lg font-extrabold text-primary">{s.v}</dt>
              <dd className="mt-0.5 text-[10px] leading-5 text-white/35">{s.k}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* ── form panel ── */}
      <section className="animate-rise surface p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="chip border-primary/20 bg-primary/[0.06] text-primary">
              <Sparkles size={12} /> {bi('محیط نمایشی', 'Demo environment')}
            </span>
            <h1 className="mt-3.5 text-2xl font-extrabold tracking-tight">
              {bi('ورود به فضای کاری مهار', 'Enter the MAHAR workspace')}
            </h1>
            <p className="mt-1.5 text-[12.5px] leading-6 text-white/45">
              {bi(
                'خریداران به پنل سفارش و استعلام می‌روند؛ نقش‌های تیم به کنسول عملیات.',
                'Buyers land on the ordering panel; team roles land on the operations console.'
              )}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button onClick={toggleTheme} className="icon-btn size-9" aria-label={bi('تغییر پوسته', 'Toggle theme')} title={bi('تغییر پوسته', 'Toggle theme')}>
              {mode === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <LanguageToggle className="hidden sm:inline-flex" />
          </div>
        </div>

        {/* already signed in */}
        {me ? (
          <div className="surface-soft mt-5 flex flex-wrap items-center justify-between gap-3 p-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar name={me.nameFa} size={40} />
              <div className="min-w-0">
                <p className="truncate text-[13px] font-bold">{locale === 'fa' ? me.nameFa : me.nameEn}</p>
                <p className="truncate text-[11px] text-white/40">
                  {ROLE_LABEL_FA[me.role]} · {me.email}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={() => go(me)}>
                {bi('ورود به پنل', 'Open my panel')} <ArrowLeft size={14} />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  logout();
                  toast(bi('از حساب خارج شدید', 'Signed out'), 'info');
                }}
              >
                {bi('خروج', 'Sign out')}
              </Button>
            </div>
          </div>
        ) : null}

        <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
          <label className="block">
            <span className="label">{bi('ایمیل سازمانی', 'Work e-mail')}</span>
            <div className="relative">
              <Mail size={15} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-white/30" />
              <input
                type="email"
                inputMode="email"
                autoComplete="username"
                dir="ltr"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="n.ahmadi@mahar.example"
                className="input ps-10 text-start"
                aria-invalid={error ? 'true' : 'false'}
              />
            </div>
          </label>

          <label className="block">
            <span className="label">{bi('گذرواژه', 'Password')}</span>
            <div className="relative">
              <Lock size={15} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-white/30" />
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="••••••••"
                className="input ps-10 text-start"
              />
            </div>
          </label>

          {error ? (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-danger/25 bg-danger/[0.07] px-3.5 py-2.5 text-[11.5px] leading-6 text-danger"
            >
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              {error}
            </p>
          ) : null}

          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-2.5 text-[11px] leading-6 text-white/40">
            {bi(
              'محیط نمایشی: احراز هویت با ایمیل ثبت‌شده انجام می‌شود و گذرواژه پذیرفته می‌شود اما بررسی نمی‌شود. داده‌ها فقط روی همین مرورگر ذخیره می‌شوند.',
              'Demo environment: authentication resolves the registered e-mail; the password field is accepted but never checked. Data stays in this browser.'
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" size="lg" className="min-w-[12rem]" disabled={pending}>
              {pending ? <LoaderIcon /> : <LogIn size={17} />}
              {pending ? bi('در حال بررسی…', 'Checking…') : bi('ورود', 'Sign in')}
            </Button>
            <Button type="button" size="lg" variant="outline" onClick={() => setAccountsOpen(true)}>
              <Users size={16} /> {bi('حساب‌های نمونه', 'Sample accounts')}
            </Button>
          </div>
        </form>

        {/* quick picks — real records, one click */}
        <div className="mt-6 border-t border-white/[0.07] pt-5">
          <p className="eyebrow mb-3 text-white/30">{bi('ورود سریع با حساب‌های نمونه', 'Quick demo sign-in')}</p>
          {quickPicks.length ? (
            <div className="grid gap-2 sm:grid-cols-3">
              {quickPicks.map((u) => (
                <button
                  key={u.id}
                  onClick={() => enterAs(u)}
                  className="surface-soft surface-lift group flex items-center gap-2.5 p-2.5 text-start"
                >
                  <Avatar name={u.nameFa} size={34} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] font-bold">{locale === 'fa' ? u.nameFa : u.nameEn}</span>
                    <span className="block truncate text-[10.5px] text-white/40">{ROLE_LABEL_FA[u.role]}</span>
                  </span>
                  <ArrowLeft size={14} className="shrink-0 text-white/25 transition group-hover:text-primary" />
                </button>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<UserRound size={18} />}
              title={bi('حساب نمونه‌ای در دسترس نیست', 'No sample account available')}
              description={bi('دادهٔ نمونه را از تنظیمات پلتفرم بازنشانی کنید.', 'Reset the demo data from platform settings.')}
            />
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[11.5px]">
            <Link to="/contact" className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline">
              <Truck size={13} /> {bi('مشکلی دارید؟ با ما تماس بگیرید', 'Need help? Talk to us')}
            </Link>
            <Link to="/" className="text-white/40 transition hover:text-white">
              {bi('بازگشت به بازار', 'Back to the marketplace')} ←
            </Link>
          </div>
        </div>
      </section>

      {/* ── demo account drawer ── */}
      <Drawer open={accountsOpen} onClose={() => setAccountsOpen(false)} title={bi('حساب‌های نمونهٔ مهار', 'MAHAR sample accounts')}>
        <p className="text-[11.5px] leading-6 text-white/45">
          {bi(
            'با یک کلیک وارد شوید. تیم به کنسول عملیات و خریدار به پنل سفارش می‌رسد.',
            'One click signs you in. Team roles open the operations console, buyers open the ordering panel.'
          )}
        </p>

        <div className="mt-4 space-y-5">
          <AccountGroup title={bi('تیم مهار — کنسول عملیات', 'MAHAR team — operations console')} users={staff} onPick={enterAs} />
          <div className="divider" />
          <AccountGroup title={bi('خریداران — پنل سفارش', 'Buyers — ordering panel')} users={buyers} onPick={enterAs} />
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setAccountsOpen(false)}>
            {bi('بستن', 'Close')}
          </Button>
          <Link to="/contact" onClick={() => setAccountsOpen(false)}>
            <Button variant="ghost" size="sm">
              {bi('درخواست حساب', 'Request an account')}
            </Button>
          </Link>
        </div>
      </Drawer>
    </div>
  );
}

function AccountGroup({ title, users, onPick }: { title: string; users: User[]; onPick: (u: User) => void }) {
  const bi = useBi();
  const locale = useLocale();
  return (
    <div>
      <p className="eyebrow mb-2.5 flex items-center gap-2 text-white/30">
        {title}
        <span className="rounded-full bg-white/5 px-1.5 text-[10px] text-white/45">{formatNumber(users.length, locale)}</span>
      </p>
      {users.length ? (
        <div className="space-y-2">
          {users.map((u) => (
            <button
              key={u.id}
              onClick={() => onPick(u)}
              className="surface-soft surface-lift group flex w-full items-center gap-3 p-3 text-start"
            >
              <Avatar name={u.nameFa} size={38} />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-[12.5px] font-bold">{locale === 'fa' ? u.nameFa : u.nameEn}</span>
                  <Badge tone={isStaff(u.role) ? 'steel' : 'primary'}>{ROLE_LABEL_FA[u.role]}</Badge>
                  {u.status !== 'active' ? (
                    <Badge tone="warning">{u.status === 'suspended' ? bi('معلق', 'Suspended') : bi('دعوت‌شده', 'Invited')}</Badge>
                  ) : null}
                </span>
                <span className="mt-0.5 block truncate text-[10.5px] text-white/40" dir="ltr">
                  {u.email}
                </span>
                <span className="mt-1 block truncate text-[10.5px] text-white/30">{locale === 'fa' ? u.titleFa : u.titleEn}</span>
              </span>
              <Check size={15} className="shrink-0 text-white/20 transition group-hover:text-primary" />
            </button>
          ))}
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-white/10 px-3.5 py-4 text-[11.5px] text-white/35">
          {bi('حسابی در این گروه نیست.', 'No accounts in this group.')}
        </p>
      )}
    </div>
  );
}

function LoaderIcon() {
  return <span className="inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />;
}
