/**
 * MAHAR — project RFQ wizard (استعلام قیمت پروژه).
 * Five validated steps that end in `submitRfq`. Draft state lives here and is
 * mirrored to localStorage so a refresh mid-project does not lose the bill of
 * materials. Marketplace data is only ever read from the store.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Boxes,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  FileText,
  Gauge,
  Layers,
  Loader2,
  MapPin,
  Minus,
  Paperclip,
  Plus,
  Ruler,
  Search,
  Send,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  StickyNote,
  Trash2,
  Truck,
  Wallet,
  X,
  Zap
} from 'lucide-react';
import { PublicFooter, PublicHeader } from '@/components/public-header';
import { MaharArt } from '@/components/mahar-art';
import { Badge, Button, EmptyState, Input, Modal, ProgressRing, Select, Textarea } from '@/components/ui';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import {
  CITIES,
  DELIVERY_METHODS,
  PROJECT_TYPES,
  RFQ_STAGES,
  STATUS_LABEL
} from '@/data/mahar/catalog';
import {
  CATEGORY_OPTIONS,
  addressesOf,
  activeProducts,
  cartOf,
  companyOfUser,
  estimateJacks,
  filterProducts,
  lineTotal,
  productByCode,
  volumeDiscountPct
} from '@/lib/mahar';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { parseSpecNumber } from '@/lib/text';
import { useBi, useLocale } from '@/lib/bi';
import { cn, dayKey, storage, uid } from '@/lib/utils';
import type { Address, OrderLine, Product, Rfq } from '@/types/mahar';

const DRAFT_KEY = 'mahar.rfq.draft.v1';
const SPACING_PRESETS = [60, 70, 80, 100];

const STEP_LABELS: { key: string; label: string; hint: string }[] = [
  { key: 'project', label: 'پروژه', hint: 'مشخصات کارگاه' },
  { key: 'items', label: 'اقلام', hint: 'فهرست تجهیزات' },
  { key: 'technical', label: 'برداشت فنی', hint: 'تعداد و مدل' },
  { key: 'delivery', label: 'تحویل', hint: 'زمان و نشانی' },
  { key: 'review', label: 'بازبینی و ارسال', hint: 'تأیید نهایی' }
];

const persian = (n: number | string) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

/** Locale-aware digits for inline numbers that are not full Intl formats. */
const toFa = (locale: 'fa' | 'en', n: number | string) => (locale === 'fa' ? persian(n) : String(n));

/** Build an OrderLine from a catalog product so the pricing helpers apply. */
const estimateLine = (p: Product, qty: number): OrderLine => ({
  code: p.code,
  nameFa: p.nameFa,
  qty,
  unit: p.unit,
  unitPrice: p.price,
  discountPct: volumeDiscountPct(qty)
});

interface DraftLine {
  code: string;
  qty: number;
  note: string;
}

interface Draft {
  step: number;
  projectName: string;
  projectType: string;
  city: string;
  stage: string;
  areaM2: string;
  floors: string;
  brief: string;
  items: DraftLine[];
  itemNote: string;
  spacingCm: string;
  jackHeightCm: string;
  slabLoadTons: string;
  delivery: string;
  when: string;
  addressId: string;
  siteAddress: string;
  attachment: string;
  reference: string;
  priority: 'normal' | 'urgent';
}

const emptyDraft = (): Draft => ({
  step: 0,
  projectName: '',
  projectType: PROJECT_TYPES[0],
  city: CITIES[0],
  stage: RFQ_STAGES[2],
  areaM2: '',
  floors: '1',
  brief: '',
  items: [],
  itemNote: '',
  spacingCm: '80',
  jackHeightCm: '300',
  slabLoadTons: '1.2',
  delivery: DELIVERY_METHODS[0],
  when: '',
  addressId: '',
  siteAddress: '',
  attachment: '',
  reference: '',
  priority: 'normal'
});

/** Volume ladder reminder — mirrors `volumeDiscountPct` thresholds in the page. */
const nextVolumeTier = (qty: number): number | null =>
  qty >= 500 ? null : qty >= 300 ? 500 : qty >= 100 ? 300 : 100;

const num = (v: string): number => {
  const n = Number(String(v).replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

/** Catalogue specs keep Persian digits — convert before any numeric comparison. */
const faToNum = (raw: string): number => {
  const n = parseSpecNumber(raw);
  return Number.isFinite(n) ? n : 0;
};

export default function RfqWizard() {
  const bi = useBi();
  const locale = useLocale();
  const db = useMahar();
  const submitRfq = useMahar((s) => s.submitRfq);
  const saveAddress = useMahar((s) => s.saveAddress);
  const toast = useUi((s) => s.toast);
  const [params] = useSearchParams();

  const user = db.users.find((u) => u.id === db.currentUserId) ?? null;
  const company = companyOfUser(db, db.currentUserId);
  const addresses = useMemo(() => addressesOf(db, company?.id), [db, company]);

  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [furthest, setFurthest] = useState(0);
  const [query, setQuery] = useState('');
  const [catId, setCatId] = useState<number | ''>('');
  const [pickerOpen, setPickerOpen] = useState(true);
  const [addressOpen, setAddressOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<Rfq | null>(null);

  const patch = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));

  /* ── restore draft + honour ?codes= / ?code= / ?area= / ?floors= / ?spacing= ── */
  useEffect(() => {
    const saved = storage.get<Partial<Draft> | null>(DRAFT_KEY, null);
    const base: Draft = saved && Array.isArray(saved.items) ? { ...emptyDraft(), ...saved } : emptyDraft();
    const codeParam = params.get('codes') ?? params.get('code') ?? '';
    const codes = codeParam
      .split(',')
      .map((c) => c.trim().toUpperCase())
      .filter(Boolean);
    const items: DraftLine[] = [...base.items];
    codes.forEach((code) => {
      const p = productByCode(db, code);
      if (!p) return;
      const hit = items.find((i) => i.code === p.code);
      if (hit) hit.qty = Math.max(hit.qty, p.moq);
      else items.push({ code: p.code, qty: p.moq, note: '' });
    });
    const area = params.get('area');
    const floors = params.get('floors');
    const spacing = params.get('spacing');
    patch({
      items,
      areaM2: area ? area : base.areaM2,
      floors: floors ? floors : base.floors,
      spacingCm: spacing ? spacing : base.spacingCm
    });
    if (codes.length) toast(bi(`${codes.length} قلم از قبل انتخاب شد`, `${codes.length} line(s) preselected`), 'info');
  }, []);

  useEffect(() => {
    storage.set(DRAFT_KEY, { ...draft, step: draft.step });
  }, [draft]);

  /* ── derived ── */
  const productOf = (code: string): Product | undefined => productByCode(db, code);
  const lines = draft.items;
  const estimateLines: OrderLine[] = lines.flatMap((i) => {
    const p = productOf(i.code);
    if (!p) return [];
    return [
      {
        code: p.code,
        nameFa: p.nameFa,
        qty: i.qty,
        unit: p.unit,
        unitPrice: p.price,
        discountPct: volumeDiscountPct(i.qty)
      }
    ];
  });
  const estimatedValue = estimateLines.reduce((s, l) => s + lineTotal(l), 0);
  const quoteOnlyLines = estimateLines.filter((l) => l.unitPrice === 0);
  const totalUnits = lines.reduce((s, i) => s + i.qty, 0);

  const area = num(draft.areaM2);
  const floors = Math.max(1, Math.round(num(draft.floors) || 0));
  const spacing = num(draft.spacingCm);
  const technicalReady = area > 0 && floors > 0 && spacing > 0;
  const estimate = useMemo(
    () =>
      technicalReady
        ? estimateJacks({
            areaM2: area,
            spacingCm: spacing,
            floors,
            jackHeightCm: num(draft.jackHeightCm),
            slabLoadTons: num(draft.slabLoadTons)
          })
        : null,
    [technicalReady, area, spacing, floors, draft.jackHeightCm, draft.slabLoadTons]
  );
  /**
   * `estimateJacks` compares `loadTons`/`maxHeightCm` with `Number(...)`, but the
   * seeded catalogue keeps those specs in Persian digits, so its own match always
   * comes back empty. Resolve the model locally from the live store instead.
   */
  const loadMatch = estimate
    ? activeProducts(db)
        .filter((p) => p.catId === 0 && faToNum(p.loadTons) >= estimate.loadPerJackTons)
        .sort((a, b) => (a.price === 0 ? 1 : 0) - (b.price === 0 ? 1 : 0) || a.price - b.price)
    : [];
  const recommended = estimate
    ? loadMatch.find((p) => p.code === estimate.recommendedCode) ??
      loadMatch.find((p) => faToNum(p.maxHeightCm) >= num(draft.jackHeightCm)) ??
      loadMatch[0]
    : undefined;
  const loadOk = !!recommended && !!estimate && faToNum(recommended.loadTons) >= estimate.loadPerJackTons;
  const heightOk = !recommended || !num(draft.jackHeightCm) || faToNum(recommended.maxHeightCm) >= num(draft.jackHeightCm);
  const techOk = loadOk && heightOk;
  const alternatives = (() => {
    const fromEstimate = (estimate?.alternatives ?? []).flatMap((c) => {
      const p = productByCode(db, c);
      return p ? [p] : [];
    });
    const out: Product[] = [];
    for (const p of [...fromEstimate, ...loadMatch]) {
      if (p !== recommended && !out.some((x) => x.code === p.code)) out.push(p);
      if (out.length === 2) break;
    }
    return out;
  })();

  const catalog = useMemo(
    () => filterProducts(activeProducts(db), { q: query, catId: catId === '' ? null : catId, sort: 'featured' }),
    [db, query, catId]
  );
  const cartItems = cartOf(db, db.currentUserId);

  /* ── validation ── */
  const validateStep = (step: number): Record<string, string> => {
    const e: Record<string, string> = {};
    if (step === 0) {
      if (draft.projectName.trim().length < 3)
        e.projectName = bi('نام پروژه را کامل بنویسید (حداقل ۳ حرف).', 'Enter a project name of at least 3 characters.');
      if (!draft.projectType) e.projectType = bi('نوع پروژه را انتخاب کنید.', 'Pick a project type.');
      if (!draft.city) e.city = bi('شهر پروژه را انتخاب کنید.', 'Pick the project city.');
      if (!draft.stage) e.stage = bi('مرحلهٔ اجرا را مشخص کنید.', 'Choose the construction stage.');
      if (area <= 0)
        e.areaM2 = bi('متراژ سقف باید بیشتر از صفر باشد.', 'Slab area must be greater than zero.');
      if (floors < 1) e.floors = bi('تعداد طبقات حداقل ۱ است.', 'At least one floor is required.');
    }
    if (step === 1) {
      if (!lines.length)
        e.items = bi('حداقل یک قلم به فهرست اضافه کنید.', 'Add at least one line item.');
      const below = lines.filter((i) => {
        const p = productOf(i.code);
        return p ? i.qty < p.moq : false;
      });
      if (below.length)
        e.items = bi(
          `${below.length} قلم زیر حداقل تعداد سفارش است؛ مقدار را افزایش دهید.`,
          `${below.length} line(s) are below the minimum order quantity.`
        );
    }
    if (step === 3) {
      if (!draft.delivery) e.delivery = bi('روش حمل را انتخاب کنید.', 'Choose a delivery method.');
      if (!draft.when) e.when = bi('تاریخ مورد نظر برای تحویل را مشخص کنید.', 'Set the requested delivery date.');
      if (draft.siteAddress.trim().length < 8)
        e.siteAddress = bi('نشانی کارگاه را کامل بنویسید.', 'Write the full site address.');
    }
    return e;
  };

  const goTo = (step: number) => {
    if (step === draft.step) return;
    if (step > draft.step) {
      for (let s = draft.step; s < step; s += 1) {
        const e = validateStep(s);
        if (Object.keys(e).length) {
          setErrors(e);
          patch({ step: s });
          setFurthest((f) => Math.max(f, s));
          toast(bi('ابتدا خطاهای این مرحله را برطرف کنید', 'Fix the highlighted fields first'), 'error');
          return;
        }
      }
    }
    setErrors({});
    patch({ step });
    setFurthest((f) => Math.max(f, step));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const next = () => {
    const e = validateStep(draft.step);
    setErrors(e);
    if (Object.keys(e).length) {
      toast(bi('این مرحله کامل نیست', 'This step is incomplete'), 'error');
      return;
    }
    const target = Math.min(STEP_LABELS.length - 1, draft.step + 1);
    patch({ step: target });
    setFurthest((f) => Math.max(f, target));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const back = () => {
    setErrors({});
    patch({ step: Math.max(0, draft.step - 1) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /* ── item actions ── */
  const addLine = (p: Product, silent = false) => {
    if (lines.some((i) => i.code === p.code)) {
      toast(bi('این قلم در فهرست است', 'Already on the list'), 'info');
      return;
    }
    patch({ items: [...lines, { code: p.code, qty: p.moq, note: '' }] });
    if (!silent) toast(bi(`${p.nameFa} افزوده شد`, `${p.nameEn} added`), 'success');
  };
  const removeLine = (code: string) => patch({ items: lines.filter((i) => i.code !== code) });
  const setQty = (code: string, qty: number) => {
    const p = productOf(code);
    const min = p?.moq ?? 1;
    patch({ items: lines.map((i) => (i.code === code ? { ...i, qty: Math.max(min, Math.round(qty || 0)) } : i)) });
  };
  const setNote = (code: string, note: string) =>
    patch({ items: lines.map((i) => (i.code === code ? { ...i, note } : i)) });
  const importCart = () => {
    if (!cartItems.length) {
      toast(bi('سبد شما خالی است', 'Your cart is empty'), 'info');
      return;
    }
    const merged = [...lines];
    cartItems.forEach((c) => {
      const p = productOf(c.code);
      if (!p) return;
      const hit = merged.find((i) => i.code === p.code);
      if (hit) hit.qty = Math.max(hit.qty, p.moq, c.qty);
      else merged.push({ code: p.code, qty: Math.max(p.moq, c.qty), note: c.note });
    });
    patch({ items: merged });
    toast(bi('اقلام سبد به استعلام اضافه شد', 'Cart lines copied into the RFQ'), 'success');
  };

  const applySuggestedCount = () => {
    if (!estimate || !recommended) return;
    const merged = [...lines];
    const hit = merged.find((i) => i.code === recommended.code);
    if (hit) hit.qty = Math.max(recommended.moq, estimate.total);
    else merged.push({ code: recommended.code, qty: Math.max(recommended.moq, estimate.total), note: 'بر پایهٔ برآورد فنی' });
    patch({ items: merged });
    toast(bi(`تعداد پیشنهادی ${formatNumber(estimate.total, locale)} عدد ثبت شد`, `Suggested count ${estimate.total} applied`), 'success');
  };

  /* ── submit ── */
  const send = () => {
    const all = [validateStep(0), validateStep(1), validateStep(3)];
    const merged = Object.assign({}, ...all);
    if (Object.keys(merged).length || !user) {
      setErrors(merged);
      patch({ step: Object.keys(validateStep(0)).length ? 0 : Object.keys(validateStep(1)).length ? 1 : 3 });
      toast(bi('یک مرحله کامل نشده است', 'One step is still incomplete'), 'error');
      return;
    }
    setSending(true);
    const created = submitRfq({
      projectName: draft.projectName.trim(),
      projectType: draft.projectType,
      city: draft.city,
      stage: draft.stage,
      areaM2: area,
      floors,
      brief: draft.brief.trim(),
      items: lines.map((i) => ({ code: i.code, qty: i.qty, note: i.note.trim() })),
      itemNote: draft.itemNote.trim(),
      delivery: draft.delivery,
      when: draft.when,
      ref: draft.reference.trim(),
      address: draft.siteAddress.trim(),
      attachment: draft.attachment.trim(),
      priority: draft.priority
    });
    setSending(false);
    if (!created) {
      toast(bi('ارسال ناموفق بود — دوباره وارد حساب شوید', 'Could not submit — please sign in again'), 'error');
      return;
    }
    setSent(created);
    storage.remove(DRAFT_KEY);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /* ── not signed in ── */
  if (!db.currentUserId || !user) {
    return (
      <Shell>
        <div className="mx-auto max-w-2xl px-4 py-20 sm:px-6">
          <EmptyState
            icon={<ClipboardList size={24} />}
            title={bi('برای ثبت استعلام وارد شوید', 'Sign in to send an RFQ')}
            description={bi(
              'استعلام پروژه به پروندهٔ شرکت شما وصل می‌شود تا پیش‌فاکتور و وضعیت بررسی قابل پیگیری باشد.',
              'Project requests are linked to your company record so the proforma and its status stay traceable.'
            )}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link to="/login">
                  <Button>
                    {bi('ورود به حساب', 'Sign in')} <ArrowLeft size={15} />
                  </Button>
                </Link>
                <Link to="/catalog">
                  <Button variant="outline">{bi('بازگشت به کاتالوگ', 'Back to catalog')}</Button>
                </Link>
              </div>
            }
          />
        </div>
      </Shell>
    );
  }

  /* ── success ── */
  if (sent) {
    return (
      <Shell>
        <section className="mx-auto max-w-[1400px] px-4 py-10 sm:px-6 lg:py-14">
          <div className="surface animate-rise grid gap-6 p-6 sm:p-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
            <div>
              <span className="eyebrow text-primary/70">{bi('استعلام ثبت شد', 'Request received')}</span>
              <h1 className="mt-3 flex flex-wrap items-center gap-3 text-2xl font-extrabold tracking-tight sm:text-[2rem]">
                <span className="inline-flex size-11 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary">
                  <CheckCircle2 size={22} />
                </span>
                {bi('دریافت شد؛ در صف بررسی فنی است', 'Received and queued for technical review')}
              </h1>
              <p className="mt-3 max-w-xl text-[13px] leading-7 text-white/45">
                {bi(
                  'فهرست اقلام شما برای کارشناس فروش ارسال شد. پیش‌فاکتور شامل قیمت روز، تخفیف حجمی، زمان تأمین و شرایط حمل صادر می‌شود.',
                  'Your bill of materials went to the sales desk. A proforma with today’s rate, volume discount, lead time and delivery terms follows.'
                )}
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <Badge tone="primary">
                  <FileText size={12} /> {sent.id}
                </Badge>
                <Badge tone="steel">
                  {formatNumber(sent.items.length, locale)} {bi('قلم', 'lines')}
                </Badge>
                <Badge tone="deep">
                  <Layers size={12} /> {sent.projectType} · {sent.city}
                </Badge>
                {sent.priority === 'urgent' ? (
                  <Badge tone="warning">
                    <Zap size={12} /> {bi('اولویت فوری', 'Urgent')}
                  </Badge>
                ) : null}
              </div>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link to={`/app/rfq/${sent.id}`}>
                  <Button size="lg">
                    {bi('پیگیری استعلام', 'Track this RFQ')} <ArrowLeft size={16} />
                  </Button>
                </Link>
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => {
                    setSent(null);
                    setDraft(emptyDraft());
                    setFurthest(0);
                    setErrors({});
                  }}
                >
                  <Plus size={16} /> {bi('استعلام جدید', 'New request')}
                </Button>
                <Link to="/catalog">
                  <Button size="lg" variant="ghost">
                    {bi('ادامهٔ مرور کاتالوگ', 'Keep browsing')}
                  </Button>
                </Link>
              </div>
            </div>

            <div className="rounded-3xl border border-white/[0.07] bg-ink-950/40 p-5">
              <p className="text-[11px] font-semibold text-white/40">{bi('پروندهٔ ارسالی', 'Submitted record')}</p>
              <p className="display-num mt-2 font-mono text-2xl font-black text-primary">{sent.id}</p>
              <p className="mt-1 text-[12.5px] font-semibold">{sent.projectName}</p>
              <dl className="mt-4 space-y-2.5 text-[11.5px]">
                {[
                  { k: bi('زمان تحویل مورد نظر', 'Requested delivery'), v: formatDate(sent.when, locale), icon: CalendarDays },
                  { k: bi('روش حمل', 'Freight'), v: sent.delivery, icon: Truck },
                  { k: bi('ارزش تقریبی اقلام', 'Indicative line value'), v: formatCurrency(estimatedValue, locale), icon: Wallet },
                  { k: bi('تعداد کل واحدها', 'Total units'), v: formatNumber(totalUnits, locale), icon: Boxes }
                ].map((row) => (
                  <div key={row.k} className="flex items-start justify-between gap-3 border-b border-white/[0.06] pb-2.5 last:border-0">
                    <dt className="flex items-center gap-1.5 text-white/40">
                      <row.icon size={13} className="shrink-0 text-primary/60" /> {row.k}
                    </dt>
                    <dd className="display-num text-end font-semibold">{row.v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 rounded-2xl border border-primary/20 bg-primary/[0.06] px-3.5 py-3 text-[11px] leading-6 text-primary/85">
                {bi(
                  `تعهد مهار: پاسخ استعلام حداکثر تا ${db.settings.responseSlaHours} ساعت کاری — بررسی فنی، تأیید موجودی و صدور پیش‌فاکتور.`,
                  `MAHAR commitment: every RFQ is answered within ${db.settings.responseSlaHours} working hours — technical check, stock confirmation and proforma.`
                )}
              </p>
            </div>
          </div>

          <div className="mt-3.5 grid gap-3.5 lg:grid-cols-3">
            {[
              {
                icon: ClipboardCheck,
                t: bi('۱ — بررسی فنی', '1 — Technical review'),
                b: bi('تطابق بار مجاز، ارتفاع و تعداد با نقشهٔ چیدمان سقف.', 'Load, height and count are checked against your slab layout.')
              },
              {
                icon: Wallet,
                t: bi('۲ — پیش‌فاکتور', '2 — Proforma'),
                b: bi(`قیمت با تخفیف حجمی و اعتبار ${db.settings.quoteValidDays} روزه صادر می‌شود.`, `Pricing with volume discount, valid ${db.settings.quoteValidDays} days.`)
              },
              {
                icon: Truck,
                t: bi('۳ — تحویل مرحله‌ای', '3 — Staged delivery'),
                b: bi('چینش انبار، بارگیری و ارسال به کارگاه با کد رهگیری.', 'Warehouse pick, loading and dispatch to site with a tracking code.')
              }
            ].map((s) => (
              <div key={s.t} className="surface surface-lift p-5">
                <span className="inline-flex size-10 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
                  <s.icon size={17} />
                </span>
                <p className="mt-3 text-[13.5px] font-extrabold">{s.t}</p>
                <p className="mt-1.5 text-[12px] leading-6 text-white/45">{s.b}</p>
              </div>
            ))}
          </div>
        </section>
      </Shell>
    );
  }

  const stepValue = Math.round(((draft.step + 1) / STEP_LABELS.length) * 100);

  return (
    <Shell>
      {/* ── page head ── */}
      <section className="relative overflow-hidden border-b border-white/[0.07]">
        <div className="mesh pointer-events-none absolute inset-0 opacity-70" />
        <div className="grid-bg pointer-events-none absolute inset-0 opacity-25" />
        <div className="relative mx-auto flex max-w-[1400px] flex-wrap items-end justify-between gap-6 px-4 py-9 sm:px-6 lg:py-12">
          <div>
            <span className="eyebrow text-primary/70">{bi('میز استعلام پروژه', 'Project quote desk')}</span>
            <h1 className="mt-2.5 text-[1.9rem] font-black leading-tight tracking-tight sm:text-[2.4rem]">
              {bi('فهرست اقلام را یک‌جا بفرستید', 'Send the whole bill of materials at once')}
            </h1>
            <p className="mt-2.5 max-w-2xl text-[13px] leading-7 text-white/45">
              {bi(
                'پنج مرحلهٔ کوتاه: مشخصات پروژه، اقلام، برداشت فنی، شرایط تحویل و بازبینی. در هر لحظه می‌توانید برگردید و عدد را اصلاح کنید؛ پیش‌نویس روی همین دستگاه ذخیره می‌شود.',
                'Five short steps: project, line items, technical pass, delivery terms and review. Jump back and correct any figure — the draft is kept on this device.'
              )}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <ProgressRing value={stepValue} size={92} stroke={8}>
              <p className="display-num text-[17px] font-black">{formatNumber(draft.step + 1, locale)}</p>
              <p className="text-[9.5px] text-white/40">{bi(`از ${STEP_LABELS.length}`, `of ${STEP_LABELS.length}`)}</p>
            </ProgressRing>
            <div className="hidden text-[11px] leading-6 text-white/40 sm:block">
              <p className="font-semibold text-white/70">{user.nameFa}</p>
              <p>{company?.name ?? bi('بدون پروندهٔ شرکتی', 'No company record')}</p>
              <p className="text-primary/80">{STEP_LABELS[draft.step].hint}</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── stepper ── */}
      <nav aria-label={bi('مراحل استعلام', 'RFQ steps')} className="sticky top-0 z-30 border-b border-white/[0.07] bg-ink-900/85 backdrop-blur-xl">
        <ol className="mx-auto flex max-w-[1400px] gap-1.5 overflow-x-auto px-3 py-2.5 no-scrollbar sm:px-6">
          {STEP_LABELS.map((s, i) => {
            const activeStep = i === draft.step;
            const visited = i < draft.step;
            const reachable = i <= furthest;
            return (
              <li key={s.key} className="flex shrink-0 items-center gap-1.5">
                <button
                  onClick={() => reachable && goTo(i)}
                  disabled={!reachable}
                  aria-current={activeStep ? 'step' : undefined}
                  className={cn(
                    'flex items-center gap-2 rounded-2xl border px-3 py-2 text-[11.5px] font-semibold transition duration-300',
                    activeStep
                      ? 'border-primary/40 bg-primary/12 text-primary'
                      : visited
                        ? 'border-white/10 bg-white/[0.05] text-white/60 hover:text-white'
                        : reachable
                          ? 'border-white/10 bg-white/[0.02] text-white/45 hover:text-white'
                          : 'border-white/5 bg-white/[0.01] text-white/25'
                  )}
                >
                  <span
                    className={cn(
                      'inline-flex size-5 items-center justify-center rounded-full text-[10px] font-bold',
                      visited ? 'bg-primary text-on-primary' : activeStep ? 'bg-primary/20 text-primary' : 'bg-white/10 text-white/40'
                    )}
                  >
                    {visited ? <Check size={11} /> : formatNumber(i + 1, locale)}
                  </span>
                  <span className="whitespace-nowrap">{s.label}</span>
                </button>
                {i < STEP_LABELS.length - 1 ? <span className="h-px w-4 bg-white/10 sm:w-6" aria-hidden /> : null}
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="mx-auto grid max-w-[1400px] items-start gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,0.95fr)] lg:py-12">
        {/* ══ main ══ */}
        <div key={draft.step} className="animate-page space-y-3.5">
          {/* ── STEP 1 — project ── */}
          {draft.step === 0 ? (
            <>
              <SectionCard
                icon={Building2}
                title={bi('مشخصات پروژه', 'Project identity')}
                note={bi('این اطلاعات در سربرگ پیش‌فاکتور و اولویت‌بندی انبار استفاده می‌شود.', 'These details appear on the proforma header and drive warehouse prioritisation.')}
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label={bi('نام پروژه', 'Project name')} error={errors.projectName} className="sm:col-span-2">
                    <Input
                      value={draft.projectName}
                      onChange={(e) => patch({ projectName: e.target.value })}
                      placeholder={bi('مثال: برج مسکونی مهر ۲ — سقف طبقات ۱۱ تا ۱۳', 'e.g. Mehr Tower 2 — slabs 11 to 13')}
                    />
                  </FormField>
                  <FormField label={bi('نوع پروژه', 'Project type')}>
                    <Select value={draft.projectType} onChange={(e) => patch({ projectType: e.target.value })}>
                      {PROJECT_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                  <FormField label={bi('شهر / محل کارگاه', 'Site city')}>
                    <Select value={draft.city} onChange={(e) => patch({ city: e.target.value })}>
                      {CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                  <FormField label={bi('مرحلهٔ اجرا', 'Construction stage')} className="sm:col-span-2">
                    <div className="flex flex-wrap gap-2">
                      {RFQ_STAGES.map((s) => (
                        <button
                          key={s}
                          onClick={() => patch({ stage: s })}
                          className={cn(
                            'rounded-xl border px-3.5 py-2 text-xs font-semibold transition active:scale-[0.97]',
                            draft.stage === s
                              ? 'border-primary/40 bg-primary/10 text-primary'
                              : 'border-white/10 bg-white/[0.03] text-white/50 hover:text-white'
                          )}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </FormField>
                  <FormField label={bi('متراژ سقف هر طبقه (م.م)', 'Slab area per floor (m²)')} error={errors.areaM2} hint={bi('متراژ یک طبقه، نه مجموع.', 'One floor, not the total.')}>
                    <Input
                      type="number"
                      min={1}
                      value={draft.areaM2}
                      onChange={(e) => patch({ areaM2: e.target.value })}
                      className="display-num"
                      placeholder="1450"
                    />
                  </FormField>
                  <FormField label={bi('تعداد طبقات در این تأمین', 'Floors in this supply')} error={errors.floors}>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="icon" onClick={() => patch({ floors: String(Math.max(1, floors - 1)) })} aria-label={bi('کم کردن طبقات', 'Fewer floors')}>
                        <Minus size={15} />
                      </Button>
                      <Input
                        type="number"
                        min={1}
                        max={30}
                        value={draft.floors}
                        onChange={(e) => patch({ floors: e.target.value })}
                        className="display-num text-center"
                      />
                      <Button variant="outline" size="icon" onClick={() => patch({ floors: String(Math.min(30, floors + 1)) })} aria-label={bi('اضافه کردن طبقات', 'More floors')}>
                        <Plus size={15} />
                      </Button>
                    </div>
                  </FormField>
                  <FormField label={bi('توضیح فنی پروژه', 'Technical brief')} className="sm:col-span-2" hint={bi('ارتفاع آزاد، نوع سقف، شرایط کارگاه، مرحله‌بندی تحویل.', 'Clear height, slab type, site constraints, staging.')}>
                    <Textarea
                      value={draft.brief}
                      onChange={(e) => patch({ brief: e.target.value })}
                      placeholder={bi(
                        'مثال: سقف دال ۲۲ سانتی‌متری، ارتفاع آزاد ۳٫۱۰ متر، فاصلهٔ چیدمان ۸۰ سانتی‌متر، تحویل در سه نوبت.',
                        'e.g. 220 mm slab, 3.10 m clear height, 80 cm grid, delivery in three lots.'
                      )}
                    />
                  </FormField>
                </div>
                <p className="mt-4 flex items-start gap-2 text-[11px] leading-6 text-white/35">
                  <Ruler size={13} className="mt-0.5 shrink-0 text-primary/60" />
                  {bi(
                    'عدد متراژ و طبقات در مرحلهٔ «برداشت فنی» مستقیماً به تعداد جک تبدیل می‌شود؛ حدودی وارد نکنید.',
                    'Area and floors feed the technical pass directly — do not guess these figures.'
                  )}
                </p>
              </SectionCard>
            </>
          ) : null}

          {/* ── STEP 2 — items ── */}
          {draft.step === 1 ? (
            <>
              <SectionCard
                icon={Search}
                title={bi('انتخاب از کاتالوگ', 'Pick from the catalog')}
                note={bi('نام، کد فنی یا خانواده را جست‌وجو کنید. حداقل تعداد سفارش هنگام اضافه شدن اعمال می‌شود.', 'Search by name, part code or family. Minimum order quantity is applied on add.')}
                aside={
                  <Button variant="outline" size="sm" onClick={importCart}>
                    <ShoppingCart size={14} /> {bi('افزودن از سبد', 'Import cart')}
                  </Button>
                }
              >
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,0.6fr)]">
                  <div className="relative">
                    <Search size={15} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-white/30" />
                    <Input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={bi('جست‌وجو: جک سنگین، قالب مدولار، سرجک، J-02…', 'Search: heavy jack, modular panel, U-head, J-02…')}
                      className="ps-10"
                    />
                  </div>
                  <Select value={catId === '' ? 'all' : String(catId)} onChange={(e) => setCatId(e.target.value === 'all' ? '' : Number(e.target.value))}>
                    <option value="all">{bi('همهٔ خانواده‌ها', 'All families')}</option>
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="mt-3 flex items-center justify-between">
                  <p className="text-[11px] text-white/35">
                    {formatNumber(catalog.length, locale)} {bi('مدل مطابق جست‌وجو', 'matching models')}
                  </p>
                  <button onClick={() => setPickerOpen((o) => !o)} className="text-[11px] font-semibold text-primary hover:underline">
                    {pickerOpen ? bi('بستن فهرست', 'Hide list') : bi('باز کردن فهرست', 'Show list')}
                  </button>
                </div>

                {pickerOpen ? (
                  catalog.length ? (
                    <ul className="mt-2 max-h-[22rem] space-y-2 overflow-y-auto pe-1">
                      {catalog.map((p) => {
                        const picked = lines.some((i) => i.code === p.code);
                        return (
                          <li key={p.code} className="surface-soft flex items-center gap-3 p-2.5 transition hover:border-primary/30">
                            <MaharArt code={p.code} kind={p.art} showLabels={false} className="h-12 w-14 shrink-0 rounded-xl" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[12.5px] font-bold">{p.nameFa}</p>
                              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] text-white/40">
                                <span className="font-mono">{p.code}</span>
                                <span className="rounded-full border border-white/10 px-1.5">{STATUS_LABEL[p.status]}</span>
                                <span>
                                  {bi('حداقل', 'MOQ')} <span className="display-num">{formatNumber(p.moq, locale)}</span> {p.unit}
                                </span>
                                {p.loadTons !== '—' ? (
                                  <span>
                                    {bi('بار', 'load')} <span className="display-num">{p.loadTons}</span> {bi('تن', 't')}
                                  </span>
                                ) : null}
                              </p>
                            </div>
                            <p className="display-num hidden shrink-0 text-[11.5px] font-bold text-white/70 sm:block">
                              {p.price ? formatCurrency(p.price, locale) : bi('استعلامی', 'on request')}
                            </p>
                            <Button size="sm" variant={picked ? 'ghost' : 'outline'} onClick={() => addLine(p)} disabled={picked}>
                              {picked ? <Check size={14} /> : <Plus size={14} />}
                              {picked ? bi('انتخاب شد', 'Added') : bi('افزودن', 'Add')}
                            </Button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <div className="mt-3">
                      <EmptyState
                        icon={<Search size={20} />}
                        title={bi('مدلی با این مشخصات پیدا نشد', 'No model matches that search')}
                        description={bi('نام خانوادگی را امتحان کنید یا جست‌وجو را کوتاه‌تر کنید.', 'Try the family name, or shorten the query.')}
                        action={<Button size="sm" variant="outline" onClick={() => { setQuery(''); setCatId(''); }}>{bi('پاک کردن فیلترها', 'Clear filters')}</Button>}
                      />
                    </div>
                  )
                ) : null}
              </SectionCard>

              <SectionCard
                icon={ClipboardList}
                title={bi(`فهرست اقلام — ${formatNumber(lines.length, locale)} قلم`, `Line items — ${lines.length} lines`)}
                note={bi('مقدار را با توجه به حداقل تعداد سفارش تنظیم کنید؛ برای هر قلم یادداشت بگذارید.', 'Set quantities against the MOQ and leave a note per line.')}
                error={errors.items}
              >
                {lines.length ? (
                  <>
                    <ul className="space-y-3">
                      {lines.map((i) => {
                        const p = productOf(i.code);
                        if (!p) return null;
                        const tier = nextVolumeTier(i.qty);
                        const discount = volumeDiscountPct(i.qty);
                        return (
                          <li key={i.code} className="surface-soft p-3.5">
                            <div className="flex items-start gap-3">
                              <MaharArt code={p.code} kind={p.art} showLabels={false} className="h-14 w-16 shrink-0 rounded-xl" />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="text-[13px] font-bold">{p.nameFa}</p>
                                  <span className="font-mono text-[10.5px] text-white/40">{p.code}</span>
                                  {discount > 0 ? (
                                    <Badge tone="primary">
                                      {bi(`٪${toFa(locale, discount)} تخفیف حجمی`, `${discount}% volume discount`)}
                                    </Badge>
                                  ) : null}
                                  {p.price === 0 ? <Badge tone="warning">{bi('قیمت با استعلام', 'Price on request')}</Badge> : null}
                                </div>
                                <p className="display-num mt-1 text-[11px] text-white/40">
                                  {p.price ? `${formatCurrency(p.price, locale)} / ${p.unit}` : bi('بدون قیمت اعلامی', 'no published price')}
                                  {p.price ? ` · ${bi('جمع', 'line')} ${formatCurrency(lineTotal(estimateLine(p, i.qty)), locale)}` : ''}
                                </p>
                              </div>
                              <button onClick={() => removeLine(p.code)} className="icon-btn size-8 shrink-0 text-white/45 hover:text-danger" aria-label={bi('حذف قلم', 'Remove line')}>
                                <Trash2 size={14} />
                              </button>
                            </div>

                            <div className="mt-3 flex flex-wrap items-end gap-3">
                              <div>
                                <span className="label mb-1">{bi('تعداد', 'Quantity')}</span>
                                <div className="flex items-center gap-1.5">
                                  <Button variant="outline" size="icon" className="size-9" onClick={() => setQty(p.code, i.qty - p.moq)} aria-label={bi('کم', 'decrease')}>
                                    <Minus size={14} />
                                  </Button>
                                  <Input
                                    type="number"
                                    min={p.moq}
                                    value={i.qty}
                                    onChange={(e) => setQty(p.code, Number(e.target.value))}
                                    className="display-num w-24 text-center"
                                  />
                                  <Button variant="outline" size="icon" className="size-9" onClick={() => setQty(p.code, i.qty + p.moq)} aria-label={bi('زیاد', 'increase')}>
                                    <Plus size={14} />
                                  </Button>
                                  <span className="text-[11px] text-white/35">{p.unit}</span>
                                </div>
                              </div>
                              <div className="min-w-[12rem] flex-1">
                                <span className="label mb-1">{bi('یادداشت این قلم', 'Line note')}</span>
                                <Input
                                  value={i.note}
                                  onChange={(e) => setNote(p.code, e.target.value)}
                                  placeholder={bi('مثال: تحویل زودتر از قالب‌ها', 'e.g. deliver ahead of the panels')}
                                  className="text-[12.5px]"
                                />
                              </div>
                            </div>
                            {tier ? (
                              <p className="mt-2 text-[10.5px] text-primary/70">
                                {bi(
                                  `با ${formatNumber(tier - i.qty, locale)} عدد دیگر به پلهٔ تخفیف بعدی می‌رسید (حداقل ${formatNumber(tier, locale)} عدد).`,
                                  `${tier - i.qty} more units reaches the next discount tier (min ${tier}).`
                                )}
                              </p>
                            ) : (
                              <p className="mt-2 text-[10.5px] text-white/35">{bi('بالاترین پلهٔ تخفیف حجمی فعال است.', 'Top volume tier is active.')}</p>
                            )}
                            {i.qty < p.moq ? (
                              <p className="mt-1.5 flex items-center gap-1.5 text-[10.5px] font-semibold text-danger">
                                <AlertTriangle size={12} /> {bi(`حداقل سفارش این قلم ${p.moq} ${p.unit} است.`, `Minimum order is ${p.moq} ${p.unit}.`)}
                              </p>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                    <FormField label={bi('یادداشت کلی روی اقلام', 'Overall note on the lines')} className="mt-4" hint={bi('جایگزین مجاز، اولویت اقلام، بسته‌بندی خاص.', 'Acceptable substitutes, line priority, special packing.')}>
                      <Textarea
                        value={draft.itemNote}
                        onChange={(e) => patch({ itemNote: e.target.value })}
                        placeholder={bi('مثال: در صورت اتمام J-02، مدل J-04 با همان تعداد قابل قبول است.', 'e.g. if J-02 is exhausted, J-04 at the same count is acceptable.')}
                        className="min-h-20"
                      />
                    </FormField>
                  </>
                ) : (
                  <EmptyState
                    icon={<Boxes size={22} />}
                    title={bi('هنوز قلمی انتخاب نشده', 'No lines selected yet')}
                    description={bi('از فهرست بالا اضافه کنید، سبد را وارد کنید یا در مرحلهٔ بعد از برآورد فنی استفاده کنید.', 'Add from the list above, import the cart, or use the technical pass in the next step.')}
                    action={
                      <div className="flex flex-wrap justify-center gap-2">
                        <Button size="sm" onClick={importCart}>
                          <ShoppingCart size={14} /> {bi('افزودن از سبد', 'Import cart')}
                        </Button>
                        <Link to="/catalog">
                          <Button size="sm" variant="outline">
                            {bi('رفتن به کاتالوگ', 'Browse catalog')}
                          </Button>
                        </Link>
                      </div>
                    }
                  />
                )}
              </SectionCard>
            </>
          ) : null}

          {/* ── STEP 3 — technical pass ── */}
          {draft.step === 2 ? (
            <>
              <SectionCard
                icon={Zap}
                title={bi('برداشت فنی روی چیدمان', 'Technical pass on the layout')}
                note={bi('فاصلهٔ چیدمان، ارتفاع کار جک و بار ورق را وارد کنید تا تعداد سرانگشتی و مدل مناسب پیشنهاد شود.', 'Set grid spacing, jack working height and slab load to get a sizing and a suitable model.')}
              >
                <div className="grid gap-4 sm:grid-cols-3">
                  <FormField label={bi('فاصلهٔ چیدمان (سانتی‌متر)', 'Grid spacing (cm)')}>
                    <div className="flex flex-wrap gap-2">
                      {SPACING_PRESETS.map((s) => (
                        <button
                          key={s}
                          onClick={() => patch({ spacingCm: String(s) })}
                          className={cn(
                            'rounded-xl border px-3 py-1.5 text-[11.5px] font-semibold transition active:scale-[0.97]',
                            num(draft.spacingCm) === s ? 'border-primary/40 bg-primary/10 text-primary' : 'border-white/10 bg-white/[0.03] text-white/50 hover:text-white'
                          )}
                        >
                          {toFa(locale, s)}
                        </button>
                      ))}
                    </div>
                    <input
                      type="range"
                      min={40}
                      max={150}
                      step={5}
                      value={Math.min(150, Math.max(40, num(draft.spacingCm) || 80))}
                      onChange={(e) => patch({ spacingCm: e.target.value })}
                      className="mt-2 w-full accent-primary"
                      aria-label={bi('فاصلهٔ دلخواه', 'Custom spacing')}
                    />
                    <p className="display-num mt-1 text-[11px] text-white/40">
                      {toFa(locale, num(draft.spacingCm))} {bi('سانتی‌متر', 'cm')} · {bi('هر جک', 'each jack')}{' '}
                      <span className="text-primary/80">{(Math.pow(num(draft.spacingCm) / 100, 2)).toFixed(2)}</span> m²
                    </p>
                  </FormField>
                  <FormField label={bi('ارتفاع کار جک (سانتی‌متر)', 'Jack working height (cm)')}>
                    <Input type="number" min={100} value={draft.jackHeightCm} onChange={(e) => patch({ jackHeightCm: e.target.value })} className="display-num" />
                    <p className="mt-1 text-[10.5px] text-white/35">{bi('فاصلهٔ کف تا زیر سقف هنگام بتن‌ریزی.', 'Floor to soffit during the pour.')}</p>
                  </FormField>
                  <FormField label={bi('بار ورق بتن (تن/م.م)', 'Slab load (t/m²)')}>
                    <Input type="number" min={0.4} step={0.1} value={draft.slabLoadTons} onChange={(e) => patch({ slabLoadTons: e.target.value })} className="display-num" />
                    <p className="mt-1 text-[10.5px] text-white/35">{bi('معمولاً ۱٫۰ تا ۱٫۵ برای دال معمولی.', 'Usually 1.0–1.5 for a standard slab.')}</p>
                  </FormField>
                </div>
              </SectionCard>

              {estimate ? (
                <>
                  <SectionCard
                    icon={Gauge}
                    title={bi('نتیجهٔ برآورد سرانگشتی', 'Sizing result')}
                    note={bi('عدد نهایی با بررسی نقشه و بار واقعی توسط کارشناس فنی تأیید می‌شود.', 'The final count is confirmed by our engineer against the drawings and real loads.')}
                  >
                    <div className="grid gap-3.5 sm:grid-cols-4">
                      {[
                        { k: bi('جک در هر طبقه', 'Jacks per floor'), v: formatNumber(estimate.perFloor, locale), tone: 'text-white' },
                        { k: bi('مجموع (گرد شده)', 'Rounded total'), v: formatNumber(estimate.total, locale), tone: 'text-primary' },
                        { k: bi('بار روی هر جک', 'Load per jack'), v: `${toFa(locale, estimate.loadPerJackTons)} t`, tone: loadOk ? 'text-success' : 'text-danger' },
                        { k: bi('گرد کردن', 'Rounded to'), v: formatNumber(estimate.roundTo, locale), tone: 'text-white' }
                      ].map((cell) => (
                        <div key={cell.k} className="rounded-2xl border border-white/[0.07] bg-ink-950/40 p-3.5">
                          <p className="text-[10.5px] text-white/40">{cell.k}</p>
                          <p className={cn('display-num mt-1.5 text-[1.45rem] font-black leading-none', cell.tone)}>{cell.v}</p>
                        </div>
                      ))}
                    </div>

                    <p
                      className={cn(
                        'mt-4 flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-[12px] leading-6',
                        techOk
                          ? 'border-primary/25 bg-primary/[0.06] text-primary/90'
                          : recommended
                            ? 'border-warning/30 bg-warning/[0.07] text-warning'
                            : 'border-danger/30 bg-danger/[0.07] text-danger'
                      )}
                    >
                      {techOk ? <ShieldCheck size={15} className="mt-0.5 shrink-0" /> : <AlertTriangle size={15} className="mt-0.5 shrink-0" />}
                      {recommended
                        ? techOk
                          ? bi(
                              `با فاصلهٔ ${toFa(locale, spacing)} سانتی‌متر هر جک حدود ${toFa(locale, estimate.loadPerJackTons)} تن می‌گیرد و ${recommended.nameFa} تا ${recommended.loadTons} تن بار مجاز دارد؛ ارتفاع ${toFa(locale, num(draft.jackHeightCm))} سانتی‌متر هم در محدودهٔ ${recommended.maxHeightCm} سانتی‌متر این مدل است.`,
                              `At a ${spacing} cm grid each jack takes about ${estimate.loadPerJackTons} t, and ${recommended.code} is rated ${recommended.loadTons} t — your ${num(draft.jackHeightCm)} cm working height also fits.`
                            )
                          : heightOk
                            ? bi(
                                `هیچ مدل موجودی بار ${toFa(locale, estimate.loadPerJackTons)} تن هر جک را در این گام تحمل نمی‌کند؛ گام را تنگ‌تر کنید یا استعلام تأمین ویژه ثبت شود.`,
                                `No catalogue jack carries ${estimate.loadPerJackTons} t at this grid — tighten the spacing or let us quote a special supply.`
                              )
                            : bi(
                                `بار قابل قبول است اما ${recommended.nameFa} فقط تا ${recommended.maxHeightCm} سانتی‌متر باز می‌شود؛ برای ارتفاع خواسته‌شده مدل بلندتر یا جک کمکی لازم است.`,
                                `The load is fine, but ${recommended.code} only extends to ${recommended.maxHeightCm} cm — a taller model or props are needed for the requested height.`
                              )
                        : bi(
                            'در گام و بار انتخابی، مدل آماده‌ای در کاتالوگ نیست. این استعلام به واحد تأمین ویژه می‌رود و کارشناس جایگزین را اعلام می‌کند.',
                            'No off-the-shelf model matches this grid and load. The RFQ is routed to special supply and an engineer proposes an alternative.'
                          )}
                    </p>

                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <div className="surface-soft p-3.5">
                        <p className="text-[11px] text-white/40">{bi('قالب مورد نیاز', 'Formwork required')}</p>
                        <p className="display-num mt-1 text-[1.25rem] font-extrabold">{formatNumber(estimate.formworkM2, locale)} m²</p>
                        <p className="mt-1 text-[10.5px] leading-5 text-white/35">{bi('متراژ هر طبقه × تعداد طبقات.', 'Area per floor × number of floors.')}</p>
                      </div>
                      <div className="surface-soft p-3.5">
                        <p className="text-[11px] text-white/40">{bi('سولجر تقریبی', 'Approx. soldiers')}</p>
                        <p className="display-num mt-1 text-[1.25rem] font-extrabold">{formatNumber(estimate.soldiers, locale)} {bi('شاخه', 'pcs')}</p>
                        <p className="mt-1 text-[10.5px] leading-5 text-white/35">{bi('هر ۶ مترمربع سقف تقریباً یک سولجر ۳ متری.', 'Roughly one 3 m soldier per 6 m² of slab.')}</p>
                      </div>
                    </div>
                  </SectionCard>

                  {recommended ? (
                    <SectionCard
                      icon={Sparkles}
                      title={bi('مدل پیشنهادی', 'Recommended model')}
                      note={bi('بر اساس بار مجاز و ارتفاع کار انتخاب شده است.', 'Selected by allowable load and working height.')}
                    >
                      <div className="flex flex-col gap-4 sm:flex-row">
                        <MaharArt code={recommended.code} kind={recommended.art} className="h-32 w-full shrink-0 rounded-2xl sm:w-44" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-[15px] font-extrabold">{recommended.nameFa}</h3>
                            <span className="font-mono text-[11px] text-primary">{recommended.code}</span>
                            <Badge tone={recommended.price ? 'primary' : 'warning'}>{recommended.price ? bi('قیمت‌دار', 'priced') : bi('استعلامی', 'quote only')}</Badge>
                          </div>
                          <p className="mt-1.5 text-[12px] leading-6 text-white/45">{recommended.blurb}</p>
                          <div className="mt-2.5 flex flex-wrap gap-2 text-[11px]">
                            <span className="chip">{bi('بار مجاز', 'load')}: <b className="display-num text-white/80">{recommended.loadTons}</b> {bi('تن', 't')}</span>
                            <span className="chip">{bi('بیشینهٔ ارتفاع', 'max height')}: <b className="display-num text-white/80">{recommended.maxHeightCm}</b> cm</span>
                            <span className="chip">{bi('زمان تأمین', 'lead')}: <b className="display-num text-white/80">{toFa(locale, recommended.leadDays)}</b> {bi('روز', 'days')}</span>
                          </div>
                          <div className="mt-3.5 flex flex-wrap gap-2">
                            <Button size="sm" onClick={applySuggestedCount}>
                              <Check size={14} /> {bi(`افزودن ${formatNumber(Math.max(recommended.moq, estimate.total), locale)} عدد به اقلام`, `Add ${Math.max(recommended.moq, estimate.total)} units`)}
                            </Button>
                            <Link to={`/product/${recommended.code}`}>
                              <Button size="sm" variant="outline">{bi('برگهٔ فنی', 'Datasheet')}</Button>
                            </Link>
                          </div>
                        </div>
                      </div>

                      {alternatives.length ? (
                        <div className="mt-4 border-t border-white/[0.07] pt-4">
                          <p className="text-[11px] font-semibold text-white/40">{bi('جایگزین‌های قابل بررسی', 'Alternatives worth checking')}</p>
                          <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            {alternatives.map((a) => (
                              <div key={a.code} className="surface-soft flex items-center gap-2.5 p-2.5">
                                <span className="font-mono text-[10.5px] text-primary">{a.code}</span>
                                <p className="min-w-0 flex-1 truncate text-[12px] font-semibold">{a.nameFa}</p>
                                <span className="display-num text-[10.5px] text-white/40">{a.loadTons} t</span>
                                <Button size="sm" variant="ghost" onClick={() => addLine(a)}>
                                  <Plus size={13} />
                                </Button>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </SectionCard>
                  ) : (
                    <div className="surface border-warning/25 bg-warning/[0.05] p-5">
                      <p className="flex items-center gap-2 text-[13px] font-bold text-warning">
                        <AlertTriangle size={16} /> {bi('مدلی با این بار در کاتالوگ نیست', 'No catalog model covers that load')}
                      </p>
                      <p className="mt-1.5 text-[12px] leading-6 text-white/50">
                        {bi(
                          'استعلام را با همین اعداد ارسال کنید؛ واحد فنی مدل ساخت سفارشی یا ترکیب جک و داربست را پیشنهاد می‌دهد.',
                          'Send the request with these figures — our technical unit will propose a custom build or a jack-and-scaffold combination.'
                        )}
                      </p>
                    </div>
                  )}

                  <Link to="/estimator" className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-primary hover:underline">
                    {bi('ماشین‌حساب کامل با نمودار حساسیت فاصله', 'Full estimator with spacing sensitivity chart')} <ArrowLeft size={13} />
                  </Link>
                </>
              ) : (
                <div className="surface p-6">
                  <EmptyState
                    icon={<Ruler size={22} />}
                    title={bi('برای برآورد، متراژ و طبقات لازم است', 'Add area and floors to run the sizing')}
                    description={bi('به مرحلهٔ اول برگردید و متراژ سقف هر طبقه را وارد کنید.', 'Return to step one and enter the slab area per floor.')}
                    action={<Button size="sm" onClick={() => goTo(0)}>{bi('ویرایش مشخصات پروژه', 'Edit project details')}</Button>}
                  />
                </div>
              )}
            </>
          ) : null}

          {/* ── STEP 4 — delivery ── */}
          {draft.step === 3 ? (
            <>
              <SectionCard
                icon={Truck}
                title={bi('شرایط تحویل', 'Delivery terms')}
                note={bi('زمان‌بندی تحویل با دور کارگاه شما هماهنگ می‌شود؛ مرحله‌بندی را در یادداشت بنویسید.', 'Delivery is planned around your site cycle — describe staging in the note.')}
                error={errors.when || errors.delivery}
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label={bi('روش حمل', 'Freight method')}>
                    <div className="flex flex-wrap gap-2">
                      {DELIVERY_METHODS.map((m) => (
                        <button
                          key={m}
                          onClick={() => patch({ delivery: m })}
                          className={cn(
                            'rounded-xl border px-3.5 py-2 text-xs font-semibold transition active:scale-[0.97]',
                            draft.delivery === m ? 'border-primary/40 bg-primary/10 text-primary' : 'border-white/10 bg-white/[0.03] text-white/50 hover:text-white'
                          )}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1 text-[10.5px] text-white/35">{bi('مسطحه برای بار بلند، چال برای بار فله، ترانزیت مستقیم از مبدأ.', 'Flatbed for long loads, tipper for bulk, direct transit from origin.')}</p>
                  </FormField>
                  <FormField label={bi('تاریخ مورد نظر برای تحویل', 'Requested delivery date')} error={errors.when}>
                    <Input type="date" dir="ltr" min={dayKey(new Date())} value={draft.when} onChange={(e) => patch({ when: e.target.value })} className="display-num" />
                    <p className="mt-1 text-[10.5px] text-white/35">
                      {bi('تاریخ قطعی پس از صدور پیش‌فاکتور و تأیید موجودی اعلام می‌شود.', 'The firm date follows proforma issue and stock confirmation.')}
                    </p>
                  </FormField>
                  <FormField label={bi('ارجاع داخلی / شمارهٔ درخواست', 'Internal reference / requisition no.')} className="sm:col-span-2">
                    <Input value={draft.reference} onChange={(e) => patch({ reference: e.target.value })} placeholder="PO-۱۴۰۵-۳۳۲" className="display-num" />
                  </FormField>
                  <FormField label={bi('پیوست (نام فایل)', 'Attachment (file name)')} className="sm:col-span-2" hint={bi('در این نسخه بارگذاری فایل فعال نیست؛ نام فایل را بنویسید و در تماس ارسال کنید.', 'Upload is disabled in this build — note the file name and send it on the call.')}>
                    <div className="relative">
                      <Paperclip size={15} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-white/30" />
                      <Input value={draft.attachment} onChange={(e) => patch({ attachment: e.target.value })} placeholder="nakhshe-chidman-saghf.pdf" className="ps-10" dir="ltr" />
                    </div>
                  </FormField>
                  <div className="sm:col-span-2">
                    <span className="label">{bi('اولویت', 'Priority')}</span>
                    <div className="flex flex-wrap gap-2">
                      {(['normal', 'urgent'] as const).map((p) => (
                        <button
                          key={p}
                          onClick={() => patch({ priority: p })}
                          className={cn(
                            'rounded-xl border px-4 py-2.5 text-[12px] font-semibold transition active:scale-[0.97]',
                            draft.priority === p
                              ? p === 'urgent'
                                ? 'border-warning/45 bg-warning/10 text-warning'
                                : 'border-primary/40 bg-primary/10 text-primary'
                              : 'border-white/10 bg-white/[0.03] text-white/50 hover:text-white'
                          )}
                        >
                          {p === 'urgent' ? <Zap size={13} className="inline-block" /> : <CalendarDays size={13} className="inline-block" />}{' '}
                          {p === 'urgent' ? bi('فوری — بتن‌ریزی نزدیک', 'Urgent — pour is imminent') : bi('عادی — طبق برنامه', 'Normal — on schedule')}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[10.5px] text-white/35">
                      {bi('اولویت فوری باعث تداخل با صف سفارش‌های دیگر می‌شود؛ فقط برای تاریخ‌های قطع استفاده شود.', 'Urgent requests jump the queue — reserve it for firm pour dates.')}
                    </p>
                  </div>
                </div>
              </SectionCard>

              <SectionCard
                icon={MapPin}
                title={bi('نشانی کارگاه', 'Site address')}
                note={bi('از آدرس‌های ثبت‌شدهٔ شرکت انتخاب کنید یا آدرس جدید بسازید.', 'Pick one of your saved company addresses, or create a new one.')}
                error={errors.siteAddress}
                aside={
                  company ? (
                    <Button variant="outline" size="sm" onClick={() => setAddressOpen(true)}>
                      <Plus size={14} /> {bi('آدرس جدید', 'New address')}
                    </Button>
                  ) : null
                }
              >
                {!company ? (
                  <p className="mb-3 flex items-start gap-2 rounded-2xl border border-warning/25 bg-warning/[0.06] px-3.5 py-2.5 text-[11.5px] leading-6 text-warning/85">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                    {bi('پروندهٔ شرکتی برای حساب شما ثبت نشده، بنابراین آدرس ذخیره نمی‌شود. نشانی را دستی وارد کنید.', 'Your account has no company record, so addresses cannot be saved. Type the site address manually.')}
                  </p>
                ) : null}
                {addresses.length ? (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {addresses.map((a) => (
                      <button
                        key={a.id}
                        onClick={() => patch({ addressId: a.id, siteAddress: `${a.city} — ${a.street}` })}
                        className={cn(
                          'surface-soft p-3.5 text-start transition',
                          draft.addressId === a.id ? 'border-primary/45 bg-primary/[0.07]' : 'hover:border-white/25'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[12.5px] font-bold">{a.label}</p>
                          {a.isDefault ? <Badge tone="primary">{bi('پیش‌فرض', 'default')}</Badge> : null}
                        </div>
                        <p className="mt-1 text-[11px] leading-6 text-white/45">{a.city} — {a.street}</p>
                        <p className="mt-1 text-[10.5px] text-white/35" dir="ltr">{a.receiver} · {a.receiverPhone}</p>
                        {a.notes ? <p className="mt-1 text-[10.5px] text-white/30">{bi('یادداشت: ', 'Note: ')}{a.notes}</p> : null}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="mb-3 text-[12px] text-white/40">{bi('آدرسی ذخیره نشده است.', 'No saved addresses yet.')}</p>
                )}
                <FormField label={bi('نشانی نهایی مقصد', 'Final destination address')} className="mt-4" error={errors.siteAddress}>
                  <Textarea value={draft.siteAddress} onChange={(e) => patch({ siteAddress: e.target.value })} className="min-h-20" placeholder={bi('تهران، جاده ساوجبلاغ، کیلومتر ۲۲، شهرک صنعتی شمس‌آباد بلوک ب۱۴', 'Tehran, Savojbolagh Rd, km 22, Shamsabad Industrial City, block B14')} />
                </FormField>
              </SectionCard>
            </>
          ) : null}

          {/* ── STEP 5 — review ── */}
          {draft.step === 4 ? (
            <>
              <SectionCard
                icon={ClipboardCheck}
                title={bi('بازبینی نهایی', 'Final review')}
                note={bi('پیش از ارسال یک بار مرور کنید؛ پس از ثبت، فقط از طریق تیکت قابل ویرایش است.', 'Check before sending — after submission edits go through a support ticket.')}
              >
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {[
                    { k: bi('پروژه', 'Project'), v: draft.projectName, icon: Building2 },
                    { k: bi('نوع / مرحله', 'Type / stage'), v: `${draft.projectType} · ${draft.stage}`, icon: Layers },
                    { k: bi('شهر', 'City'), v: draft.city, icon: MapPin },
                    { k: bi('متراژ × طبقات', 'Area × floors'), v: `${formatNumber(area, locale)} m² × ${formatNumber(floors, locale)}`, icon: Ruler },
                    { k: bi('روش حمل', 'Freight'), v: draft.delivery, icon: Truck },
                    { k: bi('تحویل مورد نظر', 'Requested date'), v: draft.when ? formatDate(draft.when, locale) : '—', icon: CalendarDays }
                  ].map((row) => (
                    <div key={row.k} className="surface-soft flex items-start gap-2.5 p-3">
                      <row.icon size={15} className="mt-0.5 shrink-0 text-primary/70" />
                      <div className="min-w-0">
                        <p className="text-[10.5px] text-white/40">{row.k}</p>
                        <p className="display-num truncate text-[12.5px] font-semibold">{row.v}</p>
                      </div>
                      <button onClick={() => goTo(0)} className="ms-auto shrink-0 text-[10.5px] font-semibold text-primary hover:underline">
                        {bi('ویرایش', 'edit')}
                      </button>
                    </div>
                  ))}
                </div>

                <div className="mt-5 overflow-x-auto">
                  <table className="w-full min-w-[34rem] text-start text-[12px]">
                    <thead>
                      <tr className="border-b border-white/10 text-[10.5px] text-white/40">
                        <th className="py-2 pe-2 text-start font-semibold">{bi('قلم', 'Line')}</th>
                        <th className="px-2 py-2 text-start font-semibold">{bi('تعداد', 'Qty')}</th>
                        <th className="px-2 py-2 text-start font-semibold">{bi('واحد قیمت', 'Unit price')}</th>
                        <th className="px-2 py-2 text-start font-semibold">{bi('تخفیف', 'Disc.')}</th>
                        <th className="px-2 py-2 text-end font-semibold">{bi('جمع', 'Amount')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {lines.map((i) => {
                        const p = productOf(i.code);
                        if (!p) return null;
                        const l = estimateLine(p, i.qty);
                        return (
                          <tr key={i.code}>
                            <td className="py-2.5 pe-2">
                              <p className="font-semibold">{p.nameFa}</p>
                              <p className="font-mono text-[10px] text-white/35">{p.code}{i.note ? ` · ${i.note}` : ''}</p>
                            </td>
                            <td className="display-num px-2 py-2.5">{formatNumber(i.qty, locale)}</td>
                            <td className="display-num px-2 py-2.5">{p.price ? formatCurrency(p.price, locale) : bi('استعلامی', 'req.')}</td>
                            <td className="display-num px-2 py-2.5">{l.discountPct ? `%${toFa(locale, l.discountPct)}` : '—'}</td>
                            <td className="display-num px-2 py-2.5 text-end font-semibold">{p.price ? formatCurrency(lineTotal(l), locale) : '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl border border-white/[0.07] bg-ink-950/40 p-3.5">
                    <p className="text-[10.5px] text-white/40">{bi('تعداد اقلام', 'Lines')}</p>
                    <p className="display-num mt-1 text-[1.35rem] font-extrabold">{formatNumber(lines.length, locale)}</p>
                  </div>
                  <div className="rounded-2xl border border-white/[0.07] bg-ink-950/40 p-3.5">
                    <p className="text-[10.5px] text-white/40">{bi('مجموع واحدها', 'Total units')}</p>
                    <p className="display-num mt-1 text-[1.35rem] font-extrabold">{formatNumber(totalUnits, locale)}</p>
                  </div>
                  <div className="rounded-2xl border border-primary/20 bg-primary/[0.07] p-3.5">
                    <p className="text-[10.5px] text-white/50">{bi('ارزش تقریبی (با تخفیف حجمی)', 'Indicative value (with volume discount)')}</p>
                    <p className="display-num mt-1 text-[1.2rem] font-extrabold text-primary">{formatCurrency(estimatedValue, locale)}</p>
                  </div>
                </div>

                {quoteOnlyLines.length ? (
                  <p className="mt-3 flex items-start gap-2 rounded-2xl border border-warning/25 bg-warning/[0.06] px-3.5 py-2.5 text-[11.5px] leading-6 text-warning/85">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                    {bi(
                      `${formatNumber(quoteOnlyLines.length, locale)} قلم از فهرست قیمت اعلامی ندارد (سفارشی یا نیازمند استعلام)؛ مبلغ کل ناقص است و پیش‌فاکتور پس از بررسی فنی صادر می‌شود.`,
                      `${quoteOnlyLines.length} line(s) carry no published price (custom or quote-only); the total is partial and the proforma follows the technical review.`
                    )}
                  </p>
                ) : null}

                {draft.brief || draft.itemNote ? (
                  <div className="mt-3 surface-soft space-y-2 p-3.5">
                    {draft.brief ? (
                      <p className="flex items-start gap-2 text-[11.5px] leading-6 text-white/50">
                        <StickyNote size={13} className="mt-0.5 shrink-0 text-primary/60" /> <b className="text-white/70">{bi('توضیح پروژه:', 'Brief:')}</b> {draft.brief}
                      </p>
                    ) : null}
                    {draft.itemNote ? (
                      <p className="flex items-start gap-2 text-[11.5px] leading-6 text-white/50">
                        <StickyNote size={13} className="mt-0.5 shrink-0 text-primary/60" /> <b className="text-white/70">{bi('یادداشت اقلام:', 'Line note:')}</b> {draft.itemNote}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </SectionCard>
            </>
          ) : null}

          {/* ── nav buttons ── */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <Button variant="ghost" onClick={back} disabled={draft.step === 0}>
              <ArrowRight size={16} /> {bi('مرحلهٔ قبل', 'Back')}
            </Button>
            {draft.step < STEP_LABELS.length - 1 ? (
              <Button onClick={next}>
                {bi('مرحلهٔ بعد', 'Continue')} <ArrowLeft size={16} />
              </Button>
            ) : (
              <Button size="lg" onClick={send} disabled={sending || !lines.length}>
                {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                {sending ? bi('در حال ارسال…', 'Submitting…') : bi('ارسال استعلام به واحد فروش', 'Send RFQ to sales')}
              </Button>
            )}
          </div>
        </div>

        {/* ══ sticky summary ══ */}
        <aside className="space-y-3.5 lg:sticky lg:top-24">
          <div className="surface p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[13.5px] font-extrabold">{bi('خلاصهٔ استعلام', 'RFQ summary')}</h2>
              <Badge tone="muted">{STEP_LABELS[draft.step].label}</Badge>
            </div>
            <p className="mt-2 text-[11.5px] leading-6 text-white/45">
              {draft.projectName || bi('نام پروژه را در مرحلهٔ اول بنویسید.', 'Name the project in step one.')}
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              {[
                { k: bi('قلم', 'lines'), v: formatNumber(lines.length, locale) },
                { k: bi('واحد', 'units'), v: formatNumber(totalUnits, locale) },
                { k: bi('مرحله', 'step'), v: `${formatNumber(draft.step + 1, locale)}/${formatNumber(STEP_LABELS.length, locale)}` }
              ].map((c) => (
                <div key={c.k} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] px-2 py-2.5">
                  <p className="display-num text-[15px] font-extrabold text-primary">{c.v}</p>
                  <p className="mt-0.5 text-[10px] text-white/35">{c.k}</p>
                </div>
              ))}
            </div>

            <div className="mt-3.5 border-t border-white/[0.07] pt-3">
              <p className="text-[11px] font-semibold text-white/45">{bi('فهرست جاری اقلام', 'Current line list')}</p>
              {lines.length ? (
                <ul className="mt-2 max-h-64 space-y-1.5 overflow-y-auto pe-1">
                  {lines.map((i) => {
                    const p = productOf(i.code);
                    if (!p) return null;
                    return (
                      <li key={i.code} className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-2.5 py-2">
                        <span className="font-mono text-[10px] text-primary/80">{p.code}</span>
                        <span className="min-w-0 flex-1 truncate text-[11.5px]">{p.nameFa}</span>
                        <span className="display-num shrink-0 text-[11px] font-bold">{formatNumber(i.qty, locale)}</span>
                        <button onClick={() => removeLine(p.code)} className="shrink-0 text-white/30 transition hover:text-danger" aria-label={bi('حذف', 'remove')}>
                          <X size={13} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-2 text-[11.5px] text-white/35">{bi('خالی — در مرحلهٔ اقلام اضافه کنید.', 'Empty — add lines in the items step.')}</p>
              )}
            </div>

            <div className="mt-3.5 flex items-center justify-between rounded-2xl border border-primary/20 bg-primary/[0.07] px-3.5 py-2.5">
              <span className="text-[11px] text-white/55">{bi('ارزش تقریبی', 'Indicative value')}</span>
              <span className="display-num text-[13px] font-extrabold text-primary">{formatCurrency(estimatedValue, locale)}</span>
            </div>
            <button onClick={() => { storage.remove(DRAFT_KEY); setDraft(emptyDraft()); setFurthest(0); setErrors({}); toast(bi('پیش‌نویس پاک شد', 'Draft cleared'), 'info'); }} className="mt-2.5 w-full text-center text-[11px] font-semibold text-white/35 transition hover:text-danger">
              {bi('پاک کردن پیش‌نویس این دستگاه', 'Clear the draft on this device')}
            </button>
          </div>

          <div className="surface p-4 sm:p-5">
            <p className="text-[11px] font-semibold text-white/45">{bi('قوانین مؤثر روی این استعلام', 'Rules applied to this request')}</p>
            <ul className="mt-2.5 space-y-2 text-[11px] leading-6 text-white/45">
              <li className="flex items-start gap-2">
                <Check size={13} className="mt-0.5 shrink-0 text-primary/70" />
                {bi('تخفیف حجمی از ۱۰۰ عدد (٪۳)، ۳۰۰ عدد (٪۵) و ۵۰۰ عدد (٪۸) اعمال می‌شود.', 'Volume discounts start at 100 pcs (3%), 300 pcs (5%) and 500 pcs (8%).')}
              </li>
              <li className="flex items-start gap-2">
                <Check size={13} className="mt-0.5 shrink-0 text-primary/70" />
                {bi(`پیش‌فاکتور ${db.settings.quoteValidDays} روز اعتبار دارد و مالیات بر ارزش افزوده جدا محاسبه می‌شود.`, `Proformas stay valid ${db.settings.quoteValidDays} days; VAT is calculated separately.`)}
              </li>
              <li className="flex items-start gap-2">
                <Check size={13} className="mt-0.5 shrink-0 text-primary/70" />
                {bi(`ارسال رایگان از ${formatCurrency(db.settings.freeShippingFrom, locale)} خالص، در غیر این صورت ${formatCurrency(db.settings.shippingFlat, locale)}.`, `Free freight above ${db.settings.freeShippingFrom} net, otherwise ${db.settings.shippingFlat}.`)}
              </li>
              <li className="flex items-start gap-2">
                <ShieldCheck size={13} className="mt-0.5 shrink-0 text-primary/70" />
                {bi(`پاسخ کارشناس فروش تا ${db.settings.responseSlaHours} ساعت کاری.`, `Sales engineer replies within ${db.settings.responseSlaHours} working hours.`)}
              </li>
            </ul>
          </div>
        </aside>
      </div>

      <AddressModal
        open={addressOpen}
        onClose={() => setAddressOpen(false)}
        companyId={company?.id ?? ''}
        onSave={(a) => {
          saveAddress(a);
          patch({ addressId: a.id, siteAddress: `${a.city} — ${a.street}` });
          setAddressOpen(false);
          toast(bi('آدرس ذخیره شد', 'Address saved'), 'success');
        }}
        cityFallback={draft.city}
        receiverFallback={user.nameFa}
        phoneFallback={user.phone}
      />
    </Shell>
  );
}

/* ── small presentational helpers, local to this page ────────────────── */

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-ink-900 text-white">
      <PublicHeader />
      {children}
      <PublicFooter />
    </div>
  );
}

function SectionCard({
  icon: Icon,
  title,
  note,
  children,
  aside,
  error
}: {
  icon: typeof Boxes;
  title: string;
  note?: string;
  children: ReactNode;
  aside?: ReactNode;
  error?: string;
}) {
  return (
    <section className="surface p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
            <Icon size={17} />
          </span>
          <div>
            <h2 className="text-[15px] font-extrabold leading-6">{title}</h2>
            {note ? <p className="mt-1 max-w-2xl text-[11.5px] leading-6 text-white/40">{note}</p> : null}
          </div>
        </div>
        {aside}
      </div>
      {error ? (
        <p className="mb-3 flex items-center gap-1.5 rounded-2xl border border-danger/30 bg-danger/[0.08] px-3.5 py-2 text-[11.5px] font-semibold text-danger">
          <AlertTriangle size={13} /> {error}
        </p>
      ) : null}
      {children}
    </section>
  );
}

function FormField({
  label,
  hint,
  error,
  className,
  children
}: {
  label: string;
  hint?: string;
  error?: string;
  className?: string;
  children: ReactNode
}) {
  return (
    <div className={className}>
      <span className="label">{label}</span>
      {children}
      {error ? (
        <p className="mt-1 text-[11px] font-semibold text-danger">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-[10.5px] leading-5 text-white/35">{hint}</p>
      ) : null}
    </div>
  );
}

function AddressModal({
  open,
  onClose,
  companyId,
  onSave,
  cityFallback,
  receiverFallback,
  phoneFallback
}: {
  open: boolean;
  onClose: () => void;
  companyId: string;
  onSave: (a: Address) => void;
  cityFallback: string;
  receiverFallback: string;
  phoneFallback: string;
}) {
  const bi = useBi();
  const [form, setForm] = useState({
    label: '',
    city: cityFallback,
    street: '',
    receiver: receiverFallback,
    receiverPhone: phoneFallback,
    postalCode: '',
    notes: '',
    isDefault: false
  });
  const [touched, setTouched] = useState(false);
  const invalid = form.label.trim().length < 2 || form.street.trim().length < 8;

  useEffect(() => {
    if (open) setForm((f) => ({ ...f, city: cityFallback, receiver: receiverFallback, receiverPhone: phoneFallback }));
  }, [open, cityFallback, receiverFallback, phoneFallback]);

  if (!companyId) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={bi('آدرس کارگاه جدید', 'New site address')}
      description={bi('این آدرس در پروندهٔ شرکت ذخیره و برای سفارش‌ها قابل انتخاب می‌شود.', 'Saved to your company record and selectable for orders.')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{bi('انصراف', 'Cancel')}</Button>
          <Button
            onClick={() => {
              setTouched(true);
              if (invalid) return;
              onSave({ id: uid('ad'), companyId, ...form, label: form.label.trim(), street: form.street.trim() });
            }}
          >
            <Check size={15} /> {bi('ذخیرهٔ آدرس', 'Save address')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3.5 sm:grid-cols-2">
        <FormField label={bi('عنوان آدرس', 'Address label')} error={touched && form.label.trim().length < 2 ? bi('عنوان را بنویسید.', 'Add a label.') : undefined}>
          <Input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder={bi('برج آرمان ۲ — مرحله ۴', 'Arman Tower 2 — phase 4')} data-autofocus />
        </FormField>
        <FormField label={bi('شهر', 'City')}>
          <Select value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })}>
            {CITIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </Select>
        </FormField>
        <FormField label={bi('نشانی کامل', 'Full street address')} className="sm:col-span-2" error={touched && form.street.trim().length < 8 ? bi('نشانی را کامل بنویسید.', 'Write the full address.') : undefined}>
          <Input value={form.street} onChange={(e) => setForm({ ...form, street: e.target.value })} placeholder={bi('خیابان، کوچه، پلاک', 'Street, lane, plaque no.')} />
        </FormField>
        <FormField label={bi('تحویل‌گیرنده', 'Receiver')}>
          <Input value={form.receiver} onChange={(e) => setForm({ ...form, receiver: e.target.value })} />
        </FormField>
        <FormField label={bi('تماس تحویل‌گیرنده', 'Receiver phone')}>
          <Input value={form.receiverPhone} onChange={(e) => setForm({ ...form, receiverPhone: e.target.value })} dir="ltr" />
        </FormField>
        <FormField label={bi('کد پستی', 'Postal code')}>
          <Input value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} dir="ltr" className="display-num" />
        </FormField>
        <FormField label={bi('محدودیت بارگیری', 'Loading constraints')} hint={bi('ساعت تردد، جرثقیل، محدودیت تناژ.', 'Access hours, crane, tonnage limits.')}>
          <Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder={bi('تحویل فقط ۷ تا ۱۱ صبح', 'Delivery 07:00–11:00 only')} />
        </FormField>
        <label className="flex items-center gap-2.5 text-[12px] text-white/60 sm:col-span-2">
          <input type="checkbox" checked={form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} className="size-4 accent-primary" />
          {bi('این آدرس پیش‌فرض سفارش‌ها باشد', 'Make this the default delivery address')}
        </label>
      </div>
    </Modal>
  );
}
