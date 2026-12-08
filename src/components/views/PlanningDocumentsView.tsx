import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  Edit3,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Link2,
  Plus,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
  XCircle,
} from 'lucide-react';
import { projectRepository } from '../../repositories/IndexedDbRepository';
import {
  DocumentExtraction,
  ExtractedInfoStatus,
  ExtractedInfoType,
  ExtractedPerformanceInfo,
  PlanningDocument,
  PlanningDocumentCategory,
  ProjectBundle,
  StoredDocumentFile,
} from '../../types/models';
import {
  parsePlanningDocument,
  validatePlanningFile,
} from '../../utils/documentParser';
import { ConfirmModal } from '../common/ConfirmModal';
import {
  DocumentPreviewPane,
  TagDraftPayload,
} from '../documents/DocumentPreviewPane';
import {
  LinkToPhase1ApplyResult,
  LinkToPhase1Modal,
} from '../documents/LinkToPhase1Modal';

interface PlanningDocumentsViewProps {
  bundle: ProjectBundle | null;
  onSaveBundle: (bundle: ProjectBundle) => Promise<void>;
  onNotify: (
    type: 'success' | 'error' | 'warning' | 'info',
    title: string,
    message?: string
  ) => void;
}

const DOCUMENT_CATEGORIES: PlanningDocumentCategory[] = [
  'RPJMD',
  'Renstra',
  'Renja',
  'IKU',
  'Perjanjian Kinerja',
  'LKIP',
  'Rencana Aksi',
  'Dokumen Pendukung',
  'Lainnya',
];

const INFO_TYPE_LABELS: Record<ExtractedInfoType, string> = {
  tujuan: 'Tujuan',
  sasaran: 'Sasaran',
  indikator: 'Indikator',
  definisi_operasional: 'Definisi Operasional',
  formula: 'Formula',
  satuan: 'Satuan',
  baseline: 'Baseline',
  target: 'Target',
  program: 'Program',
  kegiatan: 'Kegiatan',
  subkegiatan: 'Subkegiatan',
  penanggung_jawab: 'Penanggung Jawab',
};

const INFO_STATUS_LABELS: Record<ExtractedInfoStatus, string> = {
  belum_diperiksa: 'Belum diperiksa',
  sudah_diperiksa: 'Sudah diperiksa',
  diterima: 'Diterima',
  ditolak: 'Ditolak',
};

export function PlanningDocumentsView({
  bundle,
  onSaveBundle,
  onNotify,
}: PlanningDocumentsViewProps) {
  const [documents, setDocuments] = useState<PlanningDocument[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [selectedExtraction, setSelectedExtraction] =
    useState<DocumentExtraction | null>(null);
  const [selectedFile, setSelectedFile] = useState<StoredDocumentFile | null>(null);
  const [extractedItems, setExtractedItems] = useState<ExtractedPerformanceInfo[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);

  // Upload form state
  const [uploadCategory, setUploadCategory] =
    useState<PlanningDocumentCategory>('Renstra');
  const [uploadYear, setUploadYear] = useState('2025');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Duplicate check modal state
  const [duplicateCandidate, setDuplicateCandidate] = useState<{
    existingDoc: PlanningDocument;
    file: File;
    validated: Awaited<ReturnType<typeof validatePlanningFile>>;
  } | null>(null);

  // Delete document confirmation
  const [deleteDocTarget, setDeleteDocTarget] = useState<PlanningDocument | null>(null);

  // Tag / Edit Extracted Info modal
  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [editingInfoItem, setEditingInfoItem] =
    useState<ExtractedPerformanceInfo | null>(null);
  const [tagInfoType, setTagInfoType] = useState<ExtractedInfoType>('indikator');
  const [tagOriginalText, setTagOriginalText] = useState('');
  const [tagEditedText, setTagEditedText] = useState('');
  const [tagPageOrSheet, setTagPageOrSheet] = useState('');
  const [tagRowNumber, setTagRowNumber] = useState<string>('');
  const [tagColLetter, setTagColLetter] = useState<string>('');
  const [tagColName, setTagColName] = useState<string>('');
  const [tagStatus, setTagStatus] =
    useState<ExtractedInfoStatus>('belum_diperiksa');
  const [tagReviewNote, setTagReviewNote] = useState('');

  // Extracted Info List Filters & Link Modal
  const [infoScope, setInfoScope] = useState<'document' | 'project'>('document');
  const [infoTypeFilter, setInfoTypeFilter] = useState<ExtractedInfoType | 'all'>('all');
  const [infoStatusFilter, setInfoStatusFilter] = useState<ExtractedInfoStatus | 'all'>(
    'all'
  );
  const [linkingItem, setLinkingItem] = useState<ExtractedPerformanceInfo | null>(null);
  const [deleteInfoTarget, setDeleteInfoTarget] =
    useState<ExtractedPerformanceInfo | null>(null);

  const projectId = bundle?.project.id ?? null;

  const loadProjectDocuments = useCallback(
    async (preferredDocId?: string | null) => {
      if (!projectId) {
        setDocuments([]);
        setExtractedItems([]);
        setSelectedDocId(null);
        return;
      }
      setLoadingDocs(true);
      try {
        const [docs, items] = await Promise.all([
          projectRepository.listPlanningDocuments(projectId),
          projectRepository.listExtractedInfo(projectId),
        ]);
        setDocuments(docs);
        setExtractedItems(items);
        setSelectedDocId((curr) => {
          const candidate = preferredDocId ?? curr;
          if (candidate && docs.some((d) => d.id === candidate)) return candidate;
          return docs[0]?.id ?? null;
        });
      } finally {
        setLoadingDocs(false);
      }
    },
    [projectId]
  );

  useEffect(() => {
    setUploadYear(bundle ? String(bundle.project.startYear) : '2025');
    loadProjectDocuments(null);
  }, [projectId, bundle, loadProjectDocuments]);

  // Load selected document's extraction + binary file separately
  useEffect(() => {
    if (!selectedDocId) {
      setSelectedExtraction(null);
      setSelectedFile(null);
      return;
    }
    let cancelled = false;
    Promise.all([
      projectRepository.getDocumentExtraction(selectedDocId),
      projectRepository.getDocumentFile(selectedDocId),
    ]).then(([ext, file]) => {
      if (cancelled) return;
      setSelectedExtraction(ext);
      setSelectedFile(file);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedDocId]);

  const selectedDocument = useMemo(
    () => documents.find((d) => d.id === selectedDocId) ?? null,
    [documents, selectedDocId]
  );

  const syncProjectSourceDocsRegistry = async (
    currentDocs: PlanningDocument[],
    activeBundle: ProjectBundle
  ) => {
    // Keep Phase 1 Project.sourceDocuments summary aligned cleanly
    const mappedRefs = currentDocs.map((d) => ({
      id: d.id,
      projectId: d.projectId,
      title: d.title,
      docType: (
        ['RPJMD', 'Renstra', 'Renja', 'IKU', 'Lainnya'].includes(d.category)
          ? d.category
          : d.category === 'Perjanjian Kinerja'
            ? 'PK'
            : 'Lainnya'
      ) as ProjectBundle['project']['sourceDocuments'][number]['docType'],
      fileName: d.fileName,
      year: d.planningYear,
      pageOrSheet: `${d.pageOrSheetCount} ${d.fileFormat === 'xlsx' ? 'sheet' : 'hal'}`,
      notes: d.warningMessage || `Status ekstraksi: ${d.extractionStatus}`,
      extractionStatus: 'manual' as const,
      createdAt: d.createdAt,
    }));
    // Keep any manually created Phase 1 refs not tied to an uploaded doc id
    const manualOnly = activeBundle.project.sourceDocuments.filter(
      (s) => !currentDocs.some((d) => d.id === s.id)
    );
    await onSaveBundle({
      ...activeBundle,
      project: {
        ...activeBundle.project,
        sourceDocuments: [...mappedRefs, ...manualOnly],
      },
    });
  };

  const processAndStoreFile = async (params: {
    file: File;
    validated: Awaited<ReturnType<typeof validatePlanningFile>>;
    replaceExistingDoc?: PlanningDocument;
  }) => {
    if (!bundle) return;
    const { file, validated, replaceExistingDoc } = params;
    const now = new Date().toISOString();
    const docId = replaceExistingDoc?.id ?? `pdoc-${Date.now()}`;
    const docTitle =
      replaceExistingDoc?.title ??
      (uploadTitle.trim() || file.name.replace(/\.[^.]+$/, ''));
    const category = replaceExistingDoc?.category ?? uploadCategory;
    const planningYear = replaceExistingDoc?.planningYear ?? uploadYear;
    const version = replaceExistingDoc ? replaceExistingDoc.version + 1 : 1;

    try {
      const outcome = await parsePlanningDocument({
        documentId: docId,
        projectId: bundle.project.id,
        format: validated.format,
        arrayBuffer: validated.arrayBuffer,
      });

      const metadata: PlanningDocument = {
        id: docId,
        projectId: bundle.project.id,
        title: docTitle,
        category,
        planningYear,
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || 'application/octet-stream',
        fileFormat: validated.format,
        sha256Hash: validated.sha256Hash,
        version,
        extractionStatus: outcome.status,
        pageOrSheetCount: outcome.extraction.pageOrSheetCount,
        sheetOrPageNames: outcome.extraction.sheetOrPageNames,
        warningMessage: outcome.warningMessage,
        createdAt: replaceExistingDoc?.createdAt ?? now,
        updatedAt: now,
      };

      const storedFile: StoredDocumentFile = {
        id: docId,
        projectId: bundle.project.id,
        fileName: file.name,
        mimeType: metadata.mimeType,
        fileSize: file.size,
        data: validated.arrayBuffer,
        storedAt: now,
      };

      await projectRepository.saveDocumentWithExtraction({
        metadata,
        file: storedFile,
        extraction: outcome.extraction,
      });

      await projectRepository.appendAuditLog({
        id: `log-doc-${Date.now()}`,
        projectId: bundle.project.id,
        entityType: 'PlanningDocument',
        entityId: docId,
        action: replaceExistingDoc ? 'update' : 'create',
        summary: `Dokumen "${metadata.title}" (${metadata.fileFormat.toUpperCase()}) diunggah & diproses (${metadata.extractionStatus}).`,
        timestamp: now,
      });

      const updatedList = await projectRepository.listPlanningDocuments(bundle.project.id);
      await syncProjectSourceDocsRegistry(updatedList, bundle);
      await loadProjectDocuments(docId);
      setUploadTitle('');

      if (outcome.status === 'perlu_ocr') {
        onNotify('warning', 'PDF terdeteksi hasil scan (Perlu OCR)', outcome.warningMessage);
      } else if (outcome.status === 'gagal') {
        onNotify('error', 'Ekstraksi dokumen gagal', outcome.warningMessage);
      } else {
        onNotify(
          'success',
          `Dokumen berhasil dibaca (${metadata.pageOrSheetCount} ${
            metadata.fileFormat === 'xlsx' ? 'sheet' : 'halaman/bagian'
          })`,
          `${outcome.extraction.blocks.length} blok teks dan ${outcome.extraction.tables.length} tabel terekstrak.`
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Dokumen rusak atau gagal diproses oleh parser lokal.';
      const failedMeta: PlanningDocument = {
        id: docId,
        projectId: bundle.project.id,
        title: docTitle,
        category,
        planningYear,
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || 'application/octet-stream',
        fileFormat: validated.format,
        sha256Hash: validated.sha256Hash,
        version,
        extractionStatus: 'gagal',
        pageOrSheetCount: 0,
        sheetOrPageNames: [],
        warningMessage: msg,
        createdAt: replaceExistingDoc?.createdAt ?? now,
        updatedAt: now,
      };
      await projectRepository.saveDocumentWithExtraction({ metadata: failedMeta });
      await loadProjectDocuments(docId);
      onNotify('error', 'Dokumen gagal dibaca', msg);
    }
  };

  const handleFileSelected = async (file: File) => {
    if (!bundle) return;
    setUploading(true);
    try {
      const validated = await validatePlanningFile(file);
      const duplicate = documents.find(
        (d) =>
          d.sha256Hash === validated.sha256Hash ||
          d.fileName.toLowerCase() === file.name.toLowerCase()
      );
      if (duplicate) {
        setDuplicateCandidate({ existingDoc: duplicate, file, validated });
        return;
      }
      await processAndStoreFile({ file, validated });
    } catch (err) {
      onNotify(
        'error',
        'Validasi file gagal',
        err instanceof Error ? err.message : 'File tidak dapat diunggah.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleReprocess = async (doc: PlanningDocument) => {
    if (!bundle) return;
    const stored = await projectRepository.getDocumentFile(doc.id);
    if (!stored) {
      onNotify(
        'error',
        'Berkas asli tidak ditemukan',
        'Silakan unggah ulang file dokumen ini.'
      );
      return;
    }
    try {
      const outcome = await parsePlanningDocument({
        documentId: doc.id,
        projectId: doc.projectId,
        format: doc.fileFormat,
        arrayBuffer: stored.data,
      });
      await projectRepository.saveDocumentWithExtraction({
        metadata: {
          ...doc,
          extractionStatus: outcome.status,
          pageOrSheetCount: outcome.extraction.pageOrSheetCount,
          sheetOrPageNames: outcome.extraction.sheetOrPageNames,
          warningMessage: outcome.warningMessage,
        },
        extraction: outcome.extraction,
      });
      await loadProjectDocuments(doc.id);
      if (outcome.status === 'perlu_ocr') {
        onNotify('warning', 'Pemrosesan ulang selesai: Perlu OCR', outcome.warningMessage);
      } else {
        onNotify('success', 'Dokumen berhasil diproses ulang');
      }
    } catch (err) {
      onNotify(
        'error',
        'Gagal memproses ulang',
        err instanceof Error ? err.message : undefined
      );
    }
  };

  const handleReupload = async (doc: PlanningDocument, file: File) => {
    setUploading(true);
    try {
      const validated = await validatePlanningFile(file);
      await processAndStoreFile({
        file,
        validated,
        replaceExistingDoc: doc,
      });
    } catch (err) {
      onNotify(
        'error',
        'Gagal mengunggah ulang',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteDocumentConfirmed = async () => {
    if (!deleteDocTarget || !bundle) return;
    await projectRepository.deletePlanningDocument(
      bundle.project.id,
      deleteDocTarget.id
    );
    await projectRepository.appendAuditLog({
      id: `log-doc-del-${Date.now()}`,
      projectId: bundle.project.id,
      entityType: 'PlanningDocument',
      entityId: deleteDocTarget.id,
      action: 'delete',
      summary: `Dokumen "${deleteDocTarget.title}" beserta hasil ekstraksi dan penandaannya dihapus.`,
      timestamp: new Date().toISOString(),
    });
    const remaining = await projectRepository.listPlanningDocuments(bundle.project.id);
    await syncProjectSourceDocsRegistry(remaining, bundle);
    setDeleteDocTarget(null);
    await loadProjectDocuments(null);
    onNotify('success', 'Dokumen perencanaan dihapus');
  };

  const openTagModalNew = (draft: TagDraftPayload) => {
    if (!selectedDocument) return;
    setEditingInfoItem(null);
    setTagInfoType('indikator');
    setTagOriginalText(draft.sourceQuote);
    setTagEditedText('');
    setTagPageOrSheet(draft.pageOrSheet);
    setTagRowNumber(draft.rowNumber ? String(draft.rowNumber) : '');
    setTagColLetter(draft.columnLetter ?? '');
    setTagColName(draft.columnName ?? '');
    setTagStatus('belum_diperiksa');
    setTagReviewNote('');
    setTagModalOpen(true);
  };

  const openTagModalEdit = (item: ExtractedPerformanceInfo) => {
    setEditingInfoItem(item);
    setTagInfoType(item.infoType);
    setTagOriginalText(item.originalText);
    setTagEditedText(item.editedText ?? '');
    setTagPageOrSheet(item.sourceRef.pageOrSheet);
    setTagRowNumber(item.sourceRef.rowNumber ? String(item.sourceRef.rowNumber) : '');
    setTagColLetter(item.sourceRef.columnLetter ?? '');
    setTagColName(item.sourceRef.columnName ?? '');
    setTagStatus(item.verificationStatus);
    setTagReviewNote(item.reviewNote ?? '');
    setTagModalOpen(true);
  };

  const handleSaveTaggedInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle) return;
    const sourceDoc = editingInfoItem
      ? documents.find((d) => d.id === editingInfoItem.documentId) ?? selectedDocument
      : selectedDocument;
    if (!sourceDoc || !tagOriginalText.trim()) return;

    const now = new Date().toISOString();
    const cleanedEdited = tagEditedText.trim();
    const hasUserEdit =
      Boolean(cleanedEdited) && cleanedEdited !== tagOriginalText.trim();

    const item: ExtractedPerformanceInfo = {
      id: editingInfoItem?.id ?? `info-${Date.now()}`,
      projectId: bundle.project.id,
      documentId: sourceDoc.id,
      infoType: tagInfoType,
      // Kutipan asli dokumen selalu dipertahankan terpisah dari hasil edit pengguna
      originalText: editingInfoItem ? editingInfoItem.originalText : tagOriginalText.trim(),
      editedText: hasUserEdit ? cleanedEdited : undefined,
      isUserEdited: hasUserEdit,
      sourceRef: {
        documentId: sourceDoc.id,
        documentName: sourceDoc.title,
        category: sourceDoc.category,
        pageOrSheet: tagPageOrSheet.trim() || '-',
        rowNumber: tagRowNumber ? Number(tagRowNumber) : undefined,
        columnLetter: tagColLetter.trim() || undefined,
        columnName: tagColName.trim() || undefined,
        sourceQuote: editingInfoItem
          ? editingInfoItem.sourceRef.sourceQuote
          : tagOriginalText.trim(),
      },
      verificationStatus: tagStatus,
      reviewNote: tagReviewNote.trim() || undefined,
      linkedTargets: editingInfoItem?.linkedTargets ?? [],
      createdAt: editingInfoItem?.createdAt ?? now,
      updatedAt: now,
    };

    await projectRepository.upsertExtractedInfo(item);
    setTagModalOpen(false);
    await loadProjectDocuments(sourceDoc.id);
    onNotify(
      'success',
      editingInfoItem
        ? 'Informasi teridentifikasi diperbarui'
        : 'Informasi kinerja ditandai dari dokumen'
    );
  };

  const handleQuickStatusChange = async (
    item: ExtractedPerformanceInfo,
    nextStatus: ExtractedInfoStatus
  ) => {
    await projectRepository.upsertExtractedInfo({
      ...item,
      verificationStatus: nextStatus,
    });
    await loadProjectDocuments(selectedDocId);
    onNotify('info', `Status diubah menjadi "${INFO_STATUS_LABELS[nextStatus]}"`);
  };

  const handleApplyLinkToPhase1 = async (result: LinkToPhase1ApplyResult) => {
    if (!linkingItem || !bundle) return;
    await onSaveBundle(result.updatedBundle);
    await projectRepository.upsertExtractedInfo({
      ...linkingItem,
      verificationStatus:
        linkingItem.verificationStatus === 'belum_diperiksa'
          ? 'diterima'
          : linkingItem.verificationStatus,
      linkedTargets: [...linkingItem.linkedTargets, result.linkRecord],
    });
    await projectRepository.appendAuditLog({
      id: `log-link-${Date.now()}`,
      projectId: bundle.project.id,
      entityType: 'ExtractedPerformanceInfo',
      entityId: linkingItem.id,
      action: 'update',
      summary: `Informasi "${(linkingItem.editedText ?? linkingItem.originalText).slice(0, 50)}" dihubungkan ke ${result.linkRecord.targetLabel}.`,
      timestamp: new Date().toISOString(),
    });
    await loadProjectDocuments(selectedDocId);
    onNotify(
      'success',
      'Informasi berhasil dihubungkan',
      `Tersimpan ke ${result.linkRecord.targetLabel}`
    );
  };

  const filteredExtractedItems = useMemo(() => {
    return extractedItems.filter((item) => {
      if (infoScope === 'document' && selectedDocId && item.documentId !== selectedDocId) {
        return false;
      }
      if (infoTypeFilter !== 'all' && item.infoType !== infoTypeFilter) return false;
      if (infoStatusFilter !== 'all' && item.verificationStatus !== infoStatusFilter) {
        return false;
      }
      return true;
    });
  }, [extractedItems, infoScope, selectedDocId, infoTypeFilter, infoStatusFilter]);

  if (!bundle) {
    return (
      <div className="p-10 text-center max-w-lg mx-auto mt-10 bg-white border border-slate-200 rounded-xl">
        <p className="text-base font-bold text-slate-900">Belum ada proyek aktif</p>
        <p className="text-xs text-slate-500 mt-1">
          Buat atau pilih proyek di menu Proyek Perencanaan untuk mengelola ruang dokumen perencanaan proyek tersebut.
        </p>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Dokumen Perencanaan Proyek
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Ruang dokumen khusus proyek <span className="font-semibold text-slate-700">{bundle.project.name}</span>.
            Ekstraksi berjalan lokal di browser tanpa mengirim berkas ke layanan eksternal.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-2 shrink-0">
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>Pemrosesan lokal · Anti-macro aktif · Maks 25 MB/file</span>
        </div>
      </div>

      {/* Upload Box */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Judul / Nama Dokumen (Opsional)
            </label>
            <input
              type="text"
              value={uploadTitle}
              onChange={(e) => setUploadTitle(e.target.value)}
              placeholder="Kosongkan untuk memakai nama file otomatis"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Kategori Dokumen
            </label>
            <select
              value={uploadCategory}
              onChange={(e) =>
                setUploadCategory(e.target.value as PlanningDocumentCategory)
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
            >
              {DOCUMENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tahun / Periode Dokumen
            </label>
            <input
              type="text"
              value={uploadYear}
              onChange={(e) => setUploadYear(e.target.value)}
              placeholder="Contoh: 2025–2029"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
            />
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const file = e.dataTransfer.files?.[0];
            if (file) handleFileSelected(file);
          }}
          className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors ${
            dragActive
              ? 'border-[#0F2547] bg-blue-50/50'
              : 'border-slate-300 bg-slate-50/70 hover:border-slate-400'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.xlsx"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileSelected(file);
              if (fileInputRef.current) fileInputRef.current.value = '';
            }}
          />
          <UploadCloud className="w-8 h-8 text-[#0F2547] mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-800">
            {uploading
              ? 'Memvalidasi dan mengekstrak dokumen secara lokal...'
              : 'Seret file ke sini atau klik untuk mengunggah dokumen perencanaan'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Mendukung PDF (.pdf), Word (.docx), dan Excel (.xlsx multi-sheet). File bermacro (.docm/.xlsm) ditolak otomatis.
          </p>
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="mt-3 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg disabled:opacity-60"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Pilih Berkas (.pdf / .docx / .xlsx)</span>
          </button>
        </div>
      </div>

      {/* Main Split: Document List + Preview Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Uploaded Documents List */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Daftar Dokumen ({documents.length})
            </h3>
            {loadingDocs && (
              <span className="text-[11px] text-slate-500">Memuat...</span>
            )}
          </div>

          {documents.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Belum ada dokumen diunggah pada proyek ini.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
              {documents.map((doc) => {
                const isSelected = doc.id === selectedDocId;
                const docInfoCount = extractedItems.filter(
                  (i) => i.documentId === doc.id
                ).length;

                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setSelectedDocId(doc.id)}
                    className={`w-full text-left p-3.5 transition-colors hover:bg-slate-50 ${
                      isSelected ? 'bg-blue-50/60' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {doc.fileFormat === 'xlsx' ? (
                          <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                        ) : (
                          <FileText className="w-4 h-4 text-[#0F2547] shrink-0" />
                        )}
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {doc.title}
                        </span>
                      </div>
                      {doc.extractionStatus === 'berhasil' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : doc.extractionStatus === 'perlu_ocr' ? (
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                      )}
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <span className="font-medium text-slate-700">{doc.category}</span>
                      <span>·</span>
                      <span className="uppercase font-mono">{doc.fileFormat}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">
                        {doc.pageOrSheetCount}{' '}
                        {doc.fileFormat === 'xlsx' ? 'sheet' : 'hal'}
                      </span>
                      {docInfoCount > 0 && (
                        <>
                          <span>·</span>
                          <span className="text-[#0F2547] font-semibold">
                            {docInfoCount} info ditandai
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Document Preview + Extracted Info Table */}
        <div className="xl:col-span-8 space-y-6">
          {selectedDocument ? (
            <DocumentPreviewPane
              document={selectedDocument}
              extraction={selectedExtraction}
              storedFile={selectedFile}
              onReprocess={handleReprocess}
              onReupload={handleReupload}
              onDeleteDocument={(doc) => setDeleteDocTarget(doc)}
              onOpenTagModal={openTagModalNew}
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
              Pilih atau unggah dokumen perencanaan untuk melihat pratinjau teks, tabel, dan menandai informasi kinerja.
            </div>
          )}

          {/* Panel: Tagged & Verified Performance Information */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Bookmark className="w-4 h-4 text-[#0F2547]" />
                  <span>
                    Informasi Kinerja Teridentifikasi ({filteredExtractedItems.length})
                  </span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Tahap ini khusus identifikasi & verifikasi kutipan beserta sumbernya. Penautan ke simpul/indikator dilakukan secara eksplisit dengan konfirmasi pengguna.
                </p>
              </div>
              {selectedDocument && (
                <button
                  type="button"
                  onClick={() =>
                    openTagModalNew({
                      pageOrSheet:
                        selectedDocument.sheetOrPageNames[0] ?? 'Halaman 1',
                      sourceQuote: '',
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F2547] bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Catat Info Manual</span>
                </button>
              )}
            </div>

            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setInfoScope('document')}
                  className={`px-2.5 py-1 rounded-md font-medium ${
                    infoScope === 'document'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Dokumen Terpilih
                </button>
                <button
                  type="button"
                  onClick={() => setInfoScope('project')}
                  className={`px-2.5 py-1 rounded-md font-medium ${
                    infoScope === 'project'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Semua Dokumen Proyek
                </button>
              </div>

              <select
                value={infoTypeFilter}
                onChange={(e) =>
                  setInfoTypeFilter(e.target.value as ExtractedInfoType | 'all')
                }
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">Semua Jenis Informasi</option>
                {Object.entries(INFO_TYPE_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>

              <select
                value={infoStatusFilter}
                onChange={(e) =>
                  setInfoStatusFilter(e.target.value as ExtractedInfoStatus | 'all')
                }
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">Semua Status Verifikasi</option>
                {Object.entries(INFO_STATUS_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>

            {/* Items List */}
            {filteredExtractedItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                Belum ada informasi kinerja yang ditandai. Klik tombol{' '}
                <span className="font-semibold">Tandai Info</span> pada teks atau sel
                tabel di atas untuk mulai mencatat temuan dari dokumen.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredExtractedItems.map((item) => (
                  <div
                    key={item.id}
                    className="border border-slate-200 rounded-lg p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-[#0F2547]">
                          {INFO_TYPE_LABELS[item.infoType]}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-600">
                          {item.sourceRef.documentName} ({item.sourceRef.category})
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono text-[11px] text-slate-500">
                          {item.sourceRef.pageOrSheet}
                          {item.sourceRef.rowNumber
                            ? ` · Baris ${item.sourceRef.rowNumber}`
                            : ''}
                          {item.sourceRef.columnLetter
                            ? ` · Kolom ${item.sourceRef.columnLetter}`
                            : ''}
                        </span>
                      </div>

                      <select
                        value={item.verificationStatus}
                        onChange={(e) =>
                          handleQuickStatusChange(
                            item,
                            e.target.value as ExtractedInfoStatus
                          )
                        }
                        className={`text-[11px] font-semibold px-2 py-1 rounded border ${
                          item.verificationStatus === 'diterima'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : item.verificationStatus === 'ditolak'
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : item.verificationStatus === 'sudah_diperiksa'
                                ? 'bg-blue-50 text-blue-800 border-blue-200'
                                : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {Object.entries(INFO_STATUS_LABELS).map(([k, lbl]) => (
                          <option key={k} value={k}>
                            {lbl}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Clear distinction: Original vs User Edit */}
                    <div className="space-y-1.5 text-xs">
                      <div className="bg-slate-50 border border-slate-200 rounded p-2.5">
                        <span className="text-[10px] font-semibold text-slate-500 block">
                          Kutipan Asli Dokumen (Tidak Diubah)
                        </span>
                        <p className="text-slate-800 mt-0.5 leading-relaxed">
                          “{item.originalText}”
                        </p>
                      </div>

                      {item.isUserEdited && item.editedText && (
                        <div className="bg-blue-50/50 border border-blue-200 rounded p-2.5">
                          <span className="text-[10px] font-semibold text-[#0F2547] block">
                            Hasil Penyesuaian / Edit Pengguna
                          </span>
                          <p className="text-slate-900 font-medium mt-0.5 leading-relaxed">
                            {item.editedText}
                          </p>
                        </div>
                      )}
                    </div>

                    {item.linkedTargets.length > 0 && (
                      <div className="text-[11px] text-emerald-800 space-y-0.5">
                        <span className="font-semibold">Terhubung ke Tahap 1:</span>
                        {item.linkedTargets.map((lnk) => (
                          <div key={lnk.id} className="flex items-center gap-1.5">
                            <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                            <span>{lnk.targetLabel}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => openTagModalEdit(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit / Koreksi</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setLinkingItem(item)}
                        className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>Hubungkan ke Pohon / Kamus</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteInfoTarget(item)}
                        className="p-1 text-slate-500 hover:text-red-600 rounded"
                        title="Hapus penandaan"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Duplicate File Confirmation Modal */}
      {duplicateCandidate && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Dokumen Duplikat Terdeteksi
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Berkas <span className="font-semibold">{duplicateCandidate.file.name}</span>{' '}
              memiliki nama atau sidik jari isi (SHA-256) yang sama dengan dokumen{' '}
              <span className="font-semibold">
                “{duplicateCandidate.existingDoc.title}”
              </span>{' '}
              (Versi {duplicateCandidate.existingDoc.version}). Pilih tindakan:
            </p>
            <div className="flex flex-col gap-2 text-xs">
              <button
                type="button"
                onClick={async () => {
                  const cand = duplicateCandidate;
                  setDuplicateCandidate(null);
                  await processAndStoreFile({
                    file: cand.file,
                    validated: cand.validated,
                    replaceExistingDoc: cand.existingDoc,
                  });
                }}
                className="w-full px-4 py-2.5 font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg"
              >
                Unggah Ulang & Perbarui Versi Dokumen Ini
              </button>
              <button
                type="button"
                onClick={async () => {
                  const cand = duplicateCandidate;
                  setDuplicateCandidate(null);
                  await processAndStoreFile({
                    file: cand.file,
                    validated: cand.validated,
                  });
                }}
                className="w-full px-4 py-2.5 font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Simpan Sebagai Dokumen Terpisah Baru
              </button>
              <button
                type="button"
                onClick={() => setDuplicateCandidate(null)}
                className="w-full px-4 py-2 font-medium text-slate-600 hover:bg-slate-50 rounded-lg"
              >
                Batal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tag / Edit Extracted Information Modal */}
      {tagModalOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-xl w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingInfoItem
                  ? 'Periksa / Edit Informasi Teridentifikasi'
                  : 'Tandai Informasi Kinerja dari Dokumen'}
              </h3>
              <button
                type="button"
                onClick={() => setTagModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTaggedInfo} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Kategori Informasi
                  </label>
                  <select
                    value={tagInfoType}
                    onChange={(e) =>
                      setTagInfoType(e.target.value as ExtractedInfoType)
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  >
                    {Object.entries(INFO_TYPE_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Status Verifikasi
                  </label>
                  <select
                    value={tagStatus}
                    onChange={(e) =>
                      setTagStatus(e.target.value as ExtractedInfoStatus)
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  >
                    {Object.entries(INFO_STATUS_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Kutipan Teks Asli Dokumen {editingInfoItem ? '(Terkunci / Asli)' : '*'}
                </label>
                <textarea
                  rows={3}
                  required
                  readOnly={Boolean(editingInfoItem)}
                  value={tagOriginalText}
                  onChange={(e) => setTagOriginalText(e.target.value)}
                  className={`w-full px-3 py-2 border border-slate-300 rounded-lg ${
                    editingInfoItem ? 'bg-slate-100 text-slate-600' : ''
                  }`}
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Hasil Penyesuaian / Edit Pengguna (Opsional — Terpisah dari Asli)
                </label>
                <textarea
                  rows={2}
                  value={tagEditedText}
                  onChange={(e) => setTagEditedText(e.target.value)}
                  placeholder="Isi hanya jika perlu merapikan teks atau satuan tanpa mengubah kutipan asli."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-1">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Halaman / Sheet
                  </label>
                  <input
                    type="text"
                    value={tagPageOrSheet}
                    onChange={(e) => setTagPageOrSheet(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Baris (Opsional)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={tagRowNumber}
                    onChange={(e) => setTagRowNumber(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Kolom (Opsional)
                  </label>
                  <input
                    type="text"
                    value={tagColLetter}
                    onChange={(e) => setTagColLetter(e.target.value)}
                    placeholder="A, B..."
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Catatan Verifikasi (Opsional)
                </label>
                <input
                  type="text"
                  value={tagReviewNote}
                  onChange={(e) => setTagReviewNote(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTagModalOpen(false)}
                  className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg"
                >
                  Simpan Penandaan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Link to Phase 1 Confirmation Flow */}
      {linkingItem && (
        <LinkToPhase1Modal
          item={linkingItem}
          bundle={bundle}
          onClose={() => setLinkingItem(null)}
          onConfirmApply={handleApplyLinkToPhase1}
        />
      )}

      {/* Delete Document Confirm */}
      <ConfirmModal
        open={deleteDocTarget !== null}
        title="Hapus Dokumen Perencanaan?"
        description={`Dokumen "${deleteDocTarget?.title ?? ''}", berkas aslinya, hasil ekstraksi, serta penandaan informasi dari dokumen ini akan dihapus permanen. Data Tahap 1 yang sudah terkonfirmasi di Pohon Kinerja tetap aman.`}
        confirmLabel="Ya, Hapus Dokumen"
        onCancel={() => setDeleteDocTarget(null)}
        onConfirm={handleDeleteDocumentConfirmed}
      />

      {/* Delete Extracted Info Confirm */}
      <ConfirmModal
        open={deleteInfoTarget !== null}
        title="Hapus Penandaan Informasi?"
        description={`Informasi "${(deleteInfoTarget?.editedText ?? deleteInfoTarget?.originalText ?? '').slice(0, 70)}" akan dihapus dari daftar identifikasi dokumen.`}
        confirmLabel="Hapus"
        onCancel={() => setDeleteInfoTarget(null)}
        onConfirm={async () => {
          if (deleteInfoTarget) {
            await projectRepository.deleteExtractedInfo(deleteInfoTarget.id);
            setDeleteInfoTarget(null);
            await loadProjectDocuments(selectedDocId);
            onNotify('success', 'Penandaan informasi dihapus');
          }
        }}
      />
    </div>
  );
}
