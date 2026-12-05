import type { Project } from '../domain/types.ts';
import { APPROACH_INFO, DIALECT_INFO, WORKLOAD_INFO } from '../domain/approaches.ts';
import { serializeProject } from '../domain/schema.ts';
import { flushSave, useEditor } from '../store/editor.ts';
import { navigate } from '../store/router.ts';
import { toast } from '../store/toast.ts';
import { downloadText, slug } from '../lib/download.ts';
import { Button, IconButton } from './ui.tsx';
import { IconBack, IconBook, IconDownload, IconTable } from './icons.tsx';

export function TopBar({ project }: { project: Project }) {
  const { update, setView } = useEditor.getState();
  const view = useEditor((s) => s.view);
  const saveState = useEditor((s) => s.saveState);

  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-3">
      <IconButton
        label="Back to projects"
        onClick={async () => {
          await flushSave();
          navigate({ page: 'projects' });
        }}
      >
        <IconBack />
      </IconButton>
      <div className="flex items-center gap-2">
        <img src="/favicon.svg" alt="" className="h-5 w-5" />
        <input
          className="h-7 w-64 rounded border border-transparent bg-transparent px-1.5 text-[14px] font-semibold text-slate-900 outline-none hover:border-slate-200 focus:border-indigo-500 focus:bg-white"
          value={project.name}
          aria-label="Project name"
          onChange={(e) => update((p) => ({ ...p, name: e.target.value }), { coalesceKey: 'project:name' })}
        />
        <span className="text-[11px] text-slate-400" aria-live="polite">
          {saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved locally' : saveState === 'error' ? 'Save failed' : ''}
        </span>
      </div>

      <div className="mx-auto flex rounded-md bg-slate-100 p-0.5" role="tablist" aria-label="View">
        <button
          role="tab"
          aria-selected={view === 'canvas'}
          className={`flex items-center gap-1.5 rounded px-3 py-1 text-[12.5px] font-medium ${view === 'canvas' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
          onClick={() => setView('canvas')}
        >
          <IconTable size={14} /> Model
        </button>
        <button
          role="tab"
          aria-selected={view === 'dictionary'}
          className={`flex items-center gap-1.5 rounded px-3 py-1 text-[12.5px] font-medium ${view === 'dictionary' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
          onClick={() => setView('dictionary')}
        >
          <IconBook size={14} /> Data dictionary
        </button>
      </div>

      <span
        className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600"
        title={`${WORKLOAD_INFO[project.settings.workload].title} · ${APPROACH_INFO[project.settings.modelingApproach].description} · ${DIALECT_INFO[project.settings.defaultDialect].label}`}
      >
        {WORKLOAD_INFO[project.settings.workload].label} · {APPROACH_INFO[project.settings.modelingApproach].label} · {DIALECT_INFO[project.settings.defaultDialect].label}
      </span>
      <Button
        size="sm"
        onClick={() => {
          const name = `${slug(project.name)}.dwmodel.json`;
          downloadText(name, serializeProject(project), 'application/json');
          toast(`Exported ${name}`);
        }}
        title="Export project as JSON to share with your team"
      >
        <IconDownload size={13} /> Export JSON
      </Button>
    </header>
  );
}
