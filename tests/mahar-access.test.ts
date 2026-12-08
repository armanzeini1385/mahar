import { describe, expect, it } from 'vitest';
import { CAPABILITIES, can, isStaff, OPS_PAGE_CAPS, opsCap, roleHome, staffHome, STAFF_ROLES, ROLE_LABEL_FA } from '@/lib/mahar';
import type { Capability, Role } from '@/types/mahar';

const ROLES: Role[] = [
  'super_admin', 'ops_manager', 'sales', 'technical', 'warehouse', 'finance', 'support', 'content', 'buyer'
];

const ALL_CAPS = new Set<Capability>(Object.values(CAPABILITIES).flat());

/**
 * Roles are the access contract of the ops console: every /ops page reads a
 * capability before it renders data, so a grant added or dropped by accident
 * silently opens or breaks a panel. Pinned here as a matrix.
 */
describe('capability matrix', () => {
  it('covers every declared role', () => {
    expect(Object.keys(CAPABILITIES).sort()).toEqual([...ROLES].sort());
  });

  it('grants only capabilities declared in the Capability union', () => {
    const declared: Capability[] = [
      'catalog.view', 'catalog.edit', 'stock.view', 'stock.adjust', 'rfq.view', 'rfq.triage', 'rfq.quote',
      'order.view', 'order.advance', 'order.cancel', 'invoice.view', 'invoice.issue', 'credit.manage',
      'customer.view', 'customer.edit', 'ticket.view', 'ticket.reply', 'content.view', 'content.edit',
      'analytics.view', 'automation.view', 'automation.run', 'ai.control', 'settings.view', 'settings.edit',
      'audit.view', 'team.manage'
    ];
    expect(declared.length).toBe(27);
    for (const [role, caps] of Object.entries(CAPABILITIES)) {
      for (const cap of caps) {
        expect(declared, `${role} → ${cap}`).toContain(cap);
      }
      expect(new Set(caps).size, `${role} has duplicate grants`).toBe(caps.length);
    }
  });

  it('totals 105 grants across the nine roles', () => {
    const total = Object.values(CAPABILITIES).reduce((n, caps) => n + caps.length, 0);
    expect(total).toBe(105);
  });

  it('gives super_admin the whole surface and buyer only the catalogue', () => {
    expect(CAPABILITIES.super_admin).toHaveLength(ALL_CAPS.size);
    expect(CAPABILITIES.buyer).toEqual(['catalog.view']);
  });

  it('keeps money and people authority away from the floor roles', () => {
    for (const role of ['warehouse', 'support', 'content', 'technical'] as Role[]) {
      expect(can(role, 'invoice.issue'), `${role} must not issue invoices`).toBe(false);
      expect(can(role, 'credit.manage'), `${role} must not manage credit`).toBe(false);
      expect(can(role, 'team.manage'), `${role} must not manage the team`).toBe(false);
      expect(can(role, 'ai.control'), `${role} must not control agents`).toBe(false);
      expect(can(role, 'settings.edit'), `${role} must not edit settings`).toBe(false);
    }
  });

  it('holds the deliberate separations between staff roles', () => {
    expect(can('finance', 'stock.adjust')).toBe(false);
    expect(can('finance', 'rfq.quote')).toBe(false);
    expect(can('warehouse', 'invoice.view')).toBe(false);
    expect(can('warehouse', 'customer.view')).toBe(false);
    expect(can('sales', 'catalog.edit')).toBe(false);
    expect(can('sales', 'stock.adjust')).toBe(false);
    expect(can('content', 'order.view')).toBe(false);
    expect(can('support', 'order.cancel')).toBe(false);
    expect(can('technical', 'invoice.view')).toBe(false);
    // only ops_manager and above cancel orders or read the audit trail
    expect(ROLES.filter((r) => can(r, 'order.cancel')).sort()).toEqual(['ops_manager', 'super_admin']);
    expect(ROLES.filter((r) => can(r, 'audit.view')).sort()).toEqual(['ops_manager', 'super_admin']);
    expect(ROLES.filter((r) => can(r, 'ai.control'))).toEqual(['super_admin']);
    expect(ROLES.filter((r) => can(r, 'settings.edit'))).toEqual(['super_admin']);
    expect(ROLES.filter((r) => can(r, 'team.manage'))).toEqual(['super_admin']);
  });

  it('answers false rather than throwing for an anonymous visitor', () => {
    expect(can(undefined, 'catalog.view')).toBe(false);
    expect(can(null, 'catalog.view')).toBe(false);
  });

  it('labels every role in Persian for the panel header', () => {
    for (const role of ROLES) expect(ROLE_LABEL_FA[role].length).toBeGreaterThan(1);
  });
});

describe('post-login routing', () => {
  it('sends buyers to their panel and staff to their own desk', () => {
    expect(roleHome('buyer')).toBe('/app');
    expect(roleHome('finance')).toBe('/ops/finance');
    expect(roleHome('support')).toBe('/ops/support');
    expect(roleHome('sales')).toBe('/ops');
    expect(roleHome(undefined)).toBe('/login');
  });

  it('never lands a role on a page it is not allowed to open', () => {
    for (const role of STAFF_ROLES) expect(can(role, opsCap(staffHome(role)) as Capability)).toBe(true);
  });

  it('opens each floor role on the page it actually works in', () => {
    expect(staffHome('warehouse')).toBe('/ops/stock');
    expect(staffHome('finance')).toBe('/ops/finance');
    expect(staffHome('technical')).toBe('/ops/rfq');
    expect(staffHome('support')).toBe('/ops/support');
    expect(staffHome('content')).toBe('/ops/content');
    expect(staffHome('super_admin')).toBe('/ops');
    expect(staffHome('sales')).toBe('/ops');
  });

  it('treats every non-buyer role as staff', () => {
    expect(STAFF_ROLES).toHaveLength(8);
    expect(isStaff('buyer')).toBe(false);
    expect(isStaff(undefined)).toBe(false);
    for (const role of STAFF_ROLES) expect(isStaff(role)).toBe(true);
  });
});

describe('operations console route guard', () => {
  const desks = Object.keys(OPS_PAGE_CAPS);

  it('only asks for capabilities the model actually grants', () => {
    for (const desk of desks) expect(CAPABILITIES.super_admin).toContain(OPS_PAGE_CAPS[desk]);
  });

  it('reads a detail route as the desk it lives under', () => {
    expect(opsCap('/ops')).toBe('analytics.view');
    expect(opsCap('/ops/orders/MK-042')).toBe('order.view');
    expect(opsCap('/ops/products/new')).toBe('catalog.view');
    expect(opsCap('/ops/support/TK-231')).toBe('ticket.view');
    expect(opsCap('/app/orders')).toBeUndefined();
    expect(opsCap('/catalog')).toBeUndefined();
  });

  it('keeps each desk away from the roles that do not work there', () => {
    const closed: [Role, string][] = [
      ['support', '/ops/finance'],
      ['warehouse', '/ops/finance'],
      ['technical', '/ops/finance'],
      ['finance', '/ops/rfq'],
      ['content', '/ops/orders'],
      ['warehouse', '/ops/team'],
      ['sales', '/ops/audit'],
      ['ops_manager', '/ops/ai'],
      ['buyer', '/ops/settings']
    ];
    for (const [role, desk] of closed) expect(can(role, opsCap(desk) as Capability)).toBe(false);
  });

  it('leaves every role the desk it is built around', () => {
    const open: [Role, string][] = [
      ['warehouse', '/ops/stock'],
      ['finance', '/ops/finance'],
      ['support', '/ops/support'],
      ['content', '/ops/content'],
      ['technical', '/ops/rfq'],
      ['sales', '/ops'],
      ['ops_manager', '/ops/audit'],
      ['super_admin', '/ops/team']
    ];
    for (const [role, desk] of open) expect(can(role, opsCap(desk) as Capability)).toBe(true);
  });
});
