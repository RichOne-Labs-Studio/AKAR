import { useCallback, useEffect, useMemo, useState } from 'react';
import { ToastContainer, ToastItem } from './components/common/ToastContainer';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { AiAnalysisCenterView } from './components/views/AiAnalysisCenterView';
import { CascadingView } from './components/views/CascadingView';
import { DashboardView } from './components/views/DashboardView';
import { IndicatorsView } from './components/views/IndicatorsView';
import { OrganizationView } from './components/views/OrganizationView';
import { PlanningDocumentsView } from './components/views/PlanningDocumentsView';
import { ProjectsView } from './components/views/ProjectsView';
import { ReportsExportView } from './components/views/ReportsExportView';
import { SettingsView } from './components/views/SettingsView';
import { TreeEditorView } from './components/views/TreeEditorView';
import { TreeGeneratorView } from './components/views/TreeGeneratorView';
import { ValidationView } from './components/views/ValidationView';
import { createDefaultOrganization } from './data/demoProject';
import { projectRepository } from './repositories/IndexedDbRepository';
import {
  AiMenuSectionId,
  AppSectionId,
  CascadingEntry,
  Indicator,
  LevelConfig,
  Organization,
  Project,
  ProjectBundle,
  ResponsiblePerson,
  ValidationStatusCategory,
} from './types/models';
import {
  getEffectiveValidationStatus,
  runProjectValidation,
} from './utils/validationEngine';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState<AppSectionId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [organization, setOrganization] = useState<Organization>(
    createDefaultOrganization()
  );
  const [projects, setProjects] = useState<Project[]>([]);
  const [allBundles, setAllBundles] = useState<ProjectBundle[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);

  const [createProjectModalOpen, setCreateProjectModalOpen] = useState(false);
  const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback(
    (
      type: ToastItem['type'],
      title: string,
      message?: string
    ) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, type, title, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const loadAllData = useCallback(async (preferredProjectId?: string | null) => {
    await projectRepository.initialize();
    const [org, projList] = await Promise.all([
      projectRepository.getOrganization(),
      projectRepository.listProjects(),
    ]);
    const bundles = (
      await Promise.all(projList.map((p) => projectRepository.getProjectBundle(p.id)))
    ).filter((b): b is ProjectBundle => b !== null);

    setOrganization(org);
    setProjects(projList);
    setAllBundles(bundles);

    setActiveProjectId((currentId) => {
      const candidate = preferredProjectId ?? currentId;
      if (candidate && projList.some((p) => p.id === candidate)) {
        return candidate;
      }
      return projList[0]?.id ?? null;
    });
  }, []);

  useEffect(() => {
    loadAllData()
      .catch((err) => {
        notify(
          'error',
          'Gagal memuat data lokal',
          err instanceof Error ? err.message : 'Periksa izin penyimpanan browser.'
        );
      })
      .finally(() => setLoading(false));
  }, [loadAllData, notify]);

  const activeBundle = useMemo(
    () => allBundles.find((b) => b.project.id === activeProjectId) ?? null,
    [allBundles, activeProjectId]
  );

  const activeFindings = useMemo(
    () => (activeBundle ? runProjectValidation(activeBundle) : []),
    [activeBundle]
  );

  const validationIssueCount = useMemo(
    () =>
      activeFindings.filter((f) => getEffectiveValidationStatus(f) !== 'sesuai').length,
    [activeFindings]
  );

  const handleCreateProject = async (project: Project) => {
    try {
      const created = await projectRepository.createProject(project);
      await loadAllData(created.project.id);
      notify('success', 'Proyek baru dibuat', created.project.name);
    } catch (err) {
      notify(
        'error',
        'Gagal membuat proyek',
        err instanceof Error ? err.message : undefined
      );
    }
  };

  const handleUpdateProject = async (project: Project) => {
    try {
      await projectRepository.saveProject(project);
      await loadAllData(project.id);
      notify('success', 'Proyek diperbarui');
    } catch (err) {
      notify(
        'error',
        'Gagal memperbarui proyek',
        err instanceof Error ? err.message : undefined
      );
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    try {
      await projectRepository.deleteProject(projectId);
      await loadAllData(null);
      notify('success', 'Proyek berhasil dihapus');
    } catch (err) {
      notify(
        'error',
        'Gagal menghapus proyek',
        err instanceof Error ? err.message : undefined
      );
    }
  };

  const handleSaveOrganization = async (org: Organization) => {
    try {
      await projectRepository.saveOrganization(org);
      await loadAllData();
      notify('success', 'Identitas Perangkat Daerah disimpan');
    } catch (err) {
      notify(
        'error',
        'Gagal menyimpan identitas OPD',
        err instanceof Error ? err.message : undefined
      );
    }
  };

  const handleSaveBundle = async (bundle: ProjectBundle) => {
    await projectRepository.saveProjectBundle(bundle);
    await projectRepository.appendAuditLog({
      id: `log-${Date.now()}`,
      projectId: bundle.project.id,
      entityType: 'PerformanceNode',
      entityId: bundle.project.id,
      action: 'update',
      summary: `Pohon Kinerja diperbarui (${bundle.nodes.length} simpul, ${bundle.relations.length} relasi).`,
      timestamp: new Date().toISOString(),
    });
    await loadAllData(bundle.project.id);
  };

  const handleUpsertResponsible = async (person: ResponsiblePerson) => {
    await projectRepository.upsertResponsible(person);
    await loadAllData(person.projectId);
    notify('success', 'Penanggung jawab ditambahkan');
  };

  const handleDeleteResponsible = async (personId: string) => {
    if (!activeBundle) return;
    await projectRepository.deleteResponsible(activeBundle.project.id, personId);
    await loadAllData(activeBundle.project.id);
    notify('success', 'Penanggung jawab dihapus');
  };

  const handleUpsertCascading = async (entry: CascadingEntry) => {
    await projectRepository.upsertCascading(entry);
    await loadAllData(entry.projectId);
    notify('success', 'Data cascading disimpan');
  };

  const handleDeleteCascading = async (entryId: string) => {
    if (!activeBundle) return;
    await projectRepository.deleteCascading(activeBundle.project.id, entryId);
    await loadAllData(activeBundle.project.id);
    notify('success', 'Entri cascading dihapus');
  };

  const handleUpsertIndicator = async (indicator: Indicator) => {
    await projectRepository.upsertIndicator(indicator);
    await loadAllData(indicator.projectId);
    notify('success', 'Kamus Indikator diperbarui');
  };

  const handleDeleteIndicator = async (indicatorId: string) => {
    if (!activeBundle) return;
    await projectRepository.deleteIndicator(activeBundle.project.id, indicatorId);
    await loadAllData(activeBundle.project.id);
    notify('success', 'Indikator dihapus dari kamus');
  };

  const handleSaveValidationReview = async (
    findingId: string,
    review: {
      humanOverrideStatus?: ValidationStatusCategory;
      humanReviewNote?: string;
      reviewedAt?: string;
    }
  ) => {
    if (!activeBundle) return;
    await projectRepository.saveValidationReview(
      activeBundle.project.id,
      findingId,
      review
    );
    await loadAllData(activeBundle.project.id);
    notify('success', 'Penilaian manual validasi disimpan');
  };

  const handleSaveProjectLevels = async (levelConfigs: LevelConfig[]) => {
    if (!activeBundle) return;
    await projectRepository.saveProject({
      ...activeBundle.project,
      levelConfigs,
    });
    await loadAllData(activeBundle.project.id);
    notify('success', 'Konfigurasi 5 level kinerja disimpan');
  };

  const handleImportJson = async (jsonString: string) => {
    const imported = await projectRepository.importProjectJson(jsonString);
    await loadAllData(imported.project.id);
    notify('success', 'Proyek berhasil diimpor', imported.project.name);
  };

  const handleRestoreDemo = async () => {
    const demo = await projectRepository.restoreDemoProject();
    await loadAllData(demo.project.id);
    notify(
      'success',
      'Proyek contoh ilustratif dimuat ulang',
      'DKPPP Kota Cirebon (2025–2029) — DATA ILUSTRATIF'
    );
  };

  const handleClearAllStorage = async () => {
    await projectRepository.clearAllData();
    setProjects([]);
    setAllBundles([]);
    setActiveProjectId(null);
    notify('info', 'Penyimpanan browser dibersihkan');
  };

  const handleJumpToNode = (nodeId: string) => {
    setFocusedNodeId(nodeId);
    setActiveSection('tree-editor');
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-[#0F2547] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-medium text-slate-600">
            Memuat ruang kerja AKAR...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        validationIssueCount={validationIssueCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        <Header
          activeSection={activeSection}
          projects={projects}
          activeProject={activeBundle?.project ?? null}
          onSelectProject={(id) => setActiveProjectId(id)}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onCreateNewProject={() => {
            setActiveSection('projects');
            setCreateProjectModalOpen(true);
          }}
        />

        <main className="flex-1 min-h-0 overflow-y-auto">
          {activeSection === 'dashboard' && (
            <DashboardView
              projects={projects}
              allBundles={allBundles}
              activeBundle={activeBundle}
              activeFindings={activeFindings}
              onSelectProject={(id) => setActiveProjectId(id)}
              onNavigate={setActiveSection}
              onOpenNewProjectModal={() => {
                setActiveSection('projects');
                setCreateProjectModalOpen(true);
              }}
            />
          )}

          {activeSection === 'projects' && (
            <ProjectsView
              projects={projects}
              activeProjectId={activeProjectId}
              organization={organization}
              onSelectProject={(id) => setActiveProjectId(id)}
              onOpenEditor={(id) => {
                setActiveProjectId(id);
                setActiveSection('tree-editor');
              }}
              onCreateProject={handleCreateProject}
              onUpdateProject={handleUpdateProject}
              onDeleteProject={handleDeleteProject}
              createModalOpen={createProjectModalOpen}
              onCloseCreateModal={() => setCreateProjectModalOpen(false)}
              onOpenCreateModal={() => setCreateProjectModalOpen(true)}
            />
          )}

          {activeSection === 'organization' && (
            <OrganizationView
              organization={organization}
              activeBundle={activeBundle}
              onSaveOrganization={handleSaveOrganization}
              onUpsertResponsible={handleUpsertResponsible}
              onDeleteResponsible={handleDeleteResponsible}
            />
          )}

          {activeSection === 'documents' && (
            <PlanningDocumentsView
              bundle={activeBundle}
              onSaveBundle={handleSaveBundle}
              onNotify={notify}
            />
          )}

          {activeSection.startsWith('ai-') && (
            <AiAnalysisCenterView
              activeSection={activeSection as AiMenuSectionId}
              bundle={activeBundle}
              onNavigate={(sec) => setActiveSection(sec)}
              onSaveBundle={handleSaveBundle}
              onNotify={notify}
            />
          )}

          {activeSection === 'tree-generator' && (
            <TreeGeneratorView
              bundle={activeBundle}
              onNavigate={(sec) => setActiveSection(sec)}
              onSaveBundle={handleSaveBundle}
              onNotify={notify}
            />
          )}

          {activeSection === 'tree-editor' && (
            <TreeEditorView
              bundle={activeBundle}
              focusedNodeId={focusedNodeId}
              onClearFocusedNode={() => setFocusedNodeId(null)}
              onSaveBundle={handleSaveBundle}
              onNotify={notify}
            />
          )}

          {activeSection === 'cascading' && (
            <CascadingView
              bundle={activeBundle}
              onUpsertCascading={handleUpsertCascading}
              onDeleteCascading={handleDeleteCascading}
              onJumpToNode={handleJumpToNode}
            />
          )}

          {activeSection === 'indicators' && (
            <IndicatorsView
              bundle={activeBundle}
              onUpsertIndicator={handleUpsertIndicator}
              onDeleteIndicator={handleDeleteIndicator}
              onJumpToNode={handleJumpToNode}
            />
          )}

          {activeSection === 'validation' && (
            <ValidationView
              bundle={activeBundle}
              onSaveValidationReview={handleSaveValidationReview}
              onJumpToNode={handleJumpToNode}
            />
          )}

          {activeSection === 'reports' && (
            <ReportsExportView
              bundle={activeBundle}
              onExportJson={(id) => projectRepository.exportProjectJson(id)}
              onImportJson={handleImportJson}
              onSaveBundle={handleSaveBundle}
              onNotify={notify}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              activeProject={activeBundle?.project ?? null}
              onSaveProjectLevels={handleSaveProjectLevels}
              onRestoreDemo={handleRestoreDemo}
              onClearAllStorage={handleClearAllStorage}
            />
          )}
        </main>
      </div>

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
