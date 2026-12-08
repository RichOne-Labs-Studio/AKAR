export type PerformanceLevelNumber = 1 | 2 | 3 | 4 | 5;

export type VerificationStatus =
  | 'draft'
  | 'perlu_pemeriksaan'
  | 'terverifikasi'
  | 'revisi';

export type RelationType =
  | 'hierarchical'
  | 'contribution'
  | 'prerequisite'
  | 'crosscutting'
  | 'supporting';

export type ProjectStatus = 'draft' | 'penyusunan' | 'reviu' | 'final';

export type ValidationStatusCategory =
  | 'sesuai'
  | 'perlu_pemeriksaan'
  | 'tidak_sesuai';

export interface LevelConfig {
  level: PerformanceLevelNumber;
  label: string;
  outcomeCategory: string;
  color: string;
  textColor: string;
  description: string;
  responsibleRoleHint: string;
  allowedParentLevels: PerformanceLevelNumber[];
}

export interface Organization {
  id: string;
  name: string;
  shortName: string;
  governmentLevel: string;
  regionName: string;
  headOfAgency: string;
  headNip?: string;
  address: string;
  email: string;
  website?: string;
  missionSummary: string;
  updatedAt: string;
}

export interface ResponsiblePerson {
  id: string;
  projectId: string;
  name: string;
  positionTitle: string;
  unitName: string;
  roleCategory: string;
  email?: string;
  phone?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentReference {
  id: string;
  projectId: string;
  title: string;
  docType: 'RPJMD' | 'Renstra' | 'Renja' | 'IKU' | 'PK' | 'Lainnya';
  fileName?: string;
  year: string;
  pageOrSheet: string;
  notes: string;
  extractionStatus: 'manual' | 'siap_ekstraksi_fase_2';
  createdAt: string;
}

export interface PosterSignatoryConfig {
  cityDate: string;
  roleTitle: string;
  signerName: string;
  signerNip: string;
}

export type PosterOutputType = 'pohon_kinerja' | 'cascading';

export interface Project {
  id: string;
  organizationId: string;
  organizationName: string;
  name: string;
  description: string;
  startYear: number;
  endYear: number;
  status: ProjectStatus;
  isDemo?: boolean;
  demoDisclaimer?: string;
  levelConfigs: LevelConfig[];
  sourceDocuments: DocumentReference[];
  posterSignatory?: PosterSignatoryConfig;
  cardDisplayStyle?: 'modern' | 'solid_poster' | 'solid_cascading';
  createdAt: string;
  updatedAt: string;
}

export interface NodeSourceReference {
  documentId?: string;
  documentTitle: string;
  pageOrSheet: string;
}

export interface PerformanceNode {
  id: string;
  projectId: string;
  level: PerformanceLevelNumber;
  levelType: string;
  title: string;
  description: string;
  responsible: string;
  responsibleId?: string;
  indicatorIds: string[];
  targetIds: string[];
  sourceReferences: NodeSourceReference[];
  position: {
    x: number;
    y: number;
  };
  analysisNotes: string;
  verificationStatus: VerificationStatus;
  isCollapsed?: boolean;
  isIllustrative?: boolean;
  // Tahap 4 optional AI-generation rationale fields (backward compatible)
  reasoning?: string;
  confidence?: number;
  whyNeeded?: string;
  problemSolved?: string;
  expectedResult?: string;
  contributionUpward?: string;
  contributionDownward?: string;
  verificationChecklist?: string[];
  externalCrossCuttingNotes?: string[];
  /** Nama Program (L3), Nama Kegiatan (L4), atau Nama Sub Kegiatan (L5) untuk output diagram Cascading */
  nomenclatureName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface NodeRelation {
  id: string;
  projectId: string;
  sourceNodeId: string;
  targetNodeId: string;
  relationType: RelationType;
  explanation: string;
  // Tahap 4 optional relation logic & verification metadata
  logicalReason?: string;
  evidence?: string;
  confidence?: number;
  verificationStatus?: VerificationStatus;
  createdAt: string;
  updatedAt: string;
}

export type IndicatorOriginStatus =
  | 'resmi_dokumen'
  | 'rekomendasi_ai'
  | 'belum_tersedia';

export interface Indicator {
  id: string;
  projectId: string;
  name: string;
  operationalDefinition: string;
  formula: string;
  unit: string;
  indicatorType: 'IKU' | 'IKK' | 'Indikator Output' | 'Indikator Proses' | 'Lainnya';
  dataSource: string;
  responsible: string;
  baseline: string;
  nodeIds: string[];
  isIllustrative?: boolean;
  originStatus?: IndicatorOriginStatus;
  recommendationReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AnnualTarget {
  id: string;
  projectId: string;
  indicatorId: string;
  nodeId: string;
  year: number;
  targetValue: string;
  unit: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CascadingEntry {
  id: string;
  projectId: string;
  nodeId: string;
  level: PerformanceLevelNumber;
  strategicGoal: string;
  programName: string;
  activityName: string;
  subActivityName: string;
  responsible: string;
  renstraRef?: string;
  renjaRef?: string;
  notes?: string;
  isIllustrative?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ValidationFinding {
  id: string;
  projectId: string;
  ruleCode:
    | 'NO_INDICATOR'
    | 'NO_RESPONSIBLE'
    | 'NO_SOURCE'
    | 'ISOLATED_NODE'
    | 'INVALID_LEVEL_LINK'
    | 'MISSING_TARGETS'
    | 'DUPLICATE_INDICATOR'
    | 'MISSING_CONTRIBUTION_NOTE';
  status: ValidationStatusCategory;
  nodeId?: string;
  relationId?: string;
  indicatorId?: string;
  title: string;
  description: string;
  recommendation: string;
  humanOverrideStatus?: ValidationStatusCategory;
  humanReviewNote?: string;
  reviewedAt?: string;
}

export interface AuditLog {
  id: string;
  projectId: string;
  entityType:
    | 'Project'
    | 'Organization'
    | 'PerformanceNode'
    | 'NodeRelation'
    | 'Indicator'
    | 'AnnualTarget'
    | 'CascadingEntry'
    | 'ValidationFinding'
    | 'PlanningDocument'
    | 'ExtractedPerformanceInfo'
    | 'AiAnalysisResult'
    | 'AiRecommendation'
    | 'TreeVersion'
    | 'System';
  entityId: string;
  action: 'create' | 'update' | 'delete' | 'import' | 'export' | 'validate' | 'analyze';
  summary: string;
  timestamp: string;
}

export interface ProjectBundle {
  schemaVersion: string;
  exportedAt?: string;
  organization: Organization;
  project: Project;
  nodes: PerformanceNode[];
  relations: NodeRelation[];
  indicators: Indicator[];
  targets: AnnualTarget[];
  responsibles: ResponsiblePerson[];
  cascading: CascadingEntry[];
  validationOverrides: Record<
    string,
    {
      humanOverrideStatus?: ValidationStatusCategory;
      humanReviewNote?: string;
      reviewedAt?: string;
    }
  >;
  auditLogs: AuditLog[];
}

export type AiMenuSectionId =
  | 'ai-dashboard'
  | 'ai-document-analysis'
  | 'ai-extraction'
  | 'ai-linkage'
  | 'ai-consistency'
  | 'ai-gaps'
  | 'ai-recommendations'
  | 'ai-history'
  | 'ai-settings';

export type AppSectionId =
  | 'dashboard'
  | 'projects'
  | 'organization'
  | 'documents'
  | 'tree-generator'
  | 'tree-editor'
  | 'cascading'
  | 'indicators'
  | 'validation'
  | 'reports'
  | 'settings'
  | AiMenuSectionId;

// ============================================================================
// TAHAP 2: DOKUMEN PERENCANAAN, EKSTRAKSI, PENANDAAN & REFERENSI SUMBER
// ============================================================================

export type PlanningDocumentCategory =
  | 'RPJMD'
  | 'Renstra'
  | 'Renja'
  | 'IKU'
  | 'Perjanjian Kinerja'
  | 'LKIP'
  | 'Rencana Aksi'
  | 'Dokumen Pendukung'
  | 'Lainnya';

export type PlanningDocumentFormat = 'pdf' | 'docx' | 'xlsx';

export type DocumentExtractionStatus =
  | 'menunggu'
  | 'memproses'
  | 'berhasil'
  | 'perlu_ocr'
  | 'gagal';

export interface PlanningDocument {
  id: string;
  projectId: string;
  title: string;
  category: PlanningDocumentCategory;
  planningYear: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  fileFormat: PlanningDocumentFormat;
  sha256Hash: string;
  version: number;
  extractionStatus: DocumentExtractionStatus;
  pageOrSheetCount: number;
  sheetOrPageNames: string[];
  warningMessage?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredDocumentFile {
  id: string; // sama dengan PlanningDocument.id
  projectId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  data: ArrayBuffer;
  storedAt: string;
}

export interface ExtractedTextBlock {
  id: string;
  pageOrSection: string;
  pageNumber?: number;
  blockType: 'heading' | 'paragraph';
  headingLevel?: number;
  text: string;
}

export interface ExtractedTableCell {
  colIndex: number;
  columnLetter: string;
  value: string;
}

export interface ExtractedTableRow {
  rowNumber: number; // 1-based row position
  cells: ExtractedTableCell[];
}

export interface ExtractedTable {
  id: string;
  title: string;
  pageOrSheet: string;
  pageNumber?: number;
  sheetName?: string;
  headers: string[];
  columnLetters: string[];
  rows: ExtractedTableRow[];
}

export interface DocumentExtraction {
  documentId: string;
  projectId: string;
  parserEngine: 'pdfjs' | 'mammoth' | 'sheetjs';
  pageOrSheetCount: number;
  sheetOrPageNames: string[];
  isScannedPdfSuspected: boolean;
  hasMacrosOrScriptsWarning: boolean;
  totalCharacterCount: number;
  blocks: ExtractedTextBlock[];
  tables: ExtractedTable[];
  extractedAt: string;
}

export type ExtractedInfoType =
  | 'tujuan'
  | 'sasaran'
  | 'indikator'
  | 'definisi_operasional'
  | 'formula'
  | 'satuan'
  | 'baseline'
  | 'target'
  | 'program'
  | 'kegiatan'
  | 'subkegiatan'
  | 'penanggung_jawab';

export type ExtractedInfoStatus =
  | 'belum_diperiksa'
  | 'sudah_diperiksa'
  | 'diterima'
  | 'ditolak';

export interface InfoSourceProvenance {
  documentId: string;
  documentName: string;
  category: PlanningDocumentCategory;
  pageOrSheet: string;
  rowNumber?: number;
  columnLetter?: string;
  columnName?: string;
  sourceQuote: string;
}

export interface LinkedPhase1Target {
  id: string;
  targetType: 'node' | 'indicator' | 'target' | 'responsible' | 'cascading';
  targetId: string;
  targetLabel: string;
  appliedField: string;
  linkedAt: string;
}

export interface ExtractedPerformanceInfo {
  id: string;
  projectId: string;
  documentId: string;
  infoType: ExtractedInfoType;
  originalText: string; // Kutipan asli dokumen (tidak diubah oleh edit pengguna)
  editedText?: string; // Hasil penyesuaian/edit pengguna bila ada
  isUserEdited: boolean;
  sourceRef: InfoSourceProvenance;
  verificationStatus: ExtractedInfoStatus;
  reviewNote?: string;
  linkedTargets: LinkedPhase1Target[];
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// TAHAP 3: AI ANALYSIS ENGINE (GEMINI SERVER-SIDE, CHUNKING & VERIFIKASI)
// ============================================================================

export type AiAnalysisType =
  | 'analisis_dokumen'
  | 'ekstraksi_kinerja'
  | 'analisis_keterkaitan'
  | 'analisis_konsistensi'
  | 'analisis_kesenjangan'
  | 'rekomendasi_ai';

export type AiThinkingPreference = 'LOW' | 'MEDIUM' | 'HIGH';

export type AiVerificationStatus =
  | 'belum_diperiksa'
  | 'sudah_diperiksa'
  | 'diterima'
  | 'ditolak';

export type AiAnalysisOverallStatus =
  | 'belum_diperiksa'
  | 'sebagian_diverifikasi'
  | 'terverifikasi'
  | 'ditolak';

export type AiPerformanceElementType =
  | 'isu_strategis'
  | 'kondisi_permasalahan'
  | 'tugas_dan_fungsi'
  | 'tujuan'
  | 'sasaran'
  | 'indikator'
  | 'definisi_operasional'
  | 'formula'
  | 'satuan'
  | 'baseline'
  | 'target'
  | 'program'
  | 'kegiatan'
  | 'subkegiatan'
  | 'penanggung_jawab';

export interface AiModelOption {
  id: string;
  label: string;
  description: string;
  tier: 'standard' | 'lite';
  supportsThinkingLevel: boolean;
  recommendedFor: string;
}

export interface AiBackendConfigResponse {
  serverKeyConfigured: boolean;
  defaultModelId: string;
  models: AiModelOption[];
  defaultChunkSizeChars: number;
  minChunkSizeChars: number;
  maxChunkSizeChars: number;
  defaultMaxChunksPerRun: number;
  maxChunksHardCap: number;
}

export interface AiSettings {
  selectedModelId: string;
  thinkingPreference: AiThinkingPreference;
  chunkSizeChars: number;
  maxChunksPerRun: number;
  requireConsentEachRun: boolean;
  updatedAt: string;
}

export interface AiSourceDocumentRef {
  documentId: string;
  documentName: string;
  category: PlanningDocumentCategory;
  pageOrSheetCount: number;
  planningYear: string;
}

export interface AiEvidenceCitation {
  id: string;
  documentId: string;
  documentName: string;
  category: PlanningDocumentCategory | string;
  pageOrSheet: string;
  rowNumber?: number;
  columnLetter?: string;
  quote: string;
  isMissingEvidence: boolean;
}

export interface AiFactItem {
  id: string;
  elementType: AiPerformanceElementType;
  label: string;
  statement: string;
  citation: AiEvidenceCitation;
}

export interface AiInterpretationItem {
  id: string;
  topic: string;
  statement: string;
  basisNote: string;
  relatedCitationIds: string[];
}

export interface AiMissingInfoItem {
  id: string;
  topic: string;
  expectedScope: string;
  statusNote: string; // "Tidak ditemukan dalam dokumen yang dianalisis"
  reason: string;
}

export interface AiFindingItem {
  id: string;
  category: string;
  severity: 'kritis' | 'sedang' | 'informasi';
  title: string;
  epistemicType: 'fakta' | 'interpretasi' | 'kesenjangan';
  factSummary: string;
  interpretationSummary: string;
  reason: string;
  relatedNodeId?: string;
  relatedIndicatorId?: string;
  evidenceIds: string[];
}

export interface AiRecommendationItem {
  id: string;
  analysisId: string;
  projectId: string;
  temuan: string;
  kondisi: string;
  analisis: string;
  dasarPertimbangan: string;
  rekomendasi: string;
  editedRekomendasi?: string;
  isUserEdited: boolean;
  dampak: string;
  prioritas: 'tinggi' | 'sedang' | 'rendah';
  referensiDokumen: string;
  kutipanBukti: string;
  evidenceCitations: AiEvidenceCitation[];
  suggestedTargetType?: 'node' | 'indicator' | 'relation' | 'cascading' | 'dokumen';
  suggestedTargetId?: string;
  suggestedField?: string;
  suggestedValue?: string;
  verificationStatus: AiVerificationStatus;
  reviewNote?: string;
  appliedToPhase1: boolean;
  appliedSummary?: string;
  updatedAt: string;
}

export interface AiAnalysisConfidence {
  level: 'tinggi' | 'sedang' | 'rendah';
  score: number;
  rationale: string;
}

export interface AiAnalysisResult {
  analysisId: string;
  projectId: string;
  analysisType: AiAnalysisType;
  title: string;
  modelId: string;
  chunkCountProcessed: number;
  chunkCountTotal: number;
  sourceDocuments: AiSourceDocumentRef[];
  facts: AiFactItem[];
  interpretations: AiInterpretationItem[];
  missingInformation: AiMissingInfoItem[];
  findings: AiFindingItem[];
  evidence: AiEvidenceCitation[];
  recommendations: AiRecommendationItem[];
  confidence: AiAnalysisConfidence;
  verificationStatus: AiAnalysisOverallStatus;
  executiveSummary: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiUsageLog {
  id: string;
  projectId: string;
  analysisId?: string;
  actionType: 'test_connection' | 'analyze_chunk' | 'synthesize';
  analysisType?: AiAnalysisType;
  modelId: string;
  documentCount: number;
  chunkIndex?: number;
  promptChars: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  durationMs: number;
  status: 'berhasil' | 'gagal' | 'kuota_habis';
  errorCode?: string;
  errorMessage?: string;
  createdAt: string;
}

// ============================================================================
// TAHAP 4: AI GENERATOR POHON KINERJA, VALIDASI DRAFT & VERSIONING
// ============================================================================

export type TreeGenerationAction =
  | 'create_new_tree'
  | 'generate_full_tree'
  | 'generate_branch'
  | 'generate_alternatives'
  | 'refine_node'
  | 'analyze_relations'
  | 'regenerate_branch';

export type DraftItemDecision = 'menunggu' | 'diterima' | 'ditolak';

export interface GeneratedDraftIndicator {
  id: string;
  name: string;
  originStatus: IndicatorOriginStatus;
  recommendationReason: string;
  operationalDefinition: string;
  formula: string;
  unit: string;
  indicatorType: Indicator['indicatorType'];
  dataSource: string;
  baseline: string; // 'BELUM TERSEDIA' jika tidak ditemukan di dokumen
  targetsNote: string; // 'BELUM TERSEDIA' atau ringkasan target dokumen
  sourceDocumentTitle: string;
  sourcePageOrSheet: string;
}

export interface GeneratedDraftNode extends PerformanceNode {
  draftDecision: DraftItemDecision;
  indicatorsDetail: GeneratedDraftIndicator[];
}

export interface GeneratedDraftRelation extends NodeRelation {
  draftDecision: DraftItemDecision;
}

export interface AlternativeFormulationOption {
  id: string;
  title: string;
  description: string;
  reasoning: string;
  outcomeFocusNote: string;
  recommendedIndicatorName: string;
  recommendedUnit: string;
  confidence: number;
}

export interface RelationAnalysisFinding {
  id: string;
  relationId?: string;
  sourceNodeTitle: string;
  targetNodeTitle: string;
  logicStatus: 'kuat' | 'perlu_perbaikan' | 'lemah_administratif';
  assessment: string;
  suggestion: string;
  suggestedRelationType?: RelationType;
}

export interface TreeDraftValidationIssue {
  id: string;
  ruleCode:
    | 'DUPLICATE_NODE_OR_INDICATOR'
    | 'INVALID_LEVEL_ORDER'
    | 'DANGLING_OR_CYCLE_RELATION'
    | 'MISSING_INDICATOR_OR_RESPONSIBLE'
    | 'RELATION_WITHOUT_REASON'
    | 'INDICATOR_WITHOUT_SOURCE'
    | 'MISSING_TARGET_OR_BASELINE'
    | 'WEAK_EVIDENCE'
    | 'ADMINISTRATIVE_STRUCTURE';
  severity: 'kritis' | 'sedang' | 'informasi';
  nodeId?: string;
  relationId?: string;
  title: string;
  reason: string;
  recommendation: string;
}

export interface GeneratedTreeDraft {
  draftId: string;
  projectId: string;
  action: TreeGenerationAction;
  modelId: string;
  summary: string;
  targetBranchNodeId?: string;
  nodes: GeneratedDraftNode[];
  relations: GeneratedDraftRelation[];
  alternatives?: AlternativeFormulationOption[];
  relationFindings?: RelationAnalysisFinding[];
  validationIssues: TreeDraftValidationIssue[];
  sourceDocuments: AiSourceDocumentRef[];
  createdAt: string;
}

export type TreeVersionApprovalStatus = 'draft' | 'disetujui' | 'arsip';

export interface TreeVersion {
  id: string;
  projectId: string;
  versionNumber: number;
  versionLabel: string;
  createdAt: string;
  sourceDocuments: AiSourceDocumentRef[];
  levelConfigsSnapshot: LevelConfig[];
  changeSummary: string;
  approvalStatus: TreeVersionApprovalStatus;
  approvedBy: string;
  actionOrigin: TreeGenerationAction | 'manual_snapshot' | 'restore';
  snapshot: {
    nodes: PerformanceNode[];
    relations: NodeRelation[];
    indicators: Indicator[];
    targets: AnnualTarget[];
  };
}



