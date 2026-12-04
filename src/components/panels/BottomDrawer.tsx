import { useMemo, useRef, useState } from 'react';
import type { Dialect, Project } from '../../domain/types.ts';
import { DIALECTS } from '../../domain/types.ts';
import { LINT_RULES, countBySeverity, type LintIssue, type Severity } from '../../domain/lint.ts';
import { GENERATORS } from '../../generators/index.ts';
import { useEditor } from '../../store/editor.ts';
import { usePrefs, type BottomTab } from '../../store/prefs.ts';
import { toast } from '../../store/toast.ts';
import { copyText, downloadText, slug } from '../../lib/download.ts';
import { tokenizeSql } from '../../lib/sqlHighlight.ts';
import { Button, IconButton } from '../ui.tsx';
import { IconAlert, IconCheck, IconCode, IconCopy, IconDownload, IconError, IconInfo, IconX } from '../icons.tsx';

export function BottomDrawer({ project, issues }: { project: Project; issues: LintIssue[] }) {
  const { bottomOpen, bottomTab, bottomHeight, setBottom, setBottomHeight } = usePrefs();
  const counts = countBySeverity(issues);
  const dragStart = useRef<{ y: number; h: number } | null>(null);

  const tabBtn = (tab: BottomTab, label: React.ReactNode) => (
    <button
      role="tab"
      aria-selected={bottomOpen && bottomTab === tab}
      className={`flex h-8 items-center gap-1.5 border-b-2 px-3 text-[12px] font-medium ${
        bottomOpen && bottomTab === tab ? 'border-indigo-600 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'
      }`}
      onClick={() => (bottomOpen && bottomTab === tab ? setBottom(false) : setBottom(true, tab))}
    >
      {label}
    </button>
  );

  return (
    <div className="flex shrink-0 flex-col border-t border-slate-200 bg-white" style={{ height: bottomOpen ? bottomHeight : 33 }}>
      {bottomOpen && (
        <div
          className="h-1 cursor-row-resize bg-transparent hover:bg-indigo-200"
          onPointerDown={(e) => {
            dragStart.current = { y: e.clientY, h: bottomHeight };
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => dragStart.current && setBottomHeight(dragStart.current.h - (e.clientY - dragStart.current.y))}
          onPointerUp={() => (dragStart.current = null)}
        />
      )}
      <div className="flex items-center border-b border-slate-200 px-2" role="tablist">
        {tabBtn(
          'lint',
          <>
            Problems
            {counts.error > 0 && <span className="rounded-full bg-red-600 px-1.5 text-[10px] leading-4 text-white">{counts.error}</span>}
            {counts.warning > 0 && <span className="rounded-full bg-amber-400 px-1.5 text-[10px] leading-4 text-amber-950">{counts.warning}</span>}
            {counts.info > 0 && <span className="rounded-full bg-slate-200 px-1.5 text-[10px] leading-4 text-slate-700">{counts.info}</span>}
            {issues.length === 0 && <IconCheck size={13} className="text-emerald-600" />}
          </>,
        )}
        {tabBtn(
          'ddl',
          <>
            <IconCode size={13} /> DDL
          </>,
        )}
        {bottomOpen && (
          <IconButton label="Close panel" className="ml-auto !h-6 !w-6" onClick={() => setBottom(false)}>
            <IconX size={13} />
          </IconButton>
        )}
      </div>
      {bottomOpen && <div className="min-h-0 flex-1">{bottomTab === 'lint' ? <LintPanel project={project} issues={issues} /> : <DdlPanel project={project} />}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------

const SEV_ICON: Record<Severity, React.ReactNode> = {
  error: <IconError size={14} className="text-red-600" />,
  warning: <IconAlert size={14} className="text-amber-500" />,
  info: <IconInfo size={14} className="text-sky-600" />,
};

function LintPanel({ project, issues }: { project: Project; issues: LintIssue[] }) {
  const [filter, setFilter] = useState<Severity | 'all'>('all');
  const select = useEditor((s) => s.select);
  const shown = filter === 'all' ? issues : issues.filter((i) => i.severity === filter);
  const counts = countBySeverity(issues);

  if (issues.length === 0) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-[13px] text-slate-500">
        <IconCheck size={16} className="text-emerald-600" />
        {project.tables.length === 0 ? 'Nothing to check yet.' : 'No problems found — your model follows the Kimball rules we check.'}
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1 border-b border-slate-100 px-3 py-1.5">
        {(['all', 'error', 'warning', 'info'] as const).map((f) => (
          <button
            key={f}
            className={`rounded px-2 py-0.5 text-[11.5px] capitalize ${filter === f ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
            onClick={() => setFilter(f)}
          >
            {f === 'all' ? `All (${issues.length})` : `${f}s (${counts[f]})`}
          </button>
        ))}
        <span className="ml-auto text-[11px] text-slate-400">Click an issue to jump to it</span>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {shown.map((i) => (
          <li key={i.id}>
            <button
              className="flex w-full items-start gap-2 px-3 py-1.5 text-left text-[12.5px] hover:bg-slate-50"
              onClick={() => {
                if (i.tableId) select({ tableIds: [i.tableId], relationshipId: null, columnId: i.columnId ?? null });
                else if (i.relationshipId) select({ tableIds: [], relationshipId: i.relationshipId, columnId: null });
              }}
            >
              <span className="mt-0.5">{SEV_ICON[i.severity]}</span>
              <span className="flex-1 text-slate-700">{i.message}</span>
              <span className="shrink-0 rounded bg-slate-100 px-1.5 font-mono text-[10.5px] text-slate-500" title={LINT_RULES[i.rule]}>
                {i.rule}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------

export function SqlCode({ sql }: { sql: string }) {
  const tokens = useMemo(() => tokenizeSql(sql), [sql]);
  return (
    <pre className="sql min-h-full whitespace-pre p-3 font-mono text-[12px] leading-[1.55] text-slate-800">
      {tokens.map((t, i) => (t.kind === 'plain' ? t.text : <span key={i} className={t.kind}>{t.text}</span>))}
    </pre>
  );
}

function DdlPanel({ project }: { project: Project }) {
  const [dialect, setDialect] = useState<Dialect>(project.settings.defaultDialect);
  const { ddlScope, setDdlScope } = usePrefs();
  const selected = useEditor((s) => s.selection.tableIds);
  const scopeIds = ddlScope === 'selected' ? selected : undefined;
  const sql = useMemo(() => GENERATORS[dialect].generate(project, { tableIds: scopeIds }), [project, dialect, scopeIds]);
  const empty = ddlScope === 'selected' && selected.length === 0;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-1.5">
        <div className="flex rounded-md bg-slate-100 p-0.5" role="tablist" aria-label="Dialect">
          {DIALECTS.map((d) => (
            <button
              key={d}
              role="tab"
              aria-selected={dialect === d}
              className={`rounded px-2.5 py-0.5 text-[12px] font-medium ${dialect === d ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
              onClick={() => setDialect(d)}
            >
              {GENERATORS[d].label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-[12px] text-slate-600">
          <label className="flex items-center gap-1">
            <input type="radio" className="accent-indigo-600" checked={ddlScope === 'all'} onChange={() => setDdlScope('all')} /> Whole model
          </label>
          <label className="flex items-center gap-1">
            <input type="radio" className="accent-indigo-600" checked={ddlScope === 'selected'} onChange={() => setDdlScope('selected')} /> Selected tables ({selected.length})
          </label>
        </div>
        <div className="ml-auto flex gap-1.5">
          <Button
            size="sm"
            disabled={empty}
            onClick={async () => {
              if (await copyText(sql)) toast(`${GENERATORS[dialect].label} DDL copied`);
              else toast('Copy failed', 'error');
            }}
          >
            <IconCopy size={13} /> Copy
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={empty}
            onClick={() => {
              const name = `${slug(project.name)}_${GENERATORS[dialect].fileSuffix}.sql`;
              downloadText(name, sql, 'application/sql');
              toast(`Downloaded ${name}`);
            }}
          >
            <IconDownload size={13} /> Download .sql
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-slate-50/60">
        {empty ? <div className="p-6 text-center text-[13px] text-slate-500">Select one or more tables on the canvas (Shift/Ctrl-click or drag a box).</div> : <SqlCode sql={sql} />}
      </div>
    </div>
  );
}
