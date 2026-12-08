import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GitBranch,
  GitCompareArrows,
  Layers,
  Network,
  Play,
  RefreshCw,
  Save,
  Settings2,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Wand2,
  Waypoints,
  X,
} from 'lucide-react';
import { projectRepository } from '../../repositories/IndexedDbRepository';
import {
  AiAnalysisResult,
  AiBackendConfigResponse,
  AiSettings,
  AlternativeFormulationOption,
  AppSectionId,
  DocumentExtraction,
  ExtractedPerformanceInfo,
  GeneratedDraftNode,
  GeneratedDraftRelation,
  GeneratedTreeDraft,
  Indicator,
  LevelConfig,
  NodeRelation,
  PerformanceNode,
  PlanningDocument,
  ProjectBundle,
  TreeDraftValidationIssue,
  TreeGenerationAction,
  TreeVersion,
  TreeVersionApprovalStatus,
} from '../../types/models';
import { ClientAiApiError, fetchBackendAiConfig } from '../../utils/aiClientService';
import {
  GeneratorInputSelection,
  runTreeGenerationClient,
  TREE_ACTION_LABELS,
} from '../../utils/treeGeneratorClient';
import {
  MISSING_VALUE_TOKEN,
  replaceBranchSubtree,
  runTreeDraftQualityValidation,
} from '../../utils/treeGeneratorValidator';
import { computeAutoLayout } from '../../utils/treeLayout';
import { ToastItem } from '../common/ToastContainer';
import { DraftInspectorPanel } from '../generator/DraftInspectorPanel';
import { DraftTreePreviewCanvas } from '../generator/DraftTreePreviewCanvas';
import { VersionComparisonPanel } from '../generator/VersionComparisonPanel';

interface TreeGeneratorViewProps {
  bundle: ProjectBundle | null;
  onNavigate: (section: AppSectionId) => void;
  onSaveBundle: (bundle: ProjectBundle) => Promise<void>;
  onNotify: (type: ToastItem['type'], title: string, message?: string) => void;
}

type GeneratorTabMode = TreeGenerationAction | 'compare_versions';

const MODE_BUTTONS: Array<{
  id: GeneratorTabMode;
  label: string;
  shortDesc: string;
  icon: typeof Sparkles;
}> = [
  {
    id: 'create_new_tree',
    label: 'Buat Pohon Baru',
    shortDesc: 'Rancang pohon 5 level utuh dari awal',
    icon: Sparkles,
  },
  {
    id: 'generate_full_tree',
    label: 'Generate Seluruh Pohon',
    shortDesc: 'Lengkapi arsitektur L1–L5 proyek',
    icon: Network,
  },
  {
    id: 'generate_branch',
    label: 'Generate Per Cabang',
    shortDesc: 'Susun turunan di bawah 1 simpul',
    icon: GitBranch,
  },
  {
    id: 'generate_alternatives',
    label: 'Alternatif Rumusan',
    shortDesc: '3 opsi redaksi berorientasi hasil',
    icon: Layers,
  },
  {
    id: 'refine_node',
    label: 'Perbaiki Rumusan',
    shortDesc: 'Tajamkan simpul & indikatornya',
    icon: Wand2,
  },
  {
    id: 'analyze_relations',
    label: 'Analisis Hubungan',
    shortDesc: 'Audit logika kontribusi & prasyarat',
    icon: Waypoints,
  },
  {
    id: 'regenerate_branch',
    label: 'Regenerasi Cabang',
    shortDesc: 'Ulangi 1 cabang tanpa ubah induk',
    icon: RefreshCw,
  },
  {
    id: 'compare_versions',
    label: 'Bandingkan Versi',
    shortDesc: 'Riwayat, diff, & pemulihan versi',
    icon: GitCompareArrows,
  },
];

const DEFAULT_AI_SETTINGS: AiSettings = {
  selectedModelId: 'gemini-4-hydrogen',
  thinkingPreference: 'MEDIUM',
  chunkSizeChars: 8000,
  maxChunksPerRun: 8,
  requireConsentEachRun: true,
  updatedAt: new Date().toISOString(),
};

export function TreeGeneratorView({
  bundle,
  onNavigate,
  onSaveBundle,
  onNotify,
}: TreeGeneratorViewProps) {
  const [mode, setMode] = useState<GeneratorTabMode>('create_new_tree');
  const [inputPanelOpen, setInputPanelOpen] = useState(true);
  const [levelEditorOpen, setLevelEditorOpen] = useState(false);

  // Project context assets from Phase 2 & 3 & 4
  const [docs, setDocs] = useState<PlanningDocument[]>([]);
  const [extractionsByDocId, setExtractionsByDocId] = useState<
    Record<string, DocumentExtraction>
  >({});
  const [extractedItems, setExtractedItems] = useState<ExtractedPerformanceInfo[]>([]);
  const [analyses, setAnalyses] = useState<AiAnalysisResult[]>([]);
  const [versions, setVersions] = useState<TreeVersion[]>([]);
  const [aiSettings, setAiSettings] = useState<AiSettings>(DEFAULT_AI_SETTINGS);
  const [backendConfig, setBackendConfig] = useState<AiBackendConfigResponse | null>(null);

  // Selectable Inputs
  const [selection, setSelection] = useState<GeneratorInputSelection>({
    projectPeriodOverride: '',
    strategicIssues: '',
    problems: '',
    goalsText: '',
    targetsText: '',
    selectedDocIds: [],
    selectedExtractedIds: [],
    selectedAnalysisIds: [],
    includeExistingNodes: true,
    includeIndicators: true,
    selectedUnitNames: [],
    customLevelConfigs: [],
    targetBranchNodeId: '',
    branchFocusInstruction: '',
  });

  // Draft Staging + Undo/Redo
  const [stagedDraft, setStagedDraft] = useState<GeneratedTreeDraft | null>(null);
  const [draftPast, setDraftPast] = useState<GeneratedTreeDraft[]>([]);
  const [draftFuture, setDraftFuture] = useState<GeneratedTreeDraft[]>([]);
  const [selectedDraftNodeId, setSelectedDraftNodeId] = useState<string | null>(null);
  const [selectedDraftRelId, setSelectedDraftRelId] = useState<string | null>(null);
  const [validationOpen, setValidationOpen] = useState(true);

  // Execution & Consent
  const [running, setRunning] = useState(false);
  const [pendingRunAction, setPendingRunAction] = useState<{
    action: TreeGenerationAction;
    overrideTargetNodeId?: string;
    extraInstruction?: string;
  } | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const [applyConfirmOpen, setApplyConfirmOpen] = useState(false);
  const [applying, setApplying] = useState(false);
  const [applyVersionLabel, setApplyVersionLabel] = useState('');
  const [applyApprovalStatus, setApplyApprovalStatus] =
    useState<TreeVersionApprovalStatus>('draft');

  const abortRef = useRef<AbortController | null>(null);
  const activeProjectId = bundle?.project.id ?? null;

  const refreshProjectData = useCallback(async () => {
    if (!activeProjectId) return;
    const [docList, infoList, analysisList, versionList, savedSettings] =
      await Promise.all([
        projectRepository.listPlanningDocuments(activeProjectId),
        projectRepository.listExtractedInfo(activeProjectId),
        projectRepository.listAiAnalyses(activeProjectId),
        projectRepository.listTreeVersions(activeProjectId),
        projectRepository.getAiSettings(),
      ]);

    const extEntries = await Promise.all(
      docList.map(async (d) => [d.id, await projectRepository.getDocumentExtraction(d.id)] as const)
    );
    const extMap: Record<string, DocumentExtraction> = {};
    for (const [id, ext] of extEntries) {
      if (ext) extMap[id] = ext;
    }

    setDocs(docList);
    setExtractionsByDocId(extMap);
    setExtractedItems(infoList);
    setAnalyses(analysisList);
    setVersions(versionList);
    if (savedSettings) setAiSettings(savedSettings);
  }, [activeProjectId]);

  useEffect(() => {
    fetchBackendAiConfig()
      .then((cfg) => setBackendConfig(cfg))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!bundle) return;
    setSelection({
      projectPeriodOverride: `${bundle.project.startYear}-${bundle.project.endYear}`,
      strategicIssues: '',
      problems: '',
      goalsText: '',
      targetsText: '',
      selectedDocIds: [],
      selectedExtractedIds: [],
      selectedAnalysisIds: [],
      includeExistingNodes: true,
      includeIndicators: true,
      selectedUnitNames: bundle.responsibles.map(
        (r) => `${r.unitName} (${r.positionTitle})`
      ),
      customLevelConfigs: bundle.project.levelConfigs.map((l) => ({
        ...l,
        allowedParentLevels: [...l.allowedParentLevels],
      })),
      targetBranchNodeId: bundle.nodes[0]?.id ?? '',
      branchFocusInstruction: '',
    });
    setStagedDraft(null);
    setDraftPast([]);
    setDraftFuture([]);
    setSelectedDraftNodeId(null);
    setSelectedDraftRelId(null);
    refreshProjectData();
  }, [activeProjectId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-select readable docs & verified items when first loaded if empty
  useEffect(() => {
    setSelection((prev) => {
      if (
        prev.selectedDocIds.length > 0 ||
        prev.selectedExtractedIds.length > 0 ||
        prev.selectedAnalysisIds.length > 0
      ) {
        return prev;
      }
      const readableDocIds = docs
        .filter((d) => d.extractionStatus === 'berhasil')
        .map((d) => d.id);
      const verifiedInfoIds = extractedItems
        .filter((i) => i.verificationStatus === 'diterima' || i.verificationStatus === 'sudah_diperiksa')
        .map((i) => i.id);
      const verifiedAnalysisIds = analyses
        .filter((a) => a.verificationStatus !== 'ditolak')
        .map((a) => a.analysisId);
      if (
        readableDocIds.length === 0 &&
        verifiedInfoIds.length === 0 &&
        verifiedAnalysisIds.length === 0
      ) {
        return prev;
      }
      return {
        ...prev,
        selectedDocIds: readableDocIds,
        selectedExtractedIds: verifiedInfoIds,
        selectedAnalysisIds: verifiedAnalysisIds,
      };
    });
  }, [docs, extractedItems, analyses]);

  const commitDraftMutation = useCallback(
    (updater: (curr: GeneratedTreeDraft) => GeneratedTreeDraft) => {
      setStagedDraft((curr) => {
        if (!curr) return curr;
        const nextRaw = updater(curr);
        const revalidated: GeneratedTreeDraft = {
          ...nextRaw,
          validationIssues: runTreeDraftQualityValidation(
            nextRaw,
            selection.customLevelConfigs,
            bundle?.nodes ?? []
          ),
        };
        setDraftPast((p) => [...p.slice(-19), curr]);
        setDraftFuture([]);
        return revalidated;
      });
    },
    [selection.customLevelConfigs, bundle?.nodes]
  );

  const handleUndoDraft = () => {
    if (draftPast.length === 0 || !stagedDraft) return;
    const prev = draftPast[draftPast.length - 1];
    setDraftPast((p) => p.slice(0, -1));
    setDraftFuture((f) => [stagedDraft, ...f]);
    setStagedDraft(prev);
  };

  const handleRedoDraft = () => {
    if (draftFuture.length === 0 || !stagedDraft) return;
    const [next, ...rest] = draftFuture;
    setDraftFuture(rest);
    setDraftPast((p) => [...p, stagedDraft]);
    setStagedDraft(next);
  };

  const triggerGeneratorRequest = (
    action: TreeGenerationAction,
    overrideTargetNodeId?: string,
    extraInstruction?: string
  ) => {
    if (!bundle) return;
    if (
      (action === 'generate_branch' ||
        action === 'regenerate_branch' ||
        action === 'generate_alternatives' ||
        action === 'refine_node') &&
      !(overrideTargetNodeId || selection.targetBranchNodeId)
    ) {
      onNotify(
        'warning',
        'Simpul target belum dipilih',
        'Pilih simpul pada pohon atau rancangan sebelum menjalankan aksi cabang/perbaikan.'
      );
      return;
    }

    if (
      selection.selectedDocIds.length === 0 &&
      selection.selectedExtractedIds.length === 0 &&
      selection.selectedAnalysisIds.length === 0 &&
      !selection.strategicIssues.trim() &&
      !selection.problems.trim() &&
      bundle.nodes.length === 0
    ) {
      onNotify(
        'warning',
        'Sumber input masih kosong',
        'Pilih minimal satu dokumen, hasil ekstraksi/analisis, atau isi isu strategis/permasalahan.'
      );
      return;
    }

    setConsentChecked(false);
    setPendingRunAction({ action, overrideTargetNodeId, extraInstruction });
  };

  const executeGeneratorCall = async () => {
    if (!bundle || !pendingRunAction) return;
    const { action, overrideTargetNodeId, extraInstruction } = pendingRunAction;
    setPendingRunAction(null);
    setRunning(true);

    const controller = new AbortController();
    abortRef.current = controller;

    const effectiveSelection: GeneratorInputSelection = {
      ...selection,
      targetBranchNodeId: overrideTargetNodeId ?? selection.targetBranchNodeId,
      branchFocusInstruction: extraInstruction ?? selection.branchFocusInstruction,
    };

    try {
      const draft = await runTreeGenerationClient({
        bundle,
        action,
        selection: effectiveSelection,
        docs,
        extractionsByDocId,
        extractedItems,
        analyses,
        settings: aiSettings,
        userConsentedAt: new Date().toISOString(),
        draftNodesForTarget: stagedDraft?.nodes,
        signal: controller.signal,
      });

      // If user regenerated a branch inside an active staged full tree, merge cleanly in staging
      if (
        action === 'regenerate_branch' &&
        stagedDraft &&
        stagedDraft.nodes.length > 0 &&
        effectiveSelection.targetBranchNodeId &&
        stagedDraft.nodes.some((n) => n.id === effectiveSelection.targetBranchNodeId)
      ) {
        const replaced = replaceBranchSubtree({
          existingNodes: stagedDraft.nodes,
          existingRelations: stagedDraft.relations,
          targetBranchNodeId: effectiveSelection.targetBranchNodeId,
          newBranchNodes: draft.nodes,
          newBranchRelations: draft.relations,
        });

        const existingMap = new Map(stagedDraft.nodes.map((n) => [n.id, n]));
        const newDraftMap = new Map(draft.nodes.map((n) => [n.id, n]));
        const mergedDraftNodes: GeneratedDraftNode[] = replaced.nodes.map((n) => {
          const fromNew = newDraftMap.get(n.id);
          if (fromNew) return { ...fromNew, position: n.position };
          const fromOld = existingMap.get(n.id);
          if (fromOld) return { ...fromOld, position: n.position };
          return { ...n, draftDecision: 'menunggu', indicatorsDetail: [] };
        });

        const oldRelMap = new Map(stagedDraft.relations.map((r) => [r.id, r]));
        const newRelMap = new Map(draft.relations.map((r) => [r.id, r]));
        const mergedDraftRels: GeneratedDraftRelation[] = replaced.relations.map((r) => {
          return (
            newRelMap.get(r.id) ??
            oldRelMap.get(r.id) ?? { ...r, draftDecision: 'menunggu' }
          );
        });

        commitDraftMutation((curr) => ({
          ...curr,
          action: 'regenerate_branch',
          summary: draft.summary,
          targetBranchNodeId: effectiveSelection.targetBranchNodeId,
          nodes: mergedDraftNodes,
          relations: mergedDraftRels,
        }));
      } else {
        if (stagedDraft) setDraftPast((p) => [...p.slice(-19), stagedDraft]);
        setDraftFuture([]);
        setStagedDraft(draft);
        setSelectedDraftNodeId(draft.nodes[0]?.id ?? null);
        setSelectedDraftRelId(null);
      }

      onNotify(
        'success',
        `${TREE_ACTION_LABELS[action]} selesai`,
        `Menghasilkan ${draft.nodes.length} simpul, ${draft.relations.length} relasi (${draft.validationIssues.length} catatan peninjauan).`
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        onNotify('info', 'Generasi AI dibatalkan');
      } else if (err instanceof ClientAiApiError) {
        onNotify('error', `Gagal (${err.errorCode})`, err.message);
      } else {
        onNotify(
          'error',
          'Gagal menjalankan AI Generator',
          err instanceof Error ? err.message : undefined
        );
      }
    } finally {
      abortRef.current = null;
      setRunning(false);
    }
  };

  const handleApplyAlternativeToNode = (alt: AlternativeFormulationOption) => {
    const targetId = stagedDraft?.targetBranchNodeId || selection.targetBranchNodeId;
    if (stagedDraft && stagedDraft.nodes.some((n) => n.id === targetId)) {
      commitDraftMutation((curr) => ({
        ...curr,
        alternatives: undefined,
        nodes: curr.nodes.map((n) =>
          n.id === targetId
            ? {
                ...n,
                title: alt.title,
                description: alt.description,
                reasoning: `${alt.reasoning} (${alt.outcomeFocusNote})`,
                confidence: alt.confidence,
              }
            : n
        ),
      }));
      setSelectedDraftNodeId(targetId ?? null);
      onNotify('success', 'Alternatif diterapkan ke rancangan draft');
      return;
    }

    if (!bundle) return;
    const officialNode = bundle.nodes.find((n) => n.id === targetId);
    if (!officialNode) return;
    const now = new Date().toISOString();
    const updatedBundle: ProjectBundle = {
      ...bundle,
      nodes: bundle.nodes.map((n) =>
        n.id === targetId
          ? {
              ...n,
              title: alt.title,
              description: alt.description,
              reasoning: `${alt.reasoning} (${alt.outcomeFocusNote})`,
              confidence: alt.confidence,
              verificationStatus: 'perlu_pemeriksaan',
              updatedAt: now,
            }
          : n
      ),
    };
    onSaveBundle(updatedBundle).then(() => {
      onNotify('success', 'Alternatif rumusan diterapkan ke simpul proyek');
    });
  };

  const createVersionRecord = async (params: {
    versionLabel: string;
    changeSummary: string;
    approvalStatus: TreeVersionApprovalStatus;
    approvedBy: string;
    actionOrigin: TreeVersion['actionOrigin'];
    snapshot: TreeVersion['snapshot'];
  }): Promise<TreeVersion> => {
    if (!bundle) throw new Error('Proyek aktif tidak tersedia.');
    const existing = await projectRepository.listTreeVersions(bundle.project.id);
    const maxNum = existing.reduce((m, v) => Math.max(m, v.versionNumber), 0);
    const version: TreeVersion = {
      id: `ver-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      projectId: bundle.project.id,
      versionNumber: maxNum + 1,
      versionLabel: params.versionLabel,
      createdAt: new Date().toISOString(),
      sourceDocuments: stagedDraft?.sourceDocuments ?? [],
      levelConfigsSnapshot: selection.customLevelConfigs,
      changeSummary: params.changeSummary,
      approvalStatus: params.approvalStatus,
      approvedBy: params.approvedBy,
      actionOrigin: params.actionOrigin,
      snapshot: params.snapshot,
    };
    await projectRepository.saveTreeVersion(version);
    await projectRepository.appendAuditLog({
      id: `log-ver-${Date.now()}`,
      projectId: bundle.project.id,
      entityType: 'TreeVersion',
      entityId: version.id,
      action: 'create',
      summary: `Versi v${version.versionNumber} (${version.versionLabel}) disimpan.`,
      timestamp: new Date().toISOString(),
    });
    await refreshProjectData();
    return version;
  };

  const handleConfirmApplyToOfficialTree = async () => {
    if (!bundle || !stagedDraft) return;
    setApplyConfirmOpen(false);
    setApplying(true);

    try {
      // 1. Always snapshot existing official tree first as safety backup
      if (bundle.nodes.length > 0) {
        await createVersionRecord({
          versionLabel: `Cadangan Sebelum AI (${TREE_ACTION_LABELS[stagedDraft.action]})`,
          changeSummary: `Snapshot otomatis pohon resmi sebelum menerapkan rancangan AI (${bundle.nodes.length} simpul).`,
          approvalStatus: 'arsip',
          approvedBy: bundle.organization.headOfAgency || 'Sistem Otomatis',
          actionOrigin: 'manual_snapshot',
          snapshot: {
            nodes: bundle.nodes,
            relations: bundle.relations,
            indicators: bundle.indicators,
            targets: bundle.targets,
          },
        });
      }

      const now = new Date().toISOString();
      // Nodes to apply: those marked 'diterima' OR if none explicitly accepted, all non-rejected
      const hasExplicitAccept = stagedDraft.nodes.some((n) => n.draftDecision === 'diterima');
      const chosenDraftNodes = stagedDraft.nodes.filter((n) =>
        hasExplicitAccept ? n.draftDecision === 'diterima' : n.draftDecision !== 'ditolak'
      );
      const chosenNodeIds = new Set(chosenDraftNodes.map((n) => n.id));
      const allowedEndpointIds = new Set([
        ...chosenNodeIds,
        ...bundle.nodes.map((n) => n.id),
      ]);

      const chosenRelations: NodeRelation[] = stagedDraft.relations
        .filter(
          (r) =>
            r.draftDecision !== 'ditolak' &&
            allowedEndpointIds.has(r.sourceNodeId) &&
            allowedEndpointIds.has(r.targetNodeId)
        )
        .map(({ draftDecision: _dd, ...rel }) => ({
          ...rel,
          verificationStatus: 'perlu_pemeriksaan',
          updatedAt: now,
        }));

      const newIndicators: Indicator[] = [];
      const cleanNodes: PerformanceNode[] = chosenDraftNodes.map(
        ({ draftDecision: _dd, indicatorsDetail, ...node }) => {
          const validIndIds: string[] = [];
          for (const ind of indicatorsDetail) {
            if (ind.originStatus === 'belum_tersedia') continue;
            const indId = `${ind.id}-${Date.now().toString(36).slice(-4)}`;
            validIndIds.push(indId);
            newIndicators.push({
              id: indId,
              projectId: bundle.project.id,
              name: ind.name,
              operationalDefinition: ind.operationalDefinition,
              formula: ind.formula,
              unit: ind.unit === MISSING_VALUE_TOKEN ? '%' : ind.unit,
              indicatorType: ind.indicatorType,
              dataSource: ind.dataSource,
              responsible: node.responsible,
              baseline: ind.baseline,
              nodeIds: [node.id],
              originStatus: ind.originStatus,
              recommendationReason: ind.recommendationReason,
              createdAt: now,
              updatedAt: now,
            });
          }
          return {
            ...node,
            indicatorIds: validIndIds,
            verificationStatus: 'perlu_pemeriksaan',
            updatedAt: now,
          };
        }
      );

      let nextNodes: PerformanceNode[] = [];
      let nextRelations: NodeRelation[] = [];
      let nextIndicators: Indicator[] = [];
      let nextTargets = bundle.targets;

      if (
        stagedDraft.action === 'create_new_tree' ||
        stagedDraft.action === 'generate_full_tree'
      ) {
        nextNodes = computeAutoLayout(cleanNodes, chosenRelations, 'TB');
        nextRelations = chosenRelations;
        nextIndicators = newIndicators;
        nextTargets = [];
      } else if (
        stagedDraft.action === 'regenerate_branch' &&
        stagedDraft.targetBranchNodeId
      ) {
        const replaced = replaceBranchSubtree({
          existingNodes: bundle.nodes,
          existingRelations: bundle.relations,
          targetBranchNodeId: stagedDraft.targetBranchNodeId,
          newBranchNodes: cleanNodes,
          newBranchRelations: chosenRelations,
        });
        nextNodes = replaced.nodes;
        nextRelations = replaced.relations;
        const removedSet = new Set(replaced.removedNodeIds);
        const keptIndicators = bundle.indicators.filter(
          (i) => !i.nodeIds.every((nid) => removedSet.has(nid))
        );
        nextIndicators = [...keptIndicators, ...newIndicators];
      } else if (stagedDraft.action === 'refine_node' && cleanNodes[0]) {
        const refined = cleanNodes[0];
        nextNodes = bundle.nodes.map((n) => (n.id === refined.id ? refined : n));
        nextRelations = bundle.relations;
        nextIndicators = [...bundle.indicators, ...newIndicators];
      } else {
        // generate_branch: merge non-conflicting nodes & relations
        const existingIdSet = new Set(bundle.nodes.map((n) => n.id));
        const merged = [...bundle.nodes, ...cleanNodes.filter((n) => !existingIdSet.has(n.id))];
        const relKeys = new Set(
          bundle.relations.map((r) => `${r.sourceNodeId}->${r.targetNodeId}`)
        );
        const mergedRels = [
          ...bundle.relations,
          ...chosenRelations.filter(
            (r) => !relKeys.has(`${r.sourceNodeId}->${r.targetNodeId}`)
          ),
        ];
        nextNodes = computeAutoLayout(merged, mergedRels, 'TB');
        nextRelations = mergedRels;
        nextIndicators = [...bundle.indicators, ...newIndicators];
      }

      const updatedBundle: ProjectBundle = {
        ...bundle,
        project: {
          ...bundle.project,
          levelConfigs: selection.customLevelConfigs,
          updatedAt: now,
        },
        nodes: nextNodes,
        relations: nextRelations,
        indicators: nextIndicators,
        targets: nextTargets,
      };

      await onSaveBundle(updatedBundle);

      const savedVer = await createVersionRecord({
        versionLabel:
          applyVersionLabel.trim() ||
          `${TREE_ACTION_LABELS[stagedDraft.action]} (${new Date().toLocaleDateString('id-ID')})`,
        changeSummary: `${stagedDraft.summary} (${cleanNodes.length} simpul diterapkan)`,
        approvalStatus: applyApprovalStatus,
        approvedBy: bundle.organization.headOfAgency || 'Penyusun OPD',
        actionOrigin: stagedDraft.action,
        snapshot: {
          nodes: nextNodes,
          relations: nextRelations,
          indicators: nextIndicators,
          targets: nextTargets,
        },
      });

      setApplyVersionLabel('');
      onNotify(
        'success',
        `Diterapkan ke Pohon Kinerja & Versi v${savedVer.versionNumber} disimpan`,
        'Anda dapat melanjutkan penyesuaian manual di editor Pohon Kinerja.'
      );
    } catch (err) {
      onNotify(
        'error',
        'Gagal menerapkan rancangan ke pohon resmi',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setApplying(false);
    }
  };

  const anchorParentNode = useMemo(() => {
    if (
      !stagedDraft ||
      (stagedDraft.action !== 'generate_branch' &&
        stagedDraft.action !== 'regenerate_branch') ||
      !stagedDraft.targetBranchNodeId
    ) {
      return null;
    }
    return (
      bundle?.nodes.find((n) => n.id === stagedDraft.targetBranchNodeId) ??
      stagedDraft.nodes.find((n) => n.id === stagedDraft.targetBranchNodeId) ??
      null
    );
  }, [stagedDraft, bundle?.nodes]);

  const selectedDraftNode = useMemo(
    () => stagedDraft?.nodes.find((n) => n.id === selectedDraftNodeId) ?? null,
    [stagedDraft, selectedDraftNodeId]
  );

  const selectedDraftRelation = useMemo(
    () => stagedDraft?.relations.find((r) => r.id === selectedDraftRelId) ?? null,
    [stagedDraft, selectedDraftRelId]
  );

  const allAvailableTargetNodes: PerformanceNode[] = useMemo(() => {
    const map = new Map<string, PerformanceNode>();
    for (const n of bundle?.nodes ?? []) map.set(n.id, n);
    for (const dn of stagedDraft?.nodes ?? []) map.set(dn.id, dn);
    return Array.from(map.values());
  }, [bundle?.nodes, stagedDraft?.nodes]);

  if (!bundle) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <Network className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <h2 className="text-base font-bold text-slate-900">Belum Ada Proyek Aktif</h2>
          <p className="text-xs text-slate-600 mt-1">
            Buat atau pilih proyek perencanaan terlebih dahulu untuk menggunakan AI Generator Pohon Kinerja.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 lg:p-6 space-y-5 max-w-[1600px] mx-auto">
      {/* Top Banner + Mode Switcher */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold text-slate-900">
                AI Generator Pohon Kinerja
              </h1>
              <span className="text-[11px] font-medium text-slate-500">
                · {bundle.project.name} ({bundle.project.startYear}–{bundle.project.endYear})
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1 max-w-3xl leading-relaxed">
              Menyusun arsitektur pohon 5 level berbasis logika pencapaian hasil (outcome–output),
              prasyarat, dan kontribusi lintas bidang. Produk mandiri — rancangan AI harus
              ditinjau dan dikonfirmasi sebelum mengubah Pohon Kinerja resmi.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('tree-editor')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <Network className="w-3.5 h-3.5" />
              <span>Buka Editor Resmi</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setLevelEditorOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Konfigurasi 5 Level</span>
            </button>
          </div>
        </div>

        {/* 8-Feature Navigation Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          {MODE_BUTTONS.map((btn) => {
            const Icon = btn.icon;
            const active = mode === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => setMode(btn.id)}
                className={`p-2.5 rounded-lg border text-left transition-colors ${
                  active
                    ? 'bg-[#0F2547] text-white border-[#0F2547] shadow-xs'
                    : 'bg-slate-50/70 text-slate-800 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <div className="flex items-center gap-1.5 mb-1">
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-sky-300' : 'text-[#0F2547]'}`} />
                  <span className="text-[11px] font-bold leading-tight truncate">
                    {btn.label}
                  </span>
                </div>
                <p className={`text-[10px] leading-snug line-clamp-2 ${active ? 'text-slate-200' : 'text-slate-500'}`}>
                  {btn.shortDesc}
                </p>
              </button>
            );
          })}
        </div>

        {/* Inline Configurable 5-Level Bar */}
        {levelEditorOpen && (
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-800">
                Konfigurasi 5 Level Kinerja Proyek (Dapat Disesuaikan Per OPD)
              </p>
              <button
                type="button"
                onClick={() => setLevelEditorOpen(false)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Tutup
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
              {selection.customLevelConfigs.map((cfg, idx) => (
                <div
                  key={cfg.level}
                  className="border border-slate-200 rounded-lg overflow-hidden bg-white"
                >
                  <div
                    className="px-2.5 py-1.5 text-[11px] font-bold flex items-center justify-between"
                    style={{ backgroundColor: cfg.color, color: cfg.textColor }}
                  >
                    <span>Level {cfg.level}</span>
                    <span className="font-mono text-[10px]">{cfg.color}</span>
                  </div>
                  <div className="p-2.5 space-y-1.5 text-[11px]">
                    <input
                      type="text"
                      value={cfg.outcomeCategory}
                      onChange={(e) =>
                        setSelection((prev) => ({
                          ...prev,
                          customLevelConfigs: prev.customLevelConfigs.map((l, i) =>
                            i === idx ? { ...l, outcomeCategory: e.target.value } : l
                          ),
                        }))
                      }
                      className="w-full px-2 py-1 border border-slate-200 rounded font-semibold"
                      placeholder="Nomenklatur"
                    />
                    <input
                      type="text"
                      value={cfg.responsibleRoleHint}
                      onChange={(e) =>
                        setSelection((prev) => ({
                          ...prev,
                          customLevelConfigs: prev.customLevelConfigs.map((l, i) =>
                            i === idx ? { ...l, responsibleRoleHint: e.target.value } : l
                          ),
                        }))
                      }
                      className="w-full px-2 py-1 border border-slate-200 rounded text-slate-600"
                      placeholder="Petunjuk PJ"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Mode 8: Compare Versions */}
      {mode === 'compare_versions' ? (
        <VersionComparisonPanel
          bundle={bundle}
          versions={versions}
          onCreateSnapshot={async (params) => {
            const ver = await createVersionRecord({
              ...params,
              actionOrigin: 'manual_snapshot',
              snapshot: {
                nodes: bundle.nodes,
                relations: bundle.relations,
                indicators: bundle.indicators,
                targets: bundle.targets,
              },
            });
            onNotify('success', `Versi v${ver.versionNumber} tersimpan`);
          }}
          onUpdateVersionMeta={async (ver) => {
            await projectRepository.saveTreeVersion(ver);
            await refreshProjectData();
            onNotify('success', `Status versi v${ver.versionNumber} diperbarui`);
          }}
          onRestoreVersion={async (ver) => {
            if (bundle.nodes.length > 0) {
              await createVersionRecord({
                versionLabel: `Cadangan Sebelum Pulihkan v${ver.versionNumber}`,
                changeSummary: 'Cadangan otomatis sebelum pemulihan versi historis.',
                approvalStatus: 'arsip',
                approvedBy: bundle.organization.headOfAgency || 'Sistem Otomatis',
                actionOrigin: 'manual_snapshot',
                snapshot: {
                  nodes: bundle.nodes,
                  relations: bundle.relations,
                  indicators: bundle.indicators,
                  targets: bundle.targets,
                },
              });
            }
            const now = new Date().toISOString();
            await onSaveBundle({
              ...bundle,
              project: {
                ...bundle.project,
                levelConfigs:
                  ver.levelConfigsSnapshot.length === 5
                    ? ver.levelConfigsSnapshot
                    : bundle.project.levelConfigs,
                updatedAt: now,
              },
              nodes: ver.snapshot.nodes,
              relations: ver.snapshot.relations,
              indicators: ver.snapshot.indicators,
              targets: ver.snapshot.targets,
            });
            await refreshProjectData();
            onNotify(
              'success',
              `Berhasil dipulihkan ke Versi v${ver.versionNumber}`,
              'Pohon sebelumnya telah dicadangkan sebagai versi arsip.'
            );
          }}
          onDeleteVersion={async (versionId) => {
            await projectRepository.deleteTreeVersion(versionId);
            await refreshProjectData();
            onNotify('info', 'Versi dihapus');
          }}
        />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left Panel: Selectable Inputs & Run Controls */}
          <div className="xl:col-span-4 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setInputPanelOpen((v) => !v)}
                className="w-full px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-left"
              >
                <span className="inline-flex items-center gap-2 text-xs font-bold text-slate-900">
                  <SlidersHorizontal className="w-4 h-4 text-[#0F2547]" />
                  <span>Input Terpilih &amp; Fokus Generasi</span>
                </span>
                {inputPanelOpen ? (
                  <ChevronUp className="w-4 h-4 text-slate-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                )}
              </button>

              {inputPanelOpen && (
                <div className="p-4 space-y-4 text-xs">
                  {/* Branch / Node Selector for targeted actions */}
                  {(mode === 'generate_branch' ||
                    mode === 'regenerate_branch' ||
                    mode === 'generate_alternatives' ||
                    mode === 'refine_node') && (
                    <div className="p-3 bg-sky-50/70 border border-sky-200 rounded-lg space-y-2">
                      <label className="block font-bold text-slate-900">
                        Simpul Target ({TREE_ACTION_LABELS[mode]})
                      </label>
                      <select
                        value={selection.targetBranchNodeId ?? ''}
                        onChange={(e) =>
                          setSelection((prev) => ({
                            ...prev,
                            targetBranchNodeId: e.target.value,
                          }))
                        }
                        className="w-full px-2.5 py-2 text-xs border border-sky-300 rounded-lg bg-white"
                      >
                        <option value="">-- Pilih simpul target --</option>
                        {allAvailableTargetNodes.map((n) => (
                          <option key={n.id} value={n.id}>
                            L{n.level} · {n.title}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={selection.branchFocusInstruction ?? ''}
                        onChange={(e) =>
                          setSelection((prev) => ({
                            ...prev,
                            branchFocusInstruction: e.target.value,
                          }))
                        }
                        placeholder="Arahan spesifik untuk cabang/rumusan ini..."
                        className="w-full px-2.5 py-1.5 text-xs border border-sky-200 rounded-lg bg-white"
                      />
                    </div>
                  )}

                  {/* Period + Strategic Issues + Problems + Goals */}
                  <div className="space-y-2.5">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Periode Perencanaan
                      </label>
                      <input
                        type="text"
                        value={selection.projectPeriodOverride}
                        onChange={(e) =>
                          setSelection((prev) => ({
                            ...prev,
                            projectPeriodOverride: e.target.value,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Isu Strategis &amp; Kondisi/Permasalahan
                      </label>
                      <textarea
                        rows={2}
                        value={selection.strategicIssues}
                        onChange={(e) =>
                          setSelection((prev) => ({
                            ...prev,
                            strategicIssues: e.target.value,
                          }))
                        }
                        placeholder="Tuliskan isu strategis utama atau fokus masalah yang harus dijawab oleh pohon..."
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Akar Masalah / Tujuan &amp; Sasaran Tambahan
                      </label>
                      <textarea
                        rows={2}
                        value={selection.problems}
                        onChange={(e) =>
                          setSelection((prev) => ({
                            ...prev,
                            problems: e.target.value,
                          }))
                        }
                        placeholder="Opsional: uraikan masalah spesifik, target prioritas, atau prasyarat..."
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  {/* Selectable Documents (Tahap 2) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800">
                        Dokumen Sumber ({selection.selectedDocIds.length}/{docs.length})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelection((prev) => ({
                            ...prev,
                            selectedDocIds:
                              prev.selectedDocIds.length === docs.length
                                ? []
                                : docs.filter((d) => d.extractionStatus === 'berhasil').map((d) => d.id),
                          }))
                        }
                        className="text-[11px] text-[#0F2547] font-semibold hover:underline"
                      >
                        Pilih semua terbaca
                      </button>
                    </div>
                    {docs.length === 0 ? (
                      <p className="text-[11px] text-slate-500">
                        Belum ada dokumen diunggah di menu Dokumen Perencanaan.
                      </p>
                    ) : (
                      <div className="max-h-32 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                        {docs.map((doc) => (
                          <label
                            key={doc.id}
                            className="flex items-center gap-2 px-2.5 py-1.5 hover:bg-slate-50 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={selection.selectedDocIds.includes(doc.id)}
                              disabled={doc.extractionStatus !== 'berhasil'}
                              onChange={(e) =>
                                setSelection((prev) => ({
                                  ...prev,
                                  selectedDocIds: e.target.checked
                                    ? [...prev.selectedDocIds, doc.id]
                                    : prev.selectedDocIds.filter((id) => id !== doc.id),
                                }))
                              }
                            />
                            <span className="truncate flex-1 text-slate-800">
                              {doc.title || doc.fileName}
                            </span>
                            <span className="text-[10px] text-slate-500 shrink-0">
                              {doc.category}
                            </span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Selectable Stage 3 Analyses */}
                  <div className="space-y-1.5">
                    <span className="font-semibold text-slate-800 block">
                      Hasil Analisis Tahap 3 ({selection.selectedAnalysisIds.length}/{analyses.length})
                    </span>
                    {analyses.length === 0 ? (
                      <p className="text-[11px] text-slate-500">
                        Belum ada riwayat analisis AI Tahap 3.
                      </p>
                    ) : (
                      <div className="max-h-28 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                        {analyses.map((an) => (
                          <label
                            key={an.analysisId}
                            className="flex items-center gap-2 px-2.5 py-1.5 hover:bg-slate-50 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={selection.selectedAnalysisIds.includes(an.analysisId)}
                              onChange={(e) =>
                                setSelection((prev) => ({
                                  ...prev,
                                  selectedAnalysisIds: e.target.checked
                                    ? [...prev.selectedAnalysisIds, an.analysisId]
                                    : prev.selectedAnalysisIds.filter(
                                        (id) => id !== an.analysisId
                                      ),
                                }))
                              }
                            />
                            <span className="truncate flex-1 text-slate-800">
                              {an.title}
                            </span>
                            <span className="text-[10px] text-slate-500 shrink-0">
                              {an.verificationStatus}
                            </span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Selectable Stage 2 Items & Existing Tree Options */}
                  <div className="space-y-1.5 pt-1 border-t border-slate-100">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selection.includeExistingNodes}
                        onChange={(e) =>
                          setSelection((prev) => ({
                            ...prev,
                            includeExistingNodes: e.target.checked,
                          }))
                        }
                      />
                      <span>
                        Sertakan pohon proyek saat ini ({bundle.nodes.length} simpul)
                      </span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selection.includeIndicators}
                        onChange={(e) =>
                          setSelection((prev) => ({
                            ...prev,
                            includeIndicators: e.target.checked,
                          }))
                        }
                      />
                      <span>
                        Sertakan kamus indikator ({bundle.indicators.length} indikator)
                      </span>
                    </label>
                    <p className="text-[11px] text-slate-500">
                      Butir teridentifikasi Tahap 2 terpilih: {selection.selectedExtractedIds.length}{' '}
                      dari {extractedItems.length} butir.
                    </p>
                  </div>

                  {/* Model + Action Button */}
                  <div className="pt-2 border-t border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-600">
                      <span>Model AI:</span>
                      <select
                        value={aiSettings.selectedModelId}
                        onChange={(e) =>
                          setAiSettings((prev) => ({
                            ...prev,
                            selectedModelId: e.target.value,
                          }))
                        }
                        className="px-2 py-1 border border-slate-300 rounded bg-white font-mono text-[11px]"
                      >
                        {(backendConfig?.models ?? [
                          {
                            id: aiSettings.selectedModelId,
                            label: aiSettings.selectedModelId,
                          },
                        ]).map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.id}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={running}
                        onClick={() => triggerGeneratorRequest(mode)}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg disabled:opacity-50"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>
                          {running
                            ? 'Menyusun Rancangan...'
                            : `Jalankan: ${TREE_ACTION_LABELS[mode]}`}
                        </span>
                      </button>
                      {running && (
                        <button
                          type="button"
                          onClick={() => abortRef.current?.abort()}
                          className="px-3 py-2.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100"
                        >
                          Batal
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 9-Rule Advisory Validation Findings */}
            {stagedDraft && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setValidationOpen((v) => !v)}
                  className="w-full px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-left"
                >
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-slate-900">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    <span>
                      Validator Kualitas Draft ({stagedDraft.validationIssues.length})
                    </span>
                  </span>
                  {validationOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500" />
                  )}
                </button>
                {validationOpen && (
                  <div className="p-3.5 space-y-2 text-xs max-h-[340px] overflow-y-auto">
                    {stagedDraft.validationIssues.length === 0 ? (
                      <div className="flex items-center gap-2 text-emerald-700 p-2 bg-emerald-50 border border-emerald-200 rounded-lg">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>Tidak ada temuan kritis atau peringatan pada draft ini.</span>
                      </div>
                    ) : (
                      stagedDraft.validationIssues.map((iss: TreeDraftValidationIssue) => (
                        <div
                          key={iss.id}
                          className={`p-2.5 rounded-lg border space-y-1 ${
                            iss.severity === 'kritis'
                              ? 'bg-red-50/70 border-red-200'
                              : iss.severity === 'sedang'
                              ? 'bg-amber-50/70 border-amber-200'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] font-bold text-slate-700">
                              {iss.ruleCode}
                            </span>
                            {iss.nodeId && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedDraftNodeId(iss.nodeId!);
                                  setSelectedDraftRelId(null);
                                }}
                                className="text-[10px] font-semibold text-[#0F2547] hover:underline"
                              >
                                Sorot simpul
                              </button>
                            )}
                          </div>
                          <p className="font-semibold text-slate-900">{iss.title}</p>
                          <p className="text-[11px] text-slate-700">{iss.reason}</p>
                          <p className="text-[11px] text-slate-600 italic">
                            Saran: {iss.recommendation}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right/Main Workspace: Results, Canvas Preview & Inspector */}
          <div className="xl:col-span-8 space-y-4">
            {!stagedDraft ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                <Sparkles className="w-9 h-9 text-slate-300 mx-auto" />
                <h3 className="text-base font-bold text-slate-900">
                  Siap Menyusun Rancangan Pohon Kinerja
                </h3>
                <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
                  Pilih sumber dokumen, hasil analisis, dan fokus isu di panel kiri, lalu tekan{' '}
                  <strong>Jalankan</strong>. Hasil AI akan muncul di kanvas pratinjau untuk
                  ditinjau sebelum diterapkan ke Pohon Kinerja resmi.
                </p>
              </div>
            ) : (
              <>
                {/* Draft Summary & Apply Bar */}
                <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-[#0F2547]">
                        {TREE_ACTION_LABELS[stagedDraft.action]}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {stagedDraft.modelId}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {stagedDraft.summary}
                    </p>
                  </div>

                  {stagedDraft.nodes.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          const ver = await createVersionRecord({
                            versionLabel: `Draft AI · ${TREE_ACTION_LABELS[stagedDraft.action]}`,
                            changeSummary: stagedDraft.summary,
                            approvalStatus: 'draft',
                            approvedBy: 'Penyusun OPD',
                            actionOrigin: stagedDraft.action,
                            snapshot: {
                              nodes: stagedDraft.nodes.map(({ draftDecision: _d, indicatorsDetail: _i, ...n }) => n),
                              relations: stagedDraft.relations.map(({ draftDecision: _d, ...r }) => r),
                              indicators: bundle.indicators,
                              targets: bundle.targets,
                            },
                          });
                          onNotify(
                            'success',
                            `Draft disimpan ke Versi v${ver.versionNumber}`
                          );
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Simpan Draft Versi</span>
                      </button>

                      <button
                        type="button"
                        disabled={applying}
                        onClick={() => setApplyConfirmOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {applying ? 'Menerapkan...' : 'Terapkan ke Pohon Resmi'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Alternatives Result Cards */}
                {stagedDraft.alternatives && stagedDraft.alternatives.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <h3 className="text-sm font-bold text-slate-900">
                      Alternatif Rumusan Berorientasi Hasil ({stagedDraft.alternatives.length})
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {stagedDraft.alternatives.map((alt) => (
                        <div
                          key={alt.id}
                          className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3 bg-slate-50/50"
                        >
                          <div className="space-y-2 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[10px] font-bold text-[#0F2547]">
                                Keyakinan {alt.confidence}%
                              </span>
                            </div>
                            <h4 className="font-bold text-slate-900 text-sm leading-snug">
                              {alt.title}
                            </h4>
                            <p className="text-slate-700 leading-relaxed">{alt.description}</p>
                            <p className="text-[11px] text-slate-600">
                              <strong>Alasan:</strong> {alt.reasoning}
                            </p>
                            <p className="text-[11px] text-sky-900 bg-sky-50 border border-sky-200 rounded p-2">
                              <strong>Indikator usulan:</strong> {alt.recommendedIndicatorName} (
                              {alt.recommendedUnit})
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleApplyAlternativeToNode(alt)}
                            className="w-full px-3 py-2 text-xs font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg"
                          >
                            Gunakan Alternatif Ini
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Relation Analysis Result Cards */}
                {stagedDraft.relationFindings && stagedDraft.relationFindings.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <h3 className="text-sm font-bold text-slate-900">
                      Hasil Audit Hubungan Kinerja ({stagedDraft.relationFindings.length})
                    </h3>
                    <div className="space-y-2.5">
                      {stagedDraft.relationFindings.map((rf) => (
                        <div
                          key={rf.id}
                          className={`p-3.5 rounded-lg border text-xs space-y-1.5 ${
                            rf.logicStatus === 'lemah_administratif'
                              ? 'bg-red-50/60 border-red-200'
                              : rf.logicStatus === 'perlu_perbaikan'
                              ? 'bg-amber-50/60 border-amber-200'
                              : 'bg-emerald-50/60 border-emerald-200'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-bold text-slate-900">
                              {rf.sourceNodeTitle} → {rf.targetNodeTitle}
                            </p>
                            <span className="font-mono text-[10px] font-bold uppercase text-slate-700">
                              {rf.logicStatus.replace('_', ' ')}
                              {rf.suggestedRelationType ? ` · Saran: ${rf.suggestedRelationType}` : ''}
                            </span>
                          </div>
                          <p className="text-slate-700">{rf.assessment}</p>
                          <p className="text-slate-800 font-medium">Saran: {rf.suggestion}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Interactive Canvas + Draft Inspector */}
                {stagedDraft.nodes.length > 0 && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    <div className="lg:col-span-7 h-[640px]">
                      <DraftTreePreviewCanvas
                        draftNodes={stagedDraft.nodes}
                        draftRelations={stagedDraft.relations}
                        anchorParentNode={anchorParentNode}
                        levelConfigs={selection.customLevelConfigs}
                        selectedNodeId={selectedDraftNodeId}
                        selectedRelationId={selectedDraftRelId}
                        canUndo={draftPast.length > 0}
                        canRedo={draftFuture.length > 0}
                        onSelectNode={(id) => {
                          setSelectedDraftNodeId(id);
                          setSelectedDraftRelId(null);
                        }}
                        onSelectRelation={(id) => {
                          setSelectedDraftRelId(id);
                          setSelectedDraftNodeId(null);
                        }}
                        onAcceptAll={() =>
                          commitDraftMutation((curr) => ({
                            ...curr,
                            nodes: curr.nodes.map((n) => ({ ...n, draftDecision: 'diterima' })),
                            relations: curr.relations.map((r) => ({
                              ...r,
                              draftDecision: 'diterima',
                            })),
                          }))
                        }
                        onResetDecisions={() =>
                          commitDraftMutation((curr) => ({
                            ...curr,
                            nodes: curr.nodes.map((n) => ({ ...n, draftDecision: 'menunggu' })),
                            relations: curr.relations.map((r) => ({
                              ...r,
                              draftDecision: 'menunggu',
                            })),
                          }))
                        }
                        onAutoLayout={() =>
                          commitDraftMutation((curr) => {
                            const laidOut = computeAutoLayout(curr.nodes, curr.relations, 'TB');
                            const posMap = new Map(laidOut.map((p) => [p.id, p.position]));
                            return {
                              ...curr,
                              nodes: curr.nodes.map((n) => ({
                                ...n,
                                position: posMap.get(n.id) ?? n.position,
                              })),
                            };
                          })
                        }
                        onUndo={handleUndoDraft}
                        onRedo={handleRedoDraft}
                      />
                    </div>

                    <div className="lg:col-span-5">
                      <DraftInspectorPanel
                        selectedNode={selectedDraftNode}
                        selectedRelation={selectedDraftRelation}
                        allDraftNodes={stagedDraft.nodes}
                        levelConfigs={selection.customLevelConfigs}
                        busyAction={running}
                        onUpdateNode={(nodeId, updater) =>
                          commitDraftMutation((curr) => ({
                            ...curr,
                            nodes: curr.nodes.map((n) => (n.id === nodeId ? updater(n) : n)),
                          }))
                        }
                        onUpdateRelation={(relId, updater) =>
                          commitDraftMutation((curr) => ({
                            ...curr,
                            relations: curr.relations.map((r) =>
                              r.id === relId ? updater(r) : r
                            ),
                          }))
                        }
                        onRequestAlternatives={(n) =>
                          triggerGeneratorRequest('generate_alternatives', n.id)
                        }
                        onRequestRefineNode={(n) =>
                          triggerGeneratorRequest('refine_node', n.id)
                        }
                        onRequestGenerateBranch={(n) =>
                          triggerGeneratorRequest('generate_branch', n.id)
                        }
                        onRequestRegenerateBranch={(n) =>
                          triggerGeneratorRequest('regenerate_branch', n.id)
                        }
                      />
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Explicit Consent Modal before Gemini API Transmission */}
      {pendingRunAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  Konfirmasi Pengiriman Konteks ke AI Generator
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingRunAction(null)}
                className="p-1 text-slate-500 hover:text-slate-800 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs text-slate-700 leading-relaxed">
              <p>
                Hanya konteks yang Anda pilih pada panel input yang akan dikirim melalui backend
                server ke <strong>Google Gemini API</strong>. Pohon Kinerja resmi Anda tidak
                akan berubah sampai Anda meninjau dan menekan konfirmasi penerapan.
              </p>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">Mode Generasi:</span>
                  <span className="font-bold text-slate-900">
                    {TREE_ACTION_LABELS[pendingRunAction.action]}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Model Server:</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {aiSettings.selectedModelId}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Dokumen Terpilih:</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {selection.selectedDocIds.length} dokumen · {selection.selectedAnalysisIds.length} analisis
                  </span>
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-lg border border-amber-200 bg-amber-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="text-slate-800">
                  Saya menyetujui pengiriman konteks proyek dan kutipan dokumen terpilih di atas ke
                  layanan Gemini API melalui backend aplikasi.
                </span>
              </label>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingRunAction(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!consentChecked}
                onClick={executeGeneratorCall}
                className="px-4 py-2 text-xs font-bold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg disabled:opacity-45"
              >
                Setujui &amp; Jalankan Generator
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Apply to Official Tree Confirmation Modal */}
      {applyConfirmOpen && stagedDraft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl p-5 space-y-4"
          >
            <h3 className="text-sm font-bold text-slate-900">
              Terapkan ke Pohon Kinerja Resmi &amp; Simpan Versi?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Pohon Kinerja resmi saat ini akan dicadangkan otomatis sebagai versi arsip sebelum
              rancangan ini diterapkan.
              {stagedDraft.action === 'regenerate_branch' &&
                ' Hanya cabang turunan di bawah simpul target yang akan diganti; cabang lainnya tetap aman.'}
            </p>
            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Label Versi Baru
                </label>
                <input
                  type="text"
                  value={applyVersionLabel}
                  onChange={(e) => setApplyVersionLabel(e.target.value)}
                  placeholder={`${TREE_ACTION_LABELS[stagedDraft.action]} (${new Date().toLocaleDateString('id-ID')})`}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Status Persetujuan Versi
                </label>
                <select
                  value={applyApprovalStatus}
                  onChange={(e) =>
                    setApplyApprovalStatus(e.target.value as TreeVersionApprovalStatus)
                  }
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="draft">Draft</option>
                  <option value="disetujui">Disetujui</option>
                  <option value="arsip">Arsip</option>
                </select>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setApplyConfirmOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmApplyToOfficialTree}
                className="px-4 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
              >
                Ya, Terapkan &amp; Simpan Versi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
