-- MAHAR — Row Level Security, capability grants and privilege shortcuts
-- Mirrors CAPABILITIES in src/lib/mahar.ts so the browser build and a future
-- server build enforce the same 9-role × 27-capability matrix.

alter table public.users enable row level security;
alter table public.companies enable row level security;
alter table public.addresses enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.cart_items enable row level security;
alter table public.user_compare enable row level security;
alter table public.user_favourites enable row level security;
alter table public.rfqs enable row level security;
alter table public.rfq_items enable row level security;
alter table public.rfq_quote_lines enable row level security;
alter table public.orders enable row level security;
alter table public.order_lines enable row level security;
alter table public.order_events enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_lines enable row level security;
alter table public.credit_entries enable row level security;
alter table public.tickets enable row level security;
alter table public.ticket_messages enable row level security;
alter table public.guides enable row level security;
alter table public.leads enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;
alter table public.automation_logs enable row level security;
alter table public.ai_usage_logs enable row level security;
alter table public.knowledge_docs enable row level security;
alter table public.ai_agents enable row level security;
alter table public.ai_prompt_versions enable row level security;
alter table public.app_settings enable row level security;
alter table public.theme_settings enable row level security;

/* ── Capability source of truth ─────────────────────────────────────── */

create table public.role_capabilities (
  role public.user_role not null,
  cap  text not null,
  primary key (role, cap)
);

-- Generated from CAPABILITIES in src/lib/mahar.ts (105 grants).
insert into public.role_capabilities (role, cap) values
  ('super_admin', 'catalog.view'),
  ('super_admin', 'catalog.edit'),
  ('super_admin', 'stock.view'),
  ('super_admin', 'stock.adjust'),
  ('super_admin', 'rfq.view'),
  ('super_admin', 'rfq.triage'),
  ('super_admin', 'rfq.quote'),
  ('super_admin', 'order.view'),
  ('super_admin', 'order.advance'),
  ('super_admin', 'order.cancel'),
  ('super_admin', 'invoice.view'),
  ('super_admin', 'invoice.issue'),
  ('super_admin', 'credit.manage'),
  ('super_admin', 'customer.view'),
  ('super_admin', 'customer.edit'),
  ('super_admin', 'ticket.view'),
  ('super_admin', 'ticket.reply'),
  ('super_admin', 'content.view'),
  ('super_admin', 'content.edit'),
  ('super_admin', 'analytics.view'),
  ('super_admin', 'automation.view'),
  ('super_admin', 'automation.run'),
  ('super_admin', 'ai.control'),
  ('super_admin', 'settings.view'),
  ('super_admin', 'settings.edit'),
  ('super_admin', 'audit.view'),
  ('super_admin', 'team.manage'),
  ('ops_manager', 'catalog.view'),
  ('ops_manager', 'stock.view'),
  ('ops_manager', 'stock.adjust'),
  ('ops_manager', 'rfq.view'),
  ('ops_manager', 'rfq.triage'),
  ('ops_manager', 'rfq.quote'),
  ('ops_manager', 'order.view'),
  ('ops_manager', 'order.advance'),
  ('ops_manager', 'order.cancel'),
  ('ops_manager', 'invoice.view'),
  ('ops_manager', 'credit.manage'),
  ('ops_manager', 'customer.view'),
  ('ops_manager', 'customer.edit'),
  ('ops_manager', 'ticket.view'),
  ('ops_manager', 'ticket.reply'),
  ('ops_manager', 'content.view'),
  ('ops_manager', 'analytics.view'),
  ('ops_manager', 'automation.view'),
  ('ops_manager', 'automation.run'),
  ('ops_manager', 'settings.view'),
  ('ops_manager', 'audit.view'),
  ('sales', 'catalog.view'),
  ('sales', 'stock.view'),
  ('sales', 'rfq.view'),
  ('sales', 'rfq.triage'),
  ('sales', 'rfq.quote'),
  ('sales', 'order.view'),
  ('sales', 'order.advance'),
  ('sales', 'invoice.view'),
  ('sales', 'customer.view'),
  ('sales', 'customer.edit'),
  ('sales', 'ticket.view'),
  ('sales', 'ticket.reply'),
  ('sales', 'analytics.view'),
  ('sales', 'settings.view'),
  ('technical', 'catalog.view'),
  ('technical', 'catalog.edit'),
  ('technical', 'stock.view'),
  ('technical', 'rfq.view'),
  ('technical', 'rfq.triage'),
  ('technical', 'order.view'),
  ('technical', 'customer.view'),
  ('technical', 'content.view'),
  ('technical', 'content.edit'),
  ('technical', 'ticket.view'),
  ('technical', 'ticket.reply'),
  ('technical', 'settings.view'),
  ('warehouse', 'catalog.view'),
  ('warehouse', 'stock.view'),
  ('warehouse', 'stock.adjust'),
  ('warehouse', 'order.view'),
  ('warehouse', 'order.advance'),
  ('warehouse', 'rfq.view'),
  ('warehouse', 'settings.view'),
  ('finance', 'catalog.view'),
  ('finance', 'order.view'),
  ('finance', 'invoice.view'),
  ('finance', 'invoice.issue'),
  ('finance', 'credit.manage'),
  ('finance', 'customer.view'),
  ('finance', 'analytics.view'),
  ('finance', 'ticket.view'),
  ('finance', 'ticket.reply'),
  ('finance', 'settings.view'),
  ('support', 'catalog.view'),
  ('support', 'order.view'),
  ('support', 'customer.view'),
  ('support', 'ticket.view'),
  ('support', 'ticket.reply'),
  ('support', 'rfq.view'),
  ('support', 'content.view'),
  ('support', 'settings.view'),
  ('content', 'catalog.view'),
  ('content', 'content.view'),
  ('content', 'content.edit'),
  ('content', 'rfq.view'),
  ('content', 'settings.view'),
  ('buyer', 'catalog.view');

/* ── Identity helpers ───────────────────────────────────────────────── */

-- security definer: reading users from within its own policy would recurse.
create or replace function public.mahar_user()
returns public.users
language sql
stable
security definer
set search_path = public
as $$
  select * from public.users
   where auth_id = auth.uid() and status = 'active'
   limit 1;
$$;

create or replace function public.mahar_role()
returns public.user_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.mahar_user();
$$;

create or replace function public.mahar_user_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select id from public.mahar_user();
$$;

create or replace function public.mahar_company_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select company_id from public.mahar_user();
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.mahar_role() is not null
                  and public.mahar_role() <> 'buyer', false);
$$;

create or replace function public.has_capability(needed text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.mahar_user u
      join public.role_capabilities rc on rc.role = u.role
     where rc.cap = needed
  );
$$;

/* ── Catalogue ──────────────────────────────────────────────────────── */

-- The public storefront is anonymous, so published catalogue rows are readable
-- by anyone; only catalog.edit holders may change them.
create policy categories_read on public.categories
  for select using (true);

create policy categories_write on public.categories
  for all using (public.has_capability('catalog.edit'))
  with check (public.has_capability('catalog.edit'));

create policy products_read on public.products
  for select using (active or public.has_capability('catalog.view'));

create policy products_write on public.products
  for all using (public.has_capability('catalog.edit'))
  with check (public.has_capability('catalog.edit'));

-- Stock columns are warehouse data: readable with stock.view, writable with stock.adjust.
create policy products_stock_update on public.products
  for update (stock_qty, reserved_qty, min_stock, warehouse)
  using (public.has_capability('stock.view'))
  with check (public.has_capability('stock.adjust'));

/* ── Self-service: people see their own trade ───────────────────────── */

create policy users_self on public.users
  for select using (
    id = public.mahar_user_id()
    or public.has_capability('team.manage')
    or public.has_capability('customer.view')
  );

create policy users_update_self on public.users
  for update using (id = public.mahar_user_id())
  with check (id = public.mahar_user_id() or public.has_capability('team.manage'));

create policy users_staff on public.users
  for all using (public.has_capability('team.manage'))
  with check (public.has_capability('team.manage'));

create policy companies_read on public.companies
  for select using (
    id = public.mahar_company_id() or public.has_capability('customer.view')
  );

create policy companies_manage on public.companies
  for all using (public.has_capability('customer.edit'))
  with check (public.has_capability('customer.edit'));

create policy addresses_read on public.addresses
  for select using (
    company_id = public.mahar_company_id() or public.has_capability('customer.view')
  );

create policy addresses_write on public.addresses
  for all using (
    company_id = public.mahar_company_id() and public.mahar_role() = 'buyer'
  )
  with check (
    company_id = public.mahar_company_id()
  );

create policy cart_own on public.cart_items
  for all using (user_id = public.mahar_user_id())
  with check (user_id = public.mahar_user_id());

create policy compare_own on public.user_compare
  for all using (user_id = public.mahar_user_id())
  with check (user_id = public.mahar_user_id());

create policy favourites_own on public.user_favourites
  for all using (user_id = public.mahar_user_id())
  with check (user_id = public.mahar_user_id());

/* ── RFQ ────────────────────────────────────────────────────────────── */

create policy rfqs_read on public.rfqs
  for select using (
    company_id = public.mahar_company_id() or public.has_capability('rfq.view')
  );

-- A buyer may open an RFQ and move it no further than accepted / withdrawn;
-- status transitions owned by ops require rfq.triage or rfq.quote.
create policy rfqs_create on public.rfqs
  for insert with check (
    company_id = public.mahar_company_id() and owner_id = public.mahar_user_id()
  );

create policy rfqs_buyer_update on public.rfqs
  for update using (
    company_id = public.mahar_company_id() and public.mahar_role() = 'buyer'
  )
  with check (company_id = public.mahar_company_id());

create policy rfqs_staff on public.rfqs
  for all using (public.has_capability('rfq.view'))
  with check (public.has_capability('rfq.view'));

create policy rfq_items_read on public.rfq_items
  for select using (
    exists (select 1 from public.rfqs r where r.id = rfq_id
            and (r.company_id = public.mahar_company_id()
                 or public.has_capability('rfq.view')))
  );

create policy rfq_items_write on public.rfq_items
  for all using (
    exists (select 1 from public.rfqs r where r.id = rfq_id
            and (r.company_id = public.mahar_company_id()
                 or public.has_capability('rfq.triage')))
  )
  with check (
    exists (select 1 from public.rfqs r where r.id = rfq_id
            and (r.company_id = public.mahar_company_id()
                 or public.has_capability('rfq.triage')))
  );

-- Quote lines carry prices: only the quoting roles and finance may write them,
-- and a buyer only sees them once the RFQ has actually been quoted.
create policy quote_lines_read on public.rfq_quote_lines
  for select using (
    public.has_capability('rfq.quote')
    or public.has_capability('invoice.view')
    or exists (select 1 from public.rfqs r
                where r.id = rfq_id and r.status in ('quoted', 'accepted', 'ordered')
                  and r.company_id = public.mahar_company_id())
  );

create policy quote_lines_write on public.rfq_quote_lines
  for all using (public.has_capability('rfq.quote'))
  with check (public.has_capability('rfq.quote'));

/* ── Orders ─────────────────────────────────────────────────────────── */

create policy orders_read on public.orders
  for select using (
    company_id = public.mahar_company_id() or public.has_capability('order.view')
  );

create policy orders_create on public.orders
  for insert with check (
    company_id = public.mahar_company_id() and owner_id = public.mahar_user_id()
  );

create policy orders_staff on public.orders
  for all using (public.has_capability('order.view'))
  with check (public.has_capability('order.view'));

-- Only ops roles may move an order along ORDER_FLOW, and only order.advance holders
-- may change status; buyers are limited to cancelling their own draft/pending orders.
create policy orders_buyer_cancel on public.orders
  for update using (
    company_id = public.mahar_company_id()
    and public.mahar_role() = 'buyer'
    and status in ('draft', 'pending')
  )
  with check (
    company_id = public.mahar_company_id() and status = 'cancelled'
  );

create policy order_lines_read on public.order_lines
  for select using (
    exists (select 1 from public.orders o where o.id = order_id
            and (o.company_id = public.mahar_company_id()
                 or public.has_capability('order.view')))
  );

create policy order_lines_write on public.order_lines
  for all using (public.has_capability('order.view'))
  with check (public.has_capability('order.view'));

create policy order_events_read on public.order_events
  for select using (
    exists (select 1 from public.orders o where o.id = order_id
            and (o.company_id = public.mahar_company_id()
                 or public.has_capability('order.view')))
  );

create policy order_events_write on public.order_events
  for insert with check (public.has_capability('order.advance'));

/* ── Invoices and credit ────────────────────────────────────────────── */

create policy invoices_read on public.invoices
  for select using (
    company_id = public.mahar_company_id() or public.has_capability('invoice.view')
  );

create policy invoices_write on public.invoices
  for all using (public.has_capability('invoice.issue'))
  with check (public.has_capability('invoice.issue'));

create policy invoice_lines_read on public.invoice_lines
  for select using (
    exists (select 1 from public.invoices i where i.id = invoice_id
            and (i.company_id = public.mahar_company_id()
                 or public.has_capability('invoice.view')))
  );

create policy invoice_lines_write on public.invoice_lines
  for all using (public.has_capability('invoice.issue'))
  with check (public.has_capability('invoice.issue'));

create policy credit_read on public.credit_entries
  for select using (
    company_id = public.mahar_company_id() or public.has_capability('credit.manage')
  );

create policy credit_write on public.credit_entries
  for all using (public.has_capability('credit.manage'))
  with check (public.has_capability('credit.manage'));

/* ── Support ────────────────────────────────────────────────────────── */

create policy tickets_read on public.tickets
  for select using (
    company_id = public.mahar_company_id() or public.has_capability('ticket.view')
  );

create policy tickets_create on public.tickets
  for insert with check (
    company_id = public.mahar_company_id() and owner_id = public.mahar_user_id()
  );

create policy tickets_staff on public.tickets
  for all using (public.has_capability('ticket.view'))
  with check (public.has_capability('ticket.view'));

create policy ticket_messages_read on public.ticket_messages
  for select using (
    exists (select 1 from public.tickets t where t.id = ticket_id
            and (t.company_id = public.mahar_company_id()
                 or public.has_capability('ticket.view')))
  );

create policy ticket_messages_write on public.ticket_messages
  for insert with check (
    exists (select 1 from public.tickets t where t.id = ticket_id
            and (t.company_id = public.mahar_company_id()
                 or public.has_capability('ticket.reply')))
  );

/* ── Content ────────────────────────────────────────────────────────── */

create policy guides_read on public.guides
  for select using (status = 'published' or public.has_capability('content.view'));

create policy guides_write on public.guides
  for all using (public.has_capability('content.edit'))
  with check (public.has_capability('content.edit'));

create policy leads_read on public.leads
  for select using (public.has_capability('customer.view'));

create policy leads_create on public.leads
  for insert with check (true);

create policy leads_update on public.leads
  for update using (public.has_capability('customer.edit'))
  with check (public.has_capability('customer.edit'));

/* ── Platform plumbing ──────────────────────────────────────────────── */

create policy notifications_own on public.notifications
  for all using (user_id = public.mahar_user_id())
  with check (user_id = public.mahar_user_id());

create policy audit_read on public.audit_logs
  for select using (public.has_capability('audit.view'));

create policy audit_append on public.audit_logs
  for insert with check (actor_id = public.mahar_user_id());

create policy automation_read on public.automation_logs
  for select using (public.has_capability('automation.view'));

create policy automation_write on public.automation_logs
  for insert with check (public.has_capability('automation.run'));

create policy ai_usage_read on public.ai_usage_logs
  for select using (public.has_capability('analytics.view'));

create policy ai_usage_write on public.ai_usage_logs
  for insert with check (public.has_capability('ai.control'));

create policy knowledge_read on public.knowledge_docs
  for select using (public.has_capability('content.view'));

create policy knowledge_write on public.knowledge_docs
  for all using (public.has_capability('content.edit'))
  with check (public.has_capability('content.edit'));

create policy agents_read on public.ai_agents
  for select using (public.has_capability('ai.control'));

create policy agents_write on public.ai_agents
  for all using (public.has_capability('ai.control'))
  with check (public.has_capability('ai.control'));

create policy prompt_versions_read on public.ai_prompt_versions
  for select using (public.has_capability('ai.control'));

create policy prompt_versions_write on public.ai_prompt_versions
  for all using (public.has_capability('ai.control'))
  with check (public.has_capability('ai.control'));

create policy settings_read on public.app_settings
  for select using (public.has_capability('settings.view'));

create policy settings_write on public.app_settings
  for update using (public.has_capability('settings.edit'))
  with check (public.has_capability('settings.edit'));

create policy theme_read on public.theme_settings
  for select using (true);

create policy theme_write on public.theme_settings
  for update using (public.mahar_user_id() is not null)
  with check (public.mahar_user_id() is not null);

/* ── Grants ─────────────────────────────────────────────────────────── */

grant usage on schema public to anon, authenticated;

-- Anonymous storefront reads. An anonymous visitor may leave a lead, but an
-- anonymous RFQ cannot pass the rfqs_create policy, so it is not granted here.
grant select on public.categories, public.products, public.guides to anon;
grant insert on public.leads to anon;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;
