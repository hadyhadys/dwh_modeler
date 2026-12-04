import { useToasts } from '../store/toast.ts';
import { IconCheck, IconError, IconInfo, IconX } from './icons.tsx';

export function Toasts() {
  const { toasts, dismiss } = useToasts();
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex flex-col items-end gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="toast-in pointer-events-auto flex max-w-sm items-start gap-2 rounded-lg border border-slate-200 bg-white py-2 pl-3 pr-2 text-[13px] text-slate-700 shadow-lg"
        >
          <span className={`mt-0.5 ${t.kind === 'error' ? 'text-red-600' : t.kind === 'info' ? 'text-indigo-600' : 'text-emerald-600'}`}>
            {t.kind === 'error' ? <IconError size={15} /> : t.kind === 'info' ? <IconInfo size={15} /> : <IconCheck size={15} />}
          </span>
          <span className="flex-1 leading-snug">{t.message}</span>
          <button className="rounded p-0.5 text-slate-400 hover:text-slate-700" onClick={() => dismiss(t.id)} aria-label="Dismiss">
            <IconX size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
