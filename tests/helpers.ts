import sample from '../src/samples/sales.json';
import type { Project, Table } from '../src/domain/types.ts';
import { parseProjectJson } from '../src/domain/schema.ts';
import { createProject } from '../src/domain/model.ts';

export function loadSample(): Project {
  const res = parseProjectJson(JSON.stringify(sample));
  if (!res.ok) throw new Error(res.error);
  return res.project;
}

export function projectWith(tables: Table[], relationships: Project['relationships'] = []): Project {
  const p = createProject('test', '2026-01-01T00:00:00.000Z');
  return { ...p, tables, relationships };
}

export function tbl(p: Project, name: string): Table {
  const t = p.tables.find((x) => x.name === name);
  if (!t) throw new Error(`no table ${name}`);
  return t;
}
