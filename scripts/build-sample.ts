/**
 * Builds src/samples/sales.json from domain helpers, with deterministic ids.
 * Run: npm run sample   (Node ≥ 22.18 with built-in TypeScript type stripping)
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Column, Project, Table } from '../src/domain/types.ts';
import { createProject, makeColumn as c, makeTable } from '../src/domain/model.ts';
import { auditColumns, generateDimDate, scd2Columns } from '../src/domain/kimball.ts';

const S = 'sales';
const p: Project = createProject('Retail Sales (sample)', '2026-01-01T00:00:00.000Z');
p.description = 'Sample Kimball star schema for a retail business: order lines and daily inventory snapshots.';
p.settings.defaultSchema = S;
p.settings.dlcCatalog = 'DataLakeCatalog';
p.settings.bigqueryProjectId = 'my-gcp-project';

// --- Dimensions ------------------------------------------------------------
const dimDate = generateDimDate(S);

const dimCustomer = makeTable('dimension', 'dim_customer', S, [
  c({ name: 'customer_sk', logicalType: 'bigint', role: 'surrogate_key', description: 'Surrogate key for customer versions.' }),
  c({ name: 'customer_id', logicalType: 'string', role: 'natural_key', description: 'Customer id from the CRM.' }),
  c({ name: 'full_name', logicalType: 'string', isPII: true, description: 'Customer full name.' }),
  c({ name: 'email', logicalType: 'string', isPII: true, description: 'Primary email address. Mask outside the restricted role.' }),
  c({ name: 'phone', logicalType: 'string', isPII: true, description: '' }),
  c({ name: 'city', logicalType: 'string', description: 'City of the billing address.' }),
  c({ name: 'country', logicalType: 'string', description: 'ISO 3166-1 alpha-2 country code.' }),
  c({ name: 'customer_segment', logicalType: 'string', description: 'Marketing segment, e.g. Consumer, SMB, Enterprise.' }),
  c({ name: 'loyalty_tier', logicalType: 'string', description: 'Loyalty programme tier (tracked as SCD2).' }),
  ...scd2Columns(),
  ...auditColumns(),
]);
dimCustomer.description = 'Customers, history tracked with SCD Type 2.';
dimCustomer.dimension = { scdType: 2, isConformed: true, isRolePlaying: false, isJunk: false };

const dimProduct = makeTable('dimension', 'dim_product', S, [
  c({ name: 'product_sk', logicalType: 'bigint', role: 'surrogate_key', description: 'Surrogate key for product versions.' }),
  c({ name: 'product_id', logicalType: 'string', role: 'natural_key', description: 'SKU from the product master.' }),
  c({ name: 'product_name', logicalType: 'string', description: 'Product display name.' }),
  c({ name: 'brand', logicalType: 'string', description: 'Brand name.' }),
  c({ name: 'category', logicalType: 'string', description: 'Top-level merchandise category.' }),
  c({ name: 'subcategory', logicalType: 'string', description: 'Merchandise subcategory.' }),
  c({ name: 'list_price', logicalType: 'decimal', precision: 18, scale: 2, description: 'Current list price at the time of the version.' }),
  ...scd2Columns(),
  ...auditColumns(),
]);
dimProduct.description = 'Products, history tracked with SCD Type 2.';
dimProduct.dimension = { scdType: 2, isConformed: true, isRolePlaying: false, isJunk: false };

const dimStore = makeTable('dimension', 'dim_store', S, [
  c({ name: 'store_sk', logicalType: 'bigint', role: 'surrogate_key', description: 'Surrogate key for store.' }),
  c({ name: 'store_id', logicalType: 'string', role: 'natural_key', description: 'Store code from the ERP.' }),
  c({ name: 'store_name', logicalType: 'string', description: 'Store name.' }),
  c({ name: 'store_type', logicalType: 'string', description: 'Flagship, mall, outlet or online.' }),
  c({ name: 'city', logicalType: 'string', description: 'Store city.' }),
  c({ name: 'region', logicalType: 'string', description: 'Sales region.' }),
  c({ name: 'country', logicalType: 'string', description: 'ISO 3166-1 alpha-2 country code.' }),
  c({ name: 'opened_date', logicalType: 'date', description: 'Date the store opened.' }),
  ...auditColumns(),
]);
dimStore.description = 'Physical and online stores (SCD Type 1, overwrite).';
dimStore.dimension = { scdType: 1, isConformed: true, isRolePlaying: false, isJunk: false };

const dimPromotion = makeTable('dimension', 'dim_promotion', S, [
  c({ name: 'promotion_sk', logicalType: 'bigint', role: 'surrogate_key', description: 'Surrogate key for promotion. -1 = no promotion.' }),
  c({ name: 'promotion_id', logicalType: 'string', role: 'natural_key', description: 'Promotion code from the campaign tool.' }),
  c({ name: 'promotion_name', logicalType: 'string', description: 'Promotion name.' }),
  c({ name: 'promotion_type', logicalType: 'string', description: 'Discount, bundle, coupon, etc.' }),
  c({ name: 'discount_pct', logicalType: 'decimal', precision: 5, scale: 2, description: 'Nominal discount percentage.' }),
  c({ name: 'start_date', logicalType: 'date', description: 'Promotion start date.' }),
  c({ name: 'end_date', logicalType: 'date', description: 'Promotion end date.' }),
  ...auditColumns(),
]);
dimPromotion.description = 'Promotions and campaigns (SCD Type 1).';
dimPromotion.dimension = { scdType: 1, isConformed: false, isRolePlaying: false, isJunk: false };

// --- Facts -----------------------------------------------------------------
const fk = (name: string, description: string, logicalType: Column['logicalType'] = 'bigint') =>
  c({ name, logicalType, role: 'foreign_key', nullable: false, description });

const factSales = makeTable('fact', 'fact_sales', S, [
  c({ name: 'sales_line_sk', logicalType: 'bigint', role: 'surrogate_key', description: 'Surrogate key for the order line.' }),
  fk('order_date_key', 'Order date (role-playing dim_date).', 'integer'),
  fk('ship_date_key', 'Ship date (role-playing dim_date).', 'integer'),
  fk('customer_sk', 'Customer version at order time.'),
  fk('product_sk', 'Product version at order time.'),
  fk('store_sk', 'Selling store.'),
  fk('promotion_sk', 'Applied promotion (-1 when none).'),
  c({ name: 'order_number', logicalType: 'string', role: 'degenerate_dimension', nullable: false, description: 'Order number from the POS / web shop.' }),
  c({ name: 'order_line_number', logicalType: 'integer', role: 'degenerate_dimension', nullable: false, description: 'Line number within the order.' }),
  c({ name: 'order_ts', logicalType: 'timestamp', nullable: false, description: 'Order timestamp (store local time).' }),
  c({ name: 'quantity', logicalType: 'integer', role: 'measure', additivity: 'additive', nullable: false, description: 'Units sold.' }),
  c({ name: 'unit_price', logicalType: 'decimal', precision: 18, scale: 2, role: 'measure', additivity: 'non_additive', nullable: false, description: 'Selling price per unit. Do not sum; derive as net_amount / quantity.' }),
  c({ name: 'discount_amount', logicalType: 'decimal', precision: 18, scale: 2, role: 'measure', additivity: 'additive', nullable: false, description: 'Total discount on the line.' }),
  c({ name: 'net_amount', logicalType: 'decimal', precision: 18, scale: 2, role: 'measure', additivity: 'additive', nullable: false, description: 'Line revenue after discounts, before tax.' }),
  ...auditColumns(),
]);
factSales.description = 'Retail sales at order-line level.';
factSales.fact = { grain: 'One row per order line.', factType: 'transaction' };

const factInv = makeTable('fact', 'fact_inventory_snapshot', S, [
  fk('snapshot_date_key', 'Snapshot date.', 'integer'),
  fk('product_sk', 'Product.'),
  fk('store_sk', 'Store holding the stock.'),
  c({ name: 'snapshot_date', logicalType: 'date', nullable: false, description: 'Snapshot calendar date (for partitioning).' }),
  c({ name: 'on_hand_qty', logicalType: 'integer', role: 'measure', additivity: 'semi_additive', nullable: false, description: 'Units on hand at end of day. Additive across product/store, not across time (use average or period-end).' }),
  c({ name: 'on_order_qty', logicalType: 'integer', role: 'measure', additivity: 'semi_additive', nullable: false, description: 'Units on open purchase orders at end of day. Not additive across time.' }),
  c({ name: 'inventory_value', logicalType: 'decimal', precision: 18, scale: 2, role: 'measure', additivity: 'semi_additive', nullable: false, description: 'on_hand_qty × unit cost. Not additive across time.' }),
  c({ name: 'created_at', logicalType: 'timestamp', role: 'audit', nullable: false, description: 'Load timestamp.' }),
]);
factInv.description = 'Daily end-of-day stock levels.';
factInv.fact = { grain: 'One row per product per store per day.', factType: 'periodic_snapshot' };

const tables: Table[] = [factSales, factInv, dimDate, dimCustomer, dimProduct, dimStore, dimPromotion];

// --- Deterministic ids -----------------------------------------------------
const colIdMap = new Map<string, string>();
for (const t of tables) {
  t.id = `t_${t.name}`;
  for (const col of t.columns) {
    const nid = `c_${t.name}__${col.name}`;
    colIdMap.set(col.id, nid);
    col.id = nid;
  }
}
const col = (t: Table, name: string): string => {
  const found = t.columns.find((x) => x.name === name);
  if (!found) throw new Error(`${t.name}.${name} not found`);
  return found.id;
};

// --- Physical options ------------------------------------------------------
function phys(t: Table, o: { sfCluster?: string[]; sk?: 'none' | 'autoincrement' | 'sequence'; bqPart?: string; bqGran?: 'day' | 'month' | 'year' | 'hour'; bqCluster?: string[]; dlcPart?: { col: string; transform: Table['physical']['dlc']['partitions'][number]['transform']; param?: number }[]; upsert?: boolean }) {
  t.physical.snowflake.clusterBy = (o.sfCluster ?? []).map((n) => col(t, n));
  t.physical.snowflake.surrogateKeyStrategy = o.sk ?? 'none';
  t.physical.bigquery.partitionColumnId = o.bqPart ? col(t, o.bqPart) : undefined;
  t.physical.bigquery.partitionGranularity = o.bqGran ?? 'day';
  t.physical.bigquery.clusterBy = (o.bqCluster ?? []).map((n) => col(t, n));
  t.physical.dlc.partitions = (o.dlcPart ?? []).map((d) => ({ columnId: col(t, d.col), transform: d.transform, ...(d.param ? { param: d.param } : {}) }));
  t.physical.dlc.upsertEnabled = o.upsert ?? false;
}

phys(factSales, {
  sfCluster: ['order_date_key', 'store_sk'],
  sk: 'sequence',
  bqPart: 'order_ts', bqGran: 'day', bqCluster: ['store_sk', 'product_sk', 'customer_sk'],
  dlcPart: [{ col: 'order_ts', transform: 'days' }, { col: 'store_sk', transform: 'bucket', param: 16 }],
});
phys(factInv, {
  sfCluster: ['snapshot_date_key', 'store_sk'],
  bqPart: 'snapshot_date', bqGran: 'day', bqCluster: ['store_sk', 'product_sk'],
  dlcPart: [{ col: 'snapshot_date', transform: 'months' }, { col: 'product_sk', transform: 'bucket', param: 8 }],
});
phys(dimDate, { sfCluster: ['year'], bqCluster: ['year', 'month'], dlcPart: [{ col: 'year', transform: 'identity' }] });
phys(dimCustomer, {
  sfCluster: ['customer_id'], sk: 'autoincrement',
  bqPart: 'valid_from', bqGran: 'month', bqCluster: ['customer_id', 'is_current'],
  dlcPart: [{ col: 'customer_sk', transform: 'bucket', param: 8 }], upsert: true,
});
phys(dimProduct, {
  sfCluster: ['category'], sk: 'autoincrement',
  bqCluster: ['category', 'product_id'],
  dlcPart: [{ col: 'category', transform: 'identity' }], upsert: true,
});
phys(dimStore, { sfCluster: ['region'], sk: 'sequence', bqCluster: ['country', 'region'], dlcPart: [{ col: 'country', transform: 'identity' }], upsert: true });
phys(dimPromotion, { sfCluster: ['promotion_type'], sk: 'autoincrement', bqCluster: ['promotion_type'], dlcPart: [{ col: 'start_date', transform: 'years' }], upsert: true });

// Example of a team-configured extra property (verify against your DLC engine).
dimCustomer.physical.dlc.extraProperties = [{ key: 'write.metadata.delete-after-commit.enabled', value: 'true' }];

// --- Relationships ---------------------------------------------------------
let relN = 0;
const rel = (from: Table, fromCol: string, to: Table, toCol: string, roleName = '') => ({
  id: `r_${++relN}`,
  fromTableId: from.id,
  fromColumnId: col(from, fromCol),
  toTableId: to.id,
  toColumnId: col(to, toCol),
  cardinality: 'many_to_one' as const,
  roleName,
});

p.id = 'prj_sample_sales';
p.tables = tables;
p.relationships = [
  rel(factSales, 'order_date_key', dimDate, 'date_key', 'order_date'),
  rel(factSales, 'ship_date_key', dimDate, 'date_key', 'ship_date'),
  rel(factSales, 'customer_sk', dimCustomer, 'customer_sk'),
  rel(factSales, 'product_sk', dimProduct, 'product_sk'),
  rel(factSales, 'store_sk', dimStore, 'store_sk'),
  rel(factSales, 'promotion_sk', dimPromotion, 'promotion_sk'),
  rel(factInv, 'snapshot_date_key', dimDate, 'date_key', 'snapshot_date'),
  rel(factInv, 'product_sk', dimProduct, 'product_sk'),
  rel(factInv, 'store_sk', dimStore, 'store_sk'),
];
p.layout = {
  t_dim_customer: { x: 0, y: 0 },
  t_dim_promotion: { x: 0, y: 460 },
  t_fact_sales: { x: 380, y: 120 },
  t_dim_date: { x: 760, y: -80 },
  t_fact_inventory_snapshot: { x: 1140, y: 160 },
  t_dim_product: { x: 760, y: 470 },
  t_dim_store: { x: 1140, y: 520 },
};

const outPath = fileURLToPath(new URL('../src/samples/sales.json', import.meta.url));
writeFileSync(outPath, JSON.stringify(p, null, 2) + '\n');
console.log(`Wrote ${outPath} (${tables.length} tables, ${p.relationships.length} relationships)`);
