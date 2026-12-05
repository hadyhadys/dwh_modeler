import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { create } from 'zustand';
import { IconX } from './icons.tsx';

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm',
  secondary: 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 shadow-sm',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
  danger: 'bg-red-600 text-white hover:bg-red-700 shadow-sm',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 ${
        size === 'sm' ? 'h-7 px-2 text-[12px]' : 'h-8 px-3 text-[13px]'
      } ${VARIANTS[variant]} ${className}`}
      {...rest}
    />
  );
}

export function IconButton({
  label,
  active,
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition focus-visible:outline-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-35 ${
        active ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Form bits
// ---------------------------------------------------------------------------

export function Field({ label, hint, children, className = '' }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] leading-snug text-slate-500">{hint}</span>}
    </label>
  );
}

export function Checkbox({ checked, onChange, label, title }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; title?: string }) {
  return (
    <label className="inline-flex cursor-pointer select-none items-center gap-1.5 text-[12.5px] text-slate-700" title={title}>
      <input type="checkbox" className="h-3.5 w-3.5 rounded border-slate-300 accent-indigo-600" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

/** Text input that commits on every keystroke but keeps local state for snappy typing. */
export function TextInput({
  value,
  onChange,
  className = 'input',
  ...rest
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: string; onChange: (v: string) => void }) {
  return <input className={className} value={value} onChange={(e) => onChange(e.target.value)} {...rest} />;
}

export function Select<T extends string | number>({
  value,
  options,
  onChange,
  className = 'input',
  ...rest
}: {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
  className?: string;
  title?: string;
  'aria-label'?: string;
}) {
  return (
    <select
      className={className}
      value={String(value)}
      onChange={(e) => {
        const opt = options.find((o) => String(o.value) === e.target.value);
        if (opt) onChange(opt.value);
      }}
      {...rest}
    >
      {options.map((o) => (
        <option key={String(o.value)} value={String(o.value)}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Section({ title, children, right, defaultOpen = true }: { title: string; children: ReactNode; right?: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-slate-200">
      <div className="flex items-center justify-between px-4 py-2.5">
        <button type="button" className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-800" onClick={() => setOpen(!open)}>
          <span className={`inline-block transition ${open ? 'rotate-90' : ''}`}>▸</span>
          {title}
        </button>
        {right}
      </div>
      {open && <div className="px-4 pb-4">{children}</div>}
    </section>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-slate-300 bg-slate-50 px-1 font-mono text-[10px] text-slate-500">{children}</kbd>;
}

// ---------------------------------------------------------------------------
// Modal + promise-based dialogs
// ---------------------------------------------------------------------------

export function Modal({ title, onClose, children, footer, width = 440 }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/30 pt-[12vh] backdrop-blur-[1px]" onMouseDown={onClose}>
      <div role="dialog" aria-label={title} className="rounded-xl border border-slate-200 bg-white shadow-2xl" style={{ width }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <h2 className="text-[14px] font-semibold text-slate-900">{title}</h2>
          <IconButton label="Close" onClick={onClose}>
            <IconX size={15} />
          </IconButton>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

type DialogReq =
  | { type: 'confirm'; title: string; message: ReactNode; confirmLabel?: string; cancelLabel?: string; danger?: boolean; resolve: (v: boolean) => void }
  | { type: 'prompt'; title: string; label: string; defaultValue?: string; placeholder?: string; confirmLabel?: string; resolve: (v: string | null) => void };

const useDialogStore = create<{ req: DialogReq | null; set: (r: DialogReq | null) => void }>((set) => ({ req: null, set: (req) => set({ req }) }));

export function confirmDialog(o: { title: string; message: ReactNode; confirmLabel?: string; cancelLabel?: string; danger?: boolean }): Promise<boolean> {
  return new Promise((resolve) => useDialogStore.getState().set({ type: 'confirm', ...o, resolve }));
}

export function promptDialog(o: { title: string; label: string; defaultValue?: string; placeholder?: string; confirmLabel?: string }): Promise<string | null> {
  return new Promise((resolve) => useDialogStore.getState().set({ type: 'prompt', ...o, resolve }));
}

export function DialogHost() {
  const { req, set } = useDialogStore();
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (req?.type === 'prompt') {
      setValue(req.defaultValue ?? '');
      setTimeout(() => inputRef.current?.select(), 0);
    }
  }, [req]);
  if (!req) return null;
  const close = (ok: boolean) => {
    if (req.type === 'confirm') req.resolve(ok);
    else req.resolve(ok ? value : null);
    set(null);
  };
  return (
    <Modal
      title={req.title}
      onClose={() => close(false)}
      footer={
        <>
          <Button onClick={() => close(false)}>{req.type === 'confirm' ? (req.cancelLabel ?? 'Cancel') : 'Cancel'}</Button>
          <Button variant={req.type === 'confirm' && req.danger ? 'danger' : 'primary'} onClick={() => close(true)} disabled={req.type === 'prompt' && !value.trim()}>
            {req.confirmLabel ?? 'OK'}
          </Button>
        </>
      }
    >
      {req.type === 'confirm' ? (
        <div className="text-[13px] leading-relaxed text-slate-600">{req.message}</div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (value.trim()) close(true);
          }}
        >
          <Field label={req.label}>
            <input ref={inputRef} className="input h-8" value={value} placeholder={req.placeholder} onChange={(e) => setValue(e.target.value)} autoFocus />
          </Field>
        </form>
      )}
    </Modal>
  );
}
