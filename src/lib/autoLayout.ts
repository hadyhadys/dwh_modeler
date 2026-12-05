/**
 * Auto layout with dagre.
 *
 * Kimball: staging → dimensions (left) → facts (center) → dimensions (right).
 * Half of the dimensions are linked "into" the facts and half "out of" them so
 * dagre ranks them on either side, which keeps facts in the middle.
 *
 * Other approaches: referenced tables on the left, referencing tables to their
 * right (hubs → links/satellites, parent entities → child entities).
 */
import dagre from 'dagre';
import type { Position, Project } from '../domain/types.ts';

export const NODE_WIDTH = 260;
export const nodeHeight = (columnCount: number) => 58 + columnCount * 24;

export function autoLayout(p: Project): Record<string, Position> {
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: 'LR', nodesep: 40, ranksep: 120, marginx: 20, marginy: 20 });
  g.setDefaultEdgeLabel(() => ({}));

  for (const t of p.tables) g.setNode(t.id, { width: NODE_WIDTH, height: nodeHeight(t.columns.length) });

  const kind = new Map(p.tables.map((t) => [t.id, t.kind]));
  const kimball = p.settings.modelingApproach === 'kimball';
  // Decide side for each dimension: alternate by order of first reference.
  const side = new Map<string, 'left' | 'right'>();
  let flip = false;
  for (const r of p.relationships) {
    const toKind = kind.get(r.toTableId);
    if (toKind !== 'fact' && !side.has(r.toTableId) && kind.get(r.fromTableId) === 'fact') {
      side.set(r.toTableId, flip ? 'right' : 'left');
      flip = !flip;
    }
  }
  const seen = new Set<string>();
  for (const r of p.relationships) {
    const key = `${r.fromTableId}->${r.toTableId}`;
    if (seen.has(key) || !g.hasNode(r.fromTableId) || !g.hasNode(r.toTableId)) continue;
    seen.add(key);
    if (!kimball || side.get(r.toTableId) === 'left') g.setEdge(r.toTableId, r.fromTableId);
    else g.setEdge(r.fromTableId, r.toTableId);
  }
  // Staging feeds dims/facts: keep it on the far left via weak edges to facts.
  const facts = p.tables.filter((t) => t.kind === 'fact');
  for (const s of p.tables.filter((t) => t.kind === 'staging')) {
    if (facts[0] && !g.inEdges(s.id)?.length && !g.outEdges(s.id)?.length) g.setEdge(s.id, facts[0].id, { weight: 0, minlen: 2 });
  }

  dagre.layout(g);
  const out: Record<string, Position> = {};
  for (const t of p.tables) {
    const n = g.node(t.id);
    if (n) out[t.id] = { x: Math.round(n.x - NODE_WIDTH / 2), y: Math.round(n.y - nodeHeight(t.columns.length) / 2) };
  }
  return out;
}
