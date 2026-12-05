/**
 * Zod schema for validating imported project JSON, plus (de)serialization.
 */
import { z } from 'zod';
import type { Project } from './types.ts';
import {
  ADDITIVITY,
  BQ_PARTITION_GRANULARITIES,
  CARDINALITIES,
  COLUMN_ROLES,
  DIALECTS,
  DLC_TRANSFORMS,
  FACT_TYPES,
  LOGICAL_TYPES,
  MODELING_APPROACHES,
  SCHEMA_VERSION,
  SF_SURROGATE_STRATEGIES,
  TABLE_KINDS,
  WORKLOADS,
} from './types.ts';
import { DEFAULT_NAMING, defaultPhysical } from './model.ts';

const columnSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  logicalType: z.enum(LOGICAL_TYPES),
  precision: z.number().int().min(1).max(76).optional(),
  scale: z.number().int().min(0).max(38).optional(),
  nullable: z.boolean(),
  description: z.string().default(''),
  role: z.enum(COLUMN_ROLES),
  additivity: z.enum(ADDITIVITY).optional(),
  isPII: z.boolean().default(false),
});

const physicalSchema = z.object({
  snowflake: z.object({
    clusterBy: z.array(z.string()).default([]),
    surrogateKeyStrategy: z.enum(SF_SURROGATE_STRATEGIES).default('none'),
  }),
  bigquery: z.object({
    partitionColumnId: z.string().optional(),
    partitionGranularity: z.enum(BQ_PARTITION_GRANULARITIES).default('day'),
    clusterBy: z.array(z.string()).default([]),
  }),
  dlc: z.object({
    partitions: z
      .array(z.object({ columnId: z.string(), transform: z.enum(DLC_TRANSFORMS), param: z.number().int().positive().optional() }))
      .default([]),
    formatVersion: z.enum(['1', '2']).default('2'),
    upsertEnabled: z.boolean().default(false),
    extraProperties: z.array(z.object({ key: z.string(), value: z.string() })).default([]),
  }),
  postgres: z.object({ identity: z.boolean().default(true) }).default({ identity: true }),
  mysql: z.object({ autoIncrement: z.boolean().default(true) }).default({ autoIncrement: true }),
});

const tableSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  schema: z.string(),
  kind: z.enum(TABLE_KINDS),
  description: z.string().default(''),
  columns: z.array(columnSchema),
  fact: z.object({ grain: z.string().default(''), factType: z.enum(FACT_TYPES).default('transaction') }).default({ grain: '', factType: 'transaction' }),
  dimension: z
    .object({
      scdType: z.union([z.literal(0), z.literal(1), z.literal(2)]).default(1),
      isConformed: z.boolean().default(false),
      isRolePlaying: z.boolean().default(false),
      isJunk: z.boolean().default(false),
    })
    .default({ scdType: 1, isConformed: false, isRolePlaying: false, isJunk: false }),
  physical: physicalSchema.default(defaultPhysical()),
});

const relationshipSchema = z.object({
  id: z.string().min(1),
  fromTableId: z.string(),
  fromColumnId: z.string(),
  toTableId: z.string(),
  toColumnId: z.string(),
  cardinality: z.enum(CARDINALITIES).default('many_to_one'),
  roleName: z.string().default(''),
});

export const projectSchema = z.object({
  schemaVersion: z.number().int().default(SCHEMA_VERSION),
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().default(''),
  createdAt: z.string(),
  updatedAt: z.string(),
  settings: z.object({
    workload: z.enum(WORKLOADS).default('olap'),
    modelingApproach: z.enum(MODELING_APPROACHES).default('kimball'),
    namingConvention: z
      .object({
        factPrefix: z.string(),
        dimensionPrefix: z.string(),
        bridgePrefix: z.string(),
        stagingPrefix: z.string(),
        hubPrefix: z.string().default(DEFAULT_NAMING.hubPrefix),
        linkPrefix: z.string().default(DEFAULT_NAMING.linkPrefix),
        satellitePrefix: z.string().default(DEFAULT_NAMING.satellitePrefix),
        pitPrefix: z.string().default(DEFAULT_NAMING.pitPrefix),
        referencePrefix: z.string().default(DEFAULT_NAMING.referencePrefix),
        entityPrefix: z.string().default(DEFAULT_NAMING.entityPrefix),
        widePrefix: z.string().default(DEFAULT_NAMING.widePrefix),
        enforceSnakeCase: z.boolean(),
      })
      .default({ ...DEFAULT_NAMING }),
    defaultDialect: z.enum(DIALECTS).default('snowflake'),
    defaultSchema: z.string().default('analytics'),
    dlcCatalog: z.string().optional(),
    dlcUsingIceberg: z.boolean().default(false),
    dlcEmitNotNull: z.boolean().default(true),
    bigqueryProjectId: z.string().optional(),
  }),
  tables: z.array(tableSchema),
  relationships: z.array(relationshipSchema),
  layout: z.record(z.string(), z.object({ x: z.number(), y: z.number() })).default({}),
});

export type ParseResult = { ok: true; project: Project } | { ok: false; error: string };

/** Parse + validate a JSON string into a Project with friendly error messages. */
export function parseProjectJson(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'The file is not valid JSON.' };
  }
  const res = projectSchema.safeParse(raw);
  if (!res.success) {
    const missing = res.error.issues.filter((i) => i.code === 'invalid_type' && /received undefined/.test(i.message)).map((i) => i.path.join('.'));
    const other = res.error.issues.filter((i) => !(i.code === 'invalid_type' && /received undefined/.test(i.message)));
    const parts: string[] = [];
    if (missing.length) parts.push(`missing ${missing.slice(0, 4).join(', ')}${missing.length > 4 ? ` and ${missing.length - 4} more` : ''}`);
    for (const i of other.slice(0, 2)) parts.push(`${i.path.join('.') || '(root)'}: ${i.message}`);
    return { ok: false, error: `This doesn't look like a DW Modeler project (${parts.join('; ')}).` };
  }
  const project = res.data as Project;
  if (project.schemaVersion > SCHEMA_VERSION) {
    return { ok: false, error: `This project was saved by a newer version (schema v${project.schemaVersion}).` };
  }
  return { ok: true, project };
}

export function serializeProject(p: Project): string {
  return JSON.stringify(p, null, 2);
}
