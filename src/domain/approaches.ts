/**
 * Workloads, target databases and modeling approaches, and how they relate:
 * which databases fit a workload, which approaches fit a workload, and which
 * table kinds and column roles each approach uses. Pure TS.
 */
import type { ColumnRole, Dialect, ModelingApproach, TableKind, Workload } from './types.ts';
import { DIALECTS, MODELING_APPROACHES } from './types.ts';

export interface WorkloadInfo {
  label: string;
  title: string;
  description: string;
}

export const WORKLOAD_INFO: Record<Workload, WorkloadInfo> = {
  olap: {
    label: 'OLAP',
    title: 'Analytics / data warehouse',
    description: 'Read-heavy reporting and analysis over history: warehouses and lakehouses.',
  },
  oltp: {
    label: 'OLTP',
    title: 'Transactional / application database',
    description: 'Many small reads and writes from an application, with enforced keys and constraints.',
  },
};

export interface DialectInfo {
  label: string;
  workloads: Workload[];
  description: string;
}

export const DIALECT_INFO: Record<Dialect, DialectInfo> = {
  snowflake: { label: 'Snowflake', workloads: ['olap'], description: 'Cloud data warehouse.' },
  bigquery: { label: 'BigQuery', workloads: ['olap'], description: 'Google Cloud serverless warehouse.' },
  dlc: { label: 'Tencent DLC (Iceberg)', workloads: ['olap'], description: 'Tencent Cloud Data Lake Compute, Iceberg native tables, Spark SQL.' },
  postgres: { label: 'PostgreSQL', workloads: ['oltp'], description: 'Open-source relational database.' },
  mysql: { label: 'MySQL', workloads: ['oltp'], description: 'Open-source relational database (InnoDB).' },
};

export interface ApproachInfo {
  label: string;
  workloads: Workload[];
  description: string;
  /** Table kinds offered for this approach, in toolbar order. */
  kinds: TableKind[];
  /** Column roles offered for this approach. */
  roles: ColumnRole[];
  defaultSchema: string;
}

const VAULT_ROLES: ColumnRole[] = ['hash_key', 'business_key', 'foreign_key', 'hashdiff', 'load_date', 'record_source', 'attribute', 'audit'];

export const APPROACH_INFO: Record<ModelingApproach, ApproachInfo> = {
  kimball: {
    label: 'Kimball (dimensional)',
    workloads: ['olap'],
    description: 'Star schemas: fact tables at a declared grain, surrounded by dimensions.',
    kinds: ['fact', 'dimension', 'bridge', 'staging'],
    roles: ['surrogate_key', 'natural_key', 'foreign_key', 'measure', 'attribute', 'degenerate_dimension', 'audit', 'scd_meta'],
    defaultSchema: 'analytics',
  },
  data_vault: {
    label: 'Data Vault 1.0',
    workloads: ['olap'],
    description: 'Hubs, links and satellites keyed by sequence surrogate keys; satellites close rows with a load end date.',
    kinds: ['hub', 'link', 'satellite', 'reference', 'staging'],
    roles: ['surrogate_key', 'business_key', 'foreign_key', 'load_date', 'load_end_date', 'record_source', 'attribute', 'audit'],
    defaultSchema: 'raw_vault',
  },
  data_vault_2: {
    label: 'Data Vault 2.0',
    workloads: ['olap'],
    description: 'Hash keys instead of sequences, hashdiff change detection, insert-only satellites, plus PIT and bridge tables.',
    kinds: ['hub', 'link', 'satellite', 'pit', 'bridge', 'reference', 'staging'],
    roles: VAULT_ROLES,
    defaultSchema: 'raw_vault',
  },
  inmon: {
    label: 'Inmon (3NF EDW)',
    workloads: ['olap'],
    description: 'A normalized, subject-oriented enterprise warehouse that feeds downstream data marts.',
    kinds: ['entity', 'reference', 'staging'],
    roles: ['surrogate_key', 'natural_key', 'foreign_key', 'attribute', 'audit'],
    defaultSchema: 'edw',
  },
  obt: {
    label: 'One Big Table (OBT)',
    workloads: ['olap'],
    description: 'Fully denormalized wide tables, one per use case, for simple and fast BI queries.',
    kinds: ['wide', 'staging'],
    roles: ['natural_key', 'attribute', 'measure', 'degenerate_dimension', 'audit'],
    defaultSchema: 'analytics',
  },
  relational: {
    label: 'Relational (3NF)',
    workloads: ['oltp'],
    description: 'Normalized entities with primary keys, foreign keys and unique constraints.',
    kinds: ['entity', 'reference'],
    roles: ['surrogate_key', 'natural_key', 'foreign_key', 'attribute', 'audit'],
    defaultSchema: 'public',
  },
};

export function dialectsFor(w: Workload): Dialect[] {
  return DIALECTS.filter((d) => DIALECT_INFO[d].workloads.includes(w));
}

export function approachesFor(w: Workload): ModelingApproach[] {
  return MODELING_APPROACHES.filter((a) => APPROACH_INFO[a].workloads.includes(w));
}

export function kindsFor(a: ModelingApproach): TableKind[] {
  return APPROACH_INFO[a].kinds;
}

export function rolesFor(a: ModelingApproach): ColumnRole[] {
  return APPROACH_INFO[a].roles;
}

export function isVault(a: ModelingApproach): boolean {
  return a === 'data_vault' || a === 'data_vault_2';
}

/** Is the approach normalized 3NF (Inmon EDW or OLTP relational)? */
export function isThirdNormalForm(a: ModelingApproach): boolean {
  return a === 'inmon' || a === 'relational';
}

/** Default schema for a new project, which can depend on the database. */
export function defaultSchemaFor(a: ModelingApproach, d: Dialect): string {
  if (a === 'relational' && d === 'mysql') return 'app';
  return APPROACH_INFO[a].defaultSchema;
}

export const KIND_LABEL: Record<TableKind, string> = {
  fact: 'Fact',
  dimension: 'Dimension',
  bridge: 'Bridge',
  staging: 'Staging',
  hub: 'Hub',
  link: 'Link',
  satellite: 'Satellite',
  pit: 'PIT',
  reference: 'Reference',
  entity: 'Entity',
  wide: 'Wide table',
};
