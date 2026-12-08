import { useEffect, useState } from 'react';
import { GitMerge, X } from 'lucide-react';
import {
  AiRecommendationItem,
  Indicator,
  PerformanceLevelNumber,
  PerformanceNode,
  ProjectBundle,
} from '../../types/models';

export interface ApplyRecommendationActionPayload {
  recommendation: AiRecommendationItem;
  mode: 'update_node' | 'create_node' | 'update_indicator' | 'create_indicator' | 'add_cascading';
  targetNodeId?: string;
  targetIndicatorId?: string;
  newLevel?: PerformanceLevelNumber;
  newTitle: string;
  newDetail: string;
  unit?: string;
}

interface AiApplyConfirmationModalProps {
  open: boolean;
  recommendation: AiRecommendationItem | null;
  bundle: ProjectBundle;
  onConfirmApply: (payload: ApplyRecommendationActionPayload) => Promise<void>;
  onClose: () => void;
}

export function AiApplyConfirmationModal({
  open,
  recommendation,
  bundle,
  onConfirmApply,
  onClose,
}: AiApplyConfirmationModalProps) {
  const [mode, setMode] = useState<ApplyRecommendationActionPayload['mode']>('update_node');
  const [targetNodeId, setTargetNodeId] = useState<string>('');
  const [targetIndicatorId, setTargetIndicatorId] = useState<string>('');
  const [newLevel, setNewLevel] = useState<PerformanceLevelNumber>(3);
  const [newTitle, setNewTitle] = useState('');
  const [newDetail, setNewDetail] = useState('');
  const [unit, setUnit] = useState('Persen (%)');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!recommendation || !open) return;
    const textValue =
      (recommendation.isUserEdited && recommendation.editedRekomendasi
        ? recommendation.editedRekomendasi
        : recommendation.suggestedValue || recommendation.rekomendasi) ?? '';

    const matchedNode: PerformanceNode | undefined =
      bundle.nodes.find((n) => n.id === recommendation.suggestedTargetId) ?? bundle.nodes[0];
    const matchedInd: Indicator | undefined =
      bundle.indicators.find((i) => i.id === recommendation.suggestedTargetId) ??
      bundle.indicators[0];

    if (recommendation.suggestedTargetType === 'indicator') {
      setMode(matchedInd ? 'update_indicator' : 'create_indicator');
    } else if (recommendation.suggestedTargetType === 'cascading') {
      setMode('add_cascading');
    } else {
      setMode(matchedNode ? 'update_node' : 'create_node');
    }

    setTargetNodeId(matchedNode?.id ?? '');
    setTargetIndicatorId(matchedInd?.id ?? '');
    setNewLevel(matchedNode?.level ?? 3);
    setNewTitle(recommendation.temuan.slice(0, 120));
    setNewDetail(textValue);
  }, [recommendation, open, bundle.nodes, bundle.indicators]);

  if (!open || !recommendation) return null;

  const currentTargetNode = bundle.nodes.find((n) => n.id === targetNodeId);
  const currentTargetIndicator = bundle.indicators.find((i) => i.id === targetIndicatorId);

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await onConfirmApply({
        recommendation,
        mode,
        targetNodeId: targetNodeId || undefined,
        targetIndicatorId: targetIndicatorId || undefined,
        newLevel,
        newTitle: newTitle.trim(),
        newDetail: newDetail.trim(),
        unit: unit.trim(),
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="apply-rec-title"
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <GitMerge className="w-4 h-4 text-[#0F2547] shrink-0" />
            <h3 id="apply-rec-title" className="text-sm font-bold text-slate-900 truncate">
              Konfirmasi Penerapan Rekomendasi AI ke Data Proyek
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-500 hover:text-slate-800 rounded-md"
            aria-label="Tutup dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
            <p className="font-semibold text-slate-900">Temuan &amp; Bukti Pendukung:</p>
            <p className="text-slate-700">{recommendation.temuan}</p>
            <p className="text-slate-500">
              Sumber: {recommendation.referensiDokumen} — “{recommendation.kutipanBukti}”
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Tindakan Penerapan ke Tahap 1
              </label>
              <select
                value={mode}
                onChange={(e) =>
                  setMode(e.target.value as ApplyRecommendationActionPayload['mode'])
                }
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800 bg-white"
              >
                <option value="update_node">Tambah Catatan Analisis pada Simpul Pohon</option>
                <option value="create_node">Buat Simpul Kinerja Baru di Pohon Kinerja</option>
                <option value="update_indicator">Perbarui Definisi/Formula Indikator</option>
                <option value="create_indicator">Tambah Indikator Baru ke Kamus Indikator</option>
                <option value="add_cascading">Tambah Entri Cascading Baru</option>
              </select>
            </div>

            {(mode === 'update_node' || mode === 'add_cascading') && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Simpul Tujuan
                </label>
                <select
                  value={targetNodeId}
                  onChange={(e) => setTargetNodeId(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800 bg-white"
                >
                  {bundle.nodes.length === 0 ? (
                    <option value="">Belum ada simpul</option>
                  ) : (
                    bundle.nodes.map((n) => (
                      <option key={n.id} value={n.id}>
                        Level {n.level} · {n.title}
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            {mode === 'update_indicator' && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Indikator Tujuan
                </label>
                <select
                  value={targetIndicatorId}
                  onChange={(e) => setTargetIndicatorId(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800 bg-white"
                >
                  {bundle.indicators.length === 0 ? (
                    <option value="">Belum ada indikator</option>
                  ) : (
                    bundle.indicators.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.unit})
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            {mode === 'create_node' && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Level Kinerja Baru
                </label>
                <select
                  value={newLevel}
                  onChange={(e) => setNewLevel(Number(e.target.value) as PerformanceLevelNumber)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800 bg-white"
                >
                  {bundle.project.levelConfigs.map((lvl) => (
                    <option key={lvl.level} value={lvl.level}>
                      Level {lvl.level} — {lvl.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {mode === 'create_indicator' && (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Satuan Fleksibel</label>
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800"
                />
              </div>
            )}
          </div>

          <div className="space-y-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Judul / Rumusan yang Akan Diterapkan
              </label>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Isi Penjelasan / Definisi / Catatan yang Akan Disimpan
              </label>
              <textarea
                rows={4}
                value={newDetail}
                onChange={(e) => setNewDetail(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800"
              />
            </div>
          </div>

          {/* Diff summary */}
          <div className="p-3.5 border border-amber-200 bg-amber-50/70 rounded-lg space-y-1.5">
            <p className="font-semibold text-amber-900">Pratinjau Dampak Perubahan Data Resmi:</p>
            {mode === 'update_node' && currentTargetNode && (
              <p className="text-amber-900">
                Simpul <strong>{currentTargetNode.title}</strong> akan mendapatkan tambahan catatan
                analisis serta referensi dokumen <strong>{recommendation.referensiDokumen}</strong>.
              </p>
            )}
            {mode === 'update_indicator' && currentTargetIndicator && (
              <p className="text-amber-900">
                Indikator <strong>{currentTargetIndicator.name}</strong> akan diperbarui definisi
                operasionalnya sesuai teks di atas.
              </p>
            )}
            {(mode === 'create_node' || mode === 'create_indicator' || mode === 'add_cascading') && (
              <p className="text-amber-900">
                Entri baru akan ditambahkan dengan status verifikasi <em>Perlu Pemeriksaan</em> agar
                mudah ditinjau ulang di editor.
              </p>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={submitting || !newTitle.trim()}
            onClick={handleConfirm}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0F2547] rounded-lg hover:bg-[#193766] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {submitting ? 'Menerapkan...' : 'Konfirmasi & Terapkan Perubahan'}
          </button>
        </div>
      </div>
    </div>
  );
}
