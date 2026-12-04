import { memo } from 'react';
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type Edge, type EdgeProps } from '@xyflow/react';
import type { Cardinality } from '../../domain/types.ts';

export type RelEdgeData = { cardinality: Cardinality; roleName: string; broken: boolean };
export type RelEdgeType = Edge<RelEdgeData, 'rel'>;

function RelationshipEdgeImpl(props: EdgeProps<RelEdgeType>) {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected, markerEnd } = props;
  const [path, labelX, labelY] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 10, offset: 18 });
  const card = data?.cardinality === 'one_to_one' ? '1 : 1' : 'N : 1';
  const color = data?.broken ? '#dc2626' : selected ? '#4f46e5' : '#94a3b8';
  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={markerEnd} style={{ stroke: color, strokeWidth: selected ? 2.25 : 1.5, strokeDasharray: data?.cardinality === 'one_to_one' ? '5 4' : undefined }} />
      <EdgeLabelRenderer>
        <div
          className={`nodrag nopan pointer-events-auto absolute flex items-center gap-1 rounded-full border bg-white px-1.5 py-[1px] text-[10px] font-medium shadow-sm ${
            selected ? 'border-indigo-400 text-indigo-700' : 'border-slate-200 text-slate-500'
          }`}
          style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
        >
          <span className="font-mono">{card}</span>
          {data?.roleName && <span className="rounded bg-indigo-50 px-1 text-indigo-700">{data.roleName}</span>}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

export const RelationshipEdge = memo(RelationshipEdgeImpl);
