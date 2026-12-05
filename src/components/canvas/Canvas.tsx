import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  useReactFlow,
  useNodesStore,
  type Connection,
  type NodeChangeset,
  type OnSelectionChangeParams,
} from '@xyflow/react';
import type { ModelingApproach, Project } from '../../domain/types.ts';
import { APPROACH_INFO, isThirdNormalForm, isVault } from '../../domain/approaches.ts';
import { promptDialog } from '../ui.tsx';
import type { LintIssue } from '../../domain/lint.ts';
import { findColumn, removeTables } from '../../domain/model.ts';
import { useEditor } from '../../store/editor.ts';
import { usePrefs } from '../../store/prefs.ts';
import { KIND_STYLE } from '../../lib/kindStyle.ts';
import { NODE_WIDTH } from '../../lib/autoLayout.ts';
import { TableNode, handleId, parseHandle, type TableNodeType } from './TableNode.tsx';
import { RelationshipEdge, type RelEdgeType } from './RelationshipEdge.tsx';
import { Button } from '../ui.tsx';
import { IconPlus } from '../icons.tsx';

const nodeTypes = { table: TableNode };
const edgeTypes = { rel: RelationshipEdge };

export function Canvas({ project, issues, onLoadSample }: { project: Project; issues: LintIssue[]; onLoadSample: () => void }) {
  const selection = useEditor((s) => s.selection);
  const fitViewTick = useEditor((s) => s.fitViewTick);
  const showMinimap = usePrefs((s) => s.showMinimap);
  const rf = useReactFlow();
  const [nodes, setNodes] = useState<TableNodeType[]>([]);
  /**
   * Column ids whose handles React Flow has measured. Edges use the table handle until then,
   * so an edge to a just-created FK column never points at a handle that isn't registered yet.
   */
  const measuredSig = useNodesStore((s) => {
    const ids: string[] = [];
    for (const n of s.nodeLookup.values()) for (const h of n.internals.handleBounds?.source ?? []) if (h.id) ids.push(h.id);
    return ids.sort().join('|');
  });
  const measuredCols = useMemo(() => new Set(measuredSig.split('|').map((h) => parseHandle(h)).filter((id): id is string => !!id)), [measuredSig]);

  const counts = useMemo(() => {
    const m = new Map<string, { e: number; w: number }>();
    for (const i of issues) {
      if (!i.tableId) continue;
      const c = m.get(i.tableId) ?? { e: 0, w: 0 };
      if (i.severity === 'error') c.e++;
      else if (i.severity === 'warning') c.w++;
      m.set(i.tableId, c);
    }
    return m;
  }, [issues]);

  // Sync store -> local React Flow nodes, keeping measured sizes & drag state.
  useEffect(() => {
    setNodes((prev) => {
      const prevById = new Map(prev.map((n) => [n.id, n]));
      return project.tables.map((t) => {
        const old = prevById.get(t.id);
        const pos = project.layout[t.id] ?? { x: 0, y: 0 };
        const c = counts.get(t.id);
        return {
          ...(old ?? {}),
          id: t.id,
          type: 'table' as const,
          position: old?.dragging ? old.position : pos,
          selected: selection.tableIds.includes(t.id),
          data: {
            table: t,
            errors: c?.e ?? 0,
            warnings: c?.w ?? 0,
            highlightColumnId: selection.tableIds[0] === t.id ? selection.columnId : null,
            approach: project.settings.modelingApproach,
          },
        };
      });
    });
  }, [project.tables, project.layout, project.settings.modelingApproach, selection, counts]);

  const edges = useMemo<RelEdgeType[]>(() => {
    const posX = new Map(nodes.map((n) => [n.id, n.position.x]));
    return project.relationships.map((r) => {
      const fx = posX.get(r.fromTableId) ?? 0;
      const tx = posX.get(r.toTableId) ?? 0;
      const fromLeftOfTo = fx + NODE_WIDTH / 2 <= tx;
      const fromT = project.tables.find((t) => t.id === r.fromTableId);
      const toT = project.tables.find((t) => t.id === r.toTableId);
      const broken = !findColumn(fromT, r.fromColumnId) || !findColumn(toT, r.toColumnId);
      const ready = !broken && measuredCols.has(r.fromColumnId) && measuredCols.has(r.toColumnId);
      return {
        id: r.id,
        type: 'rel' as const,
        source: r.fromTableId,
        target: r.toTableId,
        sourceHandle: handleId(fromLeftOfTo ? 'R' : 'L', ready ? r.fromColumnId : null),
        targetHandle: handleId(fromLeftOfTo ? 'L' : 'R', ready ? r.toColumnId : null),
        selected: selection.relationshipId === r.id,
        markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: selection.relationshipId === r.id ? '#4f46e5' : '#94a3b8' },
        data: { cardinality: r.cardinality, roleName: r.roleName, broken },
      };
    });
  }, [project.relationships, project.tables, nodes, selection.relationshipId, measuredCols]);

  useEffect(() => {
    if (fitViewTick === 0) return;
    const id = setTimeout(() => rf.fitView({ padding: 0.15, duration: 350 }), 60);
    return () => clearTimeout(id);
  }, [fitViewTick, rf]);

  const onNodesChange = useCallback((changes: NodeChangeset<TableNodeType>) => setNodes((ns) => changes.applyTo(ns)), []);

  const onSelectionChange = useCallback(({ nodes: ns, edges: es }: OnSelectionChangeParams) => {
    const st = useEditor.getState();
    const tableIds = ns.map((n) => n.id);
    const relationshipId = tableIds.length === 0 && es.length === 1 ? es[0].id : null;
    const cur = st.selection;
    const same = cur.tableIds.length === tableIds.length && cur.tableIds.every((id, i) => id === tableIds[i]) && cur.relationshipId === relationshipId;
    if (same) return;
    // Keep a relationship selected via edge click even when RF reports empty node selection.
    if (tableIds.length === 0 && es.length === 0 && cur.relationshipId === null && cur.tableIds.length === 0) return;
    st.select({ tableIds, relationshipId, columnId: null });
  }, []);

  const onConnect = useCallback((c: Connection) => {
    useEditor.getState().connect({
      sourceTableId: c.source,
      sourceColumnId: parseHandle(c.sourceHandle),
      targetTableId: c.target,
      targetColumnId: parseHandle(c.targetHandle),
    });
  }, []);

  if (project.tables.length === 0) {
    return <EmptyCanvas approach={project.settings.modelingApproach} onLoadSample={onLoadSample} />;
  }

  return (
    <ReactFlow<TableNodeType, RelEdgeType>
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodesChange={onNodesChange}
      onSelectionChange={onSelectionChange}
      onNodeDragStop={(_, __, dragged) => {
        const pos: Record<string, { x: number; y: number }> = {};
        for (const n of dragged) pos[n.id] = { x: Math.round(n.position.x), y: Math.round(n.position.y) };
        useEditor.getState().setPositions(pos);
      }}
      onEdgeClick={(_, e) => useEditor.getState().select({ tableIds: [], relationshipId: e.id, columnId: null })}
      onPaneClick={() => useEditor.getState().clearSelection()}
      onConnect={onConnect}
      isValidConnection={(c) => c.source !== c.target}
      onDelete={({ nodes: ns, edges: es }) => {
        const tableIds = ns.map((n) => n.id);
        const relIds = new Set(es.map((e) => e.id));
        if (tableIds.length === 0 && relIds.size === 0) return;
        const st = useEditor.getState();
        st.update((p) => {
          const q = removeTables(p, tableIds);
          return { ...q, relationships: q.relationships.filter((r) => !relIds.has(r.id)) };
        });
        st.clearSelection();
      }}
      deleteKeyCode={['Delete', 'Backspace']}
      multiSelectionKeyCode={['Meta', 'Control', 'Shift']}
      connectionMode={ConnectionMode.Loose}
      connectionRadius={28}
      minZoom={0.15}
      maxZoom={2}
      fitView
      fitViewOptions={{ padding: 0.15 }}
    >
      <Background variant={BackgroundVariant.Dots} gap={18} size={1} color="#cbd5e1" />
      <Controls position="bottom-left" showInteractive={false} />
      {showMinimap && (
        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          style={{ width: 168, height: 110 }}
          nodeColor={(n) => KIND_STYLE[(n as TableNodeType).data.table.kind].accent}
          nodeStrokeWidth={0}
          maskColor="rgb(241 245 249 / 0.7)"
          className="!rounded-lg !border !border-slate-200 !shadow-sm"
        />
      )}
    </ReactFlow>
  );
}

const EMPTY_INTRO: Record<ModelingApproach, { title: string; text: string }> = {
  kimball: { title: 'Start your star schema', text: 'Begin with the business process: add a fact table and declare its grain, then surround it with dimensions.' },
  data_vault: { title: 'Start your Data Vault', text: 'Begin with hubs for the core business keys, describe them with satellites, and connect hubs with links.' },
  data_vault_2: { title: 'Start your Data Vault 2.0', text: 'Begin with hubs keyed by hashed business keys, add satellites with a hashdiff, and connect hubs with links.' },
  inmon: { title: 'Start your enterprise warehouse', text: 'Model the core subject areas as normalized entities with primary and foreign keys.' },
  obt: { title: 'Start your One Big Table', text: 'Create one wide, denormalized table per use case and state its grain.' },
  relational: { title: 'Start your relational schema', text: 'Add entities with primary keys, then drag between tables to create foreign keys.' },
};

function EmptyCanvas({ approach, onLoadSample }: { approach: ModelingApproach; onLoadSample: () => void }) {
  const addTable = useEditor((s) => s.addTable);
  const addTemplate = useEditor((s) => s.addTemplate);
  const intro = EMPTY_INTRO[approach];
  const ask = async (template: Parameters<typeof addTemplate>[0], title: string, label: string, placeholder: string) => {
    const name = await promptDialog({ title, label, placeholder, confirmLabel: 'Create' });
    if (name) addTemplate(template, name);
  };
  return (
    <div className="flex h-full items-center justify-center bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:18px_18px]">
      <div className="max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
          <IconPlus />
        </div>
        <h2 className="text-[15px] font-semibold text-slate-900">{intro.title}</h2>
        <p className="mt-1 text-[13px] text-slate-500">{intro.text}</p>
        <p className="mt-1 text-[11.5px] text-slate-400">{APPROACH_INFO[approach].label}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {approach === 'kimball' && (
            <>
              <Button variant="primary" onClick={() => addTable('fact')}>
                <IconPlus size={14} /> Add your first fact table
              </Button>
              <Button onClick={() => addTemplate('dim_date')}>Generate dim_date</Button>
              <Button variant="ghost" onClick={onLoadSample}>
                Load sample
              </Button>
            </>
          )}
          {isVault(approach) && (
            <>
              <Button variant="primary" onClick={() => ask('hub_with_satellite', 'New hub with satellite', 'Business entity', 'customer')}>
                <IconPlus size={14} /> Add a hub + satellite
              </Button>
              <Button onClick={() => addTable('hub')}>Blank hub</Button>
            </>
          )}
          {isThirdNormalForm(approach) && (
            <Button variant="primary" onClick={() => ask('entity', 'New entity', 'Entity name', 'customer')}>
              <IconPlus size={14} /> Add your first entity
            </Button>
          )}
          {approach === 'obt' && (
            <Button variant="primary" onClick={() => ask('wide_table', 'New wide table', 'Use case', 'sales')}>
              <IconPlus size={14} /> Add a wide table
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
