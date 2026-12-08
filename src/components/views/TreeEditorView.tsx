import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Connection,
  Controls,
  MiniMap,
  OnNodesChange,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react';
import {
  ChevronsDownUp,
  ChevronsUpDown,
  Download,
  GitBranch,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Plus,
  Redo2,
  Save,
  Search,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getLevelConfig } from '../../constants/defaultLevels';
import {
  AnnualTarget,
  Indicator,
  NodeRelation,
  PerformanceLevelNumber,
  PerformanceNode,
  ProjectBundle,
  RelationType,
} from '../../types/models';
import {
  resolveNodeIndicatorRows,
  resolveNodeNomenclature,
} from '../../utils/cascadingMapper';
import {
  exportFlowViewportToPng,
  exportProjectToExcel,
  exportProjectToPdf,
  exportProjectToPosterPdf,
} from '../../utils/exportTools';
import {
  computeAutoLayout,
  computeHiddenNodeIds,
  computePosterTreeLayout,
} from '../../utils/treeLayout';
import { ConfirmModal } from '../common/ConfirmModal';
import { NodeDetailPanel } from '../tree/NodeDetailPanel';
import {
  PerformanceFlowNode,
  PerformanceNodeCard,
  PerformanceNodeFlowData,
} from '../tree/PerformanceNodeCard';
import { RelationEdge, RelationFlowEdge } from '../tree/RelationEdge';

interface TreeEditorViewProps {
  bundle: ProjectBundle | null;
  focusedNodeId?: string | null;
  onClearFocusedNode?: () => void;
  onSaveBundle: (bundle: ProjectBundle) => Promise<void>;
  onNotify: (
    type: 'success' | 'error' | 'warning' | 'info',
    title: string,
    message?: string
  ) => void;
}

interface TreeSnapshot {
  nodes: PerformanceNode[];
  relations: NodeRelation[];
}

const nodeTypes = {
  performanceNode: PerformanceNodeCard,
};

const edgeTypes = {
  relationEdge: RelationEdge,
};

function TreeEditorCanvas({
  bundle,
  focusedNodeId,
  onClearFocusedNode,
  onSaveBundle,
  onNotify,
}: TreeEditorViewProps) {
  const { fitView, zoomIn, zoomOut, setCenter } = useReactFlow();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const flowWrapperRef = useRef<HTMLDivElement | null>(null);

  const [nodesState, setNodesState] = useState<PerformanceNode[]>(bundle?.nodes ?? []);
  const [relationsState, setRelationsState] = useState<NodeRelation[]>(
    bundle?.relations ?? []
  );
  const [indicatorsState, setIndicatorsState] = useState<Indicator[]>(
    bundle?.indicators ?? []
  );
  const [targetsState, setTargetsState] = useState<AnnualTarget[]>(
    bundle?.targets ?? []
  );

  // Undo/Redo stacks
  const [historyPast, setHistoryPast] = useState<TreeSnapshot[]>([]);
  const [historyFuture, setHistoryFuture] = useState<TreeSnapshot[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [saving, setSaving] = useState(false);

  // Selection, search, filter, fullscreen
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<PerformanceLevelNumber | 'all'>('all');
  const [cardDisplayStyle, setCardDisplayStyle] = useState<
    'modern' | 'solid_poster' | 'solid_cascading'
  >(bundle?.project.cardDisplayStyle ?? 'solid_poster');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  // Modals: Add Node, New Connection, Edit/Delete Edge, Delete Node Confirm
  const [addNodeOpen, setAddNodeOpen] = useState(false);
  const [newNodeLevel, setNewNodeLevel] = useState<PerformanceLevelNumber>(3);
  const [newNodeTitle, setNewNodeTitle] = useState('');
  const [newNodeResp, setNewNodeResp] = useState('');
  const [newNodeParentId, setNewNodeParentId] = useState('');
  const [newNodeRelType, setNewNodeRelType] = useState<RelationType>('hierarchical');

  const [pendingConnection, setPendingConnection] = useState<{
    source: string;
    target: string;
  } | null>(null);
  const [connRelType, setConnRelType] = useState<RelationType>('hierarchical');
  const [connExplanation, setConnExplanation] = useState('');

  const [editingRelation, setEditingRelation] = useState<NodeRelation | null>(null);
  const [editRelType, setEditRelType] = useState<RelationType>('hierarchical');
  const [editRelExplanation, setEditRelExplanation] = useState('');

  const [deleteNodeTarget, setDeleteNodeTarget] = useState<PerformanceNode | null>(
    null
  );

  // Sync local state when active project changes
  const activeProjectId = bundle?.project.id ?? null;
  useEffect(() => {
    if (!bundle) {
      setNodesState([]);
      setRelationsState([]);
      setIndicatorsState([]);
      setTargetsState([]);
      setSelectedNodeId(null);
      return;
    }
    setNodesState(bundle.nodes);
    setRelationsState(bundle.relations);
    setIndicatorsState(bundle.indicators);
    setTargetsState(bundle.targets);
    setCardDisplayStyle(bundle.project.cardDisplayStyle ?? 'solid_poster');
    setHistoryPast([]);
    setHistoryFuture([]);
    setHasUnsavedChanges(false);
    setSelectedNodeId(null);
    const timer = setTimeout(() => {
      fitView({ padding: 0.16, duration: 250 });
    }, 80);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProjectId]);

  // Handle focus jump from Validation or Cascading
  useEffect(() => {
    if (!focusedNodeId) return;
    const target = nodesState.find((n) => n.id === focusedNodeId);
    if (target) {
      setSelectedNodeId(target.id);
      setCenter(target.position.x + 150, target.position.y + 90, {
        zoom: 1,
        duration: 300,
      });
    }
    onClearFocusedNode?.();
  }, [focusedNodeId, nodesState, setCenter, onClearFocusedNode]);

  const pushHistory = useCallback(
    (prevNodes: PerformanceNode[], prevRelations: NodeRelation[]) => {
      setHistoryPast((past) => [
        ...past.slice(-39),
        { nodes: prevNodes, relations: prevRelations },
      ]);
      setHistoryFuture([]);
      setHasUnsavedChanges(true);
    },
    []
  );

  const handleUndo = () => {
    if (historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1];
    setHistoryFuture((future) => [
      { nodes: nodesState, relations: relationsState },
      ...future,
    ]);
    setHistoryPast((past) => past.slice(0, -1));
    setNodesState(previous.nodes);
    setRelationsState(previous.relations);
    setHasUnsavedChanges(true);
  };

  const handleRedo = () => {
    if (historyFuture.length === 0) return;
    const next = historyFuture[0];
    setHistoryPast((past) => [
      ...past,
      { nodes: nodesState, relations: relationsState },
    ]);
    setHistoryFuture((future) => future.slice(1));
    setNodesState(next.nodes);
    setRelationsState(next.relations);
    setHasUnsavedChanges(true);
  };

  const handlePersistChanges = async () => {
    if (!bundle) return;
    setSaving(true);
    try {
      await onSaveBundle({
        ...bundle,
        project: {
          ...bundle.project,
          cardDisplayStyle,
        },
        nodes: nodesState,
        relations: relationsState,
        indicators: indicatorsState,
        targets: targetsState,
      });
      setHasUnsavedChanges(false);
      onNotify(
        'success',
        'Perubahan Pohon Kinerja tersimpan',
        `${nodesState.length} simpul dan ${relationsState.length} relasi disimpan ke penyimpanan lokal.`
      );
    } catch (err) {
      onNotify(
        'error',
        'Gagal menyimpan perubahan',
        err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAutoLayout = () => {
    pushHistory(nodesState, relationsState);
    const laidOut = computeAutoLayout(nodesState, relationsState, 'TB');
    setNodesState(laidOut);
    setTimeout(() => fitView({ padding: 0.16, duration: 300 }), 50);
    onNotify('info', 'Tata letak pohon dirapikan otomatis');
  };

  const handlePosterLayout = () => {
    pushHistory(nodesState, relationsState);
    const laidOut = computePosterTreeLayout(nodesState, relationsState);
    setNodesState(laidOut);
    setTimeout(() => fitView({ padding: 0.14, duration: 300 }), 50);
    onNotify('info', 'Tata letak Poster (Level 5 bertumpuk vertikal) diterapkan');
  };

  const handleToggleCollapse = useCallback((nodeId: string) => {
    setNodesState((prev) =>
      prev.map((n) => (n.id === nodeId ? { ...n, isCollapsed: !n.isCollapsed } : n))
    );
    setHasUnsavedChanges(true);
  }, []);

  const handleExpandAll = () => {
    setNodesState((prev) => prev.map((n) => ({ ...n, isCollapsed: false })));
    setTimeout(() => fitView({ padding: 0.16, duration: 250 }), 50);
  };

  const handleCollapseBranches = () => {
    const parentIds = new Set(relationsState.map((r) => r.sourceNodeId));
    setNodesState((prev) =>
      prev.map((n) =>
        n.level >= 2 && parentIds.has(n.id) ? { ...n, isCollapsed: true } : n
      )
    );
    setTimeout(() => fitView({ padding: 0.16, duration: 250 }), 50);
  };

  const handleDuplicateNode = useCallback(
    (nodeId: string) => {
      const source = nodesState.find((n) => n.id === nodeId);
      if (!source || !bundle) return;
      pushHistory(nodesState, relationsState);
      const now = new Date().toISOString();
      const copyNode: PerformanceNode = {
        ...source,
        id: `node-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        title: `${source.title} (Salinan)`,
        position: {
          x: source.position.x + 40,
          y: source.position.y + 40,
        },
        isCollapsed: false,
        createdAt: now,
        updatedAt: now,
      };
      setNodesState((prev) => [...prev, copyNode]);
      setSelectedNodeId(copyNode.id);
      onNotify('success', 'Simpul berhasil diduplikasi');
    },
    [nodesState, relationsState, bundle, pushHistory, onNotify]
  );

  const handleDeleteNodeConfirmed = async () => {
    if (!deleteNodeTarget) return;
    pushHistory(nodesState, relationsState);
    const idToRemove = deleteNodeTarget.id;
    setNodesState((prev) => prev.filter((n) => n.id !== idToRemove));
    setRelationsState((prev) =>
      prev.filter((r) => r.sourceNodeId !== idToRemove && r.targetNodeId !== idToRemove)
    );
    setTargetsState((prev) => prev.filter((t) => t.nodeId !== idToRemove));
    if (selectedNodeId === idToRemove) setSelectedNodeId(null);
    setDeleteNodeTarget(null);
    onNotify('success', 'Simpul berhasil dihapus', 'Klik Simpan Perubahan untuk menyimpan permanen.');
  };

  const handleAddNodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle || !newNodeTitle.trim()) return;
    pushHistory(nodesState, relationsState);
    const now = new Date().toISOString();
    const cfg = getLevelConfig(bundle.project.levelConfigs, newNodeLevel);
    const parentNode = nodesState.find((n) => n.id === newNodeParentId);

    const newNode: PerformanceNode = {
      id: `node-${Date.now()}`,
      projectId: bundle.project.id,
      level: newNodeLevel,
      levelType: cfg.outcomeCategory,
      title: newNodeTitle.trim(),
      description: '',
      responsible: newNodeResp.trim(),
      indicatorIds: [],
      targetIds: [],
      sourceReferences: [],
      position: parentNode
        ? { x: parentNode.position.x + 30, y: parentNode.position.y + 220 }
        : { x: 240 + (nodesState.length % 4) * 80, y: (newNodeLevel - 1) * 200 + 40 },
      analysisNotes: '',
      verificationStatus: 'draft',
      createdAt: now,
      updatedAt: now,
    };

    const nextNodes = [...nodesState, newNode];
    let nextRelations = relationsState;
    if (parentNode) {
      const newRel: NodeRelation = {
        id: `rel-${Date.now()}`,
        projectId: bundle.project.id,
        sourceNodeId: parentNode.id,
        targetNodeId: newNode.id,
        relationType: newNodeRelType,
        explanation:
          newNodeRelType === 'crosscutting'
            ? 'Kontribusi lintas bidang terhadap simpul induk.'
            : 'Penjabaran langsung dari simpul induk.',
        createdAt: now,
        updatedAt: now,
      };
      nextRelations = [...relationsState, newRel];
    }

    setNodesState(nextNodes);
    setRelationsState(nextRelations);
    setSelectedNodeId(newNode.id);
    setAddNodeOpen(false);
    setNewNodeTitle('');
    setNewNodeResp('');
    setNewNodeParentId('');
    setTimeout(() => {
      setCenter(newNode.position.x + 150, newNode.position.y + 90, {
        zoom: 0.95,
        duration: 250,
      });
    }, 60);
    onNotify('success', 'Simpul baru ditambahkan');
  };

  const onNodesChange: OnNodesChange<PerformanceFlowNode> = useCallback((changes) => {
    setNodesState((prev) => {
      let updated = prev;
      let mutated = false;
      for (const ch of changes) {
        if (ch.type === 'position' && ch.position) {
          mutated = true;
          updated = updated.map((n) =>
            n.id === ch.id ? { ...n, position: ch.position! } : n
          );
        }
      }
      if (mutated) setHasUnsavedChanges(true);
      return updated;
    });
  }, []);

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      if (connection.source === connection.target) {
        onNotify('warning', 'Simpul tidak dapat dihubungkan ke dirinya sendiri');
        return;
      }
      const duplicate = relationsState.some(
        (r) =>
          r.sourceNodeId === connection.source && r.targetNodeId === connection.target
      );
      if (duplicate) {
        onNotify('info', 'Hubungan antara kedua simpul tersebut sudah ada');
        return;
      }
      const srcNode = nodesState.find((n) => n.id === connection.source);
      const tgtNode = nodesState.find((n) => n.id === connection.target);
      const existingParentsCount = relationsState.filter(
        (r) => r.targetNodeId === connection.target
      ).length;

      const defaultType: RelationType =
        existingParentsCount > 0 || (srcNode && tgtNode && tgtNode.level - srcNode.level > 1)
          ? 'crosscutting'
          : 'hierarchical';

      setPendingConnection({ source: connection.source, target: connection.target });
      setConnRelType(defaultType);
      setConnExplanation('');
    },
    [relationsState, nodesState, onNotify]
  );

  const handleConfirmConnection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingConnection || !bundle) return;
    pushHistory(nodesState, relationsState);
    const now = new Date().toISOString();
    const newRel: NodeRelation = {
      id: `rel-${Date.now()}`,
      projectId: bundle.project.id,
      sourceNodeId: pendingConnection.source,
      targetNodeId: pendingConnection.target,
      relationType: connRelType,
      explanation: connExplanation.trim(),
      createdAt: now,
      updatedAt: now,
    };
    setRelationsState((prev) => [...prev, newRel]);
    setPendingConnection(null);
    onNotify('success', 'Relasi antar-simpul berhasil ditambahkan');
  };

  const handleSelectEdge = useCallback((rel: NodeRelation) => {
    setEditingRelation(rel);
    setEditRelType(rel.relationType);
    setEditRelExplanation(rel.explanation);
  }, []);

  const handleSaveRelationEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRelation) return;
    pushHistory(nodesState, relationsState);
    const now = new Date().toISOString();
    setRelationsState((prev) =>
      prev.map((r) =>
        r.id === editingRelation.id
          ? {
              ...r,
              relationType: editRelType,
              explanation: editRelExplanation.trim(),
              updatedAt: now,
            }
          : r
      )
    );
    setEditingRelation(null);
    onNotify('success', 'Detail relasi diperbarui');
  };

  const handleDeleteRelation = () => {
    if (!editingRelation) return;
    pushHistory(nodesState, relationsState);
    setRelationsState((prev) => prev.filter((r) => r.id !== editingRelation.id));
    setEditingRelation(null);
    onNotify('success', 'Hubungan antar-simpul dihapus');
  };

  // Visibility & search filtering
  const hiddenNodeIds = useMemo(
    () => computeHiddenNodeIds(nodesState, relationsState),
    [nodesState, relationsState]
  );

  const flowNodes: PerformanceFlowNode[] = useMemo(() => {
    if (!bundle) return [];
    const q = searchQuery.trim().toLowerCase();

    return nodesState
      .filter((n) => !hiddenNodeIds.has(n.id))
      .map((node) => {
        const cfg = getLevelConfig(bundle.project.levelConfigs, node.level);
        const nodeInds = indicatorsState.filter((i) => node.indicatorIds.includes(i.id));
        const primaryInd = nodeInds[0];
        const resolvedIndicators = resolveNodeIndicatorRows(
          node,
          indicatorsState,
          targetsState,
          bundle.project.startYear
        );
        const resolvedNom = resolveNodeNomenclature(node, bundle.cascading);
        const childCount = relationsState.filter(
          (r) => r.sourceNodeId === node.id
        ).length;
        const parentCount = relationsState.filter(
          (r) => r.targetNodeId === node.id
        ).length;

        const matchesSearch =
          q.length > 0 &&
          (node.title.toLowerCase().includes(q) ||
            node.responsible.toLowerCase().includes(q) ||
            resolvedNom.toLowerCase().includes(q) ||
            nodeInds.some((i) => i.name.toLowerCase().includes(q)));

        const matchesLevel = levelFilter === 'all' || node.level === levelFilter;
        const isDimmed = (q.length > 0 && !matchesSearch) || !matchesLevel;

        return {
          id: node.id,
          type: 'performanceNode',
          position: node.position,
          selected: node.id === selectedNodeId,
          data: {
            node,
            levelConfig: cfg,
            primaryIndicatorName: primaryInd?.name ?? '',
            primaryIndicatorUnit: primaryInd?.unit ?? '',
            allIndicators: resolvedIndicators,
            nomenclatureName: resolvedNom,
            displayStyle: cardDisplayStyle,
            childCount,
            parentCount,
            isHighlighted: matchesSearch,
            isDimmed,
            onOpenDetail: (id) => setSelectedNodeId(id),
            onToggleCollapse: handleToggleCollapse,
            onDuplicateNode: handleDuplicateNode,
          },
        };
      });
  }, [
    bundle,
    nodesState,
    relationsState,
    indicatorsState,
    hiddenNodeIds,
    searchQuery,
    levelFilter,
    cardDisplayStyle,
    selectedNodeId,
    handleToggleCollapse,
    handleDuplicateNode,
  ]);

  const flowEdges: RelationFlowEdge[] = useMemo(() => {
    return relationsState
      .filter(
        (r) =>
          !hiddenNodeIds.has(r.sourceNodeId) && !hiddenNodeIds.has(r.targetNodeId)
      )
      .map((rel) => ({
        id: rel.id,
        source: rel.sourceNodeId,
        target: rel.targetNodeId,
        type: 'relationEdge',
        data: {
          relation: rel,
          onSelectEdge: handleSelectEdge,
        },
      }));
  }, [relationsState, hiddenNodeIds, handleSelectEdge]);

  const selectedNode = useMemo(
    () => nodesState.find((n) => n.id === selectedNodeId) ?? null,
    [nodesState, selectedNodeId]
  );

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      } else {
        setIsFullscreen((v) => !v);
      }
    } catch {
      setIsFullscreen((v) => !v);
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  if (!bundle) {
    return (
      <div className="p-10 text-center max-w-lg mx-auto mt-10 bg-white border border-slate-200 rounded-xl">
        <p className="text-base font-bold text-slate-900">Belum ada proyek aktif</p>
        <p className="text-xs text-slate-500 mt-1">
          Buat atau pilih proyek di menu Proyek Perencanaan untuk mulai menyusun Pohon Kinerja.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`flex flex-col bg-slate-50 ${
        isFullscreen ? 'fixed inset-0 z-50 h-screen w-screen' : 'h-[calc(100vh-4rem)]'
      }`}
    >
      {/* Editor Toolbar */}
      <div className="bg-white border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        {/* Left group: Node actions + Undo/Redo + Layout + Save */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAddNodeOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Simpul</span>
          </button>

          <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden bg-white">
            <button
              type="button"
              onClick={handleUndo}
              disabled={historyPast.length === 0}
              className="p-1.5 text-slate-700 hover:bg-slate-100 disabled:opacity-35"
              title="Undo"
              aria-label="Undo"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={historyFuture.length === 0}
              className="p-1.5 text-slate-700 hover:bg-slate-100 border-l border-slate-200 disabled:opacity-35"
              title="Redo"
              aria-label="Redo"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleAutoLayout}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            title="Rapikan tata letak pohon secara otomatis"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Auto Layout</span>
          </button>

          <button
            type="button"
            onClick={handlePosterLayout}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            title="Susun tata letak gaya Poster (Level 5 bertumpuk vertikal)"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Layout Poster</span>
          </button>

          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setCardDisplayStyle('solid_poster');
                setHasUnsavedChanges(true);
              }}
              className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                cardDisplayStyle === 'solid_poster'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pohon Kinerja
            </button>
            <button
              type="button"
              onClick={() => {
                setCardDisplayStyle('solid_cascading');
                setHasUnsavedChanges(true);
              }}
              className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                cardDisplayStyle === 'solid_cascading'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Cascading
            </button>
            <button
              type="button"
              onClick={() => {
                setCardDisplayStyle('modern');
                setHasUnsavedChanges(true);
              }}
              className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                cardDisplayStyle === 'modern'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Modern
            </button>
          </div>

          <div className="hidden sm:flex items-center border border-slate-200 rounded-lg overflow-hidden bg-white">
            <button
              type="button"
              onClick={handleExpandAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
              title="Buka semua cabang"
            >
              <ChevronsUpDown className="w-3.5 h-3.5" />
              <span>Expand</span>
            </button>
            <button
              type="button"
              onClick={handleCollapseBranches}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50 border-l border-slate-200"
              title="Lipat cabang Level 2 ke bawah"
            >
              <ChevronsDownUp className="w-3.5 h-3.5" />
              <span>Collapse</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handlePersistChanges}
            disabled={saving}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              hasUnsavedChanges
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Menyimpan...' : hasUnsavedChanges ? 'Simpan Perubahan*' : 'Tersimpan'}</span>
          </button>
        </div>

        {/* Right group: Search, Level Filter, Zoom, Fullscreen, Export */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari simpul / indikator..."
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg w-44 focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
            />
          </div>

          {/* Level Segmented Filter */}
          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setLevelFilter('all')}
              className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                levelFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua
            </button>
            {([1, 2, 3, 4, 5] as PerformanceLevelNumber[]).map((lvl) => {
              const cfg = getLevelConfig(bundle.project.levelConfigs, lvl);
              const active = levelFilter === lvl;
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setLevelFilter(active ? 'all' : lvl)}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-xs shrink-0"
                    style={{ backgroundColor: cfg.color }}
                  />
                  <span>L{lvl}</span>
                </button>
              );
            })}
          </div>

          {/* Zoom Quick Controls */}
          <div className="hidden md:flex items-center border border-slate-200 rounded-lg overflow-hidden bg-white">
            <button
              type="button"
              onClick={() => zoomIn()}
              className="p-1.5 text-slate-700 hover:bg-slate-100"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => zoomOut()}
              className="p-1.5 text-slate-700 hover:bg-slate-100 border-l border-slate-200"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Export Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setExportMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>
            {exportMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-64 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-40 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    exportProjectToPosterPdf(
                      {
                        ...bundle,
                        nodes: nodesState,
                        relations: relationsState,
                        indicators: indicatorsState,
                        targets: targetsState,
                      },
                      'pohon_kinerja'
                    );
                    onNotify(
                      'success',
                      'PDF Poster Pohon Kinerja (1 Hal.) diunduh',
                      'Format kotak penuh dengan tumpukan Level 5, Cross Cut, dan blok tanda tangan.'
                    );
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 font-semibold text-[#0F2547]"
                >
                  PDF Poster Pohon Kinerja (1 Hal.)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    exportProjectToPosterPdf(
                      {
                        ...bundle,
                        nodes: nodesState,
                        relations: relationsState,
                        indicators: indicatorsState,
                        targets: targetsState,
                      },
                      'cascading'
                    );
                    onNotify(
                      'success',
                      'PDF Poster Cascading (1 Hal.) diunduh',
                      'Menampilkan Sasaran, Indikator, Program/Kegiatan/Sub Kegiatan, Pengampu & Cross Cut.'
                    );
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 font-semibold text-emerald-700"
                >
                  PDF Poster Cascading (1 Hal.)
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setExportMenuOpen(false);
                    if (!flowWrapperRef.current) return;
                    try {
                      fitView({ padding: 0.12, duration: 150 });
                      await new Promise((r) => setTimeout(r, 220));
                      await exportFlowViewportToPng(
                        flowWrapperRef.current,
                        bundle.project.name
                      );
                      onNotify('success', 'PNG resolusi tinggi berhasil diunduh');
                    } catch {
                      onNotify('error', 'Gagal mengekspor PNG diagram');
                    }
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 text-slate-800"
                >
                  Diagram PNG Resolusi Tinggi
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    exportProjectToPdf(
                      {
                        ...bundle,
                        nodes: nodesState,
                        relations: relationsState,
                        indicators: indicatorsState,
                        targets: targetsState,
                      },
                      'a3'
                    );
                    onNotify('success', 'PDF ukuran A3 Landscape diunduh');
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 text-slate-800"
                >
                  PDF A3 Landscape + Lampiran
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    exportProjectToPdf(
                      {
                        ...bundle,
                        nodes: nodesState,
                        relations: relationsState,
                        indicators: indicatorsState,
                        targets: targetsState,
                      },
                      'a4'
                    );
                    onNotify('success', 'PDF ukuran A4 Landscape diunduh');
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 text-slate-800"
                >
                  PDF A4 Landscape
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    exportProjectToExcel({
                      ...bundle,
                      nodes: nodesState,
                      relations: relationsState,
                      indicators: indicatorsState,
                      targets: targetsState,
                    });
                    onNotify('success', 'Workbook Excel berhasil diunduh');
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-50 text-slate-800"
                >
                  Spreadsheet Excel (.xlsx)
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1.5 text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            title={isFullscreen ? 'Keluar Layar Penuh' : 'Layar Penuh'}
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>



      {/* Main Split: React Flow Canvas + Right Node Detail Panel */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        <div ref={flowWrapperRef} className="flex-1 h-full relative">
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChange}
            onNodeDragStart={() => {
              pushHistory(nodesState, relationsState);
            }}
            onConnect={onConnect}
            onNodeClick={(_, node) => setSelectedNodeId(node.id)}
            onPaneClick={() => setExportMenuOpen(false)}
            fitView
            minZoom={0.2}
            maxZoom={2}
            deleteKeyCode={null}
          >
            <Background variant={BackgroundVariant.Dots} gap={18} size={1} color="#cbd5e1" />
            <Controls position="bottom-left" />
            <MiniMap
              position="bottom-right"
              nodeColor={(n) => {
                const perf = (n.data as PerformanceNodeFlowData | undefined)?.node;
                if (!perf) return '#94a3b8';
                return getLevelConfig(bundle.project.levelConfigs, perf.level).color;
              }}
              maskColor="rgba(15, 23, 42, 0.08)"
            />
          </ReactFlow>

          {/* Compact Legend Overlay */}
          <div
            data-export-ignore="true"
            className="hidden xl:flex items-center gap-3 absolute top-3 left-3 bg-white/95 backdrop-blur border border-slate-200 rounded-lg px-3 py-1.5 text-[11px] text-slate-700 shadow-xs pointer-events-none"
          >
            {bundle.project.levelConfigs.map((cfg) => (
              <div key={cfg.level} className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-xs border border-black/10"
                  style={{ backgroundColor: cfg.color }}
                />
                <span>
                  L{cfg.level}: {cfg.outcomeCategory}
                </span>
              </div>
            ))}
            <span className="text-slate-300">|</span>
            <span className="text-amber-700 font-medium">--- Crosscutting</span>
          </div>
        </div>

        {/* Right Detail Panel */}
        {selectedNode && (
          <NodeDetailPanel
            node={selectedNode}
            levelConfigs={bundle.project.levelConfigs}
            projectStartYear={bundle.project.startYear}
            projectEndYear={bundle.project.endYear}
            indicators={indicatorsState}
            targets={targetsState}
            responsibles={bundle.responsibles}
            sourceDocuments={bundle.project.sourceDocuments}
            onClose={() => setSelectedNodeId(null)}
            onDuplicateNode={handleDuplicateNode}
            onRequestDeleteNode={(node) => setDeleteNodeTarget(node)}
            onSaveDetail={async ({
              node: updatedNode,
              updatedPrimaryIndicator,
              newIndicator,
              nodeTargets,
            }) => {
              pushHistory(nodesState, relationsState);
              const nextNodes = nodesState.map((n) =>
                n.id === updatedNode.id ? updatedNode : n
              );
              let nextInds = indicatorsState;
              if (newIndicator) {
                nextInds = [...indicatorsState, newIndicator];
              } else if (updatedPrimaryIndicator) {
                nextInds = indicatorsState.map((i) =>
                  i.id === updatedPrimaryIndicator.id ? updatedPrimaryIndicator : i
                );
              }
              const nextTargets = [
                ...targetsState.filter((t) => t.nodeId !== updatedNode.id),
                ...nodeTargets,
              ];

              setNodesState(nextNodes);
              setIndicatorsState(nextInds);
              setTargetsState(nextTargets);

              await onSaveBundle({
                ...bundle,
                nodes: nextNodes,
                relations: relationsState,
                indicators: nextInds,
                targets: nextTargets,
              });
              setHasUnsavedChanges(false);
              onNotify('success', 'Detail simpul berhasil diperbarui dan disimpan');
            }}
          />
        )}
      </div>

      {/* Add Node Modal */}
      {addNodeOpen && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Tambah Simpul Kinerja</h3>
              <button
                type="button"
                onClick={() => setAddNodeOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddNodeSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Level Kinerja
                </label>
                <select
                  value={newNodeLevel}
                  onChange={(e) =>
                    setNewNodeLevel(Number(e.target.value) as PerformanceLevelNumber)
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                >
                  {bundle.project.levelConfigs.map((cfg) => (
                    <option key={cfg.level} value={cfg.level}>
                      Level {cfg.level} — {cfg.outcomeCategory}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Rumusan Hasil Kinerja <span className="text-red-600">*</span>
                </label>
                <textarea
                  rows={2}
                  required
                  value={newNodeTitle}
                  onChange={(e) => setNewNodeTitle(e.target.value)}
                  placeholder="Contoh: Meningkatnya Akses Pangan Segar Aman di Tingkat Kelurahan"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Penanggung Jawab
                </label>
                <input
                  type="text"
                  value={newNodeResp}
                  onChange={(e) => setNewNodeResp(e.target.value)}
                  placeholder="Nama jabatan / tim kerja (opsional)"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              {nodesState.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Hubungkan ke Induk (Opsional)
                    </label>
                    <select
                      value={newNodeParentId}
                      onChange={(e) => setNewNodeParentId(e.target.value)}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                    >
                      <option value="">-- Tidak langsung dihubungkan --</option>
                      {nodesState.map((n) => (
                        <option key={n.id} value={n.id}>
                          L{n.level}: {n.title.slice(0, 48)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Jenis Relasi
                    </label>
                    <select
                      value={newNodeRelType}
                      onChange={(e) => setNewNodeRelType(e.target.value as RelationType)}
                      disabled={!newNodeParentId}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg disabled:bg-slate-100"
                    >
                      <option value="hierarchical">Hierarkis (Vertikal)</option>
                      <option value="contribution">Kontribusi Hasil</option>
                      <option value="prerequisite">Prasyarat Keberhasilan</option>
                      <option value="crosscutting">Lintas Bidang (Crosscutting)</option>
                      <option value="supporting">Pendukung</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddNodeOpen(false)}
                  className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg"
                >
                  Tambah ke Kanvas
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Edge Connection Modal */}
      {pendingConnection && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-[#0F2547]" />
                <span>Tetapkan Jenis Hubungan</span>
              </h3>
              <button
                type="button"
                onClick={() => setPendingConnection(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmConnection} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Jenis Relasi
                </label>
                <select
                  value={connRelType}
                  onChange={(e) => setConnRelType(e.target.value as RelationType)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                >
                  <option value="hierarchical">Hierarkis (Vertikal Struktural)</option>
                  <option value="contribution">Kontribusi Hasil (Outcome–Output)</option>
                  <option value="prerequisite">Prasyarat Keberhasilan</option>
                  <option value="crosscutting">Lintas Bidang (Crosscutting / Multi-Parent)</option>
                  <option value="supporting">Pendukung (Enabling / Enabler)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Penjelasan Kontribusi Kausalitas
                </label>
                <textarea
                  rows={3}
                  value={connExplanation}
                  onChange={(e) => setConnExplanation(e.target.value)}
                  placeholder="Jelaskan mengapa simpul anak berkontribusi terhadap simpul induk..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingConnection(null)}
                  className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg"
                >
                  Buat Hubungan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit / Delete Existing Edge Modal */}
      {editingRelation && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Kelola Relasi Cabang</h3>
              <button
                type="button"
                onClick={() => setEditingRelation(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveRelationEdit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Jenis Relasi
                </label>
                <select
                  value={editRelType}
                  onChange={(e) => setEditRelType(e.target.value as RelationType)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                >
                  <option value="hierarchical">Hierarkis (Vertikal Struktural)</option>
                  <option value="contribution">Kontribusi Hasil (Outcome–Output)</option>
                  <option value="prerequisite">Prasyarat Keberhasilan</option>
                  <option value="crosscutting">Lintas Bidang (Crosscutting)</option>
                  <option value="supporting">Pendukung (Enabling)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Penjelasan Kontribusi
                </label>
                <textarea
                  rows={3}
                  value={editRelExplanation}
                  onChange={(e) => setEditRelExplanation(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="pt-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleDeleteRelation}
                  className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Hubungan</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingRelation(null)}
                    className="px-3.5 py-2 font-medium text-slate-700 border border-slate-300 rounded-lg"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg"
                  >
                    Simpan
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={deleteNodeTarget !== null}
        title="Hapus Simpul Kinerja?"
        description={`Simpul "${deleteNodeTarget?.title ?? ''}" beserta seluruh relasi yang terhubung dengannya akan dihapus dari pohon.`}
        confirmLabel="Ya, Hapus Simpul"
        onCancel={() => setDeleteNodeTarget(null)}
        onConfirm={handleDeleteNodeConfirmed}
      />
    </div>
  );
}

export function TreeEditorView(props: TreeEditorViewProps) {
  return (
    <ReactFlowProvider>
      <TreeEditorCanvas {...props} />
    </ReactFlowProvider>
  );
}
