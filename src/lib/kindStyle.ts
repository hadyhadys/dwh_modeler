import type { ColumnRole, TableKind } from '../domain/types.ts';

/** Accessible palette: dark text on light tint, strong accent for borders. */
export const KIND_STYLE: Record<TableKind, { label: string; accent: string; tint: string; text: string; badge: string }> = {
  fact: { label: 'Fact', accent: '#d97706', tint: '#fffbeb', text: '#92400e', badge: 'bg-amber-100 text-amber-800 ring-amber-300' },
  dimension: { label: 'Dimension', accent: '#0284c7', tint: '#f0f9ff', text: '#075985', badge: 'bg-sky-100 text-sky-800 ring-sky-300' },
  bridge: { label: 'Bridge', accent: '#7c3aed', tint: '#f5f3ff', text: '#5b21b6', badge: 'bg-violet-100 text-violet-800 ring-violet-300' },
  staging: { label: 'Staging', accent: '#64748b', tint: '#f8fafc', text: '#334155', badge: 'bg-slate-200 text-slate-700 ring-slate-300' },
};

export const ROLE_SHORT: Partial<Record<ColumnRole, { tag: string; cls: string; title: string }>> = {
  surrogate_key: { tag: 'SK', cls: 'bg-amber-500 text-white', title: 'Surrogate key' },
  natural_key: { tag: 'NK', cls: 'bg-emerald-600 text-white', title: 'Natural key' },
  foreign_key: { tag: 'FK', cls: 'bg-indigo-600 text-white', title: 'Foreign key' },
  degenerate_dimension: { tag: 'DD', cls: 'bg-slate-500 text-white', title: 'Degenerate dimension' },
};

export const ROLE_LABEL: Record<ColumnRole, string> = {
  surrogate_key: 'Surrogate key',
  natural_key: 'Natural key',
  foreign_key: 'Foreign key',
  measure: 'Measure',
  attribute: 'Attribute',
  degenerate_dimension: 'Degenerate dim',
  audit: 'Audit',
  scd_meta: 'SCD meta',
};
