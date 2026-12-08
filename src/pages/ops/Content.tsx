/**
 * Operations console — editorial desk for guides and technical content.
 * Lists articles, edits blocks and publishes. Reads the Mahar store only;
 * every write needs content.edit and goes through saveGuide / toggleGuideStatus.
 */
import { useMemo, useState } from 'react';
import { Link } from '@/components/ops-link';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Eye,
  FileText,
  Globe,
  ListOrdered,
  Pencil,
  Plus,
  Quote,
  Rows3,
  Save,
  Search,
  ShieldAlert,
  StickyNote,
  Table2,
  Trash2,
  Type,
  X
} from 'lucide-react';
import type { GuideArticle, GuideBlock } from '@/types/mahar';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  StatCard,
  Textarea
} from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { useBi, useLocale } from '@/lib/bi';
import { can, currentUser, userById } from '@/lib/mahar';
import { formatDate, formatNumber, toPersianDigits } from '@/lib/format';

type GuideCategory = GuideArticle['category'];

const CATEGORY_FA: Record<GuideCategory, string> = {
  select: 'انتخاب تجهیز',
  calc: 'محاسبه',
  safety: 'ایمنی',
  logistics: 'حمل و اجرا',
  news: 'اخبار'
};
const CATEGORY_EN: Record<GuideCategory, string> = {
  select: 'Selection',
  calc: 'Calculation',
  safety: 'Safety',
  logistics: 'Logistics',
  news: 'News'
};
const CATEGORIES: GuideCategory[] = ['select', 'calc', 'safety', 'logistics', 'news'];

const BLOCK_FA: Record<GuideBlock['kind'], string> = {
  p: 'پاراگراف',
  h: 'تیتر',
  list: 'فهرست',
  note: 'یادداشت',
  table: 'جدول'
};
const BLOCK_EN: Record<GuideBlock['kind'], string> = {
  p: 'Paragraph',
  h: 'Heading',
  list: 'List',
  note: 'Callout',
  table: 'Table'
};
const BLOCK_KINDS: GuideBlock['kind'][] = ['p', 'h', 'list', 'note', 'table'];

/** Rough Persian reading time: ~180 words per minute across every block. */
function wordsOf(blocks: GuideBlock[]): number {
  return blocks.reduce((n, b) => {
    const parts = [b.text ?? '', ...(b.items ?? []), ...(b.head ?? []), ...(b.rows ?? []).flat()];
    return n + parts.join(' ').split(/\s+/).filter(Boolean).length;
  }, 0);
}

/** Latin-safe slug from a title, with Persian kept readable; collision-checked by the caller. */
function slugify(title: string): string {
  const cleaned = title
    .trim()
    .replace(/[،‌]/g, ' ')
    .replace(/[^\p{Letter}\p{Number}\s-]/gu, '')
    .replace(/\s+/g, '-')
    .slice(0, 60);
  return cleaned || 'guide';
}

/** Adds a numeric suffix when the generated slug already belongs to another article. */
function nextSlug(title: string, guides: GuideArticle[], current?: string): string {
  const used = new Set(guides.map((g) => g.slug).filter((s) => s !== current));
  const base = slugify(title);
  if (!used.has(base)) return base;
  let i = 2;
  while (used.has(`${base}-${i}`)) i += 1;
  return `${base}-${i}`;
}

const TIP = {
  background: 'rgb(var(--surface-deep))',
  border: '1px solid rgb(var(--border) / 0.6)',
  borderRadius: 14,
  fontSize: 12,
  color: 'rgb(var(--text-primary))'
};

export default function OpsContent() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const toast = useUi((s) => s.toast);
  const role = currentUser(db)?.role;
  const canEdit = can(role, 'content.edit');

  const [q, setQ] = useState('');
  const [fCategory, setFCategory] = useState('all');
  const [fStatus, setFStatus] = useState('all');
  const [draft, setDraft] = useState<GuideArticle | null>(null);

  const stats = useMemo(() => {
    const all = db.guides;
    const published = all.filter((g) => g.status === 'published');
    const sorted = [...published].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    const least = [...all].sort((a, b) => a.views - b.views)[0];
    return {
      published: published.length,
      drafts: all.filter((g) => g.status === 'draft').length,
      views: all.reduce((s, g) => s + g.views, 0),
      newest: sorted[0],
      leastRead: least,
      total: all.length
    };
  }, [db.guides]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return db.guides
      .filter((g) => {
        if (fCategory !== 'all' && g.category !== fCategory) return false;
        if (fStatus !== 'all' && g.status !== fStatus) return false;
        if (needle && !`${g.slug} ${g.title} ${g.excerpt} ${g.tags.join(' ')}`.toLowerCase().includes(needle)) return false;
        return true;
      })
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }, [db.guides, q, fCategory, fStatus]);

  const viewsByCategory = useMemo(
    () =>
      CATEGORIES.map((c) => ({
        key: c,
        label: bi(CATEGORY_FA[c], CATEGORY_EN[c]),
        views: db.guides.filter((g) => g.category === c).reduce((s, g) => s + g.views, 0),
        count: db.guides.filter((g) => g.category === c).length
      })),
    [db.guides, bi]
  );

  const authorLabel = (id: string) => {
    const u = userById(db, id);
    return u ? (locale === 'fa' ? u.nameFa : u.nameEn) : bi('نامشخص', 'unknown');
  };

  const blank = (): GuideArticle => ({
    slug: '',
    title: '',
    excerpt: '',
    category: 'select',
    readMinutes: 4,
    tags: [],
    publishedAt: new Date().toISOString(),
    authorId: db.currentUserId ?? '',
    status: 'draft',
    views: 0,
    blocks: [{ kind: 'p', text: '' }],
    faq: []
  });

  const publish = (g: GuideArticle) => {
    if (!g.title.trim() || !g.excerpt.trim()) {
      toast(bi('عنوان و چکیده الزامی است', 'Title and excerpt are required'), 'error');
      return;
    }
    const saved: GuideArticle = { ...g, slug: g.slug.trim() || nextSlug(g.title, db.guides) };
    const isNew = !db.guides.some((x) => x.slug === saved.slug);
    db.saveGuide(saved);
    db.notify('staff', {
      kind: 'content',
      titleFa: isNew ? `راهنمای تازه: ${saved.title}` : `ویرایش: ${saved.title}`,
      bodyFa: `${CATEGORY_FA[saved.category]} — ${saved.readMinutes} دقیقه مطالعه`,
      link: `/guide/${saved.slug}`,
      tone: saved.status === 'published' ? 'success' : 'info'
    });
    toast(
      isNew
        ? bi(`${saved.slug} به‌عنوان راهنمای جدید ذخیره شد`, `Created ${saved.slug}`)
        : bi('تغییرات ذخیره شد', 'Changes saved'),
      'success'
    );
    setDraft(null);
  };

  return (
    <>
      <PageHeader
        title={bi('میز محتوا', 'Content desk')}
        eyebrow={bi('کنسول عملیات', 'Operations console')}
        subtitle={bi(
          'راهنماهای فنی و آموزشی مهار؛ نوشتار باید راهنمای انتخاب باشد، نه محاسبهٔ سازه.',
          'MAHAR technical guides. Copy advises selection — it never replaces a structural calculation.'
        )}
        actions={
          canEdit ? (
            <Button size="sm" onClick={() => setDraft(blank())}>
              <Plus size={14} className="me-1.5" />
              {bi('راهنمای جدید', 'New guide')}
            </Button>
          ) : (
            <Badge tone="muted">{bi('فقط خواندنی', 'Read-only')}</Badge>
          )
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label={bi('منتشرشده', 'Published')}
          value={toPersianDigits(stats.published, locale)}
          hint={bi(`از ${formatNumber(stats.total, locale)} راهنما`, `of ${stats.total} articles`)}
          icon={<Globe size={16} />}
        />
        <StatCard
          label={bi('پیش‌نویس', 'Drafts')}
          value={toPersianDigits(stats.drafts, locale)}
          hint={bi('در انتظار ویرایش نهایی', 'Awaiting final edit')}
          icon={<FileText size={16} />}
          tone={stats.drafts ? 'warning' : 'steel'}
        />
        <StatCard
          label={bi('مجموع بازدید', 'Total views')}
          value={formatNumber(stats.views, locale)}
          hint={bi('بازدید صفحهٔ راهنماها', 'Guide page views')}
          icon={<Eye size={16} />}
          tone="deep"
        />
        <StatCard
          label={bi('تازه‌ترین', 'Newest')}
          value={<span className="text-base leading-snug">{stats.newest?.title ?? '—'}</span>}
          hint={stats.newest ? formatDate(stats.newest.publishedAt, locale) : bi('چیزی منتشر نشده', 'nothing published')}
          icon={<BookOpen size={16} />}
          tone="steel"
        />
        <StatCard
          label={bi('کم‌بازدیدترین', 'Least read')}
          value={<span className="text-base leading-snug">{stats.leastRead?.title ?? '—'}</span>}
          hint={stats.leastRead ? `${formatNumber(stats.leastRead.views, locale)} ${bi('بازدید', 'views')}` : '—'}
          icon={<ShieldAlert size={16} />}
          tone="warning"
        />
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          <Card>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <div className="relative">
                <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/30" />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={bi('عنوان، نشانی، برچسب', 'Title, slug, tag')}
                  className="ps-9"
                />
              </div>
              <Select value={fCategory} onChange={(e) => setFCategory(e.target.value)}>
                <option value="all">{bi('همهٔ دسته‌ها', 'All categories')}</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {bi(CATEGORY_FA[c], CATEGORY_EN[c])}
                  </option>
                ))}
              </Select>
              <Select value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
                <option value="all">{bi('همهٔ وضعیت‌ها', 'All statuses')}</option>
                <option value="published">{bi('منتشرشده', 'Published')}</option>
                <option value="draft">{bi('پیش‌نویس', 'Draft')}</option>
              </Select>
              <p className="flex items-center text-[11px] text-white/35">
                {bi(`${formatNumber(rows.length, locale)} ردیف در این نمای`, `${rows.length} rows in view`)}
              </p>
            </div>

            {rows.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  icon={<FileText size={22} />}
                  title={bi('راهنمایی با این مشخصات نیست', 'No guide matches')}
                  description={bi('فیلترها را بردارید یا یک راهنمای تازه بسازید.', 'Clear filters or start a new guide.')}
                  action={
                    canEdit ? (
                      <Button size="sm" onClick={() => setDraft(blank())}>
                        {bi('راهنمای جدید', 'New guide')}
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <>
                <div className="rail mt-4 hidden overflow-x-auto rounded-2xl border border-white/[0.07] lg:block">
                  <table className="w-full min-w-[64rem] text-start text-xs">
                    <thead className="bg-white/[0.03] text-[11px] text-white/40">
                      <tr>
                        <th className="px-3 py-2.5 text-start font-medium">{bi('عنوان', 'Title')}</th>
                        <th className="px-3 py-2.5 text-start font-medium">{bi('نشانی', 'Slug')}</th>
                        <th className="px-3 py-2.5 text-start font-medium">{bi('دسته', 'Category')}</th>
                        <th className="px-3 py-2.5 text-start font-medium">{bi('وضعیت', 'Status')}</th>
                        <th className="px-3 py-2.5 text-start font-medium">{bi('بازدید', 'Views')}</th>
                        <th className="px-3 py-2.5 text-start font-medium">{bi('مطالعه', 'Read')}</th>
                        <th className="px-3 py-2.5 text-start font-medium">{bi('نویسنده', 'Author')}</th>
                        <th className="px-3 py-2.5 text-start font-medium">{bi('منتشرشده', 'Published')}</th>
                        <th className="px-3 py-2.5 text-end font-medium">{bi('اقدام', 'Actions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((g) => (
                        <tr key={g.slug} className="border-t border-white/[0.05] align-top hover:bg-white/[0.02]">
                          <td className="max-w-[20rem] px-3 py-3">
                            <p className="font-semibold text-white/85">{g.title}</p>
                            <p className="mt-1 line-clamp-2 text-white/40">{g.excerpt}</p>
                            {g.tags.length ? (
                              <div className="rail mt-2 flex flex-wrap gap-1">
                                {g.tags.slice(0, 4).map((t) => (
                                  <span key={t} className="chip py-0 text-[10px]">
                                    {t}
                                  </span>
                                ))}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-3 py-3" dir="ltr">
                            <span className="text-white/50">{g.slug}</span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
                            <Badge tone="neutral">{bi(CATEGORY_FA[g.category], CATEGORY_EN[g.category])}</Badge>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
                            {canEdit ? (
                              <button
                                onClick={() => {
                                  db.toggleGuideStatus(g.slug);
                                  toast(
                                    g.status === 'published'
                                      ? bi(`${g.title} از سایت برداشته شد`, `${g.title} unpublished`)
                                      : bi(`${g.title} منتشر شد`, `${g.title} published`),
                                    'success'
                                  );
                                }}
                                title={bi('تغییر وضعیت انتشار', 'Toggle publication')}
                              >
                                <Badge tone={g.status === 'published' ? 'primary' : 'warning'}>
                                  {g.status === 'published' ? bi('منتشرشده', 'Published') : bi('پیش‌نویس', 'Draft')}
                                </Badge>
                              </button>
                            ) : (
                              <Badge tone={g.status === 'published' ? 'primary' : 'warning'}>
                                {g.status === 'published' ? bi('منتشرشده', 'Published') : bi('پیش‌نویس', 'Draft')}
                              </Badge>
                            )}
                          </td>
                          <td className="display-num whitespace-nowrap px-3 py-3 text-white/60">{formatNumber(g.views, locale)}</td>
                          <td className="whitespace-nowrap px-3 py-3 text-white/50">
                            {toPersianDigits(g.readMinutes, locale)} {bi('دقیقه', 'min')}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-white/50">{authorLabel(g.authorId)}</td>
                          <td className="whitespace-nowrap px-3 py-3 text-white/50" dir="ltr">
                            {formatDate(g.publishedAt, locale)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-end">
                            <div className="inline-flex items-center gap-1">
                              {canEdit ? (
                                <Button variant="ghost" size="sm" onClick={() => setDraft(structuredClone(g))}>
                                  <Pencil size={13} className="me-1" />
                                  {bi('ویرایش', 'Edit')}
                                </Button>
                              ) : null}
                              <Link to={`/guide/${g.slug}`} target="_blank" rel="noreferrer">
                                <Button variant="outline" size="sm">
                                  <Eye size={13} className="me-1" />
                                  {bi('پیش‌نمایش', 'Preview')}
                                </Button>
                              </Link>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <ul className="mt-4 space-y-3 lg:hidden">
                  {rows.map((g) => (
                    <li key={g.slug} className="surface p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold leading-snug text-white/85">{g.title}</p>
                          <p className="mt-1 text-[11px] text-white/35" dir="ltr">
                            {g.slug}
                          </p>
                        </div>
                        <Badge tone={g.status === 'published' ? 'primary' : 'warning'}>
                          {g.status === 'published' ? bi('منتشرشده', 'Published') : bi('پیش‌نویس', 'Draft')}
                        </Badge>
                      </div>
                      <p className="mt-2 line-clamp-2 text-xs text-white/50">{g.excerpt}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-white/40">
                        <Badge tone="neutral">{bi(CATEGORY_FA[g.category], CATEGORY_EN[g.category])}</Badge>
                        <span>{formatNumber(g.views, locale)} {bi('بازدید', 'views')}</span>
                        <span>·</span>
                        <span>
                          {toPersianDigits(g.readMinutes, locale)} {bi('دقیقه', 'min')}
                        </span>
                        <span>·</span>
                        <span>{authorLabel(g.authorId)}</span>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {canEdit ? (
                          <>
                            <Button variant="outline" size="sm" onClick={() => setDraft(structuredClone(g))}>
                              {bi('ویرایش', 'Edit')}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                db.toggleGuideStatus(g.slug);
                                toast(bi('وضعیت تغییر کرد', 'Status changed'), 'success');
                              }}
                            >
                              {g.status === 'published' ? bi(' برداشتن از سایت', 'Unpublish') : bi('انتشار', 'Publish')}
                            </Button>
                          </>
                        ) : null}
                        <Link to={`/guide/${g.slug}`} className="text-[11px] font-semibold text-primary hover:underline">
                          {bi('پیش‌نمایش', 'Preview')}
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>

          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold">{bi('بازدید بر حسب دسته', 'Views by category')}</h3>
              <Badge tone="muted">{bi('هرچه نوشته‌اند، نه آنچه خوانده شده', 'Published stock, not sessions')}</Badge>
            </div>
            <div className="mt-4 h-[260px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={viewsByCategory} margin={{ top: 6, right: 8, left: -10, bottom: 0 }}>
                  <defs>
                    <linearGradient id="opsViews" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="rgb(var(--primary))" stopOpacity={0.95} />
                      <stop offset="100%" stopColor="rgb(var(--primary))" stopOpacity={0.3} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="rgb(var(--line) / 0.35)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'rgb(var(--text-secondary) / 0.7)' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: 'rgb(var(--text-secondary) / 0.7)' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={TIP} cursor={{ fill: 'rgb(var(--line) / 0.12)' }} />
                  <Bar dataKey="views" name={bi('بازدید', 'Views')} fill="url(#opsViews)" radius={[6, 6, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>

        {/* editorial policy rail */}
        <div className="space-y-4">
          <Card>
            <h3 className="text-sm font-bold">{bi('خط‌مشی محتوا', 'Content policy')}</h3>
            <ul className="mt-3 space-y-2.5 text-[11px] leading-relaxed text-white/55">
              <li className="flex gap-2">
                <ShieldAlert size={13} className="mt-0.5 shrink-0 text-warning" />
                {bi('هیچ متنی جای محاسبهٔ مهندس مسئول را نمی‌گیرد؛ اعداد پیشنهادی با قید «تأیید مهندس» می‌آیند.', 'No text replaces the engineer of record; suggested figures carry an approval caveat.')}
              </li>
              <li className="flex gap-2">
                <Type size={13} className="mt-0.5 shrink-0 text-steel" />
                {bi('فارسی معیار، جملهٔ کوتاه، بدون ادعای «بهترین» یا ضمانت عملکرد.', 'Standard Persian, short sentences, no superlatives or performance guarantees.')}
              </li>
              <li className="flex gap-2">
                <Rows3 size={13} className="mt-0.5 shrink-0 text-steel" />
                {bi('جدول‌ها از کاتالوگ گرفته می‌شوند؛ بار مجاز و وزن باید با برگهٔ فنی یکی باشد.', 'Tables mirror the catalogue; load and weight must match the spec sheet.')}
              </li>
              <li className="flex gap-2">
                <Quote size={13} className="mt-0.5 shrink-0 text-steel" />
                {bi('هر راهنما با پرسش‌های پرتکرار مشتری به‌روز می‌شود.', 'FAQs come from real customer questions.')}
              </li>
              <li className="flex gap-2">
                <Globe size={13} className="mt-0.5 shrink-0 text-steel" />
                {bi('پیش‌نویس روی سایت نمی‌آید؛ انتشار فقط با دکمهٔ وضعیت.', 'Drafts stay off the site; publishing is explicit.')}
              </li>
            </ul>
          </Card>

          <Card>
            <h3 className="text-sm font-bold">{bi('پرکارترین‌ها', 'Most read')}</h3>
            <ul className="mt-3 space-y-2">
              {[...db.guides]
                .sort((a, b) => b.views - a.views)
                .slice(0, 5)
                .map((g, i) => (
                  <li key={g.slug} className="flex items-center gap-2.5">
                    <span className="display-num w-4 shrink-0 text-[11px] text-white/30">{toPersianDigits(i + 1, locale)}</span>
                    <div className="min-w-0 flex-1">
                      <Link to={`/guide/${g.slug}`} className="block truncate text-xs font-semibold text-white/75 hover:text-primary">
                        {g.title}
                      </Link>
                      <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${stats.views ? (g.views / stats.views) * 100 * 4 : 0}%` }}
                        />
                      </div>
                    </div>
                    <span className="display-num shrink-0 text-[11px] text-white/45">{formatNumber(g.views, locale)}</span>
                  </li>
                ))}
            </ul>
          </Card>

          <Card>
            <h3 className="text-sm font-bold">{bi('نوت‌بک ویرایش', 'Editor notes')}</h3>
            <p className="mt-2 text-[11px] leading-relaxed text-white/45">
              {bi(
                'ذخیرهٔ راهنما بر پایهٔ «نشانی» (slug) انجام می‌شود. اگر نشانی را عوض کنید، نسخهٔ تازه ساخته می‌شود و نشانی کهنه روی سایت می‌ماند؛ برای تغییر نشانی، پیش از ذخیره مطمئن شوید نشانی تازه تکراری نیست.',
                'Guides are stored keyed by slug. Changing the slug creates a new article and leaves the old one live; check the new slug is unused before saving.'
              )}
            </p>
            <p className="mt-2 text-[11px] leading-relaxed text-white/45">
              {bi('حذف راهنما در فروشگاه پشتیبانی نمی‌شود؛ برای برداشتن یک متن، آن را به پیش‌نویس برگردانید.', 'There is no delete action in the store — unpublish instead of removing.')}
            </p>
          </Card>
        </div>
      </div>

      {draft ? (
        <GuideEditor
          draft={draft}
          setDraft={setDraft}
          isNew={!db.guides.some((g) => g.slug === draft.slug)}
          existing={db.guides}
          onClose={() => setDraft(null)}
          onSave={publish}
        />
      ) : null}
    </>
  );
}

function GuideEditor({
  draft,
  setDraft,
  isNew,
  existing,
  onClose,
  onSave
}: {
  draft: GuideArticle;
  setDraft: (g: GuideArticle) => void;
  isNew: boolean;
  existing: GuideArticle[];
  onClose: () => void;
  onSave: (g: GuideArticle) => void;
}) {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const [tagInput, setTagInput] = useState('');

  const authorLabel = (id: string) => {
    const u = userById(db, id);
    return u ? (locale === 'fa' ? u.nameFa : u.nameEn) : bi('نامشخص', 'unknown');
  };

  const patch = (p: Partial<GuideArticle>) => setDraft({ ...draft, ...p });
  const setBlocks = (blocks: GuideBlock[]) => patch({ blocks });

  const suggested = Math.max(1, Math.round(wordsOf(draft.blocks) / 180));
  const slugClash = existing.some((g) => g.slug !== draft.slug && g.slug === (draft.slug.trim() || slugify(draft.title)));

  const blockAt = (i: number, p: Partial<GuideBlock>) =>
    setBlocks(draft.blocks.map((b, idx) => (idx === i ? { ...b, ...p } : b)));

  const addBlock = (kind: GuideBlock['kind']) => {
    const b: GuideBlock =
      kind === 'list'
        ? { kind, items: [''] }
        : kind === 'table'
          ? { kind, head: [bi('ستون ۱', 'Column 1'), bi('ستون ۲', 'Column 2')], rows: [['', '']] }
          : { kind, text: '' };
    setBlocks([...draft.blocks, b]);
  };

  const moveBlock = (i: number, dir: -1 | 1) => {
    const to = i + dir;
    if (to < 0 || to >= draft.blocks.length) return;
    const next = [...draft.blocks];
    const [row] = next.splice(i, 1);
    next.splice(to, 0, row);
    setBlocks(next);
  };

  const faq = draft.faq ?? [];

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={isNew ? bi('راهنمای تازه', 'New guide') : bi(`ویرایش ${draft.slug}`, `Editing ${draft.slug}`)}
      description={bi('ستون راست متن، ستون چپ پیش‌نمایش همان چیزی که مشتری می‌بیند.', 'Form on the start side, live preview on the other.')}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            {bi('بستن', 'Close')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const next = draft.status === 'published' ? 'draft' : 'published';
              onSave({ ...draft, slug: draft.slug.trim() || nextSlug(draft.title, existing, draft.slug), status: next });
            }}
            disabled={!draft.title.trim()}
          >
            {draft.status === 'published' ? bi('انتشار را بردار', 'Unpublish') : bi('ذخیره و انتشار', 'Save & publish')}
          </Button>
          <Button size="sm" onClick={() => onSave({ ...draft, slug: draft.slug.trim() || nextSlug(draft.title, existing, draft.slug) })} disabled={slugClash || !draft.title.trim()}>
            <Save size={14} className="me-1.5" />
            {bi('ذخیرهٔ تغییرات', 'Save changes')}
          </Button>
        </>
      }
    >
      <div className="grid gap-5 lg:grid-cols-2">
        {/* metadata + blocks */}
        <div className="space-y-4">
          <Field label={bi('عنوان', 'Title')}>
            <Input
              data-autofocus
              value={draft.title}
              onChange={(e) => {
                const title = e.target.value;
                patch({ title, slug: isNew ? nextSlug(title, existing) : draft.slug });
              }}
            />
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={bi('نشانی (slug)', 'Slug')} hint={slugClash ? bi('این نشانی قبلاً استفاده شده', 'Slug already taken') : bi('برای آدرس عمومی راهنما', 'Used in the public URL')}>
              <Input value={draft.slug} onChange={(e) => patch({ slug: e.target.value })} dir="ltr" />
            </Field>
            <Field label={bi('دسته', 'Category')}>
              <Select value={draft.category} onChange={(e) => patch({ category: e.target.value as GuideCategory })}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {bi(CATEGORY_FA[c], CATEGORY_EN[c])}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field label={bi('چکیده', 'Excerpt')} hint={bi('یک تا دو جمله؛ در فهرست راهنماها نمایش داده می‌شود.', 'One or two sentences for the listing.')}>
            <Textarea rows={2} value={draft.excerpt} onChange={(e) => patch({ excerpt: e.target.value })} />
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label={bi('زمان مطالعه (دقیقه)', 'Read time (min)')}
              hint={bi(`پیشنهاد از متن: ${toPersianDigits(suggested, locale)}`, `Suggested from copy: ${suggested}`)}
            >
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={1}
                  value={draft.readMinutes}
                  onChange={(e) => patch({ readMinutes: Number(e.target.value) || 1 })}
                  className="w-24"
                />
                <Button variant="outline" size="sm" onClick={() => patch({ readMinutes: suggested })}>
                  {bi('محاسبه', 'Use suggestion')}
                </Button>
              </div>
            </Field>
            <Field label={bi('منتشرشده در', 'Published on')}>
              <Input value={draft.publishedAt.slice(0, 10)} onChange={(e) => patch({ publishedAt: `${e.target.value}T09:00:00.000Z` })} dir="ltr" type="date" />
            </Field>
          </div>

          <Field label={bi('برچسب‌ها', 'Tags')}>
            <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.03] p-2">
              {draft.tags.map((t) => (
                <span key={t} className="chip gap-1">
                  {t}
                  <button onClick={() => patch({ tags: draft.tags.filter((x) => x !== t) })} aria-label={bi('حذف برچسب', 'Remove tag')}>
                    <X size={11} />
                  </button>
                </span>
              ))}
              <input
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    const v = tagInput.trim().replace(/,$/, '');
                    if (v && !draft.tags.includes(v)) patch({ tags: [...draft.tags, v] });
                    setTagInput('');
                  }
                }}
                placeholder={bi('برچسب + Enter', 'tag + Enter')}
                className="min-w-[8rem] flex-1 bg-transparent text-xs text-white outline-none placeholder:text-white/25"
              />
            </div>
          </Field>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="label">{bi('بدنهٔ راهنما', 'Article blocks')}</span>
              <div className="flex flex-wrap items-center gap-1.5">
                {BLOCK_KINDS.map((k) => (
                  <Button key={k} variant="outline" size="sm" className="h-8 text-[11px]" onClick={() => addBlock(k)}>
                    {k === 'p' ? <Type size={12} className="me-1" /> : null}
                    {k === 'h' ? <ArrowUp size={12} className="me-1" /> : null}
                    {k === 'list' ? <ListOrdered size={12} className="me-1" /> : null}
                    {k === 'note' ? <StickyNote size={12} className="me-1" /> : null}
                    {k === 'table' ? <Table2 size={12} className="me-1" /> : null}
                    {bi(BLOCK_FA[k], BLOCK_EN[k])}
                  </Button>
                ))}
              </div>
            </div>

            <ol className="rail mt-3 space-y-3 overflow-y-auto">
              {draft.blocks.map((b, i) => (
                <li key={i} className="surface-soft rounded-2xl p-3">
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone="muted">{bi(BLOCK_FA[b.kind], BLOCK_EN[b.kind])}</Badge>
                    <div className="flex items-center gap-0.5">
                      <Button variant="ghost" size="icon" className="size-7" onClick={() => moveBlock(i, -1)} aria-label={bi('بالا', 'Move up')}>
                        <ArrowUp size={13} />
                      </Button>
                      <Button variant="ghost" size="icon" className="size-7" onClick={() => moveBlock(i, 1)} aria-label={bi('پایین', 'Move down')}>
                        <ArrowDown size={13} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7 text-danger/70 hover:text-danger"
                        onClick={() => setBlocks(draft.blocks.filter((_, idx) => idx !== i))}
                        aria-label={bi('حذف بلوک', 'Remove block')}
                      >
                        <Trash2 size={13} />
                      </Button>
                    </div>
                  </div>

                  {b.kind === 'p' || b.kind === 'note' ? (
                    <Textarea
                      className="mt-2"
                      rows={b.kind === 'note' ? 3 : 4}
                      value={b.text ?? ''}
                      onChange={(e) => blockAt(i, { text: e.target.value })}
                      placeholder={b.kind === 'note' ? bi('یادداشت هشدار یا نکتهٔ ایمنی…', 'Safety callout…') : bi('متن پاراگراف…', 'Paragraph copy…')}
                    />
                  ) : b.kind === 'h' ? (
                    <Input className="mt-2" value={b.text ?? ''} onChange={(e) => blockAt(i, { text: e.target.value })} placeholder={bi('تیتر بخش', 'Section heading')} />
                  ) : b.kind === 'list' ? (
                    <div className="mt-2 space-y-1.5">
                      {(b.items ?? []).map((it, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <span className="display-num w-4 shrink-0 text-[11px] text-white/30">{toPersianDigits(idx + 1, locale)}</span>
                          <Input value={it} onChange={(e) => blockAt(i, { items: (b.items ?? []).map((x, xi) => (xi === idx ? e.target.value : x)) })} />
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-8 shrink-0 text-white/40"
                            onClick={() => blockAt(i, { items: (b.items ?? []).filter((_, xi) => xi !== idx) })}
                            aria-label={bi('حذف ردیف', 'Remove item')}
                          >
                            <X size={13} />
                          </Button>
                        </div>
                      ))}
                      <Button variant="outline" size="sm" onClick={() => blockAt(i, { items: [...(b.items ?? []), ''] })}>
                        <Plus size={12} className="me-1" />
                        {bi('بند جدید', 'Add item')}
                      </Button>
                    </div>
                  ) : (
                    <div className="mt-2 space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(b.head ?? []).map((h, hi) => (
                          <Input
                            key={`h-${hi}`}
                            className="h-8 w-auto min-w-[6rem] text-[11px]"
                            value={h}
                            onChange={(e) => blockAt(i, { head: (b.head ?? []).map((x, xi) => (xi === hi ? e.target.value : x)) })}
                          />
                        ))}
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8"
                          onClick={() => blockAt(i, { head: [...(b.head ?? []), bi('ستون', 'Column')], rows: (b.rows ?? []).map((r) => [...r, '']) })}
                        >
                          {bi('ستون', 'Column')}
                        </Button>
                      </div>
                      {(b.rows ?? []).map((r, ri) => (
                        <div key={`r-${ri}`} className="flex flex-wrap items-center gap-1.5">
                          {r.map((cell, ci) => (
                            <Input
                              key={ci}
                              className="h-8 w-auto min-w-[6rem] flex-1 text-[11px]"
                              value={cell}
                              onChange={(e) =>
                                blockAt(i, { rows: (b.rows ?? []).map((row, xri) => (xri === ri ? row.map((c, xci) => (xci === ci ? e.target.value : c)) : row)) })
                              }
                            />
                          ))}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-8 shrink-0 text-white/40"
                            onClick={() => blockAt(i, { rows: (b.rows ?? []).filter((_, xri) => xri !== ri) })}
                            aria-label={bi('حذف ردیف', 'Remove row')}
                          >
                            <X size={13} />
                          </Button>
                        </div>
                      ))}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => blockAt(i, { rows: [...(b.rows ?? []), (b.head ?? []).map(() => '')] })}
                      >
                        <Plus size={12} className="me-1" />
                        {bi('ردیف جدول', 'Table row')}
                      </Button>
                    </div>
                  )}
                </li>
              ))}
              {draft.blocks.length === 0 ? (
                <li className="rounded-2xl border border-dashed border-white/10 p-4 text-center text-[11px] text-white/35">
                  {bi('هیچ بلوکی نیست؛ از دکمه‌های بالا اضافه کنید.', 'No blocks yet — add one above.')}
                </li>
              ) : null}
            </ol>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="label">{bi('پرسش‌های پرتکرار', 'FAQ')}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => patch({ faq: [...faq, { q: '', a: '' }] })}
              >
                <Plus size={12} className="me-1" />
                {bi('پرسش جدید', 'Add question')}
              </Button>
            </div>
            <div className="mt-2 space-y-2">
              {faq.map((f, i) => (
                <div key={i} className="surface-soft rounded-2xl p-3">
                  <div className="flex items-start gap-2">
                    <Input
                      className="flex-1"
                      value={f.q}
                      placeholder={bi('پرسش مشتری', 'Customer question')}
                      onChange={(e) => patch({ faq: faq.map((x, xi) => (xi === i ? { ...x, q: e.target.value } : x)) })}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8 shrink-0 text-white/40"
                      onClick={() => patch({ faq: faq.filter((_, xi) => xi !== i) })}
                      aria-label={bi('حذف پرسش', 'Remove question')}
                    >
                      <Trash2 size={13} />
                    </Button>
                  </div>
                  <Textarea
                    className="mt-2"
                    rows={2}
                    value={f.a}
                    placeholder={bi('پاسخ کوتاه و دقیق', 'Short, precise answer')}
                    onChange={(e) => patch({ faq: faq.map((x, xi) => (xi === i ? { ...x, a: e.target.value } : x)) })}
                  />
                </div>
              ))}
              {!faq.length ? <p className="text-[11px] text-white/35">{bi('پرسشی ثبت نشده است.', 'No questions recorded.')}</p> : null}
            </div>
          </div>
        </div>

        {/* live preview */}
        <div>
          <div className="sticky top-4">
            <div className="flex items-center justify-between gap-2">
              <span className="label">{bi('پیش‌نمایش', 'Live preview')}</span>
              <Badge tone={draft.status === 'published' ? 'primary' : 'warning'}>
                {draft.status === 'published' ? bi('منتشرشده', 'Published') : bi('پیش‌نویس', 'Draft')}
              </Badge>
            </div>
            <article className="surface-soft mt-2 max-h-[60vh] overflow-y-auto rounded-2xl p-4">
              <p className="text-[11px] text-primary">{bi(CATEGORY_FA[draft.category], CATEGORY_EN[draft.category])}</p>
              <h2 className="mt-1 text-lg font-extrabold leading-snug">{draft.title || bi('عنوان راهنما', 'Guide title')}</h2>
              <p className="mt-1.5 text-xs text-white/45">{draft.excerpt || bi('چکیده این‌جا می‌آید.', 'Excerpt appears here.')}</p>
              <p className="mt-2 text-[10px] text-white/30">
                {authorLabel(draft.authorId)} · <span dir="ltr">{formatDate(draft.publishedAt, locale)}</span> ·{' '}
                {toPersianDigits(draft.readMinutes, locale)} {bi('دقیقه مطالعه', 'min read')}
              </p>

              <div className="mt-4 space-y-3">
                {draft.blocks.map((b, i) => {
                  if (b.kind === 'h') return <h3 key={i} className="pt-1 text-sm font-bold">{b.text}</h3>;
                  if (b.kind === 'note')
                    return (
                      <p key={i} className="rounded-xl border-s-2 border-s-warning/60 bg-warning/10 p-3 text-[11px] leading-relaxed text-white/70">
                        {b.text}
                      </p>
                    );
                  if (b.kind === 'list')
                    return (
                      <ul key={i} className="list-disc space-y-1 ps-5 text-[11px] leading-relaxed text-white/65">
                        {(b.items ?? []).filter((x) => x.trim()).map((x, xi) => <li key={xi}>{x}</li>)}
                      </ul>
                    );
                  if (b.kind === 'table')
                    return (
                      <div key={i} className="overflow-x-auto rounded-xl border border-white/10" dir="rtl">
                        <table className="w-full text-[11px]">
                          <thead className="bg-white/[0.04] text-white/50">
                            <tr>
                              {(b.head ?? []).map((h, hi) => (
                                <th key={hi} className="px-2.5 py-1.5 text-start font-medium">
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {(b.rows ?? []).map((r, ri) => (
                              <tr key={ri} className="border-t border-white/[0.06]">
                                {r.map((c, ci) => (
                                  <td key={ci} className="px-2.5 py-1.5 text-white/65">
                                    {c}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  return (
                    <p key={i} className="text-[11px] leading-relaxed text-white/65">
                      {b.text}
                    </p>
                  );
                })}

                {faq.filter((f) => f.q.trim()).length ? (
                  <div className="mt-4 border-t border-white/10 pt-3">
                    <h3 className="text-sm font-bold">{bi('پرسش‌های پرتکرار', 'FAQ')}</h3>
                    <dl className="mt-2 space-y-2">
                      {faq
                        .filter((f) => f.q.trim())
                        .map((f, i) => (
                          <div key={i}>
                            <dt className="text-[11px] font-semibold text-white/75">{f.q}</dt>
                            <dd className="mt-0.5 text-[11px] leading-relaxed text-white/50">{f.a}</dd>
                          </div>
                        ))}
                    </dl>
                  </div>
                ) : null}
              </div>

              {draft.tags.length ? (
                <div className="rail mt-4 flex flex-wrap gap-1.5 border-t border-white/10 pt-3">
                  {draft.tags.map((t) => (
                    <span key={t} className="chip py-0 text-[10px]">
                      {t}
                    </span>
                  ))}
                </div>
              ) : null}
            </article>
            <p className="mt-2 text-[10px] text-white/30">
              {bi('پیش‌نمایش با همان بلوک‌های صفحهٔ عمومی ساخته می‌شود.', 'Preview mirrors the public article renderer.')}
            </p>
          </div>
        </div>
      </div>
    </Modal>
  );
}
