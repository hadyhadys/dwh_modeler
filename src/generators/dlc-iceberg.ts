/**
 * Tencent Cloud DLC — Iceberg native table DDL (Spark SQL engine).
 *
 * DLC's Iceberg syntax is based on Iceberg 0.13.x: only long-standing DDL is
 * used (PARTITIONED BY transforms, TBLPROPERTIES). No PK/FK constraints exist,
 * so key information is emitted as SQL comments and column COMMENTs.
 */
import type { Column, DlcPartitionField, LogicalType, Project, Table } from '../domain/types.ts';
import { findColumn } from '../domain/model.ts';
import type { GenerateOptions } from './common.ts';
import { alignDefs, foreignKeys, kindLabel, oneLine, orderedTables, pkColumns, sqlQuoteBackslash } from './common.ts';

export function dlcType(c: Pick<Column, 'logicalType' | 'precision' | 'scale'>): string {
  const map: Record<LogicalType, string> = {
    string: 'string',
    integer: 'int',
    bigint: 'bigint',
    decimal: `decimal(${c.precision ?? 18},${c.scale ?? 2})`,
    float: 'double',
    boolean: 'boolean',
    date: 'date',
    timestamp: 'timestamp',
    timestamp_tz: 'timestamp',
    json: 'string',
  };
  return map[c.logicalType];
}

const bt = (s: string) => `\`${s.replace(/`/g, '``')}\``;

function qualified(p: Project, t: Table): string {
  const parts = [p.settings.dlcCatalog, t.schema, t.name].filter((x): x is string => !!x && x.trim().length > 0);
  return parts.map(bt).join('.');
}

export function dlcPartitionExpr(t: Table, f: DlcPartitionField): string | null {
  const c = findColumn(t, f.columnId);
  if (!c) return null;
  const col = bt(c.name);
  switch (f.transform) {
    case 'identity':
      return col;
    case 'years':
    case 'months':
    case 'days':
    case 'hours':
      return `${f.transform}(${col})`;
    case 'bucket':
      return `bucket(${f.param ?? 16}, ${col})`;
    case 'truncate':
      return `truncate(${f.param ?? 10}, ${col})`;
  }
}

/** Whether upsert is a sensible default for this table (SCD1/2 dims, accumulating snapshots). */
export function suggestsUpsert(t: Table): boolean {
  return (
    (t.kind === 'dimension' && (t.dimension.scdType === 1 || t.dimension.scdType === 2)) ||
    (t.kind === 'fact' && t.fact.factType === 'accumulating_snapshot')
  );
}

export function generateDlcIceberg(p: Project, opts: GenerateOptions = {}): string {
  const tables = orderedTables(p, opts);
  const out: string[] = [
    '-- =====================================================================',
    `-- DW Modeler · Tencent Cloud DLC · project: ${oneLine(p.name)}`,
    '-- Target: DLC native tables (Apache Iceberg), Spark SQL engine.',
    '-- Iceberg DDL kept to features available in Iceberg 0.13.x.',
    '-- Verify TBLPROPERTIES against your team\'s DLC engine version before use.',
    '-- Iceberg has no PK/FK constraints: keys are documented in comments.',
    '-- =====================================================================',
    '',
  ];

  for (const t of tables) {
    const pks = pkColumns(t);
    const fks = foreignKeys(p, t);
    const fkByCol = new Map(fks.map((f) => [f.column.id, f]));
    const pkIds = new Set(pks.map((c) => c.id));

    out.push(`-- Table: ${t.name} (${kindLabel(t)})`);
    if (t.kind === 'fact' && t.fact.grain.trim()) out.push(`-- Grain: ${oneLine(t.fact.grain)}`);
    if (pks.length) out.push(`-- PK: ${pks.map((c) => c.name).join(', ')}`);
    for (const f of fks) {
      out.push(`-- FK: ${f.column.name} -> ${f.refTable.name}.${f.refColumn.name}${f.rel.roleName ? ` (role: ${f.rel.roleName})` : ''}`);
    }
    out.push(`CREATE TABLE IF NOT EXISTS ${qualified(p, t)} (`);

    const rows: [string, string][] = t.columns.map((c) => {
      const tags: string[] = [];
      if (pkIds.has(c.id)) tags.push('[PK]');
      const fk = fkByCol.get(c.id);
      if (fk) tags.push(`[FK -> ${fk.refTable.name}.${fk.refColumn.name}]`);
      const comment = oneLine([...tags, c.description].filter(Boolean).join(' '));
      const parts = [dlcType(c)];
      if (!c.nullable && p.settings.dlcEmitNotNull) parts.push('NOT NULL');
      if (comment) parts.push(`COMMENT ${sqlQuoteBackslash(comment)}`);
      return [`  ${bt(c.name)}`, parts.join(' ')];
    });
    out.push(alignDefs(rows).join(',\n'));
    out.push(')');

    if (p.settings.dlcUsingIceberg) out.push('USING iceberg');
    if (t.description.trim()) out.push(`COMMENT ${sqlQuoteBackslash(oneLine(t.description))}`);

    const parts = t.physical.dlc.partitions.map((f) => dlcPartitionExpr(t, f)).filter((x): x is string => !!x);
    if (parts.length) out.push(`PARTITIONED BY (${parts.join(', ')})`);

    const props: [string, string][] = [['format-version', t.physical.dlc.formatVersion]];
    if (t.physical.dlc.upsertEnabled) props.push(['write.upsert.enabled', 'true']);
    for (const kv of t.physical.dlc.extraProperties) {
      if (kv.key.trim()) props.push([kv.key.trim(), kv.value]);
    }
    out.push('TBLPROPERTIES (');
    out.push(props.map(([k, v]) => `  ${sqlQuoteBackslash(k)} = ${sqlQuoteBackslash(v)}`).join(',\n'));
    out.push(');');
    out.push('');
  }
  return out.join('\n');
}
