import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Link } from '@/components/ops-link';
import {
  ArrowDownWideNarrow,
  ArrowLeft,
  ClipboardList,
  Clock,
  Filter,
  Inbox,
  Search,
  UserPlus,
  Users,
  X
} from 'lucide-react';
import { Badge, Button, Card, Drawer, EmptyState, Field, Input, PageHeader, Select, StatCard } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { STAFF_ROLES, can, currentUser, companyById, opsKpis, rfqProgressFor, userById } from '@/lib/mahar';
import { CITIES, PROJECT_TYPES, RFQ_STATUS_LABEL } from '@/data/mahar/catalog';
import { formatNumber } from '@/lib/format';
import { relativeTime } from '@/lib/utils';
import { useBi, useLocale } from '@/lib/bi';
import type { Rfq, RfqStatus } from '@/types/mahar';

const STATUS_KEYS: RfqStatus[] = ['new', 'review', 'quoted', 'accepted', 'ordered', 'closed', 'rejected'];

const hoursSince = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 36e5));

export default function OpsRfqInbox() {
  const bi = useBi();
  const locale = useLocale();
  const navigate = useNavigate();
  const db = useMahar();
  const toast = useUi((s) => s.toast);
  const { assignRfq, setRfqStatus } = useMahar();

  const role = currentUser(db)?.role;
  const canTriage = can(role, 'rfq.triage');
  const triageReason = bi('نقش شما مجوز triage استعلام را ندارد', 'Your role has no RFQ triage capability');

  const kpi = useMemo(() => opsKpis(db), [db]);
  const staff = useMemo(() => db.users.filter((u) => STAFF_ROLES.includes(u.role) && u.status === 'active'), [db]);

  const [q, setQ] = useState('');
  const [status, setStatus] = useState<'all' | RfqStatus>('all');
  const [priority, setPriority] = useState<'all' | 'urgent' | 'normal'>('all');
  const [city, setCity] = useState('all');
  const [type, setType] = useState('all');
  const [owner, setOwner] = useState('all');
  const [sort, setSort] = useState<'updated' | 'oldest' | 'created' | 'priority' | 'area'>('updated');
  const [onlyUnassigned, setOnlyUnassigned] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignIds, setAssignIds] = useState<string[]>([]);
  const [assignee, setAssignee] = useState('');

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: db.rfqs.length };
    STATUS_KEYS.forEach((s) => (map[s] = db.rfqs.filter((r) => r.status === s).length));
    return map;
  }, [db]);

  const norm = (s: string) => s.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ').toLowerCase();

  const rows = useMemo(() => {
    const needle = norm(q.trim());
    const list = db.rfqs.filter((r) => {
      if (status !== 'all' && r.status !== status) return false;
      if (priority !== 'all' && r.priority !== priority) return false;
      if (city !== 'all' && r.city !== city) return false;
      if (type !== 'all' && r.projectType !== type) return false;
      if (onlyUnassigned && r.assignedTo) return false;
      if (owner === 'none') {
        if (r.assignedTo) return false;
      } else if (owner !== 'all' && r.assignedTo !== owner) return false;
      if (needle) {
        const company = companyById(db, r.companyId)?.name ?? '';
        const hay = norm(`${r.id} ${r.projectName} ${company} ${r.city} ${r.ref}`);
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
    const byPriority = (r: Rfq) => (r.priority === 'urgent' ? 0 : 1);
    switch (sort) {
      case 'oldest':
        return [...list].sort((a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime());
      case 'created':
        return [...list].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      case 'priority':
        return [...list].sort((a, b) => byPriority(a) - byPriority(b) || hoursSince(b.updatedAt) - hoursSince(a.updatedAt));
      case 'area':
        return [...list].sort((a, b) => b.areaM2 - a.areaM2);
      case 'updated':
      default:
        return [...list].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    }
  }, [db, q, status, priority, city, type, owner, onlyUnassigned, sort]);

  /* ── SLA rail ── */
  const sla = db.settings.responseSlaHours;
  const openList = useMemo(() => db.rfqs.filter((r) => !['closed', 'rejected', 'ordered'].includes(r.status)), [db]);
  const breaches = useMemo(() => openList.filter((r) => (r.status === 'new' || r.status === 'review') && hoursSince(r.createdAt) > sla), [openList, sla]);
  const firstResponse = useMemo(() => {
    const spans = db.rfqs
      .filter((r) => r.timeline.length > 1 && r.timeline[1].at && r.timeline[0].at)
      .map((r) => (new Date(r.timeline[1].at).getTime() - new Date(r.timeline[0].at).getTime()) / 36e5);
    return spans.length ? Math.round((spans.reduce((a, b) => a + b, 0) / spans.length) * 10) / 10 : 0;
  }, [db]);
  const oldest = useMemo(
    () => [...openList].sort((a, b) => hoursSince(a.updatedAt) - hoursSince(b.updatedAt)).slice(0, 4),
    [openList]
  );
  const quotedToOrder = useMemo(() => {
    const quoted = db.rfqs.filter((r) => r.quote).length;
    const ordered = db.rfqs.filter((r) => r.status === 'ordered').length;
    return { quoted, ordered, pct: quoted ? Math.round((ordered / quoted) * 100) : 0 };
  }, [db]);

  const openAssign = (ids: string[]) => {
    setAssignIds(ids);
    setAssignee('');
    setAssignOpen(true);
  };

  const applyAssign = () => {
    if (!assignee || !assignIds.length) return;
    assignIds.forEach((id) => assignRfq(id, assignee));
    const who = userById(db, assignee)?.nameFa ?? assignee;
    toast(bi(`${formatNumber(assignIds.length, locale)} استعلام به ${who} ارجاع شد`, `${assignIds.length} RFQs assigned to ${who}`), 'success');
    setAssignOpen(false);
    setSelected([]);
  };

  const startReview = (r: Rfq) => {
    if (!canTriage) return;
    setRfqStatus(r.id, 'review');
    toast(bi(`${r.id} در صف بررسی فنی قرار گرفت`, `${r.id} queued for technical review`), 'info');
  };

  const clearFilters = () => {
    setQ('');
    setStatus('all');
    setPriority('all');
    setCity('all');
    setType('all');
    setOwner('all');
    setOnlyUnassigned(false);
  };

  const filtersActive = q !== '' || status !== 'all' || priority !== 'all' || city !== 'all' || type !== 'all' || owner !== 'all' || onlyUnassigned;
  const allSelected = rows.length > 0 && rows.every((r) => selected.includes(r.id));

  const StatusBadge = ({ r }: { r: Rfq }) => (
    <Badge tone={r.status === 'quoted' ? 'primary' : r.status === 'ordered' ? 'steel' : r.status === 'rejected' || r.status === 'closed' ? 'muted' : 'warning'}>
      {RFQ_STATUS_LABEL[r.status]}
    </Badge>
  );

  const Progress = ({ r }: { r: Rfq }) => {
    const pct = rfqProgressFor(r.status);
    return (
      <div className="mt-1.5 h-1.5 w-full min-w-16 overflow-hidden rounded-full bg-white/[0.07]">
        <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
    );
  };

  const ActionCell = ({ r }: { r: Rfq }) => (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button
        size="sm"
        variant="outline"
        disabled={!canTriage}
        title={!canTriage ? triageReason : undefined}
        onClick={(e) => {
          e.stopPropagation();
          openAssign([r.id]);
        }}
      >
        <UserPlus size={13} /> {bi('ارجاع', 'Assign')}
      </Button>
      {r.status === 'new' ? (
        <Button
          size="sm"
          variant="ghost"
          disabled={!canTriage}
          title={!canTriage ? triageReason : undefined}
          onClick={(e) => {
            e.stopPropagation();
            startReview(r);
          }}
        >
          <Clock size={13} /> {bi('شروع بررسی', 'Start review')}
        </Button>
      ) : (
        <Link to={`/ops/rfq/${r.id}`} onClick={(e) => e.stopPropagation()}>
          <Button size="sm" variant="ghost">
            {r.quote ? bi('ویرایش پیش‌فاکتور', 'Edit quote') : bi('قیمت‌گذاری', 'Quote')}
          </Button>
        </Link>
      )}
    </div>
  );

  return (
    <div>
      <PageHeader
        eyebrow={bi('میز استعلام', 'RFQ desk')}
        title={bi('صف استعلام‌ها', 'Request queue')}
        subtitle={bi(
          `هدف پاسخ‌دهی در ${formatNumber(sla, locale)} ساعت — ${formatNumber(counts.all, locale)} استعلام در سیستم، ${formatNumber(openList.length, locale)} مورد باز.`,
          `First response target is ${sla}h — ${counts.all} RFQs on file, ${openList.length} open.`
        )}
        actions={
          <>
            <Link to="/ops/orders">
              <Button variant="outline" size="sm">
                <ArrowLeft size={15} /> {bi('میز سفارش', 'Order desk')}
              </Button>
            </Link>
            <Button size="sm" variant="steel" onClick={() => openAssign(rows.filter((r) => !r.assignedTo).map((r) => r.id))} disabled={!canTriage || !openList.some((r) => !r.assignedTo)} title={!canTriage ? triageReason : undefined}>
              <Users size={15} /> {bi('تخصیص استعلام‌های بی‌کارشناس', 'Assign unassigned')}
            </Button>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label={bi('جدید', 'New')} value={formatNumber(counts.new ?? 0, locale)} hint={bi('در انتظار triage', 'awaiting triage')} icon={<Inbox size={17} />} tone="warning" />
        <StatCard label={bi('در بررسی فنی', 'In technical review')} value={formatNumber(counts.review ?? 0, locale)} hint={bi('قبل از صدور پیش‌فاکتور', 'before quoting')} icon={<ClipboardList size={17} />} tone="primary" />
        <StatCard label={bi('پیش‌فاکتور صادرشده', 'Quotes issued')} value={formatNumber(counts.quoted ?? 0, locale)} hint={bi(`${quotedToOrder.pct}٪ تا سفارش تبدیل شده`, `${quotedToOrder.pct}% converted to orders`)} icon={<ArrowDownWideNarrow size={17} />} tone="deep" />
        <StatCard label={bi('فوری', 'Urgent')} value={formatNumber(db.rfqs.filter((r) => r.priority === 'urgent' && !['closed', 'rejected', 'ordered'].includes(r.status)).length, locale)} hint={bi('سایر استعلام‌ها عادی‌اند', 'the rest are normal priority')} icon={<Clock size={17} />} tone="danger" />
        <StatCard label={bi('بی‌کارشناس', 'Unassigned')} value={formatNumber(openList.filter((r) => !r.assignedTo).length, locale)} hint={bi('قابل ارجاع از همین صفحه', 'assignable from this page')} icon={<Users size={17} />} tone="steel" />
      </div>

      {!canTriage ? (
        <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-warning/25 bg-warning/[0.05] px-4 py-3">
          <Filter size={15} className="mt-0.5 shrink-0 text-warning" />
          <p className="text-[11.5px] leading-6 text-white/60">
            {bi(
              `نقش «${role === 'warehouse' ? 'انبار' : role === 'support' ? 'پشتیبانی' : role === 'content' ? 'محتوا' : '—'}» فقط مشاهدهٔ صف را دارد؛ ارجاع و تغییر وضعیت غیرفعال است. مشاهدهٔ جزئیات و اقلام برای همهٔ کارکنان آزاد است.`,
              'This role has read-only access to the queue; assignment and status changes are disabled. Every staff member can open request details.'
            )}
          </p>
        </div>
      ) : null}

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_18.5rem]">
        <div className="min-w-0">
          <Card className="p-4">
            <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-4">
              <div className="relative md:col-span-2 xl:col-span-2">
                <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/30" />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={bi('جستجوی شناسه، شرکت، پروژه، شهر یا شمارهٔ ارجاع…', 'Search id, company, project, city or reference…')}
                  className="!ps-9"
                  aria-label={bi('جستجو در استعلام‌ها', 'Search RFQs')}
                />
              </div>
              <Field className="!mb-0">
                <Select value={owner} onChange={(e) => setOwner(e.target.value)} aria-label={bi('کارشناس مسئول', 'Assigned specialist')}>
                  <option value="all">{bi('همهٔ کارشناسان', 'All specialists')}</option>
                  <option value="none">{bi('بی‌کارشناس', 'Unassigned')}</option>
                  {staff.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nameFa} — {u.titleFa}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field className="!mb-0">
                <Select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label={bi('مرتب‌سازی', 'Sort')}>
                  <option value="updated">{bi('آخرین به‌روزرسانی', 'Recently updated')}</option>
                  <option value="oldest">{bi('قدیمی‌ترین در صف (SLA)', 'Oldest in queue')}</option>
                  <option value="created">{bi('تازه‌ترین ورودی', 'Newest intake')}</option>
                  <option value="priority">{bi('اولویت', 'Priority')}</option>
                  <option value="area">{bi('بیشترین متراژ', 'Largest area')}</option>
                </Select>
              </Field>
              <Field>
                <Select value={city} onChange={(e) => setCity(e.target.value)} aria-label={bi('شهر', 'City')}>
                  <option value="all">{bi('همهٔ شهرها', 'All cities')}</option>
                  {CITIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </Select>
              </Field>
              <Field>
                <Select value={type} onChange={(e) => setType(e.target.value)} aria-label={bi('نوع پروژه', 'Project type')}>
                  <option value="all">{bi('همهٔ انواع پروژه', 'All project types')}</option>
                  {PROJECT_TYPES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </Select>
              </Field>
              <Field>
                <Select value={priority} onChange={(e) => setPriority(e.target.value as typeof priority)} aria-label={bi('اولویت', 'Priority filter')}>
                  <option value="all">{bi('عادی و فوری', 'Normal and urgent')}</option>
                  <option value="urgent">{bi('فقط فوری', 'Urgent only')}</option>
                  <option value="normal">{bi('فقط عادی', 'Normal only')}</option>
                </Select>
              </Field>
              <div className="flex flex-wrap items-end gap-2">
                <button
                  onClick={() => setOnlyUnassigned((v) => !v)}
                  className={`pill border ${onlyUnassigned ? 'border-primary/40 bg-primary/15 text-primary' : 'border-white/10 bg-white/5 text-white/55'}`}
                  aria-pressed={onlyUnassigned}
                >
                  <UserPlus size={13} /> {bi('فقط بدون کارشناس', 'Only without specialist')}
                </button>
                {filtersActive ? (
                  <Button size="sm" variant="ghost" onClick={clearFilters}>
                    <X size={13} /> {bi('پاک کردن فیلتر', 'Clear filters')}
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-1">
              {(['all', ...STATUS_KEYS] as ('all' | RfqStatus)[]).map((key) => {
                const active = status === key;
                return (
                  <button
                    key={key}
                    onClick={() => setStatus(key)}
                    className={`chip shrink-0 transition ${active ? '!border-primary/40 !bg-primary/15 !text-primary' : 'hover:border-white/25 hover:text-white'}`}
                  >
                    {key === 'all' ? bi('همهٔ وضعیت‌ها', 'All statuses') : RFQ_STATUS_LABEL[key]}
                    <span className={`rounded-full px-1.5 text-[10px] ${active ? 'bg-primary/25' : 'bg-white/10'}`}>{formatNumber(counts[key] ?? 0, locale)}</span>
                  </button>
                );
              })}
            </div>
          </Card>

          {selected.length ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-primary/[0.07] px-4 py-2.5">
              <p className="text-[12px] font-semibold">
                {bi(`${formatNumber(selected.length, locale)} استعلام انتخاب شده`, `${selected.length} RFQs selected`)}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="primary" disabled={!canTriage} title={!canTriage ? triageReason : undefined} onClick={() => openAssign(selected)}>
                  <Users size={13} /> {bi('ارجاع گروهی', 'Bulk assign')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!canTriage}
                  title={!canTriage ? triageReason : undefined}
                  onClick={() => {
                    selected.forEach((id) => setRfqStatus(id, 'review'));
                    toast(bi(`${selected.length} استعلام به بررسی فنی رفت`, `${selected.length} RFQs moved to review`), 'info');
                    setSelected([]);
                  }}
                >
                  <Clock size={13} /> {bi('شروع بررسی گروهی', 'Bulk review')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
                  {bi('لغو انتخاب', 'Clear selection')}
                </Button>
              </div>
            </div>
          ) : null}

          {rows.length ? (
            <>
              {/* dense desktop table */}
              <Card className="mt-3 hidden p-0 lg:block">
                <div className="rail px-4 py-3">
                  <table className="w-full min-w-[1040px] text-start text-[12px]">
                    <thead>
                      <tr className="text-[10.5px] uppercase tracking-wider text-white/35">
                        <th className="w-8 pe-2 text-start">
                          <input
                            type="checkbox"
                            checked={allSelected}
                            onChange={(e) => setSelected(e.target.checked ? rows.map((r) => r.id) : [])}
                            aria-label={bi('انتخاب همه', 'Select all')}
                            className="size-4 accent-[rgb(var(--primary))]"
                          />
                        </th>
                        <th className="py-1 pe-3 text-start font-medium">{bi('شناسه', 'ID')}</th>
                        <th className="py-1 pe-3 text-start font-medium">{bi('شرکت', 'Company')}</th>
                        <th className="py-1 pe-3 text-start font-medium">{bi('پروژه', 'Project')}</th>
                        <th className="py-1 pe-3 text-start font-medium">{bi('شهر / متراژ', 'City / area')}</th>
                        <th className="py-1 pe-3 text-start font-medium">{bi('اقلام', 'Lines')}</th>
                        <th className="py-1 pe-3 text-start font-medium">{bi('وضعیت', 'Status')}</th>
                        <th className="py-1 pe-3 text-start font-medium">{bi('کارشناس', 'Specialist')}</th>
                        <th className="py-1 pe-3 text-start font-medium">{bi('به‌روزرسانی', 'Updated')}</th>
                        <th className="py-1 pe-3 text-start font-medium">{bi('اولویت', 'Priority')}</th>
                        <th className="py-1 text-start font-medium">{bi('اقدام', 'Action')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => {
                        const company = companyById(db, r.companyId);
                        const who = userById(db, r.assignedTo);
                        return (
                          <tr
                            key={r.id}
                            onClick={() => navigate(`/ops/rfq/${r.id}`)}
                            className="cursor-pointer border-t border-white/[0.06] align-top transition hover:bg-white/[0.03]"
                          >
                            <td className="py-3 pe-2" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={selected.includes(r.id)}
                                onChange={(e) => setSelected((s) => (e.target.checked ? [...s, r.id] : s.filter((x) => x !== r.id)))}
                                aria-label={r.id}
                                className="size-4 accent-[rgb(var(--primary))]"
                              />
                            </td>
                            <td className="py-3 pe-3">
                              <span className="font-mono text-[11.5px] font-bold text-primary">{r.id}</span>
                              {r.ref ? <p className="mt-0.5 font-mono text-[9.5px] text-white/30">{r.ref}</p> : null}
                            </td>
                            <td className="py-3 pe-3">
                              {company ? (
                                <Link to={`/ops/customers/${company.id}`} onClick={(e) => e.stopPropagation()} className="block max-w-40 truncate font-semibold hover:text-primary">
                                  {company.name}
                                </Link>
                              ) : (
                                <span className="text-white/35">{bi('ثبت دستی — کارفرما در توضیح', 'Logged by hand — client in brief')}</span>
                              )}
                              <p className="mt-0.5 text-[10px] text-white/30">{r.projectType}</p>
                            </td>
                            <td className="py-3 pe-3">
                              <p className="max-w-56 truncate font-semibold">{r.projectName}</p>
                              <p className="mt-0.5 max-w-56 truncate text-[10.5px] text-white/35">{r.stage} · {r.brief || bi('بدون توضیح', 'no brief')}</p>
                            </td>
                            <td className="py-3 pe-3 whitespace-nowrap">
                              <p>{r.city}</p>
                              <p className="display-num mt-0.5 text-[10.5px] text-white/40">
                                {formatNumber(r.areaM2, locale)} m² · {formatNumber(r.floors, locale)} {bi('طبقه', 'fl')}
                              </p>
                            </td>
                            <td className="py-3 pe-3 whitespace-nowrap">
                              <p className="display-num font-semibold">{formatNumber(r.items.length, locale)} {bi('قلم', 'lines')}</p>
                              <p className="display-num mt-0.5 text-[10.5px] text-white/40">
                                {formatNumber(r.items.reduce((s, i) => s + i.qty, 0), locale)} {bi('عدد/واحد', 'units')}
                              </p>
                            </td>
                            <td className="w-40 py-3 pe-3">
                              <StatusBadge r={r} />
                              <Progress r={r} />
                            </td>
                            <td className="py-3 pe-3 whitespace-nowrap">
                              {who ? (
                                <span className="text-white/70">{who.nameFa}</span>
                              ) : (
                                <Badge tone="danger">{bi('بی‌کارشناس', 'unassigned')}</Badge>
                              )}
                            </td>
                            <td className="py-3 pe-3 whitespace-nowrap text-white/45">
                              {relativeTime(r.updatedAt, locale)}
                              {r.status !== 'closed' && r.status !== 'rejected' && hoursSince(r.updatedAt) > sla ? (
                                <p className="mt-0.5 text-[10px] font-semibold text-danger">{bi(`بیش از SLA (${formatNumber(sla, locale)}h)`, `over SLA (${sla}h)`)}</p>
                              ) : null}
                            </td>
                            <td className="py-3 pe-3">
                              <Badge tone={r.priority === 'urgent' ? 'danger' : 'muted'}>{r.priority === 'urgent' ? bi('فوری', 'Urgent') : bi('عادی', 'Normal')}</Badge>
                            </td>
                            <td className="py-3">
                              <ActionCell r={r} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* mobile cards */}
              <ul className="mt-3 space-y-2.5 lg:hidden">
                {rows.map((r) => {
                  const company = companyById(db, r.companyId);
                  const who = userById(db, r.assignedTo);
                  return (
                    <li key={r.id}>
                      <Card className="p-3.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-mono text-[11.5px] font-bold text-primary">{r.id}</p>
                            <p className="mt-1 truncate text-[13px] font-bold">{r.projectName}</p>
                            <p className="mt-0.5 truncate text-[11px] text-white/45">{company?.name ?? bi('کارفرما در توضیح', 'client in brief')}</p>
                          </div>
                          <Badge tone={r.priority === 'urgent' ? 'danger' : 'muted'}>{r.priority === 'urgent' ? bi('فوری', 'Urgent') : bi('عادی', 'Normal')}</Badge>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10.5px] text-white/45">
                          <span className="chip !px-2 !py-0.5">{r.city}</span>
                          <span className="chip !px-2 !py-0.5">{formatNumber(r.areaM2, locale)} m²</span>
                          <span className="chip !px-2 !py-0.5">{formatNumber(r.items.length, locale)} {bi('قلم', 'lines')}</span>
                          <StatusBadge r={r} />
                        </div>
                        <Progress r={r} />
                        <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-white/40">
                          <span>{who?.nameFa ?? bi('بی‌کارشناس', 'unassigned')}</span>
                          <span>{relativeTime(r.updatedAt, locale)}</span>
                        </div>
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <Link to={`/ops/rfq/${r.id}`} className="flex-1">
                            <Button size="sm" variant="outline" className="w-full">{bi('جزئیات', 'Details')}</Button>
                          </Link>
                          <ActionCell r={r} />
                        </div>
                      </Card>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <Card className="mt-3 p-4">
              <EmptyState
                icon={<Inbox size={22} />}
                title={bi('استعلامی با این فیلترها نیست', 'No RFQs match these filters')}
                description={bi('فیلترها را تغییر دهید یا صف را کامل ببینید.', 'Adjust the filters or view the whole queue.')}
                action={<Button size="sm" variant="outline" onClick={clearFilters}>{bi('پاک کردن فیلترها', 'Clear filters')}</Button>}
              />
            </Card>
          )}
        </div>

        <div className="space-y-3.5">
          <Card className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-extrabold">{bi('وضعیت SLA', 'SLA health')}</h2>
              <Clock size={16} className="text-warning" />
            </div>
            <p className="mt-1 text-[11.5px] text-white/40">
              {bi('پاسخ اول بر پایهٔ تنظیمات پلتفرم محاسبه می‌شود', 'First response measured against platform settings')}
            </p>
            <div className="mt-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
              <p className="text-[10.5px] text-white/40">{bi('هدف پاسخ اول', 'First-response target')}</p>
              <p className="display-num mt-1 text-[1.6rem] font-extrabold text-primary">{formatNumber(sla, locale)}<span className="ms-1 text-[12px] font-semibold text-white/40">{bi('ساعت', 'hours')}</span></p>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                <p className="text-[10.5px] text-white/40">{bi('میانگین پاسخ اول', 'Avg first response')}</p>
                <p className="display-num mt-1 text-[13.5px] font-bold">{formatNumber(firstResponse, locale)}h</p>
              </div>
              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
                <p className="text-[10.5px] text-white/40">{bi('تخلف SLA', 'Breaches')}</p>
                <p className={`display-num mt-1 text-[13.5px] font-bold ${breaches.length ? 'text-danger' : 'text-success'}`}>{formatNumber(breaches.length, locale)}</p>
              </div>
            </div>
            <div className="mt-2.5 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
              <p className="text-[10.5px] text-white/40">{bi('نرخ تبدیل امروز', 'Conversion today')}</p>
              <p className="display-num mt-1 text-[13.5px] font-bold text-primary">{formatNumber(kpi.conversion, locale)}٪</p>
              <p className="mt-1 text-[10.5px] text-white/35">
                {bi(`${formatNumber(quotedToOrder.ordered, locale)} سفارش از ${formatNumber(quotedToOrder.quoted, locale)} پیش‌فاکتور`, `${quotedToOrder.ordered} orders from ${quotedToOrder.quoted} quotes`)}
              </p>
            </div>
            {breaches.length ? (
              <p className="mt-2.5 flex items-start gap-1.5 text-[11px] leading-5 text-danger">
                <Clock size={13} className="mt-0.5 shrink-0" />
                {bi(`${formatNumber(breaches.length, locale)} استعلام باز بیش از سقف پاسخ مانده: ${breaches.slice(0, 3).map((r) => r.id).join('، ')}`, `${breaches.length} open RFQs passed the response cap: ${breaches.slice(0, 3).map((r) => r.id).join(', ')}`)}
              </p>
            ) : (
              <p className="mt-2.5 text-[11px] text-success">{bi('هیچ استعلام باز از سقف عبور نکرده است', 'No open RFQ passed the response cap')}</p>
            )}
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('قدیمی‌ترین در صف', 'Longest waiting')}</h2>
            <p className="mt-1 text-[11.5px] text-white/40">{bi('بر پایهٔ آخرین به‌روزرسانی', 'By last update')}</p>
            {oldest.length ? (
              <ul className="mt-3 space-y-2">
                {oldest.map((r) => (
                  <li key={r.id}>
                    <Link to={`/ops/rfq/${r.id}`} className="surface-soft flex items-center gap-2.5 p-2.5 transition hover:border-primary/35">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] font-bold">{r.id} · {r.city}</span>
                        <span className="mt-0.5 block truncate text-[10.5px] text-white/40">{r.projectName}</span>
                      </span>
                      <span className="display-num shrink-0 text-[11px] font-bold text-warning">{formatNumber(hoursSince(r.updatedAt), locale)}h</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-[11.5px] text-white/40">{bi('صف باز خالی است', 'No open requests')}</p>
            )}
            <p className="mt-3 text-[10.5px] text-white/30">
              {bi(`نمایش ${formatNumber(rows.length, locale)} از ${formatNumber(counts.all, locale)} استعلام`, `Showing ${rows.length} of ${counts.all} RFQs`)}
            </p>
          </Card>
        </div>
      </div>

      <Drawer open={assignOpen} onClose={() => setAssignOpen(false)} title={bi('ارجاع به کارشناس', 'Assign a specialist')} side="end">
        <p className="text-[12px] leading-6 text-white/50">
          {bi(
            `با ارجاع، وضعیت به «در بررسی فنی» می‌رود و در خط زمانی استعلام ثبت می‌شود. ${formatNumber(assignIds.length, locale)} استعلام انتخاب شده است.`,
            `Assigning moves the request to technical review and adds a timeline entry. ${assignIds.length} RFQ(s) selected.`
          )}
        </p>
        <ul className="mt-3 max-h-40 space-y-1.5 overflow-y-auto">
          {assignIds.map((id) => {
            const r = db.rfqs.find((x) => x.id === id);
            if (!r) return null;
            return (
              <li key={id} className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-[11.5px]">
                <span className="font-mono text-primary">{id}</span>
                <span className="min-w-0 flex-1 truncate text-white/50">{r.projectName}</span>
                <Badge tone={r.priority === 'urgent' ? 'danger' : 'muted'}>{r.priority === 'urgent' ? bi('فوری', 'Urgent') : bi('عادی', 'Normal')}</Badge>
              </li>
            );
          })}
          {!assignIds.length ? <li className="text-[11.5px] text-white/40">{bi('استعلامی انتخاب نشده است', 'Nothing selected')}</li> : null}
        </ul>
        <Field label={bi('کارشناس مسئول', 'Responsible specialist')} className="mt-4">
          <Select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">{bi('انتخاب کنید…', 'Choose…')}</option>
            {staff.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nameFa} — {u.titleFa} ({openList.filter((r) => r.assignedTo === u.id).length})
              </option>
            ))}
          </Select>
        </Field>
        {canTriage ? (
          <div className="mt-4 flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => setAssignOpen(false)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Button size="sm" onClick={applyAssign} disabled={!assignee || !assignIds.length} className="flex-1">
              <UserPlus size={14} /> {bi('ثبت ارجاع', 'Confirm assignment')}
            </Button>
          </div>
        ) : (
          <p className="mt-4 flex items-start gap-2 rounded-2xl border border-danger/25 bg-danger/[0.06] px-3 py-2.5 text-[11.5px] leading-6 text-danger">
            <X size={14} className="mt-0.5 shrink-0" />
            {triageReason}
          </p>
        )}
      </Drawer>
    </div>
  );
}
