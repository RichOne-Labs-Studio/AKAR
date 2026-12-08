import {
  DocumentExtraction,
  ExtractedPerformanceInfo,
  PlanningDocument,
  PlanningDocumentCategory,
  ProjectBundle,
} from '../types/models';

export interface DocumentChunk {
  id: string;
  documentId: string;
  documentName: string;
  category: PlanningDocumentCategory;
  pageOrSheetRange: string;
  text: string;
  charCount: number;
}

const CORE_PLANNING_CATEGORIES: PlanningDocumentCategory[] = [
  'RPJMD',
  'Renstra',
  'Renja',
  'IKU',
  'Perjanjian Kinerja',
  'LKIP',
];

export function detectMissingDocumentCategories(
  projectDocs: PlanningDocument[]
): PlanningDocumentCategory[] {
  const present = new Set(
    projectDocs
      .filter((d) => d.extractionStatus !== 'gagal')
      .map((d) => d.category)
  );
  return CORE_PLANNING_CATEGORIES.filter((cat) => !present.has(cat));
}

export function buildCompactProjectSnapshot(bundle: ProjectBundle): {
  summaryText: string;
  snapshotJson: string;
} {
  const nodeMap = new Map(bundle.nodes.map((n) => [n.id, n]));
  const compactNodes = bundle.nodes.map((n) => ({
    id: n.id,
    level: n.level,
    levelType: n.levelType,
    title: n.title,
    responsible: n.responsible,
    indicatorIds: n.indicatorIds,
    verificationStatus: n.verificationStatus,
  }));

  const compactRelations = bundle.relations.map((r) => ({
    id: r.id,
    from: nodeMap.get(r.sourceNodeId)?.title ?? r.sourceNodeId,
    to: nodeMap.get(r.targetNodeId)?.title ?? r.targetNodeId,
    relationType: r.relationType,
    explanation: r.explanation,
  }));

  const compactIndicators = bundle.indicators.map((ind) => ({
    id: ind.id,
    name: ind.name,
    indicatorType: ind.indicatorType,
    unit: ind.unit,
    baseline: ind.baseline,
    formula: ind.formula,
    operationalDefinition: ind.operationalDefinition,
    dataSource: ind.dataSource,
    nodeIds: ind.nodeIds,
    targets: bundle.targets
      .filter((t) => t.indicatorId === ind.id)
      .map((t) => ({ year: t.year, value: t.targetValue, unit: t.unit })),
  }));

  const compactCascading = bundle.cascading.map((c) => ({
    id: c.id,
    nodeId: c.nodeId,
    level: c.level,
    strategicGoal: c.strategicGoal,
    programName: c.programName,
    activityName: c.activityName,
    subActivityName: c.subActivityName,
    responsible: c.responsible,
  }));

  const summaryText = [
    `OPD: ${bundle.organization.name} (${bundle.organization.regionName})`,
    `Proyek: ${bundle.project.name} (${bundle.project.startYear}-${bundle.project.endYear})`,
    `Simpul Pohon: ${bundle.nodes.length}, Relasi: ${bundle.relations.length}, Indikator: ${bundle.indicators.length}, Target Tahunan: ${bundle.targets.length}, Cascading: ${bundle.cascading.length}`,
  ].join('\n');

  const snapshotJson = JSON.stringify({
    project: {
      id: bundle.project.id,
      name: bundle.project.name,
      period: `${bundle.project.startYear}-${bundle.project.endYear}`,
      organizationName: bundle.organization.name,
    },
    nodes: compactNodes,
    relations: compactRelations,
    indicators: compactIndicators,
    cascading: compactCascading,
  });

  return { summaryText, snapshotJson };
}

/**
 * Memecah hasil ekstraksi dokumen terpilih menjadi potongan (chunk) terukur
 * dengan menjaga penanda halaman, sheet, nomor baris, dan kolom.
 */
export function buildChunksFromSelectedDocuments(params: {
  selectedDocs: PlanningDocument[];
  extractionsByDocId: Record<string, DocumentExtraction>;
  chunkSizeChars: number;
  maxChunksPerRun: number;
}): {
  chunks: DocumentChunk[];
  totalAvailableChunks: number;
  truncatedByLimit: boolean;
  skippedScanDocs: PlanningDocument[];
} {
  const safeChunkSize = Math.max(2500, Math.min(18000, params.chunkSizeChars));
  const allChunks: DocumentChunk[] = [];
  const skippedScanDocs: PlanningDocument[] = [];

  for (const doc of params.selectedDocs) {
    const ext = params.extractionsByDocId[doc.id];
    if (!ext || doc.extractionStatus === 'perlu_ocr' || doc.extractionStatus === 'gagal') {
      skippedScanDocs.push(doc);
      continue;
    }

    const segments: Array<{ loc: string; line: string }> = [];

    for (const blk of ext.blocks) {
      const prefix = blk.blockType === 'heading' ? '[JUDUL]' : '[TEKS]';
      segments.push({
        loc: blk.pageOrSection,
        line: `${prefix} [LOK: ${blk.pageOrSection}] ${blk.text}`,
      });
    }

    for (const tbl of ext.tables) {
      const headerSummary = tbl.headers
        .map((h, i) => `${tbl.columnLetters[i] ?? ''}:${h}`)
        .join(' | ');
      segments.push({
        loc: tbl.pageOrSheet,
        line: `[TABEL: ${tbl.title} | LOK: ${tbl.pageOrSheet}] KOLOM: ${headerSummary}`,
      });

      for (const row of tbl.rows) {
        const cellPairs = row.cells
          .filter((c) => c.value.trim() !== '')
          .map((c) => `${c.columnLetter}${row.rowNumber}(${tbl.headers[c.colIndex] ?? c.columnLetter})="${c.value}"`)
          .join(' ; ');
        if (cellPairs) {
          segments.push({
            loc: tbl.pageOrSheet,
            line: `[BARIS ${row.rowNumber} | LOK: ${tbl.pageOrSheet}] ${cellPairs}`,
          });
        }
      }
    }

    if (segments.length === 0) {
      skippedScanDocs.push(doc);
      continue;
    }

    let currentLines: string[] = [];
    let currentLen = 0;
    let firstLoc = segments[0].loc;
    let lastLoc = segments[0].loc;

    const flush = () => {
      if (currentLines.length === 0) return;
      const text = currentLines.join('\n');
      const rangeLabel = firstLoc === lastLoc ? firstLoc : `${firstLoc} s.d. ${lastLoc}`;
      allChunks.push({
        id: `chk-${doc.id}-${allChunks.length + 1}`,
        documentId: doc.id,
        documentName: doc.title || doc.fileName,
        category: doc.category,
        pageOrSheetRange: rangeLabel,
        text,
        charCount: text.length,
      });
      currentLines = [];
      currentLen = 0;
    };

    for (const seg of segments) {
      const lineText = seg.line.slice(0, safeChunkSize - 100);
      if (currentLines.length > 0 && currentLen + lineText.length + 1 > safeChunkSize) {
        flush();
        firstLoc = seg.loc;
      }
      if (currentLines.length === 0) {
        firstLoc = seg.loc;
      }
      lastLoc = seg.loc;
      currentLines.push(lineText);
      currentLen += lineText.length + 1;
    }
    flush();
  }

  const totalAvailableChunks = allChunks.length;
  const limited = allChunks.slice(0, Math.max(1, params.maxChunksPerRun));
  return {
    chunks: limited,
    totalAvailableChunks,
    truncatedByLimit: totalAvailableChunks > limited.length,
    skippedScanDocs,
  };
}

export function buildStage2VerifiedItemsPayload(
  items: ExtractedPerformanceInfo[],
  selectedDocIds: string[]
): Array<Record<string, unknown>> {
  const docSet = new Set(selectedDocIds);
  return items
    .filter((i) => docSet.has(i.documentId) && i.verificationStatus !== 'ditolak')
    .map((i) => ({
      id: i.id,
      infoType: i.infoType,
      text: i.isUserEdited && i.editedText ? i.editedText : i.originalText,
      verificationStatus: i.verificationStatus,
      source: {
        documentId: i.sourceRef.documentId,
        documentName: i.sourceRef.documentName,
        category: i.sourceRef.category,
        pageOrSheet: i.sourceRef.pageOrSheet,
        rowNumber: i.sourceRef.rowNumber,
        columnLetter: i.sourceRef.columnLetter,
      },
    }));
}
