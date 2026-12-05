/**
 * Reserved words that cannot be used as unquoted identifiers. Not exhaustive:
 * the words most likely to show up as table or column names. Pure TS.
 */
import type { Dialect } from './types.ts';

const ANSI_CORE = [
  'all', 'and', 'any', 'as', 'asc', 'between', 'by', 'case', 'check', 'column', 'constraint', 'create', 'cross',
  'current_date', 'current_time', 'current_timestamp', 'current_user', 'default', 'delete', 'desc', 'distinct', 'drop',
  'else', 'end', 'except', 'exists', 'false', 'fetch', 'for', 'foreign', 'from', 'full', 'grant', 'group', 'having',
  'in', 'inner', 'insert', 'intersect', 'into', 'is', 'join', 'left', 'like', 'limit', 'natural', 'not', 'null', 'of',
  'on', 'or', 'order', 'outer', 'primary', 'references', 'right', 'select', 'set', 'table', 'then', 'to', 'true',
  'union', 'unique', 'update', 'user', 'using', 'values', 'when', 'where', 'with',
];

const POSTGRES_EXTRA = [
  'analyse', 'analyze', 'array', 'asymmetric', 'authorization', 'binary', 'both', 'cast', 'collate', 'collation',
  'concurrently', 'current_role', 'current_schema', 'deferrable', 'do', 'freeze', 'ilike', 'initially', 'isnull',
  'lateral', 'leading', 'localtime', 'localtimestamp', 'notnull', 'offset', 'only', 'overlaps', 'placing', 'returning',
  'session_user', 'similar', 'some', 'symmetric', 'tablesample', 'trailing', 'variadic', 'verbose', 'window',
];

const MYSQL_EXTRA = [
  'add', 'alter', 'before', 'call', 'cascade', 'change', 'condition', 'continue', 'convert', 'database', 'databases',
  'describe', 'div', 'each', 'elseif', 'explain', 'force', 'fulltext', 'function', 'generated', 'groups', 'if',
  'ignore', 'index', 'interval', 'key', 'keys', 'kill', 'lead', 'leading', 'leave', 'lines', 'load', 'lock', 'long',
  'match', 'mod', 'option', 'out', 'partition', 'precision', 'range', 'rank', 'read', 'regexp', 'release', 'rename',
  'repeat', 'replace', 'require', 'restrict', 'return', 'revoke', 'rlike', 'row', 'rows', 'schema', 'separator',
  'show', 'signal', 'sql', 'system', 'trailing', 'trigger', 'unlock', 'unsigned', 'usage', 'use', 'while', 'window',
  'write', 'xor', 'zerofill',
];

const SETS: Record<Dialect, Set<string>> = {
  snowflake: new Set(ANSI_CORE),
  bigquery: new Set(ANSI_CORE),
  dlc: new Set(ANSI_CORE),
  postgres: new Set([...ANSI_CORE, ...POSTGRES_EXTRA]),
  mysql: new Set([...ANSI_CORE, ...MYSQL_EXTRA]),
};

export function isReservedWord(name: string, dialect: Dialect): boolean {
  return SETS[dialect].has(name.toLowerCase());
}
