import {
  ArrowRight,
  BookOpen,
  CheckSquare,
  FolderKanban,
  Info,
  Network,
  Plus,
} from 'lucide-react';
import { AppSectionId, Project, ProjectBundle, ValidationFinding } from '../../types/models';
import { getEffectiveValidationStatus } from '../../utils/validationEngine';

interface DashboardViewProps {
  projects: Project[];
  allBundles: ProjectBundle[];
  activeBundle: ProjectBundle | null;
  activeFindings: ValidationFinding[];
  onSelectProject: (projectId: string) => void;
  onNavigate: (section: AppSectionId) => void;
  onOpenNewProjectModal: () => void;
}

const STATUS_LABELS: Record<Project['status'], string> = {
  draft: 'Draft Awal',
  penyusunan: 'Dalam Penyusunan',
  reviu: 'Proses Reviu',
  final: 'Finalisasi',
};

export function DashboardView({
  projects,
  allBundles,
  activeBundle,
  activeFindings,
  onSelectProject,
  onNavigate,
  onOpenNewProjectModal,
}: DashboardViewProps) {
  const totalNodes = allBundles.reduce((acc, b) => acc + b.nodes.length, 0);
  const totalIndicators = allBundles.reduce((acc, b) => acc + b.indicators.length, 0);
  const unresolvedIssues = activeFindings.filter(
    (f) => getEffectiveValidationStatus(f) !== 'sesuai'
  ).length;

  const statusCounts = {
    draft: projects.filter((p) => p.status === 'draft').length,
    penyusunan: projects.filter((p) => p.status === 'penyusunan').length,
    reviu: projects.filter((p) => p.status === 'reviu').length,
    final: projects.filter((p) => p.status === 'final').length,
  };

  const activeLevelDistribution = activeBundle
    ? activeBundle.project.levelConfigs.map((cfg) => ({
        ...cfg,
        count: activeBundle.nodes.filter((n) => n.level === cfg.level).length,
      }))
    : [];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Top Intro Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5 max-w-3xl">
          <p className="text-xs font-medium text-slate-500">
            Ringkasan Ruang Kerja · Penyimpanan Lokal Persisten
          </p>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Arsitektur Pohon Kinerja Perangkat Daerah
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Susun keterkaitan kinerja lima tingkatan dari Ultimate Outcome hingga Output, kelola
            kamus indikator lintas satuan, petakan cascading program, dan jalankan validasi
            kelengkapan struktur secara mandiri.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenNewProjectModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Buat Proyek Baru</span>
          </button>
          {activeBundle && (
            <button
              type="button"
              onClick={() => onNavigate('tree-editor')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0F2547] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <span>Buka Pohon Kinerja</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>



      {/* 4 Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('projects')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium">Jumlah Proyek</span>
            <FolderKanban className="w-4 h-4 text-[#0F2547]" />
          </div>
          <p className="text-3xl font-bold text-slate-900 mt-2 font-mono tabular-nums">
            {projects.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {statusCounts.final} selesai · {statusCounts.penyusunan + statusCounts.reviu} aktif
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('tree-editor')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium">Simpul Kinerja (Total)</span>
            <Network className="w-4 h-4 text-[#1D4ED8]" />
          </div>
          <p className="text-3xl font-bold text-slate-900 mt-2 font-mono tabular-nums">
            {totalNodes}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {activeBundle ? `${activeBundle.nodes.length} simpul di proyek aktif` : 'Belum ada proyek aktif'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('indicators')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium">Kamus Indikator</span>
            <BookOpen className="w-4 h-4 text-[#16A34A]" />
          </div>
          <p className="text-3xl font-bold text-slate-900 mt-2 font-mono tabular-nums">
            {totalIndicators}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {activeBundle
              ? `${activeBundle.indicators.length} indikator di proyek aktif`
              : 'Belum ada proyek aktif'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('validation')}
          className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium">Temuan Validasi Aktif</span>
            <CheckSquare className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-3xl font-bold text-slate-900 mt-2 font-mono tabular-nums">
            {unresolvedIssues}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {unresolvedIssues === 0
              ? 'Struktur proyek aktif sesuai'
              : 'Perlu pemeriksaan atau perbaikan'}
          </p>
        </button>
      </div>

      {/* Main Split: Recent Projects + Status & 5-Level Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Recent Projects Table */}
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Daftar Proyek Terakhir</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Pilih proyek untuk melanjutkan penyusunan pohon kinerja dan cascading.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="text-xs font-semibold text-[#0F2547] hover:underline whitespace-nowrap shrink-0"
            >
              Kelola Semua
            </button>
          </div>

          {projects.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-700">
                Belum ada proyek perencanaan tersimpan.
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Mulai dengan membuat proyek baru atau memulihkan data contoh di menu Pengaturan.
              </p>
              <button
                type="button"
                onClick={onOpenNewProjectModal}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F2547] rounded-lg hover:bg-[#193766]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Buat Proyek Pertama</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 px-4">Nama Proyek & OPD</th>
                    <th className="py-3 px-4 whitespace-nowrap">Periode</th>
                    <th className="py-3 px-4 whitespace-nowrap">Status</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Diperbarui</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {projects.map((proj) => {
                    const isSelected = activeBundle?.project.id === proj.id;
                    const bundle = allBundles.find((b) => b.project.id === proj.id);
                    return (
                      <tr
                        key={proj.id}
                        className={`hover:bg-slate-50/80 transition-colors ${
                          isSelected ? 'bg-blue-50/40' : ''
                        }`}
                      >
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">{proj.name}</div>
                          <div className="text-slate-500 mt-0.5">
                            {proj.organizationName} ·{' '}
                            <span className="font-mono tabular-nums">
                              {bundle?.nodes.length ?? 0} simpul
                            </span>
                            {proj.isDemo ? ' · DATA ILUSTRATIF' : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {proj.startYear}–{proj.endYear}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="font-medium text-slate-700">
                            {STATUS_LABELS[proj.status]}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {new Date(proj.updatedAt).toLocaleDateString('id-ID', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectProject(proj.id);
                              onNavigate('tree-editor');
                            }}
                            className="px-3 py-1.5 text-xs font-semibold text-[#0F2547] bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                          >
                            Buka Editor
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Status Penyusunan & Distribusi 5 Level */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Status Penyusunan Proyek</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Ringkasan progres seluruh dokumen proyek perencanaan.
            </p>
            <div className="mt-3 space-y-2.5 text-xs">
              {(
                [
                  ['draft', 'Draft Awal', statusCounts.draft],
                  ['penyusunan', 'Dalam Penyusunan', statusCounts.penyusunan],
                  ['reviu', 'Proses Reviu', statusCounts.reviu],
                  ['final', 'Finalisasi', statusCounts.final],
                ] as const
              ).map(([key, label, count]) => (
                <div key={key} className="flex items-center justify-between py-1 border-b border-slate-100 last:border-0">
                  <span className="text-slate-700">{label}</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {count}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              Sebaran 5 Level (Proyek Aktif)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {activeBundle
                ? activeBundle.project.name
                : 'Belum ada proyek aktif dipilih.'}
            </p>
            {activeBundle && (
              <div className="mt-3 space-y-2.5">
                {activeLevelDistribution.map((lvl) => (
                  <div key={lvl.level} className="flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-sm shrink-0 border border-black/10"
                        style={{ backgroundColor: lvl.color }}
                      />
                      <span className="text-slate-700 truncate">
                        L{lvl.level} · {lvl.outcomeCategory}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                      {lvl.count} simpul
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
