/**
 * Model validation rules. Pure function: Project -> LintIssue[].
 */
import type { Project, Table } from './types.ts';
import { findColumn, findTable, isKeyRole, isSnakeCase, prefixFor } from './model.ts';
import { missingScd2Columns } from './kimball.ts';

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
    if ((t.kind === 'fact' || t.kind === 'dimension') && prefix && !t.name.startsWith(prefix)) {
      push({ rule: 'naming-prefix', severity: 'warning', tableId: t.id, message: `${t.kind === 'fact' ? 'Fact' : 'Dimension'} "${t.name}" should start with "${prefix}".` });
    }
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

export function countBySeverity(issues: LintIssue[]): Record<Severity, number> {
  const out: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  for (const i of issues) out[i.severity]++;
  return out;
}
