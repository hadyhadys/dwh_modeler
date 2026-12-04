# Build: "DW Modeler" — Clickable Prototype (Phase 1)

## Context
Build a clickable, frontend-only prototype of a web app for designing **Kimball dimensional data models** for a data warehouse. It will be trialed internally by our data team first, then grow into a real SaaS later (Phase 2 adds backend, auth, versioning, dbt export). Structure the code so a backend can be plugged in later without rewriting the UI.

- UI language: **English**
- Methodology: **Kimball** (star schema) only for now
- Target DDL dialects: **Snowflake**, **BigQuery**, **Tencent Cloud DLC (Iceberg native tables, Spark SQL engine)**
- Naming convention: `fact_` prefix for fact tables, `dim_` prefix for dimensions, all lowercase snake_case

## Tech stack (use exactly this)
- React 18 + Vite + TypeScript (strict mode)
- **React Flow** (`@xyflow/react`) for the ERD canvas
- Tailwind CSS for styling, plus a small set of hand-built components (no heavy UI kit)
- **Zustand** for state, persisted to `localStorage`
- `dagre` (or `elkjs`) for auto-layout
- Vitest for unit tests
- No backend, no auth, no network calls

## Folder structure (suggested)
```
src/
  domain/          # pure TS types + model logic, no React
    types.ts
    kimball.ts     # SCD2 column helpers, dim_date generator, templates
    lint.ts        # validation rules
  generators/      # pure functions: Model -> string
    snowflake.ts
    bigquery.ts
    dlc-iceberg.ts
    dictionary.ts  # Markdown + CSV data dictionary
    index.ts
  storage/         # persistence adapter (localStorage now, API later)
    repository.ts  # interface
    localRepository.ts
  store/           # Zustand stores
  components/      # canvas, nodes, edges, panels, dialogs
  pages/           # ProjectList, ModelEditor
  samples/         # sample project JSON
tests/
```
Keep `domain/` and `generators/` free of React so they can be reused server-side later.

## Data model (internal JSON schema)
Define these types in `domain/types.ts` (adjust names if needed, but keep the concepts):

- **Project**: id, name, description, createdAt, updatedAt, settings (`namingConvention`, `defaultDialect`, `dlcCatalog?`, `defaultSchema`), tables[], relationships[], layout (node positions)
- **Table**: id, name, schema, kind (`fact` | `dimension` | `bridge` | `staging`), description, columns[], plus kind-specific metadata:
  - Fact: `grain` (free-text statement, required), `factType` (`transaction` | `periodic_snapshot` | `accumulating_snapshot` | `factless`)
  - Dimension: `scdType` (0 | 1 | 2), `isConformed`, `isRolePlaying`, `isJunk`, `isDegenerate`(n/a for tables, see column)
  - Physical options per dialect: partition column (+ transform for DLC: `identity`, `years`, `months`, `days`, `hours`, `bucket(n)`, `truncate(n)`), cluster-by columns (Snowflake/BigQuery)
- **Column**: id, name, logicalType (`string`, `integer`, `bigint`, `decimal(p,s)`, `float`, `boolean`, `date`, `timestamp`, `timestamp_tz`, `json`), nullable, description, role:
  - `surrogate_key` | `natural_key` | `foreign_key` | `measure` | `attribute` | `degenerate_dimension` | `audit` | `scd_meta`
  - For measures: `additivity` (`additive` | `semi_additive` | `non_additive`)
  - `isPII` flag
- **Relationship**: id, fromTableId, fromColumnId, toTableId, toColumnId, cardinality (`many_to_one` | `one_to_one`), roleName (for role-playing dims, e.g. `order_date` vs `ship_date` both → `dim_date`)

Use a **logical type system** and map to each dialect in the generators — do not store dialect-specific types on columns.

## Features

### 1. Project list page
- Create, rename, duplicate, delete projects
- "New from sample" → loads the sample Sales star schema (see below)
- Import/Export project as `.json` file (this is how the team will share models during the trial)

### 2. ERD canvas (model editor)
- Drag tables, zoom/pan, minimap, fit-to-view
- "Auto layout" button (facts in the center, dimensions around)
- Table node shows: name, kind badge, column list with key icons (SK / NK / FK), PII marker
- Color by kind: fact, dimension, bridge, staging (pick a clean, accessible palette)
- Create relationships by dragging from a column handle to another table's column; edge label shows cardinality and role name
- Toolbar: add Fact / Dimension / Bridge / Staging table, auto layout, undo/redo (keep a simple history stack in the store), toggle lint panel, open DDL panel
- Keyboard: Delete removes selection, Ctrl/Cmd+Z / Shift+Z undo/redo

### 3. Table editor (right side panel)
- Edit table name, schema, kind, description
- Column grid: add, reorder (drag), delete, edit all column fields inline
- Kind-specific section:
  - Fact: grain statement (required, show warning if empty), fact type, list of measures with additivity
  - Dimension: SCD type selector. Switching to **SCD2** auto-adds `valid_from` (timestamp), `valid_to` (timestamp), `is_current` (boolean) with role `scd_meta`; switching away offers to remove them. Conformed / role-playing / junk flags.
- Physical options section per dialect (partition, cluster)
- Auto-prefix: when kind is fact or dimension and the name lacks the prefix, offer a one-click fix

### 4. Kimball helpers & templates
- **Generate `dim_date`**: one click creates a standard date dimension (`date_key` int YYYYMMDD SK, `full_date`, `day_of_week`, `day_name`, `day_of_month`, `week_of_year`, `month`, `month_name`, `quarter`, `year`, `is_weekend`, `is_holiday`, fiscal year/quarter)
- **New SCD2 dimension** template: `<name>_sk` surrogate key, `<name>_id` natural key, SCD meta columns, audit columns (`created_at`, `updated_at`)
- **New transaction fact** template: `fact_<name>` with surrogate key, FK slots, a measure, degenerate dimension example, audit columns
- Adding an FK column in a fact via relationship auto-creates the FK column named after the target SK (e.g. `customer_sk`)

### 5. Linting (validation panel)
Run on every change, show severity (error / warning / info), click an issue to select the table/column:
- Fact table has no grain statement (error)
- Fact table has no measures and factType ≠ factless (warning)
- Dimension has no surrogate key (error)
- Dimension has no natural key (warning)
- SCD2 dimension missing `valid_from` / `valid_to` / `is_current` (error)
- FK column with no relationship, or relationship pointing to a non-key column (error)
- Fact-to-fact relationship (warning)
- Name violates convention: fact without `fact_`, dimension without `dim_`, non-snake_case, uppercase (warning)
- Duplicate table or column names (error)
- Semi-additive / non-additive measure with no description (info)
- PII column without description (info)

### 6. DDL generation
Panel with dialect tabs (Snowflake / BigQuery / DLC Iceberg), syntax-highlighted preview, "Copy" and "Download .sql" buttons. Option: whole model vs selected tables. Order tables so dimensions come before facts. Include table and column comments from descriptions.

**Snowflake**
- Types: string→`VARCHAR`, integer→`NUMBER(38,0)` (or `INTEGER`), bigint→`NUMBER(38,0)`, decimal→`NUMBER(p,s)`, float→`FLOAT`, boolean→`BOOLEAN`, date→`DATE`, timestamp→`TIMESTAMP_NTZ`, timestamp_tz→`TIMESTAMP_TZ`, json→`VARIANT`
- `CREATE OR REPLACE TABLE schema.table (...)`, `COMMENT = '...'`, column `COMMENT '...'`
- PK/FK as constraints (they are informational in Snowflake — add a comment saying so)
- `CLUSTER BY (...)` if set
- SCD2 surrogate key: `AUTOINCREMENT` or a sequence — make it an option

**BigQuery**
- Types: string→`STRING`, integer/bigint→`INT64`, decimal→`NUMERIC(p,s)` (or `BIGNUMERIC` when precision > 38), float→`FLOAT64`, boolean→`BOOL`, date→`DATE`, timestamp→`DATETIME`, timestamp_tz→`TIMESTAMP`, json→`JSON`
- Backtick-quoted `` `project.dataset.table` `` (project id is a project setting, optional)
- Column `OPTIONS(description="...")`, table `OPTIONS(description="...")`
- `PRIMARY KEY (...) NOT ENFORCED`, `FOREIGN KEY (...) REFERENCES ... NOT ENFORCED`
- `PARTITION BY` (date/timestamp column, or `DATE(ts)`) and `CLUSTER BY` (max 4 columns — lint if more)

**Tencent Cloud DLC — Iceberg native table (Spark SQL engine)**
- DLC native tables use Iceberg; target the **Spark SQL engine** (Presto in DLC is deprecated, don't target it). DLC's Iceberg syntax is based on Iceberg 0.13.x, so avoid newer Iceberg-only DDL features.
- Syntax shape:
  ```sql
  CREATE TABLE IF NOT EXISTS `db`.`table` (
    col_name col_type COMMENT 'col comment',
    ...
  )
  COMMENT 'table comment'
  PARTITIONED BY (col1, days(col2))
  TBLPROPERTIES (
    'format-version' = '2',
    'write.upsert.enabled' = 'true'   -- only for SCD/upsert tables, see below
  );
  ```
- Types: string→`string`, integer→`int`, bigint→`bigint`, decimal→`decimal(p,s)`, float→`double`, boolean→`boolean`, date→`date`, timestamp/timestamp_tz→`timestamp`, json→`string`
- **No PK/FK constraints**: emit key information as SQL comments above each table (e.g. `-- PK: customer_sk`, `-- FK: customer_sk -> dim_customer.customer_sk`) and in column COMMENTs
- Partition transforms supported in the UI: `identity`, `years`, `months`, `days`, `hours`, `bucket(n, col)`, `truncate(n, col)`
- Default `format-version` = 2. For SCD1/SCD2 dimensions and accumulating snapshot facts, offer `write.upsert.enabled = true` (and, if upsert is enabled, also emit the identifier/primary key property the team configures — keep this as a configurable extra-properties key/value list per table rather than hardcoding)
- Optional catalog prefix from project settings (e.g. `DataLakeCatalog`)
- Put a short header comment in the generated file noting it targets DLC Spark SQL and that properties should be verified against the team's DLC engine version

### 7. Data dictionary
- Page/tab listing all tables and columns: table, kind, column, type, role, nullable, PII, description
- Filter by table/kind/PII, search
- Export as Markdown and CSV

## Sample project (`samples/sales.json`)
A realistic retail Sales star schema:
- `fact_sales` (transaction fact, grain: "one row per order line"), measures: `quantity` (additive), `net_amount` (additive), `unit_price` (non-additive), degenerate dim `order_number`
- `fact_inventory_snapshot` (periodic snapshot, grain: "one row per product per store per day"), `on_hand_qty` (semi-additive)
- `dim_date` (role-playing: order_date, ship_date), `dim_customer` (SCD2, PII on email/phone), `dim_product` (SCD2), `dim_store` (SCD1), `dim_promotion` (SCD1)
- Partition/cluster options filled in for all three dialects

## Design / UX
- Clean, professional, dense-but-readable tool UI (think Linear / Figma panels), light theme first; dark mode is optional
- Layout: top bar (project name, dialect selector, export), left toolbar, center canvas, right properties panel, bottom drawer for lint + DDL
- Empty states with helpful CTAs ("Add your first fact table", "Load sample")
- Toasts for copy/export/import

## Quality bar
- TypeScript strict, no `any` in `domain/` and `generators/`
- Unit tests (Vitest) for: each DDL generator using the sample project (snapshot tests), type mapping, SCD2 helper, `dim_date` generator, every lint rule, JSON import/export round-trip
- Validate imported JSON (zod) and show a friendly error on bad files
- `npm run dev`, `npm run build`, `npm test` must all pass
- README: what it is, how to run, folder overview, how to add a new dialect generator, known limitations, Phase 2 roadmap

## Out of scope for Phase 1 (do not build)
Backend/DB, auth, multi-user collaboration, reverse engineering from a live warehouse, dbt export, Git sync, AI assistant, billing, Data Vault.

## How to work
1. Start by scaffolding the project and writing `domain/types.ts` + the sample JSON; show me the types before building UI.
2. Then build generators + tests (pure logic first), then the canvas and panels, then lint, dictionary, polish.
3. After each milestone, run tests and build, and tell me what's done and what's next.
4. If any DLC syntax detail is uncertain, make it configurable and note it in the README rather than guessing silently.
