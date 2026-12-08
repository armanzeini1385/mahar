import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CAPABILITIES } from '@/lib/mahar';
import type { Role } from '@/types/mahar';

/**
 * The Supabase layer is written by hand next to the TypeScript domain model, and
 * the project has no live database to run against, so drift between the two is
 * only detectable statically. These checks read the migrations as text.
 */
const sql = (file: string) => readFileSync(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8');
const schema = sql('0001_core_schema.sql');
const rls = sql('0002_rls.sql');
const seed = sql('0003_seed.sql');
const types = readFileSync(new URL('../src/types/mahar.ts', import.meta.url), 'utf8');

const unionValues = (name: string): string[] => {
  const body = new RegExp(`export type ${name} =([\\s\\S]*?);`).exec(types)?.[1];
  return body ? [...body.matchAll(/'([^']+)'/g)].map((m) => m[1]) : [];
};

const sqlEnums = () =>
  new Map(
    [...schema.matchAll(/create type public\.(\w+) as enum\s*\(([\s\S]*?)\);/g)].map((m) => [
      m[1],
      [...m[2].matchAll(/'([^']+)'/g)].map((v) => v[1])
    ])
  );

const sqlTables = () =>
  new Map(
    [...schema.matchAll(/create table (?:if not exists )?public\.(\w+) \(([\s\S]*?)\n\);/g)].map((m) => [
      m[1],
      [...m[2].matchAll(/^\s{2}(\w+)\s+[a-z]/gm)].map((c) => c[1])
    ])
  );

describe('schema mirrors the TypeScript domain model', () => {
  const enums = sqlEnums();

  it.each([
    ['user_role', 'Role'],
    ['product_status', 'ProductStatus'],
    ['company_tier', 'CompanyTier'],
    ['rfq_status', 'RfqStatus'],
    ['order_status', 'OrderStatus'],
    ['invoice_status', 'InvoiceStatus'],
    ['credit_kind', 'CreditKind']
  ])('%s carries exactly the values of TS %s', (enumName, typeName) => {
    expect([...enums.get(enumName) ?? []].sort()).toEqual([...unionValues(typeName)].sort());
  });

  it('declares every role the app knows', () => {
    const roles = Object.keys(CAPABILITIES) as Role[];
    expect([...(enums.get('user_role') ?? [])].sort()).toEqual([...roles].sort());
  });
});

describe('migrations agree with each other', () => {
  const tables = sqlTables();

  it('creates 30 tables and enables row level security on every one', () => {
    expect(tables.size).toBe(30);
    const guarded = new Set([...rls.matchAll(/alter table public\.(\w+) enable row level security/g)].map((m) => m[1]));
    for (const name of tables.keys()) expect(guarded.has(name), `${name} has no RLS`).toBe(true);
    expect(guarded.size).toBe(tables.size);
  });

  it('seeds the capability matrix identically to CAPABILITIES in lib/mahar.ts', () => {
    const block = /insert into public\.role_capabilities \(role, cap\) values([\s\S]*?);\n/.exec(rls)?.[1] ?? '';
    const tuples = [...block.matchAll(/\('(\w+)', '([\w.]+)'\)/g)].map((m) => `${m[1]}|${m[2]}`);
    const fromCode = Object.entries(CAPABILITIES).flatMap(([role, caps]) => caps.map((c) => `${role}|${c}`));
    expect(tuples.sort()).toEqual([...fromCode].sort());
    expect(tuples.length).toBe(105);
  });

  it('inserts only into tables and columns that the schema declares', () => {
    const inserts = [...seed.matchAll(/insert into public\.(\w+) \(([^)]*)\) values/g)];
    expect(inserts.length).toBeGreaterThan(25);
    for (const match of inserts) {
      const [table, columnText] = [match[1], match[2]];
      const columns = columnText.split(',').map((c) => c.trim());
      expect(tables.has(table), `${table} is not in the schema`).toBe(true);
      const declared = tables.get(table) ?? [];
      for (const column of columns) {
        expect(declared.includes(column), `${table}.${column} is not declared`).toBe(true);
      }
    }
  });

  it('derives order line totals in the database and gates writes on capabilities', () => {
    const orderLines = tables.get('order_lines') ?? [];
    expect(orderLines).toContain('line_total');
    const body = /create table public\.order_lines \(([\s\S]*?)\n\);/.exec(schema)?.[1] ?? '';
    expect(body).toMatch(/line_total\s+numeric\(\d+,\s*\d+\)\s+generated always as/i);
    expect(rls).toMatch(/create or replace function public\.has_capability/);
    // policies must consult has_capability rather than trust the client
    expect([...rls.matchAll(/public\.has_capability\(/g)].length).toBeGreaterThan(10);
  });
});
