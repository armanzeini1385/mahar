import { useMemo, useState } from 'react';
import { Link } from '@/components/ops-link';
import {
  AlertTriangle,
  BadgeCheck,
  Banknote,
  Building,
  CalendarClock,
  Check,
  Clock,
  Instagram,
  Lock,
  Mail,
  MapPin,
  Percent,
  Phone,
  RotateCcw,
  Save,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Tag,
  Truck,
  Linkedin,
  Undo2,
  Wrench
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Textarea } from '@/components/ui';
import { BrandMark } from '@/components/brand';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import type { PlatformSettings } from '@/types/mahar';
import { can, currentUser } from '@/lib/mahar';
import { formatCurrency, formatNumber, toPersianDigits } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';

type Draft = Record<keyof PlatformSettings, string | boolean>;
type NumKey = keyof PlatformSettings;

const TEXT_KEYS: readonly (keyof PlatformSettings)[] = [
  'brandNameFa', 'brandNameEn', 'taglineFa', 'phone', 'email', 'address', 'city', 'workingHours', 'instagram', 'linkedin', 'taxId', 'announcementFa'
];
const NUM_KEYS: readonly (keyof PlatformSettings)[] = ['vatRate', 'freeShippingFrom', 'shippingFlat', 'creditDefault', 'quoteValidDays', 'responseSlaHours', 'minOrderAmount'];

/** numeric rules — ranges mirror how the store and pricing helpers consume each value */
const NUM_RULES: Partial<Record<keyof PlatformSettings, { min: number; max: number; fa: string; en: string; step?: number }>> = {
  vatRate: { min: 0, max: 0.3, fa: 'نرخ مالیات به صورت اعشاری است؛ ۰٫۱ یعنی ۱۰٪. بازهٔ مجاز ۰ تا ۰٫۳.', en: 'decimal fraction; 0.1 = 10%. allowed 0–0.3.' },
  freeShippingFrom: { min: 0, max: 5_000_000_000, fa: 'سقف ارسال رایگان باید عدد ریالی/تومانی غیرمنفی باشد.', en: 'must be a non-negative amount.' },
  shippingFlat: { min: 0, max: 500_000_000, fa: 'هزینهٔ ثابت ارسال نباید منفی باشد.', en: 'flat shipping cannot be negative.' },
  creditDefault: { min: 0, max: 10_000_000_000, fa: 'اعتبار پیش‌فرض شرکت تازه‌ثبت‌نام.', en: 'default credit for new companies.' },
  quoteValidDays: { min: 1, max: 90, fa: 'اعتبار پیش‌فاکتور بین ۱ تا ۹۰ روز.', en: 'quote validity between 1 and 90 days.' },
  responseSlaHours: { min: 1, max: 72, fa: 'تعهد پاسخ بین ۱ تا ۷۲ ساعت.', en: 'response SLA between 1 and 72 hours.' },
  minOrderAmount: { min: 0, max: 5_000_000_000, fa: 'حداقل مبلغ سفارش؛ صفر یعنی بدون کف.', en: 'order minimum; zero disables it.' }
};

const toDraft = (s: PlatformSettings): Draft => {
  const d = {} as Draft;
  TEXT_KEYS.forEach((k) => (d[k] = String(s[k] ?? '')));
  NUM_KEYS.forEach((k) => (d[k] = String(s[k] ?? '')));
  d.maintenanceMode = s.maintenanceMode;
  return d;
};

export default function OpsSettings() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const updateSettings = useMahar((s) => s.updateSettings);
  const resetDemo = useMahar((s) => s.resetDemo);
  const toast = useUi((s) => s.toast);
  const role = currentUser(db)?.role ?? null;
  const mayView = can(role, 'settings.view');
  const mayEdit = can(role, 'settings.edit');

  const [draft, setDraft] = useState<Draft>(() => toDraft(db.settings));
  const [confirmMaint, setConfirmMaint] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetWord, setResetWord] = useState('');

  const set = <K extends keyof PlatformSettings>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const dirtyKeys = useMemo(() => {
    const base = db.settings;
    return (Object.keys(draft) as (keyof PlatformSettings)[]).filter((k) => {
      if (typeof base[k] === 'boolean') return Boolean(draft[k]) !== Boolean(base[k]);
      if (typeof base[k] === 'number') return Number(draft[k]) !== base[k];
      return String(draft[k]) !== String(base[k]);
    });
  }, [draft, db.settings]);
  const dirty = dirtyKeys.length > 0;

  const errors = useMemo(() => {
    const e: Partial<Record<keyof PlatformSettings, string>> = {};
    if (!String(draft.brandNameFa).trim()) e.brandNameFa = bi('نام برند فارسی خالی نباشد', 'Persian brand name is required');
    if (!String(draft.brandNameEn).trim()) e.brandNameEn = bi('نام لاتین برند خالی نباشد', 'latin brand name is required');
    if (!/^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(String(draft.email).trim())) e.email = bi('قالب ایمیل درست نیست', 'email format is invalid');
    if (String(draft.phone).replace(/\D/g, '').length < 8) e.phone = bi('شماره تلفن حداقل ۸ رقم باشد', 'phone needs at least 8 digits');
    if (String(draft.taxId) && !/^\d{8,12}$/.test(String(draft.taxId).replace(/[^\d]/g, ''))) e.taxId = bi('شناسهٔ مالیاتی ۸ تا ۱۲ رقم است', 'tax id is 8–12 digits');
    if (!/^[\w.@-]+$/.test(String(draft.instagram).trim() || 'x')) e.instagram = bi('فقط حروف لاتین، رقم، نقطه، زیرخط و خط تیره', 'latin letters, digits, dot, underscore, hyphen');
    if (!/^[\w-]+$/.test(String(draft.linkedin).trim() || 'x')) e.linkedin = bi('فقط نام کاربری پروفایل، بدون آدرس کامل', 'profile slug only, not a full url');
    NUM_KEYS.forEach((k) => {
      const raw = String(draft[k]).trim();
      const n = Number(raw);
      const rule = NUM_RULES[k];
      if (raw === '' || Number.isNaN(n)) e[k] = bi('عدد لازم است', 'a number is required');
      else if (rule && (n < rule.min || n > rule.max)) e[k] = bi(rule.fa, rule.en);
    });
    return e;
  }, [draft, bi]);

  const hasErrors = Object.keys(errors).length > 0;

  /* derived previews — these read the draft so the preview reacts before saving */
  const vatPct = Math.round(Number(draft.vatRate || 0) * 1000) / 10;
  const sampleOrder = 25_000_000;
  const smallOrder = 6_400_000;
  const freeFrom = Number(draft.freeShippingFrom || 0);
  const flat = Number(draft.shippingFlat || 0);
  const shipFor = (amount: number) => (amount >= freeFrom ? 0 : flat);
  const vatFor = (amount: number) => Math.round(amount * Number(draft.vatRate || 0));

  const save = () => {
    if (!mayEdit || !dirty || hasErrors) return;
    const patch: Partial<PlatformSettings> = {};
    dirtyKeys.forEach((k) => {
      if (k === 'maintenanceMode') return;
      if ((NUM_KEYS as readonly string[]).includes(k)) (patch as Record<string, number>)[k] = Number(draft[k]);
      else (patch as Record<string, string>)[k] = String(draft[k]);
    });
    updateSettings(patch);
    toast(bi('تنظیمات ذخیره شد', 'settings saved'), 'success');
  };

  const revert = () => {
    setDraft(toDraft(db.settings));
    toast(bi('تغییرات برگشت خورد', 'changes reverted'), 'info');
  };

  const applyMaintenance = (next: boolean) => {
    updateSettings({ maintenanceMode: next });
    set('maintenanceMode', next);
    setConfirmMaint(false);
    toast(next ? bi('حالت نگهداری روشن شد', 'maintenance mode on') : bi('حالت نگهداری خاموش شد', 'maintenance mode off'), 'info');
  };

  if (!mayView) {
    return (
      <div>
        <PageHeader eyebrow={bi('تنظیمات پلتفرم', 'Platform settings')} title={bi('پیکربندی مهار', 'MAHAR configuration')} subtitle={bi('هویت برند، تماس، مالی، ارسال و سرویس.', 'brand identity, contact, finance, delivery and service.')} />
        <EmptyState
          icon={<Lock size={22} />}
          title={bi('دیدن تنظیمات برای نقش شما بسته است', 'settings are closed to your role')}
          description={bi('این میز به مجوز «settings.view» نیاز دارد. تنها نقش خریدار این مجوز را ندارد؛ بقیهٔ نقش‌های تیم آن را دارند.', 'this desk requires settings.view; only the buyer role lacks it.')}
          action={<Link to="/ops"><Button size="sm" variant="outline">{bi('بازگشت به میز فرمان', 'back to command')}</Button></Link>}
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={bi('تنظیمات پلتفرم', 'Platform settings')}
        title={bi(`پیکربندی ${db.settings.brandNameFa}`, `${db.settings.brandNameEn} configuration`)}
        subtitle={bi('هر مقدار اینجا، همان مقداری است که خریدار و کارکننده در سراسر سامانه می‌بینند.', 'every value here is what staff and buyers see across the platform.')}
        actions={
          <>
            <Badge tone={mayEdit ? 'primary' : 'muted'}>{mayEdit ? <BadgeCheck size={11} /> : <Lock size={11} />}{mayEdit ? bi('قابل ویرایش', 'editable') : bi('فقط مشاهده', 'read-only')}</Badge>
            {dirty ? <Badge tone="warning">{formatNumber(dirtyKeys.length, locale)} {bi('میدان تغییر کرده', 'fields changed')}</Badge> : null}
          </>
        }
      />

      {!mayEdit ? (
        <Card className="border-warning/25 bg-warning/[0.04] p-4">
          <p className="text-[12.5px] font-bold text-warning">{bi('ویرایش قفل است', 'editing is locked')}</p>
          <p className="mt-1 text-[11.5px] leading-6 text-white/55">
            {bi('نقش شما «settings.edit» ندارد؛ مقادیر را می‌خوانید ولی نمی‌توانید ذخیره کنید. میدان‌ها غیرفعال نشان داده شده‌اند، نه پنهان.', 'your role lacks settings.edit; values are visible but disabled rather than hidden.')}
          </p>
        </Card>
      ) : null}

      <div className="mt-3.5 grid items-start gap-3.5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {/* ── forms ── */}
        <div className="space-y-3.5">
          <Section
            icon={<Tag size={15} className="text-primary" />}
            title={bi('هویت برند', 'Brand identity')}
            note={bi('در سربرگ، فاکتور، امضای ایمیل و صفحهٔ درباره ما خوانده می‌شود.', 'used by the header, invoices, email signature and about page.')}
          >
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label={bi('نام برند (فارسی)', 'brand name (Persian)')} hint={errors.brandNameFa}>
                <Input value={String(draft.brandNameFa)} disabled={!mayEdit} onChange={(e) => set('brandNameFa', e.target.value)} placeholder="مهار" />
              </Field>
              <Field label={bi('نام برند (لاتین)', 'brand name (latin)')} hint={errors.brandNameEn}>
                <Input value={String(draft.brandNameEn)} disabled={!mayEdit} onChange={(e) => set('brandNameEn', e.target.value)} dir="ltr" placeholder="MAHAR" />
              </Field>
              <Field label={bi('شعار کوتاه', 'tagline')} className="sm:col-span-2" hint={bi('زیروند سربرگ و کارت معرفی', 'appears under the logo and on the intro card')}>
                <Input value={String(draft.taglineFa)} disabled={!mayEdit} onChange={(e) => set('taglineFa', e.target.value)} placeholder="تجهیزات قالب‌بندی ساختمان" />
              </Field>
              <Field label={bi('شناسهٔ مالیاتی', 'tax ID')} hint={errors.taxId ?? bi('برای درج روی فاکتور رسمی', 'printed on official invoices')}>
                <Input value={String(draft.taxId)} disabled={!mayEdit} onChange={(e) => set('taxId', e.target.value)} dir="ltr" inputMode="numeric" placeholder="1400887722" className="font-mono" />
              </Field>
            </div>
          </Section>

          <Section
            icon={<Phone size={15} className="text-steel" />}
            title={bi('تماس و شبکه‌ها', 'Contact & channels')}
            note={bi('پاوردی فاکتور، صفحهٔ تماس و بلوک پشتیبانی از همین میدان‌ها خوانده می‌شوند.', 'invoice footer, contact page and support block read these fields.')}
          >
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label={bi('تلفن فروش', 'sales phone')} hint={errors.phone}>
                <Input value={String(draft.phone)} disabled={!mayEdit} onChange={(e) => set('phone', e.target.value)} placeholder="۰۲۱۹۱۰۰۲۲۰۰" />
              </Field>
              <Field label={bi('ایمیل', 'email')} hint={errors.email}>
                <Input value={String(draft.email)} disabled={!mayEdit} onChange={(e) => set('email', e.target.value)} dir="ltr" inputMode="email" placeholder="sales@mahar.example" className="font-mono" />
              </Field>
              <Field label={bi('شهر مرکزی', 'head-office city')} hint={bi('در فهرست شهرهای پوشش‌دهی نمایش داده می‌شود', 'shown as the coverage anchor city')}>
                <Input value={String(draft.city)} disabled={!mayEdit} onChange={(e) => set('city', e.target.value)} placeholder="تهران" />
              </Field>
              <Field label={bi('ساعات کاری', 'working hours')} hint={bi('متن آزاد؛ همان چیزی که خریدار در نوار پشتیبانی می‌بیند', 'free text; shown verbatim in the support strip')}>
                <Input value={String(draft.workingHours)} disabled={!mayEdit} onChange={(e) => set('workingHours', e.target.value)} placeholder="شنبه تا چهارشنبه ۸ تا ۱۷" />
              </Field>
              <Field label={bi('نشانی انبار/دفتر', 'warehouse address')} className="sm:col-span-2" hint={bi('روی فاکتور و برگهٔ تحویل چاپ می‌شود', 'printed on invoices and delivery notes')}>
                <Textarea value={String(draft.address)} disabled={!mayEdit} onChange={(e) => set('address', e.target.value)} rows={2} className="text-[12px]" />
              </Field>
              <Field label={bi('کاربری اینستاگرام', 'Instagram handle')} hint={errors.instagram ?? bi('بدون @ و بدون آدرس کامل', 'without @ or full url')}>
                <div className="flex items-center gap-2">
                  <Instagram size={14} className="shrink-0 text-white/35" />
                  <Input value={String(draft.instagram)} disabled={!mayEdit} onChange={(e) => set('instagram', e.target.value)} dir="ltr" className="font-mono text-[12px]" placeholder="mahar.supply" />
                </div>
              </Field>
              <Field label={bi('نام کاربری لینکدین', 'LinkedIn slug')} hint={errors.linkedin}>
                <div className="flex items-center gap-2">
                  <Linkedin size={14} className="shrink-0 text-white/35" />
                  <Input value={String(draft.linkedin)} disabled={!mayEdit} onChange={(e) => set('linkedin', e.target.value)} dir="ltr" className="font-mono text-[12px]" placeholder="mahar-supply" />
                </div>
              </Field>
            </div>
          </Section>

          <Section
            icon={<Banknote size={15} className="text-primary" />}
            title={bi('مالیات، اعتبار و پیش‌فاکتور', 'VAT, credit & quotes')}
            note={bi('ماشین‌حساب سبد خرید و صدور فاکتور از همین اعداد تغذیه می‌شود.', 'the cart calculator and invoice issuing consume these numbers.')}
          >
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label={bi('نرخ مالیات بر ارزش افزوده', 'VAT rate')} hint={errors.vatRate ?? NUM_RULES.vatRate!.fa}>
                <div className="flex items-center gap-2">
                  <Percent size={14} className="shrink-0 text-white/35" />
                  <Input value={String(draft.vatRate)} disabled={!mayEdit} onChange={(e) => set('vatRate', e.target.value)} dir="ltr" inputMode="decimal" className="font-mono text-[12px]" />
                  <span className="display-num shrink-0 rounded-xl border border-primary/25 bg-primary/10 px-2.5 py-1.5 text-[12px] font-bold text-primary">{toPersianDigits(vatPct)}٪</span>
                </div>
              </Field>
              <Field label={bi('روزهای اعتبار پیش‌فاکتور', 'quote validity (days)')} hint={errors.quoteValidDays ?? bi('پس از آن، یادآوری انقضا فعال می‌شود', 'after that the expiry reminder workflow applies')}>
                <Input value={String(draft.quoteValidDays)} disabled={!mayEdit} onChange={(e) => set('quoteValidDays', e.target.value)} dir="ltr" inputMode="numeric" className="font-mono text-[12px]" />
              </Field>
              <Field label={bi('حداقل مبلغ سفارش', 'order minimum')} hint={errors.minOrderAmount ?? bi('زیر این مبلغ، ثبت سفارش بسته می‌ماند', 'checkout blocks below this amount')}>
                <Input value={String(draft.minOrderAmount)} disabled={!mayEdit} onChange={(e) => set('minOrderAmount', e.target.value)} dir="ltr" inputMode="numeric" className="font-mono text-[12px]" />
              </Field>
              <Field label={bi('اعتبار پیش‌فرض شرکت', 'default company credit')} hint={errors.creditDefault ?? bi('سقف اعتبار برای شرکتی که تازه ساخته می‌شود', 'limit granted to a newly onboarded company')}>
                <Input value={String(draft.creditDefault)} disabled={!mayEdit} onChange={(e) => set('creditDefault', e.target.value)} dir="ltr" inputMode="numeric" className="font-mono text-[12px]" />
              </Field>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {[sampleOrder, smallOrder].map((amt) => (
                <span key={amt} className="surface-soft inline-flex items-center gap-2 px-3 py-1.5 text-[11px]">
                  <span className="text-white/40">{formatCurrency(amt, locale)}</span>
                  <span className="text-white/20">→</span>
                  <span className="display-num font-bold text-primary">{formatCurrency(vatFor(amt), locale)} {bi('مالیات', 'VAT')}</span>
                </span>
              ))}
            </div>
          </Section>

          <Section
            icon={<Truck size={15} className="text-steel" />}
            title={bi('ارسال', 'Delivery')}
            note={bi('قاعدهٔ ارسال رایگان و هزینهٔ ثابت، همان‌جا که سبد خرید جمع می‌شود.', 'the free-shipping threshold and flat fee applied at checkout.')}
          >
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label={bi('ارسال رایگان از مبلغ', 'free shipping from')} hint={errors.freeShippingFrom}>
                <Input value={String(draft.freeShippingFrom)} disabled={!mayEdit} onChange={(e) => set('freeShippingFrom', e.target.value)} dir="ltr" inputMode="numeric" className="font-mono text-[12px]" />
              </Field>
              <Field label={bi('هزینهٔ ثابت ارسال', 'flat shipping fee')} hint={errors.shippingFlat}>
                <Input value={String(draft.shippingFlat)} disabled={!mayEdit} onChange={(e) => set('shippingFlat', e.target.value)} dir="ltr" inputMode="numeric" className="font-mono text-[12px]" />
              </Field>
            </div>
            <ul className="mt-3 space-y-1.5 text-[11.5px]">
              {[
                { amt: 25_000_000, label: bi('سفارش ۲۵ میلیونی', 'a 25M order') },
                { amt: 12_000_000, label: bi('سفارش ۱۲ میلیونی', 'a 12M order') },
                { amt: 3_000_000, label: bi('سفارش ۳ میلیونی', 'a 3M order') }
              ].map((row) => {
                const cost = shipFor(row.amt);
                return (
                  <li key={row.amt} className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                    <span className="text-white/55">{row.label}</span>
                    <span className={`display-num font-bold ${cost === 0 ? 'text-success' : 'text-primary'}`}>
                      {cost === 0 ? bi('ارسال رایگان', 'free delivery') : formatCurrency(cost, locale)}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-[10.5px] leading-5 text-white/30">
              {bi('توجه: تابع محاسبهٔ سبد در کد، آستانه و هزینهٔ ثابت را از ثابت‌های قیمت‌گذاری می‌خواند؛ این میدان‌ها تنظیمات پلتفرم را به‌روز می‌کنند و متن‌های راهنما از همین‌جا تغذیه می‌شوند.', 'note: the cart helper reads its thresholds from the pricing constants in code; these fields keep the platform config and guidance copy in sync.')}
            </p>
          </Section>

          <Section
            icon={<CalendarClock size={15} className="text-primary" />}
            title={bi('تعهد سرویس و اطلاع‌رسانی', 'Service commitment & announcement')}
            note={bi('تأخیر پاسخ و پیام نوار بالای سایت.', 'response SLA and the site banner message.')}
          >
            <div className="grid gap-3.5">
              <Field label={bi('تعهد پاسخ به استعلام (ساعت)', 'RFQ response SLA (hours)')} hint={errors.responseSlaHours ?? bi('سنجهٔ تأخیر در میز استعلام و گزارش روزانه', 'the delay metric on the RFQ desk and daily digest')}>
                <div className="flex items-center gap-2">
                  <Clock size={14} className="shrink-0 text-white/35" />
                  <Input value={String(draft.responseSlaHours)} disabled={!mayEdit} onChange={(e) => set('responseSlaHours', e.target.value)} dir="ltr" inputMode="numeric" className="w-28 font-mono text-[12px]" />
                  <span className="text-[11px] text-white/40">{bi('ساعت', 'hours')}</span>
                </div>
              </Field>
              <Field label={bi('پیام نوار اطلاع‌رسانی', 'announcement bar text')} hint={`${formatNumber(String(draft.announcementFa).length, locale)} ${bi('نویسه', 'chars')}`}>
                <Textarea value={String(draft.announcementFa)} disabled={!mayEdit} onChange={(e) => set('announcementFa', e.target.value)} rows={2} className="text-[12px]" />
              </Field>
              <div className="rounded-2xl border border-primary/20 bg-primary/[0.05] px-3.5 py-2.5">
                <p className="text-[10px] text-white/35">{bi('پیش‌نمایش نوار', 'banner preview')}</p>
                <p className="mt-1 text-[12px] font-semibold text-primary">
                  <Sparkles size={12} className="me-1.5 inline-block align-[-1px]" />
                  {String(draft.announcementFa).trim() || bi('(خالی — نوار چیزی نشان نمی‌دهد)', '(empty — the banner shows nothing)')}
                </p>
              </div>
            </div>
          </Section>

          <Section
            icon={<Wrench size={15} className="text-warning" />}
            title={bi('عملیات', 'Operations')}
            note={bi('کلید وضعیت سامانه که خریدار آن را در نوار بالایی می‌بیند.', 'the platform status switch buyers see in the top strip.')}
          >
            <div className={`rounded-2xl border p-3.5 ${Boolean(draft.maintenanceMode) ? 'border-danger/30 bg-danger/[0.05]' : 'border-success/25 bg-success/[0.05]'}`}>
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={Boolean(draft.maintenanceMode)}
                  disabled={!mayEdit}
                  onChange={(e) => (e.target.checked ? setConfirmMaint(true) : applyMaintenance(false))}
                  className="mt-0.5 size-4 accent-primary"
                />
                <span className="min-w-0">
                  <span className="block text-[12.5px] font-bold">{bi('حالت نگهداری', 'maintenance mode')}</span>
                  <span className="mt-0.5 block text-[11.5px] leading-6 text-white/55">
                    {bi('با روشن‌کردن، نشانگر بالای سامانه از «زنده» به «محلی» عوض می‌شود و متن نوار اطلاع‌رسانی جای پیام تبلیغاتی را می‌گیرد؛ یعنی خریدار می‌فهمد ثبت‌ها ممکن است با تأخیر پردازش شوند.', 'turning it on flips the top indicator from live to local, and the banner shows the maintenance notice instead of the promo line — buyers understand records may process late.')}
                  </span>
                  <span className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-semibold">
                    <span className={`size-2 rounded-full ${Boolean(draft.maintenanceMode) ? 'bg-warning' : 'bg-success'}`} />
                    {Boolean(draft.maintenanceMode) ? bi('اکنون: روشن', 'now: on') : bi('اکنون: خاموش', 'now: off')}
                  </span>
                </span>
              </label>
            </div>
            <p className="mt-2 text-[10.5px] leading-5 text-white/30">
              {bi('در این نسخه هیچ مسیری واقعاً بسته نمی‌شود؛ آنچه عوض می‌شود وضعیت اعلام‌شده به کاربر است. محدودسازی واقعی در سمت سرویس انجام می‌شود.', 'in this build no route is actually blocked — what changes is the status announced to users. real gating belongs to the server.')}
            </p>
          </Section>

          {/* danger zone */}
          <Card className="border-danger/25 bg-danger/[0.03] p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <ShieldAlert size={15} className="text-danger" />
              <h2 className="text-[15px] font-extrabold text-danger">{bi('منطقهٔ خطر', 'Danger zone')}</h2>
            </div>
            <p className="mt-1.5 text-[11.5px] leading-6 text-white/55">
              {bi('بازنشانی، تمام داده‌های این مرورگر را با داده نمونهٔ اولیه جایگزین می‌کند: محصولات، استعلام‌ها، سفارش‌ها، فاکتورها، کاربران، عامل‌ها، لاگ فعالیت و همین تنظیمات. کلید ذخیره‌شدهٔ «mahar-db» پاک و دوباره پر می‌شود.', 'reset replaces everything stored in this browser with the original seed data: products, RFQs, orders, invoices, users, agents, the activity log and these settings. The “mahar-db” storage key is rewritten from scratch.')}
            </p>
            <p className="mt-2 text-[11.5px] leading-6 text-warning/80">
              {bi('هیچ داده‌ای از سرور یا سیستم انبار پاک نمی‌شود؛ در این نسخه سروری وجود ندارد. اگر می‌خواهید فقط تنظیمات برگردد، «بازگردانی تغییرات» را بزنید.', 'no server or warehouse system is touched — this build has none. to undo only these settings, use “revert changes”.')}
            </p>
            <Button size="sm" variant="danger" className="mt-3" disabled={!mayEdit} onClick={() => { setResetOpen(true); setResetWord(''); }} title={mayEdit ? undefined : bi('به «settings.edit» نیاز دارد', 'requires settings.edit')}>
              <RotateCcw size={14} /> {bi('بازنشانی دادهٔ نمونه', 'reset demo data')}
            </Button>
          </Card>

          {/* save bar */}
          <div className="sticky bottom-3 z-20">
            <Card className="glass flex flex-wrap items-center justify-between gap-3 p-3.5">
              <p className="text-[11.5px] leading-6 text-white/50">
                {hasErrors ? (
                  <span className="font-bold text-danger"><AlertTriangle size={12} className="me-1 inline-block align-[-1px]" />{bi(`${formatNumber(Object.keys(errors).length, locale)} میدان مشکل دارد`, `${formatNumber(Object.keys(errors).length, locale)} fields need fixing`)}</span>
                ) : dirty ? (
                  bi(`${formatNumber(dirtyKeys.length, locale)} میدان تغییرکرده، هنوز ذخیره نشده`, `${formatNumber(dirtyKeys.length, locale)} unsaved field(s)`)
                ) : (
                  bi('همه‌چیز ذخیره شده است', 'everything is saved')
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="ghost" disabled={!dirty} onClick={revert}><Undo2 size={14} /> {bi('بازگردانی', 'revert')}</Button>
                <Button size="sm" disabled={!mayEdit || !dirty || hasErrors} onClick={save} title={!mayEdit ? bi('به «settings.edit» نیاز دارد', 'requires settings.edit') : hasErrors ? bi('اول خطاهای فرم را برطرف کنید', 'fix the form errors first') : undefined}>
                  <Save size={14} /> {bi('ذخیرهٔ تغییرات', 'save changes')}
                </Button>
              </div>
            </Card>
          </div>
        </div>

        {/* ── live impact preview ── */}
        <div className="space-y-3.5 xl:sticky xl:top-4">
          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('تأثیر بر محصول', 'what the product will show')}</h2>
            <p className="mt-1 text-[11.5px] text-white/40">{bi('پیش‌نمایش زنده از همان مقادیر؛ قبل از ذخیره به‌روز می‌شود.', 'live preview of the draft values — updates before you save.')}</p>

            <div className="mt-4 rounded-2xl border border-white/[0.07] bg-ink-950/60 p-4">
              <p className="text-[10px] text-white/30">{bi('سربرگ', 'header')}</p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <span className="flex items-center gap-2.5">
                  <BrandMark height={38} />
                  <span className="min-w-0">
                    <span className="display-num block text-[15px] font-extrabold leading-tight">
                      {String(draft.brandNameFa) || '—'} <span className="font-mono text-[11px] text-white/40" dir="ltr">{String(draft.brandNameEn) || ''}</span>
                    </span>
                    <span className="block truncate text-[10.5px] text-white/40">{String(draft.taglineFa) || '—'}</span>
                  </span>
                </span>
                <span className="chip text-[10.5px]"><MapPin size={10} className="me-1 inline-block align-[-1px]" />{String(draft.city) || '—'}</span>
              </div>
            </div>

            <div className="mt-3 rounded-2xl border border-white/[0.07] bg-ink-950/60 p-4">
              <p className="text-[10px] text-white/30">{bi('نوار اطلاع‌رسانی', 'announcement bar')}</p>
              <p className="mt-1.5 text-[12px] font-semibold text-primary">
                <Sparkles size={12} className="me-1.5 inline-block align-[-1px]" />
                {Boolean(draft.maintenanceMode)
                  ? bi('سامانه در حالت نگهداری است؛ برخی ثبت‌ها با تأخیر پردازش می‌شود.', 'platform under maintenance; some records process with delay.')
                  : String(draft.announcementFa).trim() || bi('(خالی — نوار چیزی نشان نمی‌دهد)', '(empty — the banner shows nothing)')}
              </p>
            </div>

            <div className="mt-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
              <p className="text-[10px] text-white/30">{bi('فاکتور رسمی', 'official invoice')}</p>
              <ul className="mt-2 space-y-1.5 text-[11.5px]">
                <li className="flex items-start justify-between gap-3"><span className="text-white/40">{bi('فروشنده', 'seller')}</span><span className="text-end font-bold">{String(draft.brandNameFa)} <span className="font-mono text-[10.5px] text-white/40" dir="ltr">({String(draft.brandNameEn)})</span></span></li>
                <li className="flex items-start justify-between gap-3"><span className="text-white/40">{bi('شناسهٔ مالیاتی', 'tax id')}</span><span className="font-mono text-[11px]" dir="ltr">{String(draft.taxId) || '—'}</span></li>
                <li className="flex items-start justify-between gap-3"><span className="shrink-0 text-white/40">{bi('نشانی', 'address')}</span><span className="line-clamp-2 text-end text-white/65">{String(draft.address) || '—'}</span></li>
                <li className="flex items-center justify-between gap-3"><span className="text-white/40">{bi('تماس', 'contact')}</span><span className="flex items-center gap-1.5 text-[11px]"><Phone size={11} className="text-white/30" />{String(draft.phone) || '—'}</span></li>
                <li className="flex items-center justify-between gap-3"><span className="text-white/40">{bi('ایمیل', 'email')}</span><span className="flex items-center gap-1.5 text-[11px]" dir="ltr"><Mail size={11} className="text-white/30" />{String(draft.email) || '—'}</span></li>
              </ul>
            </div>

            <div className="mt-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
              <p className="text-[10px] text-white/30">{bi('ماشین‌حساب سبد', 'cart calculator')}</p>
              <table className="mt-2 w-full text-[11.5px]">
                <thead>
                  <tr className="text-[10px] text-white/35">
                    <th className="py-1 text-start font-medium">{bi('مبلغ کالا', 'goods')}</th>
                    <th className="py-1 text-start font-medium">{bi('ارسال', 'shipping')}</th>
                    <th className="py-1 text-start font-medium">{bi('مالیات', 'VAT')}</th>
                    <th className="py-1 text-end font-medium">{bi('جمع', 'total')}</th>
                  </tr>
                </thead>
                <tbody>
                  {[3_000_000, 12_000_000, 25_000_000, 60_000_000].map((amt) => {
                    const total = amt + shipFor(amt) + vatFor(amt);
                    return (
                      <tr key={amt} className="border-t border-white/[0.05]">
                        <td className="display-num py-1.5 text-white/60">{formatCurrency(amt, locale)}</td>
                        <td className={`display-num py-1.5 ${shipFor(amt) === 0 ? 'text-success' : 'text-white/60'}`}>{shipFor(amt) === 0 ? bi('رایگان', 'free') : formatCurrency(shipFor(amt), locale)}</td>
                        <td className="display-num py-1.5 text-white/60">{formatCurrency(vatFor(amt), locale)}</td>
                        <td className="display-num py-1.5 text-end font-bold text-primary">{formatCurrency(total, locale)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-2 text-[10.5px] leading-5 text-white/30">
                {bi('اعداد بالا از نرخ مالیات و قواعد ارسال همین فرم حساب شده‌اند؛ مبالغ به تومان نمایش داده می‌شوند.', 'computed from the VAT rate and shipping rules in this form; amounts shown in toman.')}
              </p>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                <p className="text-[10px] text-white/30">{bi('تعهد پاسخ', 'response SLA')}</p>
                <p className="display-num mt-1 text-[22px] font-extrabold text-primary">{toPersianDigits(String(draft.responseSlaHours || 0))}<span className="ms-1 text-[11px] font-medium text-white/40">{bi('ساعت', 'hours')}</span></p>
                <p className="mt-1 text-[10.5px] leading-5 text-white/35">{bi('سنجهٔ تأخیر در میز استعلام و گزارش روزانهٔ عملیات.', 'the delay metric on the RFQ desk and daily digest.')}</p>
              </div>
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                <p className="text-[10px] text-white/30">{bi('اعتبار پیش‌فاکتور', 'quote validity')}</p>
                <p className="display-num mt-1 text-[22px] font-extrabold text-steel">{toPersianDigits(String(draft.quoteValidDays || 0))}<span className="ms-1 text-[11px] font-medium text-white/40">{bi('روز', 'days')}</span></p>
                <p className="mt-1 text-[10.5px] leading-5 text-white/35">{bi('یادآوری انقضا پس از همین تعداد روز فعال می‌شود.', 'the expiry reminder fires after these days.')}</p>
              </div>
            </div>

            <div className="mt-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5">
              <p className="text-[10px] text-white/30">{bi('ساعات کاری', 'working hours')}</p>
              <p className="mt-1 text-[12px] font-semibold">{String(draft.workingHours) || '—'}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <span className="chip text-[10px]"><Building size={10} className="me-1 inline-block align-[-1px]" />{String(draft.city) || '—'}</span>
                <span className="chip text-[10px]" dir="ltr">@{String(draft.instagram) || '—'}</span>
                <span className="chip text-[10px]" dir="ltr">in/{String(draft.linkedin) || '—'}</span>
              </div>
            </div>

            <div className="mt-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5">
              <p className="text-[10px] text-white/30">{bi('حداقل سفارش و اعتبار پیش‌فرض', 'order minimum & default credit')}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11.5px]">
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1"><ShoppingBag size={11} className="text-white/35" />{bi('کف سفارش', 'minimum')} <span className="display-num font-bold">{formatCurrency(Number(draft.minOrderAmount || 0), locale)}</span></span>
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1"><Banknote size={11} className="text-white/35" />{bi('اعتبار پیش‌فرض', 'default credit')} <span className="display-num font-bold">{formatCurrency(Number(draft.creditDefault || 0), locale)}</span></span>
              </div>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <h3 className="text-[13.5px] font-extrabold">{bi('چه چیزی از این تنظیمات استفاده می‌کند', 'who consumes these settings')}</h3>
            <ul className="mt-2.5 space-y-2 text-[11px] leading-6 text-white/50">
              <li className="surface-soft p-3">{bi('هویت برند → سربرگ، فاکتور، صفحهٔ درباره ما و برگهٔ چاپی.', 'brand identity → header, invoices, about page, print sheet.')}</li>
              <li className="surface-soft p-3">{bi('تماس و شبکه‌ها → پاوردی، فرم تماس و کارت پشتیبانی.', 'contact & channels → footer, contact form, support card.')}</li>
              <li className="surface-soft p-3">{bi('مالیات و ارسال → ماشین‌حساب سبد، فاکتور رسمی و گزارش مالی.', 'VAT & delivery → cart calculator, official invoice, finance report.')}</li>
              <li className="surface-soft p-3">{bi('تعهد پاسخ → سنجهٔ تأخیر استعلام و خلاصهٔ روزانهٔ عملیات.', 'response SLA → RFQ delay metric and the daily ops digest.')}</li>
              <li className="surface-soft p-3">{bi('حالت نگهداری → نشانگر وضعیت بالای سامانه و متن نوار.', 'maintenance mode → the top status dot and banner text.')}</li>
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link to="/ops/theme"><Button size="sm" variant="outline">{bi('استودیوی رنگ و تایپوگرافی', 'theme studio')}</Button></Link>
              <Link to="/ops/audit"><Button size="sm" variant="ghost">{bi('گزارش تغییرات', 'change log')}</Button></Link>
            </div>
          </Card>
        </div>
      </div>

      {/* maintenance confirm */}
      <Modal
        open={confirmMaint}
        onClose={() => setConfirmMaint(false)}
        title={bi('روشن‌کردن حالت نگهداری؟', 'turn on maintenance mode?')}
        description={bi('خریدار و کارکننده بلافاصله وضعیت را در نوار بالای سامانه می‌بینند.', 'staff and buyers see the status in the top strip immediately.')}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setConfirmMaint(false)}>{bi('خاموش بماند', 'keep it off')}</Button>
            <Button variant="danger" size="sm" onClick={() => applyMaintenance(true)}><Wrench size={14} /> {bi('روشن کن', 'turn it on')}</Button>
          </>
        }
      >
        <ul className="space-y-2.5 text-[11.5px] leading-6 text-white/60">
          <li className="surface-soft flex items-start gap-2.5 p-3"><MapPin size={14} className="mt-0.5 shrink-0 text-warning" />{bi('نشانگر بالای سامانه از «زنده» به «محلی» تغییر می‌کند.', 'the top indicator switches from live to local.')}</li>
          <li className="surface-soft flex items-start gap-2.5 p-3"><AlertTriangle size={14} className="mt-0.5 shrink-0 text-warning" />{bi('نوار اطلاع‌رسانی به‌جای پیام تبلیغاتی، هشدار نگهداری نشان می‌دهد.', 'the banner swaps the promo line for the maintenance notice.')}</li>
          <li className="surface-soft flex items-start gap-2.5 p-3"><Lock size={14} className="mt-0.5 shrink-0 text-warning" />{bi('در این نسخه هیچ صفحه‌ای واقعاً بسته نمی‌شود؛ ثبت سفارش همچنان کار می‌کند. برای قطع واقعی، سمت سرویس لازم است.', 'no page is really blocked here; checkout still works. hard gating needs the server side.')}</li>
        </ul>
      </Modal>

      {/* reset confirm */}
      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title={bi('بازنشانی دادهٔ نمونه', 'reset demo data')}
        description={bi('برای ادامه، واژهٔ «بازنشانی» را دقیقاً بنویسید.', 'type «بازنشانی» exactly to continue.')}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setResetOpen(false)}>{bi('انصراف', 'cancel')}</Button>
            <Button
              variant="danger"
              size="sm"
              disabled={resetWord.trim() !== 'بازنشانی'}
              onClick={() => {
                resetDemo();
                setResetOpen(false);
                setDraft(toDraft(db.settings));
                toast(bi('دادهٔ نمونه بازنشانی شد', 'demo data reset'), 'info');
              }}
            >
              <RotateCcw size={14} /> {bi('بازنشانی کن', 'reset now')}
            </Button>
          </>
        }
      >
        <ul className="space-y-2 text-[11.5px] leading-6 text-white/60">
          <li>{bi('همهٔ تغییرات این مرورگر پاک می‌شود: سفارش‌ها، استعلام‌ها، موجودی، فاکتورها، کاربران، عامل‌ها، لاگ فعالیت، گزارش اتوماسیون و تنظیمات.', 'every change in this browser is cleared: orders, RFQs, stock, invoices, users, agents, audit log, automation runs and settings.')}</li>
          <li>{bi('محل ذخیره‌سازی «mahar-db» با دادهٔ نمونهٔ اولیه بازنویسی می‌شود و نشست جاری به همان کاربر نمونه برمی‌گردد.', 'the “mahar-db” storage slot is rewritten from the initial seed and the session returns to the sample user.')}</li>
          <li className="text-warning/85">{bi('هیچ سرور، انبار یا سامانهٔ مالی واقعی درگیر نیست؛ چیزی بیرون از این مرورگر تغییر نمی‌کند.', 'no server, warehouse or accounting system is involved; nothing outside this browser changes.')}</li>
        </ul>
        <Field label={bi('تأیید', 'confirmation')} className="mt-3">
          <Input value={resetWord} onChange={(e) => setResetWord(e.target.value)} placeholder="بازنشانی" />
        </Field>
        {resetWord.trim() === 'بازنشانی' ? (
          <p className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-success"><Check size={12} /> {bi('واژه درست است — دکمه فعال شد', 'word matches — button enabled')}</p>
        ) : null}
      </Modal>
    </div>
  );
}

function Section({ icon, title, note, children }: { icon: React.ReactNode; title: string; note: string; children: React.ReactNode }) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start gap-2.5">
        <span className="icon-tile mt-0.5">{icon}</span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-extrabold">{title}</h2>
          <p className="mt-0.5 text-[11.5px] leading-6 text-white/40">{note}</p>
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </Card>
  );
}
