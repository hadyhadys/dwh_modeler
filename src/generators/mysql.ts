/**
 * MySQL 8 DDL generator (OLTP, InnoDB).
 *
 * The table schema is used as the MySQL database. Foreign keys are added with
 * ALTER TABLE after every table exists; InnoDB indexes FK columns itself.
 */
import type { Column, LogicalType, Project, Table } from '../domain/types.ts';
import { isReservedWord } from '../domain/reserved.ts';
import type { GenerateOptions } from './common.ts';
import { alignDefs, foreignKeys, grainOf, kindLabel, limitIdent, oneLine, orderedTables, pkColumns, sqlQuoteMysql, uniqueKeyColumns } from './common.ts';
import { identityColumn } from './postgres.ts';

/** MySQL identifiers are limited to 64 characters. */
const MAX_IDENT = 64;

export function mysqlType(c: Pick<Column, 'logicalType' | 'precision' | 'scale'>): string {
  // MySQL DECIMAL allows precision up to 65 and scale up to 30.
  const precision = Math.min(c.precision ?? 18, 65);
  const scale = Math.min(c.scale ?? 2, 30, precision);
  const map: Record<LogicalType, string> = {
    string: 'VARCHAR(255)',
    integer: 'INT',
    bigint: 'BIGINT',
    decimal: `DECIMAL(${precision},${scale})`,
    float: 'DOUBLE',
    boolean: 'BOOLEAN',
    date: 'DATE',
    timestamp: 'DATETIME(6)',
    timestamp_tz: 'TIMESTAMP(6)',
    json: 'JSON',
  };
  return map[c.logicalType];
}

/** Backtick reserved words and names that are not plain identifiers. */
export function myIdent(name: string): string {
  return isReservedWord(name, 'mysql') || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? `\`${name.replace(/`/g, '``')}\`` : name;
}

function qualified(t: Table): string {
  return t.schema ? `${myIdent(t.schema)}.${myIdent(t.name)}` : myIdent(t.name);
}

const cols = (cs: Column[]) => cs.map((c) => myIdent(c.name)).join(', ');

export function generateMysql(p: Project, opts: GenerateOptions = {}): string {
  const tables = orderedTables(p, opts);
  const out: string[] = [
    '-- =====================================================================',
    `-- DW Modeler · MySQL 8 DDL (InnoDB) · project: ${oneLine(p.name)}`,
    '-- Each schema is created as a MySQL database. Foreign keys are added',
    '-- after all tables. TIMESTAMP columns are limited to 1970-2038.',
    '-- =====================================================================',
    '',
  ];

  const schemas = [...new Set(tables.map((t) => t.schema).filter(Boolean))];
  for (const s of schemas) out.push(`CREATE DATABASE IF NOT EXISTS ${myIdent(s)};`);
  if (schemas.length) out.push('');

  for (const t of tables) {
    const pks = pkColumns(t);
    const autoInc = t.physical.mysql.autoIncrement ? identityColumn(t) : undefined;
    out.push(`-- ${t.name} (${kindLabel(t)})`);
    if (grainOf(t)) out.push(`-- Grain: ${grainOf(t)}`);
    out.push(`CREATE TABLE IF NOT EXISTS ${qualified(t)} (`);
    const rows: [string, string][] = t.columns.map((c) => {
      const parts = [mysqlType(c)];
      if (!c.nullable) parts.push('NOT NULL');
      if (autoInc && c.id === autoInc.id) parts.push('AUTO_INCREMENT');
      if (c.description.trim()) parts.push(`COMMENT ${sqlQuoteMysql(oneLine(c.description))}`);
      return [`    ${myIdent(c.name)}`, parts.join(' ')];
    });
    const defs = alignDefs(rows);
    if (pks.length > 0) defs.push(`    PRIMARY KEY (${cols(pks)})`);
    const uq = uniqueKeyColumns(t);
    if (uq.length > 0) defs.push(`    UNIQUE KEY ${limitIdent(`uq_${t.name}_${uq.map((c) => c.name).join('_')}`, MAX_IDENT)} (${cols(uq)})`);
    out.push(defs.join(',\n'));
    const tail = ['ENGINE=InnoDB', 'DEFAULT CHARSET=utf8mb4'];
    if (t.description.trim()) tail.push(`COMMENT=${sqlQuoteMysql(oneLine(t.description))}`);
    out.push(`) ${tail.join(' ')};`);
    out.push('');
  }

  const fkLines: string[] = [];
  for (const t of tables) {
    for (const fk of foreignKeys(p, t)) {
      fkLines.push(
        `ALTER TABLE ${qualified(t)} ADD CONSTRAINT ${limitIdent(`fk_${t.name}_${fk.column.name}`, MAX_IDENT)} FOREIGN KEY (${myIdent(fk.column.name)}) REFERENCES ${qualified(fk.refTable)} (${myIdent(fk.refColumn.name)});`,
      );
    }
  }
  if (fkLines.length) out.push('-- Foreign keys', ...fkLines, '');
  return out.join('\n');
}
