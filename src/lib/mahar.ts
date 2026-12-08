/**
 * MAHAR domain logic — permissions, the jack estimator, and the selectors every
 * panel reads from. Kept pure so unit tests can exercise it without a store.
 */
import type {
  Capability,
  CartItem,
  Category,
  Company,
  EstimateInput,
  EstimateResult,
  Invoice,
  InvoiceStatus,
  MaharDatabase,
  Order,
  OrderLine,
  Product,
  Rfq,
  Role,
  Ticket,
  User
} from '@/types/mahar';
import { CATEGORIES, PRODUCTS } from '@/data/mahar/catalog';
import { parseSpecNumber } from '@/lib/text';

/* ── Access control ─────────────────────────────────────────────────── */

export const CAPABILITIES: Record<Role, Capability[]> = {
  super_admin: [
    'catalog.view', 'catalog.edit', 'stock.view', 'stock.adjust', 'rfq.view', 'rfq.triage', 'rfq.quote',
    'order.view', 'order.advance', 'order.cancel', 'invoice.view', 'invoice.issue', 'credit.manage',
    'customer.view', 'customer.edit', 'ticket.view', 'ticket.reply', 'content.view', 'content.edit',
    'analytics.view', 'automation.view', 'automation.run', 'ai.control', 'settings.view', 'settings.edit',
    'audit.view', 'team.manage'
  ],
  ops_manager: [
    'catalog.view', 'stock.view', 'stock.adjust', 'rfq.view', 'rfq.triage', 'rfq.quote', 'order.view',
    'order.advance', 'order.cancel', 'invoice.view', 'credit.manage', 'customer.view', 'customer.edit',
    'ticket.view', 'ticket.reply', 'content.view', 'analytics.view', 'automation.view', 'automation.run',
    'settings.view', 'audit.view'
  ],
  sales: [
    'catalog.view', 'stock.view', 'rfq.view', 'rfq.triage', 'rfq.quote', 'order.view', 'order.advance',
    'invoice.view', 'customer.view', 'customer.edit', 'ticket.view', 'ticket.reply', 'analytics.view', 'settings.view'
  ],
  technical: [
    'catalog.view', 'catalog.edit', 'stock.view', 'rfq.view', 'rfq.triage', 'order.view', 'customer.view',
    'content.view', 'content.edit', 'ticket.view', 'ticket.reply', 'settings.view'
  ],
  warehouse: ['catalog.view', 'stock.view', 'stock.adjust', 'order.view', 'order.advance', 'rfq.view', 'settings.view'],
  finance: [
    'catalog.view', 'order.view', 'invoice.view', 'invoice.issue', 'credit.manage', 'customer.view',
    'analytics.view', 'ticket.view', 'ticket.reply', 'settings.view'
  ],
  support: ['catalog.view', 'order.view', 'customer.view', 'ticket.view', 'ticket.reply', 'rfq.view', 'content.view', 'settings.view'],
  content: ['catalog.view', 'content.view', 'content.edit', 'rfq.view', 'settings.view'],
  buyer: ['catalog.view']
};

export function can(role: Role | undefined | null, cap: Capability): boolean {
  if (!role) return false;
  return CAPABILITIES[role].includes(cap);
}

export const ROLE_LABEL_FA: Record<Role, string> = {
  super_admin: 'مدیر ارشد',
  ops_manager: 'مدیر عملیات',
  sales: 'کارشناس فروش',
  technical: 'کارشناس فنی',
  warehouse: 'انبار',
  finance: 'مالی',
  support: 'پشتیبانی',
  content: 'محتوا',
  buyer: 'خریدار'
};

export const STAFF_ROLES: Role[] = ['super_admin', 'ops_manager', 'sales', 'technical', 'warehouse', 'finance', 'support', 'content'];

export function isStaff(role?: Role | null): boolean {
  return !!role && role !== 'buyer';
}

export function roleHome(role: Role | undefined | null): string {
  if (!role) return '/login';
  if (role === 'buyer') return '/app';
  return staffHome(role);
}

/** Which ops landing page each role should open first. */
export function staffHome(role: Role): string {
  switch (role) {
    case 'warehouse':
      return '/ops/stock';
    case 'finance':
      return '/ops/finance';
    case 'technical':
      return '/ops/rfq';
    case 'support':
      return '/ops/support';
    case 'content':
      return '/ops/content';
    default:
      return '/ops';
  }
}

/**
 * The capability each operations desk requires, keyed by its route prefix. Both the sidebar
 * and OpsGate read this map, so a desk cannot be hidden from a role in the menu and still
 * open by URL. Detail routes inherit the entry of the desk they live under.
 */
export const OPS_PAGE_CAPS: Record<string, Capability> = {
  '/ops': 'analytics.view',
  '/ops/rfq': 'rfq.view',
  '/ops/orders': 'order.view',
  '/ops/products': 'catalog.view',
  '/ops/stock': 'stock.view',
  '/ops/customers': 'customer.view',
  '/ops/crm': 'customer.view',
  '/ops/finance': 'invoice.view',
  '/ops/support': 'ticket.view',
  '/ops/content': 'content.view',
  '/ops/analytics': 'analytics.view',
  '/ops/automation': 'automation.view',
  '/ops/ai': 'ai.control',
  '/ops/team': 'team.manage',
  '/ops/audit': 'audit.view',
  '/ops/settings': 'settings.view',
  '/ops/theme': 'settings.view'
};

/** Capability required by an /ops path; detail routes inherit the capability of their desk. */
export function opsCap(path: string): Capability | undefined {
  const parts = path.split('/');
  if (parts[1] !== 'ops') return undefined;
  return OPS_PAGE_CAPS[parts[2] ? `/ops/${parts[2]}` : '/ops'];
}

/* ── Pricing ────────────────────────────────────────────────────────── */

export const VAT_RATE = 0.1;
export const FREE_SHIPPING_FROM = 20_000_000;
export const SHIPPING_FLAT = 1_850_000;

export function lineTotal(l: OrderLine): number {
  return Math.round(l.qty * l.unitPrice * (1 - l.discountPct / 100));
}

export function cartTotals(lines: OrderLine[]) {
  const subtotal = lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
  const discount = Math.round(lines.reduce((s, l) => s + (l.qty * l.unitPrice * l.discountPct) / 100, 0));
  const net = subtotal - discount;
  const shipping = net >= FREE_SHIPPING_FROM ? 0 : lines.length ? SHIPPING_FLAT : 0;
  const vat = Math.round(net * VAT_RATE);
  return { subtotal, discount, net, shipping, vat, total: Math.round(net + shipping + vat) };
}

/** Volume discount ladder from the sales rulebook (knowledge doc kd-2). */
export function volumeDiscountPct(qty: number): number {
  if (qty >= 500) return 8;
  if (qty >= 300) return 5;
  if (qty >= 100) return 3;
  return 0;
}

export function isQuoteOnly(p: Product): boolean {
  return p.price === 0;
}

/* ── Estimator ──────────────────────────────────────────────────────── */

/**
 * Jack count estimate: each jack covers spacing² square metres of slab; the
 * grand total is rounded up to the next ten because that is how the warehouse
 * picks and ships them.
 */
export function estimateJacks(input: EstimateInput): EstimateResult {
  const area = Math.max(1, input.areaM2 || 0);
  const spacing = Math.max(40, Math.min(150, input.spacingCm || 80));
  const floors = Math.max(1, input.floors || 1);
  const perFloor = Math.ceil(area / ((spacing / 100) * (spacing / 100)));
  const total = Math.ceil((perFloor * floors) / 10) * 10;

  const load = Math.max(0.4, input.slabLoadTons || 1);
  const loadPerJackTons = Number((load * (spacing / 100) ** 2).toFixed(2));
  const height = Number(input.jackHeightCm) || 0;

  const candidates = PRODUCTS.filter((p) => p.catId === 0 && p.active);
  const capable = candidates
    .filter((p) => {
      const rated = parseSpecNumber(p.loadTons);
      return Number.isFinite(rated) && rated >= loadPerJackTons;
    })
    // A zero price means "on request", not "free", so it ranks last.
    .sort((a, b) => (a.price || Number.MAX_SAFE_INTEGER) - (b.price || Number.MAX_SAFE_INTEGER));
  // Prefer a model that also reaches the requested working height; "قابل تنظیم" and
  // similar notes carry no number, so they stay eligible rather than disqualifying themselves.
  const recommended =
    capable.find((p) => {
      const reach = parseSpecNumber(p.maxHeightCm);
      return !Number.isFinite(reach) || reach >= height;
    }) ?? capable[0] ?? null;
  const alternatives = capable.filter((p) => p !== recommended).slice(0, 2).map((p) => p.code);

  const reach = parseSpecNumber(recommended?.maxHeightCm);
  const heightOk = !recommended || !height || !Number.isFinite(reach) || reach >= height;

  return {
    perFloor,
    total,
    roundTo: 10,
    loadPerJackTons,
    safe: !!recommended && heightOk,
    recommendedCode: recommended?.code ?? '—',
    alternatives,
    note: recommended
      ? `با فاصلهٔ ${spacing} سانتی‌متر، هر جک حدود ${loadPerJackTons} تن بار دریافت می‌کند. مدل ${recommended.code} با بار مجاز ${recommended.loadTons} تن پیشنهاد می‌شود.`
      : `در بازهٔ موجود، مدلی که بار ${loadPerJackTons} تن را تحمل کند پیدا نشد؛ استعلام فنی ثبت کنید.`,
    formworkM2: Math.round(area * floors),
    soldiers: Math.ceil((area * floors) / 6)
  };
}

/* ── Selectors ──────────────────────────────────────────────────────── */

export function currentUser(db: MaharDatabase): User | null {
  return db.users.find((u) => u.id === db.currentUserId) ?? null;
}

export function userById(db: MaharDatabase, id: string | undefined | null): User | undefined {
  return db.users.find((u) => u.id === id);
}

export function companyById(db: MaharDatabase, id: string | undefined | null): Company | undefined {
  return db.companies.find((c) => c.id === id);
}

export function companyOfUser(db: MaharDatabase, userId: string | null): Company | undefined {
  const u = userById(db, userId ?? undefined);
  return u?.companyId ? companyById(db, u.companyId) : undefined;
}

export function productByCode(db: MaharDatabase, code: string): Product | undefined {
  return db.products.find((p) => p.code === code);
}

export function activeProducts(db: MaharDatabase): Product[] {
  return db.products.filter((p) => p.active);
}

export function categoryById(db: MaharDatabase, id: number): Category | undefined {
  return db.categories.find((c) => c.id === id);
}

export function cartOf(db: MaharDatabase, userId: string | null): CartItem[] {
  return userId ? db.carts[userId] ?? [] : [];
}

export function cartLines(db: MaharDatabase, userId: string | null): OrderLine[] {
  return cartOf(db, userId).flatMap((i) => {
    const p = productByCode(db, i.code);
    if (!p) return [];
    return [{ code: p.code, nameFa: p.nameFa, qty: i.qty, unit: p.unit, unitPrice: p.price, discountPct: volumeDiscountPct(i.qty) }];
  });
}

export function compareOf(db: MaharDatabase, userId: string | null): Product[] {
  const codes = userId ? db.compare[userId] ?? [] : [];
  return codes.flatMap((c) => {
    const p = productByCode(db, c);
    return p ? [p] : [];
  });
}

export function favouritesOf(db: MaharDatabase, userId: string | null): Product[] {
  const codes = userId ? db.favourites[userId] ?? [] : [];
  return codes.flatMap((c) => {
    const p = productByCode(db, c);
    return p ? [p] : [];
  });
}

export function ordersOfCompany(db: MaharDatabase, companyId?: string): Order[] {
  return db.orders.filter((o) => (companyId ? o.companyId === companyId : true));
}

export function rfqsOfCompany(db: MaharDatabase, companyId?: string): Rfq[] {
  return db.rfqs.filter((r) => (companyId ? r.companyId === companyId : true));
}

export function addressesOf(db: MaharDatabase, companyId?: string) {
  return db.addresses.filter((a) => (companyId ? a.companyId === companyId : false));
}

export function ticketsOfCompany(db: MaharDatabase, companyId?: string): Ticket[] {
  if (!companyId) return [];
  return db.tickets
    .filter((t) => t.companyId === companyId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function openTickets(db: MaharDatabase): Ticket[] {
  return db.tickets.filter((t) => t.status === 'open' || t.status === 'pending');
}

export function lowStock(db: MaharDatabase): Product[] {
  return db.products.filter((p) => p.active && p.minStock > 0 && p.stockQty - p.reservedQty < p.minStock);
}

export function pendingRfqs(db: MaharDatabase): Rfq[] {
  return db.rfqs.filter((r) => r.status === 'new' || r.status === 'review');
}

/** Headline numbers for the buyer dashboard — the four cards the kit shows. */
export function buyerKpis(db: MaharDatabase, userId: string | null) {
  const company = companyOfUser(db, userId);
  const orders = company ? ordersOfCompany(db, company.id) : [];
  const rfqs = company ? rfqsOfCompany(db, company.id) : [];
  const openOrders = orders.filter((o) => !['delivered', 'cancelled'].includes(o.status));
  const openRfqs = rfqs.filter((r) => !['closed', 'rejected', 'ordered'].includes(r.status));
  const inTransit = orders.filter((o) => o.status === 'shipped');
  const spend = orders.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.total, 0);
  return {
    company,
    openOrders: openOrders.length,
    openRfqs: openRfqs.length,
    inTransit: inTransit.length,
    spend,
    creditAvailable: company ? company.creditLimit - company.creditUsed : 0,
    creditUsed: company?.creditUsed ?? 0,
    creditLimit: company?.creditLimit ?? 0,
    cartCount: cartOf(db, userId).reduce((s, i) => s + i.qty, 0)
  };
}

export function opsKpis(db: MaharDatabase) {
  const orders = db.orders;
  const revenue = orders.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.total, 0);
  const openOrders = orders.filter((o) => !['delivered', 'cancelled'].includes(o.status));
  const awaitingTriage = db.rfqs.filter((r) => r.status === 'new');
  const inReview = db.rfqs.filter((r) => r.status === 'review');
  const quoted = db.rfqs.filter((r) => r.status === 'quoted');
  const won = db.rfqs.filter((r) => r.status === 'accepted' || r.status === 'ordered');
  const tickets = openTickets(db).length;
  const stockAlerts = lowStock(db).length;
  const creditOut = db.companies.reduce((s, c) => s + c.creditUsed, 0);
  const conversion = db.rfqs.length ? Math.round((won.length / db.rfqs.length) * 100) : 0;
  return {
    revenue,
    orderCount: orders.length,
    openOrders: openOrders.length,
    awaitingTriage: awaitingTriage.length,
    inReview: inReview.length,
    quoted: quoted.length,
    conversion,
    tickets,
    stockAlerts,
    creditOut,
    avgResponseHours: 6.2,
    companies: db.companies.length,
    products: activeProducts(db).length
  };
}

/** Filter + sort engine for the catalog page (single-select semantics per family). */
export function filterProducts(
  list: Product[],
  opts: { catId?: number | null; q?: string; status?: string | null; sort?: string; maxPrice?: number | null }
): Product[] {
  const norm = (s: string) => s.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ').trim().toLowerCase();
  const q = norm(opts.q ?? '');
  let out = list.filter((p) => {
    if (!p.active) return false;
    if (opts.catId !== null && opts.catId !== undefined && p.catId !== opts.catId) return false;
    if (opts.status && opts.status !== 'all' && p.status !== opts.status) return false;
    if (opts.maxPrice != null && opts.maxPrice > 0 && p.price > opts.maxPrice) return false;
    if (q) {
      const hay = norm(`${p.code} ${p.nameFa} ${p.family} ${p.blurb} ${p.tags.join(' ')}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  switch (opts.sort) {
    case 'price-asc':
      out = [...out].sort((a, b) => (a.price || Infinity) - (b.price || Infinity));
      break;
    case 'price-desc':
      out = [...out].sort((a, b) => b.price - a.price);
      break;
    case 'name':
      out = [...out].sort((a, b) => a.nameFa.localeCompare(b.nameFa, 'fa'));
      break;
    case 'stock':
      out = [...out].sort((a, b) => b.stockQty - b.reservedQty - (a.stockQty - a.reservedQty));
      break;
    case 'featured':
    default:
      out = [...out].sort((a, b) => Number(b.featured) - Number(a.featured));
  }
  return out;
}

export function stockState(p: Product): { tone: 'ok' | 'warn' | 'danger'; label: string } {
  const free = p.stockQty - p.reservedQty;
  if (p.status === 'custom') return { tone: 'warn', label: 'ساخت سفارشی' };
  if (free <= 0) return { tone: 'danger', label: 'ناموجود' };
  if (p.minStock > 0 && free < p.minStock) return { tone: 'warn', label: 'موجودی محدود' };
  return { tone: 'ok', label: 'موجود در انبار' };
}

export const INVOICE_STATUSES: InvoiceStatus[] = ['proforma', 'issued', 'paid', 'overdue', 'cancelled'];

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, [string, string]> = {
  proforma: ['پیش‌فاکتور', 'Proforma'],
  issued: ['صادر شده', 'Issued'],
  paid: ['تسویه شده', 'Settled'],
  overdue: ['معوق', 'Overdue'],
  cancelled: ['لغو شده', 'Cancelled']
};

/** Seed data rarely flags 'overdue' itself, so lateness is also derived from dueAt. */
export function isLateInvoice(i: Invoice): boolean {
  if (i.status === 'overdue') return true;
  if (i.status !== 'issued') return false;
  const due = new Date(i.dueAt).getTime();
  return Number.isFinite(due) && due < Date.now();
}

/** A receivable is a formal invoice that is neither settled nor cancelled. */
export function openReceivables(list: Invoice[]): Invoice[] {
  return list.filter((i) => i.status === 'issued' || i.status === 'overdue');
}

/** Unsettled but still inside the payment window. */
export function isOpenInvoice(i: Invoice): boolean {
  return (i.status === 'issued' || i.status === 'overdue') && !i.paymentRef.length;
}

export function invoiceTone(i: Invoice): 'primary' | 'steel' | 'warning' | 'danger' | 'muted' {
  if (i.status === 'paid') return 'primary';
  if (isLateInvoice(i)) return 'danger';
  if (i.status === 'proforma') return 'steel';
  if (i.status === 'cancelled') return 'muted';
  return 'warning';
}

export function rfqProgressFor(status: Rfq['status']): number {
  return { new: 10, review: 55, quoted: 80, accepted: 92, ordered: 100, closed: 100, rejected: 100 }[status];
}

export function orderProgressFor(status: Order['status']): { step: number; total: number } {
  const flow = ['pending', 'confirmed', 'picking', 'loading', 'shipped', 'delivered'];
  const i = flow.indexOf(status);
  return { step: i < 0 ? 0 : i + 1, total: flow.length };
}

export const CATEGORY_OPTIONS = CATEGORIES.map((c) => ({ value: c.id, label: c.nameFa }));
