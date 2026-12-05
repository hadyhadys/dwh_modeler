/**
 * Generic model helpers: id generation, defaults, naming, lookups.
 * Pure TS, no React.
 */
import type {
  Column,
  ColumnRole,
  Dialect,
  LogicalType,
  ModelingApproach,
  NamingConvention,
  PhysicalOptions,
  Project,
  ProjectSettings,
  ProjectSummary,
  Relationship,
  Table,
  TableKind,
  Workload,
} from './types.ts';
import { SCHEMA_VERSION } from './types.ts';
import { defaultSchemaFor } from './approaches.ts';

let fallbackCounter = 0;

export function newId(prefix = 'id'): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  const raw =
    c?.randomUUID?.().replace(/-/g, '').slice(0, 12) ??
    `${Date.now().toString(36)}${(fallbackCounter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `${prefix}_${raw}`;
}

export const DEFAULT_NAMING: NamingConvention = {
  factPrefix: 'fact_',
  dimensionPrefix: 'dim_',
  bridgePrefix: 'bridge_',
  stagingPrefix: 'stg_',
  hubPrefix: 'hub_',
  linkPrefix: 'link_',
  satellitePrefix: 'sat_',
  pitPrefix: 'pit_',
  referencePrefix: 'ref_',
  entityPrefix: '',
  widePrefix: 'obt_',
  enforceSnakeCase: true,
};

export interface ProjectSetup {
  workload: Workload;
  modelingApproach: ModelingApproach;
  dialect: Dialect;
}

export const DEFAULT_SETUP: ProjectSetup = { workload: 'olap', modelingApproach: 'kimball', dialect: 'snowflake' };

export function defaultSettings(setup: ProjectSetup = DEFAULT_SETUP): ProjectSettings {
  return {
    workload: setup.workload,
    modelingApproach: setup.modelingApproach,
    namingConvention: { ...DEFAULT_NAMING },
    defaultDialect: setup.dialect,
    defaultSchema: defaultSchemaFor(setup.modelingApproach, setup.dialect),
    dlcUsingIceberg: false,
    dlcEmitNotNull: true,
  };
}

export function defaultPhysical(): PhysicalOptions {
  return {
    snowflake: { clusterBy: [], surrogateKeyStrategy: 'none' },
    bigquery: { partitionGranularity: 'day', clusterBy: [] },
    dlc: { partitions: [], formatVersion: '2', upsertEnabled: false, extraProperties: [] },
    postgres: { identity: true },
    mysql: { autoIncrement: true },
  };
}

export function createProject(name: string, now = new Date().toISOString(), setup: ProjectSetup = DEFAULT_SETUP): Project {
  return {
    schemaVersion: SCHEMA_VERSION,
    id: newId('prj'),
    name,
    description: '',
    createdAt: now,
    updatedAt: now,
    settings: defaultSettings(setup),
    tables: [],
    relationships: [],
    layout: {},
  };
}

export function summarize(p: Project): ProjectSummary {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    tableCount: p.tables.length,
    workload: p.settings.workload,
    modelingApproach: p.settings.modelingApproach,
    defaultDialect: p.settings.defaultDialect,
  };
}

export interface ColumnInit {
  name: string;
  logicalType?: LogicalType;
  role?: ColumnRole;
  nullable?: boolean;
  description?: string;
  precision?: number;
  scale?: number;
  additivity?: Column['additivity'];
  isPII?: boolean;
}

/** Roles whose columns default to NOT NULL. */
const REQUIRED_ROLES = new Set<ColumnRole>(['surrogate_key', 'natural_key', 'hash_key', 'business_key', 'hashdiff', 'load_date', 'record_source']);

export function makeColumn(init: ColumnInit): Column {
  const role = init.role ?? 'attribute';
  const col: Column = {
    id: newId('col'),
    name: init.name,
    logicalType: init.logicalType ?? 'string',
    nullable: init.nullable ?? !REQUIRED_ROLES.has(role),
    description: init.description ?? '',
    role,
    isPII: init.isPII ?? false,
  };
  if (col.logicalType === 'decimal') {
    col.precision = init.precision ?? 18;
    col.scale = init.scale ?? 2;
  }
  if (role === 'measure') col.additivity = init.additivity ?? 'additive';
  return col;
}

export function makeTable(kind: TableKind, name: string, schema: string, columns: Column[] = []): Table {
  return {
    id: newId('tbl'),
    name,
    schema,
    kind,
    description: '',
    columns,
    fact: { grain: '', factType: 'transaction' },
    dimension: { scdType: 1, isConformed: false, isRolePlaying: false, isJunk: false },
    physical: defaultPhysical(),
  };
}

export function prefixFor(kind: TableKind, conv: NamingConvention): string {
  switch (kind) {
    case 'fact':
      return conv.factPrefix;
    case 'dimension':
      return conv.dimensionPrefix;
    case 'bridge':
      return conv.bridgePrefix;
    case 'staging':
      return conv.stagingPrefix;
    case 'hub':
      return conv.hubPrefix;
    case 'link':
      return conv.linkPrefix;
    case 'satellite':
      return conv.satellitePrefix;
    case 'pit':
      return conv.pitPrefix;
    case 'reference':
      return conv.referencePrefix;
    case 'entity':
      return conv.entityPrefix;
    case 'wide':
      return conv.widePrefix;
  }
}

function allPrefixes(conv: NamingConvention): string[] {
  return [
    conv.factPrefix,
    conv.dimensionPrefix,
    conv.bridgePrefix,
    conv.stagingPrefix,
    conv.hubPrefix,
    conv.linkPrefix,
    conv.satellitePrefix,
    conv.pitPrefix,
    conv.referencePrefix,
    conv.entityPrefix,
    conv.widePrefix,
  ];
}

const SNAKE_RE = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;

export function isSnakeCase(name: string): boolean {
  return SNAKE_RE.test(name);
}

export function toSnakeCase(input: string): string {
  return input
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_')
    .toLowerCase();
}

/** Returns the name with the kind prefix applied (no-op when already present). */
export function ensurePrefix(name: string, kind: TableKind, conv: NamingConvention): string {
  const prefix = prefixFor(kind, conv);
  if (!prefix || name.startsWith(prefix)) return name;
  // Strip any other known prefix first (e.g. turning dim_x into fact_x).
  // Longest first so e.g. "sat_" wins over a hypothetical "s_".
  const others = allPrefixes(conv)
    .filter((p) => p && p !== prefix)
    .sort((a, b) => b.length - a.length);
  let base = name;
  for (const o of others) {
    if (base.startsWith(o)) {
      base = base.slice(o.length);
      break;
    }
  }
  return prefix + base;
}

/** Name without the kind prefix, e.g. dim_customer → customer. */
export function baseName(name: string, kind: TableKind, conv: NamingConvention): string {
  const prefix = prefixFor(kind, conv);
  return prefix && name.startsWith(prefix) ? name.slice(prefix.length) : name;
}

export function uniqueName(base: string, taken: Iterable<string>): string {
  const set = new Set(taken);
  if (!set.has(base)) return base;
  let i = 2;
  while (set.has(`${base}_${i}`)) i++;
  return `${base}_${i}`;
}

export function findTable(p: Project, id: string): Table | undefined {
  return p.tables.find((t) => t.id === id);
}

export function findColumn(t: Table | undefined, id: string): Column | undefined {
  return t?.columns.find((c) => c.id === id);
}

/** Roles a relationship may point to. */
export function isKeyRole(role: ColumnRole): boolean {
  return role === 'surrogate_key' || role === 'natural_key' || role === 'hash_key' || role === 'business_key';
}

/** Roles that identify a row on their own (surrogate or hash key). */
export function isIdentifierRole(role: ColumnRole): boolean {
  return role === 'surrogate_key' || role === 'hash_key';
}

/**
 * Primary key columns. Satellites and PIT tables use their parent key plus the
 * load (or snapshot) date; every other kind uses its surrogate or hash key.
 */
export function primaryKeyColumns(t: Table): Column[] {
  if (t.kind === 'satellite' || t.kind === 'pit') {
    const parent = t.columns.filter((c) => c.role === 'foreign_key').slice(0, 1);
    const date = t.columns.filter((c) => c.role === 'load_date').slice(0, 1);
    return parent.length ? [...parent, ...date] : [];
  }
  return t.columns.filter((c) => isIdentifierRole(c.role));
}

export function relationshipsFrom(p: Project, tableId: string): Relationship[] {
  return p.relationships.filter((r) => r.fromTableId === tableId);
}

/** Display string for a logical type, e.g. decimal(18,2). */
export function displayType(c: Pick<Column, 'logicalType' | 'precision' | 'scale'>): string {
  if (c.logicalType === 'decimal') return `decimal(${c.precision ?? 18},${c.scale ?? 2})`;
  return c.logicalType;
}

/** Remove a table and everything that references it. */
export function removeTables(p: Project, ids: string[]): Project {
  const set = new Set(ids);
  const layout = { ...p.layout };
  for (const id of ids) delete layout[id];
  return {
    ...p,
    tables: p.tables.filter((t) => !set.has(t.id)),
    relationships: p.relationships.filter((r) => !set.has(r.fromTableId) && !set.has(r.toTableId)),
    layout,
  };
}

/** Remove a column, plus relationships and physical options that reference it. */
export function removeColumn(p: Project, tableId: string, columnId: string): Project {
  return {
    ...p,
    tables: p.tables.map((t) => (t.id === tableId ? stripColumnRefs({ ...t, columns: t.columns.filter((c) => c.id !== columnId) }, [columnId]) : t)),
    relationships: p.relationships.filter(
      (r) => !(r.fromTableId === tableId && r.fromColumnId === columnId) && !(r.toTableId === tableId && r.toColumnId === columnId),
    ),
  };
}

export function stripColumnRefs(t: Table, columnIds: string[]): Table {
  const gone = new Set(columnIds);
  const ph = t.physical;
  return {
    ...t,
    physical: {
      snowflake: { ...ph.snowflake, clusterBy: ph.snowflake.clusterBy.filter((id) => !gone.has(id)) },
      bigquery: {
        ...ph.bigquery,
        clusterBy: ph.bigquery.clusterBy.filter((id) => !gone.has(id)),
        partitionColumnId: ph.bigquery.partitionColumnId && gone.has(ph.bigquery.partitionColumnId) ? undefined : ph.bigquery.partitionColumnId,
      },
      dlc: { ...ph.dlc, partitions: ph.dlc.partitions.filter((f) => !gone.has(f.columnId)) },
      postgres: { ...ph.postgres },
      mysql: { ...ph.mysql },
    },
  };
}

/** Deep clone with fresh ids everywhere (used for "duplicate project"). */
export function cloneWithNewIds(p: Project, name: string, now = new Date().toISOString()): Project {
  const tableMap = new Map<string, string>();
  const colMap = new Map<string, string>();
  const tables = p.tables.map((t) => {
    const tid = newId('tbl');
    tableMap.set(t.id, tid);
    const columns = t.columns.map((c) => {
      const cid = newId('col');
      colMap.set(c.id, cid);
      return { ...c, id: cid };
    });
    return { ...t, id: tid, columns };
  });
  const mapCol = (id: string) => colMap.get(id) ?? id;
  const remapped = tables.map((t) => ({
    ...t,
    physical: {
      snowflake: { ...t.physical.snowflake, clusterBy: t.physical.snowflake.clusterBy.map(mapCol) },
      bigquery: {
        ...t.physical.bigquery,
        clusterBy: t.physical.bigquery.clusterBy.map(mapCol),
        partitionColumnId: t.physical.bigquery.partitionColumnId ? mapCol(t.physical.bigquery.partitionColumnId) : undefined,
      },
      dlc: {
        ...t.physical.dlc,
        partitions: t.physical.dlc.partitions.map((f) => ({ ...f, columnId: mapCol(f.columnId) })),
        extraProperties: t.physical.dlc.extraProperties.map((kv) => ({ ...kv })),
      },
      postgres: { ...t.physical.postgres },
      mysql: { ...t.physical.mysql },
    },
  }));
  const layout: Record<string, { x: number; y: number }> = {};
  for (const [oldId, pos] of Object.entries(p.layout)) {
    const nid = tableMap.get(oldId);
    if (nid) layout[nid] = { ...pos };
  }
  return {
    ...structuredCloneSafe(p),
    id: newId('prj'),
    name,
    createdAt: now,
    updatedAt: now,
    tables: remapped,
    relationships: p.relationships.map((r) => ({
      ...r,
      id: newId('rel'),
      fromTableId: tableMap.get(r.fromTableId) ?? r.fromTableId,
      toTableId: tableMap.get(r.toTableId) ?? r.toTableId,
      fromColumnId: mapCol(r.fromColumnId),
      toColumnId: mapCol(r.toColumnId),
    })),
    layout,
  };
}

function structuredCloneSafe<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}
