import { useMemo, useState } from 'react';
import { CheckCircle2, Edit3, GitMerge, RefreshCw, XCircle } from 'lucide-react';
import {
  AiAnalysisResult,
  AiRecommendationItem,
  AiVerificationStatus,
} from '../../types/models';
import { ANALYSIS_TYPE_LABELS } from '../../utils/aiClientService';

interface AiRecommendationsPanelProps {
  analyses: AiAnalysisResult[];
  onUpdateRecommendation: (
    analysisId: string,
    updatedRec: AiRecommendationItem
  ) => Promise<void>;
  onOpenApplyModal: (rec: AiRecommendationItem) => void;
  onReanalyzeParent: (analysis: AiAnalysisResult) => void;
}

const STATUS_LABELS: Record<AiVerificationStatus, string> = {
  belum_diperiksa: 'Belum diperiksa',
  sudah_diperiksa: 'Sudah diperiksa',
  diterima: 'Diterima',
  ditolak: 'Ditolak',
};

export function AiRecommendationsPanel({
  analyses,
  onUpdateRecommendation,
  onOpenApplyModal,
  onReanalyzeParent,
}: AiRecommendationsPanelProps) {
  const [statusFilter, setStatusFilter] = useState<string>('semua');
  const [priorityFilter, setPriorityFilter] = useState<string>('semua');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');

  const analysisById = useMemo(
    () => new Map(analyses.map((a) => [a.analysisId, a])),
    [analyses]
  );

  const allRecommendations = useMemo(() => {
    const items: AiRecommendationItem[] = [];
    for (const a of analyses) {
      for (const r of a.recommendations) {
        items.push(r);
      }
    }
    return items;
  }, [analyses]);

  const filtered = useMemo(() => {
    return allRecommendations.filter((rec) => {
      if (statusFilter === 'diterapkan' && !rec.appliedToPhase1) return false;
      if (
        statusFilter !== 'semua' &&
        statusFilter !== 'diterapkan' &&
        rec.verificationStatus !== statusFilter
      ) {
        return false;
      }
      if (priorityFilter !== 'semua' && rec.prioritas !== priorityFilter) return false;
      return true;
    });
  }, [allRecommendations, statusFilter, priorityFilter]);

  const startEdit = (rec: AiRecommendationItem) => {
    setEditingId(rec.id);
    setEditDraft(rec.isUserEdited && rec.editedRekomendasi ? rec.editedRekomendasi : rec.rekomendasi);
    setNoteDraft(rec.reviewNote ?? '');
  };

  const saveEdit = async (rec: AiRecommendationItem) => {
    await onUpdateRecommendation(rec.analysisId, {
      ...rec,
      editedRekomendasi: editDraft.trim(),
      isUserEdited: editDraft.trim() !== rec.rekomendasi,
      reviewNote: noteDraft.trim() || undefined,
      verificationStatus:
        rec.verificationStatus === 'belum_diperiksa'
          ? 'sudah_diperiksa'
          : rec.verificationStatus,
      updatedAt: new Date().toISOString(),
    });
    setEditingId(null);
  };

  const handleStatusChange = async (
    rec: AiRecommendationItem,
    nextStatus: AiVerificationStatus
  ) => {
    await onUpdateRecommendation(rec.analysisId, {
      ...rec,
      verificationStatus: nextStatus,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Pengelola Rekomendasi AI &amp; Persetujuan Perubahan
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Rekomendasi tidak pernah mengubah Pohon Kinerja atau Kamus Indikator secara
              otomatis. Tinjau bukti, edit bila perlu, lalu konfirmasi penerapan.
            </p>
          </div>
          <div className="text-xs text-slate-600 tabular-nums">
            Total <span className="font-mono font-semibold">{allRecommendations.length}</span>{' '}
            rekomendasi
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(
              [
                { id: 'semua', label: 'Semua' },
                { id: 'belum_diperiksa', label: 'Belum diperiksa' },
                { id: 'diterima', label: 'Diterima' },
                { id: 'ditolak', label: 'Ditolak' },
                { id: 'diterapkan', label: 'Sudah diterapkan' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            aria-label="Filter prioritas rekomendasi"
            className="text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
          >
            <option value="semua">Semua Prioritas</option>
            <option value="tinggi">Prioritas Tinggi</option>
            <option value="sedang">Prioritas Sedang</option>
            <option value="rendah">Prioritas Rendah</option>
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-800">
            Belum ada rekomendasi untuk filter yang dipilih
          </p>
          <p className="text-xs text-slate-500">
            Jalankan salah satu modul analisis pada dokumen proyek untuk menghasilkan
            rekomendasi berbasis bukti.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((rec) => {
            const parentAnalysis = analysisById.get(rec.analysisId);
            const isEditing = editingId === rec.id;

            return (
              <div
                key={rec.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>
                        {parentAnalysis
                          ? ANALYSIS_TYPE_LABELS[parentAnalysis.analysisType]
                          : 'Analisis AI'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          rec.prioritas === 'tinggi'
                            ? 'text-rose-700 font-semibold'
                            : rec.prioritas === 'sedang'
                            ? 'text-amber-700 font-semibold'
                            : 'text-slate-600'
                        }
                      >
                        Prioritas {rec.prioritas}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-slate-700">
                        {STATUS_LABELS[rec.verificationStatus]}
                      </span>
                      {rec.appliedToPhase1 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-emerald-700">
                            Diterapkan ke Data Proyek
                          </span>
                        </>
                      )}
                    </div>
                    <h4 className="text-sm font-bold text-slate-900">{rec.temuan}</h4>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleStatusChange(rec, 'diterima')}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 ${
                        rec.verificationStatus === 'diterima'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Terima</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(rec)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStatusChange(rec, 'ditolak')}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 ${
                        rec.verificationStatus === 'ditolak'
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
                      }`}
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Tolak</span>
                    </button>
                    {parentAnalysis && (
                      <button
                        type="button"
                        onClick={() => onReanalyzeParent(parentAnalysis)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Analisis Ulang</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={rec.verificationStatus === 'ditolak'}
                      onClick={() => onOpenApplyModal(rec)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F2547] rounded-lg hover:bg-[#193766] disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                    >
                      <GitMerge className="w-3.5 h-3.5" />
                      <span>Terapkan ke Proyek</span>
                    </button>
                  </div>
                </div>

                {/* Structured fields */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-2">
                    <div>
                      <p className="font-semibold text-slate-700">Kondisi Saat Ini</p>
                      <p className="text-slate-700 mt-0.5 leading-relaxed">{rec.kondisi}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-700">Analisis</p>
                      <p className="text-slate-700 mt-0.5 leading-relaxed">{rec.analisis}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-700">Dasar Pertimbangan</p>
                      <p className="text-slate-700 mt-0.5 leading-relaxed">
                        {rec.dasarPertimbangan}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div>
                      <p className="font-semibold text-slate-700">
                        Rekomendasi{' '}
                        {rec.isUserEdited && (
                          <span className="text-sky-700 font-normal">(Diedit pengguna)</span>
                        )}
                      </p>
                      {isEditing ? (
                        <div className="mt-1 space-y-2">
                          <textarea
                            rows={3}
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            className="w-full border border-slate-300 rounded-lg p-2 text-xs text-slate-900"
                          />
                          <input
                            type="text"
                            placeholder="Catatan verifikasi perencana (opsional)..."
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900"
                          />
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => saveEdit(rec)}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F2547] rounded-lg"
                            >
                              Simpan Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg"
                            >
                              Batal
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="text-slate-900 font-medium mt-0.5 leading-relaxed">
                            {rec.isUserEdited && rec.editedRekomendasi
                              ? rec.editedRekomendasi
                              : rec.rekomendasi}
                          </p>
                          {rec.isUserEdited && (
                            <p className="text-slate-400 mt-1">
                              Teks asli AI: {rec.rekomendasi}
                            </p>
                          )}
                        </>
                      )}
                    </div>

                    <div>
                      <p className="font-semibold text-slate-700">Dampak yang Diharapkan</p>
                      <p className="text-slate-700 mt-0.5 leading-relaxed">{rec.dampak}</p>
                    </div>

                    <div className="bg-slate-50 rounded-lg p-2.5 space-y-1">
                      <p className="font-semibold text-slate-700">Referensi &amp; Kutipan Bukti</p>
                      <p className="text-slate-700">{rec.referensiDokumen}</p>
                      <p className="text-slate-600 italic">“{rec.kutipanBukti}”</p>
                    </div>

                    {rec.appliedSummary && (
                      <p className="text-emerald-700 font-medium">{rec.appliedSummary}</p>
                    )}
                    {rec.reviewNote && !isEditing && (
                      <p className="text-slate-500">Catatan review: {rec.reviewNote}</p>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
