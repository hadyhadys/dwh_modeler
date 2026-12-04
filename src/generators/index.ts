/**
 * Generator registry. To add a dialect: implement `(project, opts) => string`
 * and register it here (see README → "Adding a dialect generator").
 */
import type { Dialect, Project } from '../domain/types.ts';
import type { GenerateOptions } from './common.ts';
import { generateSnowflake } from './snowflake.ts';
import { generateBigQuery } from './bigquery.ts';
import { generateDlcIceberg } from './dlc-iceberg.ts';

export type { GenerateOptions } from './common.ts';

export interface DialectGenerator {
  id: Dialect;
  label: string;
  fileSuffix: string;
  generate: (p: Project, opts?: GenerateOptions) => string;
}

export const GENERATORS: Record<Dialect, DialectGenerator> = {
  snowflake: { id: 'snowflake', label: 'Snowflake', fileSuffix: 'snowflake', generate: generateSnowflake },
  bigquery: { id: 'bigquery', label: 'BigQuery', fileSuffix: 'bigquery', generate: generateBigQuery },
  dlc: { id: 'dlc', label: 'DLC Iceberg', fileSuffix: 'dlc_iceberg', generate: generateDlcIceberg },
};

export function generateDdl(dialect: Dialect, p: Project, opts?: GenerateOptions): string {
  return GENERATORS[dialect].generate(p, opts);
}

export { generateSnowflake, snowflakeType } from './snowflake.ts';
export { generateBigQuery, bigqueryType } from './bigquery.ts';
export { generateDlcIceberg, dlcType, suggestsUpsert } from './dlc-iceberg.ts';
export { dictionaryRows, dictionaryMarkdown, dictionaryCsv } from './dictionary.ts';
export type { DictionaryRow } from './dictionary.ts';
