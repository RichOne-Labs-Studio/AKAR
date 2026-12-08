import { useState } from 'react';
import { Check, Copy, Download, FileCheck2 } from 'lucide-react';
import {
  AiAnalysisResult,
  AiFactItem,
  AiRecommendationItem,
  ExtractedInfoType,
} from '../../types/models';
import { ANALYSIS_TYPE_LABELS, MISSING_EVIDENCE_TEXT } from '../../utils/aiClientService';

interface AiResultViewerProps {
  analysis: AiAnalysisResult;
  onSaveFactToStage2?: (fact: AiFactItem) => Promise<void>;
  onJumpToRecommendations?: () => void;
  onUpdateRecommendationStatus?: (
    rec: AiRecommendationItem,
    status: 'diterima' | 'ditolak'
  ) => Promise<void>;
}

type ViewerTab = 'ringkasan' | 'fakta' | 'interpretasi' | 'tidak_ditemukan' | 'rekomendasi' | 'json';

const ELEMENT_LABELS: Record<string, string> = {
  isu_strategis: 'Isu Strategis',
  kondisi_permasalahan: 'Kondisi / Permasalahan',
  tugas_dan_fungsi: 'Tugas & Fungsi',
  tujuan: 'Tujuan',
  sasaran: 'Sasaran',
  indikator: 'Indikator',
  definisi_operasional: 'Definisi Operasional',
  formula: 'Formula',
  satuan: 'Satuan',
  baseline: 'Baseline',
  target: 'Target',
  program: 'Program',
  kegiatan: 'Kegiatan',
  subkegiatan: 'Subkegiatan',
  penanggung_jawab: 'Penanggung Jawab',
};

const STAGE2_SAVEABLE_TYPES = new Set<string>([
  'tujuan',
  'sasaran',
  'indikator',
  'definisi_operasional',
  'formula',
  'satuan',
  'baseline',
  'target',
  'program',
  'kegiatan',
  'subkegiatan',
  'penanggung_jawab',
]);

export function AiResultViewer({
  analysis,
  onSaveFactToStage2,
  onJumpToRecommendations,
  onUpdateRecommendationStatus,
}: AiResultViewerProps) {
  const [activeTab, setActiveTab] = useState<ViewerTab>('ringkasan');
  const [elementFilter, setElementFilter] = useState<string>('semua');
  const [copied, setCopied] = useState(false);
  const [savingFactId, setSavingFactId] = useState<string | null>(null);

  const filteredFacts =
    elementFilter === 'semua'
      ? analysis.facts
      : analysis.facts.filter((f) => f.elementType === elementFilter);

  const jsonString = JSON.stringify(analysis, null, 2);

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(jsonString);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${analysis.analysisId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveFact = async (fact: AiFactItem) => {
    if (!onSaveFactToStage2) return;
    setSavingFactId(fact.id);
    try {
      await onSaveFactToStage2(fact);
    } finally {
      setSavingFactId(null);
    }
  };

  const uniqueElements = Array.from(new Set(analysis.facts.map((f) => f.elementType)));

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h3 className="text-sm font-bold text-slate-900">{analysis.title}</h3>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>{ANALYSIS_TYPE_LABELS[analysis.analysisType]}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{analysis.modelId}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {analysis.chunkCountProcessed}/{analysis.chunkCountTotal} chunk
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              Keyakinan {analysis.confidence.level} ({analysis.confidence.score}%)
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {new Date(analysis.createdAt).toLocaleString('id-ID')}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyJson}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Tersalin' : 'Salin JSON'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor JSON</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-1 overflow-x-auto">
        {(
          [
            { id: 'ringkasan', label: 'Ringkasan & Temuan', count: analysis.findings.length },
            { id: 'fakta', label: 'Fakta Eksplisit', count: analysis.facts.length },
            { id: 'interpretasi', label: 'Interpretasi AI', count: analysis.interpretations.length },
            {
              id: 'tidak_ditemukan',
              label: 'Tidak Ditemukan',
              count: analysis.missingInformation.length,
            },
            { id: 'rekomendasi', label: 'Rekomendasi', count: analysis.recommendations.length },
            { id: 'json', label: 'JSON Tervalidasi' },
          ] as Array<{ id: ViewerTab; label: string; count?: number }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? 'bg-white text-[#0F2547] shadow-sm border border-slate-200'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
            }`}
          >
            {tab.label}
            {typeof tab.count === 'number' && (
              <span className="ml-1.5 font-mono tabular-nums text-[11px] text-slate-500">
                ({tab.count})
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="p-5">
        {activeTab === 'ringkasan' && (
          <div className="space-y-6">
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-500">Ringkasan Eksekutif</h4>
              <p className="text-sm text-slate-800 leading-relaxed">{analysis.executiveSummary}</p>
              <p className="text-xs text-slate-500">
                Dasar keyakinan ({analysis.confidence.level} ·{' '}
                <span className="font-mono tabular-nums">{analysis.confidence.score}%</span>):{' '}
                {analysis.confidence.rationale}
              </p>
            </div>

            <div>
              <h4 className="text-xs font-semibold text-slate-500 mb-2">
                Dokumen Sumber yang Dianalisis ({analysis.sourceDocuments.length})
              </h4>
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                {analysis.sourceDocuments.map((doc) => (
                  <div
                    key={doc.documentId}
                    className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-medium text-slate-800">{doc.documentName}</span>
                    <span className="text-slate-500 tabular-nums">
                      {doc.category} · Tahun {doc.planningYear || '-'} · {doc.pageOrSheetCount} hal/sheet
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-slate-500">
                Daftar Temuan ({analysis.findings.length})
              </h4>
              {analysis.findings.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Tidak ada temuan anomali yang dicatat pada sesi analisis ini.
                </p>
              ) : (
                <div className="space-y-3">
                  {analysis.findings.map((finding) => {
                    const cit = analysis.evidence.find((e) => finding.evidenceIds.includes(e.id));
                    return (
                      <div
                        key={finding.id}
                        className="p-4 border border-slate-200 rounded-lg space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h5 className="text-sm font-semibold text-slate-900">{finding.title}</h5>
                          <span className="text-xs text-slate-500">
                            {finding.category} · Tingkat {finding.severity} · Sifat {finding.epistemicType}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                          <div>
                            <p className="font-semibold text-slate-700">Fakta Dokumen</p>
                            <p className="text-slate-700 mt-0.5 leading-relaxed">
                              {finding.factSummary}
                            </p>
                          </div>
                          <div>
                            <p className="font-semibold text-slate-700">Interpretasi &amp; Alasan</p>
                            <p className="text-slate-700 mt-0.5 leading-relaxed">
                              {finding.interpretationSummary}
                            </p>
                            {finding.reason && (
                              <p className="text-slate-500 mt-1">Alasan: {finding.reason}</p>
                            )}
                          </div>
                        </div>
                        {cit && (
                          <div className="pt-2 border-t border-slate-100 text-xs text-slate-600">
                            <span className="font-semibold">Sumber: </span>
                            {cit.isMissingEvidence ? (
                              <span>{MISSING_EVIDENCE_TEXT}</span>
                            ) : (
                              <span>
                                {cit.documentName} ({cit.category}) · {cit.pageOrSheet}
                                {cit.rowNumber ? ` · Baris ${cit.rowNumber}` : ''}
                                {cit.columnLetter ? ` · Kolom ${cit.columnLetter}` : ''} — “
                                {cit.quote}”
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'fakta' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-600">
                Pernyataan yang tercatat langsung dalam dokumen sumber beserta lokasi dan kutipan persis.
              </p>
              <select
                value={elementFilter}
                onChange={(e) => setElementFilter(e.target.value)}
                aria-label="Filter jenis elemen kinerja"
                className="text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
              >
                <option value="semua">Semua Elemen ({analysis.facts.length})</option>
                {uniqueElements.map((el) => (
                  <option key={el} value={el}>
                    {ELEMENT_LABELS[el] ?? el}
                  </option>
                ))}
              </select>
            </div>

            {filteredFacts.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Belum ada fakta eksplisit untuk filter ini.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {filteredFacts.map((fact) => {
                  const canSaveStage2 =
                    Boolean(onSaveFactToStage2) &&
                    STAGE2_SAVEABLE_TYPES.has(fact.elementType) &&
                    !fact.citation.isMissingEvidence;
                  return (
                    <div key={fact.id} className="p-4 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="text-xs text-slate-500">
                            {ELEMENT_LABELS[fact.elementType] ?? fact.elementType} · {fact.label}
                          </div>
                          <p className="text-sm font-medium text-slate-900">{fact.statement}</p>
                        </div>
                        {canSaveStage2 && (
                          <button
                            type="button"
                            disabled={savingFactId === fact.id}
                            onClick={() => handleSaveFact(fact)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F2547] bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0 disabled:opacity-50"
                          >
                            <FileCheck2 className="w-3.5 h-3.5" />
                            <span>
                              {savingFactId === fact.id
                                ? 'Menyimpan...'
                                : 'Simpan ke Daftar Tahap 2'}
                            </span>
                          </button>
                        )}
                      </div>

                      <div className="text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2">
                        {fact.citation.isMissingEvidence ? (
                          <span>{MISSING_EVIDENCE_TEXT}</span>
                        ) : (
                          <>
                            <span className="font-semibold text-slate-800">
                              {fact.citation.documentName} ({fact.citation.category})
                            </span>
                            <span> · {fact.citation.pageOrSheet}</span>
                            {fact.citation.rowNumber && <span> · Baris {fact.citation.rowNumber}</span>}
                            {fact.citation.columnLetter && (
                              <span> · Kolom {fact.citation.columnLetter}</span>
                            )}
                            <p className="mt-1 text-slate-700 italic">“{fact.citation.quote}”</p>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'interpretasi' && (
          <div className="space-y-3">
            <p className="text-xs text-slate-600">
              Penalaran analitis AI mengenai keterkaitan outcome–output, konsistensi substansi, dan
              kesenjangan — terpisah dari kutipan fakta langsung dan wajib diverifikasi perencana OPD.
            </p>
            {analysis.interpretations.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Tidak ada catatan interpretasi terpisah.
              </p>
            ) : (
              <div className="space-y-3">
                {analysis.interpretations.map((interp) => (
                  <div key={interp.id} className="p-4 border border-slate-200 rounded-lg space-y-1.5">
                    <h5 className="text-xs font-bold text-slate-900">{interp.topic}</h5>
                    <p className="text-sm text-slate-800 leading-relaxed">{interp.statement}</p>
                    <p className="text-xs text-slate-500">Dasar analisis: {interp.basisNote}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'tidak_ditemukan' && (
          <div className="space-y-3">
            <p className="text-xs text-slate-600">
              Butir kinerja atau bukti pendukung yang diperiksa tetapi tidak tercantum dalam
              dokumen yang dianalisis (tidak direkayasa oleh AI).
            </p>
            {analysis.missingInformation.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Tidak ada butir informasi yang dilaporkan absen pada cakupan analisis ini.
              </p>
            ) : (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                {analysis.missingInformation.map((miss) => (
                  <div key={miss.id} className="p-4 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">{miss.topic}</span>
                      <span className="text-xs font-medium text-amber-700">
                        {miss.statusNote || MISSING_EVIDENCE_TEXT}
                      </span>
                    </div>
                    {miss.expectedScope && (
                      <p className="text-xs text-slate-600">Cakupan dicari: {miss.expectedScope}</p>
                    )}
                    <p className="text-xs text-slate-500">Alasan: {miss.reason}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'rekomendasi' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600">
                Seluruh rekomendasi bersifat usulan dan tidak mengubah Pohon Kinerja sebelum diterima
                dan dikonfirmasi pengguna.
              </p>
              {onJumpToRecommendations && (
                <button
                  type="button"
                  onClick={onJumpToRecommendations}
                  className="px-3 py-1.5 text-xs font-semibold text-[#0F2547] bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  Buka Pengelola Rekomendasi AI
                </button>
              )}
            </div>
            {analysis.recommendations.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Belum ada rekomendasi yang dihasilkan.
              </p>
            ) : (
              <div className="space-y-3">
                {analysis.recommendations.map((rec) => (
                  <div key={rec.id} className="p-4 border border-slate-200 rounded-lg space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h5 className="text-sm font-bold text-slate-900">{rec.temuan}</h5>
                      <span className="text-xs text-slate-500">
                        Prioritas {rec.prioritas} · Status {rec.verificationStatus}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">
                      <span className="font-semibold">Rekomendasi: </span>
                      {rec.isUserEdited && rec.editedRekomendasi
                        ? rec.editedRekomendasi
                        : rec.rekomendasi}
                    </p>
                    <p className="text-xs text-slate-500">
                      Referensi: {rec.referensiDokumen} — “{rec.kutipanBukti}”
                    </p>
                    {onUpdateRecommendationStatus && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onUpdateRecommendationStatus(rec, 'diterima')}
                          className="px-3 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap shrink-0"
                        >
                          Terima
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateRecommendationStatus(rec, 'ditolak')}
                          className="px-3 py-1 text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 whitespace-nowrap shrink-0"
                        >
                          Tolak
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'json' && (
          <div className="space-y-2">
            <p className="text-xs text-slate-600">
              Struktur JSON tervalidasi (menyimpan terpisah fakta, interpretasi, kesenjangan,
              referensi sumber, kepercayaan, dan status verifikasi).
            </p>
            <pre className="p-4 bg-slate-950 text-slate-100 rounded-lg text-[11px] font-mono overflow-x-auto max-h-[420px]">
              {jsonString}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

export function mapFactElementToStage2Type(
  el: string
): ExtractedInfoType {
  const allowed: ExtractedInfoType[] = [
    'tujuan',
    'sasaran',
    'indikator',
    'definisi_operasional',
    'formula',
    'satuan',
    'baseline',
    'target',
    'program',
    'kegiatan',
    'subkegiatan',
    'penanggung_jawab',
  ];
  return allowed.includes(el as ExtractedInfoType) ? (el as ExtractedInfoType) : 'indikator';
}
