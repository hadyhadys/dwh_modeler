/**
 * Core domain types for DW Modeler.
 *
 * Pure TypeScript — no React, no browser APIs — so this module can be reused
 * server-side in Phase 2. Columns carry *logical* types only; every dialect
 * generator maps logical types to physical ones.
 */

export const SCHEMA_VERSION = 1;

// ---------------------------------------------------------------------------
// Enumerations
// ---------------------------------------------------------------------------

export const LOGICAL_TYPES = [
  'string',
  'integer',
  'bigint',
  'decimal',
  'float',
  'boolean',
  'date',
  'timestamp',
  'timestamp_tz',
  'json',
] as const;
export type LogicalType = (typeof LOGICAL_TYPES)[number];

export const TABLE_KINDS = ['fact', 'dimension', 'bridge', 'staging'] as const;
export type TableKind = (typeof TABLE_KINDS)[number];

export const FACT_TYPES = [
  'transaction',
  'periodic_snapshot',
  'accumulating_snapshot',
  'factless',
] as const;
export type FactType = (typeof FACT_TYPES)[number];

export const SCD_TYPES = [0, 1, 2] as const;
export type ScdType = (typeof SCD_TYPES)[number];

export const COLUMN_ROLES = [
  'surrogate_key',
  'natural_key',
  'foreign_key',
  'measure',
  'attribute',
  'degenerate_dimension',
  'audit',
  'scd_meta',
] as const;
export type ColumnRole = (typeof COLUMN_ROLES)[number];

export const ADDITIVITY = ['additive', 'semi_additive', 'non_additive'] as const;
export type Additivity = (typeof ADDITIVITY)[number];

export const CARDINALITIES = ['many_to_one', 'one_to_one'] as const;
export type Cardinality = (typeof CARDINALITIES)[number];

export const DIALECTS = ['snowflake', 'bigquery', 'dlc'] as const;
export type Dialect = (typeof DIALECTS)[number];

/** Iceberg partition transforms supported by DLC (Iceberg 0.13.x, Spark SQL). */
export const DLC_TRANSFORMS = [
  'identity',
  'years',
  'months',
  'days',
  'hours',
  'bucket',
  'truncate',
] as const;
export type DlcTransform = (typeof DLC_TRANSFORMS)[number];

export const BQ_PARTITION_GRANULARITIES = ['day', 'hour', 'month', 'year'] as const;
export type BqPartitionGranularity = (typeof BQ_PARTITION_GRANULARITIES)[number];

export const SF_SURROGATE_STRATEGIES = ['none', 'autoincrement', 'sequence'] as const;
export type SfSurrogateStrategy = (typeof SF_SURROGATE_STRATEGIES)[number];

// ---------------------------------------------------------------------------
// Column
// ---------------------------------------------------------------------------

export interface Column {
  id: string;
  name: string;
  logicalType: LogicalType;
  /** Only meaningful when logicalType === 'decimal'. */
  precision?: number;
  /** Only meaningful when logicalType === 'decimal'. */
  scale?: number;
  nullable: boolean;
  description: string;
  role: ColumnRole;
  /** Only meaningful when role === 'measure'. */
  additivity?: Additivity;
  isPII: boolean;
}

// ---------------------------------------------------------------------------
// Physical options (per dialect)
// ---------------------------------------------------------------------------

export interface SnowflakeOptions {
  /** Column ids, in order. */
  clusterBy: string[];
  /** How the surrogate key is populated. */
  surrogateKeyStrategy: SfSurrogateStrategy;
}

export interface BigQueryOptions {
  /** Column id of a date / timestamp column. */
  partitionColumnId?: string;
  partitionGranularity: BqPartitionGranularity;
  /** Column ids, in order. BigQuery allows at most 4. */
  clusterBy: string[];
}

export interface DlcPartitionField {
  columnId: string;
  transform: DlcTransform;
  /** N for bucket(N, col) or L for truncate(L, col). */
  param?: number;
}

export interface KeyValue {
  key: string;
  value: string;
}

export interface DlcOptions {
  partitions: DlcPartitionField[];
  formatVersion: '1' | '2';
  /** Emits 'write.upsert.enabled' = 'true'. Typical for SCD1/SCD2 dims & accumulating snapshots. */
  upsertEnabled: boolean;
  /**
   * Free-form extra TBLPROPERTIES (e.g. identifier / primary-key properties
   * required by the team's DLC engine when upsert is enabled). Not hardcoded
   * on purpose — verify against your DLC engine version.
   */
  extraProperties: KeyValue[];
}

export interface PhysicalOptions {
  snowflake: SnowflakeOptions;
  bigquery: BigQueryOptions;
  dlc: DlcOptions;
}

// ---------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------

export interface FactMeta {
  /** Free-text grain statement. Required for facts. */
  grain: string;
  factType: FactType;
}

export interface DimensionMeta {
  scdType: ScdType;
  isConformed: boolean;
  isRolePlaying: boolean;
  isJunk: boolean;
}

export interface Table {
  id: string;
  name: string;
  schema: string;
  kind: TableKind;
  description: string;
  columns: Column[];
  /** Kept even when kind !== 'fact' so switching kinds is lossless. */
  fact: FactMeta;
  /** Kept even when kind !== 'dimension' so switching kinds is lossless. */
  dimension: DimensionMeta;
  physical: PhysicalOptions;
}

// ---------------------------------------------------------------------------
// Relationship
// ---------------------------------------------------------------------------

/**
 * Directed from the referencing ("many") side to the referenced ("one") side:
 * fact.customer_sk  →  dim_customer.customer_sk
 */
export interface Relationship {
  id: string;
  fromTableId: string;
  fromColumnId: string;
  toTableId: string;
  toColumnId: string;
  cardinality: Cardinality;
  /** Role name for role-playing dims, e.g. order_date / ship_date → dim_date. */
  roleName: string;
}

// ---------------------------------------------------------------------------
// Project
// ---------------------------------------------------------------------------

export interface NamingConvention {
  factPrefix: string;
  dimensionPrefix: string;
  bridgePrefix: string;
  stagingPrefix: string;
  enforceSnakeCase: boolean;
}

export interface ProjectSettings {
  namingConvention: NamingConvention;
  defaultDialect: Dialect;
  defaultSchema: string;
  /** Optional DLC catalog prefix, e.g. "DataLakeCatalog". */
  dlcCatalog?: string;
  /** Emit `USING iceberg` in DLC DDL (some engines need it, DLC native tables usually don't). */
  dlcUsingIceberg: boolean;
  /** Emit NOT NULL on non-nullable columns in DLC DDL. */
  dlcEmitNotNull: boolean;
  /** Optional BigQuery project id used in `project.dataset.table`. */
  bigqueryProjectId?: string;
}

export interface Position {
  x: number;
  y: number;
}

export interface Project {
  schemaVersion: number;
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  settings: ProjectSettings;
  tables: Table[];
  relationships: Relationship[];
  /** Node positions keyed by table id. */
  layout: Record<string, Position>;
}

/** Lightweight listing entry for the project list page. */
export interface ProjectSummary {
  id: string;
  name: string;
  description: string;
  updatedAt: string;
  createdAt: string;
  tableCount: number;
}
