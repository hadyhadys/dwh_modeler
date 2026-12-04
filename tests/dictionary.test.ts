import { describe, expect, it } from 'vitest';
import { dictionaryCsv, dictionaryMarkdown, dictionaryRows } from '../src/generators/index.ts';
import { loadSample } from './helpers.ts';

describe('data dictionary', () => {
  const p = loadSample();
  const rows = dictionaryRows(p);
  it('one row per column', () => {
    expect(rows.length).toBe(p.tables.reduce((n, t) => n + t.columns.length, 0));
    expect(rows.find((r) => r.table === 'fact_sales' && r.column === 'store_sk')?.references).toBe('dim_store.store_sk');
  });
  it('markdown snapshot', () => {
    expect(dictionaryMarkdown(p, rows)).toMatchSnapshot();
  });
  it('csv quotes cells with commas', () => {
    const csv = dictionaryCsv(rows);
    expect(csv.split('\n')[0]).toBe('schema,table,kind,column,type,role,nullable,pii,references,description');
    expect(csv).toContain('"Marketing segment, e.g. Consumer, SMB, Enterprise."');
  });
});
