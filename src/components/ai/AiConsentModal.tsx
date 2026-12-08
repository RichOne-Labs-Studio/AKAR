import { useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { AiAnalysisType, PlanningDocument } from '../../types/models';
import { ANALYSIS_TYPE_LABELS } from '../../utils/aiClientService';

interface AiConsentModalProps {
  open: boolean;
  analysisType: AiAnalysisType;
  modelId: string;
  selectedDocs: PlanningDocument[];
  chunkCountToSend: number;
  totalChunksAvailable: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export function AiConsentModal({
  open,
  analysisType,
  modelId,
  selectedDocs,
  chunkCountToSend,
  totalChunksAvailable,
  onConfirm,
  onCancel,
}: AiConsentModalProps) {
  const [checked, setChecked] = useState(false);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-consent-title"
        className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
            <h3 id="ai-consent-title" className="text-sm font-bold text-slate-900 truncate">
              Persetujuan Pengiriman Data ke Layanan AI Eksternal
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              setChecked(false);
              onCancel();
            }}
            className="p-1 text-slate-500 hover:text-slate-800 rounded-md"
            aria-label="Tutup dialog persetujuan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs text-slate-700 leading-relaxed">
          <p>
            Analisis AI akan memproses potongan teks dari dokumen yang Anda pilih melalui
            backend aplikasi menuju layanan eksternal <strong>Google Gemini API</strong>.
            Data proyek atau dokumen yang tidak dipilih tidak akan dikirimkan.
          </p>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-500">Jenis Analisis:</span>
              <span className="font-semibold text-slate-900">
                {ANALYSIS_TYPE_LABELS[analysisType]}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-500">Model Backend:</span>
              <span className="font-mono font-semibold text-slate-900">{modelId}</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-500">Cakupan Potongan (Chunk):</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {chunkCountToSend} dari {totalChunksAvailable} chunk
              </span>
            </div>
          </div>

          <div>
            <p className="font-semibold text-slate-800 mb-1.5">
              Dokumen Terpilih ({selectedDocs.length}):
            </p>
            <ul className="max-h-32 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
              {selectedDocs.map((doc) => (
                <li
                  key={doc.id}
                  className="px-3 py-2 flex items-center justify-between gap-2"
                >
                  <span className="font-medium text-slate-800 truncate">
                    {doc.title || doc.fileName}
                  </span>
                  <span className="text-slate-500 whitespace-nowrap shrink-0">
                    {doc.category} · {doc.pageOrSheetCount} hal/sheet
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-lg border border-amber-200 bg-amber-50/70 cursor-pointer">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-[#0F2547] focus:ring-[#0F2547]"
            />
            <span className="text-slate-800">
              Saya menyetujui pengiriman potongan dokumen terpilih di atas ke layanan
              Gemini API melalui backend server untuk dianalisis, dan memahami bahwa hasil
              AI tidak akan mengubah Pohon Kinerja tanpa konfirmasi saya.
            </span>
          </label>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => {
              setChecked(false);
              onCancel();
            }}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!checked}
            onClick={() => {
              setChecked(false);
              onConfirm();
            }}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0F2547] rounded-lg hover:bg-[#193766] disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
          >
            Setujui &amp; Jalankan Analisis AI
          </button>
        </div>
      </div>
    </div>
  );
}
