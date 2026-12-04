import { useRoute } from './store/router.ts';
import { ProjectList } from './pages/ProjectList.tsx';
import { ModelEditor } from './pages/ModelEditor.tsx';
import { Toasts } from './components/Toasts.tsx';
import { DialogHost } from './components/ui.tsx';

export function App() {
  const route = useRoute();
  return (
    <>
      {route.page === 'editor' ? <ModelEditor key={route.projectId} projectId={route.projectId} /> : <ProjectList />}
      <DialogHost />
      <Toasts />
    </>
  );
}
