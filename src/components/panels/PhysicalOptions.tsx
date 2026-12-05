import type { Dialect, DlcTransform, Table } from '../../domain/types.ts';
import { BQ_PARTITION_GRANULARITIES, DLC_TRANSFORMS, SF_SURROGATE_STRATEGIES } from '../../domain/types.ts';
import { suggestsUpsert } from '../../generators/index.ts';
import { identityColumn } from '../../generators/postgres.ts';
import { useEditor } from '../../store/editor.ts';
import { Checkbox, Field, IconButton, Select } from '../ui.tsx';
import { IconPlus, IconX } from '../icons.tsx';

/** Physical options of the project's database (fixed when the project is created). */
export function PhysicalOptions({ table, dialect }: { table: Table; dialect: Dialect }) {
  return (
    <div>
      {dialect === 'snowflake' && <SnowflakeOpts table={table} />}
      {dialect === 'bigquery' && <BigQueryOpts table={table} />}
      {dialect === 'dlc' && <DlcOpts table={table} />}
      {dialect === 'postgres' && <PostgresOpts table={table} />}
      {dialect === 'mysql' && <MysqlOpts table={table} />}
    </div>
  );
}

type Phys = Table['physical'];
function usePhys(table: Table) {
  const updateTable = useEditor.getState().updateTable;
  return <K extends keyof Phys>(k: K, patch: Partial<Phys[K]>, coalesce?: string) =>
    updateTable(table.id, (t) => ({ ...t, physical: { ...t.physical, [k]: { ...t.physical[k], ...patch } } }), coalesce);
}

function ColumnMultiPick({ table, value, onChange, max, filter }: { table: Table; value: string[]; onChange: (ids: string[]) => void; max?: number; filter?: (c: Table['columns'][number]) => boolean }) {
  const cols = table.columns.filter((c) => !value.includes(c.id) && (!filter || filter(c)));
  return (
    <div className="flex flex-wrap items-center gap-1 rounded-md border border-slate-300 bg-white p-1">
      {value.map((id, i) => {
        const c = table.columns.find((x) => x.id === id);
        return (
          <span key={id} className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[11px] ${max && i >= max ? 'bg-red-100 text-red-700' : 'bg-indigo-50 text-indigo-700'}`}>
            {c?.name ?? '?'}
            <button className="opacity-60 hover:opacity-100" onClick={() => onChange(value.filter((x) => x !== id))} aria-label={`Remove ${c?.name}`}>
              <IconX size={11} />
            </button>
          </span>
        );
      })}
      {cols.length > 0 && (
        <select
          className="h-6 min-w-[90px] flex-1 bg-transparent text-[11.5px] text-slate-500 outline-none"
          value=""
          onChange={(e) => e.target.value && onChange([...value, e.target.value])}
          aria-label="Add column"
        >
          <option value="">+ add column</option>
          {cols.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

function SnowflakeOpts({ table }: { table: Table }) {
  const set = usePhys(table);
  const o = table.physical.snowflake;
  return (
    <div className="space-y-3">
      <Field label="Cluster by">
        <ColumnMultiPick table={table} value={o.clusterBy} onChange={(clusterBy) => set('snowflake', { clusterBy })} />
      </Field>
      <Field label="Surrogate key generation" hint="Applies to a single integer/bigint surrogate key.">
        <Select
          value={o.surrogateKeyStrategy}
          options={SF_SURROGATE_STRATEGIES.map((s) => ({ value: s, label: s === 'none' ? 'None (populated by ETL)' : s === 'autoincrement' ? 'AUTOINCREMENT' : 'Sequence (DEFAULT seq.NEXTVAL)' }))}
          onChange={(surrogateKeyStrategy) => set('snowflake', { surrogateKeyStrategy })}
        />
      </Field>
    </div>
  );
}

function BigQueryOpts({ table }: { table: Table }) {
  const set = usePhys(table);
  const o = table.physical.bigquery;
  const temporal = table.columns.filter((c) => c.logicalType === 'date' || c.logicalType === 'timestamp' || c.logicalType === 'timestamp_tz');
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[1fr_100px] gap-2">
        <Field label="Partition column">
          <Select
            value={o.partitionColumnId ?? ''}
            options={[{ value: '', label: '— none —' }, ...temporal.map((c) => ({ value: c.id, label: `${c.name} (${c.logicalType})` }))]}
            onChange={(v) => set('bigquery', { partitionColumnId: v || undefined })}
          />
        </Field>
        <Field label="Granularity">
          <Select value={o.partitionGranularity} options={BQ_PARTITION_GRANULARITIES.map((g) => ({ value: g, label: g }))} onChange={(partitionGranularity) => set('bigquery', { partitionGranularity })} />
        </Field>
      </div>
      {temporal.length === 0 && <p className="text-[11px] text-slate-500">Add a date or timestamp column to enable time partitioning.</p>}
      <Field label="Cluster by (max 4)" hint={o.clusterBy.length > 4 ? <span className="text-red-600">BigQuery allows at most 4 clustering columns.</span> : undefined}>
        <ColumnMultiPick table={table} value={o.clusterBy} max={4} onChange={(clusterBy) => set('bigquery', { clusterBy })} />
      </Field>
    </div>
  );
}

function IdentityHint({ table }: { table: Table }) {
  const c = identityColumn(table);
  return (
    <p className="mt-1 text-[11px] text-slate-500">
      {c ? (
        <>
          Applies to <code className="font-mono">{c.name}</code>.
        </>
      ) : (
        'Needs exactly one integer/bigint primary key column.'
      )}
    </p>
  );
}

function PostgresOpts({ table }: { table: Table }) {
  const set = usePhys(table);
  return (
    <div>
      <Checkbox
        checked={table.physical.postgres.identity}
        onChange={(identity) => set('postgres', { identity })}
        label={<span className="font-mono text-[11.5px]">GENERATED BY DEFAULT AS IDENTITY</span>}
      />
      <IdentityHint table={table} />
      <p className="mt-2 text-[11px] text-slate-500">Foreign keys are emitted with an index on each FK column. Natural/business keys get a UNIQUE constraint on entities, reference tables and hubs.</p>
    </div>
  );
}

function MysqlOpts({ table }: { table: Table }) {
  const set = usePhys(table);
  return (
    <div>
      <Checkbox checked={table.physical.mysql.autoIncrement} onChange={(autoIncrement) => set('mysql', { autoIncrement })} label={<span className="font-mono text-[11.5px]">AUTO_INCREMENT</span>} />
      <IdentityHint table={table} />
      <p className="mt-2 text-[11px] text-slate-500">Tables are created with ENGINE=InnoDB and utf8mb4. The schema is used as the MySQL database.</p>
    </div>
  );
}

function DlcOpts({ table }: { table: Table }) {
  const set = usePhys(table);
  const o = table.physical.dlc;
  const needsParam = (t: DlcTransform) => t === 'bucket' || t === 'truncate';
  return (
    <div className="space-y-3">
      <Field label="Partitioned by (Iceberg transforms)">
        <div className="space-y-1">
          {o.partitions.map((f, i) => (
            <div key={i} className="flex items-center gap-1">
              <Select
                className="input !h-7 !w-[96px] shrink-0"
                value={f.transform}
                options={DLC_TRANSFORMS.map((t) => ({ value: t, label: t }))}
                onChange={(transform) => {
                  const ps = [...o.partitions];
                  ps[i] = { ...f, transform, param: needsParam(transform) ? (f.param ?? (transform === 'bucket' ? 16 : 10)) : undefined };
                  set('dlc', { partitions: ps });
                }}
              />
              {needsParam(f.transform) && (
                <input
                  type="number"
                  min={1}
                  className="input !h-7 !w-16 shrink-0"
                  title={f.transform === 'bucket' ? 'Number of buckets (N)' : 'Truncate width (L)'}
                  value={f.param ?? ''}
                  onChange={(e) => {
                    const ps = [...o.partitions];
                    ps[i] = { ...f, param: Math.max(1, parseInt(e.target.value, 10) || 1) };
                    set('dlc', { partitions: ps }, `dlcp:${table.id}:${i}`);
                  }}
                />
              )}
              <Select
                className="input !h-7 min-w-0 !w-auto flex-1"
                value={f.columnId}
                options={table.columns.map((c) => ({ value: c.id, label: c.name }))}
                onChange={(columnId) => {
                  const ps = [...o.partitions];
                  ps[i] = { ...f, columnId };
                  set('dlc', { partitions: ps });
                }}
              />
              <IconButton label="Remove partition field" className="!h-7 !w-7" onClick={() => set('dlc', { partitions: o.partitions.filter((_, j) => j !== i) })}>
                <IconX size={13} />
              </IconButton>
            </div>
          ))}
          {table.columns.length > 0 && (
            <button
              type="button"
              className="flex items-center gap-1 text-[12px] text-indigo-600 hover:text-indigo-800"
              onClick={() => {
                const firstTemporal = table.columns.find((c) => c.logicalType === 'date' || c.logicalType.startsWith('timestamp'));
                set('dlc', { partitions: [...o.partitions, { columnId: (firstTemporal ?? table.columns[0]).id, transform: firstTemporal ? 'days' : 'identity' }] });
              }}
            >
              <IconPlus size={12} /> Add partition field
            </button>
          )}
        </div>
      </Field>
      <div className="flex items-end gap-4">
        <Field label="format-version" className="w-28">
          <Select value={o.formatVersion} options={[{ value: '2', label: '2' }, { value: '1', label: '1' }]} onChange={(formatVersion) => set('dlc', { formatVersion })} />
        </Field>
        <div className="pb-1.5">
          <Checkbox checked={o.upsertEnabled} onChange={(upsertEnabled) => set('dlc', { upsertEnabled })} label={<span className="font-mono text-[11.5px]">write.upsert.enabled</span>} />
        </div>
      </div>
      {suggestsUpsert(table) && !o.upsertEnabled && (
        <p className="rounded-md bg-amber-50 px-2 py-1.5 text-[11.5px] text-amber-800">
          This table is usually maintained by MERGE/upsert ({table.kind === 'dimension' ? `SCD${table.dimension.scdType}` : 'accumulating snapshot'}). Consider enabling upsert.{' '}
          <button className="font-medium underline" onClick={() => set('dlc', { upsertEnabled: true })}>
            Enable
          </button>
        </p>
      )}
      <Field
        label="Extra TBLPROPERTIES"
        hint={o.upsertEnabled ? 'If your DLC engine requires an identifier / primary-key property for upsert tables, add it here. Verify names against your DLC engine version.' : 'Free-form key/value pairs, emitted as-is.'}
      >
        <div className="space-y-1">
          {o.extraProperties.map((kv, i) => (
            <div key={i} className="flex items-center gap-1">
              <input
                className="input !h-7 min-w-0 !w-auto flex-1 font-mono !text-[11.5px]"
                placeholder="key"
                value={kv.key}
                onChange={(e) => {
                  const ps = [...o.extraProperties];
                  ps[i] = { ...kv, key: e.target.value };
                  set('dlc', { extraProperties: ps }, `dlckv:${table.id}:${i}:k`);
                }}
              />
              <span className="text-slate-400">=</span>
              <input
                className="input !h-7 !w-28 shrink-0 font-mono !text-[11.5px]"
                placeholder="value"
                value={kv.value}
                onChange={(e) => {
                  const ps = [...o.extraProperties];
                  ps[i] = { ...kv, value: e.target.value };
                  set('dlc', { extraProperties: ps }, `dlckv:${table.id}:${i}:v`);
                }}
              />
              <IconButton label="Remove property" className="!h-7 !w-7" onClick={() => set('dlc', { extraProperties: o.extraProperties.filter((_, j) => j !== i) })}>
                <IconX size={13} />
              </IconButton>
            </div>
          ))}
          <button type="button" className="flex items-center gap-1 text-[12px] text-indigo-600 hover:text-indigo-800" onClick={() => set('dlc', { extraProperties: [...o.extraProperties, { key: '', value: '' }] })}>
            <IconPlus size={12} /> Add property
          </button>
        </div>
      </Field>
    </div>
  );
}
