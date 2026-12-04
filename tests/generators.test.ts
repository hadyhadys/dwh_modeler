import { describe, expect, it } from 'vitest';
import { loadSample, tbl } from './helpers.ts';
import { generateBigQuery, generateDlcIceberg, generateSnowflake } from '../src/generators/index.ts';
import { orderedTables } from '../src/generators/common.ts';

const p = loadSample();

describe('DDL generators (sample project snapshots)', () => {
  it('Snowflake', () => {
    expect(generateSnowflake(p)).toMatchSnapshot();
  });
  it('BigQuery', () => {
    expect(generateBigQuery(p)).toMatchSnapshot();
  });
  it('DLC Iceberg', () => {
    expect(generateDlcIceberg(p)).toMatchSnapshot();
  });
});

describe('ordering & selection', () => {
  it('puts dimensions before facts', () => {
    const kinds = orderedTables(p).map((t) => t.kind);
    expect(kinds.lastIndexOf('dimension')).toBeLessThan(kinds.indexOf('fact'));
  });
  it('respects selected tables', () => {
    const sql = generateSnowflake(p, { tableIds: [tbl(p, 'dim_store').id] });
    expect(sql).toContain('sales.dim_store');
    expect(sql).not.toContain('CREATE OR REPLACE TABLE sales.fact_sales');
  });
});

describe('Snowflake specifics', () => {
  const sql = generateSnowflake(p);
  it('emits informational constraints note, PK and FK', () => {
    expect(sql).toMatch(/informational only/);
    expect(sql).toContain('CONSTRAINT pk_dim_customer PRIMARY KEY (customer_sk)');
    expect(sql).toContain('FOREIGN KEY (customer_sk) REFERENCES sales.dim_customer (customer_sk)');
  });
  it('supports AUTOINCREMENT and sequences', () => {
    expect(sql).toMatch(/customer_sk\s+NUMBER\(38,0\) COMMENT '.*' AUTOINCREMENT START 1 INCREMENT 1 NOT NULL/);
    expect(sql).toContain('CREATE SEQUENCE IF NOT EXISTS sales.seq_dim_store_store_sk');
    expect(sql).toContain('DEFAULT sales.seq_dim_store_store_sk.NEXTVAL');
  });
  it('cluster by and table comment', () => {
    expect(sql).toContain('CLUSTER BY (order_date_key, store_sk)');
    expect(sql).toContain("COMMENT = 'Retail sales at order-line level.'");
  });
});

describe('BigQuery specifics', () => {
  const sql = generateBigQuery(p);
  it('uses backtick project.dataset.table and NOT ENFORCED constraints', () => {
    expect(sql).toContain('`my-gcp-project.sales.fact_sales`');
    expect(sql).toContain('PRIMARY KEY (customer_sk) NOT ENFORCED');
    expect(sql).toMatch(/FOREIGN KEY \(store_sk\) REFERENCES `my-gcp-project\.sales\.dim_store`\(store_sk\) NOT ENFORCED/);
  });
  it('partition & cluster', () => {
    expect(sql).toContain('PARTITION BY DATE(order_ts)');
    expect(sql).toContain('PARTITION BY snapshot_date');
    expect(sql).toContain('PARTITION BY DATETIME_TRUNC(valid_from, MONTH)');
    expect(sql).toContain('CLUSTER BY store_sk, product_sk, customer_sk');
  });
  it('omits project id when not set', () => {
    const q = { ...p, settings: { ...p.settings, bigqueryProjectId: undefined } };
    expect(generateBigQuery(q)).toContain('`sales.fact_sales`');
  });
});

describe('DLC specifics', () => {
  const sql = generateDlcIceberg(p);
  it('header, catalog, no constraints', () => {
    expect(sql).toMatch(/Spark SQL engine/);
    expect(sql).toMatch(/Verify TBLPROPERTIES/);
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS `DataLakeCatalog`.`sales`.`fact_sales`');
    expect(sql).not.toMatch(/PRIMARY KEY|FOREIGN KEY/);
  });
  it('keys as comments', () => {
    expect(sql).toContain('-- PK: customer_sk');
    expect(sql).toContain('-- FK: customer_sk -> dim_customer.customer_sk');
    expect(sql).toContain('-- FK: order_date_key -> dim_date.date_key (role: order_date)');
    expect(sql).toContain("COMMENT '[FK -> dim_store.store_sk] Selling store.'");
  });
  it('partitions and properties', () => {
    expect(sql).toContain('PARTITIONED BY (days(`order_ts`), bucket(16, `store_sk`))');
    expect(sql).toContain("'format-version' = '2'");
    expect(sql).toContain("'write.upsert.enabled' = 'true'");
    expect(sql).toContain("'write.metadata.delete-after-commit.enabled' = 'true'");
  });
  it('USING iceberg is optional', () => {
    expect(sql).not.toContain('USING iceberg');
    const q = { ...p, settings: { ...p.settings, dlcUsingIceberg: true } };
    expect(generateDlcIceberg(q)).toContain('USING iceberg');
  });
  it('escapes quotes in comments', () => {
    const q = structuredClone(p);
    tbl(q, 'dim_store').description = "Store's info";
    expect(generateDlcIceberg(q)).toContain("COMMENT 'Store\\'s info'");
    expect(generateSnowflake(q)).toContain("COMMENT = 'Store''s info'");
  });
});
