/**
 * Editor store: the open project, undo/redo history, selection, and all
 * model-editing actions. Domain logic lives in src/domain; this file only
 * orchestrates it and handles persistence through the repository.
 */
import { create } from 'zustand';
import type { Column, Position, Project, Relationship, Table, TableKind } from '../domain/types.ts';
import {
  ensurePrefix,
  makeColumn,
  removeColumn as removeColumnFromProject,
  removeTables,
  uniqueName,
} from '../domain/model.ts';
import {
  connectTables,
  generateDimDate,
  newBlankTable,
  newScd2Dimension,
  newTransactionFact,
  type ConnectRequest,
} from '../domain/kimball.ts';
import { newEntity, newHubWithSatellite, newLinkBetween, newWideTable, type TemplateResult } from '../domain/templates.ts';
import { autoLayout } from '../lib/autoLayout.ts';
import { repository } from '../storage/index.ts';
import { toast } from './toast.ts';

const HISTORY_LIMIT = 100;
const COALESCE_MS = 1200;

export interface Selection {
  tableIds: string[];
  relationshipId: string | null;
  /** Column to highlight / scroll to in the table editor (e.g. from lint). */
  columnId: string | null;
}

const EMPTY_SELECTION: Selection = { tableIds: [], relationshipId: null, columnId: null };

export type EditorView = 'canvas' | 'dictionary';

export type TemplateId = 'dim_date' | 'scd2_dimension' | 'transaction_fact' | 'hub_with_satellite' | 'link_selected' | 'entity' | 'wide_table';

interface UpdateOpts {
  /** Consecutive updates with the same key within ~1s collapse into one undo step. */
  coalesceKey?: string;
  /** Skip history entirely (e.g. live drag). */
  skipHistory?: boolean;
}

interface EditorState {
  project: Project | null;
  past: Project[];
  future: Project[];
  lastEdit: { key: string; at: number } | null;
  selection: Selection;
  view: EditorView;
  saveState: 'idle' | 'saving' | 'saved' | 'error';
  /** Incremented to ask the canvas to fit view (after auto layout, load...). */
  fitViewTick: number;

  open: (p: Project) => void;
  close: () => void;
  update: (recipe: (p: Project) => Project, opts?: UpdateOpts) => void;
  undo: () => void;
  redo: () => void;

  setView: (v: EditorView) => void;
  select: (s: Partial<Selection>) => void;
  clearSelection: () => void;

  addTable: (kind: TableKind) => string;
  addTemplate: (template: TemplateId, name?: string) => string | null;
  updateTable: (tableId: string, recipe: (t: Table) => Table, coalesceKey?: string) => void;
  deleteTables: (ids: string[]) => void;
  addColumn: (tableId: string, init?: Partial<Column>) => string;
  updateColumn: (tableId: string, columnId: string, patch: Partial<Column>, coalesceKey?: string) => void;
  deleteColumn: (tableId: string, columnId: string) => void;
  moveColumn: (tableId: string, fromIndex: number, toIndex: number) => void;
  connect: (req: ConnectRequest) => void;
  updateRelationship: (id: string, patch: Partial<Relationship>, coalesceKey?: string) => void;
  deleteRelationships: (ids: string[]) => void;
  setPositions: (positions: Record<string, Position>) => void;
  runAutoLayout: () => void;
  requestFitView: () => void;
}

// --- Debounced persistence -------------------------------------------------
let saveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSave(get: () => EditorState, set: (s: Partial<EditorState>) => void) {
  if (saveTimer) clearTimeout(saveTimer);
  set({ saveState: 'saving' });
  saveTimer = setTimeout(async () => {
    const p = get().project;
    if (!p) return;
    try {
      await repository.save(p);
      set({ saveState: 'saved' });
    } catch (e) {
      set({ saveState: 'error' });
      toast(`Could not save: ${(e as Error).message}`, 'error');
    }
  }, 400);
}

export async function flushSave(): Promise<void> {
  const p = useEditor.getState().project;
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (p) await repository.save(p);
}

function nextPosition(p: Project): Position {
  const ps = Object.values(p.layout);
  if (ps.length === 0) return { x: 80, y: 80 };
  const maxX = Math.max(...ps.map((q) => q.x));
  const minY = Math.min(...ps.map((q) => q.y));
  return { x: maxX + 320, y: minY };
}

export const useEditor = create<EditorState>((set, get) => {
  const replaceTable = (p: Project, t: Table): Project => ({ ...p, tables: p.tables.map((x) => (x.id === t.id ? t : x)) });

  /** Insert several tables (laid out left to right) and their relationships in one undo step. */
  const insertTemplate = (res: TemplateResult): string => {
    get().update((p) => {
      const start = nextPosition(p);
      const layout = { ...p.layout };
      res.tables.forEach((t, i) => (layout[t.id] = { x: start.x + i * 320, y: start.y }));
      return { ...p, tables: [...p.tables, ...res.tables], relationships: [...p.relationships, ...res.relationships], layout };
    });
    set({ selection: { tableIds: [res.tables[0].id], relationshipId: null, columnId: null } });
    return res.tables[0].id;
  };

  const insertTable = (t: Table, pos?: Position) => {
    get().update((p) => ({ ...p, tables: [...p.tables, t], layout: { ...p.layout, [t.id]: pos ?? nextPosition(p) } }));
    set({ selection: { tableIds: [t.id], relationshipId: null, columnId: null } });
    return t.id;
  };

  return {
    project: null,
    past: [],
    future: [],
    lastEdit: null,
    selection: EMPTY_SELECTION,
    view: 'canvas',
    saveState: 'idle',
    fitViewTick: 0,

    open: (p) =>
      set({ project: p, past: [], future: [], lastEdit: null, selection: EMPTY_SELECTION, saveState: 'idle', fitViewTick: get().fitViewTick + 1 }),
    close: () => set({ project: null, past: [], future: [], selection: EMPTY_SELECTION }),

    update: (recipe, opts = {}) => {
      const cur = get().project;
      if (!cur) return;
      const next = { ...recipe(cur), updatedAt: new Date().toISOString() };
      const now = Date.now();
      const last = get().lastEdit;
      const coalesce = !!opts.coalesceKey && last?.key === opts.coalesceKey && now - last.at < COALESCE_MS;
      if (opts.skipHistory || coalesce) {
        set({ project: next, lastEdit: opts.coalesceKey ? { key: opts.coalesceKey, at: now } : last });
      } else {
        set({
          project: next,
          past: [...get().past, cur].slice(-HISTORY_LIMIT),
          future: [],
          lastEdit: opts.coalesceKey ? { key: opts.coalesceKey, at: now } : null,
        });
      }
      scheduleSave(get, set);
    },

    undo: () => {
      const { past, project, future } = get();
      if (!project || past.length === 0) return;
      const prev = past[past.length - 1];
      set({ project: prev, past: past.slice(0, -1), future: [project, ...future], lastEdit: null });
      pruneSelection(get, set);
      scheduleSave(get, set);
    },
    redo: () => {
      const { past, project, future } = get();
      if (!project || future.length === 0) return;
      const [next, ...rest] = future;
      set({ project: next, past: [...past, project], future: rest, lastEdit: null });
      pruneSelection(get, set);
      scheduleSave(get, set);
    },

    setView: (view) => set({ view }),
    select: (s) => set({ selection: { ...get().selection, ...s } }),
    clearSelection: () => set({ selection: EMPTY_SELECTION }),

    addTable: (kind) => {
      const p = get().project!;
      const t = newBlankTable(kind, p.settings.defaultSchema, p.tables.map((x) => x.name), p.settings.namingConvention, p.settings.modelingApproach);
      if (kind === 'fact') t.fact.grain = '';
      return insertTable(t);
    },

    addTemplate: (template, name) => {
      const p = get().project!;
      const conv = p.settings.namingConvention;
      const schema = p.settings.defaultSchema;
      const taken = p.tables.map((x) => x.name);
      const approach = p.settings.modelingApproach;
      if (template === 'hub_with_satellite' || template === 'link_selected') {
        let res: TemplateResult | { error: string };
        if (template === 'hub_with_satellite') {
          res = newHubWithSatellite(name ?? 'entity', schema, approach, conv);
        } else {
          const parents = get()
            .selection.tableIds.map((id) => p.tables.find((x) => x.id === id))
            .filter((x): x is Table => !!x && (x.kind === 'hub' || x.kind === 'link'));
          res = newLinkBetween(parents, schema, approach, conv, name);
        }
        if ('error' in res) {
          toast(res.error, 'info');
          return null;
        }
        const names = [...taken];
        for (const t of res.tables) {
          t.name = uniqueName(t.name, names);
          names.push(t.name);
        }
        return insertTemplate(res);
      }
      let t: Table;
      if (template === 'entity') {
        t = newEntity(name ?? 'entity', schema, conv);
      } else if (template === 'wide_table') {
        t = newWideTable(name ?? 'wide', schema, conv);
      } else if (template === 'dim_date') {
        t = generateDimDate(schema, conv);
        if (taken.includes(t.name)) {
          toast(`${t.name} already exists`, 'info');
          return null;
        }
      } else if (template === 'scd2_dimension') {
        t = newScd2Dimension(name ?? 'new', schema, conv);
      } else {
        t = newTransactionFact(name ?? 'new', schema, conv);
      }
      t.name = uniqueName(t.name, taken);
      return insertTable(t);
    },

    updateTable: (tableId, recipe, coalesceKey) =>
      get().update((p) => {
        const t = p.tables.find((x) => x.id === tableId);
        return t ? replaceTable(p, recipe(t)) : p;
      }, { coalesceKey }),

    deleteTables: (ids) => {
      if (ids.length === 0) return;
      get().update((p) => removeTables(p, ids));
      set({ selection: EMPTY_SELECTION });
    },

    addColumn: (tableId, init = {}) => {
      const col = makeColumn({ name: 'new_column', ...init } as Parameters<typeof makeColumn>[0]);
      get().updateTable(tableId, (t) => ({ ...t, columns: [...t.columns, { ...col, name: uniqueName(col.name, t.columns.map((c) => c.name)) }] }));
      return col.id;
    },

    updateColumn: (tableId, columnId, patch, coalesceKey) =>
      get().updateTable(
        tableId,
        (t) => ({
          ...t,
          columns: t.columns.map((c) => {
            if (c.id !== columnId) return c;
            const next: Column = { ...c, ...patch };
            if (next.logicalType === 'decimal') {
              next.precision ??= 18;
              next.scale ??= 2;
            } else {
              delete next.precision;
              delete next.scale;
            }
            if (next.role === 'measure') next.additivity ??= 'additive';
            else delete next.additivity;
            return next;
          }),
        }),
        coalesceKey,
      ),

    deleteColumn: (tableId, columnId) => get().update((p) => removeColumnFromProject(p, tableId, columnId)),

    moveColumn: (tableId, from, to) =>
      get().updateTable(tableId, (t) => {
        const cols = [...t.columns];
        const [m] = cols.splice(from, 1);
        if (!m) return t;
        cols.splice(Math.max(0, Math.min(to, cols.length)), 0, m);
        return { ...t, columns: cols };
      }),

    connect: (req) => {
      const p = get().project;
      if (!p) return;
      const res = connectTables(p, req);
      if (!res.ok) {
        toast(res.error, 'error');
        return;
      }
      get().update(() => res.project);
      set({ selection: { tableIds: [], relationshipId: res.relationship.id, columnId: null } });
      if (res.createdColumnId) {
        const t = res.project.tables.find((x) => x.id === res.relationship.fromTableId);
        const c = t?.columns.find((x) => x.id === res.createdColumnId);
        if (t && c) toast(`Created FK column ${t.name}.${c.name}`, 'info');
      }
    },

    updateRelationship: (id, patch, coalesceKey) =>
      get().update((p) => ({ ...p, relationships: p.relationships.map((r) => (r.id === id ? { ...r, ...patch } : r)) }), { coalesceKey }),

    deleteRelationships: (ids) => {
      if (ids.length === 0) return;
      const set_ = new Set(ids);
      get().update((p) => ({ ...p, relationships: p.relationships.filter((r) => !set_.has(r.id)) }));
      if (get().selection.relationshipId && set_.has(get().selection.relationshipId!)) set({ selection: EMPTY_SELECTION });
    },

    setPositions: (positions) => get().update((p) => ({ ...p, layout: { ...p.layout, ...positions } })),

    runAutoLayout: () => {
      const p = get().project;
      if (!p || p.tables.length === 0) return;
      get().update((q) => ({ ...q, layout: autoLayout(q) }));
      get().requestFitView();
    },

    requestFitView: () => set({ fitViewTick: get().fitViewTick + 1 }),
  };
});

function pruneSelection(get: () => EditorState, set: (s: Partial<EditorState>) => void) {
  const p = get().project;
  const s = get().selection;
  if (!p) return;
  const ids = new Set(p.tables.map((t) => t.id));
  const tableIds = s.tableIds.filter((id) => ids.has(id));
  const relationshipId = s.relationshipId && p.relationships.some((r) => r.id === s.relationshipId) ? s.relationshipId : null;
  if (tableIds.length !== s.tableIds.length || relationshipId !== s.relationshipId) set({ selection: { tableIds, relationshipId, columnId: null } });
}

/** Rename helper used by the "add prefix" quick fix. */
export function prefixedName(t: Table, p: Project): string {
  return ensurePrefix(t.name, t.kind, p.settings.namingConvention);
}
