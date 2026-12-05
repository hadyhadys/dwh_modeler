import { useState, type ReactNode } from 'react';
import type { Dialect, ModelingApproach, Workload } from '../domain/types.ts';
import { WORKLOADS } from '../domain/types.ts';
import { APPROACH_INFO, DIALECT_INFO, WORKLOAD_INFO, approachesFor, dialectsFor } from '../domain/approaches.ts';
import type { ProjectSetup } from '../domain/model.ts';
import { Button, Field, Modal } from './ui.tsx';
import { IconCheck } from './icons.tsx';

export interface NewProjectResult extends ProjectSetup {
  name: string;
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="mt-4">
      <h3 className="mb-2 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wider text-slate-500">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-[11px] text-white">{n}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

function Card({ selected, onClick, title, subtitle, children }: { selected: boolean; onClick: () => void; title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={`relative rounded-lg border p-3 text-left transition ${
        selected ? 'border-indigo-500 bg-indigo-50/60 ring-1 ring-indigo-500' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
      }`}
    >
      {selected && (
        <span className="absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-white">
          <IconCheck size={11} />
        </span>
      )}
      <div className="pr-5 text-[13px] font-semibold text-slate-900">{title}</div>
      {subtitle && <div className="text-[11.5px] font-medium text-slate-600">{subtitle}</div>}
      {children && <div className="mt-1 text-[11.5px] leading-snug text-slate-500">{children}</div>}
    </button>
  );
}

/** Three-step project setup: workload → database → modeling approach. */
export function NewProjectDialog({ onCancel, onCreate }: { onCancel: () => void; onCreate: (r: NewProjectResult) => void }) {
  const [name, setName] = useState('');
  const [workload, setWorkload] = useState<Workload | null>(null);
  const [dialect, setDialect] = useState<Dialect | null>(null);
  const [approach, setApproach] = useState<ModelingApproach | null>(null);

  const chooseWorkload = (w: Workload) => {
    setWorkload(w);
    const ds = dialectsFor(w);
    const as = approachesFor(w);
    // Keep compatible choices, auto-pick when there is only one option.
    setDialect((d) => (d && ds.includes(d) ? d : ds.length === 1 ? ds[0] : null));
    setApproach((a) => (a && as.includes(a) ? a : as.length === 1 ? as[0] : null));
  };

  const ready = !!name.trim() && !!workload && !!dialect && !!approach;
  const submit = () => {
    if (ready) onCreate({ name: name.trim(), workload, dialect, modelingApproach: approach });
  };

  return (
    <Modal
      title="New project"
      width={680}
      onClose={onCancel}
      footer={
        <>
          <span className="mr-auto self-center text-[11.5px] text-slate-500">
            {workload && dialect && approach ? `${WORKLOAD_INFO[workload].label} · ${DIALECT_INFO[dialect].label} · ${APPROACH_INFO[approach].label}` : 'Choose a workload, a database and a data model.'}
          </span>
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant="primary" disabled={!ready} onClick={submit}>
            Create project
          </Button>
        </>
      }
    >
      <form
        className="max-h-[68vh] overflow-y-auto pr-1"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label="Project name">
          <input className="input h-8" value={name} placeholder="e.g. Finance mart" onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>

        <Step n={1} title="Workload">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Workload">
            {WORKLOADS.map((w) => (
              <Card key={w} selected={workload === w} onClick={() => chooseWorkload(w)} title={WORKLOAD_INFO[w].label} subtitle={WORKLOAD_INFO[w].title}>
                {WORKLOAD_INFO[w].description}
              </Card>
            ))}
          </div>
        </Step>

        {workload && (
          <Step n={2} title="Database">
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Database">
              {dialectsFor(workload).map((d) => (
                <Card key={d} selected={dialect === d} onClick={() => setDialect(d)} title={DIALECT_INFO[d].label}>
                  {DIALECT_INFO[d].description}
                </Card>
              ))}
            </div>
          </Step>
        )}

        {workload && dialect && (
          <Step n={3} title="Data model">
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Data model">
              {approachesFor(workload).map((a) => (
                <Card key={a} selected={approach === a} onClick={() => setApproach(a)} title={APPROACH_INFO[a].label}>
                  {APPROACH_INFO[a].description}
                </Card>
              ))}
            </div>
            {workload === 'oltp' && (
              <p className="mt-2 text-[11.5px] text-slate-500">
                Dimensional and Data Vault models are analytical patterns, so OLTP projects use a normalized relational model.
              </p>
            )}
          </Step>
        )}
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}
