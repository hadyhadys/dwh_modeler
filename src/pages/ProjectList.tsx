import { useEffect, useState } from 'react';
import type { ProjectSummary } from '../domain/types.ts';
import { APPROACH_INFO, DIALECT_INFO, WORKLOAD_INFO } from '../domain/approaches.ts';
import { serializeProject } from '../domain/schema.ts';
import { repository } from '../storage/index.ts';
import { useProjects } from '../store/projects.ts';
import { navigate } from '../store/router.ts';
import { toast } from '../store/toast.ts';
import { downloadText, pickFile, slug } from '../lib/download.ts';
import { Button, IconButton, confirmDialog, promptDialog } from '../components/ui.tsx';
import { NewProjectDialog, type NewProjectResult } from '../components/NewProjectDialog.tsx';
import { IconCopy, IconDownload, IconMore, IconPlus, IconTrash, IconUpload, IconTable } from '../components/icons.tsx';

function relTime(iso: string): string {
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (d < 60) return 'just now';
  if (d < 3600) return `${Math.floor(d / 60)} min ago`;
  if (d < 86400) return `${Math.floor(d / 3600)} h ago`;
  if (d < 86400 * 7) return `${Math.floor(d / 86400)} d ago`;
  return new Date(iso).toLocaleDateString();
}

export function ProjectList() {
  const { items, loaded, refresh, create, createFromSample, rename, duplicate, remove, importJson } = useProjects();
  const [menu, setMenu] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [menu]);

  const onNew = () => setCreating(true);
  const onCreate = async ({ name, ...setup }: NewProjectResult) => {
    setCreating(false);
    const p = await create(name, setup);
    navigate({ page: 'editor', projectId: p.id });
  };

  const onSample = async () => {
    const p = await createFromSample();
    toast('Created project from the Sales sample');
    navigate({ page: 'editor', projectId: p.id });
  };

  const onImport = async () => {
    const file = await pickFile('.json,application/json');
    if (!file) return;
    const res = await importJson(await file.text());
    if (!res.ok) {
      toast(`Import failed: ${res.error}`, 'error');
      return;
    }
    toast(`Imported "${res.project.name}"`);
  };

  const onExport = async (s: ProjectSummary) => {
    const p = await repository.get(s.id);
    if (!p) return;
    const name = `${slug(p.name)}.dwmodel.json`;
    downloadText(name, serializeProject(p), 'application/json');
    toast(`Exported ${name}`);
  };

  return (
    <div className="min-h-full bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-4">
          <img src="/favicon.svg" alt="" className="h-7 w-7" />
          <div>
            <h1 className="text-[16px] font-semibold text-slate-900">DW Modeler</h1>
            <p className="text-[12px] text-slate-500">OLAP &amp; OLTP data models → DDL for warehouses and databases</p>
          </div>
          <div className="ml-auto flex gap-2">
            <Button onClick={onImport}>
              <IconUpload size={14} /> Import JSON
            </Button>
            <Button onClick={onSample}>New from sample</Button>
            <Button variant="primary" onClick={onNew}>
              <IconPlus size={14} /> New project
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-6">
        {loaded && items.length === 0 ? (
          <div className="mx-auto mt-16 max-w-lg rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <IconTable size={22} />
            </div>
            <h2 className="text-[15px] font-semibold text-slate-900">No projects yet</h2>
            <p className="mt-1 text-[13px] text-slate-500">
              Projects are stored in this browser. Share them with your team by exporting to JSON.
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <Button variant="primary" onClick={onSample}>
                Load the Sales sample
              </Button>
              <Button onClick={onNew}>Start blank</Button>
              <Button variant="ghost" onClick={onImport}>
                Import JSON
              </Button>
            </div>
          </div>
        ) : (
          <>
            <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Projects ({items.length})</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((s) => (
                <div
                  key={s.id}
                  className="group relative cursor-pointer rounded-lg border border-slate-200 bg-white p-4 shadow-sm transition hover:border-indigo-300 hover:shadow"
                  onClick={() => navigate({ page: 'editor', projectId: s.id })}
                >
                  <div className="flex items-start gap-2">
                    <h3 className="flex-1 truncate text-[14px] font-semibold text-slate-900">{s.name}</h3>
                    <IconButton
                      label="Project actions"
                      className="!h-7 !w-7 opacity-60 group-hover:opacity-100"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenu(menu === s.id ? null : s.id);
                      }}
                    >
                      <IconMore size={15} />
                    </IconButton>
                  </div>
                  <p className="mt-1 line-clamp-2 min-h-[34px] text-[12.5px] text-slate-500">{s.description || 'No description'}</p>
                  <div className="mt-2 flex flex-wrap gap-1 text-[10.5px]">
                    <span className="rounded bg-slate-800 px-1.5 py-px font-semibold text-white">{WORKLOAD_INFO[s.workload ?? 'olap'].label}</span>
                    <span className="rounded bg-indigo-50 px-1.5 py-px font-medium text-indigo-700">{APPROACH_INFO[s.modelingApproach ?? 'kimball'].label}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-px font-medium text-slate-600">{DIALECT_INFO[s.defaultDialect ?? 'snowflake'].label}</span>
                  </div>
                  <div className="mt-2 flex items-center gap-3 text-[11.5px] text-slate-400">
                    <span>{s.tableCount} tables</span>
                    <span>·</span>
                    <span>Updated {relTime(s.updatedAt)}</span>
                  </div>
                  {menu === s.id && (
                    <div className="absolute right-3 top-11 z-20 w-40 overflow-hidden rounded-md border border-slate-200 bg-white py-1 text-[12.5px] shadow-lg" onClick={(e) => e.stopPropagation()}>
                      <MenuItem
                        onClick={async () => {
                          setMenu(null);
                          const name = await promptDialog({ title: 'Rename project', label: 'Project name', defaultValue: s.name, confirmLabel: 'Rename' });
                          if (name) await rename(s.id, name);
                        }}
                      >
                        Rename
                      </MenuItem>
                      <MenuItem
                        onClick={async () => {
                          setMenu(null);
                          await duplicate(s.id);
                          toast(`Duplicated "${s.name}"`);
                        }}
                      >
                        <IconCopy size={13} /> Duplicate
                      </MenuItem>
                      <MenuItem
                        onClick={() => {
                          setMenu(null);
                          void onExport(s);
                        }}
                      >
                        <IconDownload size={13} /> Export JSON
                      </MenuItem>
                      <div className="my-1 h-px bg-slate-100" />
                      <MenuItem
                        danger
                        onClick={async () => {
                          setMenu(null);
                          if (await confirmDialog({ title: `Delete "${s.name}"?`, message: 'This permanently removes the project from this browser. Export it first if you want a backup.', confirmLabel: 'Delete', danger: true })) {
                            await remove(s.id);
                            toast(`Deleted "${s.name}"`);
                          }
                        }}
                      >
                        <IconTrash size={13} /> Delete
                      </MenuItem>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </main>
      {creating && <NewProjectDialog onCancel={() => setCreating(false)} onCreate={onCreate} />}
    </div>
  );
}

function MenuItem({ children, onClick, danger }: { children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button className={`flex w-full items-center gap-2 px-3 py-1.5 text-left ${danger ? 'text-red-600 hover:bg-red-50' : 'text-slate-700 hover:bg-slate-50'}`} onClick={onClick}>
      {children}
    </button>
  );
}
