import { useState } from 'react';
import {
  Edit3,
  FileText,
  FolderOpen,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { cloneDefaultLevelConfigs } from '../../constants/defaultLevels';
import {
  DocumentReference,
  Organization,
  Project,
  ProjectStatus,
} from '../../types/models';
import { ConfirmModal } from '../common/ConfirmModal';

interface ProjectsViewProps {
  projects: Project[];
  activeProjectId: string | null;
  organization: Organization;
  onSelectProject: (projectId: string) => void;
  onOpenEditor: (projectId: string) => void;
  onCreateProject: (project: Project) => Promise<void>;
  onUpdateProject: (project: Project) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  createModalOpen: boolean;
  onCloseCreateModal: () => void;
  onOpenCreateModal: () => void;
}

const STATUS_OPTIONS: Array<{ value: ProjectStatus; label: string }> = [
  { value: 'draft', label: 'Draft Awal' },
  { value: 'penyusunan', label: 'Dalam Penyusunan' },
  { value: 'reviu', label: 'Proses Reviu' },
  { value: 'final', label: 'Finalisasi' },
];

export function ProjectsView({
  projects,
  activeProjectId,
  organization,
  onSelectProject,
  onOpenEditor,
  onCreateProject,
  onUpdateProject,
  onDeleteProject,
  createModalOpen,
  onCloseCreateModal,
  onOpenCreateModal,
}: ProjectsViewProps) {
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);

  // Form states for Create / Edit modal
  const [name, setName] = useState('');
  const [orgName, setOrgName] = useState(organization.shortName || organization.name);
  const [startYear, setStartYear] = useState(2025);
  const [endYear, setEndYear] = useState(2029);
  const [status, setStatus] = useState<ProjectStatus>('draft');
  const [description, setDescription] = useState('');
  const [sourceDocs, setSourceDocs] = useState<DocumentReference[]>([]);

  // New source document sub-form
  const [docTitle, setDocTitle] = useState('');
  const [docType, setDocType] = useState<DocumentReference['docType']>('Renstra');
  const [docYear, setDocYear] = useState('2025');
  const [docPage, setDocPage] = useState('');

  const resetFormForNew = () => {
    setEditingProject(null);
    setName('');
    setOrgName(organization.shortName || organization.name);
    setStartYear(2025);
    setEndYear(2029);
    setStatus('draft');
    setDescription('');
    setSourceDocs([]);
    setDocTitle('');
    setDocPage('');
  };

  const openEdit = (proj: Project) => {
    setEditingProject(proj);
    setName(proj.name);
    setOrgName(proj.organizationName);
    setStartYear(proj.startYear);
    setEndYear(proj.endYear);
    setStatus(proj.status);
    setDescription(proj.description);
    setSourceDocs(proj.sourceDocuments || []);
    setDocTitle('');
    setDocPage('');
  };

  const isModalVisible = createModalOpen || editingProject !== null;

  const handleCloseModal = () => {
    setEditingProject(null);
    onCloseCreateModal();
    resetFormForNew();
  };

  const handleAddSourceDoc = () => {
    if (!docTitle.trim()) return;
    const projectId = editingProject?.id || 'pending';
    const nextDoc: DocumentReference = {
      id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      projectId,
      title: docTitle.trim(),
      docType,
      year: docYear.trim() || String(startYear),
      pageOrSheet: docPage.trim() || '-',
      notes: 'Disiapkan untuk integrasi ekstraksi dokumen Fase 2.',
      extractionStatus: 'siap_ekstraksi_fase_2',
      createdAt: new Date().toISOString(),
    };
    setSourceDocs((prev) => [...prev, nextDoc]);
    setDocTitle('');
    setDocPage('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !orgName.trim()) return;
    const validEndYear = Math.max(startYear, endYear);
    const now = new Date().toISOString();

    if (editingProject) {
      const updated: Project = {
        ...editingProject,
        name: name.trim(),
        organizationName: orgName.trim(),
        startYear,
        endYear: validEndYear,
        status,
        description: description.trim(),
        sourceDocuments: sourceDocs.map((d) => ({ ...d, projectId: editingProject.id })),
        updatedAt: now,
      };
      await onUpdateProject(updated);
      handleCloseModal();
    } else {
      const newId = `proj-${Date.now()}`;
      const newProject: Project = {
        id: newId,
        organizationId: organization.id,
        organizationName: orgName.trim(),
        name: name.trim(),
        description: description.trim(),
        startYear,
        endYear: validEndYear,
        status,
        isDemo: false,
        levelConfigs: cloneDefaultLevelConfigs(),
        sourceDocuments: sourceDocs.map((d) => ({ ...d, projectId: newId })),
        createdAt: now,
        updatedAt: now,
      };
      await onCreateProject(newProject);
      handleCloseModal();
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Daftar Proyek Perencanaan</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Kelola beberapa proyek Pohon Kinerja untuk periode dan perangkat daerah berbeda, termasuk daftar dokumen sumber.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            resetFormForNew();
            onOpenCreateModal();
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Proyek</span>
        </button>
      </div>

      {projects.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <p className="text-sm font-semibold text-slate-800">
            Belum ada proyek perencanaan
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Klik tombol Tambah Proyek untuk memulai penyusunan Pohon Kinerja OPD.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {projects.map((proj) => {
            const isActive = proj.id === activeProjectId;
            return (
              <div
                key={proj.id}
                className={`bg-white rounded-xl border p-5 flex flex-col justify-between gap-4 transition-colors ${
                  isActive ? 'border-[#0F2547] ring-1 ring-[#0F2547]/15' : 'border-slate-200'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500">
                        {proj.organizationName} ·{' '}
                        <span className="font-mono tabular-nums">
                          {proj.startYear}–{proj.endYear}
                        </span>
                        {proj.isDemo ? ' · DATA ILUSTRATIF' : ''}
                      </p>
                      <h3 className="text-base font-bold text-slate-900 mt-0.5 leading-snug">
                        {proj.name}
                      </h3>
                    </div>
                    <span className="text-xs font-medium text-slate-700 shrink-0">
                      {STATUS_OPTIONS.find((s) => s.value === proj.status)?.label}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                    {proj.description || 'Belum ada deskripsi proyek.'}
                  </p>

                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>
                      Dokumen sumber:{' '}
                      <span className="font-mono tabular-nums font-semibold text-slate-700">
                        {proj.sourceDocuments?.length ?? 0}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums">
                      Diperbarui:{' '}
                      {new Date(proj.updatedAt).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenEditor(proj.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg transition-colors whitespace-nowrap"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>Buka Pohon Kinerja</span>
                    </button>
                    {!isActive && (
                      <button
                        type="button"
                        onClick={() => onSelectProject(proj.id)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                      >
                        Jadikan Aktif
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(proj)}
                      className="p-2 text-slate-600 hover:text-[#0F2547] hover:bg-slate-100 rounded-lg transition-colors"
                      title="Edit proyek"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(proj)}
                      className="p-2 text-slate-600 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      title="Hapus proyek"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Project Modal */}
      {isModalVisible && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingProject ? 'Edit Proyek Perencanaan' : 'Buat Proyek Perencanaan Baru'}
              </h3>
              <button
                type="button"
                onClick={handleCloseModal}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Proyek <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Pohon Kinerja Dinas Kesehatan 2025–2029"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Perangkat Daerah <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="Contoh: Dinas Kesehatan"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Status Penyusunan
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tahun Awal Perencanaan
                  </label>
                  <input
                    type="number"
                    min={2020}
                    max={2045}
                    value={startYear}
                    onChange={(e) => setStartYear(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tahun Akhir Perencanaan
                  </label>
                  <input
                    type="number"
                    min={startYear}
                    max={2050}
                    value={endYear}
                    onChange={(e) => setEndYear(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Deskripsi Proyek
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Jelaskan ruang lingkup penyusunan pohon kinerja dan acuan perencanaan daerah."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
                />
              </div>

              {/* Source Documents Registry (Phase 2 Readiness) */}
              <div className="pt-3 border-t border-slate-200 space-y-3">
                <div>
                  <h4 className="text-xs font-bold text-slate-800">
                    Daftar Dokumen Sumber (Siap Integrasi Fase 2)
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Catat dokumen RPJMD, Renstra, Renja, IKU, atau Perjanjian Kinerja yang menjadi dasar penyusunan.
                  </p>
                </div>

                {sourceDocs.length > 0 && (
                  <ul className="space-y-1.5">
                    {sourceDocs.map((doc) => (
                      <li
                        key={doc.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span className="font-semibold text-slate-800 truncate">
                            {doc.title}
                          </span>
                          <span className="text-slate-500 shrink-0">
                            {doc.docType} · {doc.year} · {doc.pageOrSheet}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setSourceDocs((prev) => prev.filter((item) => item.id !== doc.id))
                          }
                          className="text-red-600 hover:underline shrink-0"
                        >
                          Hapus
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    placeholder="Judul dokumen sumber..."
                    className="sm:col-span-5 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <select
                    value={docType}
                    onChange={(e) =>
                      setDocType(e.target.value as DocumentReference['docType'])
                    }
                    className="sm:col-span-2 px-2 py-1.5 text-xs border border-slate-300 rounded-lg"
                  >
                    <option value="Renstra">Renstra</option>
                    <option value="Renja">Renja</option>
                    <option value="IKU">IKU</option>
                    <option value="PK">PK</option>
                    <option value="RPJMD">RPJMD</option>
                    <option value="Lainnya">Lainnya</option>
                  </select>
                  <input
                    type="text"
                    value={docYear}
                    onChange={(e) => setDocYear(e.target.value)}
                    placeholder="Tahun"
                    className="sm:col-span-2 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <input
                    type="text"
                    value={docPage}
                    onChange={(e) => setDocPage(e.target.value)}
                    placeholder="Hal/Sheet"
                    className="sm:col-span-2 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={handleAddSourceDoc}
                    className="sm:col-span-1 px-2 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg"
                    title="Tambah Dokumen"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg"
                >
                  {editingProject ? 'Simpan Perubahan' : 'Simpan Proyek'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={deleteTarget !== null}
        title="Hapus Proyek Perencanaan?"
        description={`Proyek "${deleteTarget?.name ?? ''}" beserta seluruh simpul, relasi, indikator, dan data cascading di dalamnya akan dihapus permanen dari penyimpanan browser.`}
        confirmLabel="Ya, Hapus Proyek"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteProject(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
