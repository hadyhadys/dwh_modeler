/**
 * Templates for the non-Kimball approaches: Data Vault (hub + satellite, link
 * between hubs), 3NF entities and One Big Table. Kimball templates live in
 * kimball.ts. Pure TS.
 */
import type { Column, ModelingApproach, NamingConvention, Relationship, Table } from './types.ts';
import { DEFAULT_NAMING, baseName, ensurePrefix, makeColumn, makeTable, newId, primaryKeyColumns, toSnakeCase } from './model.ts';
import { auditColumns, vaultKeyColumn, vaultMetaColumns } from './kimball.ts';

export interface TemplateResult {
  tables: Table[];
  relationships: Relationship[];
}

function fkTo(parent: Table, key: Column): Column {
  return makeColumn({
    name: key.name,
    logicalType: key.logicalType,
    role: 'foreign_key',
    nullable: false,
    description: `FK → ${parent.name}.${key.name}`,
  });
}

function rel(from: Table, fromCol: Column, to: Table, toCol: Column): Relationship {
  return { id: newId('rel'), fromTableId: from.id, fromColumnId: fromCol.id, toTableId: to.id, toColumnId: toCol.id, cardinality: 'many_to_one', roleName: '' };
}

/** A hub plus its first satellite, already connected. */
export function newHubWithSatellite(rawName: string, schema: string, approach: ModelingApproach, conv: NamingConvention = DEFAULT_NAMING): TemplateResult {
  const base = toSnakeCase(rawName) || 'entity';
  const hubName = ensurePrefix(base, 'hub', conv);
  const key = vaultKeyColumn(base, approach);
  const hub = makeTable('hub', hubName, schema, [
    key,
    makeColumn({ name: `${base}_id`, logicalType: 'string', role: 'business_key', description: `Business key of ${base} from the source system.` }),
    ...vaultMetaColumns(),
  ]);
  hub.description = `Unique list of ${base.replace(/_/g, ' ')} business keys.`;

  const parentKey = fkTo(hub, key);
  const satCols: Column[] = [parentKey, ...vaultMetaColumns(approach === 'data_vault')];
  if (approach === 'data_vault_2') {
    satCols.splice(2, 0, makeColumn({ name: 'hashdiff', logicalType: 'string', role: 'hashdiff', description: 'Hash of all descriptive attributes, used to detect changes.' }));
  }
  satCols.push(makeColumn({ name: `${base}_name`, logicalType: 'string', description: '' }));
  const sat = makeTable('satellite', ensurePrefix(`${base}_details`, 'satellite', conv), schema, satCols);
  sat.description = `Descriptive attributes of ${base.replace(/_/g, ' ')}, with history.`;
  return { tables: [hub, sat], relationships: [rel(sat, parentKey, hub, key)] };
}

/** A link between two or more hubs (or links), with one FK per parent. */
export function newLinkBetween(parents: Table[], schema: string, approach: ModelingApproach, conv: NamingConvention = DEFAULT_NAMING, rawName?: string): TemplateResult | { error: string } {
  if (parents.length < 2) return { error: 'Select at least two hubs to link.' };
  const bases = parents.map((p) => baseName(p.name, p.kind, conv));
  const base = toSnakeCase(rawName ?? '') || bases.join('_');
  const key = vaultKeyColumn(base, approach);
  const cols: Column[] = [key];
  const rels: Relationship[] = [];
  const link = makeTable('link', ensurePrefix(base, 'link', conv), schema, cols);
  const usedNames = new Set<string>([key.name]);
  for (const parent of parents) {
    const pk = primaryKeyColumns(parent)[0];
    if (!pk) return { error: `${parent.name} has no key to reference.` };
    const fk = fkTo(parent, pk);
    let name = fk.name;
    for (let i = 2; usedNames.has(name); i++) name = `${fk.name}_${i}`;
    fk.name = name;
    usedNames.add(name);
    cols.push(fk);
    rels.push(rel(link, fk, parent, pk));
  }
  cols.push(...vaultMetaColumns());
  link.columns = cols;
  link.description = `Relationship between ${parents.map((p) => p.name).join(', ')}.`;
  return { tables: [link], relationships: rels };
}

/** A normalized entity with an id, a name and audit columns. */
export function newEntity(rawName: string, schema: string, conv: NamingConvention = DEFAULT_NAMING): Table {
  const base = toSnakeCase(rawName) || 'entity';
  const t = makeTable('entity', ensurePrefix(base, 'entity', conv), schema, [
    // `<entity>_id` (not plain `id`) so FK columns created by connecting tables get meaningful names.
    makeColumn({ name: `${base}_id`, logicalType: 'bigint', role: 'surrogate_key', description: `Primary key of ${base}.` }),
    makeColumn({ name: `${base}_name`, logicalType: 'string', nullable: false }),
    ...auditColumns(),
  ]);
  return t;
}

/** A wide One Big Table with a grain and an example measure. */
export function newWideTable(rawName: string, schema: string, conv: NamingConvention = DEFAULT_NAMING): Table {
  const base = toSnakeCase(rawName) || 'wide';
  const t = makeTable('wide', ensurePrefix(base, 'wide', conv), schema, [
    makeColumn({ name: `${base}_id`, logicalType: 'string', role: 'natural_key', description: 'Identifier of the row at the declared grain.' }),
    makeColumn({ name: 'event_date', logicalType: 'date', nullable: false }),
    makeColumn({ name: 'amount', logicalType: 'decimal', precision: 18, scale: 2, role: 'measure', additivity: 'additive', nullable: true }),
    ...auditColumns(),
  ]);
  t.fact = { grain: `One row per ${base.replace(/_/g, ' ')}.`, factType: 'transaction' };
  return t;
}
