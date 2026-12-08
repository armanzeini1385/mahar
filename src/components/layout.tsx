import { useMemo, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BarChart3,
  Bell,
  Bot,
  Building2,
  Calculator,
  ClipboardList,
  LayoutDashboard,
  ChevronDown,
  CreditCard,
  FileText,
  Gauge,
  Heart,
  Headset,
  Languages,
  LogOut,
  Menu,
  Newspaper,
  Package,
  Palette,
  Plus,
  Scale,
  Search,
  Server,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Boxes,
  Truck,
  UserRound,
  Users,
  Wallet,
  X
} from 'lucide-react';
import type { Capability, Role, User } from '@/types/mahar';
import { useMahar } from '@/stores/mahar';
import { can, currentUser, OPS_PAGE_CAPS, opsCap, ROLE_LABEL_FA, roleHome, staffHome } from '@/lib/mahar';
import { cn, relativeTime } from '@/lib/utils';
import { switchLanguage, currentLanguage } from '@/i18n';
import { Avatar, Button, StatusDot } from '@/components/ui';
import { useUi } from '@/stores/ui';
import { toPersianDigits } from '@/lib/format';
import { ThemeToggle } from '@/components/theme-provider';
import { BrandMark, BrandWordmark } from '@/components/brand';

export { roleHome };

interface NavItem {
  to: string;
  fa: string;
  en: string;
  icon: React.ReactNode;
  end?: boolean;
  cap?: Capability;
}

interface NavGroup {
  titleFa: string;
  titleEn: string;
  items: NavItem[];
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="group flex shrink-0 items-center gap-2.5 transition hover:opacity-90" aria-label="MAHAR">
      <BrandMark height={compact ? 34 : 40} className="transition group-hover:scale-[1.03]" />
      {!compact ? <BrandWordmark /> : null}
    </Link>
  );
}

export function LanguageToggle({ className }: { className?: string }) {
  const lang = currentLanguage();
  return (
    <button
      onClick={() => switchLanguage(lang === 'fa' ? 'en' : 'fa')}
      className={cn(
        'inline-flex h-9 items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 text-[11px] font-semibold text-white/60 transition hover:border-white/25 hover:text-white active:scale-95',
        className
      )}
      aria-label="language"
    >
      <Languages size={13} className="hidden sm:block" />
      <span className={lang === 'fa' ? 'text-primary' : undefined}>فا</span>
      <span className="text-white/20">/</span>
      <span className={lang === 'en' ? 'text-primary' : undefined}>EN</span>
    </button>
  );
}

export function NotificationButton() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'en' ? 'en' : 'fa';
  const db = useMahar();
  const me = currentUser(db);
  const [open, setOpen] = useState(false);
  const items = me ? db.notifications.filter((n) => n.userId === me.id) : [];
  const unread = items.filter((n) => !n.read).length;

  return (
    <div className="static sm:relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="relative inline-flex size-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-white/65 transition hover:border-white/25 hover:text-white active:scale-95"
        aria-label={t('common.notifications')}
        aria-expanded={open}
      >
        <Bell size={17} />
        {unread > 0 ? (
          <span className="absolute end-1.5 top-1.5 flex min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[9px] font-bold text-white ring-2 ring-ink-900">
            {toPersianDigits(unread, lang)}
          </span>
        ) : null}
      </button>
      {open ? (
        <>
          <div className="pop-backdrop fixed inset-0 z-[70]" onClick={() => setOpen(false)} />
          <div className="pop-panel fixed inset-x-3 top-[4.5rem] z-[75] overflow-hidden sm:absolute sm:inset-x-auto sm:end-0 sm:top-full sm:mt-2.5 sm:w-[22rem]">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3.5">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold">{t('common.notifications')}</span>
                {unread > 0 ? (
                  <span className="rounded-full bg-danger/15 px-2 py-0.5 text-[10px] font-bold text-danger">
                    {toPersianDigits(unread, lang)}
                  </span>
                ) : null}
              </div>
              {me ? (
                <button
                  onClick={() => useMahar.getState().markAllNotificationsRead(me.id)}
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  {t('common.markAllRead')}
                </button>
              ) : null}
            </div>
            <div className="max-h-[min(24rem,60vh)] overflow-y-auto">
              {items.length === 0 ? (
                <p className="px-4 py-10 text-center text-xs text-white/40">{t('common.noNotifications')}</p>
              ) : (
                items.slice(0, 12).map((n) => (
                  <Link
                    key={n.id}
                    to={n.link}
                    onClick={() => {
                      useMahar.getState().markNotificationRead(n.id);
                      setOpen(false);
                    }}
                    className={cn(
                      'flex w-full gap-3 border-b border-white/5 px-4 py-3 text-start transition last:border-0 hover:bg-white/[0.04]',
                      !n.read && 'bg-primary/[0.05]'
                    )}
                  >
                    <span
                      className={cn(
                        'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                        n.read ? 'bg-white/15' : n.tone === 'danger' ? 'bg-danger' : n.tone === 'warning' ? 'bg-warning' : n.tone === 'success' ? 'bg-success' : 'bg-primary'
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold text-white/85">{n.titleFa}</span>
                      <span className="mt-0.5 line-clamp-2 block text-[11px] leading-5 text-white/45">{n.bodyFa}</span>
                      <span className="mt-1 block text-[10px] text-white/25">{relativeTime(n.at, lang)}</span>
                    </span>
                  </Link>
                ))
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

export function PublicLayout() {
  return <div className="min-h-screen bg-ink-900">{<Outlet />}</div>;
}

/* ── Navigation model ─────────────────────────────────────────────── */

const buyerNav: NavGroup[] = [
  {
    titleFa: 'فضای خریدار',
    titleEn: 'Buyer space',
    items: [
      { to: '/app', fa: 'داشبورد', en: 'Dashboard', icon: <LayoutDashboard size={18} />, end: true },
      { to: '/catalog', fa: 'کاتالوگ تجهیزات', en: 'Catalog', icon: <Package size={18} /> },
      { to: '/estimator', fa: 'ماشین‌حساب جک', en: 'Jack estimator', icon: <Calculator size={18} /> },
      { to: '/rfq', fa: 'استعلام قیمت', en: 'Request a quote', icon: <ClipboardList size={18} /> },
      { to: '/cart', fa: 'سبد خرید', en: 'Cart', icon: <ShoppingCart size={18} /> },
      { to: '/compare', fa: 'مقایسه فنی', en: 'Compare', icon: <Scale size={18} /> },
      { to: '/app/favourites', fa: 'علاقه‌مندی‌ها', en: 'Saved', icon: <Heart size={18} /> }
    ]
  },
  {
    titleFa: 'سفارش‌ها',
    titleEn: 'Orders',
    items: [
      { to: '/app/orders', fa: 'پیگیری سفارش', en: 'Orders', icon: <Truck size={18} /> },
      { to: '/app/rfq', fa: 'استعلام‌های من', en: 'My requests', icon: <FileText size={18} /> },
      { to: '/app/invoices', fa: 'فاکتورها', en: 'Invoices', icon: <CreditCard size={18} /> },
      { to: '/app/credit', fa: 'اعتبار تجاری', en: 'Trade credit', icon: <Wallet size={18} /> }
    ]
  },
  {
    titleFa: 'حساب کاربری',
    titleEn: 'Account',
    items: [
      { to: '/app/addresses', fa: 'آدرس‌های کارگاه', en: 'Addresses', icon: <Building2 size={18} /> },
      { to: '/app/support', fa: 'پشتیبانی', en: 'Support', icon: <Headset size={18} /> },
      { to: '/guides', fa: 'راهنمای فنی', en: 'Technical guides', icon: <Newspaper size={18} /> },
      { to: '/app/profile', fa: 'پروفایل شرکت', en: 'Company profile', icon: <UserRound size={18} /> },
      { to: '/app/settings', fa: 'تنظیمات', en: 'Settings', icon: <Settings size={18} /> }
    ]
  }
];

const opsNav: NavGroup[] = [
  {
    titleFa: 'عملیات بازار',
    titleEn: 'Market operations',
    items: [
      { to: '/ops', fa: 'فرمان عملیات', en: 'Command center', icon: <Gauge size={18} />, end: true, cap: OPS_PAGE_CAPS['/ops'] },
      { to: '/ops/rfq', fa: 'استعلام‌ها', en: 'RFQ inbox', icon: <ClipboardList size={18} />, cap: OPS_PAGE_CAPS['/ops/rfq'] },
      { to: '/ops/orders', fa: 'سفارش‌ها', en: 'Orders', icon: <Truck size={18} />, cap: OPS_PAGE_CAPS['/ops/orders'] },
      { to: '/ops/products', fa: 'کاتالوگ', en: 'Catalog', icon: <Package size={18} />, cap: OPS_PAGE_CAPS['/ops/products'] },
      { to: '/ops/stock', fa: 'انبار و موجودی', en: 'Warehouse', icon: <Boxes size={18} />, cap: OPS_PAGE_CAPS['/ops/stock'] },
      { to: '/ops/customers', fa: 'مشتریان', en: 'Customers', icon: <Building2 size={18} />, cap: OPS_PAGE_CAPS['/ops/customers'] },
      { to: '/ops/crm', fa: 'سرنخ‌ها', en: 'Leads', icon: <Sparkles size={18} />, cap: OPS_PAGE_CAPS['/ops/crm'] }
    ]
  },
  {
    titleFa: 'مالی و خدمات',
    titleEn: 'Finance & service',
    items: [
      { to: '/ops/finance', fa: 'فاکتور و اعتبار', en: 'Invoices & credit', icon: <Wallet size={18} />, cap: OPS_PAGE_CAPS['/ops/finance'] },
      { to: '/ops/support', fa: 'تیکت‌ها', en: 'Tickets', icon: <Headset size={18} />, cap: OPS_PAGE_CAPS['/ops/support'] },
      { to: '/ops/content', fa: 'محتوا و راهنما', en: 'Content', icon: <Newspaper size={18} />, cap: OPS_PAGE_CAPS['/ops/content'] }
    ]
  },
  {
    titleFa: 'پلتفرم',
    titleEn: 'Platform',
    items: [
      { to: '/ops/analytics', fa: 'تحلیل و گزارش', en: 'Analytics', icon: <BarChart3 size={18} />, cap: OPS_PAGE_CAPS['/ops/analytics'] },
      { to: '/ops/automation', fa: 'خودکارسازی', en: 'Automation', icon: <Server size={18} />, cap: OPS_PAGE_CAPS['/ops/automation'] },
      { to: '/ops/ai', fa: 'مرکز هوش مصنوعی', en: 'AI center', icon: <Bot size={18} />, cap: OPS_PAGE_CAPS['/ops/ai'] },
      { to: '/ops/team', fa: 'تیم و نقش‌ها', en: 'Team & roles', icon: <Users size={18} />, cap: OPS_PAGE_CAPS['/ops/team'] },
      { to: '/ops/audit', fa: 'گزارش فعالیت', en: 'Audit log', icon: <ShieldCheck size={18} />, cap: OPS_PAGE_CAPS['/ops/audit'] },
      { to: '/ops/settings', fa: 'تنظیمات پلتفرم', en: 'Platform settings', icon: <Settings size={18} />, cap: OPS_PAGE_CAPS['/ops/settings'] },
      { to: '/ops/theme', fa: 'استودیوی هویت', en: 'Identity studio', icon: <Palette size={18} />, cap: OPS_PAGE_CAPS['/ops/theme'] }
    ]
  }
];

function visibleGroups(groups: NavGroup[], role: Role | undefined): NavGroup[] {
  return groups
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.cap || can(role, i.cap)) }))
    .filter((g) => g.items.length > 0);
}

function SidebarNav({ groups, onNavigate }: { groups: NavGroup[]; onNavigate?: () => void }) {
  const lang = currentLanguage();
  return (
    <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-3">
      {groups.map((group) => (
        <div key={group.titleFa} className="space-y-0.5">
          <p className="eyebrow px-3 pb-1 pt-2 text-white/25">{lang === 'en' ? group.titleEn : group.titleFa}</p>
          {group.items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition duration-200',
                  isActive
                    ? 'bg-primary/10 text-primary shadow-[inset_0_0_0_1px_rgb(var(--primary)/0.2)]'
                    : 'text-white/50 hover:bg-white/[0.05] hover:text-white'
                )
              }
            >
              <span className="opacity-80 transition group-hover:opacity-100">{item.icon}</span>
              <span className="truncate">{lang === 'en' ? item.en : item.fa}</span>
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  );
}

function UserMenu() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const db = useMahar();
  const me = currentUser(db);
  const logout = useMahar((s) => s.logout);
  const resetDemo = useMahar((s) => s.resetDemo);
  const toast = useUi((s) => s.toast);
  const [open, setOpen] = useState(false);
  if (!me) return null;
  const lang = i18n.language === 'en' ? 'en' : 'fa';
  const roleLabel = ROLE_LABEL_FA[me.role];
  const settingsPath = me.role === 'buyer' ? '/app/settings' : '/ops/settings';

  return (
    <div className="static sm:relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] py-1 pe-1.5 ps-1 transition hover:border-white/25 active:scale-[0.98]"
        aria-expanded={open}
        aria-label={me.nameFa}
      >
        <Avatar name={me.nameFa} size={32} />
        <span className="hidden text-start sm:block">
          <span className="block max-w-[9rem] truncate text-[11px] font-semibold leading-4">
            {lang === 'en' ? me.nameEn : me.nameFa}
          </span>
          <span className="block text-[9px] leading-3 text-white/35">{roleLabel}</span>
        </span>
        <ChevronDown size={14} className="hidden text-white/30 sm:block" />
      </button>
      {open ? (
        <>
          <div className="pop-backdrop fixed inset-0 z-[70]" onClick={() => setOpen(false)} />
          <div className="pop-panel fixed inset-x-3 top-[4.5rem] z-[75] overflow-hidden p-1.5 sm:absolute sm:inset-x-auto sm:end-0 sm:top-full sm:mt-2.5 sm:w-64">
            <div className="flex items-center gap-3 rounded-xl px-2.5 py-2.5">
              <Avatar name={me.nameFa} size={38} />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold">{lang === 'en' ? me.nameEn : me.nameFa}</p>
                <p className="truncate text-[10px] text-white/35">{me.email}</p>
              </div>
            </div>
            <div className="divider my-1" />
            <Link
              to={settingsPath}
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs text-white/65 transition hover:bg-white/5 hover:text-white"
            >
              <Settings size={15} /> {t('nav.settings')}
            </Link>
            {me.role === 'buyer' ? (
              <Link
                to="/app/credit"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs text-white/65 transition hover:bg-white/5 hover:text-white"
              >
                <Wallet size={15} /> {lang === 'en' ? 'Trade credit' : 'اعتبار تجاری'}
              </Link>
            ) : (
              <Link
                to="/ops/audit"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs text-white/65 transition hover:bg-white/5 hover:text-white"
              >
                <ShieldCheck size={15} /> {lang === 'en' ? 'Audit trail' : 'گزارش فعالیت'}
              </Link>
            )}
            <button
              onClick={() => {
                resetDemo();
                setOpen(false);
                toast(lang === 'en' ? 'Demo data restored' : 'دادهٔ نمونه بازگردانی شد', 'info');
                navigate('/login');
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-xs text-white/65 transition hover:bg-white/5 hover:text-white"
            >
              <Sparkles size={15} /> {t('settings.resetDemo')}
            </button>
            <div className="divider my-1" />
            <button
              onClick={() => {
                logout();
                navigate('/login');
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-xs text-danger transition hover:bg-danger/10"
            >
              <LogOut size={15} /> {t('common.logout')}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}

function QuickSearch() {
  const { i18n } = useTranslation();
  const [q, setQ] = useState('');
  const navigate = useNavigate();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        navigate(`/catalog?q=${encodeURIComponent(q)}`);
      }}
      className="relative hidden items-center md:flex"
    >
      <Search size={15} className="pointer-events-none absolute start-3 text-white/30" />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={i18n.language === 'en' ? 'Search code, model, category' : 'جستجوی کد، مدل، دسته…'}
        className="h-10 w-56 rounded-full border border-white/10 bg-white/[0.04] ps-9 pe-3 text-xs text-white outline-none transition placeholder:text-white/25 focus:border-primary/40 focus:bg-white/[0.07] xl:w-72"
        aria-label="search"
      />
    </form>
  );
}

function CartButton() {
  const db = useMahar();
  const count = db.currentUserId ? (db.carts[db.currentUserId] ?? []).reduce((a, i) => a + i.qty, 0) : 0;
  return (
    <Link
      to="/cart"
      className="relative inline-flex size-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-white/65 transition hover:border-white/25 hover:text-white active:scale-95"
      aria-label="cart"
    >
      <ShoppingCart size={17} />
      {count > 0 ? (
        <span className="absolute end-1.5 top-1.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-ink-950">
          {toPersianDigits(count, currentLanguage())}
        </span>
      ) : null}
    </Link>
  );
}

export function DashboardLayout() {
  const { t, i18n } = useTranslation();
  const db = useMahar();
  const me = currentUser(db);
  const location = useLocation();
  const lang = i18n.language === 'en' ? 'en' : 'fa';
  const sidebarOpen = useUi((s) => s.sidebarOpen);
  const setSidebar = useUi((s) => s.setSidebar);

  const isBuyer = me?.role === 'buyer';
  const groups = useMemo(
    () => visibleGroups(isBuyer ? buyerNav : opsNav, me?.role ?? (isBuyer ? 'buyer' : 'ops_manager')),
    [isBuyer, me?.role]
  );
  const flat = groups.flatMap((g) => g.items);
  const section = isBuyer ? t('nav.buyerSpace') : t('nav.opsSpace');

  const activeLabel =
    flat
      .filter((n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to)))
      .sort((a, b) => b.to.length - a.to.length)[0]?.[lang === 'en' ? 'en' : 'fa'] ??
    (lang === 'en' ? 'Dashboard' : 'داشبورد');

  const centerAction = isBuyer
    ? { to: '/rfq', label: lang === 'en' ? 'Quote' : 'استعلام', icon: <Plus size={22} /> }
    : (() => {
        // The floating action has to land on a desk the role may open, so it follows the
        // filtered nav instead of naming /ops/rfq for roles without rfq.view.
        const item = flat.find((i) => i.to === '/ops/rfq') ?? flat.find((i) => i.to === staffHome(me?.role ?? 'ops_manager')) ?? flat.find((i) => i.to !== '/ops');
        return {
          to: item?.to ?? '/ops',
          label: item ? (lang === 'en' ? item.en : item.fa) : lang === 'en' ? 'Console' : 'کنسول',
          icon: item?.to === '/ops/rfq' ? <ClipboardList size={22} /> : (item?.icon ?? <Gauge size={22} />)
        };
      })();

  const bottomItems = flat.filter((item) => item.to !== centerAction.to).slice(0, 4);
  const leftItems = bottomItems.slice(0, 2);
  const rightItems = bottomItems.slice(2, 4);

  return (
    <div className="min-h-screen bg-ink-900">
      <div className="pointer-events-none fixed inset-0 -z-10 mesh opacity-90" />
      <div className="pointer-events-none fixed inset-0 -z-10 grid-bg opacity-30 [mask-image:radial-gradient(ellipse_at_top,black,transparent_72%)]" />

      <aside className="no-print fixed inset-y-0 start-0 z-50 hidden w-[17.25rem] flex-col border-e border-white/10 bg-ink-950/85 backdrop-blur-2xl lg:flex">
        <div className="flex h-[4.5rem] items-center border-b border-white/10 px-5">
          <Logo />
        </div>
        <div className="px-5 pb-1 pt-4">
          <span className="eyebrow text-white/30">{section}</span>
        </div>
        <SidebarNav groups={groups} />
        <div className="border-t border-white/10 p-3">
          <div className="surface-soft flex items-center justify-between px-3 py-2.5">
            <div className="flex items-center gap-2">
              <StatusDot tone={db.settings.maintenanceMode ? 'warning' : 'primary'} />
              <span className="text-[10px] text-white/40">
                {db.settings.maintenanceMode ? t('common.localMode') : t('common.live')}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <ThemeToggle />
              <LanguageToggle />
            </div>
          </div>
        </div>
      </aside>

      {sidebarOpen ? (
        <div className="fixed inset-0 z-[60] lg:hidden">
          <div className="pop-backdrop absolute inset-0" onClick={() => setSidebar(false)} />
          <div className="absolute inset-y-0 start-0 flex w-[18.5rem] max-w-[86vw] flex-col border-e border-white/10 bg-ink-950 shadow-card">
            <div className="flex h-[4.5rem] items-center justify-between border-b border-white/10 px-4">
              <Logo />
              <button onClick={() => setSidebar(false)} className="icon-btn size-9" aria-label="close">
                <X size={17} />
              </button>
            </div>
            <div className="px-5 pb-1 pt-4">
              <span className="eyebrow text-white/30">{section}</span>
            </div>
            <SidebarNav groups={groups} onNavigate={() => setSidebar(false)} />
            <div className="border-t border-white/10 p-3">
              <div className="surface-soft flex items-center justify-between px-3 py-2.5">
                <LanguageToggle />
                <ThemeToggle />
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <div className="lg:ps-[17.25rem]">
        <header className="no-print sticky top-0 z-40 border-b border-white/10 bg-ink-900/75 backdrop-blur-2xl">
          <div className="flex h-[4.25rem] items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button onClick={() => setSidebar(true)} className="icon-btn size-10 lg:hidden" aria-label="menu">
                <Menu size={18} />
              </button>
              <Link to={roleHome(me?.role)} className="shrink-0 lg:hidden" aria-label="MAHAR">
                <BrandMark height={30} />
              </Link>
              <div className="min-w-0">
                <p className="truncate text-[10px] font-medium uppercase tracking-[0.16em] text-white/30">{section}</p>
                <p className="truncate text-base font-extrabold tracking-tight">{activeLabel}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2">
              <QuickSearch />
              <CartButton />
              <LanguageToggle className="hidden sm:inline-flex" />
              <ThemeToggle className="hidden sm:inline-flex" />
              <NotificationButton />
              <UserMenu />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] px-4 py-5 pb-28 sm:px-6 sm:py-6 lg:pb-10">
          <div className="print-only mb-6 border-b-2 border-brand pb-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-3">
                <BrandMark height={44} />
                <BrandWordmark tone="paper" />
              </span>
              <span className="text-[10px] text-brand-gray">{activeLabel}</span>
            </div>
          </div>
          <div key={location.pathname} className="animate-page">
            <Outlet />
          </div>
        </main>
      </div>

      <nav className="no-print fixed inset-x-3 bottom-3 z-40 pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="primary">
        <div className="nav-float relative rounded-[30px] px-2 py-2">
          <div className="grid grid-cols-[repeat(5,minmax(0,1fr))] items-end">
            {leftItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn('flex min-w-0 flex-col items-center gap-1 rounded-2xl py-1 text-[10px] transition', isActive ? 'text-primary' : 'text-white/40')
                }
              >
                {({ isActive }) => (
                  <>
                    <span className={cn('flex size-9 items-center justify-center rounded-xl transition', isActive && 'bg-primary/10')}>
                      {item.icon}
                    </span>
                    <span className="w-full truncate px-1 text-center">{lang === 'en' ? item.en : item.fa}</span>
                    <span className={cn('size-1 rounded-full', isActive ? 'bg-primary' : 'bg-transparent')} />
                  </>
                )}
              </NavLink>
            ))}
            {leftItems.length < 2 ? <span aria-hidden /> : null}
            <NavLink to={centerAction.to} aria-label={centerAction.label} className="-mt-9 flex min-w-0 flex-col items-center gap-1">
              <span className="flex size-16 items-center justify-center rounded-full bg-primary text-ink-950 shadow-brand ring-[6px] ring-ink-900 transition active:scale-95">
                {centerAction.icon}
              </span>
              <span className="w-full truncate text-center text-[10px] font-semibold text-primary">{centerAction.label}</span>
            </NavLink>
            {rightItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn('flex min-w-0 flex-col items-center gap-1 rounded-2xl py-1 text-[10px] transition', isActive ? 'text-primary' : 'text-white/40')
                }
              >
                {({ isActive }) => (
                  <>
                    <span className={cn('flex size-9 items-center justify-center rounded-xl transition', isActive && 'bg-primary/10')}>
                      {item.icon}
                    </span>
                    <span className="w-full truncate px-1 text-center">{lang === 'en' ? item.en : item.fa}</span>
                    <span className={cn('size-1 rounded-full', isActive ? 'bg-primary' : 'bg-transparent')} />
                  </>
                )}
              </NavLink>
            ))}
            {rightItems.length < 2 ? <span aria-hidden /> : null}
          </div>
        </div>
      </nav>
    </div>
  );
}

/** Guest-only screen (login) that still shows the brand header. */
export function AuthLayout() {
  return (
    <div className="relative min-h-screen overflow-hidden bg-ink-900">
      <div className="pointer-events-none absolute inset-0 -z-10 mesh" />
      <div className="pointer-events-none absolute inset-0 -z-10 grid-bg opacity-25" />
      <div className="mx-auto flex min-h-screen w-full max-w-[1180px] flex-col px-4 py-5 sm:px-6">
        <div className="flex items-center justify-between">
          <Logo />
          <div className="flex items-center gap-2">
            <LanguageToggle />
            <ThemeToggle />
            <Link to="/">
              <Button variant="ghost" size="sm">
                {currentLanguage() === 'en' ? 'Storefront' : 'بازار'}
              </Button>
            </Link>
          </div>
        </div>
        <div className="flex flex-1 items-center py-8">
          <Outlet />
        </div>
      </div>
    </div>
  );
}

export function RequireAuth({ roles, cap, children }: { roles?: Role[]; cap?: Capability; children?: React.ReactNode }) {
  const db = useMahar();
  const location = useLocation();
  const me: User | null = currentUser(db);
  if (!me) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  if (roles && !roles.includes(me.role)) return <Navigate to={roleHome(me.role)} replace />;
  if (cap && !can(me.role, cap)) return <Navigate to={roleHome(me.role)} replace />;
  return children ? <>{children}</> : <Outlet />;
}

/**
 * Capability gate for the operations console. It reads the same OPS_PAGE_CAPS map the sidebar
 * filters with, so a desk cannot be hidden from a role in the menu and still open by URL.
 * A path missing from the map is denied rather than allowed, and denials land on the role's
 * own desk — the one page every staff role is granted.
 */
export function OpsGate() {
  const db = useMahar();
  const location = useLocation();
  const me = currentUser(db);
  const inOps = location.pathname === '/ops' || location.pathname.startsWith('/ops/');
  const cap = inOps ? opsCap(location.pathname) : undefined;
  if (me && inOps && (!cap || !can(me.role, cap))) return <Navigate to={roleHome(me.role)} replace />;
  return <Outlet />;
}
