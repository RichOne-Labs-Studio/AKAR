import { useState } from 'react';
import {
  Activity,
  BookOpen,
  Building2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Cpu,
  FileCheck2,
  FileSearch,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  GitCompareArrows,
  GitFork,
  History,
  LayoutDashboard,
  Lightbulb,
  Network,
  ScanSearch,
  Settings,
  Settings2,
  Sparkles,
  Waypoints,
  X,
} from 'lucide-react';
import { AiMenuSectionId, AppSectionId } from '../../types/models';

interface SidebarProps {
  activeSection: AppSectionId;
  onSelectSection: (section: AppSectionId) => void;
  validationIssueCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const MENU_ITEMS: Array<{
  id: AppSectionId;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'projects', label: 'Proyek Perencanaan', icon: FolderKanban },
  { id: 'organization', label: 'Identitas Perangkat Daerah', icon: Building2 },
  { id: 'documents', label: 'Dokumen Perencanaan', icon: FileText },
  { id: 'tree-generator', label: 'AI Generator Pohon Kinerja', icon: Sparkles },
  { id: 'tree-editor', label: 'Pohon Kinerja', icon: Network },
  { id: 'cascading', label: 'Cascading', icon: GitFork },
  { id: 'indicators', label: 'Kamus Indikator', icon: BookOpen },
  { id: 'validation', label: 'Validasi', icon: CheckSquare },
  { id: 'reports', label: 'Laporan dan Export', icon: FileSpreadsheet },
  { id: 'settings', label: 'Pengaturan', icon: Settings },
];

const AI_MENU_ITEMS: Array<{
  id: AiMenuSectionId;
  label: string;
  icon: typeof Activity;
}> = [
  { id: 'ai-dashboard', label: 'Dashboard Analisis', icon: Activity },
  { id: 'ai-document-analysis', label: 'Analisis Dokumen', icon: FileSearch },
  { id: 'ai-extraction', label: 'Ekstraksi Kinerja', icon: FileCheck2 },
  { id: 'ai-linkage', label: 'Analisis Keterkaitan', icon: Waypoints },
  { id: 'ai-consistency', label: 'Analisis Konsistensi', icon: GitCompareArrows },
  { id: 'ai-gaps', label: 'Analisis Kesenjangan', icon: ScanSearch },
  { id: 'ai-recommendations', label: 'Rekomendasi AI', icon: Lightbulb },
  { id: 'ai-history', label: 'Riwayat Analisis', icon: History },
  { id: 'ai-settings', label: 'Pengaturan AI', icon: Settings2 },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  validationIssueCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [aiGroupOpen, setAiGroupOpen] = useState(true);
  const isAiSectionActive = activeSection.startsWith('ai-');

  const navContent = (
    <div className="flex flex-col h-full bg-[#0F2547] text-slate-100 select-none">
      {/* Brand Header */}
      <div className="px-5 py-5 border-b border-white/10 flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <Network className="w-4 h-4 text-sky-300" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-white leading-tight">
                AKAR
              </h1>
              <p className="text-[11px] text-slate-300 leading-tight mt-0.5">
                Analisis Kinerja
              </p>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-slate-300 hover:text-white rounded-md"
          aria-label="Tutup menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Menu Utama">
        {MENU_ITEMS.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors text-left ${
                isActive
                  ? 'bg-white text-[#0F2547] shadow-sm'
                  : 'text-slate-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-[#0F2547]' : 'text-slate-300'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
            </button>
          );
        })}

        {/* AI Analysis Center Group */}
        <div className="pt-2 pb-1">
          <button
            type="button"
            onClick={() => setAiGroupOpen((v) => !v)}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
              isAiSectionActive
                ? 'bg-white/15 text-white'
                : 'text-sky-200 hover:bg-white/10 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Cpu className="w-4 h-4 shrink-0 text-sky-300" />
              <span className="truncate">AI Analysis Center</span>
            </span>
            {aiGroupOpen ? (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>

          {aiGroupOpen && (
            <div className="mt-1 pl-3 space-y-0.5 border-l border-white/15 ml-4">
              {AI_MENU_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectSection(item.id);
                      onCloseMobile();
                    }}
                    className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors text-left ${
                      isActive
                        ? 'bg-white text-[#0F2547] shadow-sm font-semibold'
                        : 'text-slate-200 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isActive ? 'text-[#0F2547]' : 'text-slate-300'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {MENU_ITEMS.slice(4).map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors text-left ${
                isActive
                  ? 'bg-white text-[#0F2547] shadow-sm'
                  : 'text-slate-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-[#0F2547]' : 'text-slate-300'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'validation' && validationIssueCount > 0 && (
                <span
                  className={`text-xs font-mono tabular-nums px-1.5 py-0.5 rounded ${
                    isActive
                      ? 'bg-amber-100 text-amber-900 font-semibold'
                      : 'bg-amber-500/20 text-amber-200'
                  }`}
                >
                  {validationIssueCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Independent Notice Footer */}
      <div className="p-4 border-t border-white/10 text-[11px] text-slate-300 leading-relaxed">
        <p className="font-semibold text-slate-100">Produk Mandiri</p>
        <p className="mt-1 text-slate-300/90">
          Mengadopsi konsep 5 level &amp; cascading referensi JAPATI. Bukan aplikasi resmi Pemprov Jawa Barat.
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 bg-[#0F2547]">
        {navContent}
      </aside>

      {/* Tablet / Mobile Overlay Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10 shadow-2xl">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
