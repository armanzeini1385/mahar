import { useMemo, useState } from 'react';
import { Link } from '@/components/ops-link';
import {
  Ban,
  Building2,
  CalendarClock,
  Check,
  CircleDot,
  KeyRound,
  Lock,
  Mail,
  Minus,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Ticket,
  UserCheck,
  UserPlus,
  Users,
  X
} from 'lucide-react';
import { Avatar, Badge, Button, Card, Drawer, EmptyState, Field, Input, PageHeader, Select, StatCard, Tabs } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import type { Capability, MaharDatabase, Role, User } from '@/types/mahar';
import { CAPABILITIES, ROLE_LABEL_FA, STAFF_ROLES, can, companyById, currentUser } from '@/lib/mahar';
import { formatDate, formatDateTime, formatNumber } from '@/lib/format';
import { nowIso, relativeTime, uid } from '@/lib/utils';
import { useBi, useLocale } from '@/lib/bi';

type StatusFilter = 'all' | User['status'];

const STATUS_META: Record<User['status'], { fa: string; en: string; tone: 'primary' | 'warning' | 'danger' | 'muted' }> = {
  active: { fa: 'فعال', en: 'active', tone: 'primary' },
  invited: { fa: 'دعوت‌شده', en: 'invited', tone: 'warning' },
  suspended: { fa: 'معلق', en: 'suspended', tone: 'danger' }
};

/** Persian reading of each capability, grouped the way the ops console is navigated. */
const CAP_GROUPS: readonly { group: string; items: readonly (readonly [Capability, string, string])[] }[] = [
  {
    group: 'کاتالوگ و موجودی',
    items: [
      ['catalog.view', 'مشاهدهٔ کاتالوگ', 'view catalog'],
      ['catalog.edit', 'ویرایش کاتالوگ', 'edit catalog'],
      ['stock.view', 'مشاهدهٔ موجودی', 'view stock'],
      ['stock.adjust', 'اصلاح موجودی', 'adjust stock']
    ]
  },
  {
    group: 'استعلام و پیش‌فاکتور',
    items: [
      ['rfq.view', 'مشاهدهٔ استعلام', 'view RFQs'],
      ['rfq.triage', 'تخصیص و اولویت', 'triage RFQs'],
      ['rfq.quote', 'صدور پیش‌فاکتور', 'issue quotes']
    ]
  },
  {
    group: 'سفارش',
    items: [
      ['order.view', 'مشاهدهٔ سفارش', 'view orders'],
      ['order.advance', 'advance سفارش', 'advance order'],
      ['order.cancel', 'لغو سفارش', 'cancel order']
    ]
  },
  {
    group: 'مالی و اعتبار',
    items: [
      ['invoice.view', 'مشاهدهٔ فاکتور', 'view invoices'],
      ['invoice.issue', 'صدور فاکتور رسمی', 'issue invoice'],
      ['credit.manage', 'مدیریت اعتبار', 'manage credit']
    ]
  },
  {
    group: 'مشتری و پشتیبانی',
    items: [
      ['customer.view', 'مشاهدهٔ مشتریان', 'view customers'],
      ['customer.edit', 'ویرایش مشتری', 'edit customer'],
      ['ticket.view', 'مشاهدهٔ تیکت', 'view tickets'],
      ['ticket.reply', 'پاسخ به تیکت', 'reply tickets']
    ]
  },
  {
    group: 'محتوا',
    items: [
      ['content.view', 'مشاهدهٔ محتوا', 'view content'],
      ['content.edit', 'ویرایش محتوا', 'edit content']
    ]
  },
  {
    group: 'تحلیل و اتوماسیون',
    items: [
      ['analytics.view', 'مشاهدهٔ تحلیل بازار', 'view analytics'],
      ['automation.view', 'مشاهدهٔ جریان‌های کاری', 'view automation'],
      ['automation.run', 'اجرای دستی جریان', 'run automation'],
      ['ai.control', 'کنترل عامل‌های هوش مصنوعی', 'control AI agents']
    ]
  },
  {
    group: 'پلتفرم و دسترسی',
    items: [
      ['settings.view', 'مشاهدهٔ تنظیمات', 'view settings'],
      ['settings.edit', 'ویرایش تنظیمات', 'edit settings'],
      ['team.manage', 'مدیریت تیم', 'manage team'],
      ['audit.view', 'مشاهدهٔ گزارش فعالیت', 'view audit log']
    ]
  }
] as const;

const ALL_CAPS: Capability[] = CAP_GROUPS.flatMap((g) => g.items.map((i) => i[0]));

export default function OpsTeam() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const saveUser = useMahar((s) => s.saveUser);
  const setUserStatus = useMahar((s) => s.setUserStatus);
  const notify = useMahar((s) => s.notify);
  const toast = useUi((s) => s.toast);

  const me = currentUser(db);
  const role = me?.role ?? null;
  const mayManage = can(role, 'team.manage');

  const [tab, setTab] = useState<'people' | 'matrix'>('people');
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<Role | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<User | null>(null);
  const [formMode, setFormMode] = useState<'edit' | 'invite'>('edit');
  const [errors, setErrors] = useState<{ nameFa?: string; email?: string; phone?: string; company?: string }>({});

  const staff = useMemo(() => db.users.filter((u) => u.role !== 'buyer'), [db.users]);
  const buyers = useMemo(() => db.users.filter((u) => u.role === 'buyer'), [db.users]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...staff, ...buyers]
      .filter((u) => (roleFilter === 'all' ? true : u.role === roleFilter))
      .filter((u) => (statusFilter === 'all' ? true : u.status === statusFilter))
      .filter((u) => {
        if (!q) return true;
        const company = companyById(db, u.companyId)?.name ?? '';
        return `${u.nameFa} ${u.nameEn} ${u.email} ${u.phone} ${company}`.toLowerCase().includes(q);
      })
      .sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt));
  }, [db, staff, buyers, query, roleFilter, statusFilter]);

  const selected = db.users.find((u) => u.id === openId) ?? null;
  const workload = useMemo(() => {
    if (!selected) return { rfqs: [], tickets: [], actions: [] as typeof db.auditLogs };
    return {
      rfqs: db.rfqs.filter((r) => r.assignedTo === selected.id),
      tickets: db.tickets.filter((t) => t.assignedTo === selected.id),
      actions: db.auditLogs.filter((l) => l.actorId === selected.id).slice(0, 8)
    };
  }, [db, selected]);

  const roleCounts = useMemo(() => {
    const m = new Map<Role, number>();
    db.users.forEach((u) => m.set(u.role, (m.get(u.role) ?? 0) + 1));
    return m;
  }, [db.users]);

  const startEdit = (u: User) => {
    setFormMode('edit');
    setErrors({});
    setForm({ ...u });
  };
  const startInvite = () => {
    setFormMode('invite');
    setErrors({});
    setForm({
      id: '',
      nameFa: '',
      nameEn: '',
      email: '',
      phone: '',
      role: 'sales',
      companyId: undefined,
      titleFa: '',
      titleEn: '',
      joinedAt: nowIso(),
      lastActiveAt: '',
      status: 'invited',
      avatarSeed: ''
    });
  };

  const closeForm = () => {
    setForm(null);
    setErrors({});
  };

  const persist = () => {
    if (!form || !mayManage) return;
    const nameFa = form.nameFa.trim();
    const email = form.email.trim();
    const phone = form.phone.trim();
    const nextErrors: typeof errors = {};
    if (!nameFa) nextErrors.nameFa = bi('نام فارسی لازم است', 'Persian name is required');
    if (!email) nextErrors.email = bi('ایمیل لازم است', 'email is required');
    else if (!/^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(email)) nextErrors.email = bi('قالب ایمیل درست نیست', 'email format is invalid');
    if (phone && phone.replace(/\D/g, '').length < 10) nextErrors.phone = bi('شماره باید دست‌کم ۱۰ رقم باشد', 'at least 10 digits');
    if (form.role === 'buyer' && !form.companyId) nextErrors.company = bi('برای نقش خریدار شرکت را انتخاب کنید', 'pick a company for a buyer account');
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      toast(bi('فرم کامل نیست', 'the form has issues'), 'error');
      return;
    }
    const isNew = !form.id;
    if (isNew && db.users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
      setErrors({ email: bi('کاربری با این ایمیل هست', 'a user with this email already exists') });
      toast(bi('ایمیل تکراری است', 'duplicate email'), 'error');
      return;
    }
    const next: User = {
      ...form,
      nameFa,
      nameEn: form.nameEn.trim() || nameFa,
      email,
      titleFa: form.titleFa.trim() || ROLE_LABEL_FA[form.role],
      titleEn: form.titleEn.trim() || form.role,
      avatarSeed: form.avatarSeed.trim() || nameFa,
      id: isNew ? `u-${uid('').slice(-8)}` : form.id,
      lastActiveAt: isNew ? '' : form.lastActiveAt
    };
    saveUser(next);
    if (isNew) {
      notify('staff', {
        kind: 'system',
        titleFa: `دعوت کاری برای ${next.nameFa}`,
        bodyFa: `${ROLE_LABEL_FA[next.role]} — عضویت در حالت «دعوت‌شده» ساخته شد.`,
        link: '/ops/team',
        tone: 'info'
      });
    }
    closeForm();
    toast(isNew ? bi('همکار تازه ساخته شد', 'teammate created') : bi('پروفایل ذخیره شد', 'profile saved'), 'success');
  };

  const changeStatus = (u: User, status: User['status']) => {
    if (!mayManage) return;
    if (u.id === me?.id && status === 'suspended') {
      toast(bi('نمی‌توانید حساب خود را معلق کنید', 'you cannot suspend your own account'), 'error');
      return;
    }
    setUserStatus(u.id, status);
    toast(`${u.nameFa} → ${bi(STATUS_META[status].fa, STATUS_META[status].en)}`, status === 'active' ? 'success' : 'info');
  };

  const resetFilters = () => {
    setQuery('');
    setRoleFilter('all');
    setStatusFilter('all');
  };

  return (
    <div>
      <PageHeader
        eyebrow={bi('تیم و دسترسی', 'People & access')}
        title={bi('کارکنندگان مهار و سطح دسترسی‌شان', 'MAHAR staff and their access level')}
        subtitle={bi('هر نقش چه چیزی را می‌بیند و چه چیزی را می‌تواند تغییر دهد — از همین‌جا.', 'What each role can see and change — managed here.')}
        actions={
          <>
            <Badge tone={mayManage ? 'primary' : 'muted'}>
              {mayManage ? <UserCheck size={11} /> : <Lock size={11} />}
              {mayManage ? bi('مدیریت تیم فعال', 'team management on') : bi('فقط مشاهده', 'read-only')}
            </Badge>
            <Button size="sm" disabled={!mayManage} onClick={startInvite} title={mayManage ? undefined : bi('نقش شما «team.manage» ندارد', 'your role lacks team.manage')}>
              <UserPlus size={15} /> {bi('دعوت از همکار', 'Invite a colleague')}
            </Button>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label={bi('کل کاربران', 'All users')} value={formatNumber(db.users.length, locale)} hint={bi(`${formatNumber(staff.length, locale)} کارمند، ${formatNumber(buyers.length, locale)} خریدار`, `${formatNumber(staff.length, locale)} staff, ${formatNumber(buyers.length, locale)} buyers`)} icon={<Users size={17} />} tone="primary" />
        <StatCard label={bi('حساب‌های فعال', 'Active accounts')} value={formatNumber(db.users.filter((u) => u.status === 'active').length, locale)} hint={bi('می‌توانند وارد میز کار شوند', 'can sign in to their desk')} icon={<CircleDot size={17} />} tone="steel" />
        <StatCard label={bi('دعوت‌نشدهٔ تکمیل', 'Pending invites')} value={formatNumber(db.users.filter((u) => u.status === 'invited').length, locale)} hint={bi('عضویت ساخته شده، ورود انجام نشده', 'account made, first login missing')} icon={<Mail size={17} />} tone="warning" />
        <StatCard label={bi('معلق', 'Suspended')} value={formatNumber(db.users.filter((u) => u.status === 'suspended').length, locale)} hint={bi('دسترسی بسته، داده‌ها محفوظ', 'access closed, data kept')} icon={<Ban size={17} />} tone="danger" />
        <StatCard label={bi('نقش‌های در گردش', 'Roles in use')} value={formatNumber(roleCounts.size, locale)} hint={bi(`از ${formatNumber(STAFF_ROLES.length + 1, locale)} نقش تعریف‌شده`, `of ${formatNumber(STAFF_ROLES.length + 1, locale)} defined roles`)} icon={<ShieldCheck size={17} />} tone="deep" />
      </div>

      {!mayManage ? (
        <Card className="mt-3.5 border-warning/25 bg-warning/[0.04] p-4">
          <p className="text-[12.5px] font-bold text-warning">{bi('این میز برای نقش شما خواندنی است', 'this desk is read-only for your role')}</p>
          <p className="mt-1 text-[11.5px] leading-6 text-white/55">
            {bi('«team.manage» فقط به مدیر ارشد داده شده؛ فهرست، workload و ماتریس دسترسی را می‌بینید ولی ویرایش پروفایل، تغییر وضعیت و دعوت قفل است.', 'only super_admin holds team.manage; the roster, workload and capability matrix stay visible while profile edits, status changes and invitations are locked.')}
          </p>
        </Card>
      ) : null}

      <Tabs
        className="mt-4"
        value={tab}
        onChange={(k) => setTab(k as typeof tab)}
        tabs={[
          { key: 'people', label: bi('فهرست افراد', 'People'), count: db.users.length },
          { key: 'matrix', label: bi('ماتریس دسترسی', 'Capability matrix'), count: ALL_CAPS.length }
        ]}
      />

      {tab === 'people' ? (
        <>
          <Card className="mt-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1 basis-56">
                <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/30" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={bi('نام، ایمیل، گوشی یا شرکت', 'name, email, phone or company')} className="ps-9" />
              </div>
              <div className="w-40 max-w-full">
                <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)} aria-label={bi('وضعیت', 'status')}>
                  <option value="all">{bi('همهٔ وضعیت‌ها', 'all statuses')}</option>
                  {(Object.keys(STATUS_META) as User['status'][]).map((s) => (
                    <option key={s} value={s}>{bi(STATUS_META[s].fa, STATUS_META[s].en)}</option>
                  ))}
                </Select>
              </div>
              {(query || roleFilter !== 'all' || statusFilter !== 'all') ? (
                <Button size="sm" variant="ghost" onClick={resetFilters}><RotateCcw size={13} /> {bi('پاک کردن', 'clear')}</Button>
              ) : null}
            </div>
            <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-0.5">
              <button onClick={() => setRoleFilter('all')} className={`chip shrink-0 ${roleFilter === 'all' ? 'border-primary/45 text-primary' : ''}`}>
                {bi('همهٔ نقش‌ها', 'all roles')} · {formatNumber(db.users.length, locale)}
              </button>
              {[...STAFF_ROLES, 'buyer' as Role].map((r) => (
                <button key={r} onClick={() => setRoleFilter(r)} className={`chip shrink-0 ${roleFilter === r ? 'border-primary/45 text-primary' : ''}`}>
                  {bi(ROLE_LABEL_FA[r], r)} · {formatNumber(roleCounts.get(r) ?? 0, locale)}
                </button>
              ))}
            </div>
            <p className="mt-2.5 text-[11px] text-white/35">
              {formatNumber(rows.length, locale)} {bi('نتیجه از ', 'results of ')} {formatNumber(db.users.length, locale)}
            </p>
          </Card>

          {rows.length ? (
            <>
              {/* desktop */}
              <Card className="mt-3.5 hidden p-0 md:block">
                <div className="rail overflow-x-auto">
                  <table className="w-full min-w-[900px] text-start text-[12px]">
                    <thead>
                      <tr className="border-b border-white/[0.07] text-[10.5px] uppercase tracking-wide text-white/35">
                        <th className="px-4 py-3 text-start font-medium">{bi('کاربر', 'user')}</th>
                        <th className="px-3 py-3 text-start font-medium">{bi('نقش', 'role')}</th>
                        <th className="px-3 py-3 text-start font-medium">{bi('عنوان شغلی', 'title')}</th>
                        <th className="px-3 py-3 text-start font-medium">{bi('شرکت', 'company')}</th>
                        <th className="px-3 py-3 text-start font-medium">{bi('وضعیت', 'status')}</th>
                        <th className="px-3 py-3 text-start font-medium">{bi('عضویت', 'joined')}</th>
                        <th className="px-3 py-3 text-start font-medium">{bi('آخرین فعالیت', 'last active')}</th>
                        <th className="px-3 py-3 text-end font-medium">{bi('اقدام', 'actions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((u) => {
                        const company = companyById(db, u.companyId);
                        return (
                          <tr key={u.id} className="border-b border-white/[0.05] last:border-0 transition hover:bg-white/[0.025]">
                            <td className="px-4 py-3">
                              <button className="flex items-center gap-2.5 text-start" onClick={() => setOpenId(u.id)}>
                                <Avatar name={u.avatarSeed || u.nameFa} size={34} />
                                <span className="min-w-0">
                                  <span className="block truncate font-bold">{u.nameFa}</span>
                                  <span className="block truncate text-[10.5px] text-white/35" dir="ltr">{u.nameEn}</span>
                                </span>
                              </button>
                            </td>
                            <td className="px-3 py-3"><Badge tone={u.role === 'buyer' ? 'muted' : 'deep'}>{bi(ROLE_LABEL_FA[u.role], u.role)}</Badge></td>
                            <td className="px-3 py-3 text-white/55">{u.titleFa}</td>
                            <td className="px-3 py-3 text-white/55">{company ? company.name : <span className="text-white/25">{bi('— داخلی —', '— internal —')}</span>}</td>
                            <td className="px-3 py-3"><Badge tone={STATUS_META[u.status].tone}>{bi(STATUS_META[u.status].fa, STATUS_META[u.status].en)}</Badge></td>
                            <td className="display-num px-3 py-3 text-white/45">{u.joinedAt ? formatDate(u.joinedAt, locale) : '—'}</td>
                            <td className="px-3 py-3 text-white/45">{u.lastActiveAt ? relativeTime(u.lastActiveAt, locale) : bi('هرگز', 'never')}</td>
                            <td className="px-3 py-3 text-end">
                              <div className="inline-flex gap-1.5">
                                <Button size="sm" variant="ghost" onClick={() => setOpenId(u.id)}>{bi('جزئیات', 'details')}</Button>
                                <Button size="sm" variant="outline" disabled={!mayManage} onClick={() => startEdit(u)} title={mayManage ? undefined : bi('به «team.manage» نیاز دارد', 'requires team.manage')}>
                                  <Pencil size={13} />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* mobile */}
              <div className="mt-3.5 space-y-2.5 md:hidden">
                {rows.map((u) => {
                  const company = companyById(db, u.companyId);
                  return (
                    <Card key={u.id} className="p-4" hover>
                      <div className="flex items-start justify-between gap-3">
                        <button className="flex min-w-0 items-center gap-2.5 text-start" onClick={() => setOpenId(u.id)}>
                          <Avatar name={u.avatarSeed || u.nameFa} size={38} />
                          <span className="min-w-0">
                            <span className="block truncate font-bold">{u.nameFa}</span>
                            <span className="block truncate text-[10.5px] text-white/35" dir="ltr">{u.email}</span>
                          </span>
                        </button>
                        <Badge tone={STATUS_META[u.status].tone}>{bi(STATUS_META[u.status].fa, STATUS_META[u.status].en)}</Badge>
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10.5px]">
                        <Badge tone={u.role === 'buyer' ? 'muted' : 'deep'}>{bi(ROLE_LABEL_FA[u.role], u.role)}</Badge>
                        <span className="chip">{u.titleFa}</span>
                        {company ? <span className="chip">{company.name}</span> : null}
                      </div>
                      <p className="mt-2 text-[11px] text-white/40">
                        {bi('آخرین فعالیت', 'last active')}: {u.lastActiveAt ? relativeTime(u.lastActiveAt, locale) : bi('هرگز', 'never')}
                      </p>
                      <div className="mt-3 flex gap-2">
                        <Button size="sm" variant="outline" className="flex-1" onClick={() => setOpenId(u.id)}>{bi('جزئیات و بار کاری', 'details & workload')}</Button>
                        <Button size="sm" variant="ghost" disabled={!mayManage} onClick={() => startEdit(u)}><Pencil size={13} /></Button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="mt-3.5">
              <EmptyState
                icon={<Search size={22} />}
                title={bi('کسی با این فیلترها پیدا نشد', 'nobody matches these filters')}
                description={bi('عبارت جستجو را کوتاه‌تر کنید یا فیلتر نقش/وضعیت را پاک کنید.', 'shorten the search or clear the role/status filter.')}
                action={<Button size="sm" variant="outline" onClick={resetFilters}>{bi('پاک کردن فیلترها', 'clear filters')}</Button>}
              />
            </div>
          )}
        </>
      ) : null}

      {tab === 'matrix' ? (
        <MatrixView db={db} bi={bi} locale={locale} />
      ) : null}

      {/* person drawer */}
      <Drawer open={!!selected} onClose={() => setOpenId(null)} title={selected ? bi('پروفایل و بار کاری', 'Profile & workload') : ''}>
        {selected ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <Avatar name={selected.avatarSeed || selected.nameFa} size={52} />
              <div className="min-w-0">
                <h3 className="text-[16px] font-extrabold">{selected.nameFa}</h3>
                <p className="truncate text-[11.5px] text-white/40" dir="ltr">{selected.nameEn}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <Badge tone={selected.role === 'buyer' ? 'muted' : 'deep'}>{bi(ROLE_LABEL_FA[selected.role], selected.role)}</Badge>
                  <Badge tone={STATUS_META[selected.status].tone}>{bi(STATUS_META[selected.status].fa, STATUS_META[selected.status].en)}</Badge>
                </div>
              </div>
            </div>

            <ul className="divide-y divide-white/[0.06] text-[11.5px]">
              {[
                { l: bi('ایمیل', 'email'), v: selected.email, mono: true },
                { l: bi('گوشی', 'phone'), v: selected.phone },
                { l: bi('عنوان شغلی', 'title'), v: `${selected.titleFa} / ${selected.titleEn}` },
                { l: bi('شرکت', 'company'), v: companyById(db, selected.companyId)?.name ?? bi('داخلی — تیم مهار', 'internal — MAHAR team') },
                { l: bi('عضویت', 'joined'), v: selected.joinedAt ? formatDate(selected.joinedAt, locale) : '—' },
                { l: bi('آخرین فعالیت', 'last active'), v: selected.lastActiveAt ? formatDateTime(selected.lastActiveAt, locale) : bi('هنوز وارد نشده', 'never signed in') }
              ].map((r) => (
                <li key={r.l} className="flex items-start justify-between gap-3 py-2.5">
                  <span className="shrink-0 text-white/40">{r.l}</span>
                  <span className={`break-all text-end font-semibold text-white/75 ${r.mono ? 'font-mono text-[11px]' : ''}`} dir={r.mono ? 'ltr' : undefined}>{r.v}</span>
                </li>
              ))}
            </ul>

            <div>
              <p className="label">{bi('بار کاری باز', 'open workload')}</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Link to="/ops/rfq" className="surface-soft p-3">
                  <p className="text-[10.5px] text-white/40">{bi('استعلام‌های واگذارشده', 'assigned RFQs')}</p>
                  <p className="display-num mt-1 text-[20px] font-extrabold text-primary">{formatNumber(workload.rfqs.length, locale)}</p>
                  <p className="mt-0.5 text-[10px] text-white/30">
                    {workload.rfqs.filter((r) => r.status === 'new' || r.status === 'review').length} {bi('در انتظار اقدام', 'awaiting action')}
                  </p>
                </Link>
                <Link to="/ops/support" className="surface-soft p-3">
                  <p className="text-[10.5px] text-white/40">{bi('تیکت‌های باز', 'open tickets')}</p>
                  <p className="display-num mt-1 text-[20px] font-extrabold text-steel">{formatNumber(workload.tickets.filter((t) => t.status !== 'closed').length, locale)}</p>
                  <p className="mt-0.5 text-[10px] text-white/30">{formatNumber(workload.tickets.length, locale)} {bi('کل', 'total')}</p>
                </Link>
              </div>
              {workload.rfqs.length ? (
                <ul className="mt-2 space-y-1.5">
                  {workload.rfqs.slice(0, 6).map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[11px]">
                      <span className="font-mono text-white/40">{r.id}</span>
                      <span className="min-w-0 flex-1 truncate text-white/60">{r.projectName}</span>
                      <Badge tone={r.status === 'quoted' ? 'primary' : r.status === 'new' ? 'warning' : 'muted'}>{r.status}</Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[11px] text-white/30">{bi('استعلامی به این کاربر واگذار نشده.', 'no RFQ assigned to this user.')}</p>
              )}
              {workload.tickets.length ? (
                <ul className="mt-2 space-y-1.5">
                  {workload.tickets.slice(0, 4).map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[11px]">
                      <span className="min-w-0 flex-1 truncate text-white/60">{t.subject}</span>
                      <Badge tone={t.status === 'open' ? 'danger' : 'muted'}>{t.status}</Badge>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            <div>
              <p className="label">{bi('اقدام‌های اخیر در سیستم', 'recent recorded actions')}</p>
              {workload.actions.length ? (
                <ul className="mt-2 space-y-1.5">
                  {workload.actions.map((l) => (
                    <li key={l.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10.5px] text-primary">{l.action}</span>
                        <span className="text-[10px] text-white/30">{formatDateTime(l.at, locale)}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-white/50">{l.entity} · {l.entityId} — {l.detail}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[11px] leading-6 text-white/35">
                  {bi('ردی از این کاربر در گزارش فعالیت این نسخه نیست؛ لاگ نمونه فقط ۴۰۰ رویداد آخر را نگه می‌دارد.', 'no recorded action from this user in this build; the sample log keeps only the last 400 events.')}
                </p>
              )}
            </div>

            <div>
              <p className="label">{bi('وضعیت دسترسی', 'access status')}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {(Object.keys(STATUS_META) as User['status'][]).map((s) => (
                  <Button
                    key={s}
                    size="sm"
                    variant={selected.status === s ? 'primary' : 'outline'}
                    disabled={!mayManage || selected.status === s}
                    title={!mayManage ? bi('به «team.manage» نیاز دارد', 'requires team.manage') : undefined}
                    onClick={() => changeStatus(selected, s)}
                  >
                    {s === 'active' ? <Check size={13} /> : s === 'invited' ? <Mail size={13} /> : <Ban size={13} />}
                    {bi(STATUS_META[s].fa, STATUS_META[s].en)}
                  </Button>
                ))}
              </div>
              <p className="mt-2 text-[10.5px] leading-5 text-white/30">
                {bi('معلق‌کردن حسابِ جاری، نشست فعلی را از سیستم خارج می‌کند؛ این رفتار در فروشگاه ثبت شده است.', 'suspending the current account signs this session out — that behaviour lives in the store.')}
              </p>
            </div>

            <div className="flex flex-wrap gap-2 border-t border-white/[0.07] pt-3">
              <Button size="sm" disabled={!mayManage} onClick={() => startEdit(selected)}>
                <KeyRound size={14} /> {bi('ویرایش پروفایل', 'edit profile')}
              </Button>
              <Link to="/ops/audit">
                <Button size="sm" variant="ghost">{bi('گزارش فعالیت کامل', 'full activity log')}</Button>
              </Link>
            </div>
          </div>
        ) : null}
      </Drawer>

      {/* edit / invite form */}
      <Drawer
        open={!!form}
        onClose={closeForm}
        title={formMode === 'invite' ? bi('دعوت از همکار', 'Invite a colleague') : bi('ویرایش پروفایل', 'Edit profile')}
      >
        {form ? (
          <div className="space-y-3.5">
            {formMode === 'invite' ? (
              <div className="rounded-2xl border border-warning/25 bg-warning/[0.05] p-3 text-[11px] leading-6 text-white/60">
                {bi('در این نسخه ایمیل دعوت فرستاده نمی‌شود؛ آنچه ساخته می‌شود یک عضویت با وضعیت «دعوت‌شده» است و به همهٔ کارمندان خبر داده می‌شود تا ورود همکار را پی بگیرند.', 'this build sends no invitation email; what gets created is an account flagged "invited", plus a staff notification so someone follows up on the first login.')}
              </div>
            ) : null}
            <Field label={bi('نام و نام خانوادگی (فارسی)', 'full name (Persian)')} hint={errors.nameFa}>
              <Input value={form.nameFa} onChange={(e) => setForm({ ...form, nameFa: e.target.value })} placeholder="مریم صادقی" />
            </Field>
            <Field label={bi('نام لاتین', 'latin name')} hint={bi('برای کارت‌های دو زبانه', 'used on bilingual cards')}>
              <Input value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} placeholder="Maryam Sadeghi" dir="ltr" />
            </Field>
            <Field label={bi('ایمیل سازمانی', 'work email')} hint={errors.email}>
              <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="m.sadeghi@mahar.example" dir="ltr" inputMode="email" />
            </Field>
            <Field label={bi('گوشی همراه', 'mobile')} hint={errors.phone}>
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="۰۹۱۲۳۴۵۶۷۸۹" />
            </Field>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label={bi('نقش', 'role')} hint={bi('سطح دسترسی را همان لحظه عوض می‌کند', 'changes access immediately')}>
                <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                  {[...STAFF_ROLES, 'buyer' as Role].map((r) => (
                    <option key={r} value={r}>{bi(ROLE_LABEL_FA[r], r)}</option>
                  ))}
                </Select>
              </Field>
              <Field label={bi('شرکت', 'company')} hint={errors.company ?? (form.role === 'buyer' ? bi('برای خریدار الزامی است', 'required for buyers') : bi('خالی = تیم داخلی مهار', 'empty = internal MAHAR team'))}>
                <Select value={form.companyId ?? ''} onChange={(e) => setForm({ ...form, companyId: e.target.value || undefined })}>
                  <option value="">{bi('— داخلی —', '— internal —')}</option>
                  {db.companies.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </Select>
              </Field>
              <Field label={bi('عنوان شغلی (فارسی)', 'job title (Persian)')}>
                <Input value={form.titleFa} onChange={(e) => setForm({ ...form, titleFa: e.target.value })} placeholder={ROLE_LABEL_FA[form.role]} />
              </Field>
              <Field label={bi('عنوان شغلی (لاتین)', 'job title (latin)')}>
                <Input value={form.titleEn} onChange={(e) => setForm({ ...form, titleEn: e.target.value })} placeholder="Operations analyst" dir="ltr" />
              </Field>
            </div>
            <Field label={bi('بذر تصویر', 'avatar seed')} hint={bi('همان متن، همان رنگ و حروف اول', 'same text, same tint and initials')}>
              <div className="flex items-center gap-3">
                <Avatar name={form.avatarSeed || form.nameFa || '؟'} size={40} />
                <Input value={form.avatarSeed} onChange={(e) => setForm({ ...form, avatarSeed: e.target.value })} placeholder={form.nameFa} className="flex-1" />
              </div>
            </Field>
            <Field label={bi('وضعیت', 'status')}>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(STATUS_META) as User['status'][]).map((s) => (
                  <button key={s} onClick={() => setForm({ ...form, status: s })} className={`chip shrink-0 ${form.status === s ? 'border-primary/45 text-primary' : ''}`}>
                    {bi(STATUS_META[s].fa, STATUS_META[s].en)}
                  </button>
                ))}
              </div>
            </Field>
            <div className="flex flex-wrap gap-2 border-t border-white/[0.07] pt-3">
              <Button size="sm" disabled={!mayManage} onClick={persist}>
                <Save size={14} /> {formMode === 'invite' ? bi('ساخت عضویت', 'create account') : bi('ذخیرهٔ تغییرات', 'save changes')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={closeForm}
              >
                <X size={14} /> {bi('انصراف', 'cancel')}
              </Button>
            </div>
            <p className="text-[10.5px] leading-5 text-white/30">
              {bi('ذخیره در حافظهٔ همین مرورگر نوشته می‌شود؛ اگر خودتان را ویرایش کنید، پروفایل نشست جاری همان لحظه به‌روز می‌شود.', 'saving writes to this browser’s storage; editing your own row updates the live session profile.')}
            </p>
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}

/* ── capability matrix ─────────────────────────────────────────────── */

function MatrixView({
  db,
  bi,
  locale
}: {
  db: MaharDatabase;
  bi: (fa: string, en: string) => string;
  locale: 'fa' | 'en';
}) {
  const roles = (Object.keys(CAPABILITIES) as Role[]).filter((r) => db.users.some((u) => u.role === r));
  const ordered: Role[] = [...STAFF_ROLES.filter((r) => roles.includes(r)), ...(roles.includes('buyer') ? (['buyer'] as Role[]) : [])];

  return (
    <div className="mt-4 space-y-3.5">
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-extrabold">
              <ShieldCheck size={15} className="text-primary" /> {bi('ماتریس دسترسی نقش‌ها', 'role capability matrix')}
            </h2>
            <p className="mt-1 text-[11.5px] text-white/40">
              {bi('مستقیم از جدول مجوزهای کد خوانده می‌شود؛ ستون‌ها فقط نقش‌هایی‌اند که حداقل یک کاربر دارند.', 'read straight from the code permission table; columns show only roles that at least one user holds.')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-[10.5px] text-white/45">
            <span className="inline-flex items-center gap-1"><span className="size-4 rounded-md border border-success/40 bg-success/15 text-success inline-flex items-center justify-center"><Check size={10} /></span> {bi('دسترسی دارد', 'allowed')}</span>
            <span className="inline-flex items-center gap-1"><span className="size-4 rounded-md border border-white/10 bg-white/[0.03] inline-flex items-center justify-center text-white/25"><Minus size={10} /></span> {bi('ندارد', 'denied')}</span>
          </div>
        </div>
      </Card>

      <div className="rail overflow-x-auto">
        <div className="min-w-[760px] space-y-3.5">
          {CAP_GROUPS.map((group) => (
            <Card key={group.group} className="p-0">
              <div className="border-b border-white/[0.07] px-4 py-3">
                <h3 className="text-[12.5px] font-extrabold text-primary/90">{bi(group.group, group.group)}</h3>
              </div>
              <table className="w-full text-[11.5px]">
                <thead>
                  <tr className="text-[10px] text-white/35">
                    <th className="px-4 py-2.5 text-start font-medium">{bi('مجوز', 'capability')}</th>
                    {ordered.map((r) => (
                      <th key={r} className="px-2 py-2.5 text-center font-medium">
                        <span className="block whitespace-nowrap">{bi(ROLE_LABEL_FA[r], r)}</span>
                        <span className="display-num block text-[9.5px] text-white/25">{formatNumber(db.users.filter((u) => u.role === r).length, locale)}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {group.items.map(([cap, fa, en]) => (
                    <tr key={cap} className="border-t border-white/[0.05]">
                      <td className="px-4 py-2.5">
                        <span className="block font-semibold text-white/70">{bi(fa, en)}</span>
                        <span className="block font-mono text-[10px] text-white/30" dir="ltr">{cap}</span>
                      </td>
                      {ordered.map((r) => {
                        const allowed = CAPABILITIES[r].includes(cap);
                        return (
                          <td key={r} className="px-2 py-2.5 text-center">
                            <span
                              className={`inline-flex size-5 items-center justify-center rounded-md border ${
                                allowed ? 'border-success/40 bg-success/15 text-success' : 'border-white/10 bg-white/[0.03] text-white/20'
                              }`}
                              title={`${bi(ROLE_LABEL_FA[r], r)} — ${allowed ? bi('مجاز', 'allowed') : bi('ممنوع', 'denied')}`}
                            >
                              {allowed ? <Check size={11} /> : <Minus size={11} />}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          ))}
        </div>
      </div>

      <div className="grid gap-3.5 lg:grid-cols-2">
        <Card className="p-4 sm:p-5">
          <h3 className="text-[14px] font-extrabold">{bi('تفسیر عملیاتی', 'what this means day to day')}</h3>
          <ul className="mt-2.5 space-y-2 text-[11.5px] leading-6 text-white/55">
            <li className="surface-soft p-3">{bi('هیچ نقشی جز مدیر ارشد نمی‌تواند تیم، تنظیمات پلتفرم یا گزارش فعالیت را تغییر دهد.', 'only the platform director touches team, platform settings or the audit view.')}</li>
            <li className="surface-soft p-3">{bi('کارشناس فروش پیش‌فاکتور صادر می‌کند ولی فاکتور رسمی نه؛ صدور فاکتور دست مالی است.', 'sales issues quotes, finance issues official invoices.')}</li>
            <li className="surface-soft p-3">{bi('انبار موجودی را اصلاح می‌کند اما به مالی و اعتبار دسترسی ندارد.', 'warehouse adjusts stock but has no finance or credit access.')}</li>
            <li className="surface-soft p-3">{bi('خریدار تنها «مشاهدهٔ کاتالوگ» دارد و هیچ میز عملیاتی نمی‌بیند.', 'a buyer holds catalog.view only and sees no ops desk.')}</li>
          </ul>
        </Card>
        <Card className="p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-[14px] font-extrabold"><Building2 size={14} className="text-steel" /> {bi('توزیع نقش‌ها در این نسخه', 'role distribution in this build')}</h3>
          <ul className="mt-2.5 space-y-2">
            {ordered.map((r) => {
              const n = db.users.filter((u) => u.role === r).length;
              const max = Math.max(1, ...ordered.map((x) => db.users.filter((u) => u.role === x).length));
              return (
                <li key={r} className="flex items-center gap-2.5 text-[11.5px]">
                  <span className="w-28 shrink-0 truncate text-white/55">{bi(ROLE_LABEL_FA[r], r)}</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.07]" dir="ltr">
                    <span className={`block h-full rounded-full ${r === 'buyer' ? 'bg-steel' : 'bg-primary'}`} style={{ width: `${Math.round((n / max) * 100)}%` }} />
                  </span>
                  <span className="display-num w-8 shrink-0 text-end font-bold">{formatNumber(n, locale)}</span>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-[10.5px] leading-5 text-white/30">
            {bi('تغییر نقش از فرم ویرایش پروفایل انجام می‌شود و همان لحظه مجموعهٔ مجوزها را جابه‌جا می‌کند؛ برای نقش‌های مالی و انبار، تغییر نقش را در گزارش فعالیت یادداشت کنید.', 'role changes happen in the profile form and move the whole capability set at once; note finance/warehouse handovers in the audit log.')}
          </p>
        </Card>
      </div>
    </div>
  );
}
