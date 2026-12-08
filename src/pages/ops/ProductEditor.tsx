/**
 * Ops — product editor.
 * One form for every Product field, with a live technical-art preview, a
 * validation rail and honest handling of the store limits (code is immutable,
 * stock writes belong on the warehouse page).
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Link } from '@/components/ops-link';
import { AlertTriangle, Archive, ArrowRight, Check, CircleDollarSign, Eye, Hash, Info, Plus, Save, Search, ShieldCheck, Tag, Trash2, X } from 'lucide-react';
import type { Product, ProductStatus, ProductUnit, Spec } from '@/types/mahar';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Textarea } from '@/components/ui';
import { ART_KINDS, MaharArt } from '@/components/mahar-art';
import { ProductCard } from '@/components/product-card';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import { CATEGORY_OPTIONS, can, currentUser, productByCode, ROLE_LABEL_FA, stockState } from '@/lib/mahar';
import { STATUS_LABEL } from '@/data/mahar/catalog';
import { formatCurrency, formatDateTime, formatNumber } from '@/lib/format';
import { useBi, useLocale } from '@/lib/bi';
import { cn, relativeTime } from '@/lib/utils';

const UNITS: ProductUnit[] = ['عدد', 'ست', 'مترمربع', 'شاخه', 'جفت', 'کیلوگرم', 'بسته'];
const STATUSES: ProductStatus[] = ['ok', 'info', 'warn', 'custom'];
const NUM_KEYS = ['price', 'moq', 'leadDays', 'stockQty', 'reservedQty', 'minStock', 'unitCost'] as const;
type NumKey = (typeof NUM_KEYS)[number];
type Numbers = Record<NumKey, string>;

interface Draft {
  code: string;
  family: string;
  nameFa: string;
  nameEn: string;
  catId: number;
  status: ProductStatus;
  unit: ProductUnit;
  weightKg: string;
  maxHeightCm: string;
  loadTons: string;
  blurb: string;
  art: string;
  warehouse: string;
  updatedAt: string;
  featured: boolean;
  active: boolean;
}

const blankNumbers = (): Numbers => ({ price: '', moq: '10', leadDays: '5', stockQty: '0', reservedQty: '0', minStock: '0', unitCost: '' });

const num = (v: string): number => {
  const parsed = Number(String(v).replace(/[^\d.-]/g, ''));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
};

/** numeric-or-dash technical strings are the MAHAR convention (e.g. ۱٫۵ or —). */
const technicalOk = (v: string): boolean => !v.trim() || v.trim() === '—' || /^[۰-۹0-9][۰-۹0-9٫.]*$/.test(v.trim());

export default function ProductEditor() {
  const bi = useBi();
  const locale = useLocale();
  const params = useParams<{ code?: string }>();
  const navigate = useNavigate();
  const db = useMahar();
  const toast = useUi((s) => s.toast);
  const saveProduct = useMahar((s) => s.saveProduct);
  const toggleProductActive = useMahar((s) => s.toggleProductActive);
  const newProductCode = useMahar((s) => s.newProductCode);

  const role = currentUser(db)?.role;
  const mayEdit = can(role, 'catalog.edit');
  const roleLabel = role ? ROLE_LABEL_FA[role] : bi('بدون نقش', 'no role');
  const lockReason = bi(`نقش «${roleLabel}» اجازهٔ ویرایش کاتالوگ را ندارد`, `${roleLabel} may not edit the catalog`);

  const routeCode = params.code && params.code !== 'new' ? params.code : '';
  const existing = routeCode ? productByCode(db, routeCode) : undefined;

  const [isNew, setIsNew] = useState(!routeCode);
  const [draft, setDraft] = useState<Draft>(() =>
    existing
      ? {
          code: existing.code,
          family: existing.family,
          nameFa: existing.nameFa,
          nameEn: existing.nameEn,
          catId: existing.catId,
          status: existing.status,
          unit: existing.unit,
          weightKg: existing.weightKg,
          maxHeightCm: existing.maxHeightCm,
          loadTons: existing.loadTons,
          blurb: existing.blurb,
          art: existing.art,
          warehouse: existing.warehouse,
          updatedAt: existing.updatedAt,
          featured: existing.featured,
          active: existing.active
        }
      : {
          code: '',
          family: '',
          nameFa: '',
          nameEn: '',
          catId: CATEGORY_OPTIONS[0]?.value ?? 0,
          status: 'ok',
          unit: 'عدد',
          weightKg: '',
          maxHeightCm: '',
          loadTons: '',
          blurb: '',
          art: 'jack',
          warehouse: 'انبار مرکزی — پرند',
          updatedAt: '',
          featured: false,
          active: true
        }
  );
  const [numbers, setNumbers] = useState<Numbers>(() =>
    existing ? NUM_KEYS.reduce<Numbers>((acc, k) => ({ ...acc, [k]: String(existing[k]) }), { price: '', moq: '', leadDays: '', stockQty: '', reservedQty: '', minStock: '', unitCost: '' }) : blankNumbers()
  );
  const [specs, setSpecs] = useState<Spec[]>(() => (existing ? existing.specs.map((s) => ({ ...s })) : []));
  const [tags, setTags] = useState<string[]>(() => (existing ? [...existing.tags] : []));
  const [tagInput, setTagInput] = useState('');
  const [dirty, setDirty] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);

  /** new codes come from the store sequence so they never collide on first write */
  useEffect(() => {
    if (!routeCode) setDraft((d) => (d.code ? d : { ...d, code: newProductCode() }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [dirty]);

  const patch = (p: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...p }));
    setDirty(true);
  };
  const patchNum = (k: NumKey, v: string) => {
    setNumbers((n) => ({ ...n, [k]: v }));
    setDirty(true);
  };

  const built: Product = {
    ...draft,
    price: num(numbers.price),
    moq: num(numbers.moq),
    leadDays: num(numbers.leadDays),
    stockQty: num(numbers.stockQty),
    reservedQty: num(numbers.reservedQty),
    minStock: num(numbers.minStock),
    unitCost: num(numbers.unitCost),
    specs: specs.filter((s) => s.label.trim() || s.value.trim()),
    tags: tags.map((t) => t.trim()).filter(Boolean),
    updatedAt: draft.updatedAt || new Date().toISOString()
  };

  const codeTaken = isNew && db.products.some((p) => p.code.trim() === built.code.trim());

  const issues = useMemo(() => {
    const errors: string[] = [];
    const warns: string[] = [];
    if (!built.code.trim()) errors.push(bi('کد کالا خالی است', 'Code is empty'));
    else if (/\s/.test(built.code.trim())) errors.push(bi('کد نباید فاصله داشته باشد', 'Code must not contain spaces'));
    if (codeTaken) errors.push(bi('این کد قبلاً ثبت شده است', 'This code already exists'));
    if (!built.nameFa.trim()) errors.push(bi('نام فارسی الزامی است', 'Persian name is required'));
    if (!built.family.trim()) errors.push(bi('نام خانواده الزامی است', 'Family is required'));
    if (built.moq < 1) errors.push(bi('حداقل سفارش باید ۱ یا بیشتر باشد', 'MOQ must be at least 1'));
    if (built.reservedQty > built.stockQty) errors.push(bi('رزروشده از موجودی بیشتر است', 'Reserved exceeds stock on hand'));
    if (!built.blurb.trim()) warns.push(bi('توضیح کوتاه خالی است؛ کاتالوگ ضعیف نمایش داده می‌شود', 'Empty blurb weakens the listing'));
    if (built.nameEn.trim().length < 3) warns.push(bi('نام انگلیسی کوتاه یا خالی است', 'English name is short or empty'));
    if (specs.length < 2) warns.push(bi('کمتر از دو مشخصهٔ فنی ثبت شده است', 'Fewer than two technical specs'));
    if (!built.tags.length) warns.push(bi('بدون برچسب، جستجوی کاتالوگ این کالا را پیدا نمی‌کند', 'Without tags the catalog search misses it'));
    if (!technicalOk(built.weightKg)) warns.push(bi('وزن باید عدد (مثلاً ۸٫۴) یا «—» باشد', 'Weight must be numeric or a dash'));
    if (!technicalOk(built.loadTons)) warns.push(bi('بار مجاز باید عدد (مثلاً ۱٫۵) یا «—» باشد', 'Load must be numeric or a dash'));
    if (!technicalOk(built.maxHeightCm)) warns.push(bi('ارتفاع باید عدد یا «قابل تنظیم» باشد', 'Height should be numeric or a note'));
    if (built.price === 0) warns.push(bi('قیمت صفر ⇒ کالا فقط-استعلامی است و به سبد خرید اضافه نمی‌شود؛ خریدار باید استعلام بفرستد.', 'Zero price makes this quote-only: no cart, RFQ only'));
    if (built.price > 0 && built.unitCost > built.price) warns.push(bi('بهای تمام‌شده از قیمت فروش بیشتر است', 'Unit cost is above the sell price'));
    if (built.leadDays > 20) warns.push(bi('زمان آماده‌سازی بیش از ۲۰ روز است', 'Lead time above 20 days'));
    if (built.active && built.minStock === 0) warns.push(bi('نقطهٔ سفارش تنظیم نشده؛ هشدار موجودی فعال نمی‌شود', 'No reorder point, so stock alerts stay silent'));
    return { errors, warns };
  }, [built, codeTaken, specs.length, bi]);

  const margin = built.price > 0 ? Math.round(((built.price - built.unitCost) / built.price) * 100) : 0;
  const stock = stockState(built);
  const free = built.stockQty - built.reservedQty;
  const coverPct = built.stockQty > 0 ? Math.max(2, Math.min(100, Math.round((free / built.stockQty) * 100))) : 0;
  const catName = CATEGORY_OPTIONS.find((c) => c.value === draft.catId)?.label ?? '';

  const commit = (after: 'list' | 'stay') => {
    if (!mayEdit) return;
    if (issues.errors.length) {
      toast(issues.errors[0], 'error');
      return;
    }
    saveProduct(built);
    setDirty(false);
    if (after === 'stay') {
      setIsNew(false);
      toast(bi(`${built.code} ذخیره شد؛ می‌توانید ادامه دهید`, `${built.code} saved — keep editing`), 'success');
      return;
    }
    toast(bi(`${built.code} ذخیره و به کاتالوگ بازگشتید`, `${built.code} saved`), 'success');
    navigate('/ops/products');
  };

  const tryLeave = () => {
    if (dirty) setLeaveOpen(true);
    else navigate('/ops/products');
  };

  const addTag = (raw: string) => {
    const next = raw
      .split(/[,،]/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (!next.length) return;
    setTags((list) => Array.from(new Set([...list, ...next])));
    setTagInput('');
    setDirty(true);
  };

  if (routeCode && !existing) {
    return (
      <div>
        <PageHeader eyebrow={bi('کاتالوگ', 'Catalog')} title={bi('کد یافت نشد', 'Code not found')} />
        <EmptyState
          icon={<Search size={22} />}
          title={bi(`هیچ کالایی با کد ${routeCode} ثبت نشده`, `No product with code ${routeCode}`)}
          description={bi('ممکن است حذف یا نامش تغییر کرده باشد.', 'It may be archived or renamed.')}
          action={
            <Link to="/ops/products">
              <Button size="sm">{bi('بازگشت به کاتالوگ', 'Back to catalog')}</Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow={
          <span className="inline-flex items-center gap-2">
            {bi('کاتالوگ', 'Catalog')} <span className="font-mono text-primary/70">{built.code || '—'}</span>
          </span>
        }
        title={isNew ? bi('ثبت کالای جدید', 'New product') : bi(`ویرایش ${existing?.nameFa ?? built.code}`, `Edit ${existing?.nameFa ?? built.code}`)}
        subtitle={bi(
          'همهٔ فیلدهای کالا همین‌جا نوشته می‌شود. ذخیره، زمان «آخرین تغییر» را خودکار به‌روز می‌کند.',
          'Every product field lives here. Saving refreshes the updatedAt stamp automatically.'
        )}
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={tryLeave}>
              <ArrowRight size={15} /> {bi('بازگشت', 'Back')}
            </Button>
            <Button variant="outline" size="sm" disabled={!mayEdit} title={lockReason} onClick={() => commit('stay')}>
              <Plus size={15} /> {bi('ذخیره و ادامه', 'Save & keep editing')}
            </Button>
            <Button size="sm" disabled={!mayEdit || Boolean(issues.errors.length)} title={issues.errors.length ? issues.errors[0] : lockReason} onClick={() => commit('list')}>
              <Save size={15} /> {bi('ذخیره', 'Save')}
            </Button>
          </>
        }
      />

      {dirty ? (
        <div className="surface-soft mb-3.5 flex items-center gap-2 px-3.5 py-2.5 text-[11.5px] text-warning">
          <AlertTriangle size={13} /> {bi('تغییرات ذخیره‌نشده دارید.', 'You have unsaved changes.')}
        </div>
      ) : null}
      {!mayEdit ? (
        <div className="surface-soft mb-3.5 flex items-start gap-2.5 px-3.5 py-2.5 text-[11.5px] text-white/55">
          <ShieldCheck size={14} className="mt-0.5 shrink-0 text-steel" /> {lockReason}
        </div>
      ) : null}

      <div className="grid gap-3.5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        {/* ── form ── */}
        <div className="space-y-3.5">
          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('شناسه هویت کالا', 'Identity')}</h2>
            <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
              <Field label={bi('کد کالا', 'Code')} hint={isNew ? bi('از شماره‌گذاری خودکار انبار', 'auto-issued by the stock sequence') : bi('کد پس از ساخت قابل تغییر نیست؛ سفارش‌ها و استعلام‌ها به آن ارجاع می‌دهند.', 'Codes are referenced by orders and RFQs, so they stay fixed.')}>
                <Input
                  dir="ltr"
                  value={draft.code}
                  readOnly={!isNew}
                  disabled={!mayEdit || !isNew}
                  onChange={(e) => patch({ code: e.target.value.toUpperCase() })}
                  className={cn('font-mono text-xs', codeTaken && 'border-danger/60 focus:border-danger/60')}
                />
                {codeTaken ? (
                  <p className="mt-1 flex items-center gap-1 text-[11px] text-danger">
                    <AlertTriangle size={12} /> {bi('این کد در کاتالوگ موجود است؛ کد دیگری انتخاب کنید.', 'Already in the catalog — pick another code.')}
                  </p>
                ) : null}
              </Field>
              <Field label={bi('خانواده (نام بازاری خط)', 'Family / line name')}>
                <Input value={draft.family} disabled={!mayEdit} onChange={(e) => patch({ family: e.target.value })} placeholder={bi('مثلاً جک سقفی سبک', 'e.g. Light ceiling jack')} />
              </Field>
              <Field label={bi('نام فارسی', 'Persian name')}>
                <Input value={draft.nameFa} disabled={!mayEdit} onChange={(e) => patch({ nameFa: e.target.value })} placeholder={bi('جک سقفی سبک ۳ متری', 'Light ceiling jack 3.0 m')} />
              </Field>
              <Field label={bi('نام انگلیسی', 'English name')}>
                <Input dir="ltr" value={draft.nameEn} disabled={!mayEdit} onChange={(e) => patch({ nameEn: e.target.value })} placeholder="Light ceiling jack 3.0 m" />
              </Field>
              <Field label={bi('خانوادهٔ فنی', 'Category')}>
                <Select value={draft.catId} disabled={!mayEdit} onChange={(e) => patch({ catId: Number(e.target.value) })}>
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={bi('واحد فروش', 'Unit')}>
                <Select value={draft.unit} disabled={!mayEdit} onChange={(e) => patch({ unit: e.target.value as ProductUnit })}>
                  {UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label={bi('انبار / محل تحویل', 'Warehouse')} className="sm:col-span-2">
                <Input value={draft.warehouse} disabled={!mayEdit} onChange={(e) => patch({ warehouse: e.target.value })} />
              </Field>
              <Field label={bi('توضیح کوتاه', 'Blurb')} className="sm:col-span-2">
                <Textarea value={draft.blurb} disabled={!mayEdit} onChange={(e) => patch({ blurb: e.target.value })} placeholder={bi('یک جملهٔ فنی و صادقانه دربارهٔ کاربرد کالا.', 'One honest technical sentence about the use case.')} />
              </Field>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('قیمت و شرایط فروش', 'Price & terms')}</h2>
            <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label={bi(`قیمت فروش (${built.unit})`, `Sell price (${built.unit})`)}>
                <Input inputMode="numeric" dir="ltr" value={numbers.price} disabled={!mayEdit} onChange={(e) => patchNum('price', e.target.value)} placeholder="0" className="display-num" />
              </Field>
              <Field label={bi('بهای تمام‌شده', 'Unit cost')}>
                <Input inputMode="numeric" dir="ltr" value={numbers.unitCost} disabled={!mayEdit} onChange={(e) => patchNum('unitCost', e.target.value)} placeholder="0" className="display-num" />
              </Field>
              <Field label={bi('حاشیهٔ سود', 'Margin')}>
                <div className="input flex items-center justify-between bg-ink-850/50">
                  <span className={cn('display-num font-bold', margin < 0 ? 'text-danger' : margin < 15 ? 'text-warning' : 'text-success')}>{built.price > 0 ? `${formatNumber(margin, locale)}٪` : '—'}</span>
                  <CircleDollarSign size={14} className="text-white/25" />
                </div>
              </Field>
              <Field label={bi('حداقل سفارش (MOQ)', 'MOQ')}>
                <Input inputMode="numeric" dir="ltr" value={numbers.moq} disabled={!mayEdit} onChange={(e) => patchNum('moq', e.target.value)} className="display-num" />
              </Field>
              <Field label={bi('زمان آماده‌سازی (روز)', 'Lead days')}>
                <Input inputMode="numeric" dir="ltr" value={numbers.leadDays} disabled={!mayEdit} onChange={(e) => patchNum('leadDays', e.target.value)} className="display-num" />
              </Field>
              <Field label={bi('وضعیت نمایش', 'Listing status')}>
                <Select value={draft.status} disabled={!mayEdit} onChange={(e) => patch({ status: e.target.value as ProductStatus })}>
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            {built.price === 0 ? (
              <p className="mt-2 flex items-start gap-1.5 rounded-2xl border border-warning/25 bg-warning/[0.06] p-2.5 text-[11.5px] leading-6 text-warning/90">
                <Info size={13} className="mt-0.5 shrink-0" />
                {bi('با قیمت صفر، کالا «فقط-استعلامی» است: دکمهٔ سبد در کاتالوگ نمایش داده نمی‌شود و خریدار به فرم استعلام هدایت می‌شود.', 'A zero price makes the line quote-only: no add-to-cart button, buyers are routed to the RFQ form.')}
              </p>
            ) : null}
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <button type="button" role="switch" aria-checked={draft.featured} disabled={!mayEdit} onClick={() => patch({ featured: !draft.featured })} className="surface-soft flex items-center justify-between gap-3 p-3 text-start transition hover:border-primary/30 disabled:cursor-not-allowed disabled:opacity-60">
                <span>
                  <span className="block text-[12.5px] font-bold">{bi('نمایش در ویترین', 'Featured in storefront')}</span>
                  <span className="block text-[10.5px] text-white/40">{bi('در ستون «پرمصرف» و صفحهٔ اصلی می‌آید', 'Appears in the fast-mover picks')}</span>
                </span>
                <span className={cn('inline-flex h-6 w-11 shrink-0 items-center justify-start gap-0 rounded-full border p-0.5 transition', draft.featured ? 'justify-end border-primary/40 bg-primary/25' : 'border-white/10 bg-white/[0.06]')}>
                  <span className={cn('size-5 rounded-full transition', draft.featured ? 'bg-primary' : 'bg-white/40')} />
                </span>
              </button>
              <button type="button" role="switch" aria-checked={draft.active} disabled={!mayEdit} onClick={() => patch({ active: !draft.active })} className="surface-soft flex items-center justify-between gap-3 p-3 text-start transition hover:border-primary/30 disabled:cursor-not-allowed disabled:opacity-60">
                <span>
                  <span className="block text-[12.5px] font-bold">{bi('فعال در بازار', 'Active in market')}</span>
                  <span className="block text-[10.5px] text-white/40">{bi('خاموش ⇒ بایگانی؛ در کاتالوگ عمومی نمایش داده نمی‌شود', 'Off ⇒ archived; hidden from the storefront')}</span>
                </span>
                <span className={cn('inline-flex h-6 w-11 shrink-0 items-center justify-start border p-0.5 transition', draft.active ? 'justify-end border-success/40 bg-success/25' : 'border-white/10 bg-white/[0.06]')}>
                  <span className={cn('size-5 rounded-full transition', draft.active ? 'bg-success' : 'bg-white/40')} />
                </span>
              </button>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('مشخصهٔ فنی', 'Technical figures')}</h2>
            <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label={bi('وزن (کیلوگرم)', 'Weight (kg)')}>
                <Input value={draft.weightKg} disabled={!mayEdit} onChange={(e) => patch({ weightKg: e.target.value })} placeholder={bi('۸٫۴ یا —', '8.4 or —')} className={cn(!technicalOk(draft.weightKg) && 'border-warning/50')} />
              </Field>
              <Field label={bi('حداکثر ارتفاع (سانتی‌متر)', 'Max height (cm)')}>
                <Input value={draft.maxHeightCm} disabled={!mayEdit} onChange={(e) => patch({ maxHeightCm: e.target.value })} placeholder={bi('۳۰۰ یا قابل تنظیم', '300 or adjustable')} />
              </Field>
              <Field label={bi('بار مجاز (تن)', 'Load (tons)')}>
                <Input value={draft.loadTons} disabled={!mayEdit} onChange={(e) => patch({ loadTons: e.target.value })} placeholder={bi('۱٫۵ یا —', '1.5 or —')} className={cn(!technicalOk(draft.loadTons) && 'border-warning/50')} />
              </Field>
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between">
                <span className="label mb-0">{bi('جدول مشخصه‌ها', 'Spec table')}</span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!mayEdit}
                  onClick={() => {
                    setSpecs((s) => [...s, { label: '', value: '' }]);
                    setDirty(true);
                  }}
                >
                  <Plus size={13} /> {bi('ردیف', 'Add row')}
                </Button>
              </div>
              {specs.length ? (
                <ul className="mt-2.5 space-y-2">
                  {specs.map((s, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <Input value={s.label} disabled={!mayEdit} placeholder={bi('عنوان، مثلاً بازهٔ ارتفاع', 'Label, e.g. height range')} onChange={(e) => {
                        setSpecs((list) => list.map((row, idx) => (idx === i ? { ...row, label: e.target.value } : row)));
                        setDirty(true);
                      }} />
                      <Input value={s.value} disabled={!mayEdit} placeholder={bi('مقدار، مثلاً ۲۰۵ تا ۳۰۰', 'Value, e.g. 205–300')} onChange={(e) => {
                        setSpecs((list) => list.map((row, idx) => (idx === i ? { ...row, value: e.target.value } : row)));
                        setDirty(true);
                      }} />
                      <button
                        type="button"
                        disabled={!mayEdit}
                        onClick={() => {
                          setSpecs((list) => list.filter((_, idx) => idx !== i));
                          setDirty(true);
                        }}
                        className="icon-btn size-9 shrink-0 text-white/40 hover:text-danger"
                        aria-label={bi('حذف ردیف', 'Remove row')}
                      >
                        <X size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[11.5px] text-white/35">{bi('ردیفی ثبت نشده؛ خریدار در صفحهٔ کالا جدولی نمی‌بیند.', 'No rows — the product page shows no spec table.')}</p>
              )}
            </div>

            <div className="mt-4">
              <span className="label">{bi('برچسب‌ها', 'Tags')}</span>
              <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-white/10 bg-ink-850/60 p-2">
                {tags.map((t) => (
                  <span key={t} className="chip">
                    <Tag size={11} className="text-primary/70" /> {t}
                    <button
                      type="button"
                      disabled={!mayEdit}
                      onClick={() => {
                        setTags((list) => list.filter((x) => x !== t));
                        setDirty(true);
                      }}
                      aria-label={bi('حذف برچسب', 'Remove tag')}
                      className="text-white/40 hover:text-danger"
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
                <input
                  value={tagInput}
                  disabled={!mayEdit}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',' || e.key === '،') {
                      e.preventDefault();
                      addTag(tagInput);
                    } else if (e.key === 'Backspace' && !tagInput && tags.length) {
                      setTags((list) => list.slice(0, -1));
                      setDirty(true);
                    }
                  }}
                  onBlur={() => tagInput && addTag(tagInput)}
                  placeholder={bi('برچسب بنویسید و Enter بزنید', 'Type a tag, press Enter')}
                  className="min-w-[10rem] flex-1 bg-transparent text-xs outline-none placeholder:text-white/25"
                />
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-[11px] text-white/35">
                <Hash size={11} /> {bi('با Enter یا ویرگول افزوده و با × حذف می‌شود.', 'Enter or comma adds; × removes.')}
              </p>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-extrabold">{bi('تصویر فنی', 'Technical art')}</h2>
                <p className="mt-1 text-[11.5px] text-white/40">{bi('نقشهٔ خطی MAHAR؛ با انتخاب، پیش‌نمایش زنده به‌روز می‌شود.', 'MAHAR line drawing — the preview follows your choice.')}</p>
              </div>
              <Badge tone="muted">{draft.art}</Badge>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
              {ART_KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  disabled={!mayEdit}
                  onClick={() => patch({ art: k })}
                  className={cn(
                    'overflow-hidden rounded-xl border bg-ink-950/40 p-1 text-[9.5px] transition disabled:cursor-not-allowed disabled:opacity-60',
                    draft.art === k ? 'border-primary/50 ring-2 ring-primary/15' : 'border-white/[0.07] hover:border-white/25'
                  )}
                >
                  <MaharArt code={draft.code || 'NEW'} kind={k} showLabels={false} />
                  <span className="mt-0.5 block truncate text-center font-mono text-white/45">{k}</span>
                </button>
              ))}
            </div>
            <div className="mt-3 overflow-hidden rounded-2xl border border-white/[0.07] bg-ink-950/50">
              <MaharArt code={draft.code || 'NEW'} kind={draft.art} />
            </div>
          </Card>
        </div>

        {/* ── rail ── */}
        <div className="space-y-3.5">
          <Card className="p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-extrabold">{bi('اعتبارسنجی', 'Validation')}</h2>
              <Badge tone={issues.errors.length ? 'danger' : issues.warns.length ? 'warning' : 'primary'}>
                {issues.errors.length ? bi('نیازمند اصلاح', 'fix required') : issues.warns.length ? bi('با هشدار', 'with warnings') : bi('آمادهٔ ذخیره', 'ready')}
              </Badge>
            </div>
            {issues.errors.length || issues.warns.length ? (
              <ul className="mt-3 space-y-2">
                {issues.errors.map((e) => (
                  <li key={e} className="flex items-start gap-2 text-[11.5px] leading-6 text-danger">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {e}
                  </li>
                ))}
                {issues.warns.map((w) => (
                  <li key={w} className="flex items-start gap-2 text-[11.5px] leading-6 text-white/50">
                    <Info size={13} className="mt-0.5 shrink-0 text-warning/80" /> {w}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 flex items-center gap-2 text-[11.5px] text-success">
                <Check size={14} /> {bi('همهٔ فیلدهای لازم پر شده است.', 'All required fields are filled.')}
              </p>
            )}
            <div className="divider my-3" />
            <dl className="grid grid-cols-2 gap-2 text-[11px]">
              {[
                { k: bi('خانواده', 'Family'), v: catName },
                { k: bi('واحد', 'Unit'), v: built.unit },
                { k: bi('قیمت', 'Price'), v: built.price ? formatCurrency(built.price, locale) : bi('استعلامی', 'On request') },
                { k: bi('موجودی آزاد', 'Free stock'), v: `${formatNumber(free, locale)} ${built.unit}` },
                { k: bi('پوشش موجودی', 'Coverage'), v: `${formatNumber(coverPct, locale)}٪` },
                { k: bi('وضعیت انبار', 'Stock state'), v: stock.label }
              ].map((cell) => (
                <div key={cell.k} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2.5">
                  <dt className="text-white/40">{cell.k}</dt>
                  <dd className="display-num mt-0.5 font-bold">{cell.v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
              <div className={cn('h-full rounded-full transition-[width] duration-500', stock.tone === 'ok' ? 'bg-success' : stock.tone === 'warn' ? 'bg-warning' : 'bg-danger')} style={{ width: `${coverPct}%` }} />
            </div>
            <p className="mt-2.5 text-[10.5px] leading-5 text-white/35">
              {bi('آخرین تغییر ثبت‌شده: ', 'Stored change: ')}
              {existing ? `${formatDateTime(existing.updatedAt, locale)} (${relativeTime(existing.updatedAt, locale)})` : bi('این کالا هنوز ذخیره نشده است.', 'not saved yet')}
            </p>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="mb-2.5 flex items-center gap-2">
              <Eye size={15} className="text-primary" />
              <h2 className="text-[15px] font-extrabold">{bi('پیش‌نمایش کارت کالا', 'Listing preview')}</h2>
            </div>
            <ProductCard product={built} compact />
            <p className="mt-2 text-[10.5px] leading-5 text-white/35">{bi('پیش‌نمایش از دادهٔ فرم ساخته می‌شود؛ تا ذخیره، در کاتالوگ عمومی نیست.', 'Built from the form — nothing reaches the storefront until you save.')}</p>
          </Card>

          {existing ? (
            <Card className="p-4 sm:p-5">
              <h2 className="text-[15px] font-extrabold">{bi('موجودی این کالا', 'Stock for this line')}</h2>
              <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px]">
                {[
                  { k: bi('در انبار', 'On hand'), v: formatNumber(built.stockQty, locale) },
                  { k: bi('رزروشده', 'Reserved'), v: formatNumber(built.reservedQty, locale) },
                  { k: bi('نقطهٔ سفارش', 'Reorder point'), v: formatNumber(built.minStock, locale) },
                  { k: bi('آزاد', 'Free'), v: formatNumber(free, locale) }
                ].map((cell) => (
                  <div key={cell.k} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2.5">
                    <p className="text-white/40">{cell.k}</p>
                    <p className="display-num mt-0.5 font-bold">{cell.v}</p>
                  </div>
                ))}
              </div>
              <p className="mt-2.5 flex items-start gap-1.5 text-[11px] leading-5 text-white/40">
                <Info size={12} className="mt-0.5 shrink-0 text-steel" />
                {bi('عدد موجودی در این فرم مستقیم نوشته می‌شود و اعلان یا رسید انبار را فعال نمی‌کند. برای ثبت رسید و اصناف، «انبار و موجودی» را استفاده کنید.', 'Numbers here are written directly and skip the stock alert and receipt trail. Use the warehouse page for receipts and damage write-offs.')}
              </p>
              <Link to="/ops/stock">
                <Button size="sm" variant="outline" className="mt-2.5 w-full">
                  <ArrowRight size={14} /> {bi('رفتن به صفحهٔ انبار', 'Open warehouse desk')}
                </Button>
              </Link>
              <div className="divider my-3" />
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11.5px] text-white/45">{bi('حذف در MAHAR یعنی بایگانی؛ سابقهٔ سفارش حفظ می‌شود.', 'MAHAR deletes by archiving; order history stays intact.')}</p>
                <Button size="sm" variant="danger" disabled={!mayEdit} title={lockReason} onClick={() => setArchiveOpen(true)}>
                  <Archive size={14} /> {existing.active ? bi('بایگانی', 'Archive') : bi('بازگردانی', 'Restore')}
                </Button>
              </div>
            </Card>
          ) : null}
        </div>
      </div>

      {/* ── unsaved-changes guard ── */}
      <Modal
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title={bi('خروج بدون ذخیره؟', 'Leave without saving?')}
        description={bi('تغییرات این فرم هنوز روی رکورد ننشسته است.', 'Your edits are not written to the record yet.')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setLeaveOpen(false)}>
              {bi('ماندن و ادامهٔ ویرایش', 'Stay and keep editing')}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setLeaveOpen(false);
                navigate('/ops/products');
              }}
            >
              {bi('خروج بدون ذخیره', 'Discard and leave')}
            </Button>
            <Button disabled={!mayEdit} title={lockReason} onClick={() => commit('list')}>
              <Save size={14} /> {bi('ذخیره و خروج', 'Save and leave')}
            </Button>
          </>
        }
      >
        <ul className="space-y-1.5 text-[11.5px] text-white/50">
          {issues.errors.length ? <li className="text-danger">{issues.errors[0]}</li> : <li className="text-success">{bi('فرم بدون خطاست؛ ذخیره امن است.', 'The form is clean; saving is safe.')}</li>}
          {issues.warns.slice(0, 3).map((w) => (
            <li key={w} className="flex items-start gap-1.5">
              <Info size={12} className="mt-0.5 shrink-0 text-warning/80" /> {w}
            </li>
          ))}
        </ul>
      </Modal>

      {/* ── archive confirm ── */}
      <Modal
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        title={existing?.active ? bi('بایگانی کالا', 'Archive this product') : bi('بازگردانی کالا', 'Restore this product')}
        description={
          existing?.active
            ? bi('کالا از کاتالوگ عمومی حذف می‌شود اما در سفارش‌ها و استعلام‌های قبلی باقی می‌ماند.', 'The line leaves the storefront; past orders and RFQs keep referencing it.')
            : bi('کالا دوباره در کاتالوگ عمومی و نتایج جستجو دیده می‌شود.', 'The line returns to the public catalog and search results.')
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setArchiveOpen(false)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Button
              variant={existing?.active ? 'danger' : 'primary'}
              onClick={() => {
                toggleProductActive(built.code);
                setArchiveOpen(false);
                setDirty(false);
                toast(bi(existing?.active ? `${built.code} بایگانی شد` : `${built.code} فعال شد`, existing?.active ? 'Archived' : 'Restored'), 'info');
                navigate('/ops/products');
              }}
            >
              {existing?.active ? <Trash2 size={14} /> : <Check size={14} />}
              {existing?.active ? bi('بایگانی کن', 'Archive it') : bi('بازگردانی کن', 'Restore it')}
            </Button>
          </>
        }
      >
        <div className="surface-soft flex items-center gap-3 p-3">
          <div className="w-20 shrink-0 overflow-hidden rounded-xl border border-white/[0.06] bg-ink-950/40">
            <MaharArt code={built.code} kind={built.art} showLabels={false} />
          </div>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-bold">{built.nameFa}</p>
            <p className="font-mono text-[10.5px] text-primary/70">{built.code}</p>
          </div>
        </div>
      </Modal>
    </div>
  );
}
