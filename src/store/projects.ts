import { create } from 'zustand';
import type { Project, ProjectSummary } from '../domain/types.ts';
import { cloneWithNewIds, createProject, newId, type ProjectSetup } from '../domain/model.ts';
import { parseProjectJson } from '../domain/schema.ts';
import { repository } from '../storage/index.ts';
import sample from '../samples/sales.json';

interface ProjectsState {
  items: ProjectSummary[];
  loaded: boolean;
  refresh: () => Promise<void>;
  create: (name: string, setup?: ProjectSetup) => Promise<Project>;
  createFromSample: () => Promise<Project>;
  rename: (id: string, name: string) => Promise<void>;
  duplicate: (id: string) => Promise<Project | null>;
  remove: (id: string) => Promise<void>;
  importJson: (text: string) => Promise<{ ok: true; project: Project } | { ok: false; error: string }>;
}

export function sampleProject(): Project {
  const res = parseProjectJson(JSON.stringify(sample));
  if (!res.ok) throw new Error(`Bundled sample is invalid: ${res.error}`);
  return res.project;
}

export const useProjects = create<ProjectsState>((set, get) => ({
  items: [],
  loaded: false,
  refresh: async () => set({ items: await repository.list(), loaded: true }),
  create: async (name, setup) => {
    const p = createProject(name.trim() || 'Untitled model', undefined, setup);
    await repository.save(p);
    await get().refresh();
    return p;
  },
  createFromSample: async () => {
    const s = sampleProject();
    const p = cloneWithNewIds(s, s.name);
    await repository.save(p);
    await get().refresh();
    return p;
  },
  rename: async (id, name) => {
    const p = await repository.get(id);
    if (!p) return;
    await repository.save({ ...p, name: name.trim() || p.name, updatedAt: new Date().toISOString() });
    await get().refresh();
  },
  duplicate: async (id) => {
    const p = await repository.get(id);
    if (!p) return null;
    const copy = cloneWithNewIds(p, `${p.name} (copy)`);
    await repository.save(copy);
    await get().refresh();
    return copy;
  },
  remove: async (id) => {
    await repository.delete(id);
    await get().refresh();
  },
  importJson: async (text) => {
    const res = parseProjectJson(text);
    if (!res.ok) return res;
    let p = res.project;
    // Never overwrite an existing project silently: imported copies get a new id.
    if (await repository.get(p.id)) p = { ...p, id: newId('prj'), name: `${p.name} (imported)` };
    await repository.save(p);
    await get().refresh();
    return { ok: true, project: p };
  },
}));
