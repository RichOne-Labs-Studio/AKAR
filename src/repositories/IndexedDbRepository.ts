import { createDefaultOrganization, createDemoProjectBundle } from '../data/demoProject';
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
import { IProjectRepository } from './IProjectRepository';

const DB_NAME = 'pohon_kinerja_opd_db';
const DB_VERSION = 4;
const STORE_META = 'meta';
const STORE_BUNDLES = 'project_bundles';
const STORE_PLANNING_DOCS = 'planning_documents';
const STORE_DOCUMENT_FILES = 'document_files';
const STORE_DOCUMENT_EXTRACTIONS = 'document_extractions';
const STORE_EXTRACTED_INFO = 'extracted_info_items';
const STORE_AI_ANALYSES = 'ai_analyses';
const STORE_AI_USAGE_LOGS = 'ai_usage_logs';
const STORE_TREE_VERSIONS = 'tree_versions';

const META_ORG_KEY = 'organization';
const META_INIT_KEY = 'initialized_v1';
const META_AI_SETTINGS_KEY = 'ai_settings';
const LS_BACKUP_KEY = 'pohon_kinerja_opd_fallback_v1';

interface LocalSnapshot {
  initialized: boolean;
  organization: Organization;
  bundles: Record<string, ProjectBundle>;
  planningDocuments?: Record<string, PlanningDocument>;
  documentExtractions?: Record<string, DocumentExtraction>;
  extractedInfo?: Record<string, ExtractedPerformanceInfo>;
  aiAnalyses?: Record<string, AiAnalysisResult>;
  aiUsageLogs?: AiUsageLog[];
  aiSettings?: AiSettings;
  treeVersions?: Record<string, TreeVersion>;
}

export class IndexedDbRepository implements IProjectRepository {
  private db: IDBDatabase | null = null;
  private useLocalStorageOnly = false;

  private async openDb(): Promise<IDBDatabase | null> {
    if (this.db) return this.db;
    if (this.useLocalStorageOnly || typeof indexedDB === 'undefined') {
      this.useLocalStorageOnly = true;
      return null;
    }

    return new Promise((resolve) => {
      try {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE_META)) {
            db.createObjectStore(STORE_META);
          }
          if (!db.objectStoreNames.contains(STORE_BUNDLES)) {
            db.createObjectStore(STORE_BUNDLES, { keyPath: 'project.id' });
          }
          if (!db.objectStoreNames.contains(STORE_PLANNING_DOCS)) {
            const s = db.createObjectStore(STORE_PLANNING_DOCS, { keyPath: 'id' });
            s.createIndex('by_project', 'projectId', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORE_DOCUMENT_FILES)) {
            const s = db.createObjectStore(STORE_DOCUMENT_FILES, { keyPath: 'id' });
            s.createIndex('by_project', 'projectId', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORE_DOCUMENT_EXTRACTIONS)) {
            const s = db.createObjectStore(STORE_DOCUMENT_EXTRACTIONS, {
              keyPath: 'documentId',
            });
            s.createIndex('by_project', 'projectId', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORE_EXTRACTED_INFO)) {
            const s = db.createObjectStore(STORE_EXTRACTED_INFO, { keyPath: 'id' });
            s.createIndex('by_project', 'projectId', { unique: false });
            s.createIndex('by_document', 'documentId', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORE_AI_ANALYSES)) {
            const s = db.createObjectStore(STORE_AI_ANALYSES, { keyPath: 'analysisId' });
            s.createIndex('by_project', 'projectId', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORE_AI_USAGE_LOGS)) {
            const s = db.createObjectStore(STORE_AI_USAGE_LOGS, { keyPath: 'id' });
            s.createIndex('by_project', 'projectId', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORE_TREE_VERSIONS)) {
            const s = db.createObjectStore(STORE_TREE_VERSIONS, { keyPath: 'id' });
            s.createIndex('by_project', 'projectId', { unique: false });
          }
        };
        request.onsuccess = () => {
          this.db = request.result;
          resolve(this.db);
        };
        request.onerror = () => {
          this.useLocalStorageOnly = true;
          resolve(null);
        };
      } catch {
        this.useLocalStorageOnly = true;
        resolve(null);
      }
    });
  }

  private readFallback(): LocalSnapshot {
    try {
      const raw = localStorage.getItem(LS_BACKUP_KEY);
      if (raw) {
        return JSON.parse(raw) as LocalSnapshot;
      }
    } catch {
      // ignore parse failure
    }
    return {
      initialized: false,
      organization: createDefaultOrganization(),
      bundles: {},
    };
  }

  private writeFallback(snapshot: LocalSnapshot): void {
    try {
      localStorage.setItem(LS_BACKUP_KEY, JSON.stringify(snapshot));
    } catch {
      // ignore quota failure
    }
  }

  private async idbGet<T>(storeName: string, key: string): Promise<T | undefined> {
    const db = await this.openDb();
    if (!db) return undefined;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
    });
  }

  private async idbGetAll<T>(storeName: string): Promise<T[]> {
    const db = await this.openDb();
    if (!db) return [];
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as T[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  }

  private async idbPut(storeName: string, value: unknown, key?: string): Promise<void> {
    const db = await this.openDb();
    if (!db) return;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = key !== undefined ? store.put(value, key) : store.put(value);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  private async idbDelete(storeName: string, key: string): Promise<void> {
    const db = await this.openDb();
    if (!db) return;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async initialize(): Promise<void> {
    const db = await this.openDb();
    if (!db) {
      const snap = this.readFallback();
      if (!snap.initialized) {
        const demo = createDemoProjectBundle();
        snap.initialized = true;
        snap.organization = demo.organization;
        snap.bundles[demo.project.id] = demo;
        this.writeFallback(snap);
      }
      return;
    }

    const isInit = await this.idbGet<boolean>(STORE_META, META_INIT_KEY);
    if (!isInit) {
      const demo = createDemoProjectBundle();
      await this.idbPut(STORE_META, demo.organization, META_ORG_KEY);
      await this.idbPut(STORE_BUNDLES, demo);
      await this.idbPut(STORE_META, true, META_INIT_KEY);
    }
  }

  async getOrganization(): Promise<Organization> {
    await this.initialize();
    if (this.useLocalStorageOnly) {
      return this.readFallback().organization;
    }
    const org = await this.idbGet<Organization>(STORE_META, META_ORG_KEY);
    return org ?? createDefaultOrganization();
  }

  async saveOrganization(org: Organization): Promise<Organization> {
    const updated: Organization = { ...org, updatedAt: new Date().toISOString() };
    if (this.useLocalStorageOnly) {
      const snap = this.readFallback();
      snap.organization = updated;
      this.writeFallback(snap);
      return updated;
    }
    await this.idbPut(STORE_META, updated, META_ORG_KEY);
    return updated;
  }

  async listProjects(): Promise<Project[]> {
    await this.initialize();
    if (this.useLocalStorageOnly) {
      return Object.values(this.readFallback().bundles)
        .map((b) => b.project)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    const bundles = await this.idbGetAll<ProjectBundle>(STORE_BUNDLES);
    return bundles
      .map((b) => b.project)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getProjectBundle(projectId: string): Promise<ProjectBundle | null> {
    await this.initialize();
    if (this.useLocalStorageOnly) {
      return this.readFallback().bundles[projectId] ?? null;
    }
    const bundle = await this.idbGet<ProjectBundle>(STORE_BUNDLES, projectId);
    return bundle ?? null;
  }

  async saveProject(project: Project): Promise<Project> {
    const bundle = await this.getProjectBundle(project.id);
    const updatedProject = { ...project, updatedAt: new Date().toISOString() };
    if (bundle) {
      await this.saveProjectBundle({ ...bundle, project: updatedProject });
    }
    return updatedProject;
  }

  async createProject(project: Project): Promise<ProjectBundle> {
    const org = await this.getOrganization();
    const now = new Date().toISOString();
    const bundle: ProjectBundle = {
      schemaVersion: '1.0.0',
      organization: org,
      project: {
        ...project,
        createdAt: project.createdAt || now,
        updatedAt: now,
      },
      nodes: [],
      relations: [],
      indicators: [],
      targets: [],
      responsibles: [],
      cascading: [],
      validationOverrides: {},
      auditLogs: [
        {
          id: `log-${Date.now()}`,
          projectId: project.id,
          entityType: 'Project',
          entityId: project.id,
          action: 'create',
          summary: `Proyek "${project.name}" dibuat.`,
          timestamp: now,
        },
      ],
    };
    return this.saveProjectBundle(bundle);
  }

  async deleteProject(projectId: string): Promise<void> {
    if (this.useLocalStorageOnly) {
      const snap = this.readFallback();
      delete snap.bundles[projectId];
      if (snap.planningDocuments) {
        for (const [k, v] of Object.entries(snap.planningDocuments)) {
          if (v.projectId === projectId) delete snap.planningDocuments[k];
        }
      }
      if (snap.documentExtractions) {
        for (const [k, v] of Object.entries(snap.documentExtractions)) {
          if (v.projectId === projectId) delete snap.documentExtractions[k];
        }
      }
      if (snap.extractedInfo) {
        for (const [k, v] of Object.entries(snap.extractedInfo)) {
          if (v.projectId === projectId) delete snap.extractedInfo[k];
        }
      }
      if (snap.aiAnalyses) {
        for (const [k, v] of Object.entries(snap.aiAnalyses)) {
          if (v.projectId === projectId) delete snap.aiAnalyses[k];
        }
      }
      if (snap.aiUsageLogs) {
        snap.aiUsageLogs = snap.aiUsageLogs.filter((l) => l.projectId !== projectId);
      }
      if (snap.treeVersions) {
        for (const [k, v] of Object.entries(snap.treeVersions)) {
          if (v.projectId === projectId) delete snap.treeVersions[k];
        }
      }
      this.writeFallback(snap);
      return;
    }

    const docs = await this.listPlanningDocuments(projectId);
    for (const d of docs) {
      await this.deletePlanningDocument(projectId, d.id);
    }
    const analyses = await this.listAiAnalyses(projectId);
    for (const a of analyses) {
      await this.idbDelete(STORE_AI_ANALYSES, a.analysisId);
    }
    const logs = await this.listAiUsageLogs(projectId);
    for (const l of logs) {
      await this.idbDelete(STORE_AI_USAGE_LOGS, l.id);
    }
    const versions = await this.listTreeVersions(projectId);
    for (const v of versions) {
      await this.idbDelete(STORE_TREE_VERSIONS, v.id);
    }
    await this.idbDelete(STORE_BUNDLES, projectId);
  }

  async saveProjectBundle(bundle: ProjectBundle): Promise<ProjectBundle> {
    const updatedBundle: ProjectBundle = {
      ...bundle,
      project: {
        ...bundle.project,
        updatedAt: new Date().toISOString(),
      },
    };
    if (this.useLocalStorageOnly) {
      const snap = this.readFallback();
      snap.bundles[updatedBundle.project.id] = updatedBundle;
      this.writeFallback(snap);
      return updatedBundle;
    }
    await this.idbPut(STORE_BUNDLES, updatedBundle);
    return updatedBundle;
  }

  async upsertNode(node: PerformanceNode): Promise<PerformanceNode> {
    const bundle = await this.getProjectBundle(node.projectId);
    if (!bundle) throw new Error('Proyek tidak ditemukan.');
    const now = new Date().toISOString();
    const updatedNode: PerformanceNode = { ...node, updatedAt: now };
    const idx = bundle.nodes.findIndex((n) => n.id === node.id);
    const nextNodes =
      idx >= 0
        ? bundle.nodes.map((n, i) => (i === idx ? updatedNode : n))
        : [...bundle.nodes, updatedNode];
    await this.saveProjectBundle({ ...bundle, nodes: nextNodes });
    return updatedNode;
  }

  async deleteNode(projectId: string, nodeId: string): Promise<void> {
    const bundle = await this.getProjectBundle(projectId);
    if (!bundle) return;
    await this.saveProjectBundle({
      ...bundle,
      nodes: bundle.nodes.filter((n) => n.id !== nodeId),
      relations: bundle.relations.filter(
        (r) => r.sourceNodeId !== nodeId && r.targetNodeId !== nodeId
      ),
      targets: bundle.targets.filter((t) => t.nodeId !== nodeId),
      cascading: bundle.cascading.filter((c) => c.nodeId !== nodeId),
    });
  }

  async upsertRelation(relation: NodeRelation): Promise<NodeRelation> {
    const bundle = await this.getProjectBundle(relation.projectId);
    if (!bundle) throw new Error('Proyek tidak ditemukan.');
    const now = new Date().toISOString();
    const updatedRel: NodeRelation = { ...relation, updatedAt: now };
    const idx = bundle.relations.findIndex((r) => r.id === relation.id);
    const nextRels =
      idx >= 0
        ? bundle.relations.map((r, i) => (i === idx ? updatedRel : r))
        : [...bundle.relations, updatedRel];
    await this.saveProjectBundle({ ...bundle, relations: nextRels });
    return updatedRel;
  }

  async deleteRelation(projectId: string, relationId: string): Promise<void> {
    const bundle = await this.getProjectBundle(projectId);
    if (!bundle) return;
    await this.saveProjectBundle({
      ...bundle,
      relations: bundle.relations.filter((r) => r.id !== relationId),
    });
  }

  async upsertIndicator(indicator: Indicator): Promise<Indicator> {
    const bundle = await this.getProjectBundle(indicator.projectId);
    if (!bundle) throw new Error('Proyek tidak ditemukan.');
    const now = new Date().toISOString();
    const updatedInd: Indicator = { ...indicator, updatedAt: now };
    const idx = bundle.indicators.findIndex((i) => i.id === indicator.id);
    const nextIndicators =
      idx >= 0
        ? bundle.indicators.map((item, i) => (i === idx ? updatedInd : item))
        : [...bundle.indicators, updatedInd];

    // Keep PerformanceNode.indicatorIds synchronized
    const nextNodes = bundle.nodes.map((node) => {
      const shouldLink = updatedInd.nodeIds.includes(node.id);
      const currentlyLinked = node.indicatorIds.includes(updatedInd.id);
      if (shouldLink && !currentlyLinked) {
        return { ...node, indicatorIds: [...node.indicatorIds, updatedInd.id], updatedAt: now };
      }
      if (!shouldLink && currentlyLinked) {
        return {
          ...node,
          indicatorIds: node.indicatorIds.filter((id) => id !== updatedInd.id),
          updatedAt: now,
        };
      }
      return node;
    });

    await this.saveProjectBundle({
      ...bundle,
      indicators: nextIndicators,
      nodes: nextNodes,
    });
    return updatedInd;
  }

  async deleteIndicator(projectId: string, indicatorId: string): Promise<void> {
    const bundle = await this.getProjectBundle(projectId);
    if (!bundle) return;
    const now = new Date().toISOString();
    await this.saveProjectBundle({
      ...bundle,
      indicators: bundle.indicators.filter((i) => i.id !== indicatorId),
      targets: bundle.targets.filter((t) => t.indicatorId !== indicatorId),
      nodes: bundle.nodes.map((n) => ({
        ...n,
        indicatorIds: n.indicatorIds.filter((id) => id !== indicatorId),
        updatedAt: n.indicatorIds.includes(indicatorId) ? now : n.updatedAt,
      })),
    });
  }

  async replaceNodeTargets(
    projectId: string,
    nodeId: string,
    targets: AnnualTarget[]
  ): Promise<AnnualTarget[]> {
    const bundle = await this.getProjectBundle(projectId);
    if (!bundle) throw new Error('Proyek tidak ditemukan.');
    const remaining = bundle.targets.filter((t) => t.nodeId !== nodeId);
    const nextTargets = [...remaining, ...targets];
    const nextNodes = bundle.nodes.map((n) =>
      n.id === nodeId
        ? { ...n, targetIds: targets.map((t) => t.id), updatedAt: new Date().toISOString() }
        : n
    );
    await this.saveProjectBundle({
      ...bundle,
      targets: nextTargets,
      nodes: nextNodes,
    });
    return targets;
  }

  async upsertResponsible(person: ResponsiblePerson): Promise<ResponsiblePerson> {
    const bundle = await this.getProjectBundle(person.projectId);
    if (!bundle) throw new Error('Proyek tidak ditemukan.');
    const now = new Date().toISOString();
    const updated: ResponsiblePerson = { ...person, updatedAt: now };
    const idx = bundle.responsibles.findIndex((p) => p.id === person.id);
    const next =
      idx >= 0
        ? bundle.responsibles.map((p, i) => (i === idx ? updated : p))
        : [...bundle.responsibles, updated];
    await this.saveProjectBundle({ ...bundle, responsibles: next });
    return updated;
  }

  async deleteResponsible(projectId: string, personId: string): Promise<void> {
    const bundle = await this.getProjectBundle(projectId);
    if (!bundle) return;
    await this.saveProjectBundle({
      ...bundle,
      responsibles: bundle.responsibles.filter((p) => p.id !== personId),
    });
  }

  async upsertCascading(entry: CascadingEntry): Promise<CascadingEntry> {
    const bundle = await this.getProjectBundle(entry.projectId);
    if (!bundle) throw new Error('Proyek tidak ditemukan.');
    const now = new Date().toISOString();
    const updated: CascadingEntry = { ...entry, updatedAt: now };
    const idx = bundle.cascading.findIndex((c) => c.id === entry.id);
    const next =
      idx >= 0
        ? bundle.cascading.map((c, i) => (i === idx ? updated : c))
        : [...bundle.cascading, updated];
    await this.saveProjectBundle({ ...bundle, cascading: next });
    return updated;
  }

  async deleteCascading(projectId: string, entryId: string): Promise<void> {
    const bundle = await this.getProjectBundle(projectId);
    if (!bundle) return;
    await this.saveProjectBundle({
      ...bundle,
      cascading: bundle.cascading.filter((c) => c.id !== entryId),
    });
  }

  async saveValidationReview(
    projectId: string,
    findingId: string,
    review: {
      humanOverrideStatus?: ValidationStatusCategory;
      humanReviewNote?: string;
      reviewedAt?: string;
    }
  ): Promise<void> {
    const bundle = await this.getProjectBundle(projectId);
    if (!bundle) return;
    const nextOverrides = {
      ...bundle.validationOverrides,
      [findingId]: review,
    };
    await this.saveProjectBundle({
      ...bundle,
      validationOverrides: nextOverrides,
    });
  }

  async appendAuditLog(log: AuditLog): Promise<void> {
    const bundle = await this.getProjectBundle(log.projectId);
    if (!bundle) return;
    const nextLogs = [log, ...bundle.auditLogs].slice(0, 150);
    await this.saveProjectBundle({
      ...bundle,
      auditLogs: nextLogs,
    });
  }

  async exportProjectJson(projectId: string): Promise<string> {
    const bundle = await this.getProjectBundle(projectId);
    if (!bundle) throw new Error('Proyek tidak ditemukan untuk diekspor.');
    const payload: ProjectBundle = {
      ...bundle,
      exportedAt: new Date().toISOString(),
    };
    return JSON.stringify(payload, null, 2);
  }

  async importProjectJson(jsonString: string): Promise<ProjectBundle> {
    const parsed = JSON.parse(jsonString) as Partial<ProjectBundle>;
    if (
      !parsed ||
      !parsed.project ||
      !Array.isArray(parsed.nodes) ||
      !Array.isArray(parsed.relations)
    ) {
      throw new Error('Format file JSON proyek Pohon Kinerja OPD tidak valid.');
    }

    const now = new Date().toISOString();
    const existing = await this.getProjectBundle(parsed.project.id);
    const newId = existing ? `${parsed.project.id}-imp-${Date.now()}` : parsed.project.id;

    const remapProjectId = <T extends { projectId: string }>(items: T[] = []): T[] =>
      items.map((item) => ({ ...item, projectId: newId }));

    const importedBundle: ProjectBundle = {
      schemaVersion: parsed.schemaVersion || '1.0.0',
      organization: parsed.organization || (await this.getOrganization()),
      project: {
        ...parsed.project,
        id: newId,
        name: existing ? `${parsed.project.name} (Impor)` : parsed.project.name,
        sourceDocuments: remapProjectId(parsed.project.sourceDocuments || []),
        updatedAt: now,
      },
      nodes: remapProjectId(parsed.nodes),
      relations: remapProjectId(parsed.relations),
      indicators: remapProjectId(parsed.indicators || []),
      targets: remapProjectId(parsed.targets || []),
      responsibles: remapProjectId(parsed.responsibles || []),
      cascading: remapProjectId(parsed.cascading || []),
      validationOverrides: parsed.validationOverrides || {},
      auditLogs: [
        {
          id: `log-imp-${Date.now()}`,
          projectId: newId,
          entityType: 'Project',
          entityId: newId,
          action: 'import',
          summary: `Proyek diimpor dari cadangan JSON.`,
          timestamp: now,
        },
        ...(parsed.auditLogs || []).slice(0, 50),
      ],
    };

    return this.saveProjectBundle(importedBundle);
  }

  // ============================================================================
  // TAHAP 2: DOKUMEN PERENCANAAN, FILE ASLI, EKSTRAKSI & INFORMASI TERIDENTIFIKASI
  // ============================================================================

  async listPlanningDocuments(projectId: string): Promise<PlanningDocument[]> {
    await this.initialize();
    if (this.useLocalStorageOnly) {
      const snap = this.readFallback();
      return Object.values(snap.planningDocuments ?? {})
        .filter((d) => d.projectId === projectId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    const all = await this.idbGetAll<PlanningDocument>(STORE_PLANNING_DOCS);
    return all
      .filter((d) => d.projectId === projectId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async getDocumentFile(documentId: string): Promise<StoredDocumentFile | null> {
    await this.initialize();
    if (this.useLocalStorageOnly) {
      return null;
    }
    const file = await this.idbGet<StoredDocumentFile>(STORE_DOCUMENT_FILES, documentId);
    return file ?? null;
  }

  async getDocumentExtraction(documentId: string): Promise<DocumentExtraction | null> {
    await this.initialize();
    if (this.useLocalStorageOnly) {
      const snap = this.readFallback();
      return snap.documentExtractions?.[documentId] ?? null;
    }
    const ext = await this.idbGet<DocumentExtraction>(
      STORE_DOCUMENT_EXTRACTIONS,
      documentId
    );
    return ext ?? null;
  }

  async saveDocumentWithExtraction(payload: {
    metadata: PlanningDocument;
    file?: StoredDocumentFile;
    extraction?: DocumentExtraction;
  }): Promise<PlanningDocument> {
    await this.initialize();
    const updatedMeta: PlanningDocument = {
      ...payload.metadata,
      updatedAt: new Date().toISOString(),
    };

    if (this.useLocalStorageOnly) {
      const snap = this.readFallback();
      snap.planningDocuments = snap.planningDocuments ?? {};
      snap.planningDocuments[updatedMeta.id] = updatedMeta;
      if (payload.extraction) {
        snap.documentExtractions = snap.documentExtractions ?? {};
        snap.documentExtractions[updatedMeta.id] = payload.extraction;
      }
      this.writeFallback(snap);
      return updatedMeta;
    }

    await this.idbPut(STORE_PLANNING_DOCS, updatedMeta);
    if (payload.file) {
      await this.idbPut(STORE_DOCUMENT_FILES, payload.file);
    }
    if (payload.extraction) {
      await this.idbPut(STORE_DOCUMENT_EXTRACTIONS, payload.extraction);
    }
    return updatedMeta;
  }

  async updateDocumentMetadata(doc: PlanningDocument): Promise<PlanningDocument> {
    return this.saveDocumentWithExtraction({ metadata: doc });
  }

  async deletePlanningDocument(projectId: string, documentId: string): Promise<void> {
    await this.initialize();
    if (this.useLocalStorageOnly) {
      const snap = this.readFallback();
      if (snap.planningDocuments) delete snap.planningDocuments[documentId];
      if (snap.documentExtractions) delete snap.documentExtractions[documentId];
      if (snap.extractedInfo) {
        for (const [k, v] of Object.entries(snap.extractedInfo)) {
          if (v.projectId === projectId && v.documentId === documentId) {
            delete snap.extractedInfo[k];
          }
        }
      }
      this.writeFallback(snap);
      return;
    }

    await this.idbDelete(STORE_PLANNING_DOCS, documentId);
    await this.idbDelete(STORE_DOCUMENT_FILES, documentId);
    await this.idbDelete(STORE_DOCUMENT_EXTRACTIONS, documentId);

    const allInfo = await this.idbGetAll<ExtractedPerformanceInfo>(STORE_EXTRACTED_INFO);
    for (const item of allInfo) {
      if (item.projectId === projectId && item.documentId === documentId) {
        await this.idbDelete(STORE_EXTRACTED_INFO, item.id);
      }
    }
  }

  async listExtractedInfo(
    projectId: string,
    documentId?: string
  ): Promise<ExtractedPerformanceInfo[]> {
    await this.initialize();
    if (this.useLocalStorageOnly) {
      const snap = this.readFallback();
      return Object.values(snap.extractedInfo ?? {})
        .filter(
          (i) => i.projectId === projectId && (!documentId || i.documentId === documentId)
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    const all = await this.idbGetAll<ExtractedPerformanceInfo>(STORE_EXTRACTED_INFO);
    return all
      .filter(
        (i) => i.projectId === projectId && (!documentId || i.documentId === documentId)
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async upsertExtractedInfo(
    item: ExtractedPerformanceInfo
  ): Promise<ExtractedPerformanceInfo> {
    await this.initialize();
    const updated: ExtractedPerformanceInfo = {
      ...item,
      updatedAt: new Date().toISOString(),
    };
    if (this.useLocalStorageOnly) {
      const snap = this.readFallback();
      snap.extractedInfo = snap.extractedInfo ?? {};
      snap.extractedInfo[updated.id] = updated;
      this.writeFallback(snap);
      return updated;
    }
    await this.idbPut(STORE_EXTRACTED_INFO, updated);
    return updated;
  }

  async deleteExtractedInfo(itemId: string): Promise<void> {
    await this.initialize();
    if (this.useLocalStorageOnly) {
      const snap = this.readFallback();
      if (snap.extractedInfo) delete snap.extractedInfo[itemId];
      this.writeFallback(snap);
      return;
    }
    await this.idbDelete(STORE_EXTRACTED_INFO, itemId);
  }

  // ============================================================================
  // TAHAP 3: AI ANALYSIS ENGINE PERSISTENCE
  // ============================================================================

  async listAiAnalyses(projectId: string): Promise<AiAnalysisResult[]> {
    await this.initialize();
    if (this.useLocalStorageOnly) {
      const snap = this.readFallback();
      return Object.values(snap.aiAnalyses ?? {})
        .filter((a) => a.projectId === projectId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    const all = await this.idbGetAll<AiAnalysisResult>(STORE_AI_ANALYSES);
    return all
      .filter((a) => a.projectId === projectId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async saveAiAnalysis(analysis: AiAnalysisResult): Promise<AiAnalysisResult> {
    await this.initialize();
    const updated: AiAnalysisResult = {
      ...analysis,
      updatedAt: new Date().toISOString(),
    };
    if (this.useLocalStorageOnly) {
      const snap = this.readFallback();
      snap.aiAnalyses = snap.aiAnalyses ?? {};
      snap.aiAnalyses[updated.analysisId] = updated;
      this.writeFallback(snap);
      return updated;
    }
    await this.idbPut(STORE_AI_ANALYSES, updated);
    return updated;
  }

  async listAiUsageLogs(projectId?: string): Promise<AiUsageLog[]> {
    await this.initialize();
    if (this.useLocalStorageOnly) {
      const snap = this.readFallback();
      return (snap.aiUsageLogs ?? [])
        .filter((l) => !projectId || l.projectId === projectId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    const all = await this.idbGetAll<AiUsageLog>(STORE_AI_USAGE_LOGS);
    return all
      .filter((l) => !projectId || l.projectId === projectId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async appendAiUsageLog(log: AiUsageLog): Promise<void> {
    await this.initialize();
    if (this.useLocalStorageOnly) {
      const snap = this.readFallback();
      snap.aiUsageLogs = [log, ...(snap.aiUsageLogs ?? [])].slice(0, 200);
      this.writeFallback(snap);
      return;
    }
    await this.idbPut(STORE_AI_USAGE_LOGS, log);
  }

  async getAiSettings(): Promise<AiSettings | null> {
    await this.initialize();
    if (this.useLocalStorageOnly) {
      return this.readFallback().aiSettings ?? null;
    }
    const s = await this.idbGet<AiSettings>(STORE_META, META_AI_SETTINGS_KEY);
    return s ?? null;
  }

  async saveAiSettings(settings: AiSettings): Promise<AiSettings> {
    await this.initialize();
    const updated: AiSettings = {
      ...settings,
      updatedAt: new Date().toISOString(),
    };
    if (this.useLocalStorageOnly) {
      const snap = this.readFallback();
      snap.aiSettings = updated;
      this.writeFallback(snap);
      return updated;
    }
    await this.idbPut(STORE_META, updated, META_AI_SETTINGS_KEY);
    return updated;
  }

  // ============================================================================
  // TAHAP 4: TREE VERSIONING PERSISTENCE
  // ============================================================================

  async listTreeVersions(projectId: string): Promise<TreeVersion[]> {
    await this.initialize();
    if (this.useLocalStorageOnly) {
      const snap = this.readFallback();
      return Object.values(snap.treeVersions ?? {})
        .filter((v) => v.projectId === projectId)
        .sort((a, b) => b.versionNumber - a.versionNumber);
    }
    const all = await this.idbGetAll<TreeVersion>(STORE_TREE_VERSIONS);
    return all
      .filter((v) => v.projectId === projectId)
      .sort((a, b) => b.versionNumber - a.versionNumber);
  }

  async saveTreeVersion(version: TreeVersion): Promise<TreeVersion> {
    await this.initialize();
    if (this.useLocalStorageOnly) {
      const snap = this.readFallback();
      snap.treeVersions = snap.treeVersions ?? {};
      snap.treeVersions[version.id] = version;
      this.writeFallback(snap);
      return version;
    }
    await this.idbPut(STORE_TREE_VERSIONS, version);
    return version;
  }

  async deleteTreeVersion(versionId: string): Promise<void> {
    await this.initialize();
    if (this.useLocalStorageOnly) {
      const snap = this.readFallback();
      if (snap.treeVersions) delete snap.treeVersions[versionId];
      this.writeFallback(snap);
      return;
    }
    await this.idbDelete(STORE_TREE_VERSIONS, versionId);
  }

  async restoreDemoProject(): Promise<ProjectBundle> {
    const demo = createDemoProjectBundle();
    return this.saveProjectBundle(demo);
  }

  async clearAllData(): Promise<void> {
    if (this.useLocalStorageOnly) {
      localStorage.removeItem(LS_BACKUP_KEY);
      return;
    }
    const db = await this.openDb();
    if (!db) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(
        [
          STORE_META,
          STORE_BUNDLES,
          STORE_PLANNING_DOCS,
          STORE_DOCUMENT_FILES,
          STORE_DOCUMENT_EXTRACTIONS,
          STORE_EXTRACTED_INFO,
          STORE_AI_ANALYSES,
          STORE_AI_USAGE_LOGS,
          STORE_TREE_VERSIONS,
        ],
        'readwrite'
      );
      tx.objectStore(STORE_META).clear();
      tx.objectStore(STORE_BUNDLES).clear();
      tx.objectStore(STORE_PLANNING_DOCS).clear();
      tx.objectStore(STORE_DOCUMENT_FILES).clear();
      tx.objectStore(STORE_DOCUMENT_EXTRACTIONS).clear();
      tx.objectStore(STORE_EXTRACTED_INFO).clear();
      tx.objectStore(STORE_AI_ANALYSES).clear();
      tx.objectStore(STORE_AI_USAGE_LOGS).clear();
      tx.objectStore(STORE_TREE_VERSIONS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}

export const projectRepository: IProjectRepository = new IndexedDbRepository();
