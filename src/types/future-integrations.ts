import {
  CascadingEntry,
  DocumentExtraction,
  DocumentReference,
  ExtractedPerformanceInfo,
  Indicator,
  NodeRelation,
  PerformanceNode,
  PlanningDocument,
  ProjectBundle,
} from './models';

/**
 * Kontrak arsitektur untuk integrasi AI Tahap 3 dan ekstensi lanjutan.
 * Seluruh pemrosesan dokumen pada Tahap 2 berjalan 100% secara lokal di browser.
 * Pengiriman isi dokumen ke layanan AI eksternal pada Tahap 3 hanya boleh
 * dilakukan setelah pengguna memberikan persetujuan eksplisit.
 */

export interface ExternalAiConsentPayload {
  projectId: string;
  documentIds: string[];
  userConfirmedExternalTransmission: boolean;
  consentedAt: string;
}

export interface AlignmentAnalysisItem {
  sourceDocType: DocumentReference['docType'];
  sourceDocumentId: string;
  targetNodeId: string;
  alignmentScoreNotes: string;
  discrepancies: string[];
  suggestedRevision?: string;
}

export interface Phase3AiOrchestrator {
  /** Memanggil proxy backend Gemini API (/api/ai/...) setelah persetujuan pengguna */
  proposePerformanceTreeFromVerifiedInfo(
    projectId: string,
    verifiedItems: ExtractedPerformanceInfo[],
    consent: ExternalAiConsentPayload
  ): Promise<{
    nodes: PerformanceNode[];
    relations: NodeRelation[];
    indicators: Indicator[];
  }>;

  analyzeDocumentAlignment(
    bundle: ProjectBundle,
    extractions: DocumentExtraction[],
    consent: ExternalAiConsentPayload
  ): Promise<AlignmentAnalysisItem[]>;

  proposeCascadingFromDocuments(
    nodes: PerformanceNode[],
    documents: PlanningDocument[],
    extractions: DocumentExtraction[],
    consent: ExternalAiConsentPayload
  ): Promise<CascadingEntry[]>;
}

export interface ActionPlanItem {
  id: string;
  projectId: string;
  nodeId: string;
  cascadingEntryId?: string;
  quarter: 'TW I' | 'TW II' | 'TW III' | 'TW IV';
  year: number;
  actionTitle: string;
  plannedTarget: string;
  actualRealization: string;
  unit: string;
  evidenceNote?: string;
}

export interface SupabaseMigrationConfig {
  projectUrlEnvKey: 'VITE_SUPABASE_URL';
  anonKeyEnvKey: 'VITE_SUPABASE_ANON_KEY';
  storageBucket: 'planning-documents';
  targetTables: [
    'organizations',
    'projects',
    'performance_nodes',
    'node_relations',
    'indicators',
    'annual_targets',
    'responsible_persons',
    'cascading_entries',
    'planning_documents',
    'document_extractions',
    'extracted_performance_info',
    'validation_reviews',
    'audit_logs'
  ];
}
