/**
 * MAHAR store — the single persisted source of truth for the marketplace.
 * Keyed `mahar-db`; index.html reads state.theme.mode from it before React boots.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  Address,
  AiAgent,
  AutomationLog,
  CartItem,
  Company,
  CreditKind,
  GuideArticle,
  Invoice,
  Lead,
  MaharDatabase,
  Order,
  OrderLine,
  OrderStatus,
  PlatformNotification,
  PlatformSettings,
  Product,
  ProductStatus,
  Rfq,
  RfqQuoteLine,
  RfqStatus,
  Ticket,
  TicketMessage,
  User
} from '@/types/mahar';
import { buildMaharDatabase } from '@/data/mahar/seed';
import { PRODUCTS } from '@/data/mahar/catalog';
import { cartLines, volumeDiscountPct, VAT_RATE, FREE_SHIPPING_FROM, SHIPPING_FLAT } from '@/lib/mahar';
import { nowIso, uid } from '@/lib/utils';

const PERSIST_KEY = 'mahar-db';
const PERSIST_VERSION = 5;

const seed = (): MaharDatabase => {
  const db = buildMaharDatabase();
  return { ...db, products: db.products.length ? db.products : PRODUCTS.map((p) => ({ ...p })) };
};

const nextCode = (prefix: string, existing: string[], pad: number): string => {
  const max = existing.reduce((m, id) => {
    const n = Number(id.replace(/\D/g, ''));
    return Number.isFinite(n) ? Math.max(m, n) : m;
  }, 0);
  return `${prefix}${String(max + 1).padStart(pad, '0')}`;
};

type Recipients = 'staff' | 'sales' | 'buyer' | 'all';

const staffRecipientIds = (db: MaharDatabase, group: Exclude<Recipients, 'buyer'> = 'staff'): string[] =>
  db.users
    .filter((u) => (group === 'all' ? true : u.role !== 'buyer'))
    .filter((u) => (group === 'sales' ? u.role === 'sales' || u.role === 'ops_manager' || u.role === 'super_admin' : true))
    .map((u) => u.id);

const makeNotification = (
  userId: string,
  kind: PlatformNotification['kind'],
  titleFa: string,
  bodyFa: string,
  link: string,
  tone: PlatformNotification['tone'] = 'info'
): PlatformNotification => ({ id: uid('n'), userId, kind, titleFa, bodyFa, at: nowIso(), read: false, link, tone });

interface MaharStore extends MaharDatabase {
  /* session */
  login: (email: string) => User | null;
  loginAs: (userId: string) => void;
  logout: () => void;
  /* cart */
  addToCart: (code: string, qty?: number) => void;
  setCartQty: (code: string, qty: number) => void;
  setCartNote: (code: string, note: string) => void;
  removeFromCart: (code: string) => void;
  clearCart: () => void;
  /* compare + favourites */
  toggleCompare: (code: string) => 'added' | 'removed' | 'full';
  clearCompare: () => void;
  toggleFavourite: (code: string) => void;
  /* rfq */
  submitRfq: (input: Omit<Rfq, 'id' | 'createdAt' | 'updatedAt' | 'status' | 'progress' | 'assignedTo' | 'quote' | 'timeline' | 'companyId' | 'ownerId'>) => Rfq | null;
  assignRfq: (id: string, userId: string) => void;
  quoteRfq: (id: string, lines: RfqQuoteLine[], validUntil: string, note: string, creditUsable: boolean) => void;
  setRfqStatus: (id: string, status: RfqStatus, note?: string) => void;
  acceptQuote: (id: string) => void;
  /* orders */
  placeOrderFromCart: (input: { addressId: string; deliveryDate: string; note: string; paidWithCredit: boolean }) => Order | null;
  orderFromRfq: (rfqId: string) => Order | null;
  advanceOrder: (id: string, note?: string) => Order | null;
  setOrderStatus: (id: string, status: OrderStatus, note?: string) => void;
  cancelOrder: (id: string, reason: string) => void;
  /* addresses */
  saveAddress: (address: Address) => void;
  removeAddress: (id: string) => void;
  setDefaultAddress: (id: string) => void;
  /* finance */
  issueInvoice: (orderId: string) => Invoice | null;
  payInvoice: (invoiceId: string, ref: string) => void;
  adjustCredit: (companyId: string, kind: CreditKind, amount: number, note: string) => void;
  /* support */
  createTicket: (input: { subject: string; category: Ticket['category']; priority: Ticket['priority']; body: string; orderId?: string }) => Ticket | null;
  replyTicket: (id: string, body: string) => void;
  customerReply: (id: string, body: string) => void;
  setTicketStatus: (id: string, status: Ticket['status']) => void;
  assignTicket: (id: string, userId: string) => void;
  rateTicket: (id: string, score: number) => void;
  /* catalog + stock */
  saveProduct: (p: Product) => void;
  newProductCode: () => string;
  toggleProductActive: (code: string) => void;
  setProductStatus: (code: string, status: ProductStatus) => void;
  adjustStock: (code: string, delta: number, note: string) => void;
  /* content + leads */
  saveGuide: (g: GuideArticle) => void;
  toggleGuideStatus: (slug: string) => void;
  addLead: (input: Omit<Lead, 'id' | 'createdAt' | 'status' | 'owner'>) => void;
  setLeadStatus: (id: string, status: Lead['status'], owner?: string) => void;
  /* platform */
  updateSettings: (patch: Partial<PlatformSettings>) => void;
  setThemeMode: (mode: 'dark' | 'light') => void;
  toggleTheme: () => void;
  saveUser: (u: User) => void;
  setUserStatus: (id: string, status: User['status']) => void;
  grantCreditApproval: (companyId: string) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: (userId: string) => void;
  notify: (group: Recipients, n: Omit<PlatformNotification, 'id' | 'userId' | 'at' | 'read'>) => void;
  logAutomation: (entry: Omit<AutomationLog, 'id' | 'at'>) => void;
  saveAgent: (a: AiAgent) => void;
  toggleAgent: (id: string) => void;
  savePromptVersion: (agentId: string, prompt: string) => void;
  resetDemo: () => void;
}

const emptyPatch = (): Partial<MaharDatabase> => ({});

export const useMahar = create<MaharStore>()(
  persist(
    (set, get) => {
      /** Append an audit row for whoever is acting right now. */
      const act = (action: string, entity: string, entityId: string, detail: string) => {
        const actorId = get().currentUserId ?? 'u-admin';
        set((s) => ({
          auditLogs: [{ id: uid('al'), at: nowIso(), actorId, action, entity, entityId, detail }, ...s.auditLogs].slice(0, 400)
        }));
      };

      const pushNotifications = (userIds: string[], n: Omit<PlatformNotification, 'id' | 'userId' | 'at' | 'read'>) =>
        set((s) => ({
          notifications: [...userIds.map((userId) => makeNotification(userId, n.kind, n.titleFa, n.bodyFa, n.link, n.tone)), ...s.notifications].slice(0, 300)
        }));

      const mutateProduct = (code: string, fn: (p: Product) => Product) =>
        set((s) => ({
          products: s.products.map((p) => (p.code === code ? { ...fn(p), updatedAt: nowIso() } : p))
        }));

      const addOrder = (order: Order) =>
        set((s) => ({
          orders: [order, ...s.orders],
          companies: s.companies.map((c) =>
            c.id === order.companyId
              ? {
                  ...c,
                  activeOrders: c.activeOrders + 1,
                  lifetimeValue: c.lifetimeValue + (order.status === 'cancelled' ? 0 : order.total),
                  creditUsed: order.paidWithCredit ? c.creditUsed + order.total : c.creditUsed
                }
              : c
          )
        }));

      const orderFromLines = (input: {
        companyId: string;
        ownerId: string;
        lines: OrderLine[];
        shipping: number;
        source: Order['source'];
        rfqId?: string;
        addressId: string;
        deliveryDate: string;
        note: string;
        paidWithCredit: boolean;
      }): Order => {
        const subtotal = input.lines.reduce((a, l) => a + l.qty * l.unitPrice, 0);
        const discount = Math.round(input.lines.reduce((a, l) => a + (l.qty * l.unitPrice * l.discountPct) / 100, 0));
        const net = subtotal - discount;
        const vat = Math.round(net * VAT_RATE);
        const id = nextCode('MK-', get().orders.map((o) => o.id), 3);
        return {
          id,
          companyId: input.companyId,
          ownerId: input.ownerId,
          createdAt: nowIso(),
          status: 'pending',
          lines: input.lines,
          subtotal,
          discount,
          shipping: input.shipping,
          vat,
          total: Math.round(net + input.shipping + vat),
          source: input.source,
          rfqId: input.rfqId,
          deliveryDate: input.deliveryDate,
          addressId: input.addressId,
          trackingCode: '',
          carrier: '',
          note: input.note,
          paidWithCredit: input.paidWithCredit,
          events: [{ at: nowIso(), status: 'pending', actor: 'system', note: 'سفارش ثبت و در انتظار تأیید است' }]
        };
      };

      return {
        ...seed(),

        /* ── session ── */
        login: (email) => {
          const user = get().users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase() && u.status !== 'suspended');
          if (!user) return null;
          set((s) => ({
            currentUserId: user.id,
            users: s.users.map((u) => (u.id === user.id ? { ...u, lastActiveAt: nowIso() } : u))
          }));
          act('auth.login', 'user', user.id, user.email);
          return user;
        },
        loginAs: (userId) => {
          set({ currentUserId: userId });
          act('auth.switch', 'user', userId, 'سوییچ نقش');
        },
        logout: () => {
          act('auth.logout', 'user', get().currentUserId ?? '—', 'خروج');
          set({ currentUserId: null });
        },

        /* ── cart ── */
        addToCart: (code, qty = 1) =>
          set((s) => {
            const userId = s.currentUserId;
            if (!userId) return emptyPatch();
            const cart = s.carts[userId] ?? [];
            const hit = cart.find((i) => i.code === code);
            const next: CartItem[] = hit
              ? cart.map((i) => (i.code === code ? { ...i, qty: i.qty + qty } : i))
              : [...cart, { code, qty, addedAt: nowIso(), note: '' }];
            return { carts: { ...s.carts, [userId]: next } };
          }),
        setCartQty: (code, qty) =>
          set((s) => {
            const userId = s.currentUserId;
            if (!userId) return emptyPatch();
            const cart = (s.carts[userId] ?? []).map((i) => (i.code === code ? { ...i, qty: Math.max(1, qty) } : i));
            return { carts: { ...s.carts, [userId]: cart } };
          }),
        setCartNote: (code, note) =>
          set((s) => {
            const userId = s.currentUserId;
            if (!userId) return emptyPatch();
            const cart = (s.carts[userId] ?? []).map((i) => (i.code === code ? { ...i, note } : i));
            return { carts: { ...s.carts, [userId]: cart } };
          }),
        removeFromCart: (code) =>
          set((s) => {
            const userId = s.currentUserId;
            if (!userId) return emptyPatch();
            return { carts: { ...s.carts, [userId]: (s.carts[userId] ?? []).filter((i) => i.code !== code) } };
          }),
        clearCart: () =>
          set((s) => {
            const userId = s.currentUserId;
            if (!userId) return emptyPatch();
            return { carts: { ...s.carts, [userId]: [] } };
          }),

        /* ── compare + favourites ── */
        toggleCompare: (code) => {
          const userId = get().currentUserId;
          if (!userId) return 'removed';
          const list = get().compare[userId] ?? [];
          if (list.includes(code)) {
            set((s) => ({ compare: { ...s.compare, [userId]: list.filter((c) => c !== code) } }));
            return 'removed';
          }
          if (list.length >= 3) return 'full';
          set((s) => ({ compare: { ...s.compare, [userId]: [...list, code] } }));
          return 'added';
        },
        clearCompare: () =>
          set((s) => {
            const userId = s.currentUserId;
            if (!userId) return emptyPatch();
            return { compare: { ...s.compare, [userId]: [] } };
          }),
        toggleFavourite: (code) =>
          set((s) => {
            const userId = s.currentUserId;
            if (!userId) return emptyPatch();
            const list = s.favourites[userId] ?? [];
            return {
              favourites: { ...s.favourites, [userId]: list.includes(code) ? list.filter((c) => c !== code) : [...list, code] }
            };
          }),

        /* ── rfq ── */
        submitRfq: (input) => {
          const s = get();
          const userId = s.currentUserId;
          const user = s.users.find((u) => u.id === userId);
          if (!userId || !user) return null;
          const id = nextCode('RFQ-', s.rfqs.map((r) => r.id), 3);
          const rfq: Rfq = {
            ...input,
            id,
            companyId: user.companyId ?? '',
            ownerId: userId,
            createdAt: nowIso(),
            updatedAt: nowIso(),
            status: 'new',
            progress: 12,
            assignedTo: '',
            quote: null,
            priority: input.priority ?? 'normal',
            timeline: [
              { at: nowIso(), actorId: userId, label: 'استعلام ثبت شد', detail: 'کارشناس فروش حداکثر تا پایان وقت اداری پاسخ می‌دهد.', state: 'current' },
              { at: nowIso(), actorId: userId, label: 'بررسی فنی', detail: 'تطابق بار، ارتفاع و تعداد با موجودی انبار', state: 'todo' },
              { at: nowIso(), actorId: userId, label: 'صدور پیش‌فاکتور', detail: 'قیمت، حمل و مدت اعتبار', state: 'todo' }
            ]
          };
          set((st) => ({ rfqs: [rfq, ...st.rfqs] }));
          get().notify('sales', {
            kind: 'rfq',
            titleFa: `استعلام جدید ${id}`,
            bodyFa: `${user.nameFa} — ${rfq.projectName} (${rfq.city})`,
            link: `/ops/rfq/${id}`,
            tone: 'warning'
          });
          act('rfq.create', 'rfq', id, rfq.projectName);
          return rfq;
        },
        assignRfq: (id, userId) => {
          set((s) => ({
            rfqs: s.rfqs.map((r) =>
              r.id === id
                ? {
                    ...r,
                    assignedTo: userId,
                    status: r.status === 'new' ? 'review' : r.status,
                    progress: Math.max(r.progress, 55),
                    updatedAt: nowIso(),
                    timeline: [
                      { at: nowIso(), actorId: userId, label: 'ارجاع به کارشناس', detail: 'بررسی فنی آغاز شد', state: 'current' },
                      ...r.timeline.map((t) => ({ ...t, state: t.state === 'current' ? ('done' as const) : t.state }))
                    ]
                  }
                : r
            )
          }));
          act('rfq.assign', 'rfq', id, userId);
        },
        quoteRfq: (id, lines, validUntil, note, creditUsable) => {
          set((s) => ({
            rfqs: s.rfqs.map((r) =>
              r.id === id
                ? {
                    ...r,
                    status: 'quoted',
                    progress: 80,
                    updatedAt: nowIso(),
                    quote: { lines, shipping: SHIPPING_FLAT, validUntil, note, creditUsable },
                    timeline: [
                      { at: nowIso(), actorId: s.currentUserId ?? '', label: 'پیش‌فاکتور صادر شد', detail: `اعتبار تا ${validUntil}`, state: 'current' },
                      ...r.timeline.map((t) => ({ ...t, state: t.state === 'current' ? ('done' as const) : t.state }))
                    ]
                  }
                : r
            )
          }));
          const rfq = get().rfqs.find((r) => r.id === id);
          if (rfq) {
            get().notify('buyer', {
              kind: 'rfq',
              titleFa: `پیش‌فاکتور ${id} صادر شد`,
              bodyFa: 'از پنل خریدار قابل مشاهده و قبول است.',
              link: `/app/rfq/${id}`,
              tone: 'success'
            });
          }
          act('rfq.quote', 'rfq', id, `${lines.length} ردیف`);
        },
        setRfqStatus: (id, status) => {
          const progress = { new: 12, review: 55, quoted: 80, accepted: 92, ordered: 100, closed: 100, rejected: 100 }[status];
          set((s) => ({
            rfqs: s.rfqs.map((r) => (r.id === id ? { ...r, status, progress, updatedAt: nowIso() } : r))
          }));
          act('rfq.status', 'rfq', id, status);
        },
        acceptQuote: (id) => {
          set((s) => ({
            rfqs: s.rfqs.map((r) =>
              r.id === id
                ? {
                    ...r,
                    status: 'accepted',
                    progress: 92,
                    updatedAt: nowIso(),
                    timeline: [
                      { at: nowIso(), actorId: s.currentUserId ?? '', label: 'پیش‌فاکتور پذیرفته شد', detail: 'در انتظار تبدیل به سفارش', state: 'current' },
                      ...r.timeline.map((t) => ({ ...t, state: t.state === 'current' ? ('done' as const) : t.state }))
                    ]
                  }
                : r
            )
          }));
          get().notify('sales', {
            kind: 'rfq',
            titleFa: `${id} پذیرفته شد`,
            bodyFa: 'پیش‌فاکتور توسط خریدار قبول شد؛ سفارش را تأیید کنید.',
            link: `/ops/rfq/${id}`,
            tone: 'success'
          });
          act('rfq.accept', 'rfq', id, 'accept quote');
        },

        /* ── orders ── */
        placeOrderFromCart: ({ addressId, deliveryDate, note, paidWithCredit }) => {
          const s = get();
          const userId = s.currentUserId;
          const user = s.users.find((u) => u.id === userId);
          if (!userId || !user) return null;
          const lines = cartLines(s, userId).filter((l) => l.unitPrice > 0);
          if (!lines.length) return null;
          const order = orderFromLines({
            companyId: user.companyId ?? '',
            ownerId: userId,
            lines,
            shipping: 0,
            source: 'catalog',
            addressId,
            deliveryDate,
            note,
            paidWithCredit
          });
          const totals = lines.reduce((a, l) => a + l.qty * l.unitPrice * (1 - l.discountPct / 100), 0);
          order.shipping = totals >= FREE_SHIPPING_FROM ? 0 : SHIPPING_FLAT;
          order.vat = Math.round((totals - 0) * VAT_RATE);
          order.total = Math.round(totals + order.shipping + order.vat);
          addOrder(order);
          set((st) => ({ carts: { ...st.carts, [userId]: [] } }));
          get().notify('staff', {
            kind: 'order',
            titleFa: `سفارش جدید ${order.id}`,
            bodyFa: `${user.nameFa} — ${lines.length} ردیف`,
            link: `/ops/orders/${order.id}`,
            tone: 'info'
          });
          act('order.create', 'order', order.id, `from cart, ${lines.length} lines`);
          return order;
        },
        orderFromRfq: (rfqId) => {
          const s = get();
          const rfq = s.rfqs.find((r) => r.id === rfqId);
          if (!rfq || !rfq.quote) return null;
          const lines: OrderLine[] = rfq.quote.lines.flatMap((q) => {
            const p = s.products.find((x) => x.code === q.code);
            if (!p) return [];
            return [{ code: q.code, nameFa: p.nameFa, qty: q.qty, unit: p.unit, unitPrice: q.unitPrice, discountPct: q.discountPct }];
          });
          const address = s.addresses.find((a) => a.companyId === rfq.companyId && a.isDefault) ?? s.addresses.find((a) => a.companyId === rfq.companyId);
          const order = orderFromLines({
            companyId: rfq.companyId,
            ownerId: rfq.ownerId,
            lines,
            shipping: rfq.quote.shipping,
            source: 'rfq',
            rfqId,
            addressId: address?.id ?? '',
            deliveryDate: rfq.when,
            note: `سفارش از استعلام ${rfq.id}`,
            paidWithCredit: rfq.quote.creditUsable
          });
          addOrder(order);
          set((st) => ({
            rfqs: st.rfqs.map((r) => (r.id === rfqId ? { ...r, status: 'ordered' as RfqStatus, progress: 100, updatedAt: nowIso() } : r))
          }));
          get().notify('buyer', {
            kind: 'order',
            titleFa: `سفارش ${order.id} ساخته شد`,
            bodyFa: `بر پایهٔ پیش‌فاکتور ${rfq.id}. در انتظار تأیید نهایی.`,
            link: `/app/orders/${order.id}`,
            tone: 'success'
          });
          act('order.from_rfq', 'order', order.id, rfqId);
          return order;
        },
        advanceOrder: (id, note) => {
          const flow: OrderStatus[] = ['pending', 'confirmed', 'picking', 'loading', 'shipped', 'delivered'];
          const order = get().orders.find((o) => o.id === id);
          if (!order) return null;
          const i = flow.indexOf(order.status);
          const next = flow[Math.min(flow.length - 1, i + 1)];
          get().setOrderStatus(id, next, note);
          return next === order.status ? null : (get().orders.find((o) => o.id === id) ?? null);
        },
        setOrderStatus: (id, status, note) => {
          set((s) => {
            const order = s.orders.find((o) => o.id === id);
            if (!order) return emptyPatch();
            const trackingCode = status === 'shipped' && !order.trackingCode ? nextCode('TR', [order.trackingCode, ...s.orders.map((o) => o.trackingCode)], 6) : order.trackingCode;
            const carrier = status === 'shipped' && !order.carrier ? 'بار مسطحه — پرند/تهران' : order.carrier;
            const orders = s.orders.map((o) =>
              o.id === id
                ? {
                    ...o,
                    status,
                    trackingCode,
                    carrier,
                    events: [
                      ...o.events,
                      { at: nowIso(), status, actor: s.currentUserId ?? 'system', note: note ?? statusNote(status) }
                    ]
                  }
                : o
            );
            const companies = s.companies.map((c) =>
              c.id === order.companyId
                ? { ...c, activeOrders: Math.max(0, c.activeOrders + (['delivered', 'cancelled'].includes(status) ? -1 : 0)) }
                : c
            );
            let products = s.products;
            if (status === 'confirmed') {
              const need = new Map(order.lines.map((l) => [l.code, l.qty]));
              products = s.products.map((p) => (need.has(p.code) ? { ...p, reservedQty: p.reservedQty + (need.get(p.code) ?? 0) } : p));
            } else if (status === 'delivered') {
              const need = new Map(order.lines.map((l) => [l.code, l.qty]));
              products = s.products.map((p) =>
                need.has(p.code)
                  ? {
                      ...p,
                      reservedQty: Math.max(0, p.reservedQty - (need.get(p.code) ?? 0)),
                      stockQty: Math.max(0, p.stockQty - (need.get(p.code) ?? 0))
                    }
                  : p
              );
            } else if (status === 'cancelled') {
              const back = new Map(order.lines.map((l) => [l.code, l.qty]));
              products = s.products.map((p) => (back.has(p.code) ? { ...p, reservedQty: Math.max(0, p.reservedQty - (back.get(p.code) ?? 0)) } : p));
            }
            return { orders, companies, products };
          });
          act('order.status', 'order', id, status);
        },
        cancelOrder: (id, reason) => {
          const order = get().orders.find((o) => o.id === id);
          get().setOrderStatus(id, 'cancelled', reason);
          if (order?.paidWithCredit) {
            set((s) => ({
              companies: s.companies.map((c) => (c.id === order.companyId ? { ...c, creditUsed: Math.max(0, c.creditUsed - order.total) } : c))
            }));
          }
          get().notify('buyer', {
            kind: 'order',
            titleFa: `سفارش ${id} لغو شد`,
            bodyFa: reason || 'لغو توسط کارشناس فروش',
            link: `/app/orders/${id}`,
            tone: 'danger'
          });
        },

        /* ── addresses ── */
        saveAddress: (address) =>
          set((s) => {
            const exists = s.addresses.some((a) => a.id === address.id);
            let list = exists ? s.addresses.map((a) => (a.id === address.id ? address : a)) : [...s.addresses, address];
            if (address.isDefault) list = list.map((a) => (a.companyId === address.companyId ? { ...a, isDefault: a.id === address.id } : a));
            return { addresses: list };
          }),
        removeAddress: (id) =>
          set((s) => ({
            addresses: s.addresses.filter((a) => a.id !== id),
            auditLogs: [{ id: uid('al'), at: nowIso(), actorId: s.currentUserId ?? '', action: 'address.delete', entity: 'address', entityId: id, detail: '' }, ...s.auditLogs]
          })),
        setDefaultAddress: (id) =>
          set((s) => {
            const target = s.addresses.find((a) => a.id === id);
            if (!target) return emptyPatch();
            return {
              addresses: s.addresses.map((a) =>
                a.companyId === target.companyId ? { ...a, isDefault: a.id === id } : a
              )
            };
          }),

        /* ── finance ── */
        issueInvoice: (orderId) => {
          const s = get();
          const order = s.orders.find((o) => o.id === orderId);
          if (!order) return null;
          const due = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
          const invoice: Invoice = {
            id: nextCode('INV-', s.invoices.map((i) => i.id), 4),
            orderId: order.id,
            companyId: order.companyId,
            issuedAt: nowIso().slice(0, 10),
            dueAt: due,
            lines: order.lines,
            subtotal: order.subtotal,
            discount: order.discount,
            shipping: order.shipping,
            vat: order.vat,
            total: order.total,
            vatRate: VAT_RATE,
            status: 'issued',
            paymentRef: '',
            note: `به استناد سفارش ${order.id}`
          };
          set((st) => ({
            invoices: [invoice, ...st.invoices],
            orders: st.orders.map((o) => (o.id === orderId ? { ...o, invoiceId: invoice.id } : o))
          }));
          get().notify('buyer', {
            kind: 'invoice',
            titleFa: `فاکتور ${invoice.id} صادر شد`,
            bodyFa: `مبلغ ${invoice.total.toLocaleString('fa-IR')} تومان — سررسید ${due}`,
            link: `/app/invoices`,
            tone: 'info'
          });
          act('invoice.issue', 'invoice', invoice.id, orderId);
          return invoice;
        },
        payInvoice: (invoiceId, ref) => {
          set((s) => {
            const invoice = s.invoices.find((i) => i.id === invoiceId);
            if (!invoice) return emptyPatch();
            return {
              invoices: s.invoices.map((i) => (i.id === invoiceId ? { ...i, status: 'paid' as const, paymentRef: ref } : i)),
              creditEntries: [
                {
                  id: uid('ce'),
                  companyId: invoice.companyId,
                  at: nowIso().slice(0, 10),
                  kind: 'release' as CreditKind,
                  amount: invoice.total,
                  balanceAfter: 0,
                  note: `تسویه فاکتور ${invoice.id}`,
                  actorId: s.currentUserId ?? ''
                },
                ...s.creditEntries
              ],
              companies: s.companies.map((c) =>
                c.id === invoice.companyId ? { ...c, creditUsed: Math.max(0, c.creditUsed - invoice.total) } : c
              )
            };
          });
          act('invoice.pay', 'invoice', invoiceId, ref);
        },
        adjustCredit: (companyId, kind, amount, note) =>
          set((s) => {
            const company = s.companies.find((c) => c.id === companyId);
            if (!company) return emptyPatch();
            const creditLimit =
              kind === 'limit' ? amount : kind === 'adjust' ? Math.max(0, company.creditLimit + amount) : company.creditLimit;
            const creditUsed =
              kind === 'usage' ? company.creditUsed + amount : kind === 'release' ? Math.max(0, company.creditUsed - amount) : company.creditUsed;
            const balanceAfter = creditLimit - creditUsed;
            return {
              companies: s.companies.map((c) => (c.id === companyId ? { ...c, creditLimit, creditUsed } : c)),
              creditEntries: [
                { id: uid('ce'), companyId, at: nowIso().slice(0, 10), kind, amount, balanceAfter, note, actorId: s.currentUserId ?? '' },
                ...s.creditEntries
              ]
            };
          }),

        /* ── support ── */
        createTicket: ({ subject, category, priority, body, orderId }) => {
          const s = get();
          const user = s.users.find((u) => u.id === s.currentUserId);
          if (!user) return null;
          const ticket: Ticket = {
            id: nextCode('TK-', s.tickets.map((t) => t.id), 3),
            companyId: user.companyId ?? '',
            ownerId: user.id,
            subject,
            category,
            priority,
            status: 'open',
            orderId,
            createdAt: nowIso(),
            updatedAt: nowIso(),
            assignedTo: '',
            satisfaction: null,
            messages: [{ at: nowIso(), from: 'customer', authorId: user.id, body }]
          };
          set((st) => ({ tickets: [ticket, ...st.tickets] }));
          get().notify('staff', {
            kind: 'ticket',
            titleFa: `تیکت جدید ${ticket.id}`,
            bodyFa: `${subject} — ${user.nameFa}`,
            link: `/ops/support/${ticket.id}`,
            tone: priority === 'high' ? 'danger' : 'info'
          });
          act('ticket.create', 'ticket', ticket.id, subject);
          return ticket;
        },
        replyTicket: (id, body) =>
          set((s) => {
            const msg: TicketMessage = { at: nowIso(), from: 'staff', authorId: s.currentUserId ?? '', body };
            const ticket = s.tickets.find((t) => t.id === id);
            if (ticket) {
              get().notify('buyer', {
                kind: 'ticket',
                titleFa: `پاسخ به تیکت ${id}`,
                bodyFa: body.slice(0, 80),
                link: `/app/support/${id}`,
                tone: 'info'
              });
            }
            return {
              tickets: s.tickets.map((t) =>
                t.id === id ? { ...t, status: 'answered' as const, updatedAt: nowIso(), messages: [...t.messages, msg] } : t
              )
            };
          }),
        customerReply: (id, body) =>
          set((s) => {
            const msg: TicketMessage = { at: nowIso(), from: 'customer', authorId: s.currentUserId ?? '', body };
            return {
              tickets: s.tickets.map((t) => (t.id === id ? { ...t, status: 'open' as const, updatedAt: nowIso(), messages: [...t.messages, msg] } : t))
            };
          }),
        setTicketStatus: (id, status) =>
          set((s) => ({ tickets: s.tickets.map((t) => (t.id === id ? { ...t, status, updatedAt: nowIso() } : t)) })),
        assignTicket: (id, userId) =>
          set((s) => ({ tickets: s.tickets.map((t) => (t.id === id ? { ...t, assignedTo: userId, updatedAt: nowIso() } : t)) })),
        rateTicket: (id, score) =>
          set((s) => ({ tickets: s.tickets.map((t) => (t.id === id ? { ...t, satisfaction: score, status: 'closed' as const } : t)) })),

        /* ── catalog + stock ── */
        saveProduct: (p) =>
          set((s) => {
            const exists = s.products.some((x) => x.code === p.code);
            const next = { ...p, updatedAt: nowIso() };
            return {
              products: exists ? s.products.map((x) => (x.code === p.code ? next : x)) : [next, ...s.products]
            };
          }),
        newProductCode: () => {
          const used = get().products.map((p) => p.code);
          const fam = 'X';
          let n = 1;
          while (used.includes(`${fam}-${String(n).padStart(2, '0')}`)) n += 1;
          return `${fam}-${String(n).padStart(2, '0')}`;
        },
        toggleProductActive: (code) => {
          mutateProduct(code, (p) => ({ ...p, active: !p.active }));
          act('catalog.toggle', 'product', code, 'active');
        },
        setProductStatus: (code, status) => {
          mutateProduct(code, (p) => ({ ...p, status }));
          act('catalog.status', 'product', code, status);
        },
        adjustStock: (code, delta, note) => {
          mutateProduct(code, (p) => ({ ...p, stockQty: Math.max(0, p.stockQty + delta) }));
          const p = get().products.find((x) => x.code === code);
          if (p && delta < 0 && p.stockQty - p.reservedQty < p.minStock) {
            get().notify('staff', {
              kind: 'stock',
              titleFa: `هشدار موجودی ${p.code}`,
              bodyFa: `${p.nameFa} — ${p.stockQty - p.reservedQty} ${p.unit} آزاد (${note})`,
              link: `/ops/stock`,
              tone: 'warning'
            });
          }
          act('stock.adjust', 'product', code, `${delta > 0 ? '+' : ''}${delta} — ${note}`);
        },

        /* ── content + leads ── */
        saveGuide: (g) =>
          set((s) => {
            const exists = s.guides.some((x) => x.slug === g.slug);
            return { guides: exists ? s.guides.map((x) => (x.slug === g.slug ? g : x)) : [g, ...s.guides] };
          }),
        toggleGuideStatus: (slug) =>
          set((s) => ({
            guides: s.guides.map((g) => (g.slug === slug ? { ...g, status: g.status === 'published' ? 'draft' : 'published' } : g))
          })),
        addLead: (input) =>
          set((s) => ({
            leads: [
              { id: nextCode('LD-', s.leads.map((l) => l.id), 3), createdAt: nowIso(), status: 'new', owner: 'u-sales', ...input },
              ...s.leads
            ]
          })),
        setLeadStatus: (id, status, owner) =>
          set((s) => ({ leads: s.leads.map((l) => (l.id === id ? { ...l, status, owner: owner ?? l.owner } : l)) })),

        /* ── platform ── */
        updateSettings: (patch) => {
          set((s) => ({ settings: { ...s.settings, ...patch } }));
          act('settings.update', 'platform', 'settings', Object.keys(patch).join(','));
        },
        setThemeMode: (mode) => set((s) => ({ theme: { ...s.theme, mode, updatedAt: nowIso() } })),
        toggleTheme: () => set((s) => ({ theme: { ...s.theme, mode: s.theme.mode === 'dark' ? 'light' : 'dark', updatedAt: nowIso() } })),
        saveUser: (u) =>
          set((s) => {
            const exists = s.users.some((x) => x.id === u.id);
            return { users: exists ? s.users.map((x) => (x.id === u.id ? u : x)) : [...s.users, u] };
          }),
        setUserStatus: (id, status) =>
          set((s) => ({
            users: s.users.map((u) => (u.id === id ? { ...u, status } : u)),
            ...(status === 'suspended' && s.currentUserId === id ? { currentUserId: null } : {})
          })),
        grantCreditApproval: (companyId) => {
          const c = get().companies.find((x) => x.id === companyId);
          if (!c) return;
          get().adjustCredit(companyId, 'limit', c.creditLimit + 100_000_000, 'افزایش سقف پس از بررسی مالی');
          get().notify('buyer', {
            kind: 'credit',
            titleFa: 'سقف اعتبار شما افزایش یافت',
            bodyFa: `${c.name} — سقف جدید ${c.creditLimit.toLocaleString('fa-IR')} ریال`,
            link: '/app/credit',
            tone: 'success'
          });
        },
        markNotificationRead: (id) =>
          set((s) => ({ notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)) })),
        markAllNotificationsRead: (userId) =>
          set((s) => ({ notifications: s.notifications.map((n) => (n.userId === userId ? { ...n, read: true } : n)) })),
        notify: (group, n) => {
          const s = get();
          const ids = group === 'buyer' ? s.users.filter((u) => u.role === 'buyer').map((u) => u.id) : staffRecipientIds(s, group);
          pushNotifications(ids, n);
        },
        logAutomation: (entry) =>
          set((s) => ({ automationLogs: [{ id: uid('am'), at: nowIso(), ...entry }, ...s.automationLogs].slice(0, 200) })),
        saveAgent: (a) =>
          set((s) => {
            const exists = s.agents.some((x) => x.id === a.id);
            return { agents: exists ? s.agents.map((x) => (x.id === a.id ? a : x)) : [...s.agents, a] };
          }),
        toggleAgent: (id) => set((s) => ({ agents: s.agents.map((a) => (a.id === id ? { ...a, active: !a.active } : a)) })),
        savePromptVersion: (agentId, prompt) =>
          set((s) => {
            const list = s.promptVersions[agentId] ?? [];
            const version = (list[0]?.version ?? 0) + 1;
            return {
              promptVersions: { ...s.promptVersions, [agentId]: [{ version, prompt, at: nowIso() }, ...list] },
              agents: s.agents.map((a) => (a.id === agentId ? { ...a, systemPrompt: prompt, promptVersion: version } : a)),
              auditLogs: [
                { id: uid('al'), at: nowIso(), actorId: s.currentUserId ?? '', action: 'ai.prompt', entity: 'agent', entityId: agentId, detail: `v${version}` },
                ...s.auditLogs
              ]
            };
          }),
        resetDemo: () => set(seed() as MaharStore)
      };
    },
    {
      name: PERSIST_KEY,
      version: PERSIST_VERSION,
      migrate: (persisted) => {
        const p = persisted as MaharDatabase | undefined;
        const looksMahar =
          !!p && Array.isArray(p.products) && Array.isArray(p.rfqs) && !!p.settings && p.settings.brandNameEn === 'MAHAR';
        return (looksMahar ? p : seed()) as MaharStore;
      }
    }
  )
);

const statusNote = (status: OrderStatus): string =>
  ({
    draft: 'پیش‌نویس',
    pending: 'در انتظار تأیید',
    confirmed: 'تأیید شد و به انبار ارجاع گردید',
    picking: 'آماده‌سازی در انبار آغاز شد',
    loading: 'بارگیری خودرو انجام شد',
    shipped: 'حمل آغاز شد',
    delivered: 'تحویل در کارگاه تأیید شد',
    cancelled: 'لغو شد'
  })[status];

export const useSession = () => useMahar((s) => s.currentUserId);
export const useThemeMode = () => useMahar((s) => s.theme.mode);
export const resetMaharDemo = () => useMahar.getState().resetDemo();
export const maharStore = useMahar;
export type { MaharStore, Company, Address };
