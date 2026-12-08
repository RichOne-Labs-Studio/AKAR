import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  RefreshCw,
  Search,
  Table2,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  DocumentExtraction,
  ExtractedTable,
  PlanningDocument,
  StoredDocumentFile,
} from '../../types/models';
import { renderPdfPageToCanvas } from '../../utils/documentParser';

export interface TagDraftPayload {
  pageOrSheet: string;
  rowNumber?: number;
  columnLetter?: string;
  columnName?: string;
  sourceQuote: string;
}

interface DocumentPreviewPaneProps {
  document: PlanningDocument;
  extraction: DocumentExtraction | null;
  storedFile: StoredDocumentFile | null;
  onReprocess: (doc: PlanningDocument) => Promise<void>;
  onReupload: (doc: PlanningDocument, file: File) => Promise<void>;
  onDeleteDocument: (doc: PlanningDocument) => void;
  onOpenTagModal: (draft: TagDraftPayload) => void;
}

function HighlightedText({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;

  const lower = text.toLowerCase();
  const qLower = q.toLowerCase();
  const parts: Array<{ str: string; match: boolean }> = [];
  let cursor = 0;

  while (cursor < text.length) {
    const idx = lower.indexOf(qLower, cursor);
    if (idx === -1) {
      parts.push({ str: text.slice(cursor), match: false });
      break;
    }
    if (idx > cursor) {
      parts.push({ str: text.slice(cursor, idx), match: false });
    }
    parts.push({ str: text.slice(idx, idx + q.length), match: true });
    cursor = idx + q.length;
  }

  return (
    <>
      {parts.map((p, i) =>
        p.match ? (
          <mark key={i} className="bg-amber-200 text-slate-900 px-0.5 rounded-xs">
            {p.str}
          </mark>
        ) : (
          <span key={i}>{p.str}</span>
        )
      )}
    </>
  );
}

export function DocumentPreviewPane({
  document: docMeta,
  extraction,
  storedFile,
  onReprocess,
  onReupload,
  onDeleteDocument,
  onOpenTagModal,
}: DocumentPreviewPaneProps) {
  const [activeTab, setActiveTab] = useState<'text' | 'tables' | 'original'>('text');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfRenderError, setPdfRenderError] = useState<string | null>(null);
  const [reprocessing, setReprocessing] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reuploadInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setPdfPage(1);
    setPdfRenderError(null);
    if (extraction?.tables.length) {
      setSelectedTableId(extraction.tables[0].id);
      if (extraction.blocks.length <= 2 && extraction.tables.length > 0) {
        setActiveTab('tables');
      } else {
        setActiveTab('text');
      }
    } else {
      setSelectedTableId('');
      setActiveTab('text');
    }
  }, [docMeta.id, extraction]);

  useEffect(() => {
    if (
      activeTab !== 'original' ||
      docMeta.fileFormat !== 'pdf' ||
      !storedFile?.data ||
      !canvasRef.current
    ) {
      return;
    }
    let cancelled = false;
    setPdfRenderError(null);
    renderPdfPageToCanvas(storedFile.data, pdfPage, canvasRef.current, 1.25).catch(
      (err) => {
        if (!cancelled) {
          setPdfRenderError(
            err instanceof Error
              ? err.message
              : 'Gagal merender pratinjau halaman PDF.'
          );
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [activeTab, docMeta.fileFormat, storedFile, pdfPage]);

  const filteredBlocks = useMemo(() => {
    if (!extraction) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return extraction.blocks;
    return extraction.blocks.filter(
      (b) =>
        b.text.toLowerCase().includes(q) ||
        b.pageOrSection.toLowerCase().includes(q)
    );
  }, [extraction, searchQuery]);

  const activeTable: ExtractedTable | null = useMemo(() => {
    if (!extraction || extraction.tables.length === 0) return null;
    return (
      extraction.tables.find((t) => t.id === selectedTableId) ?? extraction.tables[0]
    );
  }, [extraction, selectedTableId]);

  const filteredTableRows = useMemo(() => {
    if (!activeTable) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeTable.rows;
    return activeTable.rows.filter((r) =>
      r.cells.some((c) => c.value.toLowerCase().includes(q))
    );
  }, [activeTable, searchQuery]);

  const totalSearchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !extraction) return 0;
    let count = 0;
    for (const b of extraction.blocks) {
      if (b.text.toLowerCase().includes(q)) count += 1;
    }
    for (const t of extraction.tables) {
      for (const r of t.rows) {
        if (r.cells.some((c) => c.value.toLowerCase().includes(q))) count += 1;
      }
    }
    return count;
  }, [extraction, searchQuery]);

  const handleDownloadOriginal = () => {
    if (!storedFile?.data) return;
    const blob = new Blob([storedFile.data], {
      type: storedFile.mimeType || 'application/octet-stream',
    });
    const url = URL.createObjectURL(blob);
    const a = window.document.createElement('a');
    a.href = url;
    a.download = storedFile.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const renderStatusBanner = () => {
    if (docMeta.extractionStatus === 'berhasil') {
      return (
        <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            Ekstraksi berhasil ·{' '}
            <span className="font-mono tabular-nums">
              {extraction?.blocks.length ?? 0}
            </span>{' '}
            blok teks ·{' '}
            <span className="font-mono tabular-nums">
              {extraction?.tables.length ?? 0}
            </span>{' '}
            tabel terdeteksi
          </span>
        </div>
      );
    }
    if (docMeta.extractionStatus === 'perlu_ocr') {
      return (
        <div className="flex items-start gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Perlu OCR (Terdeteksi PDF Scan / Gambar)</p>
            <p className="mt-0.5 text-amber-800">
              {docMeta.warningMessage ||
                'Lapisan teks tidak mencukupi. Dokumen tidak dianggap berhasil dibaca dan memerlukan proses OCR eksternal terlebih dahulu.'}
            </p>
          </div>
        </div>
      );
    }
    return (
      <div className="flex items-start gap-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2.5">
        <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">Gagal / Tidak Dapat Dibaca</p>
          <p className="mt-0.5">
            {docMeta.warningMessage ||
              'Terjadi kesalahan saat mengekstrak isi dokumen. Anda dapat mengunggah ulang atau memproses ulang.'}
          </p>
        </div>
      </div>
    );
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
      {/* Header Metadata & Actions */}
      <div className="p-4 border-b border-slate-200 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
              <span className="font-semibold text-[#0F2547]">{docMeta.category}</span>
              <span>·</span>
              <span className="uppercase font-mono">{docMeta.fileFormat}</span>
              <span>·</span>
              <span className="font-mono tabular-nums">
                {formatBytes(docMeta.fileSize)}
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums">
                {docMeta.pageOrSheetCount}{' '}
                {docMeta.fileFormat === 'xlsx' ? 'sheet' : 'halaman/bagian'}
              </span>
              <span>·</span>
              <span>Versi {docMeta.version}</span>
            </div>
            <h3 className="text-base font-bold text-slate-900 mt-1 truncate">
              {docMeta.title}
            </h3>
            <p className="text-xs text-slate-500 font-mono truncate">
              {docMeta.fileName}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={reprocessing || !storedFile}
              onClick={async () => {
                setReprocessing(true);
                try {
                  await onReprocess(docMeta);
                } finally {
                  setReprocessing(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reprocessing ? 'animate-spin' : ''}`} />
              <span>Proses Ulang</span>
            </button>

            <input
              ref={reuploadInputRef}
              type="file"
              accept=".pdf,.docx,.xlsx"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) await onReupload(docMeta, file);
                if (reuploadInputRef.current) reuploadInputRef.current.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => reuploadInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Unggah Ulang</span>
            </button>

            {storedFile && (
              <button
                type="button"
                onClick={handleDownloadOriginal}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh Asli</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onDeleteDocument(docMeta)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus</span>
            </button>
          </div>
        </div>

        {renderStatusBanner()}

        {/* Preview Tabs + Search Input */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setActiveTab('text')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md ${
                activeTab === 'text'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Teks ({extraction?.blocks.length ?? 0})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('tables')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md ${
                activeTab === 'tables'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Tabel ({extraction?.tables.length ?? 0})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('original')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                activeTab === 'original'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pratinjau Asli
            </button>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari kata kunci dalam dokumen..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2547]"
              />
            </div>
            {searchQuery.trim() && (
              <span className="text-[11px] font-mono tabular-nums text-slate-600 whitespace-nowrap">
                {totalSearchMatches} cocok
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Content Area */}
      <div className="p-4 max-h-[540px] overflow-y-auto bg-slate-50/50">
        {activeTab === 'text' && (
          <div className="space-y-2.5">
            {filteredBlocks.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
                {searchQuery.trim()
                  ? 'Tidak ada blok teks yang cocok dengan kata kunci pencarian.'
                  : 'Tidak ada blok teks yang terekstrak dari dokumen ini.'}
              </div>
            ) : (
              filteredBlocks.map((block) => (
                <div
                  key={block.id}
                  className="bg-white border border-slate-200 rounded-lg p-3.5 flex items-start justify-between gap-3 group hover:border-slate-300"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-[11px] font-mono text-slate-400">
                      {block.pageOrSection} ·{' '}
                      {block.blockType === 'heading' ? 'Judul / Subbab' : 'Paragraf'}
                    </div>
                    <p
                      className={`text-xs leading-relaxed ${
                        block.blockType === 'heading'
                          ? 'font-bold text-slate-900 text-sm'
                          : 'text-slate-700'
                      }`}
                    >
                      <HighlightedText text={block.text} query={searchQuery} />
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const selection = window.getSelection()?.toString().trim();
                      onOpenTagModal({
                        pageOrSheet: block.pageOrSection,
                        sourceQuote:
                          selection && block.text.includes(selection)
                            ? selection
                            : block.text,
                      });
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#0F2547] bg-slate-100 hover:bg-slate-200 rounded-md shrink-0 whitespace-nowrap"
                    title="Tandai teks ini (atau teks yang disorot) sebagai informasi kinerja"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    <span>Tandai Info</span>
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'tables' && (
          <div className="space-y-3">
            {!extraction || extraction.tables.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
                Tidak ada tabel terstruktur yang terdeteksi dalam dokumen ini.
              </div>
            ) : (
              <>
                {/* Sheet / Table Switcher */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {extraction.tables.map((tbl) => (
                    <button
                      key={tbl.id}
                      type="button"
                      onClick={() => setSelectedTableId(tbl.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        activeTable?.id === tbl.id
                          ? 'bg-[#0F2547] text-white border-[#0F2547]'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {tbl.title} ({tbl.rows.length} brs)
                    </button>
                  ))}
                </div>

                {activeTable && (
                  <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100 border-b border-slate-200 text-[11px] font-mono text-slate-600">
                          <th className="py-2 px-2.5 border-r border-slate-200 w-12 text-center">
                            Baris
                          </th>
                          {activeTable.columnLetters.map((letter, idx) => (
                            <th
                              key={letter}
                              className="py-2 px-3 border-r border-slate-200 last:border-r-0 min-w-[130px]"
                            >
                              <div className="font-bold text-[#0F2547]">Kolom {letter}</div>
                              <div className="font-sans font-normal text-slate-500 truncate max-w-[200px]">
                                {activeTable.headers[idx] || '-'}
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredTableRows.length === 0 ? (
                          <tr>
                            <td
                              colSpan={activeTable.columnLetters.length + 1}
                              className="py-6 text-center text-slate-500"
                            >
                              Tidak ada baris tabel yang cocok dengan kata kunci.
                            </td>
                          </tr>
                        ) : (
                          filteredTableRows.map((row) => (
                            <tr key={row.rowNumber} className="hover:bg-slate-50/70">
                              <td className="py-2 px-2.5 border-r border-slate-200 text-center font-mono tabular-nums text-slate-500 bg-slate-50">
                                {row.rowNumber}
                              </td>
                              {row.cells.map((cell) => (
                                <td
                                  key={cell.columnLetter}
                                  className="py-2 px-3 border-r border-slate-100 last:border-r-0 align-top group relative"
                                >
                                  {cell.value ? (
                                    <div className="flex items-start justify-between gap-2">
                                      <span className="text-slate-800 leading-relaxed">
                                        <HighlightedText
                                          text={cell.value}
                                          query={searchQuery}
                                        />
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onOpenTagModal({
                                            pageOrSheet: activeTable.pageOrSheet,
                                            rowNumber: row.rowNumber,
                                            columnLetter: cell.columnLetter,
                                            columnName:
                                              activeTable.headers[cell.colIndex] ||
                                              cell.columnLetter,
                                            sourceQuote: cell.value,
                                          })
                                        }
                                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded bg-slate-100 hover:bg-[#0F2547] hover:text-white text-[#0F2547] transition-opacity shrink-0"
                                        title={`Tandai sel ${cell.columnLetter}${row.rowNumber}`}
                                      >
                                        <BookmarkPlus className="w-3 h-3" />
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="text-slate-300">-</span>
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {activeTab === 'original' && (
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            {docMeta.fileFormat === 'pdf' && storedFile ? (
              <>
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                  <span className="text-xs font-semibold text-slate-700">
                    Pratinjau Halaman PDF (Lokal)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={pdfPage <= 1}
                      onClick={() => setPdfPage((p) => Math.max(1, p - 1))}
                      className="p-1.5 border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-40"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="text-xs font-mono tabular-nums text-slate-700">
                      Hal. {pdfPage} / {docMeta.pageOrSheetCount}
                    </span>
                    <button
                      type="button"
                      disabled={pdfPage >= docMeta.pageOrSheetCount}
                      onClick={() =>
                        setPdfPage((p) => Math.min(docMeta.pageOrSheetCount, p + 1))
                      }
                      className="p-1.5 border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-40"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {pdfRenderError ? (
                  <p className="text-xs text-red-600 py-6 text-center">{pdfRenderError}</p>
                ) : (
                  <div className="overflow-auto flex justify-center bg-slate-100 p-3 rounded-lg">
                    <canvas ref={canvasRef} className="shadow-sm bg-white max-w-full h-auto" />
                  </div>
                )}
              </>
            ) : (
              <div className="py-8 text-center space-y-3">
                <p className="text-sm font-semibold text-slate-900">
                  Berkas Asli Tersimpan Lokal ({docMeta.fileFormat.toUpperCase()})
                </p>
                <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                  Dokumen format {docMeta.fileFormat.toUpperCase()} dipratinjau melalui
                  tab <span className="font-semibold">Teks</span> dan{' '}
                  <span className="font-semibold">Tabel</span> tanpa mengeksekusi
                  macro atau script. Anda dapat mengunduh kembali berkas asli kapan saja.
                </p>
                <div className="text-[11px] font-mono text-slate-500">
                  SHA-256: {docMeta.sha256Hash.slice(0, 24)}...
                </div>
                {storedFile && (
                  <button
                    type="button"
                    onClick={handleDownloadOriginal}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F2547] hover:bg-[#193766] rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh Dokumen Asli</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
