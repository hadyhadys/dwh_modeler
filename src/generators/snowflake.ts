/**
 * Snowflake DDL generator.
 */
import type { Column, LogicalType, Project, Table } from '../domain/types.ts';
import type { GenerateOptions } from './common.ts';
import { alignDefs, colsByIds, foreignKeys, kindLabel, oneLine, orderedTables, pkColumns, sqlQuoteDoubled } from './common.ts';

export function snowflakeType(c: Pick<Column, 'logicalType' | 'precision' | 'scale'>): string {
  const map: Record<LogicalType, string> = {
    string: 'VARCHAR',
    integer: 'NUMBER(38,0)',
    bigint: 'NUMBER(38,0)',
    decimal: `NUMBER(${c.precision ?? 18},${c.scale ?? 2})`,
    float: 'FLOAT',
    boolean: 'BOOLEAN',
    date: 'DATE',
    timestamp: 'TIMESTAMP_NTZ',
    timestamp_tz: 'TIMESTAMP_TZ',
    json: 'VARIANT',
  };
  return map[c.logicalType];
}

function qualified(t: Table): string {
  return t.schema ? `${t.schema}.${t.name}` : t.name;
}

function sequenceName(t: Table, sk: Column): string {
  return `${t.schema ? t.schema + '.' : ''}seq_${t.name}_${sk.name}`;
}

export function generateSnowflake(p: Project, opts: GenerateOptions = {}): string {
  const tables = orderedTables(p, opts);
  const out: string[] = [
    '-- =====================================================================',
    `-- DW Modeler · Snowflake DDL · project: ${oneLine(p.name)}`,
    '-- NOTE: PRIMARY KEY / FOREIGN KEY constraints are informational only in',
    '--       Snowflake (not enforced). They document the model and help BI tools.',
    '-- =====================================================================',
    '',
  ];

  for (const t of tables) {
    const pks = pkColumns(t);
    const strategy = t.physical.snowflake.surrogateKeyStrategy;
    const sk = pks.length === 1 && (pks[0].logicalType === 'integer' || pks[0].logicalType === 'bigint') ? pks[0] : undefined;

    out.push(`-- ${t.name} (${kindLabel(t)})`);
    if (t.kind === 'fact' && t.fact.grain.trim()) out.push(`-- Grain: ${oneLine(t.fact.grain)}`);
    if (sk && strategy === 'sequence') {
      out.push(`CREATE SEQUENCE IF NOT EXISTS ${sequenceName(t, sk)} START = 1 INCREMENT = 1;`);
    }
    out.push(`CREATE OR REPLACE TABLE ${qualified(t)} (`);

    const rows: [string, string][] = t.columns.map((c) => {
      const parts: string[] = [snowflakeType(c)];
      if (c.description.trim()) parts.push(`COMMENT ${sqlQuoteDoubled(oneLine(c.description))}`);
      if (sk && c.id === sk.id) {
        if (strategy === 'autoincrement') parts.push('AUTOINCREMENT START 1 INCREMENT 1');
        if (strategy === 'sequence') parts.push(`DEFAULT ${sequenceName(t, sk)}.NEXTVAL`);
      }
      if (!c.nullable) parts.push('NOT NULL');
      return [`    ${c.name}`, parts.join(' ')];
    });
    const defs = alignDefs(rows);

    if (pks.length > 0) defs.push(`    CONSTRAINT pk_${t.name} PRIMARY KEY (${pks.map((c) => c.name).join(', ')})`);
    for (const fk of foreignKeys(p, t)) {
      defs.push(
        `    CONSTRAINT fk_${t.name}_${fk.column.name} FOREIGN KEY (${fk.column.name}) REFERENCES ${qualified(fk.refTable)} (${fk.refColumn.name})`,
      );
    }
    out.push(defs.join(',\n'));

    const tail: string[] = [];
    const cluster = colsByIds(t, t.physical.snowflake.clusterBy);
    if (cluster.length > 0) tail.push(`CLUSTER BY (${cluster.map((c) => c.name).join(', ')})`);
    if (t.description.trim()) tail.push(`COMMENT = ${sqlQuoteDoubled(oneLine(t.description))}`);
    out.push(tail.length ? `)\n${tail.join('\n')};` : ');');
    out.push('');
  }
  return out.join('\n');
}
