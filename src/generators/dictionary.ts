/**
 * Data dictionary: flat rows + Markdown / CSV exports.
 */
import type { Project, TableKind } from '../domain/types.ts';
import { displayType } from '../domain/model.ts';
import type { GenerateOptions } from './common.ts';
import { foreignKeys, oneLine, orderedTables } from './common.ts';

export interface DictionaryRow {
  tableId: string;
  columnId: string;
  table: string;
  schema: string;
  kind: TableKind;
  column: string;
  type: string;
  role: string;
  nullable: boolean;
  pii: boolean;
  description: string;
  references: string;
}

export function dictionaryRows(p: Project, opts: GenerateOptions = {}): DictionaryRow[] {
  const rows: DictionaryRow[] = [];
  for (const t of orderedTables(p, opts)) {
    const fks = new Map(foreignKeys(p, t).map((f) => [f.column.id, `${f.refTable.name}.${f.refColumn.name}`]));
    for (const c of t.columns) {
      rows.push({
        tableId: t.id,
        columnId: c.id,
        table: t.name,
        schema: t.schema,
        kind: t.kind,
        column: c.name,
        type: displayType(c),
        role: c.role === 'measure' && c.additivity ? `measure (${c.additivity.replace('_', '-')})` : c.role.replace(/_/g, ' '),
        nullable: c.nullable,
        pii: c.isPII,
        description: c.description,
        references: fks.get(c.id) ?? '',
      });
    }
  }
  return rows;
}

const mdEscape = (s: string) => oneLine(s).replace(/\|/g, '\\|');

export function dictionaryMarkdown(p: Project, rows: DictionaryRow[] = dictionaryRows(p)): string {
  const out: string[] = [`# Data dictionary — ${p.name}`, ''];
  if (p.description.trim()) out.push(p.description.trim(), '');
  const byTable = new Map<string, DictionaryRow[]>();
  for (const r of rows) byTable.set(r.tableId, [...(byTable.get(r.tableId) ?? []), r]);
  for (const [tableId, trs] of byTable) {
    const t = p.tables.find((x) => x.id === tableId);
    if (!t) continue;
    out.push(`## ${t.schema ? t.schema + '.' : ''}${t.name}`, '');
    out.push(`**Kind:** ${t.kind}${t.kind === 'fact' ? ` (${t.fact.factType.replace(/_/g, ' ')})` : ''}${t.kind === 'dimension' ? ` (SCD${t.dimension.scdType})` : ''}  `);
    if (t.kind === 'fact' && t.fact.grain.trim()) out.push(`**Grain:** ${oneLine(t.fact.grain)}  `);
    if (t.description.trim()) out.push(`**Description:** ${oneLine(t.description)}  `);
    out.push('');
    out.push('| Column | Type | Role | Nullable | PII | References | Description |');
    out.push('|---|---|---|---|---|---|---|');
    for (const r of trs) {
      out.push(`| ${mdEscape(r.column)} | ${r.type} | ${r.role} | ${r.nullable ? 'yes' : 'no'} | ${r.pii ? 'yes' : ''} | ${mdEscape(r.references)} | ${mdEscape(r.description)} |`);
    }
    out.push('');
  }
  return out.join('\n');
}

const csvCell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function dictionaryCsv(rows: DictionaryRow[]): string {
  const header = ['schema', 'table', 'kind', 'column', 'type', 'role', 'nullable', 'pii', 'references', 'description'];
  const lines = [header.join(',')];
  for (const r of rows) {
    lines.push(
      [r.schema, r.table, r.kind, r.column, r.type, r.role, r.nullable ? 'true' : 'false', r.pii ? 'true' : 'false', r.references, r.description]
        .map(csvCell)
        .join(','),
    );
  }
  return lines.join('\n') + '\n';
}
