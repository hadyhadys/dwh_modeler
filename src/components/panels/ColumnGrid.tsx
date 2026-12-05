import { useEffect, useRef, useState } from 'react';
import type { Column, ColumnRole, ModelingApproach, Table } from '../../domain/types.ts';
import { ADDITIVITY, LOGICAL_TYPES } from '../../domain/types.ts';
import { rolesFor } from '../../domain/approaches.ts';
import { useEditor } from '../../store/editor.ts';
import { roleLabel } from '../../lib/kindStyle.ts';
import { Checkbox, IconButton, Select } from '../ui.tsx';
import { IconGrip, IconPlus, IconTrash } from '../icons.tsx';

const typeOptions = LOGICAL_TYPES.map((t) => ({ value: t, label: t }));
const addOptions = ADDITIVITY.map((a) => ({ value: a, label: a.replace('_', '-') }));

/** The approach's roles, plus the column's current role if the approach doesn't list it. */
function roleOptions(approach: ModelingApproach, current: ColumnRole) {
  const roles = rolesFor(approach);
  const list = roles.includes(current) ? roles : [...roles, current];
  return list.map((r) => ({ value: r, label: roleLabel(r, approach) }));
}

export function ColumnGrid({ table, fkColumnIds, approach }: { table: Table; fkColumnIds: Set<string>; approach: ModelingApproach }) {
  const { updateColumn, addColumn, deleteColumn, moveColumn } = useEditor.getState();
  const highlight = useEditor((s) => s.selection.columnId);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());

  useEffect(() => {
    if (!highlight) return;
    const el = rowRefs.current.get(highlight);
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.classList.remove('flash');
      void el.offsetWidth;
      el.classList.add('flash');
    }
  }, [highlight]);

  useEffect(() => {
    if (!focusId) return;
    const el = rowRefs.current.get(focusId)?.querySelector('input');
    el?.focus();
    el?.select();
    setFocusId(null);
  }, [focusId, table.columns.length]);

  const upd = (c: Column, patch: Partial<Column>, field?: string) => updateColumn(table.id, c.id, patch, field ? `col:${c.id}:${field}` : undefined);

  return (
    <div>
      <div className="mb-1 grid grid-cols-[14px_1fr_92px_108px_24px] gap-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        <span />
        <span>Name</span>
        <span>Type</span>
        <span>Role</span>
        <span />
      </div>
      <div className="space-y-1">
        {table.columns.map((c, i) => (
          <div
            key={c.id}
            ref={(el) => {
              if (el) rowRefs.current.set(c.id, el);
              else rowRefs.current.delete(c.id);
            }}
            onDragOver={(e) => {
              if (dragIdx === null) return;
              e.preventDefault();
              setOverIdx(i);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragIdx !== null && dragIdx !== i) moveColumn(table.id, dragIdx, i);
              setDragIdx(null);
              setOverIdx(null);
            }}
            className={`rounded-md border px-1 py-1 transition ${
              overIdx === i && dragIdx !== null && dragIdx !== i ? 'border-indigo-400 bg-indigo-50/50' : 'border-slate-200 bg-white'
            } ${dragIdx === i ? 'opacity-40' : ''}`}
          >
            <div className="grid grid-cols-[14px_1fr_92px_108px_24px] items-center gap-1">
              <span
                draggable
                onDragStart={(e) => {
                  setDragIdx(i);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', c.id);
                }}
                onDragEnd={() => {
                  setDragIdx(null);
                  setOverIdx(null);
                }}
                className="cursor-grab text-slate-300 hover:text-slate-500 active:cursor-grabbing"
                title="Drag to reorder"
              >
                <IconGrip size={14} />
              </span>
              <input
                className="input-bare font-mono"
                value={c.name}
                aria-label="Column name"
                onChange={(e) => upd(c, { name: e.target.value }, 'name')}
              />
              <Select className="input !h-6 !px-1 !text-[11.5px]" value={c.logicalType} options={typeOptions} onChange={(v) => upd(c, { logicalType: v })} aria-label="Logical type" />
              <Select className="input !h-6 !px-1 !text-[11.5px]" value={c.role} options={roleOptions(approach, c.role)} onChange={(v) => upd(c, { role: v })} aria-label="Role" />
              <IconButton label={`Delete ${c.name}`} className="!h-6 !w-6 hover:!text-red-600" onClick={() => deleteColumn(table.id, c.id)}>
                <IconTrash size={13} />
              </IconButton>
            </div>
            <div className="mt-1 flex items-center gap-2 pl-[18px]">
              <input
                className="input-bare min-w-0 !w-auto flex-1 !text-[11.5px] text-slate-600"
                placeholder="Description…"
                value={c.description}
                aria-label="Column description"
                onChange={(e) => upd(c, { description: e.target.value }, 'desc')}
              />
              {c.logicalType === 'decimal' && (
                <span className="flex items-center gap-0.5 text-[11px] text-slate-500" title="Precision, scale">
                  (
                  <input
                    type="number"
                    min={1}
                    max={76}
                    className="input-bare no-spin !w-8 !px-0 text-center"
                    value={c.precision ?? 18}
                    aria-label="Precision"
                    onChange={(e) => upd(c, { precision: clampInt(e.target.value, 1, 76, 18) }, 'p')}
                  />
                  ,
                  <input
                    type="number"
                    min={0}
                    max={38}
                    className="input-bare no-spin !w-7 !px-0 text-center"
                    value={c.scale ?? 2}
                    aria-label="Scale"
                    onChange={(e) => upd(c, { scale: clampInt(e.target.value, 0, 38, 2) }, 's')}
                  />
                  )
                </span>
              )}
              {c.role === 'measure' && (
                <Select className="input !h-6 !w-[104px] shrink-0 !px-1 !text-[11px]" value={c.additivity ?? 'additive'} options={addOptions} onChange={(v) => upd(c, { additivity: v })} aria-label="Additivity" />
              )}
              <Checkbox checked={!c.nullable} onChange={(v) => upd(c, { nullable: !v })} label={<span className="text-[11px]">NN</span>} title="NOT NULL" />
              <Checkbox checked={c.isPII} onChange={(v) => upd(c, { isPII: v })} label={<span className="text-[11px] text-rose-700">PII</span>} title="Contains personal data" />
            </div>
            {c.role === 'foreign_key' && !fkColumnIds.has(c.id) && (
              <div className="mt-1 pl-[18px] text-[11px] text-red-600">Not connected — drag from this column on the canvas to the key of the table it references.</div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          className="flex flex-1 items-center justify-center gap-1 rounded-md border border-dashed border-slate-300 py-1.5 text-[12px] text-slate-500 hover:border-indigo-400 hover:text-indigo-600"
          onClick={() => setFocusId(addColumn(table.id, table.kind === 'fact' ? { role: 'measure', logicalType: 'decimal' } : {}))}
        >
          <IconPlus size={13} /> Add column
        </button>
      </div>
    </div>
  );
}

function clampInt(v: string, min: number, max: number, dflt: number): number {
  const n = parseInt(v, 10);
  if (Number.isNaN(n)) return dflt;
  return Math.max(min, Math.min(max, n));
}
