import { useMemo, useState } from 'react';
import { Link } from '@/components/ops-link';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  BookOpen,
  Bot,
  Brain,
  Check,
  Cpu,
  FileText,
  Gauge,
  GitBranch,
  Layers,
  Lock,
  Plus,
  Save,
  Search,
  ShieldCheck,
  Sliders,
  Sparkles,
  Timer,
  ToggleLeft,
  ToggleRight,
  X,
  Zap
} from 'lucide-react';
import { Badge, Button, Card, Drawer, EmptyState, Field, Input, Modal, PageHeader, Select, StatCard, Tabs, Textarea } from '@/components/ui';
import { MaharArt } from '@/components/mahar-art';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import type { AiAgent } from '@/types/mahar';
import { can, currentUser } from '@/lib/mahar';
import { formatDateTime, formatNumber } from '@/lib/format';
import { relativeTime } from '@/lib/utils';
import { useBi, useLocale } from '@/lib/bi';

/** the seed snapshot day — used for the "today" counters so they stay stable */
const SNAPSHOT_DAY = '2026-12-05';

const PIE_TONES = ['rgb(var(--primary))', 'rgb(var(--steel))', 'rgb(var(--danger))'];
const OUTCOME_META: Record<string, { fa: string; en: string; tone: 'primary' | 'warning' | 'danger' }> = {
  ok: { fa: 'موفق', en: 'ok', tone: 'primary' },
  fallback: { fa: 'پشتوانه', en: 'fallback', tone: 'warning' },
  error: { fa: 'خطا', en: 'error', tone: 'danger' }
};

/** honest model list — the seed only ships local deterministic rules */
const MODEL_HINT_FA = 'در این نسخه همهٔ عامل‌ها با قوانین محلی (local-rule) کار می‌کنند؛ انتخاب مدل فقط تنظیمات را ذخیره می‌کند و سرویس بیرونی فراخوانی نمی‌شود.';

export default function OpsAiCenter() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const saveAgent = useMahar((s) => s.saveAgent);
  const toggleAgent = useMahar((s) => s.toggleAgent);
  const savePromptVersion = useMahar((s) => s.savePromptVersion);
  const toast = useUi((s) => s.toast);
  const role = currentUser(db)?.role ?? null;
  const mayControl = can(role, 'ai.control');

  const [tab, setTab] = useState<'agents' | 'prompts' | 'knowledge' | 'usage'>('agents');
  const [editing, setEditing] = useState<AiAgent | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [promptAgentId, setPromptAgentId] = useState(db.agents[0]?.id ?? '');
  const [draftPrompt, setDraftPrompt] = useState('');
  const [kbQuery, setKbQuery] = useState('');
  const [reading, setReading] = useState<string | null>(null);
  const [toolDraft, setToolDraft] = useState('');

  const models = useMemo(() => [...new Set([...db.agents.map((a) => a.model), 'local-rule'])], [db.agents]);
  const todayRuns = db.aiUsage.filter((u) => u.at.slice(0, 10) === SNAPSHOT_DAY).length;
  const tokensTotal = db.aiUsage.reduce((s, u) => s + u.tokens, 0);
  const avgLatency = db.aiUsage.length ? Math.round(db.aiUsage.reduce((s, u) => s + u.latencyMs, 0) / db.aiUsage.length) : 0;
  const fallbackRate = db.aiUsage.length ? Math.round(((db.aiUsage.filter((u) => u.outcome !== 'ok').length / db.aiUsage.length) * 100)) : 0;
  const activeAgents = db.agents.filter((a) => a.active).length;

  const tokensByAgent = useMemo(
    () =>
      db.agents
        .map((a) => ({ name: bi(a.nameFa, a.nameEn), slug: a.id, tokens: db.aiUsage.filter((u) => u.agent === a.id).reduce((s, u) => s + u.tokens, 0), runs: a.runs }))
        .sort((x, y) => y.tokens - x.tokens),
    [db.agents, db.aiUsage, bi]
  );

  const latencySeries = useMemo(() => {
    const byDay = new Map<string, { sum: number; n: number }>();
    [...db.aiUsage]
      .sort((a, b) => a.at.localeCompare(b.at))
      .forEach((u) => {
        const key = u.at.slice(5, 10);
        const cur = byDay.get(key) ?? { sum: 0, n: 0 };
        byDay.set(key, { sum: cur.sum + u.latencyMs, n: cur.n + 1 });
      });
    return [...byDay.entries()].map(([day, v]) => ({ day, ms: Math.round(v.sum / v.n), calls: v.n }));
  }, [db.aiUsage]);

  const outcomeMix = useMemo(
    () =>
      (Object.keys(OUTCOME_META) as (keyof typeof OUTCOME_META)[]).map((k, i) => ({
        name: bi(OUTCOME_META[k].fa, OUTCOME_META[k].en),
        value: db.aiUsage.filter((u) => u.outcome === k).length,
        fill: PIE_TONES[i]
      })),
    [db.aiUsage, bi]
  );

  const promptHistory = db.promptVersions[promptAgentId] ?? [];
  const promptAgent = db.agents.find((a) => a.id === promptAgentId) ?? null;
  const knowledgeHitsMax = Math.max(1, ...db.knowledge.map((k) => k.hits));
  const kbRows = useMemo(() => {
    const q = kbQuery.trim().toLowerCase();
    if (!q) return db.knowledge;
    return db.knowledge.filter((k) => `${k.title} ${k.tags.join(' ')} ${k.source}`.toLowerCase().includes(q));
  }, [db.knowledge, kbQuery]);
  const readingDoc = db.knowledge.find((k) => k.id === reading) ?? null;

  const openNew = () => {
    setIsNew(true);
    setEditing({
      id: '',
      nameFa: '',
      nameEn: '',
      purpose: '',
      systemPrompt: '',
      model: models[0] ?? 'local-rule',
      temperature: 0.3,
      tools: [],
      active: false,
      promptVersion: 1,
      lastRunAt: '',
      runs: 0
    });
    setToolDraft('');
  };

  const openEdit = (a: AiAgent) => {
    setIsNew(false);
    setEditing({ ...a });
    setToolDraft('');
  };

  const persistAgent = () => {
    if (!editing || !mayControl) return;
    const slug = editing.nameEn.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
    if (!editing.nameFa.trim() || !slug) {
      toast(bi('نام فارسی و نام انگلیسی (حروف لاتین) لازم است', 'Persian name and a latin slug are required'), 'error');
      return;
    }
    const next: AiAgent = {
      ...editing,
      nameEn: slug,
      id: isNew ? slug : editing.id,
      temperature: Math.min(1, Math.max(0, Number(editing.temperature) || 0)),
      tools: editing.tools.filter(Boolean)
    };
    if (isNew && db.agents.some((a) => a.id === next.id)) {
      toast(bi('عاملی با همین شناسه هست', 'an agent with this id already exists'), 'error');
      return;
    }
    saveAgent(next);
    if (isNew) savePromptVersion(next.id, next.systemPrompt || '—');
    setEditing(null);
    toast(isNew ? bi('عامل ساخته شد', 'agent created') : bi('عامل ذخیره شد', 'agent saved'), 'success');
  };

  const savePrompt = () => {
    if (!promptAgent || !draftPrompt.trim()) return;
    savePromptVersion(promptAgent.id, draftPrompt.trim());
    toast(bi(`نسخهٔ جدید دستور برای ${promptAgent.nameFa} ثبت شد`, `new prompt version saved for ${promptAgent.nameEn}`), 'success');
    setDraftPrompt('');
  };

  return (
    <div>
      <PageHeader
        eyebrow={bi('مرکز هوش مصنوعی', 'AI control room')}
        title={bi('عامل‌های دستیار مهار', 'MAHAR assistant agents')}
        subtitle={bi(
          'هر چه می‌دانند، با چه مدلی اجرا می‌شوند، و کدام تصمیم حتماً به انسان برمی‌گردد.',
          'What they know, which model runs them, and which decisions always return to a human.'
        )}
        actions={
          <>
            <Badge tone={mayControl ? 'primary' : 'muted'}>
              {mayControl ? <Zap size={11} /> : <Lock size={11} />}
              {mayControl ? bi('کنترل فعال', 'control enabled') : bi('فقط مشاهده', 'read-only')}
            </Badge>
            <Button size="sm" disabled={!mayControl} onClick={openNew} title={mayControl ? undefined : bi('نقش شما «ai.control» ندارد', 'your role lacks ai.control')}>
              <Plus size={15} /> {bi('عامل جدید', 'New agent')}
            </Button>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label={bi('عامل‌های فعال', 'Active agents')} value={`${formatNumber(activeAgents, locale)}/${formatNumber(db.agents.length, locale)}`} hint={bi('سوییچ هر کارت فعال/غیرفعال می‌کند', 'each card toggles it')} icon={<Bot size={17} />} tone="primary" />
        <StatCard label={bi('اجرای امروز', 'Runs today')} value={formatNumber(todayRuns, locale)} hint={bi(`${formatNumber(db.aiUsage.length, locale)} فراخوان در تاریخچه`, `${formatNumber(db.aiUsage.length, locale)} calls on record`)} icon={<Sparkles size={17} />} tone="steel" />
        <StatCard label={bi('توکن مصرفی', 'Tokens used')} value={formatNumber(tokensTotal, locale)} hint={bi('جمع لاگ مصرف این نسخه', 'sum of this build’s usage log')} icon={<Cpu size={17} />} tone="deep" />
        <StatCard label={bi('میانگین تأخیر', 'Average latency')} value={`${formatNumber(avgLatency, locale)} ms`} hint={bi('از زمان شروع تا پاسخ', 'start to response')} icon={<Timer size={17} />} tone="warning" />
        <StatCard label={bi('نرخ پشتوانه/خطا', 'Fallback + error rate')} value={`${formatNumber(fallbackRate, locale)}٪`} hint={bi('هر فراخوانی که با نتیجهٔ کامل تمام نشده', 'calls not finishing clean')} icon={<Gauge size={17} />} tone={fallbackRate > 30 ? 'danger' : 'primary'} />
      </div>

      {!mayControl ? (
        <Card className="mt-3.5 border-warning/25 bg-warning/[0.04] p-4">
          <p className="text-[12.5px] font-bold text-warning">{bi('دسترسی خواندنی', 'Read-only access')}</p>
          <p className="mt-1 text-[11.5px] leading-6 text-white/55">
            {bi('نقش شما «ai.control» ندارد؛ ویرایش دستور، دما، ابزار و فعال/غیرفعال کردن قفل است. فهرست عامل‌ها، دانش و مصرف را می‌بینید.', 'Your role lacks ai.control; prompt, temperature, tool and activation edits are locked. Agents, knowledge and usage remain visible.')}
          </p>
        </Card>
      ) : null}

      <Tabs
        className="mt-4"
        value={tab}
        onChange={(k) => setTab(k as typeof tab)}
        tabs={[
          { key: 'agents', label: bi('عامل‌ها', 'Agents'), count: db.agents.length },
          { key: 'prompts', label: bi('نسخه‌های دستور', 'Prompt versions'), count: Object.values(db.promptVersions).reduce((s, l) => s + l.length, 0) },
          { key: 'knowledge', label: bi('پایگاه دانش', 'Knowledge base'), count: db.knowledge.length },
          { key: 'usage', label: bi('مصرف', 'Usage'), count: db.aiUsage.length }
        ]}
      />

      {tab === 'agents' ? (
        <div className="mt-4 grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {db.agents.map((a) => (
            <Card key={a.id} className="flex flex-col p-4 sm:p-5" hover>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate text-[14px] font-extrabold">{bi(a.nameFa, a.nameEn)}</h3>
                  <p className="mt-0.5 font-mono text-[10px] text-white/35">{a.id}</p>
                </div>
                <Badge tone={a.active ? 'primary' : 'muted'}>{a.active ? bi('فعال', 'active') : bi('غیرفعال', 'idle')}</Badge>
              </div>
              <p className="mt-2 text-[11.5px] leading-6 text-white/50">{a.purpose}</p>
              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-white/40">{bi('مدل', 'model')}</span>
                  <Badge tone="deep">{a.model}</Badge>
                </div>
                <div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 text-white/40"><Sliders size={12} /> {bi('دما', 'temperature')}</span>
                    <span className="display-num font-bold">{a.temperature.toFixed(2)}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.07]" dir="ltr">
                    <div className="h-full rounded-full bg-gradient-to-r from-steel via-primary to-secondary" style={{ width: `${Math.round(a.temperature * 100)}%` }} />
                  </div>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {a.tools.length ? (
                  a.tools.map((t) => <span key={t} className="chip font-mono text-[10px]">{t}</span>)
                ) : (
                  <span className="text-[10.5px] text-white/30">{bi('بدون ابزار', 'no tools')}</span>
                )}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                {[
                  { l: bi('اجرا', 'runs'), v: formatNumber(a.runs, locale) },
                  { l: bi('نسخه', 'version'), v: `v${a.promptVersion}` },
                  { l: bi('آخرین', 'last'), v: a.lastRunAt ? relativeTime(a.lastRunAt, locale) : '—' }
                ].map((s) => (
                  <div key={s.l} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2">
                    <p className="text-[9.5px] text-white/35">{s.l}</p>
                    <p className="display-num mt-0.5 text-[11.5px] font-bold">{s.v}</p>
                  </div>
                ))}
              </div>
              <div className="mt-auto flex gap-2 pt-3">
                <Button
                  size="sm"
                  variant={a.active ? 'outline' : 'steel'}
                  className="flex-1"
                  disabled={!mayControl}
                  title={mayControl ? undefined : bi('به «ai.control» نیاز دارد', 'requires ai.control')}
                  onClick={() => {
                    toggleAgent(a.id);
                    toast(a.active ? bi(`${a.nameFa} غیرفعال شد`, `${a.nameEn} paused`) : bi(`${a.nameFa} فعال شد`, `${a.nameEn} resumed`), 'info');
                  }}
                >
                  {a.active ? <ToggleRight size={14} /> : <ToggleLeft size={14} />}
                  {a.active ? bi('توقف', 'pause') : bi('فعال کردن', 'enable')}
                </Button>
                <Button size="sm" variant="ghost" disabled={!mayControl} onClick={() => openEdit(a)}>
                  <Brain size={14} /> {bi('ویرایش', 'edit')}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      ) : null}

      {tab === 'prompts' ? (
        <div className="mt-4 grid gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
          <Card className="p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <GitBranch size={15} className="text-primary" />
              <h2 className="text-[15px] font-extrabold">{bi('تاریخچهٔ دستور', 'Prompt history')}</h2>
            </div>
            <Field label={bi('عامل', 'agent')} className="mt-3">
              <Select
                value={promptAgentId}
                onChange={(e) => {
                  setPromptAgentId(e.target.value);
                  const a = db.agents.find((x) => x.id === e.target.value);
                  setDraftPrompt(a?.systemPrompt ?? '');
                }}
              >
                {db.agents.map((a) => (
                  <option key={a.id} value={a.id}>{bi(a.nameFa, a.nameEn)}</option>
                ))}
              </Select>
            </Field>
            {promptHistory.length ? (
              <ul className="mt-3 space-y-2">
                {promptHistory.map((p) => (
                  <li key={p.version} className={`surface-soft p-3 ${promptAgent?.promptVersion === p.version ? 'border-primary/30' : ''}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="display-num text-[12px] font-bold text-primary">v{p.version}</span>
                      <span className="text-[10.5px] text-white/35">{formatDateTime(p.at, locale)}</span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11.5px] leading-6 text-white/55">{p.prompt}</p>
                    <p className="display-num mt-1.5 text-[10px] text-white/30">
                      {formatNumber(p.prompt.length, locale)} {bi(' نویسه', ' chars')}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-[11.5px] leading-6 text-white/45">
                {bi('برای این عامل نسخه‌ای ثبت نشده؛ دستور فعلی در خودِ عامل است. با «ذخیرهٔ نسخه» اولین سابقه ساخته می‌شود.', 'No versions recorded for this agent; its current prompt lives on the agent itself. Saving a version starts the history.')}
              </p>
            )}
            {promptHistory.length >= 2 ? (
              <div className="mt-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3 text-[11px] leading-6 text-white/50">
                <p className="font-bold text-white/70">{bi('خلاصهٔ تغییر آخر', 'latest change summary')}</p>
                <p className="mt-1">
                  {bi('طول', 'length')}: {formatNumber(promptHistory[1].prompt.length, locale)} ← {formatNumber(promptHistory[0].prompt.length, locale)} {bi('نویسه', 'chars')} (
                  <span className={promptHistory[0].prompt.length >= promptHistory[1].prompt.length ? 'text-success' : 'text-warning'}>
                    {promptHistory[0].prompt.length >= promptHistory[1].prompt.length ? '+' : '−'}
                    {formatNumber(Math.abs(promptHistory[0].prompt.length - promptHistory[1].prompt.length), locale)}
                  </span>
                  )
                </p>
                <p className="mt-1 line-clamp-1">{bi('سطر اول جدید', 'new first line')}: {promptHistory[0].prompt.split('\n')[0]}</p>
              </div>
            ) : null}
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('ویرایش دستور سیستمی', 'Edit system prompt')}</h2>
            <p className="mt-1 text-[11.5px] text-white/40">{bi('ذخیره، نسخهٔ جدید می‌سازد و در گزارش فعالیت ثبت می‌شود.', 'saving creates a new version and writes an audit row.')}</p>
            {!promptAgent ? (
              <div className="mt-4"><EmptyState icon={<GitBranch size={20} />} title={bi('عاملی انتخاب نشده', 'no agent selected')} /></div>
            ) : (
              <>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-white/45">
                  <Badge tone="deep">{promptAgent.id}</Badge>
                  <span>{bi('نسخهٔ جاری', 'current version')}: v{promptAgent.promptVersion}</span>
                </div>
                <Textarea
                  className="mt-3 min-h-40 font-mono text-[12px] leading-7"
                  value={draftPrompt}
                  disabled={!mayControl}
                  onChange={(e) => setDraftPrompt(e.target.value)}
                  aria-label={bi('دستور سیستمی', 'system prompt')}
                />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className={`display-num text-[11px] ${draftPrompt.length > 1200 ? 'text-warning' : 'text-white/40'}`}>
                    {formatNumber(draftPrompt.length, locale)} / 1200 {bi('نویسه', 'chars')}
                  </span>
                  <div className="flex gap-2">
                    <Button size="sm" variant="ghost" disabled={!mayControl || !promptAgent} onClick={() => setDraftPrompt(promptAgent.systemPrompt)}>
                      <X size={14} /> {bi('بازگردانی', 'revert')}
                    </Button>
                    <Button size="sm" disabled={!mayControl || draftPrompt.trim().length < 10 || draftPrompt === promptAgent.systemPrompt} onClick={savePrompt}>
                      <Save size={14} /> {bi('ذخیرهٔ نسخه', 'save version')}
                    </Button>
                  </div>
                </div>
                {draftPrompt.trim().length > 0 && draftPrompt.trim().length < 10 ? (
                  <p className="mt-2 text-[11px] text-danger">{bi('دستور خیلی کوتاه است؛ حداقل ده نویسه.', 'prompt is too short; ten characters minimum.')}</p>
                ) : null}
                <p className="mt-3 text-[10.5px] leading-5 text-white/30">{MODEL_HINT_FA}</p>
              </>
            )}
          </Card>
        </div>
      ) : null}

      {tab === 'knowledge' ? (
        <Card className="mt-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <BookOpen size={15} className="text-primary" />
                <h2 className="text-[15px] font-extrabold">{bi('پایگاه دانش داخلی', 'Internal knowledge base')}</h2>
              </div>
              <p className="mt-1 text-[11.5px] text-white/40">{bi('منبع پاسخ عامل‌ها — برگه‌های فنی، آیین‌نامهٔ فروش، عملیات و مالی', 'what the agents cite — spec sheets, sales rules, ops, finance')}</p>
            </div>
            <div className="relative w-full max-w-xs">
              <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white/30" />
              <Input value={kbQuery} onChange={(e) => setKbQuery(e.target.value)} placeholder={bi('جستجوی عنوان، برچسب، منبع', 'search title, tag, source')} className="ps-9" />
            </div>
          </div>

          {kbRows.length ? (
            <ul className="mt-4 space-y-2.5">
              {kbRows.map((k) => (
                <li key={k.id}>
                  <button onClick={() => setReading(k.id)} className="surface-soft w-full p-3.5 text-start transition hover:border-primary/30">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[13px] font-bold">{k.title}</p>
                      <span className="text-[10.5px] text-white/35">{bi('به‌روزرسانی', 'updated')} {formatDateTime(k.updatedAt, locale)}</span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11.5px] leading-6 text-white/45">{k.body}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {k.tags.map((t) => <span key={t} className="chip text-[10px]">{t}</span>)}
                      <span className="chip text-[10px] text-white/45">{k.source}</span>
                    </div>
                    <div className="mt-2.5 flex items-center gap-2">
                      <span className="text-[10.5px] text-white/35">{bi('استناد', 'citations')}</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.07]" dir="ltr">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((k.hits / knowledgeHitsMax) * 100)}%` }} />
                      </div>
                      <span className="display-num text-[11px] font-bold text-primary">{formatNumber(k.hits, locale)}</span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-4">
              <EmptyState icon={<BookOpen size={22} />} title={bi('سندی با این عبارت نیست', 'no document matches')} description={bi('عبارت دیگری امتحان کنید یا فیلتر را پاک کنید.', 'try another phrase or clear the search.')} action={<Button size="sm" variant="outline" onClick={() => setKbQuery('')}>{bi('پاک کردن', 'clear')}</Button>} />
            </div>
          )}
        </Card>
      ) : null}

      {tab === 'usage' ? (
        <div className="mt-4 grid gap-3.5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('توکن مصرفی هر عامل', 'Tokens per agent')}</h2>
            <p className="mt-1 text-[11.5px] text-white/40">{bi('فراخوان‌های ثبت‌شده در لاگ مصرف', 'calls recorded in the usage log')}</p>
            <div className="mt-2 h-[250px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={tokensByAgent} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.3)" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 10 }} axisLine={false} tickLine={false} interval={0} />
                  <YAxis tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 10.5 }} axisLine={false} tickLine={false} width={52} />
                  <Tooltip
                    cursor={{ fill: 'rgb(var(--primary) / 0.08)' }}
                    contentStyle={{ background: 'rgb(var(--surface-deep))', border: '1px solid rgb(var(--border) / 0.6)', borderRadius: 14, fontSize: 12, color: 'rgb(var(--text-primary))' }}
                    formatter={(v) => [formatNumber(Number(v), locale), bi('توکن', 'tokens')]}
                  />
                  <Bar dataKey="tokens" radius={[8, 8, 0, 0]} maxBarSize={40} fill="rgb(var(--primary))" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <ul className="mt-3 space-y-1.5">
              {tokensByAgent.map((t, i) => (
                <li key={t.slug} className="flex items-center justify-between text-[11.5px]">
                  <span className="flex items-center gap-2 text-white/55">
                    <span className="size-2 rounded-full" style={{ background: PIE_TONES[i % PIE_TONES.length] }} />
                    {t.name}
                  </span>
                  <span className="display-num text-white/45">{formatNumber(t.tokens, locale)} {bi('توکن', 'tokens')}</span>
                </li>
              ))}
            </ul>
          </Card>

          <div className="space-y-3.5">
            <Card className="p-4 sm:p-5">
              <h2 className="text-[15px] font-extrabold">{bi('تأخیر در طول زمان', 'Latency over time')}</h2>
              <p className="mt-1 text-[11.5px] text-white/40">{bi('میانگین میلی‌ثانیه در روز', 'average milliseconds per day')}</p>
              <div className="mt-2 h-[190px] w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={latencySeries} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="aiLat" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="rgb(var(--primary))" stopOpacity={0.4} />
                        <stop offset="100%" stopColor="rgb(var(--primary))" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 4" stroke="rgb(var(--line) / 0.3)" vertical={false} />
                    <XAxis dataKey="day" tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 10.5 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: 'rgb(var(--text-secondary) / 0.7)', fontSize: 10.5 }} axisLine={false} tickLine={false} width={44} />
                    <Tooltip
                      contentStyle={{ background: 'rgb(var(--surface-deep))', border: '1px solid rgb(var(--border) / 0.6)', borderRadius: 14, fontSize: 12, color: 'rgb(var(--text-primary))' }}
                      formatter={(v) => [`${formatNumber(Number(v), locale)} ms`, bi('میانگین تأخیر', 'avg latency')]}
                    />
                    <Line type="monotone" dataKey="ms" stroke="rgb(var(--primary))" strokeWidth={2.2} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-4 sm:p-5">
              <h2 className="text-[15px] font-extrabold">{bi('نتیجهٔ فراخوان‌ها', 'Call outcomes')}</h2>
              {outcomeMix.every((o) => o.value === 0) ? (
                <div className="mt-3"><EmptyState icon={<Layers size={20} />} title={bi('لاگ مصرف خالی است', 'usage log is empty')} /></div>
              ) : (
                <div className="mt-2 h-[200px] w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={outcomeMix.filter((o) => o.value > 0)} dataKey="value" nameKey="name" innerRadius={48} outerRadius={72} paddingAngle={3} stroke="none">
                        {outcomeMix.filter((o) => o.value > 0).map((d, i) => <Cell key={i} fill={d.fill} />)}
                      </Pie>
                      <Legend iconType="circle" wrapperStyle={{ fontSize: 11, color: 'rgb(var(--text-secondary) / 0.9)' }} />
                      <Tooltip contentStyle={{ background: 'rgb(var(--surface-deep))', border: '1px solid rgb(var(--border) / 0.6)', borderRadius: 14, fontSize: 12, color: 'rgb(var(--text-primary))' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
              <ul className="mt-1 divide-y divide-white/[0.06]">
                {db.aiUsage.slice(0, 5).map((u) => {
                  const agent = db.agents.find((a) => a.id === u.agent);
                  return (
                    <li key={u.id} className="flex items-center justify-between gap-2 py-2 text-[11px]">
                      <span className="min-w-0 truncate text-white/60">{bi(agent?.nameFa ?? u.agent, agent?.nameEn ?? u.agent)}</span>
                      <span className="display-num shrink-0 text-white/35">{formatNumber(u.tokens, locale)} tk</span>
                      <Badge tone={OUTCOME_META[u.outcome]?.tone ?? 'muted'}>{bi(OUTCOME_META[u.outcome]?.fa ?? u.outcome, OUTCOME_META[u.outcome]?.en ?? u.outcome)}</Badge>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </div>
        </div>
      ) : null}

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-2">
        <Card className="border-steel/25 p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <ShieldCheck size={15} className="text-steel" />
            <h2 className="text-[15px] font-extrabold">{bi('حاکمیت: حد اختیار عامل‌ها', 'Governance: what agents may decide')}</h2>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-success/20 bg-success/[0.05] p-3">
              <p className="text-[12px] font-bold text-success">{bi('می‌توانند', 'may do')}</p>
              <ul className="mt-1.5 space-y-1.5 text-[11px] leading-6 text-white/55">
                <li>{bi('اولویت و کارشناس مناسب استعلام را پیشنهاد دهند.', 'propose RFQ priority and an owner.')}</li>
                <li>{bi('بر اساس ارتفاع و بار، مدل را با ذکر دلیل پیشنهاد کنند.', 'suggest a model with reasons from height and load.')}</li>
                <li>{bi('پیش‌نویس خطوط پیش‌فاکتور از اقلام استعلام بسازند.', 'draft quote lines from RFQ items.')}</li>
                <li>{bi('پیش‌نویس پاسخ پشتیبانی از پایگاه دانش تهیه کنند.', 'draft support replies from the knowledge base.')}</li>
              </ul>
            </div>
            <div className="rounded-2xl border border-danger/20 bg-danger/[0.05] p-3">
              <p className="text-[12px] font-bold text-danger">{bi('نمی‌توانند', 'may not do')}</p>
              <ul className="mt-1.5 space-y-1.5 text-[11px] leading-6 text-white/55">
                <li>{bi('قیمت نهایی یا تخفیف را تعیین یا تغییر دهند؛ تخفیف بالای حد مصوب امضای مدیر عملیات می‌خواهد.', 'set or change final price/discount beyond the approved ladder.')}</li>
                <li>{bi('اعتبار شرکت را زیاد یا کم کنند؛ افزایش سقف اقدام مالی دستی است.', 'raise or cut company credit; limit changes stay manual.')}</li>
                <li>{bi('سفارش را تأیید، ارسال یا لغو کنند.', 'confirm, ship or cancel an order.')}</li>
                <li>{bi('فاکتور رسمی صادر کنند یا موجودی انبار را قطعی کاهش دهند.', 'issue an official invoice or commit stock.')}</li>
              </ul>
            </div>
          </div>
          <p className="mt-3 text-[10.5px] leading-5 text-white/30">
            {bi('این قواعد از مجوزهای نقش در کد گرفته شده‌اند: خروجی عامل فقط پیش‌نویس است و یک انسان باید آن را ثبت کند.', 'These rules follow the role capabilities in code: agent output is a draft a human must submit.')}
          </p>
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <FileText size={15} className="text-primary" />
            <h2 className="text-[15px] font-extrabold">{bi('واقعیت اجرای این نسخه', 'What this build actually runs')}</h2>
          </div>
          <ul className="mt-3 space-y-2.5 text-[11.5px] leading-6 text-white/55">
            <li className="surface-soft flex items-start gap-2.5 p-3">
              <span className="mt-0.5 text-primary/70"><Bot size={14} /></span>
              {bi('اجرای عامل‌ها در این نسخه شبیه‌سازی محلی است: عدد اجرا، توکن و تأخیر از لاگ نمونه می‌آید و هیچ فراخوان مدل بیرونی انجام نمی‌شود.', 'Agent runs here are locally simulated: run counts, tokens and latency come from the sample log; no external model call happens.')}
            </li>
            <li className="surface-soft flex items-start gap-2.5 p-3">
              <span className="mt-0.5 text-primary/70"><Cpu size={14} /></span>
              {bi('همهٔ عامل‌ها با مدل local-rule تعریف شده‌اند؛ اگر سرویس اتوماسیون وصل شود، همان دستور و ابزارها روی سریس اجرا می‌شوند.', 'All agents use local-rule; once the automation server is connected, the same prompts and tools run there.')}
            </li>
            <li className="surface-soft flex items-start gap-2.5 p-3">
              <span className="mt-0.5 text-primary/70"><Sparkles size={14} /></span>
              {bi('ویرایش دما، ابزار و دستور در حافظهٔ مرورگر این دستگاه ذخیره می‌شود و با بازنشانی نمونه به حالت اول برمی‌گردد.', 'Temperature, tool and prompt edits persist in this browser only and revert when the demo resets.')}
            </li>
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/ops/automation"><Button size="sm" variant="outline">{bi('جریان‌های کاری', 'Workflows')}</Button></Link>
            <Link to="/ops/content"><Button size="sm" variant="ghost">{bi('محتوا و راهنما', 'Content desk')}</Button></Link>
          </div>
        </Card>
      </div>

      {/* agent editor */}
      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        wide
        title={editing && !isNew ? bi(`ویرایش ${editing.nameFa}`, `Edit ${editing.nameEn}`) : bi('عامل تازه', 'New agent')}
        description={bi('نام انگلیسی به شناسهٔ اسلاگ تبدیل می‌شود؛ ابزارها فقط فهرست مجاز عامل را توصیف می‌کنند.', 'the English name becomes the slug id; tools describe what the agent may call.')}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setEditing(null)}>{bi('انصراف', 'cancel')}</Button>
            <Button size="sm" onClick={persistAgent} disabled={!mayControl}><Save size={14} /> {bi('ذخیرهٔ عامل', 'save agent')}</Button>
          </>
        }
      >
        {editing ? (
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label={bi('نام فارسی', 'Persian name')}>
              <Input value={editing.nameFa} onChange={(e) => setEditing({ ...editing, nameFa: e.target.value })} placeholder={bi('مشاور انتخاب فنی', 'Spec advisor')} />
            </Field>
            <Field label={bi('نام انگلیسی (اسلاگ)', 'English name (slug)')} hint={bi('حروف لاتین، رقم و خط تیره', 'latin letters, digits, hyphens')}>
              <Input value={editing.nameEn} onChange={(e) => setEditing({ ...editing, nameEn: e.target.value })} placeholder="spec-advisor" dir="ltr" className="font-mono" />
            </Field>
            <Field label={bi('کاربرد', 'purpose')} className="sm:col-span-2">
              <Input value={editing.purpose} onChange={(e) => setEditing({ ...editing, purpose: e.target.value })} placeholder={bi('پیشنهاد مدل جک بر اساس ارتفاع و بار', 'suggest a jack model from height and load')} />
            </Field>
            <Field label={bi('مدل', 'model')} hint={MODEL_HINT_FA}>
              <Select value={editing.model} onChange={(e) => setEditing({ ...editing, model: e.target.value })}>
                {models.map((m) => <option key={m} value={m}>{m}</option>)}
              </Select>
            </Field>
            <Field label={`${bi('دما', 'temperature')} — ${editing.temperature.toFixed(2)}`} hint={bi('پایین‌تر = پاسخ قابل‌تکرارتر، بالاتر = متن آزادتر', 'lower is more deterministic, higher is freer prose')}>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={editing.temperature}
                onChange={(e) => setEditing({ ...editing, temperature: Number(e.target.value) })}
                className="w-full accent-primary"
                aria-label={bi('دما', 'temperature')}
              />
            </Field>
            <Field label={bi('دستور سیستمی', 'system prompt')} className="sm:col-span-2" hint={`${formatNumber(editing.systemPrompt.length, locale)} ${bi('نویسه', 'chars')}`}>
              <Textarea value={editing.systemPrompt} onChange={(e) => setEditing({ ...editing, systemPrompt: e.target.value })} className="min-h-32 font-mono text-[12px]" />
            </Field>
            <Field label={bi('ابزارها', 'tools')} className="sm:col-span-2">
              <div className="flex flex-wrap gap-1.5">
                {editing.tools.map((t) => (
                  <span key={t} className="chip font-mono text-[10.5px]">
                    {t}
                    <button onClick={() => setEditing({ ...editing, tools: editing.tools.filter((x) => x !== t) })} aria-label={bi('حذف', 'remove')} className="text-white/40 hover:text-danger">
                      <X size={11} />
                    </button>
                  </span>
                ))}
                {!editing.tools.length ? <span className="text-[11px] text-white/30">{bi('ابزاری اضافه نشده', 'no tools yet')}</span> : null}
              </div>
              <div className="mt-2 flex gap-2">
                <Input
                  value={toolDraft}
                  onChange={(e) => setToolDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const v = toolDraft.trim();
                      if (v && !editing.tools.includes(v)) setEditing({ ...editing, tools: [...editing.tools, v] });
                      setToolDraft('');
                    }
                  }}
                  placeholder={bi('rfq.list', 'rfq.list')}
                  dir="ltr"
                  className="font-mono text-[12px]"
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const v = toolDraft.trim();
                    if (v && !editing.tools.includes(v)) setEditing({ ...editing, tools: [...editing.tools, v] });
                    setToolDraft('');
                  }}
                >
                  <Plus size={14} /> {bi('افزودن', 'add')}
                </Button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {['rfq.list', 'rfq.get', 'product.search', 'product.get', 'estimate.run', 'discount.rules', 'ticket.get', 'knowledge.search', 'guide.list', 'company.get'].map((t) =>
                  editing.tools.includes(t) ? null : (
                    <button key={t} onClick={() => setEditing({ ...editing, tools: [...editing.tools, t] })} className="chip text-[10px] hover:border-primary/40 hover:text-primary">
                      <Plus size={10} /> <span className="font-mono">{t}</span>
                    </button>
                  )
                )}
              </div>
            </Field>
            <label className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-[11.5px] sm:col-span-2">
              <input type="checkbox" checked={editing.active} onChange={(e) => setEditing({ ...editing, active: e.target.checked })} className="size-4 accent-primary" />
              <span className="text-white/60">{bi('بعد از ذخیره فعال باشد (اجرای خودکار در سرویس، جدا از این گزینه است)', 'activate after saving (server scheduling is separate from this flag)')}</span>
            </label>
            <div className="sm:col-span-2 flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3">
              <MaharArt code={editing.id || 'new-agent'} kind="jack" showLabels={false} className="h-14 w-20 shrink-0 rounded-xl" />
              <p className="text-[11px] leading-6 text-white/45">
                {bi('نمایش خلاصه: ', 'summary: ')}
                <span className="font-semibold text-white/70">{editing.nameFa || '—'}</span> · {editing.model} · T={editing.temperature.toFixed(2)} ·{' '}
                {formatNumber(editing.tools.length, locale)} {bi('ابزار', 'tools')}
                {editing.tools.length ? (
                  <span className="ms-1 inline-flex items-center gap-1 text-success"><Check size={11} /></span>
                ) : null}
              </p>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* knowledge reader */}
      <Drawer open={!!readingDoc} onClose={() => setReading(null)} title={readingDoc?.title ?? ''}>
        {readingDoc ? (
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              {readingDoc.tags.map((t) => <span key={t} className="chip text-[10px]">{t}</span>)}
              <Badge tone="deep">{readingDoc.source}</Badge>
            </div>
            <p className="display-num mt-2.5 text-[10.5px] text-white/35">
              {bi('به‌روزرسانی', 'updated')} {formatDateTime(readingDoc.updatedAt, locale)} · {formatNumber(readingDoc.hits, locale)} {bi('استناد', 'citations')}
            </p>
            <div className="divider my-3" />
            <p className="whitespace-pre-line text-[12.5px] leading-8 text-white/70">{readingDoc.body}</p>
            <p className="mt-4 text-[10.5px] leading-5 text-white/30">
              {bi('متن سند در این نسخه خواندنی است؛ فروشگاه اقدامی برای ویرایش سند دانش ندارد. برای افزودن دانش تازه، راهنمای فنی را در میز محتوا منتشر کنید.', 'Documents are read-only here — the store exposes no knowledge-edit action. Publish a technical guide on the content desk to add knowledge.')}
            </p>
            <Link to="/ops/content" className="mt-3 inline-block text-[11.5px] font-semibold text-primary hover:underline">
              {bi('میز محتوا', 'content desk')}
            </Link>
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
