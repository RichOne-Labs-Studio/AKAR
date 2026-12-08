import { useEffect, useMemo } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react';
import {
  CheckCheck,
  LayoutGrid,
  Maximize2,
  Redo2,
  RotateCcw,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getLevelConfig } from '../../constants/defaultLevels';
import {
  GeneratedDraftNode,
  GeneratedDraftRelation,
  LevelConfig,
  PerformanceNode,
} from '../../types/models';
import {
  PerformanceFlowNode,
  PerformanceNodeCard,
} from '../tree/PerformanceNodeCard';
import { RelationEdge, RelationFlowEdge } from '../tree/RelationEdge';

interface DraftTreePreviewCanvasProps {
  draftNodes: GeneratedDraftNode[];
  draftRelations: GeneratedDraftRelation[];
  anchorParentNode?: PerformanceNode | null;
  levelConfigs: LevelConfig[];
  selectedNodeId: string | null;
  selectedRelationId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  onSelectNode: (nodeId: string) => void;
  onSelectRelation: (relationId: string) => void;
  onAcceptAll: () => void;
  onResetDecisions: () => void;
  onAutoLayout: () => void;
  onUndo: () => void;
  onRedo: () => void;
}

const nodeTypes = {
  performanceNode: PerformanceNodeCard,
};

const edgeTypes = {
  relationEdge: RelationEdge,
};

function DraftPreviewInner({
  draftNodes,
  draftRelations,
  anchorParentNode,
  levelConfigs,
  selectedNodeId,
  selectedRelationId,
  canUndo,
  canRedo,
  onSelectNode,
  onSelectRelation,
  onAcceptAll,
  onResetDecisions,
  onAutoLayout,
  onUndo,
  onRedo,
}: DraftTreePreviewCanvasProps) {
  const { fitView, zoomIn, zoomOut } = useReactFlow();

  // Include anchor parent node at top when previewing a branch generation so user sees context
  const combinedNodes = useMemo(() => {
    const list: Array<{ node: PerformanceNode; isAnchor: boolean; decision?: string }> = [];
    if (anchorParentNode && !draftNodes.some((d) => d.id === anchorParentNode.id)) {
      const minY = draftNodes.reduce((m, d) => Math.min(m, d.position.y), 240);
      const avgX =
        draftNodes.length > 0
          ? draftNodes.reduce((s, d) => s + d.position.x, 0) / draftNodes.length
          : 160;
      list.push({
        node: {
          ...anchorParentNode,
          position: { x: Math.round(avgX), y: Math.max(20, minY - 240) },
        },
        isAnchor: true,
      });
    }
    for (const dn of draftNodes) {
      list.push({ node: dn, isAnchor: false, decision: dn.draftDecision });
    }
    return list;
  }, [anchorParentNode, draftNodes]);

  const flowNodes: PerformanceFlowNode[] = useMemo(() => {
    const childCounts = new Map<string, number>();
    const parentCounts = new Map<string, number>();
    for (const r of draftRelations) {
      childCounts.set(r.sourceNodeId, (childCounts.get(r.sourceNodeId) ?? 0) + 1);
      parentCounts.set(r.targetNodeId, (parentCounts.get(r.targetNodeId) ?? 0) + 1);
    }

    return combinedNodes.map(({ node, isAnchor, decision }) => {
      const lvlCfg = getLevelConfig(levelConfigs, node.level);
      const draftNodeMatch = isAnchor
        ? undefined
        : draftNodes.find((d) => d.id === node.id);
      const validDetails =
        draftNodeMatch?.indicatorsDetail.filter(
          (i) => i.originStatus !== 'belum_tersedia'
        ) ?? [];
      const draftDetail = validDetails[0] ?? draftNodeMatch?.indicatorsDetail[0];
      const decisionSuffix =
        decision === 'diterima'
          ? ' [Diterima]'
          : decision === 'ditolak'
          ? ' [Ditolak]'
          : '';

      return {
        id: node.id,
        type: 'performanceNode',
        position: node.position,
        selected: node.id === selectedNodeId,
        data: {
          node: {
            ...node,
            levelType: isAnchor
              ? `${node.levelType} (Induk Cabang)`
              : `${node.levelType}${decisionSuffix}`,
          },
          levelConfig: lvlCfg,
          primaryIndicatorName: draftDetail?.name ?? '',
          primaryIndicatorUnit:
            draftDetail && draftDetail.unit !== 'BELUM TERSEDIA' ? draftDetail.unit : '',
          allIndicators: validDetails.map((ind) => ({
            name: ind.name,
            unit: ind.unit !== 'BELUM TERSEDIA' && ind.unit !== '-' ? ind.unit : '',
          })),
          displayStyle: 'solid_poster' as const,
          childCount: childCounts.get(node.id) ?? 0,
          parentCount: parentCounts.get(node.id) ?? 0,
          isHighlighted: node.id === selectedNodeId,
          isDimmed: decision === 'ditolak',
          onOpenDetail: (id) => {
            if (!isAnchor) onSelectNode(id);
          },
          onToggleCollapse: () => {},
          onDuplicateNode: () => {},
        },
      };
    });
  }, [combinedNodes, draftNodes, draftRelations, levelConfigs, selectedNodeId, onSelectNode]);

  const flowEdges: RelationFlowEdge[] = useMemo(() => {
    const nodeIdSet = new Set(combinedNodes.map((c) => c.node.id));
    return draftRelations
      .filter((r) => nodeIdSet.has(r.sourceNodeId) && nodeIdSet.has(r.targetNodeId))
      .map((rel) => ({
        id: rel.id,
        source: rel.sourceNodeId,
        target: rel.targetNodeId,
        type: 'relationEdge',
        selected: rel.id === selectedRelationId,
        style: rel.draftDecision === 'ditolak' ? { opacity: 0.25 } : undefined,
        data: {
          relation: rel,
          onSelectEdge: (r) => onSelectRelation(r.id),
        },
      }));
  }, [combinedNodes, draftRelations, selectedRelationId, onSelectRelation]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fitView({ padding: 0.18, duration: 250 });
    }, 60);
    return () => clearTimeout(timer);
  }, [draftNodes.length, draftRelations.length, fitView]);

  const acceptedCount = draftNodes.filter((n) => n.draftDecision === 'diterima').length;
  const rejectedCount = draftNodes.filter((n) => n.draftDecision === 'ditolak').length;

  return (
    <div className="flex flex-col h-full bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Preview Toolbar */}
      <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-slate-700 min-w-0">
          <span className="font-semibold text-slate-900 whitespace-nowrap">
            Pratinjau Rancangan Pohon
          </span>
          <span className="text-slate-300">·</span>
          <span className="font-mono tabular-nums text-slate-600 whitespace-nowrap">
            {draftNodes.length} simpul
          </span>
          <span className="text-slate-300">·</span>
          <span className="font-mono tabular-nums text-emerald-700 whitespace-nowrap">
            {acceptedCount} diterima
          </span>
          {rejectedCount > 0 && (
            <>
              <span className="text-slate-300">·</span>
              <span className="font-mono tabular-nums text-red-700 whitespace-nowrap">
                {rejectedCount} ditolak
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onAcceptAll}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap shrink-0"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Terima Semua</span>
          </button>
          <button
            type="button"
            onClick={onResetDecisions}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            title="Kembalikan status keputusan ke Menunggu"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={onAutoLayout}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Rapikan</span>
          </button>
          <div className="h-4 w-px bg-slate-200 mx-0.5" />
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
            title="Undo perubahan draft"
            aria-label="Undo"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
            title="Redo perubahan draft"
            aria-label="Redo"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => zoomIn()}
            className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            title="Perbesar"
            aria-label="Perbesar"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => zoomOut()}
            className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            title="Perkecil"
            aria-label="Perkecil"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fitView({ padding: 0.18, duration: 250 })}
            className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            title="Sesuaikan Tampilan"
            aria-label="Fit View"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive React Flow Canvas */}
      <div className="flex-1 min-h-[480px] relative">
        <ReactFlow
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodeClick={(_e, node) => {
            if (draftNodes.some((d) => d.id === node.id)) {
              onSelectNode(node.id);
            }
          }}
          onEdgeClick={(_e, edge) => onSelectRelation(edge.id)}
          fitView
          minZoom={0.2}
          maxZoom={1.6}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={18} size={1} color="#CBD5E1" />
          <Controls showInteractive={false} />
          <MiniMap
            pannable
            zoomable
            nodeColor={(n) => {
              const found = draftNodes.find((d) => d.id === n.id);
              if (!found) return '#0F2547';
              if (found.draftDecision === 'ditolak') return '#CBD5E1';
              return getLevelConfig(levelConfigs, found.level).color;
            }}
          />
        </ReactFlow>
      </div>
    </div>
  );
}

export function DraftTreePreviewCanvas(props: DraftTreePreviewCanvasProps) {
  return (
    <ReactFlowProvider>
      <DraftPreviewInner {...props} />
    </ReactFlowProvider>
  );
}
