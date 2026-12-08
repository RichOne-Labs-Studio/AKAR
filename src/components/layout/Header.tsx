import { Menu, Plus } from 'lucide-react';
import { AppSectionId, Project } from '../../types/models';

interface HeaderProps {
  activeSection: AppSectionId;
  projects: Project[];
  activeProject: Project | null;
  onSelectProject: (projectId: string) => void;
  onOpenMobileMenu: () => void;
  onCreateNewProject: () => void;
}

const SECTION_TITLES: Record<AppSectionId, string> = {
  dashboard: 'Dashboard',
  projects: 'Proyek Perencanaan',
  organization: 'Identitas Perangkat Daerah',
  documents: 'Dokumen Perencanaan',
  'tree-generator': 'AI Generator Pohon Kinerja',
  'tree-editor': 'Pohon Kinerja',
  cascading: 'Cascading',
  indicators: 'Kamus Indikator',
  validation: 'Validasi',
  reports: 'Laporan dan Export',
  settings: 'Pengaturan',
  'ai-dashboard': 'AI Analysis Center / Dashboard Analisis',
  'ai-document-analysis': 'AI Analysis Center / Analisis Dokumen',
  'ai-extraction': 'AI Analysis Center / Ekstraksi Kinerja',
  'ai-linkage': 'AI Analysis Center / Analisis Keterkaitan',
  'ai-consistency': 'AI Analysis Center / Analisis Konsistensi',
  'ai-gaps': 'AI Analysis Center / Analisis Kesenjangan',
  'ai-recommendations': 'AI Analysis Center / Rekomendasi AI',
  'ai-history': 'AI Analysis Center / Riwayat Analisis',
  'ai-settings': 'AI Analysis Center / Pengaturan AI',
};

export function Header({
  activeSection,
  projects,
  activeProject,
  onSelectProject,
  onOpenMobileMenu,
  onCreateNewProject,
}: HeaderProps) {
  return (
    <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 shrink-0">
      {/* Left: Mobile Menu Trigger + Section Title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 shrink-0"
          aria-label="Buka menu navigasi"
        >
          <Menu className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-2 min-w-0 text-sm">
          <span className="text-slate-500 hidden sm:inline whitespace-nowrap">
            AKAR
          </span>
          <span className="text-slate-300 hidden sm:inline">/</span>
          <h2 className="font-semibold text-slate-900 truncate text-base">
            {SECTION_TITLES[activeSection]}
          </h2>
        </div>
      </div>

      {/* Center / Right: Active Project Switcher + Primary Action */}
      <div className="flex items-center gap-3 shrink-0">
        {projects.length > 0 && (
          <div className="hidden md:flex items-center gap-2">
            <label htmlFor="active-project-select" className="text-xs text-slate-500 whitespace-nowrap">
              Proyek Aktif:
            </label>
            <select
              id="active-project-select"
              value={activeProject?.id ?? ''}
              onChange={(e) => onSelectProject(e.target.value)}
              className="text-xs font-medium text-slate-800 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 max-w-[260px] truncate focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
            >
              {projects.map((proj) => (
                <option key={proj.id} value={proj.id}>
                  {proj.name} ({proj.startYear}–{proj.endYear})
                </option>
              ))}
            </select>
          </div>
        )}

        <button
          type="button"
          onClick={onCreateNewProject}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Buat Proyek Baru</span>
        </button>
      </div>
    </header>
  );
}
