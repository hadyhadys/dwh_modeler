/**
 * BigQuery DDL generator.
 */
import type { Column, LogicalType, Project, Table } from '../domain/types.ts';
import { findColumn } from '../domain/model.ts';
import type { GenerateOptions } from './common.ts';
import { alignDefs, colsByIds, foreignKeys, kindLabel, oneLine, orderedTables, pkColumns, sqlQuoteDouble } from './common.ts';

export function bigqueryType(c: Pick<Column, 'logicalType' | 'precision' | 'scale'>): string {
  if (c.logicalType === 'decimal') {
    const p = c.precision ?? 18;
    const s = c.scale ?? 2;
    // NUMERIC: precision ≤ 38, scale ≤ 9, integer digits ≤ 29.
    const big = p > 38 || s > 9 || p - s > 29;
    return `${big ? 'BIGNUMERIC' : 'NUMERIC'}(${p}, ${s})`;
  }
  const map: Record<Exclude<LogicalType, 'decimal'>, string> = {
    string: 'STRING',
    integer: 'INT64',
    bigint: 'INT64',
    float: 'FLOAT64',
    boolean: 'BOOL',
    date: 'DATE',
    timestamp: 'DATETIME',
    timestamp_tz: 'TIMESTAMP',
    json: 'JSON',
  };
  return map[c.logicalType];
}

function qualified(p: Project, t: Table): string {
  const parts = [p.settings.bigqueryProjectId, t.schema, t.name].filter((x): x is string => !!x && x.length > 0);
  return `\`${parts.join('.')}\``;
}

/** PARTITION BY expression for the table, or null when not partitioned / invalid. */
export function bigqueryPartitionExpr(t: Table): string | null {
  const { partitionColumnId, partitionGranularity: g } = t.physical.bigquery;
  if (!partitionColumnId) return null;
  const c = findColumn(t, partitionColumnId);
  if (!c) return null;
  const unit = g.toUpperCase();
  switch (c.logicalType) {
    case 'date':
      if (g === 'day' || g === 'hour') return c.name;
      return `DATE_TRUNC(${c.name}, ${unit})`;
    case 'timestamp': // DATETIME
      if (g === 'day') return `DATE(${c.name})`;
      return `DATETIME_TRUNC(${c.name}, ${unit})`;
    case 'timestamp_tz': // TIMESTAMP
      if (g === 'day') return `DATE(${c.name})`;
      return `TIMESTAMP_TRUNC(${c.name}, ${unit})`;
    default:
      return null;
  }
}

export function generateBigQuery(p: Project, opts: GenerateOptions = {}): string {
  const tables = orderedTables(p, opts);
  const out: string[] = [
    '-- =====================================================================',
    `-- DW Modeler · BigQuery DDL · project: ${oneLine(p.name)}`,
    '-- PRIMARY KEY / FOREIGN KEY constraints are NOT ENFORCED in BigQuery;',
    '-- they are used by the query optimizer and for documentation.',
    '-- =====================================================================',
    '',
  ];

  for (const t of tables) {
    out.push(`-- ${t.name} (${kindLabel(t)})`);
    if (t.kind === 'fact' && t.fact.grain.trim()) out.push(`-- Grain: ${oneLine(t.fact.grain)}`);
    out.push(`CREATE OR REPLACE TABLE ${qualified(p, t)} (`);

    const rows: [string, string][] = t.columns.map((c) => {
      const parts = [bigqueryType(c)];
      if (!c.nullable) parts.push('NOT NULL');
      if (c.description.trim()) parts.push(`OPTIONS(description=${sqlQuoteDouble(oneLine(c.description))})`);
      return [`  ${c.name}`, parts.join(' ')];
    });
    const defs = alignDefs(rows);
    const pks = pkColumns(t);
    if (pks.length > 0) defs.push(`  PRIMARY KEY (${pks.map((c) => c.name).join(', ')}) NOT ENFORCED`);
    for (const fk of foreignKeys(p, t)) {
      defs.push(`  FOREIGN KEY (${fk.column.name}) REFERENCES ${qualified(p, fk.refTable)}(${fk.refColumn.name}) NOT ENFORCED`);
    }
    out.push(defs.join(',\n'));

    const tail: string[] = [];
    const part = bigqueryPartitionExpr(t);
    if (part) tail.push(`PARTITION BY ${part}`);
    const cluster = colsByIds(t, t.physical.bigquery.clusterBy);
    if (cluster.length > 0) {
      tail.push(`CLUSTER BY ${cluster.slice(0, 4).map((c) => c.name).join(', ')}`);
      if (cluster.length > 4) tail.push(`-- WARNING: BigQuery allows max 4 clustering columns; dropped: ${cluster.slice(4).map((c) => c.name).join(', ')}`);
    }
    if (t.description.trim()) tail.push(`OPTIONS(description=${sqlQuoteDouble(oneLine(t.description))})`);
    out.push(tail.length ? `)\n${tail.join('\n')};` : ');');
    out.push('');
  }
  return out.join('\n');
}
