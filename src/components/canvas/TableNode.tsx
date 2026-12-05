import { memo } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type { ModelingApproach, Table } from '../../domain/types.ts';
import { displayType } from '../../domain/model.ts';
import { KIND_STYLE, roleTag } from '../../lib/kindStyle.ts';
import { NODE_WIDTH } from '../../lib/autoLayout.ts';

export type TableNodeData = {
  table: Table;
  errors: number;
  warnings: number;
  highlightColumnId: string | null;
  approach: ModelingApproach;
};
export type TableNodeType = Node<TableNodeData, 'table'>;

export const handleId = (side: 'L' | 'R', columnId: string | null) => `${side}:${columnId ?? 'table'}`;
export const parseHandle = (h: string | null | undefined): string | null => {
  if (!h) return null;
  const id = h.slice(2);
  return id === 'table' ? null : id;
};

const hiddenHandle = '!h-2 !w-2 !border-white !bg-slate-400 opacity-0 group-hover/row:opacity-100 group-hover/node:opacity-60 transition';

function TableNodeImpl({ data, selected }: NodeProps<TableNodeType>) {
  const { table: t, errors, warnings, highlightColumnId, approach } = data;
  const style = KIND_STYLE[t.kind];
  const subtitle =
    t.kind === 'fact'
      ? t.fact.factType.replace(/_/g, ' ')
      : t.kind === 'dimension'
        ? [`SCD${t.dimension.scdType}`, t.dimension.isConformed && 'conformed', t.dimension.isRolePlaying && 'role-playing', t.dimension.isJunk && 'junk']
            .filter(Boolean)
            .join(' · ')
        : t.kind === 'wide' && t.fact.grain.trim()
          ? t.fact.grain
          : t.schema;

  return (
    <div
      className="dwm-node group/node overflow-visible rounded-lg border bg-white shadow-sm"
      style={{ width: NODE_WIDTH, borderColor: selected ? '#6366f1' : style.accent + '66' }}
    >
      {/* Header */}
      <div className="relative rounded-t-lg border-b px-3 py-1.5" style={{ background: style.tint, borderColor: style.accent + '33', borderTop: `3px solid ${style.accent}` }}>
        <Handle type="source" position={Position.Left} id={handleId('L', null)} className={hiddenHandle} style={{ top: 18 }} />
        <Handle type="source" position={Position.Right} id={handleId('R', null)} className={hiddenHandle} style={{ top: 18 }} />
        <div className="flex items-center gap-2">
          <span className="truncate font-mono text-[12.5px] font-semibold text-slate-900" title={`${t.schema}.${t.name}`}>
            {t.name}
          </span>
          <span className="ml-auto flex shrink-0 items-center gap-1">
            {errors > 0 && <span className="rounded-full bg-red-600 px-1.5 text-[10px] font-semibold leading-4 text-white" title={`${errors} error(s)`}>{errors}</span>}
            {errors === 0 && warnings > 0 && <span className="rounded-full bg-amber-400 px-1.5 text-[10px] font-semibold leading-4 text-amber-950" title={`${warnings} warning(s)`}>{warnings}</span>}
            <span className="rounded px-1.5 text-[9.5px] font-bold uppercase leading-4 tracking-wider text-white" style={{ background: style.accent }}>
              {style.label}
            </span>
          </span>
        </div>
        <div className={`truncate text-[10.5px] ${t.kind === 'fact' || t.kind === 'dimension' ? 'capitalize' : ''}`} style={{ color: style.text }}>
          {subtitle}
        </div>
      </div>

      {/* Columns */}
      <div className="py-0.5">
        {t.columns.length === 0 && <div className="px-3 py-2 text-[11px] italic text-slate-400">No columns</div>}
        {t.columns.map((c) => {
          const tag = roleTag(c.role, approach);
          return (
            <div
              key={c.id}
              className={`group/row relative flex h-6 items-center gap-1.5 px-3 text-[11.5px] hover:bg-slate-50 ${highlightColumnId === c.id ? 'bg-indigo-50' : ''}`}
            >
              <Handle type="source" position={Position.Left} id={handleId('L', c.id)} className={hiddenHandle} />
              <Handle type="source" position={Position.Right} id={handleId('R', c.id)} className={hiddenHandle} />
              <span className="flex w-5 shrink-0 justify-center">
                {tag ? (
                  <span className={`rounded px-[3px] text-[8.5px] font-bold leading-[13px] ${tag.cls}`} title={tag.title}>{tag.tag}</span>
                ) : c.role === 'measure' ? (
                  <span className="text-[11px] font-semibold text-amber-600" title={`Measure (${c.additivity?.replace('_', '-')})`}>Σ</span>
                ) : c.role === 'scd_meta' ? (
                  <span className="text-[10px] text-sky-600" title="SCD meta">⟲</span>
                ) : c.role === 'audit' || c.role === 'load_date' || c.role === 'load_end_date' || c.role === 'record_source' ? (
                  <span className="text-[10px] text-slate-400" title={c.role === 'audit' ? 'Audit' : 'Load metadata'}>◷</span>
                ) : null}
              </span>
              <span className={`truncate font-mono ${c.role === 'surrogate_key' || c.role === 'hash_key' ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>{c.name}</span>
              {c.isPII && (
                <span className="rounded bg-rose-100 px-1 text-[8.5px] font-bold leading-[13px] text-rose-700 ring-1 ring-rose-200" title="Contains personal data (PII)">PII</span>
              )}
              <span className="ml-auto shrink-0 font-mono text-[10.5px] text-slate-400">
                {displayType(c)}
                {!c.nullable && <span className="ml-0.5 text-slate-500" title="NOT NULL">*</span>}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export const TableNode = memo(TableNodeImpl);
