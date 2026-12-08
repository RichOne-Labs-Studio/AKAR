import {
  AiAnalysisResult,
  AiSettings,
  AiUsageLog,
  AnnualTarget,
  AuditLog,
  CascadingEntry,
  DocumentExtraction,
  ExtractedPerformanceInfo,
  Indicator,
  NodeRelation,
  Organization,
  PerformanceNode,
  PlanningDocument,
  Project,
  ProjectBundle,
  ResponsiblePerson,
  StoredDocumentFile,
  TreeVersion,
  ValidationStatusCategory,
} from '../types/models';

/**
 * Abstraksi repositori persistensi proyek Pohon Kinerja OPD.
 * Tahap 1, 2, dan 3 menggunakan IndexedDB lokal (browser persistence) dengan store
 * terpisah untuk metadata proyek, metadata dokumen, file biner asli,
 * hasil ekstraksi, informasi teridentifikasi, hasil analisis AI, dan riwayat penggunaan
 * agar kelak mudah dipindahkan ke Supabase Storage + Supabase PostgreSQL.
 */
export interface IProjectRepository {
  initialize(): Promise<void>;

  // Organization
  getOrganization(): Promise<Organization>;
  saveOrganization(org: Organization): Promise<Organization>;

  // Projects
  listProjects(): Promise<Project[]>;
  getProjectBundle(projectId: string): Promise<ProjectBundle | null>;
  saveProject(project: Project): Promise<Project>;
  createProject(project: Project): Promise<ProjectBundle>;
  deleteProject(projectId: string): Promise<void>;

  // Whole bundle atomic save (for tree editor, undo/redo snapshots, import)
  saveProjectBundle(bundle: ProjectBundle): Promise<ProjectBundle>;

  // Granular CRUD helpers
  upsertNode(node: PerformanceNode): Promise<PerformanceNode>;
  deleteNode(projectId: string, nodeId: string): Promise<void>;

  upsertRelation(relation: NodeRelation): Promise<NodeRelation>;
  deleteRelation(projectId: string, relationId: string): Promise<void>;

  upsertIndicator(indicator: Indicator): Promise<Indicator>;
  deleteIndicator(projectId: string, indicatorId: string): Promise<void>;

  replaceNodeTargets(
    projectId: string,
    nodeId: string,
    targets: AnnualTarget[]
  ): Promise<AnnualTarget[]>;

  upsertResponsible(person: ResponsiblePerson): Promise<ResponsiblePerson>;
  deleteResponsible(projectId: string, personId: string): Promise<void>;

  upsertCascading(entry: CascadingEntry): Promise<CascadingEntry>;
  deleteCascading(projectId: string, entryId: string): Promise<void>;

  saveValidationReview(
    projectId: string,
    findingId: string,
    review: {
      humanOverrideStatus?: ValidationStatusCategory;
      humanReviewNote?: string;
      reviewedAt?: string;
    }
  ): Promise<void>;

  appendAuditLog(log: AuditLog): Promise<void>;

  // Tahap 2: Dokumen Perencanaan, File Asli, Hasil Ekstraksi & Informasi Teridentifikasi
  listPlanningDocuments(projectId: string): Promise<PlanningDocument[]>;
  getDocumentFile(documentId: string): Promise<StoredDocumentFile | null>;
  getDocumentExtraction(documentId: string): Promise<DocumentExtraction | null>;
  saveDocumentWithExtraction(payload: {
    metadata: PlanningDocument;
    file?: StoredDocumentFile;
    extraction?: DocumentExtraction;
  }): Promise<PlanningDocument>;
  updateDocumentMetadata(doc: PlanningDocument): Promise<PlanningDocument>;
  deletePlanningDocument(projectId: string, documentId: string): Promise<void>;

  listExtractedInfo(projectId: string, documentId?: string): Promise<ExtractedPerformanceInfo[]>;
  upsertExtractedInfo(item: ExtractedPerformanceInfo): Promise<ExtractedPerformanceInfo>;
  deleteExtractedInfo(itemId: string): Promise<void>;

  // Tahap 3: AI Analysis Engine History, Usage Logs & Settings
  listAiAnalyses(projectId: string): Promise<AiAnalysisResult[]>;
  saveAiAnalysis(analysis: AiAnalysisResult): Promise<AiAnalysisResult>;
  listAiUsageLogs(projectId?: string): Promise<AiUsageLog[]>;
  appendAiUsageLog(log: AiUsageLog): Promise<void>;
  getAiSettings(): Promise<AiSettings | null>;
  saveAiSettings(settings: AiSettings): Promise<AiSettings>;

  // Tahap 4: Tree Versioning
  listTreeVersions(projectId: string): Promise<TreeVersion[]>;
  saveTreeVersion(version: TreeVersion): Promise<TreeVersion>;
  deleteTreeVersion(versionId: string): Promise<void>;

  // Backup & Demo controls
  exportProjectJson(projectId: string): Promise<string>;
  importProjectJson(jsonString: string): Promise<ProjectBundle>;
  restoreDemoProject(): Promise<ProjectBundle>;
  clearAllData(): Promise<void>;
}

