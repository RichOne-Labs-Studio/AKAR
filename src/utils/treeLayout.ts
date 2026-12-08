import dagre from 'dagre';
import { NodeRelation, PerformanceNode } from '../types/models';

const NODE_WIDTH = 300;
const NODE_HEIGHT = 178;

/**
 * Menghitung tata letak otomatis berbasis DAG (Dagre) sehingga mendukung
 * pohon multi-anak maupun relasi crosscutting multi-induk secara rapi.
 */
export function computeAutoLayout(
  nodes: PerformanceNode[],
  relations: NodeRelation[],
  direction: 'TB' | 'LR' = 'TB'
): PerformanceNode[] {
  if (nodes.length === 0) return nodes;

  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({
    rankdir: direction,
    nodesep: 56,
    ranksep: 96,
    marginx: 40,
    marginy: 40,
  });

  // Sort nodes by level first so dagre preserves hierarchy cleanliness
  const sorted = [...nodes].sort((a, b) => a.level - b.level);
  for (const node of sorted) {
    g.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }

  for (const rel of relations) {
    if (
      nodes.some((n) => n.id === rel.sourceNodeId) &&
      nodes.some((n) => n.id === rel.targetNodeId)
    ) {
      g.setEdge(rel.sourceNodeId, rel.targetNodeId);
    }
  }

  dagre.layout(g);

  return nodes.map((node) => {
    const pos = g.node(node.id);
    if (!pos) return node;
    return {
      ...node,
      position: {
        x: Math.round(pos.x - NODE_WIDTH / 2),
        y: Math.round(pos.y - NODE_HEIGHT / 2),
      },
    };
  });
}

/**
 * Menentukan simpul mana yang tersembunyi karena salah satu induknya
 * di-collapse. Mendukung multi-parent: sebuah simpul baru tersembunyi bila
 * tidak memiliki jalur aktif dari root/induk yang terbuka, atau seluruh
 * induknya ter-collapse/tersembunyi.
 */
export function computeHiddenNodeIds(
  nodes: PerformanceNode[],
  relations: NodeRelation[]
): Set<string> {
  const hidden = new Set<string>();
  const collapsedSet = new Set(nodes.filter((n) => n.isCollapsed).map((n) => n.id));
  if (collapsedSet.size === 0) return hidden;

  const parentsMap = new Map<string, string[]>();
  for (const rel of relations) {
    const list = parentsMap.get(rel.targetNodeId) ?? [];
    list.push(rel.sourceNodeId);
    parentsMap.set(rel.targetNodeId, list);
  }

  // Iterative propagation to handle multi-level DAGs safely
  let changed = true;
  let guard = 0;
  while (changed && guard < 20) {
    changed = false;
    guard += 1;
    for (const node of nodes) {
      const parents = parentsMap.get(node.id) ?? [];
      if (parents.length === 0) continue;

      const allParentsCollapsedOrHidden = parents.every(
        (pid) => collapsedSet.has(pid) || hidden.has(pid)
      );

      if (allParentsCollapsedOrHidden && !hidden.has(node.id)) {
        hidden.add(node.id);
        changed = true;
      }
    }
  }

  return hidden;
}

/**
 * Tata letak Poster (gaya dokumen resmi JAPATI / DKP3):
 * - Level 1 s.d. Level 4 disusun berpusat secara horizontal dari atas ke bawah.
 * - Daun Level 5 di bawah satu induk Level 4 (atau Level 3) ditumpuk vertikal
 *   agar diagram besar tetap ringkas dan tidak melebar berlebihan.
 */
export function computePosterTreeLayout(
  nodes: PerformanceNode[],
  relations: NodeRelation[]
): PerformanceNode[] {
  if (nodes.length === 0) return nodes;

  const CARD_W = 290;
  const H_GAP = 36;
  const LEVEL_Y_STEP = 230;
  const L5_STACK_STEP = 195;

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const primaryChildren = new Map<string, string[]>();
  const hasPrimaryParent = new Set<string>();

  // Build spanning tree preferring hierarchical / contribution edges from lower level to higher level
  const sortedRels = [...relations].sort((a, b) => {
    const score = (t: string) =>
      t === 'hierarchical' ? 0 : t === 'contribution' ? 1 : 2;
    return score(a.relationType) - score(b.relationType);
  });

  for (const rel of sortedRels) {
    const src = nodeMap.get(rel.sourceNodeId);
    const tgt = nodeMap.get(rel.targetNodeId);
    if (!src || !tgt || src.id === tgt.id) continue;
    if (src.level >= tgt.level) continue;
    if (hasPrimaryParent.has(tgt.id)) continue;

    hasPrimaryParent.add(tgt.id);
    const list = primaryChildren.get(src.id) ?? [];
    list.push(tgt.id);
    primaryChildren.set(src.id, list);
  }

  const roots = nodes
    .filter((n) => !hasPrimaryParent.has(n.id))
    .sort((a, b) => a.level - b.level || a.position.x - b.position.x);

  const isVerticalLeafStack = (parentId: string): boolean => {
    const kids = primaryChildren.get(parentId) ?? [];
    if (kids.length < 2) return false;
    return kids.every((cid) => {
      const child = nodeMap.get(cid);
      const grandKids = primaryChildren.get(cid) ?? [];
      return child?.level === 5 && grandKids.length === 0;
    });
  };

  const widthMemo = new Map<string, number>();
  const measureWidth = (id: string, visiting = new Set<string>()): number => {
    if (widthMemo.has(id)) return widthMemo.get(id)!;
    if (visiting.has(id)) return CARD_W;
    visiting.add(id);

    const kids = primaryChildren.get(id) ?? [];
    let w = CARD_W;
    if (kids.length > 0) {
      if (isVerticalLeafStack(id)) {
        w = CARD_W + 28;
      } else {
        const sum = kids.reduce(
          (acc, cid) => acc + measureWidth(cid, visiting),
          0
        );
        w = Math.max(CARD_W, sum + H_GAP * (kids.length - 1));
      }
    }
    visiting.delete(id);
    widthMemo.set(id, w);
    return w;
  };

  const posMap = new Map<string, { x: number; y: number }>();

  const placeSubtree = (id: string, leftX: number, yOverride?: number) => {
    const node = nodeMap.get(id);
    if (!node || posMap.has(id)) return;
    const subW = measureWidth(id);
    const y = yOverride ?? 60 + (node.level - 1) * LEVEL_Y_STEP;
    const x = Math.round(leftX + (subW - CARD_W) / 2);
    posMap.set(id, { x, y });

    const kids = primaryChildren.get(id) ?? [];
    if (kids.length === 0) return;

    if (isVerticalLeafStack(id)) {
      let curY = y + LEVEL_Y_STEP;
      const stackX = Math.round(leftX + 24);
      for (const cid of kids) {
        const child = nodeMap.get(cid);
        const extraCc = (child?.externalCrossCuttingNotes?.length ?? 0) * 44;
        posMap.set(cid, { x: stackX, y: curY });
        curY += L5_STACK_STEP + extraCc;
      }
    } else {
      let cursorX = leftX;
      for (const cid of kids) {
        const kw = measureWidth(cid);
        placeSubtree(cid, cursorX);
        cursorX += kw + H_GAP;
      }
    }
  };

  let rootCursorX = 40;
  for (const r of roots) {
    const rw = measureWidth(r.id);
    placeSubtree(r.id, rootCursorX);
    rootCursorX += rw + H_GAP * 2;
  }

  return nodes.map((n) => ({
    ...n,
    position: posMap.get(n.id) ?? n.position,
  }));
}
