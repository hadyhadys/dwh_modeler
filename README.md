# DW Modeler — Phase 1 prototype

A browser-only tool for designing data models and generating DDL:

- **OLAP**: Kimball star schemas, Data Vault 1.0 / 2.0, Inmon 3NF and One Big Table, for **Snowflake**,
  **BigQuery** and **Tencent Cloud DLC (Iceberg native tables, Spark SQL engine)**.
- **OLTP**: normalized relational (3NF) models for **PostgreSQL** and **MySQL**.

Phase 1 is a clickable prototype for internal trial by the data team. There is no backend: projects live in
your browser's `localStorage` and are shared by exporting and importing `.json` files.

## What it does

- **Project setup**: *New project* asks three things in order. Each choice narrows the next:
  1. **Workload**: OLAP (analytics / warehouse) or OLTP (application database).
  2. **Database**: the databases that fit the workload.
  3. **Data model**: the modeling approaches that fit the workload.

  The choice decides which table kinds, column roles, templates, lint rules and DDL dialects the editor offers.
  See [Workloads, databases and data models](#workloads-databases-and-data-models).
- **Projects**: create, rename, duplicate, delete, *New from sample* (retail Sales star schema), import and export as JSON.
- **ERD canvas** (React Flow):
  - drag, zoom, pan, minimap, fit to view, and auto layout (facts in the centre, dimensions around them);
  - nodes colour-coded by kind, showing SK, NK, FK and DD badges, Σ for measures, and PII markers;
  - drag from a column handle to another table's column (or its header) to create a relationship;
  - undo/redo, and the Delete key.
- **Table editor** (right panel):
  - name, schema, kind and description, with a one-click fix that adds the missing prefix;
  - inline column grid: drag to reorder; edit type, role, NOT NULL, PII, description, precision/scale and additivity;
  - fact settings: grain (required) and fact type;
  - dimension settings: SCD type. Switching to SCD2 adds `valid_from`, `valid_to` and `is_current`; switching away offers to remove them. Conformed, role-playing and junk flags;
  - physical options per dialect.
- **Kimball helpers**:
  - one-click `dim_date`;
  - SCD2 dimension and transaction fact templates;
  - connecting a fact to a dimension creates the FK column, named after the target SK;
  - linking the same dimension twice suggests a role name.
- **Lint panel**: runs on every change; click an issue to jump to it. Rules are listed below.
- **DDL panel**: DDL for the project's database, syntax highlighting, whole model or selected tables, Copy, Download `.sql`.
- **Data dictionary**: search and filter by table, kind or PII; export as Markdown or CSV.

## Workloads, databases and data models

| Workload | Databases | Data models |
|---|---|---|
| OLAP | Snowflake, BigQuery, Tencent DLC (Iceberg) | Kimball, Data Vault 1.0, Data Vault 2.0, Inmon (3NF EDW), One Big Table |
| OLTP | PostgreSQL, MySQL | Relational (3NF) |

Kimball and Data Vault are analytical patterns, so OLTP projects only offer the relational model. The mapping
lives in `src/domain/approaches.ts`.

| Data model | Table kinds | Templates (left toolbar) |
|---|---|---|
| Kimball | fact, dimension, bridge, staging | `dim_date`, SCD2 dimension, transaction fact |
| Data Vault 1.0 | hub, link, satellite, reference, staging | hub + satellite, link between selected hubs |
| Data Vault 2.0 | hub, link, satellite, PIT, bridge, reference, staging | hub + satellite, link between selected hubs |
| Inmon (3NF EDW) | entity, reference, staging | entity |
| One Big Table | wide, staging | wide table |
| Relational (3NF) | entity, reference | entity |

### Data Vault 1.0 vs 2.0

| | 1.0 | 2.0 |
|---|---|---|
| Hub and link key | sequence surrogate key (`*_sk`, bigint) | hash of the business key (`*_hk`) |
| Satellite change detection | compare attributes | `hashdiff` column |
| Satellite end-dating | `load_end_date` column | insert-only, no end date |
| Extra kinds | none | PIT and bridge tables |

Both versions require `load_date` and `record_source` on hubs, links and satellites. A satellite's primary key is
its parent key plus `load_date`. Hash keys use the logical `string` type; how they are computed (MD5, SHA-1 and so
on) is up to your load process.

In 3NF projects the key roles read *Primary key* (PK) and *Unique key* (UK). They are stored as `surrogate_key`
and `natural_key`, so generators and JSON files treat them the same way.

## Run it

Requires Node ≥ 22.18 (Node 24+ recommended).

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest unit + snapshot tests
npm run build      # type-check (tsc) + production build into dist/
npm run sample     # regenerate src/samples/sales.json from the domain helpers
```

Keyboard shortcuts:
- `Delete` / `Backspace` removes the selected tables and relationships.
- `Ctrl/⌘+Z` undoes. `Ctrl/⌘+Shift+Z` or `Ctrl+Y` redoes.
- `Shift`/`Ctrl` + click adds to the selection; drag on empty canvas to box-select.

## Folder overview

```
src/
  domain/            Pure TypeScript, no React: reusable server-side in Phase 2
    types.ts         Project / Table / Column / Relationship types (logical types only)
    approaches.ts    workloads, databases, data models and the kinds/roles each one uses
    model.ts         ids, defaults, naming helpers, keys, clone, remove helpers
    kimball.ts       SCD2 helpers, audit columns, dim_date, Kimball templates, blank tables, connectTables
    templates.ts     Data Vault (hub + satellite, link), 3NF entity and OBT templates
    reserved.ts      reserved SQL words per database
    lint.ts          validation rules → LintIssue[]
    schema.ts        zod schema for import validation + (de)serialization
  generators/        Pure functions: Project → string
    common.ts        ordering (dims before facts), FK resolution, quoting helpers
    snowflake.ts  bigquery.ts  dlc-iceberg.ts  postgres.ts  mysql.ts
    dictionary.ts    rows + Markdown + CSV
    index.ts         generator registry
  storage/           Persistence port + adapters
    repository.ts    ProjectRepository interface (async)
    localRepository.ts  localStorage adapter (+ in-memory storage for tests)
    index.ts         the single place where the adapter is chosen
  store/             Zustand: editor (project, history, selection, actions), projects list,
                     prefs (persisted with zustand/persist), toasts, hash router
  components/        canvas/ (nodes, edges), panels/ (properties, columns, physical, lint/DDL drawer),
                     NewProjectDialog, TopBar, LeftToolbar, DictionaryView, ui primitives, icons
  pages/             ProjectList, ModelEditor
  samples/sales.json Sample retail star schema (generated by scripts/build-sample.ts)
  lib/               auto layout (dagre), SQL highlighter, download helpers, colour palette
tests/               Vitest: generators (snapshots), type mapping, Kimball and other templates, every
                     lint rule, dictionary, JSON round-trip, repository
```

`domain/` and `generators/` import each other using explicit `.ts` extensions and only erasable TypeScript
syntax, so Node runs them directly (see `scripts/build-sample.ts`). A Phase 2 backend can import them unchanged.

## Data model notes

- Columns store a **logical type** (`string`, `integer`, `bigint`, `decimal(p,s)`, `float`, `boolean`, `date`,
  `timestamp`, `timestamp_tz`, `json`). Each generator maps it to a physical type.
- Relationships point from the referencing ("many") side to the referenced key:
  `fact_sales.customer_sk → dim_customer.customer_sk`. They carry a cardinality and an optional role name.
- Fact and dimension metadata (`table.fact`, `table.dimension`) are kept when a table changes kind, so switching
  kinds loses nothing.
- Physical options refer to column **ids**, so renaming a column keeps its partition and cluster settings.
- Every project has a `schemaVersion` for future migrations.

### Type mapping

| Logical | Snowflake | BigQuery | DLC (Spark SQL) | PostgreSQL | MySQL |
|---|---|---|---|---|---|
| string | VARCHAR | STRING | string | TEXT | VARCHAR(255) |
| integer | NUMBER(38,0) | INT64 | int | INTEGER | INT |
| bigint | NUMBER(38,0) | INT64 | bigint | BIGINT | BIGINT |
| decimal(p,s) | NUMBER(p,s) | NUMERIC(p,s) / BIGNUMERIC(p,s)¹ | decimal(p,s) | NUMERIC(p,s) | DECIMAL(p,s)² |
| float | FLOAT | FLOAT64 | double | DOUBLE PRECISION | DOUBLE |
| boolean | BOOLEAN | BOOL | boolean | BOOLEAN | BOOLEAN |
| date | DATE | DATE | date | DATE | DATE |
| timestamp | TIMESTAMP_NTZ | DATETIME | timestamp | TIMESTAMP | DATETIME(6) |
| timestamp_tz | TIMESTAMP_TZ | TIMESTAMP | timestamp | TIMESTAMPTZ | TIMESTAMP(6)³ |
| json | VARIANT | JSON | string | JSONB | JSON |

¹ BIGNUMERIC is used when precision > 38, scale > 9, or more than 29 integer digits (NUMERIC's limits).
² Clamped to MySQL's limits: precision ≤ 65, scale ≤ 30.
³ MySQL TIMESTAMP is stored in UTC and limited to 1970–2038.

### Lint rules

| Rule | Severity |
|---|---|
| `fact-no-grain`: fact without a grain statement | error |
| `fact-no-measures`: fact without measures (and not factless) | warning |
| `dim-no-sk`: dimension without a surrogate key | error |
| `dim-no-nk`: dimension without a natural key (junk dims exempt) | warning |
| `scd2-missing-meta`: SCD2 dimension missing valid_from / valid_to / is_current | error |
| `fk-no-relationship`: FK column not connected | error |
| `rel-non-key-target`: relationship points to a non-key column | error |
| `rel-broken`: relationship references a deleted table or column | error |
| `fact-to-fact`: fact-to-fact relationship | warning |
| `naming-prefix`: fact without `fact_` or dimension without `dim_` | warning |
| `naming-snake-case`: table or column not lowercase snake_case | warning |
| `duplicate-table` / `duplicate-column` | error |
| `measure-no-description`: semi- or non-additive measure without description | info |
| `pii-no-description`: PII column without description | info |
| `bq-cluster-limit`: more than 4 BigQuery clustering columns | warning |
| `kind-approach-mismatch`: table kind the project's data model doesn't use (e.g. a fact in a 3NF project) | warning |
| `reserved-word`: table or column name is a reserved word in the project's database | warning |
| `vault-no-key`: hub or link without a hash key (2.0) or sequence key (1.0) | error |
| `vault-key-style`: hash key in a 1.0 project, or sequence key in a 2.0 project | warning |
| `vault-hub-no-bk`: hub without a business key | error |
| `vault-missing-meta`: hub, link or satellite without `load_date` or `record_source` | error |
| `vault-hub-fk`: hub that references another table (use a link) | error |
| `vault-link-parents`: link connected to fewer than two hubs or links | warning |
| `vault-sat-parent`: satellite not attached to exactly one hub or link | error |
| `vault-sat-hashdiff`: Data Vault 2.0 satellite without `hashdiff` | warning |
| `entity-no-pk`: entity (or 3NF reference table) without a primary key | error |
| `wide-no-grain`: wide (OBT) table without a grain statement | warning |

Kimball rules fire only on fact and dimension tables, Data Vault rules only on hubs, links and satellites, so each
rule applies to the data model that uses those kinds. The `naming-prefix` rule also covers hubs (`hub_`), links
(`link_`), satellites (`sat_`), PIT tables (`pit_`) and wide tables (`obt_`).

## Adding a dialect generator

1. Add the id to `DIALECTS` in `src/domain/types.ts` (for example `'redshift'`), and an entry in `DIALECT_INFO`
   in `src/domain/approaches.ts` with the workloads it serves; that puts it in the *New project* dialog.
2. If the dialect needs per-table options, add them to `PhysicalOptions` and to `defaultPhysical()` in
   `domain/model.ts`, and add a schema entry with a `.default(...)` in `domain/schema.ts` so older JSON files
   still import.
3. Create `src/generators/redshift.ts` exporting `redshiftType(column)` and
   `generateRedshift(project, opts): string`. Reuse `orderedTables`, `foreignKeys`, `pkColumns` and the quoting
   helpers from `generators/common.ts`.
4. Register it in `GENERATORS` in `src/generators/index.ts`. The new-project dialog offers the registered dialects
   that fit each workload. Add an options component in `components/panels/PhysicalOptions.tsx` if you added options,
   and a settings section in `ProjectSettingsPanel` if it needs project-level settings.
5. If it has reserved words beyond the ANSI core, add them in `src/domain/reserved.ts`.
6. Add tests: a type-mapping case in `tests/typemap.test.ts` and a snapshot in `tests/generators.test.ts`.

## DLC specifics, and settings to verify

The DLC generator targets **DLC native tables (Iceberg) on the Spark SQL engine**. Presto is not targeted. It
uses only DDL available in Iceberg 0.13.x. Where the syntax for your environment was uncertain, the behaviour is
configurable instead of hard-coded:

| Concern | How it's handled | Where |
|---|---|---|
| `USING iceberg` clause | Off by default (DLC native tables are Iceberg already). Turn it on if your engine needs it. | Project settings → *DLC: emit USING iceberg* |
| `NOT NULL` on columns | On by default. Turn it off if your engine rejects required columns in DDL. | Project settings → *DLC: emit NOT NULL* |
| Catalog prefix | Optional, e.g. `DataLakeCatalog`. | Project settings → *DLC catalog* |
| `format-version` | Default `2`, per table. | Physical options → DLC |
| `write.upsert.enabled` | Per-table toggle. Suggested for SCD1/SCD2 dims and accumulating snapshots. | Physical options → DLC |
| Identifier / primary-key property for upsert tables | **Not hard-coded.** Add it as a key/value under *Extra TBLPROPERTIES*, using the property name your DLC engine version expects. | Physical options → DLC |
| Partition transforms | `identity`, `years`, `months`, `days`, `hours`, `bucket(N, col)`, `truncate(L, col)` | Physical options → DLC |

Iceberg has no PK/FK constraints. The generator writes keys as `-- PK:` and `-- FK:` comments above each table,
and as `[PK]` / `[FK -> table.col]` tags in column comments. Each generated file starts with a header that names
the target engine and asks you to check properties against your DLC engine version.

## PostgreSQL and MySQL notes

- Constraints are enforced, so every table is created first and foreign keys are added afterwards with
  `ALTER TABLE … ADD CONSTRAINT`. The order of tables and cycles between them don't matter.
- A single integer/bigint primary key becomes `GENERATED BY DEFAULT AS IDENTITY` (PostgreSQL) or `AUTO_INCREMENT`
  (MySQL). Turn it off per table under Physical options.
- Natural keys of entities and reference tables (and business keys of hubs) get a `UNIQUE` constraint.
- PostgreSQL: `CREATE SCHEMA IF NOT EXISTS` for non-`public` schemas, an index on every FK column (PostgreSQL
  doesn't add one), and comments via `COMMENT ON`.
- MySQL: the schema is used as the database (`CREATE DATABASE IF NOT EXISTS`), tables use `ENGINE=InnoDB` and
  `utf8mb4`, and comments are inline.
- Reserved words such as `order` or `user` are quoted (`"order"` in PostgreSQL, `` `order` `` in MySQL), and lint
  suggests renaming them. Names longer than the identifier limit (63 / 64) are shortened with a hash suffix.

## Snowflake and BigQuery notes

- **Snowflake**:
  - PK/FK constraints are emitted, with a header comment that Snowflake does not enforce them.
  - How the surrogate key is filled is set per table: none (ETL fills it), `AUTOINCREMENT`, or a sequence (`CREATE SEQUENCE …` plus `DEFAULT seq.NEXTVAL`).
  - `CLUSTER BY` is emitted if set.
- **BigQuery**:
  - Tables render as `` `project.dataset.table` ``; the project id is optional.
  - PK/FK constraints are emitted as `NOT ENFORCED`.
  - `PARTITION BY` takes a date, DATETIME or TIMESTAMP column at day, hour, month or year granularity; the generator picks `DATE()` or `*_TRUNC()` as needed.
  - `CLUSTER BY` keeps at most 4 columns; extra columns are dropped with a warning comment and flagged by lint.
- All generators order tables so referenced tables come first: staging, reference, dimensions / hubs / entities,
  links, bridges / satellites, then facts / PIT / wide tables. Within that, a table is placed after the tables it
  references where possible. They include table and column comments taken from descriptions.

## Known limitations (Phase 1)

- The workload, database and data model are fixed when a project is created; the UI shows only that database's DDL,
  settings and physical options. Older projects import as OLAP / Kimball with their saved database.
- There are no templates for PIT and Data Vault bridge tables; add them as blank tables and connect them.
- Hash keys are typed `string`; there is no binary logical type yet.
- PostgreSQL and MySQL output has no partitioning or extra indexes beyond PK, UNIQUE and FK.

- Data is per browser (`localStorage`). Clearing site data deletes projects; export JSON to back up and share.
- No real-time collaboration and no merging of concurrent edits; importing a project with an existing id
  creates a copy.
- Composite surrogate keys work in PK constraints, but a relationship links exactly one column pair.
- Undo/redo history lives in memory and resets when you leave the editor. Typing in a field collapses into one
  undo step per field.
- Auto layout is a heuristic (dagre with dimensions split left and right of the facts). Very large models may
  still need manual tidying.
- The SQL highlighter is a lightweight tokenizer, not a full parser. DDL is not validated against a live warehouse.
- Desktop browsers only; the UI is not designed for touch or small screens.

## Phase 2 roadmap

- Backend and persistence: an `ApiProjectRepository` that implements `ProjectRepository` (selected in `src/storage/index.ts`), on Postgres.
- Auth and workspaces, with roles.
- Versioning: model history, diffs, and migration DDL (ALTER) between versions.
- Export to dbt: models, `schema.yml` with descriptions and tests (unique and not_null on SKs, relationships on FKs), and SCD2 snapshots.
- More dialects (Redshift, Databricks/Delta, StarRocks), and DLC presets once the property names are confirmed.
- Collaboration: comments, review and approval, Git sync.
- Reverse-engineering from information_schema (out of scope for Phase 1).
