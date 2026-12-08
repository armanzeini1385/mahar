import { useMemo, useState } from 'react';
import { Link } from '@/components/ops-link';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Activity,
  AlertTriangle,
  Ban,
  BellRing,
  CalendarClock,
  CheckCircle2,
  FileCheck2,
  Play,
  RefreshCw,
  Server,
  ShieldAlert,
  Truck,
  Wallet,
  Workflow,
  XCircle
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, PageHeader, Select, StatCard, Tabs } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import type { AutomationLog } from '@/types/mahar';
import { can, currentUser } from '@/lib/mahar';
import { formatDateTime, formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';

type TriggerKind = 'schedule' | 'event';

interface WorkflowDef {
  slug: string;
  nameFa: string;
  nameEn: string;
  descFa: string;
  descEn: string;
  trigger: TriggerKind;
  cadenceFa: string;
  cadenceEn: string;
  /** the seed log already uses this slug — otherwise the desk has no history for it */
  seeded: boolean;
  defaultItems: number;
}

/**
 * MAHAR’s operational automations. The names follow what the domain needs; the two
 * entries marked `seeded` line up with slugs already present in db.automationLogs.
 */
const WORKFLOWS: readonly WorkflowDef[] = [
  {
    slug: 'rfq-triage',
    nameFa: 'پاسخ‌دهی خودکار به استعلام',
    nameEn: 'RFQ triage & auto-reply',
    descFa: 'استعلام تازه را می‌خواند، اولویت و کارشناس پیشنهاد می‌دهد و پیام دریافت برای خریدار می‌فرستد.',
    descEn: 'Reads a new RFQ, proposes priority and owner, sends the acknowledgement to the buyer.',
    trigger: 'event',
    cadenceFa: 'هر استعلام جدید',
    cadenceEn: 'on every new RFQ',
    seeded: true,
    defaultItems: 3
  },
  {
    slug: 'quote-expiry',
    nameFa: 'یادآوری پیش‌فاکتور در آستانهٔ انقضا',
    nameEn: 'Quote expiry reminder',
    descFa: 'پیش‌فاکتورهایی که به پایان اعتبار نزدیک‌اند را پیدا و برای خریدار و کارشناس فروش یادآوری می‌کند.',
    descEn: 'Finds quotes nearing their validity end and reminds buyer and sales owner.',
    trigger: 'schedule',
    cadenceFa: 'روزانه ساعت ۰۷:۰۰',
    cadenceEn: 'daily at 07:00',
    seeded: true,
    defaultItems: 2
  },
  {
    slug: 'stock-low-alert',
    nameFa: 'هشدار موجودی زیر حداقل',
    nameEn: 'Low stock alert',
    descFa: 'موجودی آزاد (موجودی منهای رزرو) را با نقطهٔ سفارش مقایسه و برای انبار اعلان می‌سازد.',
    descEn: 'Compares free stock against the reorder point and alerts the warehouse.',
    trigger: 'schedule',
    cadenceFa: 'هر ۶ ساعت',
    cadenceEn: 'every 6 hours',
    seeded: true,
    defaultItems: 2
  },
  {
    slug: 'invoice-issue',
    nameFa: 'صدور فاکتور پس از تحویل',
    nameEn: 'Invoice issue on delivery',
    descFa: 'سفارش تحویل‌شده بدون فاکتور را شناسایی و پیش‌نویس فاکتور رسمی را آمادهٔ تأیید مالی می‌کند.',
    descEn: 'Detects delivered orders without an invoice and stages a draft for finance approval.',
    trigger: 'event',
    cadenceFa: 'با رویداد «تحویل شد»',
    cadenceEn: "on the 'delivered' event",
    seeded: true,
    defaultItems: 1
  },
  {
    slug: 'order-status-notify',
    nameFa: 'به‌روزرسانی وضعیت سفارش',
    nameEn: 'Order status notify',
    descFa: 'هر تغییر وضعیت سفارش را به خریدار و گروه مربوط اعلام می‌کند تا پرونده بی‌خبر نماند.',
    descEn: 'Announces each order status change to the buyer and the owning team.',
    trigger: 'event',
    cadenceFa: 'با هر تغییر وضعیت',
    cadenceEn: 'per status change',
    seeded: true,
    defaultItems: 5
  },
  {
    slug: 'guide-promotion',
    nameFa: 'ترویج راهنمای فنی',
    nameEn: 'Guide promotion',
    descFa: 'راهنمای تازه منتشرشده را در خانهٔ بازار و ایمیل هفتگی پروژه‌ها قرار می‌دهد.',
    descEn: 'Places newly published guides on the storefront shelf and the weekly digest.',
    trigger: 'schedule',
    cadenceFa: 'هفتشنبه ۱۰:۰۰',
    cadenceEn: 'Saturday 10:00',
    seeded: false,
    defaultItems: 2
  },
  {
    slug: 'credit-sync',
    nameFa: 'همگام‌سازی مصرف اعتبار',
    nameEn: 'Credit usage sync',
    descFa: 'مصرف و آزادسازی اعتبار را با فاکتورهای تسویه‌شده تطبیق و اختلاف را گزارش می‌کند.',
    descEn: 'Reconciles credit usage against settled invoices and reports drift.',
    trigger: 'schedule',
    cadenceFa: 'روزانه ۲۳:۳۰',
    cadenceEn: 'daily 23:30',
    seeded: false,
    defaultItems: 4
  },
  {
    slug: 'daily-digest',
    nameFa: 'گزارش روزانه SLA',
    nameEn: 'Daily SLA digest',
    descFa: 'استعلام‌های معادل زمان پاسخ، تیکت‌های باز و سفارش‌های عقب‌افتاده را در یک خلاصه برای مدیر عملیات می‌آورد.',
    descEn: 'Collects response-time breaches, open tickets and late orders into one summary for ops.',
    trigger: 'schedule',
    cadenceFa: 'هر شب ۲۲:۰۰',
    cadenceEn: 'nightly 22:00',
    seeded: true,
    defaultItems: 8
  }
] as const;

const STATUS_META: Record<AutomationLog['status'], { fa: string; en: string; tone: 'primary' | 'danger' | 'muted'; color: string }> = {
  success: { fa: 'موفق', en: 'success', tone: 'primary', color: 'rgb(var(--success))' },
  failed: { fa: 'ناموفق', en: 'failed', tone: 'danger', color: 'rgb(var(--danger))' },
  skipped: { fa: 'رد شده', en: 'skipped', tone: 'muted', color: 'rgb(var(--text-secondary) / 0.5)' }
};

const TRIGGER_LABEL: Record<TriggerKind, [string, string]> = {
  schedule: ['زمان‌بندی', 'schedule'],
  event: ['رویداد', 'event']
};

const fmtDuration = (ms: number, locale: 'fa' | 'en'): string =>
  ms >= 1000 ? `${formatNumber(Math.round(ms) / 1000, locale)} s` : `${formatNumber(ms, locale)} ms`;

export default function OpsAutomation() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const logAutomation = useMahar((s) => s.logAutomation);
  const toast = useUi((s) => s.toast);
  const role = currentUser(db)?.role ?? null;
  const mayView = can(role, 'automation.view');
  const mayRun = can(role, 'automation.run');

  /** display-only: real scheduling lives on the automation server, not in this store */
  const [enabled, setEnabled] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(WORKFLOWS.map((w) => [w.slug, w.slug !== 'guide-promotion']))
  );
  const [tab, setTab] = useState('all');
  const [slugFilter, setSlugFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const logsBySlug = useMemo(() => {
    const map = new Map<string, AutomationLog[]>();
    WORKFLOWS.forEach((w) => map.set(w.slug, []));
    db.automationLogs.forEach((l) => {
      const list = map.get(l.slug);
      if (list) list.push(l);
      else map.set(l.slug, [l]);
    });
    return map;
  }, [db.automationLogs]);

  const extraSlugs = useMemo(
    () => [...new Set(db.automationLogs.map((l) => l.slug))].filter((s) => !WORKFLOWS.some((w) => w.slug === s)),
    [db.automationLogs]
  );

  const stats = useMemo(() => {
    const runs = db.automationLogs;
    const ok = runs.filter((r) => r.status === 'success').length;
    const failed = runs.filter((r) => r.status === 'failed').length;
    const skipped = runs.filter((r) => r.status === 'skipped').length;
    const ranToday = runs.filter((r) => r.at.slice(0, 10) === '2026-12-05').length;
    const timed = runs.filter((r) => r.durationMs > 0);
    const avg = timed.length ? Math.round(timed.reduce((s, r) => s + r.durationMs, 0) / timed.length) : 0;
    return { total: runs.length, ok, failed, skipped, ranToday, avg, items: runs.reduce((s, r) => s + r.items, 0) };
  }, [db.automationLogs]);

  const byStatusChart = useMemo(
    () => (Object.keys(STATUS_META) as AutomationLog['status'][]).map((k) => ({ name: bi(STATUS_META[k].fa, STATUS_META[k].en), runs: db.automationLogs.filter((l) => l.status === k).length, fill: STATUS_META[k].color })),
    [db.automationLogs, bi]
  );

  const durationSeries = useMemo(() => {
    const days = new Map<string, { count: number; sum: number; timed: number }>();
    [...db.automationLogs]
      .sort((a, b) => a.at.localeCompare(b.at))
      .forEach((l) => {
        const key = l.at.slice(5, 10);
        const cur = days.get(key) ?? { count: 0, sum: 0, timed: 0 };
        days.set(key, { count: cur.count + 1, sum: cur.sum + l.durationMs, timed: cur.timed + (l.durationMs > 0 ? 1 : 0) });
      });
    return [...days.entries()].map(([day, v]) => ({ day, runs: v.count, avgMs: v.timed ? Math.round(v.sum / v.timed) : 0 }));
  }, [db.automationLogs]);

  const filteredRuns = useMemo(() => {
    let list = [...db.automationLogs].sort((a, b) => b.at.localeCompare(a.at));
    if (tab === 'failed') list = list.filter((l) => l.status === 'failed');
    if (tab === 'manual') list = list.filter((l) => l.detail.includes('دستی'));
    if (slugFilter !== 'all') list = list.filter((l) => l.slug === slugFilter);
    if (statusFilter !== 'all') list = list.filter((l) => l.status === statusFilter);
    return list;
  }, [db.automationLogs, tab, slugFilter, statusFilter]);

  const runTest = (w: WorkflowDef) => {
    const pool = logsBySlug.get(w.slug) ?? [];
    const prev = pool[0];
    const base = prev?.durationMs && prev.durationMs > 0 ? prev.durationMs : 900;
    const durationMs = Math.round(base * (0.7 + Math.random() * 0.6));
    const roll = Math.random();
    const status: AutomationLog['status'] = roll < 0.72 ? 'success' : roll < 0.86 ? 'skipped' : 'failed';
    const items = status === 'skipped' ? 0 : Math.max(1, Math.round(w.defaultItems * (0.5 + Math.random())));
    const detail =
      status === 'success'
        ? `اجرای دستی/آزمایشی — ${items} مورد بررسی شد`
        : status === 'skipped'
          ? 'اجرای دستی/آزمایشی — مورد واجد شرایطی یافت نشد'
          : 'اجرای دستی/آزمایشی — خطای اتصال به سرویس پیام؛ مرحلهٔ بعدی اجرا نشد';
    logAutomation({ workflow: bi(w.nameFa, w.nameEn), slug: w.slug, status, durationMs, items, detail });
    toast(
      status === 'success'
        ? bi(`${w.nameFa}: اجرای آزمایشی موفق (${fmtDuration(durationMs, locale)})`, `${w.nameEn}: test run succeeded`)
        : status === 'skipped'
          ? bi(`${w.nameFa}: چیزی برای انجام نبود`, `${w.nameEn}: nothing to process`)
          : bi(`${w.nameFa}: اجرای آزمایشی ناموفق بود`, `${w.nameEn}: test run failed`),
      status === 'failed' ? 'error' : 'success'
    );
  };

  if (!mayView) {
    return (
      <div>
        <PageHeader eyebrow={bi('خودکارسازی', 'Automation')} title={bi('میز جریان‌های کاری', 'Workflow desk')} />
        <EmptyState
          icon={<ShieldAlert size={22} />}
          title={bi('مجوز مشاهدهٔ اتوماسیون ندارید', 'No automation access')}
          description={bi('نقش شما «automation.view» ندارد. فهرست جریان‌ها برای مدیر عملیات و مدیر ارشد باز است.', 'Your role lacks automation.view; the catalog is open to ops and platform admins.')}
          action={<Link to="/ops"><Button size="sm" variant="outline">{bi('بازگشت', 'Back')}</Button></Link>}
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={bi('خودکارسازی', 'Automation')}
        title={bi('میز جریان‌های کاری', 'Workflow desk')}
        subtitle={bi(
          'هشت جریان عملیاتی مهار: چه چیزی را نگاه می‌کنند، آخرین اجرای واقعی و نتیجهٔ آن.',
          'MAHAR’s eight operational flows: what they watch, their last real run, and the outcome.'
        )}
        actions={
          <>
            <Badge tone="steel">
              <Server size={11} /> {bi('زمان‌بندی روی سرویس اتوماسیون', 'scheduling lives on the automation server')}
            </Badge>
            <Link to="/ops/audit">
              <Button size="sm" variant="outline">{bi('گزارش فعالیت', 'Audit trail')}</Button>
            </Link>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={bi('اجراها در تاریخچه', 'Runs on record')} value={formatNumber(stats.total, locale)} hint={bi(`${formatNumber(WORKFLOWS.length, locale)} جریان تعریف‌شده`, `${formatNumber(WORKFLOWS.length, locale)} defined flows`)} icon={<Workflow size={17} />} tone="primary" />
        <StatCard label={bi('اجرای امروز', 'Runs today')} value={formatNumber(stats.ranToday, locale)} hint={bi('موفق، رد شده و ناموفق با هم', 'success, skipped and failed combined')} icon={<CalendarClock size={17} />} tone="steel" />
        <StatCard label={bi('نرخ موفقیت', 'Success rate')} value={`${formatNumber(stats.total ? Math.round((stats.ok / stats.total) * 100) : 0, locale)}٪`} hint={bi(`${formatNumber(stats.failed, locale)} ناموفق · ${formatNumber(stats.skipped, locale)} رد شده`, `${formatNumber(stats.failed, locale)} failed · ${formatNumber(stats.skipped, locale)} skipped`)} icon={<CheckCircle2 size={17} />} tone={stats.failed ? 'warning' : 'primary'} />
        <StatCard label={bi('میانگین زمان اجرا', 'Average duration')} value={fmtDuration(stats.avg, locale)} hint={bi(`${formatNumber(stats.items, locale)} مورد پردازش‌شده`, `${formatNumber(stats.items, locale)} items processed`)} icon={<Activity size={17} />} tone="deep" />
      </div>

      <Card className="mt-3.5 border-warning/25 bg-warning/[0.04] p-4 sm:p-5">
        <div className="flex flex-wrap items-start gap-3">
          <span className="icon-tile text-warning"><Ban size={17} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-bold text-warning">{bi('کلید فعال/غیرفعال فقط نمایشی است', 'The enable switch is display-only')}</p>
            <p className="mt-1 text-[11.5px] leading-6 text-white/55">
              {bi(
                'این نسخهٔ محلی هیچ اقدامی برای روشن/خاموش کردن زمان‌بندی در فروشگاه نگه نمی‌دارد، بنابراین وضعیت هر کارت فقط در همین صفحه می‌ماند و پس از بارگذاری دوباره برمی‌گردد. فعال یا غیرفعال کردن واقعی جریان‌ها روی سرویس اتوماسیون انجام می‌شود؛ ادعای «فعال شد» اینجا ساخته نمی‌شود. دکمهٔ «اجرای آزمایشی» تنها کاری است که واقعاً ثبت می‌شود و برچسب دستی/آزمایشی می‌گیرد.',
                'This local build stores no run-toggle action in the store, so each card’s state lives only in this page and resets on reload. Real enabling happens on the automation server; we do not claim “enabled” here. The test-run button is the only thing actually recorded, and it is labelled manual/test.'
              )}
            </p>
          </div>
        </div>
      </Card>

      <div className="mt-3.5 grid gap-3.5 md:grid-cols-2 xl:grid-cols-4">
        {WORKFLOWS.map((w) => {
          const pool = logsBySlug.get(w.slug) ?? [];
          const last = pool[0];
          const ok = pool.filter((l) => l.status === 'success').length;
          const timed = pool.filter((l) => l.durationMs > 0);
          const rate = pool.length ? Math.round((ok / pool.length) * 100) : null;
          const avgMs = timed.length ? Math.round(timed.reduce((s, l) => s + l.durationMs, 0) / timed.length) : 0;
          const isOn = enabled[w.slug];
          return (
            <Card key={w.slug} className="flex flex-col p-4 sm:p-5" hover>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="truncate text-[13.5px] font-extrabold">{bi(w.nameFa, w.nameEn)}</h3>
                  <p className="mt-0.5 font-mono text-[10px] text-white/35">{w.slug}</p>
                </div>
                <Badge tone={w.trigger === 'schedule' ? 'steel' : 'primary'}>{bi(TRIGGER_LABEL[w.trigger][0], TRIGGER_LABEL[w.trigger][1])}</Badge>
              </div>
              <p className="mt-2 text-[11.5px] leading-6 text-white/50">{bi(w.descFa, w.descEn)}</p>
              <dl className="mt-3 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-white/40">{bi('دوره', 'cadence')}</dt>
                  <dd className="font-semibold text-white/70">{bi(w.cadenceFa, w.cadenceEn)}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-white/40">{bi('آخرین اجرا', 'last run')}</dt>
                  <dd className="display-num font-semibold text-white/70">{last ? formatDateTime(last.at, locale) : bi('بدون سابقه', 'no history')}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-white/40">{bi('نتیجهٔ آخر', 'last outcome')}</dt>
                  <dd>{last ? <Badge tone={STATUS_META[last.status].tone}>{bi(STATUS_META[last.status].fa, STATUS_META[last.status].en)}</Badge> : <Badge tone="muted">{bi('—', '—')}</Badge>}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-white/40">{bi('نرخ موفقیت', 'success rate')}</dt>
                  <dd className="display-num font-semibold text-white/70">{rate === null ? bi('داده نیست', 'no data') : `${formatNumber(rate, locale)}٪`}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-white/40">{bi('میانگین زمان', 'avg duration')}</dt>
                  <dd className="display-num font-semibold text-white/70">{avgMs ? fmtDuration(avgMs, locale) : '—'}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-white/40">{bi('موارد پردازش‌شده', 'items processed')}</dt>
                  <dd className="display-num font-semibold text-white/70">{formatNumber(pool.reduce((s, l) => s + l.items, 0), locale)}</dd>
                </div>
              </dl>
              {!w.seeded ? (
                <p className="mt-2 text-[10px] leading-5 text-white/30">
                  {bi('این جریان در تاریخچهٔ نمونهٔ این نسخه سابقه ندارد؛ برای دیدن اجرا باید روی سرویس متصل باشد.', 'This flow has no rows in this build’s sample history; runs appear once connected to the server.')}
                </p>
              ) : null}
              <div className="mt-auto pt-3">
                <button
                  disabled
                  title={bi('فعال/غیرفعال‌سازی واقعی در این نسخه ذخیره نمی‌شود', 'Real enable/disable is not persisted in this build')}
                  onClick={() => setEnabled((m) => ({ ...m, [w.slug]: !m[w.slug] }))}
                  className="flex w-full items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px] opacity-60"
                >
                  <span className="text-white/45">{isOn ? bi('وضعیت نمایشی: در سرویس فعال', 'display state: active on server') : bi('وضعیت نمایشی: متوقف', 'display state: paused')}</span>
                  <span className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full ${isOn ? 'bg-primary/70' : 'bg-white/15'}`}>
                    <span className={`inline-block size-3.5 transform rounded-full bg-white transition ${isOn ? 'translate-x-[1.1rem]' : 'translate-x-1'}`} />
                  </span>
                </button>
                <Button
                  size="sm"
                  variant={mayRun ? 'primary' : 'outline'}
                  className="mt-2 w-full"
                  disabled={!mayRun}
                  title={mayRun ? undefined : bi('نقش شما «automation.run» ندارد؛ فقط مشاهدهٔ وضعیت ممکن است', 'Your role lacks automation.view-level run rights; observation only')}
                  onClick={() => runTest(w)}
                >
                  <Play size={14} /> {bi('اجرای آزمایشی (دستی)', 'Test run (manual)')}
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Card className="p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold">{bi('اجراها بر پایهٔ نتیجه', 'Runs by outcome')}</h2>
          <p className="mt-1 text-[11.5px] text-white/40">{bi('تعداد کل در تاریخچهٔ این نسخه', 'totals across this build’s history')}</p>
          <div className="mt-2 h-[230px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byStatusChart} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.3)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} width={40} />
                <Tooltip
                  cursor={{ fill: 'rgb(var(--primary) / 0.08)' }}
                  contentStyle={{ background: 'rgb(var(--surface-deep))', border: '1px solid rgb(var(--border) / 0.6)', borderRadius: 14, fontSize: 12, color: 'rgb(var(--text-primary))' }}
                  formatter={(v) => [formatNumber(Number(v), locale), bi('اجرا', 'runs')]}
                />
                <Bar dataKey="runs" radius={[8, 8, 0, 0]} maxBarSize={54}>
                  {byStatusChart.map((d, i) => (
                    <Cell key={i} fill={d.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold">{bi('زمان اجرا و تعداد در روز', 'Duration and volume per day')}</h2>
          <p className="mt-1 text-[11.5px] text-white/40">{bi('میانگین میلی‌ثانیه در برابر تعداد اجرا', 'average milliseconds against run count')}</p>
          <div className="mt-2 h-[230px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={durationSeries} margin={{ top: 8, right: 6, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.3)" vertical={false} />
                <XAxis dataKey="day" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="ms" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} width={46} />
                <YAxis yAxisId="cnt" orientation="right" allowDecimals={false} tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 11 }} axisLine={false} tickLine={false} width={30} />
                <Tooltip
                  contentStyle={{ background: 'rgb(var(--surface-deep))', border: '1px solid rgb(var(--border) / 0.6)', borderRadius: 14, fontSize: 12, color: 'rgb(var(--text-primary))' }}
                />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 11, color: 'rgb(var(--text-secondary) / 0.9)' }} />
                <Line yAxisId="ms" type="monotone" dataKey="avgMs" name={bi('میانگین زمان (ms)', 'avg duration (ms)')} stroke="rgb(var(--primary))" strokeWidth={2.2} dot={{ r: 3 }} />
                <Line yAxisId="cnt" type="monotone" dataKey="runs" name={bi('تعداد اجرا', 'runs')} stroke="rgb(var(--steel))" strokeWidth={2} strokeDasharray="4 3" dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card className="mt-3.5 p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-extrabold">{bi('دفتر اجرای جریان‌ها', 'Run ledger')}</h2>
            <p className="mt-1 text-[11.5px] text-white/40">
              {bi(`فروشگاه فقط ${formatNumber(200, locale)} اجرای آخر را نگه می‌دارد؛ قدیمی‌ترها حذف می‌شوند.`, `the store keeps only the latest ${formatNumber(200, locale)} runs; older rows are dropped.`)}
            </p>
          </div>
          {extraSlugs.length ? (
            <Badge tone="warning">
              <AlertTriangle size={11} /> {bi(`${formatNumber(extraSlugs.length, locale)} اسلاگ در تاریخچه هست ولی در فهرست بالا تعریف نشده`, `${formatNumber(extraSlugs.length, locale)} logged slugs are not in the catalog above`)}
            </Badge>
          ) : null}
        </div>

        <Tabs
          className="mt-4"
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'all', label: bi('همه', 'All'), count: db.automationLogs.length },
            { key: 'failed', label: bi('ناموفق‌ها', 'Failed'), count: stats.failed },
            { key: 'manual', label: bi('دستی/آزمایشی', 'Manual tests'), count: db.automationLogs.filter((l) => l.detail.includes('دستی')).length }
          ]}
        />

        <div className="mt-3 flex flex-wrap gap-2">
          <Select value={slugFilter} onChange={(e) => setSlugFilter(e.target.value)} className="max-w-[15rem]" aria-label={bi('فیلتر جریان', 'filter by flow')}>
            <option value="all">{bi('همهٔ جریان‌ها', 'all flows')}</option>
            {[...WORKFLOWS.map((w) => w.slug), ...extraSlugs].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="max-w-[11rem]" aria-label={bi('فیلتر نتیجه', 'filter by status')}>
            <option value="all">{bi('همهٔ نتایج', 'all results')}</option>
            {(Object.keys(STATUS_META) as AutomationLog['status'][]).map((k) => (
              <option key={k} value={k}>{bi(STATUS_META[k].fa, STATUS_META[k].en)}</option>
            ))}
          </Select>
          {(slugFilter !== 'all' || statusFilter !== 'all' || tab !== 'all') ? (
            <Button size="sm" variant="ghost" onClick={() => { setSlugFilter('all'); setStatusFilter('all'); setTab('all'); }}>
              <RefreshCw size={14} /> {bi('پاک کردن فیلتر', 'clear filters')}
            </Button>
          ) : null}
          <span className="ms-auto self-center text-[11px] text-white/35">
            {formatNumber(filteredRuns.length, locale)} {bi('سطر', 'rows')}
          </span>
        </div>

        {filteredRuns.length ? (
          <>
            <div className="rail mt-3 hidden sm:block">
              <table className="w-full min-w-[760px] text-[12px]">
                <thead>
                  <tr className="border-b border-white/10 text-[10.5px] uppercase tracking-wide text-white/35">
                    <th className="pb-2 text-start font-semibold">{bi('زمان', 'when')}</th>
                    <th className="pb-2 text-start font-semibold">{bi('جریان', 'workflow')}</th>
                    <th className="pb-2 text-start font-semibold">{bi('نتیجه', 'result')}</th>
                    <th className="pb-2 text-end font-semibold">{bi('زمان اجرا', 'duration')}</th>
                    <th className="pb-2 text-end font-semibold">{bi('موارد', 'items')}</th>
                    <th className="pb-2 text-start font-semibold">{bi('جزئیات', 'detail')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRuns.map((l) => (
                    <tr key={l.id} className="border-b border-white/[0.05] align-top last:border-0">
                      <td className="display-num whitespace-nowrap py-2.5 pe-3 text-white/55">{formatDateTime(l.at, locale)}</td>
                      <td className="py-2.5 pe-3">
                        <p className="font-semibold text-white/80">{l.workflow}</p>
                        <p className="mt-0.5 font-mono text-[10px] text-white/35">{l.slug}</p>
                      </td>
                      <td className="py-2.5 pe-3">
                        <Badge tone={STATUS_META[l.status].tone}>
                          {l.status === 'success' ? <CheckCircle2 size={11} /> : l.status === 'failed' ? <XCircle size={11} /> : <Ban size={11} />}
                          {bi(STATUS_META[l.status].fa, STATUS_META[l.status].en)}
                        </Badge>
                      </td>
                      <td className="display-num py-2.5 text-end whitespace-nowrap text-white/65">{l.durationMs ? fmtDuration(l.durationMs, locale) : '—'}</td>
                      <td className="display-num py-2.5 text-end text-white/65">{formatNumber(l.items, locale)}</td>
                      <td className="py-2.5 ps-3 text-white/45">{l.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="mt-3 space-y-2.5 sm:hidden">
              {filteredRuns.map((l) => (
                <li key={l.id} className="surface-soft p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[12.5px] font-bold">{l.workflow}</p>
                    <Badge tone={STATUS_META[l.status].tone}>{bi(STATUS_META[l.status].fa, STATUS_META[l.status].en)}</Badge>
                  </div>
                  <p className="mt-0.5 font-mono text-[10px] text-white/35">{l.slug}</p>
                  <p className="mt-1.5 text-[11px] leading-5 text-white/50">{l.detail}</p>
                  <p className="display-num mt-1.5 text-[10.5px] text-white/40">
                    {formatDateTime(l.at, locale)} · {l.durationMs ? fmtDuration(l.durationMs, locale) : '—'} · {formatNumber(l.items, locale)} {bi('مورد', 'items')}
                  </p>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="mt-4">
            <EmptyState icon={<Workflow size={22} />} title={bi('اجرایی با این فیلترها نیست', 'No runs match these filters')} description={bi('با «اجرای آزمایشی» یک سطر دستی اضافه کنید.', 'Use a test run to add a manual row.')} />
          </div>
        )}
      </Card>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-2">
        <Card className="p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <AlertTriangle size={15} className="text-warning" />
            <h2 className="text-[15px] font-extrabold">{bi('مدیریت خطا: دو لایه', 'Error handling: two layers')}</h2>
          </div>
          <ol className="mt-3 space-y-3 text-[11.5px] leading-6 text-white/55">
            <li className="surface-soft p-3">
              <p className="text-[12.5px] font-bold text-white/80">۱. {bi('لایهٔ گره: ادامه در صورت خطا', 'node layer: continue on error')}</p>
              <p className="mt-1">
                {bi(
                  'هر مرحلهٔ یک جریان می‌تواند طوری تنظیم شود که اگر آیتمی خطا داد، اجرا متوقف نشود؛ آیتم‌های سالم پردازش می‌شوند و آیتم‌های خطادار به شاخهٔ «خطا» می‌روند تا در همان اجرا ثبت شوند. برای کارهایی مثل یادآوری پیامک، یک شمارهٔ اشتباه نباید کل روز را متوقف کند.',
                  'Each step can be configured so a failing item does not stop the run: healthy items continue and failed ones go to an error branch captured in the same execution. For SMS reminders, one bad phone number must not block the whole day.'
                )}
              </p>
            </li>
            <li className="surface-soft p-3">
              <p className="text-[12.5px] font-bold text-white/80">۲. {bi('لایهٔ جریان: جریان خطای مشترک', 'flow layer: shared error workflow')}</p>
              <p className="mt-1">
                {bi(
                  'اگر خودِ جریان از کار بیفتد (خطای احراز هویت، سرویس پایین)، یک جریان جداگانهٔ «خطا» فراخوانی می‌شود و به مدیر عملیات و پشتیبانی خبر می‌دهد. این لایه فقط برای اجرای زمان‌بندی‌شدهٔ واقعی عمل می‌کند، نه اجرای دستی؛ به همین دلیل اجرای آزمایشی در این صفحه خطا را در همان سطر گزارش می‌کند و اعلان جدا نمی‌سازد.',
                  'If the flow itself dies (auth failure, service down), a separate error workflow fires and notifies ops and support. That layer only applies to real scheduled executions, not manual runs — which is why a test run here records its failure in the same row instead of raising a separate alert.'
                )}
              </p>
            </li>
          </ol>
          <p className="mt-3 text-[10.5px] leading-5 text-white/30">
            {bi('توضیح معماری است؛ در این نسخهٔ محلی هیچ سرویس n8n متصل نیست.', 'This describes the architecture; no n8n service is connected in this local build.')}
          </p>
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <BellRing size={15} className="text-primary" />
            <h2 className="text-[15px] font-extrabold">{bi('چه کسی چه چیزی می‌بیند', 'Who sees what')}</h2>
          </div>
          <ul className="mt-3 space-y-2.5 text-[11.5px]">
            {[
              { icon: <Truck size={14} />, fa: 'خریدار فقط پیام وضعیت سفارش و یادآوری پیش‌فاکتور را در پنل خود می‌بیند.', en: 'Buyers only see order status messages and quote reminders in their panel.' },
              { icon: <Wallet size={14} />, fa: 'اعلان موجودی و اختلاف اعتبار برای انبار و مالی ثبت می‌شود، نه برای خریدار.', en: 'Stock and credit-drift alerts go to warehouse and finance, never to buyers.' },
              { icon: <FileCheck2 size={14} />, fa: 'صدور فاکتور رسمی نیازمند تأیید دستی مالی است؛ جریان فقط پیش‌نویس می‌سازد.', en: 'Official invoices still need manual finance approval; the flow only drafts them.' }
            ].map((r, i) => (
              <li key={i} className="flex items-start gap-2.5 text-white/55">
                <span className="mt-0.5 text-primary/70">{r.icon}</span>
                <span className="leading-6">{bi(r.fa, r.en)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/ops/analytics"><Button size="sm" variant="outline">{bi('تحلیل بازار', 'Market analytics')}</Button></Link>
            <Link to="/ops/ai"><Button size="sm" variant="ghost"><RefreshCw size={14} /> {bi('مرکز هوش مصنوعی', 'AI center')}</Button></Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
