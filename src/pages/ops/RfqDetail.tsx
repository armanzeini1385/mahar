import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Link } from '@/components/ops-link';
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  Boxes,
  Building2,
  Calculator,
  CheckCircle2,
  ClipboardList,
  FileText,
  MessageSquare,
  Phone,
  Plus,
  Printer,
  Save,
  Send,
  Trash2,
  UserPlus,
  Wallet,
  Wrench,
  X,
  XOctagon
} from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  ProgressRing,
  Select,
  Textarea
} from '@/components/ui';
import { MaharArt } from '@/components/mahar-art';
import { useMahar } from '@/stores/mahar';
import { useUi } from '@/stores/ui';
import {
  ROLE_LABEL_FA,
  STAFF_ROLES,
  activeProducts,
  can,
  companyById,
  currentUser,
  estimateJacks,
  productByCode,
  stockState,
  userById,
  volumeDiscountPct
} from '@/lib/mahar';
import { CATEGORIES, RFQ_STATUS_LABEL, STATUS_LABEL, STATUS_TONE } from '@/data/mahar/catalog';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { relativeTime } from '@/lib/utils';
import { useBi, useLocale } from '@/lib/bi';
import type { Rfq, RfqQuoteLine, RfqStatus } from '@/types/mahar';

interface Draft {
  lines: RfqQuoteLine[];
  shipping: number;
  validUntil: string;
  note: string;
  creditUsable: boolean;
}

const toLatinDigits = (s: string) => s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));

const plusDays = (days: number) => new Date(Date.now() + Math.max(1, days) * 864e5).toISOString().slice(0, 10);

/** Whole days left until the delivery date the buyer asked for. */
const daysTo = (iso: string) => Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 864e5));

/** Pull the jack spacing the buyer wrote in the brief, e.g. «فاصله جک ۸۰ سانتی‌متر». */
function spacingFromBrief(brief: string): number | null {
  const latin = toLatinDigits(brief);
  const m = latin.match(/(\d{2,3})\s*(?:سانتی|cm|سانت)/i);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 40 && n <= 150 ? n : null;
}

const TIER_FA: Record<string, string> = { bronze: 'برنزی', silver: 'نقره‌ای', gold: 'طلایی', strategic: 'استراتژیک' };

const FLOW: { key: RfqStatus; fa: string; en: string; needsQuote?: boolean }[] = [
  { key: 'review', fa: 'بررسی فنی', en: 'Review' },
  { key: 'quoted', fa: 'پیش‌فاکتور', en: 'Quoted', needsQuote: true },
  { key: 'accepted', fa: 'تأیید خریدار', en: 'Accepted' },
  { key: 'ordered', fa: 'سفارش‌شده', en: 'Ordered' },
  { key: 'closed', fa: 'بسته', en: 'Closed' },
  { key: 'rejected', fa: 'رد', en: 'Rejected' }
];

export default function OpsRfqDetail() {
  const { id } = useParams<{ id: string }>();
  const bi = useBi();
  const locale = useLocale();
  const navigate = useNavigate();
  const db = useMahar();
  const toast = useUi((s) => s.toast);
  const { assignRfq, quoteRfq, setRfqStatus, orderFromRfq, notify } = useMahar();

  const role = currentUser(db)?.role;
  const canTriage = can(role, 'rfq.triage');
  const canQuote = can(role, 'rfq.quote');
  const staff = useMemo(() => db.users.filter((u) => STAFF_ROLES.includes(u.role) && u.status === 'active'), [db]);
  const catalog = useMemo(() => activeProducts(db), [db]);

  const rfq = db.rfqs.find((r) => r.id === id);
  const company = rfq ? companyById(db, rfq.companyId) : undefined;
  const specialist = rfq ? userById(db, rfq.assignedTo) : undefined;
  const order = useMemo(() => (rfq ? db.orders.find((o) => o.rfqId === rfq.id) : undefined), [db, rfq]);

  const buildDraft = (): Draft => {
    if (!rfq) return { lines: [], shipping: db.settings.shippingFlat, validUntil: plusDays(db.settings.quoteValidDays), note: '', creditUsable: true };
    return {
      lines: rfq.quote?.lines.map((l) => ({ ...l })) ?? rfq.items.map((i) => ({ code: i.code, qty: i.qty, unitPrice: 0, discountPct: volumeDiscountPct(i.qty) })),
      shipping: rfq.quote?.shipping ?? db.settings.shippingFlat,
      validUntil: (rfq.quote?.validUntil ?? plusDays(db.settings.quoteValidDays)).slice(0, 10),
      note: rfq.quote?.note ?? '',
      creditUsable: rfq.quote?.creditUsable ?? true
    };
  };

  const [draft, setDraft] = useState<Draft>(buildDraft);
  const [assignOpen, setAssignOpen] = useState(false);
  const [pick, setPick] = useState(rfq?.assignedTo ?? '');
  const [gate, setGate] = useState<{ status: RfqStatus } | null>(null);
  const [gateNote, setGateNote] = useState('');
  const [pingOpen, setPingOpen] = useState(false);
  const [ping, setPing] = useState({ title: '', body: '' });
  const [spacing, setSpacing] = useState(() => (rfq ? spacingFromBrief(rfq.brief) ?? 80 : 80));
  const [loadTons, setLoadTons] = useState(1);

  useEffect(() => {
    setDraft(buildDraft());
    setPick(rfq?.assignedTo ?? '');
    setSpacing(rfq ? spacingFromBrief(rfq.brief) ?? 80 : 80);
    // re-seed only when the operator opens another request
  }, [id]);

  const gross = draft.lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
  const discount = Math.round(draft.lines.reduce((s, l) => s + (l.qty * l.unitPrice * l.discountPct) / 100, 0));
  const net = gross - discount;
  const vat = Math.round(net * (db.settings.vatRate || 0));
  const grand = Math.round(net + draft.shipping + vat);
  const qualifiesFree = net >= db.settings.freeShippingFrom;
  const unpriced = draft.lines.filter((l) => l.unitPrice <= 0);
  const belowMoq = draft.lines.filter((l) => {
    const p = productByCode(db, l.code);
    return p ? l.qty < p.moq : false;
  });
  const stockGaps = draft.lines
    .map((l) => ({ line: l, product: productByCode(db, l.code) }))
    .filter((x) => x.product && x.product.stockQty - x.product.reservedQty < x.line.qty);

  /* ── engineering cross-check ── */
  const est = useMemo(() => {
    if (!rfq) return null;
    return estimateJacks({ areaM2: rfq.areaM2, floors: rfq.floors, spacingCm: spacing, jackHeightCm: 0, slabLoadTons: loadTons });
  }, [rfq, spacing, loadTons]);

  const qtyByCat = useMemo(() => {
    const map = new Map<number, number>();
    rfq?.items.forEach((i) => {
      const p = productByCode(db, i.code);
      if (!p) return;
      map.set(p.catId, (map.get(p.catId) ?? 0) + i.qty);
    });
    return map;
  }, [db, rfq]);

  const jackNeed = est && rfq && rfq.areaM2 > 0;
  const requestedJacks = qtyByCat.get(0) ?? 0;
  const requestedFormwork = qtyByCat.get(1) ?? 0;
  const requestedSoldiers = qtyByCat.get(5) ?? 0;

  if (!rfq) {
    return (
      <div>
        <PageHeader eyebrow={bi('میز استعلام', 'RFQ desk')} title={bi('استعلام یافت نشد', 'Request not found')} />
        <EmptyState
          icon={<ClipboardList size={22} />}
          title={bi(`شناسهٔ ${id ?? '—'} در سیستم نیست`, `${id ?? '—'} is not in the system`)}
          description={bi('ممکن است حذف یا بازنویسی شده باشد.', 'It may have been reset or renamed.')}
          action={<Link to="/ops/rfq"><Button size="sm">{bi('بازگشت به صف', 'Back to queue')}</Button></Link>}
        />
      </div>
    );
  }

  /* ── actions ── */
  const saveQuote = () => {
    if (!canQuote) return;
    if (!draft.lines.length) {
      toast(bi('حداقل یک خط قیمت لازم است', 'At least one quote line is needed'), 'error');
      return;
    }
    if (unpriced.length) {
      toast(bi(`${unpriced.length} خط بدون قیمت است — ابتدا پر کنید`, `${unpriced.length} line(s) have no price`), 'error');
      return;
    }
    quoteRfq(rfq.id, draft.lines, draft.validUntil, draft.note, draft.creditUsable);
    toast(bi(`پیش‌فاکتور ${rfq.id} ثبت و برای خریدار ارسال شد`, `Quote ${rfq.id} saved and sent to the buyer`), 'success');
  };

  const fillFromCatalog = () => {
    if (!canQuote) return;
    setDraft({
      ...draft,
      lines: draft.lines.map((l) => {
        const p = productByCode(db, l.code);
        if (!p) return l;
        return { ...l, unitPrice: p.price, discountPct: l.discountPct || volumeDiscountPct(l.qty) };
      })
    });
    toast(bi('قیمت‌های فعلی کاتالوگ اعمال شد', 'Current catalog prices applied'), 'info');
  };

  const changeStatus = (status: RfqStatus) => {
    if (status === 'rejected' || status === 'closed') {
      setGateNote('');
      setGate({ status });
      return;
    }
    if (status === 'quoted' && !draft.lines.length) {
      toast(bi('پیش از وضعیت «پیش‌فاکتور» یک خط قیمت بسازید', 'Add a quote line before setting "quoted"'), 'error');
      return;
    }
    setRfqStatus(rfq.id, status);
    toast(bi(`وضعیت ${rfq.id} به «${RFQ_STATUS_LABEL[status]}» تغییر کرد`, `${rfq.id} is now "${RFQ_STATUS_LABEL[status]}"`), 'info');
  };

  const confirmGate = () => {
    if (!gate) return;
    setRfqStatus(rfq.id, gate.status, gateNote);
    notify('sales', {
      kind: 'rfq',
      titleFa: bi(`${rfq.id} ${gate.status === 'rejected' ? 'رد شد' : 'بسته شد'}`, `${rfq.id} ${gate.status}`),
      bodyFa: gateNote || bi('بدون یادداشت', 'no note recorded'),
      link: `/ops/rfq/${rfq.id}`,
      tone: gate.status === 'rejected' ? 'danger' : 'info'
    });
    toast(bi(`${rfq.id} ${gate.status === 'rejected' ? 'رد شد' : 'بسته شد'}`, `${rfq.id} ${gate.status}`), 'info');
    setGate(null);
  };

  const convert = () => {
    if (!canQuote) return;
    const created = orderFromRfq(rfq.id);
    if (!created) {
      toast(bi('برای تبدیل، پیش‌فاکتور لازم است', 'A quote is required before conversion'), 'error');
      return;
    }
    toast(bi(`سفارش ${created.id} ساخته شد`, `Order ${created.id} created`), 'success');
    navigate(`/ops/orders/${created.id}`);
  };

  const sendPing = () => {
    if (!ping.title.trim() || !ping.body.trim()) {
      toast(bi('عنوان و متن پیام لازم است', 'Title and body are required'), 'error');
      return;
    }
    notify('buyer', { kind: 'rfq', titleFa: ping.title.trim(), bodyFa: ping.body.trim(), link: `/app/rfq/${rfq.id}`, tone: 'info' });
    toast(bi('اطلاعیه در پنل خریدار ثبت شد', 'Buyer notified in their panel'), 'success');
    setPingOpen(false);
  };

  const applyAssign = () => {
    if (!pick) return;
    assignRfq(rfq.id, pick);
    toast(bi(`${rfq.id} به ${userById(db, pick)?.nameFa ?? pick} ارجاع شد`, `${rfq.id} assigned`), 'success');
    setAssignOpen(false);
  };

  const addLine = (code: string) => setDraft({ ...draft, lines: [...draft.lines, { code, qty: 10, unitPrice: productByCode(db, code)?.price ?? 0, discountPct: volumeDiscountPct(10) }] });

  return (
    <div>
      <PageHeader
        eyebrow={
          <span className="flex flex-wrap items-center gap-2">
            <Link to="/ops/rfq" className="inline-flex items-center gap-1 text-primary/80 hover:underline">
              <ArrowLeft size={12} /> {bi('صف استعلام', 'RFQ queue')}
            </Link>
            <span className="font-mono text-white/40">{rfq.id}</span>
          </span>
        }
        title={<span className="break-words">{rfq.projectName}</span>}
        subtitle={bi(
          `${company?.name ?? bi('کارفرما ثبت‌شده در توضیح', 'client noted in the brief')} · ${rfq.city} · ${rfq.stage} · ${formatNumber(daysTo(rfq.when), locale)} ${bi('روز تا تحویل خواسته‌شده', 'days to requested delivery')} · ${bi('آخرین به‌روزرسانی', 'updated')} ${relativeTime(rfq.updatedAt, locale)}`,
          `${company?.name ?? 'hand-logged client'} · ${rfq.city} · ${rfq.stage} · ${daysTo(rfq.when)}d to requested delivery · updated ${relativeTime(rfq.updatedAt, locale)}`
        )}
        actions={
          <>
            <Badge tone={rfq.priority === 'urgent' ? 'danger' : 'muted'}>
              {rfq.priority === 'urgent' ? bi('فوری', 'Urgent') : bi('عادی', 'Normal')}
            </Badge>
            <Badge tone={rfq.status === 'quoted' ? 'primary' : rfq.status === 'ordered' ? 'steel' : rfq.status === 'rejected' || rfq.status === 'closed' ? 'muted' : 'warning'}>
              {RFQ_STATUS_LABEL[rfq.status]}
            </Badge>
            <Button variant="outline" size="sm" onClick={() => setAssignOpen(true)} disabled={!canTriage} title={!canTriage ? bi('مجوز ارجاع ندارید', 'No triage rights') : undefined}>
              <UserPlus size={15} /> {bi('ارجاع', 'Assign')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setPing({ title: bi(`پیش‌فاکتور ${rfq.id} آماده است`, `Quote ${rfq.id} is ready`), body: bi('از پنل خریدار قابل مشاهده و قبول است.', 'Visible in your buyer panel for acceptance.') });
                setPingOpen(true);
              }}
              disabled={!canTriage}
              title={!canTriage ? bi('مجوز ارسال اطلاعیه ندارید', 'No notify rights') : undefined}
            >
              <Send size={15} /> {bi('اطلاعیه به خریدار', 'Notify buyer')}
            </Button>
            {company ? (
              <Link to={`/ops/customers/${company.id}`}>
                <Button variant="ghost" size="sm">
                  <Phone size={15} /> {bi('تماس با مشتری', 'Contact')}
                </Button>
              </Link>
            ) : (
              <Button variant="ghost" size="sm" disabled title={bi('شرکتی به این استعلام متصل نیست', 'No company linked to this request')}>
                <Phone size={15} /> {bi('تماس با مشتری', 'Contact')}
              </Button>
            )}
            <Button size="sm" onClick={convert} disabled={!canQuote || !rfq.quote} title={!canQuote ? bi('مجوز صدور پیش‌فاکتور ندارید', 'No quoting rights') : !rfq.quote ? bi('پیش‌فاکتور صادر نشده', 'No quote issued yet') : undefined}>
              <Banknote size={15} /> {bi('تبدیل به سفارش', 'Convert to order')}
            </Button>
          </>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: bi('متراژ سقف', 'Slab area'), value: `${formatNumber(rfq.areaM2, locale)} m²`, hint: bi(`${formatNumber(rfq.floors, locale)} طبقه`, `${rfq.floors} floors`), icon: <Calculator size={17} /> },
          { label: bi('اقلام درخواستی', 'Requested lines'), value: formatNumber(rfq.items.length, locale), hint: bi(`${formatNumber(rfq.items.reduce((s, i) => s + i.qty, 0), locale)} واحد`, `${rfq.items.reduce((s, i) => s + i.qty, 0)} units`), icon: <Boxes size={17} /> },
          { label: bi('روش حمل', 'Delivery'), value: rfq.delivery, hint: bi('تحویل خواسته‌شده: ', 'requested delivery: ') + formatDate(rfq.when, locale), icon: <Printer size={17} /> },
          { label: bi('پیش‌فاکتور فعلی', 'Current quote'), value: rfq.quote ? formatCurrency(quoteGrand(rfq.quote, db.settings.vatRate), locale) : bi('صادر نشده', 'not issued'), hint: rfq.quote ? bi(`اعتبار تا ${formatDate(rfq.quote.validUntil, locale)}`, `valid until ${formatDate(rfq.quote.validUntil, locale)}`) : bi('در انتظار قیمت‌گذاری', 'awaiting pricing'), icon: <FileText size={17} /> }
        ].map((s) => (
          <Card key={s.label} className="p-4">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[11px] font-medium text-white/45">{s.label}</p>
              <span className="inline-flex size-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-primary">{s.icon}</span>
            </div>
            <p className="display-num mt-2.5 break-words text-[1.15rem] font-extrabold">{s.value}</p>
            <p className="mt-1 text-[11px] text-white/40">{s.hint}</p>
          </Card>
        ))}
      </div>

      <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,1.55fr)_20rem]">
        <div className="min-w-0 space-y-3.5">
          {/* ── requested items ── */}
          <Card className="p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-extrabold">{bi('اقلام درخواستی خریدار', 'Requested items')}</h2>
                <p className="mt-1 text-[11.5px] text-white/40">{bi('موجودی و وضعیت، لحظه‌ای از کاتالوگ', 'Live stock and status from the catalog')}</p>
              </div>
              {rfq.itemNote ? <Badge tone="steel">{bi('یادداشت خریدار ثبت شده', 'buyer note attached')}</Badge> : null}
            </div>
            {rfq.items.length ? (
              <div className="rail">
                <table className="w-full min-w-[720px] text-[12px]">
                  <thead>
                    <tr className="text-[10.5px] uppercase tracking-wider text-white/35">
                      <th className="py-1 pe-3 text-start font-medium">{bi('کالای درخواستی', 'Item')}</th>
                      <th className="py-1 pe-3 text-start font-medium">{bi('تعداد', 'Qty')}</th>
                      <th className="py-1 pe-3 text-start font-medium">{bi('موجودی آزاد', 'Free stock')}</th>
                      <th className="py-1 pe-3 text-start font-medium">{bi('وضعیت', 'Status')}</th>
                      <th className="py-1 text-start font-medium">{bi('یادداشت خریدار', 'Buyer note')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rfq.items.map((i) => {
                      const p = productByCode(db, i.code);
                      const st = p ? stockState(p) : null;
                      const free = p ? p.stockQty - p.reservedQty : 0;
                      const cat = p ? CATEGORIES.find((c) => c.id === p.catId) : undefined;
                      return (
                        <tr key={i.code} className="border-t border-white/[0.06] align-top">
                          <td className="py-3 pe-3">
                            <div className="flex items-center gap-2.5">
                              {p ? <MaharArt code={p.code} kind={p.art} showLabels={false} className="h-10 w-14 shrink-0 rounded-xl" /> : null}
                              <span className="min-w-0">
                                <span className="flex items-center gap-1.5">
                                  <span className="font-mono text-[11px] font-bold text-primary">{i.code}</span>
                                  {cat ? <span className="text-[10px] text-white/30">{cat.nameFa}</span> : null}
                                </span>
                                <span className="mt-0.5 block max-w-52 truncate text-[12px] font-semibold">{p?.nameFa ?? bi('کد نامعتبر', 'unknown code')}</span>
                                <span className="mt-0.5 block text-[10.5px] text-white/35">
                                  {p ? (p.price ? formatCurrency(p.price, locale) : bi('قیمت با استعلام', 'price on request')) : '—'}
                                  {p ? ` · ${bi('حداقل', 'MOQ')} ${formatNumber(p.moq, locale)}` : ''}
                                </span>
                              </span>
                            </div>
                          </td>
                          <td className="py-3 pe-3 whitespace-nowrap">
                            <p className="display-num text-[13px] font-extrabold">{formatNumber(i.qty, locale)}</p>
                            <p className="text-[10.5px] text-white/35">{p?.unit ?? '—'}</p>
                          </td>
                          <td className="py-3 pe-3 whitespace-nowrap">
                            <p className={`display-num font-bold ${p && free < i.qty ? 'text-danger' : 'text-white/75'}`}>{formatNumber(free, locale)}</p>
                            {p ? <p className="text-[10.5px] text-white/30">{bi('رزرو', 'reserved')} {formatNumber(p.reservedQty, locale)}</p> : null}
                          </td>
                          <td className="py-3 pe-3">
                            {p && st ? (
                              <Badge tone={STATUS_TONE[p.status] ?? (st.tone === 'danger' ? 'danger' : st.tone === 'warn' ? 'warning' : 'primary')}>{STATUS_LABEL[p.status]}</Badge>
                            ) : (
                              <Badge tone="danger">{bi('نامشخص', 'unknown')}</Badge>
                            )}
                            {st ? <p className="mt-1 text-[10px] text-white/35">{st.label}</p> : null}
                            {p && !p.active ? <p className="mt-1 text-[10px] text-danger">{bi(' از کاتالوگ خارج شده', 'delisted')}</p> : null}
                            {p && free < i.qty && p.status !== 'custom' ? (
                              <p className="mt-1 text-[10px] text-warning">{bi(`کسری ${formatNumber(i.qty - free, locale)} ${p.unit} — زمان ساخت ${formatNumber(p.leadDays, locale)} روز`, `short ${i.qty - free} ${p.unit} — ${p.leadDays}d lead`)}</p>
                            ) : null}
                          </td>
                          <td className="py-3 text-[11.5px] leading-6 text-white/50">{i.note || rfq.itemNote || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState icon={<Boxes size={20} />} title={bi('خریدار کدی ثبت نکرده', 'No items on this request')} description={bi('از پایین‌تر، خطوط پیش‌فاکتور را خودتان بسازید.', 'Build the quote lines below.')} />
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {rfq.attachment ? (
                <span className="chip">
                  <FileText size={12} /> {rfq.attachment}
                </span>
              ) : null}
              {rfq.ref ? (
                <span className="chip">
                  <ClipboardList size={12} /> {bi('ارجاع مشتری', 'customer ref')}: {rfq.ref}
                </span>
              ) : null}
              <span className="chip">
                <Boxes size={12} /> {rfq.stage}
              </span>
            </div>
          </Card>

          {/* ── engineering cross-check ── */}
          {jackNeed && est ? (
            <Card className="p-4 sm:p-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-extrabold">{bi('کنترل مهندسی مقدار درخواستی', 'Engineering cross-check')}</h2>
                  <p className="mt-1 text-[11.5px] text-white/40">
                    {bi(`بر پایهٔ ${formatNumber(rfq.areaM2, locale)} m² در ${formatNumber(rfq.floors, locale)} طبقه`, `From ${rfq.areaM2} m² over ${rfq.floors} floors`)}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <Field label={bi('فاصلهٔ چیدمان (cm)', 'Spacing (cm)')}>
                    <Input type="number" min={40} max={150} value={spacing} onChange={(e) => setSpacing(Number(e.target.value) || 80)} className="!w-28 !py-2 text-[12px]" />
                  </Field>
                  <Field label={bi('بار سقف (تن)', 'Slab load (t)')}>
                    <Input type="number" min={0.4} step={0.1} value={loadTons} onChange={(e) => setLoadTons(Number(e.target.value) || 1)} className="!w-28 !py-2 text-[12px]" />
                  </Field>
                </div>
              </div>
              <p className="mt-1 text-[10.5px] text-white/30">
                {spacingFromBrief(rfq.brief)
                  ? bi('فاصله از متن توضیح خریدار خوانده شد.', 'Spacing read from the buyer’s brief.')
                  : bi('فاصله در متن نبود؛ پیش‌فرض ۸۰ سانتی‌متر — در جلسهٔ فنی تأیید کنید.', 'No spacing in the brief; 80 cm assumed — confirm with the technical lead.')}
              </p>

              <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                {[
                  { label: bi('جک محاسبه‌شده', 'Jacks computed'), need: est.total, have: requestedJacks, unit: bi('عدد', 'pcs') },
                  { label: bi('قالب (m²)', 'Formwork (m²)'), need: est.formworkM2, have: requestedFormwork, unit: 'm²' },
                  { label: bi('سولجر', 'Soldiers'), need: est.soldiers, have: requestedSoldiers, unit: bi('شاخه', 'pcs') }
                ].map((c) => {
                  const gap = c.have - c.need;
                  const ratio = c.need ? Math.min(140, Math.round((c.have / c.need) * 100)) : 0;
                  return (
                    <div key={c.label} className={`rounded-2xl border p-3 ${c.have === 0 ? 'border-white/[0.07] bg-white/[0.02]' : gap < 0 ? 'border-danger/25 bg-danger/[0.05]' : 'border-primary/20 bg-primary/[0.05]'}`}>
                      <p className="text-[10.5px] text-white/45">{c.label}</p>
                      <p className="display-num mt-1 text-[1.25rem] font-extrabold">
                        {formatNumber(c.have, locale)}
                        <span className="text-[11px] font-semibold text-white/35"> / {formatNumber(c.need, locale)} {c.unit}</span>
                      </p>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                        <div className={`h-full rounded-full ${gap < 0 ? 'bg-danger' : 'bg-primary'}`} style={{ width: `${Math.max(4, ratio)}%` }} />
                      </div>
                      <p className={`mt-1.5 text-[10.5px] ${c.have === 0 ? 'text-white/35' : gap < 0 ? 'text-danger' : 'text-success'}`}>
                        {c.have === 0
                          ? bi('در درخواست خریدار نیست', 'not in the request')
                          : gap < 0
                            ? bi(`${formatNumber(Math.abs(gap), locale)} ${c.unit} کسری`, `short by ${Math.abs(gap)} ${c.unit}`)
                            : bi(`${formatNumber(gap, locale)} ${c.unit} مازاد`, `${gap} ${c.unit} above the computed need`)}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className={`mt-3 flex flex-wrap items-start gap-2.5 rounded-2xl border p-3 ${est.safe ? 'border-primary/20 bg-primary/[0.05]' : 'border-warning/25 bg-warning/[0.06]'}`}>
                {est.safe ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-primary" /> : <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" />}
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-bold">
                    {bi('پیشنهاد مدل', 'Recommended model')}: <span className="font-mono text-primary">{est.recommendedCode}</span>
                    {est.alternatives.length ? <span className="text-white/40"> · {bi('جایگزین', 'alt')}: {est.alternatives.join('، ')}</span> : null}
                  </p>
                  <p className="mt-1 text-[11.5px] leading-6 text-white/50">{est.note}</p>
                  <p className="mt-1 text-[10.5px] text-white/35">
                    {bi(`بار روی هر جک ${formatNumber(est.loadPerJackTons, locale)} تن — هر جک ${formatNumber(est.perFloor, locale)} متر در طبقه (گرد تا ${formatNumber(est.roundTo, locale)})`, `${est.loadPerJackTons} t per jack — ${est.perFloor} per floor (rounded to ${est.roundTo})`)}
                  </p>
                </div>
                {est.recommendedCode !== '—' && canQuote ? (
                  <Button size="sm" variant="outline" onClick={() => { addLine(est.recommendedCode); toast(bi('مدل پیشنهادی به خطوط پیش‌فاکتور اضافه شد', 'Recommended model added to the quote'), 'info'); }}>
                    <Plus size={13} /> {bi('افزودن به پیش‌فاکتور', 'Add to quote')}
                  </Button>
                ) : null}
              </div>
            </Card>
          ) : null}

          {/* ── quote builder ── */}
          <Card className="p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-extrabold">{bi('ساخت پیش‌فاکتور', 'Quote builder')}</h2>
                <p className="mt-1 text-[11.5px] text-white/40">
                  {bi('خط‌ها پس از ذخیره، همان چیزی است که خریدار می‌بیند و به سفارش تبدیل می‌شود', 'Saved lines are what the buyer sees and what converts into an order')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={fillFromCatalog} disabled={!canQuote || !draft.lines.length} title={!canQuote ? bi('مجوز قیمت‌گذاری ندارید', 'No quoting rights') : undefined}>
                  <Wrench size={13} /> {bi('پر کردن از قیمت‌های فعلی', 'Fill from current prices')}
                </Button>
                <Select value="" onChange={(e) => e.target.value && addLine(e.target.value)} className="!w-auto !py-2 text-[11.5px]" aria-label={bi('افزودن قلم', 'Add line')} disabled={!canQuote}>
                  <option value="">{bi('+ افزودن کد…', '+ add a code…')}</option>
                  {catalog.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} — {c.nameFa}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {draft.lines.length ? (
              <div className="rail">
                <table className="w-full min-w-[680px] text-[12px]">
                  <thead>
                    <tr className="text-[10.5px] uppercase tracking-wider text-white/35">
                      <th className="py-1 pe-3 text-start font-medium">{bi('کد', 'Code')}</th>
                      <th className="py-1 pe-3 text-start font-medium">{bi('تعداد', 'Qty')}</th>
                      <th className="py-1 pe-3 text-start font-medium">{bi('قیمت واحد', 'Unit price')}</th>
                      <th className="py-1 pe-3 text-start font-medium">{bi('تخفیف ٪', 'Disc %')}</th>
                      <th className="py-1 pe-3 text-start font-medium">{bi('جمع خط', 'Line total')}</th>
                      <th className="py-1 text-start font-medium">{bi('پیشنهاد', 'Suggest')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {draft.lines.map((l, idx) => {
                      const p = productByCode(db, l.code);
                      const suggested = volumeDiscountPct(l.qty);
                      const rowNet = Math.round(l.qty * l.unitPrice * (1 - l.discountPct / 100));
                      const short = p ? p.stockQty - p.reservedQty < l.qty : false;
                      return (
                        <tr key={`${l.code}-${idx}`} className="border-t border-white/[0.06] align-middle">
                          <td className="py-2 pe-3">
                            <p className="font-mono text-[11.5px] font-bold text-primary">{l.code}</p>
                            <p className="max-w-40 truncate text-[10.5px] text-white/40">{p?.nameFa ?? bi('کد نامعتبر', 'unknown')}</p>
                          </td>
                          <td className="py-2 pe-3">
                            <Input
                              type="number"
                              min={1}
                              value={l.qty}
                              disabled={!canQuote}
                              onChange={(e) => setDraft({ ...draft, lines: draft.lines.map((x, j) => (j === idx ? { ...x, qty: Math.max(1, Number(e.target.value)) } : x)) })}
                              className="!w-24 !py-1.5 text-[12px]"
                            />
                            {p && l.qty < p.moq ? <p className="mt-1 text-[10px] text-warning">{bi(`زیر حداقل ${formatNumber(p.moq, locale)}`, `below MOQ ${p.moq}`)}</p> : null}
                            {short && p?.status !== 'custom' ? <p className="mt-1 text-[10px] text-danger">{bi('کسری موجودی', 'stock short')}</p> : null}
                          </td>
                          <td className="py-2 pe-3">
                            <Input
                              type="number"
                              min={0}
                              step={10000}
                              value={l.unitPrice}
                              disabled={!canQuote}
                              onChange={(e) => setDraft({ ...draft, lines: draft.lines.map((x, j) => (j === idx ? { ...x, unitPrice: Math.max(0, Number(e.target.value)) } : x)) })}
                              className="!w-32 !py-1.5 text-[12px]"
                            />
                            <p className="mt-1 text-[10px] text-white/30">{formatCurrency(l.unitPrice, locale)}</p>
                          </td>
                          <td className="py-2 pe-3">
                            <Input
                              type="number"
                              min={0}
                              max={30}
                              value={l.discountPct}
                              disabled={!canQuote}
                              onChange={(e) => setDraft({ ...draft, lines: draft.lines.map((x, j) => (j === idx ? { ...x, discountPct: Math.min(30, Math.max(0, Number(e.target.value))) } : x)) })}
                              className="!w-20 !py-1.5 text-[12px]"
                            />
                          </td>
                          <td className="py-2 pe-3 whitespace-nowrap">
                            <p className="display-num text-[12.5px] font-extrabold">{formatCurrency(rowNet, locale)}</p>
                            {l.discountPct > 0 ? <p className="text-[10px] text-white/30">−{formatCurrency(Math.round(l.qty * l.unitPrice * (l.discountPct / 100)), locale)}</p> : null}
                          </td>
                          <td className="py-2">
                            <div className="flex items-center gap-1.5">
                              {p && p.price ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={!canQuote}
                                  onClick={() =>
                                    setDraft({
                                      ...draft,
                                      lines: draft.lines.map((x, j) => (j === idx ? { ...x, unitPrice: p.price, discountPct: suggested } : x))
                                    })
                                  }
                                >
                                  {bi(`کاتالوگ ${formatNumber(suggested, locale)}٪`, `catalog ${suggested}%`)}
                                </Button>
                              ) : (
                                <span className="text-[10.5px] text-white/30">{bi('قیمت‌گذاری دستی', 'manual price')}</span>
                              )}
                              <button
                                onClick={() => setDraft({ ...draft, lines: draft.lines.filter((_, j) => j !== idx) })}
                                disabled={!canQuote}
                                className="icon-btn size-8 text-white/45 hover:text-danger"
                                aria-label={bi('حذف خط', 'Remove line')}
                                title={!canQuote ? bi('مجوز ویرایش ندارید', 'No edit rights') : undefined}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState
                icon={<FileText size={20} />}
                title={bi('هنوز خطی ساخته نشده', 'No quote lines yet')}
                description={bi('می‌توانید از اقلام درخواستی شروع کنید.', 'Start from the requested items.')}
                action={
                  <Button size="sm" onClick={() => setDraft({ ...draft, lines: rfq.items.map((i) => ({ code: i.code, qty: i.qty, unitPrice: productByCode(db, i.code)?.price ?? 0, discountPct: volumeDiscountPct(i.qty) })) })} disabled={!canQuote}>
                    <Plus size={13} /> {bi('ساخت خط از اقلام استعلام', 'Build lines from the request')}
                  </Button>
                }
              />
            )}

            <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={bi('هزینهٔ حمل (تومان)', 'Shipping (Toman)')} hint={qualifiesFree ? bi('مبلغ خالص بالای حد ارسال رایگان است', 'Net clears the free-shipping threshold') : bi(`ارسال رایگان از ${formatCurrency(db.settings.freeShippingFrom, locale)}`, `free shipping above ${formatCurrency(db.settings.freeShippingFrom, locale)}`)}>
                    <div className="flex items-center gap-1.5">
                      <Input type="number" min={0} step={50000} value={draft.shipping} disabled={!canQuote} onChange={(e) => setDraft({ ...draft, shipping: Math.max(0, Number(e.target.value)) })} className="!py-2 text-[12px]" />
                      {qualifiesFree ? (
                        <Button size="sm" variant="outline" disabled={!canQuote} onClick={() => setDraft({ ...draft, shipping: 0 })}>
                          {bi('رایگان', 'free')}
                        </Button>
                      ) : null}
                    </div>
                  </Field>
                  <Field label={bi('اعتبار پیش‌فاکتور تا', 'Quote valid until')} hint={bi(`پیش‌فرض پلتفرم ${formatNumber(db.settings.quoteValidDays, locale)} روز`, `platform default ${db.settings.quoteValidDays} days`)}>
                    <Input type="date" value={draft.validUntil} disabled={!canQuote} onChange={(e) => setDraft({ ...draft, validUntil: e.target.value })} className="!py-2 text-[12px]" dir="ltr" />
                  </Field>
                </div>
                <Field label={bi('یادداشت روی پیش‌فاکتور', 'Quote note')}>
                  <Textarea value={draft.note} disabled={!canQuote} onChange={(e) => setDraft({ ...draft, note: e.target.value })} className="min-h-20 text-[12px]" placeholder={bi('مثلاً: تخفیف حجمی روی جک‌ها؛ تحویل سه‌نوبته.', 'e.g. volume discount on jacks; three delivery waves.')} />
                </Field>
                <button
                  onClick={() => canQuote && setDraft({ ...draft, creditUsable: !draft.creditUsable })}
                  disabled={!canQuote}
                  className={`pill w-full justify-between border ${draft.creditUsable ? 'border-primary/35 bg-primary/10 text-primary' : 'border-white/10 bg-white/5 text-white/50'}`}
                  aria-pressed={draft.creditUsable}
                >
                  <span className="flex items-center gap-2">
                    <Wallet size={14} /> {bi('امکان پرداخت اعتباری', 'Credit payment allowed')}
                  </span>
                  <span className="text-[11px] font-bold">{draft.creditUsable ? bi('فعال', 'on') : bi('خاموش', 'off')}</span>
                </button>
                <p className="text-[10.5px] text-white/30">
                  {bi('فروشگاه نرخ حمل را با تعرفهٔ ثابت پلتفرم ذخیره می‌کند؛ اگر عددی غیر از تعرفه وارد کنید، در محاسبهٔ همین‌جا اعمال شده و در یادداشت قید شود.', 'The store persists the platform flat shipping rate; a different figure is used in this recap only — note it in the remarks.')}
                </p>
              </div>

              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                <p className="eyebrow">{bi('جمع‌بندی پیش‌فاکتور', 'Quote recap')}</p>
                <dl className="mt-2.5 space-y-2 text-[12px]">
                  {[
                    { k: bi('جمع ناخالص', 'Gross'), v: gross, cls: '' },
                    { k: bi('تخفیف‌ها', 'Discounts'), v: -discount, cls: 'text-danger' },
                    { k: bi('خالص', 'Net'), v: net, cls: '' },
                    { k: bi('حمل', 'Shipping'), v: draft.shipping, cls: '' },
                    { k: `مالیات ${formatNumber(Math.round((db.settings.vatRate || 0) * 100), locale)}٪`, v: vat, cls: '' },
                    { k: bi('جمع کل', 'Grand total'), v: grand, cls: 'text-primary font-extrabold' }
                  ].map((row) => (
                    <div key={row.k} className={`flex items-center justify-between gap-3 ${row.cls}`}>
                      <dt className="text-white/50">{row.k}</dt>
                      <dd className="display-num font-semibold">{formatCurrency(Math.abs(row.v), locale)}{row.v < 0 ? ' −' : ''}</dd>
                    </div>
                  ))}
                </dl>
                <div className="divider my-3" />
                {unpriced.length ? (
                  <p className="flex items-start gap-1.5 text-[11px] leading-5 text-danger">
                    <XOctagon size={13} className="mt-0.5 shrink-0" />
                    {bi(`${unpriced.length} خط بدون قیمت: ${unpriced.map((l) => l.code).join('، ')}`, `${unpriced.length} unpriced line(s): ${unpriced.map((l) => l.code).join(', ')}`)}
                  </p>
                ) : null}
                {belowMoq.length ? (
                  <p className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-5 text-warning">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                    {bi('چند خط زیر حداقل سفارش است؛ با خریدار هماهنگ کنید', 'Some lines are below MOQ — align with the buyer')}
                  </p>
                ) : null}
                {stockGaps.length ? (
                  <p className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-5 text-warning">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                    {bi(`کسری موجودی: ${stockGaps.map((g) => g.line.code).join('، ')} — زمان ساخت را در یادداشت بیاورید`, `Stock short on: ${stockGaps.map((g) => g.line.code).join(', ')} — state the lead time in the note`)}
                  </p>
                ) : null}
                <Button className="mt-3 w-full" size="sm" onClick={saveQuote} disabled={!canQuote || !draft.lines.length || unpriced.length > 0} title={!canQuote ? bi('نقش شما مجوز صدور پیش‌فاکتور ندارد', 'Your role cannot issue quotes') : undefined}>
                  <Save size={14} /> {rfq.quote ? bi('به‌روزرسانی و ارسال پیش‌فاکتور', 'Update and send quote') : bi('صدور پیش‌فاکتور', 'Issue quote')}
                </Button>
                {!canQuote ? (
                  <p className="mt-2 text-[10.5px] text-danger">{bi('ویرایش قیمت فقط برای فروش، مدیر عملیات و مدیر ارشد فعال است.', 'Pricing is limited to sales, operations and the director.')}</p>
                ) : (
                  <p className="mt-2 text-[10.5px] text-white/35">{bi('ذخیره، وضعیت را به «پیش‌فاکتور صادر شد» می‌برد و برای خریدار اعلان می‌فرستد.', 'Saving flips the status to quoted and notifies the buyer.')}</p>
                )}
              </div>
            </div>
          </Card>

          {/* ── status flow ── */}
          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('مسیر وضعیت', 'Status flow')}</h2>
            <p className="mt-1 text-[11.5px] text-white/40">
              {bi('وضعیت‌های «رد» و «بسته» نیازمند یادداشت الزامی است.', 'Reject and close require a written reason.')}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {FLOW.map((s) => {
                const current = rfq.status === s.key;
                const allowed = s.needsQuote ? canQuote : canTriage;
                const reason = s.needsQuote ? bi('مجوز صدور پیش‌فاکتور ندارید', 'No quoting rights') : bi('مجوز تغییر وضعیت ندارید', 'No triage rights');
                return (
                  <button
                    key={s.key}
                    onClick={() => allowed && changeStatus(s.key)}
                    disabled={!allowed || current}
                    title={!allowed ? reason : undefined}
                    className={`pill border transition ${
                      current
                        ? 'border-primary/45 bg-primary/15 text-primary'
                        : allowed
                          ? 'border-white/10 bg-white/5 text-white/60 hover:border-white/25 hover:text-white'
                          : 'border-white/10 bg-white/[0.02] text-white/25'
                    }`}
                  >
                    {bi(s.fa, s.en)}
                    {current ? <CheckCircle2 size={13} /> : null}
                  </button>
                );
              })}
            </div>
            {!canTriage && !canQuote ? (
              <p className="mt-3 flex items-center gap-1.5 text-[11.5px] text-danger">
                <X size={13} /> {bi('این نقش فقط مشاهده‌گر است؛ تغییر وضعیت مسدود است.', 'This role is read-only; status changes are blocked.')}
              </p>
            ) : null}
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3">
              {order ? (
                <Link to={`/ops/orders/${order.id}`}>
                  <Button size="sm" variant="steel">
                    <ArrowLeft size={13} /> {bi(`سفارش ${order.id}`, `Order ${order.id}`)}
                  </Button>
                </Link>
              ) : (
                <Button size="sm" variant="outline" onClick={convert} disabled={!canQuote || !rfq.quote} title={!canQuote ? bi('مجوز قیمت‌گذاری ندارید', 'No quoting rights') : !rfq.quote ? bi('ابتدا پیش‌فاکتور را صادر کنید', 'Issue the quote first') : undefined}>
                  <Send size={13} /> {bi('تبدیل به سفارش', 'Convert to order')}
                </Button>
              )}
              <span className="text-[11px] text-white/35">
                {bi('تبدیل، خطوط پیش‌فاکتور را به سفارش «در انتظار تأیید» تبدیل می‌کند', 'Conversion turns the quote lines into a pending order')}
              </span>
            </div>
          </Card>
        </div>

        {/* ── right rail ── */}
        <div className="space-y-3.5">
          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('خط زمانی', 'Timeline')}</h2>
            <ol className="mt-3.5 space-y-3.5">
              {rfq.timeline.map((t, i) => {
                const actor = userById(db, t.actorId);
                return (
                  <li key={`${t.label}-${i}`} className="relative ps-6">
                    {i < rfq.timeline.length - 1 ? <span className="absolute inset-y-0 start-[7px] w-px bg-white/10" /> : null}
                    <span
                      className={`absolute start-0 top-1 size-3.5 rounded-full border-2 ${
                        t.state === 'done' ? 'border-primary bg-primary/25' : t.state === 'current' ? 'border-warning bg-warning/25' : 'border-white/20 bg-transparent'
                      }`}
                    />
                    <p className={`text-[12.5px] font-bold ${t.state === 'todo' ? 'text-white/40' : 'text-white/85'}`}>{t.label}</p>
                    {t.detail ? <p className="mt-0.5 text-[11px] leading-5 text-white/45">{t.detail}</p> : null}
                    <p className="mt-1 text-[10.5px] text-white/30">
                      {actor?.nameFa ?? (t.at ? bi('سامانه', 'system') : bi('در انتظار', 'pending'))}
                      {t.at ? ` · ${formatDate(t.at, locale)}` : ''}
                      {t.state === 'current' ? ` · ${bi('همین مرحله', 'current')}` : ''}
                    </p>
                  </li>
                );
              })}
            </ol>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-extrabold">{bi('کارشناس مسئول', 'Specialist')}</h2>
              <Button size="sm" variant="ghost" onClick={() => setAssignOpen(true)} disabled={!canTriage} title={!canTriage ? bi('مجوز ارجاع ندارید', 'No triage rights') : undefined}>
                {bi('تغییر', 'change')}
              </Button>
            </div>
            {specialist ? (
              <>
                <div className="mt-3 flex items-center gap-2.5">
                  <Avatar name={specialist.nameFa} size={40} />
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-bold">{specialist.nameFa}</p>
                    <p className="truncate text-[10.5px] text-white/40">{specialist.titleFa} · {ROLE_LABEL_FA[specialist.role]}</p>
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-white/40" dir="ltr">{specialist.phone}</p>
                <p className="mt-1 text-[11px] text-white/35">
                  {bi('بار فعلی', 'current load')}: {formatNumber(db.rfqs.filter((r) => r.assignedTo === specialist.id && !['closed', 'rejected', 'ordered'].includes(r.status)).length, locale)} {bi('استعلام باز', 'open RFQs')}
                </p>
              </>
            ) : (
              <div className="mt-3 rounded-2xl border border-danger/25 bg-danger/[0.06] p-3">
                <p className="text-[12px] font-bold text-danger">{bi('بدون کارشناس', 'Unassigned')}</p>
                <p className="mt-1 text-[11px] leading-5 text-white/50">{bi('تا ارجاع، پاسخ فنی و پیش‌فاکتور تعلیق می‌ماند.', 'Quoting is blocked until a specialist is assigned.')}</p>
              </div>
            )}
          </Card>

          {company ? (
            <Card className="p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-[15px] font-extrabold">{company.name}</h2>
                  <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px] text-white/40">
                    <Badge tone="deep">{TIER_FA[company.tier] ?? company.tier}</Badge>
                    <span className="font-mono" dir="ltr">{company.taxId}</span>
                  </p>
                </div>
                <ProgressRing value={Math.round((company.creditUsed / Math.max(1, company.creditLimit)) * 100)} size={72} stroke={7}>
                  <p className="display-num text-[13px] font-extrabold">{formatNumber(Math.round((company.creditUsed / Math.max(1, company.creditLimit)) * 100), locale)}٪</p>
                  <p className="text-[9px] text-white/40">{bi('مصرف', 'used')}</p>
                </ProgressRing>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-[11.5px]">
                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2.5">
                  <p className="text-white/40">{bi('سقف اعتبار', 'Limit')}</p>
                  <p className="display-num mt-0.5 font-bold">{formatCurrency(company.creditLimit, locale)}</p>
                </div>
                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2.5">
                  <p className="text-white/40">{bi('درگیر', 'In use')}</p>
                  <p className="display-num mt-0.5 font-bold text-warning">{formatCurrency(company.creditUsed, locale)}</p>
                </div>
                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2.5">
                  <p className="text-white/40">{bi('آزاد', 'Available')}</p>
                  <p className="display-num mt-0.5 font-bold text-success">{formatCurrency(Math.max(0, company.creditLimit - company.creditUsed), locale)}</p>
                </div>
                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-2.5">
                  <p className="text-white/40">{bi('مهلت پرداخت', 'Terms')}</p>
                  <p className="display-num mt-0.5 font-bold">{formatNumber(company.paymentTermsDays, locale)} {bi('روز', 'days')}</p>
                </div>
              </div>
              <p className="mt-2 text-[10.5px] text-white/35">
                <Building2 size={11} className="inline-block" /> {bi('اعتبار تا', 'credit until')} {formatDate(company.creditExpiresAt, locale)} · {bi('میانگر', 'account manager')}:{' '}
                {userById(db, company.managerId)?.nameFa ?? '—'}
              </p>
              <Link to={`/ops/customers/${company.id}`} className="mt-2.5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-primary hover:underline">
                {bi('پروندهٔ مشتری', 'Customer file')} <ArrowLeft size={13} />
              </Link>
            </Card>
          ) : (
            <Card className="p-4 sm:p-5">
              <h2 className="text-[15px] font-extrabold">{bi('کارفرما', 'Client')}</h2>
              <p className="mt-2 text-[11.5px] leading-6 text-white/45">
                {bi('این استعلام به‌صورت دستی ثبت شده و به پروندهٔ شرکتی متصل نیست. نام کارفرما در توضیح پروژه آمده است.', 'This request was logged by hand and is not linked to a company file. The client name is in the brief.')}
              </p>
              <Link to="/ops/crm" className="mt-2.5 inline-block text-[11.5px] font-semibold text-primary hover:underline">
                {bi('سرنخ‌ها', 'Leads')}
              </Link>
            </Card>
          )}

          <Card className="p-4 sm:p-5">
            <h2 className="text-[15px] font-extrabold">{bi('پروندهٔ درخواست', 'Request file')}</h2>
            <ul className="mt-3 space-y-2.5 text-[11.5px]">
              {[
                { k: bi('مرحلهٔ اجرا', 'Stage'), v: rfq.stage },
                { k: bi('نوع پروژه', 'Type'), v: rfq.projectType },
                { k: bi('متراژ / طبقات', 'Area / floors'), v: `${formatNumber(rfq.areaM2, locale)} m² · ${formatNumber(rfq.floors, locale)}` },
                { k: bi('حمل خواسته‌شده', 'Delivery'), v: `${rfq.delivery} · ${formatDate(rfq.when, locale)}` },
                { k: bi('آدرس کارگاه', 'Site'), v: rfq.address || '—' },
                { k: bi('ارجاع مشتری', 'Customer ref'), v: rfq.ref || '—' },
                { k: bi('پیوست', 'Attachment'), v: rfq.attachment || bi('ندارد', 'none') },
                { k: bi('ثبت توسط', 'submitted by'), v: userById(db, rfq.ownerId)?.nameFa ?? '—' }
              ].map((row) => (
                <li key={row.k} className="flex items-start justify-between gap-3 border-b border-white/[0.05] pb-2 last:border-0">
                  <span className="shrink-0 text-white/40">{row.k}</span>
                  <span className="min-w-0 text-end font-semibold text-white/75">{row.v}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3 text-[11.5px] leading-6 text-white/50">
              {rfq.brief || bi('توضیحی ثبت نشده است.', 'No brief recorded.')}
            </p>
          </Card>
        </div>
      </div>

      {/* ── assign modal ── */}
      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title={bi('ارجاع استعلام', 'Assign this RFQ')}
        description={bi('با ارجاع، وضعیت به بررسی فنی می‌رود و در خط زمانی ثبت می‌شود.', 'Assigning moves the request into technical review and logs a timeline entry.')}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setAssignOpen(false)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Button size="sm" onClick={applyAssign} disabled={!canTriage || !pick}>
              <UserPlus size={14} /> {bi('ثبت ارجاع', 'Assign')}
            </Button>
          </>
        }
      >
        <Field label={bi('کارشناس مسئول', 'Responsible specialist')}>
          <Select value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">{bi('انتخاب کنید…', 'Choose…')}</option>
            {staff.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nameFa} — {u.titleFa} ({db.rfqs.filter((r) => r.assignedTo === u.id && !['closed', 'rejected', 'ordered'].includes(r.status)).length})
              </option>
            ))}
          </Select>
        </Field>
        {!canTriage ? <p className="mt-3 text-[11.5px] text-danger">{bi('نقش شما مجوز ارجاع ندارد', 'Your role has no triage rights')}</p> : null}
      </Modal>

      {/* ── required-note modal (reject / close) ── */}
      <Modal
        open={!!gate}
        onClose={() => setGate(null)}
        title={gate?.status === 'rejected' ? bi('دلیل رد استعلام', 'Reason for rejecting') : bi('دلیل بستن استعلام', 'Reason for closing')}
        description={bi('یادداشت الزامی است و برای تیم فروش ثبت می‌شود.', 'A written reason is required and logged for the sales team.')}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setGate(null)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Button size="sm" variant="danger" onClick={confirmGate} disabled={!gateNote.trim()}>
              {gate?.status === 'rejected' ? bi('ثبت رد', 'Reject request') : bi('بستن استعلام', 'Close request')}
            </Button>
          </>
        }
      >
        <Field label={bi('یادداشت', 'Note')} hint={bi('خط زمانی استعلام یادداشت آزاد نمی‌پذیرد؛ متن به کانال فروش اعلان می‌شود.', 'The RFQ timeline takes no free text; the note is published to the sales channel.')}>
          <Textarea value={gateNote} onChange={(e) => setGateNote(e.target.value)} className="min-h-24 text-[12px]" placeholder={bi('مثلاً: قیمت رقابتی پایین‌تر بود؛ برای دورهٔ بعد بازنگری شود.', 'e.g. competitor price was lower; revisit next cycle.')} />
        </Field>
      </Modal>

      {/* ── notify buyer modal ── */}
      <Modal
        open={pingOpen}
        onClose={() => setPingOpen(false)}
        title={bi('اطلاعیه در پنل خریدار', 'Message in the buyer panel')}
        description={bi('برای حساب خریدار این استعلام ارسال می‌شود؛ فقط فارسی.', 'Delivered to the request owner inside their panel.')}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setPingOpen(false)}>
              {bi('انصراف', 'Cancel')}
            </Button>
            <Button size="sm" onClick={sendPing}>
              <MessageSquare size={14} /> {bi('ارسال', 'Send')}
            </Button>
          </>
        }
      >
        <Field label={bi('عنوان', 'Title')}>
          <Input value={ping.title} onChange={(e) => setPing({ ...ping, title: e.target.value })} className="text-[12px]" />
        </Field>
        <Field label={bi('متن', 'Body')} className="mt-3">
          <Textarea value={ping.body} onChange={(e) => setPing({ ...ping, body: e.target.value })} className="min-h-24 text-[12px]" />
        </Field>
        <p className="mt-2 text-[10.5px] text-white/30">
          {bi(`پیوند: /app/rfq/${rfq.id}`, `link: /app/rfq/${rfq.id}`)}
        </p>
      </Modal>
    </div>
  );
}

function quoteGrand(quote: NonNullable<Rfq['quote']>, vatRate: number): number {
  const net = quote.lines.reduce((s, l) => s + l.qty * l.unitPrice * (1 - l.discountPct / 100), 0);
  return Math.round(net + quote.shipping + Math.round(net * vatRate));
}
