import { projectRepository } from '../repositories/IndexedDbRepository';
import {
  AiAnalysisResult,
  AiSettings,
  AiSourceDocumentRef,
  DocumentExtraction,
  ExtractedPerformanceInfo,
  GeneratedTreeDraft,
  LevelConfig,
  PerformanceNode,
  PlanningDocument,
  ProjectBundle,
  TreeGenerationAction,
} from '../types/models';
import { ClientAiApiError } from './aiClientService';
import { validateAndNormalizeGeneratedTree } from './treeGeneratorValidator';

export const TREE_ACTION_LABELS: Record<TreeGenerationAction, string> = {
  create_new_tree: 'Buat Pohon Baru',
  generate_full_tree: 'Generate Seluruh Pohon',
  generate_branch: 'Generate Per Cabang',
  generate_alternatives: 'Generate Alternatif Rumusan',
  refine_node: 'Perbaiki Rumusan',
  analyze_relations: 'Analisis Hubungan Kinerja',
  regenerate_branch: 'Regenerasi Cabang',
};

export interface GeneratorInputSelection {
  projectPeriodOverride: string;
  strategicIssues: string;
  problems: string;
  goalsText: string;
  targetsText: string;
  selectedDocIds: string[];
  selectedExtractedIds: string[];
  selectedAnalysisIds: string[];
  includeExistingNodes: boolean;
  includeIndicators: boolean;
  selectedUnitNames: string[];
  customLevelConfigs: LevelConfig[];
  targetBranchNodeId?: string;
  branchFocusInstruction?: string;
}

export function buildGeneratorInputContext(params: {
  bundle: ProjectBundle;
  action: TreeGenerationAction;
  selection: GeneratorInputSelection;
  docs: PlanningDocument[];
  extractionsByDocId: Record<string, DocumentExtraction>;
  extractedItems: ExtractedPerformanceInfo[];
  analyses: AiAnalysisResult[];
  draftNodesForTarget?: PerformanceNode[];
}): {
  inputBundleJson: string;
  sourceDocuments: AiSourceDocumentRef[];
  charCount: number;
} {
  const {
    bundle,
    action,
    selection,
    docs,
    extractionsByDocId,
    extractedItems,
    analyses,
    draftNodesForTarget,
  } = params;

  const selectedDocs = docs.filter((d) => selection.selectedDocIds.includes(d.id));
  const sourceDocuments: AiSourceDocumentRef[] = selectedDocs.map((d) => ({
    documentId: d.id,
    documentName: d.title || d.fileName,
    category: d.category,
    pageOrSheetCount: d.pageOrSheetCount,
    planningYear: d.planningYear,
  }));

  // Budget document excerpts safely so total payload stays comfortably under 42,000 chars
  const maxExcerptPerDoc =
    selectedDocs.length > 0 ? Math.max(1500, Math.floor(14000 / selectedDocs.length)) : 0;

  const documentExcerpts = selectedDocs.map((doc) => {
    const ext = extractionsByDocId[doc.id];
    if (!ext || doc.extractionStatus === 'perlu_ocr' || doc.extractionStatus === 'gagal') {
      return {
        documentId: doc.id,
        title: doc.title || doc.fileName,
        category: doc.category,
        planningYear: doc.planningYear,
        excerpt: '',
        note: 'Dokumen belum memiliki teks terbaca.',
      };
    }
    const parts: string[] = [];
    for (const blk of ext.blocks) {
      parts.push(`[${blk.pageOrSection}] ${blk.text}`);
      if (parts.join('\n').length >= maxExcerptPerDoc) break;
    }
    if (parts.join('\n').length < maxExcerptPerDoc) {
      for (const tbl of ext.tables) {
        parts.push(`[TABEL ${tbl.title} | ${tbl.pageOrSheet}] ${tbl.headers.join(' | ')}`);
        for (const r of tbl.rows.slice(0, 25)) {
          const line = r.cells
            .filter((c) => c.value.trim())
            .map((c) => `${c.columnLetter}${r.rowNumber}:${c.value}`)
            .join('; ');
          if (line) parts.push(line);
        }
        if (parts.join('\n').length >= maxExcerptPerDoc) break;
      }
    }
    return {
      documentId: doc.id,
      title: doc.title || doc.fileName,
      category: doc.category,
      planningYear: doc.planningYear,
      excerpt: parts.join('\n').slice(0, maxExcerptPerDoc),
      note: '',
    };
  });

  const chosenExtracted = extractedItems
    .filter((i) => selection.selectedExtractedIds.includes(i.id))
    .slice(0, 60)
    .map((i) => ({
      infoType: i.infoType,
      text: i.isUserEdited && i.editedText ? i.editedText : i.originalText,
      status: i.verificationStatus,
      source: `${i.sourceRef.documentName} (${i.sourceRef.category}, ${i.sourceRef.pageOrSheet})`,
    }));

  const chosenAnalyses = analyses
    .filter((a) => selection.selectedAnalysisIds.includes(a.analysisId))
    .slice(0, 6)
    .map((a) => ({
      analysisType: a.analysisType,
      title: a.title,
      executiveSummary: a.executiveSummary,
      findings: a.findings.slice(0, 12).map((f) => ({
        title: f.title,
        severity: f.severity,
        factSummary: f.factSummary,
        reason: f.reason,
      })),
      acceptedRecommendations: a.recommendations
        .filter((r) => r.verificationStatus !== 'ditolak')
        .slice(0, 12)
        .map((r) => ({
          temuan: r.temuan,
          rekomendasi: r.isUserEdited && r.editedRekomendasi ? r.editedRekomendasi : r.rekomendasi,
          dasarPertimbangan: r.dasarPertimbangan,
          status: r.verificationStatus,
        })),
    }));

  const targetNode =
    selection.targetBranchNodeId
      ? draftNodesForTarget?.find((n) => n.id === selection.targetBranchNodeId) ??
        bundle.nodes.find((n) => n.id === selection.targetBranchNodeId)
      : undefined;

  const payloadObj = {
    action,
    project: {
      id: bundle.project.id,
      name: bundle.project.name,
      organizationName: bundle.organization.name,
      regionName: bundle.organization.regionName,
      period: selection.projectPeriodOverride || `${bundle.project.startYear}-${bundle.project.endYear}`,
      missionSummary: bundle.organization.missionSummary,
    },
    levelConfigs: selection.customLevelConfigs.map((l) => ({
      level: l.level,
      label: l.label,
      outcomeCategory: l.outcomeCategory,
      description: l.description,
      responsibleRoleHint: l.responsibleRoleHint,
    })),
    workUnitsAndResponsibles:
      selection.selectedUnitNames.length > 0
        ? selection.selectedUnitNames
        : bundle.responsibles.map((r) => `${r.unitName} (${r.positionTitle})`),
    userStrategicInput: {
      strategicIssues: selection.strategicIssues,
      problems: selection.problems,
      goalsText: selection.goalsText,
      targetsText: selection.targetsText,
      branchFocusInstruction: selection.branchFocusInstruction || '',
    },
    targetBranchNode: targetNode
      ? {
          id: targetNode.id,
          level: targetNode.level,
          levelType: targetNode.levelType,
          title: targetNode.title,
          description: targetNode.description,
          responsible: targetNode.responsible,
        }
      : null,
    existingTreeContext: selection.includeExistingNodes
      ? {
          nodes: bundle.nodes.slice(0, 45).map((n) => ({
            id: n.id,
            level: n.level,
            levelType: n.levelType,
            title: n.title,
            responsible: n.responsible,
          })),
          relations: bundle.relations.slice(0, 60).map((r) => ({
            id: r.id,
            sourceNodeId: r.sourceNodeId,
            targetNodeId: r.targetNodeId,
            relationType: r.relationType,
            explanation: r.explanation,
          })),
        }
      : null,
    existingIndicators: selection.includeIndicators
      ? bundle.indicators.slice(0, 40).map((ind) => ({
          id: ind.id,
          name: ind.name,
          unit: ind.unit,
          baseline: ind.baseline,
          operationalDefinition: ind.operationalDefinition,
          targets: bundle.targets
            .filter((t) => t.indicatorId === ind.id)
            .map((t) => ({ year: t.year, value: t.targetValue, unit: t.unit })),
        }))
      : [],
    verifiedStage2Items: chosenExtracted,
    verifiedStage3Analyses: chosenAnalyses,
    documentExcerpts,
  };

  let inputBundleJson = JSON.stringify(payloadObj);
  if (inputBundleJson.length > 44000) {
    payloadObj.documentExcerpts = payloadObj.documentExcerpts.map((d) => ({
      ...d,
      excerpt: 'excerpt' in d && d.excerpt ? d.excerpt.slice(0, 1200) : '',
    }));
    inputBundleJson = JSON.stringify(payloadObj).slice(0, 45000);
  }

  return {
    inputBundleJson,
    sourceDocuments,
    charCount: inputBundleJson.length,
  };
}

export async function runTreeGenerationClient(params: {
  bundle: ProjectBundle;
  action: TreeGenerationAction;
  selection: GeneratorInputSelection;
  docs: PlanningDocument[];
  extractionsByDocId: Record<string, DocumentExtraction>;
  extractedItems: ExtractedPerformanceInfo[];
  analyses: AiAnalysisResult[];
  settings: AiSettings;
  userConsentedAt: string;
  draftNodesForTarget?: PerformanceNode[];
  signal?: AbortSignal;
}): Promise<GeneratedTreeDraft> {
  const { inputBundleJson, sourceDocuments, charCount } = buildGeneratorInputContext({
    bundle: params.bundle,
    action: params.action,
    selection: params.selection,
    docs: params.docs,
    extractionsByDocId: params.extractionsByDocId,
    extractedItems: params.extractedItems,
    analyses: params.analyses,
    draftNodesForTarget: params.draftNodesForTarget,
  });

  const startedAt = new Date().toISOString();

  try {
    const resp = await fetch('/api/ai/tree-generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: params.bundle.project.id,
        action: params.action,
        modelId: params.settings.selectedModelId,
        thinkingPreference: params.settings.thinkingPreference,
        inputBundleJson,
        consent: {
          projectId: params.bundle.project.id,
          documentIds: sourceDocuments.map((d) => d.documentId),
          userConfirmedExternalTransmission: true,
          consentedAt: params.userConsentedAt,
        },
      }),
      signal: params.signal,
    });

    const data = (await resp.json().catch(() => ({}))) as {
      errorCode?: string;
      userMessage?: string;
      retryable?: boolean;
      action?: TreeGenerationAction;
      rawResult?: Record<string, unknown>;
      modelId?: string;
      durationMs?: number;
      usage?: { inputTokens: number; outputTokens: number; totalTokens: number };
    };

    if (!resp.ok) {
      throw new ClientAiApiError(
        resp.status,
        data.errorCode ?? 'TREE_GENERATOR_FAILED',
        data.userMessage ?? `AI Generator gagal dijalankan (${resp.status}).`,
        Boolean(data.retryable)
      );
    }

    await projectRepository.appendAiUsageLog({
      id: `usage-gen-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      projectId: params.bundle.project.id,
      actionType: 'synthesize',
      modelId: data.modelId ?? params.settings.selectedModelId,
      documentCount: sourceDocuments.length,
      promptChars: charCount,
      inputTokens: data.usage?.inputTokens ?? 0,
      outputTokens: data.usage?.outputTokens ?? 0,
      totalTokens: data.usage?.totalTokens ?? 0,
      durationMs: data.durationMs ?? 0,
      status: 'berhasil',
      createdAt: startedAt,
    });

    const draftId = `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    return validateAndNormalizeGeneratedTree({
      draftId,
      projectId: params.bundle.project.id,
      action: params.action,
      modelId: data.modelId ?? params.settings.selectedModelId,
      rawResult: data.rawResult ?? {},
      levelConfigs: params.selection.customLevelConfigs,
      sourceDocuments,
      existingNodes: params.bundle.nodes,
      targetBranchNodeId: params.selection.targetBranchNodeId,
    });
  } catch (err) {
    const apiErr =
      err instanceof ClientAiApiError
        ? err
        : new ClientAiApiError(
            500,
            'TREE_GENERATOR_ERROR',
            err instanceof Error ? err.message : 'Gagal menghubungi server AI Generator.',
            true
          );

    await projectRepository.appendAiUsageLog({
      id: `usage-gen-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      projectId: params.bundle.project.id,
      actionType: 'synthesize',
      modelId: params.settings.selectedModelId,
      documentCount: sourceDocuments.length,
      promptChars: charCount,
      durationMs: 0,
      status: apiErr.errorCode === 'RESOURCE_EXHAUSTED' ? 'kuota_habis' : 'gagal',
      errorCode: apiErr.errorCode,
      errorMessage: apiErr.message,
      createdAt: startedAt,
    });

    throw apiErr;
  }
}
