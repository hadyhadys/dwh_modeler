import { describe, expect, it } from 'vitest';
import {
  addScd2Columns, connectTables, generateDimDate, missingScd2Columns, newScd2Dimension, newTransactionFact, setScdType,
} from '../src/domain/kimball.ts';
import { ensurePrefix, isSnakeCase, makeColumn, makeTable, toSnakeCase, DEFAULT_NAMING } from '../src/domain/model.ts';
import { projectWith } from './helpers.ts';

describe('SCD2 helper', () => {
  it('switching to SCD2 adds valid_from / valid_to / is_current with role scd_meta', () => {
    const t = makeTable('dimension', 'dim_x', 's', [makeColumn({ name: 'x_sk', role: 'surrogate_key', logicalType: 'bigint' })]);
    const t2 = setScdType(t, 2);
    const meta = t2.columns.filter((c) => c.role === 'scd_meta');
    expect(meta.map((c) => [c.name, c.logicalType])).toEqual([
      ['valid_from', 'timestamp'], ['valid_to', 'timestamp'], ['is_current', 'boolean'],
    ]);
    expect(t2.dimension.scdType).toBe(2);
    expect(missingScd2Columns(t2)).toEqual([]);
  });
  it('is idempotent and inserts before audit columns', () => {
    const t = newScd2Dimension('customer', 's');
    expect(addScd2Columns(t).columns.length).toBe(t.columns.length);
    const names = t.columns.map((c) => c.name);
    expect(names.indexOf('is_current')).toBeLessThan(names.indexOf('created_at'));
  });
  it('switching away keeps meta columns unless removal is requested', () => {
    const t = setScdType(makeTable('dimension', 'dim_x', 's'), 2);
    expect(setScdType(t, 1).columns.length).toBe(3);
    expect(setScdType(t, 1, true).columns.length).toBe(0);
  });
});

describe('dim_date generator', () => {
  const d = generateDimDate('dw');
  it('has the standard columns', () => {
    expect(d.name).toBe('dim_date');
    expect(d.columns.map((c) => c.name)).toEqual([
      'date_key', 'full_date', 'day_of_week', 'day_name', 'day_of_month', 'week_of_year', 'month', 'month_name',
      'quarter', 'year', 'is_weekend', 'is_holiday', 'fiscal_year', 'fiscal_quarter',
    ]);
  });
  it('date_key is an integer surrogate key; full_date the natural key', () => {
    expect(d.columns[0]).toMatchObject({ role: 'surrogate_key', logicalType: 'integer', nullable: false });
    expect(d.columns[1]).toMatchObject({ role: 'natural_key', logicalType: 'date' });
    expect(d.dimension.isRolePlaying).toBe(true);
  });
});

describe('templates', () => {
  it('SCD2 dimension template', () => {
    const t = newScd2Dimension('Customer', 's');
    expect(t.name).toBe('dim_customer');
    expect(t.columns.find((c) => c.role === 'surrogate_key')?.name).toBe('customer_sk');
    expect(t.columns.find((c) => c.role === 'natural_key')?.name).toBe('customer_id');
    expect(t.columns.filter((c) => c.role === 'audit').map((c) => c.name)).toEqual(['created_at', 'updated_at']);
  });
  it('transaction fact template', () => {
    const t = newTransactionFact('orders', 's');
    expect(t.name).toBe('fact_orders');
    const roles = t.columns.map((c) => c.role);
    for (const r of ['surrogate_key', 'foreign_key', 'measure', 'degenerate_dimension', 'audit'] as const) expect(roles).toContain(r);
    expect(t.fact.grain).not.toBe('');
  });
});

describe('naming helpers', () => {
  it('ensurePrefix / toSnakeCase / isSnakeCase', () => {
    expect(ensurePrefix('sales', 'fact', DEFAULT_NAMING)).toBe('fact_sales');
    expect(ensurePrefix('dim_sales', 'fact', DEFAULT_NAMING)).toBe('fact_sales');
    expect(ensurePrefix('fact_sales', 'fact', DEFAULT_NAMING)).toBe('fact_sales');
    expect(toSnakeCase('OrderLine Items')).toBe('order_line_items');
    expect(isSnakeCase('fact_sales')).toBe(true);
    expect(isSnakeCase('FactSales')).toBe(false);
  });
});

describe('connectTables (FK auto-creation)', () => {
  const dim = makeTable('dimension', 'dim_customer', 's', [
    makeColumn({ name: 'customer_sk', role: 'surrogate_key', logicalType: 'bigint' }),
  ]);
  const fact = makeTable('fact', 'fact_sales', 's', [makeColumn({ name: 'qty', role: 'measure', logicalType: 'integer' })]);
  const p = projectWith([fact, dim]);

  it('creates an FK named after the target SK when dropped on a table', () => {
    const r = connectTables(p, { sourceTableId: fact.id, sourceColumnId: null, targetTableId: dim.id, targetColumnId: null });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const f = r.project.tables.find((t) => t.id === fact.id)!;
    const fk = f.columns.find((c) => c.name === 'customer_sk');
    expect(fk).toMatchObject({ role: 'foreign_key', logicalType: 'bigint' });
    expect(r.relationship).toMatchObject({ fromTableId: fact.id, toTableId: dim.id, fromColumnId: fk!.id, cardinality: 'many_to_one' });
  });

  it('dragging from the dim SK to the fact header creates the FK in the fact', () => {
    const r = connectTables(p, { sourceTableId: dim.id, sourceColumnId: dim.columns[0].id, targetTableId: fact.id, targetColumnId: null });
    expect(r.ok && r.relationship.fromTableId).toBe(fact.id);
  });

  it('second link to the same dim gets a unique column and a role name', () => {
    const r1 = connectTables(p, { sourceTableId: fact.id, sourceColumnId: null, targetTableId: dim.id, targetColumnId: null });
    if (!r1.ok) throw new Error();
    const r2 = connectTables(r1.project, { sourceTableId: fact.id, sourceColumnId: null, targetTableId: dim.id, targetColumnId: null });
    if (!r2.ok) throw new Error(r2.error);
    const f = r2.project.tables.find((t) => t.id === fact.id)!;
    expect(f.columns.map((c) => c.name)).toContain('customer_sk_2');
    expect(r2.relationship.roleName).not.toBe('');
  });

  it('rejects self-references', () => {
    expect(connectTables(p, { sourceTableId: dim.id, sourceColumnId: null, targetTableId: dim.id, targetColumnId: null }).ok).toBe(false);
  });
});
