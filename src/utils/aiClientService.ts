import { projectRepository } from '../repositories/IndexedDbRepository';
import {
  AiAnalysisResult,
  AiAnalysisType,
  AiBackendConfigResponse,
  AiEvidenceCitation,
  AiFactItem,
  AiFindingItem,
  AiInterpretationItem,
  AiMissingInfoItem,
  AiPerformanceElementType,
  AiRecommendationItem,
  AiSettings,
  AiSourceDocumentRef,
  AiUsageLog,
  DocumentExtraction,
  ExtractedPerformanceInfo,
  PlanningDocument,
  ProjectBundle,
} from '../types/models';
import {
  buildChunksFromSelectedDocuments,
  buildCompactProjectSnapshot,
  buildStage2VerifiedItemsPayload,
  detectMissingDocumentCategories,
  DocumentChunk,
} from './aiChunker';

export const MISSING_EVIDENCE_TEXT = 'Tidak ditemukan dalam dokumen yang dianalisis';

export interface BackendAiErrorPayload {
  errorCode?: string;
  userMessage?: string;
  retryable?: boolean;
}

export class ClientAiApiError extends Error {
  status: number;
  errorCode: string;
  retryable: boolean;

  constructor(status: number, errorCode: string, message: string, retryable: boolean) {
    super(message);
    this.status = status;
    this.errorCode = errorCode;
    this.retryable = retryable;
  }
}

export const ANALYSIS_TYPE_LABELS: Record<AiAnalysisType, string> = {
  analisis_dokumen: 'Analisis Dokumen',
  ekstraksi_kinerja: 'Ekstraksi Kinerja',
  analisis_keterkaitan: 'Analisis Keterkaitan',
  analisis_konsistensi: 'Analisis Konsistensi',
  analisis_kesenjangan: 'Analisis Kesenjangan',
  rekomendasi_ai: 'Rekomendasi AI',
};

const VALID_ELEMENT_TYPES = new Set<string>([
  'isu_strategis',
  'kondisi_permasalahan',
  'tugas_dan_fungsi',
  'tujuan',
  'sasaran',
  'indikator',
  'definisi_operasional',
  'formula',
  'satuan',
  'baseline',
  'target',
  'program',
  'kegiatan',
  'subkegiatan',
  'penanggung_jawab',
]);

async function postJson<T>(
  url: string,
  body: unknown,
  signal?: AbortSignal
): Promise<T> {
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

  const data = (await resp.json().catch(() => ({}))) as BackendAiErrorPayload & T;
  if (!resp.ok) {
    throw new ClientAiApiError(
      resp.status,
      data.errorCode ?? 'AI_REQUEST_FAILED',
      data.userMessage ?? `Permintaan ke server AI gagal (${resp.status}).`,
      Boolean(data.retryable)
    );
  }
  return data;
}

export async function fetchBackendAiConfig(): Promise<AiBackendConfigResponse> {
  const resp = await fetch('/api/ai/config');
  if (!resp.ok) {
    throw new ClientAiApiError(
      resp.status,
      'CONFIG_FETCH_FAILED',
      'Gagal membaca konfigurasi AI dari server.',
      true
    );
  }
  return (await resp.json()) as AiBackendConfigResponse;
}

export async function runConnectionTest(
  projectId: string,
  modelId: string
): Promise<{
  ok: boolean;
  modelId: string;
  latencyMs: number;
  usage: { inputTokens: number; outputTokens: number; totalTokens: number };
}> {
  const startedAt = new Date().toISOString();
  try {
    const res = await postJson<{
      ok: boolean;
      modelId: string;
      latencyMs: number;
      usage: { inputTokens: number; outputTokens: number; totalTokens: number };
    }>('/api/ai/test-connection', { modelId });

    await projectRepository.appendAiUsageLog({
      id: `usage-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      projectId,
      actionType: 'test_connection',
      modelId: res.modelId,
      documentCount: 0,
      promptChars: 64,
      inputTokens: res.usage.inputTokens,
      outputTokens: res.usage.outputTokens,
      totalTokens: res.usage.totalTokens,
      durationMs: res.latencyMs,
      status: 'berhasil',
      createdAt: startedAt,
    });
    return res;
  } catch (err) {
    const apiErr =
      err instanceof ClientAiApiError
        ? err
        : new ClientAiApiError(500, 'CONNECTION_ERROR', 'Tes koneksi gagal.', false);
    await projectRepository.appendAiUsageLog({
      id: `usage-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      projectId,
      actionType: 'test_connection',
      modelId,
      documentCount: 0,
      promptChars: 64,
      durationMs: 0,
      status: apiErr.errorCode === 'RESOURCE_EXHAUSTED' ? 'kuota_habis' : 'gagal',
      errorCode: apiErr.errorCode,
      errorMessage: apiErr.message,
      createdAt: startedAt,
    });
    throw apiErr;
  }
}

function normalizeCitation(
  raw: Record<string, unknown> | undefined,
  fallbackId: string,
  allowedDocIds: Set<string>
): AiEvidenceCitation {
  const docId = String(raw?.documentId ?? '').trim();
  const isMissing =
    Boolean(raw?.isMissingEvidence) ||
    !docId ||
    !allowedDocIds.has(docId) ||
    String(raw?.quote ?? '').trim() === '' ||
    String(raw?.quote ?? '').includes(MISSING_EVIDENCE_TEXT);

  return {
    id: fallbackId,
    documentId: allowedDocIds.has(docId) ? docId : '',
    documentName: isMissing
      ? MISSING_EVIDENCE_TEXT
      : String(raw?.documentName ?? MISSING_EVIDENCE_TEXT),
    category: isMissing ? '-' : String(raw?.category ?? 'Lainnya'),
    pageOrSheet: isMissing ? '-' : String(raw?.pageOrSheet ?? '-'),
    rowNumber:
      !isMissing && typeof raw?.rowNumber === 'number' && raw.rowNumber > 0
        ? Math.floor(raw.rowNumber)
        : undefined,
    columnLetter:
      !isMissing && typeof raw?.columnLetter === 'string' && raw.columnLetter.trim()
        ? raw.columnLetter.trim()
        : undefined,
    quote: isMissing ? MISSING_EVIDENCE_TEXT : String(raw?.quote ?? MISSING_EVIDENCE_TEXT),
    isMissingEvidence: isMissing,
  };
}

/**
 * Memvalidasi dan menormalkan payload JSON hasil sintesis AI agar sesuai kontrak
 * skema Tahap 3 (memisahkan fakta, interpretasi, kesenjangan, bukti, dan rekomendasi).
 */
export function validateAndNormalizeAnalysisResult(params: {
  analysisId: string;
  projectId: string;
  analysisType: AiAnalysisType;
  modelId: string;
  chunkCountProcessed: number;
  chunkCountTotal: number;
  sourceDocuments: AiSourceDocumentRef[];
  rawSynthesized: Record<string, unknown>;
}): AiAnalysisResult {
  const now = new Date().toISOString();
  const allowedDocIds = new Set(params.sourceDocuments.map((d) => d.documentId));
  const evidenceMap = new Map<string, AiEvidenceCitation>();

  const registerCitation = (rawCit: Record<string, unknown> | undefined, prefix: string): AiEvidenceCitation => {
    const id = `${prefix}-${evidenceMap.size + 1}`;
    const cit = normalizeCitation(rawCit, id, allowedDocIds);
    evidenceMap.set(id, cit);
    return cit;
  };

  const rawFacts = Array.isArray(params.rawSynthesized.facts)
    ? (params.rawSynthesized.facts as Array<Record<string, unknown>>)
    : [];
  const facts: AiFactItem[] = rawFacts.map((item, idx) => {
    const elTypeRaw = String(item.elementType ?? 'indikator');
    const elementType: AiPerformanceElementType = VALID_ELEMENT_TYPES.has(elTypeRaw)
      ? (elTypeRaw as AiPerformanceElementType)
      : 'indikator';
    const cit = registerCitation(
      item.citation as Record<string, unknown> | undefined,
      `ev-fact-${idx + 1}`
    );
    return {
      id: `fact-${idx + 1}`,
      elementType,
      label: String(item.label ?? elementType),
      statement: String(item.statement ?? ''),
      citation: cit,
    };
  });

  const rawInterps = Array.isArray(params.rawSynthesized.interpretations)
    ? (params.rawSynthesized.interpretations as Array<Record<string, unknown>>)
    : [];
  const interpretations: AiInterpretationItem[] = rawInterps.map((item, idx) => ({
    id: `interp-${idx + 1}`,
    topic: String(item.topic ?? 'Interpretasi Analisis'),
    statement: String(item.statement ?? ''),
    basisNote: String(item.basisNote ?? ''),
    relatedCitationIds: [],
  }));

  const rawMissing = Array.isArray(params.rawSynthesized.missingInformation)
    ? (params.rawSynthesized.missingInformation as Array<Record<string, unknown>>)
    : [];
  const missingInformation: AiMissingInfoItem[] = rawMissing.map((item, idx) => ({
    id: `miss-${idx + 1}`,
    topic: String(item.topic ?? 'Informasi Belum Tersedia'),
    expectedScope: String(item.expectedScope ?? ''),
    statusNote: MISSING_EVIDENCE_TEXT,
    reason: String(item.reason ?? MISSING_EVIDENCE_TEXT),
  }));

  const rawFindings = Array.isArray(params.rawSynthesized.findings)
    ? (params.rawSynthesized.findings as Array<Record<string, unknown>>)
    : [];
  const findings: AiFindingItem[] = rawFindings.map((item, idx) => {
    const cit = registerCitation(
      item.citation as Record<string, unknown> | undefined,
      `ev-find-${idx + 1}`
    );
    const sevRaw = String(item.severity ?? 'sedang');
    const severity =
      sevRaw === 'kritis' || sevRaw === 'informasi' ? sevRaw : 'sedang';
    const epRaw = String(item.epistemicType ?? 'interpretasi');
    const epistemicType =
      epRaw === 'fakta' || epRaw === 'kesenjangan' ? epRaw : 'interpretasi';
    return {
      id: `find-${idx + 1}`,
      category: String(item.category ?? params.analysisType),
      severity,
      title: String(item.title ?? `Temuan #${idx + 1}`),
      epistemicType,
      factSummary: String(item.factSummary ?? MISSING_EVIDENCE_TEXT),
      interpretationSummary: String(item.interpretationSummary ?? ''),
      reason: String(item.reason ?? ''),
      relatedNodeId:
        typeof item.relatedNodeId === 'string' && item.relatedNodeId.trim()
          ? item.relatedNodeId.trim()
          : undefined,
      relatedIndicatorId:
        typeof item.relatedIndicatorId === 'string' && item.relatedIndicatorId.trim()
          ? item.relatedIndicatorId.trim()
          : undefined,
      evidenceIds: [cit.id],
    };
  });

  const rawRecs = Array.isArray(params.rawSynthesized.recommendations)
    ? (params.rawSynthesized.recommendations as Array<Record<string, unknown>>)
    : [];
  const recommendations: AiRecommendationItem[] = rawRecs.map((item, idx) => {
    const cit = registerCitation(
      item.citation as Record<string, unknown> | undefined,
      `ev-rec-${idx + 1}`
    );
    const prioRaw = String(item.prioritas ?? 'sedang');
    const prioritas =
      prioRaw === 'tinggi' || prioRaw === 'rendah' ? prioRaw : 'sedang';
    const targetTypeRaw = String(item.suggestedTargetType ?? '');
    const suggestedTargetType =
      targetTypeRaw === 'node' ||
      targetTypeRaw === 'indicator' ||
      targetTypeRaw === 'relation' ||
      targetTypeRaw === 'cascading' ||
      targetTypeRaw === 'dokumen'
        ? targetTypeRaw
        : undefined;

    return {
      id: `${params.analysisId}-rec-${idx + 1}`,
      analysisId: params.analysisId,
      projectId: params.projectId,
      temuan: String(item.temuan ?? `Temuan #${idx + 1}`),
      kondisi: String(item.kondisi ?? ''),
      analisis: String(item.analisis ?? ''),
      dasarPertimbangan: String(item.dasarPertimbangan ?? ''),
      rekomendasi: String(item.rekomendasi ?? ''),
      isUserEdited: false,
      dampak: String(item.dampak ?? ''),
      prioritas,
      referensiDokumen: cit.isMissingEvidence
        ? MISSING_EVIDENCE_TEXT
        : String(item.referensiDokumen || `${cit.documentName} (${cit.category}, ${cit.pageOrSheet})`),
      kutipanBukti: cit.isMissingEvidence
        ? MISSING_EVIDENCE_TEXT
        : String(item.kutipanBukti || cit.quote),
      evidenceCitations: [cit],
      suggestedTargetType,
      suggestedTargetId:
        typeof item.suggestedTargetId === 'string' && item.suggestedTargetId.trim()
          ? item.suggestedTargetId.trim()
          : undefined,
      suggestedField:
        typeof item.suggestedField === 'string' && item.suggestedField.trim()
          ? item.suggestedField.trim()
          : undefined,
      suggestedValue:
        typeof item.suggestedValue === 'string' && item.suggestedValue.trim()
          ? item.suggestedValue.trim()
          : undefined,
      verificationStatus: 'belum_diperiksa',
      appliedToPhase1: false,
      updatedAt: now,
    };
  });

  const rawConf = (params.rawSynthesized.confidence ?? {}) as Record<string, unknown>;
  const lvlRaw = String(rawConf.level ?? 'sedang');
  const level = lvlRaw === 'tinggi' || lvlRaw === 'rendah' ? lvlRaw : 'sedang';
  const scoreNum = Number(rawConf.score ?? 70);

  return {
    analysisId: params.analysisId,
    projectId: params.projectId,
    analysisType: params.analysisType,
    title: `${ANALYSIS_TYPE_LABELS[params.analysisType]} (${params.sourceDocuments
      .map((d) => d.category)
      .filter((v, i, a) => a.indexOf(v) === i)
      .join(', ')})`,
    modelId: params.modelId,
    chunkCountProcessed: params.chunkCountProcessed,
    chunkCountTotal: params.chunkCountTotal,
    sourceDocuments: params.sourceDocuments,
    facts,
    interpretations,
    missingInformation,
    findings,
    evidence: Array.from(evidenceMap.values()),
    recommendations,
    confidence: {
      level,
      score: Number.isFinite(scoreNum) ? Math.max(0, Math.min(100, Math.round(scoreNum))) : 70,
      rationale: String(
        rawConf.rationale ?? 'Keyakinan dihitung berdasarkan kelengkapan kutipan dokumen sumber.'
      ),
    },
    verificationStatus: 'belum_diperiksa',
    executiveSummary: String(
      params.rawSynthesized.executiveSummary ??
        'Analisis selesai dijalankan terhadap dokumen dan data proyek yang dipilih.'
    ),
    createdAt: now,
    updatedAt: now,
  };
}

export interface ChunkedRunProgress {
  phase: 'preparing' | 'chunking' | 'synthesizing' | 'saving';
  currentChunk: number;
  totalChunks: number;
  message: string;
}

export async function runChunkedAiAnalysis(params: {
  bundle: ProjectBundle;
  analysisType: AiAnalysisType;
  selectedDocs: PlanningDocument[];
  allProjectDocs: PlanningDocument[];
  extractionsByDocId: Record<string, DocumentExtraction>;
  stage2Items: ExtractedPerformanceInfo[];
  settings: AiSettings;
  userConsentedAt: string;
  onProgress: (p: ChunkedRunProgress) => void;
  signal?: AbortSignal;
}): Promise<AiAnalysisResult> {
  const analysisId = `ai-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  params.onProgress({
    phase: 'preparing',
    currentChunk: 0,
    totalChunks: 1,
    message: 'Mempersiapkan potongan dokumen terpilih dan konteks proyek...',
  });

  const { chunks, totalAvailableChunks } = buildChunksFromSelectedDocuments({
    selectedDocs: params.selectedDocs,
    extractionsByDocId: params.extractionsByDocId,
    chunkSizeChars: params.settings.chunkSizeChars,
    maxChunksPerRun: params.settings.maxChunksPerRun,
  });

  if (chunks.length === 0) {
    throw new ClientAiApiError(
      400,
      'NO_READABLE_CHUNKS',
      'Dokumen terpilih belum memiliki teks terbaca (atau masih berstatus Perlu OCR/Gagal). Pilih dokumen dengan hasil ekstraksi teks yang valid.',
      false
    );
  }

  const { summaryText, snapshotJson } = buildCompactProjectSnapshot(params.bundle);
  const missingCategories = detectMissingDocumentCategories(params.allProjectDocs);
  const stage2Payload = buildStage2VerifiedItemsPayload(
    params.stage2Items,
    params.selectedDocs.map((d) => d.id)
  );

  const consentPayload = {
    projectId: params.bundle.project.id,
    documentIds: params.selectedDocs.map((d) => d.id),
    userConfirmedExternalTransmission: true,
    consentedAt: params.userConsentedAt,
  };

  const aggregatedChunkFacts: Array<Record<string, unknown>> = [];
  const aggregatedObservations: Array<Record<string, unknown>> = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk: DocumentChunk = chunks[i];
    params.onProgress({
      phase: 'chunking',
      currentChunk: i + 1,
      totalChunks: chunks.length,
      message: `Memproses chunk ${i + 1} dari ${chunks.length}: ${chunk.documentName} (${chunk.pageOrSheetRange})...`,
    });

    const started = new Date().toISOString();
    try {
      const resp = await postJson<{
        chunkResult: {
          facts: Array<Record<string, unknown>>;
          observations: Array<Record<string, unknown>>;
          missingTopicsInChunk: string[];
        };
        modelId: string;
        durationMs: number;
        usage: { inputTokens: number; outputTokens: number; totalTokens: number };
      }>(
        '/api/ai/analyze-chunk',
        {
          projectId: params.bundle.project.id,
          analysisType: params.analysisType,
          modelId: params.settings.selectedModelId,
          thinkingPreference: params.settings.thinkingPreference,
          chunkIndex: i,
          totalChunks: chunks.length,
          chunkText: chunk.text,
          chunkMeta: {
            documentId: chunk.documentId,
            documentName: chunk.documentName,
            category: chunk.category,
            pageOrSheetRange: chunk.pageOrSheetRange,
          },
          projectContextSummary: summaryText,
          consent: consentPayload,
        },
        params.signal
      );

      aggregatedChunkFacts.push(...resp.chunkResult.facts);
      aggregatedObservations.push(...resp.chunkResult.observations);

      await projectRepository.appendAiUsageLog({
        id: `usage-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
        projectId: params.bundle.project.id,
        analysisId,
        actionType: 'analyze_chunk',
        analysisType: params.analysisType,
        modelId: resp.modelId,
        documentCount: params.selectedDocs.length,
        chunkIndex: i + 1,
        promptChars: chunk.text.length,
        inputTokens: resp.usage.inputTokens,
        outputTokens: resp.usage.outputTokens,
        totalTokens: resp.usage.totalTokens,
        durationMs: resp.durationMs,
        status: 'berhasil',
        createdAt: started,
      });
    } catch (err) {
      const apiErr =
        err instanceof ClientAiApiError
          ? err
          : new ClientAiApiError(500, 'CHUNK_ERROR', 'Gagal menganalisis potongan dokumen.', false);
      await projectRepository.appendAiUsageLog({
        id: `usage-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
        projectId: params.bundle.project.id,
        analysisId,
        actionType: 'analyze_chunk',
        analysisType: params.analysisType,
        modelId: params.settings.selectedModelId,
        documentCount: params.selectedDocs.length,
        chunkIndex: i + 1,
        promptChars: chunk.text.length,
        durationMs: 0,
        status: apiErr.errorCode === 'RESOURCE_EXHAUSTED' ? 'kuota_habis' : 'gagal',
        errorCode: apiErr.errorCode,
        errorMessage: apiErr.message,
        createdAt: started,
      });
      throw apiErr;
    }
  }

  params.onProgress({
    phase: 'synthesizing',
    currentChunk: chunks.length,
    totalChunks: chunks.length,
    message: 'Menyusun sintesis temuan, perbandingan, bukti kutipan, dan rekomendasi...',
  });

  const sourceDocuments: AiSourceDocumentRef[] = params.selectedDocs.map((d) => ({
    documentId: d.id,
    documentName: d.title || d.fileName,
    category: d.category,
    pageOrSheetCount: d.pageOrSheetCount,
    planningYear: d.planningYear,
  }));

  const synthStarted = new Date().toISOString();
  let synthResp: {
    synthesized: Record<string, unknown>;
    modelId: string;
    durationMs: number;
    usage: { inputTokens: number; outputTokens: number; totalTokens: number };
  };

  try {
    synthResp = await postJson(
      '/api/ai/synthesize',
      {
        projectId: params.bundle.project.id,
        analysisType: params.analysisType,
        modelId: params.settings.selectedModelId,
        thinkingPreference: params.settings.thinkingPreference,
        sourceDocuments,
        aggregatedChunkFacts,
        aggregatedObservations,
        stage2VerifiedItems: stage2Payload,
        projectSnapshotJson: snapshotJson,
        missingDocumentCategories: missingCategories,
        consent: consentPayload,
      },
      params.signal
    );

    await projectRepository.appendAiUsageLog({
      id: `usage-${Date.now()}-synth`,
      projectId: params.bundle.project.id,
      analysisId,
      actionType: 'synthesize',
      analysisType: params.analysisType,
      modelId: synthResp.modelId,
      documentCount: params.selectedDocs.length,
      promptChars: snapshotJson.length,
      inputTokens: synthResp.usage.inputTokens,
      outputTokens: synthResp.usage.outputTokens,
      totalTokens: synthResp.usage.totalTokens,
      durationMs: synthResp.durationMs,
      status: 'berhasil',
      createdAt: synthStarted,
    });
  } catch (err) {
    const apiErr =
      err instanceof ClientAiApiError
        ? err
        : new ClientAiApiError(500, 'SYNTH_ERROR', 'Gagal menyusun sintesis akhir.', false);
    await projectRepository.appendAiUsageLog({
      id: `usage-${Date.now()}-synth`,
      projectId: params.bundle.project.id,
      analysisId,
      actionType: 'synthesize',
      analysisType: params.analysisType,
      modelId: params.settings.selectedModelId,
      documentCount: params.selectedDocs.length,
      promptChars: snapshotJson.length,
      durationMs: 0,
      status: apiErr.errorCode === 'RESOURCE_EXHAUSTED' ? 'kuota_habis' : 'gagal',
      errorCode: apiErr.errorCode,
      errorMessage: apiErr.message,
      createdAt: synthStarted,
    });
    throw apiErr;
  }

  params.onProgress({
    phase: 'saving',
    currentChunk: chunks.length,
    totalChunks: chunks.length,
    message: 'Menyimpan riwayat hasil analisis tervalidasi ke repositori lokal...',
  });

  const normalized = validateAndNormalizeAnalysisResult({
    analysisId,
    projectId: params.bundle.project.id,
    analysisType: params.analysisType,
    modelId: synthResp.modelId,
    chunkCountProcessed: chunks.length,
    chunkCountTotal: totalAvailableChunks,
    sourceDocuments,
    rawSynthesized: synthResp.synthesized,
  });

  await projectRepository.saveAiAnalysis(normalized);
  await projectRepository.appendAuditLog({
    id: `log-ai-${Date.now()}`,
    projectId: params.bundle.project.id,
    entityType: 'AiAnalysisResult',
    entityId: normalized.analysisId,
    action: 'analyze',
    summary: `Analisis AI (${ANALYSIS_TYPE_LABELS[params.analysisType]}) selesai dengan ${normalized.recommendations.length} rekomendasi.`,
    timestamp: new Date().toISOString(),
  });

  return normalized;
}
