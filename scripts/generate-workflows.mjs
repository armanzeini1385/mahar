/**
 * MAHAR — n8n workflow generator.
 *
 * Emits, into automation/n8n/:
 *   WF-0NN-<slug>.json  — n8n-importable exports (trigger → read → IF → act → notify → log back)
 *   registry.json       — the contract server/api.mjs validates every incoming call against
 *   README.md           — Persian operator notes
 *
 * The flow definitions live in this file on purpose: they describe the automation layer, not the
 * React app. Nothing here imports from src/, so the generator runs with plain node, needs no
 * bundler, and cannot break when app data files move.
 *
 * Run: npm run gen:workflows
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'automation', 'n8n');
const tempDir = join(root, 'automation', '.tmp');

/* ── Numbers mirrored from the app ───────────────────────────────────── */
/* src/lib/mahar.ts and src/data/mahar/seed.ts are the source of truth. These values are baked
   into node expressions, so regenerate after a change there — the README says so too. */
const VAT_RATE = 0.1;
const FREE_SHIPPING_FROM = 20_000_000;
const SHIPPING_FLAT = 1_850_000;
const RESPONSE_SLA_HOURS = 8;
const QUOTE_VALID_DAYS = 10;
const QUOTE_WARN_DAYS = 3;
const STALE_RFQ_DAYS = 5;
const FRESH_GUIDE_DAYS = 7;
const CREDIT_WARN_PCT = 85;
const ORDER_FLOW = ['pending', 'confirmed', 'picking', 'loading', 'shipped', 'delivered'];
/** The stages a buyer is actually told about — draft/confirmed stay internal. */
const NOTIFIED_STAGES = ['picking', 'loading', 'shipped', 'delivered'];

/** Slugs the ops desk (src/pages/ops/Automation.tsx) renders as cards. Guarded below. */
const DESK_SLUGS = [
  'rfq-triage',
  'quote-expiry',
  'stock-low-alert',
  'invoice-issue',
  'order-status-notify',
  'guide-promotion',
  'credit-sync',
  'daily-digest'
];

/** PlatformNotification['kind'] — a notify node must never invent a value outside this list. */
const NOTIFICATION_KINDS = ['rfq', 'order', 'invoice', 'stock', 'credit', 'ticket', 'content', 'system'];

const REQUIRED_ENV = [
  'MAHAR_API_BASE — آدرس server/api.mjs، بدون اسلش پایانی',
  'MAHAR_INTERNAL_TOKEN — باید با توکن همان سرویس یکی باشد',
  'SUPABASE_URL + کلید (به‌صورت Credential در n8n، هرگز داخل JSON)',
  'N8N_ENCRYPTION_KEY — رمزنگاری Credentialها در n8n',
  'MAHAR_OPS_USER_ID / MAHAR_SALES_USER_ID / MAHAR_WAREHOUSE_USER_ID / MAHAR_FINANCE_USER_ID / MAHAR_SUPPORT_USER_ID / MAHAR_CONTENT_USER_ID — شناسهٔ کاربری که اعلان داخلی به او می‌رسد',
  'MAHAR_N8N_BASE (اختیاری) — برای ساختن لینک اجرا در جریان خطا'
];

const envBase = '={{ $env.MAHAR_API_BASE }}';
const money = (n) => n.toLocaleString('en-US');

/* ── The flows ───────────────────────────────────────────────────────── */

const FLOWS = [
  {
    id: 'WF-001',
    slug: 'rfq-triage',
    nameFa: 'پاسخ‌دهی خودکار به استعلام',
    nameEn: 'RFQ triage & auto-reply',
    descFa: 'استعلام تازه را می‌خواند، اولویت و کارشناس پیشنهاد می‌دهد و پیام دریافت برای خریدار می‌فرستد.',
    descEn: 'Reads a new RFQ, proposes priority and owning team, sends the acknowledgement to the buyer.',
    trigger: 'event',
    n8nTrigger: 'webhook',
    webhookPath: 'mahar/rfq-created',
    cadenceFa: 'هر استعلام جدید',
    cadenceEn: 'on every new RFQ',
    category: 'rfq',
    entity: 'rfqs',
    seeded: true,
    defaultItems: 3,
    agentCode: 'rfq-triage',
    settingsRefs: [],
    notificationKind: 'rfq',
    flag: 'triage_needed',
    rule: "rfqs.status = new و rfqs.assigned_to خالی است؛ اولویت پیشنهادی از متراژ و تعداد طبقات حساب می‌شود.",
    reads: [
      {
        table: 'rfqs',
        label: 'Load the new RFQ',
        select:
          'id, company_id, owner_id, project_name, project_type, city, stage, area_m2, floors, delivery, status, priority, assigned_to, created_at',
        filters: [{ column: 'id', operator: 'eq', value: '={{ $json.body.rfq_id }}' }],
        note: 'The panel posts the new rfq_id; every other field is re-read from the row, never trusted from the webhook body.'
      }
    ],
    payload: { rfqId: '$json.id', status: '$json.status', suggestedPriority: '$json.suggested_priority' },
    enrich: `// MAHAR triage rule: an unassigned RFQ needs an owner before anyone can quote it.
const rfq = $json;
const area = Number(rfq.area_m2 || 0);
const floors = Number(rfq.floors || 1);
const bigSlab = area >= 800 || floors >= 4;
const needsTriage = rfq.status === 'new' && !rfq.assigned_to;
return {
  ...rfq,
  triage_needed: needsTriage,
  suggested_priority: bigSlab || rfq.priority === 'urgent' ? 'urgent' : 'normal',
  suggested_team: bigSlab ? 'technical' : 'sales',
  flag: needsTriage
};`,
    action: {
      label: 'Stage triage proposal',
      note: 'Proposal only. Assigning an owner is the app action assignRfq() — it writes audit_logs and moves rfqs.assigned_to. This export never does that.',
      fields: [
        { type: 'string', name: 'rfq_id', value: '={{ $json.id }}' },
        { type: 'string', name: 'proposed_priority', value: '={{ $json.suggested_priority }}' },
        { type: 'string', name: 'proposed_team', value: '={{ $json.suggested_team }}' },
        { type: 'boolean', name: 'applied', value: false }
      ]
    },
    notify: {
      label: 'Acknowledge to buyer',
      userId: '={{ $json.owner_id }}',
      tone: 'info',
      titleFa: 'استعلام شما دریافت شد',
      bodyFa: '={{ "استعلام «" + ($json.project_name || $json.id) + "» ثبت شد و در صف بررسی کارشناس است." }}',
      link: '={{ "/app/rfq/" + $json.id }}',
      note: 'user_id is the RFQ submitter, so the acknowledgement lands in the buyer panel only.'
    }
  },

  {
    id: 'WF-002',
    slug: 'rfq-sla-breach',
    nameFa: 'هشدار عبور از زمان پاسخ استعلام',
    nameEn: 'Unanswered RFQ SLA breach alert',
    descFa: 'استعلام‌های بی‌پاسخ را با سقف زمان پاسخ (responseSlaHours) مقایسه و برای کارشناس مسئول هشدار می‌فرستد.',
    descEn: 'Compares silent RFQs against settings.responseSlaHours and alerts the owning specialist.',
    trigger: 'schedule',
    n8nTrigger: 'schedule',
    schedule: '0 8,13,18 * * *',
    cadenceFa: 'سه بار در روز ۰۸:۰۰، ۱۳:۰۰، ۱۸:۰۰',
    cadenceEn: 'three times a day (08:00, 13:00, 18:00)',
    category: 'rfq',
    entity: 'rfqs',
    seeded: false,
    defaultItems: 2,
    settingsRefs: ['responseSlaHours'],
    notificationKind: 'rfq',
    flag: 'sla_breached',
    rule: "rfqs.status در ('new','review') و عمر استعلام بیشتر از settings.responseSlaHours ساعت.",
    reads: [
      {
        table: 'rfqs',
        label: 'Read open RFQs',
        select: 'id, owner_id, assigned_to, project_name, city, status, priority, created_at, updated_at',
        filters: [{ column: 'status', operator: 'in', value: 'new,review' }],
        order: { column: 'created_at', order: 'asc' },
        note: 'Oldest first: the row that breached longest is the row ops should see first.'
      }
    ],
    payload: { rfqId: '$json.id', hoursOpen: '$json.hours_open', slaHours: '$json.sla_hours', status: '$json.status' },
    enrich: `// settings.responseSlaHours is mirrored here; regenerate this export after ops changes the setting.
const SLA_HOURS = ${RESPONSE_SLA_HOURS};
const rfq = $json;
const opened = new Date(rfq.created_at).getTime();
const hoursOpen = Number.isFinite(opened) ? (Date.now() - opened) / 3600000 : 0;
const waiting = rfq.status === 'new' || rfq.status === 'review';
const breached = hoursOpen > SLA_HOURS;
return {
  ...rfq,
  sla_hours: SLA_HOURS,
  hours_open: Math.round(hoursOpen),
  sla_breached: waiting && breached,
  flag: waiting && breached
};`,
    action: {
      label: 'Build escalation record',
      note: 'The escalation is a record for the run ledger; re-assigning an RFQ stays a human decision in the RFQ desk.',
      fields: [
        { type: 'string', name: 'rfq_id', value: '={{ $json.id }}' },
        { type: 'number', name: 'hours_over_sla', value: '={{ $json.hours_open - $json.sla_hours }}' },
        { type: 'string', name: 'escalate_to', value: '={{ $json.assigned_to ? "ops_manager" : "sales" }}' }
      ]
    },
    notify: {
      label: 'Alert the owner',
      userId: '={{ $json.assigned_to || $env.MAHAR_OPS_USER_ID }}',
      tone: 'warning',
      titleFa: 'استعلام بدون پاسخ مانده است',
      bodyFa: '={{ "استعلام «" + ($json.project_name || $json.id) + "» پس از " + $json.hours_open + " ساعت هنوز بی‌پاسخ است (سقف " + $json.sla_hours + " ساعت)." }}',
      link: '={{ "/ops/rfq/" + $json.id }}',
      note: 'Goes to the assigned specialist, or to ops when nobody has picked it up yet. Never to the buyer.'
    }
  },

  {
    id: 'WF-003',
    slug: 'quote-expiry',
    nameFa: 'یادآوری پیش‌فاکتور در آستانهٔ انقضا',
    nameEn: 'Quote expiry reminder',
    descFa: 'پیش‌فاکتورهایی که به پایان اعتبار نزدیک‌اند را پیدا و برای خریدار و کارشناس فروش یادآوری می‌کند.',
    descEn: 'Finds quotes nearing quote_valid_until and reminds buyer and sales owner.',
    trigger: 'schedule',
    n8nTrigger: 'schedule',
    schedule: '0 7 * * *',
    cadenceFa: 'روزانه ساعت ۰۷:۰۰',
    cadenceEn: 'daily at 07:00',
    category: 'rfq',
    entity: 'rfqs',
    seeded: true,
    defaultItems: 2,
    agentCode: 'quote-drafter',
    settingsRefs: ['quoteValidDays'],
    notificationKind: 'rfq',
    flag: 'quote_needs_attention',
    rule: `rfqs.status = quoted و rfqs.quote_valid_until تا ${QUOTE_WARN_DAYS} روز دیگر باقی دارد یا گذشته است.`,
    reads: [
      {
        table: 'rfqs',
        label: 'Read quoted RFQs',
        select:
          'id, owner_id, assigned_to, company_id, project_name, status, quote_valid_until, quote_shipping, quote_credit_usable, created_at',
        filters: [
          { column: 'status', operator: 'eq', value: 'quoted' },
          { column: 'quote_valid_until', operator: 'notNull', value: '' }
        ],
        order: { column: 'quote_valid_until', order: 'asc' },
        note: 'Priced rows live in rfq_quote_lines; the reminder only needs the validity window on the RFQ header.'
      }
    ],
    payload: { rfqId: '$json.id', daysLeft: '$json.days_left', quoteState: '$json.quote_state', validUntil: '$json.quote_valid_until' },
    enrich: `// settings.quoteValidDays = ${QUOTE_VALID_DAYS}; the reminder fires inside the last ${QUOTE_WARN_DAYS} days.
const WARN_DAYS = ${QUOTE_WARN_DAYS};
const rfq = $json;
const until = new Date(rfq.quote_valid_until).getTime();
const daysLeft = Number.isFinite(until) ? Math.ceil((until - Date.now()) / 86400000) : null;
const expiring = daysLeft !== null && daysLeft >= 0 && daysLeft <= WARN_DAYS;
const expired = daysLeft !== null && daysLeft < 0;
return {
  ...rfq,
  days_left: daysLeft,
  quote_state: expired ? 'expired' : expiring ? 'expiring' : 'valid',
  quote_needs_attention: expiring || expired,
  flag: expiring || expired
};`,
    action: {
      label: 'Stage reminder variant',
      note: 'An expiring quote is renewed by the buyer (acceptQuote); an expired one must be re-quoted by sales. The flow only labels which case it is.',
      fields: [
        { type: 'string', name: 'rfq_id', value: '={{ $json.id }}' },
        { type: 'string', name: 'reminder_type', value: '={{ $json.quote_state }}' },
        { type: 'number', name: 'days_left', value: '={{ $json.days_left }}' },
        { type: 'boolean', name: 'credit_usable', value: '={{ $json.quote_credit_usable === true }}' }
      ]
    },
    notify: {
      label: 'Remind the buyer',
      userId: '={{ $json.owner_id }}',
      tone: 'warning',
      titleFa: '={{ $json.quote_state === "expired" ? "پیش‌فاکتور منقضی شده است" : "مهلت پیش‌فاکتور رو به پایان است" }}',
      bodyFa: '={{ $json.quote_state === "expired" ? "اعتبار پیش‌فاکتور «" + ($json.project_name || $json.id) + "» تمام شده؛ برای قیمت تازه استعلام را باز کنید." : "پیش‌فاکتور «" + ($json.project_name || $json.id) + "» تا " + $json.days_left + " روز دیگر معتبر است." }}',
      link: '={{ "/app/rfq/" + $json.id }}',
      note: 'The buyer sees validity; sales sees the same run in the ledger instead of a second notification.'
    }
  },

  {
    id: 'WF-004',
    slug: 'rfq-pipeline-digest',
    nameFa: 'خلاصهٔ خط استعلام برای فروش',
    nameEn: 'Stale RFQ pipeline digest for sales',
    descFa: 'استعلام‌های باز که چند روز حرکت نداشته‌اند را با نرخ تبدیل خط، در یک گزارش هفتگی به کارشناس فروش می‌دهد.',
    descEn: 'Untouched open RFQs plus pipeline conversion, as one weekly digest for the sales desk.',
    trigger: 'schedule',
    n8nTrigger: 'schedule',
    schedule: '0 11 * * 6',
    cadenceFa: 'شنبه ۱۱:۰۰',
    cadenceEn: 'Saturday 11:00',
    category: 'rfq',
    entity: 'rfqs',
    seeded: false,
    defaultItems: 6,
    aggregate: true,
    settingsRefs: [],
    notificationKind: 'rfq',
    flag: 'has_stale_rfqs',
    rule: `rfqs.status در ('new','review','quoted','accepted') و بیش از ${STALE_RFQ_DAYS} روز بدون به‌روزرسانی.`,
    reads: [
      {
        table: 'rfqs',
        label: 'Read live pipeline',
        select: 'id, project_name, city, status, priority, assigned_to, area_m2, created_at, updated_at',
        filters: [{ column: 'status', operator: 'in', value: 'new,review,quoted,accepted' }],
        note: 'Everything still winnable, so conversion can be computed on the same pass.'
      }
    ],
    payload: { runDate: '$json.run_date', openCount: '$json.open_count', staleCount: '$json.stale_count', conversionPct: '$json.conversion_pct' },
    enrich: `// One summary item: counts sales can act on, oldest-stale first.
const STALE_DAYS = ${STALE_RFQ_DAYS};
const rows = $input.all().map((i) => i.json);
const now = Date.now();
const dayAge = (iso) => (now - new Date(iso).getTime()) / 86400000;
const stale = rows.filter((r) => dayAge(r.updated_at) > STALE_DAYS);
const quoted = rows.filter((r) => r.status === 'quoted');
const won = rows.filter((r) => r.status === 'accepted');
const list = stale
  .sort((a, b) => dayAge(b.updated_at) - dayAge(a.updated_at))
  .slice(0, 8)
  .map((r) => '• ' + (r.project_name || r.id) + ' — ' + Math.round(dayAge(r.updated_at)) + ' روز (' + r.status + ')')
  .join('\\n');
return [{
  json: {
    run_date: new Date(now).toISOString().slice(0, 10),
    open_count: rows.length,
    stale_count: stale.length,
    quoted_count: quoted.length,
    won_count: won.length,
    conversion_pct: rows.length ? Math.round((won.length / rows.length) * 100) : 0,
    stale_list: list || '—',
    processed: stale.length,
    has_stale_rfqs: stale.length > 0,
    flag: stale.length > 0
  }
}];`,
    action: {
      label: 'Compose digest body',
      note: 'Digest text only. Nothing here reassigns an RFQ; owners stay whoever sales set in the desk.',
      fields: [
        { type: 'string', name: 'digest_title', value: '={{ "خط استعلام — " + $json.open_count + " مورد باز، " + $json.stale_count + " بلاتکلیف" }}' },
        { type: 'string', name: 'stale_list', value: '={{ $json.stale_list }}' },
        { type: 'number', name: 'conversion_pct', value: '={{ $json.conversion_pct }}' }
      ]
    },
    notify: {
      label: 'Send to sales desk',
      userId: '={{ $env.MAHAR_SALES_USER_ID }}',
      tone: 'info',
      titleFa: '={{ "خلاصهٔ خط استعلام — " + $json.stale_count + " مورد بلاتکلیف" }}',
      bodyFa: '={{ "استعلام‌های باز: " + $json.open_count + " · بلاتکلیف بیش از ۵ روز: " + $json.stale_count + " · نرخ تبدیل: " + $json.conversion_pct + "٪\\n" + $json.stale_list }}',
      link: '/ops/rfq',
      note: 'MAHAR_SALES_USER_ID must be a real users.id (the sales lead); without it the node fails instead of writing a row for nobody.'
    }
  },

  {
    id: 'WF-005',
    slug: 'stock-low-alert',
    nameFa: 'هشدار موجودی زیر حداقل',
    nameEn: 'Low stock alert',
    descFa: 'موجودی آزاد (موجودی منهای رزرو) را با نقطهٔ سفارش مقایسه و برای انبار اعلان می‌سازد.',
    descEn: 'Compares free stock against the reorder point and alerts the warehouse.',
    trigger: 'schedule',
    n8nTrigger: 'schedule',
    schedule: '0 */6 * * *',
    cadenceFa: 'هر ۶ ساعت',
    cadenceEn: 'every 6 hours',
    category: 'stock',
    entity: 'products',
    seeded: true,
    defaultItems: 2,
    settingsRefs: [],
    notificationKind: 'stock',
    idemField: 'code',
    flag: 'below_reorder_point',
    rule: 'products.active = true و min_stock > 0 و stock_qty - reserved_qty < min_stock — همان شرط lowStock().',
    reads: [
      {
        table: 'products',
        label: 'Read stockable lines',
        select:
          'code, name_fa, family, status, price, unit, moq, lead_days, stock_qty, reserved_qty, min_stock, warehouse, unit_cost, updated_at',
        filters: [
          { column: 'active', operator: 'eq', value: 'true' },
          { column: 'min_stock', operator: 'gt', value: '0' }
        ],
        note: 'Matches the partial index products_low_stock_idx, so the read stays cheap on a large catalogue. products has no id column — code is the key.'
      }
    ],
    payload: { code: '$json.code', freeQty: '$json.free_qty', reorderPoint: '$json.reorder_point', unitsShort: '$json.units_below_point' },
    enrich: `// Same rule as lowStock() in src/lib/mahar.ts: free = stock_qty - reserved_qty.
const p = $json;
const free = Number(p.stock_qty || 0) - Number(p.reserved_qty || 0);
const min = Number(p.min_stock || 0);
const below = min > 0 && free < min;
return {
  ...p,
  free_qty: free,
  reorder_point: min,
  units_below_point: Math.max(0, min - free),
  out_of_stock: free <= 0,
  below_reorder_point: below,
  flag: below
};`,
    action: {
      label: 'Propose replenishment',
      note: 'Proposes a quantity and its cost. Nothing is written: stock changes go through adjustStock() (capability stock.adjust) with a warehouse actor and an audit row.',
      fields: [
        { type: 'string', name: 'code', value: '={{ $json.code }}' },
        { type: 'number', name: 'suggest_units', value: '={{ Math.max(Number($json.moq || 1), ($json.reorder_point * 2) - $json.free_qty) }}' },
        { type: 'number', name: 'suggest_cost', value: '={{ Math.max(Number($json.moq || 1), ($json.reorder_point * 2) - $json.free_qty) * Number($json.unit_cost || 0) }}' },
        { type: 'string', name: 'warehouse', value: '={{ $json.warehouse }}' },
        { type: 'number', name: 'lead_days', value: '={{ Number($json.lead_days || 0) }}' }
      ]
    },
    notify: {
      label: 'Alert warehouse',
      userId: '={{ $env.MAHAR_WAREHOUSE_USER_ID }}',
      tone: '={{ $json.out_of_stock ? "danger" : "warning" }}',
      titleFa: '={{ $json.out_of_stock ? "موجودی تمام شده" : "موجودی زیر نقطهٔ سفارش" }}',
      bodyFa: '={{ $json.name_fa + " (" + $json.code + "): آزاد " + $json.free_qty + " " + $json.unit + "، نقطهٔ سفارش " + $json.reorder_point + "." }}',
      link: '={{ "/ops/stock?code=" + $json.code }}',
      note: 'Buyers never receive stock alerts — only warehouse and ops do.'
    }
  },

  {
    id: 'WF-006',
    slug: 'order-status-notify',
    nameFa: 'به‌روزرسانی وضعیت سفارش',
    nameEn: 'Order status notify',
    descFa: 'هر تغییر وضعیت سفارش را به خریدار و گروه مربوط اعلام می‌کند تا پرونده بی‌خبر نماند.',
    descEn: 'Announces each order status change to the buyer and the owning team.',
    trigger: 'event',
    n8nTrigger: 'webhook',
    webhookPath: 'mahar/order-status-changed',
    cadenceFa: 'با هر تغییر وضعیت',
    cadenceEn: 'per status change',
    category: 'order',
    entity: 'orders',
    seeded: true,
    defaultItems: 5,
    settingsRefs: [],
    notificationKind: 'order',
    flag: 'stage_notifiable',
    rule: 'orders.status در picking / loading / shipped / delivered — همان مراحل ORDER_FLOW که خریدار باید ببیند.',
    reads: [
      {
        table: 'orders',
        label: 'Load the order',
        select:
          'id, company_id, owner_id, status, total, shipping, delivery_date, tracking_code, carrier, invoice_id, rfq_id, created_at, updated_at',
        filters: [{ column: 'id', operator: 'eq', value: '={{ $json.body.order_id }}' }],
        note: 'advanceOrder()/setOrderStatus() append the order_events row; this flow only reads the resulting status.'
      }
    ],
    payload: { orderId: '$json.id', status: '$json.status', stage: '$json.stage_label_fa', stageIndex: '$json.stage_index' },
    enrich: `// ORDER_FLOW from src/data/mahar/catalog.ts — the same six stages the progress bar renders.
const ORDER_FLOW = ['pending', 'confirmed', 'picking', 'loading', 'shipped', 'delivered'];
const NOTIFIED = ['picking', 'loading', 'shipped', 'delivered'];
const LABELS = {
  pending: 'در انتظار تأیید',
  confirmed: 'تأیید شده',
  picking: 'در حال چیدن در انبار',
  loading: 'بارگیری و تحویل به باربری',
  shipped: 'ارسال شده',
  delivered: 'تحویل شده'
};
const o = $json;
const index = ORDER_FLOW.indexOf(o.status);
return {
  ...o,
  stage_index: index,
  stage_total: ORDER_FLOW.length,
  stage_label_fa: LABELS[o.status] || o.status,
  has_tracking: Boolean(o.tracking_code && o.tracking_code.length),
  stage_notifiable: NOTIFIED.indexOf(o.status) >= 0,
  flag: NOTIFIED.indexOf(o.status) >= 0
};`,
    action: {
      label: 'Build status payload',
      note: 'No write. The status is already persisted by the panel action that fired this webhook.',
      fields: [
        { type: 'string', name: 'order_id', value: '={{ $json.id }}' },
        { type: 'string', name: 'status', value: '={{ $json.status }}' },
        { type: 'string', name: 'stage_fa', value: '={{ $json.stage_label_fa }}' },
        { type: 'string', name: 'tracking_code', value: '={{ $json.tracking_code }}' },
        { type: 'string', name: 'carrier', value: '={{ $json.carrier }}' }
      ]
    },
    notify: {
      label: 'Notify the buyer',
      userId: '={{ $json.owner_id }}',
      tone: '={{ $json.status === "delivered" ? "success" : "info" }}',
      titleFa: '={{ "سفارش " + $json.id + " — " + $json.stage_label_fa }}',
      bodyFa: '={{ "مرحلهٔ " + ($json.stage_index + 1) + " از " + $json.stage_total + ": " + $json.stage_label_fa + ($json.has_tracking ? " — کد بارگیری " + $json.tracking_code + " (" + $json.carrier + ")" : "") + "." }}',
      link: '={{ "/app/orders/" + $json.id }}',
      note: 'draft/confirmed/pending are filtered out by the IF node on purpose: the buyer is told from picking onwards.'
    }
  },

  {
    id: 'WF-007',
    slug: 'invoice-issue',
    nameFa: 'صدور فاکتور پس از تحویل',
    nameEn: 'Invoice issue on delivery',
    descFa: 'سفارش تحویل‌شده بدون فاکتور را شناسایی و پیش‌نویس فاکتور رسمی را آمادهٔ تأیید مالی می‌کند.',
    descEn: 'Detects delivered orders without an invoice and stages a draft for finance approval.',
    trigger: 'event',
    n8nTrigger: 'webhook',
    webhookPath: 'mahar/order-delivered',
    cadenceFa: 'با رویداد «تحویل شد»',
    cadenceEn: "on the 'delivered' event",
    category: 'invoice',
    entity: 'orders',
    seeded: true,
    defaultItems: 1,
    agentCode: 'quote-drafter',
    settingsRefs: ['vatRate', 'freeShippingFrom', 'shippingFlat'],
    notificationKind: 'invoice',
    flag: 'invoice_missing',
    rule: 'orders.status = delivered و orders.invoice_id تهی است.',
    reads: [
      {
        table: 'orders',
        label: 'Load delivered order',
        select:
          'id, company_id, owner_id, status, subtotal, discount, shipping, vat, total, paid_with_credit, delivery_date, invoice_id, order_lines(code, qty, unit_price, discount_pct, line_total)',
        filters: [{ column: 'id', operator: 'eq', value: '={{ $json.body.order_id }}' }],
        note: 'Lines come along so the draft can be checked against the stored totals instead of trusting them.'
      }
    ],
    payload: { orderId: '$json.id', net: '$json.net', vat: '$json.draft_vat', total: '$json.draft_total' },
    enrich: `// Mirrors cartTotals(): VAT_RATE = ${VAT_RATE}, shipping waived from ${FREE_SHIPPING_FROM}, otherwise ${SHIPPING_FLAT}.
const VAT_RATE = ${VAT_RATE};
const FREE_SHIPPING_FROM = ${FREE_SHIPPING_FROM};
const SHIPPING_FLAT = ${SHIPPING_FLAT};
const o = $json;
const net = Number(o.subtotal || 0) - Number(o.discount || 0);
const shipping = net >= FREE_SHIPPING_FROM ? 0 : Number(o.shipping || SHIPPING_FLAT);
const vat = Math.round(net * VAT_RATE);
const total = Math.round(net + shipping + vat);
return {
  ...o,
  net,
  shipping,
  draft_vat: vat,
  draft_total: total,
  totals_match: Math.round(Number(o.total || 0)) === total,
  invoice_missing: o.status === 'delivered' && !o.invoice_id,
  flag: o.status === 'delivered' && !o.invoice_id
};`,
    action: {
      label: 'Draft invoice (awaits finance)',
      note: 'issueInvoice() needs the invoice.issue capability (finance / super_admin). This node only prepares the numbers for that manual step.',
      fields: [
        { type: 'string', name: 'order_id', value: '={{ $json.id }}' },
        { type: 'string', name: 'company_id', value: '={{ $json.company_id }}' },
        { type: 'number', name: 'subtotal', value: '={{ Number($json.subtotal || 0) }}' },
        { type: 'number', name: 'discount', value: '={{ Number($json.discount || 0) }}' },
        { type: 'number', name: 'shipping', value: '={{ $json.shipping }}' },
        { type: 'number', name: 'vat', value: '={{ $json.draft_vat }}' },
        { type: 'number', name: 'total', value: '={{ $json.draft_total }}' },
        { type: 'boolean', name: 'totals_match', value: '={{ $json.totals_match === true }}' },
        { type: 'boolean', name: 'awaiting_finance_approval', value: true }
      ]
    },
    notify: {
      label: 'Queue for finance',
      userId: '={{ $env.MAHAR_FINANCE_USER_ID }}',
      tone: 'info',
      titleFa: '={{ "پیش‌نویس فاکتور سفارش " + $json.id }}',
      bodyFa: '={{ "مبلغ نهایی " + $json.draft_total.toLocaleString("fa-IR") + " تومان (مالیات " + $json.draft_vat.toLocaleString("fa-IR") + " تومان). صدور نیازمند تأیید مالی است." }}',
      link: '={{ "/ops/orders/" + $json.id }}',
      note: 'If the stored total disagrees with the recomputed one, totals_match is false and finance reconciles before issuing.'
    }
  },

  {
    id: 'WF-008',
    slug: 'invoice-overdue',
    nameFa: 'یادآوری فاکتور معوق',
    nameEn: 'Overdue receivable reminder',
    descFa: 'فاکتورهای صادرشده‌ای که از سررسید گذشته‌اند را با روزهای تأخیر و مبلغ باز برای مالی یادآوری می‌کند.',
    descEn: 'Issued invoices past due_at, with days late and open amount, reminded to finance.',
    trigger: 'schedule',
    n8nTrigger: 'schedule',
    schedule: '0 9 * * *',
    cadenceFa: 'روزانه ساعت ۰۹:۰۰',
    cadenceEn: 'daily at 09:00',
    category: 'invoice',
    entity: 'invoices',
    seeded: false,
    defaultItems: 3,
    settingsRefs: [],
    notificationKind: 'invoice',
    flag: 'invoice_late',
    rule: 'isLateInvoice(): status = overdue یا (status = issued و due_at در گذشته) و payment_ref خالی.',
    reads: [
      {
        table: 'invoices',
        label: 'Read open receivables',
        select: 'id, order_id, company_id, issued_at, due_at, subtotal, discount, shipping, vat, total, vat_rate, status, payment_ref, note',
        filters: [{ column: 'status', operator: 'in', value: 'issued,overdue' }],
        order: { column: 'due_at', order: 'asc' },
        note: 'Oldest due date first — the collection priority ops actually uses.'
      }
    ],
    payload: { invoiceId: '$json.id', daysLate: '$json.days_late', total: '$json.total', status: '$json.status' },
    enrich: `// isLateInvoice() from src/lib/mahar.ts, plus the amount still open.
const i = $json;
const due = new Date(i.due_at).getTime();
const daysLate = Number.isFinite(due) ? Math.floor((Date.now() - due) / 86400000) : 0;
const late = i.status === 'overdue' || (i.status === 'issued' && Number.isFinite(due) && due < Date.now());
const settled = Boolean(i.payment_ref && i.payment_ref.length);
return {
  ...i,
  days_late: Math.max(0, daysLate),
  open_amount: Number(i.total || 0),
  invoice_late: late && !settled,
  flag: late && !settled
};`,
    action: {
      label: 'Build collection record',
      note: 'The flow never flips an invoice to overdue by itself and never touches credit: payInvoice()/adjustCredit() stay manual finance actions.',
      fields: [
        { type: 'string', name: 'invoice_id', value: '={{ $json.id }}' },
        { type: 'string', name: 'company_id', value: '={{ $json.company_id }}' },
        { type: 'number', name: 'days_late', value: '={{ $json.days_late }}' },
        { type: 'number', name: 'open_amount', value: '={{ $json.open_amount }}' },
        { type: 'string', name: 'collection_step', value: '={{ $json.days_late >= 14 ? "call" : $json.days_late >= 4 ? "second-reminder" : "first-reminder" }}' }
      ]
    },
    notify: {
      label: 'Remind finance',
      userId: '={{ $env.MAHAR_FINANCE_USER_ID }}',
      tone: 'danger',
      titleFa: '={{ "فاکتور " + $json.id + " معوق مانده است" }}',
      bodyFa: '={{ "سررسید " + String($json.due_at).slice(0, 10) + " بوده و " + $json.days_late + " روز از آن می‌گذرد. مبلغ باز: " + $json.open_amount.toLocaleString("fa-IR") + " تومان." }}',
      link: '={{ "/ops/invoices/" + $json.id }}',
      note: 'A buyer-facing copy stays a human call from the finance desk; dunning is not automated here.'
    }
  },

  {
    id: 'WF-009',
    slug: 'credit-sync',
    nameFa: 'همگام‌سازی مصرف اعتبار',
    nameEn: 'Credit usage sync',
    descFa: 'مصرف و آزادسازی اعتبار را با فاکتورهای تسویه‌شده تطبیق و اختلاف را گزارش می‌کند.',
    descEn: 'Reconciles credit usage against settled invoices and reports drift.',
    trigger: 'schedule',
    n8nTrigger: 'schedule',
    schedule: '30 23 * * *',
    cadenceFa: 'روزانه ۲۳:۳۰',
    cadenceEn: 'daily 23:30',
    category: 'credit',
    entity: 'companies',
    seeded: false,
    defaultItems: 4,
    settingsRefs: ['creditDefault'],
    notificationKind: 'credit',
    flag: 'credit_drift',
    rule: 'مجموع دفتر credit_entries (usage − release + adjust) با companies.credit_used برابر نیست.',
    reads: [
      {
        table: 'companies',
        label: 'Read credit accounts',
        select: 'id, name, tier, credit_limit, credit_used, payment_terms_days, manager_id, credit_entries(id, kind, amount, balance_after, at)',
        filters: [{ column: 'credit_limit', operator: 'gt', value: '0' }],
        note: 'The nested credit_entries read is what makes drift visible; the ledger itself is append-only.'
      }
    ],
    payload: { companyId: '$json.id', ledgerUsed: '$json.ledger_used', storedUsed: '$json.credit_used', drift: '$json.drift' },
    enrich: `// usage reserves credit, release frees it, adjust moves it by sign; limit does not change usage.
const c = $json;
const entries = Array.isArray(c.credit_entries) ? c.credit_entries : [];
let ledger = 0;
for (const e of entries) {
  const amount = Number(e.amount || 0);
  if (e.kind === 'usage') ledger += amount;
  else if (e.kind === 'release') ledger -= amount;
  else if (e.kind === 'adjust') ledger += amount;
}
const stored = Number(c.credit_used || 0);
const drift = Math.round(stored - ledger);
return {
  ...c,
  ledger_used: ledger,
  drift,
  entry_count: entries.length,
  credit_drift: Math.abs(drift) >= 1,
  flag: Math.abs(drift) >= 1
};`,
    action: {
      label: 'Report drift',
      note: 'adjustCredit() (capability credit.manage) is the only writer of the ledger. This flow reports; it never corrects a balance silently.',
      fields: [
        { type: 'string', name: 'company_id', value: '={{ $json.id }}' },
        { type: 'string', name: 'company_name', value: '={{ $json.name }}' },
        { type: 'number', name: 'drift_toman', value: '={{ $json.drift }}' },
        { type: 'number', name: 'ledger_entries', value: '={{ $json.entry_count }}' }
      ]
    },
    notify: {
      label: 'Tell finance',
      userId: '={{ $json.manager_id || $env.MAHAR_FINANCE_USER_ID }}',
      tone: 'warning',
      titleFa: '={{ "اختلاف اعتبار در «" + $json.name + "»" }}',
      bodyFa: '={{ "دفتر اعتبار: " + $json.ledger_used.toLocaleString("fa-IR") + " تومان · مقدار ثبت‌شده: " + Number($json.credit_used).toLocaleString("fa-IR") + " تومان · اختلاف: " + $json.drift.toLocaleString("fa-IR") + " تومان." }}',
      link: '={{ "/ops/customers/" + $json.id }}',
      note: 'Finance and the account manager see this; the customer never does.'
    }
  },

  {
    id: 'WF-010',
    slug: 'credit-limit-alert',
    nameFa: 'هشدار نزدیک‌شدن به سقف اعتبار',
    nameEn: 'Credit limit near-exhaustion warning',
    descFa: 'شرکت‌هایی که مصرف اعتبارشان به سقف نزدیک شده یا از آن گذشته را برای مالی و مدیر حساب خبر می‌کند.',
    descEn: 'Companies whose credit usage nears or crosses the ceiling, flagged to finance and the account manager.',
    trigger: 'schedule',
    n8nTrigger: 'schedule',
    schedule: '0 10 * * *',
    cadenceFa: 'روزانه ساعت ۱۰:۰۰',
    cadenceEn: 'daily at 10:00',
    category: 'credit',
    entity: 'companies',
    seeded: false,
    defaultItems: 2,
    settingsRefs: ['creditDefault'],
    notificationKind: 'credit',
    flag: 'credit_running_low',
    rule: `credit_used ÷ credit_limit ≥ ${CREDIT_WARN_PCT}٪ (هشدار) یا ≥ ۱۰۰٪ (توقف).`,
    reads: [
      {
        table: 'companies',
        label: 'Read credit ceilings',
        select: 'id, name, tier, credit_limit, credit_used, credit_expires_at, payment_terms_days, manager_id',
        filters: [{ column: 'credit_limit', operator: 'gt', value: '0' }],
        note: 'credit_expires_at is a Jalali text label in this schema, so it is reported as-is and never parsed as an instant.'
      }
    ],
    payload: { companyId: '$json.id', utilisationPct: '$json.utilisation_pct', available: '$json.available', tier: '$json.tier' },
    enrich: `// Free credit = limit - used; the warning fires before the buyer is blocked at checkout.
const WARN_PCT = ${CREDIT_WARN_PCT};
const c = $json;
const limit = Number(c.credit_limit || 0);
const used = Number(c.credit_used || 0);
const pct = limit > 0 ? Math.round((used / limit) * 100) : 0;
return {
  ...c,
  available: Math.max(0, limit - used),
  utilisation_pct: pct,
  credit_exhausted: pct >= 100,
  credit_running_low: pct >= WARN_PCT,
  flag: pct >= WARN_PCT
};`,
    action: {
      label: 'Build review record',
      note: 'Raising a limit is grantCreditApproval()/adjustCredit() by finance, based on payment history — not an automatic write.',
      fields: [
        { type: 'string', name: 'company_id', value: '={{ $json.id }}' },
        { type: 'number', name: 'utilisation_pct', value: '={{ $json.utilisation_pct }}' },
        { type: 'number', name: 'available_toman', value: '={{ $json.available }}' },
        { type: 'string', name: 'recommended_action', value: '={{ $json.credit_exhausted ? "block-new-credit-orders" : "review-limit" }}' }
      ]
    },
    notify: {
      label: 'Alert finance and manager',
      userId: '={{ $json.manager_id || $env.MAHAR_FINANCE_USER_ID }}',
      tone: '={{ $json.credit_exhausted ? "danger" : "warning" }}',
      titleFa: '={{ $json.credit_exhausted ? "سقف اعتبار «" + $json.name + "» تمام شده" : "اعتبار «" + $json.name + "» رو به پایان است" }}',
      bodyFa: '={{ "مصرف " + $json.utilisation_pct + "٪ از سقف؛ باقی‌مانده " + $json.available.toLocaleString("fa-IR") + " تومان." }}',
      link: '={{ "/ops/customers/" + $json.id }}',
      note: 'manager_id is a users.id on companies, which is why the env fallback is only needed for unowned accounts.'
    }
  },

  {
    id: 'WF-011',
    slug: 'ticket-sla',
    nameFa: 'هشدار تیکت بی‌پاسخ',
    nameEn: 'Unanswered ticket SLA alert',
    descFa: 'تیکت‌های باز یا در انتظار که از سقف زمان پاسخ گذشته‌اند را با پیش‌نویس پاسخ به پشتیبانی نشان می‌دهد.',
    descEn: 'Open or pending tickets past the response window, with a drafted first reply for support.',
    trigger: 'schedule',
    n8nTrigger: 'schedule',
    schedule: '0 9,15 * * *',
    cadenceFa: 'دو بار در روز ۰۹:۰۰ و ۱۵:۰۰',
    cadenceEn: 'twice a day (09:00, 15:00)',
    category: 'ticket',
    entity: 'tickets',
    seeded: false,
    defaultItems: 3,
    agentCode: 'support-reply',
    settingsRefs: ['responseSlaHours'],
    notificationKind: 'ticket',
    flag: 'ticket_breached',
    rule: `tickets.status در ('open','pending') و ${RESPONSE_SLA_HOURS} ساعت از آخرین پیام مشتری (یا از ثبت تیکت) بی‌پاسخ گذشته است.`,
    reads: [
      {
        table: 'tickets',
        label: 'Read live tickets',
        select:
          'id, company_id, owner_id, subject, category, priority, status, order_id, assigned_to, created_at, updated_at, ticket_messages(sender, at)',
        filters: [{ column: 'status', operator: 'in', value: 'open,pending' }],
        note: 'The nested ticket_messages read is what separates "waiting on us" from "waiting on the customer".'
      }
    ],
    payload: { ticketId: '$json.id', hoursWaiting: '$json.hours_waiting', unanswered: '$json.unanswered', priority: '$json.priority' },
    enrich: `// settings.responseSlaHours = ${RESPONSE_SLA_HOURS}. Waiting on staff means no staff message, or none after the last customer message.
const SLA_HOURS = ${RESPONSE_SLA_HOURS};
const t = $json;
const msgs = Array.isArray(t.ticket_messages) ? t.ticket_messages : [];
const hoursSince = (iso) => (Number.isFinite(new Date(iso).getTime()) ? (Date.now() - new Date(iso).getTime()) / 3600000 : 0);
const staffMsgs = msgs.filter((m) => m.sender === 'staff');
const customerMsgs = msgs.filter((m) => m.sender === 'customer');
const lastStaffAt = staffMsgs.length ? staffMsgs.map((m) => m.at).sort().slice(-1)[0] : null;
const lastCustomerAt = customerMsgs.length ? customerMsgs.map((m) => m.at).sort().slice(-1)[0] : null;
const unanswered = staffMsgs.length === 0;
const waitingFrom = unanswered ? t.created_at : lastCustomerAt && lastCustomerAt > lastStaffAt ? lastCustomerAt : lastStaffAt;
const hoursWaiting = Math.round(hoursSince(waitingFrom));
const breached = hoursWaiting > SLA_HOURS;
return {
  ...t,
  unanswered,
  hours_waiting: hoursWaiting,
  sla_hours: SLA_HOURS,
  ticket_breached: breached,
  flag: breached
};`,
    action: {
      label: 'Draft first reply',
      note: 'The support-reply agent drafts; replyTicket() is what posts it, under a support/technical user holding ticket.reply.',
      fields: [
        { type: 'string', name: 'ticket_id', value: '={{ $json.id }}' },
        { type: 'string', name: 'draft_agent', value: 'support-reply' },
        { type: 'string', name: 'category', value: '={{ $json.category }}' },
        { type: 'string', name: 'linked_order', value: '={{ $json.order_id || "" }}' },
        { type: 'boolean', name: 'published', value: false }
      ]
    },
    notify: {
      label: 'Escalate to support',
      userId: '={{ $json.assigned_to || $env.MAHAR_SUPPORT_USER_ID }}',
      tone: '={{ $json.priority === "high" ? "danger" : "warning" }}',
      titleFa: '={{ "تیکت «" + ($json.subject || $json.id) + "» بی‌پاسخ مانده" }}',
      bodyFa: '={{ $json.hours_waiting + " ساعت از " + ($json.unanswered ? "ثبت تیکت" : "آخرین پیام مشتری") + " می‌گذرد (سقف " + $json.sla_hours + " ساعت)." }}',
      link: '={{ "/ops/support/" + $json.id }}',
      note: 'High-priority tickets escalate on the same rule with a louder tone; nothing is sent to the customer automatically.'
    }
  },

  {
    id: 'WF-012',
    slug: 'guide-promotion',
    nameFa: 'ترویج راهنمای فنی',
    nameEn: 'Guide promotion',
    descFa: 'راهنمای تازه منتشرشده را در خانهٔ بازار و ایمیل هفتگی پروژه‌ها قرار می‌دهد.',
    descEn: 'Places newly published guides on the storefront shelf and the weekly digest.',
    trigger: 'schedule',
    n8nTrigger: 'schedule',
    schedule: '0 10 * * 6',
    cadenceFa: 'شنبه ۱۰:۰۰',
    cadenceEn: 'Saturday 10:00',
    category: 'content',
    entity: 'guides',
    seeded: false,
    defaultItems: 2,
    agentCode: 'content-writer',
    settingsRefs: [],
    notificationKind: 'content',
    idemField: 'slug',
    flag: 'guide_is_fresh',
    rule: `guides.status = published و published_at در ${FRESH_GUIDE_DAYS} روز گذشته.`,
    reads: [
      {
        table: 'guides',
        label: 'Read published guides',
        select: 'slug, title, excerpt, category, read_minutes, tags, published_at, status, views, author_id',
        filters: [{ column: 'status', operator: 'eq', value: 'published' }],
        order: { column: 'published_at', order: 'desc' },
        note: 'Draft guides never reach this flow — the content desk publishes them first. guides is keyed by slug, not id.'
      }
    ],
    payload: { guideSlug: '$json.slug', title: '$json.title', daysOld: '$json.days_old', category: '$json.category' },
    enrich: `const FRESH_DAYS = ${FRESH_GUIDE_DAYS};
const g = $json;
const published = new Date(g.published_at).getTime();
const daysOld = Number.isFinite(published) ? Math.floor((Date.now() - published) / 86400000) : 999;
return {
  ...g,
  days_old: daysOld,
  guide_is_fresh: daysOld <= FRESH_DAYS,
  shelf_slot: g.category === 'safety' ? 'highlight' : 'related',
  flag: daysOld <= FRESH_DAYS
};`,
    action: {
      label: 'Build shelf entry',
      note: 'A suggestion for the storefront shelf. Featuring a guide is saveGuide() by someone with content.edit; nothing is published by this flow.',
      fields: [
        { type: 'string', name: 'slug', value: '={{ $json.slug }}' },
        { type: 'string', name: 'title', value: '={{ $json.title }}' },
        { type: 'string', name: 'slot', value: '={{ $json.shelf_slot }}' },
        { type: 'number', name: 'views', value: '={{ Number($json.views || 0) }}' }
      ]
    },
    notify: {
      label: 'Tell the content desk',
      userId: '={{ $json.author_id || $env.MAHAR_CONTENT_USER_ID }}',
      tone: 'info',
      titleFa: '={{ "راهنمای تازه برای خانهٔ بازار: " + $json.title }}',
      bodyFa: '={{ "این راهنمای «" + $json.category + "» از " + $json.days_old + " روز پیش منتشر شده و هنوز در صفحهٔ اصلی نیست." }}',
      link: '={{ "/ops/content?slug=" + $json.slug }}',
      note: 'This is the one desk card with no runs in the sample history yet — the page itself says so on the card.'
    }
  },

  {
    id: 'WF-013',
    slug: 'daily-digest',
    nameFa: 'گزارش روزانه SLA',
    nameEn: 'Daily SLA digest',
    descFa: 'استعلام‌های معادل زمان پاسخ، تیکت‌های باز و سفارش‌های عقب‌افتاده را در یک خلاصه برای مدیر عملیات می‌آورد.',
    descEn: 'Collects response-time breaches, open tickets and late orders into one summary for ops.',
    trigger: 'schedule',
    n8nTrigger: 'schedule',
    schedule: '0 22 * * *',
    cadenceFa: 'هر شب ۲۲:۰۰',
    cadenceEn: 'nightly 22:00',
    category: 'system',
    entity: 'rfqs+tickets+orders',
    seeded: true,
    defaultItems: 8,
    aggregate: true,
    settingsRefs: ['responseSlaHours'],
    notificationKind: 'system',
    flag: 'has_findings',
    rule: `سه شمارش در یک اجرا: استعلام عقب‌افتاده (بیش از ${RESPONSE_SLA_HOURS} ساعت)، تیکت باز/در انتظار، سفارش گذشته از تاریخ تحویل.`,
    reads: [
      {
        table: 'rfqs',
        label: 'Count RFQs past SLA',
        select: 'id, status, priority, created_at, updated_at',
        filters: [{ column: 'status', operator: 'in', value: 'new,review' }],
        stamp: 'rfqs',
        note: 'Only un-quoted stages count: a quoted RFQ waits on the buyer, not on us.'
      },
      {
        table: 'tickets',
        label: 'Count open tickets',
        select: 'id, status, priority, category, created_at, updated_at',
        filters: [{ column: 'status', operator: 'in', value: 'open,pending' }],
        stamp: 'tickets',
        note: 'openTickets() uses these same two statuses in the support desk header.'
      },
      {
        table: 'orders',
        label: 'Count late orders',
        select: 'id, status, delivery_date, tracking_code, created_at',
        filters: [{ column: 'status', operator: 'in', value: 'confirmed,picking,loading,shipped' }],
        stamp: 'orders',
        note: 'Still-open stages, so a missed delivery_date can be compared against today.'
      }
    ],
    payload: { runDate: '$json.run_date', lateRfqs: '$json.late_rfqs', openTickets: '$json.open_tickets', lateOrders: '$json.late_orders' },
    enrich: `// The merge gives one mixed stream; the source stamp says which desk each row came from.
const SLA_HOURS = ${RESPONSE_SLA_HOURS};
const rows = $input.all().map((i) => i.json);
const hoursSince = (iso) => (Date.now() - new Date(iso).getTime()) / 3600000;
const rfqs = rows.filter((r) => r.mahar_source === 'rfqs');
const tickets = rows.filter((r) => r.mahar_source === 'tickets');
const orders = rows.filter((r) => r.mahar_source === 'orders');
const lateRfqs = rfqs.filter((r) => hoursSince(r.created_at) > SLA_HOURS);
const urgentTickets = tickets.filter((t) => t.priority === 'high');
const midnight = new Date();
midnight.setHours(0, 0, 0, 0);
const lateOrders = orders.filter((o) => o.delivery_date && new Date(o.delivery_date) < midnight && o.status !== 'shipped');
const findings = lateRfqs.length + tickets.length + lateOrders.length;
return [{
  json: {
    run_date: new Date().toISOString().slice(0, 10),
    late_rfqs: lateRfqs.length,
    open_rfqs: rfqs.length,
    open_tickets: tickets.length,
    urgent_tickets: urgentTickets.length,
    open_orders: orders.length,
    late_orders: lateOrders.length,
    processed: findings,
    has_findings: findings > 0,
    flag: findings > 0
  }
}];`,
    action: {
      label: 'Compose ops digest',
      note: 'Numbers only. Ops reads them on the desk; no order, RFQ or ticket is changed by this run.',
      fields: [
        { type: 'string', name: 'digest_line', value: '={{ "استعلام عقب‌افتاده: " + $json.late_rfqs + " · تیکت باز: " + $json.open_tickets + " (" + $json.urgent_tickets + " فوری) · معوق تحویل: " + $json.late_orders }}' },
        { type: 'number', name: 'late_rfqs', value: '={{ $json.late_rfqs }}' },
        { type: 'number', name: 'open_tickets', value: '={{ $json.open_tickets }}' },
        { type: 'number', name: 'late_orders', value: '={{ $json.late_orders }}' }
      ]
    },
    notify: {
      label: 'Send to ops manager',
      userId: '={{ $env.MAHAR_OPS_USER_ID }}',
      tone: '={{ $json.late_rfqs + $json.late_orders > 0 ? "warning" : "info" }}',
      titleFa: '={{ "خلاصهٔ عملیات " + $json.run_date }}',
      bodyFa: '={{ "استعلام عقب‌افتاده: " + $json.late_rfqs + " از " + $json.open_rfqs + " · تیکت باز: " + $json.open_tickets + " · سفارش باز: " + $json.open_orders + " · معوق تحویل: " + $json.late_orders }}',
      link: '/ops',
      note: 'One row per night for ops, not one per stale record — those are WF-002, WF-008 and WF-011.'
    }
  },

  {
    id: 'WF-014',
    slug: 'workflow-error-alert',
    nameFa: 'ثبت و اعلام خطای گردش‌کار',
    nameEn: 'Workflow error alert',
    descFa: 'اگر خودِ یک گردش‌کار از کار بیفتد، اجرا را می‌خواند، خطا را برای مدیر عملیات ثبت و در دفتر اجرا علامت می‌زند.',
    descEn: 'When a flow itself dies, reads the failed execution, alerts ops and records a failed run.',
    trigger: 'event',
    n8nTrigger: 'error',
    cadenceFa: 'با شکست هر گردش‌کار',
    cadenceEn: 'when any flow fails',
    category: 'system',
    entity: 'executions',
    seeded: false,
    defaultItems: 1,
    settingsRefs: [],
    notificationKind: 'system',
    flag: 'alertable',
    rule: 'هر اجرای ناموفق در گردش‌کاری که در Settings → Error Workflow به این جریان اشاره می‌کند.',
    reads: [],
    payload: { failedWorkflow: '$json.workflow_name', executionId: '$json.execution_id', message: '$json.message' },
    enrich: `// Error Trigger payload shape: workflow, execution, trigger (the failed node).
const e = $json || {};
const wf = e.workflow || {};
const ex = e.execution || {};
const trg = e.trigger || {};
const message = String((trg.response && trg.response.error && trg.response.error.message) || trg.error || ex.error || 'unknown failure');
return {
  workflow_name: wf.name || 'unnamed workflow',
  workflow_id: wf.id || '',
  execution_id: ex.id || '',
  failed_node: trg.name || trg.node || '',
  message,
  started_at: ex.startedAt || '',
  alertable: message !== 'unknown failure',
  flag: true
};`,
    action: {
      label: 'Shape failure record',
      note: 'The intake API writes this as an automation_logs row with status = failed, so the desk ledger shows the failure without anyone rerunning the flow.',
      fields: [
        { type: 'string', name: 'failed_workflow', value: '={{ $json.workflow_name }}' },
        { type: 'string', name: 'failed_node', value: '={{ $json.failed_node }}' },
        { type: 'string', name: 'error_message', value: '={{ $json.message }}' },
        { type: 'string', name: 'execution_url', value: '={{ ($env.MAHAR_N8N_BASE || "") + "/workflow/" + $json.workflow_id + "/" + $json.execution_id }}' }
      ]
    },
    notify: {
      label: 'Alert ops',
      userId: '={{ $env.MAHAR_OPS_USER_ID }}',
      tone: 'danger',
      titleFa: '={{ "خطا در «" + $json.workflow_name + "»" }}',
      bodyFa: '={{ "گرهٔ «" + $json.failed_node + "» اجرا را متوقف کرد: " + $json.message }}',
      link: '/ops/automation',
      note: 'Only scheduled executions reach this flow; a manual test run reports its failure in the desk row instead.'
    }
  }
];

/* ── Node builders ───────────────────────────────────────────────────── */

function triggerNode(flow) {
  if (flow.n8nTrigger === 'schedule') {
    return {
      parameters: { rule: { interval: [{ field: 'cronExpression', expression: flow.schedule }] } },
      id: 'trigger',
      name: 'Schedule',
      type: 'n8n-nodes-base.scheduleTrigger',
      typeVersion: 1.1,
      position: [0, 0],
      notesInStack: true,
      notes: 'The cron is evaluated in the workflow timezone (Asia/Tehran), not UTC.'
    };
  }
  if (flow.n8nTrigger === 'error') {
    return {
      parameters: {},
      id: 'trigger',
      name: 'Error Trigger',
      type: 'n8n-nodes-base.errorTrigger',
      typeVersion: 1,
      position: [0, 0],
      notesInStack: true,
      notes: `Link this workflow from Settings → Error Workflow of every flow it should guard.`
    };
  }
  return {
    parameters: { httpMethod: 'POST', path: flow.webhookPath, responseMode: 'onReceived', options: { rawBody: false } },
    id: 'trigger',
    name: 'Webhook',
    type: 'n8n-nodes-base.webhook',
    typeVersion: 2,
    position: [0, 0],
    webhookId: `mahar-${flow.slug}`,
    notesInStack: true,
    notes: 'The panel posts one entity id; the flow re-reads the row from the database instead of trusting the body.'
  };
}

function readNodes(flow) {
  return flow.reads.map((r, i) => ({
    parameters: {
      authentication: 'serviceApi',
      resource: 'row',
      operation: 'getAll',
      table: { __rl: true, mode: 'name', value: r.table, cachedResultName: r.table },
      returnAll: true,
      query: JSON.stringify({ select: r.select, filters: r.filters, order: r.order }, null, 2),
      options: {}
    },
    id: `read-${r.table}`,
    name: r.label,
    type: 'n8n-nodes-base.supabase',
    typeVersion: 1.1,
    position: [260, i * 180],
    onError: 'continueErrorOutput',
    notesInStack: true,
    notes: `${r.note} No credential is stored in this file.`
  }));
}

function stampNode(flow, read, i) {
  return {
    parameters: { keepOnlySet: false, values: { string: [{ name: 'mahar_source', value: read.stamp }] }, options: {} },
    id: `stamp-${read.stamp}`,
    name: `Stamp ${read.stamp}`,
    type: 'n8n-nodes-base.set',
    typeVersion: 3.4,
    position: [520, i * 180],
    notesInStack: true,
    notes: 'Tags the row with its source table so the merge can still tell the desks apart.'
  };
}

function mergeNode(flow) {
  return {
    parameters: { mode: 'append', numberOfInputs: flow.reads.length },
    id: 'merge',
    name: `Merge ${flow.reads.length} sources`,
    type: 'n8n-nodes-base.merge',
    typeVersion: 3,
    position: [780, 0],
    notesInStack: true,
    notes: 'Append mode: one stream of stamped rows from all reads, no key matching.'
  };
}

function enrichNode(flow) {
  return {
    parameters: { mode: flow.aggregate ? 'runOnceForAllItems' : 'runOnceForEachItem', jsCode: flow.enrich },
    id: 'enrich',
    name: 'Evaluate rule',
    type: 'n8n-nodes-base.code',
    typeVersion: 2,
    position: [1040, 0],
    notesInStack: true,
    notes: flow.rule
  };
}

function ifNode(flow) {
  return {
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
        conditions: [
          {
            id: flow.flag,
            leftValue: `={{ $json.${flow.flag} === true }}`,
            rightValue: '',
            operator: { type: 'boolean', operation: 'true', singleValue: true }
          }
        ],
        combinator: 'and'
      },
      normalize: false,
      options: {}
    },
    id: 'if-eligible',
    name: `If ${flow.flag}`,
    type: 'n8n-nodes-base.if',
    typeVersion: 2,
    position: [1300, 0],
    notesInStack: true,
    notes: 'true → act on the row · false → log a skipped run, so the desk can tell "checked and empty" from "never ran".'
  };
}

function actNode(flow) {
  const values = {};
  for (const f of flow.action.fields) values[f.type] = [...(values[f.type] || []), { name: f.name, value: f.value }];
  return {
    parameters: { keepOnlySet: false, values, options: {} },
    id: 'act',
    name: flow.action.label,
    type: 'n8n-nodes-base.set',
    typeVersion: 3.4,
    position: [1560, -120],
    notesInStack: true,
    notes: flow.action.note
  };
}

function notifyNode(flow) {
  const n = flow.notify;
  return {
    parameters: {
      authentication: 'serviceApi',
      resource: 'row',
      operation: 'insert',
      table: { __rl: true, mode: 'name', value: 'notifications', cachedResultName: 'notifications' },
      insertData: 'defineBelow',
      columns: {
        column: [
          { name: 'user_id', value: n.userId },
          { name: 'kind', value: flow.notificationKind },
          { name: 'title_fa', value: n.titleFa },
          { name: 'body_fa', value: n.bodyFa },
          { name: 'link', value: n.link },
          { name: 'tone', value: n.tone },
          { name: 'read', value: false },
          { name: 'at', value: '={{ $now.toISO() }}' }
        ]
      },
      options: {}
    },
    id: 'notify',
    name: n.label,
    type: 'n8n-nodes-base.supabase',
    typeVersion: 1.1,
    position: [1820, -120],
    retryOnFail: true,
    maxTries: 2,
    waitBetweenTries: 4000,
    onError: 'continueErrorOutput',
    notesInStack: true,
    notes: `${n.note} kind must stay inside notification_kind (${NOTIFICATION_KINDS.join(', ')}); the column enum rejects anything else.`
  };
}

function skippedNode() {
  return {
    parameters: {
      mode: 'runOnceForEachItem',
      jsCode: `// Nothing qualified in this pass — still report it, so the desk knows the flow checked.\nreturn { ...$json, outcome: 'skipped', processed: 0 };`
    },
    id: 'mark-skipped',
    name: 'Mark skipped',
    type: 'n8n-nodes-base.code',
    typeVersion: 2,
    position: [1560, 220]
  };
}

function idempotencyKey(flow) {
  if (flow.n8nTrigger === 'webhook') {
    return `={{ $json.body && $json.body.idempotencyKey ? $json.body.idempotencyKey : ('${flow.slug}:' + $json.${flow.idemField || 'id'} + ':' + $now.format('yyyy-MM-dd')) }}`;
  }
  if (flow.n8nTrigger === 'error') {
    return `={{ '${flow.slug}:' + ($json.execution_id || $now.format('yyyy-MM-dd-HH')) }}`;
  }
  if (flow.aggregate) return `={{ '${flow.slug}:' + $now.format('yyyy-MM-dd') + ':' + $execution.id }}`;
  return `={{ '${flow.slug}:' + $now.format('yyyy-MM-dd') + ':' + ($json.${flow.idemField || 'id'} || $execution.id) }}`;
}

function prepareNode(flow) {
  return {
    parameters: {
      keepOnlySet: false,
      values: {
        string: [
          { name: 'workflowId', value: flow.id },
          { name: 'workflowSlug', value: flow.slug },
          { name: 'trigger', value: flow.trigger },
          { name: 'entity', value: flow.entity },
          { name: 'source', value: `n8n:${flow.id}` },
          { name: 'runAt', value: '={{ $now.toISO() }}' },
          { name: 'outcome', value: "={{ $json.outcome || 'success' }}" },
          { name: 'idempotencyKey', value: idempotencyKey(flow) }
        ],
        number: [{ name: 'processed', value: '={{ Number($json.processed ?? 1) }}' }],
        boolean: [{ name: 'reported', value: true }]
      },
      options: {}
    },
    id: 'prepare',
    name: 'Prepare & idempotency',
    type: 'n8n-nodes-base.set',
    typeVersion: 3.4,
    position: [2080, 0],
    notesInStack: true,
    notes: 'A repeated idempotencyKey gets the first response back, so a retried schedule run cannot notify the same customer twice in a day.'
  };
}

function apiNode(flow) {
  const keys = Object.keys(flow.payload);
  const payloadSrc = `${keys.map((k) => `${k}: ${flow.payload[k]}`).join(', ')}, runAt: $json.runAt`;
  return {
    parameters: {
      method: 'POST',
      url: `${envBase}/automation/${flow.slug}`,
      sendHeaders: true,
      headerParameters: {
        parameters: [
          { name: 'Content-Type', value: 'application/json' },
          { name: 'X-Mahar-Workflow', value: flow.id },
          { name: 'Idempotency-Key', value: '={{ $json.idempotencyKey }}' },
          { name: 'Authorization', value: '={{ "Bearer " + ($env.MAHAR_INTERNAL_TOKEN || "") }}' }
        ]
      },
      sendBody: true,
      specifyBody: 'json',
      jsonBody:
        '={{ JSON.stringify({ workflowId: $json.workflowId, slug: $json.workflowSlug, trigger: $json.trigger, entity: $json.entity, ' +
        'source: $json.source, runAt: $json.runAt, result: $json.outcome, items: $json.processed, ' +
        `idempotencyKey: $json.idempotencyKey, payload: { ${payloadSrc} } }) }}`,
      options: { timeout: 30000, response: { response: { neverError: true, responseFormat: 'json' } } }
    },
    id: 'call-api',
    name: 'Log run to Mahar API',
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position: [2340, 0],
    retryOnFail: true,
    maxTries: 3,
    waitBetweenTries: 5000,
    onError: 'continueErrorOutput',
    notesInStack: true,
    notes: `server/api.mjs rejects the call unless payload carries ${keys.join(', ')} and runAt. Base URL and token come from the n8n environment, never from this file.`
  };
}

function acceptedNode() {
  return {
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
        conditions: [
          { id: 'accepted', leftValue: '={{ $json.ok === true }}', rightValue: '', operator: { type: 'boolean', operation: 'true', singleValue: true } }
        ],
        combinator: 'and'
      },
      normalize: false,
      options: {}
    },
    id: 'if-accepted',
    name: 'If API accepted',
    type: 'n8n-nodes-base.if',
    typeVersion: 2,
    position: [2600, 0]
  };
}

function successNode(flow) {
  return {
    parameters: {
      mode: 'runOnceForEachItem',
      jsCode: `return {\n  ...$json,\n  workflowId: '${flow.id}',\n  slug: '${flow.slug}',\n  loggedAt: new Date().toISOString(),\n  status: 'success'\n};`
    },
    id: 'log-success',
    name: 'Log success',
    type: 'n8n-nodes-base.code',
    typeVersion: 2,
    position: [2860, -120]
  };
}

function failureNode(flow) {
  return {
    parameters: {
      mode: 'runOnceForEachItem',
      jsCode: `const detail = $json && $json.error ? $json.error : 'the intake API did not accept this run';\nthrow new Error('${flow.id} could not log its run: ' + detail);`
    },
    id: 'raise-error',
    name: 'Raise error',
    type: 'n8n-nodes-base.code',
    typeVersion: 2,
    position: [2860, 120],
    notesInStack: true,
    notes: 'Failing loudly is what lets the shared error workflow (WF-014) report the run as failed.'
  };
}

/* ── Assemble one workflow ───────────────────────────────────────────── */

const ENRICH = 'Evaluate rule';
const PREPARE = 'Prepare & idempotency';
const CALL_API = 'Log run to Mahar API';
const ACCEPTED = 'If API accepted';
const RAISE = 'Raise error';
const SKIP = 'Mark skipped';

function buildWorkflow(flow) {
  const trigger = triggerNode(flow);
  const reads = readNodes(flow);
  const needsMerge = reads.length > 1;
  const stamps = needsMerge ? flow.reads.map((r, i) => stampNode(flow, r, i)) : [];
  const merge = needsMerge ? mergeNode(flow) : null;
  const eligible = `If ${flow.flag}`;

  const nodes = [trigger, ...reads, ...stamps];
  if (merge) nodes.push(merge);
  nodes.push(enrichNode(flow), ifNode(flow), actNode(flow), notifyNode(flow), skippedNode(), prepareNode(flow), apiNode(flow), acceptedNode(), successNode(flow), failureNode(flow));

  const link = (from, to, index = 0) => ({ [from]: { main: [[{ node: to, type: 'main', index }]] } });
  const mergeTargets = (source) => ({ [source]: { main: [[{ node: merge.name, type: 'main', index: flow.reads.findIndex((r) => `Stamp ${r.stamp}` === source) }]] } });

  const connections = Object.assign(
    {},
    // Trigger fans out to every read, or straight to the rule when there is nothing to read.
    {
      [trigger.name]: {
        main: [reads.length ? reads.map((r) => ({ node: r.name, type: 'main', index: 0 })) : [{ node: ENRICH, type: 'main', index: 0 }]]
      }
    },
    needsMerge
      ? Object.assign(
          {},
          ...reads.map((r, i) => link(r.name, stamps[i].name)),
          ...stamps.map((s) => mergeTargets(s.name)),
          link(merge.name, ENRICH)
        )
      : reads.length
        ? link(reads[0].name, ENRICH)
        : {},
    {
      [ENRICH]: { main: [[{ node: eligible, type: 'main', index: 0 }]] },
      [eligible]: { main: [[{ node: flow.action.label, type: 'main', index: 0 }], [{ node: SKIP, type: 'main', index: 0 }]] },
      [flow.action.label]: { main: [[{ node: flow.notify.label, type: 'main', index: 0 }]] },
      [flow.notify.label]: { main: [[{ node: PREPARE, type: 'main', index: 0 }], [{ node: RAISE, type: 'main', index: 0 }]] },
      [SKIP]: { main: [[{ node: PREPARE, type: 'main', index: 0 }]] },
      [PREPARE]: { main: [[{ node: CALL_API, type: 'main', index: 0 }]] },
      [CALL_API]: { main: [[{ node: ACCEPTED, type: 'main', index: 0 }], [{ node: RAISE, type: 'main', index: 0 }]] },
      [ACCEPTED]: { main: [[{ node: 'Log success', type: 'main', index: 0 }], [{ node: RAISE, type: 'main', index: 0 }]] }
    }
  );

  return {
    name: `${flow.id} · ${flow.nameEn}`,
    nodes,
    connections,
    active: false,
    settings: {
      executionOrder: 'v1',
      timezone: 'Asia/Tehran',
      saveManualExecutions: true,
      saveDataSuccessExecution: 'all',
      saveDataErrorExecution: 'all',
      callerPolicy: 'workflowsFromSameOwner',
      errorWorkflow: ''
    },
    pinData: {},
    meta: {
      instanceId: 'mahar-export',
      templateCredsSetupCompleted: false,
      workflowId: flow.id,
      slug: flow.slug,
      trigger: flow.n8nTrigger,
      deskTrigger: flow.trigger,
      category: flow.category,
      entity: flow.entity,
      onDesk: DESK_SLUGS.includes(flow.slug),
      file: `automation/n8n/${fileName(flow)}`
    },
    tags: ['mahar', flow.category, flow.n8nTrigger],
    versionId: `${flow.id}-1`,
    notes: `${flow.id} — ${flow.nameFa}: ${flow.descFa}`
  };
}

const fileName = (flow) => `${flow.id}-${flow.slug}.json`;

/* ── registry.json ───────────────────────────────────────────────────── */

function registryEntry(flow) {
  return {
    id: flow.id,
    slug: flow.slug,
    nameFa: flow.nameFa,
    nameEn: flow.nameEn,
    descFa: flow.descFa,
    descEn: flow.descEn,
    trigger: flow.trigger,
    n8nTrigger: flow.n8nTrigger,
    schedule: flow.schedule || null,
    webhookPath: flow.webhookPath || null,
    cadenceFa: flow.cadenceFa,
    cadenceEn: flow.cadenceEn,
    category: flow.category,
    entity: flow.entity,
    rule: flow.rule,
    notificationKind: flow.notificationKind,
    notifyTarget: flow.notify.label,
    agentCode: flow.agentCode || null,
    settingsRefs: flow.settingsRefs,
    payloadFields: ['runAt', ...Object.keys(flow.payload)],
    seeded: flow.seeded,
    onDesk: DESK_SLUGS.includes(flow.slug),
    defaultItems: flow.defaultItems,
    file: fileName(flow),
    endpoint: `/automation/${flow.slug}`,
    idempotent: true,
    retries: 3
  };
}

/* ── README.md (Persian) ─────────────────────────────────────────────── */

function deskTable(flows, heading) {
  const rows = flows
    .map((f) => {
      const when = f.n8nTrigger === 'schedule' ? `\`${f.schedule}\`` : f.n8nTrigger === 'webhook' ? `\`${f.webhookPath}\`` : '`error trigger`';
      return `| \`${f.id}\` | \`${f.slug}\` | ${f.nameFa} | ${f.trigger === 'schedule' ? 'زمان‌بندی' : 'رویداد'} | ${when} | ${f.cadenceFa} | \`${f.entity}\` | \`${f.notificationKind}\` |`;
    })
    .join('\n');
  return [
    `### ${heading}`,
    '',
    '| شناسه | اسلاگ | نام فارسی | محرک | کران/مسیر | دوره | منبع داده | نوع اعلان |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    rows,
    ''
  ].join('\n');
}

function readme() {
  const desk = FLOWS.filter((f) => DESK_SLUGS.includes(f.slug));
  const off = FLOWS.filter((f) => !DESK_SLUGS.includes(f.slug));
  const last = FLOWS[FLOWS.length - 1];
  return `# مهار — گردش‌کارهای n8n (لایهٔ اتوماسیون)

${FLOWS.length} جریان عملیاتی برای بازار تجهیزات قالب‌بندی مهار: استعلام (RFQ) و پیش‌فاکتور، خط سفارش و انبار، فاکتور و اعتبار، تیکت پشتیبانی، محتوا و خودِ سلامتِ اجراها.

## وضعیت صادقانه — همین بخش را اول بخوانید

- این فایل‌ها **تعریف صادرشده (export)** هستند، نه یک سرویس در حال اجرا. تا امروز هیچ‌کدام به نمونهٔ در حال اجرای n8n وارد نشده‌اند.
- در همهٔ فایل‌ها \`"active": false\` است: **هیچ زمان‌بندی‌ای نمی‌چرخد، هیچ اعلانی ارسال نشده، هیچ ردیفی در \`automation_logs\` نوشته نشده.**
- هیچ Credential، کلید API یا رمزی داخل JSON نیست؛ فقط نام متغیرهای محیطی به‌صورت \`$env.…\` ارجاع داده شده‌اند.
- صفحهٔ «اتوماسیون» پنل عملیات (\`src/pages/ops/Automation.tsx\`) هم همین را می‌گوید: کلید فعال/غیرفعال در آن نسخه نمایشی است و فقط «اجرای آزمایشی» واقعاً در \`automationLogs\` ثبت می‌شود.
- شکل پارامترهای گره‌ها بر اساس \`supabase@1.1\`، \`set@3.4\`، \`if@2\`، \`merge@3\` و \`httpRequest@4.2\` نوشته شده. بعد از Import ممکن است n8n بخواهد جدول یا فیلتر را یک بار از فهرست خودش دوباره انتخاب کنید.

## چیزی که \`npm run gen:workflows\` می‌سازد

1. برای هر جریان یک فایل \`automation/n8n/WF-0NN-<slug>.json\` در فرمت exports خودِ n8n.
2. \`automation/n8n/registry.json\` — قرارداد مشترک n8n و \`server/api.mjs\`: اسلاگ، شناسه، جدول منبع، قاعده، نوع اعلان، و فیلدهای اجباری \`payload\`.
3. همین README.

اسکریپت خودکفا است و از \`src/\` چیزی وارد نمی‌کند؛ به همین دلیل با جابه‌جایی فایل‌های دادهٔ اپلیکیشن نمی‌شکند.

## جریان‌ها

${deskTable(desk, `جریان‌هایی که در صفحهٔ اتوماسیون کارت دارند (${desk.length} مورد)`)}

${deskTable(off, `جریان‌های تعریف‌شده که هنوز در صفحهٔ اتوماسیون کارت ندارند (${off.length} مورد)`)}

هر هشت اسلاگِ \`WORKFLOWS\` در \`src/pages/ops/Automation.tsx\` در \`registry.json\` هم هست، پس سطرهای دفتر اجرا (\`automationLogs\`) درست به کارت خودشان وصل می‌شوند. شش جریان دیگر هم قرارداد API دارند؛ برای کارت گرفتن فقط یک سطر \`WorkflowDef\` با همان اسلاگ در فایل صفحه لازم است (تولیدکننده وجودشان را در \`onDesk\` مشخص می‌کند).

## شکل هر گردش‌کار

\`\`\`
Trigger → Read (Supabase) → Evaluate rule (Code) → IF ─true→ Act (Set) → Notify (Supabase insert)
                                        │                                        ↓
                                        └false→ Mark skipped ─────────────→ Prepare & idempotency
                                                                                  ↓
                                                            Log run (HTTP → API) → If accepted → Log success
                                                                                  ↘ (false / خطا) Raise error
\`\`\`

- **Trigger**: \`scheduleTrigger\` با کران در منطقهٔ زمانی \`Asia/Tehran\`، یا \`webhook\` که فقط شناسهٔ موجود را می‌گیرد، یا \`errorTrigger\` برای جریان خطا.
- **Read**: صف را از دیتابیس می‌خواند؛ بدنهٔ وب‌هوک هرگز باور نمی‌شود.
- **Evaluate rule**: همان قاعدهٔ \`src/lib/mahar.ts\` — \`lowStock()\`، \`isLateInvoice()\`، \`openTickets()\`، \`ORDER_FLOW\`، \`cartTotals()\` و آستانه‌های \`app_settings\`.
- **Act**: فقط پیش‌نویس/پیشنهاد می‌سازد. نوشتن از طریق اکشن‌های خود برنامه انجام می‌شود (\`assignRfq\`، \`advanceOrder\`، \`issueInvoice\`، \`adjustStock\`، \`adjustCredit\`، \`replyTicket\`) چون هر کدام نقش، مجوز و سطر \`audit_logs\` می‌خواهند.
- **Notify**: یک ردیف در \`notifications\` با \`kind\` از همان \`notification_kind\` دیتابیس و \`tone\` متناسب با شدت.
- **Log run**: \`POST {MAHAR_API_BASE}/automation/<slug>\` — گزارشی که در دفتر اجرا ثبت می‌شود. اگر شاخهٔ false گرفته شود، نتیجه \`skipped\` گزارش می‌شود؛ «بررسی شد و چیزی نبود» با «هرگز اجرا نشد» فرق دارد.

## Import در n8n

1. n8n → Workflows → **Import from File** و فایل‌های \`WF-001…${last.id}\` را وارد کنید.
2. برای هر گرهٔ Supabase یک Credential بسازید (در JSON هیچ رمزی نیست).
3. متغیرهای محیطی را در Environment یا docker-compose تنظیم کنید:

${REQUIRED_ENV.map((e) => `   - \`${e}\``).join('\n')}

4. در Settings هر جریان، **Error Workflow** را روی \`${last.id} (${last.slug})\` بگذارید؛ این همان لایهٔ دوم مدیریت خطاست که در صفحهٔ اتوماسیون توضیح داده شده.
5. تا وقتی یک اجرای دستی نتیجه را در \`automation_logs\` درست ننوشته، جریان را فعال نکنید.

## قرارداد فراخوانی API

بدنهٔ هر درخواست (نمونه از \`WF-005\`):

\`\`\`json
{
  "workflowId": "WF-005",
  "slug": "stock-low-alert",
  "trigger": "schedule",
  "entity": "products",
  "source": "n8n:WF-005",
  "runAt": "2026-12-08T06:00:00.000Z",
  "result": "success",
  "items": 2,
  "idempotencyKey": "stock-low-alert:2026-12-08:J-03",
  "payload": { "code": "J-03", "freeQty": 40, "reorderPoint": 120, "unitsShort": 80, "runAt": "2026-12-08T06:00:00.000Z" }
}
\`\`\`

\`server/api.mjs\` این‌ها را از خودِ registry می‌خواند و می‌سنجد (هیچ اسلاگی در کد سخت‌کد نشده): اسلاگ در registry باشد، \`X-Mahar-Workflow\` با شناسهٔ همان اسلاگ یکی باشد، \`Idempotency-Key\` قالب \`[A-Za-z0-9._:-]{8,160}\` را داشته باشد، \`body.slug\` و \`body.workflowId\` (اگر آمده باشند) با همان جریان بخوانند، \`trigger\` با \`trigger\` اعلامی جریان یکی باشد، \`result\` یکی از \`success|skipped|failed\` باشد (همان enum \`run_status\`؛ مقدار \`error\` پذیرفته نمی‌شود)، \`runAt\` تاریخ معتبر باشد، \`items\` عددِ نامنفی باشد، و \`payload\` همهٔ \`payloadFields\` آن جریان را پر داشته باشد. \`durationMs\` اختیاری است؛ اگر نیاید \`duration_ms = 0\` نوشته می‌شود. پاسخ پذیرش \`202\` است با \`{ "ok": true, "accepted": true, "stored": …, "status": …, "loggedAs": "al-…" }\`؛ همان \`idempotencyKey\` دوباره با کد \`200\` و \`"duplicate": true\` پاسخ اول را برمی‌گرداند، نه یک سطر تازه.

دو نکتهٔ صادقانه دربارهٔ ذخیره: سطر در جدول \`automation_logs\` با ستون‌های \`id, at, workflow, slug, status, duration_ms, items, detail\` نوشته می‌شود (همان \`0001_core_schema.sql\`؛ \`id\` از \`runAt\` و شناسهٔ جریان ساخته می‌شود). هیچ جدول \`idempotency_keys\` در مهاجرت‌ها وجود ندارد، پس حذفِ تکرار فقط در حافظهٔ همان پروسه است و با ری‌استارت یا instance دوم از بین می‌رود. اگر \`SUPABASE_URL\` و \`SUPABASE_SERVICE_ROLE_KEY\` تنظیم نباشند، پاسخ \`202\` با \`"stored": false\` و \`"storage": "memory"\` می‌آید و **هیچ سطری نوشته نمی‌شود** — سرویس وانمود نمی‌کند در دیتابیتی می‌نویسد که وجود ندارد؛ در این حالت \`GET /health\` هم \`"storage": "memory"\` و \`"live": false\` را نشان می‌دهد.

## اعدادی که در فایل‌ها کپی شده‌اند

\`responseSlaHours = ${RESPONSE_SLA_HOURS}\` · \`quoteValidDays = ${QUOTE_VALID_DAYS}\` (یادآوری در ${QUOTE_WARN_DAYS} روز آخر) · \`VAT_RATE = ${VAT_RATE}\` · \`FREE_SHIPPING_FROM = ${money(FREE_SHIPPING_FROM)}\` · \`SHIPPING_FLAT = ${money(SHIPPING_FLAT)}\` · آستانهٔ هشدار اعتبار \`${CREDIT_WARN_PCT}٪\` · استعلام بلاتکلیف \`${STALE_RFQ_DAYS} روز\` · راهنمای تازه \`${FRESH_GUIDE_DAYS} روز\`.

این مقدارها از \`src/lib/mahar.ts\` و \`src/data/mahar/seed.ts\` (همان \`app_settings\`) کپی شده‌اند و در \`registry.json\` زیر \`mirroredSettings\` هم آمده‌اند. اگر مدیر عملیات \`responseSlaHours\` یا \`quoteValidDays\` را در صفحهٔ تنظیمات عوض کرد، همین فایل به‌روز و دوباره \`npm run gen:workflows\` اجرا شود — وگرنه خروجی با تنظیمات زنده نمی‌خواند.

## بازتولید و بررسی خودکار

\`\`\`bash
npm run gen:workflows
\`\`\`

اسکریپت در پایان، چیزی که نوشته را دوباره می‌خواند و بررسی می‌کند: هر \`file\` در registry روی دیسک باشد، اسلاگ‌ها یکتا و مسیر‌ایمن باشند، \`trigger\` فقط \`schedule\` یا \`event\` باشد، \`notificationKind\` در فهرست enum باشد، گره‌های هر فایل به گره‌های همان فایل وصل باشند (نه به نامی که وجود ندارد)، \`result\` در \`run_status\` باشد، و هر هشت اسلاگ صفحهٔ اتوماسیون در registry پیدا شود. اگر چیزی جور نباشد با کد خروج غیرصفر و پیام خطا می‌ایستد.

## بازنشسته‌ها

چهل و هشت گردش‌کار از نسخهٔ پیشینِ محصول (پیش از تبدیل به مهار) در \`../mahar-gym-retired/automation-n8n/\` نگهداری می‌شوند؛ از این پروژه حذف نشده‌اند، فقط منتقل شده‌اند. هیچ‌کدام در \`registry.json\` نیستند و \`server/api.mjs\` هر فراخوانی با اسلاگ‌های آن‌ها را با \`unknown_workflow\` رد می‌کند. تا وقتی این پوشه را به n8n ندهید، هیچ‌یک از آن اسلاگ‌ها جایی اجرا نمی‌شود.
`;
}

/* ── Generate, verify, write ─────────────────────────────────────────── */

mkdirSync(outDir, { recursive: true });

const errors = [];
const seen = new Set();
for (const flow of FLOWS) {
  if (seen.has(flow.slug)) errors.push(`duplicate slug ${flow.slug}`);
  seen.add(flow.slug);
  if (!/^[a-z0-9-]{3,80}$/.test(flow.slug)) errors.push(`${flow.id}: slug is not route-safe`);
  if (!['schedule', 'event'].includes(flow.trigger)) errors.push(`${flow.id}: trigger must be schedule|event`);
  if (!NOTIFICATION_KINDS.includes(flow.notificationKind)) errors.push(`${flow.id}: bad notificationKind ${flow.notificationKind}`);
  if (!flow.flag) errors.push(`${flow.id}: the IF node needs a boolean flag field`);
  if (flow.aggregate && !flow.enrich.includes('$input.all()')) errors.push(`${flow.id}: aggregate flow must reduce $input.all()`);
  if (flow.aggregate && flow.reads.length > 1 && !flow.reads.every((r) => r.stamp)) errors.push(`${flow.id}: every merged read needs a stamp`);
  if (flow.trigger === 'schedule' && !flow.schedule) errors.push(`${flow.id}: schedule flow needs a cron`);
  if (flow.n8nTrigger === 'webhook' && !flow.webhookPath) errors.push(`${flow.id}: webhook flow needs a path`);
  if (!flow.payload || !Object.keys(flow.payload).length) errors.push(`${flow.id}: payload map is empty`);
}
for (const slug of DESK_SLUGS) {
  if (!seen.has(slug)) errors.push(`the ops desk renders a card for "${slug}" but no workflow defines it`);
}

/* A generated slug must never re-inherit a retired workflow's slug, or the intake
   API would answer for an old export that is still sitting on disk outside the repo. */
const retiredDir = resolve(root, '..', 'mahar-gym-retired', 'automation-n8n');
const retiredSlugs = new Set();
if (existsSync(retiredDir)) {
  for (const file of readdirSync(retiredDir)) {
    const m = /^WF-\d+-(.+)\.json$/.exec(file);
    if (m) retiredSlugs.add(m[1]);
  }
  for (const slug of seen) {
    if (retiredSlugs.has(slug)) errors.push(`${slug}: also belongs to a retired workflow in ../mahar-gym-retired — pick a distinct slug`);
  }
}

/* Definition-level mistakes must stop the run BEFORE anything is written: a broken
   edit should never leave the last known-good exports replaced by half a set. */
if (errors.length) {
  console.error('\nRefusing to write automation/n8n:');
  for (const error of errors) console.error('  ✗ ' + error);
  process.exit(1);
}

let generated = 0;
const wanted = new Set(FLOWS.map(fileName));
for (const file of existsSync(outDir) ? readdirSync(outDir) : []) {
  if (/^WF-\d+-.+\.json$/.test(file) && !wanted.has(file)) {
    rmSync(join(outDir, file));
    console.log(`  removed stale export ${file}`);
  }
}
for (const flow of FLOWS) {
  writeFileSync(join(outDir, fileName(flow)), JSON.stringify(buildWorkflow(flow), null, 2), 'utf8');
  generated += 1;
}

const registry = {
  brand: 'MAHAR — مهار | بازار تجهیزات قالب‌بندی بتن',
  source: 'scripts/generate-workflows.mjs',
  generatedAt: new Date().toISOString(),
  count: FLOWS.length,
  live: false,
  importNote: 'Exported definitions only. Not imported into any running n8n instance; every file ships active:false.',
  requiredEnv: REQUIRED_ENV,
  deskPage: 'src/pages/ops/Automation.tsx',
  deskSlugs: DESK_SLUGS,
  apiContract: {
    route: 'POST /automation/{slug}',
    headers: ['X-Mahar-Workflow', 'Idempotency-Key', 'Authorization: Bearer <MAHAR_INTERNAL_TOKEN>'],
    logTable: 'automation_logs (id, at, workflow, slug, status, duration_ms, items, detail)',
    runStatuses: ['success', 'failed', 'skipped']
  },
  mirroredSettings: {
    vatRate: VAT_RATE,
    freeShippingFrom: FREE_SHIPPING_FROM,
    shippingFlat: SHIPPING_FLAT,
    responseSlaHours: RESPONSE_SLA_HOURS,
    quoteValidDays: QUOTE_VALID_DAYS,
    quoteWarnDays: QUOTE_WARN_DAYS,
    staleRfqDays: STALE_RFQ_DAYS,
    freshGuideDays: FRESH_GUIDE_DAYS,
    creditWarnPct: CREDIT_WARN_PCT,
    orderFlow: ORDER_FLOW,
    notifiedStages: NOTIFIED_STAGES
  },
  workflows: FLOWS.map(registryEntry)
};

writeFileSync(join(outDir, 'registry.json'), JSON.stringify(registry, null, 2), 'utf8');
writeFileSync(join(outDir, 'README.md'), readme(), 'utf8');

/* Read back what was written — a generator that does not check its own output is a guess. */
const parsed = JSON.parse(readFileSync(join(outDir, 'registry.json'), 'utf8'));
if (parsed.count !== parsed.workflows.length) errors.push('registry count does not match its own list');
for (const w of parsed.workflows) {
  const file = join(outDir, w.file);
  if (!existsSync(file)) {
    errors.push(`registry points at a missing file: ${w.file}`);
    continue;
  }
  const doc = JSON.parse(readFileSync(file, 'utf8'));
  if (doc.active !== false) errors.push(`${w.id}: active must be false in an exported definition`);
  const call = doc.nodes.find((n) => n.type === 'n8n-nodes-base.httpRequest');
  if (!call || !call.parameters.url.endsWith(`/automation/${w.slug}`)) errors.push(`${w.id}: the log-back URL does not match its slug`);
  // The graph has to be wired: n8n imports a broken connection by silently dropping the node.
  const names = doc.nodes.map((n) => n.name);
  if (new Set(names).size !== names.length) errors.push(`${w.id}: two nodes share a name, connections would be ambiguous`);
  const incoming = new Set();
  for (const [source, conns] of Object.entries(doc.connections)) {
    if (!names.includes(source)) errors.push(`${w.id}: connection from an unknown node "${source}"`);
    for (const branch of conns.main) {
      for (const target of branch || []) {
        if (!names.includes(target.node)) errors.push(`${w.id}: connection to an unknown node "${target.node}"`);
        incoming.add(target.node);
      }
    }
  }
  const unreachable = names.filter((n) => !incoming.has(n) && n !== doc.nodes[0].name);
  if (unreachable.length) errors.push(`${w.id}: nodes nothing connects to: ${unreachable.join(', ')}`);
}
rmSync(tempDir, { recursive: true, force: true });

if (errors.length) {
  for (const e of [...new Set(errors)]) console.error(`✗ ${e}`);
  process.exit(1);
}

console.log(`Generated ${generated} MAHAR workflows in ${outDir}`);
console.log(`  desk cards (${DESK_SLUGS.length}): ${DESK_SLUGS.join(', ')}`);
console.log(`  defined, not on the desk yet: ${FLOWS.filter((f) => !DESK_SLUGS.includes(f.slug)).map((f) => f.slug).join(', ')}`);
console.log(`  registry.json: ${parsed.count} workflows, live=${parsed.live}, node count=${FLOWS.length ? JSON.parse(readFileSync(join(outDir, parsed.workflows[0].file), 'utf8')).nodes.length : 0}`);
