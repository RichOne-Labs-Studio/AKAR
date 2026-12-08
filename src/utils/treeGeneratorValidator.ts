import { getLevelConfig } from '../constants/defaultLevels';
import {
  AiSourceDocumentRef,
  AlternativeFormulationOption,
  AnnualTarget,
  GeneratedDraftIndicator,
  GeneratedDraftNode,
  GeneratedDraftRelation,
  GeneratedTreeDraft,
  Indicator,
  IndicatorOriginStatus,
  LevelConfig,
  NodeRelation,
  NodeSourceReference,
  PerformanceLevelNumber,
  PerformanceNode,
  RelationAnalysisFinding,
  RelationType,
  TreeDraftValidationIssue,
  TreeGenerationAction,
} from '../types/models';
import { computeAutoLayout } from './treeLayout';

export const MISSING_VALUE_TOKEN = 'BELUM TERSEDIA';
const MISSING_SOURCE_TOKEN = 'Tidak ditemukan dalam dokumen yang dianalisis';

const VALID_RELATION_TYPES = new Set<RelationType>([
  'hierarchical',
  'contribution',
  'prerequisite',
  'crosscutting',
  'supporting',
]);

const VALID_ORIGIN_STATUSES = new Set<IndicatorOriginStatus>([
  'resmi_dokumen',
  'rekomendasi_ai',
  'belum_tersedia',
]);

const VALID_INDICATOR_TYPES = new Set<Indicator['indicatorType']>([
  'IKU',
  'IKK',
  'Indikator Output',
  'Indikator Proses',
  'Lainnya',
]);

function clampLevel(rawLevel: unknown): PerformanceLevelNumber {
  const num = Number(rawLevel);
  if (num <= 1) return 1;
  if (num === 2) return 2;
  if (num === 3) return 3;
  if (num === 4) return 4;
  return 5;
}

function clampConfidence(raw: unknown, fallback = 72): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function normalizeMissingOrValue(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (
    !s ||
    s === '-' ||
    s === 'N/A' ||
    s.toLowerCase() === 'null' ||
    s.toLowerCase() === 'undefined' ||
    s.toLowerCase() === 'tidak ada' ||
    s.toLowerCase() === 'belum tersedia'
  ) {
    return MISSING_VALUE_TOKEN;
  }
  return s;
}

function normalizeOriginStatus(raw: unknown): IndicatorOriginStatus {
  const s = String(raw ?? '').trim();
  if (VALID_ORIGIN_STATUSES.has(s as IndicatorOriginStatus)) {
    return s as IndicatorOriginStatus;
  }
  return 'rekomendasi_ai';
}

function normalizeIndicator(
  raw: Record<string, unknown>,
  idx: number,
  nodeId: string,
  sourceDocuments: AiSourceDocumentRef[]
): GeneratedDraftIndicator {
  const originStatus = normalizeOriginStatus(raw.originStatus);
  const rawType = String(raw.indicatorType ?? 'IKK').trim();
  const indicatorType: Indicator['indicatorType'] = VALID_INDICATOR_TYPES.has(
    rawType as Indicator['indicatorType']
  )
    ? (rawType as Indicator['indicatorType'])
    : 'IKK';

  const rawDocTitle = String(raw.sourceDocumentTitle ?? '').trim();
  const matchedDoc = sourceDocuments.find(
    (d) =>
      d.documentName.toLowerCase() === rawDocTitle.toLowerCase() ||
      d.category.toLowerCase() === rawDocTitle.toLowerCase()
  );

  const hasValidSource =
    Boolean(rawDocTitle) &&
    !rawDocTitle.toLowerCase().includes('tidak ditemukan') &&
    !rawDocTitle.toLowerCase().includes('belum tersedia');

  const sourceDocumentTitle =
    originStatus === 'resmi_dokumen'
      ? matchedDoc?.documentName || (hasValidSource ? rawDocTitle : MISSING_SOURCE_TOKEN)
      : hasValidSource
      ? rawDocTitle
      : originStatus === 'rekomendasi_ai'
      ? 'Usulan AI (belum tercantum di dokumen resmi)'
      : MISSING_SOURCE_TOKEN;

  const nameRaw = String(raw.name ?? '').trim();
  const name =
    originStatus === 'belum_tersedia' && !nameRaw
      ? 'Indikator belum tersedia di dokumen sumber'
      : nameRaw || `Indikator Kinerja #${idx + 1}`;

  const rawRecReason = String(raw.recommendationReason ?? '').trim();
  const recommendationReason =
    originStatus === 'rekomendasi_ai'
      ? rawRecReason ||
        'Diusulkan oleh AI untuk menjembatani pengukuran capaian outcome/output pada simpul ini.'
      : rawRecReason;

  return {
    id: String(raw.id ?? '').trim() || `ind-gen-${nodeId}-${idx + 1}`,
    name,
    originStatus,
    recommendationReason,
    operationalDefinition:
      String(raw.operationalDefinition ?? '').trim() ||
      (originStatus === 'belum_tersedia'
        ? MISSING_VALUE_TOKEN
        : 'Definisi operasional perlu dikonfirmasi penyusun OPD.'),
    formula:
      String(raw.formula ?? '').trim() ||
      (originStatus === 'belum_tersedia'
        ? MISSING_VALUE_TOKEN
        : 'Rumus perhitungan sesuai pedoman teknis OPD.'),
    unit:
      String(raw.unit ?? '').trim() ||
      (originStatus === 'belum_tersedia' ? MISSING_VALUE_TOKEN : '%'),
    indicatorType,
    dataSource:
      String(raw.dataSource ?? '').trim() ||
      (originStatus === 'resmi_dokumen' ? sourceDocumentTitle : 'Data internal OPD'),
    baseline: normalizeMissingOrValue(raw.baseline),
    targetsNote: normalizeMissingOrValue(raw.targetsNote),
    sourceDocumentTitle,
    sourcePageOrSheet: String(raw.sourcePageOrSheet ?? '-').trim() || '-',
  };
}

function normalizeDraftNode(params: {
  raw: Record<string, unknown>;
  idx: number;
  projectId: string;
  levelConfigs: LevelConfig[];
  sourceDocuments: AiSourceDocumentRef[];
  now: string;
  forceId?: string;
}): GeneratedDraftNode {
  const { raw, idx, projectId, levelConfigs, sourceDocuments, now, forceId } = params;
  const level = clampLevel(raw.level);
  const lvlCfg = getLevelConfig(levelConfigs, level);
  const id = forceId || String(raw.id ?? '').trim() || `gen-node-${idx + 1}`;

  const rawIndicators = Array.isArray(raw.indicators)
    ? (raw.indicators as Array<Record<string, unknown>>)
    : [];
  const indicatorsDetail = rawIndicators.map((ind, indIdx) =>
    normalizeIndicator(ind, indIdx, id, sourceDocuments)
  );

  const srcTitle = String(raw.sourceDocumentTitle ?? '').trim();
  const srcPage = String(raw.sourcePageOrSheet ?? '').trim() || '-';
  const matchedDoc = sourceDocuments.find(
    (d) =>
      d.documentName.toLowerCase() === srcTitle.toLowerCase() ||
      d.category.toLowerCase() === srcTitle.toLowerCase()
  );

  const sourceReferences: NodeSourceReference[] =
    srcTitle && !srcTitle.toLowerCase().includes('tidak ditemukan')
      ? [
          {
            documentId: matchedDoc?.documentId,
            documentTitle: matchedDoc?.documentName || srcTitle,
            pageOrSheet: srcPage,
          },
        ]
      : [];

  const checklist = Array.isArray(raw.verificationChecklist)
    ? raw.verificationChecklist.map((c) => String(c ?? '').trim()).filter(Boolean)
    : [];

  const externalCrossCuttingNotes = Array.isArray(raw.externalCrossCuttingNotes)
    ? raw.externalCrossCuttingNotes
        .map((c) => String(c ?? '').trim())
        .filter((c) => Boolean(c) && !c.toLowerCase().includes('tidak ada'))
    : [];

  return {
    id,
    projectId,
    level,
    levelType: String(raw.levelType ?? '').trim() || lvlCfg.outcomeCategory,
    title: String(raw.title ?? '').trim() || `Rumusan Kinerja Level ${level} #${idx + 1}`,
    description: String(raw.description ?? '').trim(),
    responsible: String(raw.responsible ?? '').trim(),
    indicatorIds: indicatorsDetail.map((i) => i.id),
    targetIds: [],
    sourceReferences,
    position: { x: 80 + (idx % 3) * 340, y: 60 + (level - 1) * 240 },
    analysisNotes: String(raw.reasoning ?? '').trim(),
    verificationStatus: 'perlu_pemeriksaan',
    externalCrossCuttingNotes,
    whyNeeded: String(raw.whyNeeded ?? '').trim(),
    problemSolved: String(raw.problemSolved ?? '').trim(),
    expectedResult: String(raw.expectedResult ?? '').trim(),
    contributionUpward: String(raw.contributionUpward ?? '').trim(),
    contributionDownward: String(raw.contributionDownward ?? '').trim(),
    reasoning: String(raw.reasoning ?? '').trim(),
    confidence: clampConfidence(raw.confidence, 74),
    verificationChecklist:
      checklist.length > 0
        ? checklist
        : [
            'Periksa kesesuaian rumusan dengan kewenangan dan tugas fungsi OPD',
            'Konfirmasi penanggung jawab dan unit pelaksana',
            'Lengkapi baseline dan target tahunan dari dokumen resmi',
          ],
    createdAt: now,
    updatedAt: now,
    draftDecision: 'menunggu',
    indicatorsDetail,
  };
}

/**
 * Validasi struktur JSON hasil AI Generator sebelum masuk staging preview
 * maupun penyimpanan versi. Menjamin tidak ada edge yatim/dangling dan
 * memaksa token BELUM TERSEDIA saat baseline/target tidak ada di sumber.
 */
export function validateAndNormalizeGeneratedTree(params: {
  draftId: string;
  projectId: string;
  action: TreeGenerationAction;
  modelId: string;
  rawResult: Record<string, unknown>;
  levelConfigs: LevelConfig[];
  sourceDocuments: AiSourceDocumentRef[];
  existingNodes?: PerformanceNode[];
  targetBranchNodeId?: string;
}): GeneratedTreeDraft {
  const now = new Date().toISOString();
  const summary =
    String(params.rawResult.summary ?? '').trim() ||
    'Rancangan hasil generasi AI siap ditinjau sebelum diterapkan ke Pohon Kinerja resmi.';

  let nodes: GeneratedDraftNode[] = [];
  let relations: GeneratedDraftRelation[] = [];
  let alternatives: AlternativeFormulationOption[] | undefined;
  let relationFindings: RelationAnalysisFinding[] | undefined;

  if (params.action === 'generate_alternatives') {
    const rawAlts = Array.isArray(params.rawResult.alternatives)
      ? (params.rawResult.alternatives as Array<Record<string, unknown>>)
      : [];
    alternatives = rawAlts.map((a, idx) => ({
      id: String(a.id ?? '').trim() || `alt-${idx + 1}`,
      title: String(a.title ?? '').trim() || `Alternatif Rumusan #${idx + 1}`,
      description: String(a.description ?? '').trim(),
      reasoning: String(a.reasoning ?? '').trim(),
      outcomeFocusNote: String(a.outcomeFocusNote ?? '').trim(),
      recommendedIndicatorName: String(a.recommendedIndicatorName ?? '').trim(),
      recommendedUnit: String(a.recommendedUnit ?? '').trim() || '%',
      confidence: clampConfidence(a.confidence, 75),
    }));
  } else if (params.action === 'refine_node') {
    const rawNode = params.rawResult.refinedNode as Record<string, unknown> | undefined;
    if (rawNode && typeof rawNode === 'object') {
      nodes = [
        normalizeDraftNode({
          raw: rawNode,
          idx: 0,
          projectId: params.projectId,
          levelConfigs: params.levelConfigs,
          sourceDocuments: params.sourceDocuments,
          now,
          forceId: params.targetBranchNodeId || undefined,
        }),
      ];
    }
  } else if (params.action === 'analyze_relations') {
    const rawFindings = Array.isArray(params.rawResult.relationFindings)
      ? (params.rawResult.relationFindings as Array<Record<string, unknown>>)
      : [];
    relationFindings = rawFindings.map((f, idx) => {
      const statusRaw = String(f.logicStatus ?? 'perlu_perbaikan');
      const logicStatus: RelationAnalysisFinding['logicStatus'] =
        statusRaw === 'kuat' || statusRaw === 'lemah_administratif'
          ? statusRaw
          : 'perlu_perbaikan';
      const sugRelRaw = String(f.suggestedRelationType ?? '').trim();
      return {
        id: String(f.id ?? '').trim() || `rel-find-${idx + 1}`,
        relationId:
          typeof f.relationId === 'string' && f.relationId.trim()
            ? f.relationId.trim()
            : undefined,
        sourceNodeTitle: String(f.sourceNodeTitle ?? 'Simpul Asal'),
        targetNodeTitle: String(f.targetNodeTitle ?? 'Simpul Tujuan'),
        logicStatus,
        assessment: String(f.assessment ?? '').trim(),
        suggestion: String(f.suggestion ?? '').trim(),
        suggestedRelationType: VALID_RELATION_TYPES.has(sugRelRaw as RelationType)
          ? (sugRelRaw as RelationType)
          : undefined,
      };
    });
  } else {
    const rawNodes = Array.isArray(params.rawResult.nodes)
      ? (params.rawResult.nodes as Array<Record<string, unknown>>)
      : [];
    const seenIds = new Set<string>();
    const idRemap = new Map<string, string>();

    nodes = rawNodes.map((rn, idx) => {
      const rawId = String(rn.id ?? '').trim() || `gen-node-${idx + 1}`;
      let safeId = rawId;
      if (seenIds.has(safeId)) {
        safeId = `${rawId}-${idx + 1}`;
      }
      seenIds.add(safeId);
      idRemap.set(rawId, safeId);
      return normalizeDraftNode({
        raw: rn,
        idx,
        projectId: params.projectId,
        levelConfigs: params.levelConfigs,
        sourceDocuments: params.sourceDocuments,
        now,
        forceId: safeId,
      });
    });

    const allowedEndpointIds = new Set<string>(nodes.map((n) => n.id));
    if (params.targetBranchNodeId) {
      allowedEndpointIds.add(params.targetBranchNodeId);
    }
    for (const ex of params.existingNodes ?? []) {
      allowedEndpointIds.add(ex.id);
    }

    const rawRelations = Array.isArray(params.rawResult.relations)
      ? (params.rawResult.relations as Array<Record<string, unknown>>)
      : [];

    const seenRelKeys = new Set<string>();
    relations = rawRelations
      .map((rr, idx): GeneratedDraftRelation | null => {
        const rawSrc = String(rr.sourceNodeId ?? '').trim();
        const rawTgt = String(rr.targetNodeId ?? '').trim();
        const sourceNodeId = idRemap.get(rawSrc) ?? rawSrc;
        const targetNodeId = idRemap.get(rawTgt) ?? rawTgt;

        if (
          !sourceNodeId ||
          !targetNodeId ||
          sourceNodeId === targetNodeId ||
          !allowedEndpointIds.has(sourceNodeId) ||
          !allowedEndpointIds.has(targetNodeId)
        ) {
          return null;
        }

        const relKey = `${sourceNodeId}->${targetNodeId}`;
        if (seenRelKeys.has(relKey)) return null;
        seenRelKeys.add(relKey);

        const rawType = String(rr.relationType ?? 'hierarchical').trim();
        const relationType: RelationType = VALID_RELATION_TYPES.has(rawType as RelationType)
          ? (rawType as RelationType)
          : 'hierarchical';

        return {
          id: String(rr.id ?? '').trim() || `gen-rel-${idx + 1}`,
          projectId: params.projectId,
          sourceNodeId,
          targetNodeId,
          relationType,
          explanation: String(rr.explanation ?? '').trim(),
          logicalReason:
            String(rr.logicalReason ?? '').trim() ||
            String(rr.explanation ?? '').trim(),
          evidence: String(rr.evidence ?? '').trim() || MISSING_SOURCE_TOKEN,
          confidence: clampConfidence(rr.confidence, 72),
          verificationStatus: 'perlu_pemeriksaan',
          createdAt: now,
          updatedAt: now,
          draftDecision: 'menunggu',
        };
      })
      .filter((r): r is GeneratedDraftRelation => r !== null);

    // Compute clean DAG layout on generated nodes
    if (nodes.length > 0) {
      const positioned = computeAutoLayout(nodes, relations, 'TB');
      const posMap = new Map(positioned.map((p) => [p.id, p.position]));
      nodes = nodes.map((n) => ({
        ...n,
        position: posMap.get(n.id) ?? n.position,
      }));
    }
  }

  const draft: GeneratedTreeDraft = {
    draftId: params.draftId,
    projectId: params.projectId,
    action: params.action,
    modelId: params.modelId,
    summary,
    targetBranchNodeId: params.targetBranchNodeId,
    nodes,
    relations,
    alternatives,
    relationFindings,
    validationIssues: [],
    sourceDocuments: params.sourceDocuments,
    createdAt: now,
  };

  draft.validationIssues = runTreeDraftQualityValidation(
    draft,
    params.levelConfigs,
    params.existingNodes
  );

  return draft;
}

const ADMINISTRATIVE_OUTCOME_REGEX =
  /\b(program|kegiatan|sub\s*kegiatan|subkegiatan|pengadaan|bimtek|bimbingan teknis|rapat koordinasi|sosialisasi|belanja|anggaran|dpa|penyusunan dokumen)\b/i;

/**
 * Validator Kualitas Draft (9 pemeriksaan non-blocking / advisory).
 * Menampilkan temuan & saran perbaikan tanpa menolak draft secara sepihak.
 */
export function runTreeDraftQualityValidation(
  draft: GeneratedTreeDraft,
  levelConfigs: LevelConfig[],
  existingNodes: PerformanceNode[] = []
): TreeDraftValidationIssue[] {
  const issues: TreeDraftValidationIssue[] = [];
  const activeNodes = draft.nodes.filter((n) => n.draftDecision !== 'ditolak');
  const activeRelations = draft.relations.filter((r) => r.draftDecision !== 'ditolak');

  if (activeNodes.length === 0 && activeRelations.length === 0) {
    return issues;
  }

  const nodeMap = new Map<string, PerformanceNode>();
  for (const ex of existingNodes) nodeMap.set(ex.id, ex);
  for (const dn of activeNodes) nodeMap.set(dn.id, dn);

  // 1. DUPLICATE_NODE_OR_INDICATOR
  const seenNodeTitles = new Map<string, string>();
  const seenIndNames = new Map<string, string>();
  for (const n of activeNodes) {
    const key = n.title.trim().toLowerCase();
    if (key && seenNodeTitles.has(key)) {
      issues.push({
        id: `q-dup-node-${n.id}`,
        ruleCode: 'DUPLICATE_NODE_OR_INDICATOR',
        severity: 'sedang',
        nodeId: n.id,
        title: `Kemungkinan duplikasi rumusan simpul: "${n.title}"`,
        reason: `Rumusan ini identik dengan simpul lain pada rancangan yang sama.`,
        recommendation:
          'Gabungkan simpul duplikat atau bedakan lingkup hasil dan penanggung jawabnya.',
      });
    } else if (key) {
      seenNodeTitles.set(key, n.id);
    }

    for (const ind of n.indicatorsDetail) {
      if (ind.originStatus === 'belum_tersedia') continue;
      const ikey = ind.name.trim().toLowerCase();
      if (ikey && seenIndNames.has(ikey) && seenIndNames.get(ikey) !== n.id) {
        issues.push({
          id: `q-dup-ind-${n.id}-${ind.id}`,
          ruleCode: 'DUPLICATE_NODE_OR_INDICATOR',
          severity: 'informasi',
          nodeId: n.id,
          title: `Indikator serupa dipakai pada beberapa simpul: "${ind.name}"`,
          reason: `Indikator dengan nama sama muncul di lebih dari satu simpul kinerja.`,
          recommendation:
            'Pastikan apakah indikator memang digunakan bersama atau perlu indikator lebih spesifik per level.',
        });
      } else if (ikey) {
        seenIndNames.set(ikey, n.id);
      }
    }
  }

  // 2. INVALID_LEVEL_ORDER
  for (const rel of activeRelations) {
    const src = nodeMap.get(rel.sourceNodeId);
    const tgt = nodeMap.get(rel.targetNodeId);
    if (!src || !tgt) continue;
    if (rel.relationType === 'hierarchical' || rel.relationType === 'contribution') {
      const tgtCfg = getLevelConfig(levelConfigs, tgt.level);
      const allowed =
        src.level < tgt.level &&
        (tgtCfg.allowedParentLevels.length === 0 ||
          tgtCfg.allowedParentLevels.includes(src.level));
      if (!allowed) {
        issues.push({
          id: `q-lvl-${rel.id}`,
          ruleCode: 'INVALID_LEVEL_ORDER',
          severity: 'sedang',
          relationId: rel.id,
          title: `Urutan level relasi tidak lazim (L${src.level} -> L${tgt.level})`,
          reason: `Simpul "${src.title}" (Level ${src.level}) terhubung ke "${tgt.title}" (Level ${tgt.level}) dengan jenis ${rel.relationType}.`,
          recommendation:
            'Sesuaikan level simpul atau ubah jenis relasi menjadi Lintas Bidang / Prasyarat / Pendukung bila memang lintas tingkatan.',
        });
      }
    }
  }

  // 3. DANGLING_OR_CYCLE_RELATION
  for (const rel of activeRelations) {
    if (!nodeMap.has(rel.sourceNodeId) || !nodeMap.has(rel.targetNodeId)) {
      issues.push({
        id: `q-dang-${rel.id}`,
        ruleCode: 'DANGLING_OR_CYCLE_RELATION',
        severity: 'kritis',
        relationId: rel.id,
        title: `Relasi merujuk simpul yang tidak ditemukan (${rel.sourceNodeId} -> ${rel.targetNodeId})`,
        reason: 'Simpul asal atau tujuan tidak tersedia pada rancangan maupun pohon aktif.',
        recommendation: 'Hapus relasi ini atau arahkan ke simpul yang valid.',
      });
    }
  }

  // Cycle detection via DFS on activeRelations
  const adj = new Map<string, string[]>();
  for (const rel of activeRelations) {
    const list = adj.get(rel.sourceNodeId) ?? [];
    list.push(rel.targetNodeId);
    adj.set(rel.sourceNodeId, list);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  let cycleFound = false;
  const dfs = (id: string) => {
    if (cycleFound) return;
    visiting.add(id);
    for (const nxt of adj.get(id) ?? []) {
      if (visiting.has(nxt)) {
        cycleFound = true;
        issues.push({
          id: `q-cycle-${id}-${nxt}`,
          ruleCode: 'DANGLING_OR_CYCLE_RELATION',
          severity: 'kritis',
          nodeId: nxt,
          title: 'Terdeteksi hubungan melingkar (cycle) pada graf kinerja',
          reason: `Alur relasi dari ${id} menuju ${nxt} membentuk siklus tertutup yang menyalahi arah kontribusi.`,
          recommendation:
            'Putus salah satu relasi berbalik arah agar alur kontribusi tetap asiklik.',
        });
        return;
      }
      if (!visited.has(nxt)) dfs(nxt);
    }
    visiting.delete(id);
    visited.add(id);
  };
  for (const n of activeNodes) {
    if (!visited.has(n.id)) dfs(n.id);
  }

  // 4. MISSING_INDICATOR_OR_RESPONSIBLE & 9. ADMINISTRATIVE_STRUCTURE & 8. WEAK_EVIDENCE
  for (const n of activeNodes) {
    const validIndicators = n.indicatorsDetail.filter(
      (i) => i.originStatus !== 'belum_tersedia'
    );
    if (validIndicators.length === 0 || !n.responsible.trim()) {
      issues.push({
        id: `q-miss-pj-${n.id}`,
        ruleCode: 'MISSING_INDICATOR_OR_RESPONSIBLE',
        severity: 'sedang',
        nodeId: n.id,
        title: `Simpul L${n.level} belum lengkap (${
          validIndicators.length === 0 ? 'tanpa indikator terukur' : ''
        }${validIndicators.length === 0 && !n.responsible.trim() ? ' & ' : ''}${
          !n.responsible.trim() ? 'tanpa penanggung jawab' : ''
        })`,
        reason: `"${n.title}" membutuhkan indikator kinerja dan unit penanggung jawab yang jelas.`,
        recommendation:
          'Lengkapi penanggung jawab atau pilih/usulkan indikator kinerja sebelum disahkan.',
      });
    }

    if (n.level <= 4 && ADMINISTRATIVE_OUTCOME_REGEX.test(n.title)) {
      issues.push({
        id: `q-adm-${n.id}`,
        ruleCode: 'ADMINISTRATIVE_STRUCTURE',
        severity: 'sedang',
        nodeId: n.id,
        title: `Rumusan L${n.level} berindikasi frasa administratif: "${n.title}"`,
        reason:
          'Level 1–4 seharusnya menyatakan perubahan kondisi atau hasil (outcome), bukan sekadar nama program, kegiatan, pengadaan, atau dokumen.',
        recommendation:
          'Gunakan tombol "Alternatif Rumusan" atau "Perbaiki Rumusan" untuk mengubah fokus menjadi hasil/dampak.',
      });
    }

    if ((n.confidence ?? 0) < 60 || n.sourceReferences.length === 0) {
      issues.push({
        id: `q-weak-node-${n.id}`,
        ruleCode: 'WEAK_EVIDENCE',
        severity: 'informasi',
        nodeId: n.id,
        title: `Bukti dokumen atau tingkat keyakinan rendah pada "${n.title}"`,
        reason:
          n.sourceReferences.length === 0
            ? 'Simpul disusun dari konteks umum tanpa kutipan halaman/sheet dokumen resmi.'
            : `Skor keyakinan AI berada di angka ${n.confidence}%.`,
        recommendation:
          'Verifikasi manual dasar pemikiran simpul dan tautkan ke dokumen Renstra/RPJMD terkait.',
      });
    }

    // 6. INDICATOR_WITHOUT_SOURCE & 7. MISSING_TARGET_OR_BASELINE
    for (const ind of n.indicatorsDetail) {
      if (
        ind.originStatus === 'resmi_dokumen' &&
        (!ind.sourceDocumentTitle ||
          ind.sourceDocumentTitle === MISSING_SOURCE_TOKEN)
      ) {
        issues.push({
          id: `q-ind-src-${n.id}-${ind.id}`,
          ruleCode: 'INDICATOR_WITHOUT_SOURCE',
          severity: 'sedang',
          nodeId: n.id,
          title: `Indikator "${ind.name}" belum memiliki rujukan dokumen resmi`,
          reason:
            'Ditandai sebagai indikator dokumen tetapi nama dokumen atau halaman/sheet belum teridentifikasi.',
          recommendation:
            'Ubah status asal menjadi Rekomendasi AI atau lengkapi rujukan dokumennya.',
        });
      }

      if (
        ind.baseline === MISSING_VALUE_TOKEN ||
        ind.targetsNote === MISSING_VALUE_TOKEN
      ) {
        issues.push({
          id: `q-ind-tgt-${n.id}-${ind.id}`,
          ruleCode: 'MISSING_TARGET_OR_BASELINE',
          severity: 'informasi',
          nodeId: n.id,
          title: `Baseline/Target "${ind.name}" berstatus BELUM TERSEDIA`,
          reason:
            'AI tidak mengarang angka baseline maupun target tahunan karena tidak tercantum pada dokumen terpilih.',
          recommendation:
            'Isi angka baseline dan target resmi dari Renstra/IKU/PK di editor setelah diterapkan.',
        });
      }
    }
  }

  // 5. RELATION_WITHOUT_REASON
  for (const rel of activeRelations) {
    const reasonText = (rel.logicalReason || rel.explanation || '').trim();
    if (reasonText.length < 10) {
      issues.push({
        id: `q-rel-reason-${rel.id}`,
        ruleCode: 'RELATION_WITHOUT_REASON',
        severity: 'sedang',
        relationId: rel.id,
        title: `Relasi ${rel.sourceNodeId} -> ${rel.targetNodeId} belum memiliki alasan logis memadai`,
        reason: 'Penjelasan kontribusi antar simpul masih kosong atau terlalu singkat.',
        recommendation:
          'Jelaskan bagaimana hasil di simpul bawah berkontribusi atau menjadi prasyarat bagi simpul di atasnya.',
      });
    }
  }

  return issues;
}

/**
 * Mengganti HANYA subtree turunan di bawah `targetBranchNodeId` (untuk Regenerasi Cabang),
 * sambil mempertahankan simpul induk, simpul target cabang, cabang saudara, dan relasi lain.
 */
export function replaceBranchSubtree(params: {
  existingNodes: PerformanceNode[];
  existingRelations: NodeRelation[];
  targetBranchNodeId: string;
  newBranchNodes: PerformanceNode[];
  newBranchRelations: NodeRelation[];
}): {
  nodes: PerformanceNode[];
  relations: NodeRelation[];
  removedNodeIds: string[];
} {
  const {
    existingNodes,
    existingRelations,
    targetBranchNodeId,
    newBranchNodes,
    newBranchRelations,
  } = params;

  // Collect all strict descendants reachable from targetBranchNodeId
  const childrenByParent = new Map<string, NodeRelation[]>();
  const parentsByChild = new Map<string, NodeRelation[]>();
  for (const rel of existingRelations) {
    const cList = childrenByParent.get(rel.sourceNodeId) ?? [];
    cList.push(rel);
    childrenByParent.set(rel.sourceNodeId, cList);

    const pList = parentsByChild.get(rel.targetNodeId) ?? [];
    pList.push(rel);
    parentsByChild.set(rel.targetNodeId, pList);
  }

  // Ancestors of targetBranchNodeId must NEVER be deleted
  const ancestorIds = new Set<string>([targetBranchNodeId]);
  const ancQueue = [targetBranchNodeId];
  while (ancQueue.length > 0) {
    const curr = ancQueue.shift()!;
    for (const pRel of parentsByChild.get(curr) ?? []) {
      if (!ancestorIds.has(pRel.sourceNodeId)) {
        ancestorIds.add(pRel.sourceNodeId);
        ancQueue.push(pRel.sourceNodeId);
      }
    }
  }

  const descendantIds = new Set<string>();
  const queue = [targetBranchNodeId];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const rel of childrenByParent.get(curr) ?? []) {
      const childId = rel.targetNodeId;
      if (childId === targetBranchNodeId || ancestorIds.has(childId)) continue;
      if (!descendantIds.has(childId)) {
        descendantIds.add(childId);
        queue.push(childId);
      }
    }
  }

  const preservedNodes = existingNodes.filter((n) => !descendantIds.has(n.id));
  const preservedNodeIdSet = new Set(preservedNodes.map((n) => n.id));

  // Keep existing relations that do NOT connect into removed descendants
  const preservedRelations = existingRelations.filter(
    (r) => !descendantIds.has(r.sourceNodeId) && !descendantIds.has(r.targetNodeId)
  );

  // Deduplicate incoming branch nodes against preserved nodes (except never duplicate targetBranchNodeId)
  const filteredNewNodes = newBranchNodes.filter(
    (bn) => bn.id !== targetBranchNodeId && !preservedNodeIdSet.has(bn.id)
  );
  const mergedNodes = [...preservedNodes, ...filteredNewNodes];
  const mergedNodeIds = new Set(mergedNodes.map((n) => n.id));

  const existingRelKeys = new Set(
    preservedRelations.map((r) => `${r.sourceNodeId}->${r.targetNodeId}:${r.relationType}`)
  );
  const validNewRelations = newBranchRelations.filter((r) => {
    const key = `${r.sourceNodeId}->${r.targetNodeId}:${r.relationType}`;
    return (
      r.sourceNodeId !== r.targetNodeId &&
      mergedNodeIds.has(r.sourceNodeId) &&
      mergedNodeIds.has(r.targetNodeId) &&
      !existingRelKeys.has(key)
    );
  });

  const mergedRelations = [...preservedRelations, ...validNewRelations];
  const layoutedNodes = computeAutoLayout(mergedNodes, mergedRelations, 'TB');

  return {
    nodes: layoutedNodes,
    relations: mergedRelations,
    removedNodeIds: Array.from(descendantIds),
  };
}

export interface TreeSnapshotDiff {
  addedNodes: PerformanceNode[];
  removedNodes: PerformanceNode[];
  modifiedNodes: Array<{
    id: string;
    before: PerformanceNode;
    after: PerformanceNode;
    changes: string[];
  }>;
  addedRelations: NodeRelation[];
  removedRelations: NodeRelation[];
  addedIndicators: Indicator[];
  removedIndicators: Indicator[];
}

/**
 * Membandingkan dua snapshot Pohon Kinerja (untuk Bandingkan Versi).
 */
export function diffTreeSnapshots(
  baseSnapshot: {
    nodes: PerformanceNode[];
    relations: NodeRelation[];
    indicators: Indicator[];
    targets?: AnnualTarget[];
  },
  targetSnapshot: {
    nodes: PerformanceNode[];
    relations: NodeRelation[];
    indicators: Indicator[];
    targets?: AnnualTarget[];
  }
): TreeSnapshotDiff {
  const baseNodesMap = new Map(baseSnapshot.nodes.map((n) => [n.id, n]));
  const targetNodesMap = new Map(targetSnapshot.nodes.map((n) => [n.id, n]));

  const addedNodes = targetSnapshot.nodes.filter((n) => !baseNodesMap.has(n.id));
  const removedNodes = baseSnapshot.nodes.filter((n) => !targetNodesMap.has(n.id));
  const modifiedNodes: TreeSnapshotDiff['modifiedNodes'] = [];

  for (const after of targetSnapshot.nodes) {
    const before = baseNodesMap.get(after.id);
    if (!before) continue;
    const changes: string[] = [];
    if (before.title !== after.title) changes.push('Rumusan berubah');
    if (before.level !== after.level) {
      changes.push(`Level L${before.level} -> L${after.level}`);
    }
    if (before.responsible !== after.responsible) changes.push('Penanggung jawab berubah');
    if (before.description !== after.description) changes.push('Deskripsi berubah');
    if (before.indicatorIds.join(',') !== after.indicatorIds.join(',')) {
      changes.push('Indikator terhubung berubah');
    }
    if (changes.length > 0) {
      modifiedNodes.push({ id: after.id, before, after, changes });
    }
  }

  const relKey = (r: NodeRelation) =>
    `${r.sourceNodeId}->${r.targetNodeId}:${r.relationType}`;
  const baseRelSet = new Set(baseSnapshot.relations.map(relKey));
  const targetRelSet = new Set(targetSnapshot.relations.map(relKey));

  const addedRelations = targetSnapshot.relations.filter((r) => !baseRelSet.has(relKey(r)));
  const removedRelations = baseSnapshot.relations.filter(
    (r) => !targetRelSet.has(relKey(r))
  );

  const baseIndSet = new Set(baseSnapshot.indicators.map((i) => i.id));
  const targetIndSet = new Set(targetSnapshot.indicators.map((i) => i.id));
  const addedIndicators = targetSnapshot.indicators.filter((i) => !baseIndSet.has(i.id));
  const removedIndicators = baseSnapshot.indicators.filter((i) => !targetIndSet.has(i.id));

  return {
    addedNodes,
    removedNodes,
    modifiedNodes,
    addedRelations,
    removedRelations,
    addedIndicators,
    removedIndicators,
  };
}
