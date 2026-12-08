import { beforeEach, describe, expect, it } from 'vitest';
import { cartTotals, FREE_SHIPPING_FROM, SHIPPING_FLAT, VAT_RATE, volumeDiscountPct } from '@/lib/mahar';

/** The store persists through localStorage, which Node does not provide. */
if (typeof globalThis.localStorage === 'undefined') {
  const mem = new Map<string, string>();
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
    clear: () => mem.clear()
  };
}

const { useMahar } = await import('@/stores/mahar');
const { cartLines, currentUser } = await import('@/lib/mahar');

/** J-01 seeds at 1,850,000 تومان per عدد; J-03 is price-on-request (0). */
const JACK = 'J-01';
const ON_REQUEST = 'J-03';

const line = (qty: number, unitPrice: number, discountPct = 0) => ({
  code: JACK,
  nameFa: '',
  qty,
  unit: 'عدد' as const,
  unitPrice,
  discountPct
});

describe('cartTotals', () => {
  it('is all zeroes for an empty cart, with no shipping charged', () => {
    expect(cartTotals([])).toEqual({ subtotal: 0, discount: 0, net: 0, shipping: 0, vat: 0, total: 0 });
  });

  it('adds the flat freight below the free-shipping line', () => {
    const net = FREE_SHIPPING_FROM - 1;
    const t = cartTotals([line(1, net)]);
    expect(t.shipping).toBe(SHIPPING_FLAT);
    expect(t.vat).toBe(Math.round(net * VAT_RATE));
    expect(t.total).toBe(net + SHIPPING_FLAT + t.vat);
  });

  it('drops freight at exactly the published threshold', () => {
    const t = cartTotals([line(1, FREE_SHIPPING_FROM)]);
    expect(t.shipping).toBe(0);
    expect(t.total).toBe(FREE_SHIPPING_FROM + Math.round(FREE_SHIPPING_FROM * VAT_RATE));
  });

  it('taxes the discounted amount, never the gross', () => {
    const t = cartTotals([line(100, 1_000_000, 10)]);
    expect(t.subtotal).toBe(100_000_000);
    expect(t.discount).toBe(10_000_000);
    expect(t.net).toBe(90_000_000);
    expect(t.vat).toBe(9_000_000);
  });
});

/**
 * The cart → order → warehouse → delivery chain is the operational spine of the
 * marketplace, so stock reservation, consumption and release are asserted here
 * against the live store rather than only in the browser.
 */
describe('store order flow', () => {
  beforeEach(() => {
    useMahar.getState().resetDemo();
    useMahar.getState().loginAs('u-b1');
  });

  it('seeds a buyer with a company behind the session', () => {
    const user = currentUser(useMahar.getState());
    expect(user?.role).toBe('buyer');
    expect(user?.companyId).toBe('c-ajsa');
  });

  it('ignores cart writes for an anonymous visitor instead of corrupting state', () => {
    useMahar.getState().logout();
    useMahar.getState().addToCart(JACK, 10);
    const s = useMahar.getState();
    expect(Object.values(s.carts).flat().some((i) => i.code === JACK && i.qty === 10)).toBe(false);
  });

  it('applies the volume ladder to cart lines', () => {
    useMahar.getState().addToCart(JACK, 120);
    const [first] = cartLines(useMahar.getState(), 'u-b1');
    expect(first.discountPct).toBe(volumeDiscountPct(120));
    expect(first.unitPrice).toBe(1_850_000);
  });

  it('merges repeated adds of one code and clamps quantity at one', () => {
    useMahar.getState().addToCart(JACK, 40);
    useMahar.getState().addToCart(JACK, 60);
    const cart = useMahar.getState().carts['u-b1'];
    expect(cart).toHaveLength(1);
    expect(cart[0].qty).toBe(100);
    useMahar.getState().setCartQty(JACK, 0);
    expect(useMahar.getState().carts['u-b1'][0].qty).toBe(1);
  });

  it('turns the cart into a pending order, clears the cart, and books the company', () => {
    useMahar.getState().addToCart(JACK, 120);
    const before = useMahar.getState().companies.find((c) => c.id === 'c-ajsa')!;
    const order = useMahar.getState().placeOrderFromCart({
      addressId: 'ad-1',
      deliveryDate: '2026-12-20',
      note: 'تحویل در کارگاه',
      paidWithCredit: false
    });
    expect(order).not.toBeNull();
    const s = useMahar.getState();
    const net = order!.subtotal - order!.discount;
    expect(order!.status).toBe('pending');
    expect(order!.subtotal).toBe(120 * 1_850_000);
    expect(order!.discount).toBe(Math.round(120 * 1_850_000 * 0.03));
    expect(order!.shipping).toBe(0);
    expect(order!.vat).toBe(Math.round(net * VAT_RATE));
    expect(order!.total).toBe(net + order!.vat);
    expect(order!.source).toBe('catalog');
    expect(s.carts['u-b1']).toHaveLength(0);
    expect(s.companies.find((c) => c.id === 'c-ajsa')!.activeOrders).toBe(before.activeOrders + 1);
    expect(s.notifications.some((n) => n.titleFa.includes(order!.id))).toBe(true);
    expect(s.auditLogs.some((a) => a.action === 'order.create' && a.entityId === order!.id)).toBe(true);
  });

  it('keeps price-on-request lines out of a cart order', () => {
    useMahar.getState().addToCart(ON_REQUEST, 5);
    const order = useMahar.getState().placeOrderFromCart({
      addressId: 'ad-1',
      deliveryDate: '2026-12-20',
      note: '',
      paidWithCredit: false
    });
    expect(order).toBeNull();
    expect(useMahar.getState().carts['u-b1']).toHaveLength(1);
  });

  it('reserves stock on confirmation, consumes it on delivery, releases it on cancel', () => {
    useMahar.getState().addToCart(JACK, 50);
    const order = useMahar.getState().placeOrderFromCart({
      addressId: 'ad-1',
      deliveryDate: '2026-12-20',
      note: '',
      paidWithCredit: false
    })!;
    const stock = () => useMahar.getState().products.find((p) => p.code === JACK)!;
    const { stockQty, reservedQty } = stock();

    useMahar.getState().setOrderStatus(order.id, 'confirmed');
    expect(stock().reservedQty).toBe(reservedQty + 50);
    expect(stock().stockQty).toBe(stockQty);

    useMahar.getState().setOrderStatus(order.id, 'delivered');
    expect(stock().reservedQty).toBe(reservedQty);
    expect(stock().stockQty).toBe(stockQty - 50);

    useMahar.getState().addToCart(JACK, 20);
    const second = useMahar.getState().placeOrderFromCart({
      addressId: 'ad-1',
      deliveryDate: '2026-12-28',
      note: '',
      paidWithCredit: false
    })!;
    useMahar.getState().setOrderStatus(second.id, 'confirmed');
    expect(stock().reservedQty).toBe(reservedQty + 20);
    useMahar.getState().cancelOrder(second.id, 'انصراف خریدار');
    expect(stock().reservedQty).toBe(reservedQty);
    expect(stock().stockQty).toBe(stockQty - 50);
  });

  it('charges credit when the buyer pays with it and gives it back on cancel', () => {
    useMahar.getState().addToCart(JACK, 120);
    const before = useMahar.getState().companies.find((c) => c.id === 'c-ajsa')!.creditUsed;
    const order = useMahar.getState().placeOrderFromCart({
      addressId: 'ad-1',
      deliveryDate: '2026-12-20',
      note: '',
      paidWithCredit: true
    })!;
    expect(useMahar.getState().companies.find((c) => c.id === 'c-ajsa')!.creditUsed).toBe(before + order.total);
    useMahar.getState().cancelOrder(order.id, 'انصراف');
    expect(useMahar.getState().companies.find((c) => c.id === 'c-ajsa')!.creditUsed).toBe(before);
  });

  it('walks the status ladder once and stops at delivered', () => {
    const seeded = useMahar.getState().orders.find((o) => o.id === 'MK-038') ?? useMahar.getState().orders[0];
    let status = seeded.status;
    for (let i = 0; i < 8; i += 1) {
      const next = useMahar.getState().advanceOrder(seeded.id);
      if (next) status = next.status;
    }
    expect(status).toBe('delivered');
    expect(useMahar.getState().orders.find((o) => o.id === seeded.id)!.status).toBe('delivered');
    expect(useMahar.getState().advanceOrder('MK-nope')).toBeNull();
  });

  it('issues an invoice from an order and links both directions', () => {
    const order = useMahar.getState().orders.find((o) => !o.invoiceId && o.status !== 'cancelled')!;
    const invoice = useMahar.getState().issueInvoice(order.id);
    expect(invoice).not.toBeNull();
    const s = useMahar.getState();
    expect(s.orders.find((o) => o.id === order.id)!.invoiceId).toBe(invoice!.id);
    expect(invoice!.total).toBe(order.total);
    expect(invoice!.status).toBe('issued');
    expect(invoice!.vatRate).toBe(VAT_RATE);
    expect(invoice!.dueAt > invoice!.issuedAt).toBe(true);
  });

  it('caps the compare tray at three products', () => {
    useMahar.getState().loginAs('u-admin');
    const codes = ['J-01', 'J-02', 'J-03', 'F-01'];
    expect(useMahar.getState().toggleCompare(codes[0])).toBe('added');
    expect(useMahar.getState().toggleCompare(codes[1])).toBe('added');
    expect(useMahar.getState().toggleCompare(codes[2])).toBe('added');
    expect(useMahar.getState().toggleCompare(codes[3])).toBe('full');
    expect(useMahar.getState().toggleCompare(codes[0])).toBe('removed');
    expect(useMahar.getState().compare['u-admin']).toEqual([codes[1], codes[2]]);
  });

  it('records RFQ submissions against the buyer company', () => {
    const count = useMahar.getState().rfqs.length;
    const rfq = useMahar.getState().submitRfq({
      projectName: 'پروژهٔ آزمایشی',
      projectType: 'مسکونی',
      city: 'اصفهان',
      stage: 'سفت‌کاری',
      areaM2: 300,
      floors: 2,
      brief: 'تخمین جک سقفی',
      items: [{ code: JACK, qty: 200, note: '' }],
      itemNote: '',
      delivery: 'بار چال',
      when: '2026-12-30',
      ref: 'TEST-1',
      address: 'آدرس کارگاه',
      attachment: '',
      priority: 'normal'
    });
    expect(rfq).not.toBeNull();
    const s = useMahar.getState();
    expect(s.rfqs).toHaveLength(count + 1);
    expect(s.rfqs[0].companyId).toBe('c-ajsa');
    expect(s.rfqs[0].status).toBe('new');
    expect(s.rfqs[0].timeline.every((t) => typeof t.at === 'string')).toBe(true);
    expect(s.notifications.some((n) => n.titleFa.includes(rfq!.id))).toBe(true);
  });
});
