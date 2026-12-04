/**
 * Shared helpers for DDL generators. Pure TS.
 */
import type { Column, Project, Relationship, Table, TableKind } from '../domain/types.ts';
import { findColumn, findTable } from '../domain/model.ts';

export interface GenerateOptions {
  /** Restrict output to these table ids. Undefined = whole model. */
  tableIds?: string[];
}

export interface ResolvedFk {
  rel: Relationship;
  column: Column;
  refTable: Table;
  refColumn: Column;
}

const KIND_ORDER: Record<TableKind, number> = { staging: 0, dimension: 1, bridge: 2, fact: 3 };

/** Tables in DDL order: staging, dimensions, bridges, facts (stable by name). */
export function orderedTables(p: Project, opts: GenerateOptions = {}): Table[] {
  const ids = opts.tableIds ? new Set(opts.tableIds) : null;
  return p.tables
    .filter((t) => !ids || ids.has(t.id))
    .slice()
    .sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name));
}

export function foreignKeys(p: Project, t: Table): ResolvedFk[] {
  const out: ResolvedFk[] = [];
  for (const rel of p.relationships) {
    if (rel.fromTableId !== t.id) continue;
    const column = findColumn(t, rel.fromColumnId);
    const refTable = findTable(p, rel.toTableId);
    const refColumn = findColumn(refTable, rel.toColumnId);
    if (column && refTable && refColumn) out.push({ rel, column, refTable, refColumn });
  }
  return out;
}

export function pkColumns(t: Table): Column[] {
  return t.columns.filter((c) => c.role === 'surrogate_key');
}

export function colsByIds(t: Table, ids: string[]): Column[] {
  return ids.map((id) => findColumn(t, id)).filter((c): c is Column => !!c);
}

/** Escape for a single-quoted SQL literal using doubled quotes (ANSI / Snowflake). */
export function sqlQuoteDoubled(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}

/** Escape for a single-quoted literal using backslash (Spark SQL). */
export function sqlQuoteBackslash(s: string): string {
  return `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

/** Escape for a double-quoted literal (BigQuery). */
export function sqlQuoteDouble(s: string): string {
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;
}

/** Collapse whitespace so comments stay on one line. */
export function oneLine(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

export function kindLabel(t: Table): string {
  if (t.kind === 'fact') return `fact, ${t.fact.factType.replace(/_/g, ' ')}`;
  if (t.kind === 'dimension') return `dimension, SCD${t.dimension.scdType}`;
  return t.kind;
}

/** Pad left-hand column definitions for readability. */
export function alignDefs(rows: [string, string][]): string[] {
  const w = Math.max(0, ...rows.map(([a]) => a.length));
  return rows.map(([a, b]) => (b ? `${a.padEnd(w)} ${b}` : a));
}
