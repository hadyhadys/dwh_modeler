import { describe, expect, it } from 'vitest';
import { lintProject, type LintRuleId } from '../src/domain/lint.ts';
import { makeColumn as col, makeTable } from '../src/domain/model.ts';
import { newScd2Dimension } from '../src/domain/kimball.ts';
import type { Project, Table } from '../src/domain/types.ts';
import { loadSample, projectWith, tbl } from './helpers.ts';

const rules = (p: Project) => lintProject(p).map((i) => i.rule);
const has = (p: Project, r: LintRuleId) => rules(p).includes(r);

function goodDim(name = 'dim_x'): Table {
  return makeTable('dimension', name, 's', [
    col({ name: 'x_sk', role: 'surrogate_key', logicalType: 'bigint' }),
    col({ name: 'x_id', role: 'natural_key' }),
  ]);
}
function goodFact(name = 'fact_x'): Table {
  const t = makeTable('fact', name, 's', [col({ name: 'amount', role: 'measure', logicalType: 'decimal' })]);
  t.fact.grain = 'one row per x';
  return t;
}

describe('lint rules', () => {
  it('sample project has no errors', () => {
    const issues = lintProject(loadSample());
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
    // phone is PII without description → info
    expect(issues.some((i) => i.rule === 'pii-no-description')).toBe(true);
  });

  it('clean model has no issues', () => {
    expect(lintProject(projectWith([goodDim(), goodFact()]))).toEqual([]);
  });

  it('fact-no-grain (error)', () => {
    const f = goodFact(); f.fact.grain = '  ';
    const i = lintProject(projectWith([f])).find((x) => x.rule === 'fact-no-grain');
    expect(i?.severity).toBe('error');
    expect(i?.tableId).toBe(f.id);
  });

  it('fact-no-measures (warning) unless factless', () => {
    const f = goodFact(); f.columns = [];
    expect(lintProject(projectWith([f])).find((x) => x.rule === 'fact-no-measures')?.severity).toBe('warning');
    f.fact.factType = 'factless';
    expect(has(projectWith([f]), 'fact-no-measures')).toBe(false);
  });

  it('dim-no-sk (error) and dim-no-nk (warning)', () => {
    const d = goodDim(); d.columns = [];
    const issues = lintProject(projectWith([d]));
    expect(issues.find((x) => x.rule === 'dim-no-sk')?.severity).toBe('error');
    expect(issues.find((x) => x.rule === 'dim-no-nk')?.severity).toBe('warning');
  });

  it('scd2-missing-meta (error)', () => {
    const d = newScd2Dimension('x', 's');
    expect(has(projectWith([d]), 'scd2-missing-meta')).toBe(false);
    d.columns = d.columns.filter((c) => c.name !== 'is_current');
    const i = lintProject(projectWith([d])).find((x) => x.rule === 'scd2-missing-meta');
    expect(i?.severity).toBe('error');
    expect(i?.message).toContain('is_current');
  });

  it('fk-no-relationship (error)', () => {
    const f = goodFact(); f.columns.push(col({ name: 'x_sk', role: 'foreign_key', logicalType: 'bigint' }));
    expect(lintProject(projectWith([f])).find((x) => x.rule === 'fk-no-relationship')?.severity).toBe('error');
  });

  it('rel-non-key-target (error)', () => {
    const d = goodDim(); d.columns.push(col({ name: 'label' }));
    const f = goodFact(); const fk = col({ name: 'label', role: 'foreign_key' }); f.columns.push(fk);
    const p = projectWith([d, f], [{ id: 'r', fromTableId: f.id, fromColumnId: fk.id, toTableId: d.id, toColumnId: d.columns[2].id, cardinality: 'many_to_one', roleName: '' }]);
    expect(lintProject(p).find((x) => x.rule === 'rel-non-key-target')?.severity).toBe('error');
  });

  it('fact-to-fact (warning)', () => {
    const a = goodFact('fact_a'); const b = goodFact('fact_b');
    b.columns.push(col({ name: 'b_sk', role: 'surrogate_key', logicalType: 'bigint' }));
    const fk = col({ name: 'b_sk', role: 'foreign_key', logicalType: 'bigint' }); a.columns.push(fk);
    const p = projectWith([a, b], [{ id: 'r', fromTableId: a.id, fromColumnId: fk.id, toTableId: b.id, toColumnId: b.columns[1].id, cardinality: 'many_to_one', roleName: '' }]);
    expect(lintProject(p).find((x) => x.rule === 'fact-to-fact')?.severity).toBe('warning');
  });

  it('naming-prefix (warning)', () => {
    expect(lintProject(projectWith([goodFact('sales')])).find((x) => x.rule === 'naming-prefix')?.severity).toBe('warning');
    expect(has(projectWith([goodDim('customer')]), 'naming-prefix')).toBe(true);
  });

  it('naming-snake-case (warning) for tables and columns', () => {
    const d = goodDim('dim_Customer'); d.columns.push(col({ name: 'FirstName' }));
    const issues = lintProject(projectWith([d])).filter((x) => x.rule === 'naming-snake-case');
    expect(issues.length).toBe(2);
    expect(issues.every((i) => i.severity === 'warning')).toBe(true);
  });

  it('duplicate-table and duplicate-column (error)', () => {
    const d = goodDim('dim_x'); d.columns.push(col({ name: 'x_id' }));
    const issues = lintProject(projectWith([d, goodDim('dim_x')]));
    expect(issues.filter((x) => x.rule === 'duplicate-table').length).toBe(2);
    expect(issues.find((x) => x.rule === 'duplicate-column')?.severity).toBe('error');
  });

  it('measure-no-description (info) only for semi/non-additive', () => {
    const f = goodFact();
    f.columns.push(col({ name: 'balance', role: 'measure', additivity: 'semi_additive' }));
    f.columns.push(col({ name: 'price', role: 'measure', additivity: 'non_additive' }));
    const issues = lintProject(projectWith([f])).filter((x) => x.rule === 'measure-no-description');
    expect(issues.length).toBe(2);
    expect(issues[0].severity).toBe('info');
  });

  it('pii-no-description (info)', () => {
    const d = goodDim(); d.columns.push(col({ name: 'email', isPII: true }));
    expect(lintProject(projectWith([d])).find((x) => x.rule === 'pii-no-description')?.severity).toBe('info');
  });

  it('bq-cluster-limit (warning)', () => {
    const p = loadSample();
    const f = tbl(p, 'fact_sales');
    f.physical.bigquery.clusterBy = f.columns.slice(0, 5).map((c) => c.id);
    expect(lintProject(p).find((x) => x.rule === 'bq-cluster-limit')?.severity).toBe('warning');
  });

  it('rel-broken (error) when a column was deleted', () => {
    const p = loadSample();
    tbl(p, 'dim_store').columns = tbl(p, 'dim_store').columns.filter((c) => c.name !== 'store_sk');
    expect(has(p, 'rel-broken')).toBe(true);
  });

  it('sorts errors first', () => {
    const f = goodFact(); f.fact.grain = ''; f.columns.push(col({ name: 'e', isPII: true }));
    const sev = lintProject(projectWith([f])).map((i) => i.severity);
    expect(sev[0]).toBe('error');
    expect(sev[sev.length - 1]).toBe('info');
  });
});
