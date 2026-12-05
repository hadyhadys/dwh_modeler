# CLAUDE.md

DW Modeler: a browser-only tool for designing data models and generating DDL. A project is created for a workload
(OLAP or OLTP), a database (Snowflake, BigQuery, Tencent DLC Iceberg; PostgreSQL, MySQL) and a data model (Kimball,
Data Vault 1.0/2.0, Inmon 3NF, One Big Table; relational 3NF for OLTP). This is the Phase 1 prototype, so there is
no backend: projects live in `localStorage` and are shared as JSON files. See `README.md` for features, the type mapping, lint rules and the roadmap.

## Commands

```bash
npm run dev          # Vite dev server
npm test             # Vitest (unit + snapshot), must stay green
npm run build        # tsc --noEmit + vite build, must stay green
npm run typecheck    # tsc only
npm run sample       # regenerate src/samples/sales.json (node runs the .ts directly)
npx vitest run -u    # update snapshots, only after reviewing the DDL diff
```

Node ≥ 22.18 (Node strips types natively).

## Architecture

- `src/domain/`: pure TypeScript, no React or browser APIs. It holds the types, model helpers, Kimball helpers (SCD2,
  dim_date, templates, `connectTables`), lint and the zod import schema. Phase 2 will reuse it on the server.
- `src/domain/approaches.ts` is the single source for which databases and data models fit each workload, and which
  table kinds and column roles each data model offers. UI pickers, the toolbar and lint read from it.
- `src/generators/`: pure `Project → string` functions, one file per dialect, registered in `generators/index.ts`.
- `src/storage/`: the async `ProjectRepository` interface plus a localStorage adapter. Pick the adapter only in
  `storage/index.ts`.
- `src/store/`: Zustand stores. Model edits go through `useEditor`, which owns undo/redo (coalesce keys plus a
  1200 ms window) and a debounced save. Don't mutate the project outside its actions.
- `src/components/`, `src/pages/`: the React UI. Routing uses a hash router (`store/router.ts`).

## Conventions

- Inside `domain/` and `generators/`, write imports with explicit `.ts` extensions and use only erasable TS syntax: no
  `enum`, no `namespace`, no parameter properties. This lets `node scripts/build-sample.ts` run them unbundled.
- TypeScript is strict. No `any` in `domain/` or `generators/`.
- Columns store logical types only. Physical types come from each generator's `*Type()` mapper.
- Physical options and relationships refer to column ids, never column names.
- New fields on `Project`/`Table`/`Column` need a `.default(...)` in `domain/schema.ts`, so older exported JSON still
  imports. Bump `SCHEMA_VERSION` only for breaking changes.
- Default prefixes are `fact_`, `dim_`, `bridge_`, `stg_`, `hub_`, `link_`, `sat_`, `pit_`, `ref_`, `obt_` (entities
  have none). They are configurable per project; read them via `prefixFor()`, never hard-code them.
- Lint rules are scoped by table kind, not by approach, so a rule only fires on the kinds it is about. Use
  `primaryKeyColumns()` for keys: satellites and PIT tables use parent key + `load_date`.
- Adding a data model: add it to `MODELING_APPROACHES`, describe it in `APPROACH_INFO`, add any new kinds/roles
  (with `KIND_STYLE`, `prefixFor`, generator `KIND_ORDER` and schema defaults), templates and lint rules.
- UI styling uses Tailwind v4. Shared input styles (`.input`, `.input-bare`) live in `src/index.css`. Override their
  width with `!w-*`.

## Library notes

- `@xyflow/react` is v13, whose API differs from v12. Node changes arrive as a `NodeChangeset`; apply them with
  `changes.applyTo(nodes)`. Handle ids are `L:<colId>` / `R:<colId>`, or `L:table` / `R:table` for the header. See
  `components/canvas/TableNode.tsx`.
- Edges only use a column handle once React Flow has measured it (read from `useNodesStore` in `Canvas.tsx`);
  otherwise an edge to a just-created FK column logs "Couldn't create edge for source handle id".
- Keep the React Flow attribution visible. Hiding it requires a Pro subscription.
- zod v4 and TypeScript 7.

## DLC

The exact DLC syntax is unconfirmed, so it is configurable, not hard-coded:

- project settings: `dlcUsingIceberg`, `dlcEmitNotNull`, `dlcCatalog`;
- per-table physical options: `formatVersion`, `upsertEnabled`, `extraProperties`.

Don't hard-code an identifier or primary-key TBLPROPERTY for upsert tables; users add it themselves under
`extraProperties`. If you change DLC output, also update the "DLC specifics" table in `README.md`.

## Tests

Tests live in `tests/`.

- Generator output is covered by snapshots. Every lint rule has a pass/fail test, and the JSON round-trip and the
  repository are tested.
- Adding a lint rule: add it to `LINT_RULES`, add a test in `tests/lint.test.ts` (Kimball/generic) or
  `tests/lint-approaches.test.ts` (other data models), and add a row to the README table.
- Adding a dialect: follow "Adding a dialect generator" in `README.md` (it also needs a `DIALECT_INFO` entry).
