import { useEffect, useMemo, useState } from 'react';
import { Copy, Plus, Save, Trash2, X } from 'lucide-react';
import {
  AnnualTarget,
  DocumentReference,
  Indicator,
  LevelConfig,
  PerformanceLevelNumber,
  PerformanceNode,
  ResponsiblePerson,
  VerificationStatus,
} from '../../types/models';

interface NodeDetailPanelProps {
  node: PerformanceNode;
  levelConfigs: LevelConfig[];
  projectStartYear: number;
  projectEndYear: number;
  indicators: Indicator[];
  targets: AnnualTarget[];
  responsibles: ResponsiblePerson[];
  sourceDocuments: DocumentReference[];
  onClose: () => void;
  onSaveDetail: (payload: {
    node: PerformanceNode;
    updatedPrimaryIndicator?: Indicator;
    newIndicator?: Indicator;
    nodeTargets: AnnualTarget[];
  }) => Promise<void>;
  onDuplicateNode: (nodeId: string) => void;
  onRequestDeleteNode: (node: PerformanceNode) => void;
}

const VERIFICATION_OPTIONS: Array<{ value: VerificationStatus; label: string }> = [
  { value: 'draft', label: 'Draft' },
  { value: 'perlu_pemeriksaan', label: 'Perlu Pemeriksaan' },
  { value: 'terverifikasi', label: 'Terverifikasi' },
  { value: 'revisi', label: 'Perlu Revisi' },
];

const UNIT_SUGGESTIONS = [
  '%',
  'Indeks',
  'Skor',
  'Ton',
  'Orang',
  'Unit',
  'Dokumen',
  'Kegiatan',
  'Kelompok',
  'Lokasi',
  'Rupiah',
  'Jam',
];

export function NodeDetailPanel({
  node,
  levelConfigs,
  projectStartYear,
  projectEndYear,
  indicators,
  targets,
  responsibles,
  sourceDocuments,
  onClose,
  onSaveDetail,
  onDuplicateNode,
  onRequestDeleteNode,
}: NodeDetailPanelProps) {
  const [title, setTitle] = useState(node.title);
  const [level, setLevel] = useState<PerformanceLevelNumber>(node.level);
  const [levelType, setLevelType] = useState(node.levelType);
  const [description, setDescription] = useState(node.description);
  const [responsible, setResponsible] = useState(node.responsible);
  const [analysisNotes, setAnalysisNotes] = useState(node.analysisNotes);
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus>(
    node.verificationStatus
  );
  const [nomenclatureName, setNomenclatureName] = useState(
    node.nomenclatureName ?? ''
  );

  // Source document reference
  const firstRef = node.sourceReferences[0];
  const [docTitle, setDocTitle] = useState(firstRef?.documentTitle ?? '');
  const [docPage, setDocPage] = useState(firstRef?.pageOrSheet ?? '');
  const [selectedDocId, setSelectedDocId] = useState(firstRef?.documentId ?? '');

  // Indicator state (either link existing or create new)
  const [selectedIndicatorId, setSelectedIndicatorId] = useState<string>(
    node.indicatorIds[0] ?? ''
  );
  const [creatingNewInd, setCreatingNewInd] = useState(false);

  const activeIndicator = useMemo(
    () => indicators.find((i) => i.id === selectedIndicatorId) ?? null,
    [indicators, selectedIndicatorId]
  );

  const [indName, setIndName] = useState('');
  const [indDef, setIndDef] = useState('');
  const [indFormula, setIndFormula] = useState('');
  const [indUnit, setIndUnit] = useState('');
  const [indBaseline, setIndBaseline] = useState('');
  const [indDataSource, setIndDataSource] = useState('');
  const [indType, setIndType] = useState<Indicator['indicatorType']>('IKK');

  // Annual Targets table state
  const years = useMemo(() => {
    const arr: number[] = [];
    for (let y = projectStartYear; y <= projectEndYear; y++) arr.push(y);
    return arr;
  }, [projectStartYear, projectEndYear]);

  const [targetRows, setTargetRows] = useState<
    Record<number, { value: string; unit: string }>
  >({});
  const [linkedIndicatorIds, setLinkedIndicatorIds] = useState<string[]>(node.indicatorIds);
  const [extraIndPick, setExtraIndPick] = useState<string>('');
  const [crossCutNotes, setCrossCutNotes] = useState<string[]>(
    node.externalCrossCuttingNotes ?? []
  );
  const [newCrossCutInput, setNewCrossCutInput] = useState('');
  const [saving, setSaving] = useState(false);

  // Sync local form whenever clicked node changes
  useEffect(() => {
    setTitle(node.title);
    setLevel(node.level);
    setLevelType(node.levelType);
    setDescription(node.description);
    setResponsible(node.responsible);
    setAnalysisNotes(node.analysisNotes);
    setVerificationStatus(node.verificationStatus);
    setNomenclatureName(node.nomenclatureName ?? '');

    const ref0 = node.sourceReferences[0];
    setDocTitle(ref0?.documentTitle ?? '');
    setDocPage(ref0?.pageOrSheet ?? '');
    setSelectedDocId(ref0?.documentId ?? '');

    const firstIndId = node.indicatorIds[0] ?? '';
    setSelectedIndicatorId(firstIndId);
    setLinkedIndicatorIds(node.indicatorIds);
    setExtraIndPick('');
    setCrossCutNotes(node.externalCrossCuttingNotes ?? []);
    setNewCrossCutInput('');
    setCreatingNewInd(false);
  }, [node]);

  // Sync indicator fields when selectedIndicatorId changes
  useEffect(() => {
    if (creatingNewInd) {
      setIndName('');
      setIndDef('');
      setIndFormula('');
      setIndUnit('');
      setIndBaseline('');
      setIndDataSource('');
      setIndType(level === 1 ? 'IKU' : level === 5 ? 'Indikator Output' : 'IKK');
      return;
    }
    if (activeIndicator) {
      setIndName(activeIndicator.name);
      setIndDef(activeIndicator.operationalDefinition);
      setIndFormula(activeIndicator.formula);
      setIndUnit(activeIndicator.unit);
      setIndBaseline(activeIndicator.baseline);
      setIndDataSource(activeIndicator.dataSource);
      setIndType(activeIndicator.indicatorType);
    } else {
      setIndName('');
      setIndDef('');
      setIndFormula('');
      setIndUnit('');
      setIndBaseline('');
      setIndDataSource('');
    }
  }, [activeIndicator, creatingNewInd, level]);

  // Sync annual target rows
  useEffect(() => {
    const map: Record<number, { value: string; unit: string }> = {};
    for (const yr of years) {
      const found = targets.find(
        (t) =>
          t.nodeId === node.id &&
          t.year === yr &&
          (!selectedIndicatorId || t.indicatorId === selectedIndicatorId)
      );
      map[yr] = {
        value: found?.targetValue ?? '',
        unit: found?.unit ?? indUnit ?? '',
      };
    }
    setTargetRows(map);
  }, [node.id, selectedIndicatorId, targets, years, indUnit]);

  const handleLevelChange = (newLevel: PerformanceLevelNumber) => {
    setLevel(newLevel);
    const cfg = levelConfigs.find((c) => c.level === newLevel);
    if (cfg) setLevelType(cfg.outcomeCategory);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const now = new Date().toISOString();
      let finalIndicatorId = selectedIndicatorId;
      let newIndicator: Indicator | undefined;
      let updatedPrimaryIndicator: Indicator | undefined;

      if (creatingNewInd && indName.trim()) {
        finalIndicatorId = `ind-${Date.now()}`;
        newIndicator = {
          id: finalIndicatorId,
          projectId: node.projectId,
          name: indName.trim(),
          operationalDefinition: indDef.trim(),
          formula: indFormula.trim(),
          unit: indUnit.trim() || '-',
          indicatorType: indType,
          dataSource: indDataSource.trim(),
          responsible: responsible.trim(),
          baseline: indBaseline.trim(),
          nodeIds: [node.id],
          createdAt: now,
          updatedAt: now,
        };
      } else if (activeIndicator) {
        const nextNodeIds = activeIndicator.nodeIds.includes(node.id)
          ? activeIndicator.nodeIds
          : [...activeIndicator.nodeIds, node.id];
        updatedPrimaryIndicator = {
          ...activeIndicator,
          name: indName.trim() || activeIndicator.name,
          operationalDefinition: indDef.trim(),
          formula: indFormula.trim(),
          unit: indUnit.trim() || activeIndicator.unit,
          baseline: indBaseline.trim(),
          dataSource: indDataSource.trim(),
          responsible: responsible.trim() || activeIndicator.responsible,
          nodeIds: nextNodeIds,
          updatedAt: now,
        };
      }

      const baseList = linkedIndicatorIds.filter((id) => id !== finalIndicatorId);
      const nextIndicatorIds = finalIndicatorId
        ? [finalIndicatorId, ...baseList]
        : baseList;

      const nodeTargets: AnnualTarget[] = years
        .filter((yr) => (targetRows[yr]?.value ?? '').trim() !== '')
        .map((yr) => ({
          id: `t-${node.id}-${yr}`,
          projectId: node.projectId,
          indicatorId: finalIndicatorId || 'unlinked',
          nodeId: node.id,
          year: yr,
          targetValue: targetRows[yr].value.trim(),
          unit: targetRows[yr].unit.trim() || indUnit.trim() || '-',
          createdAt: now,
          updatedAt: now,
        }));

      const nextSourceRefs = docTitle.trim()
        ? [
            {
              documentId: selectedDocId || undefined,
              documentTitle: docTitle.trim(),
              pageOrSheet: docPage.trim() || '-',
            },
            ...node.sourceReferences.slice(1),
          ]
        : [];

      const updatedNode: PerformanceNode = {
        ...node,
        title: title.trim() || node.title,
        level,
        levelType: levelType.trim(),
        description: description.trim(),
        responsible: responsible.trim(),
        indicatorIds: nextIndicatorIds,
        targetIds: nodeTargets.map((t) => t.id),
        sourceReferences: nextSourceRefs,
        analysisNotes: analysisNotes.trim(),
        verificationStatus,
        externalCrossCuttingNotes: crossCutNotes
          .map((c) => c.trim())
          .filter(Boolean),
        nomenclatureName: nomenclatureName.trim() || undefined,
        updatedAt: now,
      };

      await onSaveDetail({
        node: updatedNode,
        updatedPrimaryIndicator,
        newIndicator,
        nodeTargets,
      });
    } finally {
      setSaving(false);
    }
  };

  const activeCfg = levelConfigs.find((c) => c.level === level);

  return (
    <aside className="w-full md:w-[430px] shrink-0 bg-white border-l border-slate-200 flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50">
        <div className="flex items-center gap-2 min-w-0">
          {activeCfg && (
            <span
              className="w-3 h-3 rounded-sm shrink-0 border border-black/10"
              style={{ backgroundColor: activeCfg.color }}
            />
          )}
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 truncate">
              Detail Simpul Kinerja
            </h3>
            <p className="text-[11px] text-slate-500 font-mono truncate">
              Level {level} · {levelType}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onDuplicateNode(node.id)}
            className="p-1.5 text-slate-600 hover:text-[#0F2547] hover:bg-slate-200/70 rounded"
            title="Duplikasi simpul"
          >
            <Copy className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onRequestDeleteNode(node)}
            className="p-1.5 text-slate-600 hover:text-red-600 hover:bg-red-50 rounded"
            title="Hapus simpul"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded"
            aria-label="Tutup panel detail"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Form Body */}
      <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            Nama / Rumusan Hasil Kinerja
          </label>
          <textarea
            rows={2}
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Level Kinerja
            </label>
            <select
              value={level}
              onChange={(e) =>
                handleLevelChange(Number(e.target.value) as PerformanceLevelNumber)
              }
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
            >
              {levelConfigs.map((cfg) => (
                <option key={cfg.level} value={cfg.level}>
                  Level {cfg.level} — {cfg.outcomeCategory}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Jenis Outcome / Output
            </label>
            <input
              type="text"
              value={levelType}
              onChange={(e) => setLevelType(e.target.value)}
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
            />
          </div>
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            Deskripsi Kinerja
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Uraikan ruang lingkup perubahan atau keluaran yang dimaksud."
            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Penanggung Jawab
            </label>
            <input
              type="text"
              list="responsible-suggestions"
              value={responsible}
              onChange={(e) => setResponsible(e.target.value)}
              placeholder="Jabatan / Tim Kerja (bebas)"
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
            />
            <datalist id="responsible-suggestions">
              {responsibles.map((r) => (
                <option key={r.id} value={r.positionTitle}>
                  {r.unitName}
                </option>
              ))}
            </datalist>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Status Verifikasi
            </label>
            <select
              value={verificationStatus}
              onChange={(e) =>
                setVerificationStatus(e.target.value as VerificationStatus)
              }
              className="w-full px-2.5 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
            >
              {VERIFICATION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {level >= 3 && (
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {level === 3
                ? 'Nama Program (untuk Output Cascading)'
                : level === 4
                ? 'Nama Kegiatan (untuk Output Cascading)'
                : 'Nama Sub Kegiatan (untuk Output Cascading)'}
            </label>
            <input
              type="text"
              value={nomenclatureName}
              onChange={(e) => setNomenclatureName(e.target.value)}
              placeholder={
                level === 3
                  ? 'Contoh: PROGRAM PENINGKATAN DIVERSIFIKASI PANGAN'
                  : level === 4
                  ? 'Contoh: Pengelolaan dan Keseimbangan Cadangan Pangan'
                  : 'Contoh: Stabilisasi Pasokan dan Harga Pangan'
              }
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
            />
          </div>
        )}

        {/* Indicator Section */}
        <div className="pt-3 border-t border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-bold text-slate-900">Indikator Kinerja & Pengukuran</h4>
            <button
              type="button"
              onClick={() => {
                setCreatingNewInd(!creatingNewInd);
                if (!creatingNewInd) setSelectedIndicatorId('');
              }}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F2547] hover:underline"
            >
              <Plus className="w-3 h-3" />
              <span>{creatingNewInd ? 'Pilih dari Kamus' : 'Buat Indikator Baru'}</span>
            </button>
          </div>

          {!creatingNewInd && (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Pilih Indikator dari Kamus
              </label>
              <select
                value={selectedIndicatorId}
                onChange={(e) => setSelectedIndicatorId(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
              >
                <option value="">-- Belum dipilih --</option>
                {indicators.map((ind) => (
                  <option key={ind.id} value={ind.id}>
                    {ind.name} ({ind.unit})
                  </option>
                ))}
              </select>
            </div>
          )}

          {(creatingNewInd || activeIndicator) && (
            <div className="space-y-2.5 bg-slate-50 p-3 rounded-lg border border-slate-200">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Indikator Kinerja
                </label>
                <input
                  type="text"
                  value={indName}
                  onChange={(e) => setIndName(e.target.value)}
                  placeholder="Rumusan indikator kinerja..."
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Satuan (Fleksibel)
                  </label>
                  <input
                    type="text"
                    list="unit-suggestions"
                    value={indUnit}
                    onChange={(e) => setIndUnit(e.target.value)}
                    placeholder="Ton, %, Skor, Unit..."
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                  />
                  <datalist id="unit-suggestions">
                    {UNIT_SUGGESTIONS.map((u) => (
                      <option key={u} value={u} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Baseline
                  </label>
                  <input
                    type="text"
                    value={indBaseline}
                    onChange={(e) => setIndBaseline(e.target.value)}
                    placeholder="Nilai awal"
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Jenis
                  </label>
                  <select
                    value={indType}
                    onChange={(e) =>
                      setIndType(e.target.value as Indicator['indicatorType'])
                    }
                    className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="IKU">IKU</option>
                    <option value="IKK">IKK</option>
                    <option value="Indikator Output">Output</option>
                    <option value="Indikator Proses">Proses</option>
                    <option value="Lainnya">Lainnya</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Definisi Operasional
                </label>
                <textarea
                  rows={2}
                  value={indDef}
                  onChange={(e) => setIndDef(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Formula Pengukuran
                </label>
                <input
                  type="text"
                  value={indFormula}
                  onChange={(e) => setIndFormula(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Sumber Data
                </label>
                <input
                  type="text"
                  value={indDataSource}
                  onChange={(e) => setIndDataSource(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          {/* Multi-Indicator List (for solid poster view matching PDF example) */}
          <div className="space-y-2 pt-1">
            <p className="text-[11px] font-semibold text-slate-600">
              Seluruh Indikator Tertaut ({linkedIndicatorIds.length})
            </p>
            {linkedIndicatorIds.length > 0 && (
              <ul className="space-y-1">
                {linkedIndicatorIds.map((id) => {
                  const found = indicators.find((i) => i.id === id);
                  return (
                    <li
                      key={id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px]"
                    >
                      <span className="truncate text-slate-800">
                        {found ? `${found.name} (${found.unit})` : id}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setLinkedIndicatorIds((prev) => prev.filter((x) => x !== id))
                        }
                        className="text-slate-400 hover:text-red-600 shrink-0"
                        title="Lepas tautan indikator"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="flex items-center gap-1.5">
              <select
                value={extraIndPick}
                onChange={(e) => setExtraIndPick(e.target.value)}
                className="flex-1 px-2 py-1.5 text-[11px] border border-slate-300 rounded-lg bg-white"
              >
                <option value="">+ Tautkan indikator tambahan dari kamus...</option>
                {indicators
                  .filter((i) => !linkedIndicatorIds.includes(i.id))
                  .map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.unit})
                    </option>
                  ))}
              </select>
              <button
                type="button"
                disabled={!extraIndPick}
                onClick={() => {
                  if (!extraIndPick) return;
                  setLinkedIndicatorIds((prev) =>
                    prev.includes(extraIndPick) ? prev : [...prev, extraIndPick]
                  );
                  if (!selectedIndicatorId) setSelectedIndicatorId(extraIndPick);
                  setExtraIndPick('');
                }}
                className="px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2547] bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-40"
              >
                Tautkan
              </button>
            </div>
          </div>
        </div>

        {/* Annual Targets Table */}
        <div className="pt-3 border-t border-slate-200 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-slate-900">
              Target Kinerja Tahunan ({projectStartYear}–{projectEndYear})
            </h4>
            <span className="text-[11px] text-slate-500">Satuan fleksibel per baris</span>
          </div>
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
                  <th className="py-1.5 px-2.5 font-semibold">Tahun</th>
                  <th className="py-1.5 px-2.5 font-semibold">Target</th>
                  <th className="py-1.5 px-2.5 font-semibold">Satuan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {years.map((yr) => (
                  <tr key={yr}>
                    <td className="py-1.5 px-2.5 font-mono tabular-nums font-semibold text-slate-700">
                      {yr}
                    </td>
                    <td className="py-1 px-2">
                      <input
                        type="text"
                        value={targetRows[yr]?.value ?? ''}
                        onChange={(e) =>
                          setTargetRows((prev) => ({
                            ...prev,
                            [yr]: {
                              value: e.target.value,
                              unit: prev[yr]?.unit ?? indUnit,
                            },
                          }))
                        }
                        placeholder="Nilai"
                        className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                      />
                    </td>
                    <td className="py-1 px-2">
                      <input
                        type="text"
                        value={targetRows[yr]?.unit ?? indUnit}
                        onChange={(e) =>
                          setTargetRows((prev) => ({
                            ...prev,
                            [yr]: {
                              value: prev[yr]?.value ?? '',
                              unit: e.target.value,
                            },
                          }))
                        }
                        placeholder="Satuan"
                        className="w-full px-2 py-1 border border-slate-200 rounded"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Source Document & Analysis Notes */}
        <div className="pt-3 border-t border-slate-200 space-y-3">
          <h4 className="font-bold text-slate-900">Dokumen Sumber & Catatan</h4>

          {sourceDocuments.length > 0 && (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Pilih dari Dokumen Proyek
              </label>
              <select
                value={selectedDocId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedDocId(id);
                  const found = sourceDocuments.find((d) => d.id === id);
                  if (found) setDocTitle(found.title);
                }}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
              >
                <option value="">-- Ketik manual di bawah --</option>
                {sourceDocuments.map((d) => (
                  <option key={d.id} value={d.id}>
                    [{d.docType}] {d.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Dokumen Sumber
              </label>
              <input
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="Nama Renstra / Renja / IKU"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Halaman / Sheet
              </label>
              <input
                type="text"
                value={docPage}
                onChange={(e) => setDocPage(e.target.value)}
                placeholder="Hal. / Sheet"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {node.sourceReferences.length > 1 && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1">
              <p className="text-[10px] font-semibold text-slate-500">
                Referensi Tambahan Tertaut ({node.sourceReferences.length - 1})
              </p>
              {node.sourceReferences.slice(1).map((refItem, idx) => (
                <div key={idx} className="text-[11px] text-slate-700">
                  {refItem.documentTitle} · <span className="font-mono">{refItem.pageOrSheet}</span>
                </div>
              ))}
            </div>
          )}

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Catatan Cross Cut Mitra Eksternal (Opsional)
            </label>
            <p className="text-[11px] text-slate-500 mb-1.5">
              Ditampilkan sebagai kotak Cross Cut di bawah simpul (mis. BULOG, BAPANAS, Dinas terkait, Kelurahan).
            </p>
            {crossCutNotes.length > 0 && (
              <ul className="space-y-1 mb-2">
                {crossCutNotes.map((cc, idx) => (
                  <li
                    key={idx}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px]"
                  >
                    <span className="text-slate-800">{cc}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setCrossCutNotes((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-slate-400 hover:text-red-600 shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newCrossCutInput}
                onChange={(e) => setNewCrossCutInput(e.target.value)}
                placeholder="Contoh: BULOG : Terkait pemeliharaan cadangan pangan"
                className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg text-[11px]"
              />
              <button
                type="button"
                disabled={!newCrossCutInput.trim()}
                onClick={() => {
                  if (!newCrossCutInput.trim()) return;
                  setCrossCutNotes((prev) => [...prev, newCrossCutInput.trim()]);
                  setNewCrossCutInput('');
                }}
                className="px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2547] bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-40"
              >
                Tambah
              </button>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Catatan Analisis
            </label>
            <textarea
              rows={2}
              value={analysisNotes}
              onChange={(e) => setAnalysisNotes(e.target.value)}
              placeholder="Catatan verifikasi, asumsi logis, atau konteks lintas bidang..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        {/* Sticky Footer Save */}
        <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Tutup
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Menyimpan...' : 'Terapkan ke Pohon'}</span>
          </button>
        </div>
      </form>
    </aside>
  );
}
