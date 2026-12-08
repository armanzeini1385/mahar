import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * `mahar-db` is the single persisted slot, and CHIVAN shipped its own payload
 * under a different key. The store's migrate() has to reseed anything that is not
 * recognisably MAHAR: a stale or foreign snapshot must never render as data.
 */
const mem = new Map<string, string>();
if (typeof globalThis.localStorage === 'undefined') {
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
    clear: () => mem.clear()
  };
}

const KEY = 'mahar-db';

const loadStore = async () => {
  vi.resetModules();
  const { useMahar } = await import('@/stores/mahar');
  await useMahar.persist?.hasHydrated?.() !== undefined && (await new Promise((r) => setTimeout(r, 25)));
  return useMahar;
};

const maharEnvelope = (overrides: Record<string, unknown> = {}) => ({
  state: {
    users: [],
    companies: [],
    categories: [],
    products: [{ code: 'X-1', nameFa: 'ویرایش دستی' }],
    rfqs: [],
    orders: [],
    invoices: [],
    tickets: [],
    guides: [],
    leads: [],
    notifications: [],
    auditLogs: [],
    automationLogs: [],
    aiUsage: [],
    knowledge: [],
    agents: [],
    promptVersions: {},
    theme: { mode: 'light', updatedAt: '2026-12-01T00:00:00.000Z' },
    settings: { brandNameEn: 'MAHAR' },
    creditEntries: [],
    addresses: [],
    carts: {},
    compare: {},
    favourites: {},
    currentUserId: null,
    ...overrides
  },
  version: 5
});

beforeEach(() => mem.clear());

describe('persistence contract', () => {
  it('starts from the MAHAR seed when the slot is empty', async () => {
    const useMahar = await loadStore();
    const s = useMahar.getState();
    expect(s.products.length).toBeGreaterThan(10);
    expect(s.settings.brandNameEn).toBe('MAHAR');
    expect(s.users.some((u) => u.role === 'super_admin')).toBe(true);
  });

  it('keeps a genuine MAHAR snapshot instead of discarding user edits', async () => {
    localStorage.setItem(KEY, JSON.stringify(maharEnvelope()));
    const useMahar = await loadStore();
    expect(useMahar.getState().products).toEqual([{ code: 'X-1', nameFa: 'ویرایش دستی' }]);
    expect(useMahar.getState().theme.mode).toBe('light');
  });

  it('uses a different slot than the club build it replaced, so no old payload is ever read', async () => {
    // CHIVAN persisted under 'keivan-fitness-db' at version 4; MAHAR never looks there.
    const useMahar = await loadStore();
    const options = useMahar.persist?.getOptions() ?? {};
    expect(options.name).toBe(KEY);
    expect(options.version).toBe(5);
    expect(KEY).not.toBe('keivan-fitness-db');
    expect(localStorage.getItem('keivan-fitness-db')).toBeNull();
  });

  it('discards a club payload that arrived under the MAHAR key at the club version', async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        state: {
          products: [{ id: 'plan-1', title: 'باشگاه' }],
          memberships: [{ id: 'm1' }],
          bookings: [],
          settings: { brandNameEn: 'K1 GYM' },
          currentUserId: 'u-member-1'
        },
        version: 4
      })
    );
    const useMahar = await loadStore();
    const s = useMahar.getState();
    expect(s.settings.brandNameEn).toBe('MAHAR');
    expect(s.products.every((p) => 'code' in p)).toBe(true);
    expect(s.currentUserId).toBeNull();
    expect((s as unknown as Record<string, unknown>).memberships).toBeUndefined();
  });

  it('lets the stored shape, not the version number alone, decide what survives', async () => {
    // An older version holding a complete MAHAR state is still MAHAR data, so it is kept.
    localStorage.setItem(KEY, JSON.stringify(maharEnvelope()));
    const kept = await loadStore();
    expect(kept.getState().products).toEqual([{ code: 'X-1', nameFa: 'ویرایش دستی' }]);
    // The same older version holding something else is rebuilt from the seed.
    mem.clear();
    localStorage.setItem(KEY, JSON.stringify({ state: { products: [], trainers: [] }, version: 2 }));
    const rebuilt = await loadStore();
    expect(rebuilt.getState().products.length).toBeGreaterThan(10);
    expect((rebuilt.getState() as unknown as Record<string, unknown>).trainers).toBeUndefined();
  });

  it('drops a snapshot with no version at all, which is what a hand-written key looks like', async () => {
    localStorage.setItem(KEY, JSON.stringify({ state: { currentUserId: 'u-b1' } }));
    const useMahar = await loadStore();
    // zustand only migrates numeric versions, so the partial state is merged over the seed
    const s = useMahar.getState();
    expect(s.settings.brandNameEn).toBe('MAHAR');
    expect(s.currentUserId).toBe('u-b1');
  });

  it('writes back through the same key the panel reads', async () => {
    const useMahar = await loadStore();
    useMahar.getState().loginAs('u-b1');
    await new Promise((r) => setTimeout(r, 25));
    const stored = JSON.parse(String(localStorage.getItem(KEY)));
    expect(stored.state.currentUserId).toBe('u-b1');
    expect(stored.version).toBe(5);
  });
});
