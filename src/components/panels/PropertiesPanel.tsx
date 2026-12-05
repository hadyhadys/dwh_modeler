import type { NamingConvention, Project, Relationship, ScdType, Table, TableKind } from '../../domain/types.ts';
import { CARDINALITIES, FACT_TYPES } from '../../domain/types.ts';
import { APPROACH_INFO, DIALECT_INFO, KIND_LABEL, WORKLOAD_INFO, kindsFor } from '../../domain/approaches.ts';
import { ensurePrefix, findColumn, findTable, isKeyRole, isSnakeCase, prefixFor, toSnakeCase } from '../../domain/model.ts';
import { scd2ColumnIds, setScdType } from '../../domain/kimball.ts';
import { suggestsUpsert } from '../../generators/index.ts';
import { useEditor } from '../../store/editor.ts';
import { KIND_STYLE, roleLabel, roleTag } from '../../lib/kindStyle.ts';
import { Button, Checkbox, Field, Section, Select, confirmDialog } from '../ui.tsx';
import { IconAlert, IconTrash, IconWand } from '../icons.tsx';
import { ColumnGrid } from './ColumnGrid.tsx';
import { PhysicalOptions } from './PhysicalOptions.tsx';

export function PropertiesPanel({ project }: { project: Project }) {
  const selection = useEditor((s) => s.selection);
  let body;
  if (selection.tableIds.length === 1) {
    const t = findTable(project, selection.tableIds[0]);
    body = t ? <TableEditor key={t.id} table={t} project={project} /> : null;
  } else if (selection.tableIds.length > 1) {
    body = <MultiSelection project={project} ids={selection.tableIds} />;
  } else if (selection.relationshipId) {
    const r = project.relationships.find((x) => x.id === selection.relationshipId);
    body = r ? <RelationshipEditor rel={r} project={project} /> : null;
  }
  return <aside className="flex h-full w-[440px] shrink-0 flex-col overflow-y-auto border-l border-slate-200 bg-white">{body ?? <ProjectSettingsPanel project={project} />}</aside>;
}

// ---------------------------------------------------------------------------

/** Kinds whose name prefix is suggested (mirrors the naming-prefix lint rule). */
const PREFIXED_KINDS = new Set<TableKind>(['fact', 'dimension', 'hub', 'link', 'satellite', 'pit', 'wide']);

/** Naming-convention field for each kind. */
const PREFIX_FIELD: Record<TableKind, keyof Omit<NamingConvention, 'enforceSnakeCase'>> = {
  fact: 'factPrefix',
  dimension: 'dimensionPrefix',
  bridge: 'bridgePrefix',
  staging: 'stagingPrefix',
  hub: 'hubPrefix',
  link: 'linkPrefix',
  satellite: 'satellitePrefix',
  pit: 'pitPrefix',
  reference: 'referencePrefix',
  entity: 'entityPrefix',
  wide: 'widePrefix',
};

function TableEditor({ table: t, project }: { table: Table; project: Project }) {
  const { updateTable, deleteTables } = useEditor.getState();
  const conv = project.settings.namingConvention;
  const style = KIND_STYLE[t.kind];
  const prefixed = ensurePrefix(t.name, t.kind, conv);
  const needsPrefix = PREFIXED_KINDS.has(t.kind) && prefixed !== t.name;
  const approach = project.settings.modelingApproach;
  const kinds = kindsFor(approach).includes(t.kind) ? kindsFor(approach) : [...kindsFor(approach), t.kind];
  const fkColumnIds = new Set(project.relationships.filter((r) => r.fromTableId === t.id).map((r) => r.fromColumnId));
  const set = (patch: Partial<Table>, key?: string) => updateTable(t.id, (x) => ({ ...x, ...patch }), key ? `tbl:${t.id}:${key}` : undefined);

  const changeScd = async (scd: ScdType) => {
    if (scd === t.dimension.scdType) return;
    let remove = false;
    if (t.dimension.scdType === 2 && scd2ColumnIds(t).length > 0) {
      remove = await confirmDialog({
        title: `Switch ${t.name} to SCD${scd}?`,
        message: (
          <>
            SCD{scd} doesn't track history. Remove the SCD2 meta columns <code className="font-mono text-[12px]">valid_from</code>, <code className="font-mono text-[12px]">valid_to</code> and{' '}
            <code className="font-mono text-[12px]">is_current</code>?
          </>
        ),
        confirmLabel: 'Remove columns',
        cancelLabel: 'Keep them',
      });
    }
    updateTable(t.id, (x) => setScdType(x, scd, remove));
  };

  return (
    <div>
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur">
        <span className="h-3 w-3 rounded-sm" style={{ background: style.accent }} />
        <span className="truncate font-mono text-[13px] font-semibold text-slate-900">{t.name}</span>
        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ring-1 ${style.badge}`}>{style.label}</span>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto hover:!text-red-600"
          onClick={async () => {
            if (await confirmDialog({ title: `Delete ${t.name}?`, message: 'The table and its relationships will be removed. You can undo this.', confirmLabel: 'Delete', danger: true })) deleteTables([t.id]);
          }}
        >
          <IconTrash size={14} /> Delete
        </Button>
      </div>

      <Section title="Table">
        <div className="space-y-3">
          <Field
            label="Name"
            hint={
              needsPrefix ? (
                <span className="flex items-center gap-1 text-amber-700">
                  <IconAlert size={12} /> {KIND_LABEL[t.kind]} names should start with "{prefixFor(t.kind, conv)}".
                  <button className="ml-1 inline-flex items-center gap-0.5 font-medium text-indigo-600 hover:underline" onClick={() => set({ name: prefixed })}>
                    <IconWand size={11} /> Rename to {prefixed}
                  </button>
                </span>
              ) : conv.enforceSnakeCase && !isSnakeCase(t.name) && toSnakeCase(t.name) ? (
                <span className="flex items-center gap-1 text-amber-700">
                  <IconAlert size={12} /> Not snake_case.
                  <button className="ml-1 font-medium text-indigo-600 hover:underline" onClick={() => set({ name: toSnakeCase(t.name) })}>
                    Use {toSnakeCase(t.name)}
                  </button>
                </span>
              ) : undefined
            }
          >
            <input className="input font-mono" value={t.name} onChange={(e) => set({ name: e.target.value }, 'name')} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Schema / dataset">
              <input className="input font-mono" value={t.schema} onChange={(e) => set({ schema: e.target.value }, 'schema')} />
            </Field>
            <Field label="Kind">
              <Select value={t.kind} options={kinds.map((k) => ({ value: k, label: KIND_STYLE[k].label }))} onChange={(kind) => set({ kind })} />
            </Field>
          </div>
          <Field label="Description">
            <textarea className="input" rows={2} value={t.description} placeholder="What does this table represent?" onChange={(e) => set({ description: e.target.value }, 'desc')} />
          </Field>
        </div>
      </Section>

      {t.kind === 'fact' && (
        <Section title="Fact">
          <div className="space-y-3">
            <Field
              label="Grain statement (required)"
              hint={
                !t.fact.grain.trim() ? (
                  <span className="flex items-center gap-1 text-red-600">
                    <IconAlert size={12} /> Declare the grain before adding measures — e.g. "one row per order line".
                  </span>
                ) : undefined
              }
            >
              <textarea
                className={`input ${!t.fact.grain.trim() ? '!border-red-300 !bg-red-50/40' : ''}`}
                rows={2}
                value={t.fact.grain}
                placeholder="One row per …"
                onChange={(e) => set({ fact: { ...t.fact, grain: e.target.value } }, 'grain')}
              />
            </Field>
            <Field label="Fact type">
              <Select value={t.fact.factType} options={FACT_TYPES.map((f) => ({ value: f, label: f.replace(/_/g, ' ') }))} onChange={(factType) => set({ fact: { ...t.fact, factType } })} />
            </Field>
            <div>
              <span className="label">Measures</span>
              {t.columns.filter((c) => c.role === 'measure').length === 0 ? (
                <p className="text-[12px] text-slate-500">{t.fact.factType === 'factless' ? 'Factless fact — no measures expected.' : 'No measures yet. Set a column role to "Measure".'}</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
                  {t.columns
                    .filter((c) => c.role === 'measure')
                    .map((c) => (
                      <li key={c.id} className="flex items-center gap-2 px-2 py-1 text-[12px]">
                        <span className="text-amber-600">Σ</span>
                        <span className="font-mono">{c.name}</span>
                        <span className={`ml-auto rounded px-1.5 text-[10.5px] ${c.additivity === 'additive' ? 'bg-emerald-50 text-emerald-700' : c.additivity === 'semi_additive' ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'}`}>
                          {c.additivity?.replace('_', '-')}
                        </span>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          </div>
        </Section>
      )}

      {t.kind === 'wide' && (
        <Section title="Wide table">
          <Field label="Grain statement" hint="One Big Table: state what one row represents, e.g. one row per order line with customer and product attributes.">
            <textarea className="input" rows={2} value={t.fact.grain} placeholder="One row per …" onChange={(e) => set({ fact: { ...t.fact, grain: e.target.value } }, 'grain')} />
          </Field>
        </Section>
      )}

      {t.kind === 'dimension' && (
        <Section title="Dimension">
          <div className="space-y-3">
            <div>
              <span className="label">Slowly changing dimension type</span>
              <div className="flex rounded-md border border-slate-300 p-0.5">
                {([0, 1, 2] as const).map((s) => (
                  <button
                    key={s}
                    className={`flex-1 rounded px-2 py-1 text-[12px] font-medium ${t.dimension.scdType === s ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                    onClick={() => changeScd(s)}
                    title={s === 0 ? 'Retain original' : s === 1 ? 'Overwrite' : 'Add new row (history)'}
                  >
                    SCD{s} <span className="font-normal opacity-75">· {s === 0 ? 'fixed' : s === 1 ? 'overwrite' : 'history'}</span>
                  </button>
                ))}
              </div>
              {t.dimension.scdType === 2 && <p className="mt-1 text-[11px] text-slate-500">valid_from / valid_to / is_current are managed as SCD meta columns.</p>}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              <Checkbox checked={t.dimension.isConformed} onChange={(v) => set({ dimension: { ...t.dimension, isConformed: v } })} label="Conformed" title="Shared across multiple fact tables / business processes" />
              <Checkbox checked={t.dimension.isRolePlaying} onChange={(v) => set({ dimension: { ...t.dimension, isRolePlaying: v } })} label="Role-playing" title="Referenced multiple times with different role names" />
              <Checkbox checked={t.dimension.isJunk} onChange={(v) => set({ dimension: { ...t.dimension, isJunk: v } })} label="Junk" title="Combines low-cardinality flags and indicators" />
            </div>
          </div>
        </Section>
      )}

      <Section title={`Columns (${t.columns.length})`}>
        <ColumnGrid table={t} fkColumnIds={fkColumnIds} approach={approach} />
      </Section>

      <Section title="Physical options" defaultOpen={true} right={project.settings.defaultDialect === 'dlc' && suggestsUpsert(t) && !t.physical.dlc.upsertEnabled ? <span className="text-[10.5px] text-amber-700">DLC upsert suggested</span> : undefined}>
        <PhysicalOptions table={t} dialect={project.settings.defaultDialect} />
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------

function RelationshipEditor({ rel, project }: { rel: Relationship; project: Project }) {
  const { updateRelationship, deleteRelationships, select } = useEditor.getState();
  const from = findTable(project, rel.fromTableId);
  const to = findTable(project, rel.toTableId);
  const fromCol = findColumn(from, rel.fromColumnId);
  const toCol = findColumn(to, rel.toColumnId);
  const set = (patch: Partial<Relationship>, key?: string) => updateRelationship(rel.id, patch, key ? `rel:${rel.id}:${key}` : undefined);
  return (
    <div>
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
        <span className="text-[13px] font-semibold text-slate-900">Relationship</span>
        <Button size="sm" variant="ghost" className="ml-auto hover:!text-red-600" onClick={() => deleteRelationships([rel.id])}>
          <IconTrash size={14} /> Delete
        </Button>
      </div>
      <Section title="Join">
        <div className="mb-4 rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-[12px]">
          <button className="text-indigo-700 hover:underline" onClick={() => from && select({ tableIds: [from.id], relationshipId: null, columnId: rel.fromColumnId })}>
            {from?.name ?? '?'}.{fromCol?.name ?? '?'}
          </button>
          <span className="mx-2 text-slate-400">→</span>
          <button className="text-indigo-700 hover:underline" onClick={() => to && select({ tableIds: [to.id], relationshipId: null, columnId: rel.toColumnId })}>
            {to?.name ?? '?'}.{toCol?.name ?? '?'}
          </button>
        </div>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Field label={`From column (${from?.name ?? ''})`}>
              <Select value={rel.fromColumnId} options={(from?.columns ?? []).map((c) => ({ value: c.id, label: c.name }))} onChange={(fromColumnId) => set({ fromColumnId })} />
            </Field>
            <Field label={`To column (${to?.name ?? ''})`} hint={toCol && !isKeyRole(toCol.role) ? <span className="text-red-600">Should reference a key column.</span> : undefined}>
              <Select
                value={rel.toColumnId}
                options={(to?.columns ?? []).map((c) => {
                  const tag = isKeyRole(c.role) ? roleTag(c.role, project.settings.modelingApproach)?.tag : undefined;
                  return { value: c.id, label: `${c.name}${tag ? ` (${tag})` : ''}` };
                })}
                onChange={(toColumnId) => set({ toColumnId })}
              />
            </Field>
          </div>
          <Field label="Cardinality">
            <Select value={rel.cardinality} options={CARDINALITIES.map((c) => ({ value: c, label: c === 'many_to_one' ? 'Many-to-one (N:1)' : 'One-to-one (1:1)' }))} onChange={(cardinality) => set({ cardinality })} />
          </Field>
          <Field label="Role name" hint="For role-playing dimensions, e.g. order_date vs ship_date → dim_date.">
            <input className="input font-mono" value={rel.roleName} placeholder="optional" onChange={(e) => set({ roleName: e.target.value }, 'role')} />
          </Field>
          <Button
            size="sm"
            onClick={() => set({ fromTableId: rel.toTableId, fromColumnId: rel.toColumnId, toTableId: rel.fromTableId, toColumnId: rel.fromColumnId })}
          >
            ⇄ Reverse direction
          </Button>
        </div>
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------------------

function MultiSelection({ project, ids }: { project: Project; ids: string[] }) {
  const tables = ids.map((id) => findTable(project, id)).filter((t): t is Table => !!t);
  return (
    <div className="p-4">
      <h3 className="text-[13px] font-semibold text-slate-900">{tables.length} tables selected</h3>
      <ul className="mt-3 space-y-1">
        {tables.map((t) => (
          <li key={t.id} className="flex items-center gap-2 font-mono text-[12px]">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: KIND_STYLE[t.kind].accent }} />
            {t.name}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[12px] text-slate-500">Tip: open the DDL panel and choose “Selected tables” to generate DDL for just these.</p>
      <Button
        variant="danger"
        size="sm"
        className="mt-4"
        onClick={async () => {
          if (await confirmDialog({ title: `Delete ${tables.length} tables?`, message: 'Their relationships will be removed too. You can undo this.', confirmLabel: 'Delete', danger: true }))
            useEditor.getState().deleteTables(ids);
        }}
      >
        <IconTrash size={14} /> Delete selected
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------

function ProjectSettingsPanel({ project }: { project: Project }) {
  const update = useEditor.getState().update;
  const s = project.settings;
  const approach = APPROACH_INFO[s.modelingApproach];
  const setS = (patch: Partial<Project['settings']>, key?: string) => update((p) => ({ ...p, settings: { ...p.settings, ...patch } }), { coalesceKey: key ? `settings:${key}` : undefined });
  const setConv = (patch: Partial<Project['settings']['namingConvention']>, key?: string) => setS({ namingConvention: { ...s.namingConvention, ...patch } }, key);
  const counts = approach.kinds.map((k) => [k, project.tables.filter((t) => t.kind === k).length] as const);
  const roleCounts = new Map<string, number>();
  for (const t of project.tables) for (const c of t.columns) roleCounts.set(c.role, (roleCounts.get(c.role) ?? 0) + 1);
  const shownRoles = ['measure', 'foreign_key'] as const;

  return (
    <div>
      <div className="border-b border-slate-200 px-4 py-2.5">
        <span className="text-[13px] font-semibold text-slate-900">Project</span>
        <p className="text-[11.5px] text-slate-500">Select a table or relationship on the canvas to edit it.</p>
      </div>
      <Section title="Overview">
        <div className="mb-3 flex flex-wrap gap-1.5 text-[11px]">
          <span className="rounded-full bg-slate-800 px-2 py-0.5 font-semibold text-white" title={WORKLOAD_INFO[s.workload].title}>
            {WORKLOAD_INFO[s.workload].label}
          </span>
          <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700 ring-1 ring-indigo-200" title={approach.description}>
            {approach.label}
          </span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200">{DIALECT_INFO[s.defaultDialect].label}</span>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {counts.map(([k, n]) => (
            <div key={k} className="rounded-md border border-slate-200 px-2 py-1.5">
              <div className="text-[16px] font-semibold text-slate-900">{n}</div>
              <div className="truncate text-[10.5px] font-medium uppercase tracking-wide" style={{ color: KIND_STYLE[k].text }}>
                {KIND_STYLE[k].label}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-2 text-[11.5px] text-slate-500">
          {[
            `${project.relationships.length} relationships`,
            ...shownRoles.filter((r) => roleCounts.has(r)).map((r) => `${roleCounts.get(r)} ${roleLabel(r, s.modelingApproach).toLowerCase()}s`),
          ].join(' · ')}
        </div>
        <p className="mt-2 text-[11px] leading-snug text-slate-500">
          Workload, database and data model are chosen when the project is created. To use others, create a new project.
        </p>
      </Section>
      <Section title="General">
        <div className="space-y-3">
          <Field label="Project name">
            <input className="input" value={project.name} onChange={(e) => update((p) => ({ ...p, name: e.target.value }), { coalesceKey: 'project:name' })} />
          </Field>
          <Field label="Description">
            <textarea className="input" rows={2} value={project.description} onChange={(e) => update((p) => ({ ...p, description: e.target.value }), { coalesceKey: 'project:desc' })} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Default schema">
              <input className="input font-mono" value={s.defaultSchema} onChange={(e) => setS({ defaultSchema: e.target.value }, 'schema')} />
            </Field>
            <Field label="Database">
              <input className="input bg-slate-50 text-slate-600" value={DIALECT_INFO[s.defaultDialect].label} readOnly title="Chosen when the project is created" />
            </Field>
          </div>
        </div>
      </Section>
      {s.defaultDialect === 'bigquery' && (
        <Section title="BigQuery settings">
          <Field label="Project id" hint="Optional. Tables render as `project.dataset.table`.">
            <input className="input font-mono" value={s.bigqueryProjectId ?? ''} placeholder="my-gcp-project" onChange={(e) => setS({ bigqueryProjectId: e.target.value || undefined }, 'bq')} />
          </Field>
        </Section>
      )}
      {s.defaultDialect === 'dlc' && (
        <Section title="DLC settings">
          <div className="space-y-3">
            <Field label="Catalog" hint="Optional prefix, e.g. DataLakeCatalog → `DataLakeCatalog`.`db`.`table`.">
              <input className="input font-mono" value={s.dlcCatalog ?? ''} placeholder="DataLakeCatalog" onChange={(e) => setS({ dlcCatalog: e.target.value || undefined }, 'dlc')} />
            </Field>
            <div className="flex flex-col gap-1.5">
              <Checkbox checked={s.dlcUsingIceberg} onChange={(dlcUsingIceberg) => setS({ dlcUsingIceberg })} label={<>Emit <code className="font-mono text-[11.5px]">USING iceberg</code></>} />
              <Checkbox checked={s.dlcEmitNotNull} onChange={(dlcEmitNotNull) => setS({ dlcEmitNotNull })} label={<>Emit <code className="font-mono text-[11.5px]">NOT NULL</code> on required columns</>} />
            </div>
          </div>
        </Section>
      )}
      <Section title="Naming convention">
        <div className="grid grid-cols-2 gap-2">
          {approach.kinds.map((k) => {
            const field = PREFIX_FIELD[k];
            return (
              <Field key={k} label={`${KIND_LABEL[k]} prefix`}>
                <input className="input font-mono" value={s.namingConvention[field]} placeholder="(none)" onChange={(e) => setConv({ [field]: e.target.value }, field)} />
              </Field>
            );
          })}
        </div>
        <div className="mt-3">
          <Checkbox checked={s.namingConvention.enforceSnakeCase} onChange={(enforceSnakeCase) => setConv({ enforceSnakeCase })} label="Enforce lowercase snake_case" />
        </div>
      </Section>
    </div>
  );
}
