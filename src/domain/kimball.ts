/**
 * Kimball helpers: SCD2 columns, audit columns, dim_date generator, table
 * templates and FK auto-creation when relating tables.
 */
import type { Column, ModelingApproach, NamingConvention, Project, Relationship, ScdType, Table, TableKind } from './types.ts';
import { isVault } from './approaches.ts';
import {
  DEFAULT_NAMING,
  baseName,
  ensurePrefix,
  findColumn,
  findTable,
  isIdentifierRole,
  isKeyRole,
  makeColumn,
  makeTable,
  newId,
  primaryKeyColumns,
  toSnakeCase,
  uniqueName,
} from './model.ts';

// ---------------------------------------------------------------------------
// SCD2
// ---------------------------------------------------------------------------

export const SCD2_COLUMN_NAMES = ['valid_from', 'valid_to', 'is_current'] as const;

export function scd2Columns(): Column[] {
  return [
    makeColumn({ name: 'valid_from', logicalType: 'timestamp', role: 'scd_meta', nullable: false, description: 'Start of the validity window for this version of the row.' }),
    makeColumn({ name: 'valid_to', logicalType: 'timestamp', role: 'scd_meta', nullable: true, description: 'End of the validity window (NULL or far-future date for the current version).' }),
    makeColumn({ name: 'is_current', logicalType: 'boolean', role: 'scd_meta', nullable: false, description: 'TRUE for the current version of the row.' }),
  ];
}

/** Which SCD2 meta columns are missing (by name). */
export function missingScd2Columns(t: Table): string[] {
  const names = new Set(t.columns.map((c) => c.name));
  return SCD2_COLUMN_NAMES.filter((n) => !names.has(n));
}

/** Adds any missing SCD2 meta columns, inserted before audit columns. */
export function addScd2Columns(t: Table): Table {
  const missing = new Set(missingScd2Columns(t));
  if (missing.size === 0) return t;
  const toAdd = scd2Columns().filter((c) => missing.has(c.name as (typeof SCD2_COLUMN_NAMES)[number]));
  const firstAudit = t.columns.findIndex((c) => c.role === 'audit');
  const cols = [...t.columns];
  if (firstAudit === -1) cols.push(...toAdd);
  else cols.splice(firstAudit, 0, ...toAdd);
  return { ...t, columns: cols };
}

/** SCD2 meta columns currently on the table (by name, role scd_meta). */
export function scd2ColumnIds(t: Table): string[] {
  const names = new Set<string>(SCD2_COLUMN_NAMES);
  return t.columns.filter((c) => c.role === 'scd_meta' && names.has(c.name)).map((c) => c.id);
}

export function removeScd2Columns(t: Table): Table {
  const ids = new Set(scd2ColumnIds(t));
  return { ...t, columns: t.columns.filter((c) => !ids.has(c.id)) };
}

/**
 * Change SCD type. Switching to 2 adds meta columns. Switching away from 2
 * keeps them unless `removeMeta` is true (UI asks the user).
 */
export function setScdType(t: Table, scdType: ScdType, removeMeta = false): Table {
  let next: Table = { ...t, dimension: { ...t.dimension, scdType } };
  if (scdType === 2) next = addScd2Columns(next);
  else if (removeMeta) next = removeScd2Columns(next);
  return next;
}

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------

export function auditColumns(): Column[] {
  return [
    makeColumn({ name: 'created_at', logicalType: 'timestamp', role: 'audit', nullable: false, description: 'Timestamp the row was inserted by the load process.' }),
    makeColumn({ name: 'updated_at', logicalType: 'timestamp', role: 'audit', nullable: false, description: 'Timestamp the row was last updated by the load process.' }),
  ];
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

export function generateDimDate(schema: string, conv: NamingConvention = DEFAULT_NAMING): Table {
  const name = ensurePrefix('date', 'dimension', conv);
  const c = makeColumn;
  const t = makeTable('dimension', name, schema, [
    c({ name: 'date_key', logicalType: 'integer', role: 'surrogate_key', nullable: false, description: 'Surrogate key in YYYYMMDD format, e.g. 20240131.' }),
    c({ name: 'full_date', logicalType: 'date', role: 'natural_key', nullable: false, description: 'Calendar date.' }),
    c({ name: 'day_of_week', logicalType: 'integer', nullable: false, description: 'ISO day of week, 1 = Monday … 7 = Sunday.' }),
    c({ name: 'day_name', logicalType: 'string', nullable: false, description: 'Day name, e.g. Monday.' }),
    c({ name: 'day_of_month', logicalType: 'integer', nullable: false, description: 'Day of month, 1–31.' }),
    c({ name: 'week_of_year', logicalType: 'integer', nullable: false, description: 'ISO week number, 1–53.' }),
    c({ name: 'month', logicalType: 'integer', nullable: false, description: 'Month number, 1–12.' }),
    c({ name: 'month_name', logicalType: 'string', nullable: false, description: 'Month name, e.g. January.' }),
    c({ name: 'quarter', logicalType: 'integer', nullable: false, description: 'Calendar quarter, 1–4.' }),
    c({ name: 'year', logicalType: 'integer', nullable: false, description: 'Calendar year.' }),
    c({ name: 'is_weekend', logicalType: 'boolean', nullable: false, description: 'TRUE on Saturday and Sunday.' }),
    c({ name: 'is_holiday', logicalType: 'boolean', nullable: false, description: 'TRUE on public holidays (populate from a holiday calendar).' }),
    c({ name: 'fiscal_year', logicalType: 'integer', nullable: false, description: 'Fiscal year (configure fiscal calendar start in the load logic).' }),
    c({ name: 'fiscal_quarter', logicalType: 'integer', nullable: false, description: 'Fiscal quarter, 1–4.' }),
  ]);
  t.description = 'Standard calendar date dimension, one row per day.';
  t.dimension = { scdType: 0, isConformed: true, isRolePlaying: true, isJunk: false };
  t.physical.snowflake.surrogateKeyStrategy = 'none';
  return t;
}

export function newScd2Dimension(rawName: string, schema: string, conv: NamingConvention = DEFAULT_NAMING): Table {
  const name = ensurePrefix(toSnakeCase(rawName) || 'new_dimension', 'dimension', conv);
  const base = baseName(name, 'dimension', conv);
  const t = makeTable('dimension', name, schema, [
    makeColumn({ name: `${base}_sk`, logicalType: 'bigint', role: 'surrogate_key', nullable: false, description: `Surrogate key for ${base}.` }),
    makeColumn({ name: `${base}_id`, logicalType: 'string', role: 'natural_key', nullable: false, description: `Natural (business) key of ${base} from the source system.` }),
    makeColumn({ name: `${base}_name`, logicalType: 'string', description: '' }),
    ...scd2Columns(),
    ...auditColumns(),
  ]);
  t.dimension.scdType = 2;
  t.physical.snowflake.surrogateKeyStrategy = 'autoincrement';
  t.physical.dlc.upsertEnabled = true;
  return t;
}

export function newTransactionFact(rawName: string, schema: string, conv: NamingConvention = DEFAULT_NAMING): Table {
  const name = ensurePrefix(toSnakeCase(rawName) || 'new_fact', 'fact', conv);
  const base = baseName(name, 'fact', conv);
  const t = makeTable('fact', name, schema, [
    makeColumn({ name: `${base}_sk`, logicalType: 'bigint', role: 'surrogate_key', nullable: false, description: `Surrogate key for ${base} fact rows.` }),
    makeColumn({ name: 'date_key', logicalType: 'integer', role: 'foreign_key', nullable: false, description: 'FK slot → dim_date. Connect it to a dimension.' }),
    makeColumn({ name: `${base}_number`, logicalType: 'string', role: 'degenerate_dimension', nullable: false, description: 'Degenerate dimension: transaction identifier with no dimension table.' }),
    makeColumn({ name: 'amount', logicalType: 'decimal', precision: 18, scale: 2, role: 'measure', additivity: 'additive', nullable: false, description: 'Example additive measure.' }),
    ...auditColumns(),
  ]);
  t.fact = { grain: `One row per ${base.replace(/_/g, ' ')} transaction.`, factType: 'transaction' };
  return t;
}

/** Data Vault load metadata: load date, optional load end date (DV 1.0 satellites) and record source. */
export function vaultMetaColumns(withEndDate = false): Column[] {
  const cols = [makeColumn({ name: 'load_date', logicalType: 'timestamp', role: 'load_date', description: 'When the row was loaded into the vault.' })];
  if (withEndDate) cols.push(makeColumn({ name: 'load_end_date', logicalType: 'timestamp', role: 'load_end_date', nullable: true, description: 'When this satellite row was superseded (NULL for the current row).' }));
  cols.push(makeColumn({ name: 'record_source', logicalType: 'string', role: 'record_source', description: 'Source system the row was loaded from.' }));
  return cols;
}

/** Hub or link key: a hash key in Data Vault 2.0, a sequence surrogate key in 1.0. */
export function vaultKeyColumn(base: string, approach: ModelingApproach): Column {
  return approach === 'data_vault_2'
    ? makeColumn({ name: `${base}_hk`, logicalType: 'string', role: 'hash_key', description: `Hash of the business key(s) of ${base}.` })
    : makeColumn({ name: `${base}_sk`, logicalType: 'bigint', role: 'surrogate_key', description: `Sequence surrogate key of ${base}.` });
}

/** Blank table of a given kind with a sensible starter column set for the approach. */
export function newBlankTable(kind: TableKind, schema: string, taken: string[], conv: NamingConvention = DEFAULT_NAMING, approach: ModelingApproach = 'kimball'): Table {
  const name = uniqueName(ensurePrefix('new', kind, conv), taken);
  const base = baseName(name, kind, conv) || name;
  const vault = isVault(approach);
  const cols: Column[] = [];
  switch (kind) {
    case 'fact':
    case 'dimension':
      cols.push(makeColumn({ name: `${base}_sk`, logicalType: 'bigint', role: 'surrogate_key', nullable: false }));
      if (kind === 'dimension') cols.push(makeColumn({ name: `${base}_id`, logicalType: 'string', role: 'natural_key', nullable: false }));
      break;
    case 'bridge':
      if (vault) {
        cols.push(makeColumn({ name: 'snapshot_date', logicalType: 'date', role: 'load_date', description: 'Snapshot date of the bridge row.' }));
      } else {
        cols.push(makeColumn({ name: 'group_key', logicalType: 'bigint', role: 'foreign_key', nullable: false }));
        cols.push(makeColumn({ name: 'member_key', logicalType: 'bigint', role: 'foreign_key', nullable: false }));
        cols.push(makeColumn({ name: 'weighting_factor', logicalType: 'decimal', precision: 9, scale: 6, role: 'measure', additivity: 'additive', nullable: true }));
      }
      break;
    case 'staging':
      cols.push(makeColumn({ name: 'source_id', logicalType: 'string', role: vault ? 'business_key' : 'natural_key', nullable: false }));
      break;
    case 'hub':
      cols.push(vaultKeyColumn(base, approach));
      cols.push(makeColumn({ name: `${base}_id`, logicalType: 'string', role: 'business_key', description: `Business key of ${base}.` }));
      cols.push(...vaultMetaColumns());
      break;
    case 'link':
      cols.push(vaultKeyColumn(base, approach));
      cols.push(...vaultMetaColumns());
      break;
    case 'satellite':
      cols.push(...vaultMetaColumns(approach === 'data_vault'));
      if (approach === 'data_vault_2') cols.splice(1, 0, makeColumn({ name: 'hashdiff', logicalType: 'string', role: 'hashdiff', description: 'Hash of all descriptive attributes, used to detect changes.' }));
      break;
    case 'pit':
      cols.push(makeColumn({ name: 'snapshot_date', logicalType: 'date', role: 'load_date', description: 'Snapshot date of the PIT row.' }));
      break;
    case 'reference':
      if (vault) {
        cols.push(makeColumn({ name: `${base}_code`, logicalType: 'string', role: 'business_key' }));
      } else {
        cols.push(makeColumn({ name: `${base}_id`, logicalType: 'integer', role: 'surrogate_key' }));
        cols.push(makeColumn({ name: `${base}_code`, logicalType: 'string', role: 'natural_key' }));
      }
      cols.push(makeColumn({ name: `${base}_name`, logicalType: 'string' }));
      break;
    case 'entity':
      cols.push(makeColumn({ name: `${base}_id`, logicalType: 'bigint', role: 'surrogate_key' }));
      cols.push(...auditColumns());
      break;
    case 'wide':
      cols.push(makeColumn({ name: `${base}_id`, logicalType: 'string', role: 'natural_key' }));
      break;
  }
  const t = makeTable(kind, name, schema, cols);
  if (kind === 'dimension') t.physical.snowflake.surrogateKeyStrategy = 'autoincrement';
  return t;
}

// ---------------------------------------------------------------------------
// Relationships / FK auto-creation
// ---------------------------------------------------------------------------

export interface ConnectRequest {
  sourceTableId: string;
  sourceColumnId: string | null;
  targetTableId: string;
  /** null when dropped on the table header instead of a column. */
  targetColumnId: string | null;
}

export type ConnectResult =
  | { ok: true; project: Project; relationship: Relationship; createdColumnId?: string }
  | { ok: false; error: string };

/**
 * Resolve a drag-connection on the canvas into a relationship.
 *
 * Rules:
 *  - The side whose column is a key (SK/NK) is the referenced ("to") side.
 *  - When dropped on a table header (no target column), the referencing side
 *    gets an FK column named after the referenced SK (e.g. customer_sk), which
 *    is created if it does not exist yet.
 *  - Role names are suggested when the same dimension is referenced twice.
 */
export function connectTables(p: Project, req: ConnectRequest): ConnectResult {
  if (req.sourceTableId === req.targetTableId) return { ok: false, error: 'A table cannot reference itself here.' };
  const src = findTable(p, req.sourceTableId);
  const tgt = findTable(p, req.targetTableId);
  if (!src || !tgt) return { ok: false, error: 'Table not found.' };
  const srcCol = req.sourceColumnId ? findColumn(src, req.sourceColumnId) : undefined;
  const tgtCol = req.targetColumnId ? findColumn(tgt, req.targetColumnId) : undefined;

  let fromTable: Table;
  let toTable: Table;
  let fromCol: Column | undefined;
  let toCol: Column | undefined;

  if (srcCol && tgtCol) {
    const srcKey = isKeyRole(srcCol.role);
    const tgtKey = isKeyRole(tgtCol.role);
    if (srcKey && !tgtKey) {
      fromTable = tgt; fromCol = tgtCol; toTable = src; toCol = srcCol;
    } else {
      fromTable = src; fromCol = srcCol; toTable = tgt; toCol = tgtCol;
    }
  } else if (srcCol && !tgtCol) {
    if (isKeyRole(srcCol.role)) {
      // Drag from a dim key onto a fact header → create FK in the fact.
      toTable = src; toCol = srcCol; fromTable = tgt; fromCol = undefined;
    } else {
      const pk = primaryKeyColumns(tgt)[0];
      if (!pk) return { ok: false, error: `${tgt.name} has no key to reference.` };
      fromTable = src; fromCol = srcCol; toTable = tgt; toCol = pk;
    }
  } else if (isParentKind(src.kind) && isChildKind(tgt.kind)) {
    // Header to header from a parent (dimension, hub, …) onto a child (fact, satellite, …):
    // the child references the parent.
    const pk = primaryKeyColumns(src)[0];
    if (!pk) return { ok: false, error: `${src.name} has no key to reference.` };
    fromTable = tgt; toTable = src; toCol = pk; fromCol = undefined;
  } else {
    // Header to header: source references target's key.
    const pk = primaryKeyColumns(tgt)[0];
    if (!pk) return { ok: false, error: `${tgt.name} has no key to reference.` };
    fromTable = src; toTable = tgt; toCol = pk; fromCol = undefined;
  }

  if (!toCol) return { ok: false, error: 'Could not determine the referenced column.' };

  let project = p;
  let createdColumnId: string | undefined;
  const existingRels = p.relationships.filter((r) => r.fromTableId === fromTable.id && r.toTableId === toTable.id);

  if (!fromCol) {
    // Reuse a same-named FK column that isn't related yet, otherwise create one.
    const usedFromCols = new Set(p.relationships.filter((r) => r.fromTableId === fromTable.id).map((r) => r.fromColumnId));
    const sameName = fromTable.columns.find((c) => c.name === toCol!.name && !usedFromCols.has(c.id));
    if (sameName) {
      fromCol = sameName;
    } else {
      const name = uniqueName(toCol.name, fromTable.columns.map((c) => c.name));
      const fk = makeColumn({
        name,
        logicalType: toCol.logicalType,
        precision: toCol.precision,
        scale: toCol.scale,
        role: 'foreign_key',
        nullable: false,
        description: `FK → ${toTable.name}.${toCol.name}`,
      });
      createdColumnId = fk.id;
      fromCol = fk;
      const cols = [...fromTable.columns];
      const lastKeyIdx = findLastIndex(cols, (c) => isIdentifierRole(c.role) || c.role === 'foreign_key');
      cols.splice(lastKeyIdx + 1, 0, fk);
      const updated: Table = { ...fromTable, columns: cols };
      project = { ...project, tables: project.tables.map((t) => (t.id === updated.id ? updated : t)) };
    }
  }

  if (p.relationships.some((r) => r.fromTableId === fromTable.id && r.fromColumnId === fromCol!.id)) {
    return { ok: false, error: `${fromTable.name}.${fromCol.name} already has a relationship.` };
  }

  // Mark the referencing column as FK if it was a plain attribute.
  if (fromCol.role === 'attribute') {
    const fcId = fromCol.id;
    project = {
      ...project,
      tables: project.tables.map((t) =>
        t.id === fromTable.id ? { ...t, columns: t.columns.map((c) => (c.id === fcId ? { ...c, role: 'foreign_key' as const } : c)) } : t,
      ),
    };
  }

  const roleName = existingRels.length > 0 ? suggestRoleName(fromCol.name, toTable.name) : '';
  const rel: Relationship = {
    id: newId('rel'),
    fromTableId: fromTable.id,
    fromColumnId: fromCol.id,
    toTableId: toTable.id,
    toColumnId: toCol.id,
    cardinality: 'many_to_one',
    roleName,
  };
  project = { ...project, relationships: [...project.relationships, rel] };
  return { ok: true, project, relationship: rel, createdColumnId };
}

/** Kinds that are usually referenced by others. */
function isParentKind(k: TableKind): boolean {
  return k === 'dimension' || k === 'hub' || k === 'reference';
}

/** Kinds that usually hold the foreign keys. */
function isChildKind(k: TableKind): boolean {
  return k === 'fact' || k === 'link' || k === 'satellite' || k === 'pit' || k === 'bridge';
}

function suggestRoleName(fkName: string, toTableName: string): string {
  return fkName.replace(/_(sk|key|id)$/, '') || toTableName;
}

function findLastIndex<T>(arr: T[], pred: (v: T) => boolean): number {
  for (let i = arr.length - 1; i >= 0; i--) if (pred(arr[i])) return i;
  return -1;
}
