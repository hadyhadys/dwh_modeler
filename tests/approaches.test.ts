import { describe, expect, it } from 'vitest';
import { APPROACH_INFO, approachesFor, dialectsFor, kindsFor } from '../src/domain/approaches.ts';
import { connectTables, newBlankTable } from '../src/domain/kimball.ts';
import { lintProject } from '../src/domain/lint.ts';
import { DEFAULT_NAMING, createProject, primaryKeyColumns } from '../src/domain/model.ts';
import { parseProjectJson, serializeProject } from '../src/domain/schema.ts';
import { newEntity, newHubWithSatellite, newLinkBetween, newWideTable } from '../src/domain/templates.ts';
import type { ModelingApproach, Project, Table } from '../src/domain/types.ts';
import { MODELING_APPROACHES } from '../src/domain/types.ts';
import { loadSample } from './helpers.ts';

const NOW = '2026-01-01T00:00:00.000Z';

function project(approach: ModelingApproach, tables: Table[] = [], relationships: Project['relationships'] = []): Project {
  const workload = APPROACH_INFO[approach].workloads[0];
  const p = createProject('t', NOW, { workload, modelingApproach: approach, dialect: dialectsFor(workload)[0] });
  return { ...p, tables, relationships };
}

describe('workload → database → approach', () => {
  it('OLAP offers warehouses and analytical approaches', () => {
    expect(dialectsFor('olap')).toEqual(['snowflake', 'bigquery', 'dlc']);
    expect(approachesFor('olap')).toEqual(['kimball', 'data_vault', 'data_vault_2', 'inmon', 'obt']);
  });
  it('OLTP offers relational databases and the relational approach', () => {
    expect(dialectsFor('oltp')).toEqual(['postgres', 'mysql']);
    expect(approachesFor('oltp')).toEqual(['relational']);
  });
  it('every approach belongs to at least one workload and has kinds', () => {
    for (const a of MODELING_APPROACHES) {
      expect(APPROACH_INFO[a].workloads.length).toBeGreaterThan(0);
      expect(kindsFor(a).length).toBeGreaterThan(0);
    }
  });
});

describe('project setup', () => {
  it('createProject stores the setup and picks a default schema', () => {
    const p = createProject('Orders', NOW, { workload: 'oltp', modelingApproach: 'relational', dialect: 'mysql' });
    expect(p.settings).toMatchObject({ workload: 'oltp', modelingApproach: 'relational', defaultDialect: 'mysql', defaultSchema: 'app' });
    expect(createProject('x', NOW, { workload: 'olap', modelingApproach: 'data_vault_2', dialect: 'snowflake' }).settings.defaultSchema).toBe('raw_vault');
  });
  it('defaults to OLAP / Kimball / Snowflake', () => {
    expect(createProject('x', NOW).settings).toMatchObject({ workload: 'olap', modelingApproach: 'kimball', defaultDialect: 'snowflake' });
  });
  it('older JSON without the new fields imports as OLAP / Kimball', () => {
    const raw = JSON.parse(serializeProject(loadSample()));
    delete raw.settings.workload;
    delete raw.settings.modelingApproach;
    delete raw.settings.namingConvention.hubPrefix;
    delete raw.tables[0].physical.postgres;
    const res = parseProjectJson(JSON.stringify(raw));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.project.settings.workload).toBe('olap');
      expect(res.project.settings.modelingApproach).toBe('kimball');
      expect(res.project.settings.namingConvention.hubPrefix).toBe('hub_');
      expect(res.project.tables[0].physical.postgres.identity).toBe(true);
    }
  });
  it('round-trips a Data Vault project', () => {
    const { tables, relationships } = newHubWithSatellite('customer', 'rv', 'data_vault_2');
    const p = project('data_vault_2', tables, relationships);
    const res = parseProjectJson(serializeProject(p));
    expect(res.ok && res.project).toEqual(p);
  });
});

describe('Data Vault templates', () => {
  it('DV 2.0 hub + satellite uses hash keys and hashdiff, and lints clean', () => {
    const { tables, relationships } = newHubWithSatellite('customer', 'rv', 'data_vault_2');
    const [hub, sat] = tables;
    expect(hub.name).toBe('hub_customer');
    expect(sat.name).toBe('sat_customer_details');
    expect(hub.columns.map((c) => c.role)).toEqual(['hash_key', 'business_key', 'load_date', 'record_source']);
    expect(sat.columns.some((c) => c.role === 'hashdiff')).toBe(true);
    expect(relationships).toHaveLength(1);
    expect(relationships[0]).toMatchObject({ fromTableId: sat.id, toTableId: hub.id });
    expect(lintProject(project('data_vault_2', tables, relationships))).toEqual([]);
  });
  it('DV 1.0 hub + satellite uses sequence keys and a load end date', () => {
    const { tables, relationships } = newHubWithSatellite('customer', 'rv', 'data_vault');
    const [hub, sat] = tables;
    expect(hub.columns[0]).toMatchObject({ name: 'customer_sk', role: 'surrogate_key', logicalType: 'bigint' });
    expect(sat.columns.some((c) => c.role === 'load_end_date')).toBe(true);
    expect(sat.columns.some((c) => c.role === 'hashdiff')).toBe(false);
    expect(lintProject(project('data_vault', tables, relationships))).toEqual([]);
  });
  it('satellite primary key is parent key + load date', () => {
    const sat = newHubWithSatellite('customer', 'rv', 'data_vault_2').tables[1];
    expect(primaryKeyColumns(sat).map((c) => c.name)).toEqual(['customer_hk', 'load_date']);
  });
  it('links two hubs with one FK each', () => {
    const a = newHubWithSatellite('customer', 'rv', 'data_vault_2').tables[0];
    const b = newHubWithSatellite('product', 'rv', 'data_vault_2').tables[0];
    const res = newLinkBetween([a, b], 'rv', 'data_vault_2');
    if ('error' in res) throw new Error(res.error);
    const [link] = res.tables;
    expect(link.name).toBe('link_customer_product');
    expect(link.columns.map((c) => c.name)).toEqual(['customer_product_hk', 'customer_hk', 'product_hk', 'load_date', 'record_source']);
    expect(res.relationships.map((r) => r.toTableId)).toEqual([a.id, b.id]);
    expect(lintProject(project('data_vault_2', [a, b, link], res.relationships))).toEqual([]);
  });
  it('refuses to link fewer than two hubs', () => {
    const a = newHubWithSatellite('customer', 'rv', 'data_vault_2').tables[0];
    expect(newLinkBetween([a], 'rv', 'data_vault_2')).toEqual({ error: 'Select at least two hubs to link.' });
  });
  it('dragging from a hub header to a satellite header puts the FK in the satellite', () => {
    const hub = newBlankTable('hub', 'rv', [], DEFAULT_NAMING, 'data_vault_2');
    const sat = newBlankTable('satellite', 'rv', [], DEFAULT_NAMING, 'data_vault_2');
    const r = connectTables(project('data_vault_2', [hub, sat]), { sourceTableId: hub.id, sourceColumnId: null, targetTableId: sat.id, targetColumnId: null });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.relationship).toMatchObject({ fromTableId: sat.id, toTableId: hub.id });
    const satAfter = r.project.tables.find((t) => t.id === sat.id)!;
    expect(satAfter.columns[0]).toMatchObject({ name: 'new_hk', role: 'foreign_key' });
  });
});

describe('blank tables', () => {
  it('each approach\'s blank tables carry the columns its lint rules require', () => {
    for (const a of MODELING_APPROACHES) {
      for (const k of kindsFor(a)) {
        const t = newBlankTable(k, 's', [], DEFAULT_NAMING, a);
        const rules = lintProject(project(a, [t])).map((i) => i.rule);
        // Relationship-dependent rules are expected on a lone table; nothing else should fire.
        const allowed = ['fk-no-relationship', 'fact-no-grain', 'fact-no-measures', 'vault-link-parents', 'vault-sat-parent', 'wide-no-grain'];
        expect({ a, k, rules: rules.filter((r) => !allowed.includes(r)) }).toEqual({ a, k, rules: [] });
      }
    }
  });
});

describe('3NF and OBT templates', () => {
  it('entity has a PK named after the entity and lints clean', () => {
    const e = newEntity('customer', 'public');
    expect(e.name).toBe('customer');
    expect(e.columns[0]).toMatchObject({ name: 'customer_id', role: 'surrogate_key' });
    expect(lintProject(project('relational', [e]))).toEqual([]);
  });
  it('connecting two entities creates a <entity>_id FK', () => {
    const c = newEntity('customer', 'public');
    const o = newEntity('order', 'public');
    const r = connectTables(project('relational', [c, o]), { sourceTableId: o.id, sourceColumnId: null, targetTableId: c.id, targetColumnId: null });
    expect(r.ok && r.project.tables[1].columns.map((x) => x.name)).toContain('customer_id');
  });
  it('wide table has a grain and lints clean', () => {
    const w = newWideTable('sales', 'analytics');
    expect(w.name).toBe('obt_sales');
    expect(w.fact.grain).toBe('One row per sales.');
    expect(lintProject(project('obt', [w]))).toEqual([]);
  });
});
