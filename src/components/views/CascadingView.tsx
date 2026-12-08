import { useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
} from '@xyflow/react';
import {
  Download,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  GitFork,
  Image as ImageIcon,
  Plus,
  Search,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { getLevelConfig } from '../../constants/defaultLevels';
import {
  CascadingEntry,
  PerformanceLevelNumber,
  ProjectBundle,
} from '../../types/models';
import {
  resolveNodeIndicatorRows,
  resolveNodeNomenclature,
} from '../../utils/cascadingMapper';
import {
  exportFlowViewportToPng,
  exportProjectToPosterPdf,
} from '../../utils/exportTools';
import { computePosterTreeLayout } from '../../utils/treeLayout';
import { ConfirmModal } from '../common/ConfirmModal';
import {
  PerformanceFlowNode,
  PerformanceNodeCard,
} from '../tree/PerformanceNodeCard';
import { RelationEdge, RelationFlowEdge } from '../tree/RelationEdge';

interface CascadingViewProps {
  bundle: ProjectBundle | null;
  onUpsertCascading: (entry: CascadingEntry) => Promise<void>;
  onDeleteCascading: (entryId: string) => Promise<void>;
  onJumpToNode: (nodeId: string) => void;
}

const nodeTypes = { performanceNode: PerformanceNodeCard };
const edgeTypes = { relationEdge: RelationEdge };

export function CascadingView({
  bundle,
  onUpsertCascading,
  onDeleteCascading,
  onJumpToNode,
}: CascadingViewProps) {
  const [viewMode, setViewMode] = useState<'diagram' | 'table'>('diagram');
  const diagramWrapperRef = useRef<HTMLDivElement | null>(null);
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<PerformanceLevelNumber | 'all'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CascadingEntry | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CascadingEntry | null>(null);

  // Form states
  const [nodeId, setNodeId] = useState('');
  const [strategicGoal, setStrategicGoal] = useState('');
  const [programName, setProgramName] = useState('');
  const [activityName, setActivityName] = useState('');
  const [subActivityName, setSubActivityName] = useState('');
  const [responsible, setResponsible] = useState('');
  const [renstraRef, setRenstraRef] = useState('');
  const [renjaRef, setRenjaRef] = useState('');
  const [notes, setNotes] = useState('');

  const nodeMap = useMemo(
    () => new Map((bundle?.nodes ?? []).map((n) => [n.id, n])),
    [bundle?.nodes]
  );

  const filteredEntries = useMemo(() => {
    if (!bundle) return [];
    const q = search.trim().toLowerCase();
    return bundle.cascading.filter((entry) => {
      if (levelFilter !== 'all' && entry.level !== levelFilter) return false;
      if (!q) return true;
      const nodeTitle = nodeMap.get(entry.nodeId)?.title ?? '';
      return (
        entry.strategicGoal.toLowerCase().includes(q) ||
        entry.programName.toLowerCase().includes(q) ||
        entry.activityName.toLowerCase().includes(q) ||
        entry.subActivityName.toLowerCase().includes(q) ||
        entry.responsible.toLowerCase().includes(q) ||
        nodeTitle.toLowerCase().includes(q)
      );
    });
  }, [bundle, search, levelFilter, nodeMap]);

  const cascadingFlow = useMemo(() => {
    if (!bundle) return { nodes: [] as PerformanceFlowNode[], edges: [] as RelationFlowEdge[] };
    const laidOut = computePosterTreeLayout(bundle.nodes, bundle.relations);
    const flowNodes: PerformanceFlowNode[] = laidOut.map((node) => {
      const cfg = getLevelConfig(bundle.project.levelConfigs, node.level);
      const indRows = resolveNodeIndicatorRows(
        node,
        bundle.indicators,
        bundle.targets,
        bundle.project.startYear
      );
      const nom = resolveNodeNomenclature(node, bundle.cascading);
      return {
        id: node.id,
        type: 'performanceNode',
        position: node.position,
        data: {
          node,
          levelConfig: cfg,
          primaryIndicatorName: indRows[0]?.name ?? '',
          primaryIndicatorUnit: indRows[0]?.unit ?? '',
          allIndicators: indRows,
          nomenclatureName: nom,
          displayStyle: 'solid_cascading',
          childCount: 0,
          parentCount: 0,
          isHighlighted: false,
          isDimmed: false,
          onOpenDetail: (id) => onJumpToNode(id),
          onToggleCollapse: () => {},
          onDuplicateNode: () => {},
        },
      };
    });
    const flowEdges: RelationFlowEdge[] = bundle.relations.map((rel) => ({
      id: rel.id,
      source: rel.sourceNodeId,
      target: rel.targetNodeId,
      type: 'relationEdge',
      data: {
        relation: rel,
        onSelectEdge: () => {},
      },
    }));
    return { nodes: flowNodes, edges: flowEdges };
  }, [bundle, onJumpToNode]);

  if (!bundle) {
    return (
      <div className="p-10 text-center max-w-lg mx-auto mt-10 bg-white border border-slate-200 rounded-xl">
        <p className="text-base font-bold text-slate-900">Belum ada proyek aktif</p>
        <p className="text-xs text-slate-500 mt-1">
          Pilih atau buat proyek terlebih dahulu untuk menyusun penjabaran Cascading.
        </p>
      </div>
    );
  }

  const openCreate = () => {
    setEditing(null);
    const firstNode = bundle.nodes[0];
    setNodeId(firstNode?.id ?? '');
    setStrategicGoal('');
    setProgramName('');
    setActivityName('');
    setSubActivityName('');
    setResponsible(firstNode?.responsible ?? '');
    setRenstraRef('');
    setRenjaRef('');
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (entry: CascadingEntry) => {
    setEditing(entry);
    setNodeId(entry.nodeId);
    setStrategicGoal(entry.strategicGoal);
    setProgramName(entry.programName);
    setActivityName(entry.activityName);
    setSubActivityName(entry.subActivityName);
    setResponsible(entry.responsible);
    setRenstraRef(entry.renstraRef ?? '');
    setRenjaRef(entry.renjaRef ?? '');
    setNotes(entry.notes ?? '');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const linkedNode = nodeMap.get(nodeId);
    const now = new Date().toISOString();
    const payload: CascadingEntry = {
      id: editing?.id ?? `cas-${Date.now()}`,
      projectId: bundle.project.id,
      nodeId,
      level: linkedNode?.level ?? 5,
      strategicGoal: strategicGoal.trim(),
      programName: programName.trim(),
      activityName: activityName.trim(),
      subActivityName: subActivityName.trim(),
      responsible: responsible.trim() || linkedNode?.responsible || '-',
      renstraRef: renstraRef.trim(),
      renjaRef: renjaRef.trim(),
      notes: notes.trim(),
      createdAt: editing?.createdAt ?? now,
      updatedAt: now,
    };
    await onUpsertCascading(payload);
    setModalOpen(false);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Penjabaran Kinerja (Cascading)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Output diagram Cascading resmi (RPJMD, Renstra PD, Program, Kegiatan, Sub Kegiatan, Indikator, Pengampu &amp; Cross Cut) serta matriks tabel penjabaran.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode('diagram')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'diagram'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GitFork className="w-3.5 h-3.5" />
              <span>Diagram Cascading</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Matriks Tabel ({bundle.cascading.length})</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => exportProjectToPosterPdf(bundle, 'cascading')}
            disabled={bundle.nodes.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF Poster Cascading</span>
          </button>
          <button
            type="button"
            onClick={openCreate}
            disabled={bundle.nodes.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Entri Matriks</span>
          </button>
        </div>
      </div>

      {viewMode === 'diagram' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
            <div className="text-center sm:text-left">
              <p className="text-xs font-bold tracking-wide text-slate-900 uppercase">
                CASCADING — {bundle.organization.name}
              </p>
              <p className="text-[11px] text-slate-500">
                {bundle.organization.regionName} · Tahun {bundle.project.startYear}
                {bundle.project.endYear > bundle.project.startYear
                  ? `–${bundle.project.endYear}`
                  : ''}{' '}
                · Klik simpul untuk melengkapi Program/Kegiatan/Sub Kegiatan di Editor
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (diagramWrapperRef.current) {
                  exportFlowViewportToPng(
                    diagramWrapperRef.current,
                    `cascading-${bundle.project.name}`
                  );
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F2547] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Download PNG</span>
            </button>
          </div>
          <div ref={diagramWrapperRef} className="w-full h-[560px] bg-slate-50">
            <ReactFlowProvider>
              <ReactFlow
                nodes={cascadingFlow.nodes}
                edges={cascadingFlow.edges}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                fitView
                fitViewOptions={{ padding: 0.14 }}
                minZoom={0.15}
                maxZoom={1.5}
                nodesDraggable={false}
                nodesConnectable={false}
                proOptions={{ hideAttribution: true }}
              >
                <Background variant={BackgroundVariant.Dots} gap={18} size={1} color="#CBD5E1" />
                <Controls showInteractive={false} />
                <MiniMap
                  pannable
                  zoomable
                  nodeColor={(n) => {
                    const found = bundle.nodes.find((x) => x.id === n.id);
                    if (!found) return '#0F2547';
                    return getLevelConfig(bundle.project.levelConfigs, found.level).color;
                  }}
                />
              </ReactFlow>
            </ReactFlowProvider>
          </div>
        </div>
      ) : (
        <>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari sasaran, program, kegiatan, subkegiatan, atau PJ..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setLevelFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              levelFilter === 'all'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Semua Level
          </button>
          {([1, 2, 3, 4, 5] as PerformanceLevelNumber[]).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setLevelFilter(lvl)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md ${
                levelFilter === lvl
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              L{lvl}
            </button>
          ))}
        </div>
      </div>

      {/* Cascading Matrix Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredEntries.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-slate-800">
              Belum ada data penjabaran cascading
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Tambahkan entri cascading secara manual untuk menghubungkan simpul pohon dengan Program, Kegiatan, dan Subkegiatan.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-3 whitespace-nowrap">Level & Simpul Pohon</th>
                  <th className="py-3 px-3">Sasaran Strategis</th>
                  <th className="py-3 px-3">Program</th>
                  <th className="py-3 px-3">Kegiatan</th>
                  <th className="py-3 px-3">Subkegiatan</th>
                  <th className="py-3 px-3">Penanggung Jawab</th>
                  <th className="py-3 px-3 whitespace-nowrap">Ref Renstra/Renja</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs align-top">
                {filteredEntries.map((entry) => {
                  const linkedNode = nodeMap.get(entry.nodeId);
                  const cfg = getLevelConfig(
                    bundle.project.levelConfigs,
                    linkedNode?.level ?? entry.level
                  );
                  return (
                    <tr key={entry.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-3 min-w-[200px]">
                        <div className="flex items-center gap-1.5 mb-1">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: cfg.color }}
                          />
                          <span className="font-mono font-bold text-slate-700">
                            L{cfg.level}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-[11px] text-slate-500">
                            {cfg.outcomeCategory}
                          </span>
                        </div>
                        <p className="font-medium text-slate-900 leading-snug">
                          {linkedNode?.title ?? 'Simpul tidak ditemukan'}
                        </p>
                        {linkedNode && (
                          <button
                            type="button"
                            onClick={() => onJumpToNode(linkedNode.id)}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F2547] hover:underline"
                          >
                            <span>Lihat di Pohon</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-700 min-w-[160px]">
                        {entry.strategicGoal || '-'}
                      </td>
                      <td className="py-3 px-3 text-slate-700 min-w-[160px]">
                        {entry.programName || '-'}
                      </td>
                      <td className="py-3 px-3 text-slate-700 min-w-[160px]">
                        {entry.activityName || '-'}
                      </td>
                      <td className="py-3 px-3 text-slate-700 min-w-[160px]">
                        {entry.subActivityName || '-'}
                      </td>
                      <td className="py-3 px-3 text-slate-700 min-w-[130px]">
                        {entry.responsible}
                      </td>
                      <td className="py-3 px-3 text-[11px] text-slate-500 min-w-[130px]">
                        <div>Renstra: {entry.renstraRef || '-'}</div>
                        <div>Renja: {entry.renjaRef || '-'}</div>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEdit(entry)}
                          className="p-1.5 text-slate-600 hover:text-[#0F2547] rounded"
                          title="Edit"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(entry)}
                          className="p-1.5 text-slate-600 hover:text-red-600 rounded"
                          title="Hapus"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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
        </>
      )}

      {/* Phase 2 Renstra / Renja Structure Readiness Note */}
      <div className="bg-slate-100 border border-slate-200 rounded-xl p-5 flex items-start gap-3">
        <FileSpreadsheet className="w-5 h-5 text-[#0F2547] shrink-0 mt-0.5" />
        <div className="text-xs text-slate-700 leading-relaxed space-y-1">
          <p className="font-semibold text-slate-900">
            Kesiapan Pemetaan Dokumen Renstra & Renja (Fase Berikutnya)
          </p>
          <p>
            Pada tahap pertama ini, data cascading diisi secara manual dengan referensi Renstra dan Renja tercatat di setiap baris. Struktur skema <span className="font-mono">CascadingEntry</span> telah dipisahkan agar pada fase selanjutnya dapat terhubung langsung dengan ekstraksi tabel PDF/DOCX/XLSX serta Rencana Aksi.
          </p>
        </div>
      </div>

      {/* Add / Edit Cascading Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editing ? 'Edit Entri Cascading' : 'Tambah Entri Cascading'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Simpul Pohon Kinerja Terkait
                </label>
                <select
                  required
                  value={nodeId}
                  onChange={(e) => {
                    setNodeId(e.target.value);
                    const found = nodeMap.get(e.target.value);
                    if (found && !responsible) setResponsible(found.responsible);
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                >
                  {bundle.nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      L{n.level} — {n.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Sasaran Strategis
                </label>
                <input
                  type="text"
                  required
                  value={strategicGoal}
                  onChange={(e) => setStrategicGoal(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Program
                  </label>
                  <input
                    type="text"
                    value={programName}
                    onChange={(e) => setProgramName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Kegiatan
                  </label>
                  <input
                    type="text"
                    value={activityName}
                    onChange={(e) => setActivityName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Subkegiatan
                  </label>
                  <input
                    type="text"
                    value={subActivityName}
                    onChange={(e) => setSubActivityName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Penanggung Jawab
                  </label>
                  <input
                    type="text"
                    required
                    value={responsible}
                    onChange={(e) => setResponsible(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Referensi Renstra
                  </label>
                  <input
                    type="text"
                    value={renstraRef}
                    onChange={(e) => setRenstraRef(e.target.value)}
                    placeholder="Contoh: Bab VI Hal. 42"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Referensi Renja
                  </label>
                  <input
                    type="text"
                    value={renjaRef}
                    onChange={(e) => setRenjaRef(e.target.value)}
                    placeholder="Contoh: Sheet Matriks Renja 2025"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Catatan</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg"
                >
                  Simpan Entri
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={deleteTarget !== null}
        title="Hapus Entri Cascading?"
        description={`Penjabaran untuk "${deleteTarget?.programName || deleteTarget?.strategicGoal || ''}" akan dihapus.`}
        confirmLabel="Hapus"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteCascading(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
