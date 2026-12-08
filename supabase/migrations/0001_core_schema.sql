-- MAHAR — بازار تجهیزات قالب‌بندی :: core schema
-- PostgreSQL 15+ / Supabase. Applied to NO live project: MAHAR has no hosted
-- database yet, so this file is a reviewed artefact until it is deliberately pushed.
-- Shape mirrors src/types/mahar.ts (MaharDatabase) so the browser build and a
-- future server build cannot drift apart.

create extension if not exists "pgcrypto";
create extension if not exists "citext";

/* ── Enums (exact unions from src/types/mahar.ts) ───────────────────── */

create type public.user_role as enum (
  'super_admin', 'ops_manager', 'sales', 'technical', 'warehouse',
  'finance', 'support', 'content', 'buyer'
);

create type public.user_status as enum ('active', 'invited', 'suspended');

create type public.company_tier as enum ('bronze', 'silver', 'gold', 'strategic');

create type public.product_status as enum ('ok', 'info', 'warn', 'custom');

create type public.rfq_status as enum
  ('new', 'review', 'quoted', 'accepted', 'ordered', 'closed', 'rejected');

create type public.rfq_priority as enum ('normal', 'urgent');

create type public.order_status as enum
  ('draft', 'pending', 'confirmed', 'picking', 'loading', 'shipped', 'delivered', 'cancelled');

create type public.order_source as enum ('catalog', 'rfq', 'sales');

create type public.invoice_status as enum
  ('proforma', 'issued', 'paid', 'overdue', 'cancelled');

create type public.credit_kind as enum ('limit', 'usage', 'release', 'expiry', 'adjust');

create type public.ticket_category as enum ('technical', 'delivery', 'invoice', 'credit', 'other');
create type public.ticket_priority as enum ('low', 'normal', 'high');
create type public.ticket_status as enum ('open', 'pending', 'answered', 'closed');
create type public.ticket_sender as enum ('customer', 'staff');

create type public.guide_category as enum ('select', 'calc', 'safety', 'logistics', 'news');
create type public.guide_status as enum ('published', 'draft');

create type public.lead_source as enum ('contact', 'rfq', 'landing', 'callback');
create type public.lead_status as enum ('new', 'called', 'qualified', 'lost');

create type public.notification_kind as enum
  ('rfq', 'order', 'invoice', 'stock', 'credit', 'ticket', 'content', 'system');
create type public.notification_tone as enum ('info', 'success', 'warning', 'danger');

create type public.run_status as enum ('success', 'failed', 'skipped');
create type public.ai_outcome as enum ('ok', 'fallback', 'error');

/* Product units are Persian display labels in the catalogue; kept as text with a
   check so adding a unit does not require an ALTER TYPE. */
create function public.is_mahar_unit(candidate text) returns boolean
  language sql immutable as $$
    select candidate in ('عدد', 'ست', 'مترمربع', 'شاخه', 'جفت', 'کیلوگرم', 'بسته');
  $$;

/* ── People and companies ───────────────────────────────────────────── */

-- Company.activeOrders and Company.lifetimeValue in the app are derived from the
-- order rows at read time (src/stores/mahar.ts), so they are not stored columns.
create table public.companies (
  id               text primary key,
  name             text not null,
  tax_id           text not null default '',
  city             text not null default '',
  phone            text not null default '',
  email            text not null default '',
  contact_name     text not null default '',
  contact_role     text not null default '',
  tier             public.company_tier not null default 'bronze',
  since            timestamptz not null default now(),
  credit_limit     numeric(14, 0) not null default 0 check (credit_limit >= 0),
  credit_used      numeric(14, 0) not null default 0 check (credit_used >= 0),
  -- Jalali calendar label the app renders and sorts as text (e.g. '1405-10-15'),
  -- not a UTC instant, so it cannot be a timestamptz. See Company.creditExpiresAt.
  credit_expires_at text not null default '',
  payment_terms_days integer not null default 0 check (payment_terms_days >= 0),
  notes            text not null default '',
  manager_id       text not null default '',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table public.users (
  id            text primary key,
  name_fa       text not null,
  name_en       text not null,
  email         citext not null unique,
  phone         text not null default '',
  role          public.user_role not null default 'buyer',
  company_id    text references public.companies (id) on delete set null,
  title_fa      text not null default '',
  title_en      text not null default '',
  joined_at     timestamptz not null default now(),
  last_active_at timestamptz not null default now(),
  status        public.user_status not null default 'active',
  avatar_seed   text not null default '',
  -- Links the row to auth.users when Supabase Auth is switched on.
  auth_id       uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index users_company_idx on public.users (company_id) where company_id is not null;
create index users_role_idx on public.users (role);

create table public.addresses (
  id             text primary key,
  company_id     text not null references public.companies (id) on delete cascade,
  label          text not null default '',
  city           text not null default '',
  street         text not null default '',
  receiver       text not null default '',
  receiver_phone text not null default '',
  postal_code    text not null default '',
  notes          text not null default '',
  is_default     boolean not null default false,
  created_at     timestamptz not null default now()
);

create index addresses_company_idx on public.addresses (company_id);
-- One default delivery address per company, matching Address.isDefault in the app.
create unique index addresses_one_default_idx
  on public.addresses (company_id) where is_default;

/* ── Catalogue ──────────────────────────────────────────────────────── */

create table public.categories (
  id     integer primary key,
  code   text not null unique,
  name_fa text not null,
  name_en text not null,
  note   text not null default '',
  ord    integer not null default 0,
  hero   text not null default ''
);

create table public.products (
  code         text primary key,
  family       text not null default '',
  name_fa      text not null,
  name_en      text not null default '',
  cat_id       integer not null references public.categories (id) on delete restrict,
  status       public.product_status not null default 'ok',
  -- 0 means price-on-request: the MAHAR rule for custom and made-to-order lines.
  price        numeric(14, 0) not null default 0 check (price >= 0),
  unit         text not null check (public.is_mahar_unit(unit)),
  weight_kg    text not null default '—',
  max_height_cm text not null default '—',
  load_tons    text not null default '—',
  blurb        text not null default '',
  specs        jsonb not null default '[]'::jsonb,
  art          text not null default '',
  featured     boolean not null default false,
  moq          integer not null default 1 check (moq >= 1),
  lead_days    integer not null default 0 check (lead_days >= 0),
  stock_qty    integer not null default 0 check (stock_qty >= 0),
  reserved_qty integer not null default 0 check (reserved_qty >= 0),
  min_stock    integer not null default 0 check (min_stock >= 0),
  warehouse    text not null default '',
  unit_cost    numeric(14, 0) not null default 0 check (unit_cost >= 0),
  tags         text[] not null default '{}',
  active       boolean not null default true,
  updated_at   timestamptz not null default now(),
  check (reserved_qty <= stock_qty)
);

create index products_cat_idx on public.products (cat_id) where active;
create index products_featured_idx on public.products (featured) where active;
create index products_low_stock_idx on public.products (min_stock)
  where active and min_stock > 0 and stock_qty - reserved_qty < min_stock;

/* ── Buyer working lists ────────────────────────────────────────────── */

create table public.cart_items (
  user_id  text not null references public.users (id) on delete cascade,
  code     text not null references public.products (code) on delete cascade,
  qty      integer not null check (qty >= 1),
  note     text not null default '',
  added_at timestamptz not null default now(),
  primary key (user_id, code)
);

create table public.user_compare (
  user_id text not null references public.users (id) on delete cascade,
  code    text not null references public.products (code) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (user_id, code)
);

create table public.user_favourites (
  user_id text not null references public.users (id) on delete cascade,
  code    text not null references public.products (code) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (user_id, code)
);

/* ── RFQ pipeline (استعلام) ─────────────────────────────────────────── */

create table public.rfqs (
  id            text primary key,
  company_id    text not null references public.companies (id) on delete cascade,
  owner_id      text references public.users (id) on delete set null,
  project_name  text not null default '',
  project_type  text not null default '',
  city          text not null default '',
  stage         text not null default '',
  area_m2       numeric(10, 2) not null default 0 check (area_m2 >= 0),
  floors        integer not null default 1 check (floors >= 1),
  brief         text not null default '',
  item_note     text not null default '',
  delivery      text not null default '',
  wanted_at     timestamptz,
  ref           text not null default '',
  address       text not null default '',
  attachment    text not null default '',
  status        public.rfq_status not null default 'new',
  progress      integer not null default 0 check (progress between 0 and 100),
  assigned_to   text references public.users (id) on delete set null,
  priority      public.rfq_priority not null default 'normal',
  -- Quote header fields; the priced rows live in rfq_quote_lines.
  quote_shipping     numeric(14, 0),
  quote_valid_until  timestamptz,
  quote_note         text,
  quote_credit_usable boolean,
  timeline      jsonb not null default '[]'::jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- A quote only exists once an RFQ has been quoted or moved past it.
  check (
    (status = 'quoted' and quote_valid_until is not null)
    or (status <> 'quoted')
  )
);

create index rfqs_company_idx on public.rfqs (company_id);
create index rfqs_status_idx on public.rfqs (status);
create index rfqs_assigned_idx on public.rfqs (assigned_to) where assigned_to is not null;

create table public.rfq_items (
  rfq_id text not null references public.rfqs (id) on delete cascade,
  code   text not null references public.products (code) on delete restrict,
  qty    integer not null check (qty >= 1),
  note   text not null default '',
  position integer not null default 0,
  primary key (rfq_id, code)
);

create table public.rfq_quote_lines (
  rfq_id       text not null references public.rfqs (id) on delete cascade,
  code         text not null references public.products (code) on delete restrict,
  qty          integer not null check (qty >= 1),
  unit_price   numeric(14, 0) not null check (unit_price >= 0),
  discount_pct numeric(5, 2) not null default 0 check (discount_pct between 0 and 100),
  primary key (rfq_id, code)
);

/* ── Orders ─────────────────────────────────────────────────────────── */

create table public.orders (
  id           text primary key,
  company_id   text not null references public.companies (id) on delete restrict,
  owner_id     text references public.users (id) on delete set null,
  status       public.order_status not null default 'pending',
  subtotal     numeric(14, 0) not null default 0,
  discount     numeric(14, 0) not null default 0,
  shipping     numeric(14, 0) not null default 0,
  vat          numeric(14, 0) not null default 0,
  total        numeric(14, 0) not null default 0,
  source       public.order_source not null default 'catalog',
  rfq_id       text references public.rfqs (id) on delete set null,
  invoice_id   text,
  delivery_date timestamptz,
  address_id   text references public.addresses (id) on delete set null,
  tracking_code text not null default '',
  carrier      text not null default '',
  note         text not null default '',
  paid_with_credit boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (total >= 0)
);

create index orders_company_idx on public.orders (company_id);
create index orders_status_idx on public.orders (status);
create index orders_created_idx on public.orders (created_at desc);

-- Normalised because revenue-by-product is the report ops actually runs.
create table public.order_lines (
  order_id     text not null references public.orders (id) on delete cascade,
  code         text not null references public.products (code) on delete restrict,
  name_fa      text not null default '',
  qty          integer not null check (qty >= 1),
  unit         text not null check (public.is_mahar_unit(unit)),
  unit_price   numeric(14, 0) not null check (unit_price >= 0),
  discount_pct numeric(5, 2) not null default 0 check (discount_pct between 0 and 100),
  line_total   numeric(14, 0) generated always as
    (round(qty * unit_price * (1 - discount_pct / 100))) stored,
  position     integer not null default 0,
  primary key (order_id, code)
);

create index order_lines_code_idx on public.order_lines (code);

create table public.order_events (
  id       uuid primary key default gen_random_uuid(),
  order_id text not null references public.orders (id) on delete cascade,
  at       timestamptz not null default now(),
  status   public.order_status not null,
  actor    text not null default '',
  note     text not null default ''
);

create index order_events_order_idx on public.order_events (order_id, at);

/* ── Invoices and credit ledger ─────────────────────────────────────── */

create table public.invoices (
  id         text primary key,
  order_id   text not null references public.orders (id) on delete restrict,
  company_id text not null references public.companies (id) on delete restrict,
  issued_at  timestamptz not null default now(),
  due_at     timestamptz not null,
  subtotal   numeric(14, 0) not null default 0,
  discount   numeric(14, 0) not null default 0,
  shipping   numeric(14, 0) not null default 0,
  vat        numeric(14, 0) not null default 0,
  total      numeric(14, 0) not null default 0,
  vat_rate   numeric(4, 3) not null default 0.100,
  status     public.invoice_status not null default 'proforma',
  payment_ref text not null default '',
  note       text not null default '',
  created_at timestamptz not null default now(),
  check (due_at >= issued_at)
);

create index invoices_company_idx on public.invoices (company_id);
create index invoices_status_idx on public.invoices (status);

create table public.invoice_lines (
  invoice_id   text not null references public.invoices (id) on delete cascade,
  code         text not null references public.products (code) on delete restrict,
  name_fa      text not null default '',
  qty          integer not null check (qty >= 1),
  unit         text not null check (public.is_mahar_unit(unit)),
  unit_price   numeric(14, 0) not null check (unit_price >= 0),
  discount_pct numeric(5, 2) not null default 0 check (discount_pct between 0 and 100),
  position     integer not null default 0,
  primary key (invoice_id, code)
);

-- Resolved after both tables exist to avoid a circular foreign key.
alter table public.orders
  add constraint orders_invoice_fk foreign key (invoice_id)
  references public.invoices (id) on delete set null;

create table public.credit_entries (
  id            text primary key,
  company_id    text not null references public.companies (id) on delete cascade,
  at            timestamptz not null default now(),
  kind          public.credit_kind not null,
  amount        numeric(14, 0) not null,
  balance_after numeric(14, 0) not null,
  note          text not null default '',
  actor_id      text references public.users (id) on delete set null
);

create index credit_company_idx on public.credit_entries (company_id, at desc);

/* ── Support ────────────────────────────────────────────────────────── */

create table public.tickets (
  id           text primary key,
  company_id   text not null references public.companies (id) on delete cascade,
  owner_id     text references public.users (id) on delete set null,
  subject      text not null default '',
  category     public.ticket_category not null default 'other',
  priority     public.ticket_priority not null default 'normal',
  status       public.ticket_status not null default 'open',
  order_id     text references public.orders (id) on delete set null,
  assigned_to  text references public.users (id) on delete set null,
  satisfaction integer check (satisfaction is null or satisfaction between 1 and 5),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index tickets_status_idx on public.tickets (status);
create index tickets_company_idx on public.tickets (company_id);
create index tickets_assigned_idx on public.tickets (assigned_to) where assigned_to is not null;

create table public.ticket_messages (
  id        uuid primary key default gen_random_uuid(),
  ticket_id text not null references public.tickets (id) on delete cascade,
  at        timestamptz not null default now(),
  sender    public.ticket_sender not null,
  author_id text references public.users (id) on delete set null,
  body      text not null
);

create index ticket_messages_ticket_idx on public.ticket_messages (ticket_id, at);

/* ── Content and CRM ────────────────────────────────────────────────── */

create table public.guides (
  slug         text primary key,
  title        text not null,
  excerpt      text not null default '',
  category     public.guide_category not null default 'select',
  read_minutes integer not null default 1 check (read_minutes >= 1),
  tags         text[] not null default '{}',
  published_at timestamptz not null default now(),
  author_id    text references public.users (id) on delete set null,
  status       public.guide_status not null default 'draft',
  views        integer not null default 0 check (views >= 0),
  -- p | h | list | note | table blocks, kept document-shaped as in the app.
  blocks       jsonb not null default '[]'::jsonb,
  faq          jsonb not null default '[]'::jsonb
);

create index guides_status_idx on public.guides (status, published_at desc);
create index guides_category_idx on public.guides (category);

create table public.leads (
  id        text primary key,
  created_at timestamptz not null default now(),
  name      text not null default '',
  company   text not null default '',
  phone     text not null default '',
  city      text not null default '',
  topic     text not null default '',
  message   text not null default '',
  source    public.lead_source not null default 'contact',
  status    public.lead_status not null default 'new',
  owner     text references public.users (id) on delete set null
);

create index leads_status_idx on public.leads (status, created_at desc);

/* ── Platform plumbing ──────────────────────────────────────────────── */

create table public.notifications (
  id       text primary key,
  user_id  text not null references public.users (id) on delete cascade,
  kind     public.notification_kind not null,
  title_fa text not null default '',
  body_fa  text not null default '',
  at       timestamptz not null default now(),
  read     boolean not null default false,
  link     text not null default '',
  tone     public.notification_tone not null default 'info'
);

create index notifications_user_idx on public.notifications (user_id, at desc);
create index notifications_unread_idx on public.notifications (user_id) where not read;

create table public.audit_logs (
  id       text primary key,
  at       timestamptz not null default now(),
  actor_id text references public.users (id) on delete set null,
  action   text not null,
  entity   text not null,
  entity_id text not null default '',
  detail   text not null default ''
);

create index audit_at_idx on public.audit_logs (at desc);
create index audit_entity_idx on public.audit_logs (entity, entity_id);

create table public.automation_logs (
  id         text primary key,
  at         timestamptz not null default now(),
  workflow   text not null,
  slug       text not null,
  status     public.run_status not null,
  duration_ms integer not null default 0 check (duration_ms >= 0),
  items      integer not null default 0,
  detail     text not null default ''
);

create index automation_slug_idx on public.automation_logs (slug, at desc);

create table public.ai_usage_logs (
  id         text primary key,
  at         timestamptz not null default now(),
  agent      text not null,
  tokens     integer not null default 0,
  latency_ms integer not null default 0,
  outcome    public.ai_outcome not null default 'ok'
);

create index ai_usage_agent_idx on public.ai_usage_logs (agent, at desc);

create table public.knowledge_docs (
  id         text primary key,
  title      text not null,
  body       text not null default '',
  tags       text[] not null default '{}',
  updated_at timestamptz not null default now(),
  source     text not null default '',
  hits       integer not null default 0
);

create table public.ai_agents (
  id             text primary key,
  name_fa        text not null,
  name_en        text not null default '',
  purpose        text not null default '',
  system_prompt  text not null default '',
  model          text not null default '',
  temperature    numeric(3, 2) not null default 0.7 check (temperature between 0 and 2),
  tools          text[] not null default '{}',
  active         boolean not null default false,
  prompt_version integer not null default 1,
  last_run_at    timestamptz,
  runs           integer not null default 0
);

create table public.ai_prompt_versions (
  id        bigint generated always as identity primary key,
  agent_id  text not null references public.ai_agents (id) on delete cascade,
  version   integer not null,
  prompt    text not null,
  created_at timestamptz not null default now(),
  unique (agent_id, version)
);

-- Single-row configuration tables; the app holds one theme and one settings blob.
create table public.app_settings (
  id                integer primary key default 1 check (id = 1),
  brand_name_fa     text not null default 'مهار',
  brand_name_en     text not null default 'MAHAR',
  tagline_fa        text not null default '',
  phone             text not null default '',
  email             text not null default '',
  address           text not null default '',
  city              text not null default '',
  working_hours     text not null default '',
  vat_rate          numeric(4, 3) not null default 0.100,
  free_shipping_from numeric(14, 0) not null default 20000000,
  shipping_flat     numeric(14, 0) not null default 1850000,
  credit_default    numeric(14, 0) not null default 0,
  quote_valid_days  integer not null default 14,
  response_sla_hours integer not null default 4,
  min_order_amount  numeric(14, 0) not null default 0,
  instagram         text not null default '',
  linkedin          text not null default '',
  tax_id            text not null default '',
  maintenance_mode  boolean not null default false,
  announcement_fa   text not null default '',
  updated_at        timestamptz not null default now()
);

create table public.theme_settings (
  id         integer primary key default 1 check (id = 1),
  mode       text not null default 'dark' check (mode in ('dark', 'light')),
  updated_at timestamptz not null default now()
);

/* ── updated_at maintenance ─────────────────────────────────────────── */

create function public.touch_updated_at() returns trigger
  language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger users_touch before update on public.users
  for each row execute function public.touch_updated_at();
create trigger companies_touch before update on public.companies
  for each row execute function public.touch_updated_at();
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();
create trigger rfqs_touch before update on public.rfqs
  for each row execute function public.touch_updated_at();
create trigger orders_touch before update on public.orders
  for each row execute function public.touch_updated_at();
create trigger tickets_touch before update on public.tickets
  for each row execute function public.touch_updated_at();
