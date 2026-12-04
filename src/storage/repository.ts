/**
 * Persistence port. The UI talks only to this interface, so Phase 2 can swap
 * the localStorage adapter for an HTTP API adapter without touching components.
 */
import type { Project, ProjectSummary } from '../domain/types.ts';

export interface ProjectRepository {
  list(): Promise<ProjectSummary[]>;
  get(id: string): Promise<Project | null>;
  save(project: Project): Promise<void>;
  delete(id: string): Promise<void>;
}
