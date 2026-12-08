import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AtSign, BadgeCheck, Banknote, Building2, CalendarClock, Check, LogOut, Mail, Phone, RotateCcw, Save, Scale, ShieldCheck, UserRound } from 'lucide-react';
import type { CompanyTier, User } from '@/types/mahar';
import { Avatar, Badge, Button, Card, EmptyState, Field, Input, PageHeader, StatCard } from '@/components/ui';
import { MaharArt } from '@/components/mahar-art';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { can, companyOfUser, currentUser, lineTotal, ordersOfCompany, ROLE_LABEL_FA, userById } from '@/lib/mahar';
import { CATEGORIES, ORDER_STATUS_LABEL } from '@/data/mahar/catalog';
import { formatCurrency, formatDate, formatDateTime, formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';
import { cn, relativeTime } from '@/lib/utils';

const TIER_FA: Record<CompanyTier, string> = { bronze: 'برنزی', silver: 'نقره‌ای', gold: 'طلایی', strategic: 'استراتژیک' };
const TIER_TONE: Record<CompanyTier, 'muted' | 'steel' | 'primary' | 'deep'> = { bronze: 'muted', silver: 'steel', gold: 'primary', strategic: 'deep' };
const TIER_NOTE: Record<CompanyTier, string> = {
  bronze: 'خرید اول؛ پشتیبانی فنی راهنما و پرداخت نقدی/چک کوتاه‌مدت',
  silver: 'سقف اعتبار مصوب، تخفیف حجمی پایه، تحویل مرحله‌ای',
  gold: 'اولویت چیدمان انبار، تخفیف پلکانی، پاسخ فنی سریع‌تر',
  strategic: 'قرارداد چارچوب سالانه، قیمت مصوب خانوار، تخصیص مدیر پروژه'
};

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const toLatinDigits = (value: string) => value.replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d))).replace(/[\s-–—()]/g, '');

type ContactForm = Pick<User, 'nameFa' | 'nameEn' | 'titleFa' | 'titleEn' | 'email' | 'phone' | 'avatarSeed'>;

export default function BuyerProfile() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const saveUser = db.saveUser;
  const logout = db.logout;
  const toast = useUi((s) => s.toast);
  const navigate = useNavigate();

  const me = currentUser(db);
  const company = companyOfUser(db, db.currentUserId);
  const manager = company ? userById(db, company.managerId) : undefined;
  const canSelfEditCustomer = can(me?.role ?? 'buyer', 'customer.edit');

  const [form, setForm] = useState<ContactForm>(() => ({
    nameFa: me?.nameFa ?? '',
    nameEn: me?.nameEn ?? '',
    titleFa: me?.titleFa ?? '',
    titleEn: me?.titleEn ?? '',
    email: me?.email ?? '',
    phone: me?.phone ?? '',
    avatarSeed: me?.avatarSeed ?? me?.nameFa ?? ''
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const orders = useMemo(() => (company ? ordersOfCompany(db, company.id) : []), [db, company]);
  const paidOrders = orders.filter((o) => o.status !== 'cancelled');
  const spend = paidOrders.reduce((s, o) => s + o.total, 0);
  const delivered = orders.filter((o) => o.status === 'delivered').length;
  const avgOrder = paidOrders.length ? Math.round(spend / paidOrders.length) : 0;

  const topFamilies = useMemo(() => {
    const agg = new Map<number, number>();
    paidOrders.forEach((o) =>
      o.lines.forEach((l) => {
        const p = db.products.find((x) => x.code === l.code);
        if (!p) return;
        agg.set(p.catId, (agg.get(p.catId) ?? 0) + lineTotal(l));
      })
    );
    return CATEGORIES.map((c) => ({ name: c.nameFa, code: c.code, value: agg.get(c.id) ?? 0 }))
      .filter((f) => f.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 3)
      .map((f) => ({ ...f, share: spend ? Math.round((f.value / spend) * 100) : 0 }));
  }, [paidOrders, db, spend]);

  const dirty = !!me && (
    form.nameFa !== me.nameFa ||
    form.nameEn !== me.nameEn ||
    form.titleFa !== me.titleFa ||
    form.titleEn !== me.titleEn ||
    form.email !== me.email ||
    form.phone !== me.phone ||
    form.avatarSeed !== me.avatarSeed
  );

  if (!me || !company) {
    return (
      <div>
        <PageHeader eyebrow={bi('حساب کاربری', 'Account')} title={bi('پروفایل شرکت', 'Company profile')} />
        <EmptyState
          icon={<Building2 size={22} />}
          title={bi('پروندهٔ شرکتی برای این حساب ثبت نشده است', 'No company profile on this account')}
          description={bi('پس از تأیید هویت حقوقی، اطلاعات شرکت، سطح همکاری و مدیر حساب اینجا نمایش داده می‌شود.', 'Once your legal identity is verified, company data, tier and account manager appear here.')}
          action={<Link to="/app/support"><Button size="sm">{bi('ثبت درخواست تکمیل پرونده', 'Request profile setup')}</Button></Link>}
        />
      </div>
    );
  }

  const save = () => {
    const e: Record<string, string> = {};
    if (form.nameFa.trim().length < 3) e.nameFa = bi('نام و نام خانوادگی کامل بنویسید (حداقل ۳ نویسه).', 'Enter your full name (3 characters minimum).');
    if (form.titleFa.trim().length < 2) e.titleFa = bi('سمت سازمانی را وارد کنید، مثلاً «مدیر تدارکات».', 'Add your role, e.g. “Procurement manager”.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) e.email = bi('رایانامه معتبر نیست؛ مثلاً name@company.com', 'That email is not valid — e.g. name@company.com');
    const phone = toLatinDigits(form.phone);
    const isMobile = /^09\d{9}$/.test(phone);
    const isLandline = /^0\d{9,11}$/.test(phone) && !phone.startsWith('09');
    if (!isMobile && !isLandline) e.phone = bi('شماره تماس باید با ۰ شروع شود؛ همراه ۱۱ رقم (۰۹…) یا ثابت با پیش‌شمارهٔ شهر.', 'Use a full Iranian number: 11-digit mobile (09…) or a landline with its area code.');
    if (form.nameEn.trim() && !/^[A-Za-z .'-]{3,}$/.test(form.nameEn.trim())) e.nameEn = bi('نام انگلیسی فقط با حروف لاتین بنویسید.', 'Latin letters only for the English name.');
    setErrors(e);
    if (Object.keys(e).length) {
      toast(bi('مقادیر مشخص‌شده را اصلاح کنید', 'Fix the highlighted fields'), 'error');
      return;
    }
    saveUser({
      ...me,
      nameFa: form.nameFa.trim(),
      nameEn: form.nameEn.trim() || me.nameEn,
      titleFa: form.titleFa.trim(),
      titleEn: form.titleEn.trim() || me.titleEn,
      email: form.email.trim(),
      phone,
      avatarSeed: form.avatarSeed.trim() || form.nameFa.trim()
    });
    toast(bi('اطلاعات تماس ذخیره شد', 'Contact details saved'), 'success');
  };

  return (
    <div>
      <PageHeader
        eyebrow={bi('حساب کاربری', 'Account')}
        title={bi('پروفایل شرکت و مخاطب مسئول', 'Company & contact profile')}
        subtitle={bi(
          `این اطلاعات در پیش‌فاکتور، فاکتور رسمی و رسید بارگیری چاپ می‌شود. صحت داده‌های حقوقی توسط واحد مالی مهار بررسی می‌گردد.`,
          'These details are printed on proforma invoices, official invoices and loading receipts. Legal data is verified by MAHAR finance.'
        )}
        actions={
          <>
            <Link to="/app/credit">
              <Button variant="outline" size="sm">
                <Banknote size={15} /> {bi('اعتبار شرکت', 'Company credit')}
              </Button>
            </Link>
            <Link to="/app/addresses">
              <Button size="sm">
                <Building2 size={15} /> {bi('آدرس‌های تحویل', 'Ship-to addresses')}
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={bi('سفارش‌ها', 'Orders')} value={formatNumber(orders.length, locale)} hint={bi(`${delivered} تحویل‌شده`, `${delivered} delivered`)} icon={<Check size={17} />} tone="primary" />
        <StatCard label={bi('مجموع خرید', 'Lifetime spend')} value={formatCurrency(spend, locale)} hint={bi(`میانگین هر سفارش ${formatCurrency(avgOrder, locale)}`, `${formatCurrency(avgOrder, locale)} per order`)} icon={<Banknote size={17} />} tone="deep" />
        <StatCard
          label={bi('سطح همکاری', 'Account tier')}
          value={TIER_FA[company.tier]}
          hint={bi(`از ${formatDate(company.since, locale)}`, `Since ${formatDate(company.since, locale)}`)}
          icon={<BadgeCheck size={17} />}
          tone={company.tier === 'strategic' ? 'steel' : 'warning'}
        />
        <StatCard
          label={bi('اعتبار درگیر', 'Credit in use')}
          value={`${formatNumber(company.creditLimit ? Math.round((company.creditUsed / company.creditLimit) * 100) : 0, locale)}٪`}
          hint={bi(`از سقف ${formatCurrency(company.creditLimit, locale)}`, `of a ${formatCurrency(company.creditLimit, locale)} ceiling`)}
          icon={<Scale size={17} />}
          tone={company.creditUsed > company.creditLimit * 0.85 ? 'danger' : 'steel'}
        />
      </div>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* company (read-only, staff verified) */}
        <Card className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
                <Building2 size={20} />
              </span>
              <div>
                <h2 className="text-[15px] font-extrabold">{company.name}</h2>
                <p className="mt-0.5 text-[11.5px] text-white/40">
                  {company.city} · {bi('شناسهٔ ملی ثبت', 'National reg. ID')} <span className="display-num" dir="ltr">{company.taxId}</span>
                </p>
              </div>
            </div>
            <Badge tone={TIER_TONE[company.tier]}>{TIER_FA[company.tier]}</Badge>
          </div>

          <p className="mt-3 text-[11.5px] leading-6 text-white/45">{TIER_NOTE[company.tier]}</p>

          <dl className="mt-4 grid grid-cols-2 gap-2.5 text-[11.5px]">
            {[
              { k: bi('شروع همکاری', 'Partner since'), v: formatDate(company.since, locale) },
              { k: bi('شرایط پرداخت', 'Payment terms'), v: bi(`${formatNumber(company.paymentTermsDays, locale)} روز`, `${company.paymentTermsDays} days`) },
              { k: bi('گردش مالی', 'Lifetime value'), v: formatCurrency(company.lifetimeValue, locale) },
              { k: bi('سفارش فعال', 'Active orders'), v: formatNumber(company.activeOrders, locale) },
              { k: bi('تماس حقوقی', 'Company phone'), v: company.phone },
              { k: bi('رایانامه', 'Email'), v: company.email }
            ].map((row) => (
              <div key={row.k} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                <dt className="text-white/40">{row.k}</dt>
                <dd className="mt-1 truncate font-bold" dir={row.k === bi('رایانامه', 'Email') ? 'ltr' : undefined} title={row.v}>
                  {row.v}
                </dd>
              </div>
            ))}
          </dl>

          {manager ? (
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-primary/20 bg-primary/[0.05] p-3.5">
              <Avatar name={manager.nameFa} size={44} />
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-bold">{manager.nameFa}</p>
                <p className="mt-0.5 truncate text-[11px] text-white/45">
                  {manager.titleFa} — {bi('مدیر حساب شما در مهار', 'your MAHAR account manager')}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <a href={`mailto:${manager.email}?subject=${encodeURIComponent(`پروندهٔ ${company.name}`)}`}>
                  <Button variant="outline" size="sm">
                    <Mail size={14} /> {bi('رایانامه', 'Email')}
                  </Button>
                </a>
                <a href={`tel:${manager.phone}`}>
                  <Button size="sm">
                    <Phone size={14} /> {bi('تماس', 'Call')}
                  </Button>
                </a>
              </div>
            </div>
          ) : null}

          <div className={cn('mt-3.5 flex items-start gap-2.5 rounded-2xl border p-3.5', canSelfEditCustomer ? 'border-primary/25 bg-primary/[0.05]' : 'border-white/[0.07] bg-white/[0.02]')}>
            <ShieldCheck size={15} className={cn('mt-0.5 shrink-0', canSelfEditCustomer ? 'text-primary' : 'text-warning')} />
            <p className="text-[11px] leading-6 text-white/50">
              {bi(
                'شناسهٔ ملی، سطح همکاری و شرایط پرداخت توسط واحد مالی مهار احراز می‌شود و در این پنل قابل ویرایش نیست. برای اصلاح، از میز پشتیبانی تیکت مالی ثبت کنید.',
                'Tax ID, tier and payment terms are verified by MAHAR finance and cannot be edited here. Raise a finance ticket to request a change.'
              )}
            </p>
          </div>
          <Link to="/app/support" className="mt-2.5 inline-block text-[11.5px] font-semibold text-primary hover:underline">
            {bi('ثبت درخواست اصلاح اطلاعات حقوقی', 'Request a legal-data correction')}
          </Link>
        </Card>

        {/* editable contact */}
        <Card className="p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-extrabold">{bi('مخاطب مسئول خرید', 'Procurement contact')}</h2>
              <p className="mt-1 text-[11.5px] text-white/40">
                {bi('پاسخ استعلام‌ها و اعلان‌های سفارش به این شخص ارسال می‌شود.', 'RFQ answers and order alerts go to this person.')}
              </p>
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <Avatar name={form.avatarSeed || form.nameFa || me.nameFa} size={56} />
              <span className="text-[10px] text-white/30">{bi('پیش‌نمایش', 'preview')}</span>
            </div>
          </div>

          <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
            <Field label={bi('نام و نام خانوادگی (فارسی)', 'Full name (Persian)')}>
              <Input value={form.nameFa} onChange={(e) => setForm({ ...form, nameFa: e.target.value })} />
              {errors.nameFa ? <p className="mt-1 text-[11px] text-danger">{errors.nameFa}</p> : null}
            </Field>
            <Field label={bi('نام (انگلیسی) — در پیش‌فاکتور', 'Name (English) — used on proformas')}>
              <Input value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} dir="ltr" />
              {errors.nameEn ? <p className="mt-1 text-[11px] text-danger">{errors.nameEn}</p> : null}
            </Field>
            <Field label={bi('سمت سازمانی (فارسی)', 'Job title (Persian)')}>
              <Input value={form.titleFa} onChange={(e) => setForm({ ...form, titleFa: e.target.value })} placeholder={bi('مدیر تدارکات', 'Procurement manager')} />
              {errors.titleFa ? <p className="mt-1 text-[11px] text-danger">{errors.titleFa}</p> : null}
            </Field>
            <Field label={bi('سمت (انگلیسی)', 'Job title (English)')}>
              <Input value={form.titleEn} onChange={(e) => setForm({ ...form, titleEn: e.target.value })} dir="ltr" placeholder="Procurement manager" />
            </Field>
            <Field label={bi('رایانامه کاری', 'Work email')}>
              <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} dir="ltr" inputMode="email" />
              {errors.email ? <p className="mt-1 text-[11px] text-danger">{errors.email}</p> : null}
            </Field>
            <Field label={bi('شماره تماس', 'Phone')}>
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} dir="ltr" inputMode="tel" />
              {errors.phone ? <p className="mt-1 text-[11px] text-danger">{errors.phone}</p> : null}
            </Field>
            <Field label={bi('عکس پروفایل — عبارت ساخت تصویر', 'Avatar seed — builds the portrait tile')} className="sm:col-span-2" hint={bi('با تغییر این عبارت، رنگ و حرف اولیهٔ آواتار عوض می‌شود.', 'Changing this text shifts the avatar tint and initials.')}>
              <Input value={form.avatarSeed} onChange={(e) => setForm({ ...form, avatarSeed: e.target.value })} dir="ltr" />
            </Field>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={save} disabled={!dirty}>
              <Save size={14} /> {bi('ذخیرهٔ تغییرات', 'Save changes')}
            </Button>
            {dirty ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setForm({
                    nameFa: me.nameFa,
                    nameEn: me.nameEn,
                    titleFa: me.titleFa,
                    titleEn: me.titleEn,
                    email: me.email,
                    phone: me.phone,
                    avatarSeed: me.avatarSeed
                  });
                  setErrors({});
                }}
              >
                <RotateCcw size={14} /> {bi('بازگردانی', 'Discard')}
              </Button>
            ) : (
              <span className="text-[11px] text-white/35">{bi('تغییری برای ذخیره نیست', 'Nothing to save')}</span>
            )}
          </div>
          <div className="mt-3 flex items-center gap-2 text-[11px] text-white/40">
            <AtSign size={12} />
            {bi('شناسهٔ ورود شما', 'Your sign-in ID')} <span className="font-mono text-white/60" dir="ltr">{me.email}</span>
          </div>
        </Card>
      </div>

      {/* purchase history strip */}
      <Card className="mt-3.5 p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-extrabold">{bi('سابقهٔ خرید', 'Purchase record')}</h2>
            <p className="mt-1 text-[11.5px] text-white/40">
              {bi('بر پایهٔ سفارش‌های قطعی؛ سفارش‌های لغوشده در مبلغ شمارش نمی‌شوند.', 'Confirmed orders only; cancelled orders are excluded from totals.')}
            </p>
          </div>
          <Link to="/app/orders" className="text-[11.5px] font-semibold text-primary hover:underline">
            {bi('همهٔ سفارش‌ها', 'All orders')}
          </Link>
        </div>

        {orders.length ? (
          <>
            <div className="mt-3.5 grid gap-2.5 text-[11.5px] sm:grid-cols-3 xl:grid-cols-5">
              {[
                { k: bi('تعداد سفارش', 'Orders'), v: formatNumber(orders.length, locale) },
                { k: bi('مجموع مبلغ', 'Total value'), v: formatCurrency(spend, locale) },
                { k: bi('تحویل‌شده', 'Delivered'), v: `${formatNumber(delivered, locale)} / ${formatNumber(orders.length, locale)}` },
                { k: bi('پرداخت اعتباری', 'Paid on credit'), v: formatNumber(orders.filter((o) => o.paidWithCredit).length, locale) },
                { k: bi('آخرین سفارش', 'Last order'), v: orders[0] ? formatDate(orders[0].createdAt, locale) : '—' }
              ].map((cell) => (
                <div key={cell.k} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                  <p className="text-white/40">{cell.k}</p>
                  <p className="display-num mt-1 text-[13px] font-bold">{cell.v}</p>
                </div>
              ))}
            </div>

            <div className="mt-4 grid gap-3.5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
              <div>
                <p className="eyebrow">{bi('خانواده‌های پرترازش', 'Top equipment families')}</p>
                <ul className="mt-2.5 space-y-2">
                  {topFamilies.length ? (
                    topFamilies.map((f) => (
                      <li key={f.name}>
                        <div className="flex items-center justify-between gap-3 text-[12px]">
                          <span className="truncate font-semibold">{f.name}</span>
                          <span className="display-num shrink-0 text-white/55">{formatCurrency(f.value, locale)}</span>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                          <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${f.share}%` }} />
                        </div>
                        <p className="mt-1 text-[10.5px] text-white/30">{bi(`${formatNumber(f.share, locale)}٪ از گردش خرید`, `${f.share}% of total spend`)}</p>
                      </li>
                    ))
                  ) : (
                    <li className="text-[11.5px] text-white/40">{bi('مبلغ تفکیک‌شده‌ای وجود ندارد.', 'No spend to break down yet.')}</li>
                  )}
                </ul>
              </div>
              <div>
                <p className="eyebrow">{bi('تازه‌ترین وضعیت‌ها', 'Latest order states')}</p>
                <ul className="mt-2.5 space-y-2">
                  {orders.slice(0, 4).map((o) => (
                    <li key={o.id}>
                      <Link to={`/app/orders/${o.id}`} className="surface-soft flex items-center gap-3 p-2.5 transition hover:border-primary/35">
                        <span className="w-16 shrink-0 overflow-hidden rounded-lg border border-white/[0.06] bg-ink-950/40">
                          <MaharArt code={o.id} kind="jack" showLabels={false} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-mono text-[11px] text-white/45">{o.id}</span>
                          <span className="mt-0.5 block text-[11px] text-white/35">
                            {formatNumber(o.lines.length, locale)} {bi('قلم', 'lines')} · {formatDate(o.deliveryDate, locale)}
                          </span>
                        </span>
                        <span className="shrink-0 text-end">
                          <Badge tone={o.status === 'delivered' ? 'primary' : o.status === 'cancelled' ? 'danger' : 'steel'}>
                            {ORDER_STATUS_LABEL[o.status]}
                          </Badge>
                          <span className="display-num mt-1 block text-[11.5px] font-bold">{formatCurrency(o.total, locale)}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </>
        ) : (
          <div className="mt-3">
            <EmptyState
              icon={<UserRound size={20} />}
              title={bi('هنوز سفارشی ثبت نشده است', 'No orders on this profile')}
              description={bi('با ثبت استعلام یا افزودن تجهیزات به سبد، سابقهٔ خرید اینجا شکل می‌گیرد.', 'Start an RFQ or add equipment to your cart to build a purchase record.')}
              action={<Link to="/catalog"><Button size="sm">{bi('شروع از کاتالوگ', 'Start from the catalog')}</Button></Link>}
            />
          </div>
        )}
      </Card>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <h2 className="text-[13.5px] font-extrabold">{bi('خط مشی و شرایط', 'Policies and terms')}</h2>
          <ul className="mt-3 space-y-2.5 text-[11.5px] leading-6 text-white/50">
            <li className="flex items-start gap-2.5">
              <CalendarClock size={14} className="mt-0.5 shrink-0 text-primary" />
              {bi(`پیش‌فاکتورها ${formatNumber(db.settings.quoteValidDays, locale)} روز معتبرند و پس از آن قیمت‌ها بازبینی می‌شود.`, `Proformas stay valid for ${db.settings.quoteValidDays} days, after which prices are re-checked.`)}
            </li>
            <li className="flex items-start gap-2.5">
              <ShieldCheck size={14} className="mt-0.5 shrink-0 text-primary" />
              {bi('مسئولیت اجرای ایمنی داربست و بارگذاری قالب بر عهدهٔ پیمانکار کارگاه است؛ راهنماهای فنی مهار جنبهٔ مشاوره دارد.', 'Site safety, scaffolding erection and formwork loading remain the contractor’s responsibility; MAHAR guides are advisory.')}
            </li>
            <li className="flex items-start gap-2.5">
              <Banknote size={14} className="mt-0.5 shrink-0 text-primary" />
              {bi(`مالیات بر ارزش افزوده ${formatNumber(Math.round(db.settings.vatRate * 100), locale)}٪ روی فاکتور لحاظ می‌شود.`, `VAT of ${Math.round(db.settings.vatRate * 100)}% is applied on every invoice.`)}
            </li>
            <li className="flex items-start gap-2.5">
              <Phone size={14} className="mt-0.5 shrink-0 text-primary" />
              {bi('تغییر آدرس یا زمان تحویل فقط از طریق تیکت و پیش از بارگیری امکان‌پذیر است.', 'Address or delivery-time changes are accepted by ticket only, before loading.')}
            </li>
          </ul>
          <div className="mt-3.5 flex flex-wrap gap-2">
            <Link to="/about">
              <Button variant="outline" size="sm">{bi('دربارهٔ مهار و شرایط', 'About MAHAR & terms')}</Button>
            </Link>
            <Link to="/guides">
              <Button variant="ghost" size="sm">{bi('راهنمای فنی', 'Technical guides')}</Button>
            </Link>
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="text-[13.5px] font-extrabold">{bi('امنیت حساب', 'Account security')}</h2>
          <dl className="mt-3 space-y-2.5 text-[11.5px]">
            {[
              { k: bi('آخرین فعالیت', 'Last activity'), v: `${formatDateTime(me.lastActiveAt, locale)} (${relativeTime(me.lastActiveAt, locale)})` },
              { k: bi('نقش دسترسی', 'Role'), v: ROLE_LABEL_FA[me.role] },
              { k: bi('وضعیت حساب', 'Status'), v: me.status === 'active' ? bi('فعال', 'active') : me.status === 'invited' ? bi('دعوت‌شده', 'invited') : bi('معلّق', 'suspended') },
              { k: bi('ثبت این کاربر', 'User registered'), v: formatDate(me.joinedAt, locale) },
              { k: bi('شناسهٔ کاربری', 'User ID'), v: <span className="font-mono" dir="ltr">{me.id}</span> }
            ].map((row) => (
              <div key={row.k} className="flex items-start justify-between gap-3">
                <dt className="text-white/40">{row.k}</dt>
                <dd className="text-end font-semibold text-white/75">{row.v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-[11px] leading-6 text-white/40">
            {bi(
              'این نسخه نمایشی است: ورود با همان رایانامهٔ ثبت‌شده انجام می‌شود و نشستی برای ورود دومرحله‌ای فعال نیست. برای تغییر رایانامهٔ ورود، همین فرم را ذخیره کنید.',
              'This demo build signs in with the saved email only — two-factor is not enabled. Change the sign-in address by saving the form above.'
            )}
          </p>
          <Button
            variant="danger"
            size="sm"
            className="mt-3.5"
            onClick={() => {
              logout();
              toast(bi('از حساب خارج شدید', 'Signed out'), 'info');
              navigate('/login');
            }}
          >
            <LogOut size={14} /> {bi('خروج از حساب', 'Sign out')}
          </Button>
        </Card>
      </div>
    </div>
  );
}
