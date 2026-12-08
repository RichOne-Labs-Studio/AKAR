import {
  CheckCircle2,
  GitBranch,
  Plus,
  RefreshCw,
  Sparkles,
  Wand2,
  XCircle,
} from 'lucide-react';
import { getLevelConfig } from '../../constants/defaultLevels';
import {
  DraftItemDecision,
  GeneratedDraftIndicator,
  GeneratedDraftNode,
  GeneratedDraftRelation,
  IndicatorOriginStatus,
  LevelConfig,
  PerformanceLevelNumber,
  RelationType,
} from '../../types/models';
import { MISSING_VALUE_TOKEN } from '../../utils/treeGeneratorValidator';

interface DraftInspectorPanelProps {
  selectedNode: GeneratedDraftNode | null;
  selectedRelation: GeneratedDraftRelation | null;
  allDraftNodes: GeneratedDraftNode[];
  levelConfigs: LevelConfig[];
  busyAction: boolean;
  onUpdateNode: (nodeId: string, updater: (node: GeneratedDraftNode) => GeneratedDraftNode) => void;
  onUpdateRelation: (
    relationId: string,
    updater: (rel: GeneratedDraftRelation) => GeneratedDraftRelation
  ) => void;
  onRequestAlternatives: (node: GeneratedDraftNode) => void;
  onRequestRefineNode: (node: GeneratedDraftNode) => void;
  onRequestGenerateBranch: (node: GeneratedDraftNode) => void;
  onRequestRegenerateBranch: (node: GeneratedDraftNode) => void;
}

const ORIGIN_LABELS: Record<IndicatorOriginStatus, { text: string; tone: string }> = {
  resmi_dokumen: {
    text: 'Resmi Dokumen',
    tone: 'text-emerald-800 bg-emerald-50 border-emerald-200',
  },
  rekomendasi_ai: {
    text: 'Rekomendasi AI',
    tone: 'text-sky-800 bg-sky-50 border-sky-200',
  },
  belum_tersedia: {
    text: 'Belum Tersedia',
    tone: 'text-amber-800 bg-amber-50 border-amber-200',
  },
};

const RELATION_LABELS: Record<RelationType, string> = {
  hierarchical: 'Hierarkis (Induk–Anak)',
  contribution: 'Kontribusi Hasil',
  prerequisite: 'Prasyarat Keberhasilan',
  crosscutting: 'Lintas Bidang (Crosscutting)',
  supporting: 'Pendukung',
};

export function DraftInspectorPanel({
  selectedNode,
  selectedRelation,
  allDraftNodes,
  levelConfigs,
  busyAction,
  onUpdateNode,
  onUpdateRelation,
  onRequestAlternatives,
  onRequestRefineNode,
  onRequestGenerateBranch,
  onRequestRegenerateBranch,
}: DraftInspectorPanelProps) {
  if (!selectedNode && !selectedRelation) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-5 text-xs text-slate-600 flex flex-col items-center justify-center text-center min-h-[320px]">
        <Sparkles className="w-7 h-7 text-slate-300 mb-2" />
        <p className="font-semibold text-slate-800 text-sm">
          Pilih Simpul atau Garis Relasi pada Pratinjau
        </p>
        <p className="mt-1 max-w-xs leading-relaxed">
          Klik simpul kinerja atau label relasi di kanvas untuk meninjau dasar pemikiran,
          indikator resmi vs usulan AI, menyunting rumusan, atau menerima/menolak per item.
        </p>
      </div>
    );
  }

  if (selectedRelation && !selectedNode) {
    const srcTitle =
      allDraftNodes.find((n) => n.id === selectedRelation.sourceNodeId)?.title ??
      selectedRelation.sourceNodeId;
    const tgtTitle =
      allDraftNodes.find((n) => n.id === selectedRelation.targetNodeId)?.title ??
      selectedRelation.targetNodeId;

    return (
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-slate-900">Inspektor Relasi Kinerja</p>
            <p className="text-[11px] text-slate-500 font-mono">
              Keyakinan {selectedRelation.confidence ?? 72}%
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {(['diterima', 'ditolak'] as DraftItemDecision[]).map((dec) => (
              <button
                key={dec}
                type="button"
                onClick={() =>
                  onUpdateRelation(selectedRelation.id, (r) => ({ ...r, draftDecision: dec }))
                }
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border whitespace-nowrap ${
                  selectedRelation.draftDecision === dec
                    ? dec === 'diterima'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-red-600 text-white border-red-600'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {dec === 'diterima' ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : (
                  <XCircle className="w-3 h-3" />
                )}
                <span>{dec === 'diterima' ? 'Terima' : 'Tolak'}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="p-4 space-y-3 text-xs overflow-y-auto max-h-[600px]">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
            <p className="text-[11px] text-slate-500">Dari Simpul (Kontributor / Induk):</p>
            <p className="font-semibold text-slate-900">{srcTitle}</p>
            <p className="text-[11px] text-slate-500 pt-1">Menuju Simpul:</p>
            <p className="font-semibold text-slate-900">{tgtTitle}</p>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Jenis Hubungan
            </label>
            <select
              value={selectedRelation.relationType}
              onChange={(e) =>
                onUpdateRelation(selectedRelation.id, (r) => ({
                  ...r,
                  relationType: e.target.value as RelationType,
                }))
              }
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {(Object.keys(RELATION_LABELS) as RelationType[]).map((rt) => (
                <option key={rt} value={rt}>
                  {RELATION_LABELS[rt]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Penjelasan Kontribusi
            </label>
            <textarea
              rows={2}
              value={selectedRelation.explanation}
              onChange={(e) =>
                onUpdateRelation(selectedRelation.id, (r) => ({
                  ...r,
                  explanation: e.target.value,
                }))
              }
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Alasan Logis
            </label>
            <textarea
              rows={2}
              value={selectedRelation.logicalReason ?? ''}
              onChange={(e) =>
                onUpdateRelation(selectedRelation.id, (r) => ({
                  ...r,
                  logicalReason: e.target.value,
                }))
              }
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Bukti / Dasar Rujukan
            </label>
            <p className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 leading-relaxed">
              {selectedRelation.evidence || 'Tidak ditemukan dalam dokumen yang dianalisis'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!selectedNode) return null;

  const lvlCfg = getLevelConfig(levelConfigs, selectedNode.level);

  const handleUpdateIndicator = (
    indId: string,
    patch: Partial<GeneratedDraftIndicator>
  ) => {
    onUpdateNode(selectedNode.id, (node) => ({
      ...node,
      indicatorsDetail: node.indicatorsDetail.map((ind) =>
        ind.id === indId ? { ...ind, ...patch } : ind
      ),
    }));
  };

  const handleAddBlankIndicator = () => {
    const newInd: GeneratedDraftIndicator = {
      id: `ind-man-${Date.now().toString(36)}`,
      name: 'Indikator Kinerja Baru',
      originStatus: 'rekomendasi_ai',
      recommendationReason: 'Ditambahkan manual oleh penyusun OPD saat tinjauan draft.',
      operationalDefinition: 'Lengkapi definisi operasional sesuai standar OPD.',
      formula: 'Lengkapi formula perhitungan.',
      unit: '%',
      indicatorType: selectedNode.level === 5 ? 'Indikator Output' : 'IKK',
      dataSource: 'Data internal OPD',
      baseline: MISSING_VALUE_TOKEN,
      targetsNote: MISSING_VALUE_TOKEN,
      sourceDocumentTitle: 'Input Manual Penyusun',
      sourcePageOrSheet: '-',
    };
    onUpdateNode(selectedNode.id, (node) => ({
      ...node,
      indicatorIds: [...node.indicatorIds, newInd.id],
      indicatorsDetail: [...node.indicatorsDetail, newInd],
    }));
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
      {/* Header */}
      <div
        className="px-4 py-2.5 flex items-center justify-between gap-2"
        style={{ backgroundColor: lvlCfg.color, color: lvlCfg.textColor }}
      >
        <div className="min-w-0">
          <p className="text-[11px] font-bold font-mono tabular-nums">
            LEVEL {selectedNode.level} · {lvlCfg.outcomeCategory}
          </p>
          <p className="text-[11px] opacity-90 truncate">
            Keyakinan AI: {selectedNode.confidence ?? 72}% · Status:{' '}
            {selectedNode.draftDecision === 'diterima'
              ? 'Diterima'
              : selectedNode.draftDecision === 'ditolak'
              ? 'Ditolak'
              : 'Menunggu Tinjauan'}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() =>
              onUpdateNode(selectedNode.id, (n) => ({ ...n, draftDecision: 'diterima' }))
            }
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border whitespace-nowrap ${
              selectedNode.draftDecision === 'diterima'
                ? 'bg-white text-emerald-800 border-white shadow-xs'
                : 'bg-black/15 text-current border-white/30 hover:bg-black/25'
            }`}
          >
            <CheckCircle2 className="w-3 h-3" />
            <span>Terima</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateNode(selectedNode.id, (n) => ({ ...n, draftDecision: 'ditolak' }))
            }
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border whitespace-nowrap ${
              selectedNode.draftDecision === 'ditolak'
                ? 'bg-white text-red-700 border-white shadow-xs'
                : 'bg-black/15 text-current border-white/30 hover:bg-black/25'
            }`}
          >
            <XCircle className="w-3 h-3" />
            <span>Tolak</span>
          </button>
        </div>
      </div>

      {/* Node Body */}
      <div className="p-4 space-y-4 text-xs overflow-y-auto max-h-[680px]">
        {/* Contextual AI Node Actions */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={busyAction}
            onClick={() => onRequestAlternatives(selectedNode)}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2547] bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-45"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Alternatif Rumusan</span>
          </button>
          <button
            type="button"
            disabled={busyAction}
            onClick={() => onRequestRefineNode(selectedNode)}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2547] bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-45"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Perbaiki Rumusan</span>
          </button>
          <button
            type="button"
            disabled={busyAction}
            onClick={() => onRequestGenerateBranch(selectedNode)}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-45"
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>Generate Cabang</span>
          </button>
          <button
            type="button"
            disabled={busyAction}
            onClick={() => onRequestRegenerateBranch(selectedNode)}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 disabled:opacity-45"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Regenerasi Cabang</span>
          </button>
        </div>

        {/* Editable Core Fields */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Level
              </label>
              <select
                value={selectedNode.level}
                onChange={(e) => {
                  const newLvl = Number(e.target.value) as PerformanceLevelNumber;
                  const newCfg = getLevelConfig(levelConfigs, newLvl);
                  onUpdateNode(selectedNode.id, (n) => ({
                    ...n,
                    level: newLvl,
                    levelType: newCfg.outcomeCategory,
                  }));
                }}
                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {levelConfigs.map((cfg) => (
                  <option key={cfg.level} value={cfg.level}>
                    L{cfg.level} · {cfg.outcomeCategory}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Penanggung Jawab / Unit Kerja
              </label>
              <input
                type="text"
                value={selectedNode.responsible}
                onChange={(e) =>
                  onUpdateNode(selectedNode.id, (n) => ({
                    ...n,
                    responsible: e.target.value,
                  }))
                }
                placeholder="Nama jabatan/bidang/subbagian..."
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Rumusan Hasil Kinerja
            </label>
            <textarea
              rows={2}
              value={selectedNode.title}
              onChange={(e) =>
                onUpdateNode(selectedNode.id, (n) => ({ ...n, title: e.target.value }))
              }
              className="w-full px-2.5 py-1.5 text-xs font-semibold text-slate-900 border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Deskripsi
            </label>
            <textarea
              rows={2}
              value={selectedNode.description}
              onChange={(e) =>
                onUpdateNode(selectedNode.id, (n) => ({
                  ...n,
                  description: e.target.value,
                }))
              }
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        {/* Penjelasan Logika Hasil & Dasar Pemikiran */}
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
          <p className="text-[11px] font-bold text-slate-800">
            Rasional &amp; Logika Pencapaian Hasil
          </p>
          <div className="space-y-1.5 text-[11px] text-slate-700 leading-relaxed">
            <p>
              <strong className="text-slate-900">Mengapa diperlukan:</strong>{' '}
              {selectedNode.whyNeeded || '-'}
            </p>
            <p>
              <strong className="text-slate-900">Masalah yang diatasi:</strong>{' '}
              {selectedNode.problemSolved || '-'}
            </p>
            <p>
              <strong className="text-slate-900">Hasil diharapkan:</strong>{' '}
              {selectedNode.expectedResult || '-'}
            </p>
            <p>
              <strong className="text-slate-900">Kontribusi ke atas:</strong>{' '}
              {selectedNode.contributionUpward || '-'}
            </p>
            <p>
              <strong className="text-slate-900">Kontribusi dari bawah:</strong>{' '}
              {selectedNode.contributionDownward || '-'}
            </p>
            <p>
              <strong className="text-slate-900">Dasar pemikiran:</strong>{' '}
              {selectedNode.reasoning || '-'}
            </p>
          </div>
          {selectedNode.sourceReferences.length > 0 && (
            <div className="pt-1.5 border-t border-slate-200 text-[11px] text-slate-600">
              <strong className="text-slate-800">Sumber dokumen:</strong>{' '}
              {selectedNode.sourceReferences
                .map((s) => `${s.documentTitle} (${s.pageOrSheet})`)
                .join('; ')}
            </div>
          )}
        </div>

        {/* Indikator Resmi vs Rekomendasi AI vs Belum Tersedia */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold text-slate-800">
              Indikator Simpul ({selectedNode.indicatorsDetail.length})
            </p>
            <button
              type="button"
              onClick={handleAddBlankIndicator}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#0F2547] border border-slate-300 rounded-md hover:bg-slate-50"
            >
              <Plus className="w-3 h-3" />
              <span>Tambah Indikator</span>
            </button>
          </div>

          {selectedNode.indicatorsDetail.length === 0 ? (
            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
              Belum ada indikator pada simpul ini.
            </p>
          ) : (
            <div className="space-y-2.5">
              {selectedNode.indicatorsDetail.map((ind) => {
                const originMeta = ORIGIN_LABELS[ind.originStatus];
                return (
                  <div
                    key={ind.id}
                    className="p-3 border border-slate-200 rounded-lg bg-white space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${originMeta.tone}`}
                      >
                        {originMeta.text}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">
                        {ind.indicatorType}
                      </span>
                    </div>

                    <input
                      type="text"
                      value={ind.name}
                      onChange={(e) =>
                        handleUpdateIndicator(ind.id, { name: e.target.value })
                      }
                      className="w-full px-2 py-1 text-xs font-semibold text-slate-900 border border-slate-200 rounded"
                    />

                    {ind.originStatus === 'rekomendasi_ai' && ind.recommendationReason && (
                      <p className="text-[11px] text-sky-900 bg-sky-50/70 border border-sky-200 rounded p-2">
                        <strong>Alasan usulan AI:</strong> {ind.recommendationReason}
                      </p>
                    )}

                    <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                      <div>
                        <span className="text-slate-500 block">Satuan</span>
                        <input
                          type="text"
                          value={ind.unit}
                          onChange={(e) =>
                            handleUpdateIndicator(ind.id, { unit: e.target.value })
                          }
                          className="w-full px-1.5 py-1 border border-slate-200 rounded font-mono text-[11px]"
                        />
                      </div>
                      <div>
                        <span className="text-slate-500 block">Baseline</span>
                        <input
                          type="text"
                          value={ind.baseline}
                          onChange={(e) =>
                            handleUpdateIndicator(ind.id, { baseline: e.target.value })
                          }
                          className={`w-full px-1.5 py-1 border rounded font-mono text-[11px] ${
                            ind.baseline === MISSING_VALUE_TOKEN
                              ? 'border-amber-300 bg-amber-50 text-amber-900'
                              : 'border-slate-200'
                          }`}
                        />
                      </div>
                      <div>
                        <span className="text-slate-500 block">Target</span>
                        <input
                          type="text"
                          value={ind.targetsNote}
                          onChange={(e) =>
                            handleUpdateIndicator(ind.id, { targetsNote: e.target.value })
                          }
                          className={`w-full px-1.5 py-1 border rounded font-mono text-[11px] ${
                            ind.targetsNote === MISSING_VALUE_TOKEN
                              ? 'border-amber-300 bg-amber-50 text-amber-900'
                              : 'border-slate-200'
                          }`}
                        />
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-600 space-y-1">
                      <p>
                        <strong>Definisi Operasional:</strong> {ind.operationalDefinition}
                      </p>
                      <p>
                        <strong>Formula:</strong> {ind.formula}
                      </p>
                      <p className="text-slate-500">
                        Sumber: {ind.sourceDocumentTitle} ({ind.sourcePageOrSheet})
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Checklist Verifikasi */}
        {selectedNode.verificationChecklist &&
          selectedNode.verificationChecklist.length > 0 && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
              <p className="text-[11px] font-bold text-slate-800">
                Checklist Verifikasi Penyusun OPD
              </p>
              <ul className="space-y-1 text-[11px] text-slate-700 list-disc pl-4">
                {selectedNode.verificationChecklist.map((chk, idx) => (
                  <li key={idx}>{chk}</li>
                ))}
              </ul>
            </div>
          )}
      </div>
    </div>
  );
}
