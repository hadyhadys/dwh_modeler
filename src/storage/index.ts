import type { ProjectRepository } from './repository.ts';
import { LocalProjectRepository, MemoryStorage } from './localRepository.ts';

function pickStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* access denied (privacy mode) */
  }
  return new MemoryStorage();
}

/** Single place to swap the persistence adapter (Phase 2: ApiProjectRepository). */
export const repository: ProjectRepository = new LocalProjectRepository(pickStorage());
export type { ProjectRepository } from './repository.ts';
