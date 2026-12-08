import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  FileSearch,
  History,
  Layers,
  Play,
  RefreshCw,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import { projectRepository } from '../../repositories/IndexedDbRepository';
import {
  AiAnalysisResult,
  AiAnalysisType,
  AiBackendConfigResponse,
  AiFactItem,
  AiMenuSectionId,
  AiRecommendationItem,
  AiSettings,
  AiThinkingPreference,
  AiUsageLog,
  DocumentExtraction,
  ExtractedPerformanceInfo,
  Indicator,
  PerformanceNode,
  PlanningDocument,
  ProjectBundle,
} from '../../types/models';
import {
  buildChunksFromSelectedDocuments,
  detectMissingDocumentCategories,
} from '../../utils/aiChunker';
import {
  ANALYSIS_TYPE_LABELS,
  ChunkedRunProgress,
  ClientAiApiError,
  fetchBackendAiConfig,
  runChunkedAiAnalysis,
  runConnectionTest,
} from '../../utils/aiClientService';
import { ToastItem } from '../common/ToastContainer';
import {
  AiApplyConfirmationModal,
  ApplyRecommendationActionPayload,
} from '../ai/AiApplyConfirmationModal';
import { AiConsentModal } from '../ai/AiConsentModal';
import { AiRecommendationsPanel } from '../ai/AiRecommendationsPanel';
import { AiResultViewer, mapFactElementToStage2Type } from '../ai/AiResultViewer';

interface AiAnalysisCenterViewProps {
  activeSection: AiMenuSectionId;
  bundle: ProjectBundle | null;
  onNavigate: (section: AiMenuSectionId | 'documents') => void;
  onSaveBundle: (bundle: ProjectBundle) => Promise<void>;
  onNotify: (type: ToastItem['type'], title: string, message?: string) => void;
}

const MENU_TO_ANALYSIS_TYPE: Partial<Record<AiMenuSectionId, AiAnalysisType>> = {
  'ai-document-analysis': 'analisis_dokumen',
  'ai-extraction': 'ekstraksi_kinerja',
  'ai-linkage': 'analisis_keterkaitan',
  'ai-consistency': 'analisis_konsistensi',
  'ai-gaps': 'analisis_kesenjangan',
};

const ANALYSIS_TYPE_TO_MENU: Record<AiAnalysisType, AiMenuSectionId> = {
  analisis_dokumen: 'ai-document-analysis',
  ekstraksi_kinerja: 'ai-extraction',
  analisis_keterkaitan: 'ai-linkage',
  analisis_konsistensi: 'ai-consistency',
  analisis_kesenjangan: 'ai-gaps',
  rekomendasi_ai: 'ai-recommendations',
};

const RUNNER_GUIDANCE: Record<
  AiAnalysisType,
  { title: string; subtitle: string; checklist: string[] }
> = {
  analisis_dokumen: {
    title: 'Analisis Dokumen Perencanaan',
    subtitle:
      'Membedah dokumen yang Anda pilih menjadi fakta eksplisit, interpretasi, serta informasi yang belum ditemukan.',
    checklist: [
      'Isu strategis, kondisi/permasalahan, serta tugas dan fungsi OPD',
      'Tujuan, sasaran, indikator, definisi operasional, formula, satuan, baseline, dan target',
      'Program, kegiatan, subkegiatan, dan penanggung jawab dengan kutipan halaman/sheet',
    ],
  },
  ekstraksi_kinerja: {
    title: 'Ekstraksi Kinerja Terstruktur',
    subtitle:
      'Mengidentifikasi butir kinerja secara bertahap per chunk dan menyertakan posisi sumber agar dapat disimpan ke daftar Tahap 2.',
    checklist: [
      'Pemisahan ketat kutipan dokumen vs interpretasi',
      'Mencatat lokasi dokumen, kategori, halaman/sheet, nomor baris, dan huruf kolom',
      'Butir yang berhasil diekstrak dapat ditinjau dan disimpan ke ruang Dokumen Perencanaan',
    ],
  },
  analisis_keterkaitan: {
    title: 'Analisis Keterkaitan & Logika Pohon Kinerja',
    subtitle:
      'Menguji logika outcome, output, dan kontribusi antarlevel — bukan sekadar urutan administratif tujuan-program-kegiatan.',
    checklist: [
      'Hubungan logis tujuan–sasaran dan kesesuaian indikator terhadap sasaran',
      'Kontribusi hasil kinerja antarlevel (Level 1–5) serta prasyarat keberhasilan',
      'Hubungan lintas bidang (crosscutting) dan deteksi sasaran tanpa dukungan hasil di bawahnya',
    ],
  },
  analisis_konsistensi: {
    title: 'Analisis Konsistensi Lintas Dokumen',
    subtitle:
      'Membandingkan Renstra, Renja, IKU, Perjanjian Kinerja, LKIP, dan data proyek secara substansial dan kontekstual.',
    checklist: [
      'Deteksi perbedaan nama indikator, definisi operasional, formula, satuan, baseline, dan target',
      'Pemeriksaan periode perencanaan dan keselarasan rumusan sasaran',
      'Menelaah substansi indikator (tidak memvonis berbeda hanya karena variasi redaksi)',
    ],
  },
  analisis_kesenjangan: {
    title: 'Analisis Kesenjangan Kinerja & Dokumen',
    subtitle:
      'Mengidentifikasi kelengkapan elemen kinerja serta dokumen sumber yang belum tersedia beserta alasan tiap temuan.',
    checklist: [
      'Indikator tanpa definisi operasional, formula, satuan, target, atau sumber data',
      'Sasaran tanpa hubungan kontribusi serta kegiatan/subkegiatan yang kontribusinya belum jelas',
      'Kategori dokumen perencanaan pokok (RPJMD, Renstra, Renja, IKU, PK, LKIP) yang belum diunggah',
    ],
  },
  rekomendasi_ai: {
    title: 'Rekomendasi AI',
    subtitle: 'Sintesis usulan perbaikan yang dapat diterima, diedit, ditolak, atau diterapkan.',
    checklist: [],
  },
};

const DEFAULT_AI_SETTINGS: AiSettings = {
  selectedModelId: 'gemini-4-hydrogen',
  thinkingPreference: 'MEDIUM',
  chunkSizeChars: 8000,
  maxChunksPerRun: 6,
  requireConsentEachRun: true,
  updatedAt: new Date().toISOString(),
};

export function AiAnalysisCenterView({
  activeSection,
  bundle,
  onNavigate,
  onSaveBundle,
  onNotify,
}: AiAnalysisCenterViewProps) {
  const [backendConfig, setBackendConfig] = useState<AiBackendConfigResponse | null>(null);
  const [aiSettings, setAiSettings] = useState<AiSettings>(DEFAULT_AI_SETTINGS);
  const [docs, setDocs] = useState<PlanningDocument[]>([]);
  const [extractions, setExtractions] = useState<Record<string, DocumentExtraction>>({});
  const [stage2Items, setStage2Items] = useState<ExtractedPerformanceInfo[]>([]);
  const [analyses, setAnalyses] = useState<AiAnalysisResult[]>([]);
  const [usageLogs, setUsageLogs] = useState<AiUsageLog[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(true);

  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [consentOpen, setConsentOpen] = useState(false);
  const [pendingAnalysisType, setPendingAnalysisType] = useState<AiAnalysisType | null>(null);

  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<ChunkedRunProgress | null>(null);
  const [lastError, setLastError] = useState<{ code: string; message: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);
  const [historyTypeFilter, setHistoryTypeFilter] = useState<string>('semua');
  const [applyModalRec, setApplyModalRec] = useState<AiRecommendationItem | null>(null);

  const [testingConn, setTestingConn] = useState(false);
  const [connResult, setConnResult] = useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingWorkspace(true);
    try {
      const [cfg, savedSettings] = await Promise.all([
        fetchBackendAiConfig().catch(() => null),
        projectRepository.getAiSettings(),
      ]);
      if (cfg) {
        setBackendConfig(cfg);
      }

      const resolvedSettings: AiSettings = savedSettings ?? {
        ...DEFAULT_AI_SETTINGS,
        selectedModelId: cfg?.defaultModelId ?? DEFAULT_AI_SETTINGS.selectedModelId,
        chunkSizeChars: cfg?.defaultChunkSizeChars ?? DEFAULT_AI_SETTINGS.chunkSizeChars,
        maxChunksPerRun: cfg?.defaultMaxChunksPerRun ?? DEFAULT_AI_SETTINGS.maxChunksPerRun,
      };
      // Ensure model still exists in backend config
      if (cfg && !cfg.models.some((m) => m.id === resolvedSettings.selectedModelId)) {
        resolvedSettings.selectedModelId = cfg.defaultModelId;
      }
      setAiSettings(resolvedSettings);

      if (!bundle) {
        setDocs([]);
        setExtractions({});
        setStage2Items([]);
        setAnalyses([]);
        setUsageLogs([]);
        return;
      }

      const [projDocs, projStage2, projAnalyses, projLogs] = await Promise.all([
        projectRepository.listPlanningDocuments(bundle.project.id),
        projectRepository.listExtractedInfo(bundle.project.id),
        projectRepository.listAiAnalyses(bundle.project.id),
        projectRepository.listAiUsageLogs(bundle.project.id),
      ]);

      const extEntries = await Promise.all(
        projDocs.map(async (d) => [d.id, await projectRepository.getDocumentExtraction(d.id)] as const)
      );
      const extMap: Record<string, DocumentExtraction> = {};
      for (const [id, ext] of extEntries) {
        if (ext) extMap[id] = ext;
      }

      setDocs(projDocs);
      setExtractions(extMap);
      setStage2Items(projStage2);
      setAnalyses(projAnalyses);
      setUsageLogs(projLogs);

      setSelectedDocIds((prev) => {
        const validPrev = prev.filter((id) => projDocs.some((d) => d.id === id));
        if (validPrev.length > 0) return validPrev;
        return projDocs
          .filter((d) => d.extractionStatus === 'berhasil')
          .map((d) => d.id);
      });

      setSelectedHistoryId((prev) =>
        prev && projAnalyses.some((a) => a.analysisId === prev)
          ? prev
          : projAnalyses[0]?.analysisId ?? null
      );
    } finally {
      setLoadingWorkspace(false);
    }
  }, [bundle]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  const selectedDocs = useMemo(
    () => docs.filter((d) => selectedDocIds.includes(d.id)),
    [docs, selectedDocIds]
  );

  const chunkPreview = useMemo(() => {
    return buildChunksFromSelectedDocuments({
      selectedDocs,
      extractionsByDocId: extractions,
      chunkSizeChars: aiSettings.chunkSizeChars,
      maxChunksPerRun: aiSettings.maxChunksPerRun,
    });
  }, [selectedDocs, extractions, aiSettings.chunkSizeChars, aiSettings.maxChunksPerRun]);

  const missingCategories = useMemo(
    () => detectMissingDocumentCategories(docs),
    [docs]
  );

  const dashboardMetrics = useMemo(() => {
    let totalFacts = 0;
    let totalInterps = 0;
    let totalMissing = 0;
    let recPending = 0;
    let recAccepted = 0;
    let recRejected = 0;
    for (const a of analyses) {
      totalFacts += a.facts.length;
      totalInterps += a.interpretations.length;
      totalMissing += a.missingInformation.length;
      for (const r of a.recommendations) {
        if (r.verificationStatus === 'diterima') recAccepted += 1;
        else if (r.verificationStatus === 'ditolak') recRejected += 1;
        else recPending += 1;
      }
    }
    const totalTokens = usageLogs.reduce((sum, l) => sum + (l.totalTokens ?? 0), 0);
    return {
      totalAnalyses: analyses.length,
      totalFacts,
      totalInterps,
      totalMissing,
      recPending,
      recAccepted,
      recRejected,
      totalTokens,
    };
  }, [analyses, usageLogs]);

  const toggleDocSelection = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  const requestStartAnalysis = (analysisType: AiAnalysisType) => {
    setLastError(null);
    if (!bundle) return;
    if (selectedDocs.length === 0) {
      onNotify('warning', 'Pilih minimal satu dokumen', 'Centang dokumen sumber yang akan dianalisis.');
      return;
    }
    if (chunkPreview.chunks.length === 0) {
      onNotify(
        'warning',
        'Dokumen terpilih belum memiliki teks terbaca',
        'Pastikan dokumen berstatus Berhasil diekstrak dan bukan scan kosong.'
      );
      return;
    }
    setPendingAnalysisType(analysisType);
    if (aiSettings.requireConsentEachRun) {
      setConsentOpen(true);
    } else {
      executeAnalysis(analysisType);
    }
  };

  const executeAnalysis = async (analysisType: AiAnalysisType) => {
    if (!bundle) return;
    setConsentOpen(false);
    setPendingAnalysisType(null);
    setIsRunning(true);
    setLastError(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await runChunkedAiAnalysis({
        bundle,
        analysisType,
        selectedDocs,
        allProjectDocs: docs,
        extractionsByDocId: extractions,
        stage2Items,
        settings: aiSettings,
        userConsentedAt: new Date().toISOString(),
        onProgress: setProgress,
        signal: controller.signal,
      });

      await loadWorkspaceData();
      setSelectedHistoryId(result.analysisId);
      onNotify(
        'success',
        'Analisis AI selesai disimpan',
        `${result.facts.length} fakta · ${result.findings.length} temuan · ${result.recommendations.length} rekomendasi`
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        onNotify('info', 'Analisis AI dibatalkan pengguna');
      } else if (err instanceof ClientAiApiError) {
        setLastError({ code: err.errorCode, message: err.message });
        onNotify('error', 'Analisis AI dihentikan', err.message);
      } else {
        const msg = err instanceof Error ? err.message : 'Terjadi kendala tidak terduga.';
        setLastError({ code: 'UNKNOWN_ERROR', message: msg });
        onNotify('error', 'Analisis AI gagal', msg);
      }
      const logs = await projectRepository.listAiUsageLogs(bundle.project.id);
      setUsageLogs(logs);
    } finally {
      setIsRunning(false);
      setProgress(null);
      abortRef.current = null;
    }
  };

  const handleSaveFactToStage2 = async (fact: AiFactItem) => {
    if (!bundle) return;
    const now = new Date().toISOString();
    const doc = docs.find((d) => d.id === fact.citation.documentId);
    await projectRepository.upsertExtractedInfo({
      id: `info-ai-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      projectId: bundle.project.id,
      documentId: fact.citation.documentId,
      infoType: mapFactElementToStage2Type(fact.elementType),
      originalText: fact.citation.quote || fact.statement,
      editedText: fact.statement !== fact.citation.quote ? fact.statement : undefined,
      isUserEdited: false,
      sourceRef: {
        documentId: fact.citation.documentId,
        documentName: fact.citation.documentName,
        category: doc?.category ?? 'Lainnya',
        pageOrSheet: fact.citation.pageOrSheet,
        rowNumber: fact.citation.rowNumber,
        columnLetter: fact.citation.columnLetter,
        sourceQuote: fact.citation.quote,
      },
      verificationStatus: 'belum_diperiksa',
      reviewNote: 'Diekstrak melalui AI Analysis Engine Tahap 3 (menunggu pemeriksaan).',
      linkedTargets: [],
      createdAt: now,
      updatedAt: now,
    });
    const updatedStage2 = await projectRepository.listExtractedInfo(bundle.project.id);
    setStage2Items(updatedStage2);
    onNotify('success', 'Butir fakta disimpan ke daftar Tahap 2', fact.label);
  };

  const handleUpdateRecommendation = async (
    analysisId: string,
    updatedRec: AiRecommendationItem
  ) => {
    const target = analyses.find((a) => a.analysisId === analysisId);
    if (!target) return;

    const nextRecs = target.recommendations.map((r) =>
      r.id === updatedRec.id ? updatedRec : r
    );
    const allReviewed = nextRecs.every((r) => r.verificationStatus !== 'belum_diperiksa');
    const anyReviewed = nextRecs.some((r) => r.verificationStatus !== 'belum_diperiksa');
    const allRejected = nextRecs.length > 0 && nextRecs.every((r) => r.verificationStatus === 'ditolak');

    const nextStatus = allRejected
      ? 'ditolak'
      : allReviewed
      ? 'terverifikasi'
      : anyReviewed
      ? 'sebagian_diverifikasi'
      : 'belum_diperiksa';

    const updatedAnalysis: AiAnalysisResult = {
      ...target,
      recommendations: nextRecs,
      verificationStatus: nextStatus,
      updatedAt: new Date().toISOString(),
    };
    await projectRepository.saveAiAnalysis(updatedAnalysis);
    await projectRepository.appendAuditLog({
      id: `log-rec-${Date.now()}`,
      projectId: target.projectId,
      entityType: 'AiRecommendation',
      entityId: updatedRec.id,
      action: 'update',
      summary: `Status rekomendasi "${updatedRec.temuan}" diubah menjadi ${updatedRec.verificationStatus}.`,
      timestamp: new Date().toISOString(),
    });
    setAnalyses((prev) =>
      prev.map((a) => (a.analysisId === analysisId ? updatedAnalysis : a))
    );
    onNotify('success', 'Status rekomendasi diperbarui');
  };

  const handleConfirmApplyToPhase1 = async (payload: ApplyRecommendationActionPayload) => {
    if (!bundle) return;
    const now = new Date().toISOString();
    const { recommendation, mode, targetNodeId, targetIndicatorId, newLevel, newTitle, newDetail, unit } = payload;
    let appliedSummary = '';
    let nextNodes = [...bundle.nodes];
    let nextIndicators = [...bundle.indicators];
    let nextCascading = [...bundle.cascading];

    if (mode === 'update_node' && targetNodeId) {
      nextNodes = nextNodes.map((n) => {
        if (n.id !== targetNodeId) return n;
        const nextNote = [
          n.analysisNotes,
          `[Rekomendasi AI · ${recommendation.referensiDokumen}]: ${newDetail}`,
        ]
          .filter(Boolean)
          .join('\n\n');
        const nextRefs = n.sourceReferences.some(
          (sr) => sr.documentTitle === recommendation.referensiDokumen
        )
          ? n.sourceReferences
          : [
              ...n.sourceReferences,
              {
                documentTitle: recommendation.referensiDokumen,
                pageOrSheet: recommendation.evidenceCitations[0]?.pageOrSheet ?? '-',
              },
            ];
        return {
          ...n,
          analysisNotes: nextNote,
          sourceReferences: nextRefs,
          updatedAt: now,
        };
      });
      appliedSummary = `Catatan & referensi ditambahkan ke simpul (${newTitle}).`;
    } else if (mode === 'create_node') {
      const levelNum = newLevel ?? 3;
      const lvlCfg = bundle.project.levelConfigs.find((l) => l.level === levelNum);
      const newNode: PerformanceNode = {
        id: `node-ai-${Date.now()}`,
        projectId: bundle.project.id,
        level: levelNum,
        levelType: lvlCfg?.outcomeCategory ?? 'Intermediate Outcome',
        title: newTitle,
        description: newDetail,
        responsible: 'Belum ditetapkan',
        indicatorIds: [],
        targetIds: [],
        sourceReferences: [
          {
            documentTitle: recommendation.referensiDokumen,
            pageOrSheet: recommendation.evidenceCitations[0]?.pageOrSheet ?? '-',
          },
        ],
        position: { x: 160 + (nextNodes.length % 4) * 320, y: (levelNum - 1) * 210 + 40 },
        analysisNotes: `Dibuat dari rekomendasi AI: ${recommendation.temuan}`,
        verificationStatus: 'perlu_pemeriksaan',
        createdAt: now,
        updatedAt: now,
      };
      nextNodes.push(newNode);
      appliedSummary = `Simpul Level ${levelNum} baru dibuat: "${newTitle}".`;
    } else if (mode === 'update_indicator' && targetIndicatorId) {
      nextIndicators = nextIndicators.map((ind) =>
        ind.id === targetIndicatorId
          ? {
              ...ind,
              operationalDefinition: newDetail,
              updatedAt: now,
            }
          : ind
      );
      appliedSummary = `Definisi operasional indikator diperbarui.`;
    } else if (mode === 'create_indicator') {
      const newInd: Indicator = {
        id: `ind-ai-${Date.now()}`,
        projectId: bundle.project.id,
        name: newTitle,
        operationalDefinition: newDetail,
        formula: '',
        unit: unit || 'Persen (%)',
        indicatorType: 'IKK',
        dataSource: recommendation.referensiDokumen,
        responsible: 'Belum ditetapkan',
        baseline: '',
        nodeIds: targetNodeId ? [targetNodeId] : [],
        createdAt: now,
        updatedAt: now,
      };
      nextIndicators.push(newInd);
      appliedSummary = `Indikator baru ditambahkan ke Kamus Indikator: "${newTitle}".`;
    } else if (mode === 'add_cascading') {
      const refNode = nextNodes.find((n) => n.id === targetNodeId);
      nextCascading.push({
        id: `cas-ai-${Date.now()}`,
        projectId: bundle.project.id,
        nodeId: refNode?.id ?? '',
        level: refNode?.level ?? 4,
        strategicGoal: refNode?.title ?? newTitle,
        programName: newTitle,
        activityName: newDetail.slice(0, 120),
        subActivityName: '',
        responsible: refNode?.responsible ?? 'Belum ditetapkan',
        renstraRef: recommendation.referensiDokumen,
        notes: recommendation.kutipanBukti,
        createdAt: now,
        updatedAt: now,
      });
      appliedSummary = `Entri cascading baru ditambahkan.`;
    }

    await onSaveBundle({
      ...bundle,
      nodes: nextNodes,
      indicators: nextIndicators,
      cascading: nextCascading,
    });

    await handleUpdateRecommendation(recommendation.analysisId, {
      ...recommendation,
      verificationStatus: 'diterima',
      appliedToPhase1: true,
      appliedSummary,
      updatedAt: now,
    });

    onNotify('success', 'Rekomendasi diterapkan ke proyek', appliedSummary);
  };

  const handleSaveSettings = async (next: AiSettings) => {
    setAiSettings(next);
    await projectRepository.saveAiSettings(next);
    onNotify('success', 'Pengaturan AI disimpan');
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    setConnResult(null);
    try {
      const res = await runConnectionTest(
        bundle?.project.id ?? 'global',
        aiSettings.selectedModelId
      );
      setConnResult({
        ok: true,
        message: `Koneksi berhasil ke model ${res.modelId}.`,
        latencyMs: res.latencyMs,
      });
      onNotify('success', 'Tes koneksi Gemini berhasil', `Latensi ${res.latencyMs} ms`);
      if (bundle) {
        setUsageLogs(await projectRepository.listAiUsageLogs(bundle.project.id));
      }
    } catch (err) {
      const msg =
        err instanceof ClientAiApiError ? err.message : 'Gagal menguji koneksi Gemini API.';
      setConnResult({ ok: false, message: msg });
      onNotify('error', 'Tes koneksi gagal', msg);
      if (bundle) {
        setUsageLogs(await projectRepository.listAiUsageLogs(bundle.project.id));
      }
    } finally {
      setTestingConn(false);
    }
  };

  if (!bundle) {
    return (
      <div className="p-6 max-w-5xl mx-auto">
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
          <h3 className="text-base font-bold text-slate-900">Belum Ada Proyek Aktif</h3>
          <p className="text-xs text-slate-600">
            Pilih atau buat proyek perencanaan terlebih dahulu untuk menggunakan AI Analysis Center.
          </p>
        </div>
      </div>
    );
  }

  const activeAnalysisType = MENU_TO_ANALYSIS_TYPE[activeSection];
  const latestForRunner = activeAnalysisType
    ? analyses.find((a) => a.analysisType === activeAnalysisType) ?? null
    : null;
  const inspectedHistory =
    analyses.find((a) => a.analysisId === selectedHistoryId) ?? analyses[0] ?? null;
  const filteredHistory =
    historyTypeFilter === 'semua'
      ? analyses
      : analyses.filter((a) => a.analysisType === historyTypeFilter);

  return (
    <div className="p-4 lg:p-6 max-w-7xl mx-auto space-y-6">
      {/* Shared Top Workspace Context Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 space-y-0.5">
          <h2 className="text-base font-bold text-slate-900 truncate">
            AI Analysis Center — {bundle.project.name}
          </h2>
          <p className="text-xs text-slate-500">
            Analisis diproses melalui backend Gemini API (model aktif:{' '}
            <span className="font-mono font-semibold text-slate-700">
              {aiSettings.selectedModelId}
            </span>
            ) · Hanya memproses dokumen yang Anda pilih
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {backendConfig && !backendConfig.serverKeyConfigured && (
            <button
              type="button"
              onClick={() => onNavigate('ai-settings')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg whitespace-nowrap shrink-0"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Kunci Server Belum Diatur</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('documents')}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            Kelola Dokumen ({docs.length})
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ai-settings')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>Pengaturan AI</span>
          </button>
        </div>
      </div>

      {/* Live Progress / Error Banner */}
      {isRunning && progress && (
        <div className="bg-white border border-[#0F2547]/30 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5 flex-1 min-w-[240px]">
            <div className="flex items-center justify-between text-xs font-semibold text-[#0F2547]">
              <span>{progress.message}</span>
              <span className="font-mono tabular-nums">
                {progress.currentChunk}/{progress.totalChunks}
              </span>
            </div>
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#0F2547] transition-all duration-200"
                style={{
                  width: `${Math.round(
                    (progress.currentChunk / Math.max(1, progress.totalChunks)) * 100
                  )}%`,
                }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 whitespace-nowrap shrink-0"
          >
            <Square className="w-3.5 h-3.5" />
            <span>Hentikan</span>
          </button>
        </div>
      )}

      {lastError && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex flex-wrap items-start justify-between gap-3 text-xs">
          <div className="space-y-1 text-rose-900">
            <p className="font-bold">Kendala Analisis AI ({lastError.code})</p>
            <p>{lastError.message}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {lastError.code === 'RESOURCE_EXHAUSTED' &&
              aiSettings.selectedModelId !== 'gemini-3.1-flash-lite' && (
                <button
                  type="button"
                  onClick={() =>
                    handleSaveSettings({
                      ...aiSettings,
                      selectedModelId: 'gemini-3.1-flash-lite',
                    })
                  }
                  className="px-3 py-1.5 font-semibold text-white bg-[#0F2547] rounded-lg whitespace-nowrap shrink-0"
                >
                  Beralih ke Model Lite
                </button>
              )}
            <button
              type="button"
              onClick={() => setLastError(null)}
              className="px-3 py-1.5 font-medium text-rose-800 bg-white border border-rose-200 rounded-lg whitespace-nowrap shrink-0"
            >
              Tutup
            </button>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* 1. DASHBOARD ANALISIS                                                */}
      {/* ==================================================================== */}
      {activeSection === 'ai-dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs text-slate-500">Total Sesi Analisis</p>
              <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {dashboardMetrics.totalAnalyses}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                {docs.filter((d) => d.extractionStatus === 'berhasil').length} dokumen siap analisis
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs text-slate-500">Fakta vs Interpretasi</p>
              <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {dashboardMetrics.totalFacts} / {dashboardMetrics.totalInterps}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                {dashboardMetrics.totalMissing} butir tidak ditemukan
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs text-slate-500">Rekomendasi AI</p>
              <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {dashboardMetrics.recPending}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                Menunggu tinjauan · {dashboardMetrics.recAccepted} diterima ·{' '}
                {dashboardMetrics.recRejected} ditolak
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs text-slate-500">Pemakaian Token Terkini</p>
              <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {dashboardMetrics.totalTokens.toLocaleString('id-ID')}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                {usageLogs.length} panggilan API tercatat
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Quick Modules */}
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">Modul Analisis AI Kinerja OPD</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(
                  [
                    {
                      section: 'ai-document-analysis',
                      title: 'Analisis Dokumen',
                      desc: 'Bedah isu strategis, tujuan, sasaran, indikator, program, dan kutipan bukti.',
                    },
                    {
                      section: 'ai-extraction',
                      title: 'Ekstraksi Kinerja',
                      desc: 'Ekstrak 15 elemen kinerja ke daftar terstruktur lengkap dengan posisi baris/kolom.',
                    },
                    {
                      section: 'ai-linkage',
                      title: 'Analisis Keterkaitan',
                      desc: 'Uji logika outcome–output, prasyarat keberhasilan, dan hubungan lintas bidang.',
                    },
                    {
                      section: 'ai-consistency',
                      title: 'Analisis Konsistensi',
                      desc: 'Bandingkan definisi, formula, satuan, baseline, dan target antar dokumen.',
                    },
                    {
                      section: 'ai-gaps',
                      title: 'Analisis Kesenjangan',
                      desc: 'Deteksi indikator tanpa definisi/target, sasaran tanpa dukungan, dan dokumen kosong.',
                    },
                    {
                      section: 'ai-recommendations',
                      title: 'Rekomendasi AI',
                      desc: 'Tinjau, terima, edit, tolak, atau terapkan rekomendasi secara terkonfirmasi.',
                    },
                  ] as Array<{ section: AiMenuSectionId; title: string; desc: string }>
                ).map((card) => (
                  <button
                    key={card.section}
                    type="button"
                    onClick={() => onNavigate(card.section)}
                    className="p-4 text-left border border-slate-200 rounded-xl hover:border-[#0F2547] hover:bg-slate-50/70 transition-colors space-y-1"
                  >
                    <p className="text-sm font-semibold text-slate-900">{card.title}</p>
                    <p className="text-xs text-slate-600 leading-relaxed">{card.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Missing Documents & Latest History */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">Kesiapan Dokumen Sumber</h3>
              {missingCategories.length > 0 ? (
                <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-lg space-y-1.5 text-xs">
                  <p className="font-semibold text-amber-900">
                    Kategori Dokumen Belum Diunggah ({missingCategories.length}):
                  </p>
                  <p className="text-amber-800">{missingCategories.join(', ')}</p>
                  <button
                    type="button"
                    onClick={() => onNavigate('documents')}
                    className="mt-1 font-semibold text-[#0F2547] underline"
                  >
                    Unggah di Dokumen Perencanaan
                  </button>
                </div>
              ) : (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
                  Seluruh kategori dokumen perencanaan pokok (RPJMD, Renstra, Renja, IKU, PK, LKIP)
                  telah tersedia.
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-600">Analisis Terakhir</h4>
                  <button
                    type="button"
                    onClick={() => onNavigate('ai-history')}
                    className="text-xs font-medium text-[#0F2547] hover:underline"
                  >
                    Lihat Semua
                  </button>
                </div>
                {analyses.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Belum ada riwayat analisis untuk proyek ini.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {analyses.slice(0, 4).map((a) => (
                      <button
                        key={a.analysisId}
                        type="button"
                        onClick={() => {
                          setSelectedHistoryId(a.analysisId);
                          onNavigate('ai-history');
                        }}
                        className="w-full px-3 py-2.5 text-left hover:bg-slate-50 space-y-0.5"
                      >
                        <p className="text-xs font-semibold text-slate-900 truncate">{a.title}</p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          {a.findings.length} temuan · {a.recommendations.length} rekomendasi ·{' '}
                          {new Date(a.createdAt).toLocaleDateString('id-ID')}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* 2-6. RUNNER WORKSPACES (DOKUMEN, EKSTRAKSI, KETERKAITAN, KONSISTENSI, KESENJANGAN) */}
      {/* ==================================================================== */}
      {activeAnalysisType && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            {/* Left: Explicit Document Selector & Runner Controls */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {RUNNER_GUIDANCE[activeAnalysisType].title}
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {RUNNER_GUIDANCE[activeAnalysisType].subtitle}
                </p>
              </div>

              <ul className="space-y-1.5 text-xs text-slate-600 border-t border-slate-100 pt-3">
                {RUNNER_GUIDANCE[activeAnalysisType].checklist.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="font-mono text-[11px] text-slate-400 mt-0.5">
                      0{idx + 1}.
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <div className="border-t border-slate-100 pt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">
                    Pilih Dokumen Sumber ({selectedDocs.length}/{docs.length})
                  </span>
                  {docs.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedDocIds(
                          selectedDocIds.length === docs.length ? [] : docs.map((d) => d.id)
                        )
                      }
                      className="text-xs text-[#0F2547] hover:underline"
                    >
                      {selectedDocIds.length === docs.length ? 'Kosongkan' : 'Pilih Semua'}
                    </button>
                  )}
                </div>

                {loadingWorkspace ? (
                  <p className="text-xs text-slate-500">Memuat daftar dokumen...</p>
                ) : docs.length === 0 ? (
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 space-y-2">
                    <p>Belum ada dokumen perencanaan yang diunggah pada proyek ini.</p>
                    <button
                      type="button"
                      onClick={() => onNavigate('documents')}
                      className="px-3 py-1.5 font-semibold text-white bg-[#0F2547] rounded-lg"
                    >
                      Unggah Dokumen Tahap 2
                    </button>
                  </div>
                ) : (
                  <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {docs.map((doc) => {
                      const isChecked = selectedDocIds.includes(doc.id);
                      const isScanOrFailed =
                        doc.extractionStatus === 'perlu_ocr' || doc.extractionStatus === 'gagal';
                      return (
                        <label
                          key={doc.id}
                          className={`flex items-start gap-2.5 px-3 py-2.5 text-xs cursor-pointer ${
                            isScanOrFailed ? 'bg-amber-50/50' : 'hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleDocSelection(doc.id)}
                            className="mt-0.5 rounded border-slate-300 text-[#0F2547]"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="font-medium text-slate-800 truncate">
                              {doc.title || doc.fileName}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {doc.category} · {doc.pageOrSheetCount} hal/sheet ·{' '}
                              {doc.extractionStatus === 'berhasil'
                                ? 'Siap dianalisis'
                                : doc.extractionStatus === 'perlu_ocr'
                                ? 'Perlu OCR (teks kosong)'
                                : doc.extractionStatus}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}

                {selectedDocs.length > 0 && (
                  <div className="text-[11px] text-slate-500 space-y-0.5 tabular-nums pt-1">
                    <p>
                      Estimasi pemrosesan:{' '}
                      <span className="font-mono font-semibold text-slate-800">
                        {chunkPreview.chunks.length}
                      </span>{' '}
                      dari{' '}
                      <span className="font-mono">{chunkPreview.totalAvailableChunks}</span> chunk
                      (maks {aiSettings.maxChunksPerRun} chunk/sesi).
                    </p>
                    {chunkPreview.truncatedByLimit && (
                      <p className="text-amber-700">
                        Sebagian chunk dibatasi oleh batas pemrosesan saat ini (dapat diubah di
                        Pengaturan AI).
                      </p>
                    )}
                    {chunkPreview.skippedScanDocs.length > 0 && (
                      <p className="text-amber-700">
                        {chunkPreview.skippedScanDocs.length} dokumen scan/kosong dilewati otomatis.
                      </p>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={isRunning || selectedDocs.length === 0 || chunkPreview.chunks.length === 0}
                onClick={() => requestStartAnalysis(activeAnalysisType)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0F2547] rounded-lg hover:bg-[#193766] disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                <span>
                  {isRunning
                    ? 'Sedang Menganalisis...'
                    : `Jalankan ${ANALYSIS_TYPE_LABELS[activeAnalysisType]}`}
                </span>
              </button>
            </div>

            {/* Right 2 columns: Latest Analysis Output */}
            <div className="lg:col-span-2">
              {latestForRunner ? (
                <AiResultViewer
                  analysis={latestForRunner}
                  onSaveFactToStage2={handleSaveFactToStage2}
                  onJumpToRecommendations={() => onNavigate('ai-recommendations')}
                  onUpdateRecommendationStatus={(rec, status) =>
                    handleUpdateRecommendation(rec.analysisId, {
                      ...rec,
                      verificationStatus: status,
                      updatedAt: new Date().toISOString(),
                    })
                  }
                />
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                  <FileSearch className="w-8 h-8 text-slate-300 mx-auto" />
                  <h4 className="text-sm font-bold text-slate-900">
                    Belum Ada Hasil {ANALYSIS_TYPE_LABELS[activeAnalysisType]}
                  </h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                    Pilih dokumen perencanaan di panel kiri, lalu tekan tombol Jalankan Analisis.
                    Setiap kesimpulan wajib menyertakan kutipan dan posisi sumber atau menyatakan
                    bahwa informasi tidak ditemukan.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* 7. REKOMENDASI AI                                                    */}
      {/* ==================================================================== */}
      {activeSection === 'ai-recommendations' && (
        <AiRecommendationsPanel
          analyses={analyses}
          onUpdateRecommendation={handleUpdateRecommendation}
          onOpenApplyModal={(rec) => setApplyModalRec(rec)}
          onReanalyzeParent={(analysis) => {
            setSelectedDocIds(analysis.sourceDocuments.map((d) => d.documentId));
            const targetMenu = ANALYSIS_TYPE_TO_MENU[analysis.analysisType] ?? 'ai-document-analysis';
            onNavigate(targetMenu);
            requestStartAnalysis(analysis.analysisType);
          }}
        />
      )}

      {/* ==================================================================== */}
      {/* 8. RIWAYAT ANALISIS                                                  */}
      {/* ==================================================================== */}
      {activeSection === 'ai-history' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[#0F2547]" />
                <h3 className="text-sm font-bold text-slate-900">
                  Arsip Riwayat Analisis ({analyses.length})
                </h3>
              </div>
            </div>
            <p className="text-xs text-slate-500">
              Setiap sesi analisis disimpan permanen beserta struktur JSON tervalidasi tanpa
              menghapus hasil analisis sebelumnya.
            </p>

            <select
              value={historyTypeFilter}
              onChange={(e) => setHistoryTypeFilter(e.target.value)}
              aria-label="Filter jenis analisis di riwayat"
              className="w-full text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-800"
            >
              <option value="semua">Semua Jenis Analisis</option>
              {Object.entries(ANALYSIS_TYPE_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>

            {filteredHistory.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Belum ada riwayat analisis tersimpan.
              </p>
            ) : (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
                {filteredHistory.map((item) => {
                  const isActive = inspectedHistory?.analysisId === item.analysisId;
                  return (
                    <button
                      key={item.analysisId}
                      type="button"
                      onClick={() => setSelectedHistoryId(item.analysisId)}
                      className={`w-full px-3.5 py-3 text-left transition-colors space-y-1 ${
                        isActive ? 'bg-slate-100' : 'hover:bg-slate-50'
                      }`}
                    >
                      <p className="text-xs font-bold text-slate-900 truncate">{item.title}</p>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
                        <span>{ANALYSIS_TYPE_LABELS[item.analysisType]}</span>
                        <span>·</span>
                        <span>{item.findings.length} temuan</span>
                        <span>·</span>
                        <span>{item.recommendations.length} rekom</span>
                      </div>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        {new Date(item.createdAt).toLocaleString('id-ID')} · Status{' '}
                        {item.verificationStatus}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-2">
            {inspectedHistory ? (
              <AiResultViewer
                analysis={inspectedHistory}
                onSaveFactToStage2={handleSaveFactToStage2}
                onJumpToRecommendations={() => onNavigate('ai-recommendations')}
                onUpdateRecommendationStatus={(rec, status) =>
                  handleUpdateRecommendation(rec.analysisId, {
                    ...rec,
                    verificationStatus: status,
                    updatedAt: new Date().toISOString(),
                  })
                }
              />
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
                <Layers className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">
                  Pilih salah satu entri riwayat untuk melihat rincian hasil dan JSON tervalidasi.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* 9. PENGATURAN AI                                                     */}
      {/* ==================================================================== */}
      {activeSection === 'ai-settings' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Server Connection & Model Selection */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0F2547]" />
                <h3 className="text-sm font-bold text-slate-900">
                  Konfigurasi Model &amp; Koneksi Backend Server
                </h3>
              </div>

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1 text-xs">
                <p className="font-semibold text-slate-800">
                  Status Kunci API Server:{' '}
                  {backendConfig?.serverKeyConfigured ? (
                    <span className="text-emerald-700">Terkonfigurasi Aman di Server</span>
                  ) : (
                    <span className="text-amber-700">Belum Terdeteksi di Environment Server</span>
                  )}
                </p>
                <p className="text-slate-600 leading-relaxed">
                  Kunci Gemini API hanya diakses di sisi backend server melalui panel{' '}
                  <strong>Settings &gt; Secrets</strong> dan tidak pernah dikirim atau disimpan
                  di browser.
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Pilih Model Aktif (dari Konfigurasi Backend)
                </label>
                <select
                  value={aiSettings.selectedModelId}
                  onChange={(e) =>
                    handleSaveSettings({ ...aiSettings, selectedModelId: e.target.value })
                  }
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 bg-white"
                >
                  {(backendConfig?.models ?? [
                    {
                      id: 'gemini-4-hydrogen',
                      label: 'Gemini 4 Hydrogen (Standar Utama)',
                      description: '',
                      tier: 'standard',
                      supportsThinkingLevel: true,
                      recommendedFor: '',
                    },
                  ]).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.id})
                    </option>
                  ))}
                </select>
                {backendConfig?.models.find((m) => m.id === aiSettings.selectedModelId) && (
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {
                      backendConfig.models.find((m) => m.id === aiSettings.selectedModelId)
                        ?.description
                    }
                  </p>
                )}
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={testingConn}
                  onClick={handleTestConnection}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F2547] rounded-lg hover:bg-[#193766] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testingConn ? 'animate-spin' : ''}`} />
                  <span>{testingConn ? 'Menguji Koneksi...' : 'Tes Koneksi Gemini'}</span>
                </button>

                {connResult && (
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                      connResult.ok ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {connResult.ok ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {connResult.message}
                      {typeof connResult.latencyMs === 'number'
                        ? ` (${connResult.latencyMs} ms)`
                        : ''}
                    </span>
                  </span>
                )}
              </div>
            </div>

            {/* Chunking, Quota Limits & Consent Settings */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#0F2547]" />
                <h3 className="text-sm font-bold text-slate-900">
                  Batas Pemrosesan, Ukuran Chunk &amp; Persetujuan
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Ukuran Chunk ({aiSettings.chunkSizeChars.toLocaleString('id-ID')} karakter)
                  </label>
                  <input
                    type="range"
                    min={backendConfig?.minChunkSizeChars ?? 2500}
                    max={backendConfig?.maxChunkSizeChars ?? 18000}
                    step={500}
                    value={aiSettings.chunkSizeChars}
                    onChange={(e) =>
                      handleSaveSettings({
                        ...aiSettings,
                        chunkSizeChars: Number(e.target.value),
                      })
                    }
                    className="w-full accent-[#0F2547]"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Ukuran lebih kecil lebih aman untuk batas token &amp; kutipan lebih presisi.
                  </p>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Batas Maksimal Chunk per Sesi ({aiSettings.maxChunksPerRun} chunk)
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={backendConfig?.maxChunksHardCap ?? 12}
                    step={1}
                    value={aiSettings.maxChunksPerRun}
                    onChange={(e) =>
                      handleSaveSettings({
                        ...aiSettings,
                        maxChunksPerRun: Number(e.target.value),
                      })
                    }
                    className="w-full accent-[#0F2547]"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Membatasi konsumsi kuota pada dokumen berukuran sangat besar.
                  </p>
                </div>
              </div>

              <div className="text-xs">
                <label className="block font-semibold text-slate-700 mb-1">
                  Kedalaman Penalaran Model (Thinking Level)
                </label>
                <select
                  value={aiSettings.thinkingPreference}
                  onChange={(e) =>
                    handleSaveSettings({
                      ...aiSettings,
                      thinkingPreference: e.target.value as AiThinkingPreference,
                    })
                  }
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800 bg-white"
                >
                  <option value="LOW">Ringkas &amp; Cepat (LOW — Hemat Kuota)</option>
                  <option value="MEDIUM">Seimbang (MEDIUM — Direkomendasikan)</option>
                  <option value="HIGH">Mendalam (HIGH — Analisis Kompleks)</option>
                </select>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiSettings.requireConsentEachRun}
                  onChange={(e) =>
                    handleSaveSettings({
                      ...aiSettings,
                      requireConsentEachRun: e.target.checked,
                    })
                  }
                  className="mt-0.5 rounded border-slate-300 text-[#0F2547]"
                />
                <span className="text-slate-700">
                  Selalu tampilkan dialog persetujuan eksplisit sebelum mengirim dokumen terpilih ke
                  layanan AI eksternal.
                </span>
              </label>
            </div>
          </div>

          {/* Usage Logs Table */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#0F2547]" />
                <h3 className="text-sm font-bold text-slate-900">
                  Riwayat Penggunaan &amp; Penanganan Kuota ({usageLogs.length})
                </h3>
              </div>
            </div>

            {usageLogs.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                Belum ada catatan pemanggilan AI pada proyek ini.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2.5 px-3 font-semibold">Waktu</th>
                      <th className="py-2.5 px-3 font-semibold">Aksi</th>
                      <th className="py-2.5 px-3 font-semibold">Model</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Dok/Chunk</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Token</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Durasi</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {usageLogs.slice(0, 40).map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="py-2 px-3 text-slate-600 font-mono tabular-nums whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString('id-ID')}
                        </td>
                        <td className="py-2 px-3 text-slate-800">
                          {log.actionType === 'test_connection'
                            ? 'Tes Koneksi'
                            : log.actionType === 'synthesize'
                            ? `Sintesis (${log.analysisType ?? '-'})`
                            : `Chunk (${log.analysisType ?? '-'})`}
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-700">{log.modelId}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                          {log.documentCount} / {log.chunkIndex ?? '-'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                          {(log.totalTokens ?? 0).toLocaleString('id-ID')}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                          {log.durationMs} ms
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={
                              log.status === 'berhasil'
                                ? 'text-emerald-700 font-medium'
                                : log.status === 'kuota_habis'
                                ? 'text-amber-700 font-semibold'
                                : 'text-rose-700 font-medium'
                            }
                          >
                            {log.status === 'berhasil'
                              ? 'Berhasil'
                              : log.status === 'kuota_habis'
                              ? `Kuota/Limit (${log.errorCode ?? '429'})`
                              : `Gagal (${log.errorCode ?? 'ERR'})`}
                          </span>
                          {log.errorMessage && (
                            <p className="text-[11px] text-slate-500 truncate max-w-[260px]">
                              {log.errorMessage}
                            </p>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      {pendingAnalysisType && (
        <AiConsentModal
          open={consentOpen}
          analysisType={pendingAnalysisType}
          modelId={aiSettings.selectedModelId}
          selectedDocs={selectedDocs}
          chunkCountToSend={chunkPreview.chunks.length}
          totalChunksAvailable={chunkPreview.totalAvailableChunks}
          onConfirm={() => executeAnalysis(pendingAnalysisType)}
          onCancel={() => {
            setConsentOpen(false);
            setPendingAnalysisType(null);
          }}
        />
      )}

      <AiApplyConfirmationModal
        open={Boolean(applyModalRec)}
        recommendation={applyModalRec}
        bundle={bundle}
        onConfirmApply={handleConfirmApplyToPhase1}
        onClose={() => setApplyModalRec(null)}
      />
    </div>
  );
}
