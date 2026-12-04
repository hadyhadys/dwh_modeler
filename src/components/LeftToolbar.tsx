import type { ReactNode } from 'react';
import type { TableKind } from '../domain/types.ts';
import { useEditor } from '../store/editor.ts';
import { usePrefs } from '../store/prefs.ts';
import { KIND_STYLE } from '../lib/kindStyle.ts';
import { promptDialog } from './ui.tsx';
import { IconAlert, IconCalendar, IconCode, IconFit, IconHistory, IconBolt, IconLayout, IconMap, IconRedo, IconUndo } from './icons.tsx';

function ToolButton({ label, shortcut, onClick, disabled, active, children }: { label: string; shortcut?: string; onClick: () => void; disabled?: boolean; active?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={`group relative flex h-9 w-9 items-center justify-center rounded-md transition disabled:cursor-not-allowed disabled:opacity-30 ${
        active ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
      }`}
    >
      {children}
      <span className="pointer-events-none absolute left-full z-50 ml-2 hidden whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-[11px] font-medium text-white shadow group-hover:block">
        {label}
        {shortcut && <span className="ml-1.5 text-slate-400">{shortcut}</span>}
      </span>
    </button>
  );
}

function KindIcon({ kind }: { kind: TableKind }) {
  const s = KIND_STYLE[kind];
  return (
    <span className="relative flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold text-white" style={{ background: s.accent }}>
      {s.label[0]}
      <span className="absolute -bottom-1 -right-1 flex h-3 w-3 items-center justify-center rounded-full bg-white text-[10px] leading-none text-slate-700 ring-1 ring-slate-300">+</span>
    </span>
  );
}

const Divider = () => <div className="my-1.5 h-px w-7 bg-slate-200" />;

export function LeftToolbar() {
  const { addTable, addTemplate, undo, redo, runAutoLayout, requestFitView } = useEditor.getState();
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const view = useEditor((s) => s.view);
  const { bottomOpen, bottomTab, toggleBottom, showMinimap, toggleMinimap } = usePrefs();
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  const mod = isMac ? '⌘' : 'Ctrl+';
  const canvas = view === 'canvas';

  return (
    <nav className="flex w-12 shrink-0 flex-col items-center gap-0.5 border-r border-slate-200 bg-white py-2" aria-label="Toolbar">
      {(['fact', 'dimension', 'bridge', 'staging'] as const).map((k) => (
        <ToolButton key={k} label={`Add ${KIND_STYLE[k].label.toLowerCase()} table`} onClick={() => addTable(k)} disabled={!canvas}>
          <KindIcon kind={k} />
        </ToolButton>
      ))}
      <Divider />
      <ToolButton label="Generate dim_date" onClick={() => addTemplate('dim_date')} disabled={!canvas}>
        <IconCalendar size={17} />
      </ToolButton>
      <ToolButton
        label="New SCD2 dimension (template)"
        disabled={!canvas}
        onClick={async () => {
          const name = await promptDialog({ title: 'New SCD2 dimension', label: 'Entity name', placeholder: 'customer', confirmLabel: 'Create' });
          if (name) addTemplate('scd2_dimension', name);
        }}
      >
        <IconHistory size={17} />
      </ToolButton>
      <ToolButton
        label="New transaction fact (template)"
        disabled={!canvas}
        onClick={async () => {
          const name = await promptDialog({ title: 'New transaction fact', label: 'Business process', placeholder: 'orders', confirmLabel: 'Create' });
          if (name) addTemplate('transaction_fact', name);
        }}
      >
        <IconBolt size={17} />
      </ToolButton>
      <Divider />
      <ToolButton label="Auto layout" onClick={runAutoLayout} disabled={!canvas}>
        <IconLayout size={17} />
      </ToolButton>
      <ToolButton label="Fit to view" onClick={requestFitView} disabled={!canvas}>
        <IconFit size={17} />
      </ToolButton>
      <ToolButton label="Toggle minimap" onClick={toggleMinimap} active={showMinimap} disabled={!canvas}>
        <IconMap size={17} />
      </ToolButton>
      <Divider />
      <ToolButton label="Undo" shortcut={`${mod}Z`} onClick={undo} disabled={!canUndo}>
        <IconUndo size={17} />
      </ToolButton>
      <ToolButton label="Redo" shortcut={`${mod}Shift+Z`} onClick={redo} disabled={!canRedo}>
        <IconRedo size={17} />
      </ToolButton>
      <Divider />
      <ToolButton label="Toggle problems panel" onClick={() => toggleBottom('lint')} active={bottomOpen && bottomTab === 'lint'}>
        <IconAlert size={17} />
      </ToolButton>
      <ToolButton label="Open DDL panel" onClick={() => toggleBottom('ddl')} active={bottomOpen && bottomTab === 'ddl'}>
        <IconCode size={17} />
      </ToolButton>
    </nav>
  );
}
