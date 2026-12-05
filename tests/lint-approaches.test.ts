import { describe, expect, it } from 'vitest';
import { dialectsFor, APPROACH_INFO } from '../src/domain/approaches.ts';
import { lintProject, type LintRuleId } from '../src/domain/lint.ts';
import { createProject, makeColumn as col, makeTable } from '../src/domain/model.ts';
import { newEntity, newHubWithSatellite, newLinkBetween, newWideTable } from '../src/domain/templates.ts';
import type { ModelingApproach, Project, Table } from '../src/domain/types.ts';

function project(approach: ModelingApproach, tables: Table[], relationships: Project['relationships'] = []): Project {
  const workload = APPROACH_INFO[approach].workloads[0];
  return { ...createProject('t', '2026-01-01T00:00:00.000Z', { workload, modelingApproach: approach, dialect: dialectsFor(workload)[0] }), tables, relationships };
}
const find = (p: Project, r: LintRuleId) => lintProject(p).filter((i) => i.rule === r);

function dv2() {
  const a = newHubWithSatellite('customer', 'rv', 'data_vault_2');
  const b = newHubWithSatellite('product', 'rv', 'data_vault_2');
  const link = newLinkBetween([a.tables[0], b.tables[0]], 'rv', 'data_vault_2');
  if ('error' in link) throw new Error(link.error);
  return {
    hubA: a.tables[0],
    satA: a.tables[1],
    hubB: b.tables[0],
    link: link.tables[0],
    p: project('data_vault_2', [...a.tables, ...b.tables, ...link.tables], [...a.relationships, ...b.relationships, ...link.relationships]),
  };
}

describe('lint rules: modeling approach', () => {
  it('kind-approach-mismatch (warning)', () => {
    const fact = makeTable('fact', 'fact_x', 's', [col({ name: 'amount', role: 'measure' })]);
    fact.fact.grain = 'one row per x';
    expect(find(project('kimball', [fact]), 'kind-approach-mismatch')).toEqual([]);
    const issues = find(project('relational', [fact]), 'kind-approach-mismatch');
    expect(issues[0]?.severity).toBe('warning');
    expect(issues[0]?.message).toContain('Relational (3NF)');
  });

  it('naming-prefix covers vault kinds', () => {
    const { p, hubA } = dv2();
    hubA.name = 'customer';
    expect(find(p, 'naming-prefix')[0]?.message).toBe('Hub "customer" should start with "hub_".');
  });
});

describe('lint rules: Data Vault', () => {
  it('a complete DV 2.0 model is clean', () => {
    expect(lintProject(dv2().p)).toEqual([]);
  });

  it('vault-no-key (error)', () => {
    const { p, hubA } = dv2();
    hubA.columns = hubA.columns.filter((c) => c.role !== 'hash_key');
    expect(find(p, 'vault-no-key')[0]?.severity).toBe('error');
  });

  it('vault-key-style (warning) for the wrong key in each version', () => {
    const { p, hubA } = dv2();
    hubA.columns[0] = { ...hubA.columns[0], role: 'surrogate_key' };
    expect(find(p, 'vault-key-style')[0]?.message).toContain('Data Vault 2.0 uses a hash key');
    const dv1 = newHubWithSatellite('customer', 'rv', 'data_vault_2');
    expect(find(project('data_vault', dv1.tables, dv1.relationships), 'vault-key-style')[0]?.message).toContain('Data Vault 1.0 uses sequence');
  });

  it('vault-hub-no-bk (error)', () => {
    const { p, hubA } = dv2();
    hubA.columns = hubA.columns.filter((c) => c.role !== 'business_key');
    expect(find(p, 'vault-hub-no-bk')[0]?.severity).toBe('error');
  });

  it('vault-missing-meta (error)', () => {
    const { p, satA } = dv2();
    satA.columns = satA.columns.filter((c) => c.role !== 'record_source');
    const i = find(p, 'vault-missing-meta');
    expect(i[0]?.severity).toBe('error');
    expect(i[0]?.tableId).toBe(satA.id);
  });

  it('vault-hub-fk (error)', () => {
    const { p, hubA, hubB } = dv2();
    const fk = col({ name: 'product_hk', role: 'foreign_key' });
    hubA.columns.push(fk);
    p.relationships.push({ id: 'r', fromTableId: hubA.id, fromColumnId: fk.id, toTableId: hubB.id, toColumnId: hubB.columns[0].id, cardinality: 'many_to_one', roleName: '' });
    expect(find(p, 'vault-hub-fk')[0]?.severity).toBe('error');
  });

  it('vault-link-parents (warning)', () => {
    const { p, link } = dv2();
    p.relationships = p.relationships.filter((r) => r.fromTableId !== link.id).concat(p.relationships.filter((r) => r.fromTableId === link.id).slice(0, 1));
    expect(find(p, 'vault-link-parents')[0]?.severity).toBe('warning');
  });

  it('vault-sat-parent (error)', () => {
    const { p, satA } = dv2();
    p.relationships = p.relationships.filter((r) => r.fromTableId !== satA.id);
    expect(find(p, 'vault-sat-parent')[0]?.severity).toBe('error');
  });

  it('vault-sat-hashdiff (warning) only in DV 2.0', () => {
    const { p, satA } = dv2();
    satA.columns = satA.columns.filter((c) => c.role !== 'hashdiff');
    expect(find(p, 'vault-sat-hashdiff')[0]?.severity).toBe('warning');
    const dv1 = newHubWithSatellite('customer', 'rv', 'data_vault');
    expect(find(project('data_vault', dv1.tables, dv1.relationships), 'vault-sat-hashdiff')).toEqual([]);
  });
});

describe('lint rules: 3NF and OBT', () => {
  it('entity-no-pk (error), also for 3NF reference tables', () => {
    const e = newEntity('customer', 'public');
    e.columns = e.columns.filter((c) => c.role !== 'surrogate_key');
    expect(find(project('relational', [e]), 'entity-no-pk')[0]?.severity).toBe('error');
    const ref = makeTable('reference', 'ref_country', 'public', [col({ name: 'country_code', role: 'natural_key' })]);
    expect(find(project('relational', [ref]), 'entity-no-pk')).toHaveLength(1);
    expect(find(project('data_vault_2', [ref]), 'entity-no-pk')).toHaveLength(0);
  });

  it('wide-no-grain (warning)', () => {
    const w = newWideTable('sales', 'analytics');
    expect(find(project('obt', [w]), 'wide-no-grain')).toEqual([]);
    w.fact.grain = '';
    expect(find(project('obt', [w]), 'wide-no-grain')[0]?.severity).toBe('warning');
  });
});

describe('lint rules: reserved words', () => {
  it('reserved-word (warning) depends on the target database', () => {
    const order = newEntity('order', 'public');
    const p = project('relational', [order]);
    const i = find(p, 'reserved-word');
    expect(i[0]?.severity).toBe('warning');
    expect(i[0]?.message).toContain('reserved word in PostgreSQL');
    const key = newEntity('setting', 'app');
    key.columns.push(col({ name: 'key' }));
    expect(find({ ...project('relational', [key]), settings: { ...p.settings, defaultDialect: 'mysql' } }, 'reserved-word')).toHaveLength(1);
    expect(find(project('relational', [key]), 'reserved-word')).toHaveLength(0);
  });
});
