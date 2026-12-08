import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  MessageSquarePlus,
  RefreshCw,
  X,
  XCircle,
} from 'lucide-react';
import {
  ProjectBundle,
  ValidationFinding,
  ValidationStatusCategory,
} from '../../types/models';
import {
  getEffectiveValidationStatus,
  runProjectValidation,
} from '../../utils/validationEngine';

interface ValidationViewProps {
  bundle: ProjectBundle | null;
  onSaveValidationReview: (
    findingId: string,
    review: {
      humanOverrideStatus?: ValidationStatusCategory;
      humanReviewNote?: string;
      reviewedAt?: string;
    }
  ) => Promise<void>;
  onJumpToNode: (nodeId: string) => void;
}

const STATUS_META: Record<
  ValidationStatusCategory,
  { label: string; toneClass: string; Icon: typeof CheckCircle2 }
> = {
  sesuai: {
    label: 'Sesuai',
    toneClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    Icon: CheckCircle2,
  },
  perlu_pemeriksaan: {
    label: 'Perlu Pemeriksaan',
    toneClass: 'text-amber-800 bg-amber-50 border-amber-200',
    Icon: AlertTriangle,
  },
  tidak_sesuai: {
    label: 'Tidak Sesuai',
    toneClass: 'text-red-700 bg-red-50 border-red-200',
    Icon: XCircle,
  },
};

export function ValidationView({
  bundle,
  onSaveValidationReview,
  onJumpToNode,
}: ValidationViewProps) {
  const [statusFilter, setStatusFilter] = useState<ValidationStatusCategory | 'all'>('all');
  const [reviewingFinding, setReviewingFinding] = useState<ValidationFinding | null>(null);
  const [overrideStatus, setOverrideStatus] =
    useState<ValidationStatusCategory>('perlu_pemeriksaan');
  const [reviewNote, setReviewNote] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const findings = useMemo(() => {
    if (!bundle) return [];
    void refreshTick;
    return runProjectValidation(bundle);
  }, [bundle, refreshTick]);

  const counts = useMemo(() => {
    let sesuai = 0;
    let perlu = 0;
    let tidak = 0;
    for (const f of findings) {
      const eff = getEffectiveValidationStatus(f);
      if (eff === 'sesuai') sesuai += 1;
      else if (eff === 'perlu_pemeriksaan') perlu += 1;
      else tidak += 1;
    }
    return { sesuai, perlu, tidak };
  }, [findings]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return findings;
    return findings.filter((f) => getEffectiveValidationStatus(f) === statusFilter);
  }, [findings, statusFilter]);

  if (!bundle) {
    return (
      <div className="p-10 text-center max-w-lg mx-auto mt-10 bg-white border border-slate-200 rounded-xl">
        <p className="text-base font-bold text-slate-900">Belum ada proyek aktif</p>
        <p className="text-xs text-slate-500 mt-1">
          Pilih proyek terlebih dahulu untuk menjalankan pemeriksaan validasi pohon kinerja.
        </p>
      </div>
    );
  }

  const openReviewModal = (finding: ValidationFinding) => {
    setReviewingFinding(finding);
    setOverrideStatus(getEffectiveValidationStatus(finding));
    setReviewNote(finding.humanReviewNote ?? '');
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingFinding) return;
    await onSaveValidationReview(reviewingFinding.id, {
      humanOverrideStatus: overrideStatus,
      humanReviewNote: reviewNote.trim(),
      reviewedAt: new Date().toISOString(),
    });
    setReviewingFinding(null);
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            Validasi Kelengkapan & Konsistensi Pohon Kinerja
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Pemeriksaan otomatis mencakup 8 aturan kelengkapan struktur. Perbedaan nomenklatur antarinstansi tidak otomatis dianggap salah dan tetap menyediakan ruang penilaian manusia.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRefreshTick((t) => t + 1)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Periksa Ulang</span>
        </button>
      </div>

      {/* 3 Category Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => setStatusFilter(statusFilter === 'sesuai' ? 'all' : 'sesuai')}
          className={`text-left bg-white border rounded-xl p-4 transition-colors ${
            statusFilter === 'sesuai' ? 'border-emerald-600 ring-1 ring-emerald-600/20' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between text-emerald-700">
            <span className="text-xs font-semibold">Sesuai</span>
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 font-mono tabular-nums">
            {counts.sesuai}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Memenuhi kriteria atau telah dinilai sesuai
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusFilter(statusFilter === 'perlu_pemeriksaan' ? 'all' : 'perlu_pemeriksaan')
          }
          className={`text-left bg-white border rounded-xl p-4 transition-colors ${
            statusFilter === 'perlu_pemeriksaan'
              ? 'border-amber-600 ring-1 ring-amber-600/20'
              : 'border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between text-amber-700">
            <span className="text-xs font-semibold">Perlu Pemeriksaan</span>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 font-mono tabular-nums">
            {counts.perlu}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Perlu verifikasi substansi atau kelengkapan tambahan
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusFilter(statusFilter === 'tidak_sesuai' ? 'all' : 'tidak_sesuai')
          }
          className={`text-left bg-white border rounded-xl p-4 transition-colors ${
            statusFilter === 'tidak_sesuai'
              ? 'border-red-600 ring-1 ring-red-600/20'
              : 'border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between text-red-700">
            <span className="text-xs font-semibold">Tidak Sesuai</span>
            <XCircle className="w-4 h-4" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-1.5 font-mono tabular-nums">
            {counts.tidak}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Komponen wajib belum terisi atau simpul terisolasi
          </p>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {(
          [
            ['all', `Semua (${findings.length})`],
            ['tidak_sesuai', `Tidak Sesuai (${counts.tidak})`],
            ['perlu_pemeriksaan', `Perlu Pemeriksaan (${counts.perlu})`],
            ['sesuai', `Sesuai (${counts.sesuai})`],
          ] as const
        ).map(([val, lbl]) => (
          <button
            key={val}
            type="button"
            onClick={() => setStatusFilter(val)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              statusFilter === val
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* Findings List */}
      <div className="space-y-3">
        {filtered.map((finding) => {
          const eff = getEffectiveValidationStatus(finding);
          const meta = STATUS_META[eff];
          const Icon = meta.Icon;
          return (
            <div
              key={finding.id}
              className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-start justify-between gap-4"
            >
              <div className="space-y-1.5 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded border font-semibold ${meta.toneClass}`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{meta.label}</span>
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {finding.ruleCode}
                  </span>
                  {finding.humanOverrideStatus && (
                    <span className="text-[11px] font-medium text-[#0F2547]">
                      · Disesuaikan melalui penilaian manusia
                    </span>
                  )}
                </div>

                <h4 className="text-sm font-bold text-slate-900">{finding.title}</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {finding.description}
                </p>
                <p className="text-xs text-slate-500">
                  <span className="font-semibold text-slate-700">Saran:</span>{' '}
                  {finding.recommendation}
                </p>

                {finding.humanReviewNote && (
                  <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
                    <span className="font-semibold text-slate-900">Catatan Penilai:</span>{' '}
                    {finding.humanReviewNote}
                  </div>
                )}
              </div>

              <div className="flex flex-row md:flex-col items-center md:items-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openReviewModal(finding)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F2547] bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" />
                  <span>Penilaian Manual</span>
                </button>
                {finding.nodeId && (
                  <button
                    type="button"
                    onClick={() => onJumpToNode(finding.nodeId!)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                  >
                    <span>Buka di Pohon</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Human Review / Override Modal */}
      {reviewingFinding && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Penilaian Manusia & Catatan Reviu
              </h3>
              <button
                type="button"
                onClick={() => setReviewingFinding(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {reviewingFinding.title}
            </p>
            <form onSubmit={handleSaveReview} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Keputusan Status Hasil Pemeriksaan
                </label>
                <select
                  value={overrideStatus}
                  onChange={(e) =>
                    setOverrideStatus(e.target.value as ValidationStatusCategory)
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                >
                  <option value="sesuai">Sesuai (Diterima secara substantif)</option>
                  <option value="perlu_pemeriksaan">Perlu Pemeriksaan Lanjutan</option>
                  <option value="tidak_sesuai">Tidak Sesuai (Wajib Diperbaiki)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Justifikasi / Catatan Pemeriksa
                </label>
                <textarea
                  rows={3}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Contoh: Perbedaan penamaan mengikuti struktur SOTK instansi dan tetap selaras secara logika kinerja."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewingFinding(null)}
                  className="px-4 py-2 font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg"
                >
                  Simpan Penilaian
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
