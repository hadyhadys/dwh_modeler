/**
 * localStorage implementation of ProjectRepository.
 * Layout: one key per project plus an index of summaries.
 */
import type { Project, ProjectSummary } from '../domain/types.ts';
import { summarize } from '../domain/model.ts';
import { parseProjectJson, serializeProject } from '../domain/schema.ts';
import type { ProjectRepository } from './repository.ts';

const INDEX_KEY = 'dwm:index:v1';
const PROJECT_KEY = (id: string) => `dwm:project:v1:${id}`;

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class LocalProjectRepository implements ProjectRepository {
  private readonly storage: KeyValueStorage;
  constructor(storage: KeyValueStorage) {
    this.storage = storage;
  }

  private readIndex(): ProjectSummary[] {
    try {
      const raw = this.storage.getItem(INDEX_KEY);
      return raw ? (JSON.parse(raw) as ProjectSummary[]) : [];
    } catch {
      return [];
    }
  }

  private writeIndex(items: ProjectSummary[]): void {
    this.storage.setItem(INDEX_KEY, JSON.stringify(items));
  }

  async list(): Promise<ProjectSummary[]> {
    return this.readIndex().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async get(id: string): Promise<Project | null> {
    const raw = this.storage.getItem(PROJECT_KEY(id));
    if (!raw) return null;
    const res = parseProjectJson(raw);
    return res.ok ? res.project : null;
  }

  async save(project: Project): Promise<void> {
    this.storage.setItem(PROJECT_KEY(project.id), serializeProject(project));
    const idx = this.readIndex().filter((s) => s.id !== project.id);
    idx.push(summarize(project));
    this.writeIndex(idx);
  }

  async delete(id: string): Promise<void> {
    this.storage.removeItem(PROJECT_KEY(id));
    this.writeIndex(this.readIndex().filter((s) => s.id !== id));
  }
}

/** In-memory storage, used in tests and as a fallback when localStorage is unavailable. */
export class MemoryStorage implements KeyValueStorage {
  private map = new Map<string, string>();
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}
