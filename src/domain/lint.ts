/**
 * Model validation rules. Pure function: Project -> LintIssue[].
 */
import type { Project, Table, TableKind } from './types.ts';
import { findColumn, findTable, isKeyRole, isSnakeCase, prefixFor, primaryKeyColumns } from './model.ts';
import { missingScd2Columns } from './kimball.ts';
import { APPROACH_INFO, DIALECT_INFO, KIND_LABEL, isThirdNormalForm } from './approaches.ts';
import { isReservedWord } from './reserved.ts';

export type Severity = 'error' | 'warning' | 'info';

export const LINT_RULES = {
  'fact-no-grain': 'Fact table has no grain statement',
  'fact-no-measures': 'Fact table has no measures',
  'dim-no-sk': 'Dimension has no surrogate key',
  'dim-no-nk': 'Dimension has no natural key',
  'scd2-missing-meta': 'SCD2 dimension missing meta columns',
  'fk-no-relationship': 'FK column with no relationship',
  'rel-non-key-target': 'Relationship points to a non-key column',
  'rel-broken': 'Relationship references a missing table or column',
  'fact-to-fact': 'Fact-to-fact relationship',
  'naming-prefix': 'Table name lacks its kind prefix',
  'naming-snake-case': 'Name is not lowercase snake_case',
  'duplicate-table': 'Duplicate table name',
  'duplicate-column': 'Duplicate column name',
  'measure-no-description': 'Semi/non-additive measure without description',
  'pii-no-description': 'PII column without description',
  'bq-cluster-limit': 'BigQuery allows at most 4 clustering columns',
  'kind-approach-mismatch': 'Table kind is not part of the project\'s modeling approach',
  'vault-no-key': 'Hub or link without its key (hash key in DV 2.0, sequence key in DV 1.0)',
  'vault-key-style': 'Key style does not match the Data Vault version',
  'vault-hub-no-bk': 'Hub without a business key',
  'vault-missing-meta': 'Vault table missing load_date or record_source',
  'vault-hub-fk': 'Hub references another table',
  'vault-link-parents': 'Link connects fewer than two hubs or links',
  'vault-sat-parent': 'Satellite must belong to exactly one hub or link',
  'vault-sat-hashdiff': 'Data Vault 2.0 satellite without hashdiff',
  'entity-no-pk': 'Entity without a primary key',
  'wide-no-grain': 'Wide table has no grain statement',
  'reserved-word': 'Name is a reserved SQL word in the target database',
} as const;
export type LintRuleId = keyof typeof LINT_RULES;

export interface LintIssue {
  id: string;
  rule: LintRuleId;
  severity: Severity;
  message: string;
  tableId?: string;
  columnId?: string;
  relationshipId?: string;
}

export function lintProject(p: Project): LintIssue[] {
  const issues: LintIssue[] = [];
  const push = (i: Omit<LintIssue, 'id'>) =>
    issues.push({ ...i, id: `${i.rule}:${i.tableId ?? ''}:${i.columnId ?? ''}:${i.relationshipId ?? ''}` });
  const conv = p.settings.namingConvention;
  const approach = p.settings.modelingApproach;
  const allowedKinds = new Set<TableKind>(APPROACH_INFO[approach].kinds);
  const dialect = p.settings.defaultDialect;
  const reserved = (what: string, tableId: string, name: string, columnId?: string) =>
    push({ rule: 'reserved-word', severity: 'warning', tableId, columnId, message: `${what} "${name}" is a reserved word in ${DIALECT_INFO[dialect].label}; rename it (e.g. "${name}s") or every query will need to quote it.` });

  // Duplicate table names (case-insensitive, per schema)
  const byName = new Map<string, Table[]>();
  for (const t of p.tables) {
    const k = `${t.schema.toLowerCase()}.${t.name.toLowerCase()}`;
    byName.set(k, [...(byName.get(k) ?? []), t]);
  }
  for (const group of byName.values()) {
    if (group.length > 1) {
      for (const t of group) push({ rule: 'duplicate-table', severity: 'error', tableId: t.id, message: `Table name "${t.name}" is used ${group.length} times in schema "${t.schema}".` });
    }
  }

  for (const t of p.tables) {
    // Naming
    const prefix = prefixFor(t.kind, conv);
    if (PREFIX_LINT_KINDS.has(t.kind) && prefix && !t.name.startsWith(prefix)) {
      push({ rule: 'naming-prefix', severity: 'warning', tableId: t.id, message: `${KIND_LABEL[t.kind]} "${t.name}" should start with "${prefix}".` });
    }
    if (!allowedKinds.has(t.kind)) {
      push({ rule: 'kind-approach-mismatch', severity: 'warning', tableId: t.id, message: `"${t.name}" is a ${KIND_LABEL[t.kind].toLowerCase()} table, which ${APPROACH_INFO[approach].label} doesn't use.` });
    }
    if (isReservedWord(t.name, dialect)) reserved('Table', t.id, t.name);
    if (conv.enforceSnakeCase && !isSnakeCase(t.name)) {
      push({ rule: 'naming-snake-case', severity: 'warning', tableId: t.id, message: `Table "${t.name}" is not lowercase snake_case.` });
    }

    // Duplicate columns
    const colCount = new Map<string, number>();
    for (const c of t.columns) colCount.set(c.name.toLowerCase(), (colCount.get(c.name.toLowerCase()) ?? 0) + 1);

    for (const c of t.columns) {
      if ((colCount.get(c.name.toLowerCase()) ?? 0) > 1) {
        push({ rule: 'duplicate-column', severity: 'error', tableId: t.id, columnId: c.id, message: `Column "${c.name}" appears more than once in ${t.name}.` });
      }
      if (isReservedWord(c.name, dialect)) reserved('Column', t.id, `${t.name}.${c.name}`, c.id);
      if (conv.enforceSnakeCase && !isSnakeCase(c.name)) {
        push({ rule: 'naming-snake-case', severity: 'warning', tableId: t.id, columnId: c.id, message: `Column "${t.name}.${c.name}" is not lowercase snake_case.` });
      }
      if (c.role === 'measure' && c.additivity && c.additivity !== 'additive' && !c.description.trim()) {
        push({ rule: 'measure-no-description', severity: 'info', tableId: t.id, columnId: c.id, message: `${c.additivity === 'semi_additive' ? 'Semi-additive' : 'Non-additive'} measure "${t.name}.${c.name}" should explain how it may be aggregated.` });
      }
      if (c.isPII && !c.description.trim()) {
        push({ rule: 'pii-no-description', severity: 'info', tableId: t.id, columnId: c.id, message: `PII column "${t.name}.${c.name}" has no description.` });
      }
      if (c.role === 'foreign_key' && !p.relationships.some((r) => r.fromTableId === t.id && r.fromColumnId === c.id)) {
        push({ rule: 'fk-no-relationship', severity: 'error', tableId: t.id, columnId: c.id, message: `FK column "${t.name}.${c.name}" is not connected to any table.` });
      }
    }

    // Fact rules
    if (t.kind === 'fact') {
      if (!t.fact.grain.trim()) {
        push({ rule: 'fact-no-grain', severity: 'error', tableId: t.id, message: `Fact "${t.name}" has no grain statement.` });
      }
      if (t.fact.factType !== 'factless' && !t.columns.some((c) => c.role === 'measure')) {
        push({ rule: 'fact-no-measures', severity: 'warning', tableId: t.id, message: `Fact "${t.name}" has no measures (set fact type to factless if intended).` });
      }
    }

    // Dimension rules
    if (t.kind === 'dimension') {
      if (!t.columns.some((c) => c.role === 'surrogate_key')) {
        push({ rule: 'dim-no-sk', severity: 'error', tableId: t.id, message: `Dimension "${t.name}" has no surrogate key.` });
      }
      if (!t.columns.some((c) => c.role === 'natural_key') && !t.dimension.isJunk) {
        push({ rule: 'dim-no-nk', severity: 'warning', tableId: t.id, message: `Dimension "${t.name}" has no natural key.` });
      }
      if (t.dimension.scdType === 2) {
        const missing = missingScd2Columns(t);
        if (missing.length > 0) {
          push({ rule: 'scd2-missing-meta', severity: 'error', tableId: t.id, message: `SCD2 dimension "${t.name}" is missing: ${missing.join(', ')}.` });
        }
      }
    }

    // Data Vault rules
    lintVaultTable(p, t, push);

    // 3NF: entities (and 3NF reference tables) need a primary key
    if ((t.kind === 'entity' || (t.kind === 'reference' && isThirdNormalForm(approach))) && primaryKeyColumns(t).length === 0) {
      push({ rule: 'entity-no-pk', severity: 'error', tableId: t.id, message: `${KIND_LABEL[t.kind]} "${t.name}" has no primary key (set a column's role to primary/surrogate key).` });
    }

    // One Big Table
    if (t.kind === 'wide' && !t.fact.grain.trim()) {
      push({ rule: 'wide-no-grain', severity: 'warning', tableId: t.id, message: `Wide table "${t.name}" has no grain statement.` });
    }

    if (t.physical.bigquery.clusterBy.length > 4) {
      push({ rule: 'bq-cluster-limit', severity: 'warning', tableId: t.id, message: `"${t.name}" has ${t.physical.bigquery.clusterBy.length} BigQuery clustering columns (max 4).` });
    }
  }

  // Relationship rules
  for (const r of p.relationships) {
    const from = findTable(p, r.fromTableId);
    const to = findTable(p, r.toTableId);
    const fromCol = findColumn(from, r.fromColumnId);
    const toCol = findColumn(to, r.toColumnId);
    if (!from || !to || !fromCol || !toCol) {
      push({ rule: 'rel-broken', severity: 'error', relationshipId: r.id, tableId: from?.id, message: 'Relationship references a table or column that no longer exists.' });
      continue;
    }
    if (!isKeyRole(toCol.role)) {
      push({ rule: 'rel-non-key-target', severity: 'error', relationshipId: r.id, tableId: to.id, columnId: toCol.id, message: `${from.name}.${fromCol.name} → ${to.name}.${toCol.name} points to a non-key column.` });
    }
    if (from.kind === 'fact' && to.kind === 'fact') {
      push({ rule: 'fact-to-fact', severity: 'warning', relationshipId: r.id, tableId: from.id, message: `Fact-to-fact relationship ${from.name} → ${to.name}; consider a shared conformed dimension instead.` });
    }
  }

  const order: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
  return issues.sort((a, b) => order[a.severity] - order[b.severity]);
}

/** Kinds whose name prefix is checked (staging, bridge, reference and entity are free-form). */
const PREFIX_LINT_KINDS = new Set<TableKind>(['fact', 'dimension', 'hub', 'link', 'satellite', 'pit', 'wide']);

type Push = (i: Omit<LintIssue, 'id'>) => void;

function lintVaultTable(p: Project, t: Table, push: Push): void {
  if (t.kind !== 'hub' && t.kind !== 'link' && t.kind !== 'satellite') return;
  const approach = p.settings.modelingApproach;
  const dv2 = approach === 'data_vault_2';
  const outgoing = p.relationships.filter((r) => r.fromTableId === t.id);
  const parentKinds = outgoing.map((r) => findTable(p, r.toTableId)?.kind);

  const missing = (['load_date', 'record_source'] as const).filter((role) => !t.columns.some((c) => c.role === role));
  if (missing.length > 0) {
    push({ rule: 'vault-missing-meta', severity: 'error', tableId: t.id, message: `${KIND_LABEL[t.kind]} "${t.name}" is missing a ${missing.join(' and a ')} column.` });
  }

  if (t.kind === 'hub' || t.kind === 'link') {
    const hasHash = t.columns.some((c) => c.role === 'hash_key');
    const hasSeq = t.columns.some((c) => c.role === 'surrogate_key');
    if (!hasHash && !hasSeq) {
      push({ rule: 'vault-no-key', severity: 'error', tableId: t.id, message: `${KIND_LABEL[t.kind]} "${t.name}" has no ${dv2 ? 'hash key' : 'surrogate (sequence) key'}.` });
    } else if (approach === 'data_vault_2' && !hasHash) {
      push({ rule: 'vault-key-style', severity: 'warning', tableId: t.id, message: `"${t.name}" uses a sequence key; Data Vault 2.0 uses a hash key so loads can run in parallel.` });
    } else if (approach === 'data_vault' && !hasSeq) {
      push({ rule: 'vault-key-style', severity: 'warning', tableId: t.id, message: `"${t.name}" uses a hash key; Data Vault 1.0 uses sequence surrogate keys (switch the project to Data Vault 2.0 for hash keys).` });
    }
  }

  if (t.kind === 'hub') {
    if (!t.columns.some((c) => c.role === 'business_key')) {
      push({ rule: 'vault-hub-no-bk', severity: 'error', tableId: t.id, message: `Hub "${t.name}" has no business key.` });
    }
    for (const r of outgoing) {
      push({ rule: 'vault-hub-fk', severity: 'error', tableId: t.id, relationshipId: r.id, message: `Hub "${t.name}" references another table; model relationships between hubs with a link.` });
    }
  }

  if (t.kind === 'link') {
    const parents = parentKinds.filter((k) => k === 'hub' || k === 'link').length;
    if (parents < 2) {
      push({ rule: 'vault-link-parents', severity: 'warning', tableId: t.id, message: `Link "${t.name}" connects ${parents} hub(s); a link should connect at least two.` });
    }
  }

  if (t.kind === 'satellite') {
    const parents = parentKinds.filter((k) => k === 'hub' || k === 'link').length;
    if (parents !== 1) {
      push({ rule: 'vault-sat-parent', severity: 'error', tableId: t.id, message: `Satellite "${t.name}" is attached to ${parents} hubs/links; it must belong to exactly one.` });
    }
    if (dv2 && !t.columns.some((c) => c.role === 'hashdiff')) {
      push({ rule: 'vault-sat-hashdiff', severity: 'warning', tableId: t.id, message: `Satellite "${t.name}" has no hashdiff column for change detection.` });
    }
  }
}

export function countBySeverity(issues: LintIssue[]): Record<Severity, number> {
  const out: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  for (const i of issues) out[i.severity]++;
  return out;
}
