import { useMemo, useState } from 'react';
import type { Project, TableKind } from '../domain/types.ts';
import { TABLE_KINDS } from '../domain/types.ts';
import { dictionaryCsv, dictionaryMarkdown, dictionaryRows } from '../generators/index.ts';
import { useEditor } from '../store/editor.ts';
import { toast } from '../store/toast.ts';
import { downloadText, slug } from '../lib/download.ts';
import { KIND_STYLE } from '../lib/kindStyle.ts';
import { Button, Checkbox, Select } from './ui.tsx';
import { IconDownload, IconBook } from './icons.tsx';

export function DictionaryView({ project }: { project: Project }) {
  const [q, setQ] = useState('');
  const [tableId, setTableId] = useState('');
  const [kind, setKind] = useState<TableKind | ''>('');
  const [piiOnly, setPiiOnly] = useState(false);
  const { select, setView } = useEditor.getState();

  const all = useMemo(() => dictionaryRows(project), [project]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all.filter(
      (r) =>
        (!tableId || r.tableId === tableId) &&
        (!kind || r.kind === kind) &&
        (!piiOnly || r.pii) &&
        (!needle || [r.table, r.column, r.description, r.role, r.type].some((s) => s.toLowerCase().includes(needle))),
    );
  }, [all, q, tableId, kind, piiOnly]);

  const filtered = rows.length !== all.length;

  if (project.tables.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-slate-500">
        <IconBook size={28} />
        <p className="text-[13px]">The data dictionary fills in as you add tables on the canvas.</p>
        <Button size="sm" onClick={() => setView('canvas')}>
          Go to canvas
        </Button>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-2">
        <input className="input !w-64" placeholder="Search tables, columns, descriptions…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
        <Select
          className="input !w-52"
          value={tableId}
          options={[{ value: '', label: 'All tables' }, ...project.tables.slice().sort((a, b) => a.name.localeCompare(b.name)).map((t) => ({ value: t.id, label: t.name }))]}
          onChange={setTableId}
          aria-label="Filter by table"
        />
        <Select
          className="input !w-36"
          value={kind}
          options={[{ value: '' as const, label: 'All kinds' }, ...TABLE_KINDS.map((k) => ({ value: k, label: KIND_STYLE[k].label }))]}
          onChange={setKind}
          aria-label="Filter by kind"
        />
        <Checkbox checked={piiOnly} onChange={setPiiOnly} label="PII only" />
        <span className="text-[12px] text-slate-500">
          {rows.length} of {all.length} columns
        </span>
        <div className="ml-auto flex gap-1.5">
          <Button
            size="sm"
            onClick={() => {
              const name = `${slug(project.name)}_dictionary.md`;
              downloadText(name, dictionaryMarkdown(project, rows), 'text/markdown');
              toast(`Exported ${name}${filtered ? ' (filtered)' : ''}`);
            }}
          >
            <IconDownload size={13} /> Markdown
          </Button>
          <Button
            size="sm"
            onClick={() => {
              const name = `${slug(project.name)}_dictionary.csv`;
              downloadText(name, dictionaryCsv(rows), 'text/csv');
              toast(`Exported ${name}${filtered ? ' (filtered)' : ''}`);
            }}
          >
            <IconDownload size={13} /> CSV
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-[12.5px]">
          <thead className="sticky top-0 z-10 bg-slate-50 text-left text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 shadow-[0_1px_0_#e2e8f0]">
            <tr>
              {['Table', 'Kind', 'Column', 'Type', 'Role', 'Nullable', 'PII', 'References', 'Description'].map((h) => (
                <th key={h} className="px-3 py-2 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const firstOfTable = i === 0 || rows[i - 1].tableId !== r.tableId;
              return (
                <tr key={r.columnId} className={`hover:bg-indigo-50/40 ${firstOfTable ? 'border-t border-slate-200' : ''}`}>
                  <td className="px-3 py-1.5 font-mono">
                    {firstOfTable && (
                      <button
                        className="font-semibold text-slate-900 hover:text-indigo-700 hover:underline"
                        onClick={() => {
                          setView('canvas');
                          select({ tableIds: [r.tableId], relationshipId: null, columnId: null });
                        }}
                      >
                        {r.table}
                      </button>
                    )}
                  </td>
                  <td className="px-3 py-1.5">
                    {firstOfTable && <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ring-1 ${KIND_STYLE[r.kind].badge}`}>{KIND_STYLE[r.kind].label}</span>}
                  </td>
                  <td className="px-3 py-1.5 font-mono text-slate-800">
                    <button
                      className="hover:text-indigo-700 hover:underline"
                      onClick={() => {
                        setView('canvas');
                        select({ tableIds: [r.tableId], relationshipId: null, columnId: r.columnId });
                      }}
                    >
                      {r.column}
                    </button>
                  </td>
                  <td className="px-3 py-1.5 font-mono text-slate-500">{r.type}</td>
                  <td className="px-3 py-1.5 capitalize text-slate-600">{r.role}</td>
                  <td className="px-3 py-1.5 text-slate-500">{r.nullable ? 'yes' : 'no'}</td>
                  <td className="px-3 py-1.5">{r.pii && <span className="rounded bg-rose-100 px-1 text-[10px] font-bold text-rose-700">PII</span>}</td>
                  <td className="px-3 py-1.5 font-mono text-[11.5px] text-slate-500">{r.references}</td>
                  <td className="max-w-[420px] px-3 py-1.5 text-slate-600">{r.description || <span className="text-slate-300">—</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <div className="p-8 text-center text-[13px] text-slate-500">No columns match your filters.</div>}
      </div>
    </div>
  );
}
