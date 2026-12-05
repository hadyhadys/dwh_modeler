import type { ColumnRole, ModelingApproach, TableKind } from '../domain/types.ts';
import { KIND_LABEL, isThirdNormalForm } from '../domain/approaches.ts';

interface KindStyle {
  label: string;
  /** One or two letters for the toolbar icon. */
  short: string;
  accent: string;
  tint: string;
  text: string;
  badge: string;
}

/** Accessible palette: dark text on light tint, strong accent for borders. */
export const KIND_STYLE: Record<TableKind, KindStyle> = {
  fact: { label: KIND_LABEL.fact, short: 'F', accent: '#d97706', tint: '#fffbeb', text: '#92400e', badge: 'bg-amber-100 text-amber-800 ring-amber-300' },
  dimension: { label: KIND_LABEL.dimension, short: 'D', accent: '#0284c7', tint: '#f0f9ff', text: '#075985', badge: 'bg-sky-100 text-sky-800 ring-sky-300' },
  bridge: { label: KIND_LABEL.bridge, short: 'B', accent: '#7c3aed', tint: '#f5f3ff', text: '#5b21b6', badge: 'bg-violet-100 text-violet-800 ring-violet-300' },
  staging: { label: KIND_LABEL.staging, short: 'St', accent: '#64748b', tint: '#f8fafc', text: '#334155', badge: 'bg-slate-200 text-slate-700 ring-slate-300' },
  hub: { label: KIND_LABEL.hub, short: 'H', accent: '#2563eb', tint: '#eff6ff', text: '#1e40af', badge: 'bg-blue-100 text-blue-800 ring-blue-300' },
  link: { label: KIND_LABEL.link, short: 'L', accent: '#059669', tint: '#ecfdf5', text: '#065f46', badge: 'bg-emerald-100 text-emerald-800 ring-emerald-300' },
  satellite: { label: KIND_LABEL.satellite, short: 'S', accent: '#ca8a04', tint: '#fefce8', text: '#854d0e', badge: 'bg-yellow-100 text-yellow-800 ring-yellow-300' },
  pit: { label: KIND_LABEL.pit, short: 'P', accent: '#db2777', tint: '#fdf2f8', text: '#9d174d', badge: 'bg-pink-100 text-pink-800 ring-pink-300' },
  reference: { label: KIND_LABEL.reference, short: 'R', accent: '#0d9488', tint: '#f0fdfa', text: '#115e59', badge: 'bg-teal-100 text-teal-800 ring-teal-300' },
  entity: { label: KIND_LABEL.entity, short: 'E', accent: '#4f46e5', tint: '#eef2ff', text: '#3730a3', badge: 'bg-indigo-100 text-indigo-800 ring-indigo-300' },
  wide: { label: KIND_LABEL.wide, short: 'W', accent: '#ea580c', tint: '#fff7ed', text: '#9a3412', badge: 'bg-orange-100 text-orange-800 ring-orange-300' },
};

interface RoleTag {
  tag: string;
  cls: string;
  title: string;
}

const ROLE_SHORT: Partial<Record<ColumnRole, RoleTag>> = {
  surrogate_key: { tag: 'SK', cls: 'bg-amber-500 text-white', title: 'Surrogate key' },
  natural_key: { tag: 'NK', cls: 'bg-emerald-600 text-white', title: 'Natural key' },
  foreign_key: { tag: 'FK', cls: 'bg-indigo-600 text-white', title: 'Foreign key' },
  degenerate_dimension: { tag: 'DD', cls: 'bg-slate-500 text-white', title: 'Degenerate dimension' },
  hash_key: { tag: 'HK', cls: 'bg-blue-600 text-white', title: 'Hash key' },
  business_key: { tag: 'BK', cls: 'bg-emerald-600 text-white', title: 'Business key' },
  hashdiff: { tag: 'HD', cls: 'bg-yellow-500 text-white', title: 'Hashdiff' },
};

const ROLE_LABEL: Record<ColumnRole, string> = {
  surrogate_key: 'Surrogate key',
  natural_key: 'Natural key',
  foreign_key: 'Foreign key',
  measure: 'Measure',
  attribute: 'Attribute',
  degenerate_dimension: 'Degenerate dim',
  audit: 'Audit',
  scd_meta: 'SCD meta',
  hash_key: 'Hash key',
  business_key: 'Business key',
  hashdiff: 'Hashdiff',
  load_date: 'Load date',
  load_end_date: 'Load end date',
  record_source: 'Record source',
};

/** Role label in the vocabulary of the approach (3NF says primary key / unique key). */
export function roleLabel(role: ColumnRole, approach: ModelingApproach = 'kimball'): string {
  if (isThirdNormalForm(approach)) {
    if (role === 'surrogate_key') return 'Primary key';
    if (role === 'natural_key') return 'Unique key';
  }
  if (approach === 'data_vault' && role === 'surrogate_key') return 'Sequence key';
  return ROLE_LABEL[role];
}

export function roleTag(role: ColumnRole, approach: ModelingApproach = 'kimball'): RoleTag | undefined {
  if (isThirdNormalForm(approach)) {
    if (role === 'surrogate_key') return { tag: 'PK', cls: 'bg-amber-500 text-white', title: 'Primary key' };
    if (role === 'natural_key') return { tag: 'UK', cls: 'bg-emerald-600 text-white', title: 'Unique key' };
  }
  return ROLE_SHORT[role];
}
