import { useSyncExternalStore } from 'react';

export type Route = { page: 'projects' } | { page: 'editor'; projectId: string };

function parse(hash: string): Route {
  const m = hash.match(/^#\/p\/([^/?#]+)/);
  return m ? { page: 'editor', projectId: decodeURIComponent(m[1]) } : { page: 'projects' };
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return parse(hash);
}

export function navigate(route: Route) {
  window.location.hash = route.page === 'editor' ? `#/p/${encodeURIComponent(route.projectId)}` : '#/';
}
