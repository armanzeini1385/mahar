import { useMemo, useState } from 'react';
import { Link } from '@/components/ops-link';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Activity,
  ArrowDownUp,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  Filter,
  Lock,
  MousePointerClick,
  RotateCcw,
  ScrollText,
  Search,
  Shapes,
  Users
} from 'lucide-react';
import { Avatar, Badge, Button, Card, EmptyState, Input, PageHeader, Select, StatCard } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import type { AuditLog, MaharDatabase } from '@/types/mahar';
import { can, currentUser, userById } from '@/lib/mahar';
import { formatDate, formatDateTime, formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';

/** the store keeps a ring buffer — read from src/stores/mahar.ts (slice(0, 400)) */
const AUDIT_CAP = 400;

type RangeKey = 'all' | '1' | '7' | '30' | '90';
type SortKey = 'desc' | 'asc';

/** Persian reading of every action string the store writes, plus the seeded legacy ones. */
const ACTION_LABEL_FA: Record<string, string> = {
  'auth.login': 'ورود به حساب',
  'auth.logout': 'خروج از حساب',
  'auth.switch': 'تغییر نقش / سوییچ کاربر',
  'address.delete': 'حذف نشانی',
  'catalog.toggle': 'تغییر وضعیت انتشار کالا',
  'catalog.status': 'تنظیم وضعیت کالای راهنما',
  'stock.adjust': 'اصلاح موجودی انبار',
  'rfq.create': 'ثبت استعلام جدید',
  'rfq.assign': 'واگذاری استعلام',
  'rfq.quote': 'صدور پیش‌فاکتور',
  'rfq.status': 'تغییر وضعیت استعلام',
  'rfq.accept': 'پذیرش پیش‌فاکتور توسط خریدار',
  'rfq.review': 'بازبینی فنی استعلام',
  'order.create': 'ثبت سفارش از سبد',
  'order.from_rfq': 'تبدیل استعلام به سفارش',
  'order.status': 'تغییر وضعیت سفارش',
  'order.confirm': 'تأیید فنی سفارش',
  'order.ship': 'ارسال سفارش',
  'order.cancel': 'لغو سفارش',
  'invoice.issue': 'صدور فاکتور',
  'invoice.pay': 'ثبت پرداخت فاکتور',
  'credit.usage': 'حرکت اعتبار شرکت',
  'ticket.create': 'ثبت تیکت پشتیبانی',
  'ticket.answer': 'پاسخ به تیکت',
  'ai.prompt': 'انتشار نسخهٔ دستور عامل',
  'settings.update': 'به‌روزرسانی تنظیمات پلتفرم'
};

const ENTITY_LABEL_FA: Record<string, string> = {
  user: 'کاربر',
  product: 'کالا',
  rfq: 'استعلام',
  order: 'سفارش',
  invoice: 'فاکتور',
  ticket: 'تیکت',
  company: 'شرکت',
  address: 'نشانی',
  platform: 'پلتفرم',
  agent: 'عامل هوش مصنوعی'
};

const actionLabel = (action: string) => ACTION_LABEL_FA[action] ?? action;
const entityLabel = (entity: string, fallbackFa: string, fallbackEn: string) =>
  ENTITY_LABEL_FA[entity] ?? (fallbackFa === entity ? fallbackEn : fallbackFa);

const DAY_MS = 86_400_000;
/** the seed snapshot is dated 2026-12-05, so windows are measured against it */
const SNAPSHOT_END = Date.parse('2026-12-06T00:00:00.000Z');

const inRange = (iso: string, days: number | null) => {
  if (days === null) return true;
  const t = Date.parse(iso);
  return !Number.isNaN(t) && t >= SNAPSHOT_END - days * DAY_MS && t <= SNAPSHOT_END + DAY_MS;
};

const TONE_BY_ENTITY: Record<string, string> = {
  order: 'rgb(var(--primary))',
  rfq: 'rgb(var(--steel))',
  product: 'rgb(var(--info))',
  invoice: 'rgb(var(--success))',
  ticket: 'rgb(var(--warning))',
  user: 'rgb(var(--danger))'
};

export default function OpsAudit() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const role = currentUser(db)?.role ?? null;
  const mayView = can(role, 'audit.view');

  const [query, setQuery] = useState('');
  const [entity, setEntity] = useState<'all' | string>('all');
  const [actor, setActor] = useState<'all' | string>('all');
  const [range, setRange] = useState<RangeKey>('all');
  const [sort, setSort] = useState<SortKey>('desc');
  const [limit, setLimit] = useState(25);
  const [expanded, setExpanded] = useState<string | null>(null);

  const entities = useMemo(() => [...new Set(db.auditLogs.map((l) => l.entity))].sort(), [db.auditLogs]);
  const actors = useMemo(() => {
    const ids = [...new Set(db.auditLogs.map((l) => l.actorId))];
    return ids
      .map((id) => ({ id, user: userById(db, id) }))
      .filter((a) => a.user)
      .sort((a, b) => (a.user!.nameFa > b.user!.nameFa ? 1 : -1));
  }, [db]);

  const rangeDays: number | null = range === 'all' ? null : Number(range);
  const rangeLabel: Record<RangeKey, string> = {
    all: bi('همهٔ بازه', 'all time'),
    '1': bi('۲۴ ساعت', '24 hours'),
    '7': bi('۷ روز', '7 days'),
    '30': bi('۳۰ روز', '30 days'),
    '90': bi('۹۰ روز', '90 days')
  };

  const scoped = useMemo(() => db.auditLogs.filter((l) => inRange(l.at, rangeDays)), [db.auditLogs, rangeDays]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scoped
      .filter((l) => (entity === 'all' ? true : l.entity === entity))
      .filter((l) => (actor === 'all' ? true : l.actorId === actor))
      .filter((l) => {
        if (!q) return true;
        const who = userById(db, l.actorId)?.nameFa ?? '';
        return `${l.action} ${actionLabel(l.action)} ${l.entity} ${l.entityId} ${l.detail} ${who}`.toLowerCase().includes(q);
      })
      .sort((a, b) => (sort === 'desc' ? b.at.localeCompare(a.at) : a.at.localeCompare(b.at)));
  }, [scoped, entity, actor, query, sort, db]);

  const stats = useMemo(() => {
    const actorsSet = new Set(scoped.map((l) => l.actorId));
    const entitiesSet = new Set(scoped.map((l) => l.entity));
    const counts = new Map<string, number>();
    scoped.forEach((l) => counts.set(l.action, (counts.get(l.action) ?? 0) + 1));
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    return {
      events: scoped.length,
      actors: actorsSet.size,
      entities: entitiesSet.size,
      topAction: top ? { action: top[0], n: top[1] } : null,
      filtered: rows.length
    };
  }, [scoped, rows.length]);

  const perDay = useMemo(() => {
    const m = new Map<string, number>();
    scoped.forEach((l) => m.set(l.at.slice(0, 10), (m.get(l.at.slice(0, 10)) ?? 0) + 1));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, n]) => ({ day: day.slice(5), n }));
  }, [scoped]);

  const byEntity = useMemo(() => {
    const m = new Map<string, number>();
    scoped.forEach((l) => m.set(l.entity, (m.get(l.entity) ?? 0) + 1));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([e, n]) => ({ e, n, fill: TONE_BY_ENTITY[e] ?? 'rgb(var(--primary))' }));
  }, [scoped]);

  const activeFilters = query.trim() !== '' || entity !== 'all' || actor !== 'all' || range !== 'all';

  if (!mayView) {
    return (
      <div>
        <PageHeader eyebrow={bi('گزارش فعالیت', 'Activity log')} title={bi('ممیزی عملیات', 'Operations audit')} subtitle={bi('هر تغییری در داده‌های پلتفرم، با چه کسی و چه زمانی.', 'Every platform change, by whom and when.')} />
        <EmptyState
          icon={<Lock size={22} />}
          title={bi('این میز برای نقش شما بسته است', 'this desk is closed to your role')}
          description={bi('دیدن گزارش فعالیت به مجوز «audit.view» نیاز دارد که فقط مدیر ارشد و مدیر عملیات دارند. فهرست دسترسی نقش‌ها را در میز تیم ببینید.', 'the audit view requires audit.view, held by the platform director and operations manager only. Role capabilities are listed on the team desk.')}
          action={
            <Link to="/ops/team">
              <Button size="sm" variant="outline">{bi('میز تیم و دسترسی', 'team & access')}</Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={bi('گزارش فعالیت', 'Activity log')}
        title={bi('ممیزی عملیات مهار', 'MAHAR operations audit')}
        subtitle={bi('چه کسی، چه چیزی را، کی تغییر داد — بدون خلاصه‌سازی و بدون حذف.', 'who changed what, when — unsummarised and undeleted.')}
        actions={
          <>
            <Badge tone="muted"><Clock size={11} /> {bi(`سقف لاگ ${formatNumber(AUDIT_CAP, locale)} رویداد`, `${formatNumber(AUDIT_CAP, locale)}-event cap`)}</Badge>
            <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-[12px] font-semibold transition hover:border-primary/40 hover:text-primary no-print">
              <FileText size={14} /> {bi('چاپ / خروجی', 'print / export')}
            </button>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={bi('رویداد در بازه', 'events in range')} value={formatNumber(stats.events, locale)} hint={rangeLabel[range]} icon={<Activity size={17} />} tone="primary" />
        <StatCard label={bi('کنش‌گران فعال', 'active actors')} value={formatNumber(stats.actors, locale)} hint={bi('کاربرانی که دست‌کم یک تغییر ثبت کرده‌اند', 'users with at least one recorded change')} icon={<Users size={17} />} tone="steel" />
        <StatCard label={bi('موجودیت‌های درگیر', 'entities touched')} value={formatNumber(stats.entities, locale)} hint={bi('سفارش، استعلام، کالا، فاکتور، …', 'orders, RFQs, products, invoices, …')} icon={<Shapes size={17} />} tone="deep" />
        <StatCard
          label={bi('پرکاربردترین اقدام', 'most frequent action')}
          value={stats.topAction ? actionLabel(stats.topAction.action) : '—'}
          hint={stats.topAction ? `${formatNumber(stats.topAction.n, locale)} بار در این بازه` : bi('رویدادی در این بازه نیست', 'no events in this range')}
          icon={<MousePointerClick size={17} />}
          tone="warning"
        />
      </div>

      {/* charts */}
      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Card className="p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold">{bi('رویداد در روز', 'events per day')}</h2>
          <p className="mt-1 text-[11.5px] text-white/40">{bi('شمارش خام رویدادهای ثبت‌شده، بر اساس تاریخ لاگ', 'raw event counts by logged date')}</p>
          {perDay.length ? (
            <div className="mt-2 h-[210px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={perDay} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.3)" vertical={false} />
                  <XAxis dataKey="day" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 10.5 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 10.5 }} axisLine={false} tickLine={false} width={40} />
                  <Tooltip
                    cursor={{ fill: 'rgb(var(--primary) / 0.08)' }}
                    contentStyle={{ background: 'rgb(var(--surface-deep))', border: '1px solid rgb(var(--border) / 0.6)', borderRadius: 14, fontSize: 12, color: 'rgb(var(--text-primary))' }}
                    formatter={(v) => [formatNumber(Number(v), locale), bi('رویداد', 'events')]}
                    labelFormatter={(l) => `${l}`}
                  />
                  <Bar dataKey="n" radius={[7, 7, 0, 0]} maxBarSize={34} fill="rgb(var(--primary))" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="mt-3"><EmptyState icon={<CalendarDays size={20} />} title={bi('در این بازه رویدادی نیست', 'no events in this window')} description={bi('بازه را بزرگ‌تر کنید.', 'widen the range.')} /></div>
          )}
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="text-[15px] font-extrabold">{bi('اقدام به تفکیک موجودیت', 'actions by entity')}</h2>
          <p className="mt-1 text-[11.5px] text-white/40">{bi('کدام بخش پلتفرم بیشتر دست‌خورده است', 'which area changes most')}</p>
          {byEntity.length ? (
            <ul className="mt-3 space-y-2.5">
              {byEntity.map((r) => {
                const max = Math.max(...byEntity.map((x) => x.n));
                return (
                  <li key={r.e}>
                    <button onClick={() => setEntity(r.e)} className="flex w-full items-center gap-2.5 text-start text-[11.5px]">
                      <span className="w-24 shrink-0 truncate text-white/55">{entityLabel(r.e, bi(r.e, r.e), r.e)}</span>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.07]" dir="ltr">
                        <span className="block h-full rounded-full" style={{ width: `${Math.round((r.n / max) * 100)}%`, background: r.fill }} />
                      </span>
                      <span className="display-num w-8 shrink-0 text-end font-bold">{formatNumber(r.n, locale)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-4 text-[11.5px] text-white/35">{bi('داده‌ای برای نمودار نیست.', 'nothing to chart.')}</p>
          )}
          <div className="mt-3 h-[120px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byEntity} layout="vertical" margin={{ top: 2, right: 8, left: 8, bottom: 2 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="e" width={70} tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: 'rgb(var(--primary) / 0.07)' }}
                  contentStyle={{ background: 'rgb(var(--surface-deep))', border: '1px solid rgb(var(--border) / 0.6)', borderRadius: 14, fontSize: 12, color: 'rgb(var(--text-primary))' }}
                  formatter={(v) => [formatNumber(Number(v), locale), bi('رویداد', 'events')]}
                />
                <Bar dataKey="n" radius={[0, 6, 6, 0]} barSize={12}>
                  {byEntity.map((d, i) => <Cell key={i} fill={d.fill} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* filters */}
      <Card className="no-print mt-3.5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 basis-56">
            <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/30" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={bi('جستجو در اقدام، جزئیات، شناسه یا کنش‌گر', 'search action, detail, id or actor')} className="ps-9" />
          </div>
          <div className="w-40 max-w-full">
            <Select value={entity} onChange={(e) => setEntity(e.target.value)} aria-label={bi('موجودیت', 'entity')}>
              <option value="all">{bi('همهٔ موجودیت‌ها', 'all entities')}</option>
              {entities.map((e) => (
                <option key={e} value={e}>{entityLabel(e, e, e)}</option>
              ))}
            </Select>
          </div>
          <div className="w-44 max-w-full">
            <Select value={actor} onChange={(e) => setActor(e.target.value)} aria-label={bi('کنش‌گر', 'actor')}>
              <option value="all">{bi('همهٔ کاربران', 'all users')}</option>
              {actors.map((a) => (
                <option key={a.id} value={a.id}>{a.user!.nameFa}</option>
              ))}
            </Select>
          </div>
          <div className="w-36 max-w-full">
            <Select value={range} onChange={(e) => { setRange(e.target.value as RangeKey); setLimit(25); }} aria-label={bi('بازهٔ زمانی', 'date range')}>
              {(Object.keys(rangeLabel) as RangeKey[]).map((k) => (
                <option key={k} value={k}>{rangeLabel[k]}</option>
              ))}
            </Select>
          </div>
          <Button size="sm" variant="outline" onClick={() => setSort(sort === 'desc' ? 'asc' : 'desc')}>
            <ArrowDownUp size={13} /> {sort === 'desc' ? bi('جدیدترین اول', 'newest first') : bi('قدیمی‌ترین اول', 'oldest first')}
          </Button>
          {activeFilters ? (
            <Button size="sm" variant="ghost" onClick={() => { setQuery(''); setEntity('all'); setActor('all'); setRange('all'); setLimit(25); }}>
              <RotateCcw size={13} /> {bi('پاک کردن', 'clear')}
            </Button>
          ) : null}
        </div>
        <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-white/35">
          <Filter size={12} />
          {formatNumber(stats.filtered, locale)} / {formatNumber(db.auditLogs.length, locale)} {bi('رویداد نمایش داده می‌شود', 'events shown')}
          {db.auditLogs.length >= AUDIT_CAP ? (
            <span className="text-warning/80">{bi(`— لاگ به ${formatNumber(AUDIT_CAP, locale)} رویداد آخر محدود است`, `— capped at the last ${formatNumber(AUDIT_CAP, locale)} events`)}</span>
          ) : null}
        </p>
      </Card>

      {/* ledger */}
      {rows.length ? (
        <>
          <Card className="mt-3.5 hidden p-0 md:block no-print">
            <div className="rail overflow-x-auto">
              <table className="w-full min-w-[880px] text-start text-[12px]">
                <thead>
                  <tr className="border-b border-white/[0.07] text-[10.5px] uppercase tracking-wide text-white/35">
                    <th className="px-4 py-3 text-start font-medium">{bi('زمان', 'time')}</th>
                    <th className="px-3 py-3 text-start font-medium">{bi('کنش‌گر', 'actor')}</th>
                    <th className="px-3 py-3 text-start font-medium">{bi('اقدام', 'action')}</th>
                    <th className="px-3 py-3 text-start font-medium">{bi('موجودیت', 'entity')}</th>
                    <th className="px-3 py-3 text-start font-medium">{bi('شناسه', 'id')}</th>
                    <th className="px-3 py-3 text-start font-medium">{bi('جزئیات', 'detail')}</th>
                    <th className="px-3 py-3 text-end font-medium">{bi('باز', 'open')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, limit).map((l) => (
                    <LedgerRow key={l.id} row={l} db={db} locale={locale} bi={bi} expanded={expanded === l.id} onToggle={() => setExpanded(expanded === l.id ? null : l.id)} />
                  ))}
                </tbody>
              </table>
            </div>
            <LimitFooter rows={rows} limit={limit} setLimit={setLimit} bi={bi} locale={locale} />
          </Card>

          <div className="mt-3.5 space-y-2.5 md:hidden no-print">
            {rows.slice(0, limit).map((l) => {
              const u = userById(db, l.actorId);
              return (
                <Card key={l.id} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      {u ? <Avatar name={u.avatarSeed || u.nameFa} size={28} /> : null}
                      <span className="min-w-0">
                        <span className="block truncate text-[12px] font-bold">{u ? u.nameFa : bi('کاربر حذف‌شده', 'removed user')}</span>
                        <span className="display-num block text-[10px] text-white/35">{formatDateTime(l.at, locale)}</span>
                      </span>
                    </div>
                    <Badge tone="deep">{entityLabel(l.entity, l.entity, l.entity)}</Badge>
                  </div>
                  <p className="mt-2 text-[12px] font-semibold text-primary/90">{actionLabel(l.action)}</p>
                  <p className="font-mono text-[10.5px] text-white/30" dir="ltr">{l.action} · {l.entityId}</p>
                  {l.detail ? <p className="mt-1.5 text-[11.5px] leading-6 text-white/55">{l.detail}</p> : null}
                </Card>
              );
            })}
            <div className="pb-1"><LimitFooter rows={rows} limit={limit} setLimit={setLimit} bi={bi} locale={locale} cardless /></div>
          </div>
        </>
      ) : (
        <div className="mt-3.5">
          <EmptyState
            icon={<ScrollText size={22} />}
            title={bi('رویدادی با این فیلترها نیست', 'no events match these filters')}
            description={bi('بازه را بزرگ‌تر کنید یا عبارت جستجو را کوتاه‌تر؛ اگر تازه کاری انجام داده‌اید، همان لحظه در بالای فهرست است.', 'widen the range or shorten the search; anything you just did sits at the top of the list.')}
            action={<Button size="sm" variant="outline" onClick={() => { setQuery(''); setEntity('all'); setActor('all'); setRange('all'); }}>{bi('نمایش همه', 'show all')}</Button>}
          />
        </div>
      )}

      {/* print export block */}
      <div className="print-only">
        <h1 className="text-[18px] font-extrabold">{bi('گزارش فعالیت پلتفرم مهار', 'MAHAR platform activity report')}</h1>
        <p className="mt-1 text-[11px]">
          {bi('بازه', 'range')}: {rangeLabel[range]} · {bi('فیلتر موجودیت', 'entity filter')}: {entity === 'all' ? bi('همه', 'all') : entityLabel(entity, entity, entity)} ·{' '}
          {bi('تهیه', 'prepared')}: {formatDateTime(new Date().toISOString(), locale)} · {bi('تعداد', 'rows')}: {formatNumber(stats.filtered, locale)}
        </p>
        <table className="mt-3 w-full border-collapse text-[10.5px]">
          <thead>
            <tr>
              {[bi('زمان', 'time'), bi('کنش‌گر', 'actor'), bi('اقدام', 'action'), bi('موجودیت', 'entity'), bi('شناسه', 'id'), bi('جزئیات', 'detail')].map((h) => (
                <th key={h} className="border border-black/25 px-2 py-1 text-start">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((l) => (
              <tr key={l.id}>
                <td className="border border-black/25 px-2 py-1">{formatDateTime(l.at, locale)}</td>
                <td className="border border-black/25 px-2 py-1">{userById(db, l.actorId)?.nameFa ?? l.actorId}</td>
                <td className="border border-black/25 px-2 py-1">{actionLabel(l.action)}</td>
                <td className="border border-black/25 px-2 py-1">{entityLabel(l.entity, l.entity, l.entity)}</td>
                <td className="border border-black/25 px-2 py-1">{l.entityId}</td>
                <td className="border border-black/25 px-2 py-1">{l.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-[10px]">
          {bi(`این برگه از حافظهٔ همین مرورگر ساخته شده و تنها ${formatNumber(AUDIT_CAP, locale)} رویداد آخر نگه داشته می‌شود؛ سرور ممیزی به آن متصل نیست.`, `printed from this browser’s storage, which keeps only the last ${formatNumber(AUDIT_CAP, locale)} events; no audit server is attached.`)}
        </p>
      </div>

      <Card className="mt-3.5 border-steel/25 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <ScrollText size={15} className="text-steel" />
          <h2 className="text-[15px] font-extrabold">{bi('این لاگ چه چیزی است و چه چیزی نیست', 'what this log is — and is not')}</h2>
        </div>
        <ul className="mt-3 grid gap-2.5 text-[11.5px] leading-6 text-white/55 sm:grid-cols-2">
          <li className="surface-soft p-3">
            {bi('فقط ۴۰۰ رویداد آخر در حافظه می‌ماند؛ هر رویداد تازه قدیمی‌ترین را بیرون می‌زند. رویدادهای پاک‌شده قابل بازیابی نیستند.', 'only the last 400 events survive in storage; each new row drops the oldest. dropped events cannot be recovered.')}
          </li>
          <li className="surface-soft p-3">
            {bi('ثبت خودکار است: هر اقدام فروشگاه (استعلام، سفارش، موجودی، فاکتور، تنظیمات، دستور عامل) یک ردیف می‌نویسد و کاربر نمی‌تواند ردیفی را ویرایش یا حذف کند.', 'it is written automatically: every store mutation logs a row, and no UI edits or deletes rows.')}
          </li>
          <li className="surface-soft p-3">
            {bi('برخی ردیف‌ها از داده نمونه آمده‌اند و ممکن است اقدامی را نشان دهند که در این نسخه دکمهٔ جدا ندارد (مثل تأیید فنی سفارش).', 'some rows come from the sample data and may show an action this build has no separate button for (e.g. technical confirmation).')}
          </li>
          <li className="surface-soft p-3">
            {bi('اینجا خبری از لاگ سرور، IP یا دستگاه نیست؛ اتصال به سیستم ممیزی بیرونی برقرار نشده.', 'no server log, IP or device data — no external audit system is connected.')}
          </li>
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link to="/ops/settings"><Button size="sm" variant="outline">{bi('تنظیمات پلتفرم', 'platform settings')}</Button></Link>
          <Link to="/ops/team"><Button size="sm" variant="ghost">{bi('دسترسی نقش‌ها', 'role access')}</Button></Link>
          <Link to="/ops/finance"><Button size="sm" variant="ghost">{bi('مالی', 'finance')}</Button></Link>
        </div>
      </Card>
    </div>
  );
}

function LedgerRow({
  row,
  db,
  locale,
  bi,
  expanded,
  onToggle
}: {
  row: AuditLog;
  db: MaharDatabase;
  locale: 'fa' | 'en';
  bi: (fa: string, en: string) => string;
  expanded: boolean;
  onToggle: () => void;
}) {
  const actorUser = userById(db, row.actorId);
  const known = !!ACTION_LABEL_FA[row.action];
  return (
    <>
      <tr className={`border-b border-white/[0.05] align-top transition last:border-0 ${expanded ? 'bg-primary/[0.04]' : 'hover:bg-white/[0.025]'}`}>
        <td className="display-num whitespace-nowrap px-4 py-2.5 text-[11px] text-white/45">{formatDate(row.at, locale)}<span className="block text-[10px] text-white/25">{row.at.slice(11, 16)}</span></td>
        <td className="px-3 py-2.5">
          {actorUser ? (
            <span className="flex items-center gap-2">
              <Avatar name={actorUser.avatarSeed || actorUser.nameFa} size={26} />
              <span className="min-w-0">
                <span className="block truncate text-[11.5px] font-semibold">{actorUser.nameFa}</span>
                <span className="block truncate text-[10px] text-white/30">{actorUser.titleFa}</span>
              </span>
            </span>
          ) : (
            <span className="text-[11px] text-white/30">{bi('بی‌نام', 'unknown')}</span>
          )}
        </td>
        <td className="px-3 py-2.5">
          <span className="block text-[11.5px] font-semibold text-primary/90">{actionLabel(row.action)}</span>
          <span className="block font-mono text-[10px] text-white/28" dir="ltr">{row.action}</span>
          {!known ? <span className="mt-0.5 inline-block text-[9.5px] text-warning/70">{bi('از داده نمونه', 'from sample data')}</span> : null}
        </td>
        <td className="px-3 py-2.5"><Badge tone="deep">{entityLabel(row.entity, row.entity, row.entity)}</Badge></td>
        <td className="px-3 py-2.5 font-mono text-[11px] text-white/50" dir="ltr">{row.entityId || '—'}</td>
        <td className="max-w-[280px] px-3 py-2.5 text-[11.5px] leading-6 text-white/55">
          <span className={expanded ? '' : 'line-clamp-1'}>{row.detail || '—'}</span>
        </td>
        <td className="px-3 py-2.5 text-end">
          <button onClick={onToggle} aria-expanded={expanded} className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[10.5px] text-white/45 transition hover:border-primary/40 hover:text-primary">
            {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />} {expanded ? bi('بستن', 'close') : bi('باز کردن', 'expand')}
          </button>
        </td>
      </tr>
      {expanded ? (
        <tr className="border-b border-white/[0.05] bg-white/[0.02]">
          <td colSpan={7} className="px-4 py-3">
            <div className="grid gap-2 text-[11px] sm:grid-cols-4">
              <div><p className="text-white/35">{bi('شناسهٔ رویداد', 'event id')}</p><p className="font-mono text-white/60" dir="ltr">{row.id}</p></div>
              <div><p className="text-white/35">{bi('زمان کامل', 'exact time')}</p><p className="display-num text-white/60">{formatDateTime(row.at, locale)}</p></div>
              <div><p className="text-white/35">{bi('کنش‌گر', 'actor')}</p><p className="text-white/60">{actorUser ? `${actorUser.nameFa} — ${actorUser.email}` : row.actorId || '—'}</p></div>
              <div><p className="text-white/35">{bi('موجودیت', 'entity')}</p><p className="font-mono text-white/60" dir="ltr">{row.entity} / {row.entityId || '—'}</p></div>
            </div>
            <p className="mt-2 text-[11.5px] leading-6 text-white/60">{row.detail || bi('بدون توضیح اضافه ثبت شده است.', 'recorded without extra detail.')}</p>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function LimitFooter({
  rows,
  limit,
  setLimit,
  bi,
  locale,
  cardless = false
}: {
  rows: AuditLog[];
  limit: number;
  setLimit: (n: number) => void;
  bi: (fa: string, en: string) => string;
  locale: 'fa' | 'en';
  cardless?: boolean;
}) {
  const rest = rows.length - limit;
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 ${cardless ? '' : 'border-t border-white/[0.07]'}`}>
      <p className="display-num text-[11px] text-white/35">
        {formatNumber(Math.min(limit, rows.length), locale)} / {formatNumber(rows.length, locale)} {bi('ردیف نمایش داده شد', 'rows shown')}
      </p>
      {rest > 0 ? (
        <Button size="sm" variant="outline" onClick={() => setLimit(limit + 50)}>
          {bi(`نمایش ${formatNumber(Math.min(50, rest), locale)} ردیف دیگر`, `show ${formatNumber(Math.min(50, rest), locale)} more`)}
        </Button>
      ) : (
        <p className="text-[11px] text-white/25">{bi('پایان فهرست در این فیلتر', 'end of list for this filter')}</p>
      )}
    </div>
  );
}
