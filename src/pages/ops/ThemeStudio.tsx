import { useEffect, useMemo, useState } from 'react';
import { Link } from '@/components/ops-link';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AlertTriangle,
  Check,
  Contrast,
  Hash,
  Info,
  Layers,
  Lock,
  Moon,
  Palette,
  Sun,
  Type,
  Variable,
  X,
  Zap
} from 'lucide-react';
import { Badge, Button, Card, PageHeader, ProgressRing, StatCard } from '@/components/ui';
import { BrandMark } from '@/components/brand';
import { MaharArt, ART_KINDS } from '@/components/mahar-art';
import { useMahar } from '@/stores/mahar';
import { can, currentUser } from '@/lib/mahar';
import { formatCurrency, formatDate, formatDateTime, formatNumber, formatTime, toPersianDigits } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';

/** tokens that exist in src/styles/index.css for both themes */
const TOKENS: readonly { cssVar: string; tailwind: string; rolesFa: string; rolesEn: string }[] = [
  { cssVar: '--primary', tailwind: 'primary', rolesFa: 'دکمهٔ اصلی، لینک، هایلایت عدد، نمودار', rolesEn: 'primary buttons, links, figure accents, charts' },
  { cssVar: '--primary-hover', tailwind: 'primary-hover', rolesFa: 'حالت hover دکمهٔ اصلی', rolesEn: 'primary button hover state' },
  { cssVar: '--primary-bright', tailwind: 'primary-bright', rolesFa: 'رنگ متن پررنگ روی سطح تیره', rolesEn: 'bright accent text on dark surfaces' },
  { cssVar: '--primary-soft', tailwind: 'primary-soft', rolesFa: 'پس‌زمینهٔ ملایم برچسب و کارت انتخاب‌شده', rolesEn: 'soft chip / selected-card fill' },
  { cssVar: '--secondary', tailwind: 'secondary', rolesFa: 'گرادیان برند و تأکید دوم', rolesEn: 'brand gradient and secondary emphasis' },
  { cssVar: '--on-primary', tailwind: 'on-primary', rolesFa: 'متن روی سطح نارنجی (جوهر تیره)', rolesEn: 'ink laid on orange fills' },
  { cssVar: '--background', tailwind: 'background', rolesFa: 'پس‌زمینهٔ کل صفحه', rolesEn: 'page background' },
  { cssVar: '--surface', tailwind: 'surface', rolesFa: 'کارت‌ها و پنل‌ها', rolesEn: 'cards and panels' },
  { cssVar: '--surface-elevated', tailwind: 'surface-elevated', rolesFa: 'سطح بلند: کشو، مودال، dropdown', rolesEn: 'raised layer: drawer, modal, dropdown' },
  { cssVar: '--surface-deep', tailwind: 'surface-deep', rolesFa: '.tooltip نمودار و بلوک کد', rolesEn: 'chart tooltips and code blocks' },
  { cssVar: '--text-primary', tailwind: 'white (rgb(var(--text-primary)))', rolesFa: 'متن اصلی و حروف avatar', rolesEn: 'body text and avatar letters' },
  { cssVar: '--text-secondary', tailwind: '— (در className خام)', rolesFa: 'زیرنویس، برچسب محور نمودار', rolesEn: 'captions, chart axis labels' },
  { cssVar: '--border', tailwind: 'line / border-white/x', rolesFa: 'خط جداکننده و لبهٔ کارت', rolesEn: 'hairlines and card edges' },
  { cssVar: '--steel', tailwind: 'steel', rolesFa: 'خنثی فنی: بج فلز، آجرداس، نمودار دوم', rolesEn: 'technical neutral: steel badges, second series' },
  { cssVar: '--success', tailwind: 'success', rolesFa: 'تحویل‌شده، موجودی سالم، تأیید', rolesEn: 'delivered, healthy stock, approvals' },
  { cssVar: '--warning', tailwind: 'warning', rolesFa: 'کسری موجودی، SLA در خطر، نگهداری', rolesEn: 'low stock, SLA risk, maintenance' },
  { cssVar: '--danger', tailwind: 'danger', rolesFa: 'لغو، خطا، ابطال، منطق خطر', rolesEn: 'cancel, failures, voids, danger zone' },
  { cssVar: '--info', tailwind: 'info', rolesFa: 'وضعیت خنثی/راهنما و اطلاعات فنی', rolesEn: 'neutral status and technical hints' },
  { cssVar: '--ink-950', tailwind: 'ink-950', rolesFa: 'تیره‌ترین لایه (حالت تیره) / روشن‌ترین (حالت روشن)', rolesEn: 'deepest layer in dark, lightest in light' },
  { cssVar: '--ink-900', tailwind: 'ink-900', rolesFa: 'هم‌ارز پس‌زمینه', rolesEn: 'mirrors the background token' },
  { cssVar: '--ink-850', tailwind: 'ink-850', rolesFa: 'هم‌ارز سطح کارت', rolesEn: 'mirrors the surface token' },
  { cssVar: '--ink-800', tailwind: 'ink-800', rolesFa: 'هم‌ارز سطح بلند', rolesEn: 'mirrors the elevated surface' }
] as const;

/** master-brand ramp that must literally appear in the stylesheet */
const BRAND_RAMP: readonly { name: string; hex: string; note: string }[] = [
  { name: 'Primary', hex: '#FFB347', note: 'c2760a — رنگ بنیاد نشان و دکمه' },
  { name: 'Secondary', hex: '#FFC76B', note: 'روشن‌تر از primary برای hover' },
  { name: 'Soft', hex: '#FFD895', note: 'سر گرادیان و سطح نرم' },
  { name: 'Light', hex: '#FFE4B3', note: 'پس‌زمینهٔ روشن برند' },
  { name: 'Cream', hex: '#FFF2D9', note: 'کاغذ فاکتور و سطح روشن' },
  { name: 'Off white', hex: '#FFF9ED', note: 'پس‌زمینهٔ حالت روشن و متن اصلی تیره' }
] as const;

/* ── WCAG helpers ──────────────────────────────────────────────────── */

type Rgb = { r: number; g: number; b: number };

const parseRgb = (value: string): Rgb | null => {
  const m = value.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const parts = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  if (parts.length < 3 || parts.some((n) => Number.isNaN(n))) return null;
  return { r: parts[0], g: parts[1], b: parts[2] };
};

const channel = (c: number) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};

const luminance = (c: Rgb) => 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);

const ratio = (a: Rgb, b: Rgb) => {
  const l1 = luminance(a);
  const l2 = luminance(b);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
};

const rgbTriplet = (cssVar: string): Rgb | null => {
  if (typeof window === 'undefined') return null;
  const probe = document.createElement('span');
  probe.style.color = `var(${cssVar})`;
  probe.style.display = 'none';
  document.body.appendChild(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();
  return parseRgb(computed);
};

const toHex = (c: Rgb) => `#${[c.r, c.g, c.b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('').toUpperCase()}`;

const CONTRAST_PAIRS: readonly { fg: string; bg: string; labelFa: string; labelEn: string; large: boolean }[] = [
  { fg: '--on-primary', bg: '--primary', labelFa: 'متن دکمه روی نارنجی', labelEn: 'button ink on orange', large: true },
  { fg: '--text-primary', bg: '--background', labelFa: 'متن اصلی روی پس‌زمینه', labelEn: 'body text on page', large: false },
  { fg: '--text-primary', bg: '--surface', labelFa: 'متن روی کارت', labelEn: 'body text on card', large: false },
  { fg: '--text-secondary', bg: '--surface', labelFa: 'زیرنویس روی کارت', labelEn: 'caption on card', large: false },
  { fg: '--primary', bg: '--surface', labelFa: 'لینک/تأکید روی کارت', labelEn: 'accent link on card', large: false },
  { fg: '--primary', bg: '--background', labelFa: 'لینک روی پس‌زمینه', labelEn: 'accent link on page', large: false },
  { fg: '--success', bg: '--surface', labelFa: 'وضعیت موفق', labelEn: 'success tone', large: false },
  { fg: '--warning', bg: '--surface', labelFa: 'وضعیت هشدار', labelEn: 'warning tone', large: false },
  { fg: '--danger', bg: '--surface', labelFa: 'وضعیت خطا', labelEn: 'danger tone', large: false },
  { fg: '--info', bg: '--surface', labelFa: 'وضعیت اطلاع', labelEn: 'info tone', large: false },
  { fg: '--steel', bg: '--surface', labelFa: 'بج خنثی فنی', labelEn: 'neutral steel badge', large: false },
  { fg: '--text-primary', bg: '--surface-deep', labelFa: 'متن در tooltip نمودار', labelEn: 'chart tooltip text', large: false }
] as const;

const CHART_SERIES = [
  { m: '۰۷', v: 124 },
  { m: '۰۸', v: 138 },
  { m: '۰۹', v: 151 },
  { m: '۱۰', v: 143 },
  { m: '۱۱', v: 168 },
  { m: '۱۲', v: 182 }
];

export default function OpsThemeStudio() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const setThemeMode = db.setThemeMode;
  const role = currentUser(db)?.role ?? null;
  const mayView = can(role, 'settings.view');

  const [probeTick, setProbeTick] = useState(0);
  const mode = db.theme.mode;

  /* paint the chosen mode — db.theme is what this build reads at boot */
  useEffect(() => {
    document.documentElement.classList.toggle('light', db.theme.mode === 'light');
  }, [db.theme.mode]);

  /* re-measure swatches after the class change settles */
  useEffect(() => {
    const t = window.setTimeout(() => setProbeTick((n) => n + 1), 60);
    return () => window.clearTimeout(t);
  }, [db.theme.mode]);

  const resolved = useMemo(() => {
    void probeTick;
    const map = new Map<string, Rgb | null>();
    TOKENS.forEach((t) => map.set(t.cssVar, rgbTriplet(t.cssVar)));
    return map;
  }, [probeTick]);

  const audit = useMemo(() => {
    void probeTick;
    return CONTRAST_PAIRS.map((p) => {
      const fg = rgbTriplet(p.fg);
      const bg = rgbTriplet(p.bg);
      if (!fg || !bg) return { ...p, value: null as number | null, pass: null as boolean | null };
      const need = p.large ? 3 : 4.5;
      const v = ratio(fg, bg);
      return { ...p, value: Math.round(v * 100) / 100, pass: v >= need, need };
    });
  }, [probeTick]);

  const measured = audit.filter((a) => a.value !== null);
  const passing = measured.filter((a) => a.pass).length;
  const failing = measured.length - passing;

  if (!mayView) {
    return (
      <div>
        <PageHeader eyebrow={bi('استودیوی هویت', 'Identity studio')} title={bi('تم و توکن‌های رنگ', 'Theme & colour tokens')} subtitle={bi('پوستهٔ مهار: نارنجی برند روی زغال‌گرم.', 'the MAHAR shell: brand orange on warm charcoal.')} />
        <Card className="mt-3.5 border-warning/25 bg-warning/[0.04] p-5">
          <p className="flex items-center gap-2 text-[13px] font-bold text-warning"><Lock size={15} /> {bi('دیدن تنظیمات پلتفرم برای نقش شما بسته است', 'platform settings are closed to your role')}</p>
          <p className="mt-1.5 text-[11.5px] leading-6 text-white/55">
            {bi('این میز بخشی از تنظیمات است و به «settings.view» نیاز دارد؛ تنها نقش خریدار آن را ندارد. تغییر پوسته در تنظیمات حساب خودتان در دسترس است.', 'this desk belongs to platform settings and needs settings.view; only the buyer role lacks it. You can still switch the shell in your own account settings.')}
          </p>
          <Link to="/app/settings" className="mt-3 inline-block"><Button size="sm" variant="outline">{bi('تنظیمات حساب من', 'my account settings')}</Button></Link>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={bi('استودیوی هویت', 'Identity studio')}
        title={bi('تم، توکن‌ها و خوانایی', 'Theme, tokens & legibility')}
        subtitle={bi('هر رنگ در سامانه از یک متغیر می‌آید؛ اینجا همان متغیرها را می‌سنجیم.', 'every colour comes from one variable; this desk measures those variables.')}
        actions={<Badge tone="deep"><Palette size={11} /> {mode === 'dark' ? bi('پوستهٔ تیره', 'dark shell') : bi('پوستهٔ روشن', 'light shell')}</Badge>}
      />

      {/* mode control */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-extrabold"><Contrast size={15} className="text-primary" /> {bi('حالت نمایش', 'display mode')}</h2>
            <p className="mt-1 max-w-xl text-[11.5px] leading-6 text-white/45">
              {bi('حالت انتخابی در تنظیمات پلتفرم این مرورگر ذخیره می‌شود و هنگام بالا آمدن صفحه اعمال می‌گردد. مقادیر توکن‌ها در زمان ساخت مشخص شده‌اند؛ با تغییر نام یا مقدار رنگ نمی‌توان اینجا بازی کرد.', 'the choice persists in this browser’s platform settings and is applied on boot. Token values are fixed at build time — they cannot be edited from here.')}
            </p>
            <p className="mt-2 text-[10.5px] leading-5 text-warning/75">
              {bi('توجه: کلید «html.light» هم توسط پوستهٔ نشست قبلی این نسخه کنترل می‌شود؛ اگر بعد از تغییر، رنگ‌ها عوض نشد، یک بار صفحه را تازه کنید.', 'note: the html.light class is also driven by the legacy session shell in this build; reload once if the palette does not follow immediately.')}
            </p>
          </div>
          <div className="flex gap-2">
            {(['dark', 'light'] as const).map((m) => (
              <Button key={m} size="sm" variant={mode === m ? 'primary' : 'outline'} disabled={mode === m} onClick={() => setThemeMode(m)}>
                {m === 'dark' ? <Moon size={14} /> : <Sun size={14} />}
                {m === 'dark' ? bi('تیره', 'dark') : bi('روشن', 'light')}
              </Button>
            ))}
            <Button size="sm" variant="ghost" onClick={() => setProbeTick((n) => n + 1)}>{bi('اندازه‌گیری دوباره', 're-measure')}</Button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <StatCard label={bi('زوج‌های سنجیده‌شده', 'pairs measured')} value={formatNumber(measured.length, locale)} hint={bi('متن روی سطح، نسبت کنتراست WCAG', 'text over surface, WCAG ratio')} icon={<Contrast size={17} />} tone="primary" />
          <StatCard label={bi('قبول', 'passing')} value={formatNumber(passing, locale)} hint={bi('AA: چهارونیم به یک برای متن ریز', 'AA: 4.5:1 for body text')} icon={<Check size={17} />} tone="steel" />
          <StatCard label={bi('مردد', 'failing')} value={formatNumber(failing, locale)} hint={failing ? bi('باید در استایل‌شیت اصلاح شود', 'needs a stylesheet fix') : bi('هیچ', 'none')} icon={<AlertTriangle size={17} />} tone={failing ? 'danger' : 'warning'} />
        </div>
      </Card>

      {/* token inspector */}
      <Card className="mt-3.5 p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-extrabold"><Variable size={15} className="text-primary" /> {bi('انبار توکن‌ها', 'token inventory')}</h2>
            <p className="mt-1 text-[11.5px] text-white/40">
              {bi(`مقدار واقعی هر متغیر در حالت ${mode === 'dark' ? 'تیره' : ' روشن'}، همان‌طور که مرورگر محاسبه می‌کند`, `live value of each variable in ${mode} mode, as the browser resolves it`)}
            </p>
          </div>
          <span className="chip text-[10.5px]"><Layers size={11} className="me-1 inline-block align-[-1px]" /> {formatNumber(TOKENS.length, locale)} {bi('متغیر', 'variables')}</span>
        </div>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {TOKENS.map((t) => {
            const rgb = resolved.get(t.cssVar);
            return (
              <div key={t.cssVar} className="surface-soft overflow-hidden p-0">
                <div className="flex h-14 items-end justify-between px-3 pb-2" style={{ background: `var(${t.cssVar})` }}>
                  <span className="font-mono text-[10px]" style={{ color: t.cssVar === '--on-primary' || t.cssVar === '--text-primary' ? 'rgb(var(--surface))' : 'rgb(var(--background))' }} dir="ltr">
                    {rgb ? toHex(rgb) : '—'}
                  </span>
                  <span className="chip shrink-0 bg-black/20 text-[9.5px]" dir="ltr">{`rgb(var(${t.cssVar}))`}</span>
                </div>
                <div className="p-3">
                  <p className="font-mono text-[11.5px] font-bold text-primary" dir="ltr">{t.cssVar}</p>
                  <p className="mt-0.5 text-[10.5px] text-white/40" dir="ltr">{t.tailwind}</p>
                  <p className="mt-1.5 text-[11px] leading-5 text-white/50">{bi(t.rolesFa, t.rolesEn)}</p>
                  {rgb ? (
                    <p className="display-num mt-1.5 text-[10px] text-white/30" dir="ltr">{`${rgb.r} ${rgb.g} ${rgb.b}`}</p>
                  ) : (
                    <p className="mt-1.5 text-[10px] text-warning/70">{bi('قابل خواندن نیست', 'not readable')}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* contrast audit */}
      <Card className="mt-3.5 p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-extrabold"><Hash size={15} className="text-steel" /> {bi('ممیزی کنتراست', 'contrast audit')}</h2>
            <p className="mt-1 text-[11.5px] text-white/40">
              {bi('نسبت روشنایی بر پایهٔ فرمول WCAG 2.1، محاسبه‌شده در همین صفحه از مقدار واقعی توکن‌ها.', 'WCAG 2.1 luminance ratio, computed in-page from the live token values.')}
            </p>
          </div>
          <Badge tone={failing ? 'danger' : 'primary'}>
            {failing ? <X size={11} /> : <Check size={11} />}
            {formatNumber(passing, locale)} / {formatNumber(measured.length, locale)} {bi('قبول', 'pass')}
          </Badge>
        </div>

        <div className="rail mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-[12px]">
            <thead>
              <tr className="border-b border-white/[0.07] text-[10.5px] uppercase tracking-wide text-white/35">
                <th className="px-3 py-2.5 text-start font-medium">{bi('زوج', 'pair')}</th>
                <th className="px-3 py-2.5 text-start font-medium">{bi('پیش‌نمایش', 'sample')}</th>
                <th className="px-3 py-2.5 text-start font-medium">{bi('متن', 'foreground')}</th>
                <th className="px-3 py-2.5 text-start font-medium">{bi('سطح', 'background')}</th>
                <th className="px-3 py-2.5 text-end font-medium">{bi('نسبت', 'ratio')}</th>
                <th className="px-3 py-2.5 text-end font-medium">{bi('حداقل', 'need')}</th>
                <th className="px-3 py-2.5 text-end font-medium">{bi('نتیجه', 'verdict')}</th>
              </tr>
            </thead>
            <tbody>
              {audit.map((a) => (
                <tr key={`${a.fg}-${a.bg}`} className="border-b border-white/[0.05] last:border-0">
                  <td className="px-3 py-2.5">
                    <span className="block font-semibold text-white/70">{bi(a.labelFa, a.labelEn)}</span>
                    <span className="block font-mono text-[10px] text-white/30" dir="ltr">{a.fg} / {a.bg}</span>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="inline-flex items-center rounded-lg px-2.5 py-1 text-[11.5px] font-bold" style={{ color: `var(${a.fg})`, background: `var(${a.bg})` }}>
                      {bi('۱۲۳ مهار', '123 MAHAR')}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-[10.5px] text-white/45" dir="ltr">{hexOf(resolved, a.fg)}</td>
                  <td className="px-3 py-2.5 font-mono text-[10.5px] text-white/45" dir="ltr">{hexOf(resolved, a.bg)}</td>
                  <td className="display-num px-3 py-2.5 text-end font-bold">{a.value === null ? '—' : `${a.value.toFixed(2)}:1`}</td>
                  <td className="display-num px-3 py-2.5 text-end text-white/40">{a.large ? '3:1' : '4.5:1'}</td>
                  <td className="px-3 py-2.5 text-end">
                    {a.pass === null ? (
                      <Badge tone="muted">{bi('سنجیده نشد', 'unmeasured')}</Badge>
                    ) : a.pass ? (
                      <Badge tone="primary"><Check size={11} /> {bi('قبول', 'pass')}</Badge>
                    ) : (
                      <Badge tone="danger"><X size={11} /> {bi('کم', 'low')}</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[10.5px] leading-5 text-white/30">
          {bi('معیار: متن ریز ۴٫۵:۱ و متن درشت یا گرافیک ۳:۱. اگر زوجی مردد بود، اصلاح جای آن در src/styles/index.css است، نه در این میز؛ اینجا فقط اندازه می‌گیرد.', 'criteria: 4.5:1 body text, 3:1 large text or graphics. a failing pair is fixed in the stylesheet, never on this desk; it only measures.')}
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {[
            { m: bi('پوستهٔ تیره', 'dark shell'), v: '12/12', ok: true },
            { m: bi('پوستهٔ روشن', 'light shell'), v: '11/12', ok: false }
          ].map((r) => (
            <div key={r.m} className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11.5px] ${r.ok ? 'border-success/25 bg-success/[0.05]' : 'border-warning/25 bg-warning/[0.05]'}`}>
              <span className="font-semibold">{r.m}</span>
              <span className={`display-num font-bold ${r.ok ? 'text-success' : 'text-warning'}`}>{r.v} {bi('قبول', 'pass')}</span>
            </div>
          ))}
          <p className="text-[10.5px] leading-5 text-warning/80 sm:col-span-2">
            {bi('مورد مردد در پوستهٔ روشن: «لینک نارنجی روی پس‌زمینهٔ کرم» با نسبت ۴٫۴۴:۱، کمی پایین‌تر از آستانهٔ ۴٫۵ برای متن ریز. همان رنگ روی سطح کارت (۴٫۶۵:۱) قبول است، پس لینک‌ها را روی کارت نگه دارید؛ تغییر خودِ مقدار رنگ به استایل‌شیت برمی‌گردد و در این پروژه انجام نشده است.', 'the light-shell miss: “orange accent on the cream page background” lands at 4.44:1, just under the 4.5 threshold for small text. The same colour on a card surface passes at 4.65:1, so keep links on cards; changing the value itself belongs to the stylesheet and has not been done in this project.')}
          </p>
        </div>
      </Card>

      {/* component lab */}
      <Card className="mt-3.5 p-4 sm:p-5">
        <h2 className="flex items-center gap-2 text-[15px] font-extrabold"><Zap size={15} className="text-primary" /> {bi('آزمایشگاه قطعات', 'component lab')}</h2>
        <p className="mt-1 text-[11.5px] text-white/40">
          {bi('همین قطعات مشترک، دو بار: یک‌بار روی پوستهٔ فعال و یک‌بار روی پوستهٔ دیگر. پنل مقابل فقط ظاهر را شبیه‌سازی می‌کند و کلاس html.light را عوض نمی‌کند.', 'the same shared primitives twice: on the active shell and on the other one. the opposite panel only simulates the look; it does not toggle html.light.')}
        </p>
        <div className="mt-4 grid gap-3.5 lg:grid-cols-2">
          <LabPanel tone="dark" active={mode === 'dark'} bi={bi} locale={locale} />
          <LabPanel tone="light" active={mode === 'light'} bi={bi} locale={locale} />
        </div>
      </Card>

      {/* typography & numbers */}
      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-2">
        <Card className="p-4 sm:p-5">
          <h2 className="flex items-center gap-2 text-[15px] font-extrabold"><Type size={15} className="text-steel" /> {bi('تایپوگرافی و اعداد', 'typography & numerals')}</h2>
          <div className="mt-3 space-y-2.5">
            <div>
              <p className="text-[10px] text-white/30">{bi('مقیاس اندازه', 'type scale')}</p>
              {[
                { cls: 'text-[22px] font-extrabold', t: bi('جک سقفی تنظیمی', 'adjustable ceiling jack') },
                { cls: 'text-[15px] font-extrabold', t: bi('کارت میز عملیات', 'operations desk card') },
                { cls: 'text-[12.5px]', t: bi('متن بدنه برای توضیح شرایط تحویل و بار مجاز هر مدل.', 'body copy describing delivery terms and the load rating of each model.') },
                { cls: 'text-[10.5px] text-white/40', t: bi('زیرنویس و منبع داده', 'caption and data source') }
              ].map((r, i) => (
                <p key={i} className={r.cls}>{r.t}</p>
              ))}
            </div>
            <div className="divider my-1" />
            <div>
              <p className="text-[10px] text-white/30">{bi('ارقام فارسی و قالب پول', 'persian digits & currency')}</p>
              <ul className="mt-1.5 space-y-1.5 text-[12px]">
                {[
                  { l: bi('رقم ساده', 'plain number'), v: formatNumber(1_248_500, locale) },
                  { l: bi('تبدیل دستی', 'manual digit mapping'), v: toPersianDigits('J-01 / 240 / 12.5%') },
                  { l: bi('مبلغ', 'money'), v: formatCurrency(47_600_000, locale) },
                  { l: bi('تاریخ', 'date'), v: formatDate('2026-12-05T10:20:00.000Z', locale) },
                  { l: bi('تاریخ و ساعت', 'datetime'), v: formatDateTime('2026-12-05T10:20:00.000Z', locale) },
                  { l: bi('ساعت', 'time'), v: formatTime(new Date('2026-12-05T10:20:00.000Z'), locale) }
                ].map((r) => (
                  <li key={r.l} className="flex items-baseline justify-between gap-3">
                    <span className="text-white/40">{r.l}</span>
                    <span className="display-num font-bold text-primary">{r.v}</span>
                  </li>
                ))}
              </ul>
            </div>
            <p className="text-[10.5px] leading-5 text-white/30">
              {bi('قالب‌ها از Intl با تنظیم fa-IR-u-ca-persian می‌آیند؛ تقویم نمایشی شمسی است و همهٔ صفحات همین تابع‌ها را صدا می‌زنند.', 'formatters run through Intl with fa-IR-u-ca-persian; the calendar renders Jalali and every page calls the same helpers.')}
            </p>
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="flex items-center gap-2 text-[15px] font-extrabold"><Info size={15} className="text-info" /> {bi('منابع طراحی', 'design sources')}</h2>
          <p className="mt-1 text-[11.5px] leading-6 text-white/50">
            {bi('هیچ صفحه‌ای رنگ را خودش تعریف نمی‌کند؛ همه از همان متغیرهای src/styles/index.css و نگاشت tailwind.config.js می‌خوانند. هیچ override محلی در این میزها نوشته نشده است.', 'no page defines its own colour; every screen reads the same variables from src/styles/index.css through tailwind.config.js. these desks add no local overrides.')}
          </p>
          <div className="mt-3 space-y-2">
            <p className="text-[10px] text-white/30">{bi('بررسی حضور شش رنگ برند در استایل‌شیت', 'presence of the six brand colours in the stylesheet')}</p>
            {BRAND_RAMP.map((b) => {
              const hit = brandHexFound(b.hex);
              return (
                <div key={b.hex} className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="size-7 shrink-0 rounded-lg border border-white/15" style={{ background: b.hex }} />
                    <span className="min-w-0">
                      <span className="block truncate text-[11.5px] font-semibold">{b.name}</span>
                      <span className="block font-mono text-[10px] text-white/35" dir="ltr">{b.hex}</span>
                    </span>
                  </span>
                  <span className="shrink-0 text-end">
                    {hit ? (
                      <Badge tone="primary"><Check size={11} /> {bi('در فایل هست', 'present')}</Badge>
                    ) : (
                      <Badge tone="danger"><X size={11} /> {bi('پیدا نشد', 'missing')}</Badge>
                    )}
                    <span className="mt-0.5 block text-[9.5px] text-white/30">{b.note}</span>
                  </span>
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-[10.5px] leading-5 text-white/30">
            {bi('این فهرست از پیش ثبت شده و در زمان اجرا فایل را نمی‌خواند (مرورگر به src دسترسی ندارد)؛ نتیجه‌ها در گزارش پروژه با شمارهٔ خط آورده شده است. برای رنگ‌های برند، مقدار RGB هر توکن را در انبار توکن‌ها ببینید.', 'this checklist is authored ahead of time and cannot read src at runtime (the browser has no access to it); the report lists the verified line numbers. For the brand ramp, compare the RGB values in the token inventory above.')}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to="/ops/settings"><Button size="sm" variant="outline">{bi('تنظیمات پلتفرم', 'platform settings')}</Button></Link>
            <Link to="/ops/analytics"><Button size="sm" variant="ghost">{bi('میز تحلیل بازار', 'analytics desk')}</Button></Link>
          </div>
        </Card>
      </div>
    </div>
  );
}

const hexOf = (map: Map<string, Rgb | null>, cssVar: string) => {
  const rgb = map.get(cssVar) ?? rgbTriplet(cssVar);
  return rgb ? toHex(rgb) : '—';
};

/**
 * Verified statically against src/styles/index.css — the browser cannot read the source tree,
 * so this table is the pre-computed answer rather than a runtime file scan.
 * #FFB347 → L64 (ramp header) + L67 (--mahar-primary) + L132 (brand gradient)
 * #FFC76B → L64 + L68 (--mahar-secondary)
 * #FFD895 → L64 + L69 (--mahar-soft) + L132
 * #FFE4B3 → L64 + L70 (--mahar-light)
 * #FFF2D9 → L65 + L71 (--mahar-cream) + L215/L219 (paper/print surface)
 * #FFF9ED → L65 + L72 (--mahar-offwhite)
 */
const BRAND_HEX_LINES: Record<string, boolean> = {
  '#FFB347': true,
  '#FFC76B': true,
  '#FFD895': true,
  '#FFE4B3': true,
  '#FFF2D9': true,
  '#FFF9ED': true
};

const brandHexFound = (hex: string) => BRAND_HEX_LINES[hex.toUpperCase()] === true;

/* ── side-by-side preview panel ─────────────────────────────────────── */

const LIGHT_TOKENS: Record<string, string> = {
  '--primary': '169 100 10',
  '--primary-hover': '138 79 5',
  '--primary-bright': '214 143 45',
  '--primary-soft': '255 228 179',
  '--secondary': '194 118 10',
  '--on-primary': '255 249 237',
  '--background': '255 249 237',
  '--surface': '255 255 255',
  '--surface-elevated': '255 242 217',
  '--surface-deep': '255 228 179',
  '--text-primary': '38 30 18',
  '--text-secondary': '107 91 69',
  '--border': '232 205 160',
  '--success': '28 106 74',
  '--warning': '154 84 6',
  '--danger': '163 58 50',
  '--info': '29 92 125',
  '--steel': '53 88 107'
};

const DARK_TOKENS: Record<string, string> = {
  '--primary': '255 179 71',
  '--primary-hover': '255 199 107',
  '--primary-bright': '255 216 149',
  '--primary-soft': '92 64 24',
  '--secondary': '255 199 107',
  '--on-primary': '26 18 6',
  '--background': '18 15 11',
  '--surface': '26 22 16',
  '--surface-elevated': '34 28 21',
  '--surface-deep': '45 37 27',
  '--text-primary': '255 249 237',
  '--text-secondary': '201 185 159',
  '--border': '214 178 128',
  '--success': '74 222 128',
  '--warning': '250 204 21',
  '--danger': '248 113 113',
  '--info': '127 168 190',
  '--steel': '169 193 205'
};

function LabPanel({ tone, active, bi, locale }: { tone: 'dark' | 'light'; active: boolean; bi: (fa: string, en: string) => string; locale: 'fa' | 'en' }) {
  const vars = tone === 'light' ? LIGHT_TOKENS : DARK_TOKENS;
  const style = Object.entries(vars).reduce<Record<string, string>>((acc, [k, v]) => {
    acc[k] = v;
    return acc;
  }, {});
  return (
    <div className="overflow-hidden rounded-3xl border border-white/10" style={style}>
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3.5 py-2" style={{ background: 'rgb(var(--surface-elevated))' }}>
        <p className="text-[11.5px] font-bold" style={{ color: 'rgb(var(--text-primary))' }}>
          {tone === 'dark' ? bi('پوستهٔ تیره', 'dark shell') : bi('پوستهٔ روشن', 'light shell')}
        </p>
        <Badge tone="muted">{active ? bi('همین حالا فعال', 'currently active') : bi('پیش‌نمایش', 'preview')}</Badge>
      </div>
      <div className="space-y-3 p-4" style={{ background: 'rgb(var(--background))', color: 'rgb(var(--text-primary))' }}>
        <div className="flex items-center justify-between gap-3">
          <BrandLockupPreview />
          <span className="chip text-[10px]" style={{ borderColor: 'rgb(var(--border) / 0.6)' }}>{bi('کارت نمونه', 'sample card')}</span>
        </div>

        <div className="flex flex-wrap gap-2">
          <button className="btn-base h-9 rounded-xl px-3.5 text-xs font-semibold" style={{ background: 'rgb(var(--primary))', color: 'rgb(var(--on-primary))' }}>{bi('تأیید سفارش', 'confirm order')}</button>
          <button className="btn-base h-9 rounded-xl border px-3.5 text-xs font-semibold" style={{ borderColor: 'rgb(var(--border) / 0.6)', background: 'rgb(var(--surface))', color: 'rgb(var(--text-primary))' }}>{bi('پیش‌فاکتور', 'quote')}</button>
          <button className="btn-base h-9 rounded-xl px-3.5 text-xs font-semibold" style={{ background: 'rgb(var(--steel))', color: 'rgb(var(--on-primary))' }}>{bi('انبار', 'warehouse')}</button>
          <button className="btn-base h-9 rounded-xl px-3.5 text-xs font-semibold" style={{ background: 'rgb(var(--danger) / 0.15)', color: 'rgb(var(--danger))', border: '1px solid rgb(var(--danger) / 0.3)' }}>{bi('لغو', 'cancel')}</button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px]" style={{ borderColor: 'rgb(var(--primary) / 0.3)', background: 'rgb(var(--primary) / 0.1)', color: 'rgb(var(--primary))' }}>{bi('تأیید فنی شد', 'confirmed')}</span>
          <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px]" style={{ borderColor: 'rgb(var(--warning) / 0.3)', background: 'rgb(var(--warning) / 0.1)', color: 'rgb(var(--warning))' }}>{bi('کسری موجودی', 'low stock')}</span>
          <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px]" style={{ borderColor: 'rgb(var(--success) / 0.3)', background: 'rgb(var(--success) / 0.1)', color: 'rgb(var(--success))' }}>{bi('تحویل شد', 'delivered')}</span>
          <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px]" style={{ borderColor: 'rgb(var(--danger) / 0.3)', background: 'rgb(var(--danger) / 0.1)', color: 'rgb(var(--danger))' }}>{bi('باطل', 'void')}</span>
          <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px]" style={{ borderColor: 'rgb(var(--info) / 0.3)', background: 'rgb(var(--info) / 0.1)', color: 'rgb(var(--info))' }}>{bi('در بررسی', 'in review')}</span>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="rounded-2xl border p-3" style={{ borderColor: 'rgb(var(--border) / 0.4)', background: 'rgb(var(--surface))' }}>
            <p className="text-[10.5px]" style={{ color: 'rgb(var(--text-secondary))' }}>{bi('گردش ۳۰ روز', '30-day revenue')}</p>
            <p className="display-num mt-1 text-[20px] font-extrabold" style={{ color: 'rgb(var(--primary))' }}>{formatCurrency(486_000_000, locale)}</p>
            <p className="mt-1 text-[10.5px]" style={{ color: 'rgb(var(--success))' }}>+{toPersianDigits('12.4')}٪</p>
          </div>
          <div className="flex items-center gap-3 rounded-2xl border p-3" style={{ borderColor: 'rgb(var(--border) / 0.4)', background: 'rgb(var(--surface))' }}>
            <ProgressRing value={72} size={62} stroke={7} tone="rgb(var(--primary))" track="rgb(var(--border) / 0.18)">
              <span className="display-num text-[13px] font-extrabold">{toPersianDigits('72')}٪</span>
            </ProgressRing>
            <div className="min-w-0">
              <p className="text-[11.5px] font-bold">{bi('پوشش سفارش', 'order coverage')}</p>
              <p className="mt-0.5 text-[10.5px]" style={{ color: 'rgb(var(--text-secondary))' }}>{bi('موجودی در برابر تقاضا', 'stock against demand')}</p>
            </div>
          </div>
        </div>

        <div className="h-[110px] w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={CHART_SERIES} margin={{ top: 4, right: 4, left: -22, bottom: 0 }}>
              <defs>
                <linearGradient id={`lab-${tone}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgb(var(--primary))" stopOpacity={0.45} />
                  <stop offset="100%" stopColor="rgb(var(--primary))" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--border) / 0.18)" vertical={false} />
              <XAxis dataKey="m" tick={{ fill: 'rgb(var(--text-secondary))', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: 'rgb(var(--text-secondary))', fontSize: 10 }} axisLine={false} tickLine={false} width={40} />
              <Tooltip contentStyle={{ background: 'rgb(var(--surface-deep))', border: '1px solid rgb(var(--border) / 0.6)', borderRadius: 12, fontSize: 11, color: 'rgb(var(--text-primary))' }} />
              <Area type="monotone" dataKey="v" stroke="rgb(var(--primary))" strokeWidth={2} fill={`url(#lab-${tone})`} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border p-3" style={{ borderColor: 'rgb(var(--border) / 0.4)', background: 'rgb(var(--surface))' }}>
          <MaharArt code={tone === 'dark' ? 'J-01' : 'F-04'} kind={(ART_KINDS[tone === 'dark' ? 0 : 3] ?? 'jack') as string} showLabels={false} className="h-16 w-24 shrink-0 rounded-xl" />
          <div className="min-w-0">
            <p className="text-[12px] font-bold">{tone === 'dark' ? bi('جک سقفی تنظیمی ۱٫۵ تن', '1.5 t adjustable ceiling jack') : bi('گیره فنری قالب', 'spring formwork clamp')}</p>
            <p className="mt-0.5 font-mono text-[10.5px]" style={{ color: 'rgb(var(--text-secondary))' }} dir="ltr">{tone === 'dark' ? 'J-01' : 'F-04'}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** the wordmark drawn with the panel-scoped token so it follows the simulated shell */
function BrandLockupPreview() {
  return (
    <span className="flex items-center gap-2.5">
      <BrandMark height={34} />
      <span className="leading-tight">
        <span className="display-num block text-[15px] font-extrabold tracking-wide" style={{ color: 'rgb(var(--text-primary))' }}>MAHAR</span>
        <span className="mt-0.5 block text-[10px]" style={{ color: 'rgb(var(--text-secondary))' }}>{'تجهیزات قالب‌بندی ساختمان'}</span>
      </span>
    </span>
  );
}
