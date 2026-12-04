import { describe, expect, it } from 'vitest';
import { LOGICAL_TYPES, type LogicalType } from '../src/domain/types.ts';
import { bigqueryType, dlcType, snowflakeType } from '../src/generators/index.ts';

const t = (logicalType: LogicalType, precision?: number, scale?: number) => ({ logicalType, precision, scale });

describe('type mapping', () => {
  it('Snowflake', () => {
    expect(LOGICAL_TYPES.map((l) => snowflakeType(t(l, 12, 3)))).toEqual([
      'VARCHAR', 'NUMBER(38,0)', 'NUMBER(38,0)', 'NUMBER(12,3)', 'FLOAT', 'BOOLEAN', 'DATE', 'TIMESTAMP_NTZ', 'TIMESTAMP_TZ', 'VARIANT',
    ]);
  });
  it('BigQuery', () => {
    expect(LOGICAL_TYPES.map((l) => bigqueryType(t(l, 12, 3)))).toEqual([
      'STRING', 'INT64', 'INT64', 'NUMERIC(12, 3)', 'FLOAT64', 'BOOL', 'DATE', 'DATETIME', 'TIMESTAMP', 'JSON',
    ]);
  });
  it('BigQuery uses BIGNUMERIC beyond NUMERIC limits', () => {
    expect(bigqueryType(t('decimal', 40, 2))).toBe('BIGNUMERIC(40, 2)');
    expect(bigqueryType(t('decimal', 38, 10))).toBe('BIGNUMERIC(38, 10)');
    expect(bigqueryType(t('decimal', 38, 9))).toBe('NUMERIC(38, 9)');
  });
  it('DLC (Spark SQL)', () => {
    expect(LOGICAL_TYPES.map((l) => dlcType(t(l, 12, 3)))).toEqual([
      'string', 'int', 'bigint', 'decimal(12,3)', 'double', 'boolean', 'date', 'timestamp', 'timestamp', 'string',
    ]);
  });
  it('decimal defaults to (18,2)', () => {
    expect(snowflakeType(t('decimal'))).toBe('NUMBER(18,2)');
  });
});
