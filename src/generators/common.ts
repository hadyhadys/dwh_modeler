/**
 * Shared helpers for DDL generators. Pure TS.
 */
import type { Column, Project, Relationship, Table, TableKind } from '../domain/types.ts';
import { findColumn, findTable, primaryKeyColumns } from '../domain/model.ts';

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

/** Referenced kinds come before the kinds that reference them. */
const KIND_ORDER: Record<TableKind, number> = {
  staging: 0,
  reference: 1,
  dimension: 2,
  hub: 2,
  entity: 2,
  link: 3,
  bridge: 4,
  satellite: 4,
  pit: 5,
  fact: 5,
  wide: 5,
};

/**
 * Tables in DDL order: by kind (staging, reference, dimensions/hubs/entities,
 * links, bridges/satellites, facts/PIT/wide), then by name, then adjusted so a
 * referenced table comes before the tables that reference it where possible
 * (matters for 3NF entities that reference each other).
 */
export function orderedTables(p: Project, opts: GenerateOptions = {}): Table[] {
  const ids = opts.tableIds ? new Set(opts.tableIds) : null;
  const sorted = p.tables
    .filter((t) => !ids || ids.has(t.id))
    .slice()
    .sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name));
  const inSet = new Set(sorted.map((t) => t.id));
  const deps = new Map<string, Set<string>>(sorted.map((t) => [t.id, new Set<string>()]));
  for (const r of p.relationships) {
    if (r.fromTableId !== r.toTableId && inSet.has(r.fromTableId) && inSet.has(r.toTableId)) deps.get(r.fromTableId)!.add(r.toTableId);
  }
  // Repeatedly take the first table (in sorted order) whose dependencies are all placed.
  const out: Table[] = [];
  const placed = new Set<string>();
  const remaining = [...sorted];
  while (remaining.length > 0) {
    let idx = remaining.findIndex((t) => [...deps.get(t.id)!].every((d) => placed.has(d)));
    if (idx === -1) idx = 0; // cycle: fall back to sorted order
    const [t] = remaining.splice(idx, 1);
    out.push(t);
    placed.add(t.id);
  }
  return out;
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
  return primaryKeyColumns(t);
}

/** Columns that must be unique: business keys of hubs, natural keys of entities and reference tables. */
export function uniqueKeyColumns(t: Table): Column[] {
  if (t.kind === 'hub') return t.columns.filter((c) => c.role === 'business_key');
  if (t.kind === 'entity' || t.kind === 'reference') return t.columns.filter((c) => c.role === 'natural_key' || c.role === 'business_key');
  return [];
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
  if (t.kind === 'wide') return 'wide table';
  return t.kind;
}

/** Fact and wide (OBT) tables carry a grain statement. */
export function grainOf(t: Table): string {
  return t.kind === 'fact' || t.kind === 'wide' ? oneLine(t.fact.grain) : '';
}

/** Escape for a single-quoted MySQL literal (backslash is an escape character by default). */
export function sqlQuoteMysql(s: string): string {
  return `'${s.replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
}

/** Shorten an identifier to a database's limit, keeping it unique-ish with a hash suffix. */
export function limitIdent(name: string, max: number): string {
  if (name.length <= max) return name;
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const suffix = `_${h.toString(36).slice(0, 6)}`;
  return name.slice(0, max - suffix.length) + suffix;
}

/** Pad left-hand column definitions for readability. */
export function alignDefs(rows: [string, string][]): string[] {
  const w = Math.max(0, ...rows.map(([a]) => a.length));
  return rows.map(([a, b]) => (b ? `${a.padEnd(w)} ${b}` : a));
}
