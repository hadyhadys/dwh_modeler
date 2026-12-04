import { useEffect, useMemo, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { lintProject } from '../domain/lint.ts';
import { cloneWithNewIds } from '../domain/model.ts';
import { repository } from '../storage/index.ts';
import { flushSave, useEditor } from '../store/editor.ts';
import { sampleProject } from '../store/projects.ts';
import { navigate } from '../store/router.ts';
import { toast } from '../store/toast.ts';
import { Canvas } from '../components/canvas/Canvas.tsx';
import { TopBar } from '../components/TopBar.tsx';
import { LeftToolbar } from '../components/LeftToolbar.tsx';
import { PropertiesPanel } from '../components/panels/PropertiesPanel.tsx';
import { BottomDrawer } from '../components/panels/BottomDrawer.tsx';
import { DictionaryView } from '../components/DictionaryView.tsx';
import { Button } from '../components/ui.tsx';

export function ModelEditor({ projectId }: { projectId: string }) {
  const project = useEditor((s) => s.project);
  const view = useEditor((s) => s.view);
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing'>('loading');

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    repository.get(projectId).then((p) => {
      if (cancelled) return;
      if (!p) return setStatus('missing');
      useEditor.getState().open(p);
      setStatus('ready');
    });
    return () => {
      cancelled = true;
      // flushSave captures the project synchronously, so closing right after is safe.
      void flushSave();
      useEditor.getState().close();
    };
  }, [projectId]);

  // Global shortcuts: undo / redo (inputs keep their native undo).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return;
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        useEditor.getState().undo();
      } else if ((k === 'z' && e.shiftKey) || k === 'y') {
        e.preventDefault();
        useEditor.getState().redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onUnload = () => void flushSave();
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);

  const issues = useMemo(() => (project ? lintProject(project) : []), [project]);

  if (status === 'missing') {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-slate-600">
        <p className="text-[14px]">This project doesn't exist in this browser.</p>
        <Button onClick={() => navigate({ page: 'projects' })}>Back to projects</Button>
      </div>
    );
  }
  if (status === 'loading' || !project || project.id !== projectId) {
    return <div className="flex h-full items-center justify-center text-slate-400">Loading…</div>;
  }

  const loadSampleInto = () => {
    const s = cloneWithNewIds(sampleProject(), project.name);
    useEditor.getState().update((p) => ({ ...p, tables: s.tables, relationships: s.relationships, layout: s.layout, settings: { ...s.settings } }));
    useEditor.getState().requestFitView();
    toast('Loaded the sample Sales star schema');
  };

  return (
    <ReactFlowProvider>
      <div className="flex h-full flex-col">
        <TopBar project={project} />
        <div className="flex min-h-0 flex-1">
          <LeftToolbar />
          <main className="flex min-w-0 flex-1 flex-col">
            <div className="relative min-h-0 flex-1">
              {view === 'canvas' ? <Canvas project={project} issues={issues} onLoadSample={loadSampleInto} /> : <DictionaryView project={project} />}
            </div>
            <BottomDrawer project={project} issues={issues} />
          </main>
          {view === 'canvas' && <PropertiesPanel project={project} />}
        </div>
      </div>
    </ReactFlowProvider>
  );
}
