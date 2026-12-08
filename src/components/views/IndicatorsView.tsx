import { useMemo, useState } from 'react';
import { Edit3, ExternalLink, Plus, Search, Trash2, X } from 'lucide-react';
import { Indicator, ProjectBundle } from '../../types/models';
import { ConfirmModal } from '../common/ConfirmModal';

interface IndicatorsViewProps {
  bundle: ProjectBundle | null;
  onUpsertIndicator: (indicator: Indicator) => Promise<void>;
  onDeleteIndicator: (indicatorId: string) => Promise<void>;
  onJumpToNode: (nodeId: string) => void;
}

export function IndicatorsView({
  bundle,
  onUpsertIndicator,
  onDeleteIndicator,
  onJumpToNode,
}: IndicatorsViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Indicator | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Indicator | null>(null);

  // Form states
  const [name, setName] = useState('');
  const [operationalDefinition, setOperationalDefinition] = useState('');
  const [formula, setFormula] = useState('');
  const [unit, setUnit] = useState('');
  const [indicatorType, setIndicatorType] =
    useState<Indicator['indicatorType']>('IKK');
  const [dataSource, setDataSource] = useState('');
  const [responsible, setResponsible] = useState('');
  const [baseline, setBaseline] = useState('');
  const [nodeIds, setNodeIds] = useState<string[]>([]);

  const nodeMap = useMemo(
    () => new Map((bundle?.nodes ?? []).map((n) => [n.id, n])),
    [bundle?.nodes]
  );

  const filteredIndicators = useMemo(() => {
    if (!bundle) return [];
    const q = search.trim().toLowerCase();
    return bundle.indicators.filter((ind) => {
      if (typeFilter !== 'all' && ind.indicatorType !== typeFilter) return false;
      if (!q) return true;
      return (
        ind.name.toLowerCase().includes(q) ||
        ind.unit.toLowerCase().includes(q) ||
        ind.responsible.toLowerCase().includes(q) ||
        ind.dataSource.toLowerCase().includes(q)
      );
    });
  }, [bundle, search, typeFilter]);

  if (!bundle) {
    return (
      <div className="p-10 text-center max-w-lg mx-auto mt-10 bg-white border border-slate-200 rounded-xl">
        <p className="text-base font-bold text-slate-900">Belum ada proyek aktif</p>
        <p className="text-xs text-slate-500 mt-1">
          Pilih atau buat proyek terlebih dahulu untuk mengelola Kamus Indikator.
        </p>
      </div>
    );
  }

  const openCreate = () => {
    setEditing(null);
    setName('');
    setOperationalDefinition('');
    setFormula('');
    setUnit('');
    setIndicatorType('IKK');
    setDataSource('');
    setResponsible('');
    setBaseline('');
    setNodeIds([]);
    setModalOpen(true);
  };

  const openEdit = (ind: Indicator) => {
    setEditing(ind);
    setName(ind.name);
    setOperationalDefinition(ind.operationalDefinition);
    setFormula(ind.formula);
    setUnit(ind.unit);
    setIndicatorType(ind.indicatorType);
    setDataSource(ind.dataSource);
    setResponsible(ind.responsible);
    setBaseline(ind.baseline);
    setNodeIds(ind.nodeIds);
    setModalOpen(true);
  };

  const toggleNodeLink = (id: string) => {
    setNodeIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const now = new Date().toISOString();
    await onUpsertIndicator({
      id: editing?.id ?? `ind-${Date.now()}`,
      projectId: bundle.project.id,
      name: name.trim(),
      operationalDefinition: operationalDefinition.trim(),
      formula: formula.trim(),
      unit: unit.trim() || '-',
      indicatorType,
      dataSource: dataSource.trim(),
      responsible: responsible.trim(),
      baseline: baseline.trim(),
      nodeIds,
      createdAt: editing?.createdAt ?? now,
      updatedAt: now,
    });
    setModalOpen(false);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Kamus Indikator Kinerja</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Kelola definisi operasional, formula pengukuran, satuan fleksibel (tidak dikunci ke persen), sumber data, dan keterkaitan dengan simpul pohon.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Indikator</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama indikator, satuan, atau sumber data..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['all', 'IKU', 'IKK', 'Indikator Output', 'Indikator Proses'] as const).map(
            (type) => (
              <button
                key={type}
                type="button"
                onClick={() => setTypeFilter(type)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                  typeFilter === type
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {type === 'all' ? 'Semua Jenis' : type}
              </button>
            )
          )}
        </div>
      </div>

      {/* Indicators Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredIndicators.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-slate-800">
              Belum ada indikator sesuai filter
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Tambahkan indikator baru ke kamus dan tautkan ke simpul pohon kinerja.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-4">Nama Indikator & Definisi</th>
                  <th className="py-3 px-3">Formula</th>
                  <th className="py-3 px-3 whitespace-nowrap">Satuan / Jenis</th>
                  <th className="py-3 px-3 whitespace-nowrap">Baseline</th>
                  <th className="py-3 px-3">Sumber Data & PJ</th>
                  <th className="py-3 px-3">Simpul Terkait</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs align-top">
                {filteredIndicators.map((ind) => (
                  <tr key={ind.id} className="hover:bg-slate-50/80">
                    <td className="py-3.5 px-4 max-w-xs">
                      <p className="font-semibold text-slate-900">{ind.name}</p>
                      <p className="text-slate-600 mt-1 leading-relaxed">
                        {ind.operationalDefinition || '-'}
                      </p>
                    </td>
                    <td className="py-3.5 px-3 max-w-[200px] text-slate-700">
                      {ind.formula || '-'}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <div className="font-mono font-semibold text-slate-900">
                        {ind.unit}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {ind.indicatorType}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                      {ind.baseline || '-'}
                    </td>
                    <td className="py-3.5 px-3 max-w-[190px] text-slate-700">
                      <div>{ind.dataSource || '-'}</div>
                      <div className="text-[11px] text-slate-500 mt-1">
                        PJ: {ind.responsible || '-'}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 min-w-[180px]">
                      {ind.nodeIds.length === 0 ? (
                        <span className="text-slate-400 italic">Belum ditautkan</span>
                      ) : (
                        <div className="space-y-1">
                          {ind.nodeIds.map((nid) => {
                            const n = nodeMap.get(nid);
                            if (!n) return null;
                            return (
                              <button
                                key={nid}
                                type="button"
                                onClick={() => onJumpToNode(nid)}
                                className="flex items-start gap-1 text-left text-[11px] text-[#0F2547] hover:underline"
                              >
                                <ExternalLink className="w-3 h-3 shrink-0 mt-0.5" />
                                <span className="line-clamp-2">
                                  L{n.level}: {n.title}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(ind)}
                        className="p-1.5 text-slate-600 hover:text-[#0F2547] rounded"
                        title="Edit indikator"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(ind)}
                        className="p-1.5 text-slate-600 hover:text-red-600 rounded"
                        title="Hapus indikator"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Indicator Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editing ? 'Edit Indikator Kinerja' : 'Tambah Indikator ke Kamus'}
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
                  Nama Indikator <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Satuan (Fleksibel) <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder="%, Skor, Ton, Unit, Orang..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Jenis Indikator
                  </label>
                  <select
                    value={indicatorType}
                    onChange={(e) =>
                      setIndicatorType(e.target.value as Indicator['indicatorType'])
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="IKU">IKU</option>
                    <option value="IKK">IKK</option>
                    <option value="Indikator Output">Indikator Output</option>
                    <option value="Indikator Proses">Indikator Proses</option>
                    <option value="Lainnya">Lainnya</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Baseline
                  </label>
                  <input
                    type="text"
                    value={baseline}
                    onChange={(e) => setBaseline(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Definisi Operasional
                </label>
                <textarea
                  rows={2}
                  value={operationalDefinition}
                  onChange={(e) => setOperationalDefinition(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Formula Pengukuran
                </label>
                <input
                  type="text"
                  value={formula}
                  onChange={(e) => setFormula(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Sumber Data
                  </label>
                  <input
                    type="text"
                    value={dataSource}
                    onChange={(e) => setDataSource(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Penanggung Jawab
                  </label>
                  <input
                    type="text"
                    value={responsible}
                    onChange={(e) => setResponsible(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Keterkaitan dengan Simpul Pohon Kinerja
                </label>
                <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {bundle.nodes.length === 0 ? (
                    <p className="p-3 text-slate-500">Belum ada simpul pada proyek ini.</p>
                  ) : (
                    bundle.nodes.map((n) => (
                      <label
                        key={n.id}
                        className="flex items-start gap-2.5 p-2.5 hover:bg-slate-50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={nodeIds.includes(n.id)}
                          onChange={() => toggleNodeLink(n.id)}
                          className="mt-0.5 rounded border-slate-300"
                        />
                        <span>
                          <span className="font-mono font-bold text-slate-700">
                            L{n.level}
                          </span>{' '}
                          — {n.title}
                        </span>
                      </label>
                    ))
                  )}
                </div>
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
                  Simpan Indikator
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={deleteTarget !== null}
        title="Hapus Indikator?"
        description={`Indikator "${deleteTarget?.name ?? ''}" akan dihapus dari Kamus Indikator dan dilepaskan dari simpul terkait.`}
        confirmLabel="Hapus"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteIndicator(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
