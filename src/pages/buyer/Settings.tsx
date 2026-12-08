/**
 * Buyer · settings & notifications.
 * Appearance and language are real writes: `setThemeMode` / `toggleTheme` update db.theme
 * (persisted in localStorage and re-applied by the boot script), and the html.light class is
 * painted here — the same approach the finished sign-in page uses, because the shell's
 * ThemeProvider still reads the pre-MAHAR store. Notification reads/writes go through
 * `markNotificationRead` / `markAllNotificationsRead`, and the destructive action calls
 * `resetDemo`, which reseeds the database and clears the session (currentUserId becomes null),
 * so the page says so and returns to sign-in instead of pretending the user stays logged in.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  BellRing,
  Building2,
  CheckCheck,
  Clock,
  Database,
  ExternalLink,
  Inbox,
  Languages,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Moon,
  Phone,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Sun,
  Trash2
} from 'lucide-react';
import type { Capability, PlatformNotification } from '@/types/mahar';
import { Avatar, Badge, Button, Card, Drawer, EmptyState, Input, Modal, PageHeader, Select, Tabs } from '@/components/ui';
import { LanguageToggle } from '@/components/layout';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { can, cartOf, companyOfUser, currentUser, favouritesOf, ordersOfCompany, ROLE_LABEL_FA } from '@/lib/mahar';
import { currentLanguage, switchLanguage } from '@/i18n';
import { formatCurrency, formatDateTime, formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';
import { cn, relativeTime } from '@/lib/utils';

const KIND_LABEL: Record<PlatformNotification['kind'], string> = {
  rfq: 'استعلام',
  order: 'سفارش',
  invoice: 'فاکتور',
  stock: 'انبار',
  credit: 'اعتبار',
  ticket: 'پشتیبانی',
  content: 'محتوا',
  system: 'سامانه'
};

const KIND_TONE: Record<PlatformNotification['tone'], 'primary' | 'success' | 'warning' | 'danger' | 'steel' | 'neutral'> = {
  info: 'steel',
  success: 'success',
  warning: 'warning',
  danger: 'danger'
};

const CAP_LABEL: Record<string, string> = {
  'catalog.view': 'مشاهدهٔ کاتالوگ و قیمت‌های عمومی',
  'rfq.view': 'ثبت و پیگیری استعلام',
  'order.view': 'مشاهدهٔ سفارش‌های خودتان',
  'order.cancel': 'لغو سفارش پیش از بارگیری',
  'invoice.view': 'مشاهده و چاپ پیش‌فاکتور و فاکتور',
  'ticket.view': 'دیدن تیکت‌های خودتان',
  'ticket.reply': 'پاسخ در تیکت',
  'stock.adjust': 'اصلاح موجودی انبار',
  'credit.manage': 'تغییر سقف اعتبار',
  'settings.edit': 'ویرایش تنظیمات سامانه',
  'content.edit': 'ویرایش راهنماهای فنی',
  'audit.view': 'کارگاه رسیدگی و ردپای تغییرات'
};

const CAP_SHOW: { cap: Capability; staffOnly?: boolean }[] = [
  { cap: 'catalog.view' },
  { cap: 'rfq.view' },
  { cap: 'order.view' },
  { cap: 'order.cancel' },
  { cap: 'invoice.view' },
  { cap: 'ticket.view' },
  { cap: 'ticket.reply' },
  { cap: 'stock.adjust', staffOnly: true },
  { cap: 'credit.manage', staffOnly: true },
  { cap: 'settings.edit', staffOnly: true },
  { cap: 'content.edit', staffOnly: true },
  { cap: 'audit.view', staffOnly: true }
];

/** Approximate footprint of the persisted demo database in this browser. */
function storageFootprint() {
  try {
    const raw = localStorage.getItem('mahar-db') ?? '';
    const lang = localStorage.getItem('mahar-lang') ?? '';
    return { available: true, kb: Math.round(new Blob([raw, lang]).size / 1024) };
  } catch {
    return { available: false, kb: 0 };
  }
}

export default function BuyerSettings() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const setThemeMode = db.setThemeMode;
  const toggleTheme = db.toggleTheme;
  const markNotificationRead = db.markNotificationRead;
  const markAllNotificationsRead = db.markAllNotificationsRead;
  const resetDemo = db.resetDemo;
  const logout = db.logout;
  const toast = useUi((s) => s.toast);
  const navigate = useNavigate();

  const me = currentUser(db);
  const company = companyOfUser(db, db.currentUserId);
  const notifications = useMemo(() => (me ? db.notifications.filter((n) => n.userId === me.id) : []), [db, me]);
  const unread = notifications.filter((n) => !n.read).length;
  const footprint = useMemo(storageFootprint, []);

  const [tab, setTab] = useState('all');
  const [kind, setKind] = useState<'all' | PlatformNotification['kind']>('all');
  const [q, setQ] = useState('');
  const [drawer, setDrawer] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  /* Paint the chosen mode — db.theme is the source of truth in this build. */
  useEffect(() => {
    document.documentElement.classList.toggle('light', db.theme.mode === 'light');
  }, [db.theme.mode]);

  const shown = useMemo(() => {
    const base = tab === 'unread' ? notifications.filter((n) => !n.read) : tab === 'order' ? notifications.filter((n) => n.kind === 'order' || n.kind === 'invoice') : tab === 'support' ? notifications.filter((n) => n.kind === 'ticket' || n.kind === 'credit') : notifications;
    const byKind = kind === 'all' ? base : base.filter((n) => n.kind === kind);
    const needle = q.trim();
    return needle ? byKind.filter((n) => `${n.titleFa} ${n.bodyFa}`.includes(needle)) : byKind;
  }, [notifications, tab, kind, q]);

  const counts = useMemo(() => {
    const orders = company ? ordersOfCompany(db, company.id) : [];
    return {
      orders: orders.length,
      rfqs: company ? db.rfqs.filter((r) => r.companyId === company.id).length : 0,
      tickets: company ? db.tickets.filter((t) => t.companyId === company.id).length : 0,
      addresses: company ? db.addresses.filter((a) => a.companyId === company.id).length : 0,
      favourites: me ? favouritesOf(db, me.id).length : 0,
      cart: me ? cartOf(db, me.id).length : 0,
      notifications: notifications.length,
      audit: me ? db.auditLogs.filter((a) => a.actorId === me.id).length : 0
    };
  }, [db, company, me, notifications.length]);

  const myStats = useMemo(
    () =>
      me
        ? [
            { k: bi('سفارش‌ها', 'Orders'), v: counts.orders },
            { k: bi('استعلام‌ها', 'RFQs'), v: counts.rfqs },
            { k: bi('تیکت‌ها', 'Tickets'), v: counts.tickets },
            { k: bi('آدرس‌ها', 'Addresses'), v: counts.addresses },
            { k: bi('علاقه‌مندی‌ها', 'Saved items'), v: counts.favourites },
            { k: bi('قلم در سبد', 'Cart lines'), v: counts.cart },
            { k: bi('اعلان‌ها', 'Notifications'), v: counts.notifications },
            { k: bi('رسیدگی ثبت‌شده', 'Audit rows'), v: counts.audit }
          ]
        : [],
    [me, counts, bi]
  );

  const spend = company ? ordersOfCompany(db, company.id).filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.total, 0) : 0;

  const markAll = () => {
    if (!me || !unread) return;
    markAllNotificationsRead(me.id);
    toast(bi(`${formatNumber(unread, locale)} اعلان خوانده شد`, `${unread} notifications marked read`), 'success');
  };

  const doReset = () => {
    resetDemo();
    setConfirmReset(false);
    toast(bi('داده‌های نمایشی بازنشانی شد؛ دوباره وارد شوید', 'Demo data reset — please sign in again'), 'info');
    navigate('/login', { replace: true });
  };

  const notifPanel = (
    <div className="space-y-3.5">
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'all', label: bi('همه', 'All'), count: notifications.length },
          { key: 'unread', label: bi('خوانده‌نشده', 'Unread'), count: unread },
          { key: 'order', label: bi('سفارش و فاکتور', 'Orders & invoices') },
          { key: 'support', label: bi('پشتیبانی و اعتبار', 'Support & credit') }
        ]}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={bi('جست‌وجو در عنوان و متن اعلان', 'Search titles and bodies')} className="min-w-0 flex-1 sm:max-w-64" />
        <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="w-auto">
          <option value="all">{bi('همهٔ موضوعات', 'All topics')}</option>
          {(Object.keys(KIND_LABEL) as PlatformNotification['kind'][]).map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </Select>
        <Button size="sm" variant="outline" onClick={markAll} disabled={!unread}>
          <CheckCheck size={14} /> {bi('خواندن همه', 'Mark all read')}
        </Button>
      </div>

      {shown.length ? (
        <ul className="max-h-[30rem] space-y-2 overflow-y-auto pe-1">
          {shown.map((n) => (
            <li key={n.id} className={cn('rounded-2xl border p-3.5 transition', n.read ? 'border-white/[0.07] bg-white/[0.02]' : 'border-primary/25 bg-primary/[0.05]')}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={KIND_TONE[n.tone]}>{KIND_LABEL[n.kind]}</Badge>
                    {!n.read ? <span className="size-1.5 rounded-full bg-primary" aria-hidden /> : null}
                    <span className="text-[11px] text-white/40">{relativeTime(n.at, locale)}</span>
                  </div>
                  <p className="mt-2 text-[12.5px] font-semibold">{n.titleFa}</p>
                  <p className="mt-1 text-[11.5px] leading-6 text-white/45">{n.bodyFa}</p>
                </div>
                {!n.read ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="shrink-0"
                    onClick={() => {
                      markNotificationRead(n.id);
                      toast(bi('اعلان خوانده شد', 'Marked as read'), 'success');
                    }}
                  >
                    <CheckCheck size={14} /> {bi('خوانده شد', 'Read')}
                  </Button>
                ) : null}
              </div>
              <Link to={n.link} onClick={() => markNotificationRead(n.id)} className="mt-2.5 inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-primary hover:underline">
                {bi('رفتن به صفحهٔ مربوطه', 'Open the record')} <ExternalLink size={12} />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={<Inbox size={22} />}
          title={notifications.length ? bi('موردی با این فیلترها نیست', 'Nothing matches these filters') : bi('هنوز اعلانی برای شما ثبت نشده است', 'No notifications yet')}
          description={
            notifications.length
              ? bi('فیلتر موضوع یا عبارت جست‌وجو را تغییر دهید.', 'Change the topic filter or the search text.')
              : bi('با هر تغییر وضعیت سفارش، پاسخ استعلام یا تیکت، اعلان اینجا و زنگولهٔ بالای صفحه ظاهر می‌شود.', 'Order changes, RFQ answers and ticket replies land here and in the bell.')
          }
          action={
            notifications.length ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setTab('all');
                  setKind('all');
                  setQ('');
                }}
              >
                {bi('پاک کردن فیلترها', 'Clear filters')}
              </Button>
            ) : (
              <Link to="/app/orders">
                <Button size="sm">{bi('سفارش‌ها', 'Orders')}</Button>
              </Link>
            )
          }
        />
      )}
    </div>
  );

  if (!me) {
    return (
      <div>
        <PageHeader eyebrow={bi('حساب', 'Account')} title={bi('تنظیمات', 'Settings')} />
        <EmptyState
          icon={<Lock size={22} />}
          title={bi('برای دیدن تنظیمات وارد حساب شوید', 'Sign in to view settings')}
          description={bi('پوسته، زبان و اعلان‌ها به حساب کاربری شما متصل‌اند.', 'Appearance, language and notifications belong to your account.')}
          action={<Link to="/login"><Button size="sm">{bi('ورود', 'Sign in')}</Button></Link>}
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={bi('حساب', 'Account')}
        title={bi('تنظیمات پنل، اعلان‌ها و داده‌ها', 'Panel settings, alerts and data')}
        subtitle={bi(
          'هر چیزی که اینجا تغییر می‌دهید در حافظهٔ همین مرورگر ذخیره می‌شود و روی همهٔ صفحات مهار اعمال می‌گردد؛ هیچ سروری در این نسخه درگیر نیست.',
          'Everything here is saved in this browser and applied across MAHAR; no server is involved in this build.'
        )}
        actions={
          <>
            <LanguageToggle />
            <Link to="/app/profile">
              <Button variant="outline" size="sm">
                <Building2 size={15} /> {bi('پروفایل شرکت', 'Company profile')}
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <div className="space-y-3.5">
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
                  <Settings2 size={16} className="text-primary" /> {bi('پوسته و زبان', 'Appearance and language')}
                </h2>
                <p className="mt-1 text-[11.5px] text-white/40">
                  {bi('حالت فعلی از همان ذخیرهٔ حساب خوانده و بلافاصله اعمال می‌شود.', 'The current mode is read from your saved profile and applied at once.')}
                </p>
              </div>
              <Badge tone={db.theme.mode === 'light' ? 'warning' : 'steel'}>
                {db.theme.mode === 'light' ? <Sun size={11} /> : <Moon size={11} />}
                {db.theme.mode === 'light' ? bi('روشن', 'Light') : bi('تیره', 'Dark')}
              </Badge>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-2xl border border-white/10 bg-white/[0.03] p-1">
                {(['dark', 'light'] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setThemeMode(m)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition active:scale-[0.98]',
                      db.theme.mode === m ? 'bg-primary text-on-primary shadow-brand' : 'text-white/55 hover:bg-white/[0.06] hover:text-white'
                    )}
                  >
                    {m === 'dark' ? <Moon size={13} /> : <Sun size={13} />}
                    {m === 'dark' ? bi('تیره', 'Dark') : bi('روشن', 'Light')}
                  </button>
                ))}
              </div>
              <Button size="sm" variant="outline" onClick={() => toggleTheme()}>
                <RotateCcw size={14} /> {bi('تعویض سریع', 'Flip mode')}
              </Button>
              <span className="text-[11px] text-white/35">
                {bi('آخرین تغییر', 'Last changed')} {relativeTime(db.theme.updatedAt, locale)}
              </span>
            </div>

            {/* live swatch strip so the mode change is visible in place */}
            <div className="mt-3.5 rounded-2xl border border-white/[0.07] p-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <Badge tone="primary">{bi('قیمت پیشنهادی', 'Offer price')}</Badge>
                <Badge tone="warning">{bi('کم‌موجود', 'low')}</Badge>
                <Badge tone="danger">{bi('توقف تولید', 'halted')}</Badge>
                <Button size="sm">{bi('دکمهٔ اصلی', 'Primary')}</Button>
                <Button size="sm" variant="outline">{bi('دکمهٔ حاشیه‌ای', 'Outline')}</Button>
                <span className="display-num rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[12px]">{formatCurrency(1_250_000_000, locale)}</span>
              </div>
              <p className="mt-2.5 text-[11px] text-white/35">
                {bi('پیش‌نمایش زندهٔ همین پوسته؛ رنگ‌ها از توکن‌های برند گرفته می‌شوند.', 'Live preview of the same palette; colours come from the brand tokens.')}
              </p>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5">
              <div className="flex items-start gap-2.5">
                <Languages size={15} className="mt-0.5 text-primary" />
                <div>
                  <p className="text-[12px] font-bold">
                    {bi('زبان رابط', 'Interface language')} — {currentLanguage() === 'fa' ? bi('فارسی', 'Persian') : 'English'}
                  </p>
                  <p className="mt-1 max-w-md text-[11px] leading-6 text-white/40">
                    {bi(
                      'با تغییر زبان، جهت صفحه از راست‌به‌چپ به چپ‌به‌راست و قالب اعداد، تاریخ و واحد پول عوض می‌شود. متن‌های ثبت‌شدهٔ شما (تیکت، آدرس، یادداشت) ترجمه نمی‌شوند.',
                      'Switching language flips the layout direction and the number, date and currency formats. Content you typed (tickets, addresses, notes) is not translated.'
                    )}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button size="sm" variant={currentLanguage() === 'fa' ? 'primary' : 'outline'} onClick={() => switchLanguage('fa')}>
                  فارسی
                </Button>
                <Button size="sm" variant={currentLanguage() === 'en' ? 'primary' : 'outline'} onClick={() => switchLanguage('en')}>
                  English
                </Button>
              </div>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
                <Bell size={16} className="text-primary" /> {bi('اعلان‌ها', 'Notifications')}
              </h2>
              <div className="flex items-center gap-2">
                {unread ? <Badge tone="danger">{bi(`${formatNumber(unread, locale)} خوانده‌نشده`, `${unread} unread`)}</Badge> : <Badge tone="muted">{bi('همه خوانده شده', 'All read')}</Badge>}
                <Button size="sm" variant="ghost" className="lg:hidden" onClick={() => setDrawer(true)}>
                  <BellRing size={14} /> {bi('تمام‌شده', 'All')}
                </Button>
              </div>
            </div>
            <p className="mt-1 text-[11.5px] text-white/40">
              {bi('اعلان‌های وضعیت سفارش، استعلام، فاکتور، موجودی، اعتبار و تیکت. هر مورد مستقیم به همان صفحه می‌رود.', 'Order, RFQ, invoice, stock, credit and ticket alerts. Each one links to its record.')}
            </p>
            <div className="mt-4 hidden lg:block">{notifPanel}</div>
            <div className="mt-4 lg:hidden">
              <ul className="space-y-2">
                {shown.slice(0, 4).map((n) => (
                  <li key={n.id} className={cn('rounded-2xl border p-3', n.read ? 'border-white/[0.07] bg-white/[0.02]' : 'border-primary/25 bg-primary/[0.05]')}>
                    <div className="flex items-center gap-2">
                      <Badge tone={KIND_TONE[n.tone]}>{KIND_LABEL[n.kind]}</Badge>
                      <span className="text-[11px] text-white/40">{relativeTime(n.at, locale)}</span>
                    </div>
                    <p className="mt-2 text-[12px] font-semibold">{n.titleFa}</p>
                  </li>
                ))}
                {shown.length > 4 ? <li className="text-[11px] text-white/35">{bi(`${formatNumber(shown.length - 4, locale)} مورد دیگر در صفحهٔ کامل`, `${shown.length - 4} more in the full list`)}</li> : null}
                {!shown.length ? <li className="text-[11px] text-white/35">{bi('موردی با این فیلترها نیست.', 'Nothing matches these filters.')}</li> : null}
              </ul>
            </div>
          </Card>
        </div>

        <div className="space-y-3.5">
          <Card className="p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
              <ShieldCheck size={16} className="text-primary" /> {bi('حساب و سطح دسترسی', 'Account and access level')}
            </h2>
            <div className="mt-3.5 flex items-center gap-3">
              <Avatar name={me.nameFa} size={48} />
              <div className="min-w-0">
                <p className="truncate text-[13px] font-bold">{me.nameFa}</p>
                <p className="mt-0.5 truncate text-[11px] text-white/40">
                  {me.titleFa} · {company?.name ?? bi('بدون شرکت', 'no company')}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-white/35" dir="ltr">
                  {me.email}
                </p>
              </div>
              <Badge tone="primary" className="shrink-0">{ROLE_LABEL_FA[me.role]}</Badge>
            </div>

            <ul className="mt-4 space-y-2 text-[11.5px]">
              {CAP_SHOW.map(({ cap, staffOnly }) => {
                const allowed = can(me.role, cap);
                return (
                  <li key={cap} className="flex items-start gap-2.5">
                    <span className={cn('mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full border', allowed ? 'border-primary/40 bg-primary/15 text-primary' : 'border-white/15 bg-white/[0.04] text-white/30')}>
                      {allowed ? <CheckCheck size={9} /> : <Lock size={9} />}
                    </span>
                    <span className={cn('leading-6', allowed ? 'text-white/70' : 'text-white/35')}>
                      {CAP_LABEL[cap]}
                      {!allowed && staffOnly ? <span className="text-white/30"> — {bi('در دسترس کارشناس مهار', 'MAHAR staff only')}</span> : null}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-[11px] leading-6 text-white/35">
              {bi('این فهرست از جدول دسترسی‌های واقعی همان حساب ساخته شده، نه از متن ثابت؛ اگر موردی قفل است، راهش تیکت است نه تنظیمات.', 'This list is generated from the real permission matrix, not hard-coded copy. Locked items are handled by a ticket, not by settings.')}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Link to="/app/support">
                <Button size="sm" variant="outline">
                  <Phone size={14} /> {bi('درخواست دسترسی', 'Request access')}
                </Button>
              </Link>
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  logout();
                  toast(bi('از حساب خارج شدید', 'Signed out'), 'info');
                  navigate('/login');
                }}
              >
                <LogOut size={14} /> {bi('خروج از حساب', 'Sign out')}
              </Button>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
              <Database size={16} className="text-primary" /> {bi('داده‌های شما در این مرورگر', 'Your data in this browser')}
            </h2>
            <p className="mt-1 text-[11.5px] text-white/40">
              {bi('هر آنچه ذخیره می‌شود، در دو کلید حافظهٔ محلی است؛ حجم تقریبی و تعداد رکوردها را خودتان ببینید.', 'Everything lives in two local storage keys — check the size and the record counts yourself.')}
            </p>

            <div className="mt-3.5 grid grid-cols-2 gap-2.5 text-[11.5px] sm:grid-cols-4">
              {myStats.map((s) => (
                <div key={s.k} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                  <p className="text-white/40">{s.k}</p>
                  <p className="display-num mt-1 text-[13px] font-bold">{formatNumber(s.v, locale)}</p>
                </div>
              ))}
            </div>

            <div className="mt-3.5 space-y-2 text-[11.5px] leading-6 text-white/45">
              <p className="flex items-start gap-2.5">
                <MapPin size={13} className="mt-1 shrink-0 text-steel" />
                {bi(
                  'کلیدها: «mahar-db» برای پایگاه دادهٔ نمایشی (کاربرها، شرکت، سفارش، تیکت، پوسته) و «mahar-lang» برای زبان رابط.',
                  'Keys: “mahar-db” holds the demo database (users, company, orders, tickets, theme) and “mahar-lang” the interface language.'
                )}
              </p>
              <p className="flex items-start gap-2.5">
                <AlertTriangle size={13} className="mt-1 shrink-0 text-warning" />
                {footprint.available
                  ? bi(`حجم ذخیرهٔ محلی حدود ${formatNumber(footprint.kb, locale)} کیلوبایت است. با پاک کردن داده‌های مرورگر یا بازنشانی، همه به حالت اولیه برمی‌گردد.`, `Local footprint is about ${footprint.kb} KB. Clearing site data or resetting returns everything to the initial state.`)
                  : bi('حافظهٔ محلی در این مرورگر در دسترس نیست؛ تنظیمات فقط تا پایان همین نشست می‌مانند.', 'Local storage is unavailable here, so settings last for this session only.')}
              </p>
              <p className="flex items-start gap-2.5">
                <Mail size={13} className="mt-1 shrink-0 text-steel" />
                {bi('برای پرداخت، فاکتور رسمی و بارگذاری مدارک، داده‌ای از شما بیرون از این مرورگر ثبت نمی‌شود؛ فقط فایل‌های فونت از سرویس گوگل درخواست می‌شوند.', 'No payment, invoice or document data leaves this browser; only the font files are requested from Google.')}
              </p>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <Link to="/about">
                <Button size="sm" variant="outline">
                  {bi('دربارهٔ مهار', 'About MAHAR')}
                </Button>
              </Link>
              <Link to="/contact">
                <Button size="sm" variant="ghost">
                  {bi('تماس با ما', 'Contact')}
                </Button>
              </Link>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
              <Phone size={16} className="text-primary" /> {bi('اطلاعات تماس و سیاست‌ها', 'Contact details and policies')}
            </h2>
            <p className="mt-1 text-[11.5px] text-white/40">
              {bi('این مقادیر در تنظیمات سراسری مهار تعریف شده‌اند و خریدار آن‌ها را تغییر نمی‌دهد.', 'These come from MAHAR global settings and are read-only for buyers.')}
            </p>
            <dl className="mt-3.5 space-y-2.5 text-[11.5px]">
              {[
                { i: <Phone size={13} />, k: bi('تلفن فروش و پشتیبانی', 'Sales & support line'), v: db.settings.phone },
                { i: <Mail size={13} />, k: bi('رایانامه', 'Email'), v: db.settings.email },
                { i: <MapPin size={13} />, k: bi('نشکار مرکزی', 'Head office'), v: `${db.settings.address}, ${db.settings.city}` },
                { i: <Clock size={13} />, k: bi('ساعات کاری', 'Working hours'), v: db.settings.workingHours },
                { i: <BellRing size={13} />, k: bi('حداکثر زمان پاسخ', 'Response SLA'), v: bi(`${formatNumber(db.settings.responseSlaHours, locale)} ساعت کاری`, `${db.settings.responseSlaHours} working hours`) },
                { i: <CheckCheck size={13} />, k: bi('حداقل مبلغ سفارش', 'Minimum order'), v: formatCurrency(db.settings.minOrderAmount, locale) },
                { i: <CheckCheck size={13} />, k: bi('اعتبار پیش‌فاکتور', 'Proforma validity'), v: bi(`${formatNumber(db.settings.quoteValidDays, locale)} روز`, `${db.settings.quoteValidDays} days`) },
                { i: <CheckCheck size={13} />, k: bi('ارسال رایگان از', 'Free shipping from'), v: formatCurrency(db.settings.freeShippingFrom, locale) },
                { i: <CheckCheck size={13} />, k: bi('مالیات بر ارزش افزوده', 'VAT'), v: `${formatNumber(Math.round(db.settings.vatRate * 100), locale)}٪` }
              ].map((row) => (
                <div key={row.k} className="flex items-start justify-between gap-3">
                  <dt className="flex items-start gap-2 text-white/40">
                    <span className="mt-0.5 text-steel">{row.i}</span>
                    {row.k}
                  </dt>
                  <dd className="text-end font-semibold text-white/75" dir={row.v.includes('@') ? 'ltr' : undefined}>
                    {row.v}
                  </dd>
                </div>
              ))}
            </dl>
            {db.settings.maintenanceMode ? (
              <div className="mt-3.5 flex items-start gap-2.5 rounded-2xl border border-warning/25 bg-warning/10 p-3.5 text-[11.5px] leading-6 text-warning">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                {db.settings.announcementFa || bi('سامانه در حالت نگهداری است؛ برخی ثبت‌ها با تأخیر پردازش می‌شود.', 'The platform is in maintenance mode; some records process with delay.')}
              </div>
            ) : null}
            <div className="mt-3.5 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3 text-[11px] leading-6 text-white/40">
              {bi('گردش مالی ثبت‌شدهٔ شرکت تا امروز: ', 'Company spend on record: ')}
              <span className="display-num font-bold text-white/70">{formatCurrency(spend, locale)}</span>
            </div>
          </Card>

          <Card className="border-danger/25 p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-[15px] font-extrabold text-danger">
              <Trash2 size={16} /> {bi('منطقهٔ خطر', 'Danger zone')}
            </h2>
            <p className="mt-1.5 text-[11.5px] leading-6 text-white/45">
              {bi(
                'بازنشانی، پایگاه دادهٔ نمایشی را به حالت اولیه برمی‌گرداند: سفارش‌ها، تیکت‌ها، آدرس‌ها، علاقه‌مندی‌ها و اعلان‌های ساخته‌شدهٔ شما پاک می‌شوند و از حساب خارج می‌شوید. این کار فقط حافظهٔ همین مرورگر را پاک می‌کند و هیچ سروری درگیر نیست.',
                'Reset returns the demo database to its initial state: your orders, tickets, addresses, saved items and created notifications are removed and you are signed out. It only clears this browser’s storage — no server is involved.'
              )}
            </p>
            <Button variant="danger" size="sm" className="mt-3.5" onClick={() => setConfirmReset(true)}>
              <RotateCcw size={14} /> {bi('بازنشانی دادهٔ نمایشی', 'Reset demo data')}
            </Button>
          </Card>
        </div>
      </div>

      <Drawer open={drawer} onClose={() => setDrawer(false)} title={bi('اعلان‌ها', 'Notifications')} side="end">
        <div className="px-4 pb-6">{notifPanel}</div>
      </Drawer>

      <Modal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title={bi('بازنشانی داده‌های نمایشی؟', 'Reset the demo data?')}
        description={bi('این عمل برگشت‌پذیر نیست. پیش از ادامه، وضعیت سفارش‌هایتان را یادداشت کنید.', 'This cannot be undone. Note your order statuses before continuing.')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmReset(false)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Button variant="danger" onClick={doReset}>
              <RotateCcw size={14} /> {bi('بله، بازنشانی کن', 'Yes, reset everything')}
            </Button>
          </>
        }
      >
        <ul className="space-y-2 text-[11.5px] leading-6 text-white/50">
          <li className="flex items-start gap-2.5">
            <AlertTriangle size={13} className="mt-1 shrink-0 text-danger" />
            {bi(
              `${formatNumber(counts.orders, locale)} سفارش، ${formatNumber(counts.tickets, locale)} تیکت، ${formatNumber(counts.addresses, locale)} آدرس و ${formatNumber(counts.favourites, locale)} قلم علاقه‌مندی پاک می‌شود.`,
              `${counts.orders} orders, ${counts.tickets} tickets, ${counts.addresses} addresses and ${counts.favourites} saved items will be removed.`
            )}
          </li>
          <li className="flex items-start gap-2.5">
            <Database size={13} className="mt-1 shrink-0 text-steel" />
            {bi('پوسته، زبان و تنظیمات سراسری هم به مقادیر کارخانه بازمی‌گردند.', 'Theme, language and global settings also return to factory values.')}
          </li>
          <li className="flex items-start gap-2.5">
            <LogOut size={13} className="mt-1 shrink-0 text-steel" />
            {bi('پس از بازنشانی به صفحهٔ ورود می‌روید و باید دوباره حساب خریدار را انتخاب کنید.', 'After the reset you land on sign-in and must pick the buyer account again.')}
          </li>
        </ul>
      </Modal>
    </div>
  );
}
