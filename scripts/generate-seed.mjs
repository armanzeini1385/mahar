// Generates supabase/migrations/0003_seed.sql from the real application seed data.
//
// The seed file is the single source of truth for MAHAR demo data
// (src/data/mahar/catalog.ts + src/data/mahar/seed.ts). This script bundles those
// TypeScript modules with esbuild, evaluates them in node, and emits SQL that
// matches supabase/migrations/0001_core_schema.sql and 0002_rls.sql exactly.
//
// Run with: npm run gen:seed
import { build } from 'esbuild';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const dir = mkdtempSync(join(tmpdir(), 'mahar-seed-'));
const entry = join(dir, 'entry.ts');
const out = join(dir, 'bundle.mjs');

// Imported by absolute path because the "@/..." alias only resolves inside the
// vite/tsc config — plain node would not find it. esbuild rewrites it here.
writeFileSync(
  entry,
  `import { buildMaharDatabase } from ${JSON.stringify(join(root, 'src/data/mahar/seed.ts'))};\nexport { buildMaharDatabase };\n`,
  'utf8'
);

await build({
  entryPoints: [entry],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: out,
  alias: { '@': join(root, 'src') },
  logLevel: 'silent'
});

const m = await import(pathToFileURL(out).href + '?v=' + Date.now());
const db = m.buildMaharDatabase();

/* ── SQL literal helpers ────────────────────────────────────────────── */

const q = (value) => (value == null || value === '' ? 'null' : `'${String(value).replace(/'/g, "''")}'`);
// Plain text columns store '' rather than NULL, matching the app types.
const t = (value) => `'${String(value ?? '').replace(/'/g, "''")}'`;
const arr = (values) =>
  values && values.length
    ? `array[${values.map((v) => `'${String(v).replace(/'/g, "''")}'`).join(', ')}]::text[]`
    : `'{}'::text[]`;
const js = (value) => `'${JSON.stringify(value ?? []).replace(/'/g, "''")}'::jsonb`;
const num = (value) => (Number.isFinite(Number(value)) ? String(Number(value)) : '0');
const bool = (value) => (value ? 'true' : 'false');
// timestamptz: empty/missing means "unset" in the app types.
const ts = (value) => q(value);
// Foreign keys must be NULL, never '' (Postgres would look for a row with id '').
const fk = (value) => q(value || null);

const lines = [];
const p = (text = '') => lines.push(text);
const seen = {};

/** Emits one multi-row INSERT per table, always idempotent. */
function insert(table, columns, rows, { comment } = {}) {
  seen[table] = rows.length;
  if (!rows.length) return;
  if (comment) p(`-- ${comment}`);
  p(`insert into public.${table} (${columns.join(', ')}) values`);
  p(rows.map((row) => `  (${row.join(', ')})`).join(',\n'));
  p('on conflict do nothing;');
  p('');
}

p('-- MAHAR — بازار تجهیزات قالب‌بندی :: seed (reference catalogue + demo operating snapshot)');
p('--');
p('-- GENERATED FILE — do not hand-edit. Regenerate with `npm run gen:seed`');
p('-- (node scripts/generate-seed.mjs) from src/data/mahar/catalog.ts and src/data/mahar/seed.ts.');
p('-- Table and column names mirror supabase/migrations/0001_core_schema.sql. The capability');
p('-- grants in public.role_capabilities belong to 0002_rls.sql and are deliberately not seeded.');
p('-- Comments here never contain a semicolon so naive migration splitters stay safe.');
p('--');
p('-- APPLIED TO NO LIVE DATABASE: MAHAR has no hosted Supabase project yet. This migration is');
p('-- a reviewed artefact until it is deliberately pushed. Every statement ends with');
p('-- `on conflict do nothing`, so re-running it is safe.');
p('');

/* ── Reference data: catalogue families ─────────────────────────────── */

insert(
  'categories',
  ['id', 'code', 'name_fa', 'name_en', 'note', 'ord', 'hero'],
  db.categories.map((c) => [
    num(c.id), t(c.code), t(c.nameFa), t(c.nameEn), t(c.note), num(c.order), t(c.hero)
  ]),
  { comment: `Product families (${db.categories.length})` }
);

/* ── Companies, people, delivery addresses ─────────────────────────── */

insert(
  'companies',
  [
    'id', 'name', 'tax_id', 'city', 'phone', 'email', 'contact_name', 'contact_role', 'tier',
    'since', 'credit_limit', 'credit_used', 'credit_expires_at', 'payment_terms_days', 'notes',
    'manager_id'
  ],
  db.companies.map((c) => [
    t(c.id), t(c.name), t(c.taxId), t(c.city), t(c.phone), t(c.email), t(c.contactName),
    t(c.contactRole), t(c.tier), ts(c.since), num(c.creditLimit), num(c.creditUsed),
    // Jalali calendar label (e.g. 1405-10-15), stored as text — see 0001_core_schema.sql.
    t(c.creditExpiresAt), num(c.paymentTermsDays), t(c.notes), t(c.managerId)
  ]),
  { comment: `Buyer companies (${db.companies.length}) — active_orders / lifetime_value are derived from orders at runtime, not stored` }
);

insert(
  'users',
  [
    'id', 'name_fa', 'name_en', 'email', 'phone', 'role', 'company_id', 'title_fa', 'title_en',
    'joined_at', 'last_active_at', 'status', 'avatar_seed'
  ],
  db.users.map((u) => [
    t(u.id), t(u.nameFa), t(u.nameEn), t(u.email), t(u.phone), t(u.role), fk(u.companyId),
    t(u.titleFa), t(u.titleEn), ts(u.joinedAt), ts(u.lastActiveAt), t(u.status), t(u.avatarSeed)
  ]),
  { comment: `Staff and buyer accounts (${db.users.length})` }
);

insert(
  'addresses',
  [
    'id', 'company_id', 'label', 'city', 'street', 'receiver', 'receiver_phone', 'postal_code',
    'notes', 'is_default'
  ],
  db.addresses.map((a) => [
    t(a.id), t(a.companyId), t(a.label), t(a.city), t(a.street), t(a.receiver), t(a.receiverPhone),
    t(a.postalCode), t(a.notes), bool(a.isDefault)
  ]),
  { comment: `Delivery addresses (${db.addresses.length})` }
);

/* ── Catalogue SKUs ────────────────────────────────────────────────── */

insert(
  'products',
  [
    'code', 'family', 'name_fa', 'name_en', 'cat_id', 'status', 'price', 'unit', 'weight_kg',
    'max_height_cm', 'load_tons', 'blurb', 'specs', 'art', 'featured', 'moq', 'lead_days',
    'stock_qty', 'reserved_qty', 'min_stock', 'warehouse', 'unit_cost', 'tags', 'active', 'updated_at'
  ],
  db.products.map((pr) => [
    t(pr.code), t(pr.family), t(pr.nameFa), t(pr.nameEn), num(pr.catId), t(pr.status),
    num(pr.price), t(pr.unit), t(pr.weightKg), t(pr.maxHeightCm), t(pr.loadTons), t(pr.blurb),
    js(pr.specs), t(pr.art), bool(pr.featured), num(pr.moq), num(pr.leadDays), num(pr.stockQty),
    num(pr.reservedQty), num(pr.minStock), t(pr.warehouse), num(pr.unitCost), arr(pr.tags),
    bool(pr.active), ts(pr.updatedAt)
  ]),
  { comment: `Catalogue SKUs (${db.products.length}) — price 0 means «نیازمند استعلام» (price on request)` }
);

/* ── Buyer working lists ───────────────────────────────────────────── */

const workingLists = (record) => Object.entries(record).flatMap(([userId, value]) => value);

insert(
  'cart_items',
  ['user_id', 'code', 'qty', 'note', 'added_at'],
  workingLists(db.carts).length
    ? Object.entries(db.carts).flatMap(([userId, items]) =>
        items.map((i) => [t(userId), t(i.code), num(i.qty), t(i.note), ts(i.addedAt)])
      )
    : [],
  { comment: `Saved carts (${workingLists(db.carts).length})` }
);

insert(
  'user_compare',
  ['user_id', 'code'],
  Object.entries(db.compare).flatMap(([userId, codes]) => codes.map((code) => [t(userId), t(code)])),
  { comment: `Comparison lists (${workingLists(db.compare).length})` }
);

insert(
  'user_favourites',
  ['user_id', 'code'],
  Object.entries(db.favourites).flatMap(([userId, codes]) => codes.map((code) => [t(userId), t(code)])),
  { comment: `Favourites (${workingLists(db.favourites).length})` }
);

/* ── RFQ pipeline ──────────────────────────────────────────────────── */

insert(
  'rfqs',
  [
    'id', 'company_id', 'owner_id', 'project_name', 'project_type', 'city', 'stage', 'area_m2',
    'floors', 'brief', 'item_note', 'delivery', 'wanted_at', 'ref', 'address', 'attachment',
    'status', 'progress', 'assigned_to', 'priority', 'quote_shipping', 'quote_valid_until',
    'quote_note', 'quote_credit_usable', 'timeline', 'created_at', 'updated_at'
  ],
  db.rfqs.map((r) => [
    t(r.id), t(r.companyId), fk(r.ownerId), t(r.projectName), t(r.projectType), t(r.city),
    t(r.stage), num(r.areaM2), num(r.floors), t(r.brief), t(r.itemNote), t(r.delivery),
    ts(r.when), t(r.ref), t(r.address), t(r.attachment), t(r.status), num(r.progress),
    fk(r.assignedTo), t(r.priority),
    r.quote ? num(r.quote.shipping) : 'null',
    r.quote ? ts(r.quote.validUntil) : 'null',
    r.quote ? t(r.quote.note) : 'null',
    r.quote ? bool(r.quote.creditUsable) : 'null',
    js(r.timeline), ts(r.createdAt), ts(r.updatedAt)
  ]),
  { comment: `Requests for quotation (${db.rfqs.length})` }
);

insert(
  'rfq_items',
  ['rfq_id', 'code', 'qty', 'note', 'position'],
  db.rfqs.flatMap((r) => r.items.map((i, idx) => [t(r.id), t(i.code), num(i.qty), t(i.note), num(idx)])),
  { comment: `Requested line items (${db.rfqs.reduce((s, r) => s + r.items.length, 0)})` }
);

insert(
  'rfq_quote_lines',
  ['rfq_id', 'code', 'qty', 'unit_price', 'discount_pct'],
  db.rfqs.flatMap((r) =>
    (r.quote?.lines ?? []).map((l) => [t(r.id), t(l.code), num(l.qty), num(l.unitPrice), num(l.discountPct)])
  ),
  { comment: `Quoted lines (${db.rfqs.reduce((s, r) => s + (r.quote?.lines?.length ?? 0), 0)})` }
);

/* ── Orders ────────────────────────────────────────────────────────── */

insert(
  'orders',
  [
    'id', 'company_id', 'owner_id', 'status', 'subtotal', 'discount', 'shipping', 'vat', 'total',
    'source', 'rfq_id', 'delivery_date', 'address_id', 'tracking_code', 'carrier', 'note',
    'paid_with_credit', 'created_at', 'updated_at'
  ],
  db.orders.map((o) => [
    t(o.id), t(o.companyId), fk(o.ownerId), t(o.status), num(o.subtotal), num(o.discount),
    num(o.shipping), num(o.vat), num(o.total), t(o.source), fk(o.rfqId), ts(o.deliveryDate),
    fk(o.addressId), t(o.trackingCode), t(o.carrier), t(o.note), bool(o.paidWithCredit),
    ts(o.createdAt), ts(o.createdAt)
  ]),
  { comment: `Orders (${db.orders.length}) — invoice_id is linked after invoices exist` }
);

insert(
  'order_lines',
  ['order_id', 'code', 'name_fa', 'qty', 'unit', 'unit_price', 'discount_pct', 'position'],
  db.orders.flatMap((o) =>
    o.lines.map((l, idx) => [
      t(o.id), t(l.code), t(l.nameFa), num(l.qty), t(l.unit), num(l.unitPrice), num(l.discountPct), num(idx)
    ])
  ),
  { comment: `Order lines (${db.orders.reduce((s, o) => s + o.lines.length, 0)}) — line_total is a generated column` }
);

insert(
  'order_events',
  ['order_id', 'at', 'status', 'actor', 'note'],
  db.orders.flatMap((o) =>
    o.events.map((e) => [t(o.id), ts(e.at), t(e.status), t(e.actor), t(e.note)])
  ),
  { comment: `Order status history (${db.orders.reduce((s, o) => s + o.events.length, 0)})` }
);

/* ── Invoices ──────────────────────────────────────────────────────── */

insert(
  'invoices',
  [
    'id', 'order_id', 'company_id', 'issued_at', 'due_at', 'subtotal', 'discount', 'shipping',
    'vat', 'total', 'vat_rate', 'status', 'payment_ref', 'note'
  ],
  db.invoices.map((i) => [
    t(i.id), t(i.orderId), t(i.companyId), ts(i.issuedAt), ts(i.dueAt), num(i.subtotal),
    num(i.discount), num(i.shipping), num(i.vat), num(i.total), num(i.vatRate), t(i.status),
    t(i.paymentRef), t(i.note)
  ]),
  { comment: `Proforma and official invoices (${db.invoices.length})` }
);

insert(
  'invoice_lines',
  ['invoice_id', 'code', 'name_fa', 'qty', 'unit', 'unit_price', 'discount_pct', 'position'],
  db.invoices.flatMap((i) =>
    i.lines.map((l, idx) => [
      t(i.id), t(l.code), t(l.nameFa), num(l.qty), t(l.unit), num(l.unitPrice), num(l.discountPct), num(idx)
    ])
  ),
  { comment: `Invoice lines (${db.invoices.reduce((s, i) => s + i.lines.length, 0)})` }
);

// orders.invoice_id has a deferred foreign key resolved in 0001, so the link can
// only be written once both rows exist.
const orderInvoiceLinks = db.orders.filter((o) => o.invoiceId);
if (orderInvoiceLinks.length) {
  p('-- Link orders to their invoices');
  p('update public.orders o set invoice_id = v.invoice_id');
  p('from (values');
  p(orderInvoiceLinks.map((o) => `  (${t(o.id)}, ${t(o.invoiceId)})`).join(',\n'));
  p(") as v(order_id, invoice_id) where o.id = v.order_id;");
  p('');
}

/* ── Credit ledger ─────────────────────────────────────────────────── */

insert(
  'credit_entries',
  ['id', 'company_id', 'at', 'kind', 'amount', 'balance_after', 'note', 'actor_id'],
  db.creditEntries.map((c) => [
    t(c.id), t(c.companyId), ts(c.at), t(c.kind), num(c.amount), num(c.balanceAfter), t(c.note), fk(c.actorId)
  ]),
  { comment: `Credit ledger (${db.creditEntries.length})` }
);

/* ── Support ───────────────────────────────────────────────────────── */

insert(
  'tickets',
  [
    'id', 'company_id', 'owner_id', 'subject', 'category', 'priority', 'status', 'order_id',
    'assigned_to', 'satisfaction', 'created_at', 'updated_at'
  ],
  db.tickets.map((tk) => [
    t(tk.id), t(tk.companyId), fk(tk.ownerId), t(tk.subject), t(tk.category), t(tk.priority),
    t(tk.status), fk(tk.orderId), fk(tk.assignedTo),
    tk.satisfaction == null ? 'null' : num(tk.satisfaction), ts(tk.createdAt), ts(tk.updatedAt)
  ]),
  { comment: `Support tickets (${db.tickets.length})` }
);

insert(
  'ticket_messages',
  ['ticket_id', 'at', 'sender', 'author_id', 'body'],
  db.tickets.flatMap((tk) =>
    tk.messages.map((msg) => [t(tk.id), ts(msg.at), t(msg.from), fk(msg.authorId), t(msg.body)])
  ),
  { comment: `Ticket thread (${db.tickets.reduce((s, tk) => s + tk.messages.length, 0)})` }
);

/* ── Content and CRM ───────────────────────────────────────────────── */

insert(
  'guides',
  [
    'slug', 'title', 'excerpt', 'category', 'read_minutes', 'tags', 'published_at', 'author_id',
    'status', 'views', 'blocks', 'faq'
  ],
  db.guides.map((g) => [
    t(g.slug), t(g.title), t(g.excerpt), t(g.category), num(g.readMinutes), arr(g.tags),
    ts(g.publishedAt), fk(g.authorId), t(g.status), num(g.views), js(g.blocks), js(g.faq ?? [])
  ]),
  { comment: `Technical guides (${db.guides.length})` }
);

insert(
  'leads',
  ['id', 'created_at', 'name', 'company', 'phone', 'city', 'topic', 'message', 'source', 'status', 'owner'],
  db.leads.map((l) => [
    t(l.id), ts(l.createdAt), t(l.name), t(l.company), t(l.phone), t(l.city), t(l.topic),
    t(l.message), t(l.source), t(l.status), fk(l.owner)
  ]),
  { comment: `Inbound leads (${db.leads.length})` }
);

/* ── Platform plumbing ─────────────────────────────────────────────── */

insert(
  'notifications',
  ['id', 'user_id', 'kind', 'title_fa', 'body_fa', 'at', 'read', 'link', 'tone'],
  db.notifications.map((n) => [
    t(n.id), t(n.userId), t(n.kind), t(n.titleFa), t(n.bodyFa), ts(n.at), bool(n.read), t(n.link), t(n.tone)
  ]),
  { comment: `Notifications (${db.notifications.length})` }
);

insert(
  'audit_logs',
  ['id', 'at', 'actor_id', 'action', 'entity', 'entity_id', 'detail'],
  db.auditLogs.map((a) => [
    t(a.id), ts(a.at), fk(a.actorId), t(a.action), t(a.entity), t(a.entityId), t(a.detail)
  ]),
  { comment: `Audit trail (${db.auditLogs.length})` }
);

insert(
  'automation_logs',
  ['id', 'at', 'workflow', 'slug', 'status', 'duration_ms', 'items', 'detail'],
  db.automationLogs.map((a) => [
    t(a.id), ts(a.at), t(a.workflow), t(a.slug), t(a.status), num(a.durationMs), num(a.items), t(a.detail)
  ]),
  { comment: `Automation runs (${db.automationLogs.length})` }
);

insert(
  'ai_usage_logs',
  ['id', 'at', 'agent', 'tokens', 'latency_ms', 'outcome'],
  db.aiUsage.map((a) => [t(a.id), ts(a.at), t(a.agent), num(a.tokens), num(a.latencyMs), t(a.outcome)]),
  { comment: `AI usage (${db.aiUsage.length})` }
);

insert(
  'knowledge_docs',
  ['id', 'title', 'body', 'tags', 'updated_at', 'source', 'hits'],
  db.knowledge.map((k) => [
    t(k.id), t(k.title), t(k.body), arr(k.tags), ts(k.updatedAt), t(k.source), num(k.hits)
  ]),
  { comment: `Internal knowledge base (${db.knowledge.length})` }
);

insert(
  'ai_agents',
  [
    'id', 'name_fa', 'name_en', 'purpose', 'system_prompt', 'model', 'temperature', 'tools',
    'active', 'prompt_version', 'last_run_at', 'runs'
  ],
  db.agents.map((a) => [
    t(a.id), t(a.nameFa), t(a.nameEn), t(a.purpose), t(a.systemPrompt), t(a.model), num(a.temperature),
    arr(a.tools), bool(a.active), num(a.promptVersion), ts(a.lastRunAt), num(a.runs)
  ]),
  { comment: `AI agents (${db.agents.length})` }
);

insert(
  'ai_prompt_versions',
  ['agent_id', 'version', 'prompt'],
  Object.entries(db.promptVersions).flatMap(([agentId, versions]) =>
    versions.map((v) => [t(agentId), num(v.version), t(v.prompt)])
  ),
  { comment: `Prompt history (${Object.values(db.promptVersions).reduce((s, v) => s + v.length, 0)})` }
);

p('-- Current prompt of every agent, so the version table always has the live text');
p('insert into public.ai_prompt_versions (agent_id, version, prompt)');
p('select id, prompt_version, system_prompt from public.ai_agents');
p('on conflict do nothing;');
p('');

/* ── Single-row configuration ──────────────────────────────────────── */

const s = db.settings;
insert(
  'app_settings',
  [
    'id', 'brand_name_fa', 'brand_name_en', 'tagline_fa', 'phone', 'email', 'address', 'city',
    'working_hours', 'vat_rate', 'free_shipping_from', 'shipping_flat', 'credit_default',
    'quote_valid_days', 'response_sla_hours', 'min_order_amount', 'instagram', 'linkedin',
    'tax_id', 'maintenance_mode', 'announcement_fa'
  ],
  [
    [
      '1', t(s.brandNameFa), t(s.brandNameEn), t(s.taglineFa), t(s.phone), t(s.email), t(s.address),
      t(s.city), t(s.workingHours), num(s.vatRate), num(s.freeShippingFrom), num(s.shippingFlat),
      num(s.creditDefault), num(s.quoteValidDays), num(s.responseSlaHours), num(s.minOrderAmount),
      t(s.instagram), t(s.linkedin), t(s.taxId), bool(s.maintenanceMode), t(s.announcementFa)
    ]
  ],
  { comment: 'Platform settings (single row, id = 1)' }
);

insert(
  'theme_settings',
  ['id', 'mode', 'updated_at'],
  [['1', t(db.theme.mode), ts(db.theme.updatedAt)]],
  { comment: 'Theme (single row, id = 1)' }
);

p('-- end of seed');
p('');

writeFileSync(new URL('../supabase/migrations/0003_seed.sql', import.meta.url), lines.join('\n'), 'utf8');

const summary = Object.entries(seen)
  .filter(([, n]) => n > 0)
  .map(([table, n]) => `${table}=${n}`)
  .join(' ');
console.log(`seed written: supabase/migrations/0003_seed.sql`);
console.log(summary);
