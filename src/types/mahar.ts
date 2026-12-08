/**
 * MAHAR — domain types.
 * MAHAR is a Persian RTL B2B marketplace for construction formwork supply:
 * ceiling jacks, concrete formwork, scaffolding, levelers, fittings and soldiers.
 * Everything in this file describes that business and nothing else.
 */

/* ── Access control ─────────────────────────────────────────────────── */

export type Role =
  | 'super_admin'
  | 'ops_manager'
  | 'sales'
  | 'technical'
  | 'warehouse'
  | 'finance'
  | 'support'
  | 'content'
  | 'buyer';

export type Capability =
  | 'catalog.view'
  | 'catalog.edit'
  | 'stock.view'
  | 'stock.adjust'
  | 'rfq.view'
  | 'rfq.triage'
  | 'rfq.quote'
  | 'order.view'
  | 'order.advance'
  | 'order.cancel'
  | 'invoice.view'
  | 'invoice.issue'
  | 'credit.manage'
  | 'customer.view'
  | 'customer.edit'
  | 'ticket.view'
  | 'ticket.reply'
  | 'content.view'
  | 'content.edit'
  | 'analytics.view'
  | 'automation.view'
  | 'automation.run'
  | 'ai.control'
  | 'settings.view'
  | 'settings.edit'
  | 'audit.view'
  | 'team.manage';

export interface User {
  id: string;
  nameFa: string;
  nameEn: string;
  email: string;
  phone: string;
  role: Role;
  companyId?: string;
  titleFa: string;
  titleEn: string;
  joinedAt: string;
  lastActiveAt: string;
  status: 'active' | 'invited' | 'suspended';
  avatarSeed: string;
}

/* ── Catalog ────────────────────────────────────────────────────────── */

export type ProductStatus = 'ok' | 'info' | 'warn' | 'custom';

export type ProductUnit = 'عدد' | 'ست' | 'مترمربع' | 'شاخه' | 'جفت' | 'کیلوگرم' | 'بسته';

export interface Spec {
  label: string;
  value: string;
}

export interface Product {
  code: string;
  family: string;
  nameFa: string;
  nameEn: string;
  catId: number;
  status: ProductStatus;
  /** 0 means price-on-request — the MAHAR rule for custom and made-to-order lines. */
  price: number;
  unit: ProductUnit;
  weightKg: string;
  maxHeightCm: string;
  loadTons: string;
  blurb: string;
  specs: Spec[];
  art: string;
  featured: boolean;
  moq: number;
  leadDays: number;
  stockQty: number;
  reservedQty: number;
  minStock: number;
  warehouse: string;
  unitCost: number;
  tags: string[];
  updatedAt: string;
  active: boolean;
}

export interface Category {
  id: number;
  code: string;
  nameFa: string;
  nameEn: string;
  note: string;
  order: number;
  hero: string;
}

/* ── Customers (companies) ──────────────────────────────────────────── */

export type CompanyTier = 'bronze' | 'silver' | 'gold' | 'strategic';

export interface Company {
  id: string;
  name: string;
  taxId: string;
  city: string;
  phone: string;
  email: string;
  contactName: string;
  contactRole: string;
  tier: CompanyTier;
  since: string;
  creditLimit: number;
  creditUsed: number;
  creditExpiresAt: string;
  paymentTermsDays: number;
  notes: string;
  activeOrders: number;
  lifetimeValue: number;
  managerId: string;
}

export interface Address {
  id: string;
  companyId: string;
  label: string;
  city: string;
  street: string;
  receiver: string;
  receiverPhone: string;
  postalCode: string;
  notes: string;
  isDefault: boolean;
}

/* ── Cart, compare, favourites ──────────────────────────────────────── */

export interface CartItem {
  code: string;
  qty: number;
  addedAt: string;
  note: string;
}

/* ── RFQ (استعلام) ──────────────────────────────────────────────────── */

export type RfqStatus = 'new' | 'review' | 'quoted' | 'accepted' | 'ordered' | 'closed' | 'rejected';

export interface RfqItem {
  code: string;
  qty: number;
  note: string;
}

export interface RfqTimelineEntry {
  at: string;
  actorId: string;
  label: string;
  detail: string;
  state: 'done' | 'current' | 'todo';
}

export interface RfqQuoteLine {
  code: string;
  qty: number;
  unitPrice: number;
  discountPct: number;
}

export interface Rfq {
  id: string;
  companyId: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  projectName: string;
  projectType: string;
  city: string;
  stage: string;
  areaM2: number;
  floors: number;
  brief: string;
  items: RfqItem[];
  itemNote: string;
  delivery: string;
  when: string;
  ref: string;
  address: string;
  attachment: string;
  status: RfqStatus;
  progress: number;
  assignedTo: string;
  quote: {
    lines: RfqQuoteLine[];
    shipping: number;
    validUntil: string;
    note: string;
    creditUsable: boolean;
  } | null;
  timeline: RfqTimelineEntry[];
  priority: 'normal' | 'urgent';
}

/* ── Orders ─────────────────────────────────────────────────────────── */

export type OrderStatus =
  | 'draft'
  | 'pending'
  | 'confirmed'
  | 'picking'
  | 'loading'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export interface OrderLine {
  code: string;
  nameFa: string;
  qty: number;
  unit: ProductUnit;
  unitPrice: number;
  discountPct: number;
}

export interface OrderEvent {
  at: string;
  status: OrderStatus;
  actor: string;
  note: string;
}

export interface Order {
  id: string;
  companyId: string;
  ownerId: string;
  createdAt: string;
  status: OrderStatus;
  lines: OrderLine[];
  subtotal: number;
  discount: number;
  shipping: number;
  vat: number;
  total: number;
  source: 'catalog' | 'rfq' | 'sales';
  rfqId?: string;
  invoiceId?: string;
  deliveryDate: string;
  addressId: string;
  trackingCode: string;
  carrier: string;
  note: string;
  events: OrderEvent[];
  paidWithCredit: boolean;
}

/* ── Invoices & credit ──────────────────────────────────────────────── */

export type InvoiceStatus = 'proforma' | 'issued' | 'paid' | 'overdue' | 'cancelled';

export interface Invoice {
  id: string;
  orderId: string;
  companyId: string;
  issuedAt: string;
  dueAt: string;
  lines: OrderLine[];
  subtotal: number;
  discount: number;
  shipping: number;
  vat: number;
  total: number;
  vatRate: number;
  status: InvoiceStatus;
  paymentRef: string;
  note: string;
}

export type CreditKind = 'limit' | 'usage' | 'release' | 'expiry' | 'adjust';

export interface CreditEntry {
  id: string;
  companyId: string;
  at: string;
  kind: CreditKind;
  amount: number;
  balanceAfter: number;
  note: string;
  actorId: string;
}

/* ── Support ────────────────────────────────────────────────────────── */

export interface TicketMessage {
  at: string;
  from: 'customer' | 'staff';
  authorId: string;
  body: string;
}

export interface Ticket {
  id: string;
  companyId: string;
  ownerId: string;
  subject: string;
  category: 'technical' | 'delivery' | 'invoice' | 'credit' | 'other';
  priority: 'low' | 'normal' | 'high';
  status: 'open' | 'pending' | 'answered' | 'closed';
  orderId?: string;
  createdAt: string;
  updatedAt: string;
  assignedTo: string;
  messages: TicketMessage[];
  satisfaction: number | null;
}

/* ── Content ────────────────────────────────────────────────────────── */

export interface GuideBlock {
  kind: 'p' | 'h' | 'list' | 'note' | 'table';
  text?: string;
  items?: string[];
  head?: string[];
  rows?: string[][];
}

export interface GuideArticle {
  slug: string;
  title: string;
  excerpt: string;
  category: 'select' | 'calc' | 'safety' | 'logistics' | 'news';
  readMinutes: number;
  tags: string[];
  publishedAt: string;
  authorId: string;
  status: 'published' | 'draft';
  views: number;
  blocks: GuideBlock[];
  faq?: { q: string; a: string }[];
}

export interface Lead {
  id: string;
  createdAt: string;
  name: string;
  company: string;
  phone: string;
  city: string;
  topic: string;
  message: string;
  source: 'contact' | 'rfq' | 'landing' | 'callback';
  status: 'new' | 'called' | 'qualified' | 'lost';
  owner: string;
}

/* ── Estimator ──────────────────────────────────────────────────────── */

export interface EstimateInput {
  areaM2: number;
  spacingCm: number;
  floors: number;
  jackHeightCm: number;
  slabLoadTons: number;
}

export interface EstimateResult {
  perFloor: number;
  total: number;
  roundTo: number;
  loadPerJackTons: number;
  safe: boolean;
  recommendedCode: string;
  alternatives: string[];
  note: string;
  formworkM2: number;
  soldiers: number;
}

/* ── Platform plumbing ──────────────────────────────────────────────── */

export interface PlatformNotification {
  id: string;
  userId: string;
  kind: 'rfq' | 'order' | 'invoice' | 'stock' | 'credit' | 'ticket' | 'content' | 'system';
  titleFa: string;
  bodyFa: string;
  at: string;
  read: boolean;
  link: string;
  tone: 'info' | 'success' | 'warning' | 'danger';
}

export interface AuditLog {
  id: string;
  at: string;
  actorId: string;
  action: string;
  entity: string;
  entityId: string;
  detail: string;
}

export interface AutomationLog {
  id: string;
  at: string;
  workflow: string;
  slug: string;
  status: 'success' | 'failed' | 'skipped';
  durationMs: number;
  items: number;
  detail: string;
}

export interface AiUsageLog {
  id: string;
  at: string;
  agent: string;
  tokens: number;
  latencyMs: number;
  outcome: 'ok' | 'fallback' | 'error';
}

export interface KnowledgeDoc {
  id: string;
  title: string;
  body: string;
  tags: string[];
  updatedAt: string;
  source: string;
  hits: number;
}

export interface AiAgent {
  id: string;
  nameFa: string;
  nameEn: string;
  purpose: string;
  systemPrompt: string;
  model: string;
  temperature: number;
  tools: string[];
  active: boolean;
  promptVersion: number;
  lastRunAt: string;
  runs: number;
}

export interface ThemeSettings {
  mode: 'dark' | 'light';
  updatedAt: string;
}

export interface PlatformSettings {
  brandNameFa: string;
  brandNameEn: string;
  taglineFa: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  workingHours: string;
  vatRate: number;
  freeShippingFrom: number;
  shippingFlat: number;
  creditDefault: number;
  quoteValidDays: number;
  responseSlaHours: number;
  minOrderAmount: number;
  instagram: string;
  linkedin: string;
  taxId: string;
  maintenanceMode: boolean;
  announcementFa: string;
}

/* ── The persisted database ─────────────────────────────────────────── */

export interface MaharDatabase {
  users: User[];
  companies: Company[];
  categories: Category[];
  products: Product[];
  addresses: Address[];
  carts: Record<string, CartItem[]>;
  compare: Record<string, string[]>;
  favourites: Record<string, string[]>;
  rfqs: Rfq[];
  orders: Order[];
  invoices: Invoice[];
  creditEntries: CreditEntry[];
  tickets: Ticket[];
  guides: GuideArticle[];
  leads: Lead[];
  notifications: PlatformNotification[];
  auditLogs: AuditLog[];
  automationLogs: AutomationLog[];
  aiUsage: AiUsageLog[];
  knowledge: KnowledgeDoc[];
  agents: AiAgent[];
  promptVersions: Record<string, { version: number; prompt: string; at: string }[]>;
  theme: ThemeSettings;
  settings: PlatformSettings;
  currentUserId: string | null;
}
